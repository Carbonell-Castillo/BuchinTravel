<?php
/**
 * Asistente con Claude.
 *   GET  ai.php?action=status[&trip_id=1]   → ¿hay key disponible? (propia o compartida)
 *   POST ai.php?action=save_key   {api_key, share}
 *   POST ai.php?action=share      {share}
 *   POST ai.php?action=delete_key
 *   POST ai.php?action=chat       {trip_id, today, messages:[{role, content}], document_ids?[]}  → reply, propuestas y reservas de los adjuntos
 *   POST ai.php?action=route      {trip_id, activity_id, from?}   → pasos para llegar a una actividad
 *   POST ai.php?action=extract    {trip_id, document_id | document_ids[]}   → datos de boletos/reservas (hasta 8 archivos)
 *   POST ai.php?action=place_info {trip_id, activity_id? | place_id?, today}
 */
declare(strict_types=1);

require __DIR__ . '/lib/bootstrap.php';
require __DIR__ . '/lib/ai.php';

ai_boot();
$user = require_user();
$uid = (int) $user['id'];
$action = (string) ($_GET['action'] ?? '');
$method = request_method();

const AI_CATEGORIES = ['food', 'cafe', 'bar', 'sight', 'museum', 'nature', 'shopping', 'tour', 'transport', 'luggage', 'restroom', 'other'];

function valid_date(?string $s): ?string
{
    return is_string($s) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $s) && checkdate((int) substr($s, 5, 2), (int) substr($s, 8, 2), (int) substr($s, 0, 4)) ? $s : null;
}

function today_from(array $b): string
{
    return valid_date($b['today'] ?? null) ?? gmdate('Y-m-d');
}

const AI_TRAIN_MODES = ['train', 'highspeed', 'bus', 'ferry', 'other'];
const AI_STEP_MODES = ['walk', 'metro', 'train', 'bus', 'taxi', 'ferry', 'car', 'other'];

/**
 * Carga documentos del viaje como bloques para Claude ("Archivo N: «nombre»" + imagen/PDF).
 * Devuelve [filas de documentos, bloques].
 */
function ai_doc_blocks(int $tripId, array $ids): array
{
    $ids = array_values(array_filter(array_unique(array_map('intval', $ids)), static fn ($i) => $i > 0));
    if (count($ids) > 8) {
        fail('Puedes leer hasta 8 archivos a la vez', 422);
    }
    $docs = [];
    $blocks = [];
    $bytes = 0;
    foreach ($ids as $i => $id) {
        $doc = q_one('SELECT * FROM documents WHERE id = ? AND trip_id = ?', [$id, $tripId]) ?? fail('El documento no existe', 404);
        $path = rtrim((string) config('storage_path'), '/\\') . "/uploads/{$tripId}/{$doc['stored_name']}";
        if (!is_file($path)) {
            fail("El archivo «{$doc['original_name']}» ya no está en el servidor", 404);
        }
        $bytes += filesize($path);
        if ($bytes > 24 * 1024 * 1024) {
            fail('Los archivos juntos pesan demasiado para leerlos de una vez (máx. 24 MB). Intenta con menos.', 413);
        }
        $data = base64_encode((string) file_get_contents($path));
        if ($doc['mime'] === 'application/pdf') {
            $block = ['type' => 'document', 'source' => ['type' => 'base64', 'mediaType' => 'application/pdf', 'data' => $data]];
        } elseif (in_array($doc['mime'], ['image/jpeg', 'image/png', 'image/gif', 'image/webp'], true)) {
            $block = ['type' => 'image', 'source' => ['type' => 'base64', 'mediaType' => $doc['mime'], 'data' => $data]];
        } else {
            fail("Claude puede leer PDF y fotos JPG, PNG o WEBP. «{$doc['original_name']}» no se puede leer (convierte la foto HEIC a JPG).", 415);
        }
        $n = $i + 1;
        $blocks[] = ['type' => 'text', 'text' => "Archivo {$n}: «{$doc['original_name']}»"];
        $blocks[] = $block;
        $docs[] = $doc;
    }
    return [$docs, $blocks];
}

/** Objeto JSON Schema estricto (todos los campos requeridos) */
function ai_obj(array $props): array
{
    return ['type' => 'object', 'properties' => $props, 'required' => array_keys($props), 'additionalProperties' => false];
}

/** Esquemas de vuelos, trenes, hospedajes, entradas y pasos de ruta (compartidos por extract y chat) */
function ai_booking_schemas(): array
{
    $str = ['type' => 'string'];
    $file = ['type' => 'integer', 'description' => 'Número del archivo de donde sale (1 si solo hay uno; 0 si no viene de un archivo)'];
    // Pasajeros en una lista plana (no anidada en cada vuelo/tren): mantiene chico el esquema
    $passenger = ai_obj([
        'kind' => ['type' => 'string', 'enum' => ['flight', 'train']],
        'index' => ['type' => 'integer', 'description' => 'Posición (1, 2, 3…) del vuelo o tren en su lista'],
        'name' => ['type' => 'string', 'description' => 'Nombre del pasajero tal como aparece'],
        'seat' => ['type' => 'string', 'description' => 'Asiento o vacío'],
        'car' => ['type' => 'string', 'description' => 'Coche/vagón (trenes) o vacío'],
        'file' => ['type' => 'integer', 'description' => 'Archivo con el boleto o pase de ESTA persona (0 si no tiene uno propio)'],
    ]);
    // Pagos en una lista plana: el total de cada boleto/reserva/recibo, para registrarlo como gasto
    // (solo texto, sin enums ni enteros: el esquema completo de extract está al límite de tamaño)
    $payment = ai_obj([
        'ref' => ['type' => 'string', 'description' => 'A qué corresponde: "flight N", "train N", "lodging N" o "entry N" (N = posición en su lista, desde 1); "other" si es un recibo o compra suelta'],
        'concept' => ['type' => 'string', 'description' => 'Qué se pagó, breve: "Vuelo MEX-NRT", "Entradas teamLab x2", "Cena en Ichiran"'],
        'amount' => ['type' => 'string', 'description' => 'Total pagado como número sin símbolo ni separador de miles (p. ej. 7600 o 1234.50)'],
        'currency' => ['type' => 'string', 'description' => 'Código ISO de 3 letras (JPY, MXN, EUR…)'],
        'paid_on' => ['type' => 'string', 'description' => 'Fecha de compra o pago YYYY-MM-DD, o vacío'],
    ]);
    return [
        'payment' => $payment,
        'flight' => ai_obj([
            'airline' => $str, 'flight_number' => $str,
            'from_code' => ['type' => 'string', 'description' => 'Código IATA de 3 letras'], 'from_city' => $str,
            'to_code' => ['type' => 'string', 'description' => 'Código IATA de 3 letras'], 'to_city' => $str,
            'depart_at' => ['type' => 'string', 'description' => 'YYYY-MM-DDTHH:MM hora local de salida'],
            'arrive_at' => ['type' => 'string', 'description' => 'YYYY-MM-DDTHH:MM hora local de llegada o vacío'],
            'terminal' => $str,
            'seats' => ['type' => 'string', 'description' => 'Todos los asientos juntos, p. ej. "23A, 23B"'],
            'booking_ref' => $str,
            'notes' => ['type' => 'string', 'description' => 'Puerta, equipaje, clase, escalas u otros datos útiles'],
            'file' => $file,
        ]),
        'train' => ai_obj([
            // Texto (no enum) para no pasar el límite de tamaño del esquema; se valida al limpiar
            'mode' => ['type' => 'string', 'description' => 'Uno de: train, highspeed (tren bala: Shinkansen, AVE, KTX, TGV…), bus, ferry, other'],
            'operator' => ['type' => 'string', 'description' => 'Compañía: JR East, Renfe, Korail…'],
            'number' => ['type' => 'string', 'description' => 'Nombre o número del tren/bus: Nozomi 225, AVE 03061…'],
            'from_station' => $str, 'from_city' => $str, 'to_station' => $str, 'to_city' => $str,
            'depart_at' => ['type' => 'string', 'description' => 'YYYY-MM-DDTHH:MM hora local de salida'],
            'arrive_at' => ['type' => 'string', 'description' => 'YYYY-MM-DDTHH:MM hora local de llegada o vacío'],
            'platform' => ['type' => 'string', 'description' => 'Andén/vía o vacío'],
            'seat_class' => ['type' => 'string', 'description' => 'Clase: Turista, Green Car, Primera…'],
            'booking_ref' => $str, 'notes' => $str,
            'file' => $file,
        ]),
        'passenger' => $passenger,
        'lodging' => ai_obj([
            'name' => $str, 'address' => $str,
            'check_in' => ['type' => 'string', 'description' => 'YYYY-MM-DDTHH:MM o vacío'],
            'check_out' => ['type' => 'string', 'description' => 'YYYY-MM-DDTHH:MM o vacío'],
            'confirmation' => $str, 'phone' => $str,
            'notes' => $str,
            'file' => $file,
        ]),
        'entry' => ai_obj([
            'title' => ['type' => 'string', 'description' => 'Nombre del lugar o evento de la entrada'],
            'category' => ['type' => 'string', 'description' => 'Uno de: food, cafe, bar, sight, museum, nature, shopping, tour, transport, other'],
            'day' => ['type' => 'string', 'description' => 'YYYY-MM-DD o vacío'],
            'start_time' => ['type' => 'string', 'description' => 'HH:MM o vacío'],
            'address' => $str,
            'notes' => ['type' => 'string', 'description' => 'Número de boleto, personas, puerta de acceso, etc.'],
            'file' => $file,
        ]),
        'step' => ai_obj([
            'mode' => ['type' => 'string', 'enum' => AI_STEP_MODES, 'description' => 'walk a pie, metro (metro/subway/tranvía), train (tren de cercanías/JR), bus, taxi (taxi/Uber), ferry, car, other'],
            'from' => ['type' => 'string', 'description' => 'Dónde empieza el tramo (estación, parada, lugar)'],
            'to' => ['type' => 'string', 'description' => 'Dónde termina el tramo'],
            'line' => ['type' => 'string', 'description' => 'Línea, número de bus o dirección (p. ej. "Línea Ginza hacia Asakusa") o vacío'],
            'minutes' => ['type' => 'integer', 'description' => 'Duración aproximada en minutos (0 si no sabes)'],
            'notes' => ['type' => 'string', 'description' => 'Salida/andén, transbordo, costo aproximado, consejo; breve'],
        ]),
    ];
}

