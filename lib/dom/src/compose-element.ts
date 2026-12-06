/**
 * DOM-native composition primitive: "overlay in place".
 *
 * Composition contributions are overlaid onto an existing Element. The target
 * is never cloned, wrapped or replaced, and the adapter records exactly which
 * effects it owns so it can remove only those. Ordinary-value precedence and
 * class/style value policies are delegated to `@universal-slots/core`; this
 * module decides how the merged result maps onto DOM attributes, properties,
 * class tokens, inline style and listeners.
 *
 * Ownership model: the target's owner (plain code, a custom element, another
 * renderer) owns every attribute, inline style property and own property that
 * is present when composition is applied, and every contributed attribute or
 * style property it writes or removes afterwards. A MutationObserver separates
 * owner writes from adapter writes. See docs/design/web-components-slot-semantics.md.
 */
import { mergeCompositionProps } from "@universal-slots/core";
import type { CompositionProps } from "@universal-slots/core";

import type {
  AttributeValue,
  ComposeElementOptions,
  CompositionHandle,
  CompositionListener,
  DomCompositionLayer,
  DomEventPolicy,
  ListenerValue,
} from "./types.js";

interface LayerRecord {
  layer: DomCompositionLayer;
  readonly eventPolicy: DomEventPolicy;
  readonly seq: number;
  readonly handle: CompositionHandle;
}

interface AppliedEffects {
  /** attribute name -> value this adapter wrote */
  attrs: Map<string, string>;
  /**
   * property name -> { value contributed, value read back after writing,
   * value before writing }
   */
  props: Map<
    string,
    { assigned: unknown; written: unknown; previous: unknown }
  >;
  /** class tokens this adapter added (absent before) */
  classTokens: string[];
  /** CSS property name -> { value contributed, value read back after writing } */
  style: Map<string, { assigned: string; written: string }>;
  /** event type -> the listeners registered for it and their controller */
  listeners: Map<string, AppliedListeners>;
}

interface AppliedListeners {
  readonly listeners: readonly NormalizedListener[];
  readonly controller: AbortController;
}

interface TargetState {
  readonly target: Element;
  layers: LayerRecord[];
  applied: AppliedEffects;
  /** Attributes the target's owner wrote or removed after this adapter wrote them. */
  readonly claimedAttrs: Set<string>;
  /** Inline style properties the target's owner wrote after this adapter did. */
  readonly claimedStyle: Set<string>;
  /** `once` listeners that already fired; never re-registered. */
  readonly firedOnce: WeakSet<CompositionListener>;
  readonly observer: MutationObserver;
  awaitingUpgrade: boolean;
}

interface NormalizedListener {
  readonly handler: CompositionListener;
  readonly capture: boolean;
  readonly once: boolean;
  readonly passive: boolean;
  readonly skipIfPrevented: boolean;
}

interface MergedLayer {
  attrs: CompositionProps;
  props: CompositionProps;
  classValue: unknown;
  style: CompositionProps;
  /** type -> listeners, innermost layer first */
  on: Map<string, NormalizedListener[]>;
}

const states = new WeakMap<Element, TargetState>();
let nextSeq = 0;

const ELEMENT_NODE = 1;
const noEvents = { isEventHandler: () => false };

/** Cross-realm safe: `instanceof Element` fails for nodes from an iframe. */
function assertElementTarget(target: unknown): asserts target is Element {
  if (
    typeof target !== "object" ||
    target === null ||
    (target as Partial<Node>).nodeType !== ELEMENT_NODE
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
    listeners: new Map(),
  };
}

function toKebab(name: string): string {
  return name.startsWith("--")
    ? name
    : name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
}

/**
 * `aria-*` and `data-*` are enumerated/string attributes: `false` serializes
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
  return (node as Partial<ShadowRoot>).host ?? null;
}

function isComposedAncestor(ancestor: Node, node: Node): boolean {
  for (let n = composedParent(node); n; n = composedParent(n)) {
    if (n === ancestor) return true;
  }
  return false;
}

/**
 * Negative when `a` is outer relative to `b`: related owners by ancestry,
 * then explicit `order`, then registration order (earlier is outer).
 */
