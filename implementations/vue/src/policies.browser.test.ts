/**
 * Custom policies and `composeVNode` input validation.
 */
import { describe, expect, it, vi } from "vitest";
import { createCommentVNode, createTextVNode, defineComponent, h } from "vue";

import { composeVNode, mergeVueProps } from "./index.js";
import { mount, only } from "./test/fixture.js";

describe("Vue custom policies", () => {
  it("passes Vue's raw class values to a custom mergeClass", () => {
    const mergeClass = vi.fn(() => "merged");
    mergeVueProps(
      { class: ["a", { b: true }] },
      { class: { c: true } },
      { mergeClass },
    );
    expect(mergeClass).toHaveBeenCalledWith(["a", { b: true }], { c: true });
  });

  it("applies a custom mergeEvent when either side is a listener array", () => {
    const order: string[] = [];
    const sourceFirst =
      (
        source: (...args: never[]) => unknown,
        target: (...args: never[]) => unknown,
      ) =>
      (...args: never[]) => {
        source(...args);
        target(...args);
      };
    const button = only(
      mount(
        defineComponent({
          render: () =>
            composeVNode(
              h("button", {
                onClick: [() => order.push("t1"), () => order.push("t2")],
              }),
              { onClick: () => order.push("s") },
              { mergeEvent: sourceFirst },
            ),
        }),
      ),
    ) as HTMLElement;
    button.click();
    expect(order).toEqual(["s", "t1", "t2"]);
  });

  it("skips source listeners in an array under skip-source-on-default-prevented", () => {
    const source = vi.fn();
    const button = only(
      mount(
        defineComponent({
          render: () =>
            composeVNode(
              h("button", {
                onClick: (event: Event) => event.preventDefault(),
              }),
              { onClick: [source, source] },
              { eventPolicy: "skip-source-on-default-prevented" },
            ),
        }),
      ),
    ) as HTMLElement;
    button.click();
    expect(source).not.toHaveBeenCalled();
  });

  it("ignores unknown option keys", () => {
    const merged = mergeVueProps(
      { onClick: () => "s", title: "s" },
      { title: "t" },
      { isEventHandler: () => false } as never,
    );
    expect(merged["title"]).toBe("t");
    expect(typeof merged["onClick"]).toBe("function");
  });
});

describe("composeVNode input", () => {
  it.each([
    ["a comment", () => createCommentVNode("v-if", true)],
    ["text", () => createTextVNode("label")],
    ["a non-VNode", () => ({ type: "button" })],
  ])("rejects %s", (_name, make) => {
    expect(() => composeVNode(make() as never, { title: "x" })).toThrow(
      TypeError,
    );
  });

  it("does not mutate the target VNode or its props", () => {
    const props = { title: "t", class: "t" };
    const target = h("a", props);
    const clone = composeVNode(target, { class: "s", "data-x": "1" });
    expect(clone).not.toBe(target);
    expect(target.props).toBe(props);
    expect(props).toEqual({ title: "t", class: "t" });
  });
});
