# Solid Composition Feasibility

Status: investigation plan, executed. Desk research: [Solid Composition: Desk Research](./solid-feasibility-desk-research.md). Results and recommendation: [Solid Composition: Feasibility Results](./solid-feasibility-results.md).

## Purpose

Assess whether UniversalSlots can provide its existing polymorphic composition contract to Solid, and which mechanism an adapter should use.

[Polymorphic Composition Semantics](./polymorphic-composition.md) lists Solid as a framework to evaluate "against concrete composition requirements before committing to support", and forbids creating an adapter only because a framework is on that list. This plan is the evaluation. Its outcome may be "do not implement".

Solid differs from every framework UniversalSlots supports so far: components run once, JSX compiles to real DOM nodes rather than VNodes, and props are reactive objects read through getters. There is no rendered description of a child to clone, so the React and Vue mechanism does not carry over, and the plan must not assume it does.

## Motivating requirement

Praxis Kit has a Solid adapter with `asChild` and `compose.with`. As with the Vue investigation, these are motivating use cases, not dependencies: UniversalSlots must not import Praxis Kit or define its API.

Read from Praxis Kit `develop` at `9a96d56` (2026-12-02):

- **`asChild` is a render prop.** `adapters/solid/src/render.tsx` requires `children` to be a function and calls it once, untracked, with a reactive props object (`mergeProps` over the resolved DOM props, class and `ref`). The README's example is `<Button asChild>{(props) => <a href="/home" {...props} />}</Button>`. Nothing merges the two sides: the order of the spread in the consumer's JSX decides. In that example the wrapper's props come last, so the wrapper wins ordinary props, and a `class`, `style`, `onClick` or `ref` the child sets is replaced rather than composed. Writing the spread first reverses this for every key at once, so the child's class or handler still replaces the wrapper's.
- **`compose.with` does merge.** `renderComposed` in the same file passes the partner's slot props and the component's own DOM props through `mergeSlotProps` from Praxis Kit's `adapter-utils`, the policy its React and Preact adapters use. So the two Solid entry points apply different rules today.
- **Solid 2 is not supported.** The adapter's peer range is `solid-js >=1.6 <2`. Its changeset says Solid 2.0 moved `solid-js/web` into the separate `@solidjs/web` package, so the adapter fails to import against Solid 2.

Use cases that must work:

1. **`asChild` onto an element.** The anchor keeps its own attributes, and gains the button's class, ARIA and listeners, whichever way the consumer writes the child.
2. **`asChild` onto a component.** The target is a component, such as a router link, that spreads the props it receives onto its root.
3. **`compose.with`.** `Card` composing `Surface`, nested inside any `asChild` the consumer adds, with the same rules as `asChild`.
4. **Refs.** A contract's `onElement` ref and the child's own ref are both called with the target element.
5. **Child precedence.** A child's own ordinary prop or style key wins over the wrapper's. `<button type="submit">` keeps `type="submit"` under a wrapper that defaults `type` to `"button"`.
6. **Fine-grained updates.** A changed contribution updates the existing element in place. Composition must not re-run the child's render function or replace the element, which would drop focus, uncontrolled state and refs. Praxis Kit's render code calls this out as a requirement.

**Responsibilities.** As with the other adapters, contracts and variants, child validation and diagnostics, and `compose.with` orchestration stay in Praxis Kit. UniversalSlots supplies the merge and the mechanism that applies it.

## Existing contract to evaluate against

Use [Polymorphic Composition Semantics](./polymorphic-composition.md) as the source of truth, including its host-state target rules and declarable adapter capabilities. Do not invent a Solid-specific contract.

The assessment must account for the current core policies:

- Ordinary target props take precedence, including explicitly present `undefined` values.
- Recognized event handlers compose target-first, then source, under the default `chain` policy. Identical function references run once. The opt-in `skip-source-on-default-prevented` policy and a custom `mergeEvent` are available.
- `class` and `className` string values concatenate source-first, target-last.
- Style objects merge shallowly, with target values winning.
- Adapters own target validation, rendering integration, reference handling and lifecycle.

Core's merge reads plain values once. Solid props are read through getters and must stay reactive, so the investigation must establish whether Core's policies can be applied per key, lazily, without reading every prop up front.

### Open contract question: handler arrays

