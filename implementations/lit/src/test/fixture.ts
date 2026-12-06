import { nothing, render } from "lit";
import { afterEach } from "vitest";

const containers: HTMLElement[] = [];

// Clicking a test anchor would navigate the test frame away. `window` sees
// the click last, after every handler under test, so cancelling here does
// not affect what they observe.
window.addEventListener("click", (event) => {
  if (event.target instanceof Element && event.target.closest("a"))
    event.preventDefault();
});

afterEach(() => {
  for (const container of containers.splice(0)) render(nothing, container);
  document.body.replaceChildren();
});

/** Renders `template` into a fresh container, cleared after the test. */
export function mount(template: unknown): HTMLElement {
  const container = document.createElement("div");
  document.body.append(container);
  containers.push(container);
  render(template, container);
  return container;
}

/** Re-renders `template` into a container from `mount`. */
export function rerender(container: HTMLElement, template: unknown): void {
  render(template, container);
}

/**
 * Lets queued work finish: Lit's microtask updates, the directive's listener
 * move, `composeSlottedChild`'s observers and lib/dom's microtask restores.
 */
export const settle = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0));

/** The first element matching `selector` in `root`, or a failure. */
export function find<T extends Element = HTMLElement>(
  root: ParentNode,
  selector: string,
): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`Nothing matches ${selector}.`);
  return element;
}

/** Records attribute mutations on `element` until the returned function runs. */
export function watchAttributes(element: Element): () => MutationRecord[] {
  const records: MutationRecord[] = [];
  const observer = new MutationObserver((list) => records.push(...list));
  observer.observe(element, { attributes: true });
  return () => {
    records.push(...observer.takeRecords());
    observer.disconnect();
    return records;
  };
}
