/**
 * Research prototype: VNode composition for Vue 3, using Core's merge rather
 * than Vue's `mergeProps`. NOT a public API.
 * See docs/design/vue-composition-feasibility.md.
 *
 * - `composeVNode(target, source)` composes onto a VNode the caller already
 *   holds, which is the shape a library with its own target extraction needs.
 * - `Slot` finds the single target in its default slot and composes its own
 *   attributes onto it.
 */
import {
  Comment,
  Fragment,
  Static,
  Text,
  cloneVNode,
  defineComponent,
  isVNode,
  normalizeClass,
  normalizeStyle,
} from "vue";
import type { VNode, VNodeArrayChildren, VNodeRef } from "vue";
import { mergeCompositionProps } from "@universal-slots/core";
import type {
  EventCompositionPolicy,
  MergeValuePolicy,
} from "@universal-slots/core";

type Props = Record<string, unknown>;
type Handler = (...args: unknown[]) => unknown;

export interface ComposeVNodeOptions {
  eventPolicy?: EventCompositionPolicy;
}

/** Vue's own listener test (`isOn` in @vue/shared): `on` + not a lowercase letter. */
export const isVueListenerKey = (key: string): boolean => /^on[^a-z]/.test(key);

// Composition-only keys: never merged as props. The target's own `ref` stays on
// its VNode (`vnode.ref`), and `key` comes from the target alone.
const REF_KEYS = ["ref", "ref_key", "ref_for"] as const;

/** Vue accepts string, array and object classes; concatenate source-first. */
const mergeClass: MergeValuePolicy = (source, target) => {
  const tokens = [normalizeClass(source), normalizeClass(target)].filter(
    (value) => value !== "",
  );
  return tokens.length > 0 ? tokens.join(" ") : undefined;
};

const hyphenate = (key: string): string =>
  key.startsWith("--") ? key : key.replace(/\B([A-Z])/g, "-$1").toLowerCase();

/**
 * Vue accepts string, array and object styles. Normalize each side to one
 * object with kebab-case keys, so `fontSize` and `font-size` are the same
 * property, then merge with the target winning.
 */
function toStyleRecord(value: unknown): Props | undefined {
  if (value == null) return undefined;
  const normalized = normalizeStyle([value]) as Props | string | undefined;
  if (normalized == null || typeof normalized === "string") return undefined;
  const out: Props = {};
  for (const [key, val] of Object.entries(normalized))
    out[hyphenate(key)] = val;
  return out;
}

const mergeStyle: MergeValuePolicy = (source, target) => {
  const s = toStyleRecord(source);
  const t = toStyleRecord(target);
  if (!s) return t;
  if (!t) return s;
  return { ...s, ...t };
};

function toHandlerList(value: unknown): Handler[] {
  if (typeof value === "function") return [value as Handler];
  if (Array.isArray(value)) return value.filter((v) => typeof v === "function");
  return [];
}

function skipIfDefaultPrevented(handler: Handler): Handler {
  return (...args) => {
    const [event] = args;
    if (
      typeof event === "object" &&
      event !== null &&
      "defaultPrevented" in event &&
      Boolean((event as { defaultPrevented: unknown }).defaultPrevented)
    ) {
      return undefined;
    }
    return handler(...args);
  };
}

/**
 * Target first, then source, as one array: Vue's DOM invoker calls array
 * entries in order and honours `stopImmediatePropagation()` between them, and
 * `emit` calls each entry. An identical function runs once.
 */
function mergeListeners(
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
  const wrapped =
    policy === "skip-source-on-default-prevented"
      ? sourceList.map(skipIfDefaultPrevented)
      : sourceList;
  return [...targetList, ...wrapped];
}

function withoutRefKeys(props: Props | null | undefined): Props {
  const out: Props = { ...props };
  for (const key of REF_KEYS) delete out[key];
  return out;
}

