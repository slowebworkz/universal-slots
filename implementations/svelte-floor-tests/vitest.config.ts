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

/** The installed Svelte release: the catalog pins it to 5.33.5. */
const svelteVersion = (
  JSON.parse(
    readFileSync(
      createRequire(import.meta.url).resolve("svelte/package.json"),
      "utf8",
    ),
  ) as { version: string }
).version;

/**
 * As in implementations/svelte, but the server compiles with this
 * workspace's compiler and renders with Svelte 5.33.5. `path` is relative to
 * implementations/svelte.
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
    resolve: { alias: aliases, dedupe: ["svelte"] },
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom",
  });
  try {
    const component = (await server.ssrLoadModule(
      fileURLToPath(new URL(`../svelte/${path}`, import.meta.url)),
    )) as { default: unknown };
    const { render } = (await server.ssrLoadModule("svelte/server")) as {
      render: (component: unknown) => { body: string };
    };
    return { html: render(component.default).body };
  } finally {
    await server.close();
  }
};

// universal-slots/svelte supports Svelte >=5.33.5 <6. Its own tests run on the
// latest Svelte; these run the same test files against 5.33.5, compiled with
// the plugin that supports it (6.x) on the repository's Vite 7.
export default defineConfig({
  plugins: [svelte()],
  define: { __EXPECTED_SVELTE__: JSON.stringify(svelteVersion) },
  resolve: {
    alias: aliases,
    // The test files live in implementations/svelte, whose own node_modules
    // holds the latest Svelte: resolve every `svelte` import from here.
    dedupe: ["svelte"],
  },
  // Pre-bundle up front; a mid-run optimizer reload breaks browser test files.
  optimizeDeps: {
    include: ["remeda", "svelte/compiler"],
  },
  test: {
    dir: fileURLToPath(new URL("../svelte/src", import.meta.url)),
    include: ["**/*.browser.test.ts"],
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
});
