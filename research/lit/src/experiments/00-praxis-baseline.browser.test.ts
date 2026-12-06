/**
 * Experiment 0: Praxis Kit 1.4.0's Lit host shape without UniversalSlots, with
 * an anchor inside it.
 */
import { composeSlottedChild } from "@universal-slots/web-components";
import { html } from "lit";
import { describe, expect, it } from "vitest";

import { find, mount, settle } from "./fixture.js";
import "./hosts.js";

import type { PraxisLike } from "./hosts.js";

async function render() {
  const hooked: Element[] = [];
  const container = mount(
    html`<lit-praxis-like
      as-child
      .onElement=${(element: Element) => hooked.push(element)}
      ><a href="/home" class="link">Home</a></lit-praxis-like
    >`,
  );
  const host = find<PraxisLike>(container, "lit-praxis-like");
  await host.updateComplete;
  return { host, anchor: find(host, "a"), hooked };
}

describe("00 Praxis Kit baseline", () => {
  it("mismatch: the contract lands on the host, never on the anchor; as-child is ignored", async () => {
    const { host, anchor } = await render();
    expect(host.getAttribute("class")).toBe("btn btn--primary");
    expect(host.getAttribute("role")).toBe("button");
    expect(anchor.getAttribute("class")).toBe("link");
    expect(anchor.hasAttribute("role")).toBe(false);
  });

  it("mismatch: the element hook receives the host", async () => {
    const { host, hooked } = await render();
    expect(hooked).toEqual([host]);
  });

  it("platform: the host's element children are the anchor, then the <slot> it rendered", async () => {
    const { host } = await render();
    expect([...host.children].map((child) => child.localName)).toEqual([
      "a",
      "slot",
    ]);
  });

  it("platform: the light-DOM <slot> projects nothing", async () => {
    const { host } = await render();
    expect(find<HTMLSlotElement>(host, "slot").assignedNodes()).toEqual([]);
  });

  it("limitation: composeSlottedChild on this host reports two elements and composes nothing", async () => {
    const { host, anchor } = await render();
    const errors: string[] = [];
    const composition = composeSlottedChild(
      host,
      { class: "src" },
      { onInvalidTarget: (error) => errors.push(error.message) },
    );
    await settle();
    expect(errors[0]).toContain("found 2 element(s)");
    expect(composition.target).toBeUndefined();
    expect(anchor.getAttribute("class")).toBe("link");
    composition.dispose();
  });
});