/** The merged props, without cloning: Core's precedence with Vue's value forms. */
export function mergeVueProps(
  sourceProps: Props,
  targetProps: Props,
  options: ComposeVNodeOptions = {},
): Props {
  const policy = options.eventPolicy ?? "chain";
  // A source cannot change the target's identity.
  const source = withoutRefKeys(sourceProps);
  delete source["key"];
  const target = withoutRefKeys(targetProps);

  const merged = mergeCompositionProps(source, target, {
    isEventHandler: isVueListenerKey,
    mergeClass,
    mergeStyle,
    // Only called for two distinct functions; arrays are handled below.
    mergeEvent: (s, t) => mergeListeners(s, t, policy),
  });

  // Core treats a listener array as an ordinary value (target wins). Merge any
  // listener key where either side is an array.
  for (const key of Object.keys(merged)) {
    if (!isVueListenerKey(key)) continue;
    if (Array.isArray(source[key]) || Array.isArray(target[key])) {
      merged[key] = mergeListeners(source[key], target[key], policy);
    }
  }
  return merged;
}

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
 * Compose `source` onto `target`. The target's own props win, its `ref` is
 * kept, and a `ref` in `source` is added beside it.
 *
 * The clone is made from a copy of the target with empty props, so
 * `cloneVNode` does not run Vue's `mergeProps` against the target a second
 * time. Supplying extra props also makes Vue diff every prop on update.
 */
export function composeVNode(
  target: VNode,
  source: Props & { ref?: VNodeRef },
  options: ComposeVNodeOptions = {},
): VNode {
  if (!isCompositionTarget(target)) {
    throw new TypeError("composeVNode() needs one element or component VNode.");
  }
  const merged = mergeVueProps(source, target.props ?? {}, options);
  const extra =
    source.ref === undefined ? merged : { ...merged, ref: source.ref };
  return cloneVNode({ ...target, props: {} } as VNode, extra, true);
}

/**
 * Flatten fragments and drop comments. Development builds keep template
 * comments and a false `v-if` leaves a comment; neither is content.
 */
export function slotContent(children: VNodeArrayChildren): unknown[] {
  const out: unknown[] = [];
  for (const child of children) {
    if (Array.isArray(child)) {
      out.push(...slotContent(child));
    } else if (isVNode(child) && child.type === Fragment) {
      out.push(...slotContent((child.children ?? []) as VNodeArrayChildren));
    } else if (isVNode(child) && child.type === Comment) {
      continue;
    } else if (child == null || typeof child === "boolean") {
      continue;
    } else if (isVNode(child) && child.type === Text) {
      if (String(child.children).trim() !== "") out.push(child);
    } else {
      out.push(child);
    }
  }
  return out;
}

export class InvalidSlotTargetError extends Error {}

/** The single composition target in slot content, or `undefined` when empty. */
export function resolveSlotTarget(
  children: VNodeArrayChildren,
): VNode | undefined {
  const content = slotContent(children);
  if (content.length === 0) return undefined;
  const [first] = content;
  if (content.length > 1 || !isCompositionTarget(first)) {
    throw new InvalidSlotTargetError(
      `Slot expects exactly one element or component, received ${content.length} item(s).`,
    );
  }
  return first;
}

/**
 * `asChild`-style composition: the component's own attributes are the source,
 * its single default-slot child is the target. `inheritAttrs: false` stops Vue
 * from merging the same attributes onto the clone again with its own rules.
 */
export const Slot = defineComponent({
  name: "UniversalSlot",
  inheritAttrs: false,
  props: {
    eventPolicy: {
      type: String as () => EventCompositionPolicy,
      default: "chain",
    },
  },
  setup(props, { attrs, slots }) {
    return () => {
      const target = resolveSlotTarget(slots.default?.() ?? []);
      if (!target) return null;
      return composeVNode(target, attrs, { eventPolicy: props.eventPolicy });
    };
  },
});

/** Praxis Kit's current Vue `asChild` merge (praxis-kit 9a96d56), kept as a baseline. */
export function praxisCloneBaseline(child: VNode, attrs: Props): VNode {
  return cloneVNode(child, attrs);
}
