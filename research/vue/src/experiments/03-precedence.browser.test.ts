/**
 * Experiment 3: ordinary props. The target wins, including an explicit
 * `undefined`; a source-only prop applies.
 */
import { describe, expect, it } from "vitest";
import { defineComponent, h } from "vue";

import { Slot, mergeVueProps } from "../compose-vnode.js";
import { mount, only } from "./fixture.js";

describe("03 precedence", () => {
  it("the target wins an ordinary attribute; a source-only one applies", () => {
    const container = mount(
      defineComponent({
        render: () =>
          h(Slot, { title: "source", "data-source": "yes" }, () =>
            h("a", { href: "/", title: "target" }),
          ),
      }),
    );
    const a = only(container);
    expect(a.getAttribute("title")).toBe("target");
    expect(a.getAttribute("data-source")).toBe("yes");
  });

  it("the target wins a DOM property", () => {
    const container = mount(
      defineComponent({
        render: () =>
          h(Slot, { value: "source" }, () => h("input", { value: "target" })),
      }),
    );
    expect((only(container) as HTMLInputElement).value).toBe("target");
  });

  it("keeps a target's explicit undefined in the merged props", () => {
    const merged = mergeVueProps({ title: "source" }, { title: undefined });
    expect(Object.hasOwn(merged, "title")).toBe(true);
    expect(merged["title"]).toBeUndefined();
  });

  it("an element target's explicit undefined leaves the attribute absent", () => {
    const container = mount(
      defineComponent({
        render: () =>
          h(Slot, { title: "source" }, () =>
            h("a", { href: "/", title: undefined }),
          ),
      }),
    );
    expect(only(container).hasAttribute("title")).toBe(false);
  });

  it("limitation: a component prop with a default turns the target's explicit undefined into the default", () => {
    const Label = defineComponent({
      props: { text: { type: String, default: "default" } },
      setup: (props) => () => h("span", props.text),
    });
    const container = mount(
      defineComponent({
        render: () =>
          h(Slot, { text: "source" }, () =>
            h(Label, { text: undefined } as Record<string, unknown>),
          ),
      }),
    );
    expect(only(container).textContent).toBe("default");
  });

  it("a component target forwards undeclared contributions to its root", () => {
    const Link = defineComponent({
      props: { to: { type: String, required: true } },
      setup: (props) => () => h("a", { href: props.to }),
    });
    const container = mount(
      defineComponent({
        render: () =>
          h(Slot, { "aria-label": "go", to: "/source" }, () =>
            h(Link, { to: "/target" }),
          ),
      }),
    );
    const a = only(container);
    expect(a.getAttribute("href")).toBe("/target");
    expect(a.getAttribute("aria-label")).toBe("go");
  });

  it("the source cannot change the target's key", () => {
    const merged = mergeVueProps({ key: "source" }, { key: "target" });
    expect(merged["key"]).toBe("target");
    expect(Object.hasOwn(mergeVueProps({ key: "source" }, {}), "key")).toBe(
      false,
    );
  });
});
