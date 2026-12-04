/**
 * Research prototype: a DOM-native composition primitive for native Web
 * Components. NOT a public API and not published. It exists so the browser
 * experiments in `./experiments` exercise one concrete technique; see
 * docs/design/web-components-feasibility-results.md for the findings.
 *
 * Technique: "overlay in place". The adapter never clones, wraps or replaces
 * the target. It overlays composition contributions onto an existing Element
 * and records exactly which effects it owns, so it can remove only those.
 * Ordinary-value precedence and class/style value policies are delegated to
 * `@universal-slots/core`; this module only decides how the merged result maps
 * onto DOM attributes, properties, class tokens, inline style and listeners.
 */
import { mergeCompositionProps } from "@universal-slots/core";
import type {
  CompositionProps,
  EventCompositionPolicy,
} from "@universal-slots/core";

export type AttributeValue = string | number | boolean | null | undefined;

export interface ListenerContribution {
  readonly handler: EventListener;
  readonly capture?: boolean;
  readonly once?: boolean;
  readonly passive?: boolean;
}

/**
 * One composition layer. Each kind of contribution is declared explicitly:
 * the DOM gives no reliable way to infer whether a key is an attribute, a
 * property or an event handler.
 */
export interface DomCompositionLayer {
  readonly attrs?: Readonly<Record<string, AttributeValue>>;
  readonly props?: Readonly<Record<string, unknown>>;
  readonly class?: string;
  readonly style?: Readonly<Record<string, string | null | undefined>>;
  readonly on?: Readonly<Record<string, EventListener | ListenerContribution>>;
  /**
   * The composing component's host element. Used to order nested layers by
   * composed-tree ancestry; without it, earlier registration means outer.
   */
  readonly owner?: Element;
}

export interface ComposeElementOptions {
  readonly eventPolicy?: EventCompositionPolicy;
}

export interface CompositionHandle {
  readonly target: Element;
  update(layer: DomCompositionLayer): void;
  dispose(): void;
}

interface LayerRecord {
  layer: DomCompositionLayer;
  readonly seq: number;
  readonly handle: CompositionHandle;
}

interface AppliedEffects {
  /** attribute name -> value this adapter wrote */
  attrs: Map<string, string>;
  /** property name -> { value written, value before writing } */
  props: Map<string, { written: unknown; previous: unknown }>;
  /** class tokens this adapter added (absent before) */
  classTokens: string[];
  /** CSS property name -> value this adapter wrote */
  style: Map<string, string>;
  listeners: AbortController | undefined;
}

interface TargetState {
  readonly target: Element;
  layers: LayerRecord[];
  applied: AppliedEffects;
  /** Attributes the target's owner wrote after this adapter did. */
  readonly claimedAttrs: Set<string>;
  /** Inline style properties the target's owner wrote after this adapter did. */
  readonly claimedStyle: Set<string>;
  /** `once` listeners that already fired; never re-registered. */
  readonly firedOnce: WeakSet<EventListener>;
  readonly observer: MutationObserver;
  readonly eventPolicy: EventCompositionPolicy;
  awaitingUpgrade: boolean;
}

const states = new WeakMap<Element, TargetState>();
let nextSeq = 0;

const ELEMENT_NODE = 1;

/** Cross-realm safe: `instanceof Element` fails for nodes from an iframe. */
function assertElementTarget(target: unknown): asserts target is Element {
  if (
    typeof target !== "object" ||
    target === null ||
    (target as Node).nodeType !== ELEMENT_NODE
  ) {
    throw new TypeError(
      "composeElement requires exactly one Element target; text, comment, fragment, collection and nullish targets are not supported.",
    );
  }
}

function emptyEffects(): AppliedEffects {
  return {
    attrs: new Map(),
    props: new Map(),
    classTokens: [],
    style: new Map(),
    listeners: undefined,
  };
}

function toKebab(name: string): string {
  return name.startsWith("--")
    ? name
    : name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
}

