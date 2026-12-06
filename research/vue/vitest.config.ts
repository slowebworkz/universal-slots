import { fileURLToPath } from "node:url";

import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

// Real-browser experiments: the feasibility plan rules out mocked renderers,
// so every experiment runs in Chromium, Firefox and WebKit against Vue's own
// runtime-dom.
export default defineConfig({
  resolve: {
    alias: {
      "@universal-slots/core": fileURLToPath(
        new URL("../../lib/core/src/index.ts", import.meta.url),
      ),
      "@universal-slots/dom": fileURLToPath(
        new URL("../../lib/dom/src/index.ts", import.meta.url),
      ),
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
    include: ["vue", "vue/server-renderer", "remeda"],
  },
  test: {
    include: ["src/**/*.browser.test.ts"],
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
