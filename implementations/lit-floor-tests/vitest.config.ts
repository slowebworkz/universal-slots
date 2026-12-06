import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

const source = (path: string) =>
  fileURLToPath(new URL(`../../${path}/src/index.ts`, import.meta.url));

const require = createRequire(import.meta.url);

/** The installed version of a package. Lit's packages do not export package.json. */
function version(name: string): string {
  const entry = require.resolve(name);
  const marker = `/node_modules/${name}/`;
  const directory = entry.slice(0, entry.lastIndexOf(marker) + marker.length);
  return (
    JSON.parse(readFileSync(`${directory}package.json`, "utf8")) as {
      version: string;
    }
  ).version;
}

// The Lit adapter's browser tests, unchanged, against Lit 3.0.0, the
// adapter's minimum. `lit@3.0.0` depends on its siblings with caret ranges,
// which resolve to the latest, so all four packages are pinned here and
// deduplicated: every Lit import, the adapter's included, resolves from this
// workspace. Server rendering is not run: `@lit-labs/ssr` needs lit ^3.1.2.
export default defineConfig({
  define: {
    __EXPECTED_LIT__: JSON.stringify({
      litHtml: version("lit-html"),
      litElement: version("lit-element"),
      reactiveElement: version("@lit/reactive-element"),
    }),
  },
  resolve: {
    alias: {
      "@universal-slots/core": source("lib/core"),
      "@universal-slots/dom": source("lib/dom"),
      "@universal-slots/web-components": source(
        "implementations/web-components",
      ),
    },
    dedupe: ["lit", "lit-html", "lit-element", "@lit/reactive-element"],
  },
  optimizeDeps: {
    include: [
      "lit",
      "lit/async-directive.js",
      "lit/directive.js",
      "lit/directives/cache.js",
      "lit/directives/class-map.js",
      "lit/directives/ref.js",
      "lit/directives/repeat.js",
      "lit/directives/style-map.js",
      "lit/static-html.js",
    ],
  },
  test: {
    dir: fileURLToPath(new URL("../lit/src", import.meta.url)),
    include: ["**/*.browser.test.ts"],
    exclude: ["**/ssr-hydration.browser.test.ts"],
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
