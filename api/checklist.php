<?php
/**
 * Operaciones en lote del checklist.
 *   POST checklist.php?action=bulk   {trip_id, items:[{list, section?, text, assigned_to?}]}
 *   POST checklist.php?action=reset  {trip_id, list | lists[]} → desmarca una o varias listas (cambio de destino, regreso)
 *   POST checklist.php?action=mark   {trip_id, ids:[...], done} → marca/desmarca esos elementos (sirve para "Deshacer")
 *   POST checklist.php?action=clear  {trip_id, list}          → borra los elementos ya marcados de una lista
 *   POST checklist.php?action=order  {trip_id, ids:[...]}     → guarda el orden
 */
declare(strict_types=1);

require __DIR__ . '/lib/bootstrap.php';
require __DIR__ . '/lib/validate.php';
$RESOURCES = require __DIR__ . '/lib/resources.php';

$user = require_user();
$uid = (int) $user['id'];
if (request_method() !== 'POST') {
    fail('Método no permitido', 405);
}
$b = body();
$tripId = body_int($b, 'trip_id');
require_trip_role($tripId, $user, 'editor');
$action = (string) ($_GET['action'] ?? '');

const LIST_NAMES = ['departure' => 'Antes de salir', 'packing' => 'Equipaje', 'todo' => 'Pendientes'];

function list_param(array $b): string
{
    $l = (string) ($b['list'] ?? '');
    if (!isset(LIST_NAMES[$l])) {
        fail('Lista no válida', 422);
    }
    return $l;
}

switch ($action) {
    case 'bulk': {
        $items = is_array($b['items'] ?? null) ? array_slice($b['items'], 0, 80) : [];
        if (!$items) {
            fail('No hay elementos para agregar', 422);
        }
        $fields = $RESOURCES['checklist']['fields'];
        $max = (int) (q_one('SELECT COALESCE(MAX(sort_order), 0) AS m FROM checklist_items WHERE trip_id = ?', [$tripId])['m'] ?? 0);
        $pdo = db();
        $pdo->beginTransaction();
        $lists = [];
        foreach ($items as $raw) {
            if (!is_array($raw)) {
                continue;
            }
            $data = validate_fields($fields, $raw, $tripId, false);
            $data['sort_order'] = ++$max;
            $data['trip_id'] = $tripId;
            $data['created_by'] = $uid;
            $cols = array_keys($data);
            q(
                sprintf('INSERT INTO checklist_items (%s) VALUES (%s)', implode(', ', array_map(static fn ($c) => "`$c`", $cols)), implode(', ', array_fill(0, count($cols), '?'))),
                array_values($data)
            );
            $lists[$data['list']] = ($lists[$data['list']] ?? 0) + 1;
        }
        $parts = array_map(static fn ($l, $n) => "$n a «" . LIST_NAMES[$l] . '»', array_keys($lists), $lists);
        $last = array_pop($parts);
        $summary = $parts ? implode(', ', $parts) . " y $last" : $last;
        log_activity($tripId, $uid, 'create', 'checklist', null, "agregó $summary");
        $pdo->commit();
        json_out(['ok' => true, 'added' => array_sum($lists)]);
    }

    case 'reset': {
        $lists = isset($b['lists']) && is_array($b['lists']) ? array_values(array_unique(array_map('strval', $b['lists']))) : [list_param($b)];
        foreach ($lists as $l) {
            if (!isset(LIST_NAMES[$l])) {
                fail('Lista no válida', 422);
            }
        }
        if (!$lists) {
            fail('Elige una lista', 422);
        }
        $in = implode(', ', array_fill(0, count($lists), '?'));
        $ids = array_map('intval', array_column(
            q_all("SELECT id FROM checklist_items WHERE trip_id = ? AND list IN ($in) AND done = 1", [$tripId, ...$lists]),
            'id'
        ));
        if ($ids) {
            q("UPDATE checklist_items SET done = 0 WHERE trip_id = ? AND list IN ($in) AND done = 1", [$tripId, ...$lists]);
            $names = array_map(static fn ($l) => '«' . LIST_NAMES[$l] . '»', $lists);
            $last = array_pop($names);
            log_activity($tripId, $uid, 'update', 'checklist', null, 'desmarcó ' . ($names ? implode(', ', $names) . " y $last" : $last) . ' para volver a empacar');
        }
        json_out(['ok' => true, 'updated' => count($ids), 'ids' => $ids]);
    }

    case 'mark': {
        $ids = array_values(array_filter(array_map('intval', (array) ($b['ids'] ?? [])), static fn ($i) => $i > 0));
        $ids = array_slice($ids, 0, 500);
        if (!$ids) {
            json_out(['ok' => true, 'updated' => 0]);
        }
        $in = implode(', ', array_fill(0, count($ids), '?'));
        $n = q("UPDATE checklist_items SET done = ? WHERE trip_id = ? AND id IN ($in)", [empty($b['done']) ? 0 : 1, $tripId, ...$ids])->rowCount();
        json_out(['ok' => true, 'updated' => $n]);
    }

    case 'clear': {
        $list = list_param($b);
        $n = q('DELETE FROM checklist_items WHERE trip_id = ? AND list = ? AND done = 1', [$tripId, $list])->rowCount();
        if ($n) {
            log_activity($tripId, $uid, 'delete', 'checklist', null, "quitó $n elementos listos de «" . LIST_NAMES[$list] . '»');
        }
        json_out(['ok' => true, 'deleted' => $n]);
    }

    case 'order': {
        $ids = array_values(array_filter(array_map('intval', (array) ($b['ids'] ?? [])), static fn ($i) => $i > 0));
        foreach (array_slice($ids, 0, 300) as $pos => $id) {
            q('UPDATE checklist_items SET sort_order = ? WHERE id = ? AND trip_id = ?', [$pos + 1, $id, $tripId]);
        }
        json_out(['ok' => true]);
    }
}

fail('Acción no válida', 404);
