/**
 * ordinary props on both sides, including an explicit
 * `undefined`, and updates on either side without re-rendering the child.
 */
import { createSignal, merge } from "solid-js";
import { describe, expect, it, vi } from "vitest";

import { composeProps } from "./index.js";
import { flush, mount, only } from "./test/fixture.js";
import { AsChild } from "./test/wrappers.js";

import type { Props } from "./test/wrappers.js";

function composed(slot: Props, target: Props) {
  return only(
    mount(() => (
      <AsChild slot={slot}>
        {(props) => <button {...composeProps(props, target)} />}
      </AsChild>
    )),
  ) as HTMLButtonElement;
}

describe("precedence", () => {
  it("lets the target win an ordinary prop", () => {
    const el = composed({ type: "button", title: "s" }, { type: "submit" });
    expect(el.type).toBe("submit");
    expect(el.title).toBe("s");
  });

  it("lets an explicit undefined on the target win", () => {
    const el = composed({ title: "s" }, { title: undefined });
    expect(el.hasAttribute("title")).toBe(false);
  });

  it("treats a function-valued prop that is not a handler key as ordinary", () => {
    const source = () => "s";
    const target = () => "t";
    const props = composeProps(
      { format: source, onclick: source },
      { format: target, onclick: target },
    );
    expect(props["format"]).toBe(target);
    expect(props["onclick"]).toBe(target);
  });

  it("updates one attribute when either side changes, without re-running the child", () => {
    const [source, setSource] = createSignal("s1");
    const [target, setTarget] = createSignal("t1");
    const render = vi.fn();
    const slot = {
      get "data-source"() {
        return source();
      },
    };
    const container = mount(() => (
      <AsChild slot={slot}>
        {(props) => {
          render();
          return (
            <a
              {...composeProps(props, {
                get "data-target"() {
                  return target();
                },
              })}
            />
          );
        }}
      </AsChild>
    ));
    const el = only(container);
    setSource("s2");
    setTarget("t2");
    flush();
    expect(only(container)).toBe(el);
    expect(el.dataset["source"]).toBe("s2");
    expect(el.dataset["target"]).toBe("t2");
    expect(render).toHaveBeenCalledOnce();
  });

  it("sees a key either side gains or loses after composeProps is called", () => {
    const slot: Props = { title: "s" };
    const target: Props = {};
    const props = composeProps(slot, target);
    slot["lang"] = "en";
    target["dir"] = "rtl";
    expect(props["lang"]).toBe("en");
    expect(Object.keys(props)).toEqual(["title", "lang", "dir"]);
    delete slot["title"];
    expect("title" in props).toBe(false);
    expect({ ...props }).toEqual({ lang: "en", dir: "rtl" });
  });

  it("does not report inherited keys as props", () => {
    const props = composeProps({ title: "s" }, {});
    expect("toString" in props).toBe(false);
    expect(props["toString"]).toBeUndefined();
  });

  it("adds an attribute when a dynamic source gains a key, without re-running the child", () => {
    const [on, setOn] = createSignal(false);
    const render = vi.fn();
    const slot = merge(() =>
      on() ? { title: "s", lang: "en" } : { title: "s" },
    );
    const container = mount(() => (
      <AsChild slot={slot}>
        {(props) => {
          render();
          return <a {...composeProps(props, { dir: "rtl" })} />;
        }}
      </AsChild>
    ));
    const el = only(container);
    expect(el.hasAttribute("lang")).toBe(false);
    setOn(true);
    flush();
    expect(only(container)).toBe(el);
    expect(el.getAttribute("lang")).toBe("en");
    expect(el.getAttribute("dir")).toBe("rtl");
    expect(render).toHaveBeenCalledOnce();
  });
});
