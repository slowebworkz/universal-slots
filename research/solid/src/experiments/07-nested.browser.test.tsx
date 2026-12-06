/**
 * Experiment 7: two composing layers. The inner layer's props are the target
 * of the outer layer, and the child is the target of both.
 */
import { createSignal } from "solid-js";
import { describe, expect, it, vi } from "vitest";

import { composeProps } from "../compose-props.js";
import { flush, mount, only } from "./fixture.js";
import { AsChild } from "./wrappers.js";

describe("07 nested composition", () => {
  it("orders class outer-first and handlers child-first, and updates each layer alone", () => {
    const order: string[] = [];
    const [outerTone, setOuterTone] = createSignal("o1");
    const [innerTone, setInnerTone] = createSignal("i1");
    const render = vi.fn();
    const outer = {
      get class() {
        return outerTone();
      },
      title: "outer",
      onClick: () => order.push("outer"),
    };
    const inner = {
      get class() {
        return innerTone();
      },
      title: "inner",
      onClick: () => order.push("inner"),
    };
    const container = mount(() => (
      <AsChild slot={outer}>
        {(fromOuter) => (
          <AsChild slot={composeProps(fromOuter, inner)}>
            {(props) => {
              render();
              const own = composeProps(props, {
                class: "child",
                onClick: () => order.push("child"),
              });
              return <button {...own} />;
            }}
          </AsChild>
        )}
      </AsChild>
    ));
    const el = only(container);
    expect(el.className).toBe("o1 i1 child");
    expect(el.title).toBe("inner");
    el.click();
    expect(order).toEqual(["child", "inner", "outer"]);

    setOuterTone("o2");
    flush();
    expect(el.className).toBe("o2 i1 child");
    setInnerTone("i2");
    flush();
    expect(el.className).toBe("o2 i2 child");
    expect(only(container)).toBe(el);
    expect(render).toHaveBeenCalledOnce();
  });

  it("produces the same props for the same contributions", () => {
    const outer = { class: "o", title: "o" };
    const inner = { class: "i" };
    const a = { ...composeProps(composeProps(outer, inner), { class: "t" }) };
    const b = { ...composeProps(composeProps(outer, inner), { class: "t" }) };
    expect(a).toEqual(b);
  });
});
