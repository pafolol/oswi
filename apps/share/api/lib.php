<?php
declare(strict_types=1);

// Shared helpers for the community endpoints. Defines functions and constants only; safe to include from tests.
// Limits mirror crates/oswi-core/src/community.rs.

const MAX_DESIGN_BYTES = 1048576;      // 1 MB, same as the private share flow
const MAX_THUMB_BYTES = 307200;        // 300 KB
const MAX_BODY_BYTES = 1700000;        // design + base64 thumbnail + metadata
const MAX_LISTED = 5000;               // hard cap on public designs: the listing scans files
const CATEGORIES = ['electronics', 'furniture', 'printed', 'mechanism', 'textile', 'metalwork', 'other'];
const LICENCES = ['CC0-1.0', 'CC-BY-4.0', 'CC-BY-SA-4.0', 'CC-BY-NC-4.0'];
const REPORT_REASONS = ['illegal', 'dangerous', 'copyright', 'personal-data', 'spam', 'other'];

function oswi_config(): array
{
    $file = __DIR__ . '/../config.php';
    $cfg = is_file($file) ? (require $file) : [];
    return is_array($cfg) ? $cfg : [];
}

function data_dir(): string
{
    $override = getenv('OSWI_DATA_DIR');
    return is_string($override) && $override !== '' ? rtrim($override, '/') : __DIR__ . '/../data';
}

function fail(int $code, string $msg): never
{
    http_response_code($code);
    header('Content-Type: application/json');
    header('X-Content-Type-Options: nosniff');
    echo json_encode(['error' => $msg], JSON_UNESCAPED_UNICODE);
    exit;
}

function new_id(): string
{
    $alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
    $id = '';
    while (strlen($id) < 8) {
        foreach (str_split(random_bytes(16)) as $c) {
            if (ord($c) < 248 && strlen($id) < 8) { // 248 = 62 * 4: no modulo bias
                $id .= $alphabet[ord($c) % 62];
            }
        }
    }
    return $id;
}

function valid_id(mixed $id): bool
{
    return is_string($id) && preg_match('/^[A-Za-z0-9]{8}\z/', $id) === 1;
}

function ensure_dir(string $dir): void
{
    if (!is_dir($dir) && !@mkdir($dir, 0755, true) && !is_dir($dir)) {
        fail(500, 'storage unavailable');
    }
}

