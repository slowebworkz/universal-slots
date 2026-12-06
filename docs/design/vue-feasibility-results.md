# Vue Composition: Feasibility Results

Status: investigation results for [Vue Composition Feasibility](./vue-composition-feasibility.md). The recommendation has since been implemented as the experimental `universal-slots/vue` adapter: see [Vue Slot Semantics](./vue-slot-semantics.md). The contract is unchanged.

**Recommendation: proceed with documented limitations, using VNode composition.** Core's policies hold in Vue when the adapter merges with Core instead of Vue's `mergeProps` and clones an empty-props copy of the target. Target identity, component instances, both refs, nesting, and server rendering with hydration all behave as the contract requires. The limits are Vue's own, and each can be declared. The directive candidate is not recommended: it cannot reach component props or emits, and after hydration it mistakes its own server-rendered contributions for the element's.

The experiments also confirm the three Praxis Kit bugs projected in the [motivating requirement](./vue-composition-feasibility.md#motivating-requirement).

## Setup

| Item       | Value                                                                                       |
| ---------- | ------------------------------------------------------------------------------------------- |
| Vue        | 3.5.47 (`latest`), development build                                                        |
| Runner     | Vitest 5.1.0 browser mode, Playwright 1.65.2                                                |
| Browsers   | Chromium, Firefox, WebKit. Every experiment runs in all three: 72 tests each, 216 in total. |
| Workspace  | `research/vue` (private, not published), run by `pnpm test:browser` and CI                  |
| Prototypes | `src/compose-vnode.ts` (`composeVNode`, `Slot`), `src/v-compose.ts` (`vCompose`)            |

Tests are named as in the Web Components research: `platform:` for a Vue fact the design relies on, `limitation:` and `mismatch:` for known gaps.

### The VNode prototype

`composeVNode(target, source, options?)` composes onto a VNode the caller already holds. `Slot` resolves the single target in its default slot and calls it with its own attributes.

1. Drop `ref`, `ref_key` and `ref_for` from both sides, and `key` from the source.
2. Merge with `mergeCompositionProps` and Vue policies:
   - **Class:** each side through Vue's `normalizeClass`, then concatenated source-first.
   - **Style:** each side through `normalizeStyle` to one object, with keys hyphenated so `fontSize` and `font-size` are one property; target wins.
   - **Listeners** (Vue's `isOn` test): one array, target first then source, with identical functions once. This covers keys where either side is already an array, which Core alone treats as an ordinary value.
3. Clone with `cloneVNode({ ...target, props: {} }, merged, true)`. The empty props stop `cloneVNode` from merging the target a second time, and `mergeRef` keeps the target's ref beside a source `ref`.
4. `Slot` sets `inheritAttrs: false`, so Vue's fallthrough does not merge its attributes again.

## Results by experiment

### 00 Praxis Kit baseline

Praxis Kit's current merge, `cloneVNode(child, attrs)`, next to the prototype:

- `mismatch:` the wrapper wins `aria-label` and a style key, and a wrapper `type: "button"` overrides a child `type="submit"`. The prototype keeps the child's values.
- `mismatch:` a wrapper function ref replaces the child's own ref object. The prototype sets both.
- `mismatch:` a child's `preventDefault()` does not stop the wrapper's handler. The prototype skips it under `skip-source-on-default-prevented`.
- Both run the child handler first.

### 01 Identity

- An element target is the same DOM node across re-renders of the contribution.
- A component target keeps its instance and state: one mount, no unmount, its counter state kept.
- A withdrawn contribution is removed on the next render.
- `platform:` changing the target's `key` remounts it, as it would without composition.

### 02 Slot shapes

- A false `v-if` placeholder and template comments are skipped. `platform:` a false `v-if` is a `Comment` VNode.
- A fragment with one element is unwrapped. Whitespace-only text is ignored.
- An empty slot, or one with only comments, has no target.
- Two elements, a fragment with two elements, non-empty text, and text beside an element are rejected.

### 03 Precedence

- The target wins an attribute and a DOM property (`value`). A source-only attribute applies.
- A target's explicit `undefined` stays in the merged props, and an element target then has no attribute.
- `limitation:` a component prop with a `default` turns the target's explicit `undefined` into the default (Vue's `resolvePropValue`).
- A component target receives its own declared props and forwards undeclared contributions to its root.
- The source cannot change the target's `key`.

### 04 Listeners

- Target first, then source. An identical function runs once. Arrays from either side merge target-first without duplicates.
- `mismatch:` Core on its own keeps a target's listener array and drops the source listener, because `mergeEvent` only runs for two functions.
- A target's `stopImmediatePropagation()` stops the source, because Vue's invoker checks it between array entries.
- Under `chain`, a target's `preventDefault()` does not stop the source. Under `skip-source-on-default-prevented`, it does.
- A declared emit receives the merged chain in order; an undeclared listener falls through to a component's root, target first.
- `limitation:` `onClick` and `onClickOnce` are separate keys and separate listeners, not one chain.
- `limitation:` `skip-source-on-default-prevented` can't apply to an emit whose first argument is not an `Event`.
- A function-valued ordinary prop is not treated as a listener.

One Vue fact affected the tests rather than the design: Vue's DOM invoker skips an event stamped no later than the moment the listener was attached, a guard against listeners added during dispatch. A click in the same millisecond as mounting reaches only the first of several listener keys, and a `once` listener is then removed unrun. Tests with more than one listener key wait one timer turn before clicking.

### 05 Class and style

- Strings, nested arrays, objects and mixed forms concatenate source-first.
- An object style merges with a string style, target winning, including camelCase against kebab-case in both directions.
- Array styles and custom properties (`--gap`) merge, target winning.

### 06 Refs

- A target ref object and a source function ref both receive the element.
- A `useTemplateRef` string ref on the slot content stays owned by the component that wrote it.
- A source string ref binds to the component rendering the clone. Through `composeVNode` in the composing component's own render, that is the composing component.
- `limitation:` a `ref` on `<Slot>` is the `Slot` instance; its `$el` is the target. `Slot` has no way to accept a source ref, because Vue never passes `ref` as an attribute.
- Both refs move to a swapped target, and both are cleared on unmount.

### 07 Nested composition

The shape of Praxis Kit's `compose.with`: `Slot` inside `Slot` around an element.

- Class order is outer, inner, target; the deepest layer wins an ordinary prop.
- Handlers run from the target outward.
- Re-rendering one layer updates it without duplicating the others, and repeated renders are idempotent.

### 08 Directive candidate

- On an element, host-state precedence applies as in `universal-slots/web`, and Vue's own listener runs first.
- When Vue re-renders the element's `class`, the directive's tokens are restored.
- `limitation:` when Vue writes a contributed attribute, that attribute is claimed, so withdrawing Vue's value leaves it absent. This is the Web adapter's declared ownership rule, but it means the directive's contribution disappears after the target's own binding is set once.
- `limitation:` on a component, it reaches only the root element and never component props. On a component with several roots it does nothing, and Vue warns.
- Disposal on unmount removes its listeners.

### 09 Server rendering and hydration

- `Slot` server markup has the same attributes as the client render for an element target, and the expected attributes for a component target. Both hydrate without warnings or mismatch errors. Listeners work after hydration, target first.
- The directive's `getSSRProps` puts its attributes and class into server markup; its listeners attach on hydration.
- `mismatch:` after hydration, the directive finds its server-rendered contributions already present and treats them as the element's own. Withdrawing the layer leaves them in place, where a browser-only render removes them.

### 10 Vapor mode

Not run. Vue 3.6, which brings Vapor mode, is a release candidate (3.6.0-rc.18). Declare Vapor unsupported and run this experiment when 3.6 is stable.

## Capability matrix

| Contract area                            | VNode composition                                                                   | Directive                                              |
| ---------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Target identity and component instance   | Supported (01)                                                                      | Supported (08)                                         |
| Single-target validation                 | Supported: comments skipped, fragments unwrapped (02)                               | Not applicable: binds to one element                   |
| Target-wins ordinary props               | Supported (03)                                                                      | Host-state rules, conditionally supported (08)         |
| Explicit `undefined` from the target     | Supported on elements; component props with a default get the default (03)          | Not representable, as in `universal-slots/web`         |
| Component props and emits                | Supported (03, 04)                                                                  | Unsupported: root element only (08)                    |
| Event order and de-duplication           | Supported, including arrays (04)                                                    | Supported for DOM events (08)                          |
| `skip-source-on-default-prevented`       | Supported for DOM events; not for emits without an `Event` (04)                     | `lib/dom` supports it; not rerun here                  |
| `onX` with `onXOnce` from the other side | Two listeners, not one chain (04)                                                   | Not applicable                                         |
| Class and style in Vue's forms           | Supported (05)                                                                      | Strings and objects only (`lib/dom` layer)             |
| Refs                                     | Both kept (06); source string ref binds to the rendering component; none via `Slot` | Not applicable: the reference is the element           |
| Nested composition                       | Supported (07)                                                                      | Layer ordering as in `universal-slots/web` (not rerun) |
| SSR and hydration                        | Supported (09)                                                                      | Contributions outlive disposal after hydration (09)    |
| Vapor mode                               | Not tested                                                                          | Not tested                                             |

## Mapping to the motivating use cases

| Praxis Kit use case                    | Evidence       | Note                                                                    |
| -------------------------------------- | -------------- | ----------------------------------------------------------------------- |
| 1. `asChild` onto an element           | 00, 01, 03, 05 |                                                                         |
| 2. `asChild` onto a component          | 01, 03, 09     | Instance kept; undeclared contributions fall through to its root        |
| 3. `compose.with`                      | 07             | Nested `Slot` stands in for `<With asChild>` around Praxis's own output |
| 4. `onElement` and the child's own ref | 00, 06         | Pass `onElement` as the source `ref` to `composeVNode`                  |
| 5. Child precedence                    | 00, 03         |                                                                         |

**Integration seam.** Praxis Kit extracts its target itself (`Slottable`, sibling rebuilding), so it needs `composeVNode`, not `Slot`. In `tryRenderAsChild`, `cloneVNode(child, attrs)` becomes `composeVNode(child, attrs, { eventPolicy: "skip-source-on-default-prevented" })`. Praxis Kit merges classes with its own `cn`, so the adapter must accept `mergeClass`, `mergeStyle` and `mergeEvent` as the React adapter does; the prototype doesn't yet.

## Contract gaps

1. **Handler arrays.** Core's `mergeEvent` runs only for two functions, so a target listener array wins and the source listener is lost (04). The prototype handles arrays in the adapter. Decide whether Core should accept handler arrays or the adapter keeps doing it. The Solid investigation recommends keeping them adapter-owned, since a Solid handler array is a bound handler, not a list: see [Solid Composition: Feasibility Results](./solid-feasibility-results.md#contract-gaps).

No other contract change is needed. The remaining differences are capability declarations.

## Proposed capability declarations

| Capability                                  | Declaration                                                                                                          |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Explicit `undefined` on a component prop    | Conditionally supported: preserved in the merged props, but Vue applies the prop's `default`                         |
| Source ref through `Slot`                   | Unsupported: a `ref` on `<Slot>` is the `Slot` instance, whose `$el` is the target. Use `composeVNode` with a `ref`. |
| Source string ref through `composeVNode`    | Bound to the component rendering the clone                                                                           |
| `onX` and `onXOnce` from different sides    | Two listeners in registration order, not one chain                                                                   |
| `skip-source-on-default-prevented` on emits | Applies only when the first emitted argument has `defaultPrevented`                                                  |
| Vapor components                            | Unsupported until Vue 3.6 is stable                                                                                  |

## Not covered

- **Production builds.** All runs use Vue's development build. Production drops template comments, which only removes cases that 02 already skips, but it has not been run.
- **`<KeepAlive>` and `<Transition>`** around a composed target.
- **Custom `mergeClass`, `mergeStyle` and `mergeEvent`.** The prototype has no options for them yet.
- **The directive's nested layer ordering**, which `universal-slots/web` already covers on the DOM.

## Acceptance criteria for an implementation branch

1. `universal-slots/vue` exports `composeVNode(target, source, options?)` and `Slot`, built from `research/vue/src/compose-vnode.ts`. It has no dependency on Praxis Kit.
2. Options match the React adapter: `eventPolicy`, `mergeClass`, `mergeStyle`, `mergeEvent`.
3. Vue is an optional peer dependency (`^3.5`), like React and Preact.
4. Experiments 00–09 for the VNode prototype become adapter tests in Chromium, Firefox and WebKit, keeping their `limitation:` cases as declared behavior.
5. The shared conformance cases (`lib/conformance`) are restated for Vue with the same IDs, as the Web adapter does.
6. A Vue profile document states the declarations above, and the packed package passes a Vue consumer check in `verify:package`.
7. Production-build and `<KeepAlive>`/`<Transition>` cases are added before the adapter leaves experimental status.
