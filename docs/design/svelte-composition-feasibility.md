# Svelte Composition Feasibility

Status: investigation plan, executed. Desk research: [Svelte Composition: Desk Research](./svelte-feasibility-desk-research.md). Results and recommendation: [Svelte Composition: Feasibility Results](./svelte-feasibility-results.md).

## Purpose

Assess whether UniversalSlots can provide its existing polymorphic composition contract to Svelte, and which mechanism an adapter should use.

[Polymorphic Composition Semantics](./polymorphic-composition.md) lists Svelte as a framework to evaluate "against concrete composition requirements before committing to support", and forbids creating an adapter only because a framework is on that list. This plan is the evaluation. Its outcome may be "do not implement".

Svelte is compiled, like Solid, but differently. A component's markup compiles to code that creates and updates DOM nodes. A child passed to a component is a snippet: an opaque function that renders markup and that the parent can only call, not inspect. There is no description of a child to clone, as React and Vue have. Nor is there a props object read through getters, as Solid has: Svelte 5 reads props through runes (`$props()`) and re-applies a spread when anything it reads changes. Neither earlier mechanism can be assumed to carry over.

## Motivating requirement

Praxis Kit has a Svelte adapter with `asChild` and `compose.with`. As with the Vue and Solid investigations, these are motivating use cases, not dependencies: UniversalSlots must not import Praxis Kit or define its API.

Read from the packed `praxis-kit@1.4.0` (`dist/svelte/Polymorphic.svelte`, peer range `svelte >=5`):

- **`asChild` is a snippet with no merge.** `Polymorphic` renders `children` as a snippet and passes it the resolved props (`buildSlotProps`: the filtered props, the resolved `class` and the ARIA `role`). The consumer spreads them onto its own element. Nothing merges the two sides: the order of the spread in the consumer's markup decides, as it did in Solid. A `class`, `style` or handler the child sets either replaces the wrapper's or is replaced by it.
- **`asChild` props are not shaped for the element they reach.** Unlike the host-element path (`buildDomProps`), the snippet's props keep handler names as the caller wrote them (`onClick`) and pass `style` through unserialized. Svelte 5 event attributes are case-sensitive (`onClick` would listen for an event named `Click`), and the `style` attribute takes a string. If those readings hold, a camelCase handler or an object style handed to an `asChild` element is lost. Experiment 0 must confirm this, not assume it.
- **`asChild` loses the element hook.** Praxis Kit's `onElement` runs from an effect on the host element it binds with `bind:this`. On the `asChild` path there is no host element, so `onElement` is never called. There is no ref to compose because nothing was passed to compose.
- **`compose.with` does merge.** In the `compose.with` branch, the component renders its partner with `asChild`, and its own output spreads `composeProps(withProps, domProps)`: Praxis Kit's `mergeSlotProps` with an added `class` concatenation. So, as in Solid, the two entry points apply different rules today.

Use cases that must work:

1. **`asChild` onto an element.** The anchor keeps its own attributes, and gains the button's class, ARIA and listeners, whichever way the consumer writes the spread.
2. **`asChild` onto a component.** The target is a component, such as a router link, that spreads the props it receives onto its root.
3. **`compose.with`.** `Card` composing `Surface`, nested inside any `asChild` the consumer adds, with the same rules as `asChild`.
4. **Element access.** A wrapper's element hook (Praxis Kit's `onElement`) and the child's own `bind:this` or attachment both receive the target element.
5. **Child precedence.** A child's own ordinary prop or style key wins over the wrapper's. `<button type="submit">` keeps `type="submit"` under a wrapper that defaults `type` to `"button"`.
6. **In-place updates.** A changed contribution updates the existing element. Composition must not re-render the snippet's markup or replace the element, which would drop focus, uncontrolled state and element hooks.

**Responsibilities.** As with the other adapters, contracts and variants, child validation and diagnostics, and `compose.with` orchestration stay in Praxis Kit. UniversalSlots supplies the merge and the mechanism that applies it.

## Existing contract to evaluate against

Use [Polymorphic Composition Semantics](./polymorphic-composition.md) as the source of truth, including its host-state target rules and declarable adapter capabilities. Do not invent a Svelte-specific contract.

The assessment must account for the current core policies:

- Ordinary target props take precedence, including explicitly present `undefined` values.
- Recognized event handlers compose target-first, then source, under the default `chain` policy. Identical function references run once. The opt-in `skip-source-on-default-prevented` policy and a custom `mergeEvent` are available.
- `class` and `className` string values concatenate source-first, target-last.
- Style objects merge shallowly, with target values winning.
- Adapters own target validation, rendering integration, element access and lifecycle.