/** Only REMOTE_ADDR: forwarded headers are client-controlled and would let anyone dodge the limits. */
function client_ip(): string
{
    return (string)($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0');
}

/** Fixed-window counter per IP and bucket, kept in files. Returns false once the limit is exceeded. */
function rate_ok(string $bucket, int $max, int $window, ?string $ip = null): bool
{
    $dir = data_dir() . '/rl';
    ensure_dir($dir);
    $file = "$dir/" . hash('sha256', ($ip ?? client_ip()) . '|' . $bucket) . '.json';
    $fh = @fopen($file, 'c+');
    if ($fh === false) {
        return false; // fail closed
    }
    flock($fh, LOCK_EX);
    $state = json_decode((string)stream_get_contents($fh), true);
    $now = time();
    if (!is_array($state) || ($state['t'] ?? 0) + $window <= $now) {
        $state = ['t' => $now, 'n' => 0];
    }
    $state['n'] = (int)$state['n'] + 1;
    ftruncate($fh, 0);
    rewind($fh);
    fwrite($fh, json_encode($state));
    flock($fh, LOCK_UN);
    fclose($fh);
    if (random_int(1, 200) === 1) {
        foreach (glob("$dir/*.json") ?: [] as $old) {
            if (@filemtime($old) < $now - 172800) {
                @unlink($old);
            }
        }
    }
    return $state['n'] <= $max;
}

function require_rate(string $bucket, int $max, int $window): void
{
    if (!rate_ok($bucket, $max, $window)) {
        header('Retry-After: ' . $window);
        fail(429, 'too many requests');
    }
}

/** A trimmed single- or multi-line text with no control characters. Returns null when it breaks the rules. */
function clean_text(mixed $text, int $min, int $max, bool $multiline = false): ?string
{
    if (!is_string($text) || !mb_check_encoding($text, 'UTF-8')) {
        return null;
    }
    $text = trim($text);
    $len = mb_strlen($text);
    if ($len < $min || $len > $max) {
        return null;
    }
    $pattern = $multiline ? '/[\x00-\x09\x0B-\x1F\x7F]/' : '/[\x00-\x1F\x7F]/';
    if (preg_match($pattern, $text) === 1) {
        return null;
    }
    return $text;
}

/** Validates the metadata block. Returns [clean, null] or [null, error message]. */
function check_meta(mixed $m): array
{
    if (!is_array($m)) {
        return [null, 'metadata missing'];
    }
    $title = clean_text($m['title'] ?? null, 1, 80);
    $description = clean_text($m['description'] ?? '', 0, 500, true);
    $author = clean_text($m['author'] ?? null, 1, 40);
    if ($title === null) return [null, 'invalid title (1-80 characters)'];
    if ($description === null) return [null, 'invalid description (max 500 characters)'];
    if ($author === null) return [null, 'invalid author (1-40 characters)'];
    $cats = $m['categories'] ?? null;
    if (!is_array($cats) || !array_is_list($cats) || count($cats) < 1 || count($cats) > 3) {
        return [null, 'choose 1 to 3 categories'];
    }
    $clean = [];
    foreach ($cats as $c) {
        if (!is_string($c) || !in_array($c, CATEGORIES, true)) {
            return [null, 'unknown category'];
        }
        $clean[$c] = true;
    }
    $licence = $m['licence'] ?? null;
    if (!is_string($licence) || !in_array($licence, LICENCES, true)) {
        return [null, 'unknown licence'];
    }
    return [['title' => $title, 'description' => $description, 'categories' => array_keys($clean), 'author' => $author, 'licence' => $licence], null];
}

/** The same structural checks as the private share flow, plus caps on parts and firmware. Null when fine, else why not. */
function check_design(mixed $d): ?string
{
    if (!is_object($d)
        || ($d->format ?? null) !== 'oswi.design'
        || ($d->version ?? null) !== 1
        || !is_string($d->name ?? null)
        || trim($d->name) === ''
        || mb_strlen($d->name) > 200
        || !is_object($d->graph ?? null)
        || !is_array($d->graph->parts ?? null)
    ) {
        return 'invalid design';
    }
    if (count($d->graph->parts) > 200) {
        return 'too many parts';
    }
    $fw = $d->graph->firmware ?? [];
    if (!is_array($fw) || count($fw) > 50) {
        return 'invalid firmware';
    }
    foreach ($fw as $f) {
        if (!is_object($f) || !is_string($f->path ?? null) || !is_string($f->content ?? null)
            || strlen($f->content) > 200000 || strlen($f->path) > 200 || $f->path === ''
            || $f->path[0] === '/' || str_contains($f->path, '..') || str_contains($f->path, "\0") || str_contains($f->path, '\\')) {
            return 'invalid firmware file';
        }
    }
    return null;
}

/** Decodes a base64 PNG and checks signature, IHDR and size. Returns [bytes, null] or [null, error]. */
function check_thumbnail(mixed $b64): array
{
    if (!is_string($b64) || strlen($b64) > (int)(MAX_THUMB_BYTES * 4 / 3) + 8) {
        return [null, 'thumbnail too large (max 300 KB)'];
    }
    $png = base64_decode($b64, true);
    if ($png === false || strlen($png) > MAX_THUMB_BYTES) {
        return [null, 'thumbnail too large or not base64'];
    }
    if (strlen($png) < 33 || substr($png, 0, 8) !== "\x89PNG\r\n\x1a\n" || substr($png, 12, 4) !== 'IHDR') {
        return [null, 'thumbnail is not a PNG'];
    }
    $dims = unpack('Nw/Nh', substr($png, 16, 8));
    foreach ([$dims['w'], $dims['h']] as $side) {
        if ($side < 16 || $side > 1600) {
            return [null, 'thumbnail must be 16 to 1600 pixels per side'];
        }
    }
    return [$png, null];
}

function community_dir(): string
{
    $dir = data_dir() . '/community';
    ensure_dir($dir);
    return $dir;
}

/** Reads a listing's metadata; null when missing or damaged. */
function read_meta(string $id): ?array
{
    if (!valid_id($id)) {
        return null;
    }
    $file = community_dir() . "/$id.meta.json";
    $m = is_file($file) ? json_decode((string)file_get_contents($file), true) : null;
    return is_array($m) && ($m['listed'] ?? false) === true ? $m : null;
}

/** What the public may see. Never the secret hash or the publisher's IP. */
function public_item(array $m, string $base): array
{
    $id = (string)$m['id'];
    return [
        'id' => $id,
        'title' => $m['title'],
        'description' => $m['description'],
        'categories' => $m['categories'],
        'author' => $m['author'],
        'licence' => $m['licence'],
        'forks' => (int)$m['forks'],
        'parts' => (int)$m['parts'],
        'created' => $m['created'],
        'thumbnail_url' => "$base/api/community.php?action=thumb&id=$id",
        'design_url' => "$base/p/$id.json",
        'page_url' => "$base/p/$id",
    ];
}

function secret_matches(array $meta, mixed $secret): bool
{
    // Compare against a hash even for odd input so timing does not tell a missing secret from a wrong one.
    $given = hash('sha256', is_string($secret) ? $secret : '');
    return hash_equals((string)($meta['secret_hash'] ?? ''), $given) && is_string($secret) && preg_match('/^[0-9a-f]{64}\z/', $secret) === 1;
}

/** Newest first, filtered. $q is matched case-insensitively against title, description, author and categories. */
function list_items(string $base, int $page, int $per, string $category, string $q): array
{
    $items = [];
    $q = mb_strtolower(trim($q));
    $files = glob(community_dir() . '/*.meta.json') ?: [];
    foreach (array_slice($files, 0, MAX_LISTED) as $file) {
        $m = json_decode((string)@file_get_contents($file), true);
        if (!is_array($m) || ($m['listed'] ?? false) !== true || !isset($m['id'], $m['title'], $m['created'])) {
            continue;
        }
        if ($category !== '' && !in_array($category, (array)$m['categories'], true)) {
            continue;
        }
        if ($q !== '') {
            $hay = mb_strtolower($m['title'] . ' ' . $m['description'] . ' ' . $m['author'] . ' ' . implode(' ', (array)$m['categories']));
            if (!str_contains($hay, $q)) {
                continue;
            }
        }
        $items[] = $m;
    }
    usort($items, fn($a, $b) => strcmp((string)$b['created'], (string)$a['created']) ?: strcmp((string)$b['id'], (string)$a['id']));
    $total = count($items);
    $pages = max(1, (int)ceil($total / $per));
    $page = min(max(1, $page), $pages);
    $slice = array_slice($items, ($page - 1) * $per, $per);
    return ['items' => array_map(fn($m) => public_item($m, $base), $slice), 'page' => $page, 'pages' => $pages, 'total' => $total];
}

function write_json_atomic(string $path, array|object $data): bool
{
    $json = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $tmp = tempnam(dirname($path), 'tmp');
    if ($json === false || $tmp === false || file_put_contents($tmp, $json) === false || !rename($tmp, $path)) {
        if (is_string($tmp)) {
            @unlink($tmp);
        }
        return false;
    }
    @chmod($path, 0644);
    return true;
}

/**
 * Stores a publication: the design (served by p.php like any shared design), the thumbnail and the metadata.
 * Returns [id, secret]. The secret is shown once; only its SHA-256 is kept.
 */
function store_publication(array $meta, object $design, string $png): array
{
    $dir = data_dir();
    ensure_dir($dir);
    $cdir = community_dir();
    do {
        $id = new_id();
    } while (file_exists("$dir/$id.json") || file_exists("$cdir/$id.meta.json"));
    $secret = bin2hex(random_bytes(32));
    $record = $meta + [
        'id' => $id,
        'listed' => true,
        'forks' => 0,
        'parts' => count($design->graph->parts),
        'created' => gmdate('Y-m-d\TH:i:s\Z'),
        'secret_hash' => hash('sha256', $secret),
    ];
    if (!write_json_atomic("$dir/$id.json", $design)
        || file_put_contents("$cdir/$id.png", $png) === false
        || !write_json_atomic("$cdir/$id.meta.json", $record)) {
        @unlink("$dir/$id.json");
        @unlink("$cdir/$id.png");
        fail(500, 'could not store design');
    }
    @chmod("$cdir/$id.png", 0644);
    return [$id, $secret];
}

function delete_publication(string $id): void
{
    $dir = data_dir();
    $cdir = community_dir();
    @unlink("$cdir/$id.meta.json");
    @unlink("$cdir/$id.png");
    @unlink("$dir/$id.json");
}

/** Atomically adds one fork. Returns the new count, or null when the listing is gone. */
function bump_forks(string $id): ?int
{
    $file = community_dir() . "/$id.meta.json";
    $fh = @fopen($file, 'r+');
    if ($fh === false) {
        return null;
    }
    flock($fh, LOCK_EX);
    $m = json_decode((string)stream_get_contents($fh), true);
    if (!is_array($m)) {
        flock($fh, LOCK_UN);
        fclose($fh);
        return null;
    }
    $m['forks'] = (int)($m['forks'] ?? 0) + 1;
    ftruncate($fh, 0);
    rewind($fh);
    fwrite($fh, json_encode($m, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    flock($fh, LOCK_UN);
    fclose($fh);
    return $m['forks'];
}

/** Stores a report for later manual review (data/reports/<id>-<time>-<rand>.json). */
function store_report(string $id, string $reason, string $note): bool
{
    $dir = data_dir() . '/reports';
    ensure_dir($dir);
    if (count(glob("$dir/$id-*.json") ?: []) >= 100) {
        return true; // enough on file for this design; do not let one attacker fill the disk
    }
    $name = $id . '-' . gmdate('YmdHis') . '-' . bin2hex(random_bytes(3)) . '.json';
    return write_json_atomic("$dir/$name", [
        'id' => $id, 'reason' => $reason, 'note' => $note, 'at' => gmdate('c'),
        'reporter' => substr(hash('sha256', client_ip()), 0, 16),
    ]);
}
