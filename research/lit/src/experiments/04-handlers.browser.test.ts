/**
 * Experiment 4: a target's `@event` bindings against source listeners: the
 * directive's position, listener options, composition timing, propagation
 * control and the event policies.
 */
import { html } from "lit";
import { describe, expect, it, vi } from "vitest";

import { compose } from "../prototypes/compose-directive.js";
import { composeRecord, spread } from "../prototypes/spread.js";
import { find, mount, rerender, settle } from "./fixture.js";
import "./hosts.js";

import type { ControllerHost } from "./hosts.js";
import type { DomEventPolicy } from "@universal-slots/dom";

describe("04 handlers: directive", () => {
  it("runs the target first when @click comes before the directive", () => {
    const order: string[] = [];
    find(
      mount(
        html`<button
          @click=${() => order.push("target")}
          ${compose({ on: { click: () => order.push("source") } })}
        ></button>`,
      ),
      "button",
    ).click();
    expect(order).toEqual(["target", "source"]);
  });

  it("mismatch: runs the source first when the directive comes before @click", () => {
    const order: string[] = [];
    find(
      mount(
        html`<button
          ${compose({ on: { click: () => order.push("source") } })}
          @click=${() => order.push("target")}
        ></button>`,
      ),
      "button",
    ).click();
    expect(order).toEqual(["source", "target"]);
  });

  it("keeps the order when the target's handler changes", () => {
    const order: string[] = [];
    const draw = (name: string) =>
      html`<button
        @click=${() => order.push(name)}
        ${compose({ on: { click: () => order.push("source") } })}
      ></button>`;
    const container = mount(draw("first"));
    rerender(container, draw("second"));
    find(container, "button").click();
    expect(order).toEqual(["second", "source"]);
  });

  it("mismatch: with the directive before @click, the source runs first, on every render", () => {
    const order: string[] = [];
    const source = { on: { click: () => order.push("source") } };
    const draw = () =>
      html`<button
        ${compose(source)}
        @click=${() => order.push("target")}
      ></button>`;
    const container = mount(draw());
    const el = find(container, "button");
    el.click();
    // The same layer object: the directive still calls update(), but lib/dom
    // keeps unchanged listeners registered, so the order no longer flips
    // after a re-render. It still depends on the directive's position.
    rerender(container, draw());
    el.click();
    expect(order).toEqual(["source", "target", "source", "target"]);
  });

  it("platform: when a listener object's options change, Lit re-adds it, and the directive's update re-adds the source after it", () => {
    const order: string[] = [];
    const draw = (passive: boolean) =>
      html`<button
        @click=${{ handleEvent: () => order.push("target"), passive }}
        ${compose({ on: { click: () => order.push("source") } })}
      ></button>`;
    const container = mount(draw(false));
    rerender(container, draw(true));
    find(container, "button").click();
    expect(order).toEqual(["target", "source"]);
  });

  it("lets the target's stopImmediatePropagation stop the source; stopPropagation does not", () => {
    const source = vi.fn();
    const immediate = find(
      mount(
        html`<button
          @click=${(e: Event) => e.stopImmediatePropagation()}
          ${compose({ on: { click: source } })}
        ></button>`,
      ),
      "button",
    );
    immediate.click();
    expect(source).not.toHaveBeenCalled();
    const propagation = find(
      mount(
        html`<button
          @click=${(e: Event) => e.stopPropagation()}
          ${compose({ on: { click: source } })}
        ></button>`,
      ),
      "button",
    );
    propagation.click();
    expect(source).toHaveBeenCalledOnce();
  });

  for (const [policy, calls] of [
    ["chain", 1],
    ["skip-source-on-default-prevented", 0],
  ] as const) {
    it(`calls the source ${String(calls)} time(s) after preventDefault under ${policy}`, () => {
      const source = vi.fn();
      find(
        mount(
          html`<button
            @click=${(e: Event) => e.preventDefault()}
            ${compose(
              { on: { click: source } },
              { eventPolicy: policy as DomEventPolicy },
            )}
          ></button>`,
        ),
        "button",
      ).click();
      expect(source).toHaveBeenCalledTimes(calls);
    });
  }
});

describe("04 handlers: controller host", () => {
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

describe("04 handlers: spread", () => {
  it("chains handlers in the record target first", () => {
    const order: string[] = [];
    find(
      mount(
        html`<button
          ${spread(
            composeRecord(
              { "@click": () => order.push("source") },
              { "@click": () => order.push("target") },
            ),
          )}
        ></button>`,
      ),
      "button",
    ).click();
    expect(order).toEqual(["target", "source"]);
  });

  it("mismatch: an @click beside the spread runs in template order, outside the chain", () => {
    const order: string[] = [];
    find(
      mount(
        html`<button
          ${spread(composeRecord({ "@click": () => order.push("source") }, {}))}
          @click=${() => order.push("target")}
        ></button>`,
      ),
      "button",
    ).click();
    expect(order).toEqual(["source", "target"]);
  });
});
