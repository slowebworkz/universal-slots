/**
 * Target shapes, and targets that Lit swaps. From the Lit feasibility
 * experiments (02).
 */
import { html } from "lit";
import { cache } from "lit/directives/cache.js";
import { repeat } from "lit/directives/repeat.js";
import { describe, expect, it } from "vitest";

import { compose } from "./index.js";
import { find, mount, rerender, settle } from "./test/fixture.js";
import "./test/hosts.js";

import type { ControllerHost } from "./test/hosts.js";

const layer = { class: "src", attrs: { "data-src": "1" } };

async function controllerHost(children: unknown, tag = "lit-controller-host") {
  const container = mount(
    tag === "lit-controller-host"
      ? html`<lit-controller-host .layer=${layer}
          >${children}</lit-controller-host
        >`
      : html`<lit-praxis-controller-host .layer=${layer}
          >${children}</lit-praxis-controller-host
        >`,
  );
  const host = find<ControllerHost>(container, tag);
  await host.updateComplete;
  await settle();
  return { container, host };
}

describe("SlotComposition", () => {
  it("reports two elements and composes neither", async () => {
    const { host } = await controllerHost(html`<a></a><b></b>`);
    expect(host.reports[0]).toContain("found 2 element(s)");
    expect(host.slotComposition.target).toBeUndefined();
  });

  it("reports text beside an element", async () => {
    const { host } = await controllerHost(html`<a></a> text`);
    expect(host.reports[0]).toContain("and text");
  });

  it("leaves an empty slot pending, then composes the element that arrives", async () => {
    const draw = (children: unknown) =>
      html`<lit-controller-host .layer=${layer}
        >${children}</lit-controller-host
      >`;
    const container = mount(draw(html``));
    const host = find<ControllerHost>(container, "lit-controller-host");
    await host.updateComplete;
    await settle();
    expect(host.reports).toEqual([]);
    rerender(container, draw(html`<a></a>`));
    await settle();
    expect(find(host, "a").dataset["src"]).toBe("1");
  });

  it("limitation: a light-DOM host that renders a <slot> into its children reports that <slot> as a second element", async () => {
    const { host } = await controllerHost(
      html`<a></a>`,
      "lit-praxis-controller-host",
    );
    expect(host.reports[0]).toContain("found 2 element(s)");
  });

  it("follows a child that the parent template swaps, and restores the old one", async () => {
    const draw = (link: boolean) =>
      html`<lit-controller-host .layer=${layer}
        >${link ? html`<a class="own"></a>` : html`<button class="own"></button>`}</lit-controller-host
      >`;
    const container = mount(draw(true));
    const host = find<ControllerHost>(container, "lit-controller-host");
    await host.updateComplete;
    await settle();
    const anchor = find(host, "a");
    expect(anchor.getAttribute("class")).toBe("src own");
    rerender(container, draw(false));
    await settle();
    expect(find(host, "button").getAttribute("class")).toBe("src own");
    expect(anchor.getAttribute("class")).toBe("own");
    expect(anchor.hasAttribute("data-src")).toBe(false);
  });
});

describe("compose()", () => {
  it("follows a conditional template: the new element is composed, the old one restored", () => {
    const draw = (link: boolean) =>
      link
        ? html`<a class="own" ${compose(layer)}></a>`
        : html`<button class="own" ${compose(layer)}></button>`;
    const container = mount(draw(true));
    const anchor = find(container, "a");
    rerender(container, draw(false));
    expect(find(container, "button").getAttribute("class")).toBe("src own");
    expect(anchor.getAttribute("class")).toBe("own");
  });

  it("follows cache(): a cached element is restored, and composed again when it returns", () => {
    const draw = (link: boolean) =>
      cache(
        link
          ? html`<a class="own" ${compose(layer)}></a>`
          : html`<button class="own" ${compose(layer)}></button>`,
      );
    const container = mount(draw(true));
    const anchor = find(container, "a");
    rerender(container, draw(false));
    expect(anchor.getAttribute("class")).toBe("own");
    rerender(container, draw(true));
    expect(find(container, "a")).toBe(anchor);
    expect(anchor.getAttribute("class")).toBe("src own");
  });

  it("keeps each item's composition when repeat() reorders them", () => {
    const draw = (ids: string[]) =>
      html`${repeat(
        ids,
        (id) => id,
        (id) =>
          html`<li id=${id} ${compose({ attrs: { "data-item": id } })}></li>`,
      )}`;
    const container = mount(draw(["a", "b"]));
    const [a, b] = [find(container, "#a"), find(container, "#b")];
    rerender(container, draw(["b", "a"]));
    expect([...container.querySelectorAll("li")]).toEqual([b, a]);
    expect(a.dataset["item"]).toBe("a");
    expect(b.dataset["item"]).toBe("b");
  });
});
