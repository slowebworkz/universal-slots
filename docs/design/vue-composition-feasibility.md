# Vue Composition Feasibility

Status: investigation plan, executed. Desk research: [Vue Composition: Desk Research](./vue-feasibility-desk-research.md). Results and recommendation: [Vue Composition: Feasibility Results](./vue-feasibility-results.md).

## Purpose

Assess whether UniversalSlots can provide its existing polymorphic composition contract to Vue 3, and which mechanism an adapter should use.

[Polymorphic Composition Semantics](./polymorphic-composition.md) lists Vue as a framework to evaluate "against concrete composition requirements before committing to support", and forbids creating an adapter only because a framework is on that list. This plan is the evaluation. Its outcome may be "do not implement".

## Motivating requirement

Praxis Kit's Vue adapter supports `asChild` and `compose.with`, but it composes with Vue's own merge rather than the policy its React and Preact adapters share. As with the Web Components investigation, these are motivating use cases, not dependencies: UniversalSlots must not import Praxis Kit or define its API.

Read from Praxis Kit `develop` at `9a96d56` (2026-12-02):

- **`asChild`.** `adapters/vue/src/render.ts` builds the wrapper's contributions and applies them with `cloneVNode(child, attrs)`. A comment there says this is "the same policy the React/Preact Slot uses", meaning `mergeSlotProps` in `lib/adapter-utils`: the child wins ordinary props, the class is concatenated, the child wins style keys, and handlers are chained. `cloneVNode(target, source)` instead runs `mergeProps(target, source)`, so the wrapper wins ordinary props and style keys (see the [desk research](./vue-feasibility-desk-research.md#1-vues-merge-is-not-cores-merge)).
- **`compose.with`.** `adapters/vue/src/create-contract-component.ts` renders the composing component as `h(With, { …, asChild: true }, { default: () => ownOutput })`. That is a nested `asChild`, so it has the same merge, plus layer ordering.
- **Refs.** When a contract sets `onElement`, the contributions include a function `ref`. `cloneVNode` is called without `mergeRef`, so that ref replaces the child's own ref instead of being added to it.
- **Cancellation.** Praxis Kit's React adapter skips the wrapper's handler when the child calls `preventDefault()` (see [the Praxis Kit integration](../integrations/praxis-kit.md)). Vue's merge always calls both.

Use cases that must work:

1. **`asChild` onto an element.** `<Button asChild><a href="/home">Home</a></Button>`: the anchor keeps its own attributes, and gains the button's class, ARIA and listeners.
2. **`asChild` onto a component.** The target is a component, such as a router link, that forwards attributes to its root. Its instance must not remount.
3. **`compose.with`.** `Card` composing `Surface`: `Surface` wraps `Card`'s output through `asChild`, nested inside any `asChild` the consumer adds.
4. **Refs.** A contract's `onElement` ref and the child's own ref are both set to the target.
5. **Child precedence.** A child's own ordinary prop or style key wins over the wrapper's, as it does in Praxis Kit's React adapter. For example, `<button type="submit">` keeps `type="submit"` under a wrapper that defaults `type` to `"button"`.

**Responsibilities.** As with React, `Slottable` extraction and sibling rebuilding, child validation and diagnostics, contracts and variants, and `compose.with` orchestration (`defaults`, `allProps`, the explicit-`asChild`-wins rule) stay in Praxis Kit. UniversalSlots supplies the merge and the clone. Praxis Kit extracts its own target before cloning, so the investigation should consider a function that composes onto a given VNode, alongside or instead of a `Slot` component.

Vue's `<slot>` and named or scoped slots are content projection. On their own they do not apply contributions to a target, so they are not polymorphic composition. A Vue adapter may read a default slot to find its target, as `asChild` libraries do, but the contract is about what happens to that target.

## Existing contract to evaluate against

Use [Polymorphic Composition Semantics](./polymorphic-composition.md) as the source of truth, including its host-state target rules and declarable adapter capabilities. Do not invent a Vue-specific contract.

The assessment must account for the current core policies:

