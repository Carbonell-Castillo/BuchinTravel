<?php
/**
 * Configuración de la API.
 *
 * Orden de prioridad:
 *   1. config.local.php  (recomendado en Hostinger: copia config.example.php)
 *   2. Variables de entorno (las usa Docker)
 *   3. Valores por defecto de abajo
 */
declare(strict_types=1);

$env = static function (string $key, $default = null) {
    $v = getenv($key);
    return ($v === false || $v === '') ? $default : $v;
};

$envBool = static function (string $key, bool $default) use ($env): bool {
    $v = $env($key);
    return $v === null ? $default : filter_var($v, FILTER_VALIDATE_BOOLEAN);
};

$defaults = [
    'db_host'            => $env('DB_HOST', 'localhost'),
    'db_port'            => (int) $env('DB_PORT', '3306'),
    'db_name'            => $env('DB_NAME', 'buchintravel'),
    'db_user'            => $env('DB_USER', 'root'),
    'db_pass'            => $env('DB_PASS', ''),

    // Clave secreta para firmar enlaces de descarga. Si se deja vacía se genera
    // automáticamente y se guarda en storage/.secret
    'app_secret'         => $env('APP_SECRET', ''),

    // Permitir que cualquiera cree una cuenta. Si es false, solo se puede
    // registrar alguien que tenga un código de invitación válido.
    'allow_registration' => $envBool('ALLOW_REGISTRATION', true),

    // Personas por viaje (tú + tu acompañante)
    'max_trip_members'   => (int) $env('MAX_TRIP_MEMBERS', '2'),

    'token_ttl_days'     => (int) $env('TOKEN_TTL_DAYS', '60'),
    'invite_ttl_days'    => (int) $env('INVITE_TTL_DAYS', '7'),

    // Carpeta donde se guardan boletos y documentos (fuera del alcance público)
    'storage_path'       => $env('STORAGE_PATH', __DIR__ . '/storage'),
    'max_upload_mb'      => (int) $env('MAX_UPLOAD_MB', '15'),

    // Orígenes permitidos para desarrollo (next dev en :3000)
    'cors_origins'       => array_filter(array_map('trim', explode(',', (string) $env('CORS_ORIGINS', 'http://localhost:3000,http://127.0.0.1:3000')))),

    // Notificaciones push (Web Push). Las llaves VAPID se generan solas en storage/.vapid.json;
    // aquí solo si quieres fijarlas. app_url es el sitio (se usa como contacto VAPID).
    'app_url'            => $env('APP_URL', ''),
    'vapid_public'       => $env('VAPID_PUBLIC', ''),
    'vapid_private'      => $env('VAPID_PRIVATE', ''),
    // Clave para llamar api/cron.php por URL (cron de Hostinger). Vacío = solo por línea de comandos
    'cron_key'           => $env('CRON_KEY', ''),

    // Modelo de Claude que usa el asistente
    'ai_model'           => $env('AI_MODEL', 'claude-sonnet-5-5'),
    // Opcional: URL base distinta para la API de Anthropic (proxy). Vacío = oficial
    'ai_base_url'        => $env('AI_BASE_URL', ''),

    // Correo (recuperar contraseña). Hostinger: smtp.hostinger.com, puerto 465, ssl,
    // usuario = el buzón completo (p. ej. no-reply@tu-dominio.com). Sin SMTP se usa mail() de PHP.
    'mail_from'          => $env('MAIL_FROM', ''),
    'mail_from_name'     => $env('MAIL_FROM_NAME', 'BuchinTravel'),
    'smtp_host'          => $env('SMTP_HOST', ''),
    'smtp_port'          => (int) $env('SMTP_PORT', '465'),
    'smtp_secure'        => $env('SMTP_SECURE', 'ssl'),   // ssl (465) · tls (587) · vacío (sin cifrar, solo pruebas)
    'smtp_user'          => $env('SMTP_USER', ''),
    'smtp_pass'          => $env('SMTP_PASS', ''),

    'debug'              => $envBool('APP_DEBUG', false),
];

// config.mail.php lo escribe el deploy con los secretos de GitHub (SMTP); config.local.php manda sobre todo
$mailFile = __DIR__ . '/config.mail.php';
$mail = is_file($mailFile) ? require $mailFile : [];
$localFile = __DIR__ . '/config.local.php';
$local = is_file($localFile) ? require $localFile : [];

return array_merge($defaults, is_array($mail) ? $mail : [], is_array($local) ? $local : []);
