/**
 * Experiment 7: nested `asChild` hosts in both upgrade orders, owner-less
 * layers, and deterministic results.
 */
import { html } from "lit";
import { describe, expect, it } from "vitest";

import { compose } from "../prototypes/compose-directive.js";
import { ControllerHost } from "./hosts.js";
import { find, mount, settle } from "./fixture.js";

let next = 0;

async function nested(defineOrder: "outer-first" | "inner-first") {
  const outerTag = `lit-outer-${String(++next)}`;
  const innerTag = `lit-inner-${String(next)}`;
  const container = document.createElement("div");
  document.body.append(container);
  container.innerHTML = `<${outerTag}><${innerTag}><a class="own">P</a></${innerTag}></${outerTag}>`;
  const outer = container.firstElementChild as ControllerHost;
  const inner = outer.firstElementChild as ControllerHost;
  // Properties set before upgrade are picked up by Lit when the element upgrades.
  outer.layer = { class: "outer", attrs: { title: "outer", lang: "en" } };
  inner.layer = { class: "inner", attrs: { title: "inner" } };
  const tags =
    defineOrder === "outer-first" ? [outerTag, innerTag] : [innerTag, outerTag];
  for (const tag of tags)
    customElements.define(tag, class extends ControllerHost {});
  await settle();
  await outer.updateComplete;
  await inner.updateComplete;
  await settle();
  return find(container, "a");
}

describe("07 nested: controller hosts", () => {
  for (const order of ["outer-first", "inner-first"] as const) {
    it(`composes outer, then inner, then own, whichever upgrades first (${order})`, async () => {
      const anchor = await nested(order);
      expect(anchor.getAttribute("class")).toBe("outer inner own");
      expect(anchor.title).toBe("inner");
      expect(anchor.lang).toBe("en");
    });
  }

  it("produces the same markup in both upgrade orders", async () => {
    const a = await nested("outer-first");
    const b = await nested("inner-first");
    expect(b.outerHTML).toBe(a.outerHTML);
  });
});

describe("07 nested: owner-less layers", () => {
  it("orders two directives on one element by template position: the earlier is outer", () => {
    const el = find(
      mount(
        html`<a
          class="own"
          ${compose({ class: "a", attrs: { title: "a" } })}
          ${compose({ class: "b", attrs: { title: "b" } })}
        ></a>`,
      ),
      "a",
    );
    expect(el.getAttribute("class")).toBe("a b own");
    expect(el.title).toBe("b");
  });

  it("orders by `order` when it is given, whatever the template position", () => {
    const el = find(
      mount(
        html`<a
          class="own"
          ${compose({ class: "b", order: 1 })}
          ${compose({ class: "a", order: 0 })}
        ></a>`,
      ),
      "a",
    );
    expect(el.getAttribute("class")).toBe("a b own");
  });
});
