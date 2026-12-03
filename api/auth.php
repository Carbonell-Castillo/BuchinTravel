<?php
/**
 * Autenticación.
 *   POST auth.php?action=register  {name, email, password, invite_code?}
 *   POST auth.php?action=login     {email, password}
 *   GET  auth.php?action=me
 *   POST auth.php?action=logout
 *   POST auth.php?action=update    {name?, color?, current_password?, new_password?}
 */
declare(strict_types=1);

require __DIR__ . '/lib/bootstrap.php';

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

fail('Acción no válida', 404);
