<?php
/**
 * Recordatorios automáticos (se revisan cada ~5 minutos):
 *   - Vuelo: 24 h antes (check-in en línea) y 3 h antes.
 *   - Tren/bus/ferry: 1 h antes, con tu coche y asiento.
 *   - Actividad: cuando toca salir (según la guía de "cómo llegar") o 30 min antes.
 *   - Hospedaje: el día del check-in y del check-out.
 *   - Resumen del día a las 8:00 y, la víspera de salir, los pendientes de "antes de salir".
 *
 * Las horas del viaje son hora local. "Ahora" se calcula con la zona horaria del
 * teléfono de cada persona (se actualiza cada vez que abre la app), así sigue al viajero.
 */
declare(strict_types=1);

require_once __DIR__ . '/push.php';

const REMINDER_GRACE = 50 * 60; // si el cron se atrasa, todavía se avisa dentro de este margen

/** Corre los recordatorios si pasaron 5 min desde la última vez (con candado). Devuelve avisos enviados. */
function reminders_tick(bool $force = false): int
{
    $dir = rtrim((string) config('storage_path'), '/\\');
    $stamp = "$dir/.reminders-last";
    if (!$force && is_file($stamp) && (time() - (int) @filemtime($stamp)) < 290) {
        return 0;
    }
    ensure_dir($dir);
    $lock = @fopen("$dir/.reminders.lock", 'c');
    if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) {
        return 0;
    }
    try {
        @touch($stamp);
        return reminders_run();
    } catch (Throwable $e) {
        error_log('[BuchinTravel] Recordatorios: ' . $e->getMessage());
        return 0;
    } finally {
        flock($lock, LOCK_UN);
        fclose($lock);
        if (random_int(1, 50) === 1) {
            q('DELETE FROM push_sent WHERE sent_at < UTC_TIMESTAMP() - INTERVAL 60 DAY');
        }
    }
}

/** Revisión "de paso": después de responder una petición normal, si nadie configuró el cron */
function reminders_piggyback(): void
{
    register_shutdown_function(static function (): void {
        $stamp = rtrim((string) config('storage_path'), '/\\') . '/.reminders-last';
        if (is_file($stamp) && (time() - (int) @filemtime($stamp)) < 290) {
            return;
        }
        ignore_user_abort(true);
        if (function_exists('fastcgi_finish_request')) {
            @fastcgi_finish_request();
        } elseif (function_exists('litespeed_finish_request')) {
            @litespeed_finish_request();
        }
        reminders_tick();
    });
}

function reminders_run(): int
{
    if (!push_vapid()) {
        return 0;
    }
    // Personas con al menos un dispositivo, y su zona horaria más reciente
    $people = q_all(
        'SELECT u.id, u.name, u.notify_prefs,
                (SELECT s.tz FROM push_subscriptions s WHERE s.user_id = u.id AND s.tz IS NOT NULL ORDER BY s.last_seen DESC LIMIT 1) AS tz
         FROM users u WHERE EXISTS (SELECT 1 FROM push_subscriptions s WHERE s.user_id = u.id)'
    );
    $queue = [];
    foreach ($people as $p) {
        $prefs = push_prefs($p['notify_prefs']);
        try {
            $tz = new DateTimeZone($p['tz'] ?: 'UTC');
        } catch (Throwable) {
            $tz = new DateTimeZone('UTC');
        }
        $now = new DateTimeImmutable('now', $tz);
        $nowTs = $now->getTimestamp();
        $today = $now->format('Y-m-d');

        // Viajes que están por empezar o en curso
        $trips = q_all(
            'SELECT t.* FROM trips t JOIN trip_members m ON m.trip_id = t.id
             WHERE m.user_id = ? AND (t.start_date IS NULL OR t.start_date <= ?) AND (t.end_date IS NULL OR t.end_date >= ?)',
            [$p['id'], (new DateTimeImmutable($today))->modify('+2 day')->format('Y-m-d'), (new DateTimeImmutable($today))->modify('-1 day')->format('Y-m-d')]
        );
        foreach ($trips as $t) {
            foreach (reminders_for_trip((int) $p['id'], $t, $prefs, $tz, $nowTs, $today) as [$key, $payload]) {
                if (push_claim((int) $p['id'], $key)) {
                    $queue[] = [(int) $p['id'], $payload];
                }
            }
        }
    }
    return $queue ? push_send($queue) : 0;
}

