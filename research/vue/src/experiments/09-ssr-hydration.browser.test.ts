/**
 * Experiment 9: server rendering and hydration. The server renderer runs in
 * the browser here; it is the same code path as on Node for these cases.
 */
import { describe, expect, it, vi } from "vitest";
import { defineComponent, h, ref, withDirectives } from "vue";

import { Slot } from "../compose-vnode.js";
import { vCompose } from "../v-compose.js";
import {
  afterAttach,
  attributesOf,
  flush,
  mount,
  only,
  renderAndHydrate,
} from "./fixture.js";

describe("09 SSR and hydration", () => {
  it("Slot: server markup matches the client render and hydrates without mismatches", async () => {
    const calls: string[] = [];
    const root = defineComponent({
      render: () =>
        h(
          Slot,
          {
            class: ["s", { on: true }],
            style: { color: "red" },
            title: "source",
            "data-x": "1",
            onClick: () => calls.push("source"),
          },
          () =>
            h("button", {
              class: "t",
              style: "margin-top: 2px",
              title: "target",
              onClick: () => calls.push("target"),
            }),
        ),
    });
    const { container, html, problems } = await renderAndHydrate(root);
    expect(problems).toEqual([]);
    expect(container.innerHTML).toBe(html);
    expect(attributesOf(only(mount(root)))).toEqual(attributesOf(html));
    expect(attributesOf(html)).toMatchObject({
      class: "s on t",
      title: "target",
      "data-x": "1",
    });

    await afterAttach();
    (only(container) as HTMLElement).click();
    expect(calls).toEqual(["target", "source"]);
  });

  it("Slot: a component target hydrates without mismatches", async () => {
    const Link = defineComponent({
      props: { to: { type: String, required: true } },
      setup: (props) => () => h("a", { href: props.to }, "go"),
    });
    const root = defineComponent({
      render: () =>
        h(Slot, { class: "btn", role: "button" }, () => h(Link, { to: "/x" })),
    });
    const { problems, html } = await renderAndHydrate(root);
    expect(problems).toEqual([]);
    expect(attributesOf(html)).toEqual({
      class: "btn",
      href: "/x",
      role: "button",
    });
  });

  it("directive: getSSRProps puts the contribution into server markup", async () => {
    const root = defineComponent({
      render: () =>
        withDirectives(h("a", { class: "t" }), [
          [vCompose, { attrs: { "data-x": "1" }, class: "s" }],
        ]),
    });
    const { html } = await renderAndHydrate(root);
    expect(html).toContain('data-x="1"');
    expect(html).toMatch(/class="t s"|class="s t"/);
  });

  it("mismatch: after hydration the directive treats server-rendered contributions as the element's own", async () => {
    const layer = ref<{ attrs: Record<string, string>; class: string } | null>({
      attrs: { "data-x": "1" },
      class: "s",
    });
    const root = defineComponent({
      render: () =>
        withDirectives(h("a", { class: "t" }), [[vCompose, layer.value]]),
    });
    const { container } = await renderAndHydrate(root);
    const a = only(container);
    layer.value = null;
    await flush();
    // In the browser alone, disposing removes both; after hydration they stay.
    expect(a.getAttribute("data-x")).toBe("1");
    expect(a.classList.contains("s")).toBe(true);

    const clientOnly = only(mount(root));
    expect(clientOnly.hasAttribute("data-x")).toBe(false);
  });

  it("directive: listeners never reach server markup and attach on hydration", async () => {
    const source = vi.fn();
    const root = defineComponent({
      render: () =>
        withDirectives(h("button"), [[vCompose, { on: { click: source } }]]),
    });
    const { container, html } = await renderAndHydrate(root);
    expect(html).toBe("<button></button>");
    (only(container) as HTMLElement).click();
    expect(source).toHaveBeenCalledTimes(1);
  });
});
