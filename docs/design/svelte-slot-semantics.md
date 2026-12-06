# Svelte Slot Semantics

**Status:** Experimental adapter profile for Svelte 5.33.5 and later 5.x releases, in runes mode.

The Svelte adapter implements single-target polymorphic composition on Svelte props. It merges with Core's policies, not by spread order, so it follows the same precedence as the React, Preact, Vue and Solid adapters. The evidence for each behavior is in [Svelte Composition: Feasibility Results](./svelte-feasibility-results.md).

## Scope

A Svelte snippet's output cannot be inspected or cloned, so there is no `Slot` component. Instead, a wrapper hands its contributions to the child through a snippet parameter, and the child spreads the composition of those contributions with its own props:

```svelte
<script>
  import { composeProps } from "universal-slots/svelte";
</script>

<Button asChild>
  {#snippet child(props)}
    <a {...composeProps(props, { href: "/home", class: "link" })}>Home</a>
  {/snippet}
</Button>
```

`composeProps(source, target, options?)` takes the wrapper's contributions (`source`) and the target's own props (`target`) and returns one props object. The target keeps rendering responsibility: it decides the element and its children, and it validates that there is exactly one. The adapter does not implement a higher-level `asChild` API.

A component target receives the composition only if it spreads its props onto its root element.

The adapter's API has no prop named `slot`: a component nested in another component's content cannot take a dynamic `slot` prop, because the compiler reserves that attribute for legacy slots.

## Versions

The adapter imports nothing from Svelte at runtime, and its types do not depend on Svelte's. Its tests are compiled from `.svelte` components and run against the latest Svelte with `@sveltejs/vite-plugin-svelte` 7 and against Svelte 5.33.5 with plugin 6. 5.33.5 is the first release that re-runs an attachment in a spread only when its own value changes; earlier releases re-run every attachment on every update.

## Reactivity

The result is a plain object. Svelte re-evaluates a spread whenever anything it read changes, and then writes only the keys whose value changed, so a changed contribution on either side updates the element in place: the element is not replaced and keeps its focus.

- An inline `{...composeProps(props, own)}` is the intended form. It runs once at mount and once per update, for an element spread and for a component spread alike.
- Each update makes new composed handlers. Svelte keeps the element's listener and calls the current handler, so this does not re-bind anything.
- An attachment keeps its identity through the composition, so it is not re-run when an unrelated contribution changes.

## Prop composition

- Ordinary target props win, including an explicitly present `undefined`.
- `class` accepts every Svelte form on either side: a string, an object of toggles, or a nested array. The two sides are flattened into one string, source tokens first, then target tokens; a target toggle set to `false` removes a source token. A `class:` directive on the target wins over the composed class.
- `style` accepts a string or an object on either side. Each is normalized to kebab-case keys, so camelCase and kebab-case spellings are one property, then merged with target values winning, and serialized to one declaration string: Svelte writes an object `style` as the text `[object Object]`. Custom properties and `;` inside `url(…)` or quotes are kept. A `style:` directive on the target wins over the composed style.
- Handler keys are `on` followed by a lowercase letter (`onclick`, `onkeydown`, `onclickcapture`), as Svelte binds them on an element. When both sides give a function, they run target first, then source, as one function. An identical function on both sides runs once. Delegated, non-delegated and capture handlers keep that order.
- A key such as `onClick` or `onValueChange` is an ordinary prop: the target's value wins. On an element Svelte would listen for an event named `Click`, so a camelCase handler never runs for a click; on a component it may be a callback, which must not be chained.
- Function-valued props that are not handler keys are ordinary props.
- Attachments (symbol keys, from `{@attach}` or `createAttachmentKey()`) are kept from both sides, source first. Every attachment receives the element, and its cleanup runs when the element is removed or the attachment is replaced.

### Event policies

- `chain` (default): the target's handler, then the source's. They form one function, so a target handler calling `stopImmediatePropagation()` does not stop the source handler; `preventDefault()` does not either.
- `skip-source-on-default-prevented`: the source handler is skipped when its first argument has `defaultPrevented` set.

### Custom policies

`composeProps`'s third argument accepts `eventPolicy`, `mergeEvent`, `mergeClass` and `mergeStyle`, as in the other adapters. Unknown keys are ignored. `mergeClass` and `mergeStyle` receive the raw values in any Svelte form, and must return a value Svelte can render: a string for `style`.

## Element access

Svelte has no refs. Element access on either side is through attachments, and the target may also use `bind:this`; all of them receive the same element. When the target switches element (for example behind `{#if}`), each attachment's cleanup runs and each attachment, and `bind:this`, receives the new element. On a component target, attachments reach its root element through its spread.

## Server rendering

Composition happens in the props, so the server renders the composed class, style and ordinary props, and no handler. The browser hydrates the same element without warnings and attaches the composed handlers.

## Capability declarations

| Capability                                     | Declaration                                                                                        |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Mechanism                                      | Props, not elements: the target must spread the composed props. There is no `Slot` component.      |
| Component targets                              | Supported when the component spreads its props onto its root element.                              |
| Child validation                               | The consumer's: it renders exactly one target.                                                     |
| Handler keys                                   | `on` followed by a lowercase letter, capture forms included. camelCase keys are ordinary props.    |
| `stopImmediatePropagation` in a target handler | Does not stop the source handler (one composed function), as in the React and Solid adapters.      |
| Class output                                   | One string, source tokens first, whatever forms the two sides use. Target `class:` directives win. |
| Style output                                   | One string, target properties winning. Target `style:` directives win.                             |
| Element access                                 | Through attachments: both sides' attachment keys are kept. No ref composition.                     |
| The same attachment on both sides              | Run once per key: twice under two keys, once under one shared key.                                 |
| Svelte versions                                | 5.33.5 and later 5.x, runes mode. Legacy-mode components, `on:` and `use:` are not covered.        |
| Builds                                         | The tests run against Svelte's development and production builds, with the same results.           |

## Compatibility

Svelte `>=5.33.5 <6` is an optional peer dependency. Earlier Svelte releases are not supported.

## Conformance

The adapter's browser tests run in Chromium, Firefox and WebKit:

- `implementations/svelte/src/conformance.browser.test.ts`: the shared conformance cases restated for Svelte with the same IDs. Declared differences have their own `declared:` cases.
- `implementations/svelte/src/*.browser.test.ts`: identity, precedence, handlers, class and style, element access, nesting, custom policies, and server rendering with hydration, on the latest Svelte.
- `pnpm --filter @universal-slots/svelte test:production`: the same test files, compiled with `dev: false` and run against Svelte's production runtime (the `production` export condition). A build test in each run checks which build was used.
- `implementations/svelte-floor-tests`: the same test files, compiled and run against Svelte 5.33.5.
