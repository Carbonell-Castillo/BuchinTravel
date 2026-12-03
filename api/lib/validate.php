<?php
/**
 * Validación y normalización de campos según su tipo.
 */
declare(strict_types=1);

/**
 * @param array $fields  definición de campos (resources.php)
 * @param array $input   datos recibidos
 * @param bool  $partial true en actualizaciones: solo valida los campos enviados
 */
function validate_fields(array $fields, array $input, int $tripId, bool $partial): array
{
    $out = [];
    foreach ($fields as $name => $spec) {
        if (!array_key_exists($name, $input)) {
            if ($partial) {
                continue;
            }
            if (array_key_exists('default', $spec)) {
                $out[$name] = $spec['default'];
                continue;
            }
            if (!empty($spec['required'])) {
                fail('Falta el campo ' . ($spec['label'] ?? $name), 422, ['field' => $name]);
            }
            $out[$name] = $spec['type'] === 'bool' ? 0 : null;
            continue;
        }
        $out[$name] = clean_value($name, $spec, $input[$name], $tripId);
    }
    return $out;
}

function clean_value(string $name, array $spec, $value, int $tripId)
{
    $label = $spec['label'] ?? $name;
    $type = $spec['type'];

    if ($type === 'bool') {
        if (is_bool($value)) {
            return $value ? 1 : 0;
        }
        return filter_var($value, FILTER_VALIDATE_BOOLEAN) ? 1 : 0;
    }

    if (is_string($value)) {
        $value = trim($value);
    }
    if ($value === '' || $value === null) {
        if (!empty($spec['required'])) {
            fail("El campo $label es obligatorio", 422, ['field' => $name]);
        }
        return $spec['default'] ?? null;
    }
    if (is_array($value)) {
        fail("Valor inválido en $label", 422, ['field' => $name]);
    }

    $bad = static fn (string $why = 'no es válido') => fail("El campo $label $why", 422, ['field' => $name]);

    switch ($type) {
        case 'string':
        case 'url':
            $v = preg_replace('/[\x00-\x1F\x7F]/u', '', (string) $value) ?? '';
            $max = $spec['max'] ?? ($type === 'url' ? 500 : 255);
            if (mb_strlen($v) > $max) {
                $bad("es demasiado largo (máx. $max caracteres)");
            }
            if ($type === 'url') {
                if (!preg_match('#^https?://#i', $v)) {
                    $v = 'https://' . $v;
                }
                if (!filter_var($v, FILTER_VALIDATE_URL)) {
                    $bad('debe ser un enlace válido');
                }
            }
            return !empty($spec['upper']) ? mb_strtoupper($v) : $v;

        case 'text':
            $v = (string) $value;
            if (mb_strlen($v) > 20000) {
                $bad('es demasiado largo');
            }
            return $v;

        case 'int':
            $v = filter_var($value, FILTER_VALIDATE_INT);
            if ($v === false) {
                $bad();
            }
            if (isset($spec['min']) && $v < $spec['min']) {
                $bad("debe ser al menos {$spec['min']}");
            }
            if (isset($spec['max']) && $v > $spec['max']) {
                $bad("debe ser como máximo {$spec['max']}");
            }
            return $v;

        case 'decimal':
            if (!is_numeric($value)) {
                $bad('debe ser un número');
            }
            $v = round((float) $value, 2);
            if (isset($spec['min']) && $v < $spec['min']) {
                $bad('no puede ser negativo');
            }
            if (abs($v) > 9_999_999_999) {
                $bad('es demasiado grande');
            }
            return $v;

        case 'lat':
        case 'lng':
            if (!is_numeric($value)) {
                $bad();
            }
            $v = (float) $value;
            $lim = $type === 'lat' ? 90 : 180;
            if ($v < -$lim || $v > $lim) {
                $bad();
            }
            return round($v, 7);

        case 'date':
            $v = substr((string) $value, 0, 10);
            if (!preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $v, $m) || !checkdate((int) $m[2], (int) $m[3], (int) $m[1])) {
                $bad('debe ser una fecha válida');
            }
            return $v;

        case 'datetime':
            $v = str_replace('T', ' ', (string) $value);
            if (!preg_match('/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})(?::\d{2})?/', $v, $m)
                || !checkdate((int) $m[2], (int) $m[3], (int) $m[1]) || (int) $m[4] > 23 || (int) $m[5] > 59) {
                $bad('debe ser una fecha y hora válidas');
            }
            return sprintf('%s-%s-%s %s:%s:00', $m[1], $m[2], $m[3], $m[4], $m[5]);

        case 'time':
            if (!preg_match('/^(\d{1,2}):(\d{2})/', (string) $value, $m) || (int) $m[1] > 23 || (int) $m[2] > 59) {
                $bad('debe ser una hora válida');
            }
            return sprintf('%02d:%02d:00', (int) $m[1], (int) $m[2]);

        case 'enum':
            $v = (string) $value;
            if (!in_array($v, $spec['values'], true)) {
                $bad();
            }
            return $v;

        case 'country':
            $v = strtoupper((string) $value);
            if (!preg_match('/^[A-Z]{2}$/', $v)) {
                $bad();
            }
            return $v;

        case 'currency':
            $v = strtoupper((string) $value);
            if (!preg_match('/^[A-Z]{3}$/', $v)) {
                $bad();
            }
            return $v;

        case 'ref':
            $id = filter_var($value, FILTER_VALIDATE_INT);
            $table = $spec['table'];
            if ($id === false || !q_one("SELECT id FROM `$table` WHERE id = ? AND trip_id = ?", [$id, $tripId])) {
                $bad('no pertenece a este viaje');
            }
            return $id;

        case 'member':
            $id = filter_var($value, FILTER_VALIDATE_INT);
            if ($id === false || !trip_membership($tripId, $id)) {
                $bad('no es integrante del viaje');
            }
            return $id;
    }

    throw new LogicException("Tipo desconocido: $type");
}
