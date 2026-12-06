/**
 * Experiment 2: the Slot component around each invalid child shape, and a
 * child that switches element. Prop and attachment composition have no
 * child to validate: the target spreads or attaches on one element.
 */
import { describe, expect, it } from "vitest";

import Slotted from "./components/Slotted.svelte";
import { flush, mount, only } from "./fixture.js";
import { reactive } from "./state.svelte.js";

function reportsFor(shape: "two" | "none" | "text"): string[] {
  const reports: string[] = [];
  mount(Slotted, {
    slot: { title: "s" },
    own: {},
    shape,
    onreport: (message: string) => reports.push(message),
  });
  return reports;
}

describe("02 child shapes: Slot component", () => {
  it("reports two elements", () => {
    expect(reportsFor("two")).toEqual(["Slot expects one element, found 2."]);
  });

  it("reports an empty child", () => {
    expect(reportsFor("none")).toEqual(["Slot expects one element, found 0."]);
  });

  it("reports text", () => {
    expect(reportsFor("text")).toEqual([
      "Slot expects one element, found 0 and text.",
    ]);
  });

  it("mismatch: when the child switches element, the new element is not composed and the old one keeps its layer", () => {
    const props = reactive({
      slot: { title: "s", class: "source" } as Record<string, unknown>,
      own: {},
      shape: "switch-a" as "switch-a" | "switch-b",
      onreport: () => undefined,
    });
    const container = mount(Slotted, props);
    const first = only(container);
    expect(first.title).toBe("s");
    props.shape = "switch-b";
    flush();
    const second = only(container);
    expect(second).not.toBe(first);
    expect(second.tagName).toBe("A");
    expect(second.hasAttribute("title")).toBe(false);
  });
});
