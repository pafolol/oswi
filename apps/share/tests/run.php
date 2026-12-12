<?php
declare(strict_types=1);

// CLI tests for api/lib.php:  php apps/share/tests/run.php   (exits 1 on the first failure)
// They run against a throw-away data directory and never touch real data.

if (PHP_SAPI !== 'cli' && getenv('OSWI_TESTS') !== '1') {
    exit(1);
}
$tmp = sys_get_temp_dir() . '/oswi-share-test-' . bin2hex(random_bytes(4));
mkdir($tmp, 0755, true);
putenv("OSWI_DATA_DIR=$tmp");
require __DIR__ . '/../api/lib.php';

$n = 0;
function ok(bool $cond, string $what): void
{
    global $n;
    $n++;
    if (getenv('OSWI_TRACE') === '1') {
        echo "[$n] $what\n";
    }
    if (!$cond) {
        fwrite(STDERR, "FAIL: $what\n");
        exit(1);
    }
}

function png(int $w, int $h, int $len): string
{
    $p = "\x89PNG\r\n\x1a\n" . pack('N', 13) . 'IHDR' . pack('NN', $w, $h);
    return str_pad($p, $len, "\0");
}

function design(): object
{
    return json_decode('{"format":"oswi.design","version":1,"name":"Rover","prompt":"p","graph":{"requirements":[],"assumptions":[],"parts":[{"id":"p1","name":"LED"}],"wires":[],"firmware":[{"path":"main.ino","content":"void setup(){}"}],"counter":1}}');
}

$meta = ['title' => ' Rover ', 'description' => "Un rover\npequeño", 'categories' => ['electronics', 'electronics'], 'author' => 'Ana', 'licence' => 'CC-BY-4.0'];

// ids
ok(valid_id('aB3dE5fG'), 'good id');
foreach (['', 'short', 'aB3dE5fGh', '../etc/pw', "aB3dE5f\n", 'aB3d E5f', null, 5] as $bad) {
    ok(!valid_id($bad), 'bad id ' . var_export($bad, true));
}
ok(strlen(new_id()) === 8 && valid_id(new_id()), 'generated ids are valid');

// metadata
[$clean, $err] = check_meta($meta);
ok($clean !== null && $clean['title'] === 'Rover' && $clean['categories'] === ['electronics'], 'meta trims and dedupes');
foreach ([
    ['title' => str_repeat('x', 81)], ['title' => '  '], ['categories' => ['bogus']], ['categories' => []],
    ['licence' => 'all-rights-reserved'], ['author' => "Ana\x07"], ['description' => str_repeat('y', 501)], ['author' => ''],
    ['categories' => ['electronics', 'furniture', 'printed', 'textile']],
] as $patch) {
    [$c] = check_meta($patch + $meta);
    ok($c === null, 'meta rejected: ' . json_encode($patch));
}
ok(check_meta('nope')[0] === null, 'meta must be an array');

// thumbnails
ok(check_thumbnail(base64_encode(png(640, 480, 2000)))[0] !== null, 'good thumbnail');
ok(check_thumbnail(base64_encode(png(640, 480, MAX_THUMB_BYTES + 1)))[0] === null, 'oversize thumbnail rejected');
ok(check_thumbnail(base64_encode(png(8, 480, 100)))[0] === null, 'tiny thumbnail rejected');
ok(check_thumbnail(base64_encode(png(640, 4000, 100)))[0] === null, 'tall thumbnail rejected');
ok(check_thumbnail(base64_encode('GIF89a' . str_repeat('x', 60)))[0] === null, 'not a png rejected');
ok(check_thumbnail('!!!not base64!!!')[0] === null, 'bad base64 rejected');
ok(check_thumbnail(null)[0] === null, 'missing thumbnail rejected');

// designs
ok(check_design(design()) === null, 'good design');
$d = design(); $d->format = 'x'; ok(check_design($d) !== null, 'wrong format');
$d = design(); $d->graph->firmware[0]->path = '../../etc/passwd'; ok(check_design($d) !== null, 'firmware path traversal');
$d = design(); $d->graph->firmware[0]->path = '/etc/passwd'; ok(check_design($d) !== null, 'absolute firmware path');
$d = design(); $d->graph->parts = array_fill(0, 201, (object)['id' => 'x']); ok(check_design($d) !== null, 'too many parts');
$d = design(); $d->graph->firmware[0]->content = str_repeat('x', 200001); ok(check_design($d) !== null, 'firmware too large');

// publish / list / get / unpublish round trip
[$id, $secret] = store_publication($clean, design(), png(640, 480, 2000));
ok(valid_id($id) && preg_match('/^[0-9a-f]{64}$/', $secret) === 1, 'publish returns id and secret');
$stored = json_decode((string)file_get_contents(community_dir() . "/$id.meta.json"), true);
ok($stored['secret_hash'] === hash('sha256', $secret) && !str_contains(json_encode($stored), $secret), 'only the hash is stored');
$public = public_item($stored, 'https://h');
ok(!array_key_exists('secret_hash', $public) && $public['thumbnail_url'] === "https://h/api/community.php?action=thumb&id=$id", 'public item hides secret hash');
$list = list_items('https://h', 1, 12, '', '');
ok($list['total'] === 1 && $list['items'][0]['id'] === $id, 'listed');
ok(list_items('https://h', 1, 12, 'furniture', '')['total'] === 0, 'category filter excludes');
ok(list_items('https://h', 1, 12, 'electronics', 'ROVER')['total'] === 1, 'search is case-insensitive');
ok(list_items('https://h', 1, 12, '', 'zzz')['total'] === 0, 'search misses');
ok(file_exists(data_dir() . "/$id.json"), 'design stored for /p/<id>.json');

// forged secrets
ok(!secret_matches($stored, str_repeat('0', 64)), 'forged secret rejected');
ok(!secret_matches($stored, ''), 'empty secret rejected');
ok(!secret_matches($stored, null), 'null secret rejected');
ok(!secret_matches($stored, $stored['secret_hash']), 'the stored hash is not a valid secret');
ok(secret_matches($stored, $secret), 'real secret accepted');

// forks
ok(bump_forks($id) === 1 && bump_forks($id) === 2, 'fork counter increments');
ok(bump_forks('zzzzzzzz') === null, 'fork of unknown id');

// newest first
usleep(1100000);
[$id2] = store_publication($clean, design(), png(640, 480, 2000));
ok(list_items('https://h', 1, 12, '', '')['items'][0]['id'] === $id2, 'newest first');
ok(list_items('https://h', 2, 1, '', '')['items'][0]['id'] === $id, 'paging');

// reports
ok(store_report($id, 'spam', 'x') && count(glob(data_dir() . "/reports/$id-*.json")) === 1, 'report stored');

// unpublish
delete_publication($id);
ok(read_meta($id) === null && !file_exists(data_dir() . "/$id.json"), 'unpublish removes everything');

// rate limits
for ($i = 0; $i < 3; $i++) {
    ok(rate_ok('t', 3, 60, '1.2.3.4'), 'within limit');
}
ok(!rate_ok('t', 3, 60, '1.2.3.4'), 'over limit');
ok(rate_ok('t', 3, 60, '5.6.7.8'), 'other IP unaffected');

echo "ok: $n checks\n";
