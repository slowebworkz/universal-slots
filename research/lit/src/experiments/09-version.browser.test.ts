/**
 * Experiment 9: each workspace records the Lit packages it ran against, and
 * that only one copy of each was loaded. research/lit runs the latest;
 * research/lit-floor runs experiments 1, 3, 4 and 9 against the 3.0.0 line.
 */
import "lit";
import { expect, it } from "vitest";

declare const __EXPECTED_LIT__: {
  litHtml: string;
  litElement: string;
  reactiveElement: string;
};

const loaded = globalThis as unknown as {
  litHtmlVersions?: string[];
  litElementVersions?: string[];
  reactiveElementVersions?: string[];
};

it("runs against the Lit packages this workspace installs, one copy each", () => {
  expect(loaded.litHtmlVersions).toEqual([__EXPECTED_LIT__.litHtml]);
  expect(loaded.litElementVersions).toEqual([__EXPECTED_LIT__.litElement]);
  expect(loaded.reactiveElementVersions).toEqual([
    __EXPECTED_LIT__.reactiveElement,
  ]);
});
