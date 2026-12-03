<?php
/**
 * Autenticación.
 *   POST auth.php?action=register  {name, email, password, invite_code?}
 *   POST auth.php?action=login     {email, password}
 *   GET  auth.php?action=me
 *   POST auth.php?action=logout
 *   POST auth.php?action=update    {name?, color?, current_password?, new_password?}
 *   POST auth.php?action=forgot    {email}            → envía el enlace para restablecer (responde igual exista o no)
 *   GET  auth.php?action=reset_check&token=…          → ¿el enlace sigue vigente?
 *   POST auth.php?action=reset     {token, password}  → cambia la contraseña, cierra sesiones e inicia sesión
 */
declare(strict_types=1);

require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/mail.php';

const USER_COLORS = ['coral', 'ocean', 'lime', 'violet', 'amber', 'rose', 'teal', 'sky'];

$action = (string) ($_GET['action'] ?? '');
$method = request_method();

function clean_email($email): string
{
    $email = mb_strtolower(trim((string) $email));
    if (!filter_var($email, FILTER_VALIDATE_EMAIL) || mb_strlen($email) > 190) {
        fail('Escribe un correo válido', 422, ['field' => 'email']);
    }
    return $email;
}

function check_password($password): string
{
    $password = (string) $password;
    if (mb_strlen($password) < 8) {
        fail('La contraseña debe tener al menos 8 caracteres', 422, ['field' => 'password']);
    }
    if (strlen($password) > 200) {
        fail('La contraseña es demasiado larga', 422, ['field' => 'password']);
    }
    return $password;
}

function throttle_login(): void
{
    $row = q_one(
        'SELECT COUNT(*) AS n FROM login_attempts WHERE ip = ? AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 15 MINUTE)',
        [client_ip()]
    );
    if ((int) $row['n'] >= 10) {
        fail('Demasiados intentos. Espera unos minutos e intenta de nuevo.', 429);
    }
}

function valid_invite(?string $code): ?array
{
    if (!$code) {
        return null;
    }
    return q_one(
        'SELECT * FROM trip_invites WHERE code = ? AND used_by IS NULL AND expires_at > UTC_TIMESTAMP()',
        [$code]
    );
}

if ($action === 'register' && $method === 'POST') {
    $b = body();
    $name = trim(preg_replace('/\s+/u', ' ', (string) ($b['name'] ?? '')) ?? '');
    if (mb_strlen($name) < 2 || mb_strlen($name) > 80) {
        fail('Escribe tu nombre (2 a 80 caracteres)', 422, ['field' => 'name']);
    }
    $email = clean_email($b['email'] ?? '');
    $password = check_password($b['password'] ?? '');

    if (!config('allow_registration') && !valid_invite($b['invite_code'] ?? null)) {
        fail('El registro está cerrado. Necesitas un enlace de invitación.', 403);
    }
    throttle_login();
    if (q_one('SELECT id FROM users WHERE email = ?', [$email])) {
        q('INSERT INTO login_attempts (ip, email) VALUES (?, ?)', [client_ip(), $email]);
        fail('Ya existe una cuenta con ese correo. Inicia sesión.', 409, ['field' => 'email']);
    }

    $color = in_array($b['color'] ?? '', USER_COLORS, true) ? $b['color'] : USER_COLORS[random_int(0, count(USER_COLORS) - 1)];
    q(
        'INSERT INTO users (name, email, password_hash, color) VALUES (?, ?, ?, ?)',
        [$name, $email, password_hash($password, PASSWORD_DEFAULT), $color]
    );
    $id = (int) db()->lastInsertId();
    $user = q_one('SELECT * FROM users WHERE id = ?', [$id]);
    json_out(['token' => issue_token($id), 'user' => public_user($user)], 201);
}

if ($action === 'login' && $method === 'POST') {
    $b = body();
    throttle_login();
    $email = mb_strtolower(trim((string) ($b['email'] ?? '')));
    $password = (string) ($b['password'] ?? '');
    $user = $email !== '' ? q_one('SELECT * FROM users WHERE email = ?', [$email]) : null;

    if (!$user || !password_verify($password, $user['password_hash'])) {
        q('INSERT INTO login_attempts (ip, email) VALUES (?, ?)', [client_ip(), mb_substr($email, 0, 190)]);
        fail('Correo o contraseña incorrectos', 401, ['field' => 'password']);
    }
    if (password_needs_rehash($user['password_hash'], PASSWORD_DEFAULT)) {
        q('UPDATE users SET password_hash = ? WHERE id = ?', [password_hash($password, PASSWORD_DEFAULT), $user['id']]);
    }
    q('DELETE FROM login_attempts WHERE ip = ?', [client_ip()]);
    if (random_int(1, 20) === 1) {
        q('DELETE FROM login_attempts WHERE created_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY)');
    }
    json_out(['token' => issue_token((int) $user['id']), 'user' => public_user($user)]);
}

