/**
 * Experiment 6: the target's own ref and the composing component's ref both
 * reach the target, and follow it when it is swapped.
 */
import { describe, expect, it } from "vitest";
import { defineComponent, h, ref, useTemplateRef } from "vue";
import type { ComponentPublicInstance } from "vue";

import { Slot, composeVNode } from "../compose-vnode.js";
import { flush, mount } from "./fixture.js";

describe("06 refs", () => {
  it("sets a target ref object and a source function ref", () => {
    const own = ref<Element | null>(null);
    let composed: unknown = null;
    mount(
      defineComponent({
        render: () =>
          composeVNode(h("a", { ref: own, href: "/" }), {
            ref: (el) => (composed = el),
          }),
      }),
    );
    expect(own.value).toBeInstanceOf(HTMLAnchorElement);
    expect(composed).toBe(own.value);
  });

  it("sets a useTemplateRef string ref on the target, owned by the component that wrote it", () => {
    let seen: unknown = null;
    mount(
      defineComponent({
        setup() {
          const link = useTemplateRef<HTMLAnchorElement>("link");
          return () => {
            const out = h(Slot, { class: "c" }, () =>
              h("a", { ref: "link", href: "/" }),
            );
            queueMicrotask(() => (seen = link.value));
            return out;
          };
        },
      }),
    );
    return Promise.resolve().then(() =>
      expect(seen).toBeInstanceOf(HTMLAnchorElement),
    );
  });

  it("a source string ref binds to the component rendering the clone", () => {
    let instance: ComponentPublicInstance | null = null;
    mount(
      defineComponent({
        mounted() {
          // eslint-disable-next-line @typescript-eslint/no-this-alias
          instance = this;
        },
        render: () => composeVNode(h("a", { href: "/" }), { ref: "composed" }),
      }),
    );
    expect(instance!.$refs["composed"]).toBeInstanceOf(HTMLAnchorElement);
  });

  it("limitation: a ref on <Slot> refers to the Slot instance; its $el is the target", () => {
    const slotRef = ref<ComponentPublicInstance | null>(null);
    mount(
      defineComponent({
        render: () =>
          h(Slot, { ref: slotRef, class: "c" }, () => h("a", { href: "/" })),
      }),
    );
    expect(slotRef.value).not.toBeInstanceOf(Element);
    expect(slotRef.value?.$el).toBeInstanceOf(HTMLAnchorElement);
  });

  it("moves both refs to a swapped target", async () => {
    const which = ref<"a" | "button">("a");
    const own = ref<Element | null>(null);
    const composed = ref<Element | null>(null);
    mount(
      defineComponent({
        render: () =>
          composeVNode(h(which.value, { ref: own, key: which.value }), {
            ref: composed,
          }),
      }),
    );
    expect(own.value?.tagName).toBe("A");
    which.value = "button";
    await flush();
    expect(own.value?.tagName).toBe("BUTTON");
    expect(composed.value).toBe(own.value);
  });

  it("clears both refs when the target unmounts", async () => {
    const show = ref(true);
    const own = ref<Element | null>(null);
    const composed = ref<Element | null>(null);
    mount(
      defineComponent({
        render: () =>
          show.value
            ? composeVNode(h("a", { ref: own }), { ref: composed })
            : null,
      }),
    );
    show.value = false;
    await flush();
    expect(own.value).toBeNull();
    expect(composed.value).toBeNull();
  });
});
