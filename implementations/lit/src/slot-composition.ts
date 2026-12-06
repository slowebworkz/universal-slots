/**
 * `SlotComposition`: a reactive controller that composes a host's layer onto
 * the single element the host projects, with `composeSlottedChild` from
 * `universal-slots/web`. This is the `asChild` case.
 *
 *   class XButton extends LitElement {
 *     #slot = new SlotComposition(this, () => ({ class: "btn" }));
 *     render() { return html`<slot></slot>`; }
 *   }
 *
 * It composes from the first `hostUpdated`, not `hostConnected`: a
 * LitElement's shadow root exists on connect, but its `<slot>` exists only
 * after the first render. Each later update re-reads the layer; an equal
 * layer writes nothing. A host that is moved (disconnected and reconnected
 * in the same task) keeps its composition; one that stays disconnected for a
 * microtask disposes it, and composes again when it is connected.
 *
 * Only Lit's controller interface is used, and only as types: this module has
 * no runtime import from Lit.
 */
import { composeSlottedChild } from "@universal-slots/web-components";

import type { DomCompositionLayer } from "@universal-slots/dom";
import type {
  SlottedComposition,
  SlottedCompositionOptions,
} from "@universal-slots/web-components";
import type { ReactiveController, ReactiveControllerHost } from "lit";

/** A custom element that runs reactive controllers, such as a `LitElement`. */
export type SlotCompositionHost = ReactiveControllerHost &
  HTMLElement & {
    /** `ReactiveElement.hasUpdated`: true once the host has rendered. */
    readonly hasUpdated?: boolean;
  };

export type SlotCompositionOptions = SlottedCompositionOptions;

export class SlotComposition implements ReactiveController {
  readonly #host: SlotCompositionHost;
  readonly #layer: () => DomCompositionLayer;
  readonly #options: SlotCompositionOptions;
  #composition: SlottedComposition | undefined;
  #updated = false;

  /**
   * @param host The element whose projected child is composed. The
   *   controller registers itself with `host.addController`.
   * @param layer Returns the current layer. Called after each host update,
   *   so it can read the host's reactive properties.
   * @param options `slot` selects a named slot, `onInvalidTarget` receives
   *   content that is not exactly one element, and `eventPolicy` is passed to
   *   lib/dom.
   */
  constructor(
    host: SlotCompositionHost,
    layer: () => DomCompositionLayer,
    options: SlotCompositionOptions = {},
  ) {
    this.#host = host;
    this.#layer = layer;
    this.#options = options;
    host.addController(this);
  }

  /** The element currently composed, or `undefined` while there is none. */
  get target(): Element | undefined {
    return this.#composition?.target;
  }

  hostConnected(): void {
    // Re-added after a real removal: the host may not update again, and its
    // slot already exists.
    if (!this.#composition && (this.#updated || this.#host.hasUpdated)) {
      this.#compose();
    }
  }

  hostUpdated(): void {
    this.#updated = true;
    this.#compose();
  }

  hostDisconnected(): void {
    // A move disconnects and reconnects in the same task: keep composing.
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
