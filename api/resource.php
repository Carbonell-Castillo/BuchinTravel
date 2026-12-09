<?php
/**
 * CRUD genérico para los registros del viaje.
 *
 *   GET    resource.php?type=flights&trip_id=1     → lista
 *   POST   resource.php?type=flights               → crea   {trip_id, ...campos}
 *   PUT    resource.php?type=flights&id=5          → edita  {...campos}
 *   DELETE resource.php?type=flights&id=5          → elimina
 *
 * (PUT y DELETE también se aceptan como POST + X-HTTP-Method-Override)
 */
declare(strict_types=1);

require __DIR__ . '/lib/bootstrap.php';
require __DIR__ . '/lib/validate.php';
$RESOURCES = require __DIR__ . '/lib/resources.php';

$type = (string) ($_GET['type'] ?? '');
$def = $RESOURCES[$type] ?? fail('Tipo de registro desconocido', 404);
$table = $def['table'];
$user = require_user();
$uid = (int) $user['id'];
$method = request_method();

$present = static fn (array $row): array => cast_row($row, $def['floats'] ?? [], $def['bools'] ?? []);

$load = static function (int $id) use ($table): array {
    return q_one("SELECT * FROM `$table` WHERE id = ?", [$id]) ?? fail('El registro no existe', 404);
};

switch ($method) {
    case 'GET': {
        $tripId = query_int('trip_id');
        require_trip_role($tripId, $user, 'viewer');
        $rows = q_all("SELECT * FROM `$table` WHERE trip_id = ? ORDER BY {$def['order']}", [$tripId]);
        json_out(array_map($present, $rows));
    }

    case 'POST': {
        $b = body();
        $tripId = body_int($b, 'trip_id');
        require_trip_role($tripId, $user, 'editor');
        $data = validate_fields($def['fields'], $b, $tripId, false);
        if (isset($def['validate'])) {
            $def['validate']($data + ['trip_id' => $tripId]);
        }
        // Si no se indica quién pagó, se asume quien registra el gasto
        if ($type === 'expenses' && empty($data['paid_by'])) {
            $data['paid_by'] = $uid;
        }
        $data['trip_id'] = $tripId;
        $data['created_by'] = $uid;
        $cols = array_keys($data);
        q(
            sprintf(
                'INSERT INTO `%s` (%s) VALUES (%s)',
                $table,
                implode(', ', array_map(static fn ($c) => "`$c`", $cols)),
                implode(', ', array_fill(0, count($cols), '?'))
            ),
            array_values($data)
        );
        $id = (int) db()->lastInsertId();
        $row = $load($id);
        log_activity($tripId, $uid, 'create', $type, $id, "agregó {$def['noun']} «{$def['describe']($row)}»");
        json_out($present($row), 201);
    }

    case 'PUT': {
        $id = query_int('id');
        $row = $load($id);
        $tripId = (int) $row['trip_id'];
        require_trip_role($tripId, $user, 'editor');
        $b = body();
        $data = validate_fields($def['fields'], $b, $tripId, true);
        if (!$data) {
            json_out($present($row));
        }
        if (isset($def['validate'])) {
            $def['validate'](array_merge($row, $data));
        }
        $sets = implode(', ', array_map(static fn ($c) => "`$c` = ?", array_keys($data)));
        q("UPDATE `$table` SET $sets WHERE id = ?", [...array_values($data), $id]);
        $fresh = $load($id);

        // Mensaje más humano cuando solo se cambia un interruptor (hecho, visitado…)
        $keys = array_keys($data);
        $verb = 'actualizó';
        if (count($keys) === 1 && isset($def['toggles'][$keys[0]])) {
            [$on, $off] = $def['toggles'][$keys[0]];
            $verb = $data[$keys[0]] ? $on : $off;
        }
        log_activity($tripId, $uid, 'update', $type, $id, "$verb {$def['noun']} «{$def['describe']($fresh)}»");
        json_out($present($fresh));
    }

    case 'DELETE': {
        $id = query_int('id');
        $row = $load($id);
        $tripId = (int) $row['trip_id'];
        require_trip_role($tripId, $user, 'editor');
        // Los documentos adjuntos se conservan, solo se desvinculan
        q('UPDATE documents SET entity_type = NULL, entity_id = NULL WHERE trip_id = ? AND entity_type = ? AND entity_id = ?', [$tripId, $type, $id]);
        // Los boletos por persona se borran con su vuelo/tren: sus archivos pasan al vuelo/tren… que también se va, así que quedan sueltos
        if ($type === 'flights' || $type === 'trains') {
            $col = $type === 'flights' ? 'flight_id' : 'train_id';
            q("UPDATE documents SET entity_type = NULL, entity_id = NULL WHERE trip_id = ? AND entity_type = 'passes' AND entity_id IN (SELECT id FROM passes WHERE `$col` = ?)", [$tripId, $id]);
        }
        q("DELETE FROM `$table` WHERE id = ?", [$id]);
        log_activity($tripId, $uid, 'delete', $type, $id, "eliminó {$def['noun']} «{$def['describe']($row)}»");
        json_out(['ok' => true]);
    }
}

fail('Método no permitido', 405);
