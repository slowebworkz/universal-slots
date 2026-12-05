/**
 * Experiment 2: which children DOM composition can compose onto. `children()`
 * resolves the slot to DOM nodes; the prototype composes only when exactly one
 * element results.
 */
import { For, Show, createSignal } from "solid-js";
import { describe, expect, it } from "vitest";

import { DomSlot } from "../dom-slot.js";
import { flush, mount, only } from "./fixture.js";

describe("02 child shapes (DOM composition)", () => {
  it("platform: a <For> with one item resolves to one element", () => {
    const el = only(
      mount(() => (
        <DomSlot class="s">
          <For each={["a"]}>{(item) => <a class={item} />}</For>
        </DomSlot>
      )),
    );
    expect(el.className).toBe("s a");
  });

  it("platform: a false <Show> resolves to nothing", () => {
    const container = mount(() => (
      <DomSlot class="s">
        <Show when={false}>
          <a />
        </Show>
      </DomSlot>
    ));
    expect(container.children).toHaveLength(0);
  });

  it("platform: two elements resolve to two nodes, which a Slot must reject", () => {
    const container = mount(() => (
      <DomSlot class="s">
        <a />
        <b />
      </DomSlot>
    ));
    expect([...container.children].map((el) => el.className)).toEqual(["", ""]);
  });

  it("releases the old element and composes the new one when the child switches", () => {
    const [first, setFirst] = createSignal(true);
    const container = mount(() => (
      <DomSlot class="s" data-x="1">
        <Show when={first()} fallback={<b class="second" />}>
          <a class="first" />
        </Show>
      </DomSlot>
    ));
    const old = only(container);
    expect(old.className).toBe("s first");
    setFirst(false);
    flush();
    const next = only(container);
    expect(next.tagName).toBe("B");
    expect(next.className).toBe("s second");
    expect(next.dataset["x"]).toBe("1");
    expect(old.className).toBe("first");
    expect(old.hasAttribute("data-x")).toBe(false);
  });
});
