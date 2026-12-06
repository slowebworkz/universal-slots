/**
 * Records the Lit packages each run used, and that only one copy of each was
 * loaded: this workspace runs the latest, implementations/lit-floor-tests the
 * 3.0.0 line.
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
