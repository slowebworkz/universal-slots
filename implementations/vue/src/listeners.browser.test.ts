/**
 * Listeners: target first, then source; an identical function runs once;
 * arrays, modifier suffixes, declared emits and fallthrough.
 */
import { describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";

import { Slot, mergeVueProps } from "./index.js";
import { afterAttach, mount, only } from "./test/fixture.js";

function clickTarget(
  source: Record<string, unknown>,
  target: Record<string, unknown>,
  slotProps: Record<string, unknown> = {},
): HTMLElement {
  return only(
    mount(
      defineComponent({
        render: () =>
          h(Slot, { ...source, ...slotProps }, () => h("button", target, "x")),
      }),
    ),
  ) as HTMLElement;
}

describe("Vue listeners", () => {
  it("runs the target listener, then the source listener", () => {
    const calls: string[] = [];
    clickTarget(
      { onClick: () => calls.push("source") },
      { onClick: () => calls.push("target") },
    ).click();
    expect(calls).toEqual(["target", "source"]);
  });

  it("runs an identical function once", () => {
    const shared = vi.fn();
    clickTarget({ onClick: shared }, { onClick: shared }).click();
    expect(shared).toHaveBeenCalledTimes(1);
  });

  it("merges listener arrays from either side, target first, without duplicates", () => {
    const calls: string[] = [];
    const t1 = () => calls.push("t1");
    const t2 = () => calls.push("t2");
    const s1 = () => calls.push("s1");
    clickTarget({ onClick: [s1, t2] }, { onClick: [t1, t2] }).click();
    expect(calls).toEqual(["t1", "t2", "s1"]);
  });

  it("merges a listener array that Core alone would leave to the target", async () => {
    const { mergeCompositionProps } = await import("@universal-slots/core");
    const source = vi.fn();
    const target = vi.fn();
    const merged = mergeCompositionProps(
      { onClick: source },
      { onClick: [target] },
      { isEventHandler: (k) => /^on[^a-z]/.test(k) },
    );
    expect(merged["onClick"]).toEqual([target]);
    expect(
      mergeVueProps({ onClick: source }, { onClick: [target] })["onClick"],
    ).toEqual([target, source]);
  });

  it("a target's stopImmediatePropagation() stops the source listener", () => {
    const source = vi.fn();
    clickTarget(
      { onClick: source },
      { onClick: (e: Event) => e.stopImmediatePropagation() },
    ).click();
    expect(source).not.toHaveBeenCalled();
  });

  it("chain: a target's preventDefault() does not stop the source", () => {
    const source = vi.fn();
    clickTarget(
      { onClick: source },
      { onClick: (e: Event) => e.preventDefault() },
    ).click();
    expect(source).toHaveBeenCalledTimes(1);
  });

  it("skip-source-on-default-prevented skips the source after preventDefault()", () => {
    const source = vi.fn();
    clickTarget(
      { onClick: source },
      { onClick: (e: Event) => e.preventDefault() },
      { composition: { eventPolicy: "skip-source-on-default-prevented" } },
    ).click();
    expect(source).not.toHaveBeenCalled();
  });

  it("limitation: onClick and onClickOnce are separate listeners, not one chain", async () => {
    const calls: string[] = [];
    const button = clickTarget(
      { onClick: () => calls.push("source") },
      { onClickOnce: () => calls.push("target-once") },
    );
    await afterAttach();
    button.click();
    button.click();
    expect(calls.filter((c) => c === "target-once")).toHaveLength(1);
    expect(calls.filter((c) => c === "source")).toHaveLength(2);
  });

  it("a declared emit on a component target receives the merged chain in order", () => {
    const calls: string[] = [];
    const Picker = defineComponent({
      emits: ["pick"],
      setup:
        (_, { emit }) =>
        () =>
          h("button", { onClick: () => emit("pick", "v") }),
    });
    const button = only(
      mount(
        defineComponent({
          render: () =>
            h(Slot, { onPick: (v: string) => calls.push(`source:${v}`) }, () =>
              h(Picker, { onPick: (v: string) => calls.push(`target:${v}`) }),
            ),
        }),
      ),
    ) as HTMLElement;
    button.click();
    expect(calls).toEqual(["target:v", "source:v"]);
  });

  it("limitation: skip-source-on-default-prevented cannot apply to an emit without an Event", () => {
    const source = vi.fn();
    const Picker = defineComponent({
      emits: ["pick"],
      setup:
        (_, { emit }) =>
        () =>
          h("button", { onClick: () => emit("pick", "v") }),
    });
    const button = only(
      mount(
        defineComponent({
          render: () =>
            h(
              Slot,
              {
                onPick: source,
                composition: {
                  eventPolicy: "skip-source-on-default-prevented",
                },
              },
              () => h(Picker, { onPick: () => undefined }),
            ),
        }),
      ),
    ) as HTMLElement;
    button.click();
    expect(source).toHaveBeenCalledWith("v");
  });

  it("an undeclared listener on a component target falls through to its root, target first", () => {
    const calls: string[] = [];
    const Plain = defineComponent({ setup: () => () => h("button", "x") });
    const button = only(
      mount(
        defineComponent({
          render: () =>
            h(Slot, { onClick: () => calls.push("source") }, () =>
              h(Plain, { onClick: () => calls.push("target") }),
            ),
        }),
      ),
    ) as HTMLElement;
    button.click();
    expect(calls).toEqual(["target", "source"]);
  });

  it("leaves a function-valued ordinary prop alone", () => {
    const format = () => "s";
    const ownFormat = () => "t";
    expect(mergeVueProps({ format }, { format: ownFormat })["format"]).toBe(
      ownFormat,
    );
  });
});
