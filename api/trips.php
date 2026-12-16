<?php
/**
 * Viajes.
 *   GET    trips.php            → mis viajes (con integrantes y destinos)
 *   GET    trips.php?id=1       → todo el viaje en una sola respuesta
 *   POST   trips.php            → crear viaje
 *   PUT    trips.php?id=1       → editar viaje
 *   DELETE trips.php?id=1       → eliminar viaje (solo dueño)
 */
declare(strict_types=1);

require __DIR__ . '/lib/bootstrap.php';
require __DIR__ . '/lib/validate.php';
$RESOURCES = require __DIR__ . '/lib/resources.php';

const TRIP_FIELDS = [
    'name'        => ['type' => 'string', 'max' => 120, 'required' => true, 'label' => 'nombre'],
    'description' => ['type' => 'text'],
    'start_date'  => ['type' => 'date'],
    'end_date'    => ['type' => 'date'],
    'cover'       => ['type' => 'string', 'max' => 30],
    // NULL = foto automática del destino · 'none' = solo color · URL de Wikimedia = foto elegida
    'cover_photo' => ['type' => 'string', 'max' => 600],
    'emoji'       => ['type' => 'string', 'max' => 16],
    'currency'    => ['type' => 'currency', 'default' => 'MXN'],
    // Presupuesto total en la moneda principal (opcional)
    'budget'      => ['type' => 'decimal', 'min' => 0],
    // Presupuesto por día en la moneda principal (opcional)
    'daily_budget' => ['type' => 'decimal', 'min' => 0],
    // Presupuesto por persona (JSON): {"7":{"total":500,"daily":50}} · NULL = presupuesto del grupo
    'member_budgets' => ['type' => 'text'],
];

$user = require_user();
$uid = (int) $user['id'];
$method = request_method();

function trip_members_of(int $tripId): array
{
    return array_map(static fn ($m) => [
        'id'        => (int) $m['id'],
        'name'      => $m['name'],
        'email'     => $m['email'],
        'color'     => $m['color'],
        'role'      => $m['role'],
        'joined_at' => $m['joined_at'],
    ], q_all(
        'SELECT u.id, u.name, u.email, u.color, m.role, m.joined_at
           FROM trip_members m JOIN users u ON u.id = m.user_id
          WHERE m.trip_id = ? ORDER BY m.role = \'owner\' DESC, m.joined_at',
        [$tripId]
    ));
}

function validate_cover_photo(array $t): void
{
    $p = $t['cover_photo'] ?? null;
    if ($p !== null && $p !== 'none' && !preg_match('~^https://(upload|thumb)\.wikimedia\.org/[^\s"\'<>]+$~', (string) $p)) {
        fail('La foto de portada no es válida', 422, ['field' => 'cover_photo']);
    }
}

/** Deja solo integrantes del viaje con montos válidos; sin ninguno → NULL (presupuesto del grupo) */
function normalize_member_budgets(?string $raw, int $tripId): ?string
{
    if ($raw === null || trim($raw) === '') {
        return null;
    }
    $j = json_decode($raw, true);
    if (!is_array($j)) {
        fail('El presupuesto por persona no es válido', 422, ['field' => 'member_budgets']);
    }
    $ids = array_map('intval', array_column(q_all('SELECT user_id FROM trip_members WHERE trip_id = ?', [$tripId]), 'user_id'));
    $out = [];
    foreach ($j as $k => $v) {
        $mid = (int) $k;
        if (!in_array($mid, $ids, true) || !is_array($v)) {
            continue;
        }
        $row = [];
        foreach (['total', 'daily'] as $f) {
            if (isset($v[$f]) && is_numeric($v[$f]) && (float) $v[$f] > 0 && (float) $v[$f] < 9_999_999_999) {
                $row[$f] = round((float) $v[$f], 2);
            }
        }
        if ($row) {
            $out[(string) $mid] = $row;
        }
    }
    return $out ? json_encode($out) : null;
}

function validate_trip_dates(array $t): void
{
    if (!empty($t['start_date']) && !empty($t['end_date']) && $t['end_date'] < $t['start_date']) {
        fail('La fecha de regreso no puede ser antes de la salida', 422, ['field' => 'end_date']);
    }
}

function delete_dir(string $dir): void
{
    if (!is_dir($dir)) {
        return;
    }
    foreach (scandir($dir) ?: [] as $f) {
        if ($f === '.' || $f === '..') {
            continue;
        }
        $p = "$dir/$f";
        is_dir($p) ? delete_dir($p) : @unlink($p);
    }
    @rmdir($dir);
}

