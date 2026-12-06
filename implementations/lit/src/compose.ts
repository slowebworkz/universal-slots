/**
 * `compose(layer, options?)`: an element directive that composes one layer
 * onto the element it is written on, with `composeElement` from lib/dom.
 *
 *   html`<a href="/p" @click=${onClick} ${compose(layer)}>P</a>`
 *
 * The directive lives in the template, so composition follows Lit's own view
 * of the element: a re-render updates it in place, a template that swaps the
 * element composes the new one and restores the old, and a part that
 * disconnects (a removed `LitElement`, `cache()`, `setConnected(false)`)
 * disposes it until it reconnects.
 *
 * Handler order. lit-html commits an element's parts in template order, so on
 * the first render a directive written before `@click` would register its
 * listeners before Lit's. A microtask after composing a new element, the
 * directive moves its listeners after every listener registered by then, so
 * the target's own handlers run first whatever the directive's position. An
 * event dispatched synchronously in the same task as that render still sees
 * template order.
 */
import { composeElement } from "@universal-slots/dom";
import { noChange } from "lit";
import { AsyncDirective } from "lit/async-directive.js";
import { directive, PartType } from "lit/directive.js";

import type {
  ComposeElementOptions,
  CompositionHandle,
  DomCompositionLayer,
} from "@universal-slots/dom";
import type { DirectiveResult, ElementPart, PartInfo } from "lit/directive.js";

const policyOf = (options: ComposeElementOptions) =>
  options.eventPolicy ?? "chain";

class ComposeDirective extends AsyncDirective {
  #handle: CompositionHandle | undefined;
  #element: Element | undefined;
  #layer: DomCompositionLayer | undefined;
  #options: ComposeElementOptions = {};

  constructor(partInfo: PartInfo) {
    super(partInfo);
    if (partInfo.type !== PartType.ELEMENT) {
      throw new TypeError(
        "compose() must be used in an element position: <a ${compose(layer)}>.",
      );
    }
  }

  // The parameters type `compose(layer, options?)`; `update` applies them.
  render(
    ...args: [layer: DomCompositionLayer, options?: ComposeElementOptions]
  ): typeof noChange {
    void args;
    return noChange;
  }

  override update(
    part: ElementPart,
    [layer, options = {}]: Parameters<this["render"]>,
  ): typeof noChange {
    // A new element, or a new event policy (fixed per composeElement call),
    // starts a new composition.
    if (
      this.#element !== part.element ||
      policyOf(this.#options) !== policyOf(options)
    ) {
      this.#dispose();
    }
    this.#element = part.element;
    this.#layer = layer;
    this.#options = options;
    if (this.isConnected) this.#compose();
    return noChange;
  }

  protected override disconnected(): void {
    this.#dispose();
  }

  protected override reconnected(): void {
    this.#compose();
  }

  #compose(): void {
    const element = this.#element;
    const layer = this.#layer;
    if (!element || !layer) return;
    if (this.#handle) {
      this.#handle.update(layer);
      return;
    }
    const handle = composeElement(element, layer, this.#options);
    this.#handle = handle;
    queueMicrotask(() => {
      this.#moveListenersLast(handle);
    });
  }

  /**
   * Re-register this layer's listeners after the ones the template committed
   * in the same pass. lib/dom keeps unchanged listeners registered, so they
   * are withdrawn and composed again; nothing else is written.
   */
  #moveListenersLast(handle: CompositionHandle): void {
    const layer = this.#layer;
    if (handle !== this.#handle || !layer?.on) return;
    if (Object.keys(layer.on).length === 0) return;
    handle.update({ ...layer, on: {} });
    handle.update(layer);
  }

  #dispose(): void {
    this.#handle?.dispose();
    this.#handle = undefined;
  }
}

/**
 * Compose `layer` onto the element this directive is written on. Use it in an
 * element position: `` html`<button ${compose(layer)}>` ``.
 *
 * The element's own state wins, as with `composeElement`: attributes and
 * inline style it has, bound or static, and attributes its bindings write
 * later. Its own `@event` handlers run before the layer's. A re-render with
 * an equal layer writes nothing.
 *
 * @throws TypeError when used anywhere but an element position.
 */
export const compose: (
  layer: DomCompositionLayer,
  options?: ComposeElementOptions,
) => DirectiveResult<typeof ComposeDirective> = directive(ComposeDirective);

export type { ComposeDirective };
