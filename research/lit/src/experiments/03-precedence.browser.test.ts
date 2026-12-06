/**
 * Experiment 3: Lit's own bindings on the target against contributions, with
 * the directive before and after them, re-renders, `nothing` and `undefined`.
 */
import { html, nothing } from "lit";
import { describe, expect, it } from "vitest";

import { compose } from "../prototypes/compose-directive.js";
import { composeRecord, spread } from "../prototypes/spread.js";
import { find, mount, rerender, settle } from "./fixture.js";
import "./hosts.js";

import type { ControllerHost } from "./hosts.js";

const layer = { attrs: { title: "src", "aria-label": "src" } };

describe("03 precedence: directive", () => {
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

  it("platform: a binding whose first value is nothing writes nothing, so the contribution applies", () => {
    const el = find(
      mount(html`<a ${compose(layer)} title=${nothing}></a>`),
      "a",
    );
    expect(el.title).toBe("src");
  });

  it("platform: undefined on the target is an empty attribute, which wins", async () => {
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

  it("platform: Lit writes nothing for its own bindings when re-rendered with the same values", async () => {
    const draw = () => html`<a title=${"own"} class=${"c"}></a>`;
    const container = mount(draw());
    const el = find(container, "a");
    const records: MutationRecord[] = [];
    const observer = new MutationObserver((list) => records.push(...list));
    observer.observe(el, { attributes: true });
    rerender(container, draw());
    await settle();
    observer.disconnect();
    expect(records).toEqual([]);
  });

  it("limitation: each re-render removes and rewrites the contributions, with the same net markup", async () => {
    const draw = () =>
      html`<a
        title=${"own"}
        class=${"c"}
        ${compose({ ...layer, class: "src" })}
      ></a>`;
    const container = mount(draw());
    const el = find(container, "a");
    await settle();
    const records: MutationRecord[] = [];
    const observer = new MutationObserver((list) => records.push(...list));
    observer.observe(el, { attributes: true });
    const before = el.outerHTML;
    rerender(container, draw());
    await settle();
    observer.disconnect();
    // A new layer object on each render makes the directive call update(),
    // and lib/dom reconciles from scratch: aria-label and class are written
    // again even though nothing changed.
    expect(records.length).toBeGreaterThan(0);
    expect(el.outerHTML).toBe(before);
  });

  it("limitation: a boolean binding wins while true; false is absence, so the contribution applies", async () => {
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
    // Host state has no explicit false: Lit removes its own attribute, and an
    // absent attribute lets the contribution apply.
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

describe("03 precedence: controller host", () => {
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
});

describe("03 precedence: spread", () => {
  it("lets the target win for keys in the record", () => {
    const el = find(
      mount(
        html`<a
          ${spread(composeRecord({ title: "src" }, { title: "own" }))}
        ></a>`,
      ),
      "a",
    );
    expect(el.title).toBe("own");
  });

  it("mismatch: a binding beside the spread loses to the spread on first render, whatever its position", () => {
    const after = find(
      mount(
        html`<a
          title=${"own"}
          ${spread(composeRecord({ title: "src" }, {}))}
        ></a>`,
      ),
      "a",
    );
    expect(after.title).toBe("src");
  });

  it("mismatch: a binding beside the spread that changes later overrides it, and the spread does not know", () => {
    const draw = (title: unknown) =>
      html`<a
        ${spread(composeRecord({ title: "src" }, {}))}
        title=${title}
      ></a>`;
    const container = mount(draw(nothing));
    const el = find(container, "a");
    expect(el.title).toBe("src");
    rerender(container, draw("own"));
    rerender(container, draw(nothing));
    expect(el.hasAttribute("title")).toBe(false);
  });
});
