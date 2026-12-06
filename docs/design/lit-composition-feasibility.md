# Lit Composition Feasibility

Status: investigation plan, executed. Desk research: [Lit Composition: Desk Research](./lit-feasibility-desk-research.md). Results and recommendation: [Lit Composition: Feasibility Results](./lit-feasibility-results.md).

## Purpose

Assess whether UniversalSlots can provide its existing polymorphic composition contract to Lit, and whether that needs a Lit adapter at all.

[Polymorphic Composition Semantics](./polymorphic-composition.md) lists Lit as a framework to evaluate "against concrete composition requirements before committing to support", and forbids creating an adapter only because a framework is on that list. This plan is the evaluation. Its outcome may be "do not implement", and, unlike the earlier plans, it may also be "implement nothing new": Lit components are custom elements, and the native Web Components adapter (`universal-slots/web`) already composes onto custom elements and coexists with lit-html ([Web Components Composition Semantics](./web-components-slot-semantics.md)).

Lit differs from every framework evaluated so far:

- **No compiler and no child description.** A lit-html template is a tagged template literal. Lit renders it into DOM once and then updates only the parts bound to expressions. There is no virtual node to clone (React, Vue) and no props object to spread (Solid, Svelte): lit-html has no spread syntax. Each binding names its kind: an attribute (`title=${…}`), a boolean attribute (`?disabled=${…}`), a property (`.value=${…}`) or an event listener (`@click=${…}`).
- **Components are custom elements.** A `LitElement` is an `HTMLElement` subclass with a reactive update cycle. Its children arrive through the DOM, projected through `<slot>` in its shadow root, or kept as light-DOM children when it renders into itself.
- **Prior evidence exists.** The Web Components investigation wrapped `composeElement` unchanged as a lit-html element directive (its experiment 09). The directive composed alongside Lit's own bindings and followed Lit's lifecycle. That investigation recommended "a Lit adapter as a thin layer" over `lib/dom`, added "when there is a consumer for it" ([Native Web Components Composition: Feasibility Results](./web-components-feasibility-results.md#6-recommendation)). This plan supplies the consumer and tests that recommendation instead of assuming it.

## Motivating requirement

Praxis Kit has a Lit adapter. As with the earlier investigations, its needs are motivating use cases, not dependencies: UniversalSlots must not import Praxis Kit or define its API.

Read from the packed `praxis-kit@1.4.0` (`dist/lit/index.js`, peer range `lit >=3.0`):

- **The component is its own host.** `createContractComponent` returns a `LitElement` subclass that the caller registers with `customElements.define`. Its render root is the element itself (`createRenderRoot() { return this; }`), so it has no shadow root. It resolves its contract (class, ARIA, attributes) and writes the result onto its own host with `diffAndApplyAttributes` after each update. `options.tag` names the element Praxis models for ARIA and content rules. It is never the element in the DOM.
- **There is no `asChild` and no `as`.** The documentation says `compose` "has no effect" on the Lit adapter, because it has no `asChild` concept. A consumer cannot move the contract onto a child it renders, such as an anchor.
- **The host renders `<slot></slot>` into its light DOM.** Without a shadow root, that `<slot>` element projects nothing. It is an extra child beside the consumer's own children. Experiment 0 must confirm what the host's children are after the first render, not assume it.
- **The element hook receives the host.** `onElement(host, getProps)` runs in `connectedCallback`, and its cleanup in `disconnectedCallback`. On an `asChild` path it would need the target element instead, or as well.
- **Server rendering is not hydration.** `renderContractToString` serializes the resolved contract as `options.tag` markup (`<button class="…">`), which the documentation states can never become the live custom element.

Use cases that must work:

1. **`asChild` onto an element.** `<praxis-button as-child><a href="/home">Home</a></praxis-button>`: the anchor keeps its own attributes and gains the button's class, ARIA and listeners. The host stops carrying the contract it moved; that choice is Praxis Kit's, but the mechanism must allow it.
2. **A target owned by another Lit template.** The anchor is rendered by the consumer's own Lit template, with its own bindings (`class=${…}`, `?disabled=${…}`, `@click=${…}`). It is re-rendered over time, and its template may swap it for another element.
3. **`asChild` onto another custom element.** The target is itself a `LitElement`, possibly a Praxis host with its own contract and its own `as-child`.
4. **`compose.with`.** One or more contract layers resolved without rendering their component, composed onto the target in a fixed order ([Native Web Components Composition: Feasibility Results](./web-components-feasibility-results.md), section 4).
5. **Element access.** The wrapper's element hook and the target's own `ref()` directive both receive the target element.
6. **Child precedence.** The target's own value wins: `<button type="submit">` keeps `type="submit"` under a wrapper that defaults `type` to `"button"`.
7. **In-place updates.** A change to the host's reactive properties updates the composition on the existing target. Composition must not replace the target, which would drop focus, form state and element hooks.

**Responsibilities.** As with the other adapters, contracts and variants, child validation and diagnostics, `compose.with` resolution, and what the host does with its own contract stay in Praxis Kit. UniversalSlots supplies the merge and the mechanism that applies it.

## Existing contract to evaluate against

Use [Polymorphic Composition Semantics](./polymorphic-composition.md) as the source of truth, including its host-state target rules and declarable adapter capabilities. Do not invent a Lit-specific contract.

Two parts of the contract apply directly:

- **Host-state targets.** When the target is an element rather than a props record, its present host state is its explicit value. Lit writes its bindings to the element, so a Lit-bound attribute is host state. The Web adapter's rules apply: a present attribute, a non-empty inline style property and an own instance property win, and an owner that later changes or removes a contributed value claims it ([Web Components Composition Semantics](./web-components-slot-semantics.md#precedence-host-state)).
- **Record targets.** If a candidate composes props records instead (candidate 4), Core's record policies apply: ordinary target props win, including an explicit `undefined`; recognized handlers run target first under `chain`, with `skip-source-on-default-prevented` and a custom `mergeEvent` available; class strings concatenate source first; style objects merge with target values winning.

Handler arrays are settled: Core merges only functions ([Solid Composition: Feasibility Results](./solid-feasibility-results.md#contract-gaps)). Lit's event bindings take a function or a listener object with options (`{ handleEvent, capture }`). If a record candidate needs them, the adapter normalizes them; that does not reopen the Core question.

## Scope

- **Versions.** Lit 3 (`lit` and `lit-html` 3.3.3, `@lit/reactive-element` 2.1.2, current `latest`). Recommend a minimum 3.x release; Praxis Kit's peer range is `lit >=3.0`. Lit 2 is out of scope unless the investigation finds a reason to include it.
- **Templates.** Attribute, boolean, property and event bindings on the target, `nothing`, and static attributes written in the template. What lit-html writes on a re-render: only bindings whose value changed, or more.
- **Directives.** Element-position directives (`AsyncDirective` on an `ElementPart`), their order relative to the element's other bindings, and their lifecycle: update, disconnect and reconnect. `classMap`, `styleMap`, `ref`, `cache`, `repeat` and conditional templates, as far as they own or replace the target.
- **`LitElement` hosts.** The reactive update cycle (`willUpdate`, `update`, `updated`, `updateComplete`), reactive controllers, shadow and light-DOM render roots, and `slotchange`.
- **Events.** `@event` bindings, including listener objects with options, against listeners that composition adds; registration order; `stopPropagation`, `stopImmediatePropagation` and `preventDefault`.
- **Styling.** A host's shadow CSS reaching a slotted target (`::slotted()`), and inline style contributions.
- **Server rendering** with `@lit-labs/ssr` (4.1.0) and hydration with `@lit-labs/ssr-client` (1.1.8): what directives do on the server, declarative shadow DOM, and whether hydration accepts the markup. Lit's server rendering is a labs package; record that as part of the result.

## Mechanism candidates

Compare at least these approaches. Do not assume the first is right because it already exists, or the second because the earlier research prototyped it.

1. **`universal-slots/web` used from Lit, unchanged.** A `LitElement` host calls `composeSlottedChild(this, layer)` when it connects, `update` from `updated()`, and disposes it when it is really removed. A template author calls `composeElement` on an element from `firstUpdated` or a `ref()` callback. Nothing new is published. The cost is lifecycle wiring in every consumer, and composition bound to a node rather than to the template.
2. **A lit-html element directive over `lib/dom`**: `` html`<a ${compose(layer)} href="/home">` ``, as in the earlier experiment 09. Composition follows the template: a re-render updates it, removing the part disposes it, and a swapped element is composed. It needs `lit-html` at runtime, which would make Lit a peer dependency. It covers templates that the composing code renders, not a host's slotted children.
3. **A reactive controller over `composeSlottedChild`.** `new SlotComposition(this, () => layer)` hooks `hostConnected`, `hostUpdated` and `hostDisconnected`. It is the Lit-idiomatic form of candidate 1 for `asChild` hosts. It needs only `@lit/reactive-element`'s controller interface, which is structural, so it may not need Lit at runtime at all.
4. **Record composition with a spread directive.** `composeProps(source, own)` merges two records with Core's policies, and a directive applies the result to the element, with key prefixes for Lit's binding kinds (`.prop`, `?attr`, `@event`). Precedence would follow the record, not host state. The target's own template bindings sit outside the record, so the consumer must move them into it. Include this to record whether a record model is viable for Lit, given that lit-html has no spread syntax.
5. **A combination**, for example candidate 3 for hosts and candidate 2 for templates over one `lib/dom` ownership model. Recommend this only if no single candidate meets the decision criteria.

For each, record which contract areas and use cases it covers, and where the result differs observably from the Web adapter's behavior.

## Required questions

### Target identity and substitution

1. What is the target: a slotted or light-DOM child of a host, an element in a template, or a record?
2. For a light-DOM host such as Praxis Kit's, which children count? Is the `<slot>` element the host renders into its own light DOM a second element, and does it break `composeSlottedChild`'s single-element rule?
3. When a template replaces the target (a conditional template, `cache`, or `repeat` reordering), is the old element restored and the new one composed, in order? Which candidates follow the template and which stay on the old node?
4. What happens when the target is itself a `LitElement` that is not yet upgraded, or upgrades after composition?

### Precedence and updates

1. Does a Lit binding on the target win over a contribution, as host state should, for attribute, boolean and property bindings? When a binding changes, does the new value count as a claim, and when it switches to `nothing`, does the contribution apply again?
2. Does lit-html rewrite a bound attribute on every render or only when its value changes, and does composition loop or fight with it?
3. When the host's reactive properties change, from which point in the update cycle should composition update, and is there a visible intermediate state?
4. For candidate 4, how is the target's explicit `undefined` represented, and how do the record's keys map to attributes, properties and events?

### Events

1. In what order do a target's `@event` binding and a source listener run, when composition happens before, during or after Lit's first render? Does a directive in the same template run before or after the element's `@event` binding is added?
2. Lit keeps one listener per event binding and calls the current value. Does changing the target's handler keep the order?
3. What do `stopPropagation`, `stopImmediatePropagation` and `preventDefault` in a target handler do to the source listener, and does `skip-source-on-default-prevented` hold?
4. Are listener objects with options (`capture`, `once`, `passive`) handled on both sides?

### Class and style

1. How does a contribution interact with a static `class`, a bound `class=${…}` and `classMap` on the target? Does `classMap` leave the source's tokens alone, and does a bound `class` re-render restore them?
2. The same for `style`, a bound `style=${…}` and `styleMap`.
3. Can a host's shadow styles reach an `asChild` target, and what must a consumer ship instead?

### Element access and lifecycle

1. Can the wrapper's element hook and the target's `ref()` both receive the element? What does `ref()` receive when the element is removed or swapped?
2. Which owner disposes the composition? Does it survive a host that is moved (disconnected and reconnected in the same task), and a directive part that is disconnected and reconnected (`setConnected`)?
3. Does disposal restore the target's own values and leave a value the target's template has since claimed?

### Nested composition and `compose.with`

1. Does an `asChild` host nested inside another compose deterministically, with the inner layer as the target of the outer one, whatever order the hosts upgrade and render in?
2. Do owner-less `compose.with` layers compose in a fixed order (`order`, then registration order)?
3. Does repeated rendering with the same contributions produce the same result?

### Rendering environments

1. What does `@lit-labs/ssr` render for a host with an `asChild` target and for a template with the directive: are the contributions in the server markup?
2. Does hydration accept the server markup without warnings, and is there a visible change when composition runs on the client?
3. Is there a way to compute the server-side contributions from the same layer, or must server rendering be declared unsupported?

## Required experiments

Put the experiments in a private `research/lit` workspace with Lit as a dev dependency only. Write the targets as real lit-html templates and `LitElement` classes rendered by Lit, not as hand-written DOM: binding order, re-render behavior and lifecycle callbacks are what is being tested. Use static `properties` instead of decorators, so no decorator transform is involved. Run them in Vitest browser mode in Chromium, Firefox and WebKit, as the earlier experiments do, against the latest Lit 3 and the recommended minimum.

0. **Baseline.** Reproduce Praxis Kit's Lit host shape without UniversalSlots or Praxis Kit: a light-DOM `LitElement` that writes its resolved class and ARIA onto itself, renders `<slot></slot>`, and calls an element hook with the host. Put an anchor inside it. Record where the contract lands, what the host's children are after render, and what a consumer can do today to move the contract onto the anchor.
1. Compose onto a slotted child of a shadow-DOM host, a light-DOM child of a Praxis-shaped host, and an element in a template, with each candidate.
2. Report each invalid target shape from the target questions, including the light-DOM `<slot>` sibling and a target swapped by `cache`, a conditional template and `repeat`.
3. Give the target attribute, boolean and property bindings that conflict with contributions. Re-render with the same and with changed values, switch a binding to `nothing`, and update contributions from the host's reactive properties. Confirm the element and its focus are kept, and record what each candidate writes.
4. Compose handlers: a target `@click`, a listener object with `capture`, a source listener, and composition before and after Lit's first render. Record the call order, and the effect of `stopPropagation`, `stopImmediatePropagation` and `preventDefault`, under both event policies.
5. Compose `class` and `style` with a static value, a bound value, `classMap` and `styleMap` on the target, and style an `asChild` target from the host's shadow CSS.
6. Give the target a `ref()` alongside the wrapper's element hook. Swap the target, move the host, and disconnect and reconnect the directive part.
7. Nest two `asChild` hosts, upgrading in both orders, and add two owner-less `compose.with` layers. Update each layer on its own.
8. Render experiments 1, 3 and 5 with `@lit-labs/ssr`, then hydrate them with `@lit-labs/ssr-client`.
9. Repeat experiments 1, 3 and 4 against the recommended minimum Lit 3 release, and record the differences.

Record the Lit version, browser, setup, observed behavior and limitations for each experiment. Name assertions as the earlier research does: `platform:` for framework facts the design relies on, and `limitation:` or `mismatch:` for known gaps.

## Conformance implications

Map each supported behavior to a conformance test before recommending implementation. Run the shared conformance suite (`lib/conformance`) where its assertions are framework-neutral, and restate it for Lit with the same IDs where they are not. Where Lit behaves as the Web adapter does, cite the Web adapter's existing browser tests rather than duplicating them, and test only what Lit's templates and lifecycle add.

Do not mark an adapter conformant on the strength of tests that bypass Lit's rendering.

## Deliverables

The investigation is complete when it produces:

1. The recorded motivating requirement, with the baseline confirming or correcting the readings above.
2. A capability matrix of supported, conditionally supported and unsupported contract areas, for each mechanism candidate.
3. Results from the required experiments, with reproducible notes.
4. A recommended mechanism, with the reasons for rejecting the others.
5. A recommendation on the distribution: a new `universal-slots/lit` subpath, or documented use of `universal-slots/web` from Lit with no new public API. If a subpath, whether Lit is a peer dependency.
6. A recommended minimum Lit 3 release.
7. A mapping from the motivating `asChild` and `compose.with` use cases to the contract, with no dependency on the consuming library.
8. Any contract gaps that need a framework-neutral change, or capabilities to declare.
9. A recommendation: proceed, proceed with documented limitations, or do not implement under the current contract.
10. Acceptance criteria and a browser-level test plan for an implementation branch.

## Decision criteria

Recommend a Lit-specific API only if it does something `universal-slots/web` cannot do for the motivating use cases, such as following the template when Lit replaces the target, or removing lifecycle wiring that every consumer would otherwise repeat. Otherwise, recommend documenting the Web adapter for Lit.

Recommend any mechanism only if it applies the contract's precedence predictably against Lit's own bindings, keeps the target in place, gives both sides access to the element, and either behaves the same on the server and in the browser or declares where it does not.

## Non-goals

- Implementing a Lit adapter in this investigation branch.
- Supporting Lit 2, unless the investigation finds a concrete need.
- Defining a consumer library's API or importing its types.
- Changing Core's merge policies or `lib/dom`'s ownership model to match Lit.
- Re-testing what the Web Components adapter's browser tests already establish for plain custom elements.
