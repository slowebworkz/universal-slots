/**
 * Public types for DOM composition layers.
 */

/** A value contributed as an HTML attribute. */
export type AttributeValue = string | number | boolean | null | undefined;

/**
 * An event listener for `E`. Declared through a method so the parameter is
 * checked bivariantly: a `MouseEvent` listener remains assignable where an
 * `Event` listener is expected, as it is for `addEventListener`.
 */
export type CompositionListener<E extends Event = Event> = {
  bivarianceHack(event: E): void;
}["bivarianceHack"];

/** A listener with the `addEventListener` options it is registered with. */
export interface ListenerContribution<E extends Event = Event> {
  readonly handler: CompositionListener<E>;
  readonly capture?: boolean;
  readonly once?: boolean;
  readonly passive?: boolean;
}

export type ListenerValue<E extends Event = Event> =
  CompositionListener<E> | ListenerContribution<E>;

/**
 * Event contributions keyed by event type. Known `HTMLElementEventMap` types
 * get their specific event type; any other (custom) type receives `Event`.
 */
export type EventContributions = {
  readonly [K in keyof HTMLElementEventMap]?: ListenerValue<
    HTMLElementEventMap[K]
  >;
} & {
  readonly [type: string]: ListenerValue | undefined;
};

/** Inline style contributions, by CSS property (camelCase, kebab-case or `--custom`). */
export type StyleContributions = Readonly<
  Record<string, string | null | undefined>
>;

/**
 * One composition layer. Each kind of contribution is declared explicitly:
 * the DOM gives no reliable way to infer whether a key is an attribute, a
 * property or an event handler.
 */
export interface DomCompositionLayer {
  /** HTML attributes. `aria-*` and `data-*` booleans serialize as strings. */
  readonly attrs?: Readonly<Record<string, AttributeValue>>;
  /** DOM properties, assigned as-is (object identity is kept). */
  readonly props?: Readonly<Record<string, unknown>>;
  /** Class tokens, concatenated before the target's own. */
  readonly class?: string;
  /** Inline style properties; the target's own inline values win. */
  readonly style?: StyleContributions;
  /** Event listeners, run after the target's own. */
  readonly on?: EventContributions;
  /**
   * The composing component's host element. Layers whose owners are related
   * by composed-tree ancestry are ordered by it: an ancestor owner is outer.
   */
  readonly owner?: Element;
  /**
   * Explicit nesting position for layers without a related owner, such as
   * layers contributed by a component that is never rendered. Lower is outer.
   */
  readonly order?: number;
}

/** Built-in event composition behavior. */
export type DomEventPolicy = "chain" | "skip-source-on-default-prevented";

export interface ComposeElementOptions {
  /**
   * `chain` (default): source listeners run after target listeners
   * regardless of `preventDefault()`. `skip-source-on-default-prevented`:
   * this layer's listeners are skipped when the event was default-prevented
   * before they run.
   */
  readonly eventPolicy?: DomEventPolicy;
}

/** Controls one layer composed onto one target. */
export interface CompositionHandle {
  /** The composed element itself; it is never cloned or replaced. */
  readonly target: Element;
  /** Replace this layer's contributions and re-apply the composition. */
  update(layer: DomCompositionLayer): void;
  /** Remove this layer. Idempotent. The last layer's removal restores the target. */
  dispose(): void;
}
