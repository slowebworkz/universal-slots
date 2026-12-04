# Native Web Components Composition: Feasibility Results

Status: investigation results for [Native Web Components Composition Feasibility](./web-components-composition-feasibility.md). No adapter has been implemented. No change to the core contract has been made.

**Recommendation: proceed with documented limitations.** The contract's core guarantees hold on the DOM: target identity, the class and style policies, event ordering in the common case, nested composition and cleanup. Three areas need either a framework-neutral contract decision or an explicit unsupported-capability declaration before an adapter can claim conformance:

- property precedence
- custom `mergeEvent`
- event ordering against target listeners added after composition

## Method

The experiments live in [`research/web-components`](../../research/web-components). The package is private: it isn't built, released, or included in the root `pnpm test`. It contains:

- `src/compose-element.ts`: a research prototype of a DOM-native composition primitive. It isn't a proposed public API.
- `src/lit-compose-directive.ts`: the same prototype wrapped, unchanged, as a lit-html element directive (follow-up experiment 9).
- `src/experiments/01-…09-*.browser.test.ts`: one file per experiment (01–08 required by the plan, 09 a follow-up on Lit). Each assertion records an observed behavior. Tests prefixed `platform:` demonstrate browser facts the design depends on. Tests prefixed `limitation:` or `mismatch:` pin a known gap so that any change to it is visible.

Run it with:

```sh
pnpm --filter @universal-slots/web-components-research exec playwright install chromium firefox webkit
pnpm test:browser
```

| Item     | Value                                                                                                      |
| -------- | ---------------------------------------------------------------------------------------------------------- |
| Runner   | Vitest 5.1.0 browser mode, `@vitest/browser-playwright`                                                    |
| Browsers | Chromium 159.0.8154.6, Firefox 159.0, WebKit 27.2 (headless)                                               |
| Driver   | Playwright 1.65.2, Linux x64 (Debian 12 container)                                                         |
| Result   | 74 experiments × 3 browsers = 222 passed (01–08: 198, in 3 consecutive cold runs)                          |
| Lit      | `lit-html` 3.3.3 as an independent owner (06) and as the directive host (09); research dev dependency only |

All three engines behaved identically for every assertion. None of the findings below is browser-specific.

To check that the experiments really constrain the prototype, I made five deliberate breakages to it, and each one was caught:

| Breakage                       | Failing assertions |
| ------------------------------ | ------------------ |
| Remove pre-upgrade deferral    | 6                  |
| Ignore owner attribute claims  | 3                  |
| Ignore owner ancestry ordering | 6                  |
| Stop restoring class tokens    | 9                  |
| Wrap every listener            | 3                  |

## Technique evaluated: overlay in place

The prototype never clones, wraps, moves or replaces the target. It overlays contributions onto the existing `Element` and records exactly which effects it wrote, so that it can remove only those:

1. **Explicit contribution kinds.** A layer declares `attrs`, `props`, `class`, `style` and `on` separately. The DOM gives no reliable way to infer whether a key is an attribute, a property or a handler. Arbitrary function-valued `props` therefore stay ordinary values, and only `on` entries become listeners. This answers the feasibility plan's event questions 1 and 6.
2. **Core owns the value policies.** Layers are folded from outermost to innermost with `mergeCompositionProps`, so target-wins precedence, explicit `undefined` between layers, class concatenation and style merging are core's own behavior, not a DOM reimplementation.
3. **The DOM state is the target's props.** A present attribute, a non-empty inline style property, or an own instance property is the target's explicit value, and it wins.
4. **Owner tracking.** A `MutationObserver` on the target separates owner writes from adapter writes. It drains records before and after each adapter write with `takeRecords()`. If the owner later writes or removes an attribute or inline style property that the adapter contributed, the owner has claimed that key: target-wins applies from then on, and dispose leaves it alone. Class tokens concatenate rather than compete, so tokens the owner overwrites are restored in a microtask, before the next paint.
5. **Native listener registration.** Source handlers are registered with `addEventListener` directly under one `AbortController`. This lets the platform's own de-duplication of `(type, callback, capture)` apply against identical target listeners. A handler is wrapped only for `once` bookkeeping and for `skip-source-on-default-prevented`.
6. **Explicit lifetime.** `composeElement` returns a handle with `update` and `dispose`. Disconnection does not dispose.