function compareLayers(a: LayerRecord, b: LayerRecord): number {
  const ao = a.layer.owner;
  const bo = b.layer.owner;
  if (ao && bo && ao !== bo) {
    if (isComposedAncestor(ao, bo)) return -1;
    if (isComposedAncestor(bo, ao)) return 1;
  }
  const an = a.layer.order;
  const bn = b.layer.order;
  if (an !== undefined && bn !== undefined && an !== bn) return an - bn;
  return a.seq - b.seq;
}

function isUndefinedCustomElement(el: Element): boolean {
  // A valid custom-element name contains a hyphen. `:defined` is false until
  // the element is upgraded.
  return el.localName.includes("-") && !el.matches(":defined");
}

function normalizeListener(
  value: ListenerValue,
  eventPolicy: DomEventPolicy,
): NormalizedListener {
  const contribution = typeof value === "function" ? { handler: value } : value;
  if (typeof contribution.handler !== "function") {
    throw new TypeError("Event contributions must be functions.");
  }
  return {
    handler: contribution.handler,
    capture: contribution.capture ?? false,
    once: contribution.once ?? false,
    passive: contribution.passive ?? false,
    skipIfPrevented: eventPolicy === "skip-source-on-default-prevented",
  };
}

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

  const on = new Map<string, NormalizedListener[]>();
  for (const { layer, eventPolicy } of [...layers].reverse()) {
    for (const [type, value] of Object.entries(layer.on ?? {})) {
      if (value === undefined) continue;
      const list = on.get(type) ?? [];
      const listener = normalizeListener(value, eventPolicy);
      // Identical handler references from different layers run once.
      if (!list.some((l) => l.handler === listener.handler)) {
        list.push(listener);
      }
      on.set(type, list);
    }
  }

  return { attrs, props, classValue: classProps.class, style, on };
}

function processOwnerMutations(
  state: TargetState,
  records: MutationRecord[],
): boolean {
  let classTouched = false;
  const el = state.target as HTMLElement;
  for (const record of records) {
    const name = record.attributeName;
    if (record.type !== "attributes" || name === null) continue;
    if (name === "class") {
      classTouched = true;
    } else if (name === "style") {
      for (const [prop, { written }] of state.applied.style) {
        if (el.style.getPropertyValue(prop) !== written) {
          state.claimedStyle.add(prop);
          state.applied.style.delete(prop);
        }
      }
    } else if (state.applied.attrs.has(name)) {
      // The owner wrote or removed an attribute this adapter contributed. Its
      // value, including absence, is now the target's explicit value, unless
      // the net result is exactly what the adapter wrote: rewriting the same
      // value is not a claim. Mirrors the style branch above.
      if (el.getAttribute(name) !== state.applied.attrs.get(name)) {
        state.claimedAttrs.add(name);
        state.applied.attrs.delete(name);
      }
    }
  }
  return classTouched;
}

function revertEffects(state: TargetState): void {
  const el = state.target as HTMLElement;
  const record = el as unknown as Record<string, unknown>;
  const { applied } = state;

  for (const [name, written] of applied.attrs) {
    if (el.getAttribute(name) === written) el.removeAttribute(name);
  }
  for (const [name, { written, previous }] of applied.props) {
    if (record[name] === written) record[name] = previous;
  }
  if (applied.classTokens.length > 0) {
    el.classList.remove(...applied.classTokens);
    if (el.getAttribute("class") === "") el.removeAttribute("class");
  }
  for (const [prop, { written }] of applied.style) {
    if (el.style.getPropertyValue(prop) === written) {
      el.style.removeProperty(prop);
    }
  }
  if (el.getAttribute("style") === "") el.removeAttribute("style");
  for (const { controller } of applied.listeners.values()) controller.abort();
  state.applied = emptyEffects();
}

function applyClassTokens(state: TargetState, classValue: unknown): void {
  const el = state.target;
  if (typeof classValue !== "string") return;
  const tokens = classValue.split(/\s+/).filter(Boolean);
  const added = tokens.filter(
    (token, index) =>
      !el.classList.contains(token) && tokens.indexOf(token) === index,
  );
  if (added.length === 0) return;
  // Contract order: source tokens first, target tokens last.
  const existing = el.getAttribute("class")?.trim();
  el.setAttribute(
    "class",
    existing ? `${added.join(" ")} ${existing}` : added.join(" "),
  );
  state.applied.classTokens.push(...added);
}

