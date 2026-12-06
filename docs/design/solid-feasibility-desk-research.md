# Solid Composition: Desk Research

Status: desk research for [Solid Composition Feasibility](./solid-composition-feasibility.md). The experiments have since been run: see [Solid Composition: Feasibility Results](./solid-feasibility-results.md).

This document covers the plan's [mechanism candidates](./solid-composition-feasibility.md#mechanism-candidates), the version range and the handler-array question. Every claim about Solid below was read from its published packages, not inferred from documentation. Claims that need a compiler and a browser are listed under [Questions for the experiments](#questions-for-the-experiments) and are not settled here.

**Finding: prop composition is feasible on paper. DOM composition is not suitable as the primary mechanism, because Solid's delegated events run the target's handler after any listener added to the element, and the server renders no element to compose.** Neither result is a recommendation to implement. That needs the browser experiments.

## Sources

| Source                       | Version        | Read for                                                                                         |
| ---------------------------- | -------------- | ------------------------------------------------------------------------------------------------ |
| `solid-js`                   | 2.0.4          | `CHEATSHEET.md` (the 1.x → 2.0 changes), `merge`, `omit`                                         |
| `@solidjs/signals`           | 2.0.4          | `merge`, `mergeLookup`, `runRefCallback`                                                         |
| `@solidjs/web`               | 2.0.4          | `spread`, `assign`, `assignProp`, `addEvent`, `eventHandler`, `className`, `style`, `ssrElement` |
| `solid-js` (incl. `/web`)    | 1.9.20         | `mergeProps`, `assignProp`, `addEventListener`, `classList`                                      |
| `@solidjs/vite-plugin`       | 3.0.1          | Peer ranges of the Solid 2 compiler                                                              |
| `@ark-ui/solid`, `@zag-js/*` | 5.40.1, 1.49.0 | `asChild` and `mergeProps`, as prior art for prop composition                                    |
| `@kobalte/core`              | 2.1.0          | `Polymorphic`, as prior art on Solid 2                                                           |
| Praxis Kit `adapters/solid`  | `9a96d56`      | The motivating requirement (see the plan)                                                        |

`solid-js` 2.0.4 is `latest` on npm (2.0.0 shipped on 2026-11-18). 1.9.20 is `v1-latest` and still maintained.

## 1. There is nothing to clone

Solid's JSX compiles to DOM creation, and a component runs once. A child is a DOM node by the time a parent could see it, and there is no description of its props to rewrite, so the React and Vue mechanism (clone the child with merged props) has no equivalent.

Props reach an element through `spread(node, props)` in `@solidjs/web`. It runs one effect per element: the effect reads every key of `props`, and `assign` then writes only the keys whose value changed (`value === prev` returns early). The element is never replaced. A plain object whose keys are getters is read through those getters, so a composed props object stays reactive per key without Solid's own `merge`.

**Consequence:** composition has two possible places: in the props object, before the child's spread (candidate 1), or on the element, after it exists (candidate 2).

## 2. Solid's merge is not Core's merge

| Key kind      | `merge` (2.0)                                               | `mergeProps` (1.9)                                               | Core rule                                                   |
| ------------- | ----------------------------------------------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------- |
| Ordinary prop | Later source that has the key (`in`) wins, even `undefined` | Later source wins, but `undefined` falls through to earlier ones | Target wins, including `undefined`                          |
| `class`       | Replaced, like any prop                                     | Replaced                                                         | Source tokens first, target tokens last                     |
| `style`       | Replaced                                                    | Replaced                                                         | Shallow merge, target keys win                              |
| Handlers      | Replaced                                                    | Replaced                                                         | Target first, then source. An identical function runs once. |
| `ref`         | Replaced                                                    | Replaced                                                         | Both kept (adapter-owned)                                   |

`merge(source, target)` gets precedence right on 2.0, explicit `undefined` included, and on 1.9 except for `undefined`. Neither composes `class`, `style`, handlers or refs. This is the gap in Praxis Kit's `asChild`: the consumer's spread is a `merge` in effect, so one side replaces the other for those keys.