## 1. Capability matrix

| Contract area                              | Status                       | Evidence         | Notes                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------ | ---------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Target identity preserved                  | Supported                    | 01               | Same node, position, focus, selection, form value, expandos.                                                                                                                                                                                                                                           |
| Clone or replace technique                 | Rejected                     | 01 `platform:`   | Cloning loses listeners, expandos, focus and custom-element instance state.                                                                                                                                                                                                                            |
| Invalid target rejection                   | Supported                    | 01               | Text, comment, fragment, collections, arrays and nullish values throw `TypeError`. Cross-realm (iframe) elements are accepted.                                                                                                                                                                         |
| Target owned by another renderer           | Conditionally supported      | 06               | Coexists with lit-html bindings. Composition is bound to a node: if the owner replaces the element, the new node is not composed. Wrapped as a Lit directive (09), composition follows the template instead, so a swapped element is composed and the old one cleaned up.                              |
| Ordinary attribute precedence              | Supported                    | 04               | A present attribute wins, including `""`.                                                                                                                                                                                                                                                              |
| Explicit `undefined` between layers        | Supported                    | 04               | An inner layer's `undefined` blocks an outer value (core semantics).                                                                                                                                                                                                                                   |
| Explicit `undefined` from the target       | Not representable            | 04 `platform:`   | The DOM has no "present with undefined" state; `el.title = undefined` reflects as `"undefined"`. The nearest equivalent is an owner removing a contributed attribute, which is treated as a claim of absence (06).                                                                                     |
| `aria-*` / `data-*` / boolean attributes   | Supported                    | 04               | `aria-*` and `data-*` booleans serialize as `"true"` and `"false"`. Other booleans are presence attributes: `false` contributes nothing and never removes a target attribute. Objects are rejected as attributes.                                                                                      |
| Property contributions                     | Conditionally supported      | 04               | Object identity is kept. Target-wins applies only to own instance properties: an IDL accessor's default value can't be told apart from an owner-set value, and property writes can't be observed. Dispose restores a property only if it still holds the adapter's value.                              |
| Pre-upgrade custom elements                | Supported                    | 02               | Property contributions wait for `customElements.whenDefined` plus `upgrade()`. Assigning them earlier would create own properties that shadow the element's accessors (`platform:` hazard). Attributes apply at once and are delivered by the upgrade.                                                 |
| Event order: target first, then source     | Conditionally supported      | 05               | Holds for target listeners registered before composition, or before the last `update`. A target listener added after composition runs after the source.                                                                                                                                                |
| Nested event order (deepest first)         | Supported                    | 05, 07           | Target, then inner, then outer.                                                                                                                                                                                                                                                                        |
| Identical-handler de-duplication           | Supported, with one mismatch | 05               | Native when type and capture match. The same function registered with a different capture flag runs twice.                                                                                                                                                                                             |
| `chain` policy                             | Supported                    | 05               | `preventDefault()` does not suppress the source.                                                                                                                                                                                                                                                       |
| `skip-source-on-default-prevented`         | Supported                    | 05               | Works because target listeners run first.                                                                                                                                                                                                                                                              |
| Custom `mergeEvent`                        | Unsupported                  | —                | The adapter can't see or wrap the target's own listeners, so it can't compose a target/source pair.                                                                                                                                                                                                    |
| `stopImmediatePropagation()` in the target | Divergent                    | 05 `mismatch:`   | Suppresses the source. The contract doesn't address it; on React the two are one composed function.                                                                                                                                                                                                    |
| Listener options                           | Supported                    | 05               | `capture`, `once` (fires once, never re-added by `update`) and `passive` all work. `signal` is used internally for cleanup. Conflicting options for the same handler: the first registration wins (platform rule).                                                                                     |
| Class concatenation                        | Supported                    | 06, 07           | Source tokens first, target last. Owner rewrites are restored before paint. A token the target already has is not owned or removed by the adapter, and duplicates collapse (core would concatenate them). Tailwind-style conflict resolution is out of scope: the adapter never removes target tokens. |
| Style merging                              | Supported                    | 06               | Inline only: a non-empty inline target property wins. Owner writes after composition claim the property. camelCase, kebab-case and custom properties all work. A source inline value overrides target stylesheet rules, the same as an inline `style` prop elsewhere.                                  |
| References                                 | Supported (trivially)        | 01               | The reference is the target element itself (`handle.target`). There is no ref object to compose. Attach/detach notification isn't provided.                                                                                                                                                            |
| Disconnect / reconnect / move              | Supported                    | 03               | Effects persist with no reinstallation. Owner tracking survives moves.                                                                                                                                                                                                                                 |
| Cross-document adoption                    | Supported                    | 03               | Listeners and owner tracking survive `adoptNode` into an iframe document, and dispose still cleans up.                                                                                                                                                                                                 |
| Cleanup                                    | Supported                    | 01, 03, 07       | Disposing every layer restores the original markup byte for byte, including while disconnected.                                                                                                                                                                                                        |
| Nested composition                         | Supported with `owner`       | 07, 08           | Layers are ordered by composed-tree ancestry of their owners, across shadow boundaries. The result doesn't depend on registration order.                                                                                                                                                               |
| Nested composition without `owner`         | Conditionally supported      | 07 `limitation:` | Registration order decides nesting.                                                                                                                                                                                                                                                                    |
| Repeated composition                       | Supported                    | 07               | The same layer object returns the same handle, and equal updates converge to identical markup.                                                                                                                                                                                                         |
| Shadow DOM targets                         | Supported                    | 08               | Works in open and closed roots given a reference. Composed events reach the listener retargeted to the host; non-composed events from inside the target's shadow tree never do.                                                                                                                        |
| Contributed class styling across scopes    | Platform constraint          | 08               | A class is styled only by CSS in the target's own tree scope. A composing host's shadow CSS reaches a slotted target only through `::slotted(<compound>)`, and never reaches the target's descendants.                                                                                                 |

