<?php
/**
 * Asistente con Claude.
 *   GET  ai.php?action=status[&trip_id=1]   → ¿hay key disponible? (propia o compartida)
 *   POST ai.php?action=save_key   {api_key, share}
 *   POST ai.php?action=share      {share}
 *   POST ai.php?action=delete_key
 *   POST ai.php?action=chat       {trip_id, today, messages:[{role, content}]}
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

const AI_CATEGORIES = ['food', 'cafe', 'bar', 'sight', 'museum', 'nature', 'shopping', 'tour', 'transport', 'other'];

function valid_date(?string $s): ?string
{
    return is_string($s) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $s) && checkdate((int) substr($s, 5, 2), (int) substr($s, 8, 2), (int) substr($s, 0, 4)) ? $s : null;
}

function today_from(array $b): string
{
    return valid_date($b['today'] ?? null) ?? gmdate('Y-m-d');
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

    $me = $user['name'];
    $today = today_from($b);
    $system = [
        [
            'type' => 'text',
            'text' => <<<TXT
Eres el asistente de viaje de BuchinTravel, una app donde dos personas organizan su viaje: vuelos, hospedaje, itinerario por día, lugares guardados, boletos, notas, pendientes y gastos.

Cómo responder:
- Responde siempre en español, cálido y práctico, como un amigo que conoce bien el destino. Ve al grano.
- Usa markdown ligero: párrafos cortos, viñetas y **negritas** para lo clave. Nada de tablas.
- Basa tus respuestas en los datos del viaje que aparecen abajo. Si algo no está registrado, dilo y sugiere agregarlo.
- Las horas de vuelos, hospedaje y actividades son hora local del lugar.
- Tu conocimiento de horarios, precios y aperturas puede estar desactualizado: indícalo cuando importe y sugiere confirmarlo.
- No inventes números de reservación, confirmaciones ni datos personales.

Propuestas:
- Cuando recomiendes cosas concretas que el usuario podría guardar (un restaurante o atracción, una actividad para un día, un pendiente, una nota útil), además de mencionarlas en "reply" agrégalas en "proposals" para que pueda guardarlas con un toque. Máximo 6 por respuesta.
- kind "place": lugar para guardar. "activity": algo para un día concreto del itinerario (day en YYYY-MM-DD dentro de las fechas del viaje; start_time HH:MM si aplica). "checklist": pendiente o cosa para la maleta (list "todo" o "packing"). "note": información útil para guardar (title + notes).
- Usa cadena vacía en los campos que no apliquen. En destination_city pon la ciudad del destino registrado al que pertenece, si aplica.
- Si la pregunta no amerita propuestas, deja "proposals" vacío.
TXT,
        ],
        [
            'type' => 'text',
            'text' => "DATOS ACTUALES DEL VIAJE (fecha de hoy: {$today}; quien pregunta: {$me})\n\n" . ai_trip_context($tripId),
            'cacheControl' => ['type' => 'ephemeral'],
        ],
    ];

    $proposalSchema = [
        'type' => 'object',
        'properties' => [
            'kind'             => ['type' => 'string', 'enum' => ['place', 'activity', 'checklist', 'note']],
            'title'            => ['type' => 'string', 'description' => 'Nombre del lugar, actividad, pendiente o título de la nota'],
            'category'         => ['type' => 'string', 'enum' => AI_CATEGORIES],
            'day'              => ['type' => 'string', 'description' => 'YYYY-MM-DD o vacío'],
            'start_time'       => ['type' => 'string', 'description' => 'HH:MM (24 h) o vacío'],
            'address'          => ['type' => 'string', 'description' => 'Dirección o zona, o vacío'],
            'notes'            => ['type' => 'string', 'description' => 'Por qué vale la pena, qué pedir, consejos (breve)'],
            'list'             => ['type' => 'string', 'enum' => ['todo', 'packing']],
            'destination_city' => ['type' => 'string'],
        ],
        'required' => ['kind', 'title', 'category', 'day', 'start_time', 'address', 'notes', 'list', 'destination_city'],
        'additionalProperties' => false,
    ];

    $msg = ai_create($key, [
        'maxTokens' => 16000,
        'system' => $system,
        'messages' => $messages,
        'outputConfig' => [
            'effort' => 'low',
            'format' => [
                'type' => 'json_schema',
                'schema' => [
                    'type' => 'object',
                    'properties' => [
                        'reply' => ['type' => 'string', 'description' => 'Respuesta para el usuario en markdown'],
                        'proposals' => ['type' => 'array', 'items' => $proposalSchema],
                    ],
                    'required' => ['reply', 'proposals'],
                    'additionalProperties' => false,
                ],
            ],
        ],
    ]);
    $data = ai_json($msg);

    // Normaliza las propuestas y las vincula a destinos existentes
    $dests = q_all('SELECT id, city FROM destinations WHERE trip_id = ?', [$tripId]);
    $proposals = [];
    foreach (array_slice((array) ($data['proposals'] ?? []), 0, 6) as $p) {
        if (!is_array($p) || trim((string) ($p['title'] ?? '')) === '') {
            continue;
        }
        $destId = null;
        $city = mb_strtolower(trim((string) ($p['destination_city'] ?? '')));
        foreach ($dests as $d) {
            if ($city !== '' && $d['city'] && mb_strtolower($d['city']) === $city) {
                $destId = (int) $d['id'];
            }
        }
        $proposals[] = [
            'kind'           => in_array($p['kind'] ?? '', ['place', 'activity', 'checklist', 'note'], true) ? $p['kind'] : 'note',
            'title'          => mb_substr(trim((string) $p['title']), 0, 160),
            'category'       => in_array($p['category'] ?? '', AI_CATEGORIES, true) ? $p['category'] : 'other',
            'day'            => valid_date($p['day'] ?? null),
            'start_time'     => preg_match('/^\d{2}:\d{2}$/', (string) ($p['start_time'] ?? '')) ? $p['start_time'] : null,
            'address'        => mb_substr(trim((string) ($p['address'] ?? '')), 0, 255) ?: null,
            'notes'          => trim((string) ($p['notes'] ?? '')) ?: null,
            'list'           => ($p['list'] ?? '') === 'packing' ? 'packing' : 'todo',
            'destination_id' => $destId,
        ];
    }

    json_out([
        'reply'     => (string) ($data['reply'] ?? ''),
        'proposals' => $proposals,
        'usage'     => ['input' => $msg->usage->inputTokens, 'output' => $msg->usage->outputTokens, 'cache_read' => $msg->usage->cacheReadInputTokens],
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
    $docs = [];
    foreach ($ids as $id) {
        $docs[] = q_one('SELECT * FROM documents WHERE id = ? AND trip_id = ?', [$id, $tripId]) ?? fail('El documento no existe', 404);
    }

    $blocks = [];
    $bytes = 0;
    foreach ($docs as $i => $doc) {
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
    }
    $multi = count($docs) > 1;

    $str = ['type' => 'string'];
    $obj = static fn (array $props) => [
        'type' => 'object',
        'properties' => $props,
        'required' => array_keys($props),
        'additionalProperties' => false,
    ];
    $flight = $obj([
        'airline' => $str, 'flight_number' => $str,
        'from_code' => ['type' => 'string', 'description' => 'Código IATA de 3 letras'], 'from_city' => $str,
        'to_code' => ['type' => 'string', 'description' => 'Código IATA de 3 letras'], 'to_city' => $str,
        'depart_at' => ['type' => 'string', 'description' => 'YYYY-MM-DDTHH:MM hora local de salida'],
        'arrive_at' => ['type' => 'string', 'description' => 'YYYY-MM-DDTHH:MM hora local de llegada o vacío'],
        'terminal' => $str, 'gate' => $str, 'seats' => $str, 'booking_ref' => $str, 'baggage' => $str,
        'notes' => ['type' => 'string', 'description' => 'Pasajeros, clase, escalas u otros datos útiles'],
        'file' => ['type' => 'integer', 'description' => 'Número del archivo de donde sale (1 si solo hay uno)'],
    ]);
    $train = $obj([
        'mode' => ['type' => 'string', 'enum' => ['train', 'highspeed', 'bus', 'ferry', 'other'], 'description' => 'highspeed para trenes bala/alta velocidad (Shinkansen, AVE, KTX, TGV…)'],
        'operator' => ['type' => 'string', 'description' => 'Compañía: JR East, Renfe, Korail…'],
        'number' => ['type' => 'string', 'description' => 'Nombre o número del tren/bus: Nozomi 225, AVE 03061…'],
        'from_station' => $str, 'from_city' => $str, 'to_station' => $str, 'to_city' => $str,
        'depart_at' => ['type' => 'string', 'description' => 'YYYY-MM-DDTHH:MM hora local de salida'],
        'arrive_at' => ['type' => 'string', 'description' => 'YYYY-MM-DDTHH:MM hora local de llegada o vacío'],
        'platform' => ['type' => 'string', 'description' => 'Andén/vía o vacío'],
        'car' => ['type' => 'string', 'description' => 'Coche/vagón o vacío'],
        'seats' => $str, 'seat_class' => ['type' => 'string', 'description' => 'Clase: Turista, Green Car, Primera…'],
        'booking_ref' => $str, 'notes' => $str,
        'file' => ['type' => 'integer', 'description' => 'Número del archivo de donde sale (1 si solo hay uno)'],
    ]);
    $lodging = $obj([
        'name' => $str, 'address' => $str,
        'check_in' => ['type' => 'string', 'description' => 'YYYY-MM-DDTHH:MM o vacío'],
        'check_out' => ['type' => 'string', 'description' => 'YYYY-MM-DDTHH:MM o vacío'],
        'confirmation' => $str, 'phone' => $str,
        'cost' => ['type' => 'string', 'description' => 'Total como número sin símbolo, o vacío'],
        'currency' => ['type' => 'string', 'description' => 'Código ISO de 3 letras o vacío'],
        'notes' => $str,
        'file' => ['type' => 'integer', 'description' => 'Número del archivo de donde sale (1 si solo hay uno)'],
    ]);
    $entry = $obj([
        'title' => ['type' => 'string', 'description' => 'Nombre del lugar o evento de la entrada'],
        'category' => ['type' => 'string', 'enum' => AI_CATEGORIES],
        'day' => ['type' => 'string', 'description' => 'YYYY-MM-DD o vacío'],
        'start_time' => ['type' => 'string', 'description' => 'HH:MM o vacío'],
        'address' => $str,
        'notes' => ['type' => 'string', 'description' => 'Número de boleto, personas, puerta de acceso, etc.'],
        'file' => ['type' => 'integer', 'description' => 'Número del archivo de donde sale (1 si solo hay uno)'],
    ]);

    $msg = ai_create($key, [
        'maxTokens' => 16000,
        'messages' => [[
            'role' => 'user',
            'content' => [
                ...$blocks,
                ['type' => 'text', 'text' => ($multi
                    ? 'Estos ' . count($docs) . ' archivos (capturas, PDFs o fotos) son parte del mismo viaje. Extrae los datos de TODOS los vuelos (cada tramo por separado), trenes/buses/ferris (cada tramo por separado), hospedajes y entradas o boletos a lugares/eventos que contengan. Si el mismo vuelo, tren, hospedaje o entrada aparece en varios archivos, inclúyelo UNA sola vez combinando los datos, y en file pon el archivo con más información. En summary describe en una frase en español qué contienen los archivos.'
                    : 'Este archivo es parte de un viaje. Extrae los datos de TODOS los vuelos (cada tramo por separado), trenes/buses/ferris (cada tramo por separado), hospedajes y entradas o boletos a lugares/eventos que contenga. En summary describe en una frase en español qué es el documento.')
                    . ' Usa la hora local tal como aparece. Deja en cadena vacía lo que no aparezca; no inventes datos.'],
            ],
        ]],
        'outputConfig' => [
            'effort' => 'medium',
            'format' => [
                'type' => 'json_schema',
                'schema' => $obj([
                    'summary' => $str,
                    'flights' => ['type' => 'array', 'items' => $flight],
                    'trains' => ['type' => 'array', 'items' => $train],
                    'lodgings' => ['type' => 'array', 'items' => $lodging],
                    'entries' => ['type' => 'array', 'items' => $entry],
                ]),
            ],
        ],
    ]);
    $out = ai_json($msg);
    $clean = static fn ($v) => is_string($v) ? trim($v) : '';
    $docIds = array_map(static fn ($d) => (int) $d['id'], $docs);
    $src = static fn ($v) => $docIds[max(0, min(count($docIds) - 1, ((int) $v) - 1))];
    $dt = static fn ($v) => preg_match('/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/', (string) $v) ? substr(str_replace(' ', 'T', (string) $v), 0, 16) : null;

    json_out([
        'summary' => $clean($out['summary'] ?? ''),
        'document_id' => $docIds[0],
        'document_ids' => $docIds,
        'flights' => array_values(array_filter(array_map(static fn ($f) => [
            'airline' => $clean($f['airline']), 'flight_number' => strtoupper($clean($f['flight_number'])),
            'from_code' => strtoupper(mb_substr($clean($f['from_code']), 0, 8)), 'from_city' => $clean($f['from_city']),
            'to_code' => strtoupper(mb_substr($clean($f['to_code']), 0, 8)), 'to_city' => $clean($f['to_city']),
            'depart_at' => $dt($f['depart_at']), 'arrive_at' => $dt($f['arrive_at']),
            'terminal' => $clean($f['terminal']), 'gate' => $clean($f['gate']), 'seats' => $clean($f['seats']),
            'booking_ref' => strtoupper($clean($f['booking_ref'])), 'baggage' => $clean($f['baggage']), 'notes' => $clean($f['notes']),
            'document_id' => $src($f['file'] ?? 1),
        ], (array) ($out['flights'] ?? [])), static fn ($f) => $f['from_code'] !== '' || $f['to_code'] !== '')),
        'trains' => array_values(array_filter(array_map(static fn ($t) => [
            'mode' => in_array($t['mode'] ?? '', ['train', 'highspeed', 'bus', 'ferry', 'other'], true) ? $t['mode'] : 'train',
            'operator' => $clean($t['operator']), 'number' => $clean($t['number']),
            'from_station' => $clean($t['from_station']), 'from_city' => $clean($t['from_city']),
            'to_station' => $clean($t['to_station']), 'to_city' => $clean($t['to_city']),
            'depart_at' => $dt($t['depart_at']), 'arrive_at' => $dt($t['arrive_at']),
            'platform' => $clean($t['platform']), 'car' => $clean($t['car']), 'seats' => $clean($t['seats']),
            'seat_class' => $clean($t['seat_class']), 'booking_ref' => strtoupper($clean($t['booking_ref'])), 'notes' => $clean($t['notes']),
            'document_id' => $src($t['file'] ?? 1),
        ], (array) ($out['trains'] ?? [])), static fn ($t) => $t['from_station'] !== '' || $t['to_station'] !== '')),
        'lodgings' => array_values(array_filter(array_map(static fn ($l) => [
            'name' => $clean($l['name']), 'address' => $clean($l['address']),
            'check_in' => $dt($l['check_in']), 'check_out' => $dt($l['check_out']),
            'confirmation' => $clean($l['confirmation']), 'phone' => $clean($l['phone']),
            'cost' => is_numeric(str_replace(',', '', $clean($l['cost']))) ? (float) str_replace(',', '', $clean($l['cost'])) : null,
            'currency' => strtoupper($clean($l['currency'])), 'notes' => $clean($l['notes']),
            'document_id' => $src($l['file'] ?? 1),
        ], (array) ($out['lodgings'] ?? [])), static fn ($l) => $l['name'] !== '')),
        'entries' => array_values(array_filter(array_map(static fn ($e) => [
            'title' => $clean($e['title']),
            'category' => in_array($e['category'] ?? '', AI_CATEGORIES, true) ? $e['category'] : 'tour',
            'day' => valid_date($clean($e['day'])), 'start_time' => preg_match('/^\d{1,2}:\d{2}$/', $clean($e['start_time'])) ? $clean($e['start_time']) : null,
            'address' => $clean($e['address']), 'notes' => $clean($e['notes']),
            'document_id' => $src($e['file'] ?? 1),
        ], (array) ($out['entries'] ?? [])), static fn ($e) => $e['title'] !== '')),
    ]);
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
