# Package development

The repository builds Core, React, Preact, Vue, and Web Components as private internal workspaces and
assembles their output into one public `universal-slots` package. Consumers
install one package and select an API through its documented subpath. See the
[distribution contract](./design/distribution-contract.md).

## Build the public package

From the repository root:

```sh
pnpm build
```

The build cleans and builds the internal Core workspace first, then builds the
React, Preact and Vue adapters and the DOM primitive against Core's distributable
declarations, and the Web Components adapter against the DOM primitive's. It
assembles them under `packages/universal-slots/dist/`:

```text
packages/universal-slots/dist/
├── core/           public: universal-slots/core
├── react/          public: universal-slots/react
├── preact/         public: universal-slots/preact
├── vue/            public: universal-slots/vue
├── web/            public: universal-slots/web
├── adapter-utils/  private implementation detail
└── dom/            private implementation detail
```

`core`, `react`, `preact`, `vue`, and `web` are the five public entrypoints.
`adapter-utils` and `dom` are private directories: the React, Preact and Vue builds
import `adapter-utils`, and the Web build imports `dom`, by relative path. They
must ship, but they have no export-map entry and are not a supported API. Do
not import them from consumer code.

The assembly step rewrites each adapter's internal `@universal-slots/core`
import to the public self-reference `universal-slots/core` in JavaScript and
declaration files. The package export map exposes `./core`, `./react`,
`./preact`, `./vue`, and `./web`.

## Browser tests

The DOM primitive, the Web Components adapter and the Vue adapter are tested in real browsers,
not jsdom. Their `*.browser.test.ts` files are excluded from `pnpm test` and run
in Chromium, Firefox, and WebKit through `vitest.browser.config.ts`:

```sh
pnpm exec playwright install chromium firefox webkit   # once per machine
pnpm test:browser
```

`pnpm test:browser` also runs the Web Components and Vue research experiments. CI runs
it in the `browser-research` job inside Playwright's container image.

## Create one local package tarball

```sh
pnpm run pack
```

This rebuilds the package and creates one tarball under the ignored
`artifacts/` directory:

```text
artifacts/universal-slots-<version>.tgz
```

The pack step checks that every public entrypoint and its declarations
are present and that the tarball contains only the package manifest, license, README,
allowlisted design documentation, and the assembled `dist/` output. Re-running
`pnpm run pack` replaces the previous `universal-slots-*.tgz` artifact.

### Local handoff copy

After a successful pack, the tarball is also copied to a shared folder so that
local consumers (for example a Praxis Kit checkout, inside or outside a dev
container) can install it from a stable path. `artifacts/` remains the canonical
output; the copy is never read back by these scripts, and nothing in the shared
folder is deleted, so older versions stay until you remove them.

| `UNIVERSAL_SLOTS_HANDOFF_DIR` | Behavior                                               |
| ----------------------------- | ------------------------------------------------------ |
| unset                         | Copy to `/Users/Shared/tmp` only if that folder exists |
| a path                        | Copy to that folder; fail if it does not exist         |
| empty (`""`)                  | No copy                                                |

The pack output prints the copy's path whenever a copy is made.

## Validate the package manifest

```sh
pnpm check:package
```

This runs strict `publint` against `packages/universal-slots`.

## Verify the packed package

```sh
pnpm verify:package
```

To check the advertised minimum Preact release instead of the locked one, run
`pnpm verify:package:preact-min`. It sets `VERIFY_PREACT_VERSION=11.0.0` for the
Preact consumer. `pnpm verify:package:vue-min` does the same for Vue, with
`VERIFY_VUE_VERSION=3.5.0`.

This builds and packs the public package, runs strict `publint`, then installs
the resulting tarball into isolated Core-only, React, Preact, Vue, and Web consumers
using exact package versions resolved in the repository lockfile, with the
React 18 compatibility consumer pinned to React 18.3.1 and matching type
packages. The package's
`type-fest` and `remeda` dependencies are pinned to their locked versions in
each consumer, and the check fails if any pinned version differs. Installation
prefers the local pnpm store but can fall back to the registry when metadata or
packages are not cached. The Core-only consumer verifies class, style, event, and ordinary-prop merging
without React, Preact or Vue installed. The React 19 consumer renders the packaged
`Slot` with `react-dom/server`; a separate React 18 consumer verifies legacy
element-ref extraction and ref lifecycle in jsdom. The Preact consumer renders
its packaged `Slot` in jsdom without React installed. The React and Preact consumers verify class, style, and event-handler behavior.
The Vue consumer, without React or Preact installed, renders its packaged
`Slot` in jsdom and checks class, style, prop precedence, event order and
`composeVNode` refs, then renders the same `Slot` with `vue/server-renderer`.
The Web consumer, with no framework installed, smoke-checks `composeElement`
and `composeSlottedChild` in jsdom; real-browser behavior is covered by
`pnpm test:browser`.
All consumers compile public declaration checks. Temporary projects are
removed after the check.

## Public imports

```ts
import { mergeCompositionProps } from "universal-slots/core";
import { Slot } from "universal-slots/react";
import { Slot as PreactSlot } from "universal-slots/preact";
import { Slot as VueSlot, composeVNode } from "universal-slots/vue";
import { composeElement, composeSlottedChild } from "universal-slots/web";
```

The React subpath supports React 18 and React 19. TypeScript consumers should
install matching React 18 or React 19 type declarations. The experimental
Preact subpath targets Preact 11 and requires the `preact` peer. The
experimental Vue subpath targets Vue 3.5 and requires the `vue` peer. The
experimental Web subpath needs no framework. Core-only consumers do not need to
install any framework.

## Release preparation

See [the release process](./releasing.md) for the single-package versioning,
changelog, dry-run, npm trusted-publishing, and GitHub Release procedures.
The version in `packages/universal-slots/package.json` is authoritative; do not version or publish the
private Core and adapter workspaces independently.
