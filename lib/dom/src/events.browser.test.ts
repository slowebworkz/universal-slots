/**
 * Promoted from the feasibility experiments (research/web-components).
 * Event ordering, de-duplication, listener options, the
 * built-in event policies, and cleanup.
 */
import { describe, expect, test } from "vitest";

import { composeElement } from "./index.js";
import { mount } from "./test/fixture.js";

function button(): HTMLButtonElement {
  return mount(`<button></button>`).firstElementChild as HTMLButtonElement;
}

describe("ordering", () => {
  test("target listeners registered before composition run first", () => {
    const el = button();
    const calls: string[] = [];
    el.addEventListener("click", () => calls.push("target"));
    composeElement(el, { on: { click: () => calls.push("source") } });
    el.click();
    expect(calls).toEqual(["target", "source"]);
  });

  test("limitation: a target listener added after composition runs after the source", () => {
    const el = button();
    const calls: string[] = [];
    composeElement(el, { on: { click: () => calls.push("source") } });
    el.addEventListener("click", () => calls.push("late target"));
    el.click();
    expect(calls).toEqual(["source", "late target"]);
  });

  test("an update that changes a type's listeners re-registers them after all current target listeners", () => {
    const el = button();
    const calls: string[] = [];
    const handle = composeElement(el, {
      on: { click: () => calls.push("source") },
    });
    el.addEventListener("click", () => calls.push("late target"));
    handle.update({ on: { click: () => calls.push("new source") } });
    el.click();
    expect(calls).toEqual(["late target", "new source"]);
  });

  test("an update with the same listeners keeps their registration and order", () => {
    const el = button();
    const calls: string[] = [];
    const layer = { on: { click: () => calls.push("source") } };
    const handle = composeElement(el, layer);
    el.addEventListener("click", () => calls.push("late target"));
    handle.update({ ...layer });
    el.click();
    expect(calls).toEqual(["source", "late target"]);
  });

  test("nested layers run deepest first: target, inner, outer", () => {
    const el = button();
    const calls: string[] = [];
    el.addEventListener("click", () => calls.push("target"));
    composeElement(el, { on: { click: () => calls.push("outer") } });
    composeElement(el, { on: { click: () => calls.push("inner") } });
    el.click();
    expect(calls).toEqual(["target", "inner", "outer"]);
  });

  test("an onclick handler property runs at the position of its first assignment", () => {
    const el = button();
    const calls: string[] = [];
    composeElement(el, { on: { click: () => calls.push("source") } });
    el.onclick = () => calls.push("target onclick");
    el.click();
    expect(calls).toEqual(["source", "target onclick"]);
  });

  test("mismatch: stopImmediatePropagation in the target suppresses the source", () => {
    const el = button();
    const calls: string[] = [];
    el.addEventListener("click", (e) => {
      calls.push("target");
      e.stopImmediatePropagation();
    });
    composeElement(el, { on: { click: () => calls.push("source") } });
    el.click();
    expect(calls).toEqual(["target"]);
  });
});

describe("de-duplication", () => {
  test("an identical function shared by target and source runs once", () => {
    const el = button();
    let calls = 0;
    const shared = () => (calls += 1);
    el.addEventListener("click", shared);
    composeElement(el, { on: { click: shared } });
    el.click();
    expect(calls).toBe(1);
  });

  test("an identical function in two layers runs once", () => {
    const el = button();
    let calls = 0;
    const shared = () => (calls += 1);
    composeElement(el, { on: { click: shared } });
    composeElement(el, { on: { click: shared } });
    el.click();
    expect(calls).toBe(1);
  });

  test("mismatch: identical function with a different capture flag runs twice", () => {
    const el = button();
    let calls = 0;
    const shared = () => (calls += 1);
    el.addEventListener("click", shared, { capture: true });
    composeElement(el, { on: { click: shared } });
    el.click();
    expect(calls).toBe(2);
  });
});

describe("listener options", () => {
  test("once fires once and is not re-registered by later updates", () => {
    const el = button();
    let calls = 0;
    const handler = () => (calls += 1);
    const handle = composeElement(el, {
      on: { click: { handler, once: true } },
    });
    el.click();
    handle.update({ on: { click: { handler, once: true } } });
    el.click();
    expect(calls).toBe(1);
  });

  test("passive listeners cannot prevent default", () => {
    const el = button();
    let prevented: boolean | undefined;
    composeElement(el, {
      on: {
        click: {
          handler: (e) => {
            e.preventDefault();
            prevented = e.defaultPrevented;
          },
          passive: true,
        },
      },
    });
    el.click();
    expect(prevented).toBe(false);
  });

  test("capture listeners on the target run before bubble listeners at target", () => {
    const el = button();
    const calls: string[] = [];
    el.addEventListener("click", () => calls.push("target bubble"));
    composeElement(el, {
      on: {
        click: { handler: () => calls.push("source capture"), capture: true },
      },
    });
    el.click();
    expect(calls).toEqual(["source capture", "target bubble"]);
  });

  test("dispose removes every source listener", () => {
    const el = button();
    let calls = 0;
    const handle = composeElement(el, {
      on: {
        click: () => (calls += 1),
        focus: { handler: () => (calls += 1), capture: true },
      },
    });
    handle.dispose();
    el.click();
    el.dispatchEvent(new FocusEvent("focus"));
    expect(calls).toBe(0);
  });
});

describe("event policies", () => {
  test("chain: preventDefault in the target does not suppress the source", () => {
    const el = button();
    const calls: string[] = [];
    el.addEventListener("click", (e) => {
      e.preventDefault();
      calls.push("target");
    });
    composeElement(el, { on: { click: () => calls.push("source") } });
    el.click();
    expect(calls).toEqual(["target", "source"]);
  });

  test("skip-source-on-default-prevented works because targets run first", () => {
    const el = button();
    const calls: string[] = [];
    el.addEventListener("click", (e) => {
      e.preventDefault();
      calls.push("target");
    });
    composeElement(
      el,
      { on: { click: () => calls.push("source") } },
      { eventPolicy: "skip-source-on-default-prevented" },
    );
    el.click();
    expect(calls).toEqual(["target"]);
  });
});
