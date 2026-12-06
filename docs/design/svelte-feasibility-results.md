# Svelte Composition: Feasibility Results

Status: investigation results for [Svelte Composition Feasibility](./svelte-composition-feasibility.md), following the [desk research](./svelte-feasibility-desk-research.md). The recommendation has since been implemented as the experimental `universal-slots/svelte` adapter: see [Svelte Slot Semantics](./svelte-slot-semantics.md). The contract is unchanged.

**Recommendation: proceed with documented limitations, using prop composition, for Svelte 5.33.5 and later 5.x in runes mode.** A function that composes the wrapper's props with the target's own into one plain object, which the target spreads, applies Core's policies whatever the order of the consumer's spread. The element is updated in place and keeps its focus, the wrapper's and the target's attachments both receive the element, nesting composes deterministically, and the server renders the same markup that the browser then hydrates without warnings. The prototype imports nothing from Svelte. The remaining differences are Svelte's own, and each can be declared.

Attachment composition over `lib/dom` is not recommended. Svelte's delegated events run a target's `onclick` after any listener on the element, a target's `stopPropagation` cannot stop a source listener that has already run, Svelte removes the source's class tokens whenever the target's `class` changes, and the server renders none of the contributions. A `Slot` component is not recommended either: it needs marker elements in the DOM to find its child, and it does not see the child switch element.

