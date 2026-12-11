<?php
declare(strict_types=1);
// Lens backend for the iOS app: POST { image: <base64 JPEG> } -> { components: Tip[] }.
// Needs 'anthropic_key' in ../config.php. Optional 'lens_key': then the app must send it as x-oswi-key.

const MAX_BYTES = 5000000; // ~5 MB of base64 is far above a 1280 px JPEG

$cfgFile = __DIR__ . '/../config.php';
$cfg = is_file($cfgFile) ? (require $cfgFile) : [];
$apiKey = (string)($cfg['anthropic_key'] ?? '');
$lensKey = (string)($cfg['lens_key'] ?? '');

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

$method = $_SERVER['REQUEST_METHOD'] ?? '';
if ($method === 'OPTIONS') {
    http_response_code(204);
    exit;
}
if ($method !== 'POST') {
    header('Allow: POST, OPTIONS');
    fail(405, 'method not allowed');
}
if ($apiKey === '') {
    fail(500, 'lens not configured');
}
// ponytail: a key shipped in the app is a speed bump, not auth. Add rate limiting before going public.
if ($lensKey !== '') {
    $sent = $_SERVER['HTTP_X_OSWI_KEY'] ?? '';
    if (!is_string($sent) || !hash_equals($lensKey, $sent)) {
        fail(403, 'forbidden');
    }
}

$body = file_get_contents('php://input', false, null, 0, MAX_BYTES + 1000);
if ($body === false || strlen($body) > MAX_BYTES + 100) {
    fail(413, 'payload too large');
}
$d = json_decode($body);
$image = is_object($d) ? ($d->image ?? null) : null;
if (!is_string($image) || $image === '' || strlen($image) > MAX_BYTES) {
    fail(400, 'expected { image: <base64 JPEG> }');
}

$schema = [
    'type' => 'object',
    'properties' => [
        'components' => [
            'type' => 'array',
            'items' => [
                'type' => 'object',
                'properties' => [
                    'name' => ['type' => 'string'],
                    'what' => ['type' => 'string'],
                    'tip' => ['type' => 'string'],
                    'how' => ['type' => 'array', 'items' => ['type' => 'string']],
                    'example' => ['type' => 'string'],
                    'x' => ['type' => 'number'],
                    'y' => ['type' => 'number'],
                ],
                'required' => ['name', 'what', 'tip', 'how', 'example', 'x', 'y'],
                'additionalProperties' => false,
            ],
        ],
    ],
    'required' => ['components'],
    'additionalProperties' => false,
];

$prompt = <<<TXT
Identifica los componentes electrónicos visibles en la foto (placas, chips, sensores, módulos, conectores, LEDs, resistencias, capacitores, cables importantes).
Para cada uno, máximo 8, los más relevantes:
- name: nombre corto (ej. "ESP32", "Resistencia 220 Ω", "Sensor HC-SR04")
- what: qué es y para qué sirve, una frase en español para alguien que está aprendiendo
- tip: un consejo práctico o advertencia, una frase
- how: cómo funciona por dentro, en 3 pasos cortos y concretos (qué entra, qué pasa, qué sale), sin fórmulas
- example: un ejemplo de proyecto real donde se usa y qué hace ahí, una frase
- x, y: centro del componente en la imagen, de 0 a 1 desde la esquina superior izquierda
Si no estás seguro de un valor (ej. el valor de una resistencia), dilo en "what" en vez de inventarlo. Si no hay componentes, devuelve una lista vacía.
TXT;

$request = [
    'model' => 'claude-opus-5-5',
    'max_tokens' => 16000,
    'fallbacks' => 'default',
    'output_config' => ['effort' => 'low', 'format' => ['type' => 'json_schema', 'schema' => $schema]],
    'messages' => [[
        'role' => 'user',
        'content' => [
            ['type' => 'image', 'source' => ['type' => 'base64', 'media_type' => 'image/jpeg', 'data' => $image]],
            ['type' => 'text', 'text' => $prompt],
        ],
    ]],
];

set_time_limit(150);
$ch = curl_init('https://api.anthropic.com/v1/messages');
curl_setopt_array($ch, [
    CURLOPT_POST => true,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_TIMEOUT => 120,
    CURLOPT_HTTPHEADER => [
        'content-type: application/json',
        'x-api-key: ' . $apiKey,
        'anthropic-version: 2026-10-21',
        'anthropic-beta: server-side-fallback-2026-07-01',
    ],
    CURLOPT_POSTFIELDS => json_encode($request, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
]);
$raw = curl_exec($ch);
$status = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
curl_close($ch);

if (!is_string($raw) || $status !== 200) {
    error_log("lens: anthropic status $status: " . substr((string)$raw, 0, 500));
    fail(502, 'analysis failed');
}
$res = json_decode($raw, true);
$stop = $res['stop_reason'] ?? '';
header('Content-Type: application/json');
if ($stop === 'refusal') {
    echo json_encode(['components' => []]);
    exit;
}
if ($stop !== 'end_turn') {
    fail(502, "stopped: $stop");
}
foreach ($res['content'] ?? [] as $block) {
    if (($block['type'] ?? '') === 'text') {
        $out = json_decode($block['text'], true);
        if (is_array($out) && is_array($out['components'] ?? null)) {
            echo json_encode(['components' => $out['components']], JSON_UNESCAPED_UNICODE);
            exit;
        }
    }
}
fail(502, 'no answer');
