import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { playwright } from "@vitest/browser-playwright";
import { createServer } from "vite";
import { defineConfig } from "vitest/config";

import type { BrowserCommand } from "vitest/node";

const source = (path: string) =>
  fileURLToPath(new URL(`../../${path}/src/index.ts`, import.meta.url));

const aliases = {
  "@universal-slots/core": source("lib/core"),
  "@universal-slots/dom": source("lib/dom"),
  "@universal-slots/web-components": source("implementations/web-components"),
};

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

/**
 * Renders a module's `serverTemplate()` with `@lit-labs/ssr`. A separate Vite
 * server loads the module for Node: Lit resolves to its Node build, which
 * installs Lit's DOM shim, and `@lit-labs/ssr` is loaded through the same
 * server so both share one Lit. `path` is relative to this workspace. The
 * server is closed after each call so the run exits.
 */
const renderOnServer: BrowserCommand<[path: string]> = async (
  _context,
  path,
) => {
  const server = await createServer({
    configFile: false,
    root: fileURLToPath(new URL(".", import.meta.url)),
    logLevel: "error",
    resolve: { alias: aliases },
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom",
  });
  try {
    const module = (await server.ssrLoadModule(
      fileURLToPath(new URL(path, import.meta.url)),
    )) as { serverTemplate: () => unknown };
    const { render } = (await server.ssrLoadModule("@lit-labs/ssr")) as {
      render: (value: unknown) => Iterable<unknown>;
    };
    const { collectResultSync } = (await server.ssrLoadModule(
      "@lit-labs/ssr/lib/render-result.js",
    )) as { collectResultSync: (result: Iterable<unknown>) => string };
    return { html: collectResultSync(render(module.serverTemplate())) };
  } finally {
    await server.close();
  }
};

// The adapter's browser tests: real lit-html templates and LitElement classes
// in Chromium, Firefox and WebKit. Lit needs no compiler; test classes declare
// reactive properties with static `properties`, not decorators.
// implementations/lit-floor-tests runs the same files against Lit 3.0.0.
//
// `vitest run --mode production` (`pnpm test:production`) runs them against
// Lit's production build: packages resolve with the `production` export
// condition instead of `development`, with their own pre-bundle cache.
export default defineConfig(({ mode }) => ({
  ...(mode === "production"
    ? { cacheDir: "node_modules/.vite-production" }
    : {}),
  define: {
    __EXPECTED_LIT__: JSON.stringify({
      litHtml: version("lit-html"),
      litElement: version("lit-element"),
      reactiveElement: version("@lit/reactive-element"),
    }),
  },
  resolve: {
    alias: aliases,
    dedupe: ["lit", "lit-html", "lit-element", "@lit/reactive-element"],
    ...(mode === "production"
      ? { conditions: ["module", "browser", "production"] }
      : {}),
  },
  // Pre-bundle up front; a mid-run optimizer reload breaks browser test files.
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
      "@lit-labs/ssr-client",
      "@lit-labs/ssr-client/lit-element-hydrate-support.js",
    ],
  },
  test: {
    include: ["src/**/*.browser.test.ts"],
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      commands: { renderOnServer },
      instances: [
        { browser: "chromium" },
        { browser: "firefox" },
        { browser: "webkit" },
      ],
    },
  },
}));
