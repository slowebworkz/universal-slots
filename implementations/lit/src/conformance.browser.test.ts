/**
 * The shared Slot conformance cases (lib/conformance), restated for Lit with
 * the same IDs. Lit has no Slot component: a template composes onto its own
 * element with `compose(layer)`, and an `asChild` host composes onto its
 * projected child with `SlotComposition`. Both are lib/dom underneath, so the
 * target is a host-state target as in the Web adapter
 * (implementations/web-components/src/conformance.browser.test.ts), and the
 * same cases are declared there. Here the target's state comes from Lit's own
 * bindings.
 */
import { html, nothing } from "lit";
import { describe, expect, it, vi } from "vitest";

import { compose } from "./index.js";
import { find, mount, rerender, settle } from "./test/fixture.js";
import "./test/hosts.js";

import type { DomCompositionLayer } from "./index.js";
import type { ControllerHost } from "./test/hosts.js";

/** Renders `children` inside a controller host composing `layer`. */
async function hosted(layer: DomCompositionLayer, children: unknown) {
  const container = mount(
    html`<lit-controller-host .layer=${layer}
      >${children}</lit-controller-host
    >`,
  );
  const host = find<ControllerHost>(container, "lit-controller-host");
  await host.updateComplete;
  await settle();
  return host;
}

describe("prop precedence", () => {
  it("P-01 forwards a contributed attribute absent from the target", () => {
    const el = find(
      mount(html`<button ${compose({ attrs: { title: "source" } })}></button>`),
      "button",
    );
    expect(el.title).toBe("source");
  });

  it("P-02 lets the target's bound attribute win", () => {
    const el = find(
      mount(
        html`<button
          title=${"target"}
          ${compose({ attrs: { title: "source" } })}
        ></button>`,
      ),
      "button",
    );
    expect(el.title).toBe("target");
  });

  it("P-03 preserves an explicit target false value of an enumerated attribute", () => {
    const el = find(
      mount(
        html`<button
          aria-pressed=${"false"}
          ${compose({ attrs: { "aria-pressed": true } })}
        ></button>`,
      ),
      "button",
    );
    expect(el.getAttribute("aria-pressed")).toBe("false");
  });

  it("declared: P-04a a target's explicit undefined has no host form: nothing is absence, and the contribution applies", () => {
    const el = find(
      mount(
        html`<button
          title=${nothing}
          ${compose({ attrs: { title: "source" } })}
        ></button>`,
      ),
      "button",
    );
    expect(el.title).toBe("source");
  });

  it("P-05 preserves the target's own children", () => {
    const el = find(
      mount(
        html`<button ${compose({ class: "c" })}><span>label</span></button>`,
      ),
      "button",
    );
    expect(el.innerHTML).toContain("<span>label</span>");
  });
});

describe("event handlers", () => {
  it("E-01 invokes the target handler before the source handler", async () => {
    const calls: string[] = [];
    const el = find(
      mount(
        html`<button
          ${compose({ on: { click: () => calls.push("source") } })}
          @click=${() => calls.push("target")}
        ></button>`,
      ),
      "button",
    );
    await settle();
    el.click();
    expect(calls).toEqual(["target", "source"]);
  });

  it("E-02 runs the source handler after a target preventDefault", async () => {
    const calls: string[] = [];
    const el = find(
      mount(
        html`<button
          @click=${(event: Event) => {
            event.preventDefault();
            calls.push("target");
          }}
          ${compose({ on: { click: () => calls.push("source") } })}
        ></button>`,
      ),
      "button",
    );
    await settle();
    el.click();
    expect(calls).toEqual(["target", "source"]);
  });

  it("E-03 forwards a source handler when the target has none", () => {
    const source = vi.fn();
    find(
      mount(html`<button ${compose({ on: { click: source } })}></button>`),
      "button",
    ).click();
    expect(source).toHaveBeenCalledOnce();
  });

  it("E-03b keeps the target handler when the source has none", () => {
    const target = vi.fn();
    find(
      mount(
        html`<button
          @click=${target}
          ${compose({ attrs: { title: "t" } })}
        ></button>`,
      ),
      "button",
    ).click();
    expect(target).toHaveBeenCalledOnce();
  });

  it("declared: E-03c a target cannot block a source handler: @click=${nothing} registers no listener", () => {
    const source = vi.fn();
    find(
      mount(
        html`<button
          @click=${nothing}
          ${compose({ on: { click: source } })}
        ></button>`,
      ),
      "button",
    ).click();
    expect(source).toHaveBeenCalledOnce();
  });

  it("E-04 treats function-valued props as ordinary properties", () => {
    const format = () => "x";
    const el = find(
      mount(html`<div ${compose({ props: { format } })}></div>`),
      "div",
    ) as HTMLElement & { format?: unknown };
    expect(el.format).toBe(format);
  });

  it("E-05 composes custom event types", () => {
    const source = vi.fn();
    const el = find(
      mount(html`<div ${compose({ on: { "x-press": source } })}></div>`),
      "div",
    );
    el.dispatchEvent(new Event("x-press"));
    expect(source).toHaveBeenCalledOnce();
  });
});