The experiments also confirm the [motivating requirement](./svelte-composition-feasibility.md#motivating-requirement). In Praxis Kit's `asChild` form, the side spread last replaces the other's `title`, `class`, `style` and handler. A camelCase `onClick` never runs for a click, and an object `style` leaves no style at all. Attachments are the exception: both survive (experiment 00).

## Setup

| Item        | Latest (`research/svelte`)                   | Floor (`research/svelte-floor`)      |
| ----------- | -------------------------------------------- | ------------------------------------ |
| Svelte      | 5.60.2                                       | 5.33.5                               |
| Compiler    | `@sveltejs/vite-plugin-svelte` 7.3.3         | `@sveltejs/vite-plugin-svelte` 6.2.4 |
| Vite        | 8.4.1, local to the workspace                | 7.3.7, as the rest of the repository |
| Test runner | Vitest 5.1.0 browser mode, Playwright 1.65.2 | Same                                 |
| Browsers    | Chromium, Firefox, WebKit                    | Same                                 |
| Build       | Svelte's development build                   | Same                                 |
| Tests       | 61 per browser                               | 38 per browser                       |

Every experiment compiles its targets as `.svelte` components, as the plan requires. Server rendering (08) loads the same component through a separate Vite server (`ssrLoadModule`, which compiles with `generate: "server"`) from a Vitest browser command, renders it with `svelte/server`, then hydrates the returned markup in the browser with `hydrate`.

The floor workspace runs the `research/svelte` prototypes and experiments 01, 04, 05 and 06 unchanged, compiled by its own compiler, with `resolve.dedupe` so every `svelte` import resolves to 5.33.5. Experiment 09 checks the version each workspace ran.

### The prototypes

- **Prop composition** (`research/svelte/src/compose-props.ts`): `composeProps(source, target, options?)` returns a plain object. Core's `mergeCompositionProps` merges the two sides' string keys with Svelte policies: handler keys are `on` followed by a lowercase letter; class forms are flattened to one string, source tokens first; styles are normalized to kebab-case, merged with the target winning, and serialized to a string. Symbol keys (attachments) are then copied from both sides, source first.
- **Attachment composition** (`research/svelte/src/compose-attachment.ts`): `{@attach composeAttachment(props)}` overlays the wrapper's props with `composeElement`, and disposes the layer in the attachment's cleanup.
- **`Slot` component** (`research/svelte/src/Slot.svelte`): renders its child snippet between two `<template>` markers and, when exactly one element lies between them, overlays its props with `composeElement`.

## Results by experiment

### 00 Praxis Kit baseline

The wrapper hands over what Praxis Kit's `buildSlotProps` does: caller-cased handler names and the style as the caller wrote it. Spread last: the wrapper's `title`, `class` and `onclick` replace the child's (`mismatch:`). Spread first: the child's replace the wrapper's (`mismatch:`).

- `mismatch:` an object `style` is written as the text `[object Object]`, which no browser parses: neither the wrapper's colour nor the child's padding survives.
- `mismatch:` a camelCase `onClick` on an element never runs for a click, in either order.
- `platform:` it listens for an event named `Click` instead.
- `platform:` an attachment written on the element and one arriving through the spread both run, in either order. Praxis Kit could deliver `onElement` on the `asChild` path as an attachment.

### 01 Identity

Prop composition updates the element in place when a contribution changes, on an element and on a component that spreads its props onto its root. Attachment composition and the `Slot` also update in place and reach a component's root element.

- `limitation:` a component that does not spread its props receives the composition but renders none of it.
- `platform:` the `Slot` leaves its two marker elements in the DOM.

### 02 Child shapes (`Slot` only)

The `Slot` reports two elements, no element, and text. Prop and attachment composition have nothing to validate: the target spreads or attaches on one element it writes itself.

`mismatch:` when the child switches element behind `{#if}`, the `Slot`'s effect does not re-run: it reads only its props, not its snippet's output. The new element is not composed. This rules the `Slot` out.

### 03 Precedence and updates

The target wins ordinary props, and an explicit `undefined` on the target removes the attribute. Source-only props are kept. Changing a contribution on either side keeps the element and its focus.

`platform:` `composeProps` runs once at mount and once per update, for an element spread and for a component spread alike; the compiler memoizes a call in a component spread. Each update therefore makes new composed handlers, and unlike Solid this costs nothing: Svelte keeps the element's listener and calls the current handler (experiment 04). An inline `{...composeProps(props, own)}` is the intended form, not a limitation.

### 04 Handlers

| Case                                                     | Prop composition                  | Attachment composition  |
| -------------------------------------------------------- | --------------------------------- | ----------------------- |
| Delegated (`onclick`): order                             | Target, then source               | **Source, then target** |
| Non-delegated (custom `onping`): order                   | Target, then source               | Target, then source     |
| Capture (`onclickcapture`): order and phase              | Target, then source, capturing    | —                       |
| Identical function on both sides                         | Runs once                         | —                       |
| Component target spreading onto its root                 | Target, then source               | —                       |
| Target `stopPropagation`                                 | —                                 | **Source already ran**  |
| Target `stopImmediatePropagation`                        | Source still runs (`limitation:`) | —                       |
| `preventDefault` with `skip-source-on-default-prevented` | Source skipped, delegated or not  | —                       |

The attachment results are the decisive `mismatch:`. The prop-composition `limitation:` is the same as the React and Solid adapters': one composed function cannot be stopped part-way by `stopImmediatePropagation`.

Handler names, with prop composition:

- `limitation:` a camelCase `onClick` is an ordinary prop. Beside the target's `onclick` it is kept, and never runs for a click; on both sides it is not chained, and the target's wins.
- A component's own `on`-prefixed callback, such as `onValueChange`, passes through as an ordinary prop: the target's wins, and it is called as a callback. Lowercasing camelCase keys would have broken it.

### 05 Class and style

Strings, objects, arrays and nested arrays on either side concatenate source first, and a target toggle set to `false` removes a source token. A `class:` directive on the target wins over the composed class. Style strings and objects merge with the target winning; camelCase and kebab-case keys are one property; custom properties and `;` inside `url(…)` survive. A `style:` directive on the target wins over the composed style.

`mismatch:` with attachment composition, a change to the target's `class` makes Svelte write the whole `className`, and the source's tokens are lost.

### 06 Element access

The wrapper's attachment, the target's own attachment and the target's `bind:this` all receive the same element. Changing an unrelated contribution re-runs neither attachment. Replacing the wrapper's attachment runs its cleanup and attaches the new one. When the target switches element behind `{#if}`, both cleanups run and both attachments, and `bind:this`, receive the new element. On a component target, attachments reach its root element through its spread.

### 07 Nested composition

`composeProps(outerProps, innerProps)` as the inner wrapper's props: classes come out outer, inner, own; handlers run own, inner, outer; the inner layer's ordinary props win over the outer's. Updating either layer updates the element in place. The same contributions produce the same markup.

### 08 Server rendering and hydration

Prop composition renders the composed class (object form included), style, ordinary props and source-only props on the server, and no handler. Hydration adopts the server's element, produces no warnings or errors, and attaches the composed handler, which runs target first.

`limitation:` attachment composition renders only the child's own props on the server. Its contributions appear only when hydration runs the attachment.

### 09 The floor

On 5.33.5, compiled with plugin 6 on Vite 7, experiments 01, 04, 05 and 06 pass unchanged in all three browsers.

`platform:` in a one-off run on 5.33.4, experiment 06's "does not re-run either attachment when an unrelated contribution changes" fails: the wrapper's attachment runs twice. This confirms the desk research's bisection: 5.33.5 is the first release that re-runs an attachment in a spread only when its own value changes.

### Other platform findings

- `platform:` a component nested in another component's content cannot take a dynamic prop named `slot`: the compiler reserves the attribute for legacy slots (`slot_attribute_invalid`). The experiments' wrapper names its prop `provided`. An adapter's API must not use `slot` as a prop name.

## Capability matrix

| Contract area                                | Prop composition                                  | Attachment composition               | `Slot` component          |
| -------------------------------------------- | ------------------------------------------------- | ------------------------------------ | ------------------------- |
| Target identity (no replacement)             | Supported                                         | Supported                            | Supported                 |
| Component targets                            | Supported, if the component spreads onto its root | Root element, if it spreads          | Root element              |
| Target switching                             | Supported                                         | Supported (the attachment re-runs)   | **Unsupported**           |
| Target-wins precedence, explicit `undefined` | Supported                                         | Supported (via `lib/dom`)            | Supported (via `lib/dom`) |
| Handlers, target first                       | Supported, lowercase names                        | **Unsupported for delegated events** | Same as attachment        |
| `skip-source-on-default-prevented`           | Supported                                         | Not reached (order is wrong)         | Not reached               |
| Class, source-first                          | Supported, all forms; target directives win       | **Lost when the target's changes**   | Same as attachment        |
| Style, target wins                           | Supported, all forms; target directives win       | Not tested                           | Not tested                |
| Element access on both sides                 | Supported (attachments)                           | Not applicable                       | Not applicable            |
| Nesting                                      | Supported                                         | Not tested                           | Not tested                |
| Server markup and hydration                  | Supported                                         | **Unsupported**                      | **Unsupported**           |
| Svelte 5.33.5 to 5.60                        | Supported                                         | Supported                            | Not tested                |
| DOM footprint                                | None                                              | None                                 | Two marker elements       |

## Contract gaps

None need a framework-neutral change.

1. **Handler arrays** stay closed: runes mode has no array or object handler form, so the Svelte adapter has nothing to normalize.
2. **Symbol keys.** Core's `mergeCompositionProps` copies the source's symbol keys but not the target's. The Svelte adapter, like the Solid adapter, enumerates keys itself, so this is adapter work. If a third adapter needs symbol keys, Core could copy both sides' symbols; not proposed now.

## Proposed capability declarations

| Capability                                     | Declaration                                                                                        |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Mechanism                                      | Props, not elements: the target must spread the composed props. No `Slot` component.               |
| Component targets                              | Supported when the component spreads its props onto its root element.                              |
| Handler keys                                   | `on` followed by a lowercase letter, capture forms included. camelCase keys are ordinary props.    |
| `stopImmediatePropagation` in a target handler | Does not stop the source handler (one composed function), as in the React and Solid adapters.      |
| Class output                                   | One string, source tokens first, whatever forms the two sides use. Target `class:` directives win. |
| Style output                                   | One string, target properties winning. Target `style:` directives win.                             |
| Element access                                 | Through attachments: both sides' attachment keys are kept. No ref composition.                     |
| Svelte versions                                | 5.33.5 and later 5.x, runes mode. Legacy-mode components are not covered.                          |
| Development build                              | Results are from Svelte's development build.                                                       |

## Mapping to the motivating use cases

1. **`asChild` onto an element.** The snippet stays; the consumer spreads `composeProps(props, own)` instead of `props`, and precedence no longer depends on spread order. Praxis Kit's camelCase handler names and object styles must be normalized before they reach an element, or declared: the adapter leaves camelCase keys alone.
2. **`asChild` onto a component.** Works when the component spreads its props onto its root.
3. **`compose.with`.** `composeProps(withProps, domProps)` in `Polymorphic.svelte` currently merges with `mergeSlotProps` plus a `class` concatenation. Replacing it with the adapter's `composeProps` gives `compose.with` and `asChild` the same rules.
4. **Element access.** Praxis Kit can contribute `onElement` as an attachment in the `asChild` props; it then runs beside the child's own attachment or `bind:this`.
5. **Child precedence.** `<button type="submit">` keeps `type="submit"` (experiment 03).
6. **In-place updates.** A changed contribution updates the element in place and keeps its focus (experiments 01, 03, 07).

## Not covered

- Svelte's production build.
- Legacy-mode components, the `on:` directive and `use:` actions.
- `<svelte:element>` targets, custom elements, and bindings other than `bind:this`.
- Asynchronous and streaming server rendering.
- Style values with `!important`.
- The `Slot` and attachment candidates on the floor, beyond experiments 01, 04, 05 and 06.

## Acceptance criteria for an implementation branch

1. `universal-slots/svelte` exports `composeProps(source, target, options?)`, built from `research/svelte/src/compose-props.ts`, with no runtime import from Svelte and no dependency on Praxis Kit. No prop of its API is named `slot`.
2. Options match the other adapters: `eventPolicy`, `mergeClass`, `mergeStyle`, `mergeEvent`.
3. Svelte is an optional peer dependency, `>=5.33.5 <6`, and the types do not depend on Svelte's element types beyond what a consumer already has.
4. Experiments 00–09 become adapter tests in Chromium, Firefox and WebKit, compiled from `.svelte` components, on the latest Svelte and on 5.33.5, keeping their `limitation:` cases as declared behavior.
5. The shared conformance cases (`lib/conformance`) are restated for Svelte with the same IDs.
6. A Svelte profile document states the declarations above, and the packed package passes Svelte 5.33.5 and latest consumer checks in `verify:package`.
7. Production-build cases are added before the adapter leaves experimental status.
