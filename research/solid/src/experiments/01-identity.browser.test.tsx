/**
 * Experiment 1: composing onto an element and a component target keeps the
 * element when a contribution changes, with each mechanism.
 */
import { createSignal } from "solid-js";
import { describe, expect, it, vi } from "vitest";

import { composeProps } from "../compose-props.js";
import { DomSlot } from "../dom-slot.js";
import { flush, mount, only } from "./fixture.js";
import { AsChild, Link } from "./wrappers.js";

describe("01 identity: prop composition", () => {
  it("composes onto an element and updates it in place", () => {
    const [tone, setTone] = createSignal("a");
    const render = vi.fn();
    const slot = {
      get class() {
        return `tone-${tone()}`;
      },
    };
    const container = mount(() => (
      <AsChild slot={slot}>
        {(props) => {
          render();
          return (
            <a {...composeProps(props, { href: "#t", class: "link" })}>x</a>
          );
        }}
      </AsChild>
    ));
    const before = only(container);
    expect(before.className).toBe("tone-a link");
    setTone("b");
    flush();
    expect(only(container)).toBe(before);
    expect(before.className).toBe("tone-b link");
    expect(render).toHaveBeenCalledOnce();
  });

  it("composes onto a component target that spreads its props", () => {
    const [tone, setTone] = createSignal("a");
    const slot = {
      get "data-tone"() {
        return tone();
      },
      class: "btn",
    };
    const container = mount(() => (
      <AsChild slot={slot}>
        {(props) => (
          <Link {...composeProps(props, { href: "#t", class: "link" })} />
        )}
      </AsChild>
    ));
    const before = only(container);
    expect(before.tagName).toBe("A");
    expect(before.className).toBe("btn link");
    expect(before.dataset["tone"]).toBe("a");
    setTone("b");
    flush();
    expect(only(container)).toBe(before);
    expect(before.dataset["tone"]).toBe("b");
  });
});

describe("01 identity: DOM composition", () => {
  it("composes onto a plain child element and updates it in place", () => {
    const [tone, setTone] = createSignal("a");
    const container = mount(() => (
      <DomSlot class={`tone-${tone()}`} data-x="1">
        <a href="#t" class="link">
          x
        </a>
      </DomSlot>
    ));
    const before = only(container);
    expect(before.className).toBe("tone-a link");
    expect(before.dataset["x"]).toBe("1");
    setTone("b");
    flush();
    expect(only(container)).toBe(before);
    expect(before.className).toBe("tone-b link");
  });

  it("reaches a component target's root element", () => {
    const container = mount(() => (
      <DomSlot class="btn">
        <Link href="#t" class="link" />
      </DomSlot>
    ));
    expect(only(container).className).toBe("btn link");
  });
});

describe("01 identity: platform", () => {
  it("platform: a class array is applied by token diff, so an update reorders tokens", () => {
    const [tone, setTone] = createSignal("a");
    const el = only(mount(() => <a class={[`tone-${tone()}`, "link"]} />));
    expect(el.className).toBe("tone-a link");
    setTone("b");
    flush();
    expect(el.className).toBe("link tone-b");
  });
});
