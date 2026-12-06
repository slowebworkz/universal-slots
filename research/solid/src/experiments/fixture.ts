import { render } from "@solidjs/web";
import { flush } from "solid-js";
import { afterEach } from "vitest";

import type { JSX } from "@solidjs/web";

const disposers: (() => void)[] = [];

afterEach(() => {
  for (const dispose of disposers.splice(0)) dispose();
  document.body.replaceChildren();
});

/** Renders `code` into a fresh container, disposed after the test. */
export function mount(code: () => JSX.Element): HTMLElement {
  const container = document.createElement("div");
  document.body.append(container);
  disposers.push(render(code, container));
  flush();
  return container;
}

/** The container's single element child. */
export function only(container: Element): HTMLElement {
  const elements = [...container.children];
  if (elements.length !== 1) {
    throw new Error(`Expected one element, found ${String(elements.length)}.`);
  }
  return elements[0] as HTMLElement;
}

/** Applies queued updates now. */
export { flush };
