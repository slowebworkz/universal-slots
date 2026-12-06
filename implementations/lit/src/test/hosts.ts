/**
 * Custom elements shared by the tests. Reactive properties are declared with
 * static `properties` and `declare`, so no decorator transform and no class
 * field shadows Lit's accessors.
 */
import { html, LitElement } from "lit";

import { SlotComposition } from "../index.js";

import type { DomCompositionLayer } from "../index.js";

const define = (name: string, element: CustomElementConstructor) => {
  if (!customElements.get(name)) customElements.define(name, element);
};

/** A shadow-DOM host that composes its `layer` onto its slotted child. */
export class ControllerHost extends LitElement {
  static override properties = { layer: { attribute: false } };
  declare layer: DomCompositionLayer;
  readonly reports: string[] = [];
  readonly slotComposition = new SlotComposition(this, () => this.layer, {
    onInvalidTarget: (error) => this.reports.push(error.message),
  });

  constructor() {
    super();
    this.layer = {};
  }

  protected override render() {
    return html`<slot></slot>`;
  }
}
define("lit-controller-host", ControllerHost);

/** A light-DOM host that renders nothing of its own: its children are the targets. */
export class LightControllerHost extends ControllerHost {
  protected override createRenderRoot() {
    return this;
  }

  protected override render() {
    return html``;
  }
}
define("lit-light-controller-host", LightControllerHost);

/**
 * A host in Praxis Kit 1.4.0's shape: light DOM, rendering `<slot></slot>`
 * into its own children, after the projected element.
 */
export class PraxisControllerHost extends ControllerHost {
  protected override createRenderRoot() {
    return this;
  }
}
define("lit-praxis-controller-host", PraxisControllerHost);