/**
 * aria-* and data-* are enumerated/string attributes: `false` must serialize
 * as "false", not as absence. Other booleans are presence attributes.
 */
function serializeAttribute(
  name: string,
  value: AttributeValue,
): string | undefined {
  if (value === undefined || value === null) return undefined;
  const stringValued = name.startsWith("aria-") || name.startsWith("data-");
  if (typeof value === "boolean") {
    if (stringValued) return String(value);
    return value ? "" : undefined;
  }
  if (typeof value === "string" || typeof value === "number") {
    return String(value);
  }
  throw new TypeError(
    `Attribute contribution "${name}" must be a string, number, boolean or nullish; use props for object values.`,
  );
}

function composedParent(node: Node): Node | null {
  if (node.parentNode) return node.parentNode;
  const root = node as Partial<ShadowRoot>;
  return root.host ?? null;
}

function isComposedAncestor(ancestor: Node, node: Node): boolean {
  for (let n = composedParent(node); n; n = composedParent(n)) {
    if (n === ancestor) return true;
  }
  return false;
}

/** Negative when `a` is outer relative to `b`. */
function compareLayers(a: LayerRecord, b: LayerRecord): number {
  const ao = a.layer.owner;
  const bo = b.layer.owner;
  if (ao && bo && ao !== bo) {
    if (isComposedAncestor(ao, bo)) return -1;
    if (isComposedAncestor(bo, ao)) return 1;
  }
  return a.seq - b.seq;
}

function isUndefinedCustomElement(el: Element): boolean {
  // A valid custom-element name contains a hyphen. `:defined` is false until
  // the element is upgraded (definition registered and element upgraded).
  return el.localName.includes("-") && !el.matches(":defined");
}

function normalizeListener(
  value: EventListener | ListenerContribution,
): ListenerContribution {
  return typeof value === "function" ? { handler: value } : value;
}

interface MergedLayer {
  attrs: CompositionProps;
  props: CompositionProps;
  classValue: string | undefined;
  style: CompositionProps;
  /** type -> listeners, innermost layer first */
  on: Map<string, ListenerContribution[]>;
}

const noEvents = { isEventHandler: () => false };

/** Fold layers outermost -> innermost with core's target-wins policies. */
function mergeLayers(layers: readonly LayerRecord[]): MergedLayer {
  let attrs: CompositionProps = {};
  let props: CompositionProps = {};
  let classProps: CompositionProps = {};
  let style: CompositionProps = {};
  for (const { layer } of layers) {
    attrs = mergeCompositionProps(attrs, { ...layer.attrs }, noEvents);
    props = mergeCompositionProps(props, { ...layer.props }, noEvents);
    classProps = mergeCompositionProps(
      classProps,
      Object.hasOwn(layer, "class") ? { class: layer.class } : {},
      noEvents,
    );
    style = mergeCompositionProps(
      { style },
      { style: { ...layer.style } },
      noEvents,
    ).style as CompositionProps;
  }

  const on = new Map<string, ListenerContribution[]>();
  for (const { layer } of [...layers].reverse()) {
    for (const [type, value] of Object.entries(layer.on ?? {})) {
      const list = on.get(type) ?? [];
      const contribution = normalizeListener(value);
      // Identical handler references from different layers run once.
      if (!list.some((l) => l.handler === contribution.handler)) {
        list.push(contribution);
      }
      on.set(type, list);
    }
  }

  return {
    attrs,
    props,
    classValue: classProps.class as string | undefined,
    style,
    on,
  };
}

