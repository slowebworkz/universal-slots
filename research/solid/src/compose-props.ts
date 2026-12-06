/**
 * Candidate 1, prop composition: compose a source props object (the
 * wrapper's contributions) and the target's own props into one object that
 * the target spreads. Each key is a getter, so reads stay per key and the
 * spread's effect tracks exactly what it reads.
 *
 * Research prototype only: not a public API.
 */
import { mergeCompositionProps } from "@universal-slots/core";

import type {
  CompositionProps,
  MergeCompositionPropsOptions,
} from "@universal-slots/core";

export type SolidCompositionOptions = Omit<
  MergeCompositionPropsOptions,
  "isEventHandler"
>;

type Handler = (...args: never[]) => unknown;
type Props = Record<string, unknown>;

/** Solid 2 treats `on` + an uppercase letter as a handler; `onclick` is an attribute. */
export const isSolidHandlerKey = (key: string): boolean => /^on[A-Z]/.test(key);

// --- Stable identity -------------------------------------------------------
// `assign` re-binds a handler and `spread` re-applies a ref whenever the
// value's identity changes, so the composed value for one pair of inputs
// must be the same object on every read.

const pairCache = new WeakMap<object, WeakMap<object, unknown>>();

function memoPair<T>(first: object, second: object, make: () => T): T {
  let inner = pairCache.get(first);
  if (!inner) pairCache.set(first, (inner = new WeakMap()));
  if (!inner.has(second)) inner.set(second, make());
  return inner.get(second) as T;
}

const boundCache = new WeakMap<Handler, Map<unknown, Handler>>();

/**
 * One function for any Solid handler value: a function, a `[handler, data]`
 * bound pair (called as `handler(data, event)`), or a listener object.
 * Bound pairs are rebuilt on every render, so they are cached by their
 * handler and data rather than by the array.
 */
export function toHandler(value: unknown): Handler | undefined {
  if (typeof value === "function") return value as Handler;
  if (Array.isArray(value) && typeof value[0] === "function") {
    const [handler, data] = value as [
      (data: unknown, event: Event) => unknown,
      unknown,
    ];
    let byData = boundCache.get(handler);
    if (!byData) boundCache.set(handler, (byData = new Map()));
    let bound = byData.get(data);
    if (!bound) {
      bound = ((event: Event) => handler(data, event)) as Handler;
      byData.set(data, bound);
    }
    return bound;
  }
  if (
    value !== null &&
    typeof value === "object" &&
    typeof (value as EventListenerObject).handleEvent === "function"
  ) {
    const listener = value as EventListenerObject;
    return memoPair(listener, toHandler, () => (event: Event) => {
      listener.handleEvent(event);
    }) as Handler;
  }
  return undefined;
}

// --- Class and style ----------------------------------------------------------

/**
 * Flattens Solid's class forms (string, object toggles, nested arrays) into
 * `tokens`, in order; a later toggle for the same name wins, as in Solid's
 * own `classListToObject`.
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

/**
 * Source tokens first, then target tokens, as one string. Solid accepts
 * `[source, target]` natively, but applies array and object forms by adding
 * and removing tokens, so after an update the attribute's order is no longer
 * the array's (experiment 01). A string is written whole.
 */
export function mergeSolidClass(source: unknown, target: unknown): unknown {
  const tokens = new Map<string, boolean>();
  collectClass(source, tokens);
  collectClass(target, tokens);
  const names = [...tokens].filter(([, on]) => on).map(([name]) => name);
  return names.length === 0 ? undefined : names.join(" ");
}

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

/** One object with kebab-case keys, as Solid's `style.setProperty` needs. */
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

export function mergeSolidStyle(source: unknown, target: unknown): unknown {
  const s = normalizeStyle(source);
  const t = normalizeStyle(target);
  if (!s) return t;
  if (!t) return s;
  return { ...s, ...t };
}

// --- Refs ----------------------------------------------------------------------

/** Calls a ref: a function, or (Solid 2) a nested array of them. */
function callRef(ref: unknown, element: unknown): void {
  if (Array.isArray(ref)) for (const entry of ref) callRef(entry, element);
  else if (typeof ref === "function")
    (ref as (element: unknown) => void)(element);
}

/**
 * Keeps both refs, target first, as one function. Solid 2 also accepts a ref
 * array, but Solid 1.9's spread calls a ref only when it is a function
 * (experiment 09), so one function serves both versions.
 */
function mergeRefs(source: unknown, target: unknown): unknown {
  if (source == null) return target;
  if (target == null) return source;
  return memoPair(
    target as object,
    source as object,
    () => (element: unknown) => {
      callRef(target, element);
      callRef(source, element);
    },
  );
}

// --- Composition -----------------------------------------------------------------

function only(props: Props, key: string): CompositionProps {
  return key in props ? { [key]: props[key] } : {};
}

function composeKey(
  source: Props,
  target: Props,
  key: string,
  options: MergeCompositionPropsOptions,
): unknown {
  if (key === "ref") return mergeRefs(source[key], target[key]);

  if (isSolidHandlerKey(key)) {
    const s = toHandler(source[key]);
    const t = toHandler(target[key]);
    if (s && t && s !== t) {
      // Keyed by the policy too: the same pair composes differently under
      // another eventPolicy or mergeEvent.
      const byPolicy = memoPair(t, s, () => new Map<unknown, unknown>());
      const policy = options.mergeEvent ?? options.eventPolicy ?? "chain";
      if (!byPolicy.has(policy)) {
        byPolicy.set(
          policy,
          mergeCompositionProps({ [key]: s }, { [key]: t }, options)[key],
        );
      }
      return byPolicy.get(policy);
    }
    if (key in target) return t ?? target[key];
    return s ?? source[key];
  }

  return mergeCompositionProps(only(source, key), only(target, key), options)[
    key
  ];
}

/**
 * Composes `source` onto `target`, Core's way: target-wins for ordinary props
 * (explicit `undefined` included), class source-first, style target-wins,
 * handlers target-first, both refs kept.
 *
 * The key set is fixed when this is called; values are read lazily.
 */
export function composeProps(
  source: Props,
  target: Props,
  options: SolidCompositionOptions = {},
): Props {
  const policies: MergeCompositionPropsOptions = {
    isEventHandler: isSolidHandlerKey,
    mergeClass: mergeSolidClass,
    mergeStyle: mergeSolidStyle,
    ...options,
  };
  const keys = new Set<string>();
  for (const props of [source, target]) {
    for (const key of Reflect.ownKeys(props)) {
      if (typeof key === "string") keys.add(key);
    }
  }
  const composed: Props = {};
  for (const key of keys) {
    Object.defineProperty(composed, key, {
      enumerable: true,
      configurable: true,
      get: () => composeKey(source, target, key, policies),
    });
  }
  return composed;
}
