# Web Components Composition Semantics

Status: experimental adapter profile for `universal-slots/web`.

This profile describes how the native Web Components adapter implements [Polymorphic Composition Semantics](./polymorphic-composition.md). Where the contract allows an adapter to declare a capability limited or unsupported, this document is that declaration. The evidence for each behavior is in [Native Web Components Composition: Feasibility Results](./web-components-feasibility-results.md).

The adapter has no framework dependency. It works with plain custom elements and alongside other renderers that manage the same elements, such as Lit.

## Primitive

```ts
import { composeElement } from "universal-slots/web";

const handle = composeElement(element, {
  attrs: { role: "button", "aria-pressed": false },
  props: { config: { size: "lg" } },
  class: "btn",
  style: { paddingInline: "1rem" },
  on: { click: (event) => track(event) },
});

handle.update({ class: "btn btn--ghost" });
handle.dispose();
```

`composeElement(target, layer, options?)` overlays one composition layer onto an existing element **in place**. The element is never cloned, wrapped, moved or replaced, so its identity, focus, selection, form state, listeners and custom-element state are preserved.

Each kind of contribution is declared explicitly, because the DOM offers no reliable way to infer whether a key is an attribute, a property or an event handler:

| Field   | Applied as                   | Notes                                                                                                                                                                        |
| ------- | ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `attrs` | Attributes                   | `aria-*` and `data-*` booleans serialize as `"true"`/`"false"`. Other booleans are presence attributes: `true` sets `""`, `false` contributes nothing. Objects are rejected. |
| `props` | DOM properties               | Assigned as-is; object identity is kept. Function values are ordinary properties, not handlers.                                                                              |
| `class` | Class tokens                 | Concatenated before the target's own tokens.                                                                                                                                 |
| `style` | Inline style properties      | camelCase, kebab-case and `--custom` properties.                                                                                                                             |
| `on`    | `addEventListener` listeners | A function, or `{ handler, capture?, once?, passive? }`. Known event types are typed from `HTMLElementEventMap`.                                                             |
| `owner` | Ordering only                | The composing component's host element. See [Nested composition](#nested-composition).                                                                                       |
| `order` | Ordering only                | Explicit nesting position for layers without related owners. Lower is outer.                                                                                                 |

`options.eventPolicy` selects `"chain"` (default) or `"skip-source-on-default-prevented"` for this layer's listeners.

The adapter does not take custom `mergeClass`, `mergeStyle` or `mergeEvent` policies; see the capability declarations.

## Target validation

- The target must be exactly one `Element`. Text nodes, comments, fragments, collections, arrays and nullish values throw `TypeError`. Elements from another realm (an iframe) are accepted.
- An invalid contribution (an object attribute value, a non-function listener) throws `TypeError` before the target is touched. A failed `update` keeps the previous contributions.
- `update` writes only what changed. An update with equal contributions, or a change in another layer that leaves this one's merged result alone, writes nothing to the target and keeps its listeners registered.

## Precedence: host state

The target is not a props record, so **its present host state is its explicit value**, as the contract defines for host-state targets:

- An attribute present on the target, including an empty one, wins over a contribution.
- A non-empty inline style property on the target wins.
- An own instance property on the target wins.
- If the target's owner later writes a different value to, or removes, an attribute or inline style property that the adapter contributed, the owner has claimed it: its value, including absence, wins from then on, and disposal leaves it alone. Only the net result the adapter observes counts: writing back the value the adapter contributed, or changing it and restoring it before the adapter observes the mutation, is not a claim.
- If the owner withdraws a value of its own (for example a Lit binding switching to `nothing`), the attribute is absent and the contribution applies.

Between composition layers, ordinary values follow Core's target-wins policy, including an inner layer's explicit `undefined`.

## Events

- Source listeners are registered with `addEventListener` after the target's existing listeners, so the target runs first. Nested layers run from the deepest target outward.
- An identical function contributed by the target and a layer, or by two layers, runs once. The platform de-duplicates by type, callback and capture flag.
- Under `chain`, `preventDefault()` in the target does not suppress the source. Under `skip-source-on-default-prevented`, the layer's listeners are skipped when the event was default-prevented before they run.
- `capture`, `once` and `passive` are passed to `addEventListener`. A `once` listener that has fired is not registered again by later updates.
- Listeners are registered per event type. An update that changes a type's listeners (a different function or different options) removes them and registers the new ones after the target's current listeners for that type. An update that leaves a type's listeners unchanged keeps them where they are.

## Class and style

