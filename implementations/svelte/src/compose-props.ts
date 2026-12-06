import { pickCompositionPolicies } from "@universal-slots/adapter-utils";
import { mergeCompositionProps } from "@universal-slots/core";

import type { CompositionProps } from "@universal-slots/core";

import type { SvelteCompositionOptions, SvelteProps } from "./types.js";

/**
 * Whether Svelte treats `key` as an event handler on an element: `on`
 * followed by a lowercase letter. Svelte listens for the rest of the key, case
 * kept, so only a lowercase name reaches a native event. `onClick` stays an
 * ordinary prop: on a component it may be a callback such as `onValueChange`.
 */
export function isSvelteHandlerKey(key: string): boolean {
  return /^on[a-z]/.test(key);
}

// --- Class --------------------------------------------------------------------

/**
 * Flattens Svelte's class forms (string, object toggles, nested arrays, as
 * `clsx` accepts) into `tokens`, in order. A later toggle for the same name
 * wins.
 */
function collectClass(value: unknown, tokens: Map<string, boolean>): void {
  if (Array.isArray(value)) {
    for (const entry of value) collectClass(entry, tokens);
  } else if (value !== null && typeof value === "object") {
    for (const [names, on] of Object.entries(value)) {
      for (const name of names.trim().split(/\s+/)) {
        if (name) tokens.set(name, Boolean(on));
      }
    }
  } else if (typeof value === "string" || typeof value === "number") {
    for (const name of String(value).trim().split(/\s+/)) {
      if (name) tokens.set(name, true);
    }
  }
}

/**
 * Source tokens first, then target tokens, as one string; a target toggle
 * set to `false` removes a source token.
 */
export function mergeSvelteClass(source: unknown, target: unknown): unknown {
  const tokens = new Map<string, boolean>();
  collectClass(source, tokens);
  collectClass(target, tokens);
  const names = [...tokens].filter(([, on]) => on).map(([name]) => name);
  return names.length === 0 ? undefined : names.join(" ");
}

// --- Style --------------------------------------------------------------------

const hyphenate = (key: string): string =>
  key.startsWith("--")
    ? key
    : key.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`);

/** Parses `a: b; c: d`, ignoring `;` inside parentheses and quotes. */
function parseStyle(text: string): Record<string, string> {
  const style: Record<string, string> = {};
  const add = (declaration: string) => {
    const colon = declaration.indexOf(":");
    if (colon < 0) return;
    const name = declaration.slice(0, colon).trim();
    if (name) style[hyphenate(name)] = declaration.slice(colon + 1).trim();
  };
  let depth = 0;
  let quote = "";
  let start = 0;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quote) {
      if (char === "\\") index++;
      else if (char === quote) quote = "";
    } else if (char === '"' || char === "'") quote = char;
    else if (char === "(") depth++;
    else if (char === ")" && depth > 0) depth--;
    else if (char === ";" && depth === 0) {
      add(text.slice(start, index));
      start = index + 1;
    }
  }
  add(text.slice(start));
  return style;
}

function normalizeStyle(value: unknown): Record<string, unknown> | undefined {
  if (typeof value === "string") return parseStyle(value);
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    const style: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      style[hyphenate(key)] = entry;
    }
    return style;
  }
  return undefined;
}

/**
 * Normalizes each side (string or object, camelCase or kebab-case keys),
 * merges with target values winning, and returns one declaration string:
 * Svelte writes an object `style` as the text `[object Object]`.
 */
export function mergeSvelteStyle(source: unknown, target: unknown): unknown {
  const merged = { ...normalizeStyle(source), ...normalizeStyle(target) };
  const text = Object.entries(merged)
    .filter(([, value]) => value != null && value !== "")
    .map(([key, value]) => `${key}: ${String(value)}`)
    .join("; ");
  return text === "" ? undefined : text;
}

// --- Composition --------------------------------------------------------------

function stringKeys(props: SvelteProps): CompositionProps {
  const out: CompositionProps = {};
  for (const key of Object.keys(props)) out[key] = props[key];
  return out;
}

/**
 * Composes a wrapper's contributions (`source`) with the target's own props
 * (`target`) into one props object for the target to spread:
 *
 * ```svelte
 * <Button asChild>
 *   {#snippet child(props)}
 *     <a {...composeProps(props, { href: "/" })}>Home</a>
 *   {/snippet}
 * </Button>
 * ```
 *
 * Ordinary target props win, including an explicit `undefined`. Classes are
 * concatenated source-first, styles merged with target values winning, and
 * handlers run target first. Attachments (symbol keys) are kept from both
 * sides, source first.
 *
 * The result is a plain object. Svelte rebuilds a spread when anything it read
 * changes and writes only the keys whose value changed, so an inline call in
 * the spread is the intended form.
 */
export function composeProps(
  source: SvelteProps,
  target: SvelteProps,
  options: SvelteCompositionOptions = {},
): SvelteProps {
  const composed: SvelteProps = mergeCompositionProps(
    stringKeys(source),
    stringKeys(target),
    {
      isEventHandler: isSvelteHandlerKey,
      mergeClass: mergeSvelteClass,
      mergeStyle: mergeSvelteStyle,
      ...pickCompositionPolicies(options),
    },
  );
  // Core walks only string keys; attachments are symbol keys.
  for (const props of [source, target]) {
    for (const key of Object.getOwnPropertySymbols(props)) {
      composed[key] = props[key];
    }
  }
  return composed;
}
