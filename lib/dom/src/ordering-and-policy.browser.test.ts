/**
 * Behavior added beyond the feasibility prototype: explicit `order` for
 * owner-less layers, per-layer event policy, and atomic failure handling.
 */
import { describe, expect, test } from "vitest";

import { composeElement } from "./index.js";
import { mount } from "./test/fixture.js";

function anchor(): HTMLAnchorElement {
  return mount(`<a class="target"></a>`).firstElementChild as HTMLAnchorElement;
}

describe("explicit order", () => {
  test.each([
    ["outer registered first", false],
    ["inner registered first", true],
  ])(
    "lower order is outer regardless of registration (%s)",
    (_n, innerFirst) => {
      const el = anchor();
      const calls: string[] = [];
      el.addEventListener("click", () => calls.push("target"));
      const outer = {
        order: 0,
        attrs: { title: "outer" },
        class: "outer",
        on: { click: () => calls.push("outer") },
      };
      const inner = {
        order: 1,
        attrs: { title: "inner" },
        class: "inner",
        on: { click: () => calls.push("inner") },
      };
      for (const layer of innerFirst ? [inner, outer] : [outer, inner]) {
        composeElement(el, layer);
      }
      expect(el.getAttribute("title")).toBe("inner");
      expect(el.getAttribute("class")).toBe("outer inner target");
      el.click();
      expect(calls).toEqual(["target", "inner", "outer"]);
    },
  );

  test("related owners take precedence over order", () => {
    const root = mount(`<section><a></a></section>`);
    const outerOwner = root;
    const innerOwner = root.querySelector("section")!;
    const el = root.querySelector("a")!;
    composeElement(el, {
      owner: innerOwner,
      order: 0,
      attrs: { title: "inner" },
    });
    composeElement(el, {
      owner: outerOwner,
      order: 9,
      attrs: { title: "outer" },
    });
    expect(el.getAttribute("title")).toBe("inner");
  });

  test("equal order falls back to registration order", () => {
    const el = anchor();
    composeElement(el, { order: 1, attrs: { title: "first" } });
    composeElement(el, { order: 1, attrs: { title: "second" } });
    expect(el.getAttribute("title")).toBe("second");
  });
});

describe("per-layer event policy", () => {
  test("each layer keeps its own policy", () => {
    const el = anchor();
    const calls: string[] = [];
    el.addEventListener("click", (event) => {
      event.preventDefault();
      calls.push("target");
    });
    composeElement(el, { on: { click: () => calls.push("chain") } });
    composeElement(
      el,
      { on: { click: () => calls.push("skip") } },
      { eventPolicy: "skip-source-on-default-prevented" },
    );
    el.click();
    expect(calls).toEqual(["target", "chain"]);
  });
});

describe("failure handling", () => {
  test("an invalid layer throws and leaves no partial effects", () => {
    const el = anchor();
    const before = el.outerHTML;
    expect(() =>
      composeElement(el, {
        attrs: { title: "partial", "data-bad": {} as unknown as string },
      }),
    ).toThrow(TypeError);
    expect(el.outerHTML).toBe(before);
  });

  test("a failed update keeps the previous contributions", () => {
    const el = anchor();
    const handle = composeElement(el, { attrs: { title: "kept" } });
    expect(() =>
      handle.update({
        attrs: { title: "new", "data-bad": [] as unknown as string },
      }),
    ).toThrow(TypeError);
    expect(el.getAttribute("title")).toBe("kept");
    expect(el.hasAttribute("data-bad")).toBe(false);
  });

  test("a non-function listener is rejected", () => {
    const el = anchor();
    expect(() =>
      composeElement(el, { on: { click: "nope" as unknown as EventListener } }),
    ).toThrow(TypeError);
  });

  test("update after dispose throws; dispose is idempotent", () => {
    const el = anchor();
    const handle = composeElement(el, { attrs: { title: "t" } });
    handle.dispose();
    handle.dispose();
    expect(() => handle.update({})).toThrow(/disposed/);
  });
});
