/**
 * Experiment 1: compose onto a native element and a component target with
 * each mechanism, then change one contribution.
 */
import { describe, expect, it } from "vitest";

import Attached from "./components/Attached.svelte";
import Composed from "./components/Composed.svelte";
import Slotted from "./components/Slotted.svelte";
import { flush, mount, only } from "./fixture.js";
import { reactive } from "./state.svelte.js";

describe("01 identity: prop composition", () => {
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
    const el = only(
      mount(Composed, {
        slot: { title: "a", class: "source" },
        own: {},
        target: "closed",
      }),
    );
    expect(el.hasAttribute("title")).toBe(false);
    expect(el.hasAttribute("class")).toBe(false);
  });
});

describe("01 identity: attachment composition", () => {
  for (const target of ["element", "component"] as const) {
    it(`composes onto ${target === "element" ? "an element" : "a spreading component's root"} and updates it in place`, () => {
      const props = reactive({
        slot: { title: "a", class: "source" },
        own: { class: "target" },
        target,
      });
      const el = only(mount(Attached, props));
      expect(el.className).toBe("source target");
      expect(el.title).toBe("a");
      props.slot.title = "b";
      flush();
      expect(only(el.parentElement as Element)).toBe(el);
      expect(el.title).toBe("b");
    });
  }
});

describe("01 identity: Slot component", () => {
  for (const shape of ["one", "component"] as const) {
    it(`composes onto ${shape === "one" ? "an element" : "a spreading component's root"} and updates it in place`, () => {
      const reports: string[] = [];
      const props = reactive({
        slot: { title: "a", class: "source" } as Record<string, unknown>,
        own: { class: "target" },
        shape,
        onreport: (message: string) => reports.push(message),
      });
      const el = only(mount(Slotted, props));
      expect(reports).toEqual([]);
      expect(el.className).toBe("source target");
      props.slot = { title: "b", class: "source" };
      flush();
      expect(only(el.parentElement as Element)).toBe(el);
      expect(el.title).toBe("b");
    });
  }

  it("platform: the Slot leaves two marker elements in the DOM", () => {
    const container = mount(Slotted, {
      slot: {},
      own: {},
      shape: "one",
      onreport: () => undefined,
    });
    expect(container.querySelectorAll("template").length).toBe(2);
  });
});
