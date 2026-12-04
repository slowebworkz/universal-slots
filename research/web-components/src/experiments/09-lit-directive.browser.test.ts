/**
 * Experiment 9: reuse of the DOM primitive by a Lit integration, as a
 * lit-html element directive. Answers whether native Web Components and Lit
 * can share one DOM-level foundation.
 */
import { html, nothing, render } from "lit-html";
import { describe, expect, test } from "vitest";

import { compose } from "../lit-compose-directive.js";
import { flushMicrotasks, mount } from "./fixture.js";

describe("lit-html directive over the DOM primitive", () => {
  test("composes alongside Lit's own bindings on the same element", () => {
    const root = mount();
    const calls: string[] = [];
    render(
      html`<button
        class=${"own"}
        title=${"lit"}
        @click=${() => calls.push("lit")}
        ${compose({
          class: "src",
          attrs: { title: "src", "aria-label": "Label" },
          on: { click: () => calls.push("source") },
        })}
      ></button>`,
      root,
    );
    const el = root.querySelector("button")!;
    expect(el.getAttribute("class")).toBe("src own");
    expect(el.getAttribute("title")).toBe("lit");
    expect(el.getAttribute("aria-label")).toBe("Label");
    el.click();
    expect(calls).toEqual(["lit", "source"]);
  });

  test("re-renders update the composition and converge to stable markup", () => {
    const root = mount();
    const draw = (label: string) =>
      render(
        html`<a
          href="/p"
          ${compose({ class: "btn", attrs: { "aria-label": label } })}
        ></a>`,
        root,
      );
    draw("one");
    const el = root.querySelector("a")!;
    draw("two");
    const afterChange = el.outerHTML;
    draw("two");
    draw("two");
    expect(el.getAttribute("aria-label")).toBe("two");
    expect(el.outerHTML).toBe(afterChange);
    expect(root.querySelector("a")).toBe(el);
  });

  // Host state has no explicit undefined: an owner withdrawing its own value
  // leaves the attribute absent, so the contribution applies. Only removing a
  // value the adapter contributed counts as the owner claiming absence (06).
  test("a Lit binding that switches to nothing withdraws the owner's value; the contribution applies", async () => {
    const root = mount();
    const draw = (title: string | typeof nothing) =>
      render(
        html`<a title=${title} ${compose({ attrs: { title: "src" } })}></a>`,
        root,
      );
    draw("lit");
    const el = root.querySelector("a")!;
    expect(el.getAttribute("title")).toBe("lit");
    draw(nothing);
    await flushMicrotasks();
    draw(nothing);
    expect(el.getAttribute("title")).toBe("src");
    draw("lit again");
    expect(el.getAttribute("title")).toBe("lit again");
  });

  test("a template swap composes the new element and disposes the old one", () => {
    const root = mount();
    const layer = { class: "src", attrs: { "data-src": "" } };
    const draw = (kind: "a" | "button") =>
      render(
        kind === "a"
          ? html`<a ${compose(layer)}></a>`
          : html`<button ${compose(layer)}></button>`,
        root,
      );
    draw("a");
    const before = root.querySelector("a")!;
    draw("button");
    const after = root.querySelector("button")!;
    expect(after.getAttribute("class")).toBe("src");
    expect(after.hasAttribute("data-src")).toBe(true);
    // The removed element no longer carries the adapter's contributions.
    expect(before.hasAttribute("class")).toBe(false);
    expect(before.hasAttribute("data-src")).toBe(false);
  });

  test("disconnecting the render root disposes; reconnecting reapplies", () => {
    const root = mount();
    let calls = 0;
    const part = render(
      html`<button
        class="own"
        ${compose({ class: "src", on: { click: () => (calls += 1) } })}
      ></button>`,
      root,
    );
    const el = root.querySelector("button")!;
    part.setConnected(false);
    el.click();
    expect(el.getAttribute("class")).toBe("own");
    expect(calls).toBe(0);
    part.setConnected(true);
    el.click();
    expect(el.getAttribute("class")).toBe("src own");
    expect(calls).toBe(1);
  });

  test("two directives on one element nest in template order: the later one is inner", () => {
    const root = mount();
    const calls: string[] = [];
    render(
      html`<a
        ${compose({ attrs: { title: "first" }, class: "first", on: { click: () => calls.push("first") } })}
        ${compose({ attrs: { title: "second" }, class: "second", on: { click: () => calls.push("second") } })}
      ></a>`,
      root,
    );
    const el = root.querySelector("a")!;
    el.click();
    expect(el.getAttribute("title")).toBe("second");
    expect(el.getAttribute("class")).toBe("first second");
    expect(calls).toEqual(["second", "first"]);
  });

  test("an owner element orders directive layers by ancestry instead", () => {
    const root = mount(`<section></section>`);
    const outer = root;
    const inner = root.querySelector("section")!;
    render(
      html`<a
        ${compose({ owner: inner, attrs: { title: "inner" } })}
        ${compose({ owner: outer, attrs: { title: "outer" } })}
      ></a>`,
      inner,
    );
    expect(inner.querySelector("a")!.getAttribute("title")).toBe("inner");
  });

  test("using compose() outside an element position is rejected", () => {
    const root = mount();
    expect(() =>
      render(html`<a title=${compose({ class: "x" })}></a>`, root),
    ).toThrow(TypeError);
  });
});
