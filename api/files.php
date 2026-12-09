<?php
/**
 * Boletos y documentos (PDF, imágenes, pases de Apple Wallet).
 *   POST   files.php                          multipart: trip_id, file, label?, category?, entity_type?, entity_id?
 *   GET    files.php?action=link&id=5         → URL firmada temporal para abrir/descargar
 *   GET    files.php?id=5&exp=..&sig=..       → descarga (firmada) — también acepta X-Auth-Token
 *   PUT    files.php?id=5                     {label?, category?, entity_type?, entity_id?}
 *   DELETE files.php?id=5
 */
declare(strict_types=1);

require __DIR__ . '/lib/bootstrap.php';

const DOC_CATEGORIES = ['flight', 'lodging', 'entry', 'transport', 'insurance', 'id', 'other'];
const ENTITY_TYPES = ['flights', 'trains', 'passes', 'travel_docs', 'lodgings', 'places', 'activities', 'destinations'];
const ENTITY_TABLES = ['flights' => 'flights', 'trains' => 'trains', 'passes' => 'passes', 'travel_docs' => 'travel_docs', 'lodgings' => 'lodgings', 'places' => 'places', 'activities' => 'activities', 'destinations' => 'destinations'];
const ALLOWED_MIME = [
    'application/pdf' => 'pdf',
    'image/jpeg'      => 'jpg',
    'image/png'       => 'png',
    'image/webp'      => 'webp',
    'image/gif'       => 'gif',
    'image/heic'      => 'heic',
    'image/heif'      => 'heif',
];

$method = request_method();
$uploads = rtrim((string) config('storage_path'), '/\\') . '/uploads';

function doc_public(array $d): array
{
    unset($d['stored_name']);
    return $d;
}

function load_doc(int $id): array
{
    return q_one('SELECT * FROM documents WHERE id = ?', [$id]) ?? fail('El documento no existe', 404);
}

function sign_doc(int $id, int $exp): string
{
    return hash_hmac('sha256', "doc:$id:$exp", app_secret());
}

function clean_entity(array $b, int $tripId): array
{
    $type = $b['entity_type'] ?? '';
    $eid = $b['entity_id'] ?? '';
    if ($type === '' || $type === null || $eid === '' || $eid === null) {
        return [null, null];
    }
    if (!in_array($type, ENTITY_TYPES, true)) {
        fail('Tipo de vínculo no válido', 422);
    }
    $eid = filter_var($eid, FILTER_VALIDATE_INT);
    $table = ENTITY_TABLES[$type];
    if ($eid === false || !q_one("SELECT id FROM `$table` WHERE id = ? AND trip_id = ?", [$eid, $tripId])) {
        fail('El elemento vinculado no pertenece a este viaje', 422);
    }
    return [$type, $eid];
}

function clean_label($label, string $fallback): string
{
    $label = trim(preg_replace('/[\x00-\x1F\x7F]/u', '', (string) $label) ?? '');
    if ($label === '') {
        $label = $fallback;
    }
    return mb_substr($label, 0, 160);
}

/* --------------------------- Descargar ---------------------------- */
if ($method === 'GET' && ($_GET['action'] ?? '') === 'link') {
    $user = require_user();
    $doc = load_doc(query_int('id'));
    require_trip_role((int) $doc['trip_id'], $user, 'viewer');
    $exp = time() + 15 * 60;
    $sig = sign_doc((int) $doc['id'], $exp);
    json_out(['path' => "files.php?id={$doc['id']}&exp=$exp&sig=$sig", 'expires' => $exp]);
}

if ($method === 'GET') {
    $doc = load_doc(query_int('id'));
    $exp = (int) ($_GET['exp'] ?? 0);
    $sig = (string) ($_GET['sig'] ?? '');
    $signedOk = $sig !== '' && $exp >= time() && hash_equals(sign_doc((int) $doc['id'], $exp), $sig);
    if (!$signedOk) {
        $user = require_user();
        require_trip_role((int) $doc['trip_id'], $user, 'viewer');
    }
    $path = "$uploads/{$doc['trip_id']}/{$doc['stored_name']}";
    if (!is_file($path)) {
        fail('El archivo ya no está en el servidor', 404);
    }
    $disposition = isset($_GET['dl']) ? 'attachment' : 'inline';
    $ascii = preg_replace('/[^A-Za-z0-9._-]/', '_', $doc['original_name']);
    header_remove('Cache-Control');
    header('Content-Type: ' . $doc['mime']);
    header('Content-Length: ' . filesize($path));
    header("Content-Disposition: $disposition; filename=\"$ascii\"; filename*=UTF-8''" . rawurlencode($doc['original_name']));
    header('Cache-Control: private, max-age=900');
    header("Content-Security-Policy: default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; object-src 'self'");
    readfile($path);
    exit;
}

$user = require_user();
$uid = (int) $user['id'];

