/**
 * Candidate 2: `composeElement` from `lib/dom`, unchanged, as a lit-html
 * element directive. Ported from the Web Components research
 * (research/web-components/src/lit-compose-directive.ts).
 *
 *   html`<a href="/p" @click=${onClick} ${compose(layer)}>`
 *
 * The directive lives in the template, so composition follows Lit's own view
 * of the element: a re-render updates it, removing the part disposes it, and
 * a swapped element is composed.
 *
 * Research prototype only: not a public API.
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
import type { ElementPart, PartInfo } from "lit/directive.js";

class ComposeDirective extends AsyncDirective {
  #handle: CompositionHandle | undefined;
  #element: Element | undefined;
  #layer: DomCompositionLayer | undefined;
  #options: ComposeElementOptions = {};

  constructor(partInfo: PartInfo) {
    super(partInfo);
    if (partInfo.type !== PartType.ELEMENT) {
      throw new TypeError("compose() must be used in an element position.");
    }
  }

  // The arguments only type `compose(layer, options?)`; `update` applies them.
  render(
    ...args: [layer: DomCompositionLayer, options?: ComposeElementOptions]
  ) {
    void args;
    return noChange;
  }

  override update(
    part: ElementPart,
    [layer, options = {}]: Parameters<this["render"]>,
  ) {
    if (this.#element && this.#element !== part.element) {
      this.#handle?.dispose();
      this.#handle = undefined;
    }
    this.#element = part.element;
    this.#layer = layer;
    this.#options = options;
    if (!this.isConnected) return noChange;
    if (this.#handle) this.#handle.update(layer);
    else this.#handle = composeElement(part.element, layer, options);
    return noChange;
  }

  protected override disconnected() {
    this.#handle?.dispose();
    this.#handle = undefined;
  }

  protected override reconnected() {
    if (this.#element && this.#layer) {
      this.#handle = composeElement(this.#element, this.#layer, this.#options);
    }
  }
}

export const compose = directive(ComposeDirective);
