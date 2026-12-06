/**
 * The shared Slot conformance cases (lib/conformance), restated for Vue with
 * the same IDs. Vue spells the class prop `class`, keeps refs out of props,
 * and treats an empty slot as no content, so the suite cannot run unchanged.
 * Where Vue differs on purpose, the case is a `declared:` one.
 */
import { describe, expect, it, vi } from "vitest";
import { Fragment, defineComponent, h, ref } from "vue";

import type { FunctionalComponent, VNode } from "vue";

import { Slot, composeVNode } from "./index.js";
import { slotError } from "./slot.js";
import { errors, flush, mount } from "./test/fixture.js";

type Props = Record<string, unknown>;

function render(make: () => VNode | null): HTMLElement {
  return mount(defineComponent({ render: make }));
}

function target(container: Element): HTMLElement {
  const element = container.querySelector<HTMLElement>(
    '[data-testid="target"]',
  );
  if (!element) throw new Error("Expected an element with data-testid=target.");
  return element;
}

const button = (props: Props = {}, label = "target") =>
  h("button", { "data-testid": "target", ...props }, label);

const slot = (props: Props, child: () => unknown) =>
  h(Slot, props, { default: child });

describe("Vue Slot conformance", () => {
  describe("prop precedence", () => {
    it("P-01 forwards a slot prop absent from the child", () => {
      const container = render(() =>
        slot({ title: "from-slot" }, () => button()),
      );
      expect(target(container).getAttribute("title")).toBe("from-slot");
    });

    it("P-02 lets the child win for an ordinary conflicting prop", () => {
      const container = render(() =>
        slot({ title: "from-slot" }, () => button({ title: "from-child" })),
      );
      expect(target(container).getAttribute("title")).toBe("from-child");
    });

    it("P-03 preserves an explicit child false value", () => {
      const Child: FunctionalComponent<Props> = (props) =>
        h("button", { "data-testid": "target", disabled: props["disabled"] });
      const container = render(() =>
        slot({ disabled: true }, () => h(Child, { disabled: false })),
      );
      expect((target(container) as HTMLButtonElement).disabled).toBe(false);
    });

    it("P-04a lets a child undefined override the slot", () => {
      const container = render(() =>
        slot({ title: "slot title" }, () => button({ title: undefined })),
      );
      expect(target(container).hasAttribute("title")).toBe(false);
    });

    it("P-05 preserves the child element's own children", () => {
      const container = render(() =>
        slot({}, () => button({}, "child content")),
      );
      expect(target(container).textContent).toBe("child content");
    });

    it("forwards props to custom component targets without replacing them", () => {
      const Probe: FunctionalComponent<Props> = (props) =>
        h("button", { "data-testid": "target" }, String(props["value"]));
      const container = render(() =>
        slot({ value: "from-slot" }, () => h(Probe)),
      );
      expect(target(container).textContent).toBe("from-slot");
    });

    it("forwards contributed props and refs through a custom target", () => {
      const Link = defineComponent({
        props: { href: { type: String, required: true } },
        setup: (props) => () => h("a", { href: props.href }, "Profile"),
      });
      const linkRef = ref<Element | null>(null);
      const container = render(() =>
        composeVNode(h(Link, { href: "/profile", "data-testid": "target" }), {
          "aria-label": "profile link",
          ref: linkRef,
        }),
      );
      expect(target(container).getAttribute("href")).toBe("/profile");
      expect(target(container).getAttribute("aria-label")).toBe("profile link");
      // A ref on a component resolves to its instance; its root element is $el.
      expect((linkRef.value as unknown as { $el: Element }).$el).toBe(
        target(container),
      );
    });
  });

  describe("event handlers", () => {
    it("E-01 invokes the child handler before the slot handler", () => {
      const order: string[] = [];
      const container = render(() =>
        slot({ onClick: () => order.push("slot") }, () =>
          button({ onClick: () => order.push("child") }),
        ),
      );
      target(container).click();
      expect(order).toEqual(["child", "slot"]);
    });

    it("E-02 runs the slot handler after a child preventDefault", () => {
      const slotHandler = vi.fn();
      const container = render(() =>
        slot({ onClick: slotHandler }, () =>
          button({ onClick: (event: Event) => event.preventDefault() }),
        ),
      );
      target(container).click();
      expect(slotHandler).toHaveBeenCalledOnce();
    });

    it("E-03 forwards a slot handler when the child has none", () => {
      const slotHandler = vi.fn();
      const container = render(() =>
        slot({ onClick: slotHandler }, () => button()),
      );
      target(container).click();
      expect(slotHandler).toHaveBeenCalledOnce();
    });

    it("E-03b keeps a child handler when the slot has none", () => {
      const childHandler = vi.fn();
      const container = render(() =>
        slot({}, () => button({ onClick: childHandler })),
      );
      target(container).click();
      expect(childHandler).toHaveBeenCalledOnce();
    });

    it("E-03c lets an undefined child handler block the slot handler", () => {
      const slotHandler = vi.fn();
      const container = render(() =>
        slot({ onClick: slotHandler }, () => button({ onClick: undefined })),
      );
      target(container).click();
      expect(slotHandler).not.toHaveBeenCalled();
    });

    it("E-04 does not compose non-event function props", () => {
      const childHandler = vi.fn();
      const slotHandler = vi.fn();
      const Probe: FunctionalComponent<Props> = (props) =>
        h("button", { "data-testid": "target", onClick: props["renderItem"] });
      const container = render(() =>
        slot({ renderItem: slotHandler }, () =>
          h(Probe, { renderItem: childHandler }),
        ),
      );
      target(container).click();
      expect(childHandler).toHaveBeenCalledOnce();
      expect(slotHandler).not.toHaveBeenCalled();
    });

    it("E-05 composes custom on[A-Z] callbacks", () => {
      const childHandler = vi.fn();
      const slotHandler = vi.fn();
      const Probe = defineComponent({
        emits: ["selectItem"],
        setup:
          (_, { emit }) =>
          () =>
            h("button", {
              "data-testid": "target",
              onClick: () => emit("selectItem"),
            }),
      });
      const container = render(() =>
        slot({ onSelectItem: slotHandler }, () =>
          h(Probe, { onSelectItem: childHandler }),
        ),
      );
      target(container).click();
      expect(childHandler).toHaveBeenCalledOnce();
      expect(slotHandler).toHaveBeenCalledOnce();
    });

    it("uses a custom source-first event policy supplied through composition", () => {
      const order: string[] = [];
      const container = render(() =>
        slot(
          {
            composition: {
              mergeEvent:
                (
                  source: (...args: never[]) => unknown,
                  targetHandler: (...args: never[]) => unknown,
                ) =>
                (...args: never[]) => {
                  source(...args);
                  targetHandler(...args);
                },
            },
            onClick: () => order.push("slot"),
          },
          () => button({ onClick: () => order.push("child") }),
        ),
      );
      target(container).click();
      expect(order).toEqual(["slot", "child"]);
    });

    it("consumes composition options instead of forwarding them to the child", () => {
      const received: Props[] = [];
      const Probe: FunctionalComponent<Props> = (props) => {
        received.push(props);
        return h("button", { "data-testid": "target" });
      };
      render(() =>
        slot({ composition: { mergeClass: () => "x" } }, () => h(Probe)),
      );
      expect(received.at(-1)).not.toHaveProperty("composition");
    });
  });

  describe("class", () => {
    it("C-01 concatenates the slot class before the child class", () => {
      const container = render(() =>
        slot({ class: "slot-class" }, () => button({ class: "child-class" })),
      );
      expect(target(container).className).toBe("slot-class child-class");
    });

    it("C-02 preserves a single non-empty class value", () => {
      const slotOnly = render(() =>
        slot({ class: "slot-only" }, () => button()),
      );
      const childOnly = render(() =>
        slot({}, () => button({ class: "child-only" })),
      );
      expect(target(slotOnly).className).toBe("slot-only");
      expect(target(childOnly).className).toBe("child-only");
    });

    it("uses a custom class policy supplied through composition", () => {
      const mergeClass = vi.fn(
        (source: unknown, child: unknown) =>
          `${String(source)}:${String(child)}`,
      );
      const container = render(() =>
        slot({ composition: { mergeClass }, class: "slot-class" }, () =>
          button({ class: "child-class" }),
        ),
      );
      expect(mergeClass).toHaveBeenCalledWith("slot-class", "child-class");
      expect(target(container).className).toBe("slot-class:child-class");
    });
  });

  describe("style", () => {
    it("S-01 merges distinct style keys", () => {
      const container = render(() =>
        slot({ style: { color: "red" } }, () =>
          button({ style: { margin: "2px" } }),
        ),
      );
      expect(target(container).style.color).toBe("red");
      expect(target(container).style.margin).toBe("2px");
    });

    it("S-02 gives child style precedence on conflicts", () => {
      const container = render(() =>
        slot({ style: { color: "red" } }, () =>
          button({ style: { color: "blue" } }),
        ),
      );
      expect(target(container).style.color).toBe("blue");
    });

    it("S-03 does not mutate either style object", () => {
      const slotStyle = { color: "red" };
      const childStyle = { margin: "2px" };
      render(() =>
        slot({ style: slotStyle }, () => button({ style: childStyle })),
      );
      expect(slotStyle).toEqual({ color: "red" });
      expect(childStyle).toEqual({ margin: "2px" });
    });

    it("uses a custom style policy supplied through composition", () => {
      const mergeStyle = vi.fn(() => ({ color: "green" }));
      const container = render(() =>
        slot({ composition: { mergeStyle }, style: { color: "red" } }, () =>
          button({ style: { color: "blue" } }),
        ),
      );
      expect(target(container).style.color).toBe("green");
    });
  });

  describe("refs", () => {
    it("R-01 gives function refs the same element", () => {
      let own: unknown;
      let source: unknown;
      const container = render(() =>
        composeVNode(button({ ref: (el: unknown) => (own = el) }), {
          ref: (el) => (source = el),
        }),
      );
      expect(own).toBe(target(container));
      expect(source).toBe(target(container));
    });

    it("R-02 gives object refs the same element", () => {
      const own = ref<Element | null>(null);
      const source = ref<Element | null>(null);
      const container = render(() =>
        composeVNode(button({ ref: own }), { ref: source }),
      );
      expect(own.value).toBe(target(container));
      expect(source.value).toBe(target(container));
    });

    it("R-03 composes function and object refs", () => {
      const own = ref<Element | null>(null);
      let source: unknown;
      const container = render(() =>
        composeVNode(button({ ref: own }), { ref: (el) => (source = el) }),
      );
      expect(own.value).toBe(target(container));
      expect(source).toBe(target(container));
    });

    it("R-04 clears object refs on unmount", async () => {
      const show = ref(true);
      const own = ref<Element | null>(null);
      const source = ref<Element | null>(null);
      render(() =>
        show.value ? composeVNode(button({ ref: own }), { ref: source }) : null,
      );
      show.value = false;
      await flush();
      expect(own.value).toBeNull();
      expect(source.value).toBeNull();
    });

    it("R-06 gives function refs null on detach", async () => {
      const show = ref(true);
      const calls: unknown[] = [];
      render(() =>
        show.value
          ? composeVNode(button(), { ref: (el) => calls.push(el) })
          : null,
      );
      show.value = false;
      await flush();
      expect(calls.at(-1)).toBeNull();
    });

    it("declared: R-05 Vue ignores a cleanup function returned by a function ref", async () => {
      const show = ref(true);
      const cleanup = vi.fn();
      const calls: unknown[] = [];
      render(() =>
        show.value
          ? composeVNode(button(), {
              ref: (el) => {
                calls.push(el);
                return cleanup;
              },
            })
          : null,
      );
      show.value = false;
      await flush();
      expect(cleanup).not.toHaveBeenCalled();
      expect(calls.at(-1)).toBeNull();
    });

    it("declared: R-08/R-09 the same ref on both sides is set once per side", async () => {
      const shared = ref<Element | null>(null);
      const show = ref(true);
      const container = render(() =>
        show.value
          ? composeVNode(button({ ref: shared }), { ref: shared })
          : null,
      );
      expect(shared.value).toBe(target(container));
      show.value = false;
      await flush();
      expect(shared.value).toBeNull();
    });

    it("declared: a ref on Slot is the Slot instance; its $el is the target", () => {
      const slotRef = ref<{ $el: Element } | null>(null);
      const container = render(() => slot({ ref: slotRef }, () => button()));
      expect(slotRef.value?.$el).toBe(target(container));
    });
  });

  describe("child validation", () => {
    it("declared: V-01 an empty slot renders nothing; a false v-if leaves one", () => {
      const container = render(() => slot({ class: "x" }, () => []));
      expect(container.innerHTML).toBe("<!---->");
      expect(errors).toEqual([]);
    });

    it("V-02 throws a stable error for multiple children", () => {
      render(() => slot({}, () => [button(), button()]));
      expect(errors).toEqual([new Error(slotError)]);
    });

    it("V-04 rejects a fragment with more than one element", () => {
      render(() => slot({}, () => h(Fragment, [button(), button()])));
      expect(errors).toEqual([new Error(slotError)]);
    });

    it("declared: V-04 a fragment with one element is unwrapped (v-for, <template>)", () => {
      const container = render(() =>
        slot({ class: "x" }, () => h(Fragment, [button()])),
      );
      expect(target(container).className).toBe("x");
    });

    it("V-05 renders a valid single element", () => {
      const container = render(() => slot({ class: "x" }, () => button()));
      expect(target(container).className).toBe("x");
      expect(errors).toEqual([]);
    });
  });

  describe("nested slots", () => {
    const nested = (onClick: (name: string) => void) =>
      slot(
        {
          title: "outer",
          "data-outer": "",
          class: "outer",
          style: { color: "red", margin: "1px" },
          onClick: () => onClick("outer"),
        },
        () =>
          slot(
            {
              title: "inner",
              class: "inner",
              style: { color: "green" },
              onClick: () => onClick("inner"),
            },
            () =>
              button({
                title: "target",
                class: "target",
                style: { color: "blue" },
                onClick: () => onClick("target"),
              }),
          ),
      );

    it("N-01 applies ordinary props from outer to inner with the target winning", () => {
      const container = render(() => nested(() => undefined));
      expect(target(container).getAttribute("title")).toBe("target");
      expect(target(container).hasAttribute("data-outer")).toBe(true);
    });

    it("N-02 runs handlers from the target outward", () => {
      const order: string[] = [];
      const container = render(() => nested((name) => order.push(name)));
      target(container).click();
      expect(order).toEqual(["target", "inner", "outer"]);
    });

    it("N-03 concatenates classes from outer to target", () => {
      const container = render(() => nested(() => undefined));
      expect(target(container).className).toBe("outer inner target");
    });

    it("N-04 merges styles from outer to target", () => {
      const container = render(() => nested(() => undefined));
      expect(target(container).style.color).toBe("blue");
      expect(target(container).style.margin).toBe("1px");
    });

    it("declared: N-05 refs compose through composeVNode, not through Slot", () => {
      const outer = ref<Element | null>(null);
      const inner = ref<Element | null>(null);
      const own = ref<Element | null>(null);
      const container = render(() =>
        composeVNode(composeVNode(button({ ref: own }), { ref: inner }), {
          ref: outer,
        }),
      );
      expect([outer.value, inner.value, own.value]).toEqual([
        target(container),
        target(container),
        target(container),
      ]);
    });
  });
});
