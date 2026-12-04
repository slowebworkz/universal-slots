import { describe, expect, test, vi } from "vitest";

import { composeElement, composeSlottedChild } from "./index.js";
import { flushMicrotasks, mount, uniqueTag } from "./test/fixture.js";

/** A host with an open shadow root containing a default and a named slot. */
function defineShadowHost(): string {
  const tag = uniqueTag("x-as-child");
  customElements.define(
    tag,
    class extends HTMLElement {
      constructor() {
        super();
        this.attachShadow({ mode: "open" }).innerHTML =
          `<slot></slot><slot name="icon"></slot>`;
      }
    },
  );
  return tag;
}

const layer = { class: "btn", attrs: { role: "button" } };

describe("slot resolution", () => {
  test("composes the single slotted element, ignoring whitespace", () => {
    const tag = defineShadowHost();
    const host = mount(
      `<${tag}>\n  <a href="#">Profile</a>\n</${tag}>`,
    ).firstElementChild!;
    const target = host.querySelector("a")!;
    const composition = composeSlottedChild(host, layer);
    expect(composition.target).toBe(target);
    expect(target.getAttribute("class")).toBe("btn");
    expect(target.getAttribute("role")).toBe("button");
  });

  test("an empty slot stays pending until an element is assigned", async () => {
    const tag = defineShadowHost();
    const host = mount(`<${tag}></${tag}>`).firstElementChild!;
    const onInvalidTarget = vi.fn();
    const composition = composeSlottedChild(host, layer, { onInvalidTarget });
    expect(composition.target).toBeUndefined();
    const anchor = document.createElement("a");
    host.append(anchor);
    await flushMicrotasks();
    expect(composition.target).toBe(anchor);
    expect(anchor.getAttribute("class")).toBe("btn");
    expect(onInvalidTarget).not.toHaveBeenCalled();
  });

  test("replacing the slotted element restores the old one and composes the new one", async () => {
    const tag = defineShadowHost();
    const host = mount(
      `<${tag}><a class="own"></a></${tag}>`,
    ).firstElementChild!;
    const before = host.querySelector("a")!;
    const composition = composeSlottedChild(host, layer);
    const after = document.createElement("button");
    before.replaceWith(after);
    await flushMicrotasks();
    expect(composition.target).toBe(after);
    expect(before.getAttribute("class")).toBe("own");
    expect(before.hasAttribute("role")).toBe(false);
    expect(after.getAttribute("role")).toBe("button");
  });

  test.each([
    ["two elements", `<a></a><b></b>`, /found 2 element/],
    ["non-whitespace text", `label <a></a>`, /and text/],
  ])("%s are reported, not composed", async (_n, html, message) => {
    const tag = defineShadowHost();
    const host = mount(`<${tag}>${html}</${tag}>`).firstElementChild!;
    const onInvalidTarget = vi.fn();
    const composition = composeSlottedChild(host, layer, { onInvalidTarget });
    expect(composition.target).toBeUndefined();
    expect(onInvalidTarget).toHaveBeenCalledWith(expect.any(TypeError));
    expect(onInvalidTarget.mock.calls[0]![0].message).toMatch(message);
    expect(host.querySelector("a")!.hasAttribute("role")).toBe(false);
  });

  test("content that becomes valid is composed", async () => {
    const tag = defineShadowHost();
    const host = mount(`<${tag}><a></a><b></b></${tag}>`).firstElementChild!;
    const composition = composeSlottedChild(host, layer, {
      onInvalidTarget: () => {},
    });
    host.querySelector("b")!.remove();
    await flushMicrotasks();
    expect(composition.target).toBe(host.querySelector("a"));
  });

  test("a named slot can be selected", () => {
    const tag = defineShadowHost();
    const host = mount(
      `<${tag}><a></a><svg slot="icon"></svg></${tag}>`,
    ).firstElementChild!;
    const slot =
      host.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="icon"]')!;
    const composition = composeSlottedChild(host, { class: "icon" }, { slot });
    expect(composition.target).toBe(host.querySelector("svg"));
    expect(host.querySelector("svg")!.getAttribute("class")).toBe("icon");
  });

  test("a host without a shadow root composes its light-DOM child", async () => {
    const host = mount(`<div><a></a></div>`).firstElementChild!;
    const composition = composeSlottedChild(host, layer);
    expect(composition.target).toBe(host.querySelector("a"));
    const button = document.createElement("button");
    host.replaceChildren(button);
    await flushMicrotasks();
    expect(composition.target).toBe(button);
  });

  test("a shadow root without a default slot is rejected", () => {
    const host = mount(`<div></div>`).firstElementChild!;
    host.attachShadow({ mode: "open" }).innerHTML = `<slot name="x"></slot>`;
    expect(() => composeSlottedChild(host, layer)).toThrow(TypeError);
  });

  test("a second composition for the same host is rejected", () => {
    const host = mount(`<div><a></a></div>`).firstElementChild!;
    composeSlottedChild(host, layer);
    expect(() => composeSlottedChild(host, layer)).toThrow(/already active/);
  });

  test("invalid content defaults to reportError", () => {
    const host = mount(`<div><a></a><b></b></div>`).firstElementChild!;
    const reportError = vi
      .spyOn(globalThis, "reportError")
      .mockImplementation(() => {});
    composeSlottedChild(host, layer);
    expect(reportError).toHaveBeenCalledWith(expect.any(TypeError));
    reportError.mockRestore();
  });
});

