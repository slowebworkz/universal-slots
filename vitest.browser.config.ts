import { fileURLToPath } from "node:url";

import { playwright } from "@vitest/browser-playwright";
import { configDefaults, defineConfig } from "vitest/config";

const source = (path: string) =>
  fileURLToPath(new URL(`./${path}/src/index.ts`, import.meta.url));

// Real-browser tests for the DOM-level workspaces and the Vue adapter. jsdom is not accepted as
// evidence for DOM ownership, lifecycle or Shadow DOM behavior, so these run
// in Chromium, Firefox and WebKit. The research package keeps its own config.
export default defineConfig({
  resolve: {
    alias: {
      "@universal-slots/adapter-utils": source("lib/adapter-utils"),
      "@universal-slots/core": source("lib/core"),
      "@universal-slots/dom": source("lib/dom"),
    },
  },
  // Vue's esm-bundler builds read these flags at import time.
  define: {
    __VUE_OPTIONS_API__: "true",
    __VUE_PROD_DEVTOOLS__: "false",
    __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: "true",
  },
  // Pre-bundle up front; a mid-run optimizer reload breaks browser test files.
  optimizeDeps: {
    include: [
      "remeda",
      "vue",
      "vue/server-renderer",
      "vue/dist/vue.esm-bundler.js",
    ],
  },
  test: {
    include: ["{lib,implementations}/**/src/**/*.browser.test.ts"],
    // The Svelte adapter's tests need the Svelte compiler and run through its
    // own config (pnpm --filter @universal-slots/svelte test).
    exclude: [
      ...configDefaults.exclude,
      "implementations/svelte/**",
      "implementations/lit/**",
    ],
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