describe("class", () => {
  it("C-01 concatenates the source class before the target class", () => {
    const el = find(
      mount(html`<a class=${"target"} ${compose({ class: "source" })}></a>`),
      "a",
    );
    expect(el.getAttribute("class")).toBe("source target");
  });

  it("C-02 preserves a single non-empty class value", () => {
    const el = find(mount(html`<a ${compose({ class: "only" })}></a>`), "a");
    expect(el.getAttribute("class")).toBe("only");
  });
});

describe("style", () => {
  it("S-01 merges distinct style properties", () => {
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

  it("S-02 gives the target's inline style precedence on conflicts", () => {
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

  it("S-03 does not mutate the contributed style object", () => {
    const style = Object.freeze({ color: "red" });
    mount(html`<a style="color: blue" ${compose({ style })}></a>`);
    expect(style).toEqual({ color: "red" });
  });
});

describe("references", () => {
  it("declared: R-01…R-09 the reference is the target element itself: ref() beside compose(), or SlotComposition.target", async () => {
    const host = await hosted({ class: "c" }, html`<a></a>`);
    expect(host.slotComposition.target).toBe(find(host, "a"));
  });
});

describe("target validation", () => {
  it("V-01 an empty slot is pending, not an error", async () => {
    const host = await hosted({ class: "c" }, nothing);
    expect(host.reports).toEqual([]);
    expect(host.slotComposition.target).toBeUndefined();
  });

  it("V-02 reports multiple projected elements", async () => {
    const host = await hosted({ class: "c" }, html`<a></a><b></b>`);
    expect(host.reports[0]).toContain("found 2 element(s)");
  });

  it("V-05 composes a valid single element", async () => {
    const host = await hosted({ class: "c" }, html`<a class="own"></a>`);
    expect(find(host, "a").getAttribute("class")).toBe("c own");
  });

  it("the directive's target is always one element: it throws outside an element position", () => {
    expect(() => mount(html`<p>${compose({ class: "c" })}</p>`)).toThrow(
      TypeError,
    );
  });
});

describe("nested composition", () => {
  const draw = (calls: string[]) =>
    html`<button
      ${compose({
        class: "outer",
        attrs: { title: "outer", lang: "en" },
        style: { color: "red", padding: "1px" },
        on: { click: () => calls.push("outer") },
      })}
      ${compose({
        class: "inner",
        attrs: { title: "inner" },
        style: { color: "blue" },
        on: { click: () => calls.push("inner") },
      })}
      class="target"
      style="padding: 2px"
      @click=${() => calls.push("target")}
    ></button>`;

  it("N-01 applies attributes from outer to inner with the target winning", () => {
    const el = find(mount(draw([])), "button");
    expect(el.title).toBe("inner");
    expect(el.lang).toBe("en");
  });

  it("N-02 runs handlers from the target outward", async () => {
    const calls: string[] = [];
    const el = find(mount(draw(calls)), "button");
    await settle();
    el.click();
    expect(calls).toEqual(["target", "inner", "outer"]);
  });

  it("N-03 concatenates classes from outer to target", () => {
    expect(find(mount(draw([])), "button").getAttribute("class")).toBe(
      "outer inner target",
    );
  });

  it("N-04 merges styles from outer to target", () => {
    const el = find(mount(draw([])), "button");
    expect(el.style.color).toBe("blue");
    expect(el.style.padding).toBe("2px");
  });

  it("keeps the result across a re-render", async () => {
    const calls: string[] = [];
    const container = mount(draw(calls));
    await settle();
    rerender(container, draw(calls));
    find(container, "button").click();
    expect(calls).toEqual(["target", "inner", "outer"]);
  });
});