/** Hora local "YYYY-MM-DD HH:MM[:SS]" → timestamp con la zona de la persona */
function rem_ts(?string $local, DateTimeZone $tz): ?int
{
    if (!$local) {
        return null;
    }
    try {
        return (new DateTimeImmutable(substr($local, 0, 16), $tz))->getTimestamp();
    } catch (Throwable) {
        return null;
    }
}

/** ¿Ya toca este aviso? (pasó la hora objetivo y no hace más del margen) */
function rem_due(?int $target, int $now): bool
{
    return $target !== null && $now >= $target && $now < $target + REMINDER_GRACE;
}

function rem_hm(?string $dt): string
{
    return $dt ? substr($dt, 11, 5) : '';
}

function rem_in(int $seconds): string
{
    $m = max(1, (int) round($seconds / 60));
    if ($m < 60) {
        return "en {$m} min";
    }
    $h = intdiv($m, 60);
    $r = $m % 60;
    return 'en ' . $h . ' h' . ($r >= 10 ? " {$r} min" : '');
}

/** @return array<int, array{0:string,1:array}> [llave única, aviso] */
function reminders_for_trip(int $uid, array $t, array $prefs, DateTimeZone $tz, int $now, string $today): array
{
    $tid = (int) $t['id'];
    $base = "/trip/?id={$tid}";
    $out = [];

    // ---------------- Vuelos ----------------
    if ($prefs['transport']) {
        foreach (q_all('SELECT * FROM flights WHERE trip_id = ? AND depart_at BETWEEN ? AND ?', [$tid, date('Y-m-d', $now - 86400 * 2), date('Y-m-d', $now + 86400 * 3)]) as $f) {
            $dep = rem_ts($f['depart_at'], $tz);
            if ($dep === null || $dep < $now) {
                continue;
            }
            $code = trim(($f['flight_number'] ?: '') . ' ' . $f['from_code'] . ' → ' . $f['to_code']);
            $seat = q_one('SELECT seat FROM passes WHERE flight_id = ? AND member_id = ? LIMIT 1', [$f['id'], $uid])['seat'] ?? null;
            $extra = implode(' · ', array_filter([$f['terminal'] ? "Terminal {$f['terminal']}" : '', $f['gate'] ? "Puerta {$f['gate']}" : '', $seat ? "Asiento {$seat}" : '']));
            if (rem_due($dep - 24 * 3600, $now)) {
                $out[] = ["fl24:{$f['id']}", [
                    'title' => "Mañana vuelas · {$code}",
                    'body'  => 'Sale a las ' . rem_hm($f['depart_at']) . ($f['airline'] ? " con {$f['airline']}" : '') . '. Haz el check-in en línea y revisa tu equipaje.',
                    'url'   => "{$base}&tab=vuelos&flight={$f['id']}", 'tag' => "fl-{$f['id']}",
                ]];
            }
            if (rem_due($dep - 3 * 3600, $now)) {
                $out[] = ["fl3:{$f['id']}", [
                    'important' => true,
                    'title' => "Tu vuelo sale " . rem_in($dep - $now) . " · {$code}",
                    'body'  => 'Salida ' . rem_hm($f['depart_at']) . ($extra ? " · {$extra}" : '') . '. Toca para ver cómo llegar al aeropuerto.',
                    'url'   => "{$base}&tab=vuelos&flight={$f['id']}", 'tag' => "fl-{$f['id']}",
                ]];
            }
        }

        // ---------------- Trenes ----------------
        foreach (q_all('SELECT * FROM trains WHERE trip_id = ? AND depart_at BETWEEN ? AND ?', [$tid, date('Y-m-d', $now - 86400 * 2), date('Y-m-d', $now + 86400 * 3)]) as $tr) {
            $dep = rem_ts($tr['depart_at'], $tz);
            if ($dep === null || $dep < $now) {
                continue;
            }
            $pass = q_one('SELECT car, seat FROM passes WHERE train_id = ? AND member_id = ? LIMIT 1', [$tr['id'], $uid]);
            $car = $pass['car'] ?? $tr['car'];
            $seat = $pass['seat'] ?? $tr['seats'];
            $where = implode(' · ', array_filter([$tr['platform'] ? "Andén {$tr['platform']}" : '', $car ? "Coche {$car}" : '', $seat ? "Asiento {$seat}" : '']));
            if (rem_due($dep - 3600, $now)) {
                $out[] = ["tr1:{$tr['id']}", [
                    'important' => true,
                    'title' => trim(($tr['number'] ?: 'Tu tren') . ' sale ' . rem_in($dep - $now)),
                    'body'  => "{$tr['from_station']} → {$tr['to_station']} a las " . rem_hm($tr['depart_at']) . ($where ? " · {$where}" : ''),
                    'url'   => "{$base}&tab=trenes&train={$tr['id']}", 'tag' => "tr-{$tr['id']}",
                ]];
            }
        }
    }

    // ---------------- Actividades ----------------
    if ($prefs['plans']) {
        foreach (q_all('SELECT a.*, p.name AS place_name FROM activities a LEFT JOIN places p ON p.id = a.place_id WHERE a.trip_id = ? AND a.day BETWEEN ? AND ? AND a.start_time IS NOT NULL AND a.done = 0', [$tid, date('Y-m-d', $now - 86400), date('Y-m-d', $now + 86400 * 2)]) as $a) {
            $start = rem_ts($a['day'] . ' ' . $a['start_time'], $tz);
            if ($start === null || $start < $now) {
                continue;
            }
            // Con guía de cómo llegar: avisa cuando toca salir (trayecto + 10 min de margen)
            $travel = 0;
            $first = '';
            if (!empty($a['route'])) {
                $g = json_decode((string) $a['route'], true);
                foreach (($g['steps'] ?? []) as $i => $s) {
                    $travel += (int) ($s['minutes'] ?? 0);
                    if ($i === 0) {
                        $first = trim(($s['line'] ?? '') ?: ($s['to'] ?? ''));
                    }
                }
            }
            $lead = $travel > 0 ? min(180, $travel + 10) : 30;
            if (rem_due($start - $lead * 60, $now)) {
                $out[] = ["act:{$a['id']}:" . substr((string) $a['start_time'], 0, 5), [
                    'important' => true,
                    'title' => $travel > 0 ? "Hora de salir · {$a['title']}" : "{$a['title']} " . rem_in($start - $now),
                    'body'  => $travel > 0
                        ? 'Empieza a las ' . substr((string) $a['start_time'], 0, 5) . " y el camino toma ~{$travel} min" . ($first ? ". Primero: {$first}" : '') . '.'
                        : 'Empieza a las ' . substr((string) $a['start_time'], 0, 5) . ($a['address'] || $a['place_name'] ? ' · ' . ($a['place_name'] ?: $a['address']) : '') . '. Toca para ver cómo llegar.',
                    'url'   => "{$base}&tab=itinerario&day={$a['day']}", 'tag' => "act-{$a['id']}",
                ]];
            }
        }
    }

    // ---------------- Hospedaje ----------------
    if ($prefs['lodging']) {
        foreach (q_all('SELECT * FROM lodgings WHERE trip_id = ? AND (DATE(check_in) = ? OR DATE(check_out) = ?)', [$tid, $today, $today]) as $l) {
            if (substr((string) $l['check_in'], 0, 10) === $today && rem_due(rem_ts("{$today} 09:00", $tz), $now)) {
                $out[] = ["ci:{$l['id']}", [
                    'title' => "Hoy llegas a {$l['name']}",
                    'body'  => 'Check-in ' . (rem_hm($l['check_in']) && rem_hm($l['check_in']) !== '00:00' ? 'desde las ' . rem_hm($l['check_in']) : 'hoy') . ($l['confirmation'] ? " · Confirmación {$l['confirmation']}" : '') . '.',
                    'url'   => "{$base}&tab=hospedaje", 'tag' => "lo-{$l['id']}",
                ]];
            }
            if (substr((string) $l['check_out'], 0, 10) === $today && rem_due(rem_ts("{$today} 08:00", $tz), $now)) {
                $out[] = ["co:{$l['id']}", [
                    'title' => "Hoy dejas {$l['name']}",
                    'body'  => 'Check-out ' . (rem_hm($l['check_out']) && rem_hm($l['check_out']) !== '00:00' ? 'a las ' . rem_hm($l['check_out']) : 'hoy') . '. Revisa que no se quede nada.',
                    'url'   => "{$base}&tab=hospedaje", 'tag' => "lo-{$l['id']}",
                ]];
            }
        }
    }

    // ---------------- Resumen del día y víspera ----------------
    if ($prefs['daily']) {
        $acts = q_all('SELECT title, start_time FROM activities WHERE trip_id = ? AND day = ? ORDER BY start_time IS NULL, start_time', [$tid, $today]);
        $legs = (int) (q_one('SELECT COUNT(*) n FROM flights WHERE trip_id = ? AND DATE(depart_at) = ?', [$tid, $today])['n'] ?? 0)
            + (int) (q_one('SELECT COUNT(*) n FROM trains WHERE trip_id = ? AND DATE(depart_at) = ?', [$tid, $today])['n'] ?? 0);
        $tasks = q_all('SELECT text FROM checklist_items WHERE trip_id = ? AND day = ? AND done = 0 ORDER BY sort_order, id', [$tid, $today]);
        if (($acts || $legs || $tasks) && rem_due(rem_ts("{$today} 08:00", $tz), $now)) {
            $firstAct = $acts[0] ?? null;
            $bits = [];
            if ($acts) {
                $bits[] = count($acts) === 1 ? '1 plan' : count($acts) . ' planes';
            }
            if ($legs) {
                $bits[] = $legs === 1 ? '1 traslado' : "{$legs} traslados";
            }
            if ($tasks) {
                $bits[] = count($tasks) === 1 ? '1 pendiente' : count($tasks) . ' pendientes';
            }
            $out[] = ["day:{$tid}:{$today}", [
                'title' => 'Buenos días · ' . $t['name'],
                'body'  => 'Hoy: ' . implode(', ', $bits) . ($tasks ? '. Pendiente: ' . $tasks[0]['text'] : ($firstAct ? '. Primero: ' . ($firstAct['start_time'] ? substr((string) $firstAct['start_time'], 0, 5) . ' ' : '') . $firstAct['title'] : '')) . '.',
                'url'   => "{$base}&tab=hoy", 'tag' => "day-{$tid}",
            ]];
        }
        // Víspera del viaje a las 20:00: pendientes de "antes de salir"
        if ($t['start_date'] && $t['start_date'] === (new DateTimeImmutable($today))->modify('+1 day')->format('Y-m-d') && rem_due(rem_ts("{$today} 20:00", $tz), $now)) {
            $pending = (int) (q_one("SELECT COUNT(*) n FROM checklist_items WHERE trip_id = ? AND done = 0 AND list IN ('departure','packing')", [$tid])['n'] ?? 0);
            $out[] = ["eve:{$tid}", [
                'title' => "¡Mañana empieza {$t['name']}!",
                'body'  => $pending ? ($pending === 1 ? 'Te falta 1 pendiente de maleta o antes de salir.' : "Te faltan {$pending} pendientes de maleta y antes de salir.") : 'Tu maleta y pendientes están listos. ¡Buen viaje!',
                'url'   => "{$base}&tab=checklist", 'tag' => "eve-{$tid}",
            ]];
        }
    }
    return $out;
}
