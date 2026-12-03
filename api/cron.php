<?php
/**
 * Recordatorios (vuelos, trenes, planes, hospedaje, resumen del día).
 * Programa en Hostinger (hPanel → Avanzado → Cron Jobs), cada 5 minutos:
 *   php /home/USUARIO/domains/TU-DOMINIO/public_html/api/cron.php
 * o por URL (si pones 'cron_key' en config.local.php):
 *   https://tu-dominio.com/api/cron.php?key=TU_CLAVE
 * Sin cron también funciona: se revisa "de paso" con el uso normal de la app.
 */
declare(strict_types=1);

$cli = PHP_SAPI === 'cli';
if ($cli) {
    $_SERVER['REQUEST_METHOD'] = 'GET';
}
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/reminders.php';

if (!$cli) {
    $key = (string) config('cron_key');
    if ($key === '' || !hash_equals($key, (string) ($_GET['key'] ?? ''))) {
        fail('No autorizado', 403);
    }
}
$sent = reminders_tick(true);
json_out(['ok' => true, 'sent' => $sent, 'time' => gmdate('c')]);
