/**
 * Promoted from the feasibility experiments (research/web-components).
 * Nested and repeated composition: determinism and idempotency.
 */
import { describe, expect, test } from "vitest";

import { composeElement } from "./index.js";
import type { DomCompositionLayer } from "./index.js";
import { mount } from "./test/fixture.js";

function snapshot(el: Element): string {
  return el.outerHTML;
}

function nestedOwners() {
  // <x-outer><x-inner><a class="target" title="t"></a></x-inner></x-outer>
  const root = mount(
    `<x-outer-owner><x-inner-owner><a class="target"></a></x-inner-owner></x-outer-owner>`,
  );
  const outer = root.querySelector("x-outer-owner")!;
  const inner = root.querySelector("x-inner-owner")!;
  const target = root.querySelector("a")!;
  return { outer, inner, target };
}

function layers(outer: Element, inner: Element, calls: string[]) {
  const outerLayer: DomCompositionLayer = {
    owner: outer,
    attrs: { title: "outer", "data-outer": "" },
    class: "outer",
    style: { color: "blue", padding: "1px" },
    on: { click: () => calls.push("outer") },
  };
  const innerLayer: DomCompositionLayer = {
    owner: inner,
    attrs: { title: "inner" },
    class: "inner",
    style: { color: "green" },
    on: { click: () => calls.push("inner") },
  };
  return { outerLayer, innerLayer };
}

describe("nested composition", () => {
  test.each([
    ["outer registered first", false],
    ["inner registered first", true],
  ])(
    "owner ancestry orders layers deterministically (%s)",
    (_n, innerFirst) => {
      const { outer, inner, target } = nestedOwners();
      const calls: string[] = [];
      target.addEventListener("click", () => calls.push("target"));
      const { outerLayer, innerLayer } = layers(outer, inner, calls);
      for (const layer of innerFirst
        ? [innerLayer, outerLayer]
        : [outerLayer, innerLayer]) {
        composeElement(target, layer);
      }

      expect(target.getAttribute("title")).toBe("inner");
      expect(target.getAttribute("class")).toBe("outer inner target");
      expect(target.style.color).toBe("green");
      expect(target.style.padding).toBe("1px");
      target.click();
      expect(calls).toEqual(["target", "inner", "outer"]);
    },
  );

  test("limitation: without owners, registration order decides nesting", () => {
    const a = mount(`<a></a>`).firstElementChild!;
    const b = mount(`<a></a>`).firstElementChild!;
    const x = { attrs: { title: "x" } };
    const y = { attrs: { title: "y" } };
    composeElement(a, x);
    composeElement(a, y);
    composeElement(b, { ...y });
    composeElement(b, { ...x });
    expect([a.getAttribute("title"), b.getAttribute("title")]).toEqual([
      "y",
      "x",
    ]);
  });

  test("disposing the inner layer reveals the outer layer's contributions", () => {
    const { outer, inner, target } = nestedOwners();
    const { outerLayer, innerLayer } = layers(outer, inner, []);
    composeElement(target, outerLayer);
    const innerHandle = composeElement(target, innerLayer);
    innerHandle.dispose();
    expect(target.getAttribute("title")).toBe("outer");
    expect(target.getAttribute("class")).toBe("outer target");
    expect(target.style.color).toBe("blue");
  });

  test("disposing every layer restores the original markup", () => {
    const { outer, inner, target } = nestedOwners();
    const before = snapshot(target);
    const { outerLayer, innerLayer } = layers(outer, inner, []);
    const h1 = composeElement(target, outerLayer);
    const h2 = composeElement(target, innerLayer);
    h2.dispose();
    h1.dispose();
    expect(snapshot(target)).toBe(before);
  });
});

describe("repeated composition", () => {
  test("composing the same layer object twice returns the same handle", () => {
    const el = mount(`<button></button>`).firstElementChild as HTMLElement;
    let calls = 0;
    const layer = { class: "src", on: { click: () => (calls += 1) } };
    const h1 = composeElement(el, layer);
    const h2 = composeElement(el, layer);
    el.click();
    expect(h2).toBe(h1);
    expect(calls).toBe(1);
    expect(el.getAttribute("class")).toBe("src");
  });

  test("updating with equal contributions converges to identical markup", () => {
    const el = mount(`<button class="t"></button>`)
      .firstElementChild as HTMLElement;
    const make = () => ({
      class: "src",
      attrs: { "aria-pressed": true },
      style: { color: "red" },
    });
    const handle = composeElement(el, make());
    const first = snapshot(el);
    handle.update(make());
    handle.update(make());
    expect(snapshot(el)).toBe(first);
  });
});