Handler arrays are settled: Core merges only functions, and each adapter normalizes its own handler forms ([Solid Composition: Feasibility Results](./solid-feasibility-results.md#contract-gaps)). Svelte 5 event attributes take a function, so no array question is expected. If the investigation finds a Svelte handler form that is not a function, the adapter normalizes it; it does not reopen the Core question.

## Scope

- **Versions.** Svelte 5 in runes mode, current `latest` 5.60.2. Recommend a minimum 5.x release. Features that set the floor include attachments and `createAttachmentKey` (5.29), and object and array values for `class` (5.16). Svelte 4, and Svelte 5 components in legacy (non-runes) mode, are out of scope unless the investigation finds a reason to include them.
- Props: `$props()`, rest props, spreads on elements and components, and how a spread is re-applied when one value it reads changes.
- Snippets: parameters passed to a snippet, whether they stay reactive, and `{@render}`.
- Events: event attributes (`onclick`), their case-sensitivity, the events Svelte delegates to the root and the ones it attaches directly, capture attributes (`onclickcapture`), and the order between delegated and directly attached listeners. The legacy `on:` directive only as far as a runes-mode target can still receive it.
- `class` as a string, an object or an array, and the `class:` directive. `style` as a string, and the `style:` directive.
- Element access: `bind:this`, attachments (`{@attach}`, and attachment keys carried through a spread), and actions (`use:`). Which of these a parent can pass through props to an element it does not render.
- Component targets: what reaches a component's root element through a spread, including attachment keys.
- Server-side rendering with `svelte/server` and hydration with `hydrate`, including what runs on the server (attachments and effects do not).

## Mechanism candidates

Compare at least these approaches. Do not assume the first is right because it is what the Solid adapter does.

1. **Prop composition.** A function that composes the snippet's props with the target's own and returns one object, which the target spreads: `{#snippet children(slot)}<a {...composeProps(slot, { href: "/home", class: "link" })}>Home</a>{/snippet}`. Precedence follows Core's policies, not the order of the spread. It works for element and component targets and on the server. Element access would travel as an attachment key in the composed object. The cost is that the consumer must route its own props through the function.
2. **Attachment composition.** An attachment that applies `composeElement` from `lib/dom` to the element it is attached to, as the Web adapter does: `<a {@attach compose(slot)} href="/home" class="link">`. It reuses the tested ownership model, and attachments already pass through component spreads. It has no effect on the server, must coexist with Svelte re-applying the attributes it owns, and must reconcile its listeners with Svelte's delegated events.
3. **A `Slot` component** that renders a plain child snippet and composes onto the element it produces, found through the DOM after mount. Snippets cannot be inspected, so this is a variant of DOM composition with an extra lookup, and it must handle snippets that render several nodes or none. Include it only to record why it is or is not viable.
4. **A combination**, for example prop composition with an attachment for element access. Recommend this only if no single candidate meets the decision criteria.

For each, record which contract areas it covers and where the result differs observably.

## Required questions

### Target identity and substitution

1. What is the target: a props object the child spreads, the element an attachment receives, or another explicit shape?
2. For attachment and `Slot` composition, what happens when the target renders several nodes, none, or a component whose root is not a single element?
3. When the target switches (for example behind `{#if}`), is the old element released and the new one composed, in order?
4. Does a component target need to spread its props onto its root for composition to reach it, and how is a target that does not declared?

### Props and precedence

1. Can target-wins be applied per key, including an explicit `undefined`, when the result is spread?
2. Does a composed object keep in-place updates: does changing one contribution update the element without re-rendering the snippet or replacing the element? How much of the spread is re-applied?
3. Are snippet parameters reactive when the wrapper's props change, and does composition preserve that?
4. Which keys are reserved and must not be merged as ordinary props: `children`, attachment keys, and any key a component consumes itself?

### Events

1. Which keys are handlers on an element: lowercase `on…` only, or camelCase too? What does a camelCase `onClick` do on an element and on a component? Are function-valued ordinary props left alone?
2. Should the adapter normalize handler names, as Praxis Kit's host-element path does, or declare camelCase handlers unsupported? Which side's name wins when `onClick` and `onclick` both appear?
3. For attachment composition: Svelte delegates `click` and other common events to the root, so a listener `composeElement` attaches directly to the element runs first. Can target-first order hold, and does `stopPropagation` in a target handler stop a source listener?
4. Does `skip-source-on-default-prevented` behave the same for delegated and directly attached handlers, and for capture attributes?

### Class and style

1. How are `class` strings, objects and arrays composed on either side, and how does the `class:` directive on the target interact with a composed `class`?
2. How are string and object `style` values combined, given that the `style` attribute takes a string? Does the `style:` directive on the target win over a composed `style`?

### Element access and lifecycle

1. Can a wrapper's element hook and the target's own `bind:this` or attachment both receive the element?
2. What does an attachment on a component target receive, and what does `bind:this` on a component give?
3. When the target element is replaced, is the wrapper's hook called with the new element, and is the old one's cleanup run?
4. For attachment composition: which owner disposes the composition, and does it survive the target switching while the wrapper stays mounted?

### Nested composition and `compose.with`

1. Do nested compositions compose deterministically, with the inner layer as the target of the outer one?
2. Does repeated rendering with the same contributions produce the same result?
3. Which parts of an `asChild` or `compose.with` use case are UniversalSlots responsibilities, and which belong to the consuming library?

### Rendering environments

1. Does the chosen mechanism produce the same markup on the server as in the browser, and does it hydrate without mismatch?
2. With attachment composition, what does the server render before hydration, and is there a visible change when the attachment runs?

## Required experiments

Put the experiments in a private `research/svelte` workspace with Svelte as a dev dependency only. Write the targets as `.svelte` components compiled by `@sveltejs/vite-plugin-svelte`: spreads, events, `class` and attachments compile differently from anything a hand-written call to Svelte's runtime would do. Run them in Vitest browser mode in Chromium, Firefox and WebKit, as the Vue and Solid experiments do, against the latest Svelte 5 and the recommended minimum.

0. **Baseline.** Reproduce Praxis Kit's documented `asChild` pattern without UniversalSlots, with the spread in both positions. Record which side wins each of `title`, `class`, `style`, `onclick`, `onClick` and element access, and whether a camelCase handler and an object style take effect at all.
1. Compose onto a native element and a component target with each mechanism.
2. Report each invalid target shape from the target questions (attachment and `Slot` composition only).
3. Apply ordinary props on both sides, including an explicit `undefined`, and update one contribution: confirm the element is not replaced, and record what is re-applied.
4. Compose handlers from both sides: lowercase and camelCase names, delegated and non-delegated events, capture attributes and an identical function. Record the call order, and the effect of `stopPropagation`, `stopImmediatePropagation` and `preventDefault`.
5. Compose `class` and `style` in each form on both sides, with and without `class:` and `style:` directives on the target.
6. Give the target its own `bind:this` and attachment alongside the wrapper's element hook, and switch the target behind `{#if}`.
7. Nest two compositions, and update each layer on its own.
8. Render experiments 1, 3 and 5 on the server and hydrate them.
9. Repeat experiments 1, 4 and 5 against the recommended minimum version, and record the differences.

Record the Svelte version, browser, setup, observed behavior and limitations for each experiment. Name assertions as the earlier research does: `platform:` for framework facts the design relies on, and `limitation:` or `mismatch:` for known gaps.

## Conformance implications

Map each supported behavior to a conformance test before recommending implementation. Run the shared conformance suite (`lib/conformance`) where its assertions are framework-neutral, and add Svelte-specific browser tests for updates, events, element access and hydration.

Do not mark the adapter conformant on the strength of tests that bypass the Svelte compiler.

## Deliverables

The investigation is complete when it produces:

1. The recorded motivating requirement, with the baseline confirming or correcting the readings above.
2. A capability matrix of supported, conditionally supported and unsupported contract areas, for each mechanism candidate.
3. Results from the required experiments, with reproducible notes.
4. A recommended mechanism, with the reasons for rejecting the others.
5. A recommended minimum Svelte 5 version.
6. A recommendation on handler names: normalize camelCase, or declare it unsupported.
7. A mapping from the motivating `asChild` and `compose.with` use cases to the contract, with no dependency on the consuming library.
8. Any contract gaps that need a framework-neutral change, or capabilities to declare.
9. A recommendation: proceed, proceed with documented limitations, or do not implement under the current contract.
10. Acceptance criteria and a browser-level test plan for an implementation branch.

## Decision criteria

Recommend implementation only if the adapter can apply Core's merge policies predictably whatever the order of the consumer's spread, update the element in place, give both sides access to the element, and behave the same on the server and in the browser, or declare each place where it cannot.

Recommend reusing `lib/dom` only if attachment composition meets these criteria for the motivating use cases, including handler order under Svelte's event delegation and server rendering. It must not be chosen merely because the primitive exists.

## Non-goals

- Implementing the Svelte adapter in this investigation branch.
- Supporting Svelte 4 or legacy-mode components, unless the investigation finds a concrete need.
- Defining a consumer library's API or importing its types.
- Changing Core's merge policies to match Svelte's spread or `class` semantics.
- Evaluating Lit. It gets its own plan, once there is a concrete requirement for it.