/** Normaliza vuelos/trenes/hospedajes/entradas que devolvió Claude; `file` → document_id */
function ai_clean_bookings(array $out, array $docIds): array
{
    $clean = static fn ($v) => is_string($v) ? trim($v) : '';
    $src = static fn ($v) => $docIds && (int) $v > 0 ? $docIds[max(0, min(count($docIds) - 1, ((int) $v) - 1))] : null;
    $dt = static fn ($v) => preg_match('/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/', (string) $v) ? substr(str_replace(' ', 'T', (string) $v), 0, 16) : null;
    // Pasajeros (lista plana) → por vuelo/tren según su posición
    $byLeg = ['flight' => [], 'train' => []];
    foreach (array_slice((array) ($out['passengers'] ?? []), 0, 40) as $p) {
        $name = mb_substr($clean($p['name'] ?? ''), 0, 80);
        $kind = ($p['kind'] ?? '') === 'train' ? 'train' : 'flight';
        if ($name === '') {
            continue;
        }
        $byLeg[$kind][max(1, (int) ($p['index'] ?? 1))][] = [
            'name' => $name,
            'seat' => mb_strtoupper(mb_substr($clean($p['seat'] ?? ''), 0, 20)),
            'car' => mb_substr($clean($p['car'] ?? ''), 0, 20),
            'seat_class' => '',
            'ticket_number' => '',
            'document_id' => $src($p['file'] ?? 0),
        ];
    }
    $pax = static fn (string $kind, int $i) => $byLeg[$kind][$i + 1] ?? [];

    // Pagos (lista plana) → precio de cada vuelo/tren/hospedaje/entrada, o gasto suelto
    $prices = ['flight' => [], 'train' => [], 'lodging' => [], 'entry' => []];
    $loose = [];
    foreach (array_slice((array) ($out['payments'] ?? []), 0, 30) as $p) {
        $amount = str_replace([',', ' '], '', $clean($p['amount'] ?? ''));
        $cur = strtoupper($clean($p['currency'] ?? ''));
        if (!is_numeric($amount) || (float) $amount <= 0 || !preg_match('/^[A-Z]{3}$/', $cur)) {
            continue;
        }
        $price = [
            'amount' => round((float) $amount, 2),
            'currency' => $cur,
            'paid_on' => valid_date($clean($p['paid_on'] ?? '')),
            'concept' => mb_substr($clean($p['concept'] ?? ''), 0, 120),
            'document_id' => null,
        ];
        $kind = 'other';
        $index = 0;
        if (preg_match('/^(flight|train|lodging|entry)\s*#?\s*(\d+)/i', $clean($p['ref'] ?? ''), $m)) {
            $kind = strtolower($m[1]);
            $index = (int) $m[2];
        }
        if (isset($prices[$kind]) && $index > 0) {
            $prices[$kind][$index] = $price;
        } else {
            $loose[] = $price;
        }
    }
    $price = static fn (string $kind, int $i) => $prices[$kind][$i + 1] ?? null;

    $flights = (array) ($out['flights'] ?? []);
    $trains = (array) ($out['trains'] ?? []);
    $lodgings = (array) ($out['lodgings'] ?? []);
    $entries = (array) ($out['entries'] ?? []);
    return [
        'expenses' => $loose,
        'flights' => array_values(array_filter(array_map(static fn ($f, $i) => [
            'airline' => $clean($f['airline'] ?? ''), 'flight_number' => strtoupper($clean($f['flight_number'] ?? '')),
            'from_code' => strtoupper(mb_substr($clean($f['from_code'] ?? ''), 0, 8)), 'from_city' => $clean($f['from_city'] ?? ''),
            'to_code' => strtoupper(mb_substr($clean($f['to_code'] ?? ''), 0, 8)), 'to_city' => $clean($f['to_city'] ?? ''),
            'depart_at' => $dt($f['depart_at'] ?? ''), 'arrive_at' => $dt($f['arrive_at'] ?? ''),
            'terminal' => $clean($f['terminal'] ?? ''), 'gate' => $clean($f['gate'] ?? ''), 'seats' => $clean($f['seats'] ?? ''),
            'booking_ref' => strtoupper($clean($f['booking_ref'] ?? '')), 'baggage' => $clean($f['baggage'] ?? ''), 'notes' => $clean($f['notes'] ?? ''),
            'passengers' => $pax('flight', (int) $i),
            'price' => $price('flight', (int) $i),
            'document_id' => $src($f['file'] ?? 1),
        ], $flights, array_keys($flights)), static fn ($f) => $f['from_code'] !== '' || $f['to_code'] !== '')),
        'trains' => array_values(array_filter(array_map(static fn ($t, $i) => [
            'mode' => in_array($t['mode'] ?? '', AI_TRAIN_MODES, true) ? $t['mode'] : 'train',
            'operator' => $clean($t['operator'] ?? ''), 'number' => $clean($t['number'] ?? ''),
            'from_station' => $clean($t['from_station'] ?? ''), 'from_city' => $clean($t['from_city'] ?? ''),
            'to_station' => $clean($t['to_station'] ?? ''), 'to_city' => $clean($t['to_city'] ?? ''),
            'depart_at' => $dt($t['depart_at'] ?? ''), 'arrive_at' => $dt($t['arrive_at'] ?? ''),
            'platform' => $clean($t['platform'] ?? ''),
            // Coche y asientos: de los pasajeros (o de lo que venga, si se pidió así)
            'car' => $clean($t['car'] ?? '') ?: (count(array_unique(array_filter(array_column($pax('train', (int) $i), 'car')))) === 1 ? (string) array_values(array_filter(array_column($pax('train', (int) $i), 'car')))[0] : ''),
            'seats' => $clean($t['seats'] ?? '') ?: implode(', ', array_filter(array_column($pax('train', (int) $i), 'seat'))),
            'seat_class' => $clean($t['seat_class'] ?? ''), 'booking_ref' => strtoupper($clean($t['booking_ref'] ?? '')), 'notes' => $clean($t['notes'] ?? ''),
            'passengers' => $pax('train', (int) $i),
            'price' => $price('train', (int) $i),
            'document_id' => $src($t['file'] ?? 1),
        ], $trains, array_keys($trains)), static fn ($t) => $t['from_station'] !== '' || $t['to_station'] !== '')),
        'lodgings' => array_values(array_filter(array_map(static fn ($l, $i) => [
            'name' => $clean($l['name'] ?? ''), 'address' => $clean($l['address'] ?? ''),
            'check_in' => $dt($l['check_in'] ?? ''), 'check_out' => $dt($l['check_out'] ?? ''),
            'confirmation' => $clean($l['confirmation'] ?? ''), 'phone' => $clean($l['phone'] ?? ''),
            'cost' => $price('lodging', (int) $i)['amount'] ?? null,
            'currency' => $price('lodging', (int) $i)['currency'] ?? '', 'notes' => $clean($l['notes'] ?? ''),
            'price' => $price('lodging', (int) $i),
            'document_id' => $src($l['file'] ?? 1),
        ], $lodgings, array_keys($lodgings)), static fn ($l) => $l['name'] !== '')),
        'entries' => array_values(array_filter(array_map(static fn ($e, $i) => [
            'title' => $clean($e['title'] ?? ''),
            'category' => in_array($e['category'] ?? '', AI_CATEGORIES, true) ? $e['category'] : 'tour',
            'day' => valid_date($clean($e['day'] ?? '')), 'start_time' => preg_match('/^\d{1,2}:\d{2}$/', $clean($e['start_time'] ?? '')) ? $clean($e['start_time']) : null,
            'address' => $clean($e['address'] ?? ''), 'notes' => $clean($e['notes'] ?? ''),
            'price' => $price('entry', (int) $i),
            'document_id' => $src($e['file'] ?? 1),
        ], $entries, array_keys($entries)), static fn ($e) => $e['title'] !== '')),
    ];
}