if ($action === 'me' && $method === 'GET') {
    $user = require_user();
    json_out([
        'user' => public_user($user),
        'settings' => [
            'allow_registration' => (bool) config('allow_registration'),
            'max_trip_members' => (int) config('max_trip_members'),
        ],
    ]);
}

if ($action === 'logout' && $method === 'POST') {
    $token = auth_token();
    if ($token) {
        q('DELETE FROM auth_tokens WHERE token_hash = ?', [hash('sha256', $token)]);
    }
    json_out(['ok' => true]);
}

if ($action === 'update' && $method === 'POST') {
    $user = require_user();
    $b = body();
    $sets = [];
    $params = [];

    if (array_key_exists('name', $b)) {
        $name = trim(preg_replace('/\s+/u', ' ', (string) $b['name']) ?? '');
        if (mb_strlen($name) < 2 || mb_strlen($name) > 80) {
            fail('Escribe tu nombre (2 a 80 caracteres)', 422, ['field' => 'name']);
        }
        $sets[] = 'name = ?';
        $params[] = $name;
    }
    if (array_key_exists('color', $b)) {
        if (!in_array($b['color'], USER_COLORS, true)) {
            fail('Color no válido', 422, ['field' => 'color']);
        }
        $sets[] = 'color = ?';
        $params[] = $b['color'];
    }
    if (!empty($b['new_password'])) {
        if (!password_verify((string) ($b['current_password'] ?? ''), $user['password_hash'])) {
            fail('Tu contraseña actual no es correcta', 422, ['field' => 'current_password']);
        }
        $sets[] = 'password_hash = ?';
        $params[] = password_hash(check_password($b['new_password']), PASSWORD_DEFAULT);
        // Cierra las demás sesiones
        q('DELETE FROM auth_tokens WHERE user_id = ? AND token_hash <> ?', [$user['id'], hash('sha256', (string) auth_token())]);
    }
    if ($sets) {
        $params[] = $user['id'];
        q('UPDATE users SET ' . implode(', ', $sets) . ' WHERE id = ?', $params);
    }
    $fresh = q_one('SELECT * FROM users WHERE id = ?', [$user['id']]);
    json_out(['user' => public_user($fresh)]);
}

/* ------------------------- Recuperar contraseña ------------------------- */

const RESET_TTL_MIN = 60;

/** Dirección del sitio para los enlaces del correo */
function site_url(): string
{
    $u = rtrim((string) config('app_url'), '/');
    if ($u !== '') {
        return $u;
    }
    $origin = (string) ($_SERVER['HTTP_ORIGIN'] ?? '');
    if (preg_match('#^https?://[a-z0-9.\-:]+$#i', $origin)) {
        return $origin;
    }
    $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
    return ($https ? 'https' : 'http') . '://' . ($_SERVER['HTTP_HOST'] ?? 'localhost');
}

function reset_row(string $token): ?array
{
    if (!preg_match('/^[a-f0-9]{64}$/', $token)) {
        return null;
    }
    return q_one(
        'SELECT r.*, u.email, u.name FROM password_resets r JOIN users u ON u.id = r.user_id
         WHERE r.token_hash = ? AND r.used_at IS NULL AND r.expires_at > UTC_TIMESTAMP()',
        [hash('sha256', $token)]
    );
}

/** "bruce@gmail.com" → "br•••@gmail.com" */
function mask_email(string $email): string
{
    [$u, $d] = array_pad(explode('@', $email, 2), 2, '');
    return mb_substr($u, 0, 2) . str_repeat('•', max(1, min(5, mb_strlen($u) - 2))) . '@' . $d;
}

