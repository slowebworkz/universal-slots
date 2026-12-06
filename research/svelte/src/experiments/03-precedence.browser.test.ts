/**
 * Experiment 3: ordinary props on both sides, including an explicit
 * `undefined`, and updates: the element is kept, and the cost of an update
 * is counted.
 */
import { describe, expect, it } from "vitest";

import { composeProps } from "../compose-props.js";
import Composed from "./components/Composed.svelte";
import { flush, mount, only } from "./fixture.js";
import { reactive } from "./state.svelte.js";

describe("03 precedence: prop composition", () => {
  it("lets the target win ordinary props, keeps source-only ones", () => {
    const el = only(
      mount(Composed, {
        slot: { type: "button", "data-source": "1", "aria-label": "source" },
        own: { type: "submit", "aria-label": "target" },
      }),
    );
    expect(el.getAttribute("type")).toBe("submit");
    expect(el.getAttribute("aria-label")).toBe("target");
    expect(el.dataset["source"]).toBe("1");
  });

  it("lets an explicit undefined in the target win", () => {
    const el = only(
      mount(Composed, { slot: { title: "source" }, own: { title: undefined } }),
    );
    expect(el.hasAttribute("title")).toBe(false);
  });

  for (const target of ["element", "component"] as const) {
    it(`keeps the ${target === "element" ? "element" : "component's root"} and its focus when one contribution changes`, () => {
      const props = reactive({
        slot: { title: "a", "data-n": "1" },
        // An anchor takes focus only with an href.
        own: { "aria-label": "own", href: "/go" },
        target,
      });
      const container = mount(Composed, props);
      const el = only(container);
      el.focus();
      props.slot.title = "b";
      flush();
      props.own["aria-label"] = "changed";
      flush();
      expect(only(container)).toBe(el);
      expect(document.activeElement).toBe(el);
      expect(el.title).toBe("b");
      expect(el.getAttribute("aria-label")).toBe("changed");
      expect(el.dataset["n"]).toBe("1");
    });
  }

  function callsPerUpdate(target: "element" | "component"): {
    mount: number;
    update: number;
  } {
    let calls = 0;
    const compose: typeof composeProps = (source, own, options) => {
      calls += 1;
      return composeProps(source, own, options);
    };
    const props = reactive({
      slot: { title: "a", class: "s", "data-n": "1" },
      own: { "aria-label": "own", class: "t" },
      target,
      compose,
    });
    mount(Composed, props);
    const atMount = calls;
    props.slot.title = "b";
    flush();
    return { mount: atMount, update: calls - atMount };
  }

  it("platform: an element spread calls composeProps once at mount and once per update", () => {
    expect(callsPerUpdate("element")).toEqual({ mount: 1, update: 1 });
  });

  it("platform: a component spread calls composeProps once at mount and once per update", () => {
    expect(callsPerUpdate("component")).toEqual({ mount: 1, update: 1 });
  });
});
