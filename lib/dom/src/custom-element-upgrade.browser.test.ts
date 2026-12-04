/**
 * Promoted from the feasibility experiments (research/web-components).
 * Compose onto a custom element before and after it is
 * defined/connected.
 */
import { describe, expect, test } from "vitest";

import { composeElement } from "./index.js";
import { flushMicrotasks, mount, uniqueTag } from "./test/fixture.js";

function defineRecorder(tag: string) {
  const log: string[] = [];
  class Recorder extends HTMLElement {
    static observedAttributes = ["data-mode"];
    #config: unknown;
    get config(): unknown {
      return this.#config;
    }
    set config(value: unknown) {
      log.push("set config");
      this.#config = value;
    }
    attributeChangedCallback(
      name: string,
      _old: string | null,
      value: string | null,
    ) {
      log.push(`attr ${name}=${value}`);
    }
    connectedCallback() {
      log.push("connected");
    }
  }
  customElements.define(tag, Recorder);
  return log;
}

describe("custom-element targets", () => {
  test("defined and connected: properties go through the element's setter", () => {
    const tag = uniqueTag("x-defined");
    const log = defineRecorder(tag);
    const el = mount(`<${tag}></${tag}>`).firstElementChild as HTMLElement & {
      config: unknown;
    };
    const config = { size: "lg" };

    composeElement(el, { props: { config }, attrs: { "data-mode": "a" } });

    expect(el.config).toBe(config);
    expect(Object.hasOwn(el, "config")).toBe(false);
    expect(log).toContain("set config");
    expect(log).toContain("attr data-mode=a");
  });

  test("defined but not connected: composition applies without connecting", () => {
    const tag = uniqueTag("x-detached");
    const log = defineRecorder(tag);
    const el = document.createElement(tag) as HTMLElement & { config: unknown };
    composeElement(el, { props: { config: 1 } });
    expect(el.config).toBe(1);
    expect(log).toEqual(["set config"]);
  });

  test("platform hazard: a property assigned before upgrade shadows the accessor", () => {
    const tag = uniqueTag("x-naive");
    const el = mount(`<${tag}></${tag}>`).firstElementChild as HTMLElement & {
      config: unknown;
    };
    el.config = "early";
    const log = defineRecorder(tag);

    expect(Object.hasOwn(el, "config")).toBe(true);
    expect(log).not.toContain("set config");
  });

  test("before definition: property contributions are deferred until upgrade", async () => {
    const tag = uniqueTag("x-later");
    const el = mount(`<${tag}></${tag}>`).firstElementChild as HTMLElement & {
      config: unknown;
    };
    const config = { deferred: true };
    composeElement(el, { props: { config }, attrs: { "data-mode": "b" } });

    expect(Object.hasOwn(el, "config")).toBe(false);
    expect(el.getAttribute("data-mode")).toBe("b");

    const log = defineRecorder(tag);
    await customElements.whenDefined(tag);
    await flushMicrotasks();

    expect(Object.hasOwn(el, "config")).toBe(false);
    expect(el.config).toBe(config);
    // Attributes present before upgrade are delivered by the upgrade itself.
    expect(log.indexOf("attr data-mode=b")).toBeLessThan(
      log.indexOf("set config"),
    );
  });

  test("before definition and disconnected: deferred properties apply once upgraded", async () => {
    const tag = uniqueTag("x-orphan");
    const el = document.createElement(tag) as HTMLElement & { config: unknown };
    composeElement(el, { props: { config: "x" } });
    defineRecorder(tag);
    await customElements.whenDefined(tag);
    await flushMicrotasks();
    // customElements.upgrade() upgrades the disconnected element.
    expect(el.config).toBe("x");
    expect(Object.hasOwn(el, "config")).toBe(false);
  });
});
