import { pickCompositionPolicies } from "@universal-slots/adapter-utils";
import { mergeCompositionProps } from "@universal-slots/core";
import {
  Comment,
  Fragment,
  Static,
  Text,
  cloneVNode,
  isVNode,
  normalizeClass,
  normalizeStyle,
} from "vue";

import type {
  EventCompositionPolicy,
  MergeEventPolicy,
  MergeValuePolicy,
} from "@universal-slots/core";
import type { VNode } from "vue";

import type {
  VueCompositionSource,
  VueSlotCompositionOptions,
} from "./types.js";

type Props = Record<string, unknown>;
type Handler = (...args: unknown[]) => unknown;
/** The handler type a `mergeEvent` policy receives. */
type EventHandlerValue = Parameters<MergeEventPolicy>[0];

/**
 * Vue's listener test (`isOn` in @vue/shared): `on` followed by anything but a
 * lowercase ASCII letter. Covers `onClick`, `onUpdate:modelValue` and
 * `on:custom-event`, and modifier suffixes such as `onClickOnce`.
 */
export function isVueListenerKey(key: string): boolean {
  return /^on[^a-z]/.test(key);
}

// The target's ref stays on its VNode (`vnode.ref`); a source ref is attached
// separately. `key` comes from the target alone.
const REF_KEYS = ["ref", "ref_key", "ref_for"] as const;

/** Vue's class forms (string, array, object), concatenated source-first. */
const mergeVueClass: MergeValuePolicy = (source, target) => {
  const tokens = [normalizeClass(source), normalizeClass(target)].filter(
    (value) => value !== "",
  );
  return tokens.length > 0 ? tokens.join(" ") : undefined;
};

const hyphenate = (key: string): string =>
  key.startsWith("--") ? key : key.replace(/\B([A-Z])/g, "-$1").toLowerCase();

function toStyleRecord(value: unknown): Props | undefined {
  if (value === null || value === undefined) return undefined;
  const normalized = normalizeStyle([value]) as Props | string | undefined;
  if (normalized === undefined || typeof normalized === "string") {
    return undefined;
  }
  const record: Props = {};
  for (const [key, entry] of Object.entries(normalized)) {
    record[hyphenate(key)] = entry;
  }
  return record;
}

/**
 * Vue's style forms (string, array, object) as one object each, with
 * camelCase and kebab-case keys treated as the same property. Target wins.
 */
const mergeVueStyle: MergeValuePolicy = (source, target) => {
  const sourceStyle = toStyleRecord(source);
  const targetStyle = toStyleRecord(target);
  if (!sourceStyle) return targetStyle;
  if (!targetStyle) return sourceStyle;
  return { ...sourceStyle, ...targetStyle };
};

function toHandlerList(value: unknown): Handler[] {
  if (typeof value === "function") return [value as Handler];
  if (Array.isArray(value)) {
    return value.filter(
      (entry): entry is Handler => typeof entry === "function",
    );
  }
  return [];
}

function isListenerValue(value: unknown): boolean {
  return typeof value === "function" || Array.isArray(value);
}

function skipIfDefaultPrevented(handler: Handler): Handler {
  return (...args) => {
    const [event] = args;
    if (
      typeof event === "object" &&
      event !== null &&
      "defaultPrevented" in event &&
      Boolean(event.defaultPrevented)
    ) {
      return undefined;
    }
    return handler(...args);
  };
}

/**
 * The built-in policies as one listener array, target first. Vue's DOM invoker
 * calls array entries in order and stops after `stopImmediatePropagation()`;
 * `emit` calls each entry. A function on both sides runs once.
 */
function mergeListenerArrays(
  source: unknown,
  target: unknown,
  policy: EventCompositionPolicy,
): unknown {
  const targetList = toHandlerList(target);
  const sourceList = toHandlerList(source).filter(
    (handler) => !targetList.includes(handler),
  );
  if (sourceList.length === 0) return target;
  if (targetList.length === 0) return source;
  const sourceHandlers =
    policy === "skip-source-on-default-prevented"
      ? sourceList.map(skipIfDefaultPrevented)
      : sourceList;
  return [...targetList, ...sourceHandlers];
}

