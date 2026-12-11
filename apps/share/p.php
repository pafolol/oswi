<?php
declare(strict_types=1);

$cfgFile = __DIR__ . '/config.php';
$cfg = is_file($cfgFile) ? (require $cfgFile) : [];
$base = rtrim((string)($cfg['base_url'] ?? 'https://oswi.pafodev.com'), '/');

function h(mixed $s): string
{
    return htmlspecialchars(is_scalar($s) ? (string)$s : "", ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

$id = $_GET['id'] ?? '';
$wantsJson = isset($_GET['json']);
$path = is_string($id) ? __DIR__ . "/data/$id.json" : '';
if (!is_string($id) || !preg_match('/^[A-Za-z0-9]{8}\z/', $id) || !is_file($path)) {
    http_response_code(404);
    if ($wantsJson) {
        header('Content-Type: application/json');
        header('Access-Control-Allow-Origin: *');
        echo '{"error":"not found"}';
        exit;
    }
    header('Content-Type: text/html; charset=utf-8');
    echo '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
        . '<title>No encontrado · OSWI</title><body style="font-family:system-ui;text-align:center;padding:4rem 1rem">'
        . '<h1>Diseño no encontrado</h1><p>Este link no existe o ya no está disponible.</p></body></html>';
    exit;
}

if ($wantsJson) {
    header('Content-Type: application/json');
    header('Access-Control-Allow-Origin: *');
    header('Cache-Control: public, max-age=300');
    readfile($path);
    exit;
}

$d = json_decode((string)file_get_contents($path), true) ?: [];
$graph = is_array($d['graph'] ?? null) ? $d['graph'] : [];
$parts = is_array($graph['parts'] ?? null) ? $graph['parts'] : [];
$wires = is_array($graph['wires'] ?? null) ? count($graph['wires']) : 0;
$firmware = is_array($graph['firmware'] ?? null) ? $graph['firmware'] : [];
$url = "$base/p/$id";
$ar = 'oswi://open?url=' . rawurlencode($url);

header('Content-Type: text/html; charset=utf-8');
?>
<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title><?= h($d['name'] ?? 'Diseño') ?> · OSWI</title>
<style>
:root{color-scheme:light dark}
body{font-family:system-ui,sans-serif;max-width:640px;margin:0 auto;padding:1.5rem 1rem 3rem;line-height:1.5}
h1{margin:.2rem 0}
h2{font-size:1.05rem;margin:1.5rem 0 .4rem}
.prompt{opacity:.75;font-style:italic}
ul{padding-left:1.2rem;margin:.3rem 0}
small{opacity:.6}
.btn{display:block;box-sizing:border-box;width:100%;margin:.5rem 0;padding:.8rem 1rem;border:1px solid #8886;border-radius:10px;background:transparent;color:inherit;font:inherit;text-align:center;text-decoration:none;cursor:pointer}
.btn.primary{background:#2563eb;border-color:#2563eb;color:#fff}
.hint{font-size:.9rem;opacity:.75;margin:.2rem 0 .6rem}
.view{display:block;width:100%;height:min(55vh,520px);margin:1rem 0;border:1px solid #8886;border-radius:14px;background:#8881}
</style>
</head>
<body>
<small>OSWI · diseño compartido</small>
<h1><?= h($d['name'] ?? 'Diseño') ?></h1>
<?php if (($d['prompt'] ?? '') !== ''): ?><p class="prompt"><?= h($d['prompt']) ?></p><?php endif; ?>
<iframe class="view" src="/viewer/?id=<?= h($id) ?>" title="Vista 3D del diseño" loading="lazy" allow="fullscreen"></iframe>

<h2>Piezas (<?= count($parts) ?>)</h2>
<ul>
<?php foreach ($parts as $p): if (!is_array($p)) continue; ?>
<li><?= h($p['name'] ?? '?') ?><?php if (!empty($p['catalog_id'])): ?> <small><?= h($p['catalog_id']) ?></small><?php endif; ?></li>
<?php endforeach; ?>
</ul>

<h2>Conexiones</h2>
<p><?= $wires ?> cable<?= $wires === 1 ? '' : 's' ?></p>

<?php if ($firmware): ?>
<h2>Firmware</h2>
<ul>
<?php foreach ($firmware as $f): if (!is_array($f)) continue; ?>
<li><code><?= h($f['path'] ?? '?') ?></code></li>
<?php endforeach; ?>
</ul>
<?php endif; ?>

<h2>Abrir</h2>
<a class="btn primary" href="<?= h($ar) ?>">Ver en AR (iPhone)</a>
<p class="hint">Abrir en OSWI escritorio: copia este link y pégalo en OSWI → Abrir link compartido.</p>
<button class="btn" type="button" id="copy" data-url="<?= h($url) ?>">Copiar link</button>
<a class="btn" href="<?= h("$base/p/$id.json") ?>" download="<?= h($id) ?>.json">Descargar .json</a>

<script>
document.getElementById('copy').addEventListener('click', function (e) {
  var b = e.currentTarget, u = b.dataset.url;
  function ok() { b.textContent = 'Copiado'; }
  if (navigator.clipboard) { navigator.clipboard.writeText(u).then(ok); return; }
  var t = document.createElement('textarea'); t.value = u; document.body.appendChild(t);
  t.select(); document.execCommand('copy'); t.remove(); ok();
});
</script>
</body>
</html>