/** Lee boletos y reservaciones de los archivos (vuelos, trenes con pasajeros, hospedajes, entradas) */
function ai_extract_docs(string $key, array $docs, array $blocks): array
{
    $multi = count($docs) > 1;
    $sc = ai_booking_schemas();
    $msg = ai_create($key, [
        'maxTokens' => 16000,
        'messages' => [[
            'role' => 'user',
            'content' => [
                ...$blocks,
                ['type' => 'text', 'text' => ($multi
                    ? 'Estos ' . count($docs) . ' archivos (capturas, PDFs o fotos) son parte del mismo viaje. Extrae los datos de TODOS los vuelos (cada tramo por separado), trenes/buses/ferris (cada tramo por separado), hospedajes y entradas o boletos a lugares/eventos que contengan. Si el mismo vuelo, tren, hospedaje o entrada aparece en varios archivos (p. ej. un pase de abordar por persona), inclúyelo UNA sola vez combinando los datos, y en file pon el archivo con más información. En summary describe en una frase en español qué contienen los archivos.'
                    : 'Este archivo es parte de un viaje. Extrae los datos de TODOS los vuelos (cada tramo por separado), trenes/buses/ferris (cada tramo por separado), hospedajes y entradas o boletos a lugares/eventos que contenga. En summary describe en una frase en español qué es el documento.')
                    . ' En passengers pon a cada persona con nombre que aparezca en un vuelo o tren: kind (flight/train), index (posición de ese vuelo o tren en su lista, empezando en 1), su asiento, su coche y el archivo con SU boleto o pase.'
                    . ' En payments pon el TOTAL pagado que aparezca (precio, total, importe, amount, 合計, 金額…) con su moneda: ref "flight N", "train N", "lodging N" o "entry N" si es de un vuelo, tren, hospedaje o entrada de las listas; ref "other" si es un recibo o compra suelta (restaurante, tienda, taxi). Si un mismo total cubre varios tramos, ponlo una sola vez en el primero. Solo montos que aparezcan escritos: nunca los estimes.'
                    . ' Usa la hora local tal como aparece. Deja en cadena vacía lo que no aparezca; no inventes datos.'],
            ],
        ]],
        'outputConfig' => [
            'effort' => 'medium',
            'format' => [
                'type' => 'json_schema',
                'schema' => ai_obj([
                    'summary' => ['type' => 'string'],
                    'flights' => ['type' => 'array', 'items' => $sc['flight']],
                    'trains' => ['type' => 'array', 'items' => $sc['train']],
                    'passengers' => ['type' => 'array', 'items' => $sc['passenger']],
                    'lodgings' => ['type' => 'array', 'items' => $sc['lodging']],
                    'entries' => ['type' => 'array', 'items' => $sc['entry']],
                    'payments' => ['type' => 'array', 'items' => $sc['payment']],
                ]),
            ],
        ],
    ]);
    $out = ai_json($msg);
    $docIds = array_map(static fn ($d) => (int) $d['id'], $docs);
    return [
        'summary' => trim((string) ($out['summary'] ?? '')),
        'document_id' => $docIds[0],
        'document_ids' => $docIds,
        ...ai_clean_bookings($out, $docIds),
    ];
}

/** Pasos de ruta limpios */
function ai_clean_steps($steps): array
{
    $c = static fn ($v, int $max) => mb_substr(trim(is_string($v) ? $v : ''), 0, $max);
    return array_values(array_filter(array_map(static fn ($s) => [
        'mode' => in_array($s['mode'] ?? '', AI_STEP_MODES, true) ? $s['mode'] : 'other',
        'from' => $c($s['from'] ?? '', 120),
        'to' => $c($s['to'] ?? '', 120),
        'line' => $c($s['line'] ?? '', 120),
        'minutes' => max(0, min(600, (int) ($s['minutes'] ?? 0))) ?: null,
        'notes' => $c($s['notes'] ?? '', 300),
    ], is_array($steps) ? array_slice($steps, 0, 12) : []), static fn ($s) => $s['from'] !== '' || $s['to'] !== ''));
}

/* ------------------------------ Estado ------------------------------ */
if ($action === 'status' && $method === 'GET') {
    $tripId = query_int('trip_id', false);
    if ($tripId) {
        require_trip_role($tripId, $user, 'viewer');
    }
    $own = ai_key_row($uid);
    $avail = ai_key_for($uid, $tripId);
    json_out([
        'model'      => ai_model(),
        'own_key'    => $own ? ['hint' => $own['key_hint'], 'share' => (bool) $own['share_with_trips'], 'valid' => ai_decrypt($own['key_enc']) !== null] : null,
        'available'  => (bool) $avail,
        'shared_by'  => $avail && $avail['owner_id'] !== $uid ? $avail['owner_name'] : null,
    ]);
}

if ($method !== 'POST') {
    fail('Método no permitido', 405);
}
$b = body();

