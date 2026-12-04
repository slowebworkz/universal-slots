/**
 * `asChild`-style composition for custom elements: a host composes its
 * contributions onto the single element it projects through a slot (or, for
 * hosts without a shadow root, onto its single light-DOM element child).
 */
import { composeElement } from "@universal-slots/dom";
import type {
  ComposeElementOptions,
  CompositionHandle,
  DomCompositionLayer,
} from "@universal-slots/dom";

export interface SlottedCompositionOptions extends ComposeElementOptions {
  /**
   * The slot whose assigned element is the target. Defaults to the host's
   * default (unnamed) slot. A host without a shadow root uses its own
   * light-DOM children instead.
   */
  readonly slot?: HTMLSlotElement;
  /**
   * Called when the projected content is not exactly one element (multiple
   * elements, or non-whitespace text). Composition is removed until the
   * content is valid again. Defaults to `reportError`, so the failure is
   * visible without breaking the host's own code.
   */
  readonly onInvalidTarget?: (error: TypeError) => void;
}

export interface SlottedComposition {
  /**
   * The element currently composed, or `undefined` while the slot is empty
   * or its content is invalid. When the projected element is itself composing
   * a slotted child, this is that child: contributions are forwarded.
   */
  readonly target: Element | undefined;
  /** Replace the contributions and re-apply them. */
  update(layer: DomCompositionLayer): void;
  /** Stop observing the slot and remove the contributions. Idempotent. */
  dispose(): void;
}

interface Controller extends SlottedComposition {
  readonly host: Element;
  /** Re-resolve after a nested composition changed its own target. */
  refresh(): void;
}

/** Active compositions by host, so a nested composing host can be followed. */
const controllers = new WeakMap<Element, Controller>();
/**
 * Compositions whose projected element is the key element. They re-resolve
 * when that element starts, retargets or stops its own slotted composition.
 */
const dependents = new WeakMap<Element, Set<Controller>>();

function addDependent(through: Element, controller: Controller): void {
  const set = dependents.get(through) ?? new Set<Controller>();
  set.add(controller);
  dependents.set(through, set);
}

function removeDependent(through: Element, controller: Controller): void {
  dependents.get(through)?.delete(controller);
}

function notifyDependents(host: Element): void {
  for (const controller of dependents.get(host) ?? []) controller.refresh();
}

const TEXT_NODE = 3;
const ELEMENT_NODE = 1;

function projectedNodes(host: Element, slot: HTMLSlotElement | null): Node[] {
  return slot ? slot.assignedNodes({ flatten: true }) : [...host.childNodes];
}

type Resolution =
  | { kind: "empty" }
  | { kind: "element"; element: Element }
  | { kind: "invalid"; error: TypeError };

function resolve(host: Element, slot: HTMLSlotElement | null): Resolution {
  const nodes = projectedNodes(host, slot);
  const elements = nodes.filter(
    (node): node is Element => node.nodeType === ELEMENT_NODE,
  );
  const hasText = nodes.some(
    (node) => node.nodeType === TEXT_NODE && node.textContent?.trim() !== "",
  );
  if (elements.length === 0 && !hasText) return { kind: "empty" };
  if (elements.length === 1 && !hasText) {
    return { kind: "element", element: elements[0]! };
  }
  return {
    kind: "invalid",
    error: new TypeError(
      `composeSlottedChild requires exactly one projected element; found ${elements.length} element(s)${hasText ? " and text" : ""}.`,
    ),
  };
}

function findSlot(
  host: Element,
  slot: HTMLSlotElement | undefined,
): HTMLSlotElement | null {
  if (slot) return slot;
  const root = host.shadowRoot;
  if (!root) return null;
  const defaultSlot = root.querySelector("slot:not([name])");
  if (!defaultSlot) {
    throw new TypeError(
      "composeSlottedChild found a shadow root without a default slot; pass the slot to compose through.",
    );
  }
  return defaultSlot as HTMLSlotElement;
}

const report = (error: TypeError) => globalThis.reportError(error);

/**
 * Compose `layer` onto the element `host` projects. The layer's `owner`
 * defaults to `host`, so nested composing hosts are ordered by ancestry.
 *
 * The composition follows the slot: an empty slot leaves it pending, a new
 * element is composed (and the previous one restored), and invalid content is
 * reported through `onInvalidTarget`. If the projected element is itself a
 * host with an active slotted composition, contributions are forwarded to its
 * target, matching nested `asChild`.
 *
 * Lifetime is explicit: call `dispose()` when the host stops composing. Do
 * not dispose from `disconnectedCallback` unconditionally; a moved host is
 * disconnected and reconnected in the same task.
 *
 * @throws TypeError when `host` has a shadow root without a default slot and
 * no `slot` is given; Error when a composition is already active for `host`.
 */
export function composeSlottedChild(
  host: Element,
  layer: DomCompositionLayer,
  options: SlottedCompositionOptions = {},
): SlottedComposition {
  if (controllers.has(host)) {
    throw new Error(
      "composeSlottedChild is already active for this host; update or dispose the existing composition.",
    );
  }
  const {
    slot: slotOption,
    onInvalidTarget = report,
    ...composeOptions
  } = options;
  const slot = findSlot(host, slotOption);

  let current = layer;
  let handle: CompositionHandle | undefined;
  let projected: Element | undefined;
  let disposed = false;

  const withOwner = (value: DomCompositionLayer): DomCompositionLayer =>
    value.owner ? value : { ...value, owner: host };

  const clear = () => {
    handle?.dispose();
    handle = undefined;
    if (projected) removeDependent(projected, controller);
    projected = undefined;
  };

  const sync = () => {
    if (disposed) return;
    const resolution = resolve(host, slot);
    if (resolution.kind !== "element") {
      const changed = handle !== undefined;
      clear();
      if (changed) notifyDependents(host);
      if (resolution.kind === "invalid") onInvalidTarget(resolution.error);
      return;
    }

    // Follow a nested composing host to the element it composes.
    const nested = controllers.get(resolution.element);
    const target = nested ? nested.target : resolution.element;
    if (projected === resolution.element && handle?.target === target) return;

    clear();
    projected = resolution.element;
    addDependent(projected, controller);
    if (target)
      handle = composeElement(target, withOwner(current), composeOptions);
    notifyDependents(host);
  };

  const observer = slot ? undefined : new MutationObserver(() => sync());
  observer?.observe(host, {
    childList: true,
    characterData: true,
    subtree: true,
  });
  slot?.addEventListener("slotchange", sync);

  const controller: Controller = {
    host,
    get target() {
      return handle?.target;
    },
    update(next) {
      if (disposed) throw new Error("Slotted composition was disposed.");
      current = next;
      handle?.update(withOwner(next));
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      observer?.disconnect();
      slot?.removeEventListener("slotchange", sync);
      clear();
      if (controllers.get(host) === controller) controllers.delete(host);
      notifyDependents(host);
    },
    refresh: sync,
  };

  controllers.set(host, controller);
  sync();
  // A composition already projecting this host now forwards through it.
  notifyDependents(host);
  return controller;
}