Core merges handlers only when both sides are functions; a target handler array wins and the source handler is lost. The Vue adapter normalizes Vue's listener arrays itself. Whether Core should accept handler arrays was deferred to this investigation (see [Vue Composition: Feasibility Results](./vue-feasibility-results.md#contract-gaps)).

Solid gives arrays a different meaning: `onClick={[handler, data]}` is a bound handler, called as `handler(data, event)`, not a list of handlers. This investigation must record whether any Solid handler form is a list, and recommend whether arrays belong in Core (with one meaning for every adapter), or stay adapter-owned.

## Scope

- **Versions.** Solid 2.0 (`solid-js` and `@solidjs/web`, current `latest` 2.0.4) and Solid 1.9 (`v1-latest` 1.9.20). Establish what changed in 2.0 for props, `mergeProps` and `splitProps`, `children()`, refs, directives and events, and recommend the supported range: 2.0 only, 1.9 only, or both through one adapter.
- Props as reactive objects: getters, `mergeProps`, `splitProps`, spreads in JSX, and the compiled form the Solid JSX transform emits for a spread.
- `children()` resolution: what a child is (a DOM node, an array, a function, text) and when it exists.
- Render-prop children, and `Dynamic` as Praxis Kit uses it.
- Events: delegated handlers (`onClick`), native handlers (`on:click`), lowercase `onclick`, bound-handler arrays, `oncapture:` and capture options, and the order between delegated and directly attached listeners.
- `class`, `classList`, and `style` as a string or an object with kebab-case keys.
- Attribute namespaces: `attr:`, `prop:` and `bool:`.
- Refs: variable refs the compiler assigns, function refs, refs passed through component props, and refs in spreads.
- Directives (`use:`) in 1.9, and their replacement in 2.0 if any.
- Server-side rendering and hydration, including `renderToString` output for spread props and hydration keys.

## Mechanism candidates

Compare at least these approaches. Do not assume the first is right because Praxis Kit uses render props.

1. **Prop composition.** A function that composes a source props object and the target's own props into one reactive props object, which the target spreads: `{(slot) => <a {...compose(slot, { href: "/home", class: "link" })} />}`. Precedence then follows Core's policies, not the order of the spread. It works for element and component targets and on the server. The cost is that the consumer must route the child's props through it.
2. **DOM composition.** A `Slot` component that resolves its single child with `children()` and applies `composeElement` from `lib/dom` to the resulting element, as the Web adapter does: `<Slot class="btn"><a href="/home" class="link" /></Slot>`. It reuses the tested ownership model and needs no render prop. It reaches only the root element of a component target, has no element on the server, and must reconcile its listeners with Solid's delegated events.
3. **A combination**, for example prop composition for the render-prop form with DOM composition for a plain child. Recommend this only if neither alone meets the decision criteria.

For each, record which contract areas it covers and where the result differs observably.

## Required questions

### Target identity and substitution

1. What is the target: a props object the child spreads, a resolved DOM element, or another explicit shape?
2. For DOM composition, which children must be rejected or unwrapped: several nodes, an array from `<For>`, a `<Show>` that renders nothing, text, a component whose root is a fragment?
3. When the child switches (for example behind `<Show>`), is the old element released and the new one composed, in order?
4. Does a component target need to spread its props onto its root for composition to reach it, and how is a target that does not declared?

### Props and precedence

1. Can target-wins be applied per key through getters, including an explicit `undefined`, without reading the whole props object up front?
2. Does a composed props object keep fine-grained updates: does changing one contribution update one attribute, without re-running the child's function?
3. Which keys are reserved and must not be merged as ordinary props: `ref`, `children`, `classList`, the `use:`, `attr:`, `prop:` and `on:` namespaces?
4. Which composition-only props must the adapter consume rather than forward?

### Events

1. Which keys are handlers: `on[A-Z]`, lowercase `on`, `on:` and `oncapture:`? Are function-valued ordinary props left alone?
2. How is a bound-handler array composed with a plain function on the other side, under `chain` and `skip-source-on-default-prevented`?
3. For DOM composition: Solid delegates `onClick` to the document, so a listener `composeElement` attaches directly to the element runs first. Can target-first order hold at all, and does `stopPropagation` in a target handler stop a source listener?
4. Does `skip-source-on-default-prevented` behave the same for delegated and native handlers?

### Class and style

1. How are `class` strings composed with `classList` objects on either side, and which wins for one class name?
2. How are string and object `style` values combined, given Solid's kebab-case style keys?

