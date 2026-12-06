/**
 * Experiment 5: class and style in each form on both sides, with and
 * without directives on the target, and with attachment composition.
 */
import { describe, expect, it } from "vitest";

import Attached from "./components/Attached.svelte";
import Composed from "./components/Composed.svelte";
import Directives from "./components/Directives.svelte";
import { flush, mount, only } from "./fixture.js";
import { reactive } from "./state.svelte.js";

type Props = Record<string, unknown>;

const composed = (slot: Props, own: Props) =>
  only(mount(Composed, { slot, own }));

describe("05 class: prop composition", () => {
  it("concatenates strings, source first", () => {
    expect(composed({ class: "a b" }, { class: "c" }).className).toBe("a b c");
  });

  it("flattens objects and arrays on either side, and the target wins a conflicting toggle", () => {
    const el = composed(
      { class: ["a", { b: true, on: true }] },
      { class: { on: false, c: true } },
    );
    expect(el.className).toBe("a b c");
  });

  it("keeps a source-only class, flattened", () => {
    expect(composed({ class: { a: true, b: false } }, {}).className).toBe("a");
  });

  it("lets a class: directive on the target win over a composed class", () => {
    const props = reactive({
      slot: { class: "active base" },
      own: {},
      active: false,
      color: "",
    });
    const el = only(mount(Directives, props));
    expect(el.classList.contains("active")).toBe(false);
    expect(el.classList.contains("base")).toBe(true);
    props.active = true;
    flush();
    expect(el.classList.contains("active")).toBe(true);
  });
});

describe("05 style: prop composition", () => {
  it("merges strings and objects, target keys winning, as one style string", () => {
    const el = composed(
      { style: "color: red; padding: 1px" },
      { style: { padding: "4px", fontSize: "12px" } },
    );
    expect(el.style.color).toBe("red");
    expect(el.style.padding).toBe("4px");
    expect(el.style.fontSize).toBe("12px");
  });

  it("treats camelCase and kebab-case keys as one property", () => {
    const el = composed(
      { style: { fontSize: "10px" } },
      { style: "font-size: 12px" },
    );
    expect(el.style.fontSize).toBe("12px");
    expect(el.style.length).toBe(1);
  });

  it("keeps custom properties and values with semicolons in them", () => {
    const el = composed(
      { style: '--tone: blue; background: url("a;b.png")' },
      { style: "color: var(--tone)" },
    );
    expect(el.style.getPropertyValue("--tone").trim()).toBe("blue");
    expect(el.style.backgroundImage).toContain("a;b.png");
  });

  it("lets a style: directive on the target win over a composed style", () => {
    const el = only(
      mount(Directives, {
        slot: { style: "color: red; padding: 2px" },
        own: {},
        active: false,
        color: "blue",
      }),
    );
    expect(el.style.color).toBe("blue");
    expect(el.style.padding).toBe("2px");
  });
});

describe("05 class: attachment composition", () => {
  it("mismatch: a change to the target's class removes the source's tokens", () => {
    const props = reactive({
      slot: { class: "source" },
      own: { class: "target" },
    });
    const el = only(mount(Attached, props));
    expect(el.className).toBe("source target");
    props.own.class = "changed";
    flush();
    expect(el.className).toBe("changed");
  });
});