function processOwnerMutations(
  state: TargetState,
  records: MutationRecord[],
): boolean {
  let classTouched = false;
  for (const record of records) {
    const name = record.attributeName;
    if (record.type !== "attributes" || name === null) continue;
    if (name === "class") {
      classTouched = true;
    } else if (name === "style") {
      for (const [prop, written] of state.applied.style) {
        const el = state.target as HTMLElement;
        if (el.style.getPropertyValue(prop) !== written) {
          state.claimedStyle.add(prop);
          state.applied.style.delete(prop);
        }
      }
    } else if (state.applied.attrs.has(name)) {
      // The owner wrote or removed an attribute we contributed. Its value
      // (including absence) is now the target's explicit value: target wins.
      state.claimedAttrs.add(name);
      state.applied.attrs.delete(name);
    }
  }
  return classTouched;
}

function revertEffects(state: TargetState): void {
  const el = state.target as HTMLElement;
  const { applied } = state;

  for (const [name, written] of applied.attrs) {
    if (el.getAttribute(name) === written) el.removeAttribute(name);
  }
  for (const [name, { written, previous }] of applied.props) {
    if ((el as unknown as Record<string, unknown>)[name] === written) {
      (el as unknown as Record<string, unknown>)[name] = previous;
    }
  }
  if (applied.classTokens.length > 0) {
    el.classList.remove(...applied.classTokens);
    if (el.getAttribute("class") === "") el.removeAttribute("class");
  }
  for (const [prop, written] of applied.style) {
    if (el.style.getPropertyValue(prop) === written) {
      el.style.removeProperty(prop);
    }
  }
  if (el.getAttribute("style") === "") el.removeAttribute("style");
  applied.listeners?.abort();
  state.applied = emptyEffects();
}

function applyClassTokens(state: TargetState, classValue: unknown): void {
  const el = state.target;
  if (typeof classValue !== "string") return;
  const tokens = classValue.split(/\s+/).filter(Boolean);
  const added = tokens.filter((t) => !el.classList.contains(t));
  if (added.length === 0) return;
  // Contract order: source tokens first, target tokens last.
  const existing = el.getAttribute("class")?.trim();
  el.setAttribute(
    "class",
    existing ? `${added.join(" ")} ${existing}` : added.join(" "),
  );
  state.applied.classTokens.push(...added);
}

function applyEffects(state: TargetState, merged: MergedLayer): void {
  const el = state.target as HTMLElement;
  const { applied } = state;

  for (const [name, value] of Object.entries(merged.attrs)) {
    const serialized = serializeAttribute(name, value as AttributeValue);
    if (serialized === undefined) continue;
    if (state.claimedAttrs.has(name) || el.hasAttribute(name)) continue;
    el.setAttribute(name, serialized);
    applied.attrs.set(name, serialized);
  }

  if (isUndefinedCustomElement(el)) {
    // Assigning now would create own properties that shadow the element's
    // accessors after upgrade. Defer until the definition exists.
    if (!state.awaitingUpgrade && Object.keys(merged.props).length > 0) {
      state.awaitingUpgrade = true;
      void customElements.whenDefined(el.localName).then(() => {
        state.awaitingUpgrade = false;
        if (states.get(el) !== state) return;
        customElements.upgrade(el);
        reconcile(state);
      });
    }
  } else {
    const record = el as unknown as Record<string, unknown>;
    for (const [name, value] of Object.entries(merged.props)) {
      if (value === undefined) continue;
      // Only an own instance property is observable as "explicitly set by
      // the target"; IDL defaults are indistinguishable from owner values.
      if (Object.hasOwn(el, name)) continue;
      const previous = record[name];
      record[name] = value;
      applied.props.set(name, { written: record[name], previous });
    }
  }

  applyClassTokens(state, merged.classValue);

  for (const [rawName, value] of Object.entries(merged.style)) {
    if (typeof value !== "string" || value === "") continue;
    const prop = toKebab(rawName);
    if (state.claimedStyle.has(prop)) continue;
    if (el.style.getPropertyValue(prop) !== "") continue;
    el.style.setProperty(prop, value);
    applied.style.set(prop, el.style.getPropertyValue(prop));
  }

  if (merged.on.size > 0) {
    const controller = new AbortController();
    applied.listeners = controller;
    for (const [type, listeners] of merged.on) {
      for (const contribution of listeners) {
        if (contribution.once && state.firedOnce.has(contribution.handler)) {
          continue;
        }
        el.addEventListener(type, wrapListener(state, contribution), {
          capture: contribution.capture ?? false,
          once: contribution.once ?? false,
          passive: contribution.passive ?? false,
          signal: controller.signal,
        });
      }
    }
  }
}

