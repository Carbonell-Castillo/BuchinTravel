<?php
/**
 * Definición de cada tipo de registro del viaje: tabla, campos permitidos,
 * validación y cómo se describe en el historial de actividad.
 * Solo los campos listados aquí pueden escribirse desde la API.
 */
declare(strict_types=1);

$PLACE_CATEGORIES    = ['food', 'cafe', 'bar', 'sight', 'museum', 'nature', 'shopping', 'tour', 'transport', 'luggage', 'restroom', 'other'];
if (!defined('CHECKLIST_LISTS')) {
    define('CHECKLIST_LISTS', ['departure', 'packing', 'todo']);
}
$EXPENSE_CATEGORIES  = ['food', 'lodging', 'transport', 'flights', 'activities', 'shopping', 'souvenirs', 'other'];

return [
    'destinations' => [
        'table'  => 'destinations',
        'noun'   => 'el destino',
        'order'  => 'start_date IS NULL, start_date, sort_order, id',
        'fields' => [
            'country_code' => ['type' => 'country', 'required' => true, 'label' => 'país'],
            'city'         => ['type' => 'string', 'max' => 120],
            'start_date'   => ['type' => 'date'],
            'end_date'     => ['type' => 'date'],
            'color'        => ['type' => 'string', 'max' => 20],
            'notes'        => ['type' => 'text'],
            'sort_order'   => ['type' => 'int', 'default' => 0],
        ],
        'validate' => static function (array $r): void {
            if (!empty($r['start_date']) && !empty($r['end_date']) && $r['end_date'] < $r['start_date']) {
                fail('La fecha de salida del destino no puede ser antes de la llegada', 422, ['field' => 'end_date']);
            }
        },
        'describe' => static fn (array $r): string => trim(($r['city'] ?? '') . ' (' . $r['country_code'] . ')'),
    ],

    'flights' => [
        'table'  => 'flights',
        'noun'   => 'el vuelo',
        'order'  => 'depart_at, id',
        'fields' => [
            'airline'       => ['type' => 'string', 'max' => 80],
            'flight_number' => ['type' => 'string', 'max' => 20, 'upper' => true],
            'from_code'     => ['type' => 'string', 'max' => 8, 'required' => true, 'upper' => true, 'label' => 'origen'],
            'from_city'     => ['type' => 'string', 'max' => 120],
            'to_code'       => ['type' => 'string', 'max' => 8, 'required' => true, 'upper' => true, 'label' => 'destino'],
            'to_city'       => ['type' => 'string', 'max' => 120],
            'depart_at'     => ['type' => 'datetime', 'required' => true, 'label' => 'salida'],
            'arrive_at'     => ['type' => 'datetime'],
            'terminal'      => ['type' => 'string', 'max' => 20],
            'gate'          => ['type' => 'string', 'max' => 20],
            'seats'         => ['type' => 'string', 'max' => 60],
            'booking_ref'   => ['type' => 'string', 'max' => 40, 'upper' => true],
            'baggage'       => ['type' => 'string', 'max' => 120],
            'notes'         => ['type' => 'text'],
        ],
        'describe' => static fn (array $r): string =>
            trim(($r['flight_number'] ?? '') . ' ' . $r['from_code'] . ' → ' . $r['to_code']),
    ],

    'trains' => [
        'table'  => 'trains',
        'noun'   => 'el tren',
        'order'  => 'depart_at, id',
        'floats' => ['from_lat', 'from_lng', 'to_lat', 'to_lng'],
        'fields' => [
            'mode'         => ['type' => 'enum', 'values' => ['train', 'highspeed', 'bus', 'ferry', 'other'], 'default' => 'train'],
            'operator'     => ['type' => 'string', 'max' => 80],
            'number'       => ['type' => 'string', 'max' => 40],
            'from_station' => ['type' => 'string', 'max' => 120, 'required' => true, 'label' => 'estación de salida'],
            'from_city'    => ['type' => 'string', 'max' => 120],
            'from_lat'     => ['type' => 'lat'],
            'from_lng'     => ['type' => 'lng'],
            'to_station'   => ['type' => 'string', 'max' => 120, 'required' => true, 'label' => 'estación de llegada'],
            'to_city'      => ['type' => 'string', 'max' => 120],
            'to_lat'       => ['type' => 'lat'],
            'to_lng'       => ['type' => 'lng'],
            'depart_at'    => ['type' => 'datetime', 'required' => true, 'label' => 'salida'],
            'arrive_at'    => ['type' => 'datetime'],
            'platform'     => ['type' => 'string', 'max' => 20],
            'car'          => ['type' => 'string', 'max' => 20],
            'seats'        => ['type' => 'string', 'max' => 60],
            'seat_class'   => ['type' => 'string', 'max' => 40],
            'booking_ref'  => ['type' => 'string', 'max' => 40, 'upper' => true],
            'notes'        => ['type' => 'text'],
        ],
        'validate' => static function (array $r): void {
            if (!empty($r['depart_at']) && !empty($r['arrive_at']) && $r['arrive_at'] < $r['depart_at']) {
                fail('La llegada no puede ser antes de la salida', 422, ['field' => 'arrive_at']);
            }
        },
        'describe' => static fn (array $r): string =>
            trim(($r['number'] ?? '') . ' ' . $r['from_station'] . ' → ' . $r['to_station']),
    ],

    'passes' => [
        'table'  => 'passes',
        'noun'   => 'el boleto',
        'order'  => 'id',
        'fields' => [
            'flight_id'     => ['type' => 'ref', 'table' => 'flights'],
            'train_id'      => ['type' => 'ref', 'table' => 'trains'],
            'member_id'     => ['type' => 'member'],
            'name'          => ['type' => 'string', 'max' => 80],
            'seat'          => ['type' => 'string', 'max' => 20, 'upper' => true],
            'car'           => ['type' => 'string', 'max' => 20],
            'seat_class'    => ['type' => 'string', 'max' => 40],
            'ticket_number' => ['type' => 'string', 'max' => 40],
            'booking_ref'   => ['type' => 'string', 'max' => 40, 'upper' => true],
            'notes'         => ['type' => 'text'],
        ],
        'validate' => static function (array $r): void {
            if (empty($r['flight_id']) === empty($r['train_id'])) {
                fail('El boleto debe pertenecer a un vuelo o a un tren', 422, ['field' => 'flight_id']);
            }
            if (empty($r['member_id']) && trim((string) ($r['name'] ?? '')) === '') {
                fail('Falta el nombre del pasajero', 422, ['field' => 'name']);
            }
        },
        'describe' => static fn (array $r): string => 'de ' . (trim((string) ($r['name'] ?? '')) ?: 'un pasajero'),
    ],

    'lodgings' => [
        'table'  => 'lodgings',
        'noun'   => 'el hospedaje',
        'order'  => 'check_in IS NULL, check_in, id',
        'floats' => ['lat', 'lng', 'cost'],
        'fields' => [
            'destination_id' => ['type' => 'ref', 'table' => 'destinations'],
            'name'           => ['type' => 'string', 'max' => 160, 'required' => true, 'label' => 'nombre'],
            'address'        => ['type' => 'string', 'max' => 255],
            'lat'            => ['type' => 'lat'],
            'lng'            => ['type' => 'lng'],
            'check_in'       => ['type' => 'datetime'],
            'check_out'      => ['type' => 'datetime'],
            'confirmation'   => ['type' => 'string', 'max' => 60],
            'phone'          => ['type' => 'string', 'max' => 40],
            'url'            => ['type' => 'url'],
            'cost'           => ['type' => 'decimal'],
            'notes'          => ['type' => 'text'],
        ],
        'validate' => static function (array $r): void {
            if (!empty($r['check_in']) && !empty($r['check_out']) && $r['check_out'] < $r['check_in']) {
                fail('El check-out no puede ser antes del check-in', 422, ['field' => 'check_out']);
            }
        },
        'describe' => static fn (array $r): string => (string) $r['name'],
    ],

    'places' => [
        'table'  => 'places',
        'noun'   => 'el lugar',
        'order'  => 'must_go DESC, name',
        'floats' => ['lat', 'lng'],
        'bools'  => ['must_go', 'visited'],
        'fields' => [
            'destination_id' => ['type' => 'ref', 'table' => 'destinations'],
            'name'           => ['type' => 'string', 'max' => 160, 'required' => true, 'label' => 'nombre'],
            'category'       => ['type' => 'enum', 'values' => $PLACE_CATEGORIES, 'default' => 'other'],
            'address'        => ['type' => 'string', 'max' => 255],
            'lat'            => ['type' => 'lat'],
            'lng'            => ['type' => 'lng'],
            'url'            => ['type' => 'url'],
            'price_level'    => ['type' => 'int', 'min' => 1, 'max' => 4],
            'must_go'        => ['type' => 'bool'],
            'visited'        => ['type' => 'bool'],
            'rating'         => ['type' => 'int', 'min' => 1, 'max' => 5],
            'notes'          => ['type' => 'text'],
        ],
        'toggles'  => ['visited' => ['marcó como visitado', 'marcó como pendiente']],
        'describe' => static fn (array $r): string => (string) $r['name'],
    ],

    'activities' => [
        'table'  => 'activities',
        'noun'   => 'la actividad',
        'order'  => 'day, start_time IS NULL, start_time, id',
        'floats' => ['lat', 'lng', 'cost'],
        'bools'  => ['done'],
        'fields' => [
            'day'        => ['type' => 'date', 'required' => true, 'label' => 'día'],
            'start_time' => ['type' => 'time'],
            'end_time'   => ['type' => 'time'],
            'title'      => ['type' => 'string', 'max' => 160, 'required' => true, 'label' => 'título'],
            'category'   => ['type' => 'enum', 'values' => $PLACE_CATEGORIES, 'default' => 'other'],
            'place_id'   => ['type' => 'ref', 'table' => 'places'],
            'address'    => ['type' => 'string', 'max' => 255],
            'lat'        => ['type' => 'lat'],
            'lng'        => ['type' => 'lng'],
            'cost'       => ['type' => 'decimal'],
            'done'       => ['type' => 'bool'],
            'notes'      => ['type' => 'text'],
            // Guía de cómo llegar: JSON {"from": "...", "steps": [{mode, from, to, line, minutes, notes}]}
            'route'      => ['type' => 'text'],
        ],
        'validate' => static function (array $r): void {
            if (isset($r['route']) && $r['route'] !== null && $r['route'] !== '') {
                $j = json_decode((string) $r['route'], true);
                if (!is_array($j) || !isset($j['steps']) || !is_array($j['steps']) || count($j['steps']) > 30 || strlen((string) $r['route']) > 15000) {
                    fail('La guía de cómo llegar no es válida', 422, ['field' => 'route']);
                }
            }
        },
        'toggles'  => ['done' => ['completó', 'reabrió']],
        'describe' => static fn (array $r): string => $r['title'] . ' (' . $r['day'] . ')',
    ],

    'notes' => [
        'table'  => 'notes',
        'noun'   => 'la nota',
        'order'  => 'pinned DESC, updated_at DESC',
        'bools'  => ['pinned'],
        'fields' => [
            'title'   => ['type' => 'string', 'max' => 160],
            'content' => ['type' => 'text'],
            'color'   => ['type' => 'string', 'max' => 20],
            'pinned'  => ['type' => 'bool'],
        ],
        'validate' => static function (array $r): void {
            if (trim((string) ($r['title'] ?? '')) === '' && trim((string) ($r['content'] ?? '')) === '') {
                fail('La nota está vacía', 422, ['field' => 'content']);
            }
        },
        'toggles'  => ['pinned' => ['fijó', 'desfijó']],
        'describe' => static fn (array $r): string =>
            (string) ($r['title'] ?: mb_strimwidth((string) $r['content'], 0, 40, '…')),
    ],

    'checklist' => [
        'table'  => 'checklist_items',
        'noun'   => 'el elemento',
        'order'  => 'sort_order, id',
        'bools'  => ['done'],
        'fields' => [
            'list'        => ['type' => 'enum', 'values' => CHECKLIST_LISTS, 'default' => 'todo'],
            'section'     => ['type' => 'string', 'max' => 40],
            // Pendiente para un día concreto del viaje ("el día 3: comprar la tarjeta de transporte")
            'day'         => ['type' => 'date'],
            'text'        => ['type' => 'string', 'max' => 255, 'required' => true, 'label' => 'texto'],
            'done'        => ['type' => 'bool'],
            'assigned_to' => ['type' => 'member'],
            'sort_order'  => ['type' => 'int', 'default' => 0],
        ],
        'toggles'  => ['done' => ['marcó como listo', 'desmarcó']],
        'describe' => static fn (array $r): string => (string) $r['text'],
    ],

    'travel_docs' => [
        'table'  => 'travel_docs',
        'noun'   => 'el documento',
        'order'  => 'member_id IS NULL, member_id, kind, id',
        'fields' => [
            'member_id'  => ['type' => 'member'],
            'kind'       => ['type' => 'enum', 'values' => ['passport', 'visa', 'id_card', 'insurance', 'license', 'vaccine', 'other'], 'default' => 'other'],
            'title'      => ['type' => 'string', 'max' => 120],
            'number'     => ['type' => 'string', 'max' => 80],
            'issuer'     => ['type' => 'string', 'max' => 120],
            'valid_from' => ['type' => 'date'],
            'expires_on' => ['type' => 'date'],
            'phone'      => ['type' => 'string', 'max' => 40],
            'notes'      => ['type' => 'text'],
        ],
        'validate' => static function (array $r): void {
            if (!empty($r['valid_from']) && !empty($r['expires_on']) && $r['expires_on'] < $r['valid_from']) {
                fail('El vencimiento no puede ser antes del inicio de vigencia', 422, ['field' => 'expires_on']);
            }
        },
        'describe' => static fn (array $r): string => trim((string) ($r['title'] ?: [
            'passport' => 'Pasaporte', 'visa' => 'Visa', 'id_card' => 'Identificación', 'insurance' => 'Seguro de viaje',
            'license' => 'Licencia', 'vaccine' => 'Vacunas', 'other' => 'Documento',
        ][$r['kind']] ?? 'Documento')),
    ],

    'expenses' => [
        'table'  => 'expenses',
        'noun'   => 'el gasto',
        'order'  => 'spent_on DESC, id DESC',
        'floats' => ['amount'],
        'bools'  => ['shared'],
        'fields' => [
            'title'    => ['type' => 'string', 'max' => 160, 'required' => true, 'label' => 'concepto'],
            'amount'   => ['type' => 'decimal', 'required' => true, 'min' => 0, 'label' => 'monto'],
            'currency' => ['type' => 'currency', 'required' => true, 'label' => 'moneda'],
            'category' => ['type' => 'enum', 'values' => $EXPENSE_CATEGORIES, 'default' => 'other'],
            'spent_on' => ['type' => 'date'],
            'paid_by'  => ['type' => 'member'],
            'shared'   => ['type' => 'bool', 'default' => 1],
            // Cómo se divide (JSON): {"mode":"equal","members":[ids]} o {"mode":"amounts","amounts":{"id":monto}}.
            // Vacío y compartido = partes iguales entre todos los integrantes.
            'split'    => ['type' => 'text'],
            'notes'    => ['type' => 'text'],
        ],
        'validate' => static function (array $r): void {
            if (empty($r['split'])) {
                return;
            }
            $s = json_decode((string) $r['split'], true);
            $bad = static fn (string $m) => fail($m, 422, ['field' => 'split']);
            if (!is_array($s) || !in_array($s['mode'] ?? '', ['equal', 'amounts'], true)) {
                $bad('La forma de dividir el gasto no es válida');
            }
            $members = array_map('intval', array_column(q_all('SELECT user_id FROM trip_members WHERE trip_id = ?', [(int) ($r['trip_id'] ?? 0)]), 'user_id'));
            if ($s['mode'] === 'equal') {
                $ids = array_map('intval', (array) ($s['members'] ?? []));
                if (!$ids || array_diff($ids, $members)) {
                    $bad('Elige al menos a una persona del viaje para dividir el gasto');
                }
            } else {
                $amounts = (array) ($s['amounts'] ?? []);
                if (!$amounts || array_diff(array_map('intval', array_keys($amounts)), $members)) {
                    $bad('Los montos deben ser de personas del viaje');
                }
                foreach ($amounts as $v) {
                    if (!is_numeric($v) || $v < 0) {
                        $bad('Los montos por persona no son válidos');
                    }
                }
                if (abs(array_sum(array_map('floatval', $amounts)) - (float) ($r['amount'] ?? 0)) > 0.011) {
                    $bad('Los montos por persona deben sumar el total del gasto');
                }
            }
        },
        'describe' => static fn (array $r): string =>
            $r['title'] . ' · ' . number_format((float) $r['amount'], 2) . ' ' . $r['currency'],
    ],
];
