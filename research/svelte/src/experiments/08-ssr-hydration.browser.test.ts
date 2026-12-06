/**
 * Experiment 8: server markup for composed props, and hydration onto it.
 */
import { flushSync, hydrate, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { commands } from "vitest/browser";

import SsrAttached from "./components/SsrAttached.svelte";
import SsrComposed from "./components/SsrComposed.svelte";
import { clicks } from "./ssr-clicks.js";

declare module "vitest/browser" {
  interface BrowserCommands {
    renderOnServer: (path: string) => Promise<{ html: string }>;
  }
}

const apps: Record<string, unknown>[] = [];
afterEach(() => {
  for (const app of apps.splice(0)) void unmount(app);
  document.body.replaceChildren();
  clicks.length = 0;
});

function parse(html: string): HTMLButtonElement | null {
  return new DOMParser()
    .parseFromString(html, "text/html")
    .querySelector("button");
}

describe("08 server rendering and hydration: prop composition", () => {
  it("renders the composed props on the server", async () => {
    const { html } = await commands.renderOnServer(
      "/src/experiments/components/SsrComposed.svelte",
    );
    const button = parse(html);
    expect(button?.getAttribute("class")).toBe("source on target");
    expect(button?.title).toBe("target");
    expect(button?.dataset["source"]).toBe("1");
    expect(button?.style.color).toBe("red");
    expect(button?.style.padding).toBe("4px");
    expect(html).not.toContain("onclick");
  });

  it("hydrates the server markup in place, without warnings, with handlers attached", async () => {
    const { html } = await commands.renderOnServer(
      "/src/experiments/components/SsrComposed.svelte",
    );
    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.append(container);
    const serverButton = container.querySelector("button");
    const warn = vi.spyOn(console, "warn");
    const error = vi.spyOn(console, "error");
    try {
      apps.push(hydrate(SsrComposed, { target: container }));
      flushSync();
      const button = container.querySelector("button");
      expect(button).toBe(serverButton);
      expect(button?.className).toBe("source on target");
      expect(warn).not.toHaveBeenCalled();
      expect(error).not.toHaveBeenCalled();
      button?.click();
      expect(clicks).toEqual(["target", "source"]);
    } finally {
      warn.mockRestore();
      error.mockRestore();
    }
  });
});

describe("08 server rendering: attachment composition", () => {
  it("limitation: the server markup has none of the attached contributions", async () => {
    const { html } = await commands.renderOnServer(
      "/src/experiments/components/SsrAttached.svelte",
    );
    const button = parse(html);
    expect(button?.getAttribute("class")).toBe("target");
    expect(button?.hasAttribute("title")).toBe(false);
  });

  it("platform: the contributions appear only once hydration runs the attachment", async () => {
    const { html } = await commands.renderOnServer(
      "/src/experiments/components/SsrAttached.svelte",
    );
    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.append(container);
    const button = container.querySelector("button");
    expect(button?.title).toBe("");
    apps.push(hydrate(SsrAttached, { target: container }));
    flushSync();
    expect(container.querySelector("button")).toBe(button);
    expect(button?.title).toBe("source");
    expect(button?.className).toBe("source target");
  });
});
