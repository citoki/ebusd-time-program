import { defineConfig } from "vite";
import { devArtifacts } from "./scripts/dev-artifacts.mjs";

// `vite build` -> one self-contained ES module for HACS (lit bundled in).
// `vite` (dev) serves dev/index.html with a mocked hass object, plus the README preview (/readme/) and the
// documentation (/docs/), rebuilt on start when stale.
export default defineConfig({
  plugins: [devArtifacts()],
  build: {
    lib: {
      entry: "src/ebusd-time-program-card.ts",
      formats: ["es"],
      fileName: () => "ebusd-time-program-card.js",
    },
    outDir: "dist",
    target: "es2022",
    sourcemap: false,
    minify: true,
  },
  server: { open: false },
});
