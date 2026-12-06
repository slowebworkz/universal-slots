# Lit Slot Semantics

**Status:** Experimental adapter profile for Lit 3.0.0 and later 3.x releases.

The Lit adapter implements single-target polymorphic composition for Lit templates and `LitElement` hosts. It is a thin layer over the DOM primitive behind `universal-slots/web`, so the target is a host-state target and follows [Web Components Slot Semantics](./web-components-slot-semantics.md) except where this document says otherwise. The evidence for each behavior is in [Lit Composition: Feasibility Results](./lit-feasibility-results.md).

## Scope

There is no `Slot` component. The adapter has two entry points, one per place a target can be:

- **`compose(layer, options?)`**, an element directive, for an element in a template the composing code renders:

  ```ts
  import { html } from "lit";
  import { compose } from "universal-slots/lit";

  html`<a href="/home" class="link" @click=${track} ${compose(layer)}>Home</a>`;
  ```

- **`SlotComposition`**, a reactive controller, for the `asChild` case: a host composing onto the single element it projects.

  ```ts
  import { html, LitElement } from "lit";
  import { SlotComposition } from "universal-slots/lit";

  class XButton extends LitElement {
    static properties = { intent: {} };
    #composition = new SlotComposition(this, () => ({
      class: `btn btn--${this.intent}`,
      attrs: { role: "button" },
    }));

    render() {
      return html`<slot></slot>`;
    }
  }
  ```

A layer is a `DomCompositionLayer`, as in `universal-slots/web`: `attrs`, `props`, `class`, `style`, `on`, and the nesting keys `owner` and `order`. The options are the Web adapter's: `eventPolicy` for both, and `slot` and `onInvalidTarget` for the controller.

## Versions

`lit` `^3.0.0` is an optional peer dependency. The directive imports `noChange`, `AsyncDirective` and `directive` from Lit at runtime. The controller uses Lit's controller interface only as types and has no runtime import from Lit. The tests run against the latest Lit and against the 3.0.0 line (`lit` 3.0.0, `lit-html` 3.0.0, `lit-element` 4.0.0, `@lit/reactive-element` 2.0.0), with one copy of each package loaded.

## The directive

- **Placement.** `compose()` is valid only in an element position. Anywhere else it throws `TypeError` on the first render.
- **Updates.** Each render passes the current layer to the composition. lib/dom writes only what changed, so a re-render with an equal layer, even a new object, writes nothing to the element and keeps its listeners registered. The element is updated in place and keeps its focus.
- **Element changes.** When the template replaces the element (a conditional template, `cache()`), the old element is restored and the new one composed. `repeat()` keeps each item's composition when it moves the item.
- **Disconnection.** When the part disconnects (its `LitElement` is removed, `cache()` stores it, or `setConnected(false)`), the composition is disposed and the element restored. It is composed again when the part reconnects. A `LitElement` moved within a task is restored and composed again in that task.
- **Options.** A changed `eventPolicy` starts a new composition on the next render.
- **Several directives** on one element are owner-less layers: the earlier one in the template is outer, unless `order` is given.

## The controller

- **Timing.** It composes on the host's first `hostUpdated`, not on connect: a `LitElement`'s `<slot>` exists only after its first render, and `composeSlottedChild` rejects a shadow root without one. Each later update re-reads the layer function; an equal layer writes nothing.
- **Targets.** The target is the single element in the host's default slot, or in the slot given as `options.slot`. A host without a shadow root composes onto its own single light-DOM element child, so it must not render an element of its own beside it (a light-DOM `<slot>` counts as one). Invalid content is reported through `onInvalidTarget` (by default `reportError`) and composes nothing until it is valid; an empty slot is pending. A child that the parent template swaps is followed: the new child is composed, the old one restored.
- **Moves and removal.** A host moved within a task keeps its composition. A host that stays disconnected for a microtask disposes it, restoring the child, and composes again when it is connected.
- **`target`** is the composed element, the same element a `ref()` on the child receives, or `undefined`.
- **Nesting.** Nested controller hosts compose outer first, then inner, then the target's own state, whichever host upgrades first.
- **Late controllers.** A controller added to a host that has already rendered composes at once.

## Precedence

Host state, as in the Web adapter: present attributes, non-empty inline style properties and own properties win, and a later owner change is a claim. With Lit, the owner is usually a binding on the target:

- A static attribute, or a bound attribute written before the directive, wins at composition. A bound attribute written after the directive is written after composition, as a claim, and wins.
- `nothing` writes no attribute, so the contribution applies; a binding changing to `nothing` later removes its attribute, and the contribution does not return.
- `undefined` on an attribute binding is an empty value, which wins.
- `?attr=${false}` is absence, so the contribution applies. Host state has no explicit `false`.
- A `.prop` binding creates an own property, which wins.
- `<button type="submit">` keeps `type="submit"`, static or bound.

## Handlers

The target's own `@event` handlers run before the layer's, wherever the directive is written and however many times the template renders:

- lit-html commits an element's parts in template order, so on the first render a directive written before `@click` registers first. A microtask after composing a new element, the directive moves its listeners after every listener registered by then. lib/dom keeps unchanged listeners registered on later renders, so the order holds.
- **Declared exception:** an event dispatched synchronously in the same task as the first render, before that microtask, sees template order.
- **Declared exception:** Lit re-adds a listener object (`@click=${{ handleEvent, passive }}`) when its options change, which puts it after an unchanged source listener. A source listener that changes is re-registered after it.
- An event type's source listeners are re-registered only when they change; a changed source listener runs after every target listener registered before it.
- A controller host's child renders before the host composes, so its handlers run first.
- Propagation and the event policies follow the Web adapter: `stopImmediatePropagation()` in a target handler stops the source, `stopPropagation()` does not; `skip-source-on-default-prevented` skips the source after `preventDefault()`.

## Class and style

- Source class tokens come before the target's. When a binding or `classMap` rewrites `class`, the source's tokens are restored in a microtask, before the next paint.
- A source style property applies when the target has no inline value for it; the target's value wins.
- **Declared:** a bound `style` string that changes rewrites the whole attribute, and the source's property is lost: the owner has claimed its absence. The same happens on the first render when `styleMap` is written after the directive. `styleMap` written before the directive keeps the source's property through its updates.
- A host's `::slotted()` rules reach its slotted target.

## Server rendering

Unsupported. `@lit-labs/ssr` does not run element-part directives, and does not run controllers by default, so the server markup is the target's own. On hydration with `@lit-labs/ssr-client`, the directive and the controller compose the server-rendered elements in place, without errors, with handlers target-first. Server rendering needs `lit` 3.1.2 or later.

## Capability declarations

| Capability                                      | Declaration                                                                                                                  |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Mechanism                                       | DOM composition over lib/dom: a directive for an element in a template, a controller for a host's projected child.           |
| Precedence                                      | Host state, as in the Web adapter: the target's own bindings win, and a later change is a claim.                             |
| Explicit `false` / `undefined` from the target  | Not representable. `?attr=${false}` and `nothing` are absence; `undefined` on an attribute is an empty value.                |
| Handler order                                   | Target first. Exceptions: an event in the same task as the first render, and a Lit listener object re-added for new options. |
| Owner rewrites of `class` and `style`           | Source class tokens are restored. Source style properties are lost, as a claim of absence.                                   |
| Server rendering                                | Unsupported: contributions appear on hydration.                                                                              |
| Light-DOM hosts                                 | The host's light-DOM children are the targets, so the host must not render an element of its own beside them.                |
| Element access                                  | The target element itself: `ref()` beside the directive, or `SlotComposition.target`. No ref object to compose.              |
| Custom `mergeEvent`, `mergeClass`, `mergeStyle` | Unsupported, as in the Web adapter.                                                                                          |
| Lit versions                                    | `lit` 3.0.0 and later 3.x. Server rendering from `lit` 3.1.2. Lit 2 is not supported.                                        |
| Builds                                          | The tests run against Lit's development and production builds, with the same results.                                        |

## Compatibility

`lit` `^3.0.0` is an optional peer dependency. Install Lit alongside the package to use `universal-slots/lit`.

## Conformance

The adapter's browser tests run in Chromium, Firefox and WebKit:

- `implementations/lit/src/conformance.browser.test.ts`: the shared conformance cases restated for Lit with the same IDs. Declared differences have their own `declared:` cases; behavior Lit does not change is covered by the Web adapter's conformance tests.
- `implementations/lit/src/*.browser.test.ts`: identity, target shapes, precedence, handlers, class and style, element access, nesting, and server rendering with hydration, on the latest Lit. They are the feasibility experiments 01–08, promoted.
- `pnpm --filter @universal-slots/lit test:production`: the same test files against Lit's production build (the `production` export condition). A build test in each run checks which build was loaded.
- `implementations/lit-floor-tests`: the same test files against the 3.0.0 line, except server rendering.
