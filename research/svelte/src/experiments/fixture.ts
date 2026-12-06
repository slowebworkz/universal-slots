import { flushSync, mount as svelteMount, unmount } from "svelte";
import { afterEach } from "vitest";

import type { Component } from "svelte";

const mounted: Record<string, unknown>[] = [];

// Clicking a test anchor would navigate the test frame away. `window` sees
// the click last, after every handler under test, so cancelling here does
// not affect what they observe.
window.addEventListener("click", (event) => {
  if (event.target instanceof Element && event.target.closest("a"))
    event.preventDefault();
});

afterEach(() => {
  for (const app of mounted.splice(0)) void unmount(app);
  document.body.replaceChildren();
});

/** Mounts `component` into a fresh container, unmounted after the test. */
export function mount<P extends Record<string, unknown>>(
  component: Component<P>,
  props: P,
): HTMLElement {
  const container = document.createElement("div");
  document.body.append(container);
  mounted.push(svelteMount(component, { target: container, props }));
  flushSync();
  return container;
}

/** The container's single element child, ignoring the Slot's markers. */
export function only(container: Element): HTMLElement {
  const elements = [...container.children].filter(
    (element) => element.tagName !== "TEMPLATE",
  );
  if (elements.length !== 1) {
    throw new Error(`Expected one element, found ${String(elements.length)}.`);
  }
  return elements[0] as HTMLElement;
}

/** Applies queued updates now. */
export { flushSync as flush };
