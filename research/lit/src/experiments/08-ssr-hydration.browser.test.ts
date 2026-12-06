/**
 * Experiment 8: server markup from `@lit-labs/ssr`, and hydration with
 * `@lit-labs/ssr-client`. The hydration support for LitElement must load
 * before Lit defines LitElement, so it is imported first.
 */
import "@lit-labs/ssr-client/lit-element-hydrate-support.js";

import { hydrate } from "@lit-labs/ssr-client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { commands } from "vitest/browser";

import { find, settle } from "./fixture.js";
import {
  clicks,
  serverTemplate as directiveTemplate,
} from "./ssr/directive-app.js";
import { serverTemplate as hostTemplate } from "./ssr/host-app.js";

import type { ControllerHost } from "./hosts.js";

declare module "vitest/browser" {
  interface BrowserCommands {
    /** `path` is relative to research/lit. */
    renderOnServer: (path: string) => Promise<{ html: string }>;
  }
}

afterEach(() => {
  document.body.replaceChildren();
  clicks.length = 0;
});

/** Parses server markup, declarative shadow roots included. */
function insert(html: string): HTMLElement {
  const container = document.createElement("div");
  document.body.append(container);
  container.setHTMLUnsafe(html);
  return container;
}

describe("08 server rendering: directive", () => {
  it("limitation: the server markup has none of the contributions", async () => {
    const { html } = await commands.renderOnServer(
      "src/experiments/ssr/directive-app.ts",
    );
    const anchor = find(insert(html), "a");
    expect(anchor.getAttribute("class")).toBe("own");
    expect(anchor.hasAttribute("title")).toBe(false);
  });

  it("hydrates in place without errors; the contributions and handlers apply then, target first", async () => {
    const { html } = await commands.renderOnServer(
      "src/experiments/ssr/directive-app.ts",
    );
    const container = insert(html);
    const serverAnchor = find(container, "a");
    const error = vi.spyOn(console, "error");
    try {
      hydrate(directiveTemplate(), container);
      expect(find(container, "a")).toBe(serverAnchor);
      expect(serverAnchor.getAttribute("class")).toBe("src own");
      expect(serverAnchor.title).toBe("src");
      serverAnchor.click();
      expect(clicks).toEqual(["target", "source"]);
      expect(error).not.toHaveBeenCalled();
    } finally {
      error.mockRestore();
    }
  });
});

describe("08 server rendering: controller host", () => {
  it("limitation: the server renders the host's shadow root and the child, without contributions", async () => {
    const { html } = await commands.renderOnServer(
      "src/experiments/ssr/host-app.ts",
    );
    expect(html).toContain("shadowroot");
    const anchor = find(insert(html), "a");
    expect(anchor.getAttribute("class")).toBe("own");
    expect(anchor.hasAttribute("title")).toBe(false);
  });

  it("hydrates the host and its shadow root in place; the composition applies after hydration", async () => {
    const { html } = await commands.renderOnServer(
      "src/experiments/ssr/host-app.ts",
    );
    const container = insert(html);
    const host = find<ControllerHost>(container, "lit-controller-host");
    const shadow = host.shadowRoot;
    const anchor = find(container, "a");
    const error = vi.spyOn(console, "error");
    try {
      // A top-level host is not deferred: it hydrates when it upgrades.
      expect(host.hasAttribute("defer-hydration")).toBe(false);
      hydrate(hostTemplate(), container);
      await host.updateComplete;
      await settle();
      expect(host.shadowRoot).toBe(shadow);
      expect(find(container, "a")).toBe(anchor);
      expect(anchor.getAttribute("class")).toBe("src own");
      expect(anchor.title).toBe("src");
      expect(error).not.toHaveBeenCalled();
    } finally {
      error.mockRestore();
    }
  });
});