/* ----------------------------- Subir ------------------------------ */
if ($method === 'POST') {
    $tripId = body_int($_POST, 'trip_id');
    require_trip_role($tripId, $user, 'editor');

    $f = $_FILES['file'] ?? null;
    if (!$f || is_array($f['error'])) {
        fail('No se recibió ningún archivo', 422);
    }
    $maxBytes = (int) config('max_upload_mb') * 1024 * 1024;
    switch ($f['error']) {
        case UPLOAD_ERR_OK:
            break;
        case UPLOAD_ERR_INI_SIZE:
        case UPLOAD_ERR_FORM_SIZE:
            fail('El archivo es demasiado grande (máx. ' . (int) config('max_upload_mb') . ' MB)', 413);
        default:
            fail('No se pudo subir el archivo, intenta de nuevo', 400);
    }
    if ($f['size'] > $maxBytes) {
        fail('El archivo es demasiado grande (máx. ' . (int) config('max_upload_mb') . ' MB)', 413);
    }

    $original = mb_substr(basename(str_replace('\\', '/', (string) $f['name'])), 0, 255) ?: 'archivo';
    $origExt = strtolower(pathinfo($original, PATHINFO_EXTENSION));
    $mime = (new finfo(FILEINFO_MIME_TYPE))->file($f['tmp_name']) ?: 'application/octet-stream';

    if (isset(ALLOWED_MIME[$mime])) {
        $ext = ALLOWED_MIME[$mime];
    } elseif ($origExt === 'pkpass' && in_array($mime, ['application/zip', 'application/octet-stream'], true)) {
        // Pase de abordar de Apple Wallet
        $ext = 'pkpass';
        $mime = 'application/vnd.apple.pkpass';
    } else {
        fail('Formato no permitido. Sube PDF, imágenes (JPG, PNG, WEBP, HEIC) o pases .pkpass', 415);
    }

    $category = in_array($_POST['category'] ?? '', DOC_CATEGORIES, true) ? $_POST['category'] : 'other';
    [$entityType, $entityId] = clean_entity($_POST, $tripId);
    $label = clean_label($_POST['label'] ?? '', pathinfo($original, PATHINFO_FILENAME));

    $dir = "$uploads/$tripId";
    ensure_dir($dir);
    $stored = bin2hex(random_bytes(16)) . '.' . $ext;
    if (!move_uploaded_file($f['tmp_name'], "$dir/$stored")) {
        fail('No se pudo guardar el archivo en el servidor', 500);
    }

    q(
        'INSERT INTO documents (trip_id, category, label, entity_type, entity_id, original_name, stored_name, mime, size_bytes, uploaded_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [$tripId, $category, $label, $entityType, $entityId, $original, $stored, $mime, (int) $f['size'], $uid]
    );
    $id = (int) db()->lastInsertId();
    log_activity($tripId, $uid, 'upload', 'documents', $id, "subió el documento «{$label}»");
    json_out(doc_public(load_doc($id)), 201);
}

/* ----------------------------- Editar ----------------------------- */
if ($method === 'PUT') {
    $doc = load_doc(query_int('id'));
    $tripId = (int) $doc['trip_id'];
    require_trip_role($tripId, $user, 'editor');
    $b = body();
    $sets = [];
    $params = [];
    if (array_key_exists('label', $b)) {
        $sets[] = 'label = ?';
        $params[] = clean_label($b['label'], $doc['label']);
    }
    if (array_key_exists('category', $b)) {
        if (!in_array($b['category'], DOC_CATEGORIES, true)) {
            fail('Categoría no válida', 422);
        }
        $sets[] = 'category = ?';
        $params[] = $b['category'];
    }
    if (array_key_exists('entity_type', $b) || array_key_exists('entity_id', $b)) {
        [$et, $ei] = clean_entity($b, $tripId);
        $sets[] = 'entity_type = ?';
        $sets[] = 'entity_id = ?';
        $params[] = $et;
        $params[] = $ei;
    }
    if ($sets) {
        $params[] = $doc['id'];
        q('UPDATE documents SET ' . implode(', ', $sets) . ' WHERE id = ?', $params);
        log_activity($tripId, $uid, 'update', 'documents', (int) $doc['id'], "actualizó el documento «{$doc['label']}»");
    }
    json_out(doc_public(load_doc((int) $doc['id'])));
}

/* ---------------------------- Eliminar ---------------------------- */
if ($method === 'DELETE') {
    $doc = load_doc(query_int('id'));
    $tripId = (int) $doc['trip_id'];
    require_trip_role($tripId, $user, 'editor');
    $path = "$uploads/$tripId/{$doc['stored_name']}";
    if (is_file($path)) {
        @unlink($path);
    }
    q('DELETE FROM documents WHERE id = ?', [$doc['id']]);
    log_activity($tripId, $uid, 'delete', 'documents', (int) $doc['id'], "eliminó el documento «{$doc['label']}»");
    json_out(['ok' => true]);
}

fail('Método no permitido', 405);
