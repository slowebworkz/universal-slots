/**
 * Experiment 6: element access beside composition, and the lifecycle when
 * Lit swaps the target, a host moves, or a part disconnects.
 */
import { html, LitElement, render } from "lit";
import { createRef, ref } from "lit/directives/ref.js";
import { describe, expect, it, vi } from "vitest";

import { compose } from "../prototypes/compose-directive.js";
import { find, mount, rerender, settle } from "./fixture.js";
import "./hosts.js";

import type { ControllerHost } from "./hosts.js";

describe("06 element access: directive", () => {
  it("gives ref() the composed element", () => {
    const target = createRef<HTMLAnchorElement>();
    const el = find(
      mount(html`<a ${ref(target)} ${compose({ class: "src" })}></a>`),
      "a",
    );
    expect(target.value).toBe(el);
    expect(el.getAttribute("class")).toBe("src");
  });

  it("calls a ref callback with undefined, then the new element, when the template swaps it; the new one is composed", () => {
    const calls: (Element | undefined)[] = [];
    const callback = (element: Element | undefined) => calls.push(element);
    const draw = (link: boolean) =>
      link
        ? html`<a ${ref(callback)} ${compose({ class: "src" })}></a>`
        : html`<button ${ref(callback)} ${compose({ class: "src" })}></button>`;
    const container = mount(draw(true));
    const anchor = find(container, "a");
    rerender(container, draw(false));
    const button = find(container, "button");
    expect(calls).toEqual([anchor, undefined, button]);
    expect(button.getAttribute("class")).toBe("src");
    expect(anchor.hasAttribute("class")).toBe(false);
  });

  it("disposes on setConnected(false) and composes again on setConnected(true)", () => {
    const container = document.createElement("div");
    document.body.append(container);
    const part = render(
      html`<a class="own" ${compose({ class: "src" })}></a>`,
      container,
    );
    const el = find(container, "a");
    part.setConnected(false);
    expect(el.getAttribute("class")).toBe("own");
    part.setConnected(true);
    expect(el.getAttribute("class")).toBe("src own");
  });

  it("platform: in a moved LitElement, the directive restores and re-applies in the same task; the composition survives", async () => {
    class Card extends LitElement {
      protected override render() {
        return html`<a class="own" ${compose({ class: "src" })}></a>`;
      }
    }
    customElements.define("lit-card", Card);
    const card = document.createElement("lit-card") as Card;
    document.body.append(card);
    await card.updateComplete;
    const el = find(card.renderRoot, "a");
    const other = document.createElement("div");
    document.body.append(other);
    other.append(card);
    await settle();
    expect(find(card.renderRoot, "a")).toBe(el);
    expect(el.getAttribute("class")).toBe("src own");
  });
});

describe("06 element access: controller host", () => {
  async function setup() {
    const target = createRef<HTMLAnchorElement>();
    const container = mount(
      html`<lit-controller-host .layer=${{ class: "src" }}
        ><a class="own" ${ref(target)}></a
      ></lit-controller-host>`,
    );
    const host = find<ControllerHost>(container, "lit-controller-host");
    await host.updateComplete;
    await settle();
    return { container, host, target };
  }

  it("exposes the composed element as target, the same element ref() receives", async () => {
    const { host, target } = await setup();
    expect(host.slotComposition.target).toBe(target.value);
  });

  it("keeps the composition when the host is moved within a task", async () => {
    const { host, target } = await setup();
    const update = vi.spyOn(host.slotComposition, "hostUpdated");
    const other = document.createElement("div");
    document.body.append(other);
    other.append(host);
    await settle();
    expect(target.value?.getAttribute("class")).toBe("src own");
    expect(update).not.toHaveBeenCalled();
  });

  it("restores the child when the host is removed, and composes again when it returns", async () => {
    const { container, host, target } = await setup();
    host.remove();
    await settle();
    expect(target.value?.getAttribute("class")).toBe("own");
    container.append(host);
    await settle();
    expect(target.value?.getAttribute("class")).toBe("src own");
  });
});
