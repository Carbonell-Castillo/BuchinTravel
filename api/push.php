<?php
/**
 * Notificaciones push del dispositivo.
 *   GET  push.php?action=key                         → llave pública VAPID
 *   POST push.php?action=subscribe   {subscription, tz}   (también refresca la zona horaria)
 *   POST push.php?action=unsubscribe {endpoint}
 *   GET  push.php?action=prefs                       → preferencias + dispositivos
 *   POST push.php?action=prefs       {changes, transport, plans, lodging, daily}
 *   POST push.php?action=test                        → aviso de prueba a tus dispositivos
 */
declare(strict_types=1);

require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/push.php';

$user = require_user();
$uid = (int) $user['id'];
$action = (string) ($_GET['action'] ?? '');
$method = request_method();

if ($action === 'key' && $method === 'GET') {
    $v = push_vapid();
    if (!$v) {
        fail('Las notificaciones no están disponibles en este servidor (faltan las dependencias de PHP).', 503);
    }
    json_out(['publicKey' => $v['publicKey']]);
}

if ($action === 'prefs' && $method === 'GET') {
    $row = q_one('SELECT notify_prefs FROM users WHERE id = ?', [$uid]);
    json_out([
        'prefs'   => push_prefs($row['notify_prefs'] ?? null),
        'devices' => (int) (q_one('SELECT COUNT(*) n FROM push_subscriptions WHERE user_id = ?', [$uid])['n'] ?? 0),
    ]);
}

if ($method !== 'POST') {
    fail('Método no permitido', 405);
}
$b = body();

if ($action === 'subscribe') {
    $s = is_array($b['subscription'] ?? null) ? $b['subscription'] : [];
    $endpoint = (string) ($s['endpoint'] ?? '');
    $p256 = (string) ($s['keys']['p256dh'] ?? '');
    $auth = (string) ($s['keys']['auth'] ?? '');
    if (!preg_match('#^https://#', $endpoint) || strlen($endpoint) > 1000 || $p256 === '' || $auth === '' || strlen($p256) > 255 || strlen($auth) > 255) {
        fail('Suscripción no válida', 422);
    }
    $tz = (string) ($b['tz'] ?? '');
    if ($tz !== '' && !in_array($tz, DateTimeZone::listIdentifiers(), true)) {
        $tz = '';
    }
    $hash = hash('sha256', $endpoint);
    $ua = mb_substr((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 190);
    q(
        'INSERT INTO push_subscriptions (user_id, endpoint, endpoint_hash, p256dh, auth, tz, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), p256dh = VALUES(p256dh), auth = VALUES(auth), tz = COALESCE(VALUES(tz), tz), user_agent = VALUES(user_agent), last_seen = UTC_TIMESTAMP()',
        [$uid, $endpoint, $hash, $p256, $auth, $tz ?: null, $ua]
    );
    json_out(['ok' => true]);
}

if ($action === 'unsubscribe') {
    $endpoint = (string) ($b['endpoint'] ?? '');
    q('DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint_hash = ?', [$uid, hash('sha256', $endpoint)]);
    json_out(['ok' => true]);
}

if ($action === 'prefs') {
    $prefs = push_prefs(json_encode($b));
    q('UPDATE users SET notify_prefs = ? WHERE id = ?', [json_encode($prefs), $uid]);
    json_out(['prefs' => $prefs]);
}

if ($action === 'test') {
    $first = explode(' ', trim((string) $user['name']))[0];
    $sent = push_send([[$uid, [
        'title' => "¡Listo, {$first}! 🎉",
        'body'  => 'Así te llegarán los avisos de vuelos, trenes, planes y cambios del viaje.',
        'url'   => '/trips/',
        'tag'   => 'test',
    ]]]);
    if (!$sent) {
        fail('No se pudo enviar. Vuelve a activar las notificaciones en este dispositivo.', 409);
    }
    json_out(['ok' => true, 'sent' => $sent]);
}

fail('Acción no válida', 404);
