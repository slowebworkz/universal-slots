/**
 * Web Components conformance, mapped case by case to the shared suite in
 * lib/conformance (same IDs). The shared suite is built around a JSX-style
 * `Slot` element, children and refs, so it cannot drive this adapter
 * directly; each case is restated here against the DOM primitive.
 *
 * Cases marked "declared:" pin a capability this adapter declares limited or
 * unsupported under the contract's "Adapter capabilities" section.
 */
import { describe, expect, it } from "vitest";

import { composeElement, composeSlottedChild } from "./index.js";
import { flushMicrotasks, mount } from "./test/fixture.js";

const target = (html: string) => mount(html).firstElementChild as HTMLElement;

describe("prop precedence", () => {
  it("P-01 forwards a contributed attribute absent from the target", () => {
    const el = target(`<button></button>`);
    composeElement(el, { attrs: { title: "from-source" } });
    expect(el.getAttribute("title")).toBe("from-source");
  });

  it("P-02 lets the target win a conflicting attribute", () => {
    const el = target(`<button title="from-target"></button>`);
    composeElement(el, { attrs: { title: "from-source" } });
    expect(el.getAttribute("title")).toBe("from-target");
  });

  it("P-03 preserves an explicit target false value", () => {
    const el = target(`<button aria-pressed="false"></button>`);
    composeElement(el, { attrs: { "aria-pressed": true } });
    expect(el.getAttribute("aria-pressed")).toBe("false");
  });

  it("declared: P-04a a target's explicit undefined has no host form; removing a contributed value is its equivalent", async () => {
    const el = target(`<button></button>`);
    const handle = composeElement(el, { attrs: { title: "from-source" } });
    el.removeAttribute("title");
    await flushMicrotasks();
    handle.update({ attrs: { title: "from-source" } });
    expect(el.hasAttribute("title")).toBe(false);
  });

  it("P-05 preserves the target's own children", () => {
    const el = target(`<button><span>label</span></button>`);
    const child = el.firstElementChild;
    composeElement(el, { attrs: { title: "t" }, class: "c" });
    expect(el.firstElementChild).toBe(child);
    expect(el.textContent).toBe("label");
  });

  it("composes custom-element targets without replacing them", () => {
    const el = target(`<x-unknown-target></x-unknown-target>`);
    const handle = composeElement(el, { attrs: { role: "button" } });
    expect(handle.target).toBe(el);
    expect(el.getAttribute("role")).toBe("button");
  });

  it("declared: property target-wins detects only own instance properties", () => {
    const el = target(`<input>`) as HTMLInputElement;
    el.value = "";
    composeElement(el, { props: { value: "from-source" } });
    expect(el.value).toBe("from-source");
  });
});

describe("event handlers", () => {
  it("E-01 invokes the target handler before the source handler", () => {
    const el = target(`<button></button>`);
    const calls: string[] = [];
    el.addEventListener("click", () => calls.push("target"));
    composeElement(el, { on: { click: () => calls.push("source") } });
    el.click();
    expect(calls).toEqual(["target", "source"]);
  });

  it("E-02 runs the source handler after a target preventDefault", () => {
    const el = target(`<button></button>`);
    const calls: string[] = [];
    el.addEventListener("click", (event) => {
      event.preventDefault();
      calls.push("target");
    });
    composeElement(el, { on: { click: () => calls.push("source") } });
    el.click();
    expect(calls).toEqual(["target", "source"]);
  });

  it("E-03 forwards a source handler when the target has none", () => {
    const el = target(`<button></button>`);
    let calls = 0;
    composeElement(el, { on: { click: () => (calls += 1) } });
    el.click();
    expect(calls).toBe(1);
  });

  it("E-03b keeps the target handler when the source has none", () => {
    const el = target(`<button></button>`);
    let calls = 0;
    el.addEventListener("click", () => (calls += 1));
    composeElement(el, { attrs: { title: "t" } });
    el.click();
    expect(calls).toBe(1);
  });

  it("declared: E-03c a target cannot block a source handler with undefined; DOM listeners have no explicit absence", () => {
    const el = target(`<button></button>`);
    el.onclick = null;
    let calls = 0;
    composeElement(el, { on: { click: () => (calls += 1) } });
    el.click();
    expect(calls).toBe(1);
  });

  it("E-04 treats function-valued props as ordinary properties", () => {
    const el = target(`<div></div>`) as HTMLElement & { format?: unknown };
    const format = () => "x";
    composeElement(el, { props: { format } });
    expect(el.format).toBe(format);
  });

  it("E-05 composes custom event types", () => {
    const el = target(`<div></div>`);
    const calls: string[] = [];
    el.addEventListener("press", () => calls.push("target"));
    composeElement(el, { on: { press: () => calls.push("source") } });
    el.dispatchEvent(new CustomEvent("press"));
    expect(calls).toEqual(["target", "source"]);
  });

  it("declared: a custom mergeEvent is unsupported; only the built-in policies exist", () => {
    const el = target(`<button></button>`);
    const calls: string[] = [];
    el.addEventListener("click", (event) => {
      event.preventDefault();
      calls.push("target");
    });
    composeElement(
      el,
      { on: { click: () => calls.push("source") } },
      { eventPolicy: "skip-source-on-default-prevented" },
    );
    el.click();
    expect(calls).toEqual(["target"]);
  });

  it("declared: stopPropagation in the target does not suppress source listeners; stopImmediatePropagation does", () => {
    const el = target(`<button></button>`);
    const calls: string[] = [];
    el.addEventListener("click", (event) => {
      event.stopPropagation();
      calls.push("target");
    });
    composeElement(el, { on: { click: () => calls.push("source") } });
    el.click();
    expect(calls).toEqual(["target", "source"]);

    const other = target(`<button></button>`);
    const otherCalls: string[] = [];
    other.addEventListener("click", (event) => {
      event.stopImmediatePropagation();
      otherCalls.push("target");
    });
    composeElement(other, { on: { click: () => otherCalls.push("source") } });
    other.click();
    expect(otherCalls).toEqual(["target"]);
  });

  it("consumes composition options instead of forwarding them to the target", () => {
    const el = target(`<button></button>`);
    composeElement(
      el,
      { attrs: { title: "t" }, order: 1 },
      { eventPolicy: "chain" },
    );
    expect(el.getAttributeNames().sort()).toEqual(["title"]);
  });
});

