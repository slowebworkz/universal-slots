/**
 * Candidate 3: `composeSlottedChild` from `universal-slots/web`, driven by a
 * Lit reactive controller.
 *
 *   class XButton extends LitElement {
 *     #slot = new SlotComposition(this, () => ({ class: "btn" }));
 *     render() { return html`<slot></slot>`; }
 *   }
 *
 * It composes from the first `hostUpdated`, not `hostConnected`: a
 * LitElement's shadow root exists on connect, but its `<slot>` exists only
 * after the first render, and `composeSlottedChild` rejects a shadow root
 * without a default slot. A host that is moved (disconnected and reconnected
 * in the same task) keeps its composition; one that stays disconnected
 * disposes it.
 *
 * Only Lit's controller interface is used, and only as types: the module has
 * no runtime import from Lit.
 *
 * Research prototype only: not a public API.
 */
import { composeSlottedChild } from "@universal-slots/web-components";

import type {
  ComposeElementOptions,
  DomCompositionLayer,
} from "@universal-slots/dom";
import type {
  SlottedComposition,
  SlottedCompositionOptions,
} from "@universal-slots/web-components";
import type { ReactiveController, ReactiveElement } from "lit";

export class SlotComposition implements ReactiveController {
  readonly #host: ReactiveElement;
  readonly #layer: () => DomCompositionLayer;
  readonly #options: SlottedCompositionOptions;
  #composition: SlottedComposition | undefined;

  constructor(
    host: ReactiveElement,
    layer: () => DomCompositionLayer,
    options: SlottedCompositionOptions & ComposeElementOptions = {},
  ) {
    this.#host = host;
    this.#layer = layer;
    this.#options = options;
    host.addController(this);
  }

  /** The element currently composed. */
  get target(): Element | undefined {
    return this.#composition?.target;
  }

  hostConnected(): void {
    // Re-added after a real removal: the host may not update again.
    if (!this.#composition && this.#host.hasUpdated) this.#compose();
  }

  hostUpdated(): void {
    this.#compose();
  }

  hostDisconnected(): void {
    queueMicrotask(() => {
      if (this.#host.isConnected) return;
      this.#composition?.dispose();
      this.#composition = undefined;
    });
  }

  #compose(): void {
    const layer = this.#layer();
    if (this.#composition) this.#composition.update(layer);
    else
      this.#composition = composeSlottedChild(this.#host, layer, this.#options);
  }
}
