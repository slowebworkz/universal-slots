/**
 * Promoted from the feasibility experiments (research/web-components).
 * Compose onto an existing native element without changing its
 * identity; show why clone/replace techniques are rejected; reject invalid
 * target shapes.
 */
import { describe, expect, test } from "vitest";

import { composeElement } from "./index.js";
import { mount } from "./test/fixture.js";

describe("target identity", () => {
  test("composition keeps the same node, position, focus, selection and form state", () => {
    const root = mount(`<input value="hello"><button>x</button>`);
    const input = root.querySelector("input")!;
    const parent = input.parentNode;
    const next = input.nextSibling;
    input.value = "typed by user";
    input.focus();
    input.setSelectionRange(2, 5);
    (input as unknown as Record<string, unknown>).expando = 42;

    const handle = composeElement(input, {
      attrs: { "aria-label": "Name", "data-composed": true },
      class: "field",
    });

    expect(handle.target).toBe(input);
    expect(root.querySelector("input")).toBe(input);
    expect(input.parentNode).toBe(parent);
    expect(input.nextSibling).toBe(next);
    expect(document.activeElement).toBe(input);
    expect([input.selectionStart, input.selectionEnd]).toEqual([2, 5]);
    expect(input.value).toBe("typed by user");
    expect((input as unknown as Record<string, unknown>).expando).toBe(42);
    expect(input.getAttribute("aria-label")).toBe("Name");

    handle.dispose();
    expect(input.hasAttribute("aria-label")).toBe(false);
    expect(input.hasAttribute("data-composed")).toBe(false);
    expect(input.hasAttribute("class")).toBe(false);
  });

  test("platform: cloneNode loses listeners, expandos, focus and custom-element internal state", () => {
    const tag = `x-counter-${Math.random().toString(36).slice(2, 8)}`;
    customElements.define(
      tag,
      class extends HTMLElement {
        count = 0;
      },
    );
    const root = mount(`<button>b</button><${tag}></${tag}>`);
    const button = root.querySelector("button")!;
    const counter = root.querySelector(tag) as HTMLElement & { count: number };
    let clicks = 0;
    button.addEventListener("click", () => (clicks += 1));
    (button as unknown as Record<string, unknown>).expando = 1;
    counter.count = 5;
    button.focus();

    const buttonClone = button.cloneNode(true) as HTMLButtonElement;
    const counterClone = counter.cloneNode(true) as typeof counter;
    button.replaceWith(buttonClone);
    counter.replaceWith(counterClone);
    buttonClone.click();

    expect(clicks).toBe(0);
    expect((buttonClone as unknown as Record<string, unknown>).expando).toBe(
      undefined,
    );
    expect(document.activeElement).not.toBe(buttonClone);
    expect(counterClone.count).toBe(0);
  });

  test.each([
    ["text node", () => document.createTextNode("t")],
    ["comment", () => document.createComment("c")],
    ["fragment", () => document.createDocumentFragment()],
    ["NodeList", () => mount("<a></a><b></b>").childNodes],
    ["array of elements", () => [document.createElement("a")]],
    ["null", () => null],
    ["undefined", () => undefined],
  ])("rejects a %s target", (_name, make) => {
    expect(() => composeElement(make(), { attrs: { title: "t" } })).toThrow(
      TypeError,
    );
  });

  test("accepts an element from another realm (iframe)", async () => {
    const root = mount();
    const iframe = document.createElement("iframe");
    root.append(iframe);
    const foreignDoc = iframe.contentDocument!;
    const el = foreignDoc.createElement("button");
    foreignDoc.body.append(el);
    expect(el instanceof Element).toBe(false);

    const handle = composeElement(el, { attrs: { title: "cross-realm" } });
    expect(el.getAttribute("title")).toBe("cross-realm");
    handle.dispose();
    expect(el.hasAttribute("title")).toBe(false);
  });
});
