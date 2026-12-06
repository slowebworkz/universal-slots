import { fileURLToPath } from "node:url";

import { playwright } from "@vitest/browser-playwright";
import solid from "vite-plugin-solid";
import { defineConfig } from "vitest/config";

const source = (path: string) =>
  fileURLToPath(new URL(`../../${path}/src/index.ts`, import.meta.url));

// universal-slots/solid supports Solid 1.9 and 2.0 from one build. Its own
// tests use Solid 2; these run its source against Solid 1.9, compiled with the
// 1.9 compiler on the repository's Vite 7.
export default defineConfig({
  plugins: [solid()],
  resolve: {
    alias: {
      "@universal-slots/adapter-utils": source("lib/adapter-utils"),
      "@universal-slots/core": source("lib/core"),
      "@universal-slots/solid": source("implementations/solid"),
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
