import { fileURLToPath } from "node:url";

import { svelte } from "@sveltejs/vite-plugin-svelte";
import { playwright } from "@vitest/browser-playwright";
import { createServer } from "vite";
import { defineConfig } from "vitest/config";

import type { ViteDevServer } from "vite";
import type { BrowserCommand } from "vitest/node";

const aliases = {
  "@universal-slots/core": fileURLToPath(
    new URL("../../lib/core/src/index.ts", import.meta.url),
  ),
  "@universal-slots/dom": fileURLToPath(
    new URL("../../lib/dom/src/index.ts", import.meta.url),
  ),
};

/**
 * A Vite server used only to load modules for the server: `ssrLoadModule`
 * compiles `.svelte` files with `generate: "server"`. The test project's own
 * server targets the browser.
 */
function createSsrServer(): Promise<ViteDevServer> {
  return createServer({
    configFile: false,
    root: fileURLToPath(new URL(".", import.meta.url)),
    logLevel: "error",
    plugins: [svelte()],
    resolve: { alias: aliases },
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom",
  });
}

/**
 * Renders a component module's default export on the server with
 * `svelte/server`, and returns its body markup. The server is closed after
 * each call so the run exits.
 */
const renderOnServer: BrowserCommand<[path: string]> = async (
  _context,
  path,
) => {
  const server = await createSsrServer();
  try {
    const module = await server.ssrLoadModule(path);
    const { render } = (await server.ssrLoadModule("svelte/server")) as {
      render: (component: unknown) => { body: string };
    };
    return { html: render(module["default"]).body };
  } finally {
    await server.close();
  }
};

// Real-browser experiments compiled with the Svelte compiler: spreads,
// events, class and attachments compile differently from hand-written calls,
// so the plan rules out bypassing it.
export default defineConfig({
  plugins: [svelte()],
  define: { __EXPECTED_SVELTE__: JSON.stringify("5.60.2") },
  resolve: { alias: aliases },
  // Pre-bundle up front; a mid-run optimizer reload breaks browser test files.
  optimizeDeps: {
    include: ["remeda", "svelte/compiler"],
  },
  test: {
    include: ["src/**/*.browser.test.{ts,svelte.ts}"],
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
