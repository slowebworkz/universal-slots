# Svelte Composition: Desk Research

Status: desk research for [Svelte Composition Feasibility](./svelte-composition-feasibility.md). The experiments have since been run: see [Svelte Composition: Feasibility Results](./svelte-feasibility-results.md).

This document covers the plan's [mechanism candidates](./svelte-composition-feasibility.md#mechanism-candidates), the minimum version and the handler-name question. Every claim about Svelte below was read from its published packages, not inferred from documentation. Claims that need a compiler and a browser are listed under [Questions for the experiments](#questions-for-the-experiments) and are not settled here.

**Finding: prop composition is feasible on paper, and element access composes through attachment keys without a ref policy. Attachment composition over `lib/dom` is not suitable as the primary mechanism: Svelte's delegated events run the target's handler after any listener added to the element, Svelte rewrites the whole `class` attribute when its value changes, and the server renders no element to compose.** Neither result is a recommendation to implement. That needs the browser experiments.

## Sources

| Source                         | Version             | Read for                                                                                                                                                                                     |
| ------------------------------ | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `svelte`                       | 5.60.2              | `set_attributes`, `attribute_effect`, `set_class`, `set_style`, `to_class`, `to_style`, events, `attach`, `spread_props`, compiler `SnippetBlock` and component spreads, server `attributes` |
| `svelte`                       | 5.29.0 to 5.36.0    | When attachments in spreads became identity-checked (bisected; see section 8)                                                                                                                |
| `@sveltejs/vite-plugin-svelte` | 5.1.1, 6.2.4, 7.3.3 | Peer ranges of the compiler                                                                                                                                                                  |
| `bits-ui`, `svelte-toolbelt`   | 2.24.0, 0.13.0      | The `child` snippet, `mergeProps` and `attachRef`, as prior art                                                                                                                              |
| Praxis Kit `dist/svelte`       | 1.4.0               | The motivating requirement (see the plan)                                                                                                                                                    |
| UniversalSlots `lib/core`      | `develop`           | Which keys `mergeCompositionProps` copies                                                                                                                                                    |

`svelte` 5.60.2 is `latest` on npm. Svelte 5.0.0 shipped on 2024-10-19.

## 1. There is nothing to clone or inspect

A Svelte component's markup compiles to code that creates DOM nodes. A child passed to a component is a snippet: a function the parent can call with arguments, but whose output it cannot see before rendering. As in Solid, the React and Vue mechanism (clone the child with merged props) has no equivalent.

Props reach an element through a spread. The compiler emits one `attribute_effect` per element. Its function rebuilds the whole spread object whenever anything it read changes, and `set_attributes` then compares each key with the previous value by identity and writes only the keys that changed. The element is never replaced.

Snippet parameters compile to thunks (`SnippetBlock`: each parameter is read with a call), so a parameter stays reactive, and each read evaluates the caller's expression again. Praxis Kit's `{@render children(buildSlotProps(...))}` therefore builds a new props object on every read.

A spread on a component compiles to `spread_props`, a proxy that looks each key up in the spread sources, last first. A spread expression that reads state is memoized by the compiler (`memoizer.add`) and read through `$.get`, so a call in a component spread should run once per change, not once per key read. This is a reading of the compiler, to confirm in the experiments.

**Consequence:** composition has two possible places: in the object the target spreads (candidate 1), or on the element once it exists (candidates 2 and 3).

## 2. A spread is not Core's merge

A spread written as `{...slot} {...own}` gives the later source every key it has, with no composition:

| Key kind      | Element spread (`set_attributes`)                                          | Core rule                                                   |
| ------------- | -------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Ordinary prop | The later source wins. `undefined` removes the attribute.                  | Target wins, including `undefined`                          |
| `class`       | Replaced                                                                   | Source tokens first, target tokens last                     |
| `style`       | Replaced                                                                   | Shallow merge, target keys win                              |
| Handlers      | Replaced                                                                   | Target first, then source. An identical function runs once. |
| Attachments   | Kept from both sides: each attachment key is a distinct symbol (section 6) | Both kept (adapter-owned)                                   |

This is the gap in Praxis Kit's `asChild` and in Bits UI's `child` snippet alike: the consumer's spread decides.

**Consequence:** the adapter must merge with `mergeCompositionProps` and Svelte-specific policies.

## 3. Handlers

### Which keys are handlers

On an element, any key whose first two characters are exactly `on` is a handler; the rest of the key is the event name, unchanged (`set_attributes`). Event names are case-sensitive in the DOM, so:

- `onclick` listens for `click`.
- `onClick` listens for an event named `Click`. No native event has that name, so the handler is dead. This confirms the plan's reading of Praxis Kit's `asChild` path, which passes camelCase names through.
- Any other casing of the prefix (`ONclick`, `Onclick`) is dropped.
- A capture handler is written `onclickcapture`.

A function-valued key that is not a handler is not rendered as an attribute. On the server, every key that starts with `on` in any casing is omitted, as are functions.

On a component, a key is just a prop. `onValueChange` is an ordinary callback until the component spreads it onto an element, where it becomes a dead listener for `ValueChange`.

### What a handler value is

A function. A delegated handler is called as `handler.call(element, event)`, and a non-delegated one through a wrapper that calls the current function. Runes mode has no array or object handler form, so there is nothing for the adapter to normalize before Core's merge.

### Delegation

Svelte delegates `click`, `input`, `change`, `beforeinput`, `dblclick`, `contextmenu`, `focusin`/`focusout`, `keydown`/`keyup`, and the mouse, pointer and touch events in its `DELEGATED_EVENTS` list. The handler is stored on the element, and one listener on the mount target (and the document) walks the event's path, calling each stored handler; `cancelBubble` ends the walk. Other events, and capture handlers, are attached to the element directly.

Two consequences for attachment composition (candidate 2), which attaches listeners to the element with `addEventListener`:

- The source listener runs when the event reaches the element. The target's delegated handler runs later, when the event reaches the root. Target-first order cannot hold for delegated events.
- A target handler's `stopPropagation` or `stopImmediatePropagation` cannot stop a source listener that has already run.

Prop composition (candidate 1) does not have this problem: the merged handler is one function, stored and delegated like any other.

### Stability

Unlike Solid, a handler that changes identity costs little. A delegated handler is replaced in place. A non-delegated one keeps its listener: the wrapper reads the current function (`current[key].apply(...)`), and `set_attributes` deliberately skips re-binding to avoid swallowing events. A composed handler need not be memoized for correctness.

### Handler names

The plan asks whether the adapter should normalize camelCase names. The adapter cannot tell whether the spread reaches an element, where `onClick` is dead, or a component, where it may be a real callback. Lowercasing would break component callbacks; leaving them alone keeps dead listeners on elements.

**Preliminary finding:** treat keys matching `on` followed by a lowercase letter as handlers, leave camelCase keys as ordinary props (target wins), and declare that limitation. A consumer library that wants Praxis Kit's host-element normalization applies it before composing. The results document should confirm this against experiment 4.

## 4. Class

`class` accepts a string, or an object or array passed through `clsx` (5.16 and later). The `class:` directive is applied after the spread's value by `to_class`: a true directive appends its token, a false one removes it. So the target's `class:` directive wins over a composed `class`, in the browser and on the server.

When the `class` value changes, `set_class` writes the whole `className`. Tokens another owner added to the element, such as `lib/dom`, are removed at that point.

**Consequence:** the adapter flattens each side with a `clsx`-compatible rule and concatenates, source first, so the target wins a conflicting toggle, as the Solid 2 adapter does.

## 5. Style

The `style` attribute takes a string. An object is rendered as `String(value)`, `"[object Object]"`, so an object style reaching an element is lost. This confirms the plan's reading of Praxis Kit's `asChild` path. The `style:` directive is merged over the spread's string, with directive properties winning (`to_style` removes them from the string).

**Consequence:** the adapter normalizes each side to an object (parsing strings, hyphenating camelCase keys and keeping `--` custom properties), merges with the target winning, and serializes the result to a string, as `svelte-toolbelt`'s `mergeProps` does.

## 6. Element access

- **`bind:this`** binds a variable in the component that writes it. It cannot be passed through props, and on a component it gives the component's exports, not an element.
- **Attachments** (5.29 and later) are functions keyed by a symbol whose description is `@attach`, made with `createAttachmentKey()`. A spread carries them like any key, so they reach an element through any number of component spreads. On the element, each attachment runs in its own effect, can return a cleanup, and runs again with cleanup when its value changes identity (section 8). Attachments do not run on the server.

Because every attachment key is a distinct symbol, a composed object that keeps both sides' symbol keys runs both sides' attachments. Element access composes without a ref policy. A target with `bind:this` keeps it too: the binding is on the element, not in the spread.

