/**
 * Server markup for composed props, and hydration onto it.
 */
import { flushSync, hydrate, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { commands } from "vitest/browser";

import SsrComposed from "./test/components/SsrComposed.svelte";
import { clicks } from "./test/ssr-clicks.js";

declare module "vitest/browser" {
  interface BrowserCommands {
    /** `path` is relative to implementations/svelte. */
    renderOnServer: (path: string) => Promise<{ html: string }>;
  }
}

const component = "src/test/components/SsrComposed.svelte";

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

describe("Svelte server rendering and hydration", () => {
  it("renders the composed props on the server", async () => {
    const { html } = await commands.renderOnServer(component);
    const button = parse(html);
    expect(button?.getAttribute("class")).toBe("source on target");
    expect(button?.title).toBe("target");
    expect(button?.dataset["source"]).toBe("1");
    expect(button?.style.color).toBe("red");
    expect(button?.style.padding).toBe("4px");
    expect(html).not.toContain("onclick");
  });

  it("hydrates the server markup in place, without warnings, with handlers attached", async () => {
    const { html } = await commands.renderOnServer(component);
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
