<?php
/**
 * Notificaciones push (Web Push con llaves VAPID: no necesita Firebase).
 *
 * - Las llaves VAPID se generan solas la primera vez y se guardan en storage/.vapid.json.
 *   (También se pueden fijar en config.local.php: vapid_public / vapid_private.)
 * - push_notify() solo encola; los avisos salen al terminar la petición, después de
 *   responderle al usuario, para no hacerla más lenta.
 */
declare(strict_types=1);

use Minishlink\WebPush\Subscription;
use Minishlink\WebPush\VAPID;
use Minishlink\WebPush\WebPush;

const PUSH_DEFAULT_PREFS = [
    'changes'   => true,  // cambios de tu acompañante
    'transport' => true,  // vuelos y trenes
    'plans'     => true,  // actividades por empezar (con hora para salir)
    'lodging'   => true,  // check-in / check-out
    'daily'     => true,  // resumen del día y la víspera de salir
];

function push_autoload(): bool
{
    $f = __DIR__ . '/../vendor/autoload.php';
    if (!is_file($f)) {
        return false;
    }
    require_once $f;
    return class_exists(WebPush::class);
}

/** Llaves VAPID: de la configuración o generadas una vez en storage */
function push_vapid(): ?array
{
    static $keys = null;
    if ($keys !== null) {
        return $keys ?: null;
    }
    $pub = (string) config('vapid_public');
    $priv = (string) config('vapid_private');
    if ($pub !== '' && $priv !== '') {
        return $keys = ['publicKey' => $pub, 'privateKey' => $priv];
    }
    $file = rtrim((string) config('storage_path'), '/\\') . '/.vapid.json';
    if (is_file($file)) {
        $j = json_decode((string) file_get_contents($file), true);
        if (!empty($j['publicKey']) && !empty($j['privateKey'])) {
            return $keys = $j;
        }
    }
    if (!push_autoload()) {
        $keys = [];
        return null;
    }
    try {
        $new = VAPID::createVapidKeys();
        ensure_dir(dirname($file));
        // Escritura exclusiva: si dos peticiones llegan juntas, gana la primera
        $fh = @fopen($file, 'x');
        if ($fh) {
            fwrite($fh, json_encode($new));
            fclose($fh);
            @chmod($file, 0600);
            return $keys = $new;
        }
        $j = json_decode((string) file_get_contents($file), true);
        return $keys = (!empty($j['publicKey']) ? $j : []);
    } catch (Throwable $e) {
        error_log('[BuchinTravel] VAPID: ' . $e->getMessage());
        $keys = [];
        return null;
    }
}

function push_prefs(?string $raw): array
{
    $j = $raw ? json_decode($raw, true) : null;
    $out = PUSH_DEFAULT_PREFS;
    if (is_array($j)) {
        foreach ($out as $k => $_) {
            if (array_key_exists($k, $j)) {
                $out[$k] = (bool) $j[$k];
            }
        }
    }
    return $out;
}

/**
 * Marca un aviso como enviado. Devuelve false si ya se había enviado (o, con $window,
 * si se envió hace menos de $window segundos), para no repetir.
 */
function push_claim(int $userId, string $key, int $window = 0): bool
{
    $key = mb_substr($key, 0, 120);
    if ($window > 0) {
        $prev = q_one('SELECT sent_at FROM push_sent WHERE user_id = ? AND kind_key = ?', [$userId, $key]);
        if ($prev && strtotime($prev['sent_at'] . ' UTC') > time() - $window) {
            return false;
        }
        q('INSERT INTO push_sent (user_id, kind_key, sent_at) VALUES (?, ?, UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE sent_at = UTC_TIMESTAMP()', [$userId, $key]);
        return true;
    }
    try {
        q('INSERT INTO push_sent (user_id, kind_key) VALUES (?, ?)', [$userId, $key]);
        return true;
    } catch (PDOException) {
        return false; // ya existía (llave única)
    }
}

/** Encola un aviso para uno o varios usuarios; sale al terminar la petición */
function push_notify(array $userIds, array $payload): void
{
    global $__pushQueue;
    if (!isset($__pushQueue)) {
        $__pushQueue = [];
        register_shutdown_function('push_flush_after_response');
    }
    foreach (array_unique(array_map('intval', $userIds)) as $uid) {
        if ($uid > 0) {
            $__pushQueue[] = [$uid, $payload];
        }
    }
}

/** Responde al usuario primero y después envía lo encolado */
function push_flush_after_response(): void
{
    global $__pushQueue;
    if (empty($__pushQueue)) {
        return;
    }
    ignore_user_abort(true);
    if (function_exists('fastcgi_finish_request')) {
        @fastcgi_finish_request();
    } elseif (function_exists('litespeed_finish_request')) {
        @litespeed_finish_request();
    }
    $queue = $__pushQueue;
    $__pushQueue = [];
    try {
        push_send($queue);
    } catch (Throwable $e) {
        error_log('[BuchinTravel] Push: ' . $e->getMessage());
    }
}

