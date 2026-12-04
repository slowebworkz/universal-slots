/**
 * Promoted from the feasibility experiments (research/web-components).
 * Targets inside and across Shadow DOM boundaries, event
 * retargeting, and style scoping of contributed classes.
 */
import { describe, expect, test } from "vitest";

import { composeElement } from "./index.js";
import { mount, uniqueTag } from "./test/fixture.js";

const RED = "rgb(255, 0, 0)";
const GREEN = "rgb(0, 128, 0)";

function documentStyle(css: string): void {
  const style = document.createElement("style");
  style.textContent = css;
  mount().append(style);
}

describe("style scoping", () => {
  test("a contributed class on a target inside a shadow root is not styled by document CSS", () => {
    documentStyle(`.doc-red { color: ${RED}; }`);
    const host = mount(`<div></div>`).firstElementChild!;
    const shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `<style>.shadow-green { color: ${GREEN}; }</style><span>t</span>`;
    const target = shadow.querySelector("span")!;

    composeElement(target, { class: "doc-red" });
    expect(getComputedStyle(target).color).not.toBe(RED);
    composeElement(target, { class: "shadow-green" });
    expect(getComputedStyle(target).color).toBe(GREEN);
  });

  test("asChild shape: the composing host's shadow CSS reaches a slotted target only via ::slotted()", () => {
    const tag = uniqueTag("x-button");
    customElements.define(
      tag,
      class extends HTMLElement {
        constructor() {
          super();
          this.attachShadow({ mode: "open" }).innerHTML = `
            <style>
              ::slotted(.btn) { color: ${RED}; }
              .btn { background-color: ${GREEN}; }
              ::slotted(.btn) span { font-weight: 900; }
            </style>
            <slot></slot>`;
        }
      },
    );
    const owner = mount(
      `<${tag}><a href="#"><span>Profile</span></a></${tag}>`,
    ).firstElementChild!;
    const target = owner.querySelector("a")!;
    composeElement(target, { owner, class: "btn" });

    const computed = getComputedStyle(target);
    expect(computed.color).toBe(RED);
    expect(computed.backgroundColor).not.toBe(GREEN);
    // ::slotted() cannot style the target's descendants.
    expect(getComputedStyle(target.querySelector("span")!).fontWeight).not.toBe(
      "900",
    );
  });
});

describe("events across boundaries", () => {
  test("a composed event from the target's shadow tree reaches the listener retargeted", () => {
    const host = mount(`<div></div>`).firstElementChild!;
    const shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `<span>inner</span>`;
    let seenTarget: EventTarget | null = null;
    composeElement(host, { on: { click: (e) => (seenTarget = e.target) } });
    shadow.querySelector("span")!.click();
    expect(seenTarget).toBe(host);
  });

  test("a non-composed event inside the target's shadow tree never reaches the listener", () => {
    const host = mount(`<div></div>`).firstElementChild!;
    const shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `<span></span>`;
    let calls = 0;
    composeElement(host, { on: { internal: () => (calls += 1) } });
    shadow
      .querySelector("span")!
      .dispatchEvent(new Event("internal", { bubbles: true, composed: false }));
    expect(calls).toBe(0);
    shadow
      .querySelector("span")!
      .dispatchEvent(new Event("internal", { bubbles: true, composed: true }));
    expect(calls).toBe(1);
  });

  test("a target inside a closed shadow root is composable given a reference", () => {
    const host = mount(`<div></div>`).firstElementChild!;
    const shadow = host.attachShadow({ mode: "closed" });
    shadow.innerHTML = `<button></button>`;
    const target = shadow.querySelector("button")!;
    let calls = 0;
    const handle = composeElement(target, {
      attrs: { "aria-label": "closed" },
      on: { click: () => (calls += 1) },
    });
    target.click();
    expect(calls).toBe(1);
    expect(host.shadowRoot).toBeNull();
    handle.dispose();
    expect(target.hasAttribute("aria-label")).toBe(false);
  });

  test("owner ancestry is resolved across shadow boundaries", () => {
    const outer = mount(`<div></div>`).firstElementChild!;
    const shadow = outer.attachShadow({ mode: "open" });
    shadow.innerHTML = `<section><a></a></section>`;
    const inner = shadow.querySelector("section")!;
    const target = shadow.querySelector("a")!;
    composeElement(target, { owner: inner, attrs: { title: "inner" } });
    composeElement(target, { owner: outer, attrs: { title: "outer" } });
    expect(target.getAttribute("title")).toBe("inner");
  });
});
