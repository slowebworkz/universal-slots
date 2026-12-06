# Lit Composition: Feasibility Results

Status: investigation results for [Lit Composition Feasibility](./lit-composition-feasibility.md), following the [desk research](./lit-feasibility-desk-research.md). The recommendation has since been implemented as the experimental `universal-slots/lit` adapter: see [Lit Slot Semantics](./lit-slot-semantics.md). The contract is unchanged.

**Recommendation: proceed with documented limitations, with a thin `universal-slots/lit` subpath over the existing DOM layer: an element directive for targets in a template, and a reactive controller for `asChild` hosts (candidate 5), for Lit 3.0.0 and later 3.x.** Lit's bindings already behave as the contract's host-state targets require: the target's own bindings win, and the element is kept, with its focus, through every update, swap, move and hydration tested. `universal-slots/web` alone can do all of it (candidate 1), but only with lifecycle wiring that every consumer would repeat and that is easy to get wrong: composing from `connectedCallback` throws, and disposing from `disconnectedCallback` loses the composition when a host moves. The directive and the controller remove that wiring and follow Lit's own lifecycle. Record composition through a spread directive (candidate 4) is rejected.

Two behaviors must change before an implementation: a re-render with an unchanged layer must write nothing, and handler order must not depend on where the directive is written or how many times the template has rendered. Both come from `lib/dom` re-applying a layer from scratch on every `update`, which an implementation can fix without changing the contract.

> **Update:** `lib/dom` now writes only what changed on `update`, so an unchanged layer writes nothing and keeps its listeners registered. Experiments 03 and 04 now assert that. The adapter's directive settles handler order (acceptance criterion 3) by moving its listeners after the template's own once, a microtask after composing a new element. The findings below are as recorded before the fix.

## Setup

| Item        | Latest (`research/lit`)                             | Floor (`research/lit-floor`)                       |
| ----------- | --------------------------------------------------- | -------------------------------------------------- |
| Lit         | `lit` 3.3.3, `lit-html` 3.3.3, `lit-element` 4.2.2  | `lit` 3.0.0, `lit-html` 3.0.0, `lit-element` 4.0.0 |
| Reactive    | `@lit/reactive-element` 2.1.2                       | `@lit/reactive-element` 2.0.0                      |
| Server      | `@lit-labs/ssr` 4.1.0, `@lit-labs/ssr-client` 1.1.8 | Not run: `@lit-labs/ssr` 4.1.0 needs `lit ^3.1.2`  |
| Vite        | 7.3.7, as the rest of the repository                | Same                                               |
| Test runner | Vitest 5.1.0 browser mode, Playwright 1.65.2        | Same                                               |
| Browsers    | Chromium, Firefox, WebKit                           | Same                                               |
| Build       | Lit's development build                             | Same                                               |
| Tests       | 71 per browser                                      | 32 per browser                                     |

Every experiment renders real lit-html templates and `LitElement` classes, with reactive properties declared through static `properties`, so no decorator or other transform is involved. Server rendering (08) loads the same module through a separate Vite server from a Vitest browser command, renders it with `@lit-labs/ssr`, inserts the markup with `setHTMLUnsafe` so declarative shadow roots are parsed, then hydrates it in the browser with `@lit-labs/ssr-client`.

The floor workspace pins all four Lit packages to the 3.0.0 line and deduplicates them, because `lit@3.0.0` depends on its siblings with caret ranges that resolve to the latest. It runs experiments 01, 03, 04 and 09 from `research/lit` unchanged. Experiment 09 checks, in each workspace, that exactly one copy of each Lit package was loaded, at the expected version.

### The prototypes

- **`universal-slots/web` by hand** (candidate 1, `src/experiments/hosts.ts`, `ManualHost`): a `LitElement` that calls `composeSlottedChild` from `firstUpdated`, `update` from `updated`, and disposes only when it stays disconnected for a microtask.
- **Element directive** (candidate 2, `src/prototypes/compose-directive.ts`): `composeElement` as an `AsyncDirective` on an element part, ported from the Web Components research. It disposes on `disconnected()` and composes again on `reconnected()`.
- **Reactive controller** (candidate 3, `src/prototypes/slot-composition.ts`): `SlotComposition(host, () => layer, options?)` over `composeSlottedChild`. It composes from the first `hostUpdated` and updates on each one, and disposes a microtask after `hostDisconnected` if the host is still disconnected. It imports nothing from Lit at runtime.
- **Record and spread** (candidate 4, `src/prototypes/spread.ts`): `composeRecord(source, own)` merges two records with Core's policies, with `@`-prefixed keys as handlers; `spread(record)` writes the result onto the element by Lit's prefixes.

