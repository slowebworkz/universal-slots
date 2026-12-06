/**
 * Identity: each API composes onto its target and updates that element in
 * place. From the Lit feasibility experiments (01).
 */
import { composeSlottedChild } from "@universal-slots/web-components";
import { html, LitElement } from "lit";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";
import { describe, expect, it } from "vitest";

import { compose } from "./index.js";
import { find, mount, rerender, settle } from "./test/fixture.js";
import "./test/hosts.js";

import type { DomCompositionLayer } from "./index.js";
import type { ControllerHost } from "./test/hosts.js";

const layer = (title: string): DomCompositionLayer => ({
  class: "src",
  attrs: { title },
});

describe("SlotComposition", () => {
  for (const tag of [
    "lit-controller-host",
    "lit-light-controller-host",
  ] as const) {
    it(`${tag}: composes onto its child and updates it in place, keeping focus`, async () => {
      const name = unsafeStatic(tag);
      const container = mount(
        staticHtml`<${name} .layer=${layer("a")}><a href="/p" class="own">P</a></${name}>`,
      );
      const host = find<ControllerHost>(container, tag);
      await host.updateComplete;
      await settle();
      const anchor = find(host, "a");
      expect(anchor.getAttribute("class")).toBe("src own");
      expect(anchor.title).toBe("a");
      expect(host.slotComposition.target).toBe(anchor);
      anchor.focus();
      host.layer = layer("b");
      await host.updateComplete;
      await settle();
      expect(find(host, "a")).toBe(anchor);
      expect(anchor.title).toBe("b");
      expect(document.activeElement).toBe(anchor);
    });
  }

  it("platform: composing from connectedCallback by hand fails, which is why the controller waits for the first update", () => {
    class Early extends LitElement {
      error: unknown;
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
    }
    customElements.define("lit-early-host", Early);
    const host = document.createElement("lit-early-host") as Early;
    document.body.append(host);
    expect(host.error).toBeInstanceOf(TypeError);
    expect(String(host.error)).toContain("without a default slot");
  });
});

describe("compose()", () => {
  it("composes in the template and updates the same element", async () => {
    const draw = (title: string) =>
      html`<a href="/p" class="own" ${compose(layer(title))}>P</a>`;
    const container = mount(draw("a"));
    const anchor = find(container, "a");
    expect(anchor.getAttribute("class")).toBe("src own");
    expect(anchor.title).toBe("a");
    anchor.focus();
    rerender(container, draw("b"));
    await settle();
    expect(find(container, "a")).toBe(anchor);
    expect(anchor.title).toBe("b");
    expect(document.activeElement).toBe(anchor);
  });

  it("throws in a position other than an element", () => {
    expect(() => mount(html`<a title=${compose(layer("a"))}></a>`)).toThrow(
      TypeError,
    );
    expect(() => mount(html`<p>${compose(layer("a"))}</p>`)).toThrow(TypeError);
  });
});
