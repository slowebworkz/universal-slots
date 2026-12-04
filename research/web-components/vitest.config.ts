import { fileURLToPath } from "node:url";

import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

// Real-browser experiments: the feasibility plan rules out mocked or simulated
// DOM evidence, so every experiment runs in Chromium, Firefox and WebKit.
export default defineConfig({
  resolve: {
    alias: {
      "@universal-slots/core": fileURLToPath(
        new URL("../../lib/core/src/index.ts", import.meta.url),
      ),
    },
  },
  // Pre-bundle up front; a mid-run optimizer reload breaks browser test files.
  optimizeDeps: {
    include: [
      "lit-html",
      "lit-html/async-directive.js",
      "lit-html/directive.js",
      "lit-html/directives/class-map.js",
      "remeda",
    ],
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
