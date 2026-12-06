import { pickCompositionPolicies } from "@universal-slots/adapter-utils";
import { mergeCompositionProps } from "@universal-slots/core";

import type {
  CompositionProps,
  MergeCompositionPropsOptions,
} from "@universal-slots/core";

import type { SolidCompositionOptions, SolidProps } from "./types.js";

type Handler = (...args: never[]) => unknown;

/**
 * Whether Solid treats `key` as an event handler: `on` followed by a capital
 * letter. Solid 2 sets a lowercase `onclick` as an attribute.
 */
export function isSolidHandlerKey(key: string): boolean {
  return /^on[A-Z]/.test(key);
}

// --- Stable identity --------------------------------------------------------
// Solid re-binds a handler and re-runs a ref whenever the value's identity
// changes, so the composed value for the same inputs must be the same object
// on every read.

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
 * pair (called as `handler(data, event)`), or a listener object. Bound pairs
 * are rebuilt on every render, so they are cached by handler and data, not by
 * the array.
 */
function toHandler(value: unknown): Handler | undefined {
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

// --- Class --------------------------------------------------------------------

/**
 * Flattens Solid's class forms (string, object toggles, nested arrays) into
 * `tokens`, in order. A later toggle for the same name wins, as in Solid.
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
 * set to `false` removes a source token. Solid applies array and object class
 * forms by adding and removing tokens, which reorders them after an update,
 * so the result is a string, written whole.
 */
export function mergeSolidClass(source: unknown, target: unknown): unknown {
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

/** One object with kebab-case keys: Solid sets style keys with `setProperty`. */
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
 * Normalizes each side (string or object, camelCase or kebab-case keys) to
 * one kebab-case object, then merges with target values winning.
 */
export function mergeSolidStyle(source: unknown, target: unknown): unknown {
  const sourceStyle = normalizeStyle(source);
  const targetStyle = normalizeStyle(target);
  if (!sourceStyle) return targetStyle;
  if (!targetStyle) return sourceStyle;
  return { ...sourceStyle, ...targetStyle };
}

// --- Refs ---------------------------------------------------------------------

/** Calls a ref: a function, or (Solid 2) a nested array of them. */
function callRef(ref: unknown, element: unknown): void {
  if (Array.isArray(ref)) {
    for (const entry of ref) callRef(entry, element);
  } else if (typeof ref === "function") {
    (ref as (element: unknown) => void)(element);
  }
}

/**
 * Keeps both refs, target first, as one function. Solid 2 also accepts a ref
 * array, but a Solid 1.9 spread calls a ref only when it is a function.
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

// --- Composition --------------------------------------------------------------

function pick(props: SolidProps, key: string): CompositionProps {
  return key in props ? { [key]: props[key] } : {};
}

function composeKey(
  source: SolidProps,
  target: SolidProps,
  key: string,
  options: MergeCompositionPropsOptions,
  policyKey: unknown,
): unknown {
  if (key === "ref") return mergeRefs(source[key], target[key]);

  if (isSolidHandlerKey(key)) {
    const sourceHandler = toHandler(source[key]);
    const targetHandler = toHandler(target[key]);
    if (sourceHandler && targetHandler && sourceHandler !== targetHandler) {
      // Keyed by the policy too: the same pair composes differently under
      // another eventPolicy or mergeEvent.
      const byPolicy = memoPair(
        targetHandler,
        sourceHandler,
        () => new Map<unknown, unknown>(),
      );
      if (!byPolicy.has(policyKey)) {
        byPolicy.set(
          policyKey,
          mergeCompositionProps(
            { [key]: sourceHandler },
            { [key]: targetHandler },
            options,
          )[key],
        );
      }
      return byPolicy.get(policyKey);
    }
    if (key in target) return targetHandler ?? target[key];
    return sourceHandler ?? source[key];
  }

  return mergeCompositionProps(pick(source, key), pick(target, key), options)[
    key
  ];
}

/**
 * Composes a wrapper's contributions (`source`) with the target's own props
 * (`target`) into one props object for the target to spread:
 *
 * ```tsx
 * <Button asChild>{(props) => <a {...composeProps(props, { href: "/" })} />}</Button>
 * ```
 *
 * Ordinary target props win, including an explicit `undefined`. Classes are
 * concatenated source-first, styles merged with target values winning,
 * handlers run target first, and both refs are called, target first.
 *
 * Every key is a getter that reads both sides when it is read, so the result
 * stays reactive key by key. The set of keys is read once, when this is
 * called. Compose once in a component body and spread the result: a call
 * written inside the spread is re-evaluated whenever the spread re-runs.
 */
export function composeProps(
  source: SolidProps,
  target: SolidProps,
  options: SolidCompositionOptions = {},
): SolidProps {
  const policies = pickCompositionPolicies(options);
  const mergeOptions: MergeCompositionPropsOptions = {
    isEventHandler: isSolidHandlerKey,
    mergeClass: mergeSolidClass,
    mergeStyle: mergeSolidStyle,
    ...policies,
  };
  const policyKey = policies.mergeEvent ?? policies.eventPolicy ?? "chain";

  const keys = new Set<string>();
  for (const props of [source, target]) {
    for (const key of Reflect.ownKeys(props)) {
      if (typeof key === "string") keys.add(key);
    }
  }
  const composed: SolidProps = {};
  for (const key of keys) {
    Object.defineProperty(composed, key, {
      enumerable: true,
      configurable: true,
      get: () => composeKey(source, target, key, mergeOptions, policyKey),
    });
  }
  return composed;
}
