/**
 * Experiment 4: handlers from both sides, with each mechanism, and handler
 * names.
 */
import { describe, expect, it, vi } from "vitest";

import Attached from "./components/Attached.svelte";
import Composed from "./components/Composed.svelte";
import { flush, mount, only } from "./fixture.js";
import { reactive } from "./state.svelte.js";

import type { SvelteCompositionOptions } from "../compose-props.js";

type Props = Record<string, unknown>;

function composed(
  slot: Props,
  own: Props,
  options?: SvelteCompositionOptions,
  target: "element" | "component" | "callback" = "element",
) {
  return only(
    mount(Composed, { slot, own, target, ...(options ? { options } : {}) }),
  );
}

function attached(slot: Props, own: Props) {
  return only(mount(Attached, { slot, own }));
}

describe("04 handlers: prop composition", () => {
  it("runs a delegated target handler, then the source", () => {
    const order: string[] = [];
    composed(
      { onclick: () => order.push("source") },
      { onclick: () => order.push("target") },
    ).click();
    expect(order).toEqual(["target", "source"]);
  });

  it("runs a non-delegated handler target first", () => {
    const order: string[] = [];
    composed(
      { onping: () => order.push("source") },
      { onping: () => order.push("target") },
    ).dispatchEvent(new Event("ping"));
    expect(order).toEqual(["target", "source"]);
  });

  it("runs a capture handler target first, in the capture phase", () => {
    const order: string[] = [];
    const el = composed(
      {
        onclickcapture: (e: Event) =>
          order.push(`source:${String(e.eventPhase)}`),
      },
      {
        onclickcapture: (e: Event) =>
          order.push(`target:${String(e.eventPhase)}`),
      },
    );
    const child = document.createElement("span");
    el.append(child);
    child.click();
    expect(order).toEqual(["target:1", "source:1"]);
  });

  it("runs an identical function once", () => {
    const handler = vi.fn();
    composed({ onclick: handler }, { onclick: handler }).click();
    expect(handler).toHaveBeenCalledOnce();
  });

  it("runs both on a spreading component's root, target first", () => {
    const order: string[] = [];
    composed(
      { onclick: () => order.push("source") },
      { onclick: () => order.push("target") },
      undefined,
      "component",
    ).click();
    expect(order).toEqual(["target", "source"]);
  });

  it("limitation: stopImmediatePropagation in the target does not stop the source (one composed function)", () => {
    const source = vi.fn();
    composed(
      { onclick: source },
      { onclick: (event: Event) => event.stopImmediatePropagation() },
    ).click();
    expect(source).toHaveBeenCalledOnce();
  });

  it("skips the source after preventDefault under skip-source-on-default-prevented", () => {
    const source = vi.fn();
    composed(
      { onclick: source },
      { onclick: (event: Event) => event.preventDefault() },
      { eventPolicy: "skip-source-on-default-prevented" },
    ).click();
    expect(source).not.toHaveBeenCalled();
  });

  it("skips a non-delegated source after preventDefault under skip-source-on-default-prevented", () => {
    const source = vi.fn();
    composed(
      { onping: source },
      { onping: (event: Event) => event.preventDefault() },
      { eventPolicy: "skip-source-on-default-prevented" },
    ).dispatchEvent(new Event("ping", { cancelable: true }));
    expect(source).not.toHaveBeenCalled();
  });
});

describe("04 handlers: identity", () => {
  it("platform: an inline composeProps makes a new handler on every update, and Svelte does not re-bind it", () => {
    const add = vi.spyOn(HTMLButtonElement.prototype, "addEventListener");
    try {
      const calls: string[] = [];
      const props = reactive({
        slot: { title: "a", onping: () => calls.push("source") },
        own: { onping: () => calls.push("target") },
      });
      const el = only(mount(Composed, props));
      const bindsAtMount = add.mock.calls.filter(
        ([type]) => type === "ping",
      ).length;
      props.slot.title = "b";
      flush();
      props.slot.title = "c";
      flush();
      expect(el.title).toBe("c");
      expect(add.mock.calls.filter(([type]) => type === "ping").length).toBe(
        bindsAtMount,
      );
      el.dispatchEvent(new Event("ping"));
      expect(calls).toEqual(["target", "source"]);
    } finally {
      add.mockRestore();
    }
  });
});

describe("04 handlers: names", () => {
  it("limitation: a camelCase onClick is an ordinary prop: it is kept beside onclick and never runs for a click", () => {
    const camel = vi.fn();
    const lower = vi.fn();
    const el = composed({ onClick: camel }, { onclick: lower });
    el.click();
    expect(lower).toHaveBeenCalledOnce();
    expect(camel).not.toHaveBeenCalled();
    el.dispatchEvent(new Event("Click"));
    expect(camel).toHaveBeenCalledOnce();
  });

  it("limitation: a camelCase onClick on both sides is not chained: the target's wins", () => {
    const source = vi.fn();
    const target = vi.fn();
    composed({ onClick: source }, { onClick: target }).dispatchEvent(
      new Event("Click"),
    );
    expect(target).toHaveBeenCalledOnce();
    expect(source).not.toHaveBeenCalled();
  });

  it("passes a component's own on-prefixed callback through: the target's wins", () => {
    const source = vi.fn();
    const target = vi.fn();
    composed(
      { onValueChange: source },
      { onValueChange: target },
      undefined,
      "callback",
    ).click();
    expect(target).toHaveBeenCalledWith("next");
    expect(source).not.toHaveBeenCalled();
  });
});

describe("04 handlers: attachment composition", () => {
  it("mismatch: a source listener on the element runs before the target's delegated handler", () => {
    const order: string[] = [];
    attached(
      { onclick: () => order.push("source") },
      { onclick: () => order.push("target") },
    ).click();
    expect(order).toEqual(["source", "target"]);
  });

  it("mismatch: the target's stopPropagation cannot stop a source listener that already ran", () => {
    const source = vi.fn();
    attached(
      { onclick: source },
      { onclick: (event: Event) => event.stopPropagation() },
    ).click();
    expect(source).toHaveBeenCalledOnce();
  });

  it("keeps target-first order for a non-delegated event", () => {
    const order: string[] = [];
    attached(
      { onping: () => order.push("source") },
      { onping: () => order.push("target") },
    ).dispatchEvent(new Event("ping"));
    expect(order).toEqual(["target", "source"]);
  });
});
