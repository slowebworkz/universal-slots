/**
 * the target's refs alongside the composing ref.
 */
import { Show, createSignal } from "solid-js";
import { describe, expect, it, vi } from "vitest";

import { composeProps } from "./index.js";
import { flush, mount, only } from "./test/fixture.js";
import { AsChild, Link } from "./test/wrappers.js";

describe("refs", () => {
  it("calls the target's and the source's function refs with the element, target first", () => {
    const order: string[] = [];
    const seen: Element[] = [];
    const record = (name: string) => (el: Element) => {
      order.push(name);
      seen.push(el);
    };
    const el = only(
      mount(() => (
        <AsChild slot={{ ref: record("source") }}>
          {(props) => <a {...composeProps(props, { ref: record("target") })} />}
        </AsChild>
      )),
    );
    expect(order).toEqual(["target", "source"]);
    expect(seen).toEqual([el, el]);
  });

  it("calls a ref once when it reaches the element more than once", () => {
    const shared = vi.fn();
    const other = vi.fn();
    const el = only(
      mount(() => (
        <AsChild slot={composeProps({ ref: shared }, { ref: other })}>
          {(props) => (
            <a {...composeProps(props, { ref: [shared, [other, shared]] })} />
          )}
        </AsChild>
      )),
    );
    expect(shared).toHaveBeenCalledExactlyOnceWith(el);
    expect(other).toHaveBeenCalledExactlyOnceWith(el);
  });

  it("returns the ref itself when both sides carry the same ref", () => {
    const shared = vi.fn();
    expect(composeProps({ ref: shared }, { ref: shared })["ref"]).toBe(shared);
    expect(composeProps({ ref: shared }, { ref: [shared] })["ref"]).toBe(
      shared,
    );
  });

  it("composes 2.0 directive factories in a ref array", () => {
    const tooltip = (text: string) => (el: Element) =>
      el.setAttribute("data-tip", text);
    const focusable = (el: Element) => el.setAttribute("tabindex", "0");
    const el = only(
      mount(() => (
        <AsChild slot={{ ref: tooltip("save") }}>
          {(props) => <a {...composeProps(props, { ref: [focusable] })} />}
        </AsChild>
      )),
    );
    expect(el.dataset["tip"]).toBe("save");
    expect(el.getAttribute("tabindex")).toBe("0");
  });

  it("keeps a compiled variable ref written on the element beside the spread", () => {
    // The Solid compiler assigns this from ref={own}; ESLint cannot see that.
    // eslint-disable-next-line no-unassigned-vars
    let own: HTMLAnchorElement | undefined;
    const source = vi.fn();
    const el = only(
      mount(() => (
        <AsChild slot={{ ref: source }}>
          {(props) => <a {...composeProps(props, {})} ref={own} />}
        </AsChild>
      )),
    );
    expect(own).toBe(el);
    expect(source).toHaveBeenCalledWith(el);
  });

  it("reaches a component target's root through its spread", () => {
    const source = vi.fn();
    const target = vi.fn();
    const el = only(
      mount(() => (
        <AsChild slot={{ ref: source }}>
          {(props) => <Link {...composeProps(props, { ref: target })} />}
        </AsChild>
      )),
    );
    expect(target).toHaveBeenCalledWith(el);
    expect(source).toHaveBeenCalledWith(el);
  });

  it("platform: a ref is called once per element and never with null", () => {
    const [first, setFirst] = createSignal(true);
    const source = vi.fn();
    const container = mount(() => (
      <AsChild slot={{ ref: source }}>
        {(props) => (
          <Show when={first()} fallback={<b {...composeProps(props, {})} />}>
            <a {...composeProps(props, {})} />
          </Show>
        )}
      </AsChild>
    ));
    const old = only(container);
    setFirst(false);
    flush();
    const next = only(container);
    expect(source.mock.calls).toEqual([[old], [next]]);
  });
});
