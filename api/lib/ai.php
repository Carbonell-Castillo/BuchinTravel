<?php
/**
 * Integración con Claude (Anthropic) mediante el SDK oficial de PHP.
 *
 * - La API key de cada usuario se guarda cifrada (AES-256-GCM) y nunca se
 *   envía al navegador.
 * - Un viaje usa la key de quien pregunta o, si no tiene, la de otro
 *   integrante que la haya compartido con sus viajes.
 */
declare(strict_types=1);

use Anthropic\Beta\Messages\BetaMessage;
use Anthropic\Client;
use Anthropic\Core\Exceptions\APIConnectionException;
use Anthropic\Core\Exceptions\APIStatusException;
use Anthropic\Core\Exceptions\AuthenticationException;
use Anthropic\Core\Exceptions\BadRequestException;
use Anthropic\Core\Exceptions\OverloadedException;
use Anthropic\Core\Exceptions\PermissionDeniedException;
use Anthropic\Core\Exceptions\RateLimitException;
use Anthropic\RequestOptions;

const AI_DEFAULT_MODEL = 'claude-sonnet-5-5';

function ai_model(): string
{
    return (string) (config('ai_model') ?: AI_DEFAULT_MODEL);
}

function ai_boot(): void
{
    $autoload = __DIR__ . '/../vendor/autoload.php';
    if (!is_file($autoload)) {
        fail('Falta la carpeta api/vendor (SDK de Claude). Vuelve a generar el paquete con npm run build:hostinger.', 500);
    }
    require_once $autoload;
    if (!function_exists('openssl_encrypt')) {
        fail('El servidor no tiene la extensión OpenSSL de PHP habilitada.', 500);
    }
}

/* ------------------------------------------------------------------ */
/*  Cifrado de la API key                                              */
/* ------------------------------------------------------------------ */

function ai_crypto_key(): string
{
    return hash('sha256', 'buchintravel-ai-key|' . app_secret(), true);
}

function ai_encrypt(string $plain): string
{
    $iv = random_bytes(12);
    $tag = '';
    $ct = openssl_encrypt($plain, 'aes-256-gcm', ai_crypto_key(), OPENSSL_RAW_DATA, $iv, $tag);
    if ($ct === false) {
        throw new RuntimeException('No se pudo cifrar la API key');
    }
    return base64_encode($iv . $tag . $ct);
}

function ai_decrypt(string $box): ?string
{
    $raw = base64_decode($box, true);
    if ($raw === false || strlen($raw) < 29) {
        return null;
    }
    $plain = openssl_decrypt(substr($raw, 28), 'aes-256-gcm', ai_crypto_key(), OPENSSL_RAW_DATA, substr($raw, 0, 12), substr($raw, 12, 16));
    return $plain === false ? null : $plain;
}

/* ------------------------------------------------------------------ */
/*  Resolución de la key                                               */
/* ------------------------------------------------------------------ */

function ai_key_row(int $userId): ?array
{
    return q_one('SELECT * FROM user_ai_keys WHERE user_id = ?', [$userId]);
}

/**
 * Key a usar para un viaje: la propia o la compartida por otro integrante.
 * @return array{key:string, owner_id:int, owner_name:string}|null
 */
function ai_key_for(int $userId, ?int $tripId): ?array
{
    $own = ai_key_row($userId);
    if ($own && ($k = ai_decrypt($own['key_enc']))) {
        $name = q_one('SELECT name FROM users WHERE id = ?', [$userId])['name'] ?? '';
        return ['key' => $k, 'owner_id' => $userId, 'owner_name' => $name];
    }
    if ($tripId) {
        $rows = q_all(
            'SELECT k.*, u.name FROM user_ai_keys k
               JOIN trip_members m ON m.user_id = k.user_id AND m.trip_id = ?
               JOIN users u ON u.id = k.user_id
              WHERE k.share_with_trips = 1 AND k.user_id <> ?
              ORDER BY m.role = \'owner\' DESC',
            [$tripId, $userId]
        );
        foreach ($rows as $r) {
            if ($k = ai_decrypt($r['key_enc'])) {
                return ['key' => $k, 'owner_id' => (int) $r['user_id'], 'owner_name' => $r['name']];
            }
        }
    }
    return null;
}

function ai_require_key(int $userId, ?int $tripId): array
{
    return ai_key_for($userId, $tripId)
        ?? fail('Vincula tu API key de Claude en Mi cuenta para usar el asistente.', 412, ['code' => 'no_key']);
}

/* ------------------------------------------------------------------ */
/*  Cliente y llamadas                                                 */
/* ------------------------------------------------------------------ */

