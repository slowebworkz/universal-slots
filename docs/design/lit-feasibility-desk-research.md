# Lit Composition: Desk Research

Status: desk research for [Lit Composition Feasibility](./lit-composition-feasibility.md). The experiments have since been run: see [Lit Composition: Feasibility Results](./lit-feasibility-results.md).

This document covers the plan's [mechanism candidates](./lit-composition-feasibility.md#mechanism-candidates) and the minimum version. Every claim about Lit below was read from its published packages, not inferred from documentation. Claims that need a browser are listed under [Questions for the experiments](#questions-for-the-experiments) and are not settled here.

**Finding: Lit's bindings fit the contract's host-state rules without help. lit-html writes a binding only when its own value changes and never reads the DOM back, so a contribution survives until the target's binding changes, which the Web adapter already treats as a claim. Composition onto an element in a template (candidate 2) and onto a host's child (candidates 1 and 3) are feasible on paper, with two Lit-specific costs: on one element, the order of a directive and an `@event` binding in the template decides the order of their listeners, and Praxis Kit's light-DOM host renders a `<slot>` element beside its children, which `composeSlottedChild` would count as a second element. No candidate puts contributions in server-rendered markup: the server renderer skips element-position directives and does not run `connectedCallback` by default.** None of this is a recommendation to implement. That needs the browser experiments.

## Sources

| Source                             | Version      | Read for                                                                                                     |
| ---------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------ |
| `lit-html`                         | 3.3.3        | Attribute, property, boolean, event and element parts; template cloning and part order; `render`; `_$clear`  |
| `lit-html` directives              | 3.3.3        | `AsyncDirective` connection, `ref`, `classMap`, `styleMap`                                                   |
| `lit-element`                      | 4.2.2        | `createRenderRoot`, `renderBefore`, `update`, connection of the root part                                    |
| `@lit/reactive-element`            | 2.1.2        | The update cycle and reactive controller hooks                                                               |
| `@lit-labs/ssr`, `ssr-client`      | 4.1.0, 1.1.8 | What the server renders for each part kind; how hydration treats attribute and element parts                 |
| `lit-html`, `lit-element`, `lit`   | 3.0.0, 4.0.0 | Differences at the floor                                                                                     |
| `@lit/reactive-element`            | 2.0.0        | Differences at the floor                                                                                     |
| `@open-wc/lit-helpers`             | 0.7.0        | The `spread` directive, as prior art for candidate 4                                                         |
| Praxis Kit `dist/lit`              | 1.4.0        | The motivating requirement (see the plan)                                                                    |
| UniversalSlots `lib/dom`, Web code | `develop`    | How `composeElement` observes its target, and how `composeSlottedChild` resolves a light-DOM host's children |

`lit` 3.3.3 is `latest` on npm. Lit 3.0.0 shipped on 2023-10-10.

## 1. Lit writes only what changed

Each binding is a part that remembers the value it last committed (`_$committedValue`) and compares the next value against that, not against the DOM:

- **Attribute** (`title=${…}`): `setAttribute` when the value changes; `nothing` removes the attribute. `undefined` and `null` are written as an empty attribute (`value ?? ''`), not removed.
- **Boolean** (`?disabled=${…}`): `toggleAttribute` when the value changes.
- **Property** (`.value=${…}`): assigns the property when the value changes; `nothing` assigns `undefined`.
- **Static attributes** written in the template are cloned with the element and never written again.

A part's committed value starts as `nothing`, so a binding whose first value is `nothing` writes nothing at all.

