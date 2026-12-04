/**
 * Promoted from the feasibility experiments (research/web-components).
 * Property-only and attribute-backed values, aria-*, data-*,
 * booleans, objects and explicit undefined.
 */
import { describe, expect, test } from "vitest";

import { composeElement } from "./index.js";
import { mount } from "./test/fixture.js";

describe("attributes", () => {
  test("aria-* and data-* booleans serialize as strings; false is not absence", () => {
    const el = mount(`<button></button>`).firstElementChild!;
    composeElement(el, {
      attrs: {
        "aria-pressed": false,
        "aria-expanded": true,
        "data-active": false,
      },
    });
    expect(el.getAttribute("aria-pressed")).toBe("false");
    expect(el.getAttribute("aria-expanded")).toBe("true");
    expect(el.getAttribute("data-active")).toBe("false");
  });

  test("presence booleans: true sets an empty attribute, false contributes nothing", () => {
    const el = mount(`<button disabled></button>`)
      .firstElementChild as HTMLButtonElement;
    composeElement(el, { attrs: { hidden: true, disabled: false } });
    expect(el.getAttribute("hidden")).toBe("");
    expect(el.hidden).toBe(true);
    // Source `false` never removes a target attribute.
    expect(el.disabled).toBe(true);
  });

  test("a present target attribute wins, including an empty value", () => {
    const el = mount(`<a title="" href="/t"></a>`).firstElementChild!;
    composeElement(el, { attrs: { title: "src", href: "/src", rel: "next" } });
    expect(el.getAttribute("title")).toBe("");
    expect(el.getAttribute("href")).toBe("/t");
    expect(el.getAttribute("rel")).toBe("next");
  });

  test("object values are rejected as attributes", () => {
    const el = mount(`<div></div>`).firstElementChild!;
    expect(() =>
      composeElement(el, { attrs: { "data-x": {} as unknown as string } }),
    ).toThrow(TypeError);
  });

  test("an inner layer's explicit undefined blocks an outer layer's value", () => {
    const el = mount(`<div></div>`).firstElementChild!;
    composeElement(el, { attrs: { title: "outer" } });
    composeElement(el, { attrs: { title: undefined } });
    expect(el.hasAttribute("title")).toBe(false);
  });

  test("platform: the DOM cannot represent a target's explicit undefined", () => {
    const el = mount(`<div></div>`).firstElementChild as HTMLElement;
    el.title = undefined as unknown as string;
    // Reflection stringifies; "present with undefined" is not a DOM state.
    expect(el.getAttribute("title")).toBe("undefined");
  });
});

describe("properties", () => {
  test("object values keep identity; property-only values are not reflected", () => {
    const el = mount(`<input>`).firstElementChild as HTMLInputElement;
    const config = { a: 1 };
    composeElement(el, { props: { config, indeterminate: true } });
    expect((el as unknown as { config: unknown }).config).toBe(config);
    expect(el.indeterminate).toBe(true);
    expect(el.hasAttribute("indeterminate")).toBe(false);
  });

  test("an own instance property set by the target wins", () => {
    const el = mount(`<div></div>`).firstElementChild as HTMLElement & {
      model?: unknown;
    };
    el.model = "target";
    composeElement(el, { props: { model: "src" } });
    expect(el.model).toBe("target");
  });

  test("limitation: an IDL default is indistinguishable from an owner-set value", () => {
    const el = mount(`<input>`).firstElementChild as HTMLInputElement;
    el.value = ""; // owner explicitly sets the same value as the default
    composeElement(el, { props: { value: "src" } });
    // Target-wins cannot be enforced; the source value is applied.
    expect(el.value).toBe("src");
  });

  test("dispose restores a property only if nobody changed it since", () => {
    const a = mount(`<input><input>`);
    const [first, second] = a.querySelectorAll("input");
    const h1 = composeElement(first!, { props: { placeholder: "src" } });
    const h2 = composeElement(second!, { props: { placeholder: "src" } });
    second!.placeholder = "owner";
    h1.dispose();
    h2.dispose();
    expect(first!.placeholder).toBe("");
    expect(second!.placeholder).toBe("owner");
  });

  test("onclick in props is an ordinary property, not an event contribution", () => {
    const el = mount(`<button></button>`)
      .firstElementChild as HTMLButtonElement;
    const calls: string[] = [];
    el.onclick = () => calls.push("target");
    // `onclick` is an IDL accessor, so target presence is not observable: the
    // source replaces the target's handler. Contributions must use `on`.
    composeElement(el, { props: { onclick: () => calls.push("source") } });
    el.click();
    expect(calls).toEqual(["source"]);
  });
});