switch ($method) {
    case 'GET': {
        $id = query_int('id', false);

        if ($id === null) {
            $trips = q_all(
                'SELECT t.*, m.role FROM trips t
                   JOIN trip_members m ON m.trip_id = t.id AND m.user_id = ?
                  ORDER BY t.start_date IS NULL, t.start_date DESC, t.id DESC',
                [$uid]
            );
            foreach ($trips as &$t) {
                $tid = (int) $t['id'];
                $t['members'] = trip_members_of($tid);
                $t['destinations'] = q_all(
                    'SELECT country_code, city FROM destinations WHERE trip_id = ? ORDER BY start_date IS NULL, start_date, sort_order, id',
                    [$tid]
                );
                $t['counts'] = q_one(
                    'SELECT (SELECT COUNT(*) FROM flights WHERE trip_id = :a) AS flights,
                            (SELECT COUNT(*) FROM places WHERE trip_id = :b) AS places,
                            (SELECT COUNT(*) FROM activities WHERE trip_id = :c) AS activities',
                    ['a' => $tid, 'b' => $tid, 'c' => $tid]
                );
                $t['counts'] = array_map('intval', $t['counts']);
            }
            unset($t);
            json_out($trips);
        }

        // Viaje completo
        $membership = require_trip_role($id, $user, 'viewer');
        $trip = q_one('SELECT * FROM trips WHERE id = ?', [$id]);
        $bundle = [
            'trip'        => $trip,
            'role'        => $membership['role'],
            'members'     => trip_members_of($id),
            'max_members' => (int) config('max_trip_members'),
        ];
        foreach ($RESOURCES as $key => $def) {
            $rows = q_all("SELECT * FROM `{$def['table']}` WHERE trip_id = ? ORDER BY {$def['order']}", [$id]);
            $bundle[$key] = array_map(
                static fn ($r) => cast_row($r, $def['floats'] ?? [], $def['bools'] ?? []),
                $rows
            );
        }
        $bundle['documents'] = q_all(
            'SELECT id, trip_id, category, label, entity_type, entity_id, original_name, mime, size_bytes, uploaded_by, created_at
               FROM documents WHERE trip_id = ? ORDER BY created_at DESC, id DESC',
            [$id]
        );
        $bundle['activity'] = q_all(
            'SELECT l.id, l.user_id, u.name AS user_name, u.color AS user_color, l.action, l.entity_type, l.entity_id, l.summary, l.created_at
               FROM activity_log l LEFT JOIN users u ON u.id = l.user_id
              WHERE l.trip_id = ? ORDER BY l.created_at DESC, l.id DESC LIMIT 200',
            [$id]
        );
        $bundle['invites'] = $membership['role'] === 'owner'
            ? q_all(
                'SELECT id, code, role, created_at, expires_at FROM trip_invites
                  WHERE trip_id = ? AND used_by IS NULL AND expires_at > UTC_TIMESTAMP() ORDER BY id DESC',
                [$id]
            )
            : [];
        json_out($bundle);
    }

    case 'POST': {
        $data = validate_fields(TRIP_FIELDS, body(), 0, false);
        unset($data['member_budgets']);
        validate_trip_dates($data);
        validate_cover_photo($data);
        $data['owner_id'] = $uid;
        $cols = array_keys($data);
        $pdo = db();
        $pdo->beginTransaction();
        q(
            sprintf('INSERT INTO trips (%s) VALUES (%s)', implode(', ', $cols), implode(', ', array_fill(0, count($cols), '?'))),
            array_values($data)
        );
        $id = (int) $pdo->lastInsertId();
        q('INSERT INTO trip_members (trip_id, user_id, role) VALUES (?, ?, ?)', [$id, $uid, 'owner']);
        log_activity($id, $uid, 'create', 'trip', $id, "creó el viaje «{$data['name']}»");
        $pdo->commit();
        json_out(q_one('SELECT * FROM trips WHERE id = ?', [$id]), 201);
    }

    case 'PUT': {
        $id = query_int('id');
        require_trip_role($id, $user, 'editor');
        $current = q_one('SELECT * FROM trips WHERE id = ?', [$id]);
        $data = validate_fields(TRIP_FIELDS, body(), $id, true);
        validate_trip_dates(array_merge($current, $data));
        validate_cover_photo($data);
        if (array_key_exists('member_budgets', $data)) {
            $data['member_budgets'] = normalize_member_budgets($data['member_budgets'], $id);
        }
        if ($data) {
            $sets = implode(', ', array_map(static fn ($c) => "`$c` = ?", array_keys($data)));
            q("UPDATE trips SET $sets WHERE id = ?", [...array_values($data), $id]);
            log_activity($id, $uid, 'update', 'trip', $id, 'actualizó los datos del viaje');
        }
        json_out(q_one('SELECT * FROM trips WHERE id = ?', [$id]));
    }

    case 'DELETE': {
        $id = query_int('id');
        require_trip_role($id, $user, 'owner');
        q('DELETE FROM trips WHERE id = ?', [$id]);
        delete_dir(rtrim((string) config('storage_path'), '/\\') . '/uploads/' . $id);
        json_out(['ok' => true]);
    }
}

fail('Método no permitido', 405);