function ai_client(string $apiKey): Client
{
    return new Client(
        apiKey: $apiKey,
        baseUrl: config('ai_base_url') ?: null,
        requestOptions: RequestOptions::with(timeout: 120.0, maxRetries: 1),
    );
}

/** Convierte errores del SDK en mensajes claros para la app. */
function ai_guard(callable $fn)
{
    try {
        return $fn();
    } catch (AuthenticationException) {
        fail('La API key de Claude no es válida o fue revocada. Revísala en Mi cuenta.', 400, ['code' => 'invalid_key']);
    } catch (PermissionDeniedException) {
        fail('Tu API key no tiene permiso para usar este modelo de Claude.', 403);
    } catch (RateLimitException) {
        fail('Llegaste al límite de uso de tu cuenta de Claude. Intenta de nuevo en un minuto.', 429);
    } catch (OverloadedException) {
        fail('Claude está saturado en este momento. Intenta de nuevo en unos segundos.', 503);
    } catch (BadRequestException $e) {
        $msg = (string) $e->getAPIMessage();
        if (stripos($msg, 'credit') !== false || stripos($msg, 'balance') !== false) {
            fail('Tu cuenta de Anthropic no tiene saldo. Agrega créditos en console.anthropic.com.', 402);
        }
        error_log('[BuchinTravel] Claude 400: ' . $msg);
        fail('Claude no pudo procesar la solicitud' . ($msg ? ": $msg" : '.'), 400, ['code' => 'bad_request']);
    } catch (APIStatusException $e) {
        error_log('[BuchinTravel] Claude ' . $e->status . ': ' . $e->getAPIMessage());
        fail('Claude respondió con un error (' . ($e->status ?? '?') . '). Intenta de nuevo.', 502);
    } catch (APIConnectionException) {
        fail('No se pudo conectar con Claude o tardó demasiado. Intenta de nuevo.', 504);
    }
}

/**
 * Llamada a Claude Sonnet con respaldo automático del servidor
 * (fallbacks: "default") si el modelo declina por políticas de seguridad.
 */
function ai_create(string $apiKey, array $params): BetaMessage
{
    @set_time_limit(180);
    /** @var BetaMessage $msg */
    $msg = ai_guard(static fn () => ai_client($apiKey)->beta->messages->create(
        ...$params,
        model: ai_model(),
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
    ));
    if ($msg->stopReason === 'refusal') {
        fail('Claude no puede ayudar con esta solicitud. Intenta reformularla.', 422);
    }
    return $msg;
}

/** Texto de la respuesta (ignora bloques de razonamiento y de herramientas). */
function ai_text(BetaMessage $msg): string
{
    $out = '';
    foreach ($msg->content as $block) {
        if ($block->type === 'text') {
            $out .= $block->text;
        }
    }
    return trim($out);
}

/** Fuentes web citadas en la respuesta. */
function ai_sources(BetaMessage $msg): array
{
    $sources = [];
    foreach ($msg->content as $block) {
        if ($block->type !== 'text' || empty($block->citations)) {
            continue;
        }
        foreach ($block->citations as $c) {
            if (isset($c->url) && !isset($sources[$c->url])) {
                $sources[$c->url] = ['url' => $c->url, 'title' => $c->title ?? $c->url];
            }
        }
    }
    return array_values($sources);
}

function ai_json(BetaMessage $msg): array
{
    if ($msg->stopReason === 'max_tokens') {
        fail('La respuesta de Claude quedó incompleta. Intenta con una pregunta más concreta.', 502);
    }
    $data = json_decode(ai_text($msg), true);
    if (!is_array($data)) {
        fail('Claude devolvió una respuesta inesperada. Intenta de nuevo.', 502);
    }
    return $data;
}

/* ------------------------------------------------------------------ */
/*  Contexto del viaje                                                 */
/* ------------------------------------------------------------------ */

