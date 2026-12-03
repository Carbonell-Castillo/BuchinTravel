<?php
/**
 * Instalador de un solo uso: crea las tablas si la base de datos está vacía.
 * Visita https://tu-dominio.com/api/install.php una vez tras configurar
 * config.local.php. Si las tablas ya existen, no hace nada.
 */
declare(strict_types=1);

require __DIR__ . '/lib/bootstrap.php';

if (q_one("SHOW TABLES LIKE 'users'")) {
    json_out(['ok' => true, 'message' => 'La base de datos ya estaba instalada. Puedes borrar este archivo si quieres.']);
}

$sql = (string) file_get_contents(__DIR__ . '/schema.sql');
$sql = preg_replace('/^\s*--.*$/m', '', $sql) ?? '';
$created = 0;
foreach (array_filter(array_map('trim', explode(';', $sql))) as $statement) {
    db()->exec($statement);
    $created++;
}

json_out(['ok' => true, 'message' => "Instalación completada ($created tablas). Ya puedes crear tu cuenta."]);
