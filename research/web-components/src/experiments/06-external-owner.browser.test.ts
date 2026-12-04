/**
 * Experiment 6: class and style contributions while an independent owner
 * (plain DOM code, then lit-html) updates the same element.
 */
import { html, render } from "lit-html";
import { classMap } from "lit-html/directives/class-map.js";
import { describe, expect, test } from "vitest";

import { composeElement } from "../compose-element.js";
import { flushMicrotasks, mount } from "./fixture.js";

describe("plain DOM owner", () => {
  test("class tokens concatenate source-first and survive owner rewrites", async () => {
    const el = mount(`<div class="target"></div>`).firstElementChild!;
    const handle = composeElement(el, { class: "src extra" });
    expect(el.getAttribute("class")).toBe("src extra target");

    el.setAttribute("class", "rewritten");
    await flushMicrotasks();
    expect(el.getAttribute("class")).toBe("src extra rewritten");

    el.classList.add("owner-token");
    handle.dispose();
    expect(el.getAttribute("class")).toBe("rewritten owner-token");
  });

  test("a class token the target already has is not owned or removed by the adapter", () => {
    const el = mount(`<div class="shared"></div>`).firstElementChild!;
    const handle = composeElement(el, { class: "shared src" });
    expect(el.getAttribute("class")).toBe("src shared");
    handle.dispose();
    expect(el.getAttribute("class")).toBe("shared");
  });

  test("target inline style wins; owner writes after composition claim the property", async () => {
    const el = mount(`<div style="color: red"></div>`)
      .firstElementChild as HTMLElement;
    const handle = composeElement(el, {
      style: { color: "blue", marginTop: "4px", "--gap": "2px" },
    });
    expect(el.style.color).toBe("red");
    expect(el.style.marginTop).toBe("4px");
    expect(el.style.getPropertyValue("--gap")).toBe("2px");

    el.style.marginTop = "8px";
    await flushMicrotasks();
    handle.update({ style: { marginTop: "4px" } });
    expect(el.style.marginTop).toBe("8px");

    handle.dispose();
    expect(el.style.marginTop).toBe("8px");
    expect(el.style.color).toBe("red");
    expect(el.style.getPropertyValue("--gap")).toBe("");
  });

  test("an owner removing a contributed attribute claims it as absent", async () => {
    const el = mount(`<div></div>`).firstElementChild!;
    const handle = composeElement(el, { attrs: { title: "src" } });
    el.removeAttribute("title");
    await flushMicrotasks();
    handle.update({ attrs: { title: "src again" } });
    expect(el.hasAttribute("title")).toBe(false);
  });
});

describe("lit-html owner", () => {
  const view = (cls: string, title: string, onClick: () => void) =>
    html`<button class=${cls} title=${title} @click=${onClick}>x</button>`;

  test("coexists: lit keeps its bindings, the adapter keeps its contributions", async () => {
    const root = mount();
    const calls: string[] = [];
    const onClick = () => calls.push("lit");
    render(view("a", "lit title", onClick), root);
    const el = root.querySelector("button")!;

    composeElement(el, {
      class: "src",
      attrs: { title: "src title", "aria-label": "Label" },
      on: { click: () => calls.push("source") },
    });
    expect(el.getAttribute("class")).toBe("src a");
    expect(el.getAttribute("title")).toBe("lit title");

    render(view("b", "lit title 2", onClick), root);
    expect(root.querySelector("button")).toBe(el);
    await flushMicrotasks();
    expect(el.getAttribute("class")).toBe("src b");
    expect(el.getAttribute("title")).toBe("lit title 2");
    expect(el.getAttribute("aria-label")).toBe("Label");

    el.click();
    expect(calls).toEqual(["lit", "source"]);
  });

  test("lit's classMap only manages its own tokens; no re-application needed", async () => {
    const root = mount();
    const draw = (on: boolean) =>
      render(html`<div class=${classMap({ active: on })}></div>`, root);
    draw(true);
    const el = root.querySelector("div")!;
    composeElement(el, { class: "src" });
    draw(false);
    draw(true);
    await flushMicrotasks();
    expect(el.classList.contains("src")).toBe(true);
    expect(el.classList.contains("active")).toBe(true);
  });

  test("limitation: when the owner replaces the element, composition stays with the old node", async () => {
    const root = mount();
    const draw = (label: string | undefined) =>
      render(
        label === undefined
          ? html`<button>x</button>`
          : html`<button aria-label=${label}>x</button>`,
        root,
      );
    draw(undefined);
    const before = root.querySelector("button")!;
    composeElement(before, { attrs: { "aria-label": "src" } });
    // A different template replaces the element: composition is bound to a node.
    draw("lit");
    const after = root.querySelector("button")!;
    expect(after).not.toBe(before);
    expect(after.getAttribute("aria-label")).toBe("lit");
    expect(before.getAttribute("aria-label")).toBe("src");
  });
});
