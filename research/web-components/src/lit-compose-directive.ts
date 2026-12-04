/**
 * Research prototype: the DOM composition primitive wrapped as a lit-html
 * element directive, to test whether a Lit integration can reuse it unchanged.
 * NOT a public API. See docs/design/web-components-feasibility-results.md.
 *
 *   html`<a href="/p" ${compose({ class: "btn", attrs: { role: "button" } })}>`
 *
 * The directive lives in the template, so composition follows Lit's own view
 * of the element: a re-render updates it, removing the part disposes it, and
 * a template swap composes the new element.
 */
import { AsyncDirective } from "lit-html/async-directive.js";
import { directive, PartType } from "lit-html/directive.js";
import type { ElementPart, PartInfo } from "lit-html/directive.js";
import { noChange } from "lit-html";

import { composeElement } from "./compose-element.js";
import type {
  ComposeElementOptions,
  CompositionHandle,
  DomCompositionLayer,
} from "./compose-element.js";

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
    this.#element = part.element;
    this.#layer = layer;
    this.#options = options;
    if (!this.isConnected) return noChange;
    if (this.#handle) {
      this.#handle.update(layer);
    } else {
      this.#handle = composeElement(part.element, layer, options);
    }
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