describe("class", () => {
  it("C-01 concatenates the source class before the target class", () => {
    const el = target(`<button class="target"></button>`);
    composeElement(el, { class: "source" });
    expect(el.getAttribute("class")).toBe("source target");
  });

  it("C-02 preserves a single non-empty class value", () => {
    const a = target(`<button class="target"></button>`);
    const b = target(`<button></button>`);
    composeElement(a, { class: "  " });
    composeElement(b, { class: "source" });
    expect(a.getAttribute("class")).toBe("target");
    expect(b.getAttribute("class")).toBe("source");
  });
});

describe("style", () => {
  it("S-01 merges distinct style properties", () => {
    const el = target(`<button style="margin: 2px"></button>`);
    composeElement(el, { style: { padding: "4px" } });
    expect(el.style.margin).toBe("2px");
    expect(el.style.padding).toBe("4px");
  });

  it("S-02 gives the target's inline style precedence on conflicts", () => {
    const el = target(`<button style="color: red"></button>`);
    composeElement(el, { style: { color: "blue" } });
    expect(el.style.color).toBe("red");
  });

  it("S-03 does not mutate the contributed style object", () => {
    const el = target(`<button style="color: red"></button>`);
    const style = Object.freeze({ color: "blue", padding: "1px" });
    composeElement(el, { style });
    expect(style).toEqual({ color: "blue", padding: "1px" });
  });
});

describe("references", () => {
  it("declared: R-01…R-09 the reference is the target element itself; there is no ref object to compose", () => {
    const el = target(`<button></button>`);
    const handle = composeElement(el, { attrs: { title: "t" } });
    expect(handle.target).toBe(el);
  });
});

describe("target validation", () => {
  it("V-01 an empty slot is pending, not an error (content may arrive later)", () => {
    const host = target(`<div></div>`);
    const errors: unknown[] = [];
    const composition = composeSlottedChild(
      host,
      { class: "c" },
      { onInvalidTarget: (error) => errors.push(error) },
    );
    expect(composition.target).toBeUndefined();
    expect(errors).toEqual([]);
  });

  it("V-02 reports multiple projected elements", () => {
    const host = target(`<div><a></a><b></b></div>`);
    const errors: unknown[] = [];
    composeSlottedChild(
      host,
      { class: "c" },
      { onInvalidTarget: (error) => errors.push(error) },
    );
    expect(errors).toEqual([expect.any(TypeError)]);
  });

  it("V-04 rejects fragment targets", () => {
    expect(() =>
      composeElement(document.createDocumentFragment(), { class: "c" }),
    ).toThrow(TypeError);
  });

  it("V-05 composes a valid single element", () => {
    const host = target(`<div><a></a></div>`);
    const composition = composeSlottedChild(host, { class: "c" });
    expect(composition.target).toBe(host.querySelector("a"));
  });
});

describe("nested composition", () => {
  function nested() {
    const root = mount(
      `<div id="outer"><div id="inner"><button class="target" style="margin: 1px"></button></div></div>`,
    );
    const calls: string[] = [];
    const el = root.querySelector("button")!;
    el.addEventListener("click", () => calls.push("target"));
    composeSlottedChild(root.querySelector("#outer")!, {
      attrs: { title: "outer", "data-outer": "" },
      class: "outer",
      style: { color: "blue", padding: "2px", margin: "9px" },
      on: { click: () => calls.push("outer") },
    });
    composeSlottedChild(root.querySelector("#inner")!, {
      attrs: { title: "inner" },
      class: "inner",
      style: { color: "green" },
      on: { click: () => calls.push("inner") },
    });
    return { el, calls };
  }

  it("N-01 applies attributes from outer to inner with the target winning", () => {
    const { el } = nested();
    expect(el.getAttribute("title")).toBe("inner");
    expect(el.hasAttribute("data-outer")).toBe(true);
  });

  it("N-02 runs handlers from the target outward", () => {
    const { el, calls } = nested();
    el.click();
    expect(calls).toEqual(["target", "inner", "outer"]);
  });

  it("N-03 concatenates classes from outer to target", () => {
    const { el } = nested();
    expect(el.getAttribute("class")).toBe("outer inner target");
  });

  it("N-04 merges styles from outer to target", () => {
    const { el } = nested();
    expect(el.style.color).toBe("green");
    expect(el.style.padding).toBe("2px");
    expect(el.style.margin).toBe("1px");
  });
});
