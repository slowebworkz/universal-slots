/**
 * Experiment 2: which default-slot contents are a valid single target.
 * Comments (template comments, a false `v-if`) are skipped; fragments are
 * unwrapped; anything else that is not exactly one element or component is
 * rejected.
 */
import { describe, expect, it } from "vitest";
import {
  Comment,
  Fragment,
  createCommentVNode,
  createTextVNode,
  defineComponent,
  h,
} from "vue";
import type { VNodeArrayChildren } from "vue";

import {
  InvalidSlotTargetError,
  Slot,
  resolveSlotTarget,
} from "../compose-vnode.js";
import { mount, only, warnings } from "./fixture.js";

const anchor = () => h("a", { href: "/" }, "x");

describe("02 slot shapes", () => {
  it("skips a false v-if placeholder and a template comment", () => {
    const children: VNodeArrayChildren = [
      createCommentVNode("v-if", true),
      createCommentVNode(" a template comment "),
      anchor(),
    ];
    expect(resolveSlotTarget(children)?.type).toBe("a");
  });

  it("platform: a false v-if is a Comment VNode, so validation must not count it", () => {
    expect(createCommentVNode("v-if", true).type).toBe(Comment);
  });

  it("unwraps a fragment (v-for or <template>) with one element", () => {
    expect(resolveSlotTarget([h(Fragment, null, [anchor()])])?.type).toBe("a");
  });

  it("ignores whitespace-only text beside the target", () => {
    expect(resolveSlotTarget([createTextVNode("  "), anchor()])?.type).toBe(
      "a",
    );
  });

  it("treats an empty slot as no target", () => {
    expect(resolveSlotTarget([])).toBeUndefined();
    expect(
      resolveSlotTarget([createCommentVNode("v-if", true)]),
    ).toBeUndefined();
  });

  it.each([
    ["two elements", () => [anchor(), anchor()]],
    [
      "a fragment with two elements",
      () => [h(Fragment, null, [anchor(), anchor()])],
    ],
    ["text", () => [createTextVNode("label")]],
    ["text beside an element", () => [createTextVNode("label"), anchor()]],
  ])("rejects %s", (_name, make) => {
    expect(() => resolveSlotTarget(make())).toThrow(InvalidSlotTargetError);
  });

  it("composes through a Slot when the target sits beside a v-if placeholder", () => {
    const container = mount(
      defineComponent({
        render: () =>
          h(Slot, { class: "btn" }, () => [
            createCommentVNode("v-if", true),
            anchor(),
          ]),
      }),
    );
    expect(only(container).className).toBe("btn");
    expect(warnings).toEqual([]);
  });
});
