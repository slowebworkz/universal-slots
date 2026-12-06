import { fileURLToPath } from "node:url";

import { svelte } from "@sveltejs/vite-plugin-svelte";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

// Experiment 9: the research/svelte prototypes and experiments 1, 4, 5 and
// 6, unchanged, compiled and run against the proposed floor, Svelte 5.33.5,
// with the compiler that supports it (plugin 6 on Vite 7).
export default defineConfig({
  plugins: [svelte()],
  define: { __EXPECTED_SVELTE__: JSON.stringify("5.33.5") },
  resolve: {
    alias: {
      "@universal-slots/core": fileURLToPath(
        new URL("../../lib/core/src/index.ts", import.meta.url),
      ),
      "@universal-slots/dom": fileURLToPath(
        new URL("../../lib/dom/src/index.ts", import.meta.url),
      ),
    },
    // The shared sources live in research/svelte, whose own node_modules
    // holds the latest Svelte: resolve every `svelte` import from here.
    dedupe: ["svelte"],
  },
  optimizeDeps: {
    include: ["remeda", "svelte/compiler"],
  },
  test: {
    dir: fileURLToPath(new URL("../svelte/src/experiments", import.meta.url)),
    include: ["0[1456]-*.browser.test.ts", "09-version.browser.test.ts"],
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: [
        { browser: "chromium" },
        { browser: "firefox" },
        { browser: "webkit" },
      ],
    },
  },
});
