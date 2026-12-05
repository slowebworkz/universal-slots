/**
 * Experiment 1: composing onto element and component targets keeps the DOM
 * node and the component instance across re-renders.
 */
import { describe, expect, it } from "vitest";
import { defineComponent, h, onMounted, onUnmounted, ref } from "vue";

import { Slot } from "../compose-vnode.js";
import { flush, mount, only } from "./fixture.js";

describe("01 identity", () => {
  it("keeps the same element across re-renders of the composing contribution", async () => {
    const tone = ref("a");
    const container = mount(
      defineComponent({
        render: () =>
          h(Slot, { class: `tone-${tone.value}` }, () =>
            h("a", { href: "/" }, "x"),
          ),
      }),
    );
    const before = only(container);
    tone.value = "b";
    await flush();
    expect(only(container)).toBe(before);
    expect(before.className).toBe("tone-b");
  });

  it("keeps a component target's instance and state across re-renders", async () => {
    let mounts = 0;
    let unmounts = 0;
    const Counter = defineComponent({
      setup() {
        const count = ref(0);
        onMounted(() => (mounts += 1));
        onUnmounted(() => (unmounts += 1));
        return () =>
          h(
            "button",
            { onClick: () => (count.value += 1) },
            String(count.value),
          );
      },
    });
    const tone = ref("a");
    const container = mount(
      defineComponent({
        render: () =>
          h(Slot, { class: `tone-${tone.value}` }, () => h(Counter)),
      }),
    );
    const button = only(container) as HTMLButtonElement;
    button.click();
    await flush();
    tone.value = "b";
    await flush();
    expect(only(container)).toBe(button);
    expect(button.textContent).toBe("1");
    expect(button.className).toBe("tone-b");
    expect([mounts, unmounts]).toEqual([1, 0]);
  });

  it("platform: changing the target's key remounts it, as without composition", async () => {
    const key = ref("one");
    const container = mount(
      defineComponent({
        render: () =>
          h(Slot, { class: "c" }, () => h("a", { key: key.value, href: "/" })),
      }),
    );
    const before = only(container);
    key.value = "two";
    await flush();
    expect(only(container)).not.toBe(before);
    expect(only(container).className).toBe("c");
  });

  it("removes a withdrawn contribution on re-render", async () => {
    const on = ref(true);
    const container = mount(
      defineComponent({
        render: () =>
          h(Slot, on.value ? { "data-x": "1", title: "t" } : {}, () =>
            h("a", { href: "/" }),
          ),
      }),
    );
    const a = only(container);
    expect(a.getAttribute("data-x")).toBe("1");
    on.value = false;
    await flush();
    expect(a.hasAttribute("data-x")).toBe(false);
    expect(a.hasAttribute("title")).toBe(false);
  });
});