/* ---------------------------- Guardar key --------------------------- */
if ($action === 'save_key') {
    $key = trim((string) ($b['api_key'] ?? ''));
    if (!preg_match('/^sk-ant-[A-Za-z0-9_\-]{20,}$/', $key)) {
        fail('Esa no parece una API key de Anthropic (empieza con sk-ant-…)', 422, ['field' => 'api_key']);
    }
    // Comprueba que la key funciona y tiene acceso al modelo (no consume tokens)
    ai_guard(static fn () => ai_client($key)->models->retrieve(ai_model()));
    $share = filter_var($b['share'] ?? true, FILTER_VALIDATE_BOOLEAN) ? 1 : 0;
    $hint = substr($key, 0, 7) . '…' . substr($key, -4);
    q(
        'INSERT INTO user_ai_keys (user_id, key_enc, key_hint, share_with_trips) VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE key_enc = VALUES(key_enc), key_hint = VALUES(key_hint), share_with_trips = VALUES(share_with_trips)',
        [$uid, ai_encrypt($key), $hint, $share]
    );
    json_out(['ok' => true, 'hint' => $hint, 'share' => (bool) $share]);
}

if ($action === 'share') {
    q('UPDATE user_ai_keys SET share_with_trips = ? WHERE user_id = ?', [filter_var($b['share'] ?? false, FILTER_VALIDATE_BOOLEAN) ? 1 : 0, $uid]);
    json_out(['ok' => true]);
}

if ($action === 'delete_key') {
    q('DELETE FROM user_ai_keys WHERE user_id = ?', [$uid]);
    json_out(['ok' => true]);
}

