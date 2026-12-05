/**
 * `Slot` under compiled templates rather than hand-written `h()` calls: the
 * compiler's hoisting, `v-if` placeholders, block tree and static
 * stringification must all yield one composable target.
 */
import { describe, expect, it } from "vitest";
import type { Component } from "vue";
import { compile } from "vue/dist/vue.esm-bundler.js";

import { Slot } from "./index.js";
import { afterAttach, errors, mount, only } from "./test/fixture.js";

function fromTemplate(
  template: string,
  setup: () => Record<string, unknown> = () => ({}),
): Component {
  return { components: { Slot }, setup, render: compile(template) };
}

describe("Vue Slot in compiled templates", () => {
  it("composes onto a hoisted static element", () => {
    const button = only(
      mount(
        fromTemplate(
          `<Slot class="s" title="s"><button class="t" title="t">go</button></Slot>`,
        ),
      ),
    ) as HTMLElement;
    expect(button.tagName).toBe("BUTTON");
    expect(button.className).toBe("s t");
    expect(button.title).toBe("t");
  });

  it("skips a false v-if placeholder next to the target", () => {
    const anchor = only(
      mount(
        fromTemplate(
          `<Slot data-x="1"><span v-if="false">no</span><a href="#t">yes</a></Slot>`,
        ),
      ),
    ) as HTMLElement;
    expect(anchor.tagName).toBe("A");
    expect(anchor.dataset["x"]).toBe("1");
  });

  it("composes onto a large static subtree", () => {
    const rows = Array.from({ length: 30 }, (_, i) => `<li>row ${i}</li>`).join(
      "",
    );
    const list = only(
      mount(
        fromTemplate(
          `<Slot class="s" data-x="1"><ul class="t">${rows}</ul></Slot>`,
        ),
      ),
    ) as HTMLElement;
    expect(list.tagName).toBe("UL");
    expect(list.className).toBe("s t");
    expect(list.dataset["x"]).toBe("1");
    expect(list.children).toHaveLength(30);
    expect(errors).toEqual([]);
  });

  it("chains template listeners target first", async () => {
    const order: string[] = [];
    const button = only(
      mount(
        fromTemplate(
          `<Slot @click="source"><button @click="target">go</button></Slot>`,
          () => ({
            source: () => order.push("source"),
            target: () => order.push("target"),
          }),
        ),
      ),
    ) as HTMLElement;
    await afterAttach();
    button.click();
    expect(order).toEqual(["target", "source"]);
  });
});