- Ordinary target props take precedence, including explicitly present `undefined` values.
- Recognized event handlers compose target-first, then source, under the default `chain` policy. Identical function references run once. The opt-in `skip-source-on-default-prevented` policy and a custom `mergeEvent` are available.
- `class` and `className` string values concatenate source-first, target-last.
- Style objects merge shallowly, with target values winning.
- Adapters own target validation, rendering integration, reference handling and lifecycle.

Vue already has a merge (`mergeProps`, used by `cloneVNode` and attribute fallthrough) whose rules differ from Core's: a later argument wins for ordinary props, `class` and `style` are normalized and concatenated, and `on*` listeners are combined into arrays. Wherever the adapter would rely on Vue's merge rather than Core's, document the observable difference. Do not weaken the contract to match Vue's defaults.

## Scope

- Vue 3, current minor. Confirm the version range when the plan is executed. Vue 2 is out of scope.
- VNodes, `h()`, `cloneVNode`, `mergeProps`, and the `Fragment`, `Comment` and `Text` VNode types.
- Default and named slot functions as the way a target is supplied.
- Attribute fallthrough: `$attrs`, `inheritAttrs: false`, multi-root components, and declared `props` and `emits` consuming keys.
- Listener props (`onClick`), Vue's modifier suffixes (`onClickOnce`, `onClickCapture`, `onClickPassive`), and component `emits`.
- `class` and `style` in all the forms Vue accepts: string, array, object.
- Template refs: string refs, function refs, `useTemplateRef`, refs on components (exposed instance) and elements, and the `ref_for` and `ref_key` internals.
- Reactivity: contributions that change across renders, and target VNodes that change identity.
- Custom directives as an alternative mechanism, including reuse of the DOM primitive (`lib/dom`).
- Server-side rendering and hydration.
- Vapor mode, if it is stable when the plan is executed: components without VNodes.

## Mechanism candidates

Compare at least these approaches. Do not assume the first is right because `asChild` libraries use it.

1. **VNode composition.** A `Slot` component that takes its single default-slot VNode and returns a clone with merged props: `cloneVNode` with Core's merge, not Vue's. This works for element and component targets and on the server, but depends on VNodes.
2. **DOM composition through a directive.** A `v-compose` directive that applies `composeElement` from `lib/dom` to the rendered element, as the Lit research directive does. It preserves DOM identity and reuses a tested ownership model. On a component it reaches only the root element, it does not run on the server, and it composes after render rather than in it.
3. **A combination**, for example VNode composition for props and listeners with a directive for host-state concerns. Recommend this only if neither alone meets the decision criteria.

For each, record which contract areas it covers and where the result differs observably.

## Required questions

### Target identity and substitution

1. What is the target: one VNode from a default slot, an element, or another explicit shape?
2. Which slot contents must be rejected or unwrapped: several VNodes, a `Fragment` (from `v-for` or `<template>`), a `Comment` (from a false `v-if`), text, an empty slot? Is a comment beside one element ignored?
3. Does cloning a component VNode preserve the target's instance across re-renders, with no remount and no loss of state? What happens when the target VNode's type or `key` changes?
4. What happens when the target component has several root nodes, or sets `inheritAttrs: false`?
5. Can the adapter support a target whose own component consumes a contribution as a declared prop or emit, rather than forwarding it?

### Props and precedence

1. Can target-wins be applied to VNode props, including an explicit `undefined`, given that Vue drops or normalizes some values when it renders?
2. Which keys are reserved and must not be merged as ordinary props: `key`, `ref`, `ref_for`, `ref_key`, `class`, `style`, listener keys?
3. How are props distinguished from attributes on an element target, given that Vue decides this itself when it patches?
4. Which composition-only props must the adapter consume rather than forward?

### Events

1. Which keys are listeners: `on[A-Z]` names, including modifier suffixes, and nothing else? Are function-valued ordinary props left alone?
2. Can target-first order and identical-handler de-duplication hold when either side already supplies a listener array?
3. How are `onClickOnce` and `onClick` on the two sides combined? They are different keys in Vue.
4. On a component target, a listener reaches either `emit` (declared) or fallthrough to the root element (undeclared). Does ordering hold in both cases?
5. Can `skip-source-on-default-prevented` be supported for component emits that carry no `Event`?

### Class and style

