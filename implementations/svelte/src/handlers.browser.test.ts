/**
 * Handlers from both sides: order, phase, policies, identity across updates,
 * and which keys are handlers.
 */
import { describe, expect, it, vi } from "vitest";

import Composed from "./test/components/Composed.svelte";
import { composed, flush, mount, only } from "./test/fixture.js";
import { reactive } from "./test/state.svelte.js";

describe("Svelte handlers", () => {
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

describe("Svelte handler identity", () => {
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

  it("calls the current handlers after a contribution's handler changes", () => {
    const calls: string[] = [];
    const props = reactive({
      slot: { onclick: () => calls.push("source-1") },
      own: { onclick: () => calls.push("target") },
    });
    const el = only(mount(Composed, props));
    props.slot.onclick = () => calls.push("source-2");
    flush();
    el.click();
    expect(calls).toEqual(["target", "source-2"]);
  });
});

describe("Svelte handler names", () => {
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
