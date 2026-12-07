# Solid Slot Semantics

**Status:** Experimental adapter profile for Solid 1.9 and 2.0.

The Solid adapter implements single-target polymorphic composition on Solid props. It merges with Core's policies, not Solid's `merge` or `mergeProps`, so it follows the same precedence as the React, Preact and Vue adapters. The evidence for each behavior is in [Solid Composition: Feasibility Results](./solid-feasibility-results.md).

## Scope

Solid compiles JSX to DOM nodes and runs a component once, so there is no description of a child to clone, and there is no `Slot` component. Instead, a wrapper hands its contributions to the child, usually through a render prop, and the child spreads the composition of those contributions with its own props:

```tsx
import { composeProps } from "universal-slots/solid";

<Button asChild>
  {(props) => {
    const own = composeProps(props, { href: "/home", class: "link" });
    return <a {...own}>Home</a>;
  }}
</Button>;
```

`composeProps(source, target, options?)` takes the wrapper's contributions (`source`) and the target's own props (`target`) and returns one props object. The target keeps rendering responsibility: it decides the element and its children, and it validates that there is exactly one. The adapter does not implement a higher-level `asChild` API.

A component target receives the composition only if it spreads its props onto its root element.

## Versions

One build serves Solid 1.9 and 2.0. The adapter imports nothing from Solid at runtime, and its types do not depend on Solid's JSX types. Its tests run against Solid 2 with `@solidjs/vite-plugin` and against Solid 1.9 with `vite-plugin-solid`.

## Reactivity

The result is a read-only proxy that reads both sides whenever a key is read, as Solid's `mergeProps` does. A spread reads it inside Solid's effect, so a change on either side updates that one attribute in place: the element is not replaced and the child's render function does not run again.

- The key set is live too: a key either side gains or loses after `composeProps` is called, for example through a conditional spread into a props proxy, appears or disappears in the result.
- Solid 1.9's `mergeProps` and `splitProps` read a source's keys live only when the source is a props proxy. The result identifies itself as one, so a spread with other attributes beside it, or a `splitProps` of the result, sees later keys too.
- A `composeProps(...)` call written inside the spread (`<a {...composeProps(props, { … })} />`) is re-evaluated whenever the spread re-runs, so handlers created inline are new each time. Compose once in the component body and spread the result, as above.
- A composed handler or ref is the same function for the same inputs, so Solid does not re-bind it when another prop changes.

## Prop composition

- Ordinary target props win, including an explicitly present `undefined`.
- `class` accepts every Solid form on either side: a string, an object of toggles, or a nested array. The two sides are flattened into one string, source tokens first, then target tokens; a target toggle set to `false` removes a source token. The result is a string because Solid applies array and object forms by adding and removing tokens, which reorders them after an update.
- `style` accepts a string or an object on either side. Each is normalized to one object with kebab-case keys, so camelCase and kebab-case spellings are one property, then shallow-merged with target values winning. Solid sets style keys with `style.setProperty`, which ignores camelCase names, so the result always uses kebab-case.
- Handler keys are `on` followed by a capital letter (`onClick`, `onValueChange`). A handler may be a function, a `[handler, data]` pair (called as `handler(data, event)`), or a listener object; each side is reduced to one function, then they run target first, then source. An identical function on both sides runs once. A Solid handler array is a bound pair, never a list of handlers.
- Function-valued props that are not handler keys are ordinary props.
- `ref`: both sides' refs are called with the element, target first, through one composed function. A ref may be a function or, on Solid 2, a nested array of functions (directive factories included). Each distinct ref is called once, however often it appears: the same ref on both sides, repeated in a ref array, or reached again through a ref composed earlier. When only one distinct ref remains, it is passed through as is.

### Event policies

- `chain` (default): the target's handler, then the source's. They form one function, so a target handler calling `stopImmediatePropagation()` does not stop the source handler; `preventDefault()` does not either.
- `skip-source-on-default-prevented`: the source handler is skipped when its first argument has `defaultPrevented` set.

### Custom policies

`composeProps`'s third argument accepts `eventPolicy`, `mergeEvent`, `mergeClass` and `mergeStyle`, as in the other adapters. Unknown keys are ignored.

- `mergeClass` and `mergeStyle` receive the raw values in any Solid form.
- `mergeEvent` receives each side as one function; a bound pair or listener object has already been reduced to one.

## Refs

- Solid calls a ref once per element, before the element is attached, and never with `null`. A function returned by a ref is ignored; cleanup belongs to the owner.
- When the target element is replaced (for example behind `<Show>`), the composed ref is called with the new element.
- Solid has no ref objects. A compiled variable ref (`let el; <a ref={el} />`) works when written on the element beside the spread, and both it and a composed ref run.

## Server rendering

Composition happens in the props, so the server renders the composed class, style and ordinary props, and the browser hydrates the same element without mismatch warnings. Handlers attach on hydration.

## Capability declarations

| Capability                                                             | Declaration                                                                                              |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Mechanism                                                              | Props, not elements: the target must spread the composed props. There is no `Slot` component.            |
| Component targets                                                      | Supported when the component spreads its props onto its root element.                                    |
| Child validation                                                       | The consumer's: it renders exactly one target.                                                           |
| Key set                                                                | Live: keys either side gains or loses later appear or disappear.                                         |
| Inline `composeProps` in a spread                                      | Re-evaluated on every spread run; compose once and spread the result.                                    |
| `stopImmediatePropagation` in a target handler                         | Does not stop the source handler (one composed function), as in the React adapter.                       |
| Class output                                                           | One string, source tokens first, whatever forms the two sides use.                                       |
| Ref objects and `null` refs                                            | Not applicable: Solid refs are functions, called once per element and never with `null`.                 |
| The same ref on both sides                                             | Called once (R-08).                                                                                      |
| Development build                                                      | Solid 2's development build re-binds non-delegated spread handlers on every spread run, composed or not. |
| Solid 1.9: lowercase `on…`, `classList`, `on:`/`attr:`/`prop:`/`bool:` | Merged as ordinary props: the target's value wins.                                                       |

## Compatibility

Solid `>=1.9.0 <3` is an optional peer dependency. Earlier Solid releases are not supported.

## Conformance

The adapter's browser tests run in Chromium, Firefox and WebKit:

- `implementations/solid/src/conformance.browser.test.tsx`: the shared conformance cases restated for Solid with the same IDs. Declared differences have their own `declared:` cases.
- `implementations/solid/src/*.browser.test.tsx`: identity, precedence, handlers, class and style, refs, nesting, custom policies, and server rendering with hydration, on Solid 2.
- `implementations/solid-v1-tests/src/*.browser.test.tsx`: the shared behavior and the 1.9 declarations, on Solid 1.9.
