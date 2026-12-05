/**
 * Baseline: Praxis Kit's current Vue `asChild` merge, `cloneVNode(child, attrs)`
 * (adapters/vue/src/render.ts at praxis-kit 9a96d56), compared with the
 * prototype on the same inputs. `mismatch:` tests pin where the baseline
 * diverges from the policy Praxis Kit's React adapter uses (child wins,
 * child-first handlers, child `preventDefault()` suppresses the wrapper).
 */
import { describe, expect, it, vi } from "vitest";
import { defineComponent, h, ref } from "vue";
import type { VNode } from "vue";

import { composeVNode, praxisCloneBaseline } from "../compose-vnode.js";
import { mount, only } from "./fixture.js";

type Compose = (child: VNode, attrs: Record<string, unknown>) => VNode;

const strategies: [string, Compose][] = [
  ["baseline cloneVNode(child, attrs)", praxisCloneBaseline],
  ["prototype composeVNode", (child, attrs) => composeVNode(child, attrs)],
];

function render(
  compose: Compose,
  makeChild: () => VNode,
  attrs: Record<string, unknown>,
) {
  return mount(defineComponent({ render: () => compose(makeChild(), attrs) }));
}

describe("00 Praxis Kit baseline", () => {
  describe("ordinary props and style", () => {
    const child = () =>
      h(
        "a",
        { href: "/home", "aria-label": "child", style: "color: blue" },
        "Home",
      );
    const attrs = {
      "aria-label": "wrapper",
      style: { color: "red" },
      class: "btn",
    };

    it("mismatch: the baseline lets the wrapper win an ordinary prop and a style key", () => {
      const a = only(render(praxisCloneBaseline, child, attrs)) as HTMLElement;
      expect(a.getAttribute("aria-label")).toBe("wrapper");
      expect(a.style.color).toBe("red");
    });

    it("the prototype lets the child win, as Praxis Kit's React adapter does", () => {
      const a = only(
        render((c, at) => composeVNode(c, at), child, attrs),
      ) as HTMLElement;
      expect(a.getAttribute("aria-label")).toBe("child");
      expect(a.style.color).toBe("blue");
      expect(a.getAttribute("href")).toBe("/home");
      expect(a.classList.contains("btn")).toBe(true);
    });

    it("mismatch: the baseline overrides a child's type=submit with a wrapper default", () => {
      const button = () => h("button", { type: "submit" }, "Save");
      const a = only(render(praxisCloneBaseline, button, { type: "button" }));
      expect(a.getAttribute("type")).toBe("button");
      const b = only(
        render((c, at) => composeVNode(c, at), button, { type: "button" }),
      );
      expect(b.getAttribute("type")).toBe("submit");
    });
  });

  describe("refs", () => {
    it("mismatch: the baseline drops the child's own ref when the wrapper adds one", () => {
      const childRef = ref<Element | null>(null);
      const onElement = vi.fn();
      render(
        praxisCloneBaseline,
        () => h("a", { ref: childRef, href: "/" }, "x"),
        { ref: onElement },
      );
      expect(onElement).toHaveBeenCalledWith(
        expect.any(HTMLAnchorElement),
        expect.anything(),
      );
      expect(childRef.value).toBeNull();
    });

    it("the prototype sets both refs", () => {
      const childRef = ref<Element | null>(null);
      const onElement = vi.fn();
      render(
        (c, at) => composeVNode(c, at),
        () => h("a", { ref: childRef, href: "/" }, "x"),
        { ref: onElement },
      );
      expect(childRef.value).toBeInstanceOf(HTMLAnchorElement);
      expect(onElement).toHaveBeenCalledWith(childRef.value, expect.anything());
    });
  });

  describe("handlers", () => {
    for (const [name, compose] of strategies) {
      it(`${name}: runs the child handler before the wrapper handler`, () => {
        const calls: string[] = [];
        const a = only(
          render(
            compose,
            () =>
              h("a", {
                href: "#",
                onClick: (e: Event) => (
                  e.preventDefault(),
                  calls.push("child")
                ),
              }),
            { onClick: () => calls.push("wrapper") },
          ),
        ) as HTMLElement;
        a.click();
        expect(calls).toEqual(["child", "wrapper"]);
      });
    }

    it("mismatch: the baseline runs the wrapper handler after the child calls preventDefault()", () => {
      const wrapper = vi.fn();
      const a = only(
        render(
          praxisCloneBaseline,
          () =>
            h("a", { href: "#", onClick: (e: Event) => e.preventDefault() }),
          { onClick: wrapper },
        ),
      ) as HTMLElement;
      a.click();
      expect(wrapper).toHaveBeenCalledTimes(1);
    });

    it("the prototype skips it under skip-source-on-default-prevented", () => {
      const wrapper = vi.fn();
      const a = only(
        render(
          (c, at) =>
            composeVNode(c, at, {
              eventPolicy: "skip-source-on-default-prevented",
            }),
          () =>
            h("a", { href: "#", onClick: (e: Event) => e.preventDefault() }),
          { onClick: wrapper },
        ),
      ) as HTMLElement;
      a.click();
      expect(wrapper).not.toHaveBeenCalled();
    });
  });
});
