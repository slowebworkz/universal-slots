/**
 * Composition onto an element and onto a component target, then a change to
 * one contribution: the target is updated in place.
 */
import { describe, expect, it } from "vitest";

import Composed from "./test/components/Composed.svelte";
import { composed, flush, mount, only } from "./test/fixture.js";
import { reactive } from "./test/state.svelte.js";

describe("Svelte identity", () => {
  for (const target of ["element", "component"] as const) {
    it(`composes onto ${target === "element" ? "an element" : "a spreading component"} and updates it in place`, () => {
      const props = reactive({
        slot: { title: "a", class: "source" },
        own: { class: "target" },
        target,
      });
      const el = only(mount(Composed, props));
      expect(el.tagName).toBe(target === "element" ? "BUTTON" : "A");
      expect(el.className).toBe("source target");
      expect(el.title).toBe("a");
      props.slot.title = "b";
      flush();
      expect(only(el.parentElement as Element)).toBe(el);
      expect(el.title).toBe("b");
    });
  }

  it("limitation: a component that does not spread its props receives the composition but renders none of it", () => {
    const el = composed(
      { title: "a", class: "source" },
      {},
      undefined,
      "closed",
    );
    expect(el.hasAttribute("title")).toBe(false);
    expect(el.hasAttribute("class")).toBe(false);
  });
});
