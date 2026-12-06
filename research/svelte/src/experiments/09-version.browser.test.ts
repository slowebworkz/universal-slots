/**
 * Experiment 9: each workspace records the Svelte package it ran against.
 * research/svelte runs the latest; research/svelte-floor runs experiments
 * 1, 4, 5 and 6 against the proposed floor.
 */
// `svelte/compiler` exports VERSION in every 5.x release; `svelte` stopped.
import { VERSION } from "svelte/compiler";
import { expect, it } from "vitest";

declare const __EXPECTED_SVELTE__: string;

it("runs against the Svelte version this workspace pins", () => {
  expect(VERSION).toBe(__EXPECTED_SVELTE__);
});
