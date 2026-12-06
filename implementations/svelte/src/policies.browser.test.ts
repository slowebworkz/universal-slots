/**
 * Custom policies and option handling.
 */
import { describe, expect, it, vi } from "vitest";

import {
  composeProps,
  isSvelteHandlerKey,
  mergeSvelteClass,
  mergeSvelteStyle,
} from "./index.js";
import { composed } from "./test/fixture.js";

describe("Svelte custom policies", () => {
  it("passes Svelte's raw class values to a custom mergeClass", () => {
    const mergeClass = vi.fn(() => "merged");
    const result = composeProps(
      { class: ["a", { b: true }] },
      { class: { c: true } },
      { mergeClass },
    );
    expect(result["class"]).toBe("merged");
    expect(mergeClass).toHaveBeenCalledWith(["a", { b: true }], { c: true });
  });

  it("passes raw style values to a custom mergeStyle", () => {
    const mergeStyle = vi.fn(() => "color: green");
    const result = composeProps(
      { style: "color: red" },
      { style: { color: "blue" } },
      { mergeStyle },
    );
    expect(result["style"]).toBe("color: green");
    expect(mergeStyle).toHaveBeenCalledWith("color: red", { color: "blue" });
  });

  it("gives a custom mergeEvent each side's handler", () => {
    const order: string[] = [];
    const sourceFirst =
      (
        source: (...args: never[]) => unknown,
        target: (...args: never[]) => unknown,
      ) =>
      (...args: never[]) => {
        source(...args);
        target(...args);
      };
    composed(
      { onclick: () => order.push("source") },
      { onclick: () => order.push("target") },
      { mergeEvent: sourceFirst },
    ).click();
    expect(order).toEqual(["source", "target"]);
  });

  it("ignores unknown option keys", () => {
    const result = composeProps(
      { onclick: () => "s", title: "s" },
      { title: "t" },
      { isEventHandler: () => false } as never,
    );
    expect(result["title"]).toBe("t");
    expect(typeof result["onclick"]).toBe("function");
  });

  it("does not mutate either side", () => {
    const key = Symbol("@attach");
    const source = { class: "a", onclick: () => undefined, [key]: () => 1 };
    const target = { class: "b", title: "t" };
    const before = [{ ...source }, { ...target }];
    composeProps(source, target);
    expect([source, target]).toEqual(before);
    expect(Object.getOwnPropertySymbols(target)).toEqual([]);
  });
});

describe("Svelte helpers", () => {
  it("classifies on + lowercase letter as a handler key", () => {
    expect(isSvelteHandlerKey("onclick")).toBe(true);
    expect(isSvelteHandlerKey("onclickcapture")).toBe(true);
    expect(isSvelteHandlerKey("onClick")).toBe(false);
    expect(isSvelteHandlerKey("on")).toBe(false);
    expect(isSvelteHandlerKey("one")).toBe(true);
  });

  it("merges classes to one string or undefined", () => {
    expect(mergeSvelteClass(["a", { b: false }], "c")).toBe("a c");
    expect(mergeSvelteClass({ a: false }, "")).toBeUndefined();
  });

  it("merges styles to one string or undefined", () => {
    expect(mergeSvelteStyle({ marginTop: "1px" }, "color: red")).toBe(
      "margin-top: 1px; color: red",
    );
    expect(mergeSvelteStyle(undefined, { color: null })).toBeUndefined();
  });
});
