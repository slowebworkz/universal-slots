/**
 * Records the Svelte release the tests ran against. implementations/svelte
 * runs the catalog's latest; implementations/svelte-floor-tests runs these
 * same files against the supported minimum, 5.33.5.
 */
// `svelte/compiler` exports VERSION in every 5.x release; `svelte` stopped.
import { VERSION } from "svelte/compiler";
import { expect, it } from "vitest";

declare const __EXPECTED_SVELTE__: string;

it("runs against the Svelte release this workspace installs", () => {
  expect(VERSION).toBe(__EXPECTED_SVELTE__);
});
