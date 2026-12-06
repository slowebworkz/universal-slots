import { fileURLToPath } from "node:url";

import { playwright } from "@vitest/browser-playwright";
import solid from "vite-plugin-solid";
import { defineConfig } from "vitest/config";

// Experiment 9: the Solid 2 prototype (research/solid/src/compose-props.ts),
// unchanged, compiled and run against Solid 1.9 with its own compiler.
export default defineConfig({
  plugins: [solid()],
  resolve: {
    alias: {
      "@universal-slots/core": fileURLToPath(
        new URL("../../lib/core/src/index.ts", import.meta.url),
      ),
    },
  },
  optimizeDeps: {
    include: ["remeda"],
  },
  test: {
    include: ["src/**/*.browser.test.{ts,tsx}"],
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