## 2. Experiment results

Each experiment ran in all three browsers with identical results. Only the observations that matter for the decision are listed here. The test files hold the exact setup.

1. **Native element identity** (`01-identity`): composition left identity, position, focus, selection range, the user-typed value and expandos unchanged. Dispose removed every contributed attribute and class. Separately, cloning plus `replaceWith` lost click listeners, expandos, focus and a custom element's field state. That rules out every technique based on substitution.
2. **Custom element before and after connection** (`02-custom-element-upgrade`):
   - A defined element, connected or not, received properties through its setter.
   - Assigning to a connected, not-yet-defined element left an own property that shadowed the accessor after definition, and the setter never ran.
   - Deferring until `whenDefined` and then calling `upgrade()` avoided this for both connected and disconnected elements. Attributes were delivered to `attributeChangedCallback` during upgrade, before the deferred property.
3. **Disconnect and reconnect** (`03-lifecycle`):
   - Listeners fired while disconnected and after reconnecting, with no reinstallation. `connectedCallback` and `disconnectedCallback` ran normally.
   - Dispose while disconnected left nothing behind after reconnecting.
   - Moving the element between parents, and `adoptNode` into an iframe document (where `adoptedCallback` fired), kept listeners and owner tracking working.
4. **Properties versus attributes** (`04-props-attributes`): see the matrix. The decisive observations:
   - Reflected IDL attributes stringify `undefined`.
   - An `input.value` explicitly set to its default by an owner was still overwritten by a source contribution.
   - `onclick` contributed as a property replaced the target's handler, which is why handlers must be declared under `on`.
