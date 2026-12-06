/**
 * Custom policies and option handling.
 */
import { describe, expect, it, vi } from "vitest";

import { composeProps } from "./index.js";
import { mount, only } from "./test/fixture.js";

describe("Solid custom policies", () => {
  it("passes Solid's raw class values to a custom mergeClass", () => {
    const mergeClass = vi.fn(() => "merged");
    const composed = composeProps(
      { class: ["a", { b: true }] },
      { class: { c: true } },
      { mergeClass },
    );
    expect(composed["class"]).toBe("merged");
    expect(mergeClass).toHaveBeenCalledWith(["a", { b: true }], { c: true });
  });

  it("passes raw style values to a custom mergeStyle", () => {
    const mergeStyle = vi.fn(() => ({ color: "green" }));
    const composed = composeProps(
      { style: "color: red" },
      { style: { color: "blue" } },
      { mergeStyle },
    );
    expect(composed["style"]).toEqual({ color: "green" });
    expect(mergeStyle).toHaveBeenCalledWith("color: red", { color: "blue" });
  });

  it("gives a custom mergeEvent one function per side, bound pairs included", () => {
    const order: unknown[] = [];
    const sourceFirst =
      (
        source: (...args: never[]) => unknown,
        target: (...args: never[]) => unknown,
      ) =>
      (...args: never[]) => {
        source(...args);
        target(...args);
      };
    const el = only(
      mount(() => {
        const composed = composeProps(
          { onClick: () => order.push("source") },
          { onClick: [(data: string) => order.push(data), "target"] },
          { mergeEvent: sourceFirst },
        );
        return <button {...composed} />;
      }),
    );
    el.click();
    expect(order).toEqual(["source", "target"]);
  });

  it("composes the same pair separately under each event policy", () => {
    const source = vi.fn();
    const target = (event: Event) => event.preventDefault();
    const chain = composeProps({ onClick: source }, { onClick: target });
    const skip = composeProps(
      { onClick: source },
      { onClick: target },
      { eventPolicy: "skip-source-on-default-prevented" },
    );
    expect(chain["onClick"]).not.toBe(skip["onClick"]);
    const event = new Event("click", { cancelable: true });
    (skip["onClick"] as (event: Event) => void)(event);
    expect(source).not.toHaveBeenCalled();
    (chain["onClick"] as (event: Event) => void)(
      new Event("click", { cancelable: true }),
    );
    expect(source).toHaveBeenCalledOnce();
  });

  it("ignores unknown option keys", () => {
    const composed = composeProps(
      { onClick: () => "s", title: "s" },
      { title: "t" },
      {
        isEventHandler: () => false,
      } as never,
    );
    expect(composed["title"]).toBe("t");
    expect(typeof composed["onClick"]).toBe("function");
  });

  it("returns the same composed handler and ref for the same inputs", () => {
    const source = { onClick: () => undefined, ref: () => undefined };
    const target = { onClick: () => undefined, ref: () => undefined };
    const first = composeProps(source, target);
    const second = composeProps(source, target);
    expect(first["onClick"]).toBe(second["onClick"]);
    expect(first["ref"]).toBe(second["ref"]);
  });
});
