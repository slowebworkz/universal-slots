/**
 * Class and style contributions against static values, bound values,
 * `classMap` and `styleMap` on the target, and shadow styles reaching a
 * slotted target. From the Lit feasibility experiments (05).
 */
import { css, html } from "lit";
import { classMap } from "lit/directives/class-map.js";
import { styleMap } from "lit/directives/style-map.js";
import { describe, expect, it } from "vitest";

import { compose } from "./index.js";
import { find, mount, rerender, settle } from "./test/fixture.js";
import { ControllerHost } from "./test/hosts.js";

const tokens = (el: Element) => (el.getAttribute("class") ?? "").split(/\s+/);

describe("class", () => {
  it("puts source tokens before a static class", () => {
    const el = find(
      mount(html`<a class="own" ${compose({ class: "src" })}></a>`),
      "a",
    );
    expect(el.getAttribute("class")).toBe("src own");
  });

  it("restores the source's tokens after a bound class changes", async () => {
    const draw = (own: string) =>
      html`<a class=${own} ${compose({ class: "src" })}></a>`;
    const container = mount(draw("one"));
    const el = find(container, "a");
    rerender(container, draw("two"));
    await settle();
    expect(tokens(el)).toContain("src");
    expect(tokens(el)).toContain("two");
    expect(tokens(el)).not.toContain("one");
  });

  it("updates the source's tokens in place when they change", () => {
    const draw = (src: string) =>
      html`<a class="own" ${compose({ class: src })}></a>`;
    const container = mount(draw("a b"));
    const el = find(container, "a");
    rerender(container, draw("b c"));
    expect(el.getAttribute("class")).toBe("b c own");
  });

  for (const order of ["before", "after"] as const) {
    it(`keeps the source's tokens with classMap ${order} the directive, through classMap updates`, async () => {
      const draw = (on: boolean) =>
        order === "before"
          ? html`<a
              class=${classMap({ own: true, on })}
              ${compose({ class: "src" })}
            ></a>`
          : html`<a
              ${compose({ class: "src" })}
              class=${classMap({ own: true, on })}
            ></a>`;
      const container = mount(draw(false));
      const el = find(container, "a");
      await settle();
      expect(tokens(el)).toEqual(expect.arrayContaining(["src", "own"]));
      rerender(container, draw(true));
      await settle();
      expect(tokens(el)).toEqual(expect.arrayContaining(["src", "own", "on"]));
      rerender(container, draw(false));
      await settle();
      expect(tokens(el)).toContain("src");
      expect(tokens(el)).not.toContain("on");
    });
  }
});

describe("style", () => {
  it("adds a source property beside a static style", () => {
    const el = find(
      mount(
        html`<a
          style="padding: 4px"
          ${compose({ style: { color: "red" } })}
        ></a>`,
      ),
      "a",
    );
    expect(el.style.padding).toBe("4px");
    expect(el.style.color).toBe("red");
  });

  it("lets a target property win", () => {
    const el = find(
      mount(
        html`<a
          style="color: blue"
          ${compose({ style: { color: "red" } })}
        ></a>`,
      ),
      "a",
    );
    expect(el.style.color).toBe("blue");
  });

  it("declared: a bound style string that changes rewrites the attribute, and the source's property is lost", async () => {
    const draw = (padding: string) =>
      html`<a
        style=${`padding: ${padding}`}
        ${compose({ style: { color: "red" } })}
      ></a>`;
    const container = mount(draw("4px"));
    const el = find(container, "a");
    expect(el.style.color).toBe("red");
    rerender(container, draw("8px"));
    await settle();
    expect(el.style.padding).toBe("8px");
    expect(el.style.color).toBe("");
  });

  it("keeps a source property beside styleMap placed before the directive, through styleMap updates", async () => {
    const draw = (padding: string) =>
      html`<a
        style=${styleMap({ padding })}
        ${compose({ style: { color: "red" } })}
      ></a>`;
    const container = mount(draw("4px"));
    const el = find(container, "a");
    rerender(container, draw("8px"));
    await settle();
    expect(el.style.padding).toBe("8px");
    expect(el.style.color).toBe("red");
  });

  it("declared: styleMap placed after the directive writes the whole attribute on its first render, and the source's property is lost", async () => {
    const el = find(
      mount(
        html`<a
          ${compose({ style: { color: "red" } })}
          style=${styleMap({ padding: "4px" })}
        ></a>`,
      ),
      "a",
    );
    await settle();
    expect(el.style.padding).toBe("4px");
    expect(el.style.color).toBe("");
  });
});

describe("shadow styles", () => {
  it("platform: a host's ::slotted() rule reaches its slotted target", async () => {
    class Styled extends ControllerHost {
      static override styles = css`
        ::slotted(a) {
          color: rgb(255, 0, 0);
        }
      `;
    }
    customElements.define("lit-styled-host", Styled);
    const container = mount(
      html`<lit-styled-host .layer=${{ class: "src" }}
        ><a>P</a></lit-styled-host
      >`,
    );
    const host = find<Styled>(container, "lit-styled-host");
    await host.updateComplete;
    expect(getComputedStyle(find(host, "a")).color).toBe("rgb(255, 0, 0)");
  });
});