/* ------------------------------- Chat ------------------------------- */
if ($action === 'chat') {
    $tripId = body_int($b, 'trip_id');
    require_trip_role($tripId, $user, 'viewer');
    $key = ai_require_key($uid, $tripId)['key'];

    $raw = is_array($b['messages'] ?? null) ? array_slice($b['messages'], -24) : [];
    $messages = [];
    $total = 0;
    foreach ($raw as $m) {
        $role = ($m['role'] ?? '') === 'assistant' ? 'assistant' : 'user';
        $content = trim((string) ($m['content'] ?? ''));
        if ($content === '') {
            continue;
        }
        if (mb_strlen($content) > 6000) {
            fail('Uno de los mensajes es demasiado largo (máx. 6000 caracteres).', 422);
        }
        $total += mb_strlen($content);
        $messages[] = ['role' => $role, 'content' => $content];
    }
    while ($messages && $messages[0]['role'] !== 'user') {
        array_shift($messages);
    }
    if (!$messages || end($messages)['role'] !== 'user') {
        fail('Escribe tu pregunta', 422);
    }
    if ($total > 60000) {
        fail('La conversación es muy larga. Empieza una nueva.', 422);
    }

    // Archivos adjuntos al último mensaje (entradas, boletos, capturas)
    $attach = is_array($b['document_ids'] ?? null) ? $b['document_ids'] : [];
    $docs = [];
    if ($attach) {
        require_trip_role($tripId, $user, 'editor');
        [$docs, $blocks] = ai_doc_blocks($tripId, $attach);
        $last = count($messages) - 1;
        $messages[$last]['content'] = [...$blocks, ['type' => 'text', 'text' => $messages[$last]['content']]];
    }
    $docIds = array_map(static fn ($d) => (int) $d['id'], $docs);

    $me = $user['name'];
    $today = today_from($b);
    $system = [
        [
            'type' => 'text',
            'text' => <<<TXT
Eres el asistente de viaje de BuchinTravel, una app donde dos personas organizan su viaje: vuelos, trenes, hospedaje, itinerario por día, lugares guardados, boletos, notas, pendientes y gastos.

Cómo responder:
- Responde siempre en español, cálido y práctico, como un amigo que conoce bien el destino. Ve al grano.
- Usa markdown ligero: párrafos cortos, viñetas y **negritas** para lo clave. Nada de tablas.
- Basa tus respuestas en los datos del viaje que aparecen abajo. Si algo no está registrado, dilo y sugiere agregarlo.
- Las horas de vuelos, trenes, hospedaje y actividades son hora local del lugar.
- Tu conocimiento de horarios, precios y aperturas puede estar desactualizado: indícalo cuando importe y sugiere confirmarlo.
- No inventes números de reservación, confirmaciones ni datos personales.
- Tú no guardas nada directamente: lo que propongas aparece con un botón para que el usuario lo guarde. En "reply" di qué preparaste ("Te dejé lista la actividad…"), no afirmes que ya quedó guardado.

Propuestas:
- Cuando recomiendes cosas concretas que el usuario podría guardar (un restaurante o atracción, una actividad para un día, un pendiente, una nota útil), además de mencionarlas en "reply" agrégalas en "proposals" para que pueda guardarlas con un toque. Máximo 8 por respuesta.
- kind "place": lugar para guardar. "activity": algo para un día concreto del itinerario (day en YYYY-MM-DD dentro de las fechas del viaje; start_time y end_time HH:MM si aplica). "checklist": pendiente o cosa para la maleta (list "todo" o "packing"); si es algo que hay que hacer un día concreto del viaje (comprar la tarjeta de transporte al llegar, recoger entradas, hacer check-in en línea), pon ese day. "note": información útil para guardar (title + notes). "attach": guardar archivos adjuntos en algo que YA existe (target = "tipo#id" con el #id de los datos). "expense": un gasto pagado (title = concepto, amount = número sin símbolo, currency = código ISO, expense_category, day = fecha de pago si se conoce). "document": un documento importante de una persona (pasaporte, visa/ETA, identificación, seguro de viaje, licencia, vacunas): doc_kind, doc_number, passenger = nombre del titular (vacío si es de todos, p. ej. un seguro familiar), address = país emisor o aseguradora, day = fecha de vencimiento, notes = empieza con "Asistencia: " y los teléfonos de asistencia o emergencia con código de país (el principal primero), luego lo útil (cobertura, correo, WhatsApp), files = archivos del documento.
- Usa cadena vacía, 0 o lista vacía en los campos que no apliquen. En destination_city pon la ciudad del destino registrado al que pertenece, si aplica.
- route (en "activity", o en "attach" a una actividad existente): si el usuario pide cómo llegar, o la actividad está lejos o requiere transbordos, arma los pasos para llegar desde el hospedaje de ese día (o desde donde indique el usuario): un paso por tramo (caminar, metro, tren, bus, taxi…), con línea/dirección, estación de bajada/salida y minutos aproximados. Máximo 8 pasos. Si no aplica, lista vacía.
- Cambiar el itinerario: para mover, cambiar la hora o el día, renombrar o agregar notas a una actividad que YA existe usa "update" con target "activities#id" y pon el estado FINAL: title (el mismo si no cambia), day, start_time, end_time y notes (vacío = no cambia), y route si cambian los pasos para llegar. Para quitarla del itinerario usa "remove" con ese target (title = su nombre, notes = por qué). Si piden reorganizar el día, propone un "update" por cada actividad que cambie (sin empalmes y dejando tiempo para trasladarse) y explica el nuevo orden en reply.
- Lugares de servicio: "luggage" = dónde dejar o guardar la maleta (consignas, lockers de estación, servicios de guardado, el hotel antes del check-in o después del check-out); "restroom" = baños públicos. Si preguntan por eso, recomienda opciones concretas como "place" con esa categoría y address, y aclara que la app tiene "Baños cerca" y "Guardar maleta" para buscarlos en el mapa en el momento. Si el usuario te manda la ubicación de uno que conoce (enlace de Google Maps, coordenadas o dirección), propone un "place" con esa categoría, un title descriptivo ("Baño del centro comercial, piso 2"), en address el enlace o la dirección tal cual, y en notes los detalles que dé (gratis o de pago, piso, horario, precio): la app lo ubica en el mapa al guardarlo.
- Si la pregunta no amerita propuestas, deja "proposals" vacío.

Archivos adjuntos (cuando el mensaje trae "Archivo N"):
- El usuario quiere que guardes lo que contienen. Lee fechas, horas, lugar, nombres y asientos con cuidado.
- Si el archivo muestra un precio o total pagado (entradas, boletos, reservas, recibos, tickets de compra), agrega ADEMÁS una propuesta "expense" con ese monto y moneda tal como aparecen (nunca los estimes), con files del archivo. Un recibo o ticket suelto (restaurante, tienda, taxi, súper) es solo "expense". No dupliques un gasto que ya esté en GASTOS de los datos.
- Pasaportes, visas, identificaciones, pólizas de seguro, licencias o certificados (en archivo o escritos en el mensaje, p. ej. "mi pasaporte es G123 y vence en 2031") → "document" con los datos tal como aparecen. Revisa DOCUMENTOS IMPORTANTES de los datos: si esa persona ya tiene ese documento sin número o con el mismo número, la app lo completa sola al guardar (no pidas borrar nada); si ya está igual de completo, no lo propongas.
- Entradas o reservas a museos, eventos, tours, restaurantes, parques, conciertos → "activity" con el día y la hora del boleto (o los que diga el usuario), address, notes con lo útil (número de boleto, puerta, personas) y en files los números de archivo que le pertenecen. Si la actividad ya está en el itinerario (#id), usa "attach" con target "activities#id"; si el boleto trae otra hora, pon en start_time/end_time la del boleto, y si pidió cómo llegar (o lo describes en reply), pon los pasos en route: la app actualiza la actividad con eso.
- Vuelos, trenes/buses/ferris u hospedajes NUEVOS (que no están en los datos) → pon el número de esos archivos en booking_files; la app los leerá con detalle y los mostrará para guardar. Menciónalos en reply.
- Boleto o pase de UNA persona para un vuelo o tren que YA está registrado (mismo número y fecha) → "attach" con target "flights#id" o "trains#id", passenger (nombre de la persona), seat y car si aparecen.
- Si el usuario no dice el día y el archivo no lo trae, pregúntalo en reply y no inventes la fecha.
TXT,
        ],
        [
            'type' => 'text',
            'text' => "DATOS ACTUALES DEL VIAJE (fecha de hoy: {$today}; quien pregunta: {$me})\n\n" . ai_trip_context($tripId),
            'cacheControl' => ['type' => 'ephemeral'],
        ],
    ];
    // Chat del día (desde el itinerario): todo gira alrededor de ese día
    $focusDay = valid_date($b['focus_day'] ?? null);
    if ($focusDay) {
        $system[] = [
            'type' => 'text',
            'text' => "CHAT DEL DÍA {$focusDay}: el usuario abrió este chat desde el itinerario de ese día. Salvo que diga otra cosa, \"hoy\", \"el día\" o \"mi día\" se refieren a {$focusDay}: usa ese day en las propuestas, revisa sus actividades (#id), traslados, vuelos/trenes y hospedaje de esa noche, y cuando pida cambios propone \"update\"/\"remove\" sobre esas actividades. Respuestas breves: es un chat rápido en el celular.",
        ];
    }

    $sc = ai_booking_schemas();
    $proposalSchema = ai_obj([
        'kind'             => ['type' => 'string', 'enum' => ['place', 'activity', 'checklist', 'note', 'attach', 'expense', 'document', 'update', 'remove']],
        'title'            => ['type' => 'string', 'description' => 'Nombre del lugar, actividad, pendiente o título de la nota (en attach: qué se guarda)'],
        'category'         => ['type' => 'string', 'enum' => AI_CATEGORIES],
        'day'              => ['type' => 'string', 'description' => 'YYYY-MM-DD o vacío'],
        'start_time'       => ['type' => 'string', 'description' => 'HH:MM (24 h) o vacío'],
        'end_time'         => ['type' => 'string', 'description' => 'HH:MM (24 h) o vacío'],
        'address'          => ['type' => 'string', 'description' => 'Dirección o zona, o vacío'],
        'notes'            => ['type' => 'string', 'description' => 'Por qué vale la pena, qué pedir, consejos, datos del boleto (breve)'],
        'list'             => ['type' => 'string', 'enum' => ['todo', 'packing']],
        'destination_city' => ['type' => 'string'],
        'files'            => ['type' => 'array', 'items' => ['type' => 'integer'], 'description' => 'Números de los archivos adjuntos que pertenecen a esto'],
        'target'           => ['type' => 'string', 'description' => 'Solo attach, update o remove: tipo#id del registro existente, p. ej. "activities#12", "trains#3", "flights#5", "lodgings#2" o "places#8"; vacío si no aplica'],
        'passenger'        => ['type' => 'string', 'description' => 'Nombre de la persona del boleto (attach a vuelo/tren) o vacío'],
        'seat'             => ['type' => 'string'],
        'car'              => ['type' => 'string'],
        'route'            => ['type' => 'array', 'items' => $sc['step']],
        'amount'           => ['type' => 'string', 'description' => 'Solo expense: total como número sin símbolo; vacío en lo demás'],
        'currency'         => ['type' => 'string', 'description' => 'Solo expense: código ISO de 3 letras'],
        'expense_category' => ['type' => 'string', 'enum' => ['food', 'lodging', 'transport', 'flights', 'activities', 'shopping', 'souvenirs', 'other']],
        'doc_kind'         => ['type' => 'string', 'description' => 'Solo document: passport, visa, id_card, insurance, license, vaccine u other'],
        'doc_number'       => ['type' => 'string', 'description' => 'Solo document: número del pasaporte, visa, póliza…'],
    ]);
    $withFiles = (bool) $docs;
    $props = [
        'reply' => ['type' => 'string', 'description' => 'Respuesta para el usuario en markdown'],
        'proposals' => ['type' => 'array', 'items' => $proposalSchema],
    ];
    if ($withFiles) {
        // Los vuelos/trenes/hospedajes NUEVOS se leen aparte (esquema propio): aquí solo se marcan sus archivos
        $props['booking_files'] = ['type' => 'array', 'items' => ['type' => 'integer'], 'description' => 'Números de archivo con vuelos, trenes/buses/ferris u hospedajes NUEVOS (no registrados) para leerlos aparte'];
    }

    $msg = ai_create($key, [
        'maxTokens' => 16000,
        'system' => $system,
        'messages' => $messages,
        'outputConfig' => [
            'effort' => $withFiles ? 'medium' : 'low',
            'format' => ['type' => 'json_schema', 'schema' => ai_obj($props)],
        ],
    ]);
    $data = ai_json($msg);

    // Normaliza las propuestas y las vincula a destinos y registros existentes
    $dests = q_all('SELECT id, city FROM destinations WHERE trip_id = ?', [$tripId]);
    $fileIds = static fn ($list) => array_values(array_unique(array_filter(array_map(
        static fn ($n) => $docIds[(int) $n - 1] ?? null,
        is_array($list) ? $list : []
    ))));
    $time = static fn ($v) => preg_match('/^\d{1,2}:\d{2}$/', trim((string) $v)) ? str_pad(trim((string) $v), 5, '0', STR_PAD_LEFT) : null;
    $proposals = [];
    foreach (array_slice((array) ($data['proposals'] ?? []), 0, 8) as $p) {
        if (!is_array($p) || trim((string) ($p['title'] ?? '')) === '') {
            continue;
        }
        $kind = in_array($p['kind'] ?? '', ['place', 'activity', 'checklist', 'note', 'attach', 'expense', 'document', 'update', 'remove'], true) ? $p['kind'] : 'note';
        $amount = str_replace([',', ' '], '', trim((string) ($p['amount'] ?? '')));
        $currency = strtoupper(trim((string) ($p['currency'] ?? '')));
        if ($kind === 'expense' && (!is_numeric($amount) || (float) $amount <= 0 || !preg_match('/^[A-Z]{3}$/', $currency))) {
            continue; // un gasto sin monto o moneda claros no sirve
        }
        $destId = null;
        $city = mb_strtolower(trim((string) ($p['destination_city'] ?? '')));
        foreach ($dests as $d) {
            if ($city !== '' && $d['city'] && mb_strtolower($d['city']) === $city) {
                $destId = (int) $d['id'];
            }
        }
        $targetType = null;
        $targetId = 0;
        if (preg_match('/^(activities|flights|trains|lodgings|places)\s*#\s*(\d+)$/', trim((string) ($p['target'] ?? '')), $tm)) {
            $targetType = $tm[1];
            $targetId = (int) $tm[2];
        }
        if ($targetType && (!$targetId || !q_one("SELECT id FROM `$targetType` WHERE id = ? AND trip_id = ?", [$targetId, $tripId]))) {
            $targetType = null;
            $targetId = 0;
        }
        $files = $fileIds($p['files'] ?? []);
        if ($kind === 'attach' && (!$targetType || !$files)) {
            continue; // un "attach" sin destino válido o sin archivos no sirve
        }
        if (($kind === 'update' || $kind === 'remove') && $targetType !== 'activities') {
            continue; // solo se editan o quitan actividades del itinerario
        }
        $proposals[] = [
            'kind'           => $kind,
            'title'          => mb_substr(trim((string) $p['title']), 0, 160),
            'category'       => in_array($p['category'] ?? '', AI_CATEGORIES, true) ? $p['category'] : 'other',
            'day'            => valid_date($p['day'] ?? null),
            'start_time'     => $time($p['start_time'] ?? ''),
            'end_time'       => $time($p['end_time'] ?? ''),
            'address'        => mb_substr(trim((string) ($p['address'] ?? '')), 0, 255) ?: null,
            'notes'          => trim((string) ($p['notes'] ?? '')) ?: null,
            'list'           => ($p['list'] ?? '') === 'packing' ? 'packing' : 'todo',
            'destination_id' => $destId,
            'document_ids'   => $files,
            'target_type'    => $targetType,
            'target_id'      => $targetType ? $targetId : null,
            'passenger'      => mb_substr(trim((string) ($p['passenger'] ?? '')), 0, 80) ?: null,
            'seat'           => mb_strtoupper(mb_substr(trim((string) ($p['seat'] ?? '')), 0, 20)) ?: null,
            'car'            => mb_substr(trim((string) ($p['car'] ?? '')), 0, 20) ?: null,
            'route'          => ($kind === 'activity' || $targetType === 'activities') && $kind !== 'remove' ? ai_clean_steps($p['route'] ?? []) : [],
            'amount'         => $kind === 'expense' ? round((float) $amount, 2) : null,
            'currency'       => $kind === 'expense' ? $currency : null,
            'doc_kind'       => $kind === 'document' ? (in_array($p['doc_kind'] ?? '', ['passport', 'visa', 'id_card', 'insurance', 'license', 'vaccine', 'other'], true) ? $p['doc_kind'] : 'other') : null,
            'doc_number'     => $kind === 'document' ? (mb_substr(trim((string) ($p['doc_number'] ?? '')), 0, 80) ?: null) : null,
            'expense_category' => in_array($p['expense_category'] ?? '', ['food', 'lodging', 'transport', 'flights', 'activities', 'shopping', 'souvenirs', 'other'], true) ? $p['expense_category'] : 'other',
        ];
    }

    // Vuelos, trenes y hospedajes nuevos en los adjuntos: se leen con el lector de boletos
    $bookings = ['flights' => [], 'trains' => [], 'lodgings' => []];
    $bookingDocs = array_values(array_filter($docs, static fn ($d, $i) => in_array($i + 1, array_map('intval', (array) ($data['booking_files'] ?? [])), true), ARRAY_FILTER_USE_BOTH));
    if ($bookingDocs) {
        try {
            [, $bBlocks] = ai_doc_blocks($tripId, array_map(static fn ($d) => (int) $d['id'], $bookingDocs));
            $bookings = ai_extract_docs($key, $bookingDocs, $bBlocks);
        } catch (Throwable $e) {
            error_log('[BuchinTravel] Lectura de reservas en el chat: ' . $e->getMessage());
        }
    }
    // Un mismo pago no se propone dos veces: si ya viene como precio de una reserva leída, se quita la propuesta "expense"
    $seen = [];
    foreach (['flights', 'trains', 'lodgings'] as $k) {
        foreach ($bookings[$k] ?? [] as $item) {
            if (!empty($item['price'])) {
                $seen[$item['price']['currency'] . '|' . $item['price']['amount']] = true;
            }
        }
    }
    foreach ($bookings['expenses'] ?? [] as $x) {
        $seen[$x['currency'] . '|' . $x['amount']] = true;
    }
    $proposals = array_values(array_filter($proposals, static fn ($p) => $p['kind'] !== 'expense' || !isset($seen[$p['currency'] . '|' . $p['amount']])));

    json_out([
        'reply'        => (string) ($data['reply'] ?? ''),
        'proposals'    => $proposals,
        'flights'      => $bookings['flights'],
        'trains'       => $bookings['trains'],
        'lodgings'     => $bookings['lodgings'],
        'expenses'     => $bookings['expenses'] ?? [],
        'document_ids' => $docIds,
        'usage'        => ['input' => $msg->usage->inputTokens, 'output' => $msg->usage->outputTokens, 'cache_read' => $msg->usage->cacheReadInputTokens],
    ]);
}

/* ---------------------- Guía de cómo llegar (pasos) ---------------------- */
if ($action === 'route') {
    $tripId = body_int($b, 'trip_id');
    require_trip_role($tripId, $user, 'editor');
    $key = ai_require_key($uid, $tripId)['key'];
    $act = q_one('SELECT a.*, p.name AS place_name, p.address AS place_address, p.lat AS place_lat, p.lng AS place_lng FROM activities a LEFT JOIN places p ON p.id = a.place_id WHERE a.id = ? AND a.trip_id = ?', [body_int($b, 'activity_id'), $tripId])
        ?? fail('No encontré esa actividad', 404);
    $from = mb_substr(trim((string) ($b['from'] ?? '')), 0, 200);
    $day = $act['day'];
    $hotel = q_one('SELECT name, address, lat, lng FROM lodgings WHERE trip_id = ? AND DATE(check_in) <= ? AND (DATE(check_out) > ? OR check_out IS NULL) ORDER BY check_in DESC LIMIT 1', [$tripId, $day, $day]);
    $dest = q_one('SELECT city, country_code FROM destinations WHERE trip_id = ? AND start_date <= ? AND COALESCE(end_date, start_date) >= ? LIMIT 1', [$tripId, $day, $day]);
    $lat = $act['lat'] ?? $act['place_lat'];
    $lng = $act['lng'] ?? $act['place_lng'];
    $where = $act['address'] ?: ($act['place_address'] ?? '');
    if ($from === '' && $hotel) {
        $from = $hotel['name'] . ($hotel['address'] ? " ({$hotel['address']})" : '') . ($hotel['lat'] ? " [{$hotel['lat']},{$hotel['lng']}]" : '');
    }
    $prompt = "Necesito la guía paso a paso para llegar a «{$act['title']}»" . ($act['place_name'] && $act['place_name'] !== $act['title'] ? " ({$act['place_name']})" : '')
        . ($where ? ", dirección: {$where}" : '') . ($lat !== null ? " [coordenadas {$lat},{$lng}]" : '')
        . ($dest ? " en {$dest['city']} ({$dest['country_code']})" : '')
        . ", el {$day}" . ($act['start_time'] ? ' para llegar a las ' . substr((string) $act['start_time'], 0, 5) : '') . '.'
        . ($from !== '' ? " Salgo desde: {$from}." : ' No sé desde dónde salgo: asume el centro de la ciudad y dilo en tip.')
        . "\n\nDame la ruta en transporte público más práctica (o caminando si es cerca; taxi solo si no hay otra opción razonable): un paso por tramo, con línea y dirección, estación o parada de subida y bajada, salida de la estación si es importante, y minutos aproximados. Máximo 8 pasos."
        . ' En tip pon en una o dos frases lo más útil: tarjeta o pase a usar, a qué hora salir, costo aproximado. Tu información puede no estar al día: si dudas de una línea, dilo en notes.';
    $msg = ai_create($key, [
        'maxTokens' => 4000,
        'messages' => [['role' => 'user', 'content' => $prompt]],
        'outputConfig' => [
            'effort' => 'low',
            'format' => ['type' => 'json_schema', 'schema' => ai_obj([
                'from' => ['type' => 'string', 'description' => 'Punto de partida, corto (p. ej. nombre del hotel)'],
                'tip' => ['type' => 'string'],
                'steps' => ['type' => 'array', 'items' => ai_booking_schemas()['step']],
            ])],
        ],
    ]);
    $out = ai_json($msg);
    json_out([
        'from'  => mb_substr(trim((string) ($out['from'] ?? '')), 0, 120) ?: ($hotel['name'] ?? ''),
        'tip'   => mb_substr(trim((string) ($out['tip'] ?? '')), 0, 400),
        'steps' => ai_clean_steps($out['steps'] ?? []),
    ]);
}

/* ------------------- Leer un boleto o reservación ------------------- */
if ($action === 'extract') {
    $tripId = body_int($b, 'trip_id');
    require_trip_role($tripId, $user, 'editor');
    $key = ai_require_key($uid, $tripId)['key'];
    // Uno o varios archivos (p. ej. varias capturas del mismo viaje)
    $ids = isset($b['document_ids']) && is_array($b['document_ids'])
        ? array_values(array_unique(array_map('intval', $b['document_ids'])))
        : [body_int($b, 'document_id')];
    $ids = array_values(array_filter($ids, static fn ($i) => $i > 0));
    if (!$ids) {
        fail('Elige al menos un archivo', 422);
    }
    if (count($ids) > 8) {
        fail('Puedes leer hasta 8 archivos a la vez', 422);
    }
    [$docs, $blocks] = ai_doc_blocks($tripId, $ids);
    json_out(ai_extract_docs($key, $docs, $blocks));
}

/* ------------- Documentos importantes (pasaporte, visa, seguro…) ------------- */
if ($action === 'doc_extract') {
    $tripId = body_int($b, 'trip_id');
    require_trip_role($tripId, $user, 'editor');
    $key = ai_require_key($uid, $tripId)['key'];
    $ids = is_array($b['document_ids'] ?? null) ? $b['document_ids'] : [];
    if (!$ids) {
        fail('Elige al menos un archivo', 422);
    }
    [$docs, $blocks] = ai_doc_blocks($tripId, $ids);
    $docIds = array_map(static fn ($d) => (int) $d['id'], $docs);
    $members = q_all('SELECT u.id, u.name FROM trip_members m JOIN users u ON u.id = m.user_id WHERE m.trip_id = ?', [$tripId]);
    $msg = ai_create($key, [
        'maxTokens' => 4000,
        'messages' => [[
            'role' => 'user',
            'content' => [
                ...$blocks,
                ['type' => 'text', 'text' => 'Estos archivos son documentos de viaje (pasaporte, visa o ETA, identificación, póliza de seguro de viaje, licencia de conducir, certificado de vacunas u otro). '
                    . 'Extrae cada documento: tipo, nombre del titular tal como aparece, número (de pasaporte, visa, póliza…), quién lo emite (país o aseguradora), vigencia y, en seguros, el teléfono de asistencia. '
                    . 'Las personas del viaje son: ' . implode(', ', array_column($members, 'name')) . '. Si el seguro cubre a varias personas, pon holder vacío. '
                    . 'Fechas en YYYY-MM-DD. Deja vacío lo que no aparezca; no inventes datos.'],
            ],
        ]],
        'outputConfig' => [
            'effort' => 'low',
            'format' => ['type' => 'json_schema', 'schema' => ai_obj([
                'docs' => ['type' => 'array', 'items' => ai_obj([
                    'kind' => ['type' => 'string', 'enum' => ['passport', 'visa', 'id_card', 'insurance', 'license', 'vaccine', 'other']],
                    'holder' => ['type' => 'string', 'description' => 'Nombre del titular o vacío'],
                    'title' => ['type' => 'string', 'description' => 'Nombre corto si no es pasaporte: "Visa Schengen", "Seguro AXA Viaje Total"; vacío si no hace falta'],
                    'number' => ['type' => 'string'],
                    'issuer' => ['type' => 'string', 'description' => 'País emisor o aseguradora'],
                    'valid_from' => ['type' => 'string'],
                    'expires_on' => ['type' => 'string'],
                    'phone' => ['type' => 'string', 'description' => 'Teléfono de asistencia/emergencias o vacío'],
                    'notes' => ['type' => 'string', 'description' => 'Breve: qué cubre el seguro, tipo de visa, entradas permitidas…'],
                    'file' => ['type' => 'integer', 'description' => 'Número del archivo de donde sale (1 si solo hay uno)'],
                ])],
            ])],
        ],
    ]);
    $out = ai_json($msg);
    $clean = static fn ($v, int $max = 120) => mb_substr(trim(is_string($v) ? $v : ''), 0, $max);
    // Titular → integrante del viaje (por nombre o apellido)
    $match = static function (string $holder) use ($members): ?int {
        $tok = static fn (string $s) => array_filter(preg_split('/[^a-z]+/', strtolower(iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $s) ?: $s)) ?: [], static fn ($t) => strlen($t) >= 3 && !in_array($t, ['mrs', 'miss', 'mstr'], true));
        $h = $tok($holder);
        $best = null;
        $score = 0;
        foreach ($members as $m) {
            $n = count(array_intersect($tok((string) $m['name']), $h));
            if ($n > $score) {
                $best = (int) $m['id'];
                $score = $n;
            }
        }
        return $best;
    };
    $docsOut = [];
    foreach (array_slice((array) ($out['docs'] ?? []), 0, 12) as $d) {
        $kind = in_array($d['kind'] ?? '', ['passport', 'visa', 'id_card', 'insurance', 'license', 'vaccine', 'other'], true) ? $d['kind'] : 'other';
        $holder = $clean($d['holder'] ?? '', 120);
        $docsOut[] = [
            'kind' => $kind,
            'holder' => $holder,
            'member_id' => $holder !== '' ? $match($holder) : null,
            'title' => $clean($d['title'] ?? ''),
            'number' => $clean($d['number'] ?? '', 80),
            'issuer' => $clean($d['issuer'] ?? ''),
            'valid_from' => valid_date($clean($d['valid_from'] ?? '')),
            'expires_on' => valid_date($clean($d['expires_on'] ?? '')),
            'phone' => $clean($d['phone'] ?? '', 40),
            'notes' => $clean($d['notes'] ?? '', 500),
            'document_id' => $docIds[max(0, min(count($docIds) - 1, ((int) ($d['file'] ?? 1)) - 1))],
        ];
    }
    json_out(['docs' => $docsOut, 'document_ids' => $docIds]);
}

/* ------------------ Información y consejos de un lugar ------------------ */
if ($action === 'place_info') {
    $tripId = body_int($b, 'trip_id');
    require_trip_role($tripId, $user, 'viewer');
    $key = ai_require_key($uid, $tripId)['key'];

    $activity = !empty($b['activity_id']) ? q_one('SELECT * FROM activities WHERE id = ? AND trip_id = ?', [(int) $b['activity_id'], $tripId]) : null;
    $placeId = $activity['place_id'] ?? ($b['place_id'] ?? null);
    $place = $placeId ? q_one('SELECT * FROM places WHERE id = ? AND trip_id = ?', [(int) $placeId, $tripId]) : null;
    if (!$activity && !$place) {
        fail('No encontré ese lugar o actividad', 404);
    }
    $name = $place['name'] ?? $activity['title'];
    $address = $place['address'] ?? $activity['address'] ?? '';
    $lat = $place['lat'] ?? $activity['lat'] ?? null;
    $lng = $place['lng'] ?? $activity['lng'] ?? null;
    $category = $place['category'] ?? $activity['category'] ?? 'other';
    $day = $activity['day'] ?? null;
    $dest = null;
    if (!empty($place['destination_id'])) {
        $dest = q_one('SELECT city, country_code FROM destinations WHERE id = ?', [$place['destination_id']]);
    } elseif ($day) {
        $dest = q_one('SELECT city, country_code FROM destinations WHERE trip_id = ? AND start_date <= ? AND COALESCE(end_date, start_date) >= ? LIMIT 1', [$tripId, $day, $day]);
    }
    $where = trim(($dest['city'] ?? '') . ' ' . ($dest['country_code'] ?? ''));
    $hotel = $day ? q_one('SELECT name, address FROM lodgings WHERE trip_id = ? AND DATE(check_in) <= ? AND DATE(check_out) > ? LIMIT 1', [$tripId, $day, $day]) : null;

    $prompt = "Quiero visitar «{$name}»" . ($where ? " en {$where}" : '') . ($address ? " (dirección: {$address})" : '')
        . ($lat !== null ? " (coordenadas {$lat},{$lng})" : '') . " — categoría: {$category}."
        . ($day ? " Iremos el {$day}" . ($activity['start_time'] ? ' a las ' . substr($activity['start_time'], 0, 5) : '') . '.' : '')
        . ($hotel ? " Nos hospedamos en {$hotel['name']}" . ($hotel['address'] ? " ({$hotel['address']})" : '') . '.' : '')
        . "\n\nBusca en la web información actual y dame, en español y en markdown breve (máximo 200 palabras, con viñetas):"
        . "\n- Qué es y por qué vale la pena (1 línea)"
        . "\n- Horario y precio de entrada aproximados" . ($day ? ' para esa fecha (avisa si cierra ese día de la semana)' : '')
        . "\n- Si conviene comprar boletos o reservar con anticipación y dónde"
        . "\n- Cuánto tiempo dedicarle y la mejor hora para ir"
        . "\n- Cómo llegar" . ($hotel ? ' desde el hotel' : '')
        . "\n- 2 o 3 consejos prácticos" . (in_array($category, ['food', 'cafe', 'bar'], true) ? ' y qué pedir' : '')
        . "\nSi algún dato no lo puedes confirmar, dilo.";

    $base = [
        'maxTokens' => 16000,
        'messages' => [['role' => 'user', 'content' => $prompt]],
        'outputConfig' => ['effort' => 'medium'],
    ];
    $withSearch = $base + ['tools' => [['type' => 'web_search_20260209', 'name' => 'web_search', 'maxUses' => 4]]];

    try {
        $msg = ai_create($key, $withSearch);
        // La búsqueda web puede pausar el turno: se continúa hasta 3 veces
        for ($i = 0; $i < 3 && $msg->stopReason === 'pause_turn'; $i++) {
            $withSearch['messages'][] = ['role' => 'assistant', 'content' => $msg->content];
            $msg = ai_create($key, $withSearch);
        }
        $searched = true;
    } catch (HttpError $e) {
        // Si la organización tiene desactivada la búsqueda web, responde sin ella
        if (($e->extra['code'] ?? null) !== 'bad_request') {
            throw $e;
        }
        $msg = ai_create($key, $base);
        $searched = false;
    }

    json_out([
        'text' => ai_text($msg),
        'sources' => array_slice(ai_sources($msg), 0, 6),
        'web' => $searched,
    ]);
}

/* ---------------------- Checklist sugerido por Claude ---------------------- */
if ($action === 'checklist') {
    $tripId = body_int($b, 'trip_id');
    require_trip_role($tripId, $user, 'editor');
    $key = ai_require_key($uid, $tripId)['key'];
    $list = in_array($b['list'] ?? '', ['departure', 'packing', 'todo'], true) ? $b['list'] : 'packing';
    $today = today_from($b);

    $existing = q_all('SELECT list, text FROM checklist_items WHERE trip_id = ?', [$tripId]);
    $have = $existing ? implode("\n", array_map(static fn ($c) => "- [{$c['list']}] {$c['text']}", $existing)) : '(vacío)';
    $what = [
        'departure' => 'una lista de cosas por hacer ANTES DE SALIR DE CASA rumbo al aeropuerto o al viaje (la casa, trámites de último momento, celular, documentos a la mano, transporte). Usa secciones como "Casa", "Trámites", "Celular y apps", "Documentos a la mano", "Último minuto".',
        'packing'   => 'una lista de EQUIPAJE para la maleta, adaptada a los destinos, la temporada y el clima probable de esas fechas, la duración y las actividades del itinerario. Incluye el tipo de adaptador de corriente correcto para cada país. Usa secciones como "Documentos", "Dinero", "Electrónicos", "Ropa", "Higiene", "Salud", "Para las actividades".',
        'todo'      => 'una lista de PENDIENTES por organizar antes del viaje (reservas que faltan, visas o permisos de entrada, seguro, cambio de moneda, eSIM, entradas que conviene comprar con anticipación según el itinerario). Usa secciones como "Reservas", "Documentos", "Dinero", "Entradas".',
    ][$list];

    $msg = ai_create($key, [
        'maxTokens' => 16000,
        'system' => [
            ['type' => 'text', 'text' => "Eres un experto organizador de viajes. Escribes en español, con elementos cortos y accionables (máx. 60 caracteres), sin numeración ni emojis. Hoy es {$today}."],
            ['type' => 'text', 'text' => "DATOS DEL VIAJE\n\n" . ai_trip_context($tripId), 'cacheControl' => ['type' => 'ephemeral']],
        ],
        'messages' => [[
            'role' => 'user',
            'content' => "Prepara $what\n\nEntre 12 y 30 elementos. No repitas lo que ya está en sus listas:\n$have\n\nEn reason explica en una frase en qué te basaste (destinos, clima, actividades).",
        ]],
        'outputConfig' => [
            'effort' => 'low',
            'format' => [
                'type' => 'json_schema',
                'schema' => [
                    'type' => 'object',
                    'properties' => [
                        'reason' => ['type' => 'string'],
                        'items' => [
                            'type' => 'array',
                            'items' => [
                                'type' => 'object',
                                'properties' => [
                                    'section' => ['type' => 'string'],
                                    'text' => ['type' => 'string'],
                                ],
                                'required' => ['section', 'text'],
                                'additionalProperties' => false,
                            ],
                        ],
                    ],
                    'required' => ['reason', 'items'],
                    'additionalProperties' => false,
                ],
            ],
        ],
    ]);
    $data = ai_json($msg);
    $items = [];
    foreach (array_slice((array) ($data['items'] ?? []), 0, 40) as $it) {
        $text = trim((string) ($it['text'] ?? ''));
        if ($text === '') {
            continue;
        }
        $items[] = [
            'list' => $list,
            'section' => mb_substr(trim((string) ($it['section'] ?? '')), 0, 40) ?: null,
            'text' => mb_substr($text, 0, 255),
        ];
    }
    json_out(['reason' => (string) ($data['reason'] ?? ''), 'items' => $items]);
}

fail('Acción no válida', 404);
