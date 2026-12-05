# Vue Composition: Desk Research

Status: desk research for [Vue Composition Feasibility](./vue-composition-feasibility.md). No experiments have been run, no adapter has been implemented, and the contract is unchanged.

This document covers the [mechanism candidates](./vue-composition-feasibility.md#mechanism-candidates). It was written before the [motivating requirement](./vue-composition-feasibility.md#motivating-requirement) was recorded, so it doesn't evaluate those use cases. Every claim about Vue below was read from Vue's published source, not inferred from documentation. Claims that need a running renderer are listed under [Questions for the experiments](#questions-for-the-experiments) and are not settled here.

**Finding: VNode composition is feasible on paper, with documented limitations. The directive candidate is not suitable as the primary mechanism.** Neither result is a recommendation to implement. That needs the browser experiments.

## Sources

| Source                 | Version     | Read for                                                                                                                             |
| ---------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `@vue/runtime-core`    | 3.5.47      | `mergeProps`, `cloneVNode`, `renderComponentRoot` (fallthrough), `filterSingleRoot`, `normalizeRef`, `setRef`, `emit`, prop defaults |
| `@vue/runtime-dom`     | 3.5.47      | `patchEvent`, `parseName`, `createInvoker`                                                                                           |
| `@vue/shared`          | 3.5.47      | `isOn`, `normalizeClass`, `normalizeStyle`, `parseStringStyle`                                                                       |
| `@vue/runtime-vapor`   | 3.6.0-rc.18 | Fallthrough and VDOM interop                                                                                                         |
| `reka-ui`              | 2.12.0      | `Primitive/Slot.js`, as prior art for `asChild` in Vue                                                                               |
| `universal-slots/core` | `develop`   | `mergeCompositionProps` defaults                                                                                                     |

Vue 3.5.47 is `latest` on npm. 3.6 is a release candidate, so Vapor mode is not stable.

## 1. Vue's merge is not Core's merge

`mergeProps(...args)` folds its arguments left to right:

| Key kind      | `mergeProps` rule                                                               | Core rule                                                   |
| ------------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Ordinary prop | Later argument wins, including `undefined`                                      | Target wins, including `undefined`                          |
| `class`       | `normalizeClass([earlier, later])`: earlier tokens first                        | Source tokens first, target tokens last                     |
| `style`       | `normalizeStyle([earlier, later])`: later keys win                              | Shallow merge, target keys win                              |
| `on[A-Z]…`    | Concatenated into an array, earlier first. An identical function is added once. | Target first, then source. An identical function runs once. |

No argument order gives Core's result. `mergeProps(target, source)`, which is what `cloneVNode(target, source)` does, makes the source win ordinary props and style keys. `mergeProps(source, target)` gets precedence, class and style right but runs source listeners first.

**Consequence:** the adapter must merge with `mergeCompositionProps` and Vue-specific policies (section 4), not with `mergeProps`.

## 2. Cloning without merging twice

`cloneVNode(vnode, extraProps, mergeRef)` always runs `mergeProps(vnode.props, extraProps)`. Passing Core's merged result as `extraProps` would merge the target's props a second time: class tokens would repeat, and the target's listener would be concatenated with a merged listener that already calls it, so it would run twice.

Reka UI avoids this by cloning a copy of the target with empty props: `cloneVNode({ ...child, props: {} }, merged)`. The merge then runs against nothing and passes `merged` through. Because `extraProps` is present, `cloneVNode` also sets the full-props patch flag, so later renders diff every prop rather than trusting the compiler's hints. The clone keeps the target's `type`, `key`, `ref`, directives, transition and scope id.

**Consequence:** the same technique works with Core's merge and uses only public API. Whether the clone keeps the target component's instance across re-renders is experiment 1.

## 3. The `Slot` component must not inherit attributes

When a component renders a single element or component root, `renderComponentRoot` applies its leftover attributes with `cloneVNode(root, fallthroughAttrs)`. That is Vue's merge, with the parent's attributes winning. A `Slot` whose contributions arrive as attributes would have them merged twice: once by the adapter, then again by Vue with the source winning.

Reka UI's `Slot` sets `inheritAttrs: false` for this reason.

**Consequence:** the adapter's `Slot` must set `inheritAttrs: false` and read its contributions from `attrs` itself.

## 4. Core's defaults reject or drop Vue's value forms

| Value                                     | Core default                                                                                                                            | Needed policy                                                                                                       |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `class` as an array or object             | `normalizeClass` keeps strings only, so the value is dropped                                                                            | Normalize each side with Vue's `normalizeClass`, then concatenate source-first                                      |
| `style` as a string or array              | Throws `TypeError` (style must be an object or nullish)                                                                                 | Normalize each side to an object (`normalizeStyle([value])` parses strings), then shallow merge with target winning |
| A listener given as an array of functions | `mergeEvent` runs only when both sides are functions, so an array is an ordinary value and the target's array wins, dropping the source | Concatenate arrays target-first, de-duplicating by identity, before or instead of Core's event merge                |

`normalizeClass` and `normalizeStyle` are public `vue` exports. The Preact adapter already supplies framework-specific class and style policies, so this follows an existing pattern.

The listener case is a contract question as well as an adapter one: Core's `mergeEvent` is typed for two functions. Either the adapter normalizes arrays itself, or Core accepts handler arrays.

## 5. Listeners

- **Classification.** A key is a listener if `isOn` matches: `on` followed by a character that is not a lowercase ASCII letter. That includes `onUpdate:modelValue` and `on:custom`. Arbitrary function-valued props are not listeners.
- **Modifier suffixes are separate keys.** `onClickOnce`, `onClickCapture` and `onClickPassive` are distinct props. On an element, `runtime-dom` registers one native listener per key, so `onClick` from one side and `onClickOnce` from the other are two listeners, ordered by registration rather than merged. On a component, `emit` calls `onClick` and then `onClickOnce`.
- **Arrays honour `stopImmediatePropagation`.** For a listener array, `runtime-dom`'s invoker stops calling later functions when one calls `stopImmediatePropagation()`. With an array merged target-first, a target handler can stop the source, which matches the DOM adapter's declared behavior. Core's chained function would not stop.
- **`skip-source-on-default-prevented`.** Core checks its first argument for `defaultPrevented`. Component emits often pass no `Event`, so for those the source always runs. This is consistent with Core, but should be stated in the adapter profile.
- **Component targets.** A listener declared in `emits` goes to `emit` and is not forwarded. Undeclared listeners fall through to the root element. Either way the merged value arrives as one prop, so ordering holds at the component boundary. What the component then does is its own responsibility, as with React forwarding.

## 6. Precedence and explicit `undefined`

The merged props keep a target's explicit `undefined`. What happens next depends on the target:

- **Element target:** `undefined` removes the attribute or property, which matches the contract.
- **Component target with a declared prop that has a `default`:** `resolvePropValue` replaces `undefined` with the default. The target's explicit `undefined` therefore reads as "absent" inside that component.

**Consequence:** declare "explicit `undefined` on a component prop with a default" as conditionally supported: preserved in the merged props, but resolved to the default by Vue.

## 7. Refs

- `ref` is not a prop. A `ref` placed on `<Slot>` refers to the `Slot` component's instance. With a single root, that instance's `$el` is the target element.
- The target's own ref is kept by the clone (`vnode.ref`), with its owner unchanged.
- To attach a second ref to the target, `cloneVNode` accepts `extraProps.ref` with `mergeRef: true`. But `normalizeRef` binds a string ref to the instance rendering at that moment, which is the `Slot`, not the composing component. Ref objects and function refs are unaffected.

**Consequence:** declare string-ref forwarding from the composing component as unsupported. Ref objects, function refs and `useTemplateRef` are expected to work. Experiment 6 verifies this.

## 8. Slot shapes

- A default slot returns an array of VNodes. Fragments (`v-for`, `<template>`) must be unwrapped. Reka UI flattens them.
- A false `v-if` renders a `Comment` VNode. Development builds also keep template comments as `Comment` VNodes; production builds drop them. **Validation must skip `Comment` VNodes, or the same template is valid in production and invalid in development.** Vue's own single-root check, `filterSingleRoot`, skips comments except a `v-if` placeholder.
- Reka UI composes onto the first non-comment child and leaves any siblings in place. The contract requires exactly one target. The adapter should reject or report siblings rather than follow Reka UI here.

## 9. The directive candidate

A `v-compose` directive calling `composeElement` from `lib/dom` reuses a tested ownership model, as the Lit research directive does. Against the [decision criteria](./vue-composition-feasibility.md#decision-criteria) it falls short as the primary mechanism:

- **Component targets.** On a component, Vue moves the directive to the root element, and warns if the root is not one element. The directive cannot contribute component props or `emits` listeners, only DOM attributes, properties and native listeners on the root.
- **Server rendering.** Directives run only in the browser. `getSSRProps` can add attributes to the server markup, but on hydration `composeElement` would see them as the element's own host state, so `dispose()` would not remove them. Server and browser behavior would differ.
- **Timing.** Composition is applied in `mounted`, after render, rather than during it.

It may still suit element-only use, or a Vue host that already treats the DOM as authoritative. Do not pick it merely because the primitive exists, as the plan says.

## 10. Vapor mode

3.6 is a release candidate. In Vapor components, fallthrough attributes are written to the DOM element directly (`applyFallthroughProps` calls `patchDynamicProps`), with no VNodes involved. VDOM components run inside a Vapor app through `vaporInteropPlugin`.

A VNode-based `Slot` cannot compose a Vapor component's output, because there is no VNode to clone. Whether slot content written in a Vapor parent reaches a VDOM `Slot` as cloneable VNodes was not established from the source.

**Consequence:** declare Vapor unsupported until 3.6 is stable, then run experiment 10.

## Contract gaps and declarations

For the contract (framework-neutral):

1. **Handler arrays.** Core's `mergeEvent` handles two functions. Vue listeners may be arrays. Decide whether Core accepts handler arrays or adapters normalize them.

To declare in a Vue adapter profile, if one is built:

| Capability                                  | Proposed declaration                                                                             |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Explicit `undefined` on a component prop    | Conditionally supported: preserved, but Vue applies the prop's `default`                         |
| String ref from the composing component     | Unsupported: bound to the `Slot` instance. Use a ref object, a function ref or `useTemplateRef`. |
| `onX` and `onXOnce` from different sides    | Two listeners, in registration order, not one merged chain                                       |
| `skip-source-on-default-prevented` on emits | Applies only when the first emitted argument has `defaultPrevented`                              |
| Vapor components                            | Unsupported until Vue 3.6 is stable                                                              |
| Siblings beside the target                  | Rejected, unlike Reka UI                                                                         |

## Questions for the experiments

These need a running renderer, and map to the plan's experiments:

- Does the empty-props clone keep a component target's instance and state across re-renders? (1)
- Does Core's merged output, passed through the empty-props clone, render the same in development and production builds? (1, 3, 5)
- Do ref objects, function refs and `useTemplateRef` on the target and from the composer both stay set when the target is swapped? (6)
- Do nested `Slot`s, each with `inheritAttrs: false`, compose with the inner layer as the outer layer's target? (7)
- Does server-rendered markup hydrate without mismatch warnings? (9)

## Next step

The [motivating requirement](./vue-composition-feasibility.md#motivating-requirement) is now recorded: Praxis Kit's Vue `asChild` and `compose.with`. The next step is the plan's experiments, in a private `research/vue` workspace.