/**
 * Envía ya. $items = [[userId, payload], …]. Devuelve cuántos llegaron.
 * Las suscripciones vencidas (404/410) se borran.
 */
function push_send(array $items): int
{
    $vapid = push_vapid();
    if (!$items || !$vapid || !push_autoload()) {
        return 0;
    }
    $byUser = [];
    foreach ($items as [$uid]) {
        $byUser[$uid] ??= q_all('SELECT * FROM push_subscriptions WHERE user_id = ?', [$uid]);
    }
    if (!array_filter($byUser)) {
        return 0; // nadie tiene dispositivos suscritos
    }
    $site = rtrim((string) (config('app_url') ?: ''), '/');
    // Sin GMP/BCMath la librería avisa (E_USER_NOTICE) que irá más lenta: no es un error
    $wp = @new WebPush(['VAPID' => ['subject' => $site !== '' ? $site : 'mailto:avisos@buchintravel.app', 'publicKey' => $vapid['publicKey'], 'privateKey' => $vapid['privateKey']]], ['TTL' => 6 * 3600, 'urgency' => 'high'], 12);
    $wp->setReuseVAPIDHeaders(true);

    $map = [];
    foreach ($items as [$uid, $payload]) {
        foreach ($byUser[$uid] as $s) {
            $wp->queueNotification(
                Subscription::create(['endpoint' => $s['endpoint'], 'publicKey' => $s['p256dh'], 'authToken' => $s['auth'], 'contentEncoding' => 'aes128gcm']),
                json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)
            );
            $map[$s['endpoint']] = (int) $s['id'];
        }
    }
    $ok = 0;
    foreach ($wp->flush() as $report) {
        $endpoint = $report->getEndpoint();
        if ($report->isSuccess()) {
            $ok++;
        } elseif ($report->isSubscriptionExpired() && isset($map[$endpoint])) {
            q('DELETE FROM push_subscriptions WHERE id = ?', [$map[$endpoint]]);
        } else {
            error_log('[BuchinTravel] Push fallido: ' . $report->getReason());
        }
    }
    return $ok;
}

/* ------------------------------------------------------------------ */
/*  Cambios en el viaje → aviso a los demás integrantes                */
/* ------------------------------------------------------------------ */

/** Pestaña de la app que corresponde a cada tipo de registro */
function push_tab_for(?string $entityType): string
{
    return match ($entityType) {
        'flights' => 'vuelos',
        'trains', 'passes' => 'trenes',
        'lodgings' => 'hospedaje',
        'places' => 'lugares',
        'activities' => 'itinerario',
        'notes' => 'notas',
        'checklist' => 'checklist',
        'expenses' => 'gastos',
        'documents' => 'boletos',
        'destinations' => 'ruta',
        default => 'actividad',
    };
}

/**
 * Lo llama log_activity(): avisa a los demás integrantes. Para no saturar, cada
 * persona recibe a lo más un aviso por acompañante cada 10 minutos.
 */
function push_on_change(int $tripId, ?int $actorId, ?string $entityType, string $summary): void
{
    if (!$actorId) {
        return;
    }
    try {
        $rows = q_all(
            'SELECT u.id, u.notify_prefs FROM trip_members m JOIN users u ON u.id = m.user_id
             WHERE m.trip_id = ? AND m.user_id <> ? AND EXISTS (SELECT 1 FROM push_subscriptions s WHERE s.user_id = u.id)',
            [$tripId, $actorId]
        );
        if (!$rows) {
            return;
        }
        $actor = q_one('SELECT name FROM users WHERE id = ?', [$actorId]);
        $trip = q_one('SELECT name FROM trips WHERE id = ?', [$tripId]);
        $first = explode(' ', trim((string) ($actor['name'] ?? 'Alguien')))[0];
        $targets = [];
        foreach ($rows as $r) {
            if (push_prefs($r['notify_prefs'])['changes'] && push_claim((int) $r['id'], "chg:{$tripId}:{$actorId}", 600)) {
                $targets[] = (int) $r['id'];
            }
        }
        if ($targets) {
            push_notify($targets, [
                'title' => "{$first} · " . ($trip['name'] ?? 'Tu viaje'),
                'body'  => mb_strtoupper(mb_substr($summary, 0, 1)) . mb_substr($summary, 1),
                'url'   => "/trip/?id={$tripId}&tab=" . push_tab_for($entityType),
                'tag'   => "chg-{$tripId}",
            ]);
        }
    } catch (Throwable $e) {
        error_log('[BuchinTravel] Push cambio: ' . $e->getMessage());
    }
}
