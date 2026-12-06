/**
 * Custom elements shared by the experiments. Reactive properties are
 * declared with static `properties` and `declare`, so no decorator transform
 * and no class field shadows Lit's accessors.
 */
import { composeSlottedChild } from "@universal-slots/web-components";
import { html, LitElement } from "lit";

import { SlotComposition } from "../prototypes/slot-composition.js";

import type { DomCompositionLayer } from "@universal-slots/dom";
import type { SlottedComposition } from "@universal-slots/web-components";

const define = (name: string, element: CustomElementConstructor) => {
  if (!customElements.get(name)) customElements.define(name, element);
};

/**
 * Praxis Kit 1.4.0's Lit host shape, rebuilt without Praxis Kit: a light-DOM
 * LitElement (`createRenderRoot` returns the host, without calling `super`)
 * that writes its resolved contract onto itself after each update, renders
 * `<slot></slot>`, and calls an element hook with the host on connect.
 */
export class PraxisLike extends LitElement {
  static override properties = { intent: {} };
  declare intent: string;
  onElement: ((element: Element) => void) | undefined;

  constructor() {
    super();
    this.intent = "primary";
  }

  protected override createRenderRoot() {
    return this;
  }

  override connectedCallback() {
    super.connectedCallback();
    this.onElement?.(this);
  }

  protected override updated() {
    this.setAttribute("class", `btn btn--${this.intent}`);
    this.setAttribute("role", "button");
  }

  protected override render() {
    return html`<slot></slot>`;
  }
}
define("lit-praxis-like", PraxisLike);

/** Shared reactive `layer` property for the composing hosts. */
abstract class LayerHost extends LitElement {
  static override properties = { layer: { attribute: false } };
  declare layer: DomCompositionLayer;

  constructor() {
    super();
    this.layer = {};
  }
}

/**
 * Candidate 1: `universal-slots/web` wired by hand. Composes after the first
 * render (the `<slot>` exists then), updates when `layer` changes, and
 * disposes only when the host stays disconnected.
 */
export class ManualHost extends LayerHost {
  composition: SlottedComposition | undefined;

  protected override render() {
    return html`<slot></slot>`;
  }

  protected override firstUpdated() {
    this.composition = composeSlottedChild(this, this.layer);
  }

  protected override updated(changed: Map<PropertyKey, unknown>) {
    if (this.hasUpdated && changed.has("layer"))
      this.composition?.update(this.layer);
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    queueMicrotask(() => {
      if (this.isConnected) return;
      this.composition?.dispose();
      this.composition = undefined;
    });
  }
}
define("lit-manual-host", ManualHost);

/** Candidate 3: the same host shape, driven by a reactive controller. */
export class ControllerHost extends LayerHost {
  readonly slotComposition = new SlotComposition(this, () => this.layer, {
    onInvalidTarget: (error) => this.reports.push(error.message),
  });
  readonly reports: string[] = [];

  protected override render() {
    return html`<slot></slot>`;
  }
}
define("lit-controller-host", ControllerHost);

/**
 * Candidate 3 on a light-DOM host that renders nothing of its own: its
 * light-DOM children are the targets.
 */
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
 * Candidate 3 on a host in Praxis Kit's shape: light DOM, rendering
 * `<slot></slot>` after its children.
 */
export class PraxisControllerHost extends ControllerHost {
  protected override createRenderRoot() {
    return this;
  }
}
define("lit-praxis-controller-host", PraxisControllerHost);