function ai_trip_context(int $tripId): string
{
    $t = q_one('SELECT * FROM trips WHERE id = ?', [$tripId]);
    $L = [];
    $L[] = "VIAJE: {$t['name']} · del " . ($t['start_date'] ?? '¿?') . ' al ' . ($t['end_date'] ?? '¿?') . " · moneda principal {$t['currency']}";
    if ($t['description']) {
        $L[] = 'Descripción: ' . $t['description'];
    }
    $members = q_all('SELECT u.name, m.role FROM trip_members m JOIN users u ON u.id = m.user_id WHERE m.trip_id = ?', [$tripId]);
    $L[] = 'Viajeros: ' . implode(', ', array_map(static fn ($m) => $m['name'] . ($m['role'] === 'owner' ? ' (organiza)' : ''), $members));

    $dests = q_all('SELECT * FROM destinations WHERE trip_id = ? ORDER BY start_date IS NULL, start_date, sort_order', [$tripId]);
    $L[] = "\nDESTINOS (país ISO, ciudad, fechas):";
    foreach ($dests as $d) {
        $L[] = "- {$d['country_code']} " . ($d['city'] ?: '') . ': ' . ($d['start_date'] ?? '?') . ' → ' . ($d['end_date'] ?? '?') . ($d['notes'] ? " · notas: {$d['notes']}" : '');
    }
    if (!$dests) {
        $L[] = '(sin destinos registrados)';
    }

    // Boletos por persona, agrupados por vuelo/tren
    $passes = ['f' => [], 't' => []];
    try {
        foreach (q_all('SELECT p.*, u.name AS member_name FROM passes p LEFT JOIN users u ON u.id = p.member_id WHERE p.trip_id = ? ORDER BY p.id', [$tripId]) as $p) {
            $name = trim((string) ($p['name'] ?: $p['member_name'])) ?: 'pasajero';
            $bits = array_filter([$p['car'] ? "coche {$p['car']}" : '', $p['seat'] ? "asiento {$p['seat']}" : '', (string) $p['seat_class']]);
            $txt = $name . ($bits ? ' (' . implode(', ', $bits) . ')' : '');
            if ($p['flight_id']) {
                $passes['f'][(int) $p['flight_id']][] = $txt;
            } elseif ($p['train_id']) {
                $passes['t'][(int) $p['train_id']][] = $txt;
            }
        }
    } catch (Throwable) {
        // tabla aún sin migrar
    }
    $who = static fn (array $list): string => $list ? ' · boletos: ' . implode('; ', $list) : '';

    $L[] = "\nVUELOS (hora local del boleto; #id para referirte a ellos):";
    foreach (q_all('SELECT * FROM flights WHERE trip_id = ? ORDER BY depart_at', [$tripId]) as $f) {
        $L[] = "#{$f['id']} " . sprintf(
            '- %s %s %s(%s) → %s(%s) · sale %s · llega %s%s%s',
            $f['airline'] ?? '',
            $f['flight_number'] ?? '',
            $f['from_code'],
            $f['from_city'] ?? '',
            $f['to_code'],
            $f['to_city'] ?? '',
            substr($f['depart_at'], 0, 16),
            $f['arrive_at'] ? substr($f['arrive_at'], 0, 16) : '?',
            $f['terminal'] ? " · terminal {$f['terminal']}" : '',
            $f['notes'] ? " · {$f['notes']}" : ''
        ) . $who($passes['f'][(int) $f['id']] ?? []);
    }

    $L[] = "\nTRENES, BUSES Y FERRIS (hora local; #id):";
    foreach (q_all('SELECT * FROM trains WHERE trip_id = ? ORDER BY depart_at', [$tripId]) as $t) {
        $L[] = "#{$t['id']} " . sprintf(
            '- [%s] %s %s · %s%s → %s%s · sale %s · llega %s%s%s',
            $t['mode'],
            $t['operator'] ?? '',
            $t['number'] ?? '',
            $t['from_station'],
            $t['from_city'] ? " ({$t['from_city']})" : '',
            $t['to_station'],
            $t['to_city'] ? " ({$t['to_city']})" : '',
            substr($t['depart_at'], 0, 16),
            $t['arrive_at'] ? substr($t['arrive_at'], 0, 16) : '?',
            $t['seats'] ? " · asientos {$t['seats']}" : '',
            $t['notes'] ? " · {$t['notes']}" : ''
        ) . $who($passes['t'][(int) $t['id']] ?? []);
    }

    $L[] = "\nHOSPEDAJE:";
    foreach (q_all('SELECT * FROM lodgings WHERE trip_id = ? ORDER BY check_in', [$tripId]) as $l) {
        $L[] = "#{$l['id']} - {$l['name']} · check-in " . substr((string) $l['check_in'], 0, 16) . ' · check-out ' . substr((string) $l['check_out'], 0, 16)
            . ($l['address'] ? " · {$l['address']}" : '') . ($l['lat'] ? " · coords {$l['lat']},{$l['lng']}" : '');
    }

    $L[] = "\nLUGARES GUARDADOS (categoría, nombre, estado):";
    foreach (q_all('SELECT p.*, d.city FROM places p LEFT JOIN destinations d ON d.id = p.destination_id WHERE p.trip_id = ? ORDER BY p.name', [$tripId]) as $p) {
        $L[] = "- [{$p['category']}] {$p['name']}" . ($p['city'] ? " ({$p['city']})" : '')
            . ($p['must_go'] ? ' · imperdible' : '') . ($p['visited'] ? ' · ya visitado' : '')
            . ($p['address'] ? " · {$p['address']}" : '') . ($p['notes'] ? " · {$p['notes']}" : '');
    }

    $L[] = "\nITINERARIO POR DÍA:";
    $day = null;
    foreach (q_all('SELECT a.*, p.name AS place_name FROM activities a LEFT JOIN places p ON p.id = a.place_id WHERE a.trip_id = ? ORDER BY a.day, a.start_time IS NULL, a.start_time', [$tripId]) as $a) {
        if ($a['day'] !== $day) {
            $day = $a['day'];
            $L[] = "{$day}:";
        }
        $L[] = "  #{$a['id']} - " . ($a['start_time'] ? substr($a['start_time'], 0, 5) . ($a['end_time'] ? '–' . substr($a['end_time'], 0, 5) : '') : 'sin hora') . " [{$a['category']}] {$a['title']}"
            . ($a['place_name'] && $a['place_name'] !== $a['title'] ? " @ {$a['place_name']}" : '')
            . ($a['done'] ? ' (hecho)' : '') . ($a['notes'] ? " · {$a['notes']}" : '');
    }

    $todo = q_all('SELECT list, text, day FROM checklist_items WHERE trip_id = ? AND done = 0 ORDER BY day IS NULL, day, sort_order', [$tripId]);
    if ($todo) {
        $L[] = "\nPENDIENTES SIN HACER (con día = pendiente de ese día del viaje):";
        foreach ($todo as $c) {
            $L[] = '- ' . ($c['day'] ? "[{$c['day']}] " : '') . ($c['list'] === 'packing' ? '[equipaje] ' : '') . $c['text'];
        }
    }

    // Documentos importantes: tipo, de quién y vigencia (del número solo los últimos 4, por privacidad)
    try {
        $docs = q_all('SELECT d.kind, d.title, d.number, d.issuer, d.expires_on, u.name FROM travel_docs d LEFT JOIN users u ON u.id = d.member_id WHERE d.trip_id = ?', [$tripId]);
        $L[] = "\nDOCUMENTOS IMPORTANTES REGISTRADOS (pasaporte, visa, seguro…):";
        foreach ($docs as $d) {
            $num = trim((string) $d['number']);
            $L[] = '- ' . ($d['title'] ?: $d['kind']) . ' · ' . ($d['name'] ?: 'todos')
                . ($num !== '' ? ' · número terminado en ' . substr($num, -4) : ' · sin número')
                . ($d['issuer'] ? " · {$d['issuer']}" : '') . ($d['expires_on'] ? " · vence {$d['expires_on']}" : '');
        }
        if (!$docs) {
            $L[] = '(ninguno: sugiere registrar pasaportes, visas y seguro de viaje si aplica)';
        }
    } catch (Throwable) {
        // tabla aún sin migrar
    }

    $notes = q_all('SELECT title, content, pinned FROM notes WHERE trip_id = ? ORDER BY pinned DESC, updated_at DESC LIMIT 15', [$tripId]);
    if ($notes) {
        $L[] = "\nNOTAS:";
        foreach ($notes as $n) {
            $L[] = '- ' . ($n['pinned'] ? '[Importante] ' : '') . ($n['title'] ? "{$n['title']}: " : '') . mb_strimwidth((string) $n['content'], 0, 500, '…');
        }
    }

    $spent = q_all('SELECT currency, SUM(amount) AS total, COUNT(*) AS n FROM expenses WHERE trip_id = ? GROUP BY currency', [$tripId]);
    if ($spent) {
        $L[] = "\nGASTOS REGISTRADOS: " . implode(', ', array_map(static fn ($s) => number_format((float) $s['total'], 2) . " {$s['currency']} ({$s['n']})", $spent));
        // Los últimos, para no proponer un gasto que ya está registrado
        foreach (q_all('SELECT title, amount, currency, spent_on FROM expenses WHERE trip_id = ? ORDER BY id DESC LIMIT 25', [$tripId]) as $e) {
            $L[] = "- {$e['title']}: " . number_format((float) $e['amount'], 2, '.', '') . " {$e['currency']}" . ($e['spent_on'] ? " ({$e['spent_on']})" : '');
        }
    }

    return implode("\n", $L);
}
