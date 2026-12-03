<?php
declare(strict_types=1);

require __DIR__ . '/lib/bootstrap.php';

$installed = (bool) q_one("SHOW TABLES LIKE 'users'");
json_out([
    'ok'        => true,
    'php'       => PHP_VERSION,
    'installed' => $installed,
    'time'      => gmdate('c'),
]);
