/**
 * Experiment 1: compose onto a slotted child of a shadow-DOM host, a light-DOM
 * child, and an element in a template, with each candidate; then change the
 * contribution.
 */
import { composeSlottedChild } from "@universal-slots/web-components";
import { html, LitElement } from "lit";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";
import { describe, expect, it } from "vitest";

import { compose } from "../prototypes/compose-directive.js";
import { composeRecord, spread } from "../prototypes/spread.js";
import { find, mount, rerender, settle } from "./fixture.js";
import "./hosts.js";

import type { ControllerHost, ManualHost } from "./hosts.js";
import type { DomCompositionLayer } from "@universal-slots/dom";

const layer = (title: string): DomCompositionLayer => ({
  class: "src",
  attrs: { title },
});

describe("01 identity: host candidates", () => {
  for (const tag of [
    "lit-manual-host",
    "lit-controller-host",
    "lit-light-controller-host",
  ] as const) {
    it(`${tag}: composes onto its child and updates it in place`, async () => {
      const name = unsafeStatic(tag);
      const container = mount(
        staticHtml`<${name} .layer=${layer("a")}><a href="/p" class="own">P</a></${name}>`,
      );
      const host = find<ManualHost | ControllerHost>(container, tag);
      await host.updateComplete;
      await settle();
      const anchor = find(host, "a");
      expect(anchor.getAttribute("class")).toBe("src own");
      expect(anchor.title).toBe("a");
      anchor.focus();
      host.layer = layer("b");
      await host.updateComplete;
      await settle();
      expect(find(host, "a")).toBe(anchor);
      expect(anchor.title).toBe("b");
      expect(document.activeElement).toBe(anchor);
    });
  }

  it("platform: composing from connectedCallback fails: the shadow root has no <slot> until the first render", () => {
    class Early extends LitElement {
      protected override render() {
        return html`<slot></slot>`;
      }
      override connectedCallback() {
        super.connectedCallback();
        try {
          composeSlottedChild(this, { class: "src" });
        } catch (error) {
          this.error = error;
        }
      }
      error: unknown;
    }
    customElements.define("lit-early-host", Early);
    const host = document.createElement("lit-early-host") as Early;
    document.body.append(host);
    expect(host.error).toBeInstanceOf(TypeError);
    expect(String(host.error)).toContain("without a default slot");
  });
});

describe("01 identity: template candidates", () => {
  it("directive: composes in the template and updates the same element", async () => {
    const draw = (title: string) =>
      html`<a href="/p" class="own" ${compose(layer(title))}>P</a>`;
    const container = mount(draw("a"));
    const anchor = find(container, "a");
    expect(anchor.getAttribute("class")).toBe("src own");
    expect(anchor.title).toBe("a");
    rerender(container, draw("b"));
    await settle();
    expect(find(container, "a")).toBe(anchor);
    expect(anchor.title).toBe("b");
  });

  it("spread: composes a record and updates the same element", () => {
    const draw = (title: string) =>
      html`<a
        ${spread(
          composeRecord({ class: "src", title }, { href: "/p", class: "own" }),
        )}
      >
        P
      </a>`;
    const container = mount(draw("a"));
    const anchor = find(container, "a");
    expect(anchor.getAttribute("class")).toBe("src own");
    expect(anchor.title).toBe("a");
    rerender(container, draw("b"));
    expect(find(container, "a")).toBe(anchor);
    expect(anchor.title).toBe("b");
  });
});