describe("update and dispose", () => {
  test("update re-applies; dispose restores and stops following the slot", async () => {
    const tag = defineShadowHost();
    const host = mount(`<${tag}><a></a></${tag}>`).firstElementChild!;
    const target = host.querySelector("a")!;
    const composition = composeSlottedChild(host, layer);
    composition.update({ class: "btn btn--ghost" });
    expect(target.getAttribute("class")).toBe("btn btn--ghost");
    expect(target.hasAttribute("role")).toBe(false);
    composition.dispose();
    composition.dispose();
    expect(target.hasAttribute("class")).toBe(false);
    host.append(document.createElement("b"));
    await flushMicrotasks();
    expect(composition.target).toBeUndefined();
    expect(() => composition.update(layer)).toThrow(/disposed/);
    // A new composition may start once the old one is disposed.
    expect(() =>
      composeSlottedChild(host, layer, { onInvalidTarget: () => {} }),
    ).not.toThrow();
  });

  test("the layer's owner defaults to the host", () => {
    const host = mount(`<div><a></a></div>`).firstElementChild!;
    const target = host.querySelector("a")!;
    // Registered first, so registration order alone would make it outer.
    composeElement(target, { owner: target, attrs: { title: "inner" } });
    composeSlottedChild(host, { attrs: { title: "host" } });
    // The host is an ancestor of the other layer's owner, so it is outer.
    expect(target.getAttribute("title")).toBe("inner");
  });
});

describe("nested asChild", () => {
  test("an outer host forwards through an inner composing host to its target", () => {
    const tag = defineShadowHost();
    const root = mount(
      `<${tag} id="tooltip"><${tag} id="button"><a class="own"></a></${tag}></${tag}>`,
    );
    const tooltip = root.querySelector("#tooltip")!;
    const button = root.querySelector("#button")!;
    const anchor = root.querySelector("a")!;
    const calls: string[] = [];
    anchor.addEventListener("click", () => calls.push("target"));

    // Register outer first, then inner: ordering comes from owner ancestry.
    const outer = composeSlottedChild(tooltip, {
      attrs: { title: "tooltip", "aria-describedby": "tip" },
      class: "tooltip",
      on: { click: () => calls.push("tooltip") },
    });
    composeSlottedChild(button, {
      attrs: { title: "button" },
      class: "btn",
      on: { click: () => calls.push("button") },
    });

    expect(outer.target).toBe(anchor);
    expect(button.hasAttribute("aria-describedby")).toBe(false);
    expect(anchor.getAttribute("title")).toBe("button");
    expect(anchor.getAttribute("aria-describedby")).toBe("tip");
    expect(anchor.getAttribute("class")).toBe("tooltip btn own");
    anchor.click();
    expect(calls).toEqual(["target", "button", "tooltip"]);
  });

  test("when the inner host stops composing, the outer host composes the inner host itself", () => {
    const tag = defineShadowHost();
    const root = mount(
      `<${tag} id="outer"><${tag} id="inner"><a></a></${tag}></${tag}>`,
    );
    const outerHost = root.querySelector("#outer")!;
    const innerHost = root.querySelector("#inner")!;
    const anchor = root.querySelector("a")!;
    const inner = composeSlottedChild(innerHost, { class: "inner" });
    const outer = composeSlottedChild(outerHost, { class: "outer" });
    expect(outer.target).toBe(anchor);

    inner.dispose();
    expect(outer.target).toBe(innerHost);
    expect(innerHost.getAttribute("class")).toBe("outer");
    expect(anchor.hasAttribute("class")).toBe(false);
  });

  test("the outer host follows the inner host's retargeting", async () => {
    const tag = defineShadowHost();
    const root = mount(
      `<${tag} id="outer"><${tag} id="inner"><a></a></${tag}></${tag}>`,
    );
    const innerHost = root.querySelector("#inner")!;
    composeSlottedChild(innerHost, { class: "inner" });
    const outer = composeSlottedChild(root.querySelector("#outer")!, {
      class: "outer",
    });
    const replacement = document.createElement("button");
    root.querySelector("a")!.replaceWith(replacement);
    await flushMicrotasks();
    expect(outer.target).toBe(replacement);
    expect(replacement.getAttribute("class")).toBe("outer inner");
  });
});
