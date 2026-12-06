/**
 * Handlers: a target's `@event` bindings against source listeners: the
 * directive's position, re-renders, listener options, propagation control and
 * the event policies. From the Lit feasibility experiments (04).
 */
import { html } from "lit";
import { describe, expect, it, vi } from "vitest";

import { compose } from "./index.js";
import { find, mount, rerender, settle } from "./test/fixture.js";
import "./test/hosts.js";

import type { DomEventPolicy } from "./index.js";
import type { ControllerHost } from "./test/hosts.js";

const both = (order: string[], position: "before" | "after") => {
  const source = compose({ on: { click: () => order.push("source") } });
  const target = () => order.push("target");
  return position === "before"
    ? html`<button ${source} @click=${target}></button>`
    : html`<button @click=${target} ${source}></button>`;
};

describe("compose(): order", () => {
  for (const position of ["before", "after"] as const) {
    it(`runs the target first with the directive ${position} @click`, async () => {
      const order: string[] = [];
      const container = mount(both(order, position));
      await settle();
      find(container, "button").click();
      expect(order).toEqual(["target", "source"]);
    });

    it(`keeps the target first across re-renders with the directive ${position} @click`, async () => {
      const order: string[] = [];
      const container = mount(both(order, position));
      await settle();
      for (let i = 0; i < 3; i += 1) rerender(container, both(order, position));
      await settle();
      find(container, "button").click();
      expect(order).toEqual(["target", "source"]);
    });
  }

  it("keeps the target first when the same layer object is rendered again", async () => {
    const order: string[] = [];
    const source = { on: { click: () => order.push("source") } };
    const draw = () =>
      html`<button
        ${compose(source)}
        @click=${() => order.push("target")}
      ></button>`;
    const container = mount(draw());
    await settle();
    const el = find(container, "button");
    el.click();
    rerender(container, draw());
    el.click();
    expect(order).toEqual(["target", "source", "target", "source"]);
  });

  it("keeps the order when the target's handler changes", async () => {
    const order: string[] = [];
    const draw = (name: string) =>
      html`<button
        ${compose({ on: { click: () => order.push("source") } })}
        @click=${() => order.push(name)}
      ></button>`;
    const container = mount(draw("first"));
    await settle();
    rerender(container, draw("second"));
    find(container, "button").click();
    expect(order).toEqual(["second", "source"]);
  });

  it("puts the source after the target on an element the template swaps in", async () => {
    const order: string[] = [];
    const draw = (link: boolean) => {
      const source = compose({ on: { click: () => order.push("source") } });
      const target = () => order.push("target");
      return link
        ? html`<a ${source} @click=${target}></a>`
        : html`<button ${source} @click=${target}></button>`;
    };
    const container = mount(draw(true));
    await settle();
    rerender(container, draw(false));
    await settle();
    find(container, "button").click();
    expect(order).toEqual(["target", "source"]);
  });

  it("declared: an event dispatched in the same task as the first render sees template order", () => {
    const order: string[] = [];
    find(mount(both(order, "before")), "button").click();
    expect(order).toEqual(["source", "target"]);
  });

  it("declared: when Lit re-adds a listener object whose options changed, it runs after an unchanged source", async () => {
    const order: string[] = [];
    const source = { on: { click: () => order.push("source") } };
    const draw = (passive: boolean) =>
      html`<button
        @click=${{ handleEvent: () => order.push("target"), passive }}
        ${compose(source)}
      ></button>`;
    const container = mount(draw(false));
    await settle();
    rerender(container, draw(true));
    find(container, "button").click();
    expect(order).toEqual(["source", "target"]);
  });

  it("a once listener fires once, also across the listener move", async () => {
    const source = vi.fn();
    const container = mount(
      html`<button
        ${compose({ on: { click: { handler: source, once: true } } })}
      ></button>`,
    );
    const el = find(container, "button");
    el.click();
    await settle();
    el.click();
    expect(source).toHaveBeenCalledOnce();
  });
});

describe("compose(): propagation and policies", () => {
  it("lets the target's stopImmediatePropagation stop the source; stopPropagation does not", async () => {
    const source = vi.fn();
    const immediate = find(
      mount(
        html`<button
          ${compose({ on: { click: source } })}
          @click=${(e: Event) => e.stopImmediatePropagation()}
        ></button>`,
      ),
      "button",
    );
    const propagation = find(
      mount(
        html`<button
          ${compose({ on: { click: source } })}
          @click=${(e: Event) => e.stopPropagation()}
        ></button>`,
      ),
      "button",
    );
    await settle();
    immediate.click();
    expect(source).not.toHaveBeenCalled();
    propagation.click();
    expect(source).toHaveBeenCalledOnce();
  });

  for (const [policy, calls] of [
    ["chain", 1],
    ["skip-source-on-default-prevented", 0],
  ] as const) {
    it(`calls the source ${String(calls)} time(s) after preventDefault under ${policy}`, async () => {
      const source = vi.fn();
      const container = mount(
        html`<button
          ${compose(
            { on: { click: source } },
            { eventPolicy: policy as DomEventPolicy },
          )}
          @click=${(e: Event) => e.preventDefault()}
        ></button>`,
      );
      await settle();
      find(container, "button").click();
      expect(source).toHaveBeenCalledTimes(calls);
    });
  }

  it("applies a changed event policy on the next render", async () => {
    const source = vi.fn();
    const draw = (eventPolicy: DomEventPolicy) =>
      html`<button
        @click=${(e: Event) => e.preventDefault()}
        ${compose({ class: "src", on: { click: source } }, { eventPolicy })}
      ></button>`;
    const container = mount(draw("chain"));
    await settle();
    rerender(container, draw("skip-source-on-default-prevented"));
    await settle();
    const el = find(container, "button");
    el.click();
    expect(source).not.toHaveBeenCalled();
    expect(el.getAttribute("class")).toBe("src");
  });
});

describe("SlotComposition", () => {
  it("runs the child's own @click first: the child rendered before the host composed", async () => {
    const order: string[] = [];
    const container = mount(
      html`<lit-controller-host
        .layer=${{ on: { click: () => order.push("source") } }}
        ><button @click=${() => order.push("target")}></button
      ></lit-controller-host>`,
    );
    const host = find<ControllerHost>(container, "lit-controller-host");
    await host.updateComplete;
    await settle();
    find(host, "button").click();
    expect(order).toEqual(["target", "source"]);
  });
});
