/**
 * The shared Slot conformance cases (lib/conformance), restated for Solid with
 * the same IDs. Solid has no Slot component: a wrapper hands its props to a
 * render function, and the target spreads `composeProps(props, own)`. Where
 * Solid differs on purpose, the case is a `declared:` one.
 */
import { describe, expect, it, vi } from "vitest";

import { composeProps } from "./index.js";
import { mount, only } from "./test/fixture.js";
import { AsChild } from "./test/wrappers.js";

import type { Props } from "./test/wrappers.js";

/** Renders a button that composes `slot` (the wrapper) with `own` (the child). */
function button(slot: Props, own: Props = {}): HTMLButtonElement {
  return only(
    mount(() => (
      <AsChild slot={slot}>
        {(props) => {
          const composed = composeProps(props, own);
          return <button {...composed}>target</button>;
        }}
      </AsChild>
    )),
  ) as HTMLButtonElement;
}

describe("Solid composeProps conformance", () => {
  describe("prop precedence", () => {
    it("P-01 forwards a slot prop absent from the child", () => {
      expect(button({ title: "from-slot" }).title).toBe("from-slot");
    });

    it("P-02 lets the child win for an ordinary conflicting prop", () => {
      expect(button({ title: "slot" }, { title: "child" }).title).toBe("child");
    });

    it("P-03 preserves an explicit child false value", () => {
      expect(button({ disabled: true }, { disabled: false }).disabled).toBe(
        false,
      );
    });

    it("P-04a lets a child undefined override the slot", () => {
      expect(
        button({ title: "slot" }, { title: undefined }).hasAttribute("title"),
      ).toBe(false);
    });

    it("P-05 preserves the child element's own children", () => {
      expect(button({ title: "slot" }).textContent).toBe("target");
    });

    it("forwards props to a component target that spreads them", () => {
      const Inner = (props: Props) => <a data-testid="target" {...props} />;
      const el = only(
        mount(() => (
          <AsChild slot={{ title: "slot", class: "s" }}>
            {(props) => {
              const composed = composeProps(props, { class: "t" });
              return <Inner {...composed} />;
            }}
          </AsChild>
        )),
      );
      expect(el.tagName).toBe("A");
      expect(el.title).toBe("slot");
      expect(el.className).toBe("s t");
    });
  });

  describe("event handlers", () => {
    it("E-01 invokes the child handler before the slot handler", () => {
      const order: string[] = [];
      button(
        { onClick: () => order.push("slot") },
        { onClick: () => order.push("child") },
      ).click();
      expect(order).toEqual(["child", "slot"]);
    });

    it("E-02 runs the slot handler after a child preventDefault", () => {
      const slot = vi.fn();
      button(
        { onClick: slot },
        { onClick: (event: Event) => event.preventDefault() },
      ).click();
      expect(slot).toHaveBeenCalledOnce();
    });

    it("E-03 forwards a slot handler when the child has none", () => {
      const slot = vi.fn();
      button({ onClick: slot }).click();
      expect(slot).toHaveBeenCalledOnce();
    });

    it("E-03b keeps a child handler when the slot has none", () => {
      const child = vi.fn();
      button({}, { onClick: child }).click();
      expect(child).toHaveBeenCalledOnce();
    });

    it("E-03c lets an undefined child handler block the slot handler", () => {
      const slot = vi.fn();
      button({ onClick: slot }, { onClick: undefined }).click();
      expect(slot).not.toHaveBeenCalled();
    });

    it("E-04 does not compose non-event function props", () => {
      const slotFormat = () => "slot";
      const childFormat = () => "child";
      const composed = composeProps(
        { format: slotFormat },
        { format: childFormat },
      );
      expect(composed["format"]).toBe(childFormat);
    });

    it("E-05 composes custom on[A-Z] callbacks", () => {
      const order: string[] = [];
      const composed = composeProps(
        { onValueChange: (value: string) => order.push(`slot:${value}`) },
        { onValueChange: (value: string) => order.push(`child:${value}`) },
      );
      (composed["onValueChange"] as (value: string) => void)("x");
      expect(order).toEqual(["child:x", "slot:x"]);
    });
  });

  describe("class", () => {
    it("C-01 concatenates the slot class before the child class", () => {
      expect(button({ class: "slot" }, { class: "child" }).className).toBe(
        "slot child",
      );
    });

    it("C-02 preserves a single non-empty class value", () => {
      expect(button({ class: "" }, { class: "child" }).className).toBe("child");
      expect(button({ class: "slot" }, { class: "" }).className).toBe("slot");
    });
  });

  describe("style", () => {
    it("S-01 merges distinct style keys", () => {
      const el = button(
        { style: { color: "red" } },
        { style: { padding: "4px" } },
      );
      expect(el.style.color).toBe("red");
      expect(el.style.padding).toBe("4px");
    });

    it("S-02 gives child style precedence on conflicts", () => {
      expect(
        button({ style: { color: "red" } }, { style: { color: "blue" } }).style
          .color,
      ).toBe("blue");
    });

    it("S-03 does not mutate either style object", () => {
      const slotStyle = { color: "red" };
      const childStyle = { padding: "4px" };
      button({ style: slotStyle }, { style: childStyle });
      expect(slotStyle).toEqual({ color: "red" });
      expect(childStyle).toEqual({ padding: "4px" });
    });
  });

  describe("refs", () => {
    it("R-01 gives function refs the same element", () => {
      const slot = vi.fn();
      const child = vi.fn();
      const el = button({ ref: slot }, { ref: child });
      expect(slot).toHaveBeenCalledExactlyOnceWith(el);
      expect(child).toHaveBeenCalledExactlyOnceWith(el);
    });

    it("declared: R-02/R-03 Solid has no ref objects; refs are functions", () => {
      const slot = vi.fn();
      const el = button({ ref: slot }, { ref: [vi.fn()] });
      expect(slot).toHaveBeenCalledWith(el);
    });

    it("declared: R-04/R-06 Solid calls a ref once per element and never with null", () => {
      const slot = vi.fn();
      button({ ref: slot });
      expect(
        slot.mock.calls.every(([value]) => value instanceof HTMLButtonElement),
      ).toBe(true);
    });

    it("declared: R-05 a cleanup function returned by a ref is ignored", () => {
      const cleanup = vi.fn();
      button({ ref: () => cleanup });
      expect(cleanup).not.toHaveBeenCalled();
    });

    it("declared: R-08/R-09 the same ref on both sides is called once per side", () => {
      const shared = vi.fn();
      button({ ref: shared }, { ref: shared });
      expect(shared).toHaveBeenCalledTimes(2);
    });
  });

  describe("child validation", () => {
    it("declared: V-01..V-05 there is no Slot component; the consumer renders exactly one target", () => {
      expect(button({ title: "slot" }).tagName).toBe("BUTTON");
    });
  });

  describe("nested composition", () => {
    function nested(outer: Props, inner: Props, own: Props): HTMLButtonElement {
      return only(
        mount(() => (
          <AsChild slot={outer}>
            {(fromOuter) => {
              const innerSlot = composeProps(fromOuter, inner);
              return (
                <AsChild slot={innerSlot}>
                  {(props) => {
                    const composed = composeProps(props, own);
                    return <button {...composed} />;
                  }}
                </AsChild>
              );
            }}
          </AsChild>
        )),
      ) as HTMLButtonElement;
    }

    it("N-01 applies ordinary props from outer to inner with the target winning", () => {
      expect(
        nested({ title: "outer", lang: "en" }, { title: "inner" }, {}).title,
      ).toBe("inner");
      expect(
        nested({ title: "outer" }, { title: "inner" }, { title: "target" })
          .title,
      ).toBe("target");
    });

    it("N-02 runs handlers from the target outward", () => {
      const order: string[] = [];
      nested(
        { onClick: () => order.push("outer") },
        { onClick: () => order.push("inner") },
        { onClick: () => order.push("target") },
      ).click();
      expect(order).toEqual(["target", "inner", "outer"]);
    });

    it("N-03 concatenates classes from outer to target", () => {
      expect(
        nested({ class: "outer" }, { class: "inner" }, { class: "target" })
          .className,
      ).toBe("outer inner target");
    });

    it("N-04 merges styles from outer to target", () => {
      const el = nested(
        { style: { color: "red", margin: "1px" } },
        { style: { color: "green", padding: "2px" } },
        { style: { color: "blue" } },
      );
      expect(el.style.color).toBe("blue");
      expect(el.style.margin).toBe("1px");
      expect(el.style.padding).toBe("2px");
    });

    it("N-05 calls refs from every layer with the target", () => {
      const order: string[] = [];
      const record = (name: string) => (element: Element) => {
        expect(element.tagName).toBe("BUTTON");
        order.push(name);
      };
      nested(
        { ref: record("outer") },
        { ref: record("inner") },
        { ref: record("target") },
      );
      expect(order).toEqual(["target", "inner", "outer"]);
    });
  });
});
