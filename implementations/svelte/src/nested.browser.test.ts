/**
 * Two nested compositions; each layer updates on its own.
 */
import { describe, expect, it } from "vitest";

import Nested from "./test/components/Nested.svelte";
import { flush, mount, only } from "./test/fixture.js";
import { reactive } from "./test/state.svelte.js";

function setup(order: string[]) {
  const props = reactive({
    outer: {
      class: "outer",
      title: "outer",
      "data-outer": "1",
      onclick: () => order.push("outer"),
    },
    inner: {
      class: "inner",
      title: "inner",
      onclick: () => order.push("inner"),
    },
    own: { class: "own", onclick: () => order.push("own") },
  });
  const container = mount(Nested, props);
  return { props, container, el: only(container) };
}

describe("Svelte nested composition", () => {
  it("composes the inner layer as the outer layer's target", () => {
    const order: string[] = [];
    const { el } = setup(order);
    expect(el.className).toBe("outer inner own");
    expect(el.title).toBe("inner");
    expect(el.dataset["outer"]).toBe("1");
    el.click();
    expect(order).toEqual(["own", "inner", "outer"]);
  });

  it("updates each layer on its own, in place", () => {
    const { props, container, el } = setup([]);
    props.outer.class = "outer2";
    flush();
    expect(el.className).toBe("outer2 inner own");
    props.inner.title = "inner2";
    flush();
    expect(el.title).toBe("inner2");
    expect(only(container)).toBe(el);
  });

  it("produces the same result when rendered twice with the same contributions", () => {
    const a = setup([]).el;
    const b = setup([]).el;
    expect(b.outerHTML).toBe(a.outerHTML);
  });
});
