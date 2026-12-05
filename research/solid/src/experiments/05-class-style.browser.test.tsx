/**
 * Experiment 5: class and style in each Solid form on both sides.
 */
import { createSignal } from "solid-js";
import { describe, expect, it } from "vitest";

import { composeProps } from "../compose-props.js";
import { flush, mount, only } from "./fixture.js";
import { AsChild } from "./wrappers.js";

import type { Props } from "./wrappers.js";

function composed(slot: Props, target: Props) {
  return only(
    mount(() => (
      <AsChild slot={slot}>
        {(props) => <a {...composeProps(props, target)} />}
      </AsChild>
    )),
  );
}

describe("05 class", () => {
  it.each([
    ["strings", "s1 s2", "t1", "s1 s2 t1"],
    ["an object and a string", { s1: true, off: false }, "t1", "s1 t1"],
    ["a string and an array", "s1", ["t1", { t2: true }], "s1 t1 t2"],
    ["nested arrays", [["s1"], { s2: true }], [{ t1: true }], "s1 s2 t1"],
  ])("concatenates %s source-first", (_name, source, target, expected) => {
    expect(composed({ class: source }, { class: target }).className).toBe(
      expected,
    );
  });

  it("lets a target toggle switch off a source token", () => {
    expect(
      composed({ class: "s1 active" }, { class: { active: false, t1: true } })
        .className,
    ).toBe("s1 t1");
  });

  it("keeps source-first order when a toggle changes", () => {
    const [on, setOn] = createSignal(false);
    const el = composed(
      {
        get class() {
          return { first: true, flag: on() };
        },
      },
      { class: "t1" },
    );
    expect(el.className).toBe("first t1");
    setOn(true);
    flush();
    expect(el.className).toBe("first flag t1");
  });
});

describe("05 style", () => {
  it("merges objects with the target winning", () => {
    const el = composed(
      { style: { color: "blue", padding: "4px" } },
      { style: { color: "red" } },
    );
    expect(el.style.color).toBe("red");
    expect(el.style.padding).toBe("4px");
  });

  it("merges a string with an object, target winning", () => {
    const el = composed(
      { style: "color: blue; margin: 2px" },
      { style: { color: "red" } },
    );
    expect(el.style.color).toBe("red");
    expect(el.style.margin).toBe("2px");
  });

  it("treats camelCase and kebab-case keys as one property", () => {
    const el = composed(
      { style: { backgroundColor: "blue" } },
      { style: { "background-color": "red" } },
    );
    expect(el.style.backgroundColor).toBe("red");
  });

  it("keeps custom properties and values with semicolons in parentheses", () => {
    const el = composed(
      { style: "--gap: 4px; background: url('a;b.png')" },
      { style: { color: "red" } },
    );
    expect(el.style.getPropertyValue("--gap").trim()).toBe("4px");
    expect(el.style.backgroundImage).toContain("a;b.png");
  });

  it("platform: a camelCase key in a plain Solid style object is ignored", () => {
    const el = only(
      mount(() => <a style={{ backgroundColor: "red" } as never} />),
    );
    expect(el.style.backgroundColor).toBe("");
  });
});
