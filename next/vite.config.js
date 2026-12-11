// Trial (branch try-react-astryx): Vite build of the React + Astryx pages. Plain CSS path (prebuilt Astryx styles,
// no StyleX compiler). The site's own modules in ../js/ are imported as they are; only js/state.js is swapped for a
// small shim (src/shims/state.js), because it pulls the whole app (Supabase, store, catalog) in at import time.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

const shim = (name) => fileURLToPath(new URL(`./src/shims/${name}`, import.meta.url));

export default defineConfig({
  base: "./",
  plugins: [
    react(),
    {
      name: "hk-legacy-shims",
      enforce: "pre",
      resolveId(id, importer) {
        if (importer && importer.includes("/js/") && id === "./state.js") return shim("state.js");
        return null;
      },
    },
  ],
  server: { fs: { allow: [".."] } },
  build: { outDir: "../js/next-build", emptyOutDir: true, target: "es2022" },
});
