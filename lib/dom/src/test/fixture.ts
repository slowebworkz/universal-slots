import { afterEach } from "vitest";

const containers: HTMLElement[] = [];

afterEach(() => {
  for (const c of containers.splice(0)) c.remove();
});

/** A connected container that is removed after each test. */
export function mount(html = ""): HTMLElement {
  const container = document.createElement("div");
  container.innerHTML = html;
  document.body.append(container);
  containers.push(container);
  return container;
}

let counter = 0;
/** A unique custom-element name, since definitions cannot be removed. */
export function uniqueTag(prefix: string): string {
  counter += 1;
  return `${prefix}-${counter}-${Math.random().toString(36).slice(2, 7)}`;
}

/** Let MutationObserver callbacks (microtasks) run. */
export function flushMicrotasks(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}