1. How are array and object `class` values normalized before concatenation? Is `normalizeClass` the adapter's class policy?
2. How are string and array `style` values combined with object styles while keeping target precedence?
3. Do contributions to a component target that renders with `inheritAttrs: false` and binds `$attrs.class` by hand still merge correctly?

### References and lifecycle

1. What does a ref mean for this adapter: the element, or the component's exposed instance?
2. Can the target's own ref (string, function or `useTemplateRef`) and the composing component's ref both be kept? Does `cloneVNode`'s ref merging behave the same for string refs owned by another component?
3. When the target changes, is the old ref cleared and the new one set, in order?
4. For the directive candidate: which hooks install, update and dispose the composition, and does it survive `<KeepAlive>` deactivation and `<Transition>`?

### Nested composition and `compose.with`

1. Do nested `Slot`s compose deterministically, with the inner layer as the target of the outer one?
2. Does repeated rendering with the same contributions produce the same result?
3. Which parts of an `asChild` or `compose.with` use case are UniversalSlots responsibilities, and which belong to the consuming library?

### Rendering environments

1. Does the chosen mechanism produce the same markup on the server, and does it hydrate without mismatch warnings?
2. Does it work with Vapor mode components, or must the adapter declare Vapor unsupported?

## Required experiments

Put the experiments in a private `research/vue` workspace with `vue` as a dev dependency only. Run them in Vitest browser mode in Chromium, Firefox and WebKit, as the Web Components experiments do. Use plain `createApp` and `h()`, so that results do not depend on a test library.

1. Compose onto a native element target and a component target. Verify the component instance is not remounted across re-renders.
2. Reject or report each invalid slot shape from the target questions.
3. Apply ordinary props on both sides, including an explicit `undefined` on the target.
4. Compose listeners from both sides, including arrays, an identical function, modifier suffixes, declared emits and fallthrough to the root element.
5. Compose class and style in string, array and object forms on both sides.
6. Keep the target's string, function and `useTemplateRef` refs alongside the composing component's ref, and swap the target.
7. Nest two compositions, and re-render each layer on its own.
8. Repeat experiments 1, 3 and 5 with the directive candidate, and compare the results.
9. Render experiments 1 and 5 on the server and hydrate them.
10. If Vapor mode is stable, repeat experiment 1 with a Vapor component target.

Record the Vue version, browser, setup, observed behavior and limitations for each experiment. Name assertions as the Web Components research does: `platform:` for framework facts the design relies on, and `limitation:` or `mismatch:` for known gaps.

## Conformance implications

Map each supported behavior to a conformance test before recommending implementation. Run the shared conformance suite (`lib/conformance`) where its assertions are framework-neutral, and add Vue-specific browser tests for slot shapes, component instance preservation, fallthrough, refs and hydration.

Do not mark the adapter conformant on the strength of tests that mock Vue's renderer.

## Deliverables

The investigation is complete when it produces:

1. The recorded motivating requirement.
2. A capability matrix of supported, conditionally supported and unsupported contract areas, for each mechanism candidate.
3. Results from the required experiments, with reproducible notes.
4. A recommended mechanism, with the reasons for rejecting the others.
5. A mapping from the motivating `asChild` and `compose.with` use cases to the contract, with no dependency on the consuming library.
6. Any contract gaps that need a framework-neutral change, or capabilities to declare.
7. A recommendation: proceed, proceed with documented limitations, or do not implement under the current contract.
8. Acceptance criteria and a browser-level test plan for an implementation branch.

## Decision criteria

Recommend implementation only if the adapter can keep the target's identity and component instance, apply Core's merge policies predictably where they differ from Vue's, keep both refs, and behave the same on the server and in the browser, or declare each place where it cannot.

Recommend reusing `lib/dom` only if the directive candidate meets these criteria for the motivating use cases. It must not be chosen merely because the primitive exists.

## Non-goals

- Implementing the Vue adapter in this investigation branch.
- Supporting Vue 2.
- Replacing Vue's named or scoped slots.
- Defining a consumer library's API or importing its types.
- Changing Core's merge policies to match `mergeProps`.
- Evaluating Svelte or Solid. Each gets its own plan, once there is a concrete requirement for it.