### References and lifecycle

1. Can the target's own ref and the composing component's ref both be called with the element, for variable and function refs?
2. What does a ref on a component target receive?
3. When the target element is replaced, is the composing ref called with the new element, and is anything cleaned up for the old one?
4. For DOM composition: which owner disposes the composition, and does it survive the child switching while the `Slot` stays mounted?

### Nested composition and `compose.with`

1. Do nested compositions compose deterministically, with the inner layer as the target of the outer one?
2. Does repeated rendering with the same contributions produce the same result?
3. Which parts of an `asChild` or `compose.with` use case are UniversalSlots responsibilities, and which belong to the consuming library?

### Rendering environments

1. Does the chosen mechanism produce the same markup on the server, and does it hydrate without mismatch?
2. If both 1.9 and 2.0 are in range, does one build serve both, given the `solid-js/web` move?

## Required experiments

Put the experiments in a private `research/solid` workspace with Solid as a dev dependency only. Compile with the Solid JSX transform (`vite-plugin-solid` or `babel-preset-solid`), since spreads, refs and events compile differently from what a hand-written call would do. Run them in Vitest browser mode in Chromium, Firefox and WebKit, as the Vue experiments do, against Solid 2.0 and, if it stays in scope, 1.9.

0. **Baseline.** Reproduce Praxis Kit's documented `asChild` pattern without UniversalSlots, with the spread in both positions, and record which side wins each of `title`, `class`, `style`, `onClick` and `ref`.
1. Compose onto a native element and a component target with each mechanism.
2. Reject or report each invalid child shape from the target questions (DOM composition only).
3. Apply ordinary props on both sides, including an explicit `undefined`, and update one contribution: count re-runs and confirm the element is not replaced.
4. Compose handlers from both sides: delegated, native, lowercase, bound-handler arrays and an identical function. Record the call order, and the effect of `stopPropagation`, `stopImmediatePropagation` and `preventDefault`.
5. Compose `class`, `classList` and `style` in each form on both sides.
6. Keep the target's variable and function refs alongside the composing ref, and switch the target behind `<Show>`.
7. Nest two compositions, and update each layer on its own.
8. Render experiments 1, 3 and 5 on the server and hydrate them.
9. Repeat experiments 1, 3 and 4 against Solid 1.9, if it is in scope, and record the differences.

Record the Solid version, browser, setup, observed behavior and limitations for each experiment. Name assertions as the earlier research does: `platform:` for framework facts the design relies on, and `limitation:` or `mismatch:` for known gaps.

## Conformance implications

Map each supported behavior to a conformance test before recommending implementation. Run the shared conformance suite (`lib/conformance`) where its assertions are framework-neutral, and add Solid-specific browser tests for reactivity, events, refs and hydration.

Do not mark the adapter conformant on the strength of tests that bypass the Solid compiler.

## Deliverables

The investigation is complete when it produces:

1. The recorded motivating requirement.
2. A capability matrix of supported, conditionally supported and unsupported contract areas, for each mechanism candidate.
3. Results from the required experiments, with reproducible notes.
4. A recommended mechanism, with the reasons for rejecting the others.
5. A recommended Solid version range.
6. A recommendation on handler arrays in Core.
7. A mapping from the motivating `asChild` and `compose.with` use cases to the contract, with no dependency on the consuming library.
8. Any other contract gaps that need a framework-neutral change, or capabilities to declare.
9. A recommendation: proceed, proceed with documented limitations, or do not implement under the current contract.
10. Acceptance criteria and a browser-level test plan for an implementation branch.

## Decision criteria

Recommend implementation only if the adapter can apply Core's merge policies predictably whatever the order of the consumer's spread, keep fine-grained updates without replacing the element, keep both refs, and behave the same on the server and in the browser, or declare each place where it cannot.

Recommend reusing `lib/dom` only if DOM composition meets these criteria for the motivating use cases, including handler order under Solid's event delegation. It must not be chosen merely because the primitive exists.

## Non-goals

- Implementing the Solid adapter in this investigation branch.
- Supporting Solid versions before 1.9.
- Defining a consumer library's API or importing its types.
- Changing Core's merge policies to match Solid's `mergeProps`, beyond the handler-array question above.
- Evaluating Svelte. It gets its own plan, once there is a concrete requirement for it.
