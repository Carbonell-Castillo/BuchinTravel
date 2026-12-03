<?php
/**
 * Integrantes e invitaciones.
 *   GET  members.php?action=preview&code=XXX           → datos públicos de la invitación
 *   POST members.php?action=invite   {trip_id, role}   → crea enlace (solo dueño)
 *   POST members.php?action=revoke   {invite_id}       → anula enlace
 *   POST members.php?action=join     {code}            → unirse al viaje
 *   POST members.php?action=remove   {trip_id, user_id}→ quitar integrante / salir del viaje
 *   POST members.php?action=role     {trip_id, user_id, role}
 */
declare(strict_types=1);

require __DIR__ . '/lib/bootstrap.php';

$action = (string) ($_GET['action'] ?? '');
$method = request_method();

function invite_by_code(string $code): array
{
    if (!preg_match('/^[a-z0-9]{8,32}$/', $code)) {
        fail('El enlace de invitación no es válido', 404);
    }
    $inv = q_one('SELECT * FROM trip_invites WHERE code = ?', [$code]);
    if (!$inv) {
        fail('El enlace de invitación no es válido', 404);
    }
    if ($inv['used_by'] !== null) {
        fail('Esta invitación ya fue usada', 410);
    }
    if (strtotime($inv['expires_at'] . ' UTC') < time()) {
        fail('Esta invitación expiró. Pide un enlace nuevo.', 410);
    }
    return $inv;
}

function member_count(int $tripId): int
{
    return (int) q_one('SELECT COUNT(*) AS n FROM trip_members WHERE trip_id = ?', [$tripId])['n'];
}

if ($action === 'preview' && $method === 'GET') {
    $inv = invite_by_code((string) ($_GET['code'] ?? ''));
    $trip = q_one(
        'SELECT t.id, t.name, t.start_date, t.end_date, t.cover, t.cover_photo, t.emoji, u.name AS owner_name
           FROM trips t JOIN users u ON u.id = t.owner_id WHERE t.id = ?',
        [$inv['trip_id']]
    );
    $trip['destinations'] = q_all(
        'SELECT country_code, city FROM destinations WHERE trip_id = ? ORDER BY start_date IS NULL, start_date, sort_order',
        [$inv['trip_id']]
    );
    $trip['role'] = $inv['role'];
    $trip['full'] = member_count((int) $inv['trip_id']) >= (int) config('max_trip_members');
    $user = current_user();
    $trip['already_member'] = $user ? (bool) trip_membership((int) $inv['trip_id'], (int) $user['id']) : false;
    json_out($trip);
}

$user = require_user();
$uid = (int) $user['id'];

if ($method !== 'POST') {
    fail('Método no permitido', 405);
}
$b = body();

switch ($action) {
    case 'invite': {
        $tripId = body_int($b, 'trip_id');
        require_trip_role($tripId, $user, 'owner');
        if (member_count($tripId) >= (int) config('max_trip_members')) {
            fail('El viaje ya tiene el máximo de ' . (int) config('max_trip_members') . ' integrantes', 409);
        }
        $role = in_array($b['role'] ?? '', ['editor', 'viewer'], true) ? $b['role'] : 'editor';
        // Un solo enlace activo por viaje: se anulan los anteriores
        q('DELETE FROM trip_invites WHERE trip_id = ? AND used_by IS NULL', [$tripId]);
        $code = random_code(24);
        q(
            'INSERT INTO trip_invites (trip_id, code, role, created_by, expires_at)
             VALUES (?, ?, ?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? DAY))',
            [$tripId, $code, $role, $uid, max(1, (int) config('invite_ttl_days'))]
        );
        log_activity($tripId, $uid, 'invite', 'member', null, 'creó un enlace de invitación');
        json_out(q_one('SELECT id, code, role, created_at, expires_at FROM trip_invites WHERE code = ?', [$code]), 201);
    }

    case 'revoke': {
        $inv = q_one('SELECT * FROM trip_invites WHERE id = ?', [body_int($b, 'invite_id')]) ?? fail('Invitación no encontrada', 404);
        require_trip_role((int) $inv['trip_id'], $user, 'owner');
        q('DELETE FROM trip_invites WHERE id = ?', [$inv['id']]);
        json_out(['ok' => true]);
    }

    case 'join': {
        $inv = invite_by_code((string) ($b['code'] ?? ''));
        $tripId = (int) $inv['trip_id'];
        if (trip_membership($tripId, $uid)) {
            json_out(['trip_id' => $tripId, 'already_member' => true]);
        }
        $pdo = db();
        $pdo->beginTransaction();
        // Bloquea el viaje para evitar que dos personas usen el último lugar a la vez
        q('SELECT id FROM trips WHERE id = ? FOR UPDATE', [$tripId]);
        if (member_count($tripId) >= (int) config('max_trip_members')) {
            $pdo->rollBack();
            fail('Este viaje ya está completo', 409);
        }
        q('INSERT INTO trip_members (trip_id, user_id, role) VALUES (?, ?, ?)', [$tripId, $uid, $inv['role']]);
        q('UPDATE trip_invites SET used_by = ?, used_at = UTC_TIMESTAMP() WHERE id = ?', [$uid, $inv['id']]);
        log_activity($tripId, $uid, 'join', 'member', $uid, 'se unió al viaje');
        $pdo->commit();
        json_out(['trip_id' => $tripId]);
    }

    case 'remove': {
        $tripId = body_int($b, 'trip_id');
        $target = body_int($b, 'user_id');
        $me = require_trip_role($tripId, $user, 'viewer');
        $targetM = trip_membership($tripId, $target) ?? fail('Esa persona no está en el viaje', 404);
        if ($targetM['role'] === 'owner') {
            fail('Quien creó el viaje no puede salir. Puedes eliminar el viaje desde Ajustes.', 409);
        }
        if ($target !== $uid && $me['role'] !== 'owner') {
            fail('Solo quien creó el viaje puede quitar integrantes', 403);
        }
        q('DELETE FROM trip_members WHERE trip_id = ? AND user_id = ?', [$tripId, $target]);
        $name = q_one('SELECT name FROM users WHERE id = ?', [$target])['name'] ?? 'alguien';
        log_activity($tripId, $uid, 'leave', 'member', $target, $target === $uid ? 'salió del viaje' : "quitó a $name del viaje");
        json_out(['ok' => true]);
    }

    case 'role': {
        $tripId = body_int($b, 'trip_id');
        $target = body_int($b, 'user_id');
        require_trip_role($tripId, $user, 'owner');
        $role = $b['role'] ?? '';
        if (!in_array($role, ['editor', 'viewer'], true)) {
            fail('Rol no válido', 422);
        }
        $targetM = trip_membership($tripId, $target) ?? fail('Esa persona no está en el viaje', 404);
        if ($targetM['role'] === 'owner') {
            fail('No puedes cambiar el rol del dueño', 409);
        }
        q('UPDATE trip_members SET role = ? WHERE trip_id = ? AND user_id = ?', [$role, $tripId, $target]);
        $name = q_one('SELECT name FROM users WHERE id = ?', [$target])['name'] ?? 'alguien';
        log_activity($tripId, $uid, 'update', 'member', $target, "cambió el permiso de $name a " . ($role === 'editor' ? 'editor' : 'solo lectura'));
        json_out(['ok' => true]);
    }
}

fail('Acción no válida', 404);
