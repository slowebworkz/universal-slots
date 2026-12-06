/**
 * Candidate 4: record composition. `composeRecord(source, own)` merges two
 * records with Core's policies, and `spread(record)` applies the result to the
 * element it is placed on. Keys follow Lit's binding prefixes: `name` is an
 * attribute, `.name` a property, `?name` a boolean attribute, `@name` a
 * listener; `class` and `style` are attributes.
 *
 *   html`<a ${spread(composeRecord(source, { href: "/p", "@click": onClick }))}>`
 *
 * Precedence follows the record, so the target's own values must be in it.
 * Bindings written on the element beside the spread are not seen.
 *
 * Research prototype only: not a public API.
 */
import { mergeCompositionProps } from "@universal-slots/core";
import { noChange, nothing } from "lit";
import { AsyncDirective } from "lit/async-directive.js";
import { directive } from "lit/directive.js";

import type { CompositionProps } from "@universal-slots/core";
import type { ElementPart } from "lit/directive.js";

export type SpreadRecord = Readonly<Record<string, unknown>>;

const styleText = (value: unknown): string | undefined => {
  if (value == null || value === "") return undefined;
  if (typeof value === "string") return value;
  return Object.entries(value as Record<string, unknown>)
    .filter(([, entry]) => entry != null && entry !== "")
    .map(
      ([key, entry]) =>
        `${key.startsWith("--") ? key : key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}: ${String(entry)}`,
    )
    .join("; ");
};

/** Core's merge with `@`-prefixed keys as handlers. */
export function composeRecord(
  source: SpreadRecord,
  own: SpreadRecord,
): SpreadRecord {
  return mergeCompositionProps(
    source as CompositionProps,
    own as CompositionProps,
    {
      isEventHandler: (key) => key.startsWith("@"),
      mergeStyle: (a, b) =>
        [styleText(a), styleText(b)].filter(Boolean).join("; ") || undefined,
    },
  );
}

class SpreadDirective extends AsyncDirective {
  #element: Element | undefined;
  #previous: SpreadRecord = {};
  readonly #handlers = new Map<string, unknown>();

  render(record: SpreadRecord) {
    void record;
    return nothing;
  }

  override update(part: ElementPart, [record]: [SpreadRecord]) {
    const element = (this.#element = part.element);
    for (const key of Object.keys(this.#previous)) {
      if (!(key in record)) this.#apply(element, key, undefined);
    }
    for (const [key, value] of Object.entries(record)) {
      if (this.#previous[key] !== value) this.#apply(element, key, value);
    }
    this.#previous = { ...record };
    return noChange;
  }

  handleEvent(event: Event) {
    const handler = this.#handlers.get(event.type);
    if (typeof handler === "function")
      (handler as (event: Event) => void)(event);
  }

  #apply(element: Element, key: string, value: unknown) {
    if (key.startsWith("@")) {
      const type = key.slice(1);
      if (value == null) {
        this.#handlers.delete(type);
        element.removeEventListener(type, this);
      } else {
        if (!this.#handlers.has(type)) element.addEventListener(type, this);
        this.#handlers.set(type, value);
      }
    } else if (key.startsWith(".")) {
      (element as unknown as Record<string, unknown>)[key.slice(1)] = value;
    } else if (key.startsWith("?")) {
      element.toggleAttribute(key.slice(1), Boolean(value));
    } else {
      const text = key === "style" ? styleText(value) : value;
      if (text == null || text === nothing) element.removeAttribute(key);
      else element.setAttribute(key, String(text));
    }
  }

  protected override disconnected() {
    for (const type of this.#handlers.keys())
      this.#element?.removeEventListener(type, this);
  }

  protected override reconnected() {
    for (const type of this.#handlers.keys())
      this.#element?.addEventListener(type, this);
  }
}

export const spread = directive(SpreadDirective);
