import { fileURLToPath } from "node:url";

import solid from "@solidjs/vite-plugin";
import { playwright } from "@vitest/browser-playwright";
import { createServer } from "vite";
import { defineConfig } from "vitest/config";

import type { ViteDevServer } from "vite";
import type { BrowserCommand } from "vitest/node";

const aliases = {
  "@universal-slots/core": fileURLToPath(
    new URL("../../lib/core/src/index.ts", import.meta.url),
  ),
  "@universal-slots/adapter-utils": fileURLToPath(
    new URL("../../lib/adapter-utils/src/index.ts", import.meta.url),
  ),
};

/**
 * A Vite server used only to load modules for the server: the Solid plugin
 * compiles them with `generate: "ssr"`, and `@solidjs/web` resolves to its
 * server build. The test project's own server targets the browser.
 */
function createSsrServer(): Promise<ViteDevServer> {
  return createServer({
    configFile: false,
    root: fileURLToPath(new URL(".", import.meta.url)),
    logLevel: "error",
    plugins: [solid({ ssr: true })],
    resolve: { alias: aliases },
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom",
  });
}

/**
 * Renders a module's `render*` export on the server. Returns the markup and
 * the hydration bootstrap markup (`<script>` elements), which the page must
 * run before hydrating. The server is closed after each call so the run exits.
 */
const renderOnServer: BrowserCommand<[path: string, name: string]> = async (
  _context,
  path,
  name,
) => {
  const server = await createSsrServer();
  try {
    const module = await server.ssrLoadModule(path);
    const web = (await server.ssrLoadModule("@solidjs/web")) as {
      generateHydrationScript: () => string;
    };
    const render = module[name] as () => string;
    return { html: render(), script: web.generateHydrationScript() };
  } finally {
    await server.close();
  }
};

// Real-browser tests compiled with the Solid 2 compiler: spreads, refs and
// events compile differently from hand-written calls, so tests must not bypass
// it. `hydratable` lets the server-rendering test hydrate server markup. The
// root browser config has no Solid compiler and runs on Vite 7, so this
// workspace keeps its own config (Vite 8, which the Solid 2 compiler needs).
export default defineConfig({
  plugins: [solid({ solid: { hydratable: true } })],
  resolve: { alias: aliases },
  // Pre-bundle up front; a mid-run optimizer reload breaks browser test files.
  optimizeDeps: {
    include: ["remeda"],
  },
  test: {
    include: ["src/**/*.browser.test.{ts,tsx}"],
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
