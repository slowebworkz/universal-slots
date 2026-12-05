import { afterEach, vi } from "vitest";
import { createApp, nextTick } from "vue";
import type { App, Component } from "vue";

const apps: { app: App; container: HTMLElement }[] = [];

afterEach(() => {
  for (const { app, container } of apps.splice(0)) {
    app.unmount();
    container.remove();
  }
  vi.restoreAllMocks();
});

/** Mount a root component into a connected container; unmounted after each test. */
export function mount(root: Component): HTMLElement {
  const container = document.createElement("div");
  document.body.append(container);
  const app = createApp(root);
  app.config.warnHandler = (message) => warnings.push(message);
  app.config.errorHandler = (error) => errors.push(error);
  app.mount(container);
  apps.push({ app, container });
  return container;
}

/** Vue warnings raised by apps mounted through `mount`, cleared per test. */
export const warnings: string[] = [];
/** Errors thrown while rendering apps mounted through `mount`, cleared per test. */
export const errors: unknown[] = [];
afterEach(() => {
  warnings.length = 0;
  errors.length = 0;
});

/** Flush Vue's scheduler so a reactive change is rendered. */
export const flush = (): Promise<void> => nextTick();

/** The single element child of a container. */
export function only(container: Element): Element {
  const [first, ...rest] = container.children;
  if (!first || rest.length > 0) {
    throw new Error(`expected one element, got ${container.children.length}`);
  }
  return first;
}

/**
 * Wait until events are stamped later than listener attachment. Vue's DOM
 * invoker skips an event whose timestamp is not after the moment the listener
 * was attached (a guard against listeners added during dispatch), so a click
 * in the same millisecond as mounting reaches only the first of several
 * listeners.
 */
export const afterAttach = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 2));

/**
 * Render `root` to a string with Vue's server renderer, put the markup in a
 * connected container, and hydrate it. Returns the server markup and every
 * warning or error Vue raised while hydrating.
 */
export async function renderAndHydrate(root: Component): Promise<{
  container: HTMLElement;
  html: string;
  problems: string[];
}> {
  const { createSSRApp } = await import("vue");
  const { renderToString } = await import("vue/server-renderer");
  const html = await renderToString(createSSRApp(root));

  const container = document.createElement("div");
  container.innerHTML = html;
  document.body.append(container);

  const problems: string[] = [];
  const error = vi.spyOn(console, "error").mockImplementation((...args) => {
    problems.push(args.map(String).join(" "));
  });
  const app = createSSRApp(root);
  app.config.warnHandler = (message) => problems.push(message);
  app.mount(container);
  error.mockRestore();
  apps.push({ app, container });
  return { container, html, problems };
}

/**
 * An element's attributes as a sorted record, with inline style read back
 * through the CSSOM: server and client markup differ in attribute order and
 * style spacing, which is not a semantic difference.
 */
export function attributesOf(source: Element | string): Record<string, string> {
  let el: Element;
  if (typeof source === "string") {
    const template = document.createElement("template");
    template.innerHTML = source;
    el = template.content.firstElementChild!;
  } else {
    el = source;
  }
  const out: Record<string, string> = {};
  for (const { name, value } of [...el.attributes].sort((a, b) =>
    a.name.localeCompare(b.name),
  )) {
    out[name] = name === "style" ? (el as HTMLElement).style.cssText : value;
  }
  return out;
}
