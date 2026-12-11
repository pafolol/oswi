# OSWI share service

Tiny PHP service (Apache + PHP 8, mod_rewrite) that stores shared OSWI designs and serves them at
`https://oswi.pafodev.com/p/<id>`. No database: one JSON file per design in `data/`.

## Deploy (Hostinger shared hosting)

1. In hPanel create the subdomain `oswi.pafodev.com` (document root = its `public_html`).
2. Upload the contents of this folder (`api/`, `data/`, `.htaccess`, `p.php`, `config.example.php`, and the landing: `index.html`, `assets/`, `img/`) into that `public_html`. Make sure the hidden files (`.htaccess`, `data/.htaccess`) are uploaded too.
3. Copy `config.example.php` to `config.php` and set `key` (a long random string). Optionally change `base_url`. `config.php` is git-ignored and blocked by `.htaccess`.
   Build the desktop app with the same value: `VITE_SHARE_KEY=<key>` (and `VITE_SHARE_URL` if the host changes) in `apps/desktop/.env.local`, or every upload gets 403.
   The key ships inside the desktop app, so it only stops casual abuse; it is not a secret.
4. Make `data/` writable by PHP (permissions 755; use 775 if saves fail).
5. Check: `curl -i -X POST https://oswi.pafodev.com/api/share.php` without the key must return 403.

## Landing page

`index.html` + `assets/` + `img/` are the public landing page, served at `https://oswi.pafodev.com/`. They are
build output of the React app in `apps/landing` — don't edit them here. Rebuild with
`cd apps/landing && npx -y pnpm@10 run build` (copies `dist/` into this folder, nothing else is touched), then
upload `index.html`, `assets/` and `img/` with the rest of this folder (step 2 above). Preview locally:

```sh
cd apps/share && python3 -m http.server 8000   # open http://localhost:8000 (shared /p/ links need PHP)
```

Screenshots in `img/` are JPEG copies of `docs/screenshots/*.png` (`sips -s format jpeg -Z 1600`).

## 3D viewer

`viewer/` is the 3D view embedded (iframe) at the top of every `/p/<id>` page: `/viewer/?id=<id>` fetches
`/p/<id>.json` and renders it with the desktop app's `Viewport`. It is build output of `apps/desktop` (entry
`viewer.html`), git-ignored because it carries every `.glb` model (~70 MB; browsers only fetch the ones a design uses).
Rebuild with `cd apps/desktop && npx -y pnpm@10 run build:viewer` and upload the whole `viewer/` folder. Optional
`&theme=light|dark`, otherwise it follows the system.

## API

### `POST /api/share.php`

Headers: `Content-Type: application/json`, `x-oswi-key: <key>` (required when `config.php` sets a key).
CORS is open (`*`); `OPTIONS` preflight returns 204.

Body (mirror of `crates/oswi-core/src/share.rs`, max 1 MB):

```json
{
  "format": "oswi.design",
  "version": 1,
  "name": "My design",
  "prompt": "...",
  "graph": {
    "requirements": [], "assumptions": [],
    "parts": [{"id": "p1", "name": "LED", "catalog_id": "led-5mm", "custom": null,
               "position": [0, 0, 0], "rotation": [0, 0, 0]}],
    "wires": [], "firmware": [{"path": "main.ino", "content": "..."}], "counter": 1
  }
}
```

Responses:

| Status | Meaning |
|---|---|
| 201 | `{"id": "aB3dE5fG", "url": "https://oswi.pafodev.com/p/aB3dE5fG"}` |
| 400 | Invalid design (`format`, `version` 1, non-empty `name` up to 200 chars, `graph.parts` array) |
| 403 | Missing or wrong `x-oswi-key` |
| 405 | Not POST/OPTIONS |
| 413 | Body larger than 1 MB |

### `GET /p/<id>`

HTML page (Spanish, mobile friendly) with "Ver en AR (iPhone)" (`oswi://open?url=...`), copy-link and download buttons.

### `GET /p/<id>.json`

The stored design as `application/json`, CORS `*`, `Cache-Control: public, max-age=300`. 404 JSON if missing.

`<id>` is 8 characters `[A-Za-z0-9]`.

### `POST /api/lens.php`

The iOS lens ("la lupa"). Body `{"image": "<base64 JPEG>"}`, answer `{"components": [{name, what, tip, x, y}]}`.
Needs `anthropic_key` in `config.php` (500 `lens not configured` without it). If `lens_key` is set, the app must send it
as `x-oswi-key` (set `OSWILensKey` in `apps/ios/project.yml`). 400 bad body, 403 wrong key, 502 when the analysis fails
(details go to the PHP error log).