5. **Events** (`05-events`):
   - Order was registration order: target listeners present before composition ran first, and a late target listener ran after the source until the next `update` re-registered the source.
   - An `onclick` handler property ran at the position of its first assignment.
   - De-duplication against the target was native, but only for an identical capture flag.
   - `stopImmediatePropagation` in the target suppressed the source.
   - Dispose removed capture and bubble listeners.
6. **Independent owner** (`06-external-owner`):
   - When the plain DOM owner rewrote `class`, the source tokens were restored before the next task.
   - Owner style writes and attribute removals were respected on both update and dispose.
   - With lit-html as the owner: lit's `title` binding won (it was present first), its re-rendered `class` value got the source tokens back, lit's `@click` ran before the source listener, and `classMap` left the source tokens alone.
   - When lit swapped templates and replaced the element, composition stayed on the old node.
7. **Nested and repeated composition** (`07-nested`):
   - With owners, both registration orders produced the same title, class order (`outer inner target`), style and handler order (target, inner, outer).
   - Without owners, swapping the registration order swapped the winner.
   - Disposing the inner layer revealed the outer layer's values, and disposing both restored the original `outerHTML`.
   - Repeated application was idempotent.
8. **Shadow DOM** (`08-shadow-dom`):
   - A document class had no effect on a target inside a shadow root; a class matching the shadow root's own stylesheet did.
   - In the `asChild` shape (`<x-button><a>` with the anchor slotted), the host's `::slotted(.btn)` rule applied, plain `.btn` did not, and `::slotted(.btn) span` did not match.
   - Composed clicks from inside a target's shadow tree reached the listener with `event.target` retargeted to the target. Non-composed events didn't reach it.
   - Closed shadow roots and owner ordering across a boundary both worked.

9. **Lit directive** (`09-lit-directive`, follow-up): the prototype wrapped as a lit-html `AsyncDirective` on an element part (`html\`<a ${compose(layer)}>\``), with no change to the primitive itself.
   - It composed alongside Lit's own `class`, attribute and `@click` bindings on the same element, with the same precedence and handler order as experiment 6.
   - Re-renders updated the composition and repeated equal renders converged to identical markup.
   - A template swap composed the new element and removed every contribution from the old one, which fixes the experiment 6 limitation when composition is declared in the template.
   - `setConnected(false)` on the render root disposed the composition and `setConnected(true)` re-applied it, following Lit's directive lifecycle.
   - Two directives on one element nested in template order: the later directive is the inner layer. An `owner` still overrides that by ancestry.
   - When a Lit binding switched to `nothing`, Lit removed its own attribute and the contribution then applied, and a later Lit value won again. Host state has no explicit `undefined`, so withdrawing the owner's own value is absence. Only removing a value the adapter contributed counts as the owner claiming absence (experiment 6).
   - Using the directive in a non-element position throws a `TypeError`.

## 3. Ownership and lifecycle model

