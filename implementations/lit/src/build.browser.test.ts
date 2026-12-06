/**
 * Records which Lit build the tests ran against. `pnpm test` runs the
 * development build, `pnpm test:production` (`--mode production`) the
 * production build; implementations/lit-floor-tests runs the development
 * build of the 3.0.0 line. Only the development build has Lit's warning
 * controls.
 */
import { LitElement } from "lit";
import { expect, it } from "vitest";

const production = import.meta.env.MODE === "production";

it(`runs against Lit's ${production ? "production" : "development"} build`, () => {
  const warnings = LitElement as unknown as { enableWarning?: unknown };
  expect(typeof warnings.enableWarning).toBe(
    production ? "undefined" : "function",
  );
});