Core does not keep target symbol keys today: `mergeCompositionProps` starts from `{ ...sourceProps }`, which copies the source's symbols, but walks the target with `Object.keys`. The adapter must copy the target's symbol keys itself, as the Solid adapter enumerates keys with `Reflect.ownKeys`. This is adapter work, not a contract gap.

**Consequence:** Praxis Kit's missing `onElement` on the `asChild` path becomes an attachment the wrapper adds to its contributions. Attachments must keep a stable identity across updates, or they re-run on every update.

## 7. Server rendering

The server's `attributes` uses the same `clsx`, `to_class` and `to_style` as the client, and omits functions, `on` keys and symbol keys. A composed props object therefore produces the same markup on the server as in the browser, minus handlers and attachments, which never render. Attachment composition (candidate 2) has no element on the server: its contributions would be missing from the server markup and would appear only after hydration.

## 8. Versions and toolchain

Before 5.33.5, `set_attributes` called `attach(element, () => next[symbol])` on every run of the spread's effect, so every update of any key tore down each attachment (running its cleanup) and ran it again. From 5.33.5 (2025-05-28), `attribute_effect` keeps one effect per attachment key and replaces it only when the value changes identity. Bisected: 5.33.4 has the old behavior, 5.33.5 the new.

| Svelte floor | Reason                                                                          |
| ------------ | ------------------------------------------------------------------------------- |
| 5.16         | `class` objects and arrays                                                      |
| 5.29         | Attachments and `createAttachmentKey`                                           |
| 5.33.5       | Attachments in spreads re-run when their own value changes, not on every update |

Bits UI 2.24 requires `^5.33.0`; Praxis Kit requires `>=5`.

The compilers:

| `@sveltejs/vite-plugin-svelte` | Svelte    | Vite             |
| ------------------------------ | --------- | ---------------- |
| 7.3.3                          | `^5.46.4` | `^8`             |
| 6.2.4                          | `^5.0.0`  | `^6.3.0 \|\| ^7` |

This repository uses Vite 7.3.7. A `research/svelte` workspace can test the latest Svelte with plugin 7 on Vite 8, as `research/solid` uses Vite 8, and the floor with plugin 6 on Vite 7.

Prop composition needs nothing from Svelte at runtime: the composed object is plain, and attachment keys are carried, not created. If the adapter must create one, `createAttachmentKey` is the public API; Svelte recognizes keys by the symbol's description, but the adapter should not rely on that.

**Preliminary recommendation:** a floor of 5.33.5, so that attachments carried through a composed spread behave the same on every supported version. To confirm with experiment 9.

## 9. Prior art

- **Bits UI** (`bits-ui` 2.24.0) offers a `child` snippet: `{@render child({ props: mergedProps })}`, which the consumer spreads onto their own element. `mergedProps` composes the component's own props with its state's props through `svelte-toolbelt`'s `mergeProps`, but the consumer's spread then decides against the child's own props, as in Praxis Kit. Element access is `attachRef`, an attachment in the props.
- **`svelte-toolbelt` `mergeProps`** lets the later object win ordinary props (skipping `undefined`), composes known DOM event handlers left to right and stops at `defaultPrevented`, chains any other pair of functions, merges `class` with `clsx`, merges `style` as objects and serializes it to a string, and keeps symbol keys from both sides. It is close to Core's policy except for precedence of `undefined`, handler order and chaining non-handler functions, which supports prop composition as a usable API shape.

## Questions for the experiments

1. Does a composed object spread onto an element update one attribute when one contribution changes, without re-rendering the snippet or replacing the element? How often is `composeProps` called for an element spread and for a component spread?
2. Do attachments from both sides run once each, and run again only when their own identity changes, on the latest version and on the floor?
3. With prop composition: target-first order, `stopImmediatePropagation`, `preventDefault` under `skip-source-on-default-prevented` and an identical function, for delegated, non-delegated and capture handlers.
4. Handler names: `onClick` on an element and on a component, `onClick` and `onclick` on opposite sides, and component callbacks that start with `on`.
5. With attachment composition: confirm that a delegated target handler runs after a source listener on the element, and that a change to the target's `class` removes the source's tokens.
6. Class: strings, objects and arrays on both sides, conflicting toggles, and a `class:` directive on the target.
7. Style: string and object forms on both sides, camelCase against kebab-case keys, and a `style:` directive on the target.
8. Component targets that spread their props onto their root, and ones that do not.
9. Server markup and hydration for composed props.
10. The floor: repeat 1, 2 and 6 on 5.33.5 with plugin 6 and Vite 7.