**Consequence:** the adapter must merge with `mergeCompositionProps` and Solid-specific policies, not with `merge` or `mergeProps`.

## 3. Handlers

### Which keys are handlers

- **2.0:** `on` followed by an uppercase letter (`assignProp` checks the third character's code, 65–90). `onclick` is an attribute. The `on:` and `oncapture:` namespaces are compile errors on native elements; native listener options go through a ref callback.
- **1.9:** any key starting with `on` is a handler, lowercase included. `on:` and `oncapture:` attach native listeners directly.

### What a handler value is

Both versions accept a function, or a two-element array `[handler, data]` called as `handler(data, event)`. A non-delegated handler may also be a listener object with `handleEvent`. **An array is never a list of handlers**: `addEvent` (2.0) and `addEventListener` (1.9) read `handler[0]` and `handler[1]` and ignore the rest.

So a composed handler must be a single function or listener. Under `chain`, a bound pair is normalized to `(event) => handler(data, event)` first; de-duplication by identity then compares the pair's `handler` and `data`, not the array, which is rebuilt on every render.

### Delegation

Most UI events (`click`, `input`, `keydown`, pointer and mouse events, `focusin`/`focusout`) are delegated. The handler is stored on the element (`node[key]`, one per event type), and a single listener walks from the event's target up to the root, calling each stored handler; `cancelBubble` (set by `stopPropagation`) ends the walk. In 2.0 the root is the render container; in 1.9 it is the `document`.

Two consequences for DOM composition (candidate 2), which attaches its listeners with `addEventListener` on the element:

- The source listener runs when the event reaches the element. The target's delegated handler runs later, when the event reaches the root. Target-first order cannot hold for delegated events.
- A target handler's `stopPropagation` or `stopImmediatePropagation` cannot stop a source listener that has already run.

Prop composition (candidate 1) does not have this problem: the merged handler is one function, stored and delegated like any other.

### Stability

`assign` re-binds a handler whenever its value changes identity. A composed props object that builds a new handler on every read would detach and re-attach it on every run of the spread's effect. The composed handler must be memoized on the two sides' values.

### The handler-array question

The question deferred from Vue was whether Core's `mergeEvent` should accept handler arrays. In Vue an array is a list of handlers. In Solid it is a handler bound to data. A Core rule for arrays would therefore be wrong for one of the two frameworks, or would need an adapter-supplied interpretation, which is what the adapters already do.

**Preliminary finding:** handler arrays stay adapter-owned, and Core keeps merging only functions. The results document should confirm this once the experiments have exercised bound pairs.

## 4. Class

- **2.0:** `class` accepts a string, an object (toggle by truthiness) or a nested array. `classList` is gone. `classListToObject` flattens an array left to right with `Object.assign`, so for one class name a later entry wins, and the attribute's token order follows first appearance. `class={[source, target]}` therefore gives Core's order natively, with the target winning a conflicting toggle.
- **1.9:** `class` is a string; `classList` is a separate object prop. Composing `class` with `classList` across the two sides needs an adapter rule.

The server renders `class` arrays and objects with the same `classListToObject`, so markup matches.

## 5. Style

Both versions accept a string, applied as `cssText`, or an object applied with `style.setProperty(key, value)`. `setProperty` takes CSS property names, so object keys must be kebab-case: a camelCase key is silently ignored. A string replaces every inline style.

**Consequence:** the adapter normalizes each side to an object (parsing strings), hyphenates camelCase keys (keeping `--` custom properties) so the two spellings are one property, as the Vue adapter does, then merges with the target winning.

## 6. Refs

- **2.0:** a ref is a callback, or an array of callbacks: `applyRef` flattens the array and calls every entry. Directives became ref factories (`ref={tooltip(opts)}`), so a ref array is also how directives compose. A ref is called once, untracked, with the element before it is attached; it is not called with `null` on removal, and a returned function is ignored. Cleanup belongs to the owner.
- **1.9:** a ref is one function; `spread` calls it once with the element. A variable ref (`let el; ref={el}`) is compiled into an assignment on an element, and into a `ref(r$)` method on a component's props, so a ref always reaches the target as a function.

**Consequence:** on 2.0, `ref={[targetRef, sourceRef]}` composes refs natively, directives included. On 1.9 the adapter wraps both in one function.

## 7. Server rendering

`ssrElement` renders the props it is given into a string, using the same class and style rules as the client, and skips handlers and refs. A composed props object therefore produces the same markup on the server as in the browser. DOM composition has no element on the server to act on, so its contributions would be missing from the server markup and would appear only after hydration.

## 8. Versions and toolchain

Solid 2.0 is a breaking release for everything this adapter touches: the package (`solid-js/web` became `@solidjs/web`, the JSX import source became `@solidjs/web`), `merge` and `omit` replaced `mergeProps` and `splitProps` with different `undefined` handling, handler keys, the `class` forms, refs and directives.

The compilers differ too:

| Solid | Compiler                                                      | Vite         |
| ----- | ------------------------------------------------------------- | ------------ |
| 2.0   | `@solidjs/vite-plugin` 3.0.1 with `@solidjs/babel-plugin` 2.0 | `^8 \|\| ^9` |
| 1.9   | `vite-plugin-solid` 2.11 with `babel-preset-solid` 1.9        | `^3` to `^9` |

The old package names still publish 1.x as `latest`; their Solid 2 versions are stale pre-releases under `next`. This repository uses Vite 7.3.7, which only the 1.9 compiler accepts. Vitest 5.1 accepts Vite 8, so a `research/solid` workspace can use Vite 8 locally for both versions without moving the rest of the repository.

Prop composition may need little or nothing from Solid at runtime: a plain object of getters is enough for `spread`. If so, one implementation could serve both versions, with version-specific key rules (lowercase `on`, `classList`, namespaces and ref arrays on 1.9). That is a hypothesis for the experiments, not a finding.

## 9. Prior art

- **Ark UI** (`@ark-ui/solid` 5.40.1, Solid 1.x only: it imports `solid-js/web`) implements `asChild` as prop composition. `asChild` is a function that receives `props(userProps)`, which returns `mergeProps(wrapperProps, userProps)` from `@zag-js/solid`. That merge lets the child's ordinary props win (but skips `undefined`), concatenates `class` source-first, merges `style` with the child winning (two strings are joined with `;`), and calls the child's handler first, then the wrapper's, when both are functions. It removes the wrapper's `ref` rather than composing it. This is close to Core's policy, which supports prop composition as a usable API shape.
- **Kobalte** (`@kobalte/core` 2.1.0, Solid 2) offers `as` through `Polymorphic`, a thin `Dynamic`: the element type changes, and no props are merged.

## Questions for the experiments

1. Does a plain object of getters spread onto an element update one attribute when one contribution changes, without re-running the child's function or replacing the element, under the 2.0 compiler? Under 1.9?
2. Do composed handlers keep their identity across reruns of the spread (no detach and re-attach)?
3. With prop composition: target-first order, `stopImmediatePropagation`, `preventDefault` under `skip-source-on-default-prevented`, bound pairs and an identical function, for delegated and non-delegated events.
4. With DOM composition: confirm that a delegated target handler runs after a source listener on the element, as section 3 predicts.
5. Class: `[source, target]` arrays with strings, objects and conflicting toggles; on 1.9, `class` against `classList`.
6. Style: string and object forms on both sides, and camelCase against kebab-case keys.
7. Refs: target and source refs both called, for function refs, compiled variable refs and 2.0 directive factories.
8. Component targets that spread their props onto their root, and ones that do not.
9. Server markup and hydration for composed props.
10. Whether one implementation serves both 1.9 and 2.0, or the version-specific rules justify supporting only 2.0.
