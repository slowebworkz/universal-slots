# Solid Composition: Feasibility Results

Status: investigation results for [Solid Composition Feasibility](./solid-composition-feasibility.md), following the [desk research](./solid-feasibility-desk-research.md). The recommendation has since been implemented as the experimental `universal-slots/solid` adapter: see [Solid Slot Semantics](./solid-slot-semantics.md). The contract is unchanged.

**Recommendation: proceed with documented limitations, using prop composition, for Solid 1.9 and 2.0 from one implementation.** A function that composes the wrapper's props and the target's own props into one object of getters, which the target spreads, applies Core's policies whatever the order of the consumer's spread. The element is updated in place and never replaced, both refs are kept, nesting composes deterministically, and the server renders the same markup that the browser then hydrates. The prototype imports nothing from Solid, and with refs composed as one function it passes the shared cases on both versions. The remaining differences are Solid's own, and each can be declared.

DOM composition over `lib/dom` is not recommended. Solid's delegated events run a target's `onClick` after any listener on the element, so target-first order fails for the most common events. A target's `stopPropagation` cannot stop a source listener that has already run, and the server renders no composed contributions.

The experiments also confirm the [motivating requirement](./solid-composition-feasibility.md#motivating-requirement): in Praxis Kit's documented `asChild` form, the wrapper replaces the child's `class`, `style`, handlers and ordinary props; with the spread written first, the child replaces the wrapper's. Refs are the exception: both survive (experiment 00).

## Setup

| Item        | Solid 2 (`research/solid`)                               | Solid 1.9 (`research/solid-v1`)      |
| ----------- | -------------------------------------------------------- | ------------------------------------ |
| Solid       | `solid-js` 2.0.4, `@solidjs/web` 2.0.4                   | `solid-js` 1.9.20                    |
| Compiler    | `@solidjs/vite-plugin` 3.0.1 (`@solidjs/compiler` 2.0.3) | `vite-plugin-solid` 2.11.17          |
| Vite        | 8.4.1, local to the workspace                            | 7.3.7, as the rest of the repository |
| Test runner | Vitest 5.1.0 browser mode, Playwright 1.65.2             | Same                                 |
| Browsers    | Chromium, Firefox, WebKit                                | Same                                 |
| Build       | Solid's development build                                | Same                                 |
| Tests       | 51 per browser                                           | 8 per browser                        |

Every experiment compiles with the Solid compiler, as the plan requires. Server rendering (08) loads the same source through a separate Vite server in SSR mode (`generate: "ssr"`, `@solidjs/web`'s server build) from a Vitest browser command, then hydrates the returned markup in the browser after running Solid's hydration bootstrap script.

Adding Vite 8 for one workspace moved every workspace to Vite 8, because Vite was only an indirect dependency. The root now pins Vite 7.3.7, so only `research/solid` uses Vite 8.

### The prototypes

- **Prop composition** (`research/solid/src/compose-props.ts`): `composeProps(source, target, options?)` returns an object with one getter per key of either side. Each getter applies Core's `mergeCompositionProps` to that key alone, so reads stay per key. Solid policies: handler keys are `on` + an uppercase letter; a handler value (function, `[handler, data]` pair, or listener object) is normalized to one function first; class forms are flattened to one string, source tokens first; styles are normalized to kebab-case objects and merged with the target winning; refs are composed as one function, target first. Composed handlers and refs are cached on their inputs so their identity is stable.
- **DOM composition** (`research/solid/src/dom-slot.tsx`): `DomSlot` resolves its children with `children()` and, when exactly one element results, overlays its props with `composeElement`.

## Results by experiment

### 00 Praxis Kit baseline

The README's `<a href="/home" {...props} />`, spread last: the wrapper's `title`, `class`, `style` and `onClick` replace the child's (`mismatch:`). Spread first: the child's replace the wrapper's, including the wrapper's padding, which the child never set (`mismatch:`). Neither order composes.

`platform:` a `ref` written on the element and a `ref` arriving through the spread both run, in either order. Praxis Kit does not lose a ref on Solid 2.

### 01 Identity

Prop composition updates the element in place when a contribution changes, and the child's render function runs once. A component target that spreads its props onto its root receives the composition. DOM composition also updates in place and reaches a component's root element.

`platform:` Solid applies an array or object `class` by adding and removing tokens, so after an update the attribute's order is no longer the array's (`tone-a link` becomes `link tone-b`). The prototype therefore flattens classes to one string, which is written whole.

### 02 Child shapes (DOM composition only)

`children()` resolves a `<For>` with one item to one element, a false `<Show>` to nothing, and two elements to two nodes, which a `Slot` must reject. When the child switches behind `<Show>`, the old element is restored and the new one composed. These are workable, but moot given experiments 04 and 08.

### 03 Precedence

The target wins an ordinary prop, and an explicit `undefined` on the target removes the attribute. A function-valued prop is ordinary unless its key is a handler key: `onclick` (lowercase) is ordinary on Solid 2. Changing a contribution on either side updates one attribute without re-running the child.

`limitation:` the key set is read when `composeProps` is called. A key added to a plain source object later is not seen. Getters on existing keys, and Solid props proxies, stay reactive.

### 04 Handlers

| Case                                                     | Prop composition                    | DOM composition         |
| -------------------------------------------------------- | ----------------------------------- | ----------------------- |
| Delegated (`click`): order                               | Target, then source                 | **Source, then target** |
| Non-delegated (custom `ping`): order                     | Target, then source                 | Target, then source     |
| Identical function on both sides                         | Runs once                           | —                       |
| `[handler, data]` on the target                          | `handler(data, event)`, then source | —                       |
| Listener object (`handleEvent`)                          | Called, then source                 | —                       |
| Target `stopPropagation`                                 | —                                   | **Source already ran**  |
| Target `stopImmediatePropagation`                        | Source still runs (`limitation:`)   | —                       |
| `preventDefault` with `skip-source-on-default-prevented` | Source skipped                      | —                       |

The DOM results are the decisive `mismatch:`. The prop-composition `limitation:` is the same as the React adapter's: one composed function cannot be stopped part-way by `stopImmediatePropagation`.

Handler identity: a composed handler keeps its identity across reads. Two Solid behaviors still re-bind it:

- `platform:` Solid 2.0.4's development build re-binds a non-delegated handler on every run of a spread, even an uncomposed one with a stable identity: `web.dev.js` stores a wrapper as the previous value, so the next run never matches. Composed props re-bind no more often than an uncomposed spread. The production build stores the handler itself.
- `limitation:` an inline `{...composeProps(props, { … })}` is re-evaluated on every run of the spread, so handlers created inline are new each time. Composing once in the render function's body and spreading the variable avoids it.

### 05 Class and style

Strings, objects, arrays and nested arrays on either side concatenate source-first; a target toggle set to `false` removes a source token; order holds across updates. Style objects and strings merge with the target winning; camelCase and kebab-case keys are one property; custom properties and `;` inside `url(…)` survive.

`platform:` a camelCase key in a plain Solid style object is ignored, so normalizing to kebab-case is required, not cosmetic.

### 06 Refs

The target's and the source's function refs are both called with the element, target first, and so are Solid 2 directive factories in a ref array. A compiled variable ref written on the element beside the spread is assigned, and the source ref runs too. On a component target, refs reach its root element through its spread.

`platform:` a ref is called once per element and never with `null`. When the element is replaced behind `<Show>`, the ref is called with the new one.

### 07 Nested composition

`composeProps(outerProps, innerProps)` as the inner layer's props: classes come out outer, inner, child; handlers run child, inner, outer; the inner layer's ordinary props win over the outer's. Updating either layer's contribution updates the element in place without re-running the child. The same contributions produce the same props.

### 08 Server rendering and hydration

Prop composition renders the composed class, style, ordinary props and source-only props on the server. Hydration adopts the server's element, produces no warnings or errors, and attaches the composed handler, which runs target first.

`limitation:` DOM composition renders only the child's own props on the server; its contributions appear only after hydration. The prototype also had to guard against `Element` being undefined on the server.

### 09 Solid 1.9

The Solid 2 prototype runs unchanged on Solid 1.9 for in-place updates, precedence (explicit `undefined` included), handlers (bound pairs included), class, style and refs.

- `platform:` a 1.9 spread calls a ref only when it is a function, so a ref array is skipped silently. Composing refs as one function, rather than as Solid 2's native array, is what makes the prototype work on both versions.
- `mismatch:` 1.9 treats lowercase `onclick` as a handler; the prototype treats it as ordinary, so the target's replaces the source's.
- `mismatch:` 1.9's `classList` is merged as an ordinary prop, so the target's object replaces the source's.

## Capability matrix

| Contract area                                | Prop composition                                  | DOM composition                      |
| -------------------------------------------- | ------------------------------------------------- | ------------------------------------ |
| Target identity (no replacement)             | Supported                                         | Supported                            |
| Component targets                            | Supported, if the component spreads onto its root | Root element only                    |
| Target-wins precedence, explicit `undefined` | Supported                                         | Supported (via `lib/dom`)            |
| Handlers, target first                       | Supported                                         | **Unsupported for delegated events** |
| `skip-source-on-default-prevented`           | Supported                                         | Not reached (order is wrong)         |
| Class, source-first                          | Supported, all forms                              | Strings                              |
| Style, target wins                           | Supported, all forms                              | Supported                            |
| Both refs                                    | Supported                                         | Not applicable                       |
| Nesting                                      | Supported                                         | Not tested                           |
| Server markup and hydration                  | Supported                                         | **Unsupported**                      |
| Solid 1.9 and 2.0 from one build             | Supported, with declared 1.9 forms                | Not tested                           |

## Mapping to the motivating use cases

1. **`asChild` onto an element.** The render prop stays; the consumer spreads `composeProps(props, own)` instead of `props`, and precedence no longer depends on spread order.
2. **`asChild` onto a component.** Works when the component spreads its props onto its root, as Praxis Kit's own components and Solid router links do.
3. **`compose.with`.** `renderComposed` currently merges with `mergeSlotProps(withProps, domProps())`. Replacing that with `composeProps(withProps, domProps())` gives `compose.with` and `asChild` the same rules.
4. **Refs.** Both refs are called, on 1.9 and 2.0.
5. **Child precedence.** `<button type="submit">` keeps `type="submit"` (experiment 03).
6. **Fine-grained updates.** A changed contribution updates one attribute in place; the render function runs once (experiments 01, 03, 07).

**Integration seam.** Praxis Kit already owns the render prop, validation and contracts, so it needs only `composeProps` and its options, not a `Slot` component. It merges classes with its own `cn`, so the adapter must accept `mergeClass`, `mergeStyle` and `mergeEvent`, as the other adapters do.

## Contract gaps

1. **Handler arrays: closed.** The question deferred from the Vue investigation was whether Core's `mergeEvent` should accept handler arrays. In Vue an array is a list of handlers; in Solid it is one handler bound to data (experiment 04), on both versions. No single Core rule fits both, and each adapter already normalizes its own form to a function before Core's merge. Recommendation: Core keeps merging only functions, and handler arrays stay adapter-owned.

No other contract change is needed. The remaining differences are capability declarations.

## Proposed capability declarations

| Capability                                                             | Declaration                                                                                          |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Mechanism                                                              | Props, not elements: the target must spread the composed props. No `Slot` component.                 |
| Component targets                                                      | Supported when the component spreads its props onto its root element.                                |
| Key set                                                                | Fixed when `composeProps` is called; values stay reactive.                                           |
| Inline `composeProps` in a spread                                      | Re-evaluated on every spread run; compose once and spread the variable.                              |
| `stopImmediatePropagation` in a target handler                         | Does not stop the source handler (one composed function), as in the React adapter.                   |
| Class output                                                           | One string, source tokens first, whatever forms the two sides use.                                   |
| Ref cleanup                                                            | Not applicable: Solid calls a ref once per element and never with `null`; cleanup belongs to owners. |
| Development build                                                      | Solid 2.0.4 re-binds non-delegated spread handlers on every spread run, composed or not.             |
| Solid 1.9: lowercase `on…`, `classList`, `on:`/`attr:`/`prop:`/`bool:` | Merged as ordinary props: the target's value wins.                                                   |

## Not covered

- Solid's production build, where handler re-binding should not occur (desk research section 3).
- Server rendering and hydration on Solid 1.9.
- Stores and `merge()` proxies whose keys change after composition.
- `<Loading>`, streaming server rendering, `<Portal>` and `<Dynamic>` targets.
- Composing 1.9's `classList` with `class`, and lowercase handlers, which the declarations leave as ordinary props.

## Acceptance criteria for an implementation branch

1. `universal-slots/solid` exports `composeProps(source, target, options?)`, built from `research/solid/src/compose-props.ts`, with no runtime import from Solid and no dependency on Praxis Kit.
2. Options match the other adapters: `eventPolicy`, `mergeClass`, `mergeStyle`, `mergeEvent`.
3. Solid is an optional peer dependency, `>=1.9 <3`, and the types do not depend on Solid's JSX types.
4. Experiments 00–09 become adapter tests in Chromium, Firefox and WebKit, compiled with each version's compiler, keeping their `limitation:` cases as declared behavior.
5. The shared conformance cases (`lib/conformance`) are restated for Solid with the same IDs.
6. A Solid profile document states the declarations above, and the packed package passes Solid 1.9 and 2.0 consumer checks in `verify:package`.
7. Production-build and Solid 1.9 server-rendering cases are added before the adapter leaves experimental status.
