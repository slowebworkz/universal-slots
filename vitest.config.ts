import { fileURLToPath } from "node:url";

import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  // Resolve workspace packages from source so tests do not require a prior
  // build. This alias is workspace-only; published packages never ship `src`.
  resolve: {
    alias: {
      "@universal-slots/conformance": fileURLToPath(
        new URL("./lib/conformance/src/index.ts", import.meta.url),
      ),
      "@universal-slots/adapter-utils": fileURLToPath(
        new URL("./lib/adapter-utils/src/index.ts", import.meta.url),
      ),
      "@universal-slots/dom": fileURLToPath(
        new URL("./lib/dom/src/index.ts", import.meta.url),
      ),
      "@universal-slots/core": fileURLToPath(
        new URL("./lib/core/src/index.ts", import.meta.url),
      ),
    },
  },
  test: {
    include: ["{lib,implementations,packages}/**/src/**/*.test.{ts,tsx}"],
    // Real-browser tests run through vitest.browser.config.ts.
    exclude: [...configDefaults.exclude, "**/*.browser.test.{ts,tsx}"],
    coverage: {
      reporter: ["text", "html"],
    },
  },
});