/**
 * Register the caller's function itself whenever possible so the platform's
 * own de-duplication (same type, callback and capture) applies against an
 * identical target listener. Wrap only for `once` bookkeeping and the
 * default-prevented policy.
 */
function toEventListener(
  state: TargetState,
  listener: NormalizedListener,
): EventListener {
  const { handler, once, skipIfPrevented } = listener;
  if (!once && !skipIfPrevented) return handler;
  return (event) => {
    if (once) state.firedOnce.add(handler);
    if (skipIfPrevented && event.defaultPrevented) return;
    handler.call(state.target, event);
  };
}

function sameListeners(
  a: readonly NormalizedListener[],
  b: readonly NormalizedListener[],
): boolean {
  return (
    a.length === b.length &&
    a.every((l, i) => {
      const m = b[i]!;
      return (
        l.handler === m.handler &&
        l.capture === m.capture &&
        l.once === m.once &&
        l.passive === m.passive &&
        l.skipIfPrevented === m.skipIfPrevented
      );
    })
  );
}

/**
 * Bring the target from the applied effects to `merged`, key by key. An
 * effect whose contributed value is unchanged and still in place is left
 * alone, so an update with equal contributions writes nothing and keeps
 * listener registration (and therefore listener order).
 */
function applyEffects(state: TargetState, merged: MergedLayer): void {
  const el = state.target as HTMLElement;
  const { applied } = state;

  // Serialize every attribute before writing any, so an invalid value
  // throws before the target is touched.
  const attributes = new Map<string, string>();
  for (const [name, value] of Object.entries(merged.attrs)) {
    const serialized = serializeAttribute(name, value as AttributeValue);
    if (serialized !== undefined) attributes.set(name, serialized);
  }
  for (const [name, written] of applied.attrs) {
    const current = el.getAttribute(name);
    if (attributes.get(name) === written && current === written) continue;
    if (current === written) el.removeAttribute(name);
    applied.attrs.delete(name);
  }
  for (const [name, serialized] of attributes) {
    if (applied.attrs.has(name)) continue;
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
    for (const [name, entry] of applied.props) {
      const unchanged =
        Object.hasOwn(merged.props, name) &&
        Object.is(merged.props[name], entry.assigned);
      if (unchanged && record[name] === entry.written) continue;
      if (record[name] === entry.written) record[name] = entry.previous;
      applied.props.delete(name);
    }
    for (const [name, value] of Object.entries(merged.props)) {
      if (value === undefined || applied.props.has(name)) continue;
      // Only an own instance property is observable as set by the target;
      // IDL defaults are indistinguishable from owner-set values.
      if (Object.hasOwn(el, name)) continue;
      const previous = record[name];
      record[name] = value;
      applied.props.set(name, {
        assigned: value,
        written: record[name],
        previous,
      });
    }
  }

  // Class tokens are kept only when the tokens this adapter would add, in
  // order, are exactly the ones it added and all are still present; any other
  // change rewrites them so they stay source-first in merged order.
  const ownTokens = new Set(applied.classTokens);
  const wanted = (
    typeof merged.classValue === "string"
      ? merged.classValue.split(/\s+/).filter(Boolean)
      : []
  ).filter(
    (token, index, all) =>
      all.indexOf(token) === index &&
      (ownTokens.has(token) || !el.classList.contains(token)),
  );
  const tokensUnchanged =
    wanted.length === applied.classTokens.length &&
    wanted.every(
      (token, i) =>
        token === applied.classTokens[i] && el.classList.contains(token),
    );
  if (!tokensUnchanged) {
    if (applied.classTokens.length > 0) {
      el.classList.remove(...applied.classTokens);
      if (el.getAttribute("class") === "") el.removeAttribute("class");
      applied.classTokens = [];
    }
    applyClassTokens(state, merged.classValue);
  }

  const style = new Map<string, string>();
  for (const [rawName, value] of Object.entries(merged.style)) {
    if (typeof value === "string" && value !== "") {
      style.set(toKebab(rawName), value);
    }
  }
  let styleRemoved = false;
  for (const [prop, { assigned, written }] of applied.style) {
    const current = el.style.getPropertyValue(prop);
    if (style.get(prop) === assigned && current === written) continue;
    if (current === written) {
      el.style.removeProperty(prop);
      styleRemoved = true;
    }
    applied.style.delete(prop);
  }
  if (styleRemoved && el.getAttribute("style") === "") {
    el.removeAttribute("style");
  }
  for (const [prop, value] of style) {
    if (applied.style.has(prop) || state.claimedStyle.has(prop)) continue;
    if (el.style.getPropertyValue(prop) !== "") continue;
    el.style.setProperty(prop, value);
    applied.style.set(prop, {
      assigned: value,
      written: el.style.getPropertyValue(prop),
    });
  }

  // Listeners are kept or replaced per event type: re-registering a type
  // moves its source listeners after every listener added since.
  for (const [type, entry] of applied.listeners) {
    const next = merged.on.get(type);
    if (next && sameListeners(entry.listeners, next)) continue;
    entry.controller.abort();
    applied.listeners.delete(type);
  }
  for (const [type, listeners] of merged.on) {
    if (applied.listeners.has(type)) continue;
    const controller = new AbortController();
    applied.listeners.set(type, { listeners, controller });
    for (const listener of listeners) {
      if (listener.once && state.firedOnce.has(listener.handler)) continue;
      el.addEventListener(type, toEventListener(state, listener), {
        capture: listener.capture,
        once: listener.once,
        passive: listener.passive,
        signal: controller.signal,
      });
    }
  }
}

