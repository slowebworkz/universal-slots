/**
 * The shared Slot conformance cases (lib/conformance), restated for Svelte with
 * the same IDs. Svelte has no Slot component: a wrapper hands its props to a
 * snippet, and the target spreads `composeProps(props, own)`. Handler keys are
 * lowercase (`onclick`), and element access is through attachments, not refs.
 * Where Svelte differs on purpose, the case is a `declared:` one.
 */
import { flushSync, mount as svelteMount, unmount } from "svelte";
import { createAttachmentKey } from "svelte/attachments";
import { describe, expect, it, vi } from "vitest";

import { composeProps } from "./index.js";
import Composed from "./test/components/Composed.svelte";
import Nested from "./test/components/Nested.svelte";
import { composed, mount, only } from "./test/fixture.js";

import type { Props } from "./test/fixture.js";

/** Renders a button that composes `slot` (the wrapper) with `own` (the child). */
const button = (slot: Props, own: Props = {}) =>
  composed(slot, own) as HTMLButtonElement;

/** An attachment under a fresh key, as a wrapper or a target contributes it. */
const attachment = (attach: (element: Element) => unknown): Props => ({
  [createAttachmentKey()]: attach,
});

describe("Svelte composeProps conformance", () => {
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
      expect(button({ title: "slot" }).textContent).toBe("Go");
    });

    it("forwards props to a component target that spreads them", () => {
      const el = composed(
        { title: "slot", class: "s" },
        { class: "t" },
        undefined,
        "component",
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
        { onclick: () => order.push("slot") },
        { onclick: () => order.push("child") },
      ).click();
      expect(order).toEqual(["child", "slot"]);
    });

    it("E-02 runs the slot handler after a child preventDefault", () => {
      const slot = vi.fn();
      button(
        { onclick: slot },
        { onclick: (event: Event) => event.preventDefault() },
      ).click();
      expect(slot).toHaveBeenCalledOnce();
    });

    it("E-03 forwards a slot handler when the child has none", () => {
      const slot = vi.fn();
      button({ onclick: slot }).click();
      expect(slot).toHaveBeenCalledOnce();
    });

    it("E-03b keeps a child handler when the slot has none", () => {
      const child = vi.fn();
      button({}, { onclick: child }).click();
      expect(child).toHaveBeenCalledOnce();
    });

    it("E-03c lets an undefined child handler block the slot handler", () => {
      const slot = vi.fn();
      button({ onclick: slot }, { onclick: undefined }).click();
      expect(slot).not.toHaveBeenCalled();
    });

    it("E-04 does not compose non-event function props", () => {
      const slotFormat = () => "slot";
      const childFormat = () => "child";
      const result = composeProps(
        { format: slotFormat },
        { format: childFormat },
      );
      expect(result["format"]).toBe(childFormat);
    });

    it("E-05 composes custom lowercase on… handlers", () => {
      const order: string[] = [];
      button(
        { onping: () => order.push("slot") },
        { onping: () => order.push("child") },
      ).dispatchEvent(new Event("ping"));
      expect(order).toEqual(["child", "slot"]);
    });

    it("declared: E-05 on[A-Z] callbacks are ordinary props; the child's wins", () => {
      const slot = vi.fn();
      const child = vi.fn();
      const result = composeProps(
        { onValueChange: slot },
        { onValueChange: child },
      );
      expect(result["onValueChange"]).toBe(child);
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

  describe("element access", () => {
    it("R-01 gives both sides' attachments the same element", () => {
      const slot = vi.fn();
      const child = vi.fn();
      const el = button(attachment(slot), attachment(child));
      expect(slot).toHaveBeenCalledExactlyOnceWith(el);
      expect(child).toHaveBeenCalledExactlyOnceWith(el);
    });

    it("declared: R-02/R-03 Svelte has no ref objects; element access is through attachments and bind:this", () => {
      const result = composeProps({ ref: "slot" }, { ref: "child" });
      expect(result["ref"]).toBe("child");
    });

    it("declared: R-04/R-05/R-06 an attachment's cleanup runs on unmount; it is never called with null", () => {
      const cleanup = vi.fn();
      const attach = vi.fn(() => cleanup);
      const container = document.createElement("div");
      document.body.append(container);
      const app = svelteMount(Composed, {
        target: container,
        props: { slot: attachment(attach), own: {} },
      });
      flushSync();
      expect(cleanup).not.toHaveBeenCalled();
      void unmount(app);
      flushSync();
      expect(cleanup).toHaveBeenCalledOnce();
      expect(attach).toHaveBeenCalledExactlyOnceWith(
        expect.any(HTMLButtonElement),
      );
    });

    it("declared: R-08/R-09 the same attachment under two keys runs once per key; under one key, once", () => {
      const shared = vi.fn();
      button(attachment(shared), attachment(shared));
      expect(shared).toHaveBeenCalledTimes(2);
      const once = vi.fn();
      const key = createAttachmentKey();
      button({ [key]: once }, { [key]: once });
      expect(once).toHaveBeenCalledOnce();
    });
  });

  describe("child validation", () => {
    it("declared: V-01..V-05 there is no Slot component; the consumer renders exactly one target", () => {
      expect(button({ title: "slot" }).tagName).toBe("BUTTON");
    });
  });

  describe("nested composition", () => {
    const nested = (outer: Props, inner: Props, own: Props) =>
      only(mount(Nested, { outer, inner, own }));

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
        { onclick: () => order.push("outer") },
        { onclick: () => order.push("inner") },
        { onclick: () => order.push("target") },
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

    it("N-05 gives every layer's attachment the target element", () => {
      const outer = vi.fn();
      const inner = vi.fn();
      const target = vi.fn();
      const el = nested(
        attachment(outer),
        attachment(inner),
        attachment(target),
      );
      expect(el.tagName).toBe("BUTTON");
      for (const attach of [outer, inner, target]) {
        expect(attach).toHaveBeenCalledExactlyOnceWith(el);
      }
    });
  });
});