This is the host-state model the Web adapter already implements ([Web Components Composition Semantics](./web-components-slot-semantics.md#precedence-host-state)):

- A static attribute, or a bound attribute committed before composition, is present, so the target wins.
- A binding that changes later writes a new value, which the adapter observes as the owner claiming it.
- A binding that switches to `nothing` removes its own value, and the contribution applies again.
- Re-rendering with the same value writes nothing, so there is no loop to fight.

Two consequences are new for Lit:

- **An explicit `undefined` from the target is an empty attribute**, because that is what lit-html writes. An empty attribute is present, so it wins over a contribution. Only `nothing` withdraws the target's value.
- **Precedence against a property binding** depends on the property: an own instance property counts as target state, an inherited IDL default does not ([Web Components Composition Semantics](./web-components-slot-semantics.md#capability-declarations)).

## 2. Binding order on one element

lit-html collects an element's parts in the order its attributes appear in the template (`getAttributeNames()`), and commits a template's parts in that order (`TemplateInstance._update`). An element-position directive (`${compose(…)}`) is one of those parts. So in `<a @click=${onClick} ${compose(layer)}>`, Lit adds the target's listener before the directive composes; in `<a ${compose(layer)} @click=${onClick}>`, the directive composes first.

On the first render, every part commits while the template is still a detached fragment: `_commitTemplateResult` clones the template, runs `_update`, and only then inserts the fragment. An element directive therefore first sees its element detached, with the parts before it in the template already committed and the parts after it not yet:

- Attributes bound after the directive are written after composition, and are treated as claims. The target still wins, by a different path.
- Listeners bound after the directive are added after the source's, so the source runs first (section 3).

`lib/dom` observes its target with a `MutationObserver`, which works on a detached element. The Web Components research ran its directive prototype through `render()`, so it composed on a detached element and passed. Whether the order rule holds needs the browser.

## 3. Events

An `@event` binding adds one listener, the part itself, and calls the part's current value from `handleEvent`, with `this` set to the render's `host`. Changing the handler does not touch the listener, so its position among the element's listeners is fixed from the first commit.

Lit removes and re-adds the listener only when the binding's options change (`capture`, `once`, `passive` on a listener object) or when the value goes to `nothing` and back. After a re-add, the target's listener runs after the source's: the Web adapter's declared "registration order" capability ([Web Components Composition Semantics](./web-components-slot-semantics.md#capability-declarations)).

So target-first holds for a template that binds `@event` before the directive, or for a host that composes after its child's template has rendered. It does not hold for a directive written before `@event`. An adapter could document the order rule, or could re-register its listeners after the element's other parts on first render. The second needs `lib/dom` support, which the plan rules out unless the experiments show the first is not enough.

## 4. Class and style

- **Bound `class=${…}` and `style=${…}`** write the whole attribute when the value changes. The Web adapter restores its own class tokens in a microtask, so source tokens come back after a target re-render. A source style property written into the same attribute is lost when the target rewrites `style`; whether the adapter counts that as a claim is for the experiments.
- **`classMap`** writes the whole `class` attribute on its first render, then adds and removes only the names it set, and leaves names listed statically in the attribute alone. After the first render it leaves source tokens alone. If the directive composes before `classMap`'s first render (section 2), that first write replaces the source tokens, and the adapter's restore must bring them back.
- **`styleMap`** writes the whole `style` attribute on its first render, then sets and removes only its own properties.
- **Shadow styles** reach a slotted target only through `::slotted()`. Praxis Kit's host has no shadow root, so its styles are document styles and reach the target directly.

## 5. Element access and lifecycle

- **`ref()`** is an `AsyncDirective`. A callback ref is called with the element, with `undefined` when the ref or element changes or the part disconnects, and with the element again on reconnect. A ref object's `value` follows the same rule.
- **Swapping a template** (`_$clear`) disconnects every directive in the old template before removing its nodes, so an `AsyncDirective` hears `disconnected()` first. A directive that disposes there restores the old element before it leaves.
- **Moving a `LitElement`** calls `disconnectedCallback` then `connectedCallback`. `LitElement` forwards both to its root part with `setConnected`, so directives in its template see `disconnected()` then `reconnected()` in the same task. A directive that disposes on disconnect and re-composes on reconnect works, at the cost of one restore and re-apply per move. Templates rendered with a bare `render()` outside a `LitElement` get no disconnection unless their caller calls `setConnected`.
- **Reactive controllers** are structural: `addController` calls `hostConnected` at once if the host is connected, then `hostConnected` and `hostDisconnected` with the host, `hostUpdate` before `render` and `hostUpdated` after it. A controller needs no runtime import from Lit.
- **Updates are asynchronous.** A property change schedules an update in a microtask. A controller that updates a composition in `hostUpdated` runs after the host rendered, in the same task. Whether anything paints in between needs the browser.

## 6. Hosts and their children

`LitElement.createRenderRoot` attaches a shadow root and sets `renderOptions.renderBefore` to the root's first child. `render` inserts the template before `renderBefore`, or at the end of the container when it is not set.

Praxis Kit's host overrides `createRenderRoot` with `return this` and does not call `super`, so `renderBefore` stays unset, and its `<slot></slot>` template is appended after the consumer's children. After the first render, the host's element children are the consumer's element and a `<slot>` that projects nothing. `composeSlottedChild` on a host without a shadow root takes all of the host's child nodes, so it would report two elements and compose nothing. Rendering into a shadow root, rendering nothing, or passing a target explicitly would avoid this; which one is Praxis Kit's choice. Experiment 0 must confirm the children.

`composeSlottedChild` observes a light-DOM host with a `MutationObserver` on its subtree, so a `<slot>` appended later is seen.

## 7. Server rendering

`@lit-labs/ssr` 4.1.0:

- **Element-position directives are not run.** The renderer emits nothing for an element part and "doesn't even bother running" its directive. Server-only templates reject element parts outright. Candidates 2 and 4 therefore put nothing in the server markup.
- **Attribute-position directives run `render()`**, not `update()`, so `classMap` and `styleMap` render on the server.
- **Event bindings** are never emitted. Property bindings are emitted only for properties that reflect to an attribute.
- **`LitElement` hosts**: the renderer calls `willUpdate` and `render`, skips the controller hook `hostUpdate`, and calls `connectedCallback` only when the caller opts in for that element. Candidates 1 and 3 run nothing on the server by default.

`@lit-labs/ssr-client` 1.1.8 hydrates attribute parts by priming their committed values without writing them (`noCommit`), and commits only event and property parts. It does not compare attribute values with the server markup, so it reports no mismatch. Element-position directives run their first `update` during hydration, so contributions appear then.

So no candidate server-renders contributions by itself. A consumer could bind composed values as ordinary attribute bindings (`class=${…}`, `title=${…}`), which do render, but that is candidate 4 without the directive. Whether that is worth an API is for the results.

## 8. Versions

| Package                 | Floor | Latest | Differences that matter here                                                                       |
| ----------------------- | ----- | ------ | -------------------------------------------------------------------------------------------------- |
| `lit-html`              | 3.0.0 | 3.3.3  | None in parts, part order, `render` or `async-directive`. `ref` handles a disconnected part later. |
| `lit-element`           | 4.0.0 | 4.2.2  | None: warning plumbing only.                                                                       |
| `@lit/reactive-element` | 2.0.0 | 2.1.2  | Controllers are kept in a `Set`; `useDefault` property option. No hook order change.               |
| `@lit-labs/ssr`         | —     | 4.1.0  | Depends on `lit ^3.1.2`, `lit-html ^3.1.2` and `lit-element ^4.0.4`.                               |

- `lit` 3.0.0 depends on `lit-html ^3.0.0`, `lit-element ^4.0.0` and `@lit/reactive-element ^2.0.0`. Installing `lit@3.0.0` alone resolves the latest of each. A floor workspace must pin all four packages.
- The current server renderer cannot test 3.0.0. Server rendering at the floor needs 3.1.2, or is declared untested below it.
- Praxis Kit's peer range is `lit >=3.0`. On paper, nothing read here sets a floor above 3.0.0.

## 9. Prior art

- **`@open-wc/lit-helpers` `spread`** (0.7.0) is an element-position `AsyncDirective` that assigns a record's keys as properties, attributes or listeners, by prefix. It does not know about the element's own template bindings, so whichever writes last wins: a spread written after a binding overrides it, and a binding that changes later overrides the spread. It renders nothing on the server. A record-based candidate 4 inherits all three properties unless the target moves every binding into the record.
- **The Web Components research's directive** (`research/web-components/src/lit-compose-directive.ts`, experiment 09) wraps `composeElement` unchanged as an `AsyncDirective`. It disposes on `disconnected()`, re-composes on `reconnected()`, and composed alongside Lit's `class`, attribute and `@click` bindings with the host-state precedence of section 1. In that experiment the directive sat after the other bindings, so the source-first order of section 3 was not exercised.

## Candidates on paper

| Candidate                          | Target                          | Precedence                      | Handler order                                       | Follows a swapped target                   | Server markup | Runtime dependency on Lit |
| ---------------------------------- | ------------------------------- | ------------------------------- | --------------------------------------------------- | ------------------------------------------ | ------------- | ------------------------- |
| 1. `universal-slots/web` unchanged | Host child; any element by hand | Host state                      | Target first if its template rendered first         | Host child: yes (`slotchange`, observer)   | None          | None                      |
| 2. Element directive               | Element in a template           | Host state                      | Depends on the directive's position in the template | Yes: the directive moves with the template | None          | `lit-html`                |
| 3. Reactive controller             | Host child                      | Host state                      | Target first if its template rendered first         | Yes, through `composeSlottedChild`         | None          | None (structural)         |
| 4. Record and spread directive     | Element in a template           | Record, but only for keys in it | Record order, then position, as candidate 2         | Yes                                        | None          | `lit-html`                |
| 5. Controller and directive        | Both                            | Host state                      | As 2 and 3                                          | Yes                                        | None          | `lit-html` (directive)    |

Candidate 4 adds nothing the others lack, and loses precedence against bindings outside the record. Unless the experiments show otherwise, the results should record it as rejected.

## Questions for the experiments

1. Does Praxis Kit's light-DOM host end up with the consumer's element and a `<slot>` as element children, and does `composeSlottedChild` report it invalid (section 6)?
2. Does an element directive compose correctly on the detached first render, and does the target win for attributes bound before and after it (sections 1 and 2)?
3. Is the handler order target-first when `@event` comes before the directive, and source-first when it comes after? After a listener object's options change, does the source run first (section 3)?
4. Does `classMap`'s first render remove source tokens composed before it, and does the adapter's microtask restore bring them back? What happens to a source style property when a bound `style` changes (section 4)?
5. Does `title=${undefined}` on the target leave an empty attribute that wins over a contribution (section 1)?
6. Does a controller that updates in `hostUpdated` show any intermediate state, and does a moved host keep its composition (section 5)?
7. Do `ref()` and the wrapper's hook both receive the element, and the new element after a template swap (section 5)?
8. Is the server markup free of contributions for every candidate, and does hydration then apply them without errors (section 7)?
9. Do experiments 1, 3 and 4 pass unchanged with all four packages pinned to the 3.0.0 line (section 8)?
