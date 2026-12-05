/**
 * Experiment 8: server markup for composed props, and hydration onto it.
 */
import { hydrate } from "@solidjs/web";
import { flush } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { commands } from "vitest/browser";

import { ComposedApp, clicks } from "./ssr-app.js";

declare module "vitest/browser" {
  interface BrowserCommands {
    renderOnServer: (
      path: string,
      name: string,
    ) => Promise<{ html: string; script: string }>;
  }
}

const disposers: (() => void)[] = [];
afterEach(() => {
  for (const dispose of disposers.splice(0)) dispose();
  document.body.replaceChildren();
  clicks.length = 0;
});

describe("08 server rendering and hydration", () => {
  it("renders the composed props on the server", async () => {
    const { html } = await commands.renderOnServer(
      "/src/experiments/ssr-app.tsx",
      "renderComposed",
    );
    const parsed = new DOMParser()
      .parseFromString(html, "text/html")
      .querySelector("button");
    expect(parsed?.getAttribute("class")).toBe("source on target");
    expect(parsed?.getAttribute("title")).toBe("target");
    expect(parsed?.dataset["source"]).toBe("1");
    expect(parsed?.style.color).toBe("red");
    expect(parsed?.style.padding).toBe("4px");
  });

  it("hydrates the server markup in place, without warnings, with handlers attached", async () => {
    const { html, script } = await commands.renderOnServer(
      "/src/experiments/ssr-app.tsx",
      "renderComposed",
    );
    // The bootstrap script defines the hydration state; inserted markup does not run scripts.
    const parsed = new DOMParser().parseFromString(script, "text/html");
    for (const tag of parsed.querySelectorAll("script")) {
      const run = document.createElement("script");
      run.textContent = tag.textContent;
      document.head.append(run);
    }
    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.append(container);
    const serverButton = container.querySelector("button");
    const warn = vi.spyOn(console, "warn");
    const error = vi.spyOn(console, "error");
    disposers.push(hydrate(() => <ComposedApp />, container));
    flush();
    const button = container.querySelector("button");
    expect(button).toBe(serverButton);
    expect(button?.className).toBe("source on target");
    expect(button?.title).toBe("target");
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    button?.click();
    expect(clicks).toEqual(["target", "source"]);
    warn.mockRestore();
    error.mockRestore();
  });
});

describe("08 server rendering: DOM composition", () => {
  it("limitation: the server markup has no DOM-composed contributions", async () => {
    const { html } = await commands.renderOnServer(
      "/src/experiments/ssr-app.tsx",
      "renderDom",
    );
    const parsed = new DOMParser()
      .parseFromString(html, "text/html")
      .querySelector("button");
    expect(parsed?.getAttribute("class")).toBe("target");
    expect(parsed?.hasAttribute("title")).toBe(false);
  });
});