## Results by experiment

### 00 Praxis Kit baseline

A light-DOM `LitElement` in Praxis Kit 1.4.0's shape, with an anchor inside it, confirms the plan's readings:

- `mismatch:` the contract (`class`, `role`) lands on the host, never on the anchor, and `as-child` is ignored.
- `mismatch:` the element hook receives the host.
- `platform:` after the first render, the host's element children are the anchor, then the `<slot>` the host rendered into its own light DOM. That `<slot>` projects nothing.
- `limitation:` `composeSlottedChild` on this host reports "found 2 element(s)" and composes nothing.

### 01 Identity

Every candidate composes onto its target and updates it in place: a slotted child of a shadow-DOM host (candidates 1 and 3), a light-DOM child of a host that renders nothing of its own (candidate 3), and an element in a template (candidates 2 and 4). On the host candidates, the child keeps its focus across a host update.

`platform:` a `LitElement` that composes from `connectedCallback` throws: its shadow root exists, but its `<slot>` does not until the first render, and `composeSlottedChild` rejects a shadow root without a default slot. Candidates 1 and 3 compose after the first render for that reason.

### 02 Target shapes and swaps

- The controller host reports two elements, and text beside an element. An empty slot stays pending, and the element that arrives later is composed.
- `limitation:` a Praxis-shaped host with the controller reports its own `<slot>` as a second element.
- When the parent template swaps the host's child, the controller composes the new child and restores the old one.
- The directive follows Lit's template: a conditional template composes the new element and restores the old; `cache()` restores the cached element and composes it again when it returns; `repeat()` keeps each item's composition when it reorders them.

### 03 Precedence

With the directive, the target wins for a static attribute and for an attribute bound before the directive. An attribute bound after it is written after composition, and wins as the owner's claim. Through the host candidates, the child's own bound attribute wins in the same way.

- `platform:` a binding whose first value is `nothing` writes nothing, so the contribution applies. A later value claims the attribute, and switching back to `nothing` leaves it absent: the owner has claimed absence.
- `platform:` `title=${undefined}` writes an empty attribute, which is present, so it wins.
- `limitation:` a boolean binding wins while true. `?disabled=${false}` removes the target's own attribute, and the contribution then applies: host state has no explicit `false`.
- A property binding wins as an own instance property.
- `platform:` Lit writes nothing for its own bindings when re-rendered with the same values.
- `limitation:` the directive removes and rewrites its contributions on every re-render, with the same net markup. Lit makes a new layer object on each render, the directive calls `update`, and `lib/dom` reconciles from scratch.

With the spread, the target wins only for keys in the record:

- `mismatch:` a binding beside the spread loses to it on the first render.
- `mismatch:` a binding beside the spread that changes later overrides it, and the spread does not notice.

### 04 Handlers

