import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { svelte } from "@sveltejs/vite-plugin-svelte";
import { playwright } from "@vitest/browser-playwright";
import { createServer } from "vite";
import { defineConfig } from "vitest/config";

import type { BrowserCommand } from "vitest/node";

const root = fileURLToPath(new URL(".", import.meta.url));

const aliases = {
  "@universal-slots/core": fileURLToPath(
    new URL("../../lib/core/src/index.ts", import.meta.url),
  ),
  "@universal-slots/adapter-utils": fileURLToPath(
    new URL("../../lib/adapter-utils/src/index.ts", import.meta.url),
  ),
};

/** The installed Svelte release, which the version test checks it ran. */
const svelteVersion = (
  JSON.parse(
    readFileSync(
      createRequire(import.meta.url).resolve("svelte/package.json"),
      "utf8",
    ),
  ) as { version: string }
).version;

/**
 * Renders a component on the server: a separate Vite server compiles it with
 * `generate: "server"`, and `svelte/server` renders it. `path` is relative to
 * implementations/svelte, so implementations/svelte-floor-tests can pass the
 * same path. The server is closed after each call so the run exits.
 */
const renderOnServer: BrowserCommand<[path: string]> = async (
  _context,
  path,
) => {
  const server = await createServer({
    configFile: false,
    root,
    logLevel: "error",
    plugins: [svelte()],
    resolve: { alias: aliases },
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom",
  });
  try {
    const component = (await server.ssrLoadModule(
      fileURLToPath(new URL(path, import.meta.url)),
    )) as { default: unknown };
    const { render } = (await server.ssrLoadModule("svelte/server")) as {
      render: (component: unknown) => { body: string };
    };
    return { html: render(component.default).body };
  } finally {
    await server.close();
  }
};

// Real-browser tests compiled from `.svelte` components by the Svelte compiler:
// spreads, attachments and events compile differently from hand-written calls,
// so tests must not bypass it. The root browser config has no Svelte compiler
// and runs on Vite 7, so this workspace keeps its own config (Vite 8, which
// the current Svelte plugin needs). implementations/svelte-floor-tests runs
// the same tests on Svelte 5.33.5.
//
// `vitest run --mode production` (`pnpm test:production`) runs them against
// Svelte's production build: components compile with `dev: false`, and
// packages resolve with the `production` export condition instead of
// `development`, with their own pre-bundle cache.
export default defineConfig(({ mode }) => ({
  ...(mode === "production"
    ? { cacheDir: "node_modules/.vite-production" }
    : {}),
  plugins: [svelte({ compilerOptions: { dev: mode !== "production" } })],
  define: { __EXPECTED_SVELTE__: JSON.stringify(svelteVersion) },
  resolve: {
    alias: aliases,
    ...(mode === "production"
      ? { conditions: ["module", "browser", "production"] }
      : {}),
  },
  // Pre-bundle up front; a mid-run optimizer reload breaks browser test files.
  optimizeDeps: {
    include: ["remeda", "svelte/compiler"],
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
