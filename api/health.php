<?php
declare(strict_types=1);

require __DIR__ . '/lib/bootstrap.php';

$installed = (bool) q_one("SHOW TABLES LIKE 'users'");
json_out([
    'ok'        => true,
    'php'       => PHP_VERSION,
    'installed' => $installed,
    // Notificaciones push: dependencias de PHP disponibles (las llaves se crean al primer uso)
    'push'      => is_file(__DIR__ . '/vendor/minishlink/web-push/src/WebPush.php') && extension_loaded('openssl'),
    // Correo para recuperar contraseña: smtp (recomendado) · mail (mail() de PHP) · off
    'mail'      => (static function (): string {
        require_once __DIR__ . '/lib/mail.php';
        return mail_mode();
    })(),
    'math'      => extension_loaded('gmp') ? 'gmp' : (extension_loaded('bcmath') ? 'bcmath' : 'php'),
    'time'      => gmdate('c'),
]);
