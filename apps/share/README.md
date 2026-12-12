# OSWI share service

Tiny PHP service (Apache + PHP 8, mod_rewrite) that stores shared OSWI designs and serves them at
`https://oswi.pafodev.com/p/<id>`. No database: one JSON file per design in `data/`.

## Deploy (Hostinger shared hosting)

1. In hPanel create the subdomain `oswi.pafodev.com` (document root = its `public_html`).
2. Upload the contents of this folder (`api/` including `api/lib.php`, `data/`, `.htaccess`, `p.php`, `config.example.php`, and the landing: `index.html`, `assets/`, `img/`) into that `public_html`. Make sure the hidden files (`.htaccess`, `data/.htaccess`) are uploaded too.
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

## Community gallery (`/api/community.php`)

Public gallery on top of the same file store. Nothing is listed unless the owner publishes it explicitly from the app;
`share.php` links stay private and unlisted. One endpoint, chosen with `?action=`:

| Action | Method | Body / query | Result |
|---|---|---|---|
| `list` | GET | `page`, `per` (max 24), `category`, `q` (max 60 chars) | `{items, page, pages, total}`, newest first |
| `get` | GET | `id` | one listing |
| `thumb` | GET | `id` | the PNG (`nosniff`, locked-down CSP) |
| `publish` | POST | `{design, meta, thumbnail}` | `201 {id, url, secret}` |
| `unpublish` | POST | `{id, secret}` | deletes the listing, thumbnail and design |
| `report` | POST | `{id, reason, note}` | stored in `data/reports/` |
| `fork` | POST | `{id}` | `{forks, counted}` |

`meta` = `title` (1-80), `description` (0-500), `categories` (1-3 of `electronics, furniture, printed, mechanism, textile,
metalwork, other`), `author` (1-40, chosen by the user), `licence` (`CC0-1.0, CC-BY-4.0, CC-BY-SA-4.0, CC-BY-NC-4.0`; only
licences that allow modification, because every listing can be forked). `thumbnail` is a base64 PNG up to 300 KB and
16-1600 px per side. The design keeps the 1 MB cap and additionally allows at most 200 parts and 50 firmware files
(200 KB each, relative paths without `..`). Public listings return only: id, title, description, categories, author,
licence, fork count, part count, date and URLs. POST actions need the `x-oswi-key` header when `config.php` sets a key.

Storage under `data/` (all denied to the web by `data/.htaccess`): `<id>.json` (design, also served at `/p/<id>.json`),
`community/<id>.meta.json`, `community/<id>.png`, `reports/`, `rl/` (rate-limit counters).

Owner secret: 32 random bytes (hex), returned once by `publish`, only its SHA-256 is stored. The app keeps it in its data
directory (file mode 0600; macOS Keychain is planned). Whoever holds the secret can unpublish; a wrong secret and an
unknown id give the same 403.

Limits per client IP and hour (file counters, `REMOTE_ADDR` only): publish 5, unpublish 20, report 10, fork 60,
private share 30, reads 240 per minute. A visitor counts as one fork per design per day. At most 5000 listings.

Tests: `php apps/share/tests/run.php` (58 checks on validation, secrets, listing, forks, reports, rate limits; uses a temp
data dir via `OSWI_DATA_DIR`). Never run it against production data.

### Security limits, honestly

- There are no accounts. The owner secret is the only proof of ownership: lose it and the listing cannot be removed by its
  owner; leak it and anyone can remove it. The author name is free text and can be anyone's name (no verification).
- There is no moderation queue UI. Reports are only files in `data/reports/` that an administrator reads by hand; reports
  never hide a listing automatically (that would let anyone take down any design). To remove a listing yourself, delete
  `data/<id>.json`, `data/community/<id>.*`.
- The shared app key ships inside the app and is not a secret; the IP rate limits are the real brake and are per IP only
  (shared or rotating IPs are not handled; behind a reverse proxy every visitor would look like one IP).
- Licences are labels the author picks; the service does not check the author owns what they publish.
- Anything published is public: firmware source, parameters, prompt text. The app warns about it before uploading.
- The listing scans files on each request (fine for a few thousand designs; a database would be needed beyond that).
- Fork counts are best effort (per-IP daily dedupe), not an audit.
- Downloaded designs are untrusted: the app validates them with the same checks as a local import and never runs
  firmware or scripts from them.
