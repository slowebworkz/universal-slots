/**
 * Experiment 7: nested composition, the shape of Praxis Kit's `compose.with`
 * (`<With asChild><Own asChild>…`). The inner layer is the outer layer's
 * target, so the deepest target wins and its handlers run first.
 */
import { describe, expect, it } from "vitest";
import { defineComponent, h, ref } from "vue";

import { Slot } from "../compose-vnode.js";
import { flush, mount, only } from "./fixture.js";

function nested(calls: string[], innerClass = ref("inner")) {
  return only(
    mount(
      defineComponent({
        render: () =>
          h(
            Slot,
            {
              class: "outer",
              title: "outer",
              "data-outer": "",
              onClick: () => calls.push("outer"),
            },
            () =>
              h(
                Slot,
                {
                  class: innerClass.value,
                  title: "inner",
                  onClick: () => calls.push("inner"),
                },
                () =>
                  h("a", {
                    class: "target",
                    onClick: () => calls.push("target"),
                  }),
              ),
          ),
      }),
    ),
  ) as HTMLElement;
}

describe("07 nested composition", () => {
  it("orders class outer, inner, target and lets the deepest layer win", () => {
    const a = nested([]);
    expect(a.className).toBe("outer inner target");
    expect(a.getAttribute("title")).toBe("inner");
    expect(a.hasAttribute("data-outer")).toBe(true);
  });

  it("runs handlers from the target outward", () => {
    const calls: string[] = [];
    nested(calls).click();
    expect(calls).toEqual(["target", "inner", "outer"]);
  });

  it("re-renders one layer on its own without duplicating the others", async () => {
    const calls: string[] = [];
    const innerClass = ref("inner");
    const a = nested(calls, innerClass);
    innerClass.value = "inner-2";
    await flush();
    expect(a.className).toBe("outer inner-2 target");
    a.click();
    expect(calls).toEqual(["target", "inner", "outer"]);
  });

  it("is idempotent across repeated renders", async () => {
    const tick = ref(0);
    const a = only(
      mount(
        defineComponent({
          render: () =>
            h(Slot, { class: "outer", "data-tick": tick.value }, () =>
              h(Slot, { class: "inner" }, () => h("a", { class: "target" })),
            ),
        }),
      ),
    );
    for (let i = 1; i <= 3; i += 1) {
      tick.value = i;
      await flush();
    }
    expect(a.className).toBe("outer inner target");
    expect(a.getAttribute("data-tick")).toBe("3");
  });
});
