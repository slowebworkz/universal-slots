import { fileURLToPath } from "node:url";

import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

const source = (path: string) =>
  fileURLToPath(new URL(`./${path}/src/index.ts`, import.meta.url));

// Real-browser tests for the DOM-level workspaces. jsdom is not accepted as
// evidence for DOM ownership, lifecycle or Shadow DOM behavior, so these run
// in Chromium, Firefox and WebKit. The research package keeps its own config.
export default defineConfig({
  resolve: {
    alias: {
      "@universal-slots/core": source("lib/core"),
      "@universal-slots/dom": source("lib/dom"),
    },
  },
  // Pre-bundle up front; a mid-run optimizer reload breaks browser test files.
  optimizeDeps: {
    include: ["remeda"],
  },
  test: {
    include: ["{lib,implementations}/**/src/**/*.browser.test.ts"],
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