if ($action === 'forgot' && $method === 'POST') {
    $b = body();
    $email = clean_email($b['email'] ?? '');
    $ip = client_ip();
    // Límite: 5 solicitudes por IP y 3 por cuenta cada hora
    $byIp = (int) (q_one('SELECT COUNT(*) n FROM password_resets WHERE ip = ? AND created_at > UTC_TIMESTAMP() - INTERVAL 1 HOUR', [$ip])['n'] ?? 0);
    if ($byIp >= 5) {
        fail('Demasiadas solicitudes. Espera un rato e intenta de nuevo.', 429);
    }
    $user = q_one('SELECT * FROM users WHERE email = ?', [$email]);
    if ($user) {
        $recent = (int) (q_one('SELECT COUNT(*) n FROM password_resets WHERE user_id = ? AND created_at > UTC_TIMESTAMP() - INTERVAL 1 HOUR', [$user['id']])['n'] ?? 0);
        if ($recent < 3) {
            $token = bin2hex(random_bytes(32));
            q('INSERT INTO password_resets (user_id, token_hash, ip, expires_at) VALUES (?, ?, ?, UTC_TIMESTAMP() + INTERVAL ' . RESET_TTL_MIN . ' MINUTE)', [$user['id'], hash('sha256', $token), $ip]);
            $url = site_url() . '/reset/?token=' . $token;
            $first = explode(' ', trim((string) $user['name']))[0];
            $sent = send_mail(
                $email,
                'Restablece tu contraseña de BuchinTravel',
                mail_layout(
                    "Hola, {$first}",
                    "Recibimos una solicitud para cambiar la contraseña de tu cuenta.\nToca el botón para elegir una nueva. El enlace vence en " . RESET_TTL_MIN . ' minutos y solo se puede usar una vez.',
                    'Elegir nueva contraseña',
                    $url,
                    "Si no lo pediste tú, ignora este correo: tu contraseña sigue igual."
                ),
                "Hola, {$first}:\n\nPara elegir una nueva contraseña de BuchinTravel abre este enlace (vence en " . RESET_TTL_MIN . " minutos):\n{$url}\n\nSi no lo pediste tú, ignora este correo."
            );
            if (!$sent) {
                error_log('[BuchinTravel] No se pudo enviar el correo de recuperación (modo ' . mail_mode() . ')');
                if (config('debug')) {
                    error_log("[BuchinTravel] Enlace de recuperación (debug): {$url}");
                }
            }
        }
    }
    if (random_int(1, 20) === 1) {
        q('DELETE FROM password_resets WHERE created_at < UTC_TIMESTAMP() - INTERVAL 7 DAY');
    }
    // Siempre la misma respuesta: no revela si el correo tiene cuenta
    json_out(['ok' => true]);
}

if ($action === 'reset_check' && $method === 'GET') {
    $row = reset_row((string) ($_GET['token'] ?? ''));
    if (!$row) {
        fail('El enlace ya no es válido: venció o ya se usó. Pide uno nuevo.', 410);
    }
    json_out(['ok' => true, 'email' => mask_email((string) $row['email']), 'name' => explode(' ', trim((string) $row['name']))[0]]);
}

if ($action === 'reset' && $method === 'POST') {
    $b = body();
    throttle_login();
    $row = reset_row((string) ($b['token'] ?? ''));
    if (!$row) {
        q('INSERT INTO login_attempts (ip, email) VALUES (?, ?)', [client_ip(), 'reset']);
        fail('El enlace ya no es válido: venció o ya se usó. Pide uno nuevo.', 410);
    }
    $password = check_password($b['password'] ?? '');
    $uid = (int) $row['user_id'];
    q('UPDATE users SET password_hash = ? WHERE id = ?', [password_hash($password, PASSWORD_DEFAULT), $uid]);
    // El enlace (y cualquier otro pendiente) ya no sirve; se cierran todas las sesiones
    q('UPDATE password_resets SET used_at = UTC_TIMESTAMP() WHERE user_id = ? AND used_at IS NULL', [$uid]);
    q('DELETE FROM auth_tokens WHERE user_id = ?', [$uid]);
    $user = q_one('SELECT * FROM users WHERE id = ?', [$uid]);
    $first = explode(' ', trim((string) $user['name']))[0];
    send_mail(
        (string) $user['email'],
        'Tu contraseña de BuchinTravel cambió',
        mail_layout(
            "Listo, {$first}",
            'La contraseña de tu cuenta se cambió el ' . gmdate('d/m/Y \a \l\a\s H:i') . " (UTC).\nPor seguridad cerramos la sesión en tus otros dispositivos.",
            'Abrir BuchinTravel',
            site_url() . '/trips/',
            'Si no fuiste tú, restablece tu contraseña de inmediato desde "¿Olvidaste tu contraseña?".'
        ),
        "Listo, {$first}: la contraseña de tu cuenta de BuchinTravel se cambió. Si no fuiste tú, restablécela de inmediato."
    );
    json_out(['token' => issue_token($uid), 'user' => public_user($user)]);
}

fail('Acción no válida', 404);
