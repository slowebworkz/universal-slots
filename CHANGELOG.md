# Changelog

All notable changes to UniversalSlots are documented in this file.

This project follows [Semantic Versioning](https://semver.org/) and the
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) format. Release entries
are added when a version is prepared; do not publish a version with only an
`Unreleased` section.

## [Unreleased]

### Added

- `universal-slots/core` exports `AnyFunction`, a function type that any
  function is assignable to and that can be called with any arguments, and
  `EventHandlerValue`, the handler type a `mergeEvent` policy receives.

### Changed

- `MergeEventPolicy`'s handler parameters are now typed `AnyFunction`, so a
  custom `mergeEvent` policy can call the handlers it receives without a
  cast. They were typed `(...args: never[]) => unknown`, which could not be
  called. Policies written with the old annotation still compile.

### Deprecated

### Removed

### Fixed

- `universal-slots/solid`: `composeProps` calls each distinct ref once. The
  same ref on both sides, repeated in a Solid 2 ref array, or reached again
  through a ref composed earlier used to run once for each time it appeared.
  When only one distinct ref remains, it is passed through as is.
- `universal-slots/solid`: `composeProps` sees keys added or removed after it
  is called. The result is now a read-only proxy that reads both sides on
  every access, as Solid's `mergeProps` does, so a key that a props proxy
  gains later (for example through a conditional spread) reaches the element.
  On Solid 1.9, `mergeProps` and `splitProps` also read the result's keys
  live.
- `universal-slots/solid` and `universal-slots/svelte`: a `style` object with
  an own `__proto__` key keeps it as an ordinary key instead of changing the
  merged object's prototype.

### Security

## [0.4.0] - 2026-12-06

### Added

- Add the experimental `universal-slots/vue` subpath for Vue 3.5 and later 3.x
  releases. `Slot` composes its attributes and listeners onto the single
  element or component in its default slot, and `composeVNode` composes onto a
  VNode the caller already holds, setting a `ref` beside the target's own. The
  target's own props win, `class` and `style` accept every Vue form, listeners
  merge target-first, and server-rendered output hydrates without mismatches.
  Vue is an optional peer dependency. See the Vue Slot semantics.
- Add the experimental `universal-slots/solid` subpath for Solid 1.9 and 2.0.
  `composeProps` composes a wrapper's contributions with the target's own
  props into one props object for the target to spread, so precedence no
  longer depends on the order of the spread. The target's own props win,
  `class` and `style` accept every Solid form, handlers (bound
  `[handler, data]` pairs included) run target first, both refs are called,
  and server-rendered output hydrates without mismatches. Solid is an optional
  peer dependency. See the Solid Slot semantics.
- Add the experimental `universal-slots/svelte` subpath for Svelte 5.33.5 and
  later 5.x, in runes mode. `composeProps` composes a wrapper's contributions
  with the target's own props into one props object for the target to spread,
  so precedence no longer depends on the order of the spread. The target's own
  props win, `class` and `style` accept every Svelte form and render as
  strings, lowercase handlers run target first, both sides' attachments are
  kept, and server-rendered output hydrates without warnings. Svelte is an
  optional peer dependency. See the Svelte Slot semantics.
- Add the experimental `universal-slots/lit` subpath for Lit 3.0.0 and later
  3.x releases. `compose(layer, options?)` is an element directive that
  composes onto the element it is written on and follows Lit's template as it
  updates, swaps, caches and repeats elements. `SlotComposition` is a reactive
  controller that composes a host's layer onto the element it projects, from
  the host's first render, and survives moves. Both build on
  `universal-slots/web`: the target's own bindings win, its `@event` handlers
  run first wherever the directive is written, and a re-render with an equal
  layer writes nothing. Server-rendered markup has no contributions; they
  apply on hydration. Lit is an optional peer dependency. See the Lit Slot
  semantics.

### Changed

- `CompositionHandle.update` (`universal-slots/web`) writes only what changed.
  An update with equal contributions writes nothing to the target, and the
  listeners for an event type stay registered, in their place among the
  target's listeners, unless that type's listeners change. Before, every
  update removed and rewrote all contributions and re-registered every
  listener after the target's, so listener order could change on an update.

### Fixed

- `composeElement` (`universal-slots/web`) no longer treats an owner writing
  back the identical value of a contributed attribute as a claim, so the
  attribute is removed on `dispose()` as it is for inline style.

## [0.3.0] - 2026-12-04

### Added

- Add the opt-in `skip-source-on-default-prevented` event composition policy
  to Core, React, and Preact while retaining target-first/source-second chaining
  as the default.
- Add the experimental `universal-slots/web` subpath: `composeElement`
  composes onto an existing DOM element in place, and `composeSlottedChild`
  provides `asChild`-style composition for custom elements, including nested
  hosts. No framework dependency. See the Web Components composition semantics.
- Define host-state targets and declarable adapter capabilities in the
  composition contract.

## [0.2.0] - 2026-11-15

### Added

- Add an experimental Preact 11 adapter at `universal-slots/preact`, with
  Preact-native VNode cloning, ref composition, and signal-aware class/style
  value pass-through.

### Changed

- Support React 18 and React 19 in `universal-slots/react`. The adapter handles
  both ref models, including React 19 callback-ref cleanup functions.

### Fixed

- Widen the optional `react` and `@types/react` peer dependency ranges from
  `^19.0.0` to `^18.0.0 || ^19.0.0`, so React 18 consumers no longer conflict
  with the package. Core-only consumers still do not need React installed.

## [0.1.0] - 2026-11-14

### Added

- Publish the framework-neutral composition API from `universal-slots/core`,
  including `mergeCompositionProps`, configurable class, style, and event
  policies, and the `MergeCompositionProps` type projection.
- Publish the experimental React 19 `Slot` adapter from `universal-slots/react`,
  including composed event handlers and refs, configurable composition
  policies, and React-specific target prop and ref types.
- Provide a single ESM package with separate Core and React subpath exports,
  bundled TypeScript declarations, and optional React peer dependencies.
