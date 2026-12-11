<?php
declare(strict_types=1);

const MAX_BYTES = 1048576; // 1 MB

$cfgFile = __DIR__ . '/../config.php';
$cfg = is_file($cfgFile) ? (require $cfgFile) : [];
$key = (string)($cfg['key'] ?? '');
$base = rtrim((string)($cfg['base_url'] ?? 'https://oswi.pafodev.com'), '/');

header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: content-type, x-oswi-key');

function fail(int $code, string $msg)
{
    http_response_code($code);
    header('Content-Type: application/json');
    echo json_encode(['error' => $msg]);
    exit;
}

function newId(): string
{
    $alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
    $id = '';
    while (strlen($id) < 8) {
        foreach (str_split(random_bytes(16)) as $c) {
            // 248 = 62 * 4: drop higher bytes to avoid modulo bias
            if (ord($c) < 248 && strlen($id) < 8) {
                $id .= $alphabet[ord($c) % 62];
            }
        }
    }
    return $id;
}

$method = $_SERVER['REQUEST_METHOD'] ?? '';
if ($method === 'OPTIONS') {
    http_response_code(204);
    exit;
}
if ($method !== 'POST') {
    header('Allow: POST, OPTIONS');
    fail(405, 'method not allowed');
}

if ($key !== '') {
    $sent = $_SERVER['HTTP_X_OSWI_KEY'] ?? '';
    if (!is_string($sent) || !hash_equals($key, $sent)) {
        fail(403, 'forbidden');
    }
}

$body = file_get_contents('php://input', false, null, 0, MAX_BYTES + 1);
if ($body === false || strlen($body) > MAX_BYTES) {
    fail(413, 'payload too large');
}

$d = json_decode($body);
if (!is_object($d)
    || ($d->format ?? null) !== 'oswi.design'
    || ($d->version ?? null) !== 1
    || !is_string($d->name ?? null)
    || trim($d->name) === ''
    || mb_strlen($d->name) > 200
    || !is_object($d->graph ?? null)
    || !is_array($d->graph->parts ?? null)
) {
    fail(400, 'invalid design');
}

$dir = __DIR__ . '/../data';
do {
    $id = newId();
    $path = "$dir/$id.json";
} while (file_exists($path));

$json = json_encode($d, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
$tmp = tempnam($dir, 'tmp');
if ($json === false || $tmp === false || file_put_contents($tmp, $json) === false || !rename($tmp, $path)) {
    if (is_string($tmp)) {
        @unlink($tmp);
    }
    fail(500, 'could not store design');
}
@chmod($path, 0644);

http_response_code(201);
header('Content-Type: application/json');
echo json_encode(['id' => $id, 'url' => "$base/p/$id"], JSON_UNESCAPED_SLASHES);
