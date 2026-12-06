/**
 * Experiment 0: Praxis Kit's documented asChild pattern without
 * UniversalSlots, with the wrapper's props spread first and last.
 */
import { describe, expect, it, vi } from "vitest";

import Baseline from "./components/Baseline.svelte";
import { mount, only } from "./fixture.js";

function render(order: "first" | "last") {
  const wrapperClick = vi.fn();
  const wrapperCamel = vi.fn();
  const childClick = vi.fn();
  const wrapperAttach = vi.fn();
  const childAttach = vi.fn();
  // What Praxis Kit's buildSlotProps hands over: caller-cased handler names,
  // style as the caller wrote it, the resolved class.
  const slot = {
    title: "wrapper",
    class: "wrapper",
    style: { color: "red" },
    onclick: wrapperClick,
    onClick: wrapperCamel,
    [Symbol("@attach")]: wrapperAttach,
  };
  const el = only(mount(Baseline, { slot, order, childClick, childAttach }));
  el.click();
  return {
    el,
    wrapperClick,
    wrapperCamel,
    childClick,
    wrapperAttach,
    childAttach,
  };
}

describe("00 Praxis Kit baseline", () => {
  it("mismatch: spread last, the wrapper replaces the child's title, class, style and handler", () => {
    const r = render("last");
    expect(r.el.title).toBe("wrapper");
    expect(r.el.className).toBe("wrapper");
    expect(r.wrapperClick).toHaveBeenCalledOnce();
    expect(r.childClick).not.toHaveBeenCalled();
  });

  it("mismatch: spread first, the child replaces the wrapper's title, class, style and handler", () => {
    const r = render("first");
    expect(r.el.title).toBe("child");
    expect(r.el.className).toBe("child");
    expect(r.el.style.padding).toBe("4px");
    expect(r.childClick).toHaveBeenCalledOnce();
    expect(r.wrapperClick).not.toHaveBeenCalled();
  });

  it("mismatch: an object style renders as no style at all", () => {
    const r = render("last");
    // Written as the text "[object Object]", which no browser parses as a
    // declaration: neither the wrapper's color nor the child's padding survives.
    expect(r.el.style.length).toBe(0);
  });

  it("mismatch: a camelCase onClick on an element never runs for a click", () => {
    for (const order of ["first", "last"] as const) {
      expect(render(order).wrapperCamel).not.toHaveBeenCalled();
    }
  });

  it("platform: a camelCase onClick listens for an event named Click", () => {
    const r = render("last");
    r.el.dispatchEvent(new Event("Click"));
    expect(r.wrapperCamel).toHaveBeenCalledOnce();
  });

  it("platform: attachments from both sides run, whichever way the spread is written", () => {
    for (const order of ["first", "last"] as const) {
      const r = render(order);
      expect(r.wrapperAttach).toHaveBeenCalledWith(r.el);
      expect(r.childAttach).toHaveBeenCalledWith(r.el);
    }
  });
});
