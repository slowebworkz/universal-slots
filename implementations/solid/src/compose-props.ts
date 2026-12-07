import { pickCompositionPolicies } from "@universal-slots/adapter-utils";
import { mergeCompositionProps } from "@universal-slots/core";
import {
  isArray,
  isFunction,
  isNullish,
  isNumber,
  isObjectType,
  isString,
  mapKeys,
  unique,
} from "remeda";

import type {
  CompositionProps,
  MergeCompositionPropsOptions,
} from "@universal-slots/core";

import type { SolidCompositionOptions, SolidProps } from "./types.js";

/**
 * A callable whose signature is unknown: a handler or ref received from user
 * code. `any` parameters accept every function; `unknown[]` would reject
 * those with narrower parameters.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyFunction = (...args: any[]) => unknown;

type Handler = AnyFunction;

/** Solid's bound handler form: called as `handler(data, event)`. */
type SolidHandlerPair = readonly [handler: AnyFunction, data: unknown];

function isSolidHandlerPair(value: unknown): value is SolidHandlerPair {
  return isArray(value) && isFunction(value[0]);
}

function isEventListenerObject(value: unknown): value is EventListenerObject {
  return (
    isObjectType(value) &&
    "handleEvent" in value &&
    isFunction(value.handleEvent)
  );
}

/** Whether `value` can key a WeakMap: an object or a function. */
function isWeakKey(value: unknown): value is object {
  return isObjectType(value) || isFunction(value);
}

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

/**
 * `make()`, cached by the pair `(first, second)`. A key that cannot be weakly
 * held is not cached: the value is built on every call.
 */
function memoPair<T>(first: unknown, second: unknown, make: () => T): T {
  if (!isWeakKey(first) || !isWeakKey(second)) return make();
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
  if (isFunction(value)) return value;
  if (isSolidHandlerPair(value)) {
    const [handler, data] = value;
    let byData = boundCache.get(handler);
    if (!byData) boundCache.set(handler, (byData = new Map()));
    let bound = byData.get(data);
    if (!bound) {
      bound = (event: Event) => handler(data, event);
      byData.set(data, bound);
    }
    return bound;
  }
  if (isEventListenerObject(value)) {
    return memoPair(value, toHandler, () => (event: Event) => {
      value.handleEvent(event);
    });
  }
  return undefined;
}

// --- Class --------------------------------------------------------------------

/**
 * Flattens Solid's class forms (string, object toggles, nested arrays) into
 * `tokens`, in order. A later toggle for the same name wins, as in Solid.
 */
function collectClass(value: unknown, tokens: Map<string, boolean>): void {
  if (isArray(value)) {
    for (const entry of value) collectClass(entry, tokens);
  } else if (isObjectType(value)) {
    for (const [names, on] of Object.entries(value)) {
      for (const name of names.trim().split(/\s+/)) {
        if (name) tokens.set(name, Boolean(on));
      }
    }
  } else if (isString(value) || isNumber(value)) {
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
  if (isString(value)) return parseStyle(value);
  if (isObjectType(value) && !isArray(value)) {
    return mapKeys(value, hyphenate);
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

/**
 * Maps each merged ref to the original refs it calls, so a later merge that
 * receives it can flatten it and call each original ref once.
 */
const mergedRefs = new WeakMap<AnyFunction, readonly AnyFunction[]>();

/**
 * Collects the functions a ref calls, in order: a function, (Solid 2) a
 * nested array of them, or a ref merged earlier, expanded to its originals.
 */
function collectRefs(ref: unknown, refs: AnyFunction[]): void {
  if (isArray(ref)) {
    for (const entry of ref) collectRefs(entry, refs);
  } else if (isFunction(ref)) {
    refs.push(...(mergedRefs.get(ref) ?? [ref]));
  }
}

/**
 * Keeps both refs, target first, as one function that calls each distinct
 * ref once: the same ref on both sides, or reached again through a nested
 * array or an earlier merge, runs once. Solid 2 also accepts a ref array, but
 * a Solid 1.9 spread calls a ref only when it is a function.
 */
function mergeRefs(source: unknown, target: unknown): unknown {
  if (isNullish(source) || source === target) return target;
  if (isNullish(target)) return source;
  return memoPair(target, source, () => {
    const collected: AnyFunction[] = [];
    collectRefs(target, collected);
    collectRefs(source, collected);
    const refs = unique(collected);
    if (refs.length === 1) return refs[0];
    const merged = (element: unknown): void => {
      for (const ref of refs) ref(element);
    };
    mergedRefs.set(merged, refs);
    return merged;
  });
}

// --- Composition --------------------------------------------------------------

function pick(props: SolidProps, key: string): CompositionProps {
  return hasOwnKey(props, key) ? { [key]: props[key] } : {};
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
    if (hasOwnKey(target, key)) return targetHandler ?? target[key];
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
 * The result is a read-only proxy that reads both sides on every access, as
 * Solid's own `mergeProps` does: a key's value stays reactive, and a key
 * either side gains or loses later appears or disappears. Compose once in a
 * component body and spread the result: a call written inside the spread is
 * re-evaluated whenever the spread re-runs.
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

  const has = (key: string) => hasOwnKey(source, key) || hasOwnKey(target, key);

  return new Proxy<SolidProps>(
    {},
    {
      get(_, key, receiver) {
        if (!isString(key)) {
          return isSolidProxyMarker(key) ? receiver : undefined;
        }
        if (!has(key)) return undefined;
        return composeKey(source, target, key, mergeOptions, policyKey);
      },
      has(_, key) {
        if (!isString(key)) return isSolidProxyMarker(key);
        return has(key);
      },
      ownKeys() {
        const keys = new Set<string>();
        for (const props of [source, target]) {
          for (const key of Reflect.ownKeys(props)) {
            if (isString(key)) keys.add(key);
          }
        }
        return [...keys];
      },
      getOwnPropertyDescriptor(_, key) {
        if (!isString(key) || !has(key)) return undefined;
        return {
          enumerable: true,
          configurable: true,
          get: () => composeKey(source, target, key, mergeOptions, policyKey),
        };
      },
      set: () => false,
      defineProperty: () => false,
      deleteProperty: () => false,
    },
  );
}

/**
 * Whether `props` has `key` as its own key. Both checks are needed: `in` also
 * finds inherited keys such as `toString`, and a Solid 1.9 props proxy
 * describes every key as its own, so only its `in` is accurate.
 */
function hasOwnKey(props: SolidProps, key: string): boolean {
  return key in props && Object.hasOwn(props, key);
}

/**
 * Whether `key` is Solid 1.9's `$PROXY` symbol. Its `mergeProps` and
 * `splitProps` read a source's keys live only when `$PROXY in source`;
 * otherwise they read the keys once. The symbol is module-private, and this
 * adapter imports nothing from Solid, so it is matched by its description.
 */
function isSolidProxyMarker(key: symbol): boolean {
  return key.description === "solid-proxy";
}
