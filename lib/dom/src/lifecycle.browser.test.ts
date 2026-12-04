/**
 * Promoted from the feasibility experiments (research/web-components).
 * Disconnect/reconnect, moves and adoption of a composed
 * element; listener persistence and cleanup.
 */
import { describe, expect, test } from "vitest";

import { composeElement } from "./index.js";
import { flushMicrotasks, mount, uniqueTag } from "./test/fixture.js";

function defineLifecycle(tag: string) {
  const log: string[] = [];
  customElements.define(
    tag,
    class extends HTMLElement {
      connectedCallback() {
        log.push("connected");
      }
      disconnectedCallback() {
        log.push("disconnected");
      }
      adoptedCallback() {
        log.push("adopted");
      }
    },
  );
  return log;
}

describe("lifecycle", () => {
  test("contributions survive disconnect/reconnect without reinstallation", () => {
    const tag = uniqueTag("x-life");
    const log = defineLifecycle(tag);
    const root = mount(`<${tag}></${tag}>`);
    const el = root.firstElementChild as HTMLElement;
    let calls = 0;
    composeElement(el, {
      attrs: { role: "button" },
      on: { click: () => (calls += 1) },
    });

    el.remove();
    el.click(); // listeners fire on disconnected elements too
    root.append(el);
    el.click();

    expect(log).toEqual(["connected", "disconnected", "connected"]);
    expect(calls).toBe(2);
    expect(el.getAttribute("role")).toBe("button");
  });

  test("dispose while disconnected removes listeners and attributes", () => {
    const root = mount(`<button></button>`);
    const el = root.firstElementChild as HTMLElement;
    let calls = 0;
    const handle = composeElement(el, {
      attrs: { title: "t" },
      on: { click: () => (calls += 1) },
    });
    el.remove();
    handle.dispose();
    root.append(el);
    el.click();
    expect(calls).toBe(0);
    expect(el.hasAttribute("title")).toBe(false);
  });

  test("moving between parents keeps composition and owner tracking", async () => {
    const a = mount(`<button></button>`);
    const b = mount();
    const el = a.firstElementChild as HTMLElement;
    const handle = composeElement(el, { attrs: { title: "src" } });
    b.append(el);
    el.setAttribute("title", "owner");
    await flushMicrotasks();
    handle.dispose();
    expect(el.getAttribute("title")).toBe("owner");
  });

  test("adoption into another document keeps listeners; dispose still cleans up", async () => {
    const tag = uniqueTag("x-adopt");
    const log = defineLifecycle(tag);
    const root = mount(`<${tag}></${tag}>`);
    const el = root.firstElementChild as HTMLElement;
    let calls = 0;
    const handle = composeElement(el, {
      attrs: { title: "t" },
      class: "src",
      on: { ping: () => (calls += 1) },
    });

    const iframe = document.createElement("iframe");
    root.append(iframe);
    const other = iframe.contentDocument!;
    other.body.append(other.adoptNode(el));
    el.dispatchEvent(new Event("ping"));

    // The owner overwrites class in the new document; tracking survives adoption.
    el.setAttribute("class", "owner");
    await flushMicrotasks();
    expect(el.getAttribute("class")).toBe("src owner");

    expect(log).toContain("adopted");
    expect(calls).toBe(1);
    handle.dispose();
    el.dispatchEvent(new Event("ping"));
    expect(calls).toBe(1);
    expect(el.hasAttribute("title")).toBe(false);
    expect(el.getAttribute("class")).toBe("owner");
  });

  test("composition lifetime is explicit: nothing is disposed by disconnection", () => {
    const root = mount(`<button></button>`);
    const el = root.firstElementChild as HTMLElement;
    composeElement(el, { attrs: { title: "kept" } });
    el.remove();
    expect(el.getAttribute("title")).toBe("kept");
  });
});
