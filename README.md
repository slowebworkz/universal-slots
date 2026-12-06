# UniversalSlots

Universal slot composition technology for modern UI frameworks.

UniversalSlots defines framework-neutral composition policies and provides framework adapters that implement them without pretending that every framework has identical slot or projection semantics.

> **Status:** Initial experimental release. Public APIs and behavior are not yet stable; the React adapter supports React 18 and 19, the Preact adapter targets Preact 11, the Vue adapter targets Vue 3.5, the Solid adapter targets Solid 1.9 and 2.0, the Svelte adapter targets Svelte 5.33.5 and later 5.x, the Lit adapter targets Lit 3.0.0 and later 3.x, and the Web Components adapter is experimental.

## Installation

Install the package once and import the framework-neutral API or the React
adapter through its public subpaths:

```sh
pnpm add universal-slots
```

The Core entrypoint has no React peer requirement:

```ts
import { mergeCompositionProps } from "universal-slots/core";
```

The React entrypoint supports React 18 and React 19. TypeScript consumers
should also have matching React type declarations installed:

```sh
pnpm add "react@^18 || ^19" universal-slots
pnpm add -D "@types/react@^18 || ^19"
```

```tsx
import { Slot } from "universal-slots/react";
```

React is an optional peer dependency of the package, so Core-only consumers do
not need to install React.

## Preact adapter

The experimental Preact adapter targets Preact 11. Install Preact alongside the
package and import the dedicated subpath:

```sh
pnpm add preact@^11 universal-slots
```

```tsx
import { Slot } from "universal-slots/preact";

function Button({ asChild, children, ...props }) {
  return asChild ? (
    <Slot {...props}>{children}</Slot>
  ) : (
    <button {...props}>{children}</button>
  );
}
```

The adapter uses Preact's VNode and ref behavior directly; it does not require
`preact/compat`. It accepts one non-Fragment VNode child. Preact CSS strings and
signal-like class/style values are passed through with target precedence;
object style pairs are shallowly merged. The adapter does not synthesize
combined Signals; supply a custom policy when signal-aware composition is
required. It also exports `PreactTargetProps`, `PreactTargetRef`,
`PreactCompositionProps`, and `PreactEventKey` for typed adapter integrations. See the
[Preact Slot semantics](./docs/design/preact-slot-semantics.md) for the full
behavior and compatibility limits.

## Vue adapter

The experimental Vue adapter targets Vue 3.5 and later 3.x releases. Install Vue
alongside the package and import the dedicated subpath:

```sh
pnpm add vue@^3.5 universal-slots
```

`Slot` composes its own attributes and listeners onto the single element or
component in its default slot:

```ts
import { h } from "vue";
import { Slot } from "universal-slots/vue";

const Button = (props, { slots }) =>
  props.asChild
    ? h(Slot, { class: "btn" }, slots.default)
    : h("button", { class: "btn" }, slots.default?.());
```

A component library that finds its own target can compose onto a VNode it
already holds with `composeVNode`, which also sets a `ref` on the target
alongside the target's own:

```ts
import { composeVNode } from "universal-slots/vue";

composeVNode(
  child,
  { class: "btn", ref: onElement },
  {
    eventPolicy: "skip-source-on-default-prevented",
  },
);
```

The target's own props win. `class` and `style` accept every form Vue does,
and listeners merge into one array, target first. Comments (such as a false
`v-if`) and fragments in the slot are handled, and server-rendered output
hydrates without mismatches. A `ref` on `<Slot>` refers to the `Slot`
instance; use `composeVNode` to set one on the target. See the
[Vue Slot semantics](./docs/design/vue-slot-semantics.md) for the full behavior
and declared limits.

## Solid adapter

The experimental Solid adapter supports Solid 1.9 and 2.0 from one build.
Install Solid alongside the package and import the dedicated subpath:

```sh
pnpm add solid-js universal-slots
```

Solid has no child description to clone, so there is no `Slot` component. A
wrapper hands its contributions to the child, usually through a render prop,
and the child spreads `composeProps` of those contributions and its own props:

```tsx
import { composeProps } from "universal-slots/solid";

<Button asChild>
  {(props) => {
    const own = composeProps(props, { href: "/home", class: "link" });
    return <a {...own}>Home</a>;
  }}
</Button>;
```

Precedence then follows the composition policies, not the order of the
spread: the target's own props win, `class` and `style` accept every form
Solid does, handlers run target first, and both refs are called. Every key
stays reactive, so a changed contribution updates the element in place, and
server-rendered output hydrates without mismatches. Compose once in the
component body rather than inside the spread. See the
[Solid Slot semantics](./docs/design/solid-slot-semantics.md) for the full
behavior and declared limits.

## Svelte adapter

The experimental Svelte adapter supports Svelte 5.33.5 and later 5.x releases,
in runes mode. Install Svelte alongside the package and import the dedicated
subpath:

```sh
pnpm add svelte universal-slots
```

A snippet's output cannot be cloned, so there is no `Slot` component. A
wrapper hands its contributions to the child through a snippet parameter, and
the child spreads `composeProps` of those contributions and its own props:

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

Precedence then follows the composition policies, not the order of the
spread: the target's own props win, `class` and `style` accept every form
Svelte does and come out as strings, lowercase handlers (`onclick`) run target
first, and both sides' attachments receive the element. A changed contribution
updates the element in place, and server-rendered output hydrates without
warnings. See the [Svelte Slot semantics](./docs/design/svelte-slot-semantics.md)
for the full behavior and declared limits.

## Web Components adapter

The experimental Web Components adapter has no framework dependency. It
composes onto an existing DOM element in place, so it works with plain custom
elements and alongside renderers such as Lit that manage the same element:

```ts
import { composeElement, composeSlottedChild } from "universal-slots/web";

// Overlay contributions onto an element; the element's own values win.
const handle = composeElement(link, {
  attrs: { role: "button" },
  class: "btn",
  on: { click: onPress },
});
handle.dispose();

// asChild-style: compose onto the single element a custom element projects.
class XButton extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" }).innerHTML = "<slot></slot>";
  }
  connectedCallback() {
    composeSlottedChild(this, { class: "btn", attrs: { role: "button" } });
  }
}
```

Attributes, properties, classes, inline style and listeners are declared
separately, because the DOM cannot infer which a key is. An element's present
attributes and inline styles are its explicit values and win; values its owner
writes later are respected and never overwritten. Lifetime is explicit through
`dispose()`. See the
[Web Components composition semantics](./docs/design/web-components-slot-semantics.md)
for precedence, nesting, Shadow DOM styling, and the declared capability limits.

## Lit adapter

The experimental Lit adapter supports Lit 3.0.0 and later 3.x releases. It is
built on the Web Components adapter, with Lit's lifecycle wired in. Install
Lit alongside the package and import the dedicated subpath:

```sh
pnpm add lit universal-slots
```

`compose(layer)` is an element directive for an element in a template, and
`SlotComposition` is a reactive controller for an `asChild` host:

```ts
import { html, LitElement } from "lit";
import { compose, SlotComposition } from "universal-slots/lit";

html`<a
  href="/home"
  @click=${track}
  ${compose({ class: "btn", on: { click: onPress } })}
  >Home</a
>`;

class XButton extends LitElement {
  #composition = new SlotComposition(this, () => ({ class: "btn" }));
  render() {
    return html`<slot></slot>`;
  }
}
```

The target's own bindings win, its `@event` handlers run first wherever the
directive is written, and a re-render with an equal layer writes nothing.
The directive follows Lit's template as it swaps, caches and repeats elements,
and the controller composes after the host's first render and survives moves.
Server-rendered markup has no contributions; they apply on hydration. See the
[Lit Slot semantics](./docs/design/lit-slot-semantics.md) for the full
behavior and declared limits.

## Goals