/**
 * Register the caller's function itself whenever possible so the platform's
 * own de-duplication (same type, callback and capture) applies against an
 * identical target listener. Wrapping is needed only for `once` bookkeeping
 * and the default-prevented policy.
 */
function wrapListener(
  state: TargetState,
  contribution: ListenerContribution,
): EventListener {
  const { handler } = contribution;
  const skipIfPrevented =
    state.eventPolicy === "skip-source-on-default-prevented";
  if (!contribution.once && !skipIfPrevented) return handler;
  return (event) => {
    if (contribution.once) state.firedOnce.add(handler);
    if (skipIfPrevented && event.defaultPrevented) return;
    handler.call(state.target, event);
  };
}

function reconcile(state: TargetState): void {
  // 1. Anything observed so far was written by the owner, not by us.
  processOwnerMutations(state, state.observer.takeRecords());
  // 2. Remove our previous effects, 3. compute and apply the new ones.
  revertEffects(state);
  const ordered = [...state.layers].sort(compareLayers);
  applyEffects(state, mergeLayers(ordered));
  // 4. Discard records produced by our own writes.
  state.observer.takeRecords();
}

function onOwnerMutation(state: TargetState, records: MutationRecord[]): void {
  const classTouched = processOwnerMutations(state, records);
  if (!classTouched) return;
  // Class tokens concatenate rather than compete, so tokens the owner
  // overwrote are restored. Runs as a microtask, before the next paint.
  const ordered = [...state.layers].sort(compareLayers);
  state.applied.classTokens = state.applied.classTokens.filter((t) =>
    state.target.classList.contains(t),
  );
  applyClassTokens(state, mergeLayers(ordered).classValue);
  state.observer.takeRecords();
}

function getState(
  target: Element,
  options: ComposeElementOptions,
): TargetState {
  const existing = states.get(target);
  if (existing) return existing;
  const state: TargetState = {
    target,
    layers: [],
    applied: emptyEffects(),
    claimedAttrs: new Set(),
    claimedStyle: new Set(),
    firedOnce: new WeakSet(),
    observer: new MutationObserver((records) =>
      onOwnerMutation(state, records),
    ),
    eventPolicy: options.eventPolicy ?? "chain",
    awaitingUpgrade: false,
  };
  state.observer.observe(target, { attributes: true });
  states.set(target, state);
  return state;
}

/**
 * Compose one layer of contributions onto an existing element in place.
 * Calling it again with the same layer object for the same target returns the
 * existing handle (repeated application is idempotent).
 */
export function composeElement(
  target: unknown,
  layer: DomCompositionLayer,
  options: ComposeElementOptions = {},
): CompositionHandle {
  assertElementTarget(target);
  const state = getState(target, options);

  const existing = state.layers.find((r) => r.layer === layer);
  if (existing) return existing.handle;

  let disposed = false;
  const handle: CompositionHandle = {
    target,
    update(next) {
      if (disposed) throw new Error("Composition handle was disposed.");
      record.layer = next;
      reconcile(state);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      state.layers = state.layers.filter((r) => r !== record);
      if (state.layers.length > 0) {
        reconcile(state);
        return;
      }
      processOwnerMutations(state, state.observer.takeRecords());
      revertEffects(state);
      state.observer.disconnect();
      states.delete(target);
    },
  };
  const record: LayerRecord = { layer, seq: nextSeq++, handle };
  state.layers.push(record);
  reconcile(state);
  return handle;
}
