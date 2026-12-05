/**
 * Experiment 5: class and style in every form Vue accepts, from both sides.
 */
import { describe, expect, it } from "vitest";
import { defineComponent, h } from "vue";

import { Slot } from "../compose-vnode.js";
import { mount, only } from "./fixture.js";

function compose(
  source: Record<string, unknown>,
  target: Record<string, unknown>,
) {
  return only(
    mount(
      defineComponent({
        render: () => h(Slot, source, () => h("div", target)),
      }),
    ),
  ) as HTMLElement;
}

describe("05 class and style", () => {
  it.each([
    ["strings", "s1 s2", "t1"],
    ["arrays", ["s1", ["s2"]], ["t1"]],
    ["objects", { s1: true, s2: true, off: false }, { t1: true }],
    ["mixed", ["s1", { s2: true }], "t1"],
  ])("concatenates %s source-first", (_name, source, target) => {
    expect(compose({ class: source }, { class: target }).className).toBe(
      "s1 s2 t1",
    );
  });

  it("applies a source-only or target-only class", () => {
    expect(compose({ class: ["s"] }, {}).className).toBe("s");
    expect(compose({}, { class: { t: true } }).className).toBe("t");
  });

  it("merges an object source with a string target, target winning", () => {
    const el = compose(
      { style: { color: "red", paddingTop: "1px" } },
      { style: "color: blue; margin-top: 2px" },
    );
    expect(el.style.color).toBe("blue");
    expect(el.style.paddingTop).toBe("1px");
    expect(el.style.marginTop).toBe("2px");
  });

  it("treats camelCase and kebab-case as the same property, target winning", () => {
    const el = compose(
      { style: "font-size: 10px" },
      { style: { fontSize: "20px" } },
    );
    expect(el.style.fontSize).toBe("20px");
    const reversed = compose(
      { style: { fontSize: "10px" } },
      { style: "font-size: 20px" },
    );
    expect(reversed.style.fontSize).toBe("20px");
  });

  it("merges array styles and custom properties", () => {
    const el = compose(
      { style: [{ "--gap": "1px" }, "color: red"] },
      { style: [{ "--gap": "2px" }] },
    );
    expect(el.style.getPropertyValue("--gap")).toBe("2px");
    expect(el.style.color).toBe("red");
  });
});
