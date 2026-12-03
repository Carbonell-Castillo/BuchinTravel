<?php
/**
 * Envío de correos (recuperar contraseña, avisos de seguridad).
 *
 * - Con SMTP configurado (Hostinger: smtp.hostinger.com:465 ssl con el buzón completo como
 *   usuario) se envía con PHPMailer: es lo que mejor llega a la bandeja de entrada.
 * - Sin SMTP se intenta mail() de PHP (en Hostinger funciona si el remitente es un buzón del dominio).
 */
declare(strict_types=1);

use PHPMailer\PHPMailer\PHPMailer;

/** "smtp", "mail" o "off" (cómo se enviarán los correos con la configuración actual) */
function mail_mode(): string
{
    if (config('smtp_host') && config('smtp_user') && config('smtp_pass') !== '') {
        return 'smtp';
    }
    if ((string) config('smtp_host') !== '' && (string) config('smtp_user') === '') {
        return 'smtp'; // servidor sin autenticación (pruebas locales con Mailpit)
    }
    return function_exists('mail') ? 'mail' : 'off';
}

function mail_from(): array
{
    $from = (string) config('mail_from');
    if ($from === '') {
        $from = (string) config('smtp_user');
    }
    if ($from === '') {
        $host = parse_url((string) (config('app_url') ?: ''), PHP_URL_HOST) ?: ($_SERVER['HTTP_HOST'] ?? 'localhost');
        $host = preg_replace('/^(www|travel)\./', '', (string) $host);
        $from = "no-reply@{$host}";
    }
    return [$from, (string) (config('mail_from_name') ?: 'BuchinTravel')];
}

/** Envía un correo HTML (con versión de texto). Devuelve true si el servidor lo aceptó. */
function send_mail(string $to, string $subject, string $html, string $text): bool
{
    [$from, $fromName] = mail_from();
    $mode = mail_mode();
    try {
        if ($mode === 'smtp') {
            require_once __DIR__ . '/../vendor/autoload.php';
            $m = new PHPMailer(true);
            $m->isSMTP();
            $m->Host = (string) config('smtp_host');
            $m->Port = (int) config('smtp_port');
            $secure = strtolower((string) config('smtp_secure'));
            $secure = $secure === 'none' ? '' : $secure;
            $m->SMTPSecure = $secure === 'ssl' ? PHPMailer::ENCRYPTION_SMTPS : ($secure === 'tls' ? PHPMailer::ENCRYPTION_STARTTLS : '');
            $m->SMTPAutoTLS = $secure !== '';
            if ((string) config('smtp_user') !== '') {
                $m->SMTPAuth = true;
                $m->Username = (string) config('smtp_user');
                $m->Password = (string) config('smtp_pass');
            }
            $m->Timeout = 15;
            $m->CharSet = PHPMailer::CHARSET_UTF8;
            $m->setFrom($from, $fromName);
            $m->addAddress($to);
            $m->Subject = $subject;
            $m->isHTML(true);
            $m->Body = $html;
            $m->AltBody = $text;
            return $m->send();
        }
        if ($mode === 'mail') {
            $boundary = 'bt_' . bin2hex(random_bytes(8));
            $headers = implode("\r\n", [
                'MIME-Version: 1.0',
                'From: =?UTF-8?B?' . base64_encode($fromName) . "?= <{$from}>",
                "Reply-To: {$from}",
                "Content-Type: multipart/alternative; boundary=\"{$boundary}\"",
            ]);
            $body = "--{$boundary}\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($text))
                . "--{$boundary}\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($html))
                . "--{$boundary}--";
            return @mail($to, '=?UTF-8?B?' . base64_encode($subject) . '?=', $body, $headers, "-f{$from}");
        }
    } catch (Throwable $e) {
        error_log('[BuchinTravel] Correo no enviado a ' . $to . ': ' . $e->getMessage());
        return false;
    }
    return false;
}

/** Plantilla de correo con el estilo de la app (estilos en línea: los clientes de correo no leen CSS) */
function mail_layout(string $title, string $intro, ?string $button = null, ?string $url = null, string $footer = ''): string
{
    $e = static fn (string $s) => htmlspecialchars($s, ENT_QUOTES, 'UTF-8');
    $btn = $button && $url
        ? '<tr><td style="padding:8px 32px 8px"><a href="' . $e($url) . '" style="display:inline-block;background:#f95d35;color:#ffffff;text-decoration:none;font-weight:700;font-size:16px;padding:14px 28px;border-radius:14px">' . $e($button) . '</a></td></tr>'
          . '<tr><td style="padding:12px 32px 4px;font-size:12px;color:#8a8f98;line-height:1.5">Si el botón no funciona, copia este enlace en tu navegador:<br><a href="' . $e($url) . '" style="color:#e3441c;word-break:break-all">' . $e($url) . '</a></td></tr>'
        : '';
    return '<!doctype html><html lang="es"><body style="margin:0;background:#f6f3ee;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#0f172a">'
        . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f3ee;padding:24px 12px"><tr><td align="center">'
        . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:24px;overflow:hidden">'
        . '<tr><td style="background:linear-gradient(135deg,#ff7a55,#e3441c);background-color:#f95d35;padding:22px 32px;color:#ffffff;font-size:20px;font-weight:800">✈ BuchinTravel</td></tr>'
        . '<tr><td style="padding:28px 32px 8px;font-size:22px;font-weight:800;line-height:1.3">' . $e($title) . '</td></tr>'
        . '<tr><td style="padding:4px 32px 16px;font-size:15px;line-height:1.6;color:#334155">' . nl2br($e($intro)) . '</td></tr>'
        . $btn
        . '<tr><td style="padding:20px 32px 28px;font-size:12px;line-height:1.5;color:#8a8f98">' . nl2br($e($footer)) . '</td></tr>'
        . '</table><p style="font-size:11px;color:#a3a3a3;margin:14px 0 0">BuchinTravel · Tu viaje en orden</p></td></tr></table></body></html>';
}
