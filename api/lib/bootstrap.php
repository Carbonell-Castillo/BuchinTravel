<?php
/**
 * Núcleo de la API: configuración, errores, JSON, base de datos, CORS y auth.
 * Cada endpoint hace: require __DIR__ . '/lib/bootstrap.php';
 */
declare(strict_types=1);

const ROLE_RANK = ['viewer' => 1, 'editor' => 2, 'owner' => 3];

final class HttpError extends RuntimeException
{
    public function __construct(string $message, public int $status = 400, public array $extra = [])
    {
        parent::__construct($message);
    }
}

function config(?string $key = null)
{
    static $cfg = null;
    if ($cfg === null) {
        $cfg = require __DIR__ . '/../config.php';
    }
    return $key === null ? $cfg : ($cfg[$key] ?? null);
}

/* ------------------------------------------------------------------ */
/*  Errores y respuestas                                              */
/* ------------------------------------------------------------------ */

ini_set('display_errors', '0');
error_reporting(E_ALL);

set_error_handler(static function (int $severity, string $message, string $file, int $line): bool {
    if (!(error_reporting() & $severity)) {
        return false;
    }
    throw new ErrorException($message, 0, $severity, $file, $line);
});

set_exception_handler(static function (Throwable $e): void {
    if ($e instanceof HttpError) {
        json_out(['error' => $e->getMessage()] + $e->extra, $e->status);
    }
    error_log('[BuchinTravel] ' . $e);
    $payload = ['error' => 'Ocurrió un error en el servidor. Intenta de nuevo.'];
    if (config('debug')) {
        $payload['detail'] = $e->getMessage();
    }
    json_out($payload, 500);
});

function json_out($data, int $status = 200): never
{
    if (!headers_sent()) {
        http_response_code($status);
        header('Content-Type: application/json; charset=utf-8');
    }
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

function fail(string $message, int $status = 400, array $extra = []): never
{
    throw new HttpError($message, $status, $extra);
}

/* ------------------------------------------------------------------ */
/*  Cabeceras comunes + CORS (solo para desarrollo con next dev)       */
/* ------------------------------------------------------------------ */

header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: same-origin');
header('Cache-Control: no-store');

(static function (): void {
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    if ($origin !== '' && in_array($origin, (array) config('cors_origins'), true)) {
        header('Access-Control-Allow-Origin: ' . $origin);
        header('Vary: Origin');
        header('Access-Control-Allow-Headers: Content-Type, X-Auth-Token, X-HTTP-Method-Override');
        header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
        header('Access-Control-Max-Age: 86400');
    }
    if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
        http_response_code(204);
        exit;
    }
})();

/* ------------------------------------------------------------------ */
/*  Petición                                                           */
/* ------------------------------------------------------------------ */

/** Método HTTP real. Algunos hostings compartidos bloquean PUT/DELETE, por eso
 *  el frontend envía POST + X-HTTP-Method-Override. */
function request_method(): string
{
    $m = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
    if ($m === 'POST') {
        $o = strtoupper($_SERVER['HTTP_X_HTTP_METHOD_OVERRIDE'] ?? '');
        if (in_array($o, ['PUT', 'PATCH', 'DELETE'], true)) {
            return $o === 'PATCH' ? 'PUT' : $o;
        }
    }
    return $m === 'PATCH' ? 'PUT' : $m;
}

function body(): array
{
    static $data = null;
    if ($data !== null) {
        return $data;
    }
    $ctype = $_SERVER['CONTENT_TYPE'] ?? '';
    if (stripos($ctype, 'application/json') !== false) {
        $raw = file_get_contents('php://input') ?: '';
        if (strlen($raw) > 2_000_000) {
            fail('Petición demasiado grande', 413);
        }
        $decoded = $raw === '' ? [] : json_decode($raw, true, 64, JSON_INVALID_UTF8_SUBSTITUTE);
        if (!is_array($decoded)) {
            fail('JSON inválido', 400);
        }
        $data = $decoded;
    } else {
        $data = $_POST;
    }
    return $data;
}

