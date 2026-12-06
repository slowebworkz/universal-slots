/**
 * Candidate 1, prop composition: compose a source props object (the
 * wrapper's contributions) and the target's own props into one plain object
 * that the target spreads. Svelte rebuilds a spread's object whenever
 * anything it read changes and writes only the keys whose value changed, so
 * the composed object need not be lazy.
 *
 * Research prototype only: not a public API.
 */
import { mergeCompositionProps } from "@universal-slots/core";

import type {
  CompositionProps,
  MergeCompositionPropsOptions,
} from "@universal-slots/core";

export type SvelteCompositionOptions = Omit<
  MergeCompositionPropsOptions,
  "isEventHandler"
>;

type Props = Record<string | symbol, unknown>;

/**
 * On an element, Svelte binds any key starting with exactly `on` as a
 * listener for the rest of the key, case kept. Only a lowercase event name
 * reaches a native event, so only `on` + a lowercase letter is a handler.
 * `onClick` stays an ordinary prop: on a component it may be a callback.
 */
export const isSvelteHandlerKey = (key: string): boolean =>
  /^on[a-z]/.test(key);

// --- Class ------------------------------------------------------------------

/**
 * Flattens Svelte's class forms (string, object toggles, nested arrays, as
 * `clsx` accepts) into `tokens`, in order; a later toggle for one name wins.
 */
function collectClass(value: unknown, tokens: Map<string, boolean>): void {
  if (Array.isArray(value)) {
    for (const entry of value) collectClass(entry, tokens);
  } else if (value !== null && typeof value === "object") {
    for (const [names, on] of Object.entries(value)) {
      for (const name of names.trim().split(/\s+/))
        if (name) tokens.set(name, Boolean(on));
    }
  } else if (typeof value === "string" || typeof value === "number") {
    for (const name of String(value).trim().split(/\s+/))
      if (name) tokens.set(name, true);
  }
}

/** Source tokens first, then target tokens, as one string. */
export function mergeSvelteClass(source: unknown, target: unknown): unknown {
  const tokens = new Map<string, boolean>();
  collectClass(source, tokens);
  collectClass(target, tokens);
  const names = [...tokens].filter(([, on]) => on).map(([name]) => name);
  return names.length === 0 ? undefined : names.join(" ");
}

// --- Style ------------------------------------------------------------------

const hyphenate = (key: string): string =>
  key.startsWith("--")
    ? key
    : key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

/** Parses `a: b; c: d`, ignoring `;` inside parentheses and quotes. */
function parseStyle(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  let depth = 0;
  let quote = "";
  let start = 0;
  const add = (declaration: string) => {
    const colon = declaration.indexOf(":");
    if (colon < 0) return;
    const name = declaration.slice(0, colon).trim();
    const value = declaration.slice(colon + 1).trim();
    if (name) out[hyphenate(name)] = value;
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quote) {
      if (char === "\\") i++;
      else if (char === quote) quote = "";
    } else if (char === '"' || char === "'") quote = char;
    else if (char === "(") depth++;
    else if (char === ")" && depth > 0) depth--;
    else if (char === ";" && depth === 0) {
      add(text.slice(start, i));
      start = i + 1;
    }
  }
  add(text.slice(start));
  return out;
}

function normalizeStyle(value: unknown): Record<string, unknown> | undefined {
  if (value == null || value === false) return undefined;
  if (typeof value === "string") return parseStyle(value);
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value))
      out[hyphenate(key)] = entry;
    return out;
  }
  return undefined;
}

/**
 * Target keys win. The result is a string: Svelte's `style` attribute
 * renders an object as `[object Object]`.
 */
export function mergeSvelteStyle(source: unknown, target: unknown): unknown {
  const merged = { ...normalizeStyle(source), ...normalizeStyle(target) };
  const text = Object.entries(merged)
    .filter(([, value]) => value != null && value !== "")
    .map(([key, value]) => `${key}: ${String(value)}`)
    .join("; ");
  return text === "" ? undefined : text;
}

// --- Composition ------------------------------------------------------------

function stringKeys(props: Props): CompositionProps {
  const out: CompositionProps = {};
  for (const key of Object.keys(props)) out[key] = props[key];
  return out;
}

/**
 * Composes `source` onto `target`, Core's way: target-wins for ordinary props
 * (explicit `undefined` included), class source-first, style target-wins,
 * lowercase handlers target-first. Symbol keys (attachments) are kept from
 * both sides, source first; Core's merge walks only the target's string keys.
 */
export function composeProps(
  source: Props,
  target: Props,
  options: SvelteCompositionOptions = {},
): Props {
  const merged: Props = mergeCompositionProps(
    stringKeys(source),
    stringKeys(target),
    {
      isEventHandler: isSvelteHandlerKey,
      mergeClass: mergeSvelteClass,
      mergeStyle: mergeSvelteStyle,
      ...options,
    },
  );
  for (const props of [source, target]) {
    for (const key of Object.getOwnPropertySymbols(props)) {
      merged[key] = props[key];
    }
  }
  return merged;
}
