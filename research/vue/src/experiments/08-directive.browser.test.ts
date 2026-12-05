/**
 * Experiment 8: the directive candidate, `lib/dom`'s `composeElement` driven by
 * a Vue directive, on the same element and component cases as 1, 3 and 5.
 */
import { describe, expect, it, vi } from "vitest";
import { Fragment, defineComponent, h, ref, withDirectives } from "vue";
import type { DomCompositionLayer } from "@universal-slots/dom";

import { vCompose } from "../v-compose.js";
import { afterAttach, flush, mount, only, warnings } from "./fixture.js";

const composed = (
  vnode: ReturnType<typeof h>,
  layer: DomCompositionLayer | null,
) => withDirectives(vnode, [[vCompose, layer]]);

/** MutationObserver records and the adapter's class restore run as microtasks. */
const settle = async () => {
  await flush();
  await new Promise((resolve) => setTimeout(resolve, 0));
};

describe("08 directive candidate", () => {
  it("keeps the element and applies host-state precedence", () => {
    const a = only(
      mount(
        defineComponent({
          render: () =>
            composed(h("a", { href: "/", title: "target", class: "t" }), {
              attrs: { title: "source", "data-x": "1" },
              class: "s",
            }),
        }),
      ),
    );
    expect(a.getAttribute("title")).toBe("target");
    expect(a.getAttribute("data-x")).toBe("1");
    expect(a.className).toBe("s t");
  });

  it("runs Vue's own listener before the directive's", async () => {
    const calls: string[] = [];
    const a = only(
      mount(
        defineComponent({
          render: () =>
            composed(h("button", { onClick: () => calls.push("target") }), {
              on: { click: () => calls.push("source") },
            }),
        }),
      ),
    ) as HTMLElement;
    await afterAttach();
    a.click();
    expect(calls).toEqual(["target", "source"]);
  });

  it("keeps its class tokens when Vue re-renders the target's class", async () => {
    const tone = ref("t1");
    const a = only(
      mount(
        defineComponent({
          render: () => composed(h("a", { class: tone.value }), { class: "s" }),
        }),
      ),
    );
    tone.value = "t2";
    await settle();
    expect(a.classList.contains("s")).toBe(true);
    expect(a.classList.contains("t2")).toBe(true);
  });

  it("limitation: a Vue re-render that writes a contributed attribute claims it", async () => {
    const title = ref<string | undefined>(undefined);
    const a = only(
      mount(
        defineComponent({
          render: () =>
            composed(h("a", { title: title.value }), {
              attrs: { title: "source" },
            }),
        }),
      ),
    );
    expect(a.getAttribute("title")).toBe("source");
    title.value = "target";
    await settle();
    title.value = undefined;
    await settle();
    expect(a.hasAttribute("title")).toBe(false);
  });

  it("limitation: on a component it reaches only the root element, never component props", () => {
    const Label = defineComponent({
      props: { text: { type: String, default: "default" } },
      setup: (props) => () => h("span", props.text),
    });
    const span = only(
      mount(
        defineComponent({
          render: () =>
            composed(h(Label), {
              attrs: { "data-x": "1" },
              props: { text: "source" },
            }),
        }),
      ),
    );
    expect(span.getAttribute("data-x")).toBe("1");
    expect(span.textContent).toBe("default");
  });

  it("limitation: on a component with several roots it does not apply, and Vue warns", () => {
    const Pair = defineComponent({
      setup: () => () => h(Fragment, [h("i"), h("b")]),
    });
    const container = mount(
      defineComponent({
        render: () => composed(h(Pair), { attrs: { "data-x": "1" } }),
      }),
    );
    expect(container.querySelector("[data-x]")).toBeNull();
    expect(
      warnings.some((w) => w.includes("Runtime directive used on component")),
    ).toBe(true);
  });

  it("disposes on unmount, restoring nothing on a removed element", async () => {
    const show = ref(true);
    const source = vi.fn();
    const container = mount(
      defineComponent({
        render: () =>
          show.value ? composed(h("button"), { on: { click: source } }) : null,
      }),
    );
    const button = only(container) as HTMLElement;
    show.value = false;
    await flush();
    button.click();
    expect(source).not.toHaveBeenCalled();
  });
});
