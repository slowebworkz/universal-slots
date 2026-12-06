/**
 * Records which Svelte build the tests ran against. `pnpm test` compiles in
 * development mode, `pnpm test:production` (`--mode production`) with
 * `dev: false` against Svelte's production runtime;
 * implementations/svelte-floor-tests runs development mode on 5.33.5. Only
 * development output tags elements with their source location.
 */
import { expect, it } from "vitest";

import Link from "./test/components/Link.svelte";
import { mount, only } from "./test/fixture.js";

const production = import.meta.env.MODE === "production";

it(`runs against Svelte's ${production ? "production" : "development"} build`, () => {
  const element = only(mount(Link, {})) as HTMLElement & {
    __svelte_meta?: unknown;
  };
  expect(element.__svelte_meta === undefined).toBe(production);
});