- Define portable polymorphic composition semantics.
- Provide framework adapters and capability declarations.
- Establish shared conformance tests for adapters.
- Preserve framework-native behavior where appropriate.
- Avoid depending on praxis-kit; it may consume UniversalSlots as an independent project.

## Development

Requirements: Node.js >=22.22.2 and pnpm 12.

```sh
pnpm install
pnpm build
pnpm run pack
pnpm lint
pnpm test
pnpm typecheck
pnpm verify:package
```

## Shared core

The framework-neutral composition policies and framework adapters are developed
as separate internal workspaces. They are intended to ship together in one
public `universal-slots` package, with subpath exports for the framework-neutral
and adapter APIs. Consumers will install one package rather than coordinating
separate Core and adapter releases.

The core implementation has no dependency on Praxis-kit or any UI framework.
Praxis-kit and other component libraries can consume UniversalSlots and adapt
their own higher-level component contracts to these primitives.

The Core API merges props contributed by a composing source with props
owned by the target that remains responsible for rendering. Ordinary target
values take precedence, class strings are concatenated, style objects are
shallowly merged with target values taking precedence, and recognized event
handlers are composed target-first then source by default. The React,
Preact, Vue, Solid and Svelte adapters also offer an opt-in `eventPolicy` that skips the source
handler when the target prevents default; a custom `mergeEvent` takes precedence.

```ts
import { mergeCompositionProps } from "universal-slots/core";

const merged = mergeCompositionProps(
  { className: "button", title: "source" },
  { className: "link", title: "target" },
  { isEventHandler: (name) => /^on[A-Z]/.test(name) },
);

// merged.className === "button link"
// merged.title === "target"
```

## React adapter

The React adapter exposes a low-level `Slot` composition primitive through the
current public subpath:

```tsx
import { Slot } from "universal-slots/react";

function Button({ asChild, children, ...props }) {
  if (asChild) {
    return <Slot {...props}>{children}</Slot>;
  }

  return <button {...props}>{children}</button>;
}
```

`Slot` composes props and behavior onto one React element while preserving the
target component. It does not implement a higher-level `asChild` API itself.
The adapter supports React 18 and React 19.

Custom component targets must forward contributed props and the injected ref to
the element they render. `Slot` cannot forward through a component that consumes
or discards those values.

For target-specific ref typing, supply the target as the `Slot` generic:

```tsx
<Slot<"a"> ref={anchorRef} aria-label="Profile">
  <a href="/profile">Profile</a>
</Slot>

<Slot<typeof Link> ref={anchorRef} aria-label="Profile">
  <Link href="/profile">Profile</Link>
</Slot>
```

The `Slot` generic is an explicit target type supplied by the caller; it is
not inferred or verified against the JSX child. This is necessary because
ordinary JSX element types do not reliably preserve the concrete target
component information required for ref extraction.

The React adapter also exports `ReactTargetProps`, `ReactTargetRef`, and
`ReactCompositionProps`. These utilities let component libraries build their
own typed composition APIs without introducing consumer-specific dependencies
into UniversalSlots. See
[the TypeScript composition design](./docs/design/typescript-composition.md).

See [polymorphic composition semantics](./docs/design/polymorphic-composition.md)
for the composition contract. Run `pnpm run pack` to create a local tarball.

## Workspace conventions

- The public distribution is one package, `universal-slots`, defined in
  `packages/universal-slots`.
- `lib/*` holds shared private infrastructure: Core, adapter utilities, the
  DOM composition primitive, and the conformance suite.
- `implementations/*` holds the private React, Preact, Vue, Solid, Svelte, Web
  Components, and Lit implementations.
- `packages/*` holds publishable distribution artifacts only. The single
  package there is assembled from the built `lib/` and `implementations/`
  outputs; it contains no duplicated source.
- `apps/*` is intentionally omitted until an actual application is needed.

Core, React, Preact, Vue, Solid, Svelte, Web Components, and Lit are private implementation workspaces. Their build
outputs are assembled into the single public package, and workspace-only
references are rewritten during assembly.