function orderedLayers(state: TargetState): LayerRecord[] {
  return [...state.layers].sort(compareLayers);
}

function reconcile(state: TargetState): void {
  // 1. Anything observed so far was written by the owner.
  processOwnerMutations(state, state.observer.takeRecords());
  // 2. Move from this adapter's previous effects to the new ones, writing
  // only what changed. Merging and serializing throw before any write.
  try {
    applyEffects(state, mergeLayers(orderedLayers(state)));
  } finally {
    // 4. Discard records produced by this adapter's own writes, including
    // partial writes before a failure, so they are never taken for the owner's.
    state.observer.takeRecords();
  }
}

function onOwnerMutation(state: TargetState, records: MutationRecord[]): void {
  if (!processOwnerMutations(state, records)) return;
  // Class tokens concatenate rather than compete, so tokens the owner
  // overwrote are restored. This runs as a microtask, before the next paint.
  state.applied.classTokens = state.applied.classTokens.filter((t) =>
    state.target.classList.contains(t),
  );
  applyClassTokens(state, mergeLayers(orderedLayers(state)).classValue);
  state.observer.takeRecords();
}

function getState(target: Element): TargetState {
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
    awaitingUpgrade: false,
  };
  state.observer.observe(target, { attributes: true });
  states.set(target, state);
  return state;
}

/**
 * Compose one layer of contributions onto an existing element in place.
 *
 * Calling it again with the same layer object for the same target returns the
 * existing handle, so repeated application is idempotent. Composition is not
 * tied to connection: it survives disconnects, moves and adoption, and ends
 * only when every layer's handle is disposed.
 *
 * @throws TypeError for anything other than a single Element (cross-realm
 * elements are accepted), and for invalid attribute or listener values.
 */
export function composeElement(
  target: unknown,
  layer: DomCompositionLayer,
  options: ComposeElementOptions = {},
): CompositionHandle {
  assertElementTarget(target);
  const state = getState(target);

  const existing = state.layers.find((r) => r.layer === layer);
  if (existing) return existing.handle;

  let disposed = false;
  const handle: CompositionHandle = {
    target,
    update(next) {
      if (disposed) throw new Error("Composition handle was disposed.");
      const previous = record.layer;
      record.layer = next;
      try {
        reconcile(state);
      } catch (error) {
        record.layer = previous;
        reconcile(state);
        throw error;
      }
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
  const record: LayerRecord = {
    layer,
    eventPolicy: options.eventPolicy ?? "chain",
    seq: nextSeq++,
    handle,
  };
  state.layers.push(record);
  try {
    reconcile(state);
  } catch (error) {
    // An invalid layer must not leave partial effects behind.
    handle.dispose();
    throw error;
  }
  return handle;
}
