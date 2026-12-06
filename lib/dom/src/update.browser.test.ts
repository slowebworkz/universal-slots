/**
 * `update` moves the target from the applied contributions to the new ones,
 * writing only what changed. An update with equal contributions writes
 * nothing and keeps listener registration.
 */
import { describe, expect, test } from "vitest";

import { composeElement } from "./index.js";
import { mount } from "./test/fixture.js";

function button(html = `<button class="t"></button>`): HTMLButtonElement {
  return mount(html).firstElementChild as HTMLButtonElement;
}

/** Records attribute mutations on `el` until `stop` is called. */
function watch(el: Element) {
  const observer = new MutationObserver(() => undefined);
  observer.observe(el, { attributes: true, attributeOldValue: true });
  return () => {
    const records = observer.takeRecords();
    observer.disconnect();
    return records.map((r) => r.attributeName);
  };
}

describe("update with equal contributions", () => {
  test("writes no attribute, class or style mutation", () => {
    const el = button();
    const handler = () => undefined;
    const make = () => ({
      class: "src",
      attrs: { "aria-pressed": true, title: "hi" },
      style: { color: "red", "--gap": "4px" },
      props: { tabIndex: 3 },
      on: { click: handler },
    });
    const handle = composeElement(el, make());
    const stop = watch(el);
    handle.update(make());
    handle.update(make());
    expect(stop()).toEqual([]);
    expect(el.tabIndex).toBe(3);
  });

  test("keeps listener registration across many updates", () => {
    const el = button();
    const calls: string[] = [];
    const handler = () => calls.push("source");
    const handle = composeElement(el, { on: { click: handler } });
    el.addEventListener("click", () => calls.push("late target"));
    for (let i = 0; i < 3; i += 1) handle.update({ on: { click: handler } });
    el.click();
    expect(calls).toEqual(["source", "late target"]);
  });

  test("a style value the browser normalizes is still recognized as unchanged", () => {
    const el = button();
    const make = () => ({ style: { color: "#FFF", margin: "0" } });
    const handle = composeElement(el, make());
    const stop = watch(el);
    handle.update(make());
    expect(stop()).toEqual([]);
  });

  test("reconciling for another layer leaves this layer's effects in place", () => {
    const el = button();
    const calls: string[] = [];
    const outer = () => calls.push("outer");
    composeElement(el, { attrs: { title: "o" }, on: { click: outer } });
    el.addEventListener("click", () => calls.push("late target"));
    const inner = composeElement(el, { attrs: { role: "switch" } });
    const stop = watch(el);
    inner.update({ attrs: { role: "switch" } });
    expect(stop()).toEqual([]);
    el.click();
    expect(calls).toEqual(["outer", "late target"]);
  });
});

describe("update with changed contributions", () => {
  test("writes only the changed attribute", () => {
    const el = button();
    const handle = composeElement(el, {
      attrs: { title: "a", role: "switch" },
    });
    const stop = watch(el);
    handle.update({ attrs: { title: "b", role: "switch" } });
    expect(stop().every((name) => name === "title")).toBe(true);
    expect(el.getAttribute("title")).toBe("b");
    expect(el.getAttribute("role")).toBe("switch");
  });

  test("removes withdrawn contributions and keeps the target's own values", () => {
    const el = button(
      `<button class="t" title="own" style="color: blue"></button>`,
    );
    const handle = composeElement(el, {
      class: "a b",
      attrs: { title: "src", role: "switch" },
      style: { color: "red", margin: "1px" },
      props: { tabIndex: 3 },
    });
    handle.update({ class: "b" });
    expect(el.getAttribute("class")).toBe("b t");
    expect(el.getAttribute("title")).toBe("own");
    expect(el.hasAttribute("role")).toBe(false);
    expect(el.getAttribute("style")).toBe("color: blue;");
    expect(el.tabIndex).toBe(0);
  });

  test("changes a property and restores the original on disposal", () => {
    const el = button();
    const handle = composeElement(el, { props: { tabIndex: 3 } });
    handle.update({ props: { tabIndex: 5 } });
    expect(el.tabIndex).toBe(5);
    handle.dispose();
    expect(el.tabIndex).toBe(0);
  });

  test("an attribute the owner removed and then gave back to composition applies again", () => {
    const el = button(`<button title="own"></button>`);
    const make = () => ({ attrs: { title: "src" } });
    const handle = composeElement(el, make());
    expect(el.getAttribute("title")).toBe("own");
    el.removeAttribute("title");
    handle.update(make());
    expect(el.getAttribute("title")).toBe("src");
  });

  test("changing one event type leaves another type's registration alone", () => {
    const el = button();
    const calls: string[] = [];
    const focus = () => calls.push("source focus");
    const handle = composeElement(el, {
      on: { click: () => calls.push("source click"), focus },
    });
    el.addEventListener("focus", () => calls.push("late focus"));
    handle.update({ on: { click: () => calls.push("new click"), focus } });
    el.dispatchEvent(new Event("focus"));
    el.click();
    expect(calls).toEqual(["source focus", "late focus", "new click"]);
  });
});
