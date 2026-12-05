# Vue Slot Semantics

**Status:** Experimental adapter profile for Vue 3.5.

The Vue adapter implements single-target polymorphic composition on Vue's VNodes. It merges with Core's policies, not Vue's own `mergeProps`, so it follows the same precedence as the React and Preact adapters. The evidence for each behavior is in [Vue Composition: Feasibility Results](./vue-feasibility-results.md).

## Scope

The adapter has two entry points:

- **`composeVNode(target, source, options?)`** composes `source` onto one element or component VNode the caller already holds, and returns the clone. It suits a component library that finds its own target, for example among siblings.
- **`Slot`** is a component that finds the single element or component in its default slot and composes its own attributes and listeners onto it.

```ts
import { Slot, composeVNode } from "universal-slots/vue";

// In a render function:
h(Slot, { class: "btn", onClick: track }, () => h(RouterLink, { to: "/" }));

composeVNode(
  childVNode,
  { class: "btn", ref: onElement },
  {
    eventPolicy: "skip-source-on-default-prevented",
  },
);
```

Neither implements a higher-level `asChild` API or rebuilds sibling content. Vue's `<slot>` and named or scoped slots are content projection and are unaffected.

The target keeps its type, `key`, `ref`, directives and transition, so Vue patches the same element or component instance: composition does not remount it.

## Target validation

`Slot` reads its default slot and:

- flattens fragments (from `v-for` or `<template>`);
- skips comments, including the placeholder a false `v-if` leaves and the template comments development builds keep;
- skips nullish, boolean and whitespace-only text children.

If nothing is left, `Slot` renders nothing. This is not an error, because a slot whose only child is a false `v-if` is ordinary. If more than one item is left, or the one item is text or another non-target, rendering throws `Error("UniversalSlots Vue Slot expects exactly one element or component child.")`, which Vue routes to `app.config.errorHandler`.

`composeVNode` throws `TypeError` unless its target is an element or component VNode.

## Prop composition

- Source props are the contributions: `Slot`'s attributes, or `composeVNode`'s `source`. Target props are the props on the target VNode.
- Ordinary target props win, including an explicitly present `undefined`.
- `class` accepts every Vue form (string, array, object) on either side. Both are normalized with Vue's `normalizeClass` and concatenated source-first.
- `style` accepts every Vue form (string, array, object) on either side. Each is normalized to one object, with camelCase and kebab-case keys treated as the same property, then shallow-merged with target values winning.
- Listener keys are those Vue treats as listeners: `on` followed by anything but a lowercase letter (`onClick`, `onUpdate:modelValue`, `onClickOnce`). They merge into one array, target first, then source. An identical function on both sides runs once. Arrays on either side are merged the same way.
- Function-valued props that are not listener keys are ordinary props.
- `ref`, `ref_key` and `ref_for` are never merged as props, and a source `key` is ignored: the target's identity comes from the target.

`Slot` sets `inheritAttrs: false`. Without it, Vue's attribute fallthrough would merge the same attributes onto the target a second time with Vue's own rules, where the source wins.

### Event policies

- `chain` (default): target listeners, then source listeners. Because they form one array, a target listener calling `stopImmediatePropagation()` stops the source listeners; `preventDefault()` does not.
- `skip-source-on-default-prevented`: source listeners are skipped when their first argument has `defaultPrevented` set.

### Custom policies

`Slot`'s `composition` prop and `composeVNode`'s third argument accept `eventPolicy`, `mergeEvent`, `mergeClass` and `mergeStyle`, as in the React and Preact adapters. `composition` is consumed by `Slot` and never reaches the target.

- `mergeClass` and `mergeStyle` receive the raw values in any Vue form.
- `mergeEvent` receives each side as one function. When a side is a listener array, that function calls the array's entries in order.

## Refs

- The target's own ref, of any kind (ref object, function ref, string ref or `useTemplateRef`), is kept and stays owned by the component that wrote it.
- A `ref` in `composeVNode`'s `source` is set on the same element or component alongside it. Both are cleared when the target unmounts and both move when the target is replaced.
- On a component target, a ref resolves to the component's public instance, as it does in Vue without composition.
- A `ref` on `<Slot>` refers to the `Slot` instance, whose `$el` is the target element. Vue never passes `ref` to a component as an attribute, so `Slot` cannot forward one; use `composeVNode` to set a ref on the target.

## Server rendering

Composition happens during render, so server and client produce the same markup and hydrate without mismatches. Listeners attach on hydration.

## Capability declarations

| Capability                                  | Declaration                                                                                                       |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Explicit `undefined` on a component prop    | Conditionally supported: preserved in the merged props, but Vue substitutes the prop's `default` when it has one. |
| Ref through `Slot`                          | Unsupported: a ref on `<Slot>` is the `Slot` instance (its `$el` is the target). Use `composeVNode` with a `ref`. |
| Source string ref through `composeVNode`    | Bound to the component whose render calls `composeVNode`.                                                         |
| Ref cleanup functions                       | Not applicable: Vue calls a function ref with `null` on detach and ignores a returned function.                   |
| `onX` and `onXOnce` from different sides    | Two separate listeners in registration order, not one chain.                                                      |
| `skip-source-on-default-prevented` on emits | Applies only when the first emitted argument has `defaultPrevented`.                                              |
| Empty slot                                  | Renders nothing, rather than throwing.                                                                            |
| Fragment with one element                   | Unwrapped and composed, rather than rejected.                                                                     |
| Vapor mode components                       | Unsupported and untested until Vue 3.6 is stable.                                                                 |

## Compatibility

Vue `^3.5.0` is an optional peer dependency. Vue 2 is not supported.

Vue's DOM renderer skips a listener for an event stamped no later than the moment the listener was attached, to ignore listeners added during dispatch. A click dispatched in the same millisecond as mounting can therefore reach only the first of several listener keys. This is Vue's behavior with or without composition; tests that click immediately after mounting should wait one timer turn.

## Conformance

The adapter's browser tests run in Chromium, Firefox and WebKit:

- `implementations/vue/src/conformance.browser.test.ts`: the shared conformance cases restated for Vue with the same IDs. Declared differences have their own `declared:` cases.
- `implementations/vue/src/*.browser.test.ts`: identity, slot shapes, precedence, listeners, class and style, refs, nesting, custom policies, compiled templates (hoisted and stringified static content, `v-if` placeholders, template listeners), and server rendering with hydration.
