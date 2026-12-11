// Copies the Vite build (dist/) into apps/share so the PHP host serves the new landing.
// Touches only index.html, assets/ and img/ there; p.php, api/, config*.php, data/, .htaccess stay as they are.
// Usage: node scripts/deploy-to-share.mjs [--dry-run]
import { cpSync, existsSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
const share = join(root, "..", "share");
const dry = process.argv.includes("--dry-run");

if (!existsSync(join(dist, "index.html"))) {
  console.error("dist/index.html not found: run `vite build` first");
  process.exit(1);
}

const steps = [
  ["rm", join(share, "assets")],
  ["cp", join(dist, "index.html"), join(share, "index.html")],
  ["cp", join(dist, "assets"), join(share, "assets")],
  ["cp", join(dist, "img"), join(share, "img")],
];

for (const [op, from, to] of steps) {
  console.log(dry ? "[dry-run]" : "", op, from, to ?? "");
  if (dry) continue;
  if (op === "rm") rmSync(from, { recursive: true, force: true });
  else cpSync(from, to, { recursive: true, force: true });
}
