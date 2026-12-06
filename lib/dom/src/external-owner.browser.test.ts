/**
 * Promoted from the feasibility experiments (research/web-components).
 * Class and style contributions while an independent owner
 * (plain DOM code) updates the same element. Coexistence with lit-html is
 * covered by the research experiments.
 */
import { describe, expect, test } from "vitest";

import { composeElement } from "./index.js";
import { flushMicrotasks, mount } from "./test/fixture.js";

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

  test("an owner rewriting a contributed attribute with the same value does not claim it", async () => {
    const el = mount(`<div></div>`).firstElementChild!;
    const handle = composeElement(el, { attrs: { "data-source": "composed" } });
    // An owner that re-asserts every attribute it reads, e.g. a render pass.
    for (const { name, value } of [...el.attributes]) {
      el.setAttribute(name, value);
    }
    await flushMicrotasks();
    handle.dispose();
    expect(el.hasAttribute("data-source")).toBe(false);
  });

  test("an owner changing a contributed attribute and restoring it before observation does not claim it", async () => {
    const el = mount(`<div></div>`).firstElementChild!;
    const handle = composeElement(el, { attrs: { title: "src" } });
    el.setAttribute("title", "owner");
    el.setAttribute("title", "src");
    await flushMicrotasks();
    handle.update({ attrs: { title: "src again" } });
    expect(el.getAttribute("title")).toBe("src again");
    handle.dispose();
    expect(el.hasAttribute("title")).toBe(false);
  });

  test("an owner writing a different value to a contributed attribute claims it", async () => {
    const el = mount(`<div></div>`).firstElementChild!;
    const handle = composeElement(el, { attrs: { title: "src" } });
    el.setAttribute("title", "owner");
    await flushMicrotasks();
    handle.update({ attrs: { title: "src again" } });
    expect(el.getAttribute("title")).toBe("owner");
    handle.dispose();
    expect(el.getAttribute("title")).toBe("owner");
  });
});
