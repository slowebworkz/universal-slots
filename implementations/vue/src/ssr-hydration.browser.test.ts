/**
 * Server rendering and hydration. The server renderer runs in the browser
 * here; it is the same code path as on Node for these cases.
 */
import { describe, expect, it } from "vitest";
import { defineComponent, h } from "vue";

import { Slot } from "./index.js";
import {
  afterAttach,
  attributesOf,
  mount,
  only,
  renderAndHydrate,
} from "./test/fixture.js";

describe("Vue SSR and hydration", () => {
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
});
