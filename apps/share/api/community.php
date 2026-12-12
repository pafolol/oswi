<?php
declare(strict_types=1);

// Community gallery API. One endpoint, chosen by ?action=
//   GET  list      page, per, category, q       -> public metadata + thumbnail URL, newest first
//   GET  get       id                           -> one listing
//   GET  thumb     id                           -> the PNG
//   POST publish   {design, meta, thumbnail}    -> {id, url, secret}  (secret shown once)
//   POST unpublish {id, secret}
//   POST report    {id, reason, note}
//   POST fork      {id}                         -> counts one fork per IP and design per day

require __DIR__ . '/lib.php';

$cfg = oswi_config();
$key = (string)($cfg['key'] ?? '');
$base = rtrim((string)($cfg['base_url'] ?? 'https://oswi.pafodev.com'), '/');

header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: content-type, x-oswi-key');
header('X-Content-Type-Options: nosniff');

$method = $_SERVER['REQUEST_METHOD'] ?? '';
if ($method === 'OPTIONS') {
    http_response_code(204);
    exit;
}
$action = $_GET['action'] ?? '';
if (!is_string($action)) {
    fail(400, 'bad action');
}

function json_out(int $code, array $body): never
{
    http_response_code($code);
    header('Content-Type: application/json');
    header('Cache-Control: no-store');
    echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function post_body(int $max): object
{
    $len = (int)($_SERVER['CONTENT_LENGTH'] ?? 0);
    if ($len > $max) {
        fail(413, 'payload too large');
    }
    $raw = file_get_contents('php://input', false, null, 0, $max + 1);
    if ($raw === false || strlen($raw) > $max) {
        fail(413, 'payload too large');
    }
    $d = json_decode($raw, false, 64);
    if (!is_object($d)) {
        fail(400, 'invalid json');
    }
    return $d;
}

if ($method === 'GET') {
    switch ($action) {
        case 'list':
            require_rate('read', 240, 60);
            $page = filter_var($_GET['page'] ?? 1, FILTER_VALIDATE_INT) ?: 1;
            $per = filter_var($_GET['per'] ?? 12, FILTER_VALIDATE_INT) ?: 12;
            $category = $_GET['category'] ?? '';
            $q = $_GET['q'] ?? '';
            if (!is_string($category) || ($category !== '' && !in_array($category, CATEGORIES, true))) {
                fail(400, 'unknown category');
            }
            if (!is_string($q) || mb_strlen($q) > 60 || !mb_check_encoding($q, 'UTF-8')) {
                fail(400, 'search too long');
            }
            header('Cache-Control: public, max-age=30');
            json_out(200, list_items($base, (int)$page, max(1, min(24, (int)$per)), $category, $q));
        case 'get':
            require_rate('read', 240, 60);
            $id = $_GET['id'] ?? '';
            $m = valid_id($id) ? read_meta($id) : null;
            if ($m === null) {
                fail(404, 'not found');
            }
            json_out(200, public_item($m, $base));
        case 'thumb':
            require_rate('read', 240, 60);
            $id = $_GET['id'] ?? '';
            $file = valid_id($id) && read_meta($id) !== null ? community_dir() . "/$id.png" : '';
            if ($file === '' || !is_file($file)) {
                fail(404, 'not found');
            }
            header('Content-Type: image/png');
            header('Cache-Control: public, max-age=300');
            header("Content-Security-Policy: default-src 'none'");
            readfile($file);
            exit;
        default:
            fail(404, 'unknown action');
    }
}

if ($method !== 'POST') {
    header('Allow: GET, POST, OPTIONS');
    fail(405, 'method not allowed');
}

if ($key !== '') {
    $sent = $_SERVER['HTTP_X_OSWI_KEY'] ?? '';
    if (!is_string($sent) || !hash_equals($key, $sent)) {
        fail(403, 'forbidden');
    }
}

switch ($action) {
    case 'publish':
        require_rate('publish', 5, 3600);
        $d = post_body(MAX_BODY_BYTES);
        [$meta, $err] = check_meta(json_decode(json_encode($d->meta ?? null), true));
        if ($meta === null) fail(400, $err);
        $designJson = json_encode($d->design ?? null, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($designJson === false || strlen($designJson) > MAX_DESIGN_BYTES) fail(413, 'design too large');
        $why = check_design($d->design ?? null);
        if ($why !== null) fail(400, $why);
        [$png, $err] = check_thumbnail($d->thumbnail ?? null);
        if ($png === null) fail(400, $err);
        if (count(glob(community_dir() . '/*.meta.json') ?: []) >= MAX_LISTED) {
            fail(503, 'the gallery is full for now');
        }
        [$id, $secret] = store_publication($meta, $d->design, $png);
        json_out(201, ['id' => $id, 'url' => "$base/p/$id", 'secret' => $secret]);

    case 'unpublish':
        require_rate('unpublish', 20, 3600);
        $d = post_body(2048);
        $id = $d->id ?? null;
        if (!valid_id($id)) fail(400, 'bad id');
        $m = read_meta($id);
        // One answer for "no such design" and "wrong secret": nothing to probe.
        if ($m === null || !secret_matches($m, $d->secret ?? null)) {
            usleep(random_int(100000, 300000));
            fail(403, 'forbidden');
        }
        delete_publication($id);
        json_out(200, ['ok' => true]);

    case 'report':
        require_rate('report', 10, 3600);
        $d = post_body(4096);
        $id = $d->id ?? null;
        if (!valid_id($id) || read_meta($id) === null) fail(404, 'not found');
        $reason = $d->reason ?? null;
        if (!is_string($reason) || !in_array($reason, REPORT_REASONS, true)) fail(400, 'unknown reason');
        $note = clean_text($d->note ?? '', 0, 500, true);
        if ($note === null) fail(400, 'invalid note');
        if (!store_report($id, $reason, $note)) fail(500, 'could not store report');
        json_out(201, ['ok' => true]);

    case 'fork':
        require_rate('fork', 60, 3600);
        $d = post_body(1024);
        $id = $d->id ?? null;
        if (!valid_id($id) || read_meta($id) === null) fail(404, 'not found');
        // One fork per visitor and design per day, so the counter cannot be inflated by a loop.
        $counted = rate_ok("fork:$id", 1, 86400);
        $forks = $counted ? bump_forks($id) : (int)(read_meta($id)['forks'] ?? 0);
        if ($forks === null) fail(404, 'not found');
        json_out(200, ['forks' => $forks, 'counted' => $counted]);

    default:
        fail(404, 'unknown action');
}