- Class tokens are written source-first, target-last. Tokens the target already has are not duplicated, and are not removed on disposal. No conflict resolution is performed.
- If the target's owner rewrites `class`, the adapter restores its own tokens in a microtask, before the next paint. Class composition is concatenation, so this does not fight the owner.
- Style is inline only. Contributed style objects are never mutated.

## References and lifecycle

- The reference is the target element itself (`handle.target`). There is no ref object to compose.
- **Lifetime is explicit.** Composition is applied by `composeElement`, changed by `update`, and removed by `dispose`. It is not tied to connection: it survives disconnects, moves between parents, and adoption into another document. Disposing the last layer restores the target's original markup, except values the owner wrote.
- Property contributions to a custom element that is not yet defined wait for `customElements.whenDefined` and an upgrade, so they reach the element's accessors instead of shadowing them.

## Nested composition

Layers on one target are ordered outermost to innermost by:

1. **Owner ancestry.** When two layers have owners and one owner is a composed-tree ancestor of the other (across shadow boundaries), the ancestor's layer is outer.
2. **`order`.** Otherwise, when both layers have an `order`, the lower one is outer.
3. **Registration order.** Otherwise, the earlier layer is outer.

Prefer one mechanism per target: owners when the composing components are rendered elements, `order` when they are not (for example a layer computed from a component that is never rendered).

Composing the same layer object onto the same target twice returns the existing handle.

## `asChild`-style composition

```ts
import { composeSlottedChild } from "universal-slots/web";

class XButton extends HTMLElement {
  #composition?: ReturnType<typeof composeSlottedChild>;

  constructor() {
    super();
    this.attachShadow({ mode: "open" }).innerHTML = `<slot></slot>`;
  }

  connectedCallback() {
    this.#composition ??= composeSlottedChild(this, {
      class: "btn",
      attrs: { role: "button" },
    });
  }
}
```

`composeSlottedChild(host, layer, options?)` composes onto the single element the host projects through its default slot (or `options.slot`). A host without a shadow root uses its own light-DOM children.

- The layer's `owner` defaults to the host.
- The composition follows the slot. An empty slot is pending, not an error, because content may arrive after the host connects. A new element is composed and the previous one restored.
- Content that is not exactly one element (several elements, or non-whitespace text) is reported through `options.onInvalidTarget`, by default `reportError`, and nothing is composed until it is valid.
- A shadow root without a default slot, when no `slot` is given, throws `TypeError`. Only one slotted composition can be active per host.
- **Nested `asChild`.** If the projected element is itself a host with an active slotted composition, contributions are forwarded to that host's target, and owner ancestry makes the outer host the outer layer. The outer composition follows the inner one as it starts, retargets or stops.
- Do not dispose from `disconnectedCallback` unconditionally: a moved host is disconnected and reconnected in the same task.

**Styling.** A composing host's shadow CSS reaches a slotted target only through `::slotted(<compound selector>)`, never the target's descendants. Ship `asChild` styles as `::slotted()` rules, in the target's own tree scope (the document or an adopted stylesheet), or as inline `style` contributions.

## Capability declarations

| Capability                                             | Declaration                                                                                                                                             |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Target-wins for property values                        | Conditionally supported: only own instance properties are detected as target-set. IDL defaults are treated as absent.                                   |
| Explicit `undefined` from the target                   | Not representable. Removing a contributed attribute is the nearest equivalent and is treated as a claim of absence.                                     |
| Target-first order for later target listeners          | Registration order: a target listener added after composition runs after source listeners until an `update` changes that event type's source listeners. |
| Custom `mergeEvent`                                    | Unsupported. The built-in `chain` and `skip-source-on-default-prevented` policies are supported.                                                        |
| Custom `mergeClass` / `mergeStyle`                     | Unsupported. The adapter never removes target tokens or inline values it does not own.                                                                  |
| Propagation control between handlers                   | `stopImmediatePropagation()` in a target listener prevents later source listeners; `stopPropagation()` does not.                                        |
| Nesting order without owners                           | `order`, then registration order (earlier is outer).                                                                                                    |
| Ref composition                                        | Not applicable: the reference is the target element.                                                                                                    |
| Same identical handler with a different `capture` flag | Runs twice (the platform treats them as different listeners).                                                                                           |

## Conformance

The adapter's browser tests run in Chromium, Firefox and WebKit:

- `lib/dom/src/*.browser.test.ts`: the primitive, promoted from the feasibility experiments.
- `implementations/web-components/src/conformance.browser.test.ts`: the shared conformance cases restated against the DOM primitive with the same IDs. Declared limits have their own `declared:` cases.
- `implementations/web-components/src/slotted.browser.test.ts`: slot resolution, invalid content, update and disposal, and nested `asChild`.