/** One function that calls a listener array's entries in order. */
function asSingleHandler(value: unknown): EventHandlerValue {
  const handlers = toHandlerList(value);
  if (handlers.length === 1) return handlers[0] as EventHandlerValue;
  return ((...args: unknown[]) => {
    for (const handler of handlers) handler(...args);
  }) as EventHandlerValue;
}

function withoutRefKeys(props: Props | null | undefined): Props {
  const copy: Props = { ...props };
  for (const key of REF_KEYS) delete copy[key];
  return copy;
}

/**
 * Merge composition contributions into a Vue target's props: Core's policies
 * with Vue's class, style and listener forms.
 *
 * - Ordinary props: the target wins, including an explicit `undefined`.
 * - `class`: every Vue form, concatenated source-first.
 * - `style`: every Vue form, shallow-merged with the target winning.
 * - Listeners: target first, then source, as one array; an identical function
 *   runs once. A custom `mergeEvent` receives each side as one function.
 *
 * `ref`, `ref_key`, `ref_for` and a source `key` are not merged.
 */
export function mergeVueProps(
  sourceProps: Props,
  targetProps: Props,
  options: VueSlotCompositionOptions = {},
): Props {
  const policies = pickCompositionPolicies(options);
  const eventPolicy = policies.eventPolicy ?? "chain";
  const customMergeEvent: MergeEventPolicy | undefined = policies.mergeEvent;

  const source = withoutRefKeys(sourceProps);
  delete source["key"];
  const target = withoutRefKeys(targetProps);

  const merged = mergeCompositionProps(source, target, {
    isEventHandler: isVueListenerKey,
    mergeClass: policies.mergeClass ?? mergeVueClass,
    mergeStyle: policies.mergeStyle ?? mergeVueStyle,
    mergeEvent:
      customMergeEvent ??
      ((sourceHandler, targetHandler) =>
        mergeListenerArrays(sourceHandler, targetHandler, eventPolicy)),
  });

  // Core composes only two functions; a listener array is an ordinary value to
  // it. Merge any listener key where either side is an array.
  for (const key of Object.keys(merged)) {
    if (!isVueListenerKey(key)) continue;
    const sourceValue = source[key];
    const targetValue = target[key];
    if (!Array.isArray(sourceValue) && !Array.isArray(targetValue)) continue;
    if (!isListenerValue(sourceValue) || !isListenerValue(targetValue)) {
      continue;
    }
    merged[key] = customMergeEvent
      ? customMergeEvent(
          asSingleHandler(sourceValue),
          asSingleHandler(targetValue),
        )
      : mergeListenerArrays(sourceValue, targetValue, eventPolicy);
  }
  return merged;
}

/** True for an element or component VNode: something composition can target. */
export function isCompositionTarget(value: unknown): value is VNode {
  return (
    isVNode(value) &&
    value.type !== Comment &&
    value.type !== Text &&
    value.type !== Fragment &&
    value.type !== Static
  );
}

/**
 * Compose `source` onto one element or component VNode and return the clone.
 *
 * The target keeps its type, key, ref, directives and transition, so Vue
 * patches the same element or component instance. Its own props win. A `ref`
 * in `source` is set alongside the target's own ref.
 *
 * The clone is made from a copy of the target with empty props, so Vue's own
 * `mergeProps` does not merge the target a second time.
 */
export function composeVNode(
  target: VNode,
  source: VueCompositionSource,
  options: VueSlotCompositionOptions = {},
): VNode {
  if (!isCompositionTarget(target)) {
    throw new TypeError(
      "UniversalSlots composeVNode expects one element or component VNode.",
    );
  }
  const merged = mergeVueProps(source, target.props ?? {}, options);
  const extraProps =
    source.ref === undefined ? merged : { ...merged, ref: source.ref };
  return cloneVNode({ ...target, props: {} } as VNode, extraProps, true);
}
