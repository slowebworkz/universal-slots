/**
 * Precedence: Lit's own bindings on the target against contributions, with
 * the directive before and after them, re-renders, `nothing` and `undefined`.
 * From the Lit feasibility experiments (03).
 */
import { html, nothing } from "lit";
import { describe, expect, it } from "vitest";

import { compose } from "./index.js";
import {
  find,
  mount,
  rerender,
  settle,
  watchAttributes,
} from "./test/fixture.js";
import "./test/hosts.js";

import type { ControllerHost } from "./test/hosts.js";

const layer = { attrs: { title: "src", "aria-label": "src" } };

describe("compose()", () => {
  it("lets an attribute bound before the directive win", () => {
    const el = find(mount(html`<a title=${"own"} ${compose(layer)}></a>`), "a");
    expect(el.title).toBe("own");
    expect(el.getAttribute("aria-label")).toBe("src");
  });

  it("lets an attribute bound after the directive win: it is written after composition, as a claim", async () => {
    const el = find(mount(html`<a ${compose(layer)} title=${"own"}></a>`), "a");
    await settle();
    expect(el.title).toBe("own");
  });

  it("lets a static attribute win", () => {
    expect(
      find(mount(html`<a title="own" ${compose(layer)}></a>`), "a").title,
    ).toBe("own");
  });

  it("keeps type=submit on a button", () => {
    const el = find<HTMLButtonElement>(
      mount(
        html`<button
          type=${"submit"}
          ${compose({ attrs: { type: "button" } })}
        ></button>`,
      ),
      "button",
    );
    expect(el.type).toBe("submit");
  });

  it("platform: a binding whose first value is nothing writes nothing, so the contribution applies", () => {
    const el = find(
      mount(html`<a ${compose(layer)} title=${nothing}></a>`),
      "a",
    );
    expect(el.title).toBe("src");
  });

  it("declared: undefined on the target is an empty attribute, which wins", async () => {
    const el = find(
      mount(html`<a title=${undefined} ${compose(layer)}></a>`),
      "a",
    );
    await settle();
    expect(el.getAttribute("title")).toBe("");
  });

  it("treats a later change as a claim, and nothing as withdrawing it", async () => {
    const draw = (title: unknown) =>
      html`<a title=${title} ${compose(layer)}></a>`;
    const container = mount(draw(nothing));
    const el = find(container, "a");
    expect(el.title).toBe("src");
    rerender(container, draw("own"));
    await settle();
    expect(el.title).toBe("own");
    rerender(container, draw(nothing));
    await settle();
    expect(el.hasAttribute("title")).toBe(false);
  });

  it("writes nothing when re-rendered with an equal layer", async () => {
    const draw = () =>
      html`<a
        title=${"own"}
        class=${"c"}
        ${compose({
          ...layer,
          class: "src",
          style: { color: "red" },
          on: { click: () => undefined },
        })}
      ></a>`;
    const container = mount(draw());
    const el = find(container, "a");
    await settle();
    const before = el.outerHTML;
    const stop = watchAttributes(el);
    rerender(container, draw());
    rerender(container, draw());
    await settle();
    expect(stop()).toEqual([]);
    expect(el.outerHTML).toBe(before);
  });

  it("writes only the changed contribution", async () => {
    const draw = (label: string) =>
      html`<a
        ${compose({ attrs: { title: "src", "aria-label": label } })}
      ></a>`;
    const container = mount(draw("one"));
    const el = find(container, "a");
    await settle();
    const stop = watchAttributes(el);
    rerender(container, draw("two"));
    await settle();
    expect(stop().map((r) => r.attributeName)).not.toContain("title");
    expect(el.getAttribute("aria-label")).toBe("two");
  });

  it("declared: a boolean binding wins while true; false is absence, so the contribution applies", async () => {
    const draw = (disabled: boolean) =>
      html`<button
        ?disabled=${disabled}
        ${compose({ attrs: { disabled: true } })}
      ></button>`;
    const container = mount(draw(true));
    const el = find<HTMLButtonElement>(container, "button");
    expect(el.disabled).toBe(true);
    rerender(container, draw(false));
    await settle();
    expect(el.disabled).toBe(true);
  });

  it("lets a property binding win as an own instance property", () => {
    class WithValue extends HTMLElement {}
    customElements.define("lit-with-value", WithValue);
    const el = find(
      mount(
        html`<lit-with-value
          .value=${"own"}
          ${compose({ props: { value: "src" } })}
        ></lit-with-value>`,
      ),
      "lit-with-value",
    ) as unknown as { value: unknown };
    expect(el.value).toBe("own");
  });
});

describe("SlotComposition", () => {
  it("lets the child's own bound attribute win and keeps the element and its focus across host updates", async () => {
    const container = mount(
      html`<lit-controller-host .layer=${layer}
        ><a href="/p" title=${"own"}></a
      ></lit-controller-host>`,
    );
    const host = find<ControllerHost>(container, "lit-controller-host");
    await host.updateComplete;
    await settle();
    const anchor = find(host, "a");
    anchor.focus();
    expect(anchor.title).toBe("own");
    expect(anchor.getAttribute("aria-label")).toBe("src");
    host.layer = { attrs: { "aria-label": "next" } };
    await host.updateComplete;
    expect(find(host, "a")).toBe(anchor);
    expect(anchor.getAttribute("aria-label")).toBe("next");
    expect(document.activeElement).toBe(anchor);
  });

  it("writes nothing when the host updates with an equal layer", async () => {
    const container = mount(
      html`<lit-controller-host .layer=${{ ...layer }}
        ><a></a
      ></lit-controller-host>`,
    );
    const host = find<ControllerHost>(container, "lit-controller-host");
    await host.updateComplete;
    await settle();
    const stop = watchAttributes(find(host, "a"));
    host.layer = { ...layer };
    await host.updateComplete;
    await settle();
    expect(stop()).toEqual([]);
  });
});
