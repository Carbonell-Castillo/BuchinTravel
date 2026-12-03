<?php
/**
 * Resuelve enlaces cortos de mapas (maps.app.goo.gl, goo.gl/maps, maps.apple.com…)
 * para poder leer las coordenadas y el nombre del lugar en el navegador.
 *   GET maps.php?url=https://maps.app.goo.gl/abc123  → {url: "https://www.google.com/maps/place/…"}
 *
 * Solo sigue redirecciones HTTPS hacia dominios de mapas conocidos (nada de URLs arbitrarias).
 */
declare(strict_types=1);

require __DIR__ . '/lib/bootstrap.php';

use GuzzleHttp\Client;
use GuzzleHttp\Exception\GuzzleException;

if (request_method() !== 'GET') {
    fail('Método no permitido', 405);
}
require_user();

$autoload = __DIR__ . '/vendor/autoload.php';
if (!is_file($autoload)) {
    fail('Falta instalar las dependencias del servidor (carpeta api/vendor)', 500);
}
require_once $autoload;

function maps_host_allowed(string $host): bool
{
    $host = strtolower($host);
    return (bool) preg_match('/^(maps\.app\.goo\.gl|goo\.gl|g\.co|maps\.apple\.com|maps\.apple|(www\.|maps\.|consent\.)?google\.[a-z]{2,3}(\.[a-z]{2})?)$/', $host);
}

function maps_check_url(string $url): array
{
    $p = parse_url($url);
    if (!$p || ($p['scheme'] ?? '') !== 'https' || empty($p['host']) || isset($p['port']) || isset($p['user']) || !maps_host_allowed($p['host'])) {
        fail('Ese enlace no es de Google Maps ni de Apple Maps', 422, ['field' => 'url']);
    }
    return $p;
}

$url = trim((string) ($_GET['url'] ?? ''));
if ($url === '' || strlen($url) > 2000) {
    fail('Falta el enlace', 422, ['field' => 'url']);
}
maps_check_url($url);

$client = new Client([
    'timeout'         => 8,
    'connect_timeout' => 5,
    'allow_redirects' => false,
    'http_errors'     => false,
    'headers'         => ['User-Agent' => 'Mozilla/5.0 (compatible; BuchinTravel/1.0)', 'Accept-Language' => 'es'],
]);

for ($hop = 0; $hop < 6; $hop++) {
    $p = maps_check_url($url);
    // Pantalla de consentimiento de Google (Europa): el destino real viene en ?continue=
    if (str_starts_with(strtolower($p['host']), 'consent.google.')) {
        parse_str($p['query'] ?? '', $qs);
        if (!empty($qs['continue']) && is_string($qs['continue'])) {
            $url = $qs['continue'];
            continue;
        }
        break;
    }
    // Ya es un enlace largo: no hace falta pedirlo
    if (preg_match('~/maps/(place|search|dir)/|[?&](q|ll|query|destination)=|@-?\d~', $url) && !preg_match('~^https://(maps\.app\.goo\.gl|goo\.gl|g\.co)/~i', $url)) {
        break;
    }
    try {
        $res = $client->request('GET', $url, ['stream' => true]);
    } catch (GuzzleException $e) {
        fail('No pudimos abrir el enlace, intenta pegarlo otra vez', 502);
    }
    $status = $res->getStatusCode();
    $location = $res->getHeaderLine('Location');
    $res->getBody()->close();
    if ($status >= 300 && $status < 400 && $location !== '') {
        // Location relativa
        if (str_starts_with($location, '/')) {
            $location = 'https://' . $p['host'] . $location;
        }
        $url = $location;
        continue;
    }
    break;
}

maps_check_url($url);
json_out(['url' => $url]);