- **Ownership is per key, and the first writer wins.** The target's owner owns every attribute, inline style property and own property that is present when composition is applied, and every key it writes or removes afterwards. The adapter owns only what it wrote into absent keys, plus the class tokens it added that were not already present. Owner writes are detected with a `MutationObserver` for attributes, class and inline style. Property writes are not observable.
- **The adapter never fights.** It doesn't re-assert a claimed attribute or style property. It re-adds only its own class tokens, because class composition is concatenation rather than precedence. The restore runs in a microtask, so it never loops against a renderer that diffs against its own last value (verified with lit-html).
- **Lifetime is explicit.** Effects are installed by `composeElement` or `update` and removed by `dispose` (or by the last remaining layer's `dispose`). Disconnection, moves and adoption don't end a composition, because tying cleanup to `disconnectedCallback` would break moves. A component author should dispose when the target changes (for example on `slotchange`), when the composing behavior is turned off, or in `disconnectedCallback` only after confirming in a microtask that the element wasn't reconnected.
- **State is attached to the node.** Per-target state lives in a `WeakMap` keyed by the element and holds no strong reference from the document. A replaced node has to be composed again by whoever replaced it.
- **Reconciliation is all or nothing.** Every `update` and every `dispose` with layers remaining reverts the adapter's own effects and re-applies the merged result. This is what makes ordering and idempotency deterministic. A side effect is that source listeners move after any target listeners registered in the meantime.

## 4. Praxis Kit integration mapping

This is a mapping, not a UniversalSlots API. UniversalSlots doesn't import Praxis Kit types.

- **`asChild`.** A composing custom element (for example `<x-button as-child><a href>…</a></x-button>`):
  1. Resolves exactly one slotted element child as the target and rejects anything else.
  2. Calls `composeElement(target, { owner: this, attrs, class, style, on })`.
  3. Calls `update` when its own contributions change.
  4. Disposes when `as-child` is removed, on `slotchange` to a different target, or on a confirmed disconnect.

  Styling is the main integration cost. The component's shadow CSS reaches the target only through `::slotted(<compound>)` rules, never the target's descendants. Its `asChild` styles must be written that way, or shipped to the target's own tree scope (document or adopted stylesheet), or applied as inline `style` contributions.

- **`compose.with`.** Checked against Praxis Kit 1.4.0's published type documentation (`ComposeOptions`). The earlier assumption here, that it stacks several behaviors onto one target, was only partly right:
  - `compose: { with: Button }` declares that a component **always renders as if composed `asChild` into another Praxis component**. It is exactly equivalent to hand-writing `<Button asChild><ThisComponent {...props} /></Button>`. It adds one outer layer, not a set of behaviors.
  - `with` renders bare, with its own defaults. `defaults` sets its variants; `allProps: true` also forwards this component's own props to it.
  - Chains are possible: if `Button` itself declares `compose.with`, each link adds one more outer layer. That is ordinary nested composition.
  - A consumer's explicit `asChild` or `render` always wins, and `compose` then doesn't apply.
  - Praxis Kit documents `compose` as having no effect on its Lit and Web adapters today, because those adapters have no `asChild`.

  How it would map onto the primitive for Praxis's web adapter:
  - **Target:** the component's own custom-element host. In that adapter the host is the rendered element: Praxis writes the contract's classes and ARIA directly onto it (its documented "DOM host").
  - **Layer:** `with`'s resolved host state (class, attributes, listeners) computed from its contract without rendering it, which Praxis's shared runtime already does for server rendering. Each link in a chain is one layer.
  - **Precedence:** the target is the inner component, so its own pipeline output should win, as it does in `<Button asChild><X/></Button>`. The ownership model gives this regardless of order: attributes that X's pipeline already wrote win at composition, and attributes it writes later are claimed as the owner's. Class tokens from both concatenate, and the adapter restores its tokens when X's pipeline rewrites `class`.
  - **Ordering gap:** the layers have no composing element to act as `owner`, because `with` is never rendered. Ordering then falls back to registration order, so Praxis would have to register the outermost link first. An explicit order for owner-less layers would be more robust and is a candidate addition to the adapter API (not a contract change).
  - **Responsibilities:** resolving `with`'s contract, `defaults` and `allProps`, and the explicit-`asChild`-wins rule stay in Praxis Kit. UniversalSlots applies, orders and removes the layers.

- **Praxis policies.** Praxis's React integration supplies child-first `mergeEvent`, Tailwind-aware `mergeClass` and `mergeStyles`. On the DOM, the `defaultPrevented` behavior maps to the built-in `skip-source-on-default-prevented` policy. A custom `mergeEvent` is unsupported. A Tailwind-aware class merge can't remove target tokens it doesn't own, so it would apply between layers but not against the target.

## 5. Contract gaps

These were recorded by this investigation and are now resolved in [Polymorphic Composition Semantics](./polymorphic-composition.md): gaps 1–2 under "Host-state targets", 3–5 under "Event handlers", 6 under "Nested composition", 7 under "References and lifecycle", and all of them in the "Adapter capabilities" table. The original descriptions are kept below for context.

1. **What counts as a target's explicit value when the target isn't a props record.** Options: treat present DOM state as explicit (this prototype's choice), or require the target's owner to declare its props. Either way, a target's explicit `undefined` has no DOM form.
2. **Property-precedence capability.** Either specify that adapters may declare property target-wins as conditionally supported, or require a declaration channel from the target owner.
3. **Event ordering against handlers added later.** The contract assumes both handlers are known at merge time. It should state whether target-first applies to handlers registered after composition, or whether adapters may declare registration-order semantics.
4. **`mergeEvent` is not a universal capability.** It needs the adapter to hold both handlers. The contract should allow an adapter to declare it unsupported.
5. **Propagation control.** The contract specifies `preventDefault` but not `stopImmediatePropagation` or `stopPropagation` between composed handlers.
6. **Nesting order source.** The contract defines nesting by the component tree. A DOM adapter needs an explicit owner (or registration order), and the contract should say which is normative.
7. **Composition lifetime.** The contract defers cleanup to framework lifecycle semantics. The DOM has none for arbitrary elements, so explicit disposal should be acknowledged as a valid lifecycle model.

## 6. Recommendation

**Proceed, with documented limitations**, as an adapter-contained implementation. Prerequisites:

- ~~Resolve gaps 1–4 above in the contract, or declare them as adapter capability limits.~~ Done: the contract now defines host-state targets and the declarable capabilities.
- ~~Implement in a dedicated branch.~~ Implemented as `universal-slots/web` (`lib/dom` and `implementations/web-components`); see [Web Components Composition Semantics](./web-components-slot-semantics.md).

**On a shared DOM foundation (Lit and native):** experiment 9 supports one. A Lit integration reused the primitive unchanged as a 73-line element directive (including comments); the directive only maps Lit's lifecycle (update, disconnect, reconnect) onto `composeElement`, `update` and `dispose`. Recommended shape: the primitive in one private DOM-level workspace package (for example `lib/dom`), with the native Web Components adapter and a Lit adapter as thin layers over it, so both share one ownership model. Nothing here imposes DOM assumptions on React or Preact, which don't use it. Build the native adapter first; add the Lit layer when there is a consumer for it.

## 7. Acceptance criteria and browser test plan for the implementation branch

Acceptance criteria:

1. A single `Element` target is composed in place. Every other shape throws `TypeError`, cross-realm elements included in the accepted set.
2. Contribution kinds are explicit (`attrs`, `props`, `class`, `style`, `on`), and value policies are delegated to `@universal-slots/core`.
3. Every capability marked conditional or unsupported above is declared in the adapter's capability documentation, with its observable consequence.
4. Disposing every layer restores the target's original serialized markup when no owner wrote to it.
5. Owner writes to contributed attributes and inline style are never overwritten.
6. Property contributions to undefined custom elements wait for upgrade.
7. The adapter has no runtime dependency on Lit or Praxis Kit.

Browser test plan (Chromium, Firefox and WebKit through Vitest browser mode; no mocked DOM):

- Promote experiments 01–08 to adapter tests. Keep `platform:` cases as documentation tests, and turn `limitation:` and `mismatch:` cases into capability-declaration tests.
- Run the framework-neutral cases of `@universal-slots/conformance` (ordinary precedence, explicit `undefined` between layers, event order and de-duplication, class/style merge, nested composition) through a DOM harness that expresses layers as `composeElement` calls.
- Add cases still missing: form-associated custom elements (`ElementInternals`) as targets; SVG targets (`class` as an attribute; `className` is an `SVGAnimatedString`); and `slotchange`-driven retargeting. Lit directive coverage exists as experiment 9; promote it into the Lit layer's tests if that layer is built.
- CI: the `browser-research` job in `.github/workflows/ci.yml` installs the Playwright browsers and runs `pnpm test:browser` separately from the jsdom-based `ci` job. Point it at the adapter's browser suite once the adapter exists.