| Case                                                     | Directive                | Controller host     | Spread                               |
| -------------------------------------------------------- | ------------------------ | ------------------- | ------------------------------------ |
| `@click` written before the composition                  | Target, then source      | Target, then source | Template order, outside the chain    |
| Composition written before `@click`, first render        | **Source, then target**  | —                   | Template order                       |
| Same, after any re-render                                | **Target, then source**  | —                   | —                                    |
| Target handler changes                                   | Order kept               | —                   | —                                    |
| Target listener object's options change                  | Target, then source      | —                   | —                                    |
| Target `stopImmediatePropagation`                        | Stops the source         | —                   | —                                    |
| Target `stopPropagation`                                 | Does not stop the source | —                   | —                                    |
| `preventDefault` with `skip-source-on-default-prevented` | Source skipped           | —                   | —                                    |
| Handlers on both sides of the record                     | —                        | —                   | Target, then source (Core's `chain`) |

- `mismatch:` with the directive written before `@click`, the source runs first until the template re-renders, then the target. `lib/dom` re-registers its listeners on every `update`, so each re-render moves the source listener after Lit's. The order depends on the directive's position and on the render count.
- `platform:` when a listener object's options change, Lit removes and re-adds its listener, and the directive's `update` in the same render re-adds the source after it, so target-first holds.
- A controller host's child renders its own `@click` before the host composes, so the target runs first.
- Propagation control and the event policies behave as in the Web adapter.

### 05 Class and style

- Source tokens go before a static class. After a bound `class` changes, the source's tokens are restored.
- With `classMap` before or after the directive, the source's tokens survive `classMap`'s first render and its updates.
- A source style property is added beside a static style, and a target property wins.
- With `styleMap` before the directive, the source's property survives `styleMap`'s updates.
- `limitation:` a bound `style` that changes rewrites the whole attribute, and the source's property is lost: the owner has claimed its absence.
- `limitation:` `styleMap` written after the directive writes the whole attribute on its first render, with the same result.
- `platform:` a host's `::slotted()` rule reaches its slotted target.

### 06 Element access and lifecycle

- `ref()` receives the composed element. When the template swaps the element, a ref callback receives `undefined`, then the new element. The new element is composed and the old one restored.
- `setConnected(false)` on the render root disposes the directive's composition; `setConnected(true)` composes again.
- `platform:` in a `LitElement` that is moved, the directive restores and re-applies its composition in the same task, and the composition survives.
- The controller's `target` is the element the child's `ref()` receives. A host moved within a task keeps its composition without re-composing. A host removed restores its child, and composes again when it returns.

### 07 Nested composition

Two nested controller hosts compose outer, then inner, then the child's own class, whichever host upgrades first. The inner layer's ordinary props win over the outer's, and outer-only props are kept. Both upgrade orders produce the same markup. Two directives on one element are ordered by template position, the earlier one outer, unless an `order` is given.

### 08 Server rendering and hydration

- `limitation:` the server markup has none of the contributions, with either the directive or the controller host. The server renders the host's declarative shadow root and its light-DOM child, without contributions.
- Hydration adopts the server's elements and the host's shadow root, and logs no error. The contributions apply then, and the directive's handlers run target first.
- `platform:` a top-level host is not marked `defer-hydration`: it hydrates when it upgrades.

### 09 The floor

On the 3.0.0 line (`lit` 3.0.0, `lit-html` 3.0.0, `lit-element` 4.0.0, `@lit/reactive-element` 2.0.0), experiments 01, 03 and 04 pass unchanged in all three browsers, with one copy of each package loaded. Server rendering is untested below `lit` 3.1.2, the minimum of `@lit-labs/ssr` 4.1.0.

## Capability matrix

| Contract area                      | 1. Web by hand                   | 2. Directive                               | 3. Controller                    | 4. Spread                       |
| ---------------------------------- | -------------------------------- | ------------------------------------------ | -------------------------------- | ------------------------------- |
| Target                             | Host child; any element by hand  | Element in a template                      | Host child                       | Element in a template           |
| Target identity (no replacement)   | Supported                        | Supported                                  | Supported                        | Supported                       |
| Target swapped by Lit              | Supported (host child)           | Supported (conditional, `cache`, `repeat`) | Supported                        | Supported                       |
| Target-wins against Lit's bindings | Supported (host state)           | Supported (host state)                     | Supported (host state)           | **Only for keys in the record** |
| Explicit `false` / `undefined`     | As the Web adapter declares      | As the Web adapter declares                | As the Web adapter declares      | Record semantics                |
| Handlers, target first             | Supported                        | **Depends on position and render count**   | Supported                        | **Only inside the record**      |
| `skip-source-on-default-prevented` | Supported                        | Supported                                  | Supported                        | Supported                       |
| Class, source first                | Supported                        | Supported, `classMap` included             | Supported                        | Inside the record only          |
| Style, target wins                 | Supported; lost on owner rewrite | Supported; lost on owner rewrite           | Supported; lost on owner rewrite | Inside the record only          |
| Element access                     | The element itself               | `ref()` beside it                          | `target`, and `ref()`            | `ref()` beside it               |
| Nesting                            | Supported (owner ancestry)       | Template order, or `order`                 | Supported, either upgrade order  | Not tested                      |
| Moves and disconnection            | Consumer's wiring                | Follows Lit's part lifecycle               | Supported                        | Follows Lit's part lifecycle    |
| Server markup                      | **None**                         | **None**                                   | **None**                         | **None**                        |
| Hydration                          | Supported                        | Supported                                  | Supported                        | Not tested                      |
| Re-render with an unchanged layer  | —                                | **Rewrites contributions**                 | Writes only when `layer` changes | Writes only changed keys        |
| Lit 3.0.0 to 3.3.3                 | Supported                        | Supported                                  | Supported                        | Supported                       |
| Runtime dependency on Lit          | None                             | `lit`                                      | None                             | `lit`                           |

## Why not the others

- **`universal-slots/web` alone** works, but every host must compose after its first render, update from `updated`, and defer disposal past a move. Experiment 01 shows the obvious placement, `connectedCallback`, throws. A template author must also follow Lit's template swaps by hand. Documentation alone would leave each consumer to rediscover this.
- **The directive alone** covers templates the composing code renders, not a host's projected children, which is the `asChild` case.
- **The controller alone** covers `asChild` hosts, not targets in a template, which Praxis Kit's `compose.with` layers and Lit authors composing onto their own elements need.
- **Record composition** loses precedence and handler order against every binding written outside the record, and lit-html has no spread syntax to put them in it.

## Contract gaps

None need a framework-neutral change. Every limitation above is already declarable under the host-state rules and the Web adapter's capabilities:

1. **Explicit `false` and `undefined`.** Host state has neither. The Web adapter already declares an explicit `undefined` as not representable; a `false` boolean binding is the same case.
2. **Owner rewrites of `style`.** A Lit binding that rewrites the `style` attribute removes the source's property, which the contract counts as the owner claiming absence.
3. **Server rendering.** The contract allows declaring server output unsupported. Here, as with Svelte's attachment candidate, the contributions appear on hydration.

The two behaviors listed in the recommendation, writes on an unchanged layer and handler order, are implementation work in `lib/dom` or the directive, not contract gaps.

## Proposed capability declarations

| Capability                                     | Declaration                                                                                                   |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Mechanism                                      | DOM composition over `lib/dom`: a directive for an element in a template, a controller for a host's child.    |
| Precedence                                     | Host state, as in the Web adapter: the target's own bindings win, and a later change is a claim.              |
| Explicit `false` / `undefined` from the target | Not representable. `?attr=${false}` and `nothing` are absence; `undefined` on an attribute is an empty value. |
| Owner rewrites of `class` and `style`          | Source class tokens are restored. Source style properties are lost, as a claim of absence.                    |
| Server rendering                               | Unsupported: contributions appear on hydration.                                                               |
| Light-DOM hosts                                | The host's light-DOM children are the targets, so the host must not render an element of its own beside them. |
| Lit versions                                   | `lit` 3.0.0 and later 3.x. Server rendering from `lit` 3.1.2.                                                 |
| Development build                              | Results are from Lit's development build.                                                                     |

## Mapping to the motivating use cases

1. **`asChild` onto an element.** A Praxis host uses the controller with its contract as the layer, and stops writing the contract onto itself when `as-child` is set; both are Praxis Kit's choices. The host must not render a `<slot>` into its light DOM while `as-child` is set (experiments 00 and 02): it can render nothing, or render into a shadow root.
2. **A target owned by another Lit template.** The target's bindings win, and swaps, `cache()` and `repeat()` are followed (experiments 02 and 03).
3. **`asChild` onto another custom element.** Nested controller hosts compose deterministically in either upgrade order (experiment 07).
4. **`compose.with`.** Each `with` layer is an owner-less layer with an explicit `order`, applied by the directive or by `composeElement` (experiment 07).
5. **Element access.** The controller exposes `target`, which is the element the child's `ref()` receives. Praxis Kit's `onElement` can be called with it (experiment 06).
6. **Child precedence.** `<button type="submit">` keeps `type="submit"`, static or bound (experiment 03).
7. **In-place updates.** A changed contribution updates the existing element, which keeps its focus (experiments 01 and 03).

## Not covered

- Lit's production build.
- Lit 2.
- Server rendering below `lit` 3.1.2, and streaming server rendering.
- Hydration of nested hosts marked `defer-hydration`.
- Form-associated custom elements, SVG targets and custom `mergeEvent` policies, which the Web adapter's own results already list.

## Acceptance criteria for an implementation branch

1. `universal-slots/lit` exports a `compose(layer, options?)` element directive and a `SlotComposition` reactive controller, built from the prototypes, over `lib/dom` and `composeSlottedChild`. They depend on no consuming library.
2. A directive update with a layer equal to the previous one writes nothing to the element and does not re-register listeners.
3. Handler order is target-first whatever the directive's position in the template and however many times the template renders, or the remaining exception is declared.
4. `lit` is an optional peer dependency at `^3.0.0`. The controller has no runtime import from Lit.
5. Experiments 01–08 become adapter tests in Chromium, Firefox and WebKit, with real Lit templates, on the latest Lit and on the 3.0.0 line, keeping their `limitation:` cases as declared behavior.
6. The shared conformance cases (`lib/conformance`) are restated for Lit with the same IDs where they apply, citing the Web adapter's tests for behavior Lit does not change.
7. A Lit profile document states the declarations above, and the packed package passes Lit 3.0.0 and latest consumer checks in `verify:package`.
8. Production-build cases are added before the adapter leaves experimental status.
