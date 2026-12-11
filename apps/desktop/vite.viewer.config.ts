import { rename } from "node:fs/promises";
import { resolve } from "node:path";
import { mergeConfig, type Plugin } from "vite";
import base from "./vite.config";

// Emit the page as index.html so the share host serves it at /viewer/.
const indexHtml = (): Plugin => ({
  name: "viewer-index",
  apply: "build",
  async closeBundle() {
    await rename(resolve(import.meta.dirname, "../share/viewer/viewer.html"), resolve(import.meta.dirname, "../share/viewer/index.html"));
  },
});

export default mergeConfig(base, {
  base: "/viewer/",
  plugins: [indexHtml()],
  build: { outDir: "../share/viewer", emptyOutDir: true, rollupOptions: { input: resolve(import.meta.dirname, "viewer.html") } },
});