function query_int(string $key, bool $required = true): ?int
{
    $v = $_GET[$key] ?? null;
    if ($v === null || $v === '') {
        if ($required) {
            fail("Falta el parámetro $key", 400);
        }
        return null;
    }
    $i = filter_var($v, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
    if ($i === false) {
        fail("Parámetro $key inválido", 400);
    }
    return $i;
}

function body_int(array $b, string $key): int
{
    $i = filter_var($b[$key] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
    if ($i === false) {
        fail("Falta o es inválido: $key", 422);
    }
    return $i;
}

function client_ip(): string
{
    return substr((string) ($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0'), 0, 45);
}

/* ------------------------------------------------------------------ */
/*  Base de datos                                                      */
/* ------------------------------------------------------------------ */

function db(): PDO
{
    static $pdo = null;
    if ($pdo === null) {
        $dsn = sprintf(
            'mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4',
            config('db_host'),
            (int) config('db_port'),
            config('db_name')
        );
        try {
            $pdo = new PDO($dsn, (string) config('db_user'), (string) config('db_pass'), [
                PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES   => false,
            ]);
        } catch (PDOException $e) {
            error_log('[BuchinTravel] DB: ' . $e->getMessage());
            fail('No se pudo conectar a la base de datos. Revisa config.local.php', 503);
        }
        $pdo->exec("SET time_zone = '+00:00'");
        require_once __DIR__ . '/migrate.php';
        maybe_migrate($pdo);
    }
    return $pdo;
}

function q(string $sql, array $params = []): PDOStatement
{
    $st = db()->prepare($sql);
    $st->execute($params);
    return $st;
}

function q_one(string $sql, array $params = []): ?array
{
    $row = q($sql, $params)->fetch();
    return $row === false ? null : $row;
}

function q_all(string $sql, array $params = []): array
{
    return q($sql, $params)->fetchAll();
}

/* ------------------------------------------------------------------ */
/*  Autenticación por token (X-Auth-Token)                             */
/* ------------------------------------------------------------------ */

function auth_token(): ?string
{
    $t = (string) ($_SERVER['HTTP_X_AUTH_TOKEN'] ?? '');
    if ($t === '') {
        $h = (string) ($_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '');
        if (preg_match('/Bearer\s+(\S+)/i', $h, $m)) {
            $t = $m[1];
        }
    }
    return preg_match('/^[a-f0-9]{64}$/', $t) ? $t : null;
}

function public_user(array $u): array
{
    return [
        'id'    => (int) $u['id'],
        'name'  => $u['name'],
        'email' => $u['email'],
        'color' => $u['color'],
    ];
}

function current_user(): ?array
{
    static $cached = false;
    if ($cached !== false) {
        return $cached;
    }
    $cached = null;
    $token = auth_token();
    if ($token === null) {
        return null;
    }
    $row = q_one(
        'SELECT u.*, t.id AS token_id, t.last_used_at FROM auth_tokens t
           JOIN users u ON u.id = t.user_id
          WHERE t.token_hash = ? AND t.expires_at > UTC_TIMESTAMP()',
        [hash('sha256', $token)]
    );
    if ($row) {
        // Actualiza "último uso" como mucho una vez por hora
        if ($row['last_used_at'] === null || strtotime($row['last_used_at'] . ' UTC') < time() - 3600) {
            q('UPDATE auth_tokens SET last_used_at = UTC_TIMESTAMP() WHERE id = ?', [$row['token_id']]);
        }
        $cached = $row;
    }
    return $cached;
}

function require_user(): array
{
    $u = current_user();
    if (!$u) {
        fail('Tu sesión expiró. Vuelve a iniciar sesión.', 401);
    }
    // Recordatorios "de paso" (cada ~5 min) por si el servidor no tiene cron
    static $tick = false;
    if (!$tick && PHP_SAPI !== 'cli') {
        $tick = true;
        require_once __DIR__ . '/reminders.php';
        reminders_piggyback();
    }
    return $u;
}

function issue_token(int $userId): string
{
    $token = bin2hex(random_bytes(32));
    $ttl = max(1, (int) config('token_ttl_days'));
    q(
        'INSERT INTO auth_tokens (user_id, token_hash, user_agent, expires_at)
         VALUES (?, ?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? DAY))',
        [$userId, hash('sha256', $token), substr((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 255), $ttl]
    );
    // Limpieza ocasional de tokens vencidos
    if (random_int(1, 50) === 1) {
        q('DELETE FROM auth_tokens WHERE expires_at < UTC_TIMESTAMP()');
    }
    return $token;
}

/* ------------------------------------------------------------------ */
/*  Permisos por viaje                                                 */
/* ------------------------------------------------------------------ */

function trip_membership(int $tripId, int $userId): ?array
{
    return q_one('SELECT * FROM trip_members WHERE trip_id = ? AND user_id = ?', [$tripId, $userId]);
}

/** Exige que el usuario pertenezca al viaje con al menos $minRole. */
function require_trip_role(int $tripId, array $user, string $minRole = 'viewer'): array
{
    $m = trip_membership($tripId, (int) $user['id']);
    if (!$m) {
        fail('No tienes acceso a este viaje', 404);
    }
    if (ROLE_RANK[$m['role']] < ROLE_RANK[$minRole]) {
        fail($minRole === 'owner'
            ? 'Solo quien creó el viaje puede hacer esto'
            : 'Tienes acceso de solo lectura en este viaje', 403);
    }
    return $m;
}

function log_activity(int $tripId, ?int $userId, string $action, ?string $entityType, ?int $entityId, string $summary): void
{
    q(
        'INSERT INTO activity_log (trip_id, user_id, action, entity_type, entity_id, summary) VALUES (?, ?, ?, ?, ?, ?)',
        [$tripId, $userId, $action, $entityType, $entityId, mb_substr($summary, 0, 255)]
    );
    // Aviso push a los demás integrantes (sale después de responder)
    require_once __DIR__ . '/push.php';
    push_on_change($tripId, $userId, $entityType, $summary);
}

/* ------------------------------------------------------------------ */
/*  Utilidades                                                         */
/* ------------------------------------------------------------------ */

function app_secret(): string
{
    $s = (string) config('app_secret');
    if ($s !== '') {
        return $s;
    }
    $file = rtrim((string) config('storage_path'), '/\\') . '/.secret';
    if (is_file($file)) {
        return trim((string) file_get_contents($file));
    }
    ensure_dir(dirname($file));
    $s = bin2hex(random_bytes(32));
    file_put_contents($file, $s, LOCK_EX);
    return $s;
}

function ensure_dir(string $dir): void
{
    if (!is_dir($dir) && !mkdir($dir, 0775, true) && !is_dir($dir)) {
        throw new RuntimeException("No se pudo crear el directorio $dir");
    }
}

function random_code(int $length = 24): string
{
    $alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
    $out = '';
    for ($i = 0; $i < $length; $i++) {
        $out .= $alphabet[random_int(0, strlen($alphabet) - 1)];
    }
    return $out;
}

/** Convierte columnas numéricas/booleanas de MySQL a tipos JSON correctos. */
function cast_row(array $row, array $floats = [], array $bools = []): array
{
    foreach ($floats as $f) {
        if (array_key_exists($f, $row) && $row[$f] !== null) {
            $row[$f] = (float) $row[$f];
        }
    }
    foreach ($bools as $b) {
        if (array_key_exists($b, $row)) {
            $row[$b] = (bool) $row[$b];
        }
    }
    return $row;
}
