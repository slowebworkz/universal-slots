import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { spawnSync } from "node:child_process";
import { fileURLToPath, URL } from "node:url";

import { findPackageTarball } from "./package-artifacts.mjs";

const rootDir = fileURLToPath(new URL("../", import.meta.url));
const lockfile = await readFile(join(rootDir, "pnpm-lock.yaml"), "utf8");
const tarball = await findPackageTarball(rootDir);
const directories = [];

function readLockedCatalogVersion(packageName, catalog = "default") {
  const lines = lockfile.split(/\r?\n/);
  let inDefaultCatalog = false;
  let currentPackage = null;

  for (const line of lines) {
    if (line === "catalogs:") continue;
    // A two-space header opens a catalog; only the requested one is read, so
    // entries from other catalogs (for example `typescript7`) never match.
    if (/^ {2}\S.*:$/.test(line)) {
      inDefaultCatalog = line === `  ${catalog}:`;
      currentPackage = null;
      continue;
    }
    if (/^(?:importers|packages|snapshots):$/.test(line)) {
      if (inDefaultCatalog) break;
      continue;
    }
    if (!inDefaultCatalog) continue;

    const packageMatch = line.match(
      /^ {4}(?:'([^']+)'|"([^"]+)"|([^:]+)):\s*$/,
    );
    if (packageMatch) {
      currentPackage = packageMatch[1] ?? packageMatch[2] ?? packageMatch[3];
      continue;
    }

    if (currentPackage === packageName) {
      const versionMatch = line.match(/^ {6}version:\s*(\S+)\s*$/);
      if (versionMatch) return versionMatch[1].replace(/^['"]|['"]$/g, "");
    }
  }

  throw new Error(
    `Could not find the resolved ${catalog} catalog version for ${packageName} in pnpm-lock.yaml.`,
  );
}

function run(command, args, cwd) {
  const result = spawnSync(command, args, {
    cwd,
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} failed in ${cwd}.`);
  }
}

function typecheck(directory) {
  run(
    "pnpm",
    [
      "exec",
      "tsc",
      "--noEmit",
      "--strict",
      "--target",
      "ES2022",
      "--module",
      "NodeNext",
      "--moduleResolution",
      "NodeNext",
      "consumer.ts",
    ],
    directory,
  );
}

/**
 * Find every resolved version of a package anywhere in a `pnpm list --json`
 * dependency tree.
 */
function collectVersions(node, packageName, found = new Set()) {
  for (const [name, entry] of Object.entries(node?.dependencies ?? {})) {
    if (name === packageName && entry.version) found.add(entry.version);
    collectVersions(entry, packageName, found);
  }
  return found;
}

/** Fail unless each pinned package resolved to exactly its locked version. */
function assertPinnedVersions(directory, pinned) {
  const result = spawnSync("pnpm", ["list", "--json", "--depth", "Infinity"], {
    cwd: directory,
    encoding: "utf8",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`pnpm list failed in ${directory}: ${result.stderr}`);
  }

  const [tree] = JSON.parse(result.stdout);
  for (const [packageName, version] of Object.entries(pinned)) {
    const resolved = [...collectVersions(tree, packageName)];
    if (resolved.length !== 1 || resolved[0] !== version) {
      throw new Error(
        `Expected ${packageName}@${version} in the consumer, resolved: ${resolved.join(", ") || "none"}.`,
      );
    }
  }
}

async function createConsumer(name, dependencies, files, pinned) {
  const directory = await mkdtemp(join(tmpdir(), `universal-slots-${name}-`));
  directories.push(directory);

  const packageJson = {
    name: `universal-slots-${name}-consumer`,
    private: true,
    type: "module",
    dependencies: {
      "universal-slots": `file:${tarball}`,
      ...dependencies,
    },
  };

  await writeFile(
    join(directory, "package.json"),
    `${JSON.stringify(packageJson, null, 2)}\n`,
  );
  // The packed manifest keeps semver ranges for type-fest and remeda. Pin them
  // to the lockfile versions so the consumer cannot pick another cached match.
  // pnpm reads overrides from pnpm-workspace.yaml, not package.json.
  await writeFile(
    join(directory, "pnpm-workspace.yaml"),
    `overrides:\n${Object.entries(pinned)
      .map(([packageName, version]) => `  "${packageName}": ${version}`)
      .join("\n")}\n`,
  );
  for (const [fileName, contents] of Object.entries(files)) {
    await writeFile(join(directory, fileName), contents);
  }

  // Prefer the local store and metadata cache, but fall back to the registry:
  // a cold cache (a fresh CI runner or a tag-triggered release run) has no
  // cached metadata, and a strict --offline install fails with
  // ERR_PNPM_NO_OFFLINE_META. Direct and shared dependencies are pinned above.
  run(
    "pnpm",
    [
      "install",
      "--prefer-offline",
      "--ignore-scripts",
      "--config.auto-install-peers=false",
    ],
    directory,
  );
  assertPinnedVersions(directory, pinned);
  return directory;
}

try {
  // The versions come from the resolved default catalog in the root lockfile,
  // keeping consumer verification on the exact versions used by this repo.
  const typescript = readLockedCatalogVersion("typescript");
  const pinned = {
    "type-fest": readLockedCatalogVersion("type-fest"),
    remeda: readLockedCatalogVersion("remeda"),
  };
  const coreDir = await createConsumer(
    "core",
    { typescript },
    {
      "runtime.mjs": `
        import { mergeCompositionProps } from "universal-slots/core";

        let reactAvailable = false;
        try {
          import.meta.resolve("react");
          reactAvailable = true;
        } catch {
          // React is intentionally absent from this consumer.
        }
        if (reactAvailable) {
          throw new Error("React was unexpectedly installed in the Core-only consumer.");
        }
        let preactAvailable = false;
        try {
          import.meta.resolve("preact");
          preactAvailable = true;
        } catch {
          // Preact is also intentionally absent from this consumer.
        }
        if (preactAvailable) {
          throw new Error("Preact was unexpectedly installed in the Core-only consumer.");
        }
        let vueAvailable = false;
        try {
          import.meta.resolve("vue");
          vueAvailable = true;
        } catch {
          // Vue is also intentionally absent from this consumer.
        }
        if (vueAvailable) {
          throw new Error("Vue was unexpectedly installed in the Core-only consumer.");
        }
        let solidAvailable = false;
        try {
          import.meta.resolve("solid-js");
          solidAvailable = true;
        } catch {
          // Solid is also intentionally absent from this consumer.
        }
        if (solidAvailable) {
          throw new Error("Solid was unexpectedly installed in the Core-only consumer.");
        }
        let svelteAvailable = false;
        try {
          import.meta.resolve("svelte");
          svelteAvailable = true;
        } catch {
          // Svelte is also intentionally absent from this consumer.
        }
        if (svelteAvailable) {
          throw new Error("Svelte was unexpectedly installed in the Core-only consumer.");
        }
        let litAvailable = false;
        try {
          import.meta.resolve("lit");
          litAvailable = true;
        } catch {
          // Lit is also intentionally absent from this consumer.
        }
        if (litAvailable) {
          throw new Error("Lit was unexpectedly installed in the Core-only consumer.");
        }

        const calls = [];
        const result = mergeCompositionProps(
          {
            className: " source ",
            style: { color: "blue", padding: 4 },
            title: "source",
            onClick: () => calls.push("source"),
          },
          {
            className: "target",
            style: { color: "red", margin: 2 },
            title: "target",
            onClick: () => calls.push("target"),
          },
          { isEventHandler: (key) => key === "onClick" },
        );

        result.onClick();
        if (result.className !== "source target" || result.title !== "target") {
          throw new Error("Core class or ordinary-prop merge check failed.");
        }
        if (
          JSON.stringify(result.style) !==
          JSON.stringify({ color: "red", padding: 4, margin: 2 })
        ) {
          throw new Error("Core style merge check failed.");
        }
        if (calls.join(",") !== "target,source") {
          throw new Error("Core event-handler merge check failed.");
        }
      `,
      "consumer.ts": `
        import { mergeCompositionProps } from "universal-slots/core";
        import type { MergeCompositionProps } from "universal-slots/core";

        type Equal<Left, Right> =
          (<Value>() => Value extends Left ? 1 : 2) extends
          (<Value>() => Value extends Right ? 1 : 2) ? true : false;
        type Expect<Value extends true> = Value;

        type Props = MergeCompositionProps<
          { className: string; style: { color: string; padding: number } },
          { className?: string; style?: { color: "red"; margin: number } }
        >;
        type ExpectedStyle =
          | { color: string; padding: number }
          | { color: "red"; padding: number; margin: number };
        type ClassNameIsExact = Expect<
          Equal<Props["className"], string | undefined>
        >;
        type StyleIsExact = Expect<Equal<Props["style"], ExpectedStyle>>;

        type OrdinaryConflict = MergeCompositionProps<
          { variant: "source" },
          { variant: "target" }
        >;
        const validConflict: OrdinaryConflict = { variant: "target" };
        // @ts-expect-error The target's ordinary conflicting value wins.
        const invalidConflict: OrdinaryConflict = { variant: "source" };

        type InvalidStyle = MergeCompositionProps<
          { style: number },
          { style?: { color: string } }
        >;
        // @ts-expect-error The default style policy rejects numeric values.
        const invalidStyle: InvalidStyle = { style: 1 };

        void mergeCompositionProps;
        void validConflict;
        void invalidConflict;
        void invalidStyle;
        type _Assertions = [ClassNameIsExact, StyleIsExact];
      `,
    },
    pinned,
  );
  run("node", ["runtime.mjs"], coreDir);
  typecheck(coreDir);

  // React consumer uses the exact React and type versions resolved by the repo.
  const reactDir = await createConsumer(
    "react",
    {
      react: readLockedCatalogVersion("react"),
      "react-dom": readLockedCatalogVersion("react-dom"),
      "@types/react": readLockedCatalogVersion("@types/react"),
      "@types/react-dom": readLockedCatalogVersion("@types/react-dom"),
      typescript,
    },
    {
      "runtime.mjs": `
        import React from "react";
        import { renderToStaticMarkup } from "react-dom/server";
        import { Slot } from "universal-slots/react";

        const calls = [];
        function Target({ className, style, onClick }) {
          // Invoke the composed handler while rendering so the call order lands
          // in the static markup; this is a deliberate render-time side effect.
          onClick({});
          return React.createElement(
            "button",
            {
              className,
              style,
              "data-handler-order": calls.join(","),
            },
            "consumer",
          );
        }

        const html = renderToStaticMarkup(
          React.createElement(
            Slot,
            {
              className: "source-class",
              style: { color: "blue", padding: 4 },
              onClick: () => calls.push("source"),
            },
            React.createElement(Target, {
              className: "target-class",
              style: { color: "red", margin: 2 },
              onClick: () => calls.push("target"),
            }),
          ),
        );

        if (!html.includes('class="source-class target-class"')) {
          throw new Error("React Slot class composition failed: " + html);
        }
        if (!html.includes('style="color:red;padding:4px;margin:2px"')) {
          throw new Error("React Slot style composition failed: " + html);
        }
        if (!html.includes('data-handler-order="target,source"')) {
          throw new Error("React Slot handler composition failed: " + html);
        }
      `,
      "consumer.ts": `
        import { mergeCompositionProps } from "universal-slots/core";
        import { Slot } from "universal-slots/react";
        import type { Ref } from "react";
        import type {
          ReactCompositionProps,
          ReactEventKey,
          ReactTargetRef,
          SlotProps,
        } from "universal-slots/react";

        type Equal<Left, Right> =
          (<Value>() => Value extends Left ? 1 : 2) extends
          (<Value>() => Value extends Right ? 1 : 2) ? true : false;
        type Expect<Value extends true> = Value;

        type Source = {
          className: string;
          onPress: (event: { x: number }) => void;
          onclick: (event: number) => void;
        };
        type Target = {
          className?: string;
          onPress: (event: { x: number }) => string;
          onclick: (event: string) => void;
        };
        type Props = ReactCompositionProps<Source, Target>;

        // Class values normalize, and only on + capital keys are events.
        type ClassNameIsExact = Expect<
          Equal<Props["className"], string | undefined>
        >;
        type EventContractsAreKept = Expect<
          Equal<Props["onPress"], Source["onPress"] & Target["onPress"]>
        >;
        type LowercaseIsOrdinary = Expect<
          Equal<Props["onclick"], Target["onclick"]>
        >;
        type EventKeyClassification = [
          Expect<"onClick" extends ReactEventKey ? true : false>,
          Expect<"onclick" extends ReactEventKey ? false : true>,
        ];
        type AnchorRefAcceptance = [
          Expect<Ref<HTMLAnchorElement> extends ReactTargetRef<"a"> ? true : false>,
          Expect<Ref<HTMLButtonElement> extends ReactTargetRef<"a"> ? false : true>,
        ];

        const props: SlotProps<"a"> = {
          href: "/docs",
          children: "Documentation",
        };
        const wrongRef: SlotProps<"a"> = {
          // @ts-expect-error An anchor target exposes an anchor ref, not a button ref.
          ref: null as unknown as Ref<HTMLButtonElement>,
        };

        void mergeCompositionProps;
        void Slot;
        void props;
        void wrongRef;
        type _Assertions = [
          ClassNameIsExact,
          EventContractsAreKept,
          LowercaseIsOrdinary,
          EventKeyClassification,
          AnchorRefAcceptance,
        ];
      `,
    },
    pinned,
  );
  run("node", ["runtime.mjs"], reactDir);
  typecheck(reactDir);

  // React 18 uses legacy element.ref storage and requires forwardRef for Slot.
  // Keep this consumer independent from the workspace's React 19 dev catalog.
  const react18Pinned = {
    ...pinned,
    react: "18.3.1",
    "react-dom": "18.3.1",
    "@types/react": "18.3.28",
    "@types/react-dom": "18.3.7",
    jsdom: readLockedCatalogVersion("jsdom"),
  };
  const react18Dir = await createConsumer(
    "react18",
    {
      react: react18Pinned.react,
      "react-dom": react18Pinned["react-dom"],
      "@types/react": react18Pinned["@types/react"],
      "@types/react-dom": react18Pinned["@types/react-dom"],
      jsdom: react18Pinned.jsdom,
      typescript,
    },
    {
      "runtime.mjs": `
        import { JSDOM } from "jsdom";
        import React, { createRef } from "react";
        import { Slot } from "universal-slots/react";

        const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>');
        globalThis.window = dom.window;
        globalThis.document = dom.window.document;
        globalThis.HTMLElement = dom.window.HTMLElement;
        globalThis.IS_REACT_ACT_ENVIRONMENT = true;
        const { act } = React;
        const { createRoot } = await import("react-dom/client");

        // React 18 warns when a callback ref returns a function, so record
        // console errors and assert none concern callback-ref return values.
        const consoleErrors = [];
        const originalError = console.error;
        console.error = (...args) => {
          consoleErrors.push(args.map(String).join(" "));
        };

        const slotRef = createRef();
        let childInstance = null;
        const childRef = (instance) => { childInstance = instance; };
        const slotCallbackCalls = [];
        const slotCallbackRef = (instance) => { slotCallbackCalls.push(instance); };
        const root = createRoot(document.getElementById("root"));
        act(() => {
          root.render(
            React.createElement(
              Slot,
              { ref: slotRef, title: "from-slot" },
              React.createElement("button", { ref: childRef }, "React 18"),
            ),
          );
        });

        const target = document.querySelector("button");
        if (!target || slotRef.current !== target || childInstance !== target) {
          throw new Error("React 18 Slot did not compose both legacy refs.");
        }
        if (target.getAttribute("title") !== "from-slot") {
          throw new Error("React 18 Slot did not forward contributed props.");
        }
        act(() => root.unmount());
        if (slotRef.current !== null || childInstance !== null) {
          throw new Error("React 18 Slot did not clear refs on detach.");
        }

        // A callback ref on the Slot is attached once and detached with null.
        const callbackRoot = createRoot(document.getElementById("root"));
        act(() => {
          callbackRoot.render(
            React.createElement(
              Slot,
              { ref: slotCallbackRef },
              React.createElement("button", { ref: childRef }, "React 18"),
            ),
          );
        });
        const callbackTarget = document.querySelector("button");
        if (slotCallbackCalls.length !== 1 || slotCallbackCalls[0] !== callbackTarget) {
          throw new Error("React 18 Slot did not attach a callback ref once.");
        }
        act(() => callbackRoot.unmount());
        if (slotCallbackCalls.length !== 2 || slotCallbackCalls[1] !== null) {
          throw new Error("React 18 Slot callback ref did not receive null on detach.");
        }

        // The composed ref handed to the target must satisfy React 18's callback
        // contract directly: attaching returns nothing, and a later null call
        // detaches every original ref. The target does not forward the ref to
        // the DOM, so the test drives it by hand.
        let composedRef = null;
        const CaptureTarget = React.forwardRef((props, ref) => {
          composedRef = ref;
          return React.createElement("button", props);
        });
        const captureSlotRef = createRef();
        let captureChild = null;
        const captureRoot = createRoot(document.getElementById("root"));
        act(() => {
          captureRoot.render(
            React.createElement(
              Slot,
              { ref: captureSlotRef },
              React.createElement(CaptureTarget, {
                ref: (instance) => { captureChild = instance; },
              }),
            ),
          );
        });
        if (typeof composedRef !== "function") {
          throw new Error("React 18 Slot did not pass a composed callback ref.");
        }
        const manualNode = document.createElement("div");
        const attachResult = composedRef(manualNode);
        if (attachResult !== undefined) {
          throw new Error("React 18 composed ref returned a value on attach.");
        }
        if (captureSlotRef.current !== manualNode || captureChild !== manualNode) {
          throw new Error("React 18 composed ref did not attach both refs.");
        }
        const detachResult = composedRef(null);
        if (detachResult !== undefined) {
          throw new Error("React 18 composed ref returned a value on detach.");
        }
        if (captureSlotRef.current !== null || captureChild !== null) {
          throw new Error("React 18 composed ref did not detach both refs on null.");
        }
        act(() => captureRoot.unmount());

        // A target-only ref must survive cloning too. React 18 stores this ref
        // on the element rather than in target.props.
        const targetOnlyRef = createRef();
        // An unmounted root cannot render again, so use a fresh one.
        const secondRoot = createRoot(document.getElementById("root"));
        act(() => {
          secondRoot.render(
            React.createElement(
              Slot,
              null,
              React.createElement("button", { ref: targetOnlyRef }, "Target only"),
            ),
          );
        });
        if (targetOnlyRef.current !== document.querySelector("button")) {
          throw new Error("React 18 Slot dropped a target-only ref.");
        }
        act(() => secondRoot.unmount());
        if (targetOnlyRef.current !== null) {
          throw new Error("React 18 Slot did not clear a target-only ref.");
        }
        console.error = originalError;
        const callbackRefWarnings = consoleErrors.filter((message) =>
          message.includes("callback ref"),
        );
        if (callbackRefWarnings.length > 0) {
          throw new Error(
            "React 18 Slot emitted a callback-ref warning: " + callbackRefWarnings.join("; "),
          );
        }
        dom.window.close();
      `,
      "consumer.ts": `
        import { createRef } from "react";
        import type { SlotProps } from "universal-slots/react";

        const anchorRef = createRef<HTMLAnchorElement>();
        const valid: SlotProps<"a"> = { ref: anchorRef, href: "/docs" };
        const invalid: SlotProps<"button"> = {
          // @ts-expect-error An anchor ref cannot be used for a button target.
          ref: anchorRef,
        };
        void valid;
        void invalid;
      `,
    },
    react18Pinned,
  );
  run("node", ["runtime.mjs"], react18Dir);
  typecheck(react18Dir);

  // Preact consumer verifies the public adapter without React installed.
  // VERIFY_PREACT_VERSION installs another Preact release, so the advertised
  // minimum (for example 11.0.0) can be checked, not only the locked version.
  const preact =
    process.env.VERIFY_PREACT_VERSION ?? readLockedCatalogVersion("preact");
  const jsdom = readLockedCatalogVersion("jsdom");
  const preactPinned = { ...pinned, preact, jsdom };
  const preactDir = await createConsumer(
    "preact",
    { preact, jsdom, typescript },
    {
      "runtime.mjs": `
        import { JSDOM } from "jsdom";
        import { h, render } from "preact";
        import { Slot } from "universal-slots/preact";

        let reactAvailable = false;
        try {
          import.meta.resolve("react");
          reactAvailable = true;
        } catch {
          // The Preact adapter must not require React.
        }
        if (reactAvailable) {
          throw new Error("React was unexpectedly installed in the Preact consumer.");
        }

        const dom = new JSDOM("<!doctype html><html><body></body></html>");
        globalThis.window = dom.window;
        globalThis.document = dom.window.document;
        const container = document.createElement("div");
        document.body.append(container);
        const calls = [];

        render(
          h(
            Slot,
            {
              className: "source-class",
              style: { color: "blue", padding: "4px" },
              onClick: () => calls.push("source"),
            },
            h(
              "button",
              {
                className: "target-class",
                style: { color: "red", margin: "2px" },
                onClick: () => calls.push("target"),
              },
              "consumer",
            ),
          ),
          container,
        );

        const button = container.querySelector("button");
        if (!button || button.className !== "source-class target-class") {
          throw new Error("Preact Slot class composition failed.");
        }
        if (button.style.color !== "red" || button.style.padding !== "4px") {
          throw new Error("Preact Slot style composition failed.");
        }
        button.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
        if (calls.join(",") !== "target,source") {
          throw new Error("Preact Slot event composition failed: " + calls.join(","));
        }

        render(null, container);
        dom.window.close();
      `,
      "consumer.ts": `
        import { h } from "preact";
        import { Slot } from "universal-slots/preact";
        import type { Ref } from "preact";
        import type {
          PreactCompositionProps,
          PreactEventKey,
          PreactTargetRef,
          SlotProps,
        } from "universal-slots/preact";

        type Equal<Left, Right> =
          (<Value>() => Value extends Left ? 1 : 2) extends
          (<Value>() => Value extends Right ? 1 : 2) ? true : false;
        type Expect<Value extends true> = Value;

        type Source = { className: string; style: string; onPress: (event: { x: number }) => void };
        type Target = { className?: string; style?: { color: string }; onPress: (event: { x: number }) => void };
        type Props = PreactCompositionProps<Source, Target>;
        type ClassAcceptsSignal = Expect<import("preact").Signalish<string | undefined> extends Props["className"] ? true : false>;
        type StyleAcceptsString = Expect<string extends Props["style"] ? true : false>;
        type StyleAcceptsSignal = Expect<import("preact").Signalish<string | import("preact").CSSProperties | undefined> extends Props["style"] ? true : false>;
        type EventKey = Expect<"onClick" extends PreactEventKey ? true : false>;
        type AnchorRef = Expect<Ref<HTMLAnchorElement> extends PreactTargetRef<"a"> ? true : false>;

        const props: SlotProps<"a"> = {
          href: "/docs",
          children: h("a", { href: "/docs" }, "docs"),
        };
        const wrongRef: SlotProps<"a"> = {
          // @ts-expect-error Anchor Slot refs must not accept a button ref.
          ref: null as unknown as Ref<HTMLButtonElement>,
        };
        // @ts-expect-error Preact class values are strings or signal-like strings.
        const invalidClass: Props["className"] = 42;
        // @ts-expect-error Preact style values are CSS strings, objects, or signals.
        const invalidStyle: Props["style"] = 42;

        void Slot;
        void props;
        void wrongRef;
        void invalidClass;
        void invalidStyle;
        type _Assertions = [ClassAcceptsSignal, StyleAcceptsString, StyleAcceptsSignal, EventKey, AnchorRef];
      `,
    },
    preactPinned,
  );
  run("node", ["runtime.mjs"], preactDir);
  typecheck(preactDir);

  // Vue consumer verifies the public adapter without React or Preact installed.
  // VERIFY_VUE_VERSION installs another Vue release, so the advertised minimum
  // (for example 3.5.0) can be checked, not only the locked version.
  const vue = process.env.VERIFY_VUE_VERSION ?? readLockedCatalogVersion("vue");
  const vuePinned = { ...pinned, vue, jsdom };
  const vueDir = await createConsumer(
    "vue",
    { vue, jsdom, typescript },
    {
      "runtime.mjs": `
        import { JSDOM } from "jsdom";

        for (const framework of ["react", "preact"]) {
          let available = false;
          try {
            import.meta.resolve(framework);
            available = true;
          } catch {
            // The Vue adapter must not require another framework.
          }
          if (available) {
            throw new Error(framework + " was unexpectedly installed in the Vue consumer.");
          }
        }

        // Vue's DOM renderer reads document when it loads, so install the DOM
        // globals before importing it.
        const dom = new JSDOM("<!doctype html><html><body></body></html>");
        for (const name of ["window", "document", "Node", "Element", "SVGElement", "HTMLElement"]) {
          globalThis[name] = dom.window[name];
        }
        const { createApp, createSSRApp, defineComponent, h, ref } = await import("vue");
        const { renderToString } = await import("vue/server-renderer");
        const { Slot, composeVNode } = await import("universal-slots/vue");

        const calls = [];
        const root = defineComponent({
          render: () =>
            h(
              Slot,
              {
                class: ["source-class"],
                style: { color: "blue", padding: "4px" },
                title: "source",
                onClick: () => calls.push("source"),
              },
              () =>
                h(
                  "button",
                  {
                    class: "target-class",
                    style: "color: red; margin: 2px",
                    title: "target",
                    onClick: () => calls.push("target"),
                  },
                  "consumer",
                ),
            ),
        });

        const container = document.createElement("div");
        document.body.append(container);
        const app = createApp(root);
        app.mount(container);
        const button = container.querySelector("button");
        if (!button || button.className !== "source-class target-class") {
          throw new Error("Vue Slot class composition failed.");
        }
        if (button.style.color !== "red" || button.style.padding !== "4px") {
          throw new Error("Vue Slot style composition failed.");
        }
        if (button.getAttribute("title") !== "target") {
          throw new Error("Vue Slot prop precedence failed.");
        }
        // Vue skips a listener for an event stamped no later than the moment it
        // was attached, so let the clock move past mounting first.
        await new Promise((resolve) => setTimeout(resolve, 2));
        button.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
        if (calls.join(",") !== "target,source") {
          throw new Error("Vue Slot event composition failed: " + calls.join(","));
        }
        app.unmount();

        const targetRef = ref(null);
        const sourceRef = ref(null);
        const refApp = createApp(
          defineComponent({
            render: () => composeVNode(h("a", { ref: targetRef }), { ref: sourceRef }),
          }),
        );
        refApp.mount(container);
        if (!targetRef.value || targetRef.value !== sourceRef.value) {
          throw new Error("Vue composeVNode ref composition failed.");
        }
        refApp.unmount();

        const html = await renderToString(createSSRApp(root));
        if (!html.includes('class="source-class target-class"') || !html.includes('title="target"')) {
          throw new Error("Vue Slot server rendering failed: " + html);
        }
        dom.window.close();
      `,
      "consumer.ts": `
        import { defineComponent, h, ref } from "vue";
        import { Slot, composeVNode, mergeVueProps } from "universal-slots/vue";
        import type {
          SlotProps,
          VueCompositionSource,
          VueEventKey,
          VueSlotCompositionOptions,
        } from "universal-slots/vue";
        import type { VNode } from "vue";

        type Expect<Value extends true> = Value;
        type EventKey = Expect<"onClick" extends VueEventKey ? true : false>;

        const options: VueSlotCompositionOptions = {
          eventPolicy: "skip-source-on-default-prevented",
          mergeClass: (source, target) => [source, target],
        };
        const element = ref<Element | null>(null);
        const source: VueCompositionSource = { class: "btn", ref: element };
        const composed: VNode = composeVNode(h("a"), source, options);
        const merged: Record<string, unknown> = mergeVueProps({ title: "s" }, { title: "t" });
        const Root = defineComponent({
          render: () => h(Slot, { composition: options, class: "btn" }, () => h("a")),
        });
        const slotProps: SlotProps = { composition: options };
        // @ts-expect-error eventPolicy accepts only the built-in policies.
        const invalid: VueSlotCompositionOptions = { eventPolicy: "first" };

        void composed;
        void merged;
        void Root;
        void invalid;
        void slotProps;
        type _Assertions = [EventKey];
      `,
    },
    vuePinned,
  );
  run("node", ["runtime.mjs"], vueDir);
  typecheck(vueDir);

  // Solid consumers: the adapter supports Solid 1.9 and 2.0 from one build and
  // imports nothing from Solid, so each version is checked on its own, without
  // React, Preact or Vue. VERIFY_SOLID1_VERSION installs another 1.9 release,
  // so the advertised minimum (1.9.0) can be checked.
  const solid2 = readLockedCatalogVersion("solid-js");
  const solidWeb = readLockedCatalogVersion("@solidjs/web");
  const solid2Dir = await createConsumer(
    "solid2",
    { "solid-js": solid2, "@solidjs/web": solidWeb, typescript },
    {
      "runtime.mjs": `
        for (const framework of ["react", "preact", "vue"]) {
          let available = false;
          try {
            import.meta.resolve(framework);
            available = true;
          } catch {
            // The Solid adapter must not require another framework.
          }
          if (available) {
            throw new Error(framework + " was unexpectedly installed in the Solid consumer.");
          }
        }

        // Node resolves Solid's server build, which renders without a DOM.
        const { renderToString, ssrElement } = await import("@solidjs/web");
        const { composeProps } = await import("universal-slots/solid");

        const calls = [];
        const props = composeProps(
          {
            class: ["source", { on: true }],
            style: "color: blue; padding: 4px",
            title: "source",
            "data-source": "1",
            onClick: () => calls.push("source"),
            ref: () => calls.push("source-ref"),
          },
          {
            class: "target",
            style: { color: "red" },
            title: "target",
            onClick: () => calls.push("target"),
            ref: () => calls.push("target-ref"),
          },
        );
        if (props.class !== "source on target") {
          throw new Error("Solid class composition failed: " + props.class);
        }
        if (props.title !== "target") throw new Error("Solid prop precedence failed.");
        props.onClick(new Event("click"));
        props.ref({});
        if (calls.join(",") !== "target,source,target-ref,source-ref") {
          throw new Error("Solid handler or ref composition failed: " + calls.join(","));
        }

        const skipped = [];
        const skip = composeProps(
          { onClick: () => skipped.push("source") },
          { onClick: (event) => event.preventDefault() },
          { eventPolicy: "skip-source-on-default-prevented" },
        );
        skip.onClick(new Event("click", { cancelable: true }));
        if (skipped.length !== 0) throw new Error("Solid skip-source policy failed.");

        const html = renderToString(() => ssrElement("button", props, "go", false));
        // Solid 1.9's server renderer adds a trailing space inside class.
        if (!/class="source on target ?"/.test(html)) {
          throw new Error("Solid server rendering has the wrong class: " + html);
        }
        for (const expected of ['title="target"', 'data-source="1"', "color:red", "padding:4px"]) {
          if (!html.includes(expected)) {
            throw new Error("Solid server rendering is missing " + expected + ": " + html);
          }
        }
      `,
      "consumer.ts": `
        import {
          composeProps,
          isSolidHandlerKey,
          mergeSolidClass,
          mergeSolidStyle,
        } from "universal-slots/solid";
        import type {
          SolidCompositionOptions,
          SolidEventKey,
          SolidProps,
        } from "universal-slots/solid";

        type Expect<Value extends true> = Value;
        type EventKey = Expect<"onClick" extends SolidEventKey ? true : false>;

        const options: SolidCompositionOptions = {
          eventPolicy: "skip-source-on-default-prevented",
          mergeClass: (source, target) => [source, target],
        };
        const composed: SolidProps = composeProps({ class: "a" }, { class: "b" }, options);
        const handler: boolean = isSolidHandlerKey("onClick");
        const className: unknown = mergeSolidClass("a", { b: true });
        const style: unknown = mergeSolidStyle("color: red", { padding: "4px" });
        // @ts-expect-error eventPolicy accepts only the built-in policies.
        const invalid: SolidCompositionOptions = { eventPolicy: "first" };

        void composed;
        void handler;
        void className;
        void style;
        void invalid;
        type _Assertions = [EventKey];
      `,
    },
    { ...pinned, "solid-js": solid2, "@solidjs/web": solidWeb },
  );
  run("node", ["runtime.mjs"], solid2Dir);
  typecheck(solid2Dir);

  const solid1 =
    process.env.VERIFY_SOLID1_VERSION ??
    readLockedCatalogVersion("solid-js", "solid1");
  const solid1Dir = await createConsumer(
    "solid1",
    { "solid-js": solid1, typescript },
    {
      "runtime.mjs": `
        for (const framework of ["react", "preact", "vue"]) {
          let available = false;
          try {
            import.meta.resolve(framework);
            available = true;
          } catch {
            // The Solid adapter must not require another framework.
          }
          if (available) {
            throw new Error(framework + " was unexpectedly installed in the Solid consumer.");
          }
        }

        // Node resolves Solid's server build, which renders without a DOM.
        const { renderToString, ssrElement } = await import("solid-js/web");
        const { composeProps } = await import("universal-slots/solid");

        const calls = [];
        const props = composeProps(
          {
            class: ["source", { on: true }],
            style: "color: blue; padding: 4px",
            title: "source",
            "data-source": "1",
            onClick: () => calls.push("source"),
            ref: () => calls.push("source-ref"),
          },
          {
            class: "target",
            style: { color: "red" },
            title: "target",
            onClick: () => calls.push("target"),
            ref: () => calls.push("target-ref"),
          },
        );
        if (props.class !== "source on target") {
          throw new Error("Solid class composition failed: " + props.class);
        }
        if (props.title !== "target") throw new Error("Solid prop precedence failed.");
        props.onClick(new Event("click"));
        props.ref({});
        if (calls.join(",") !== "target,source,target-ref,source-ref") {
          throw new Error("Solid handler or ref composition failed: " + calls.join(","));
        }

        const skipped = [];
        const skip = composeProps(
          { onClick: () => skipped.push("source") },
          { onClick: (event) => event.preventDefault() },
          { eventPolicy: "skip-source-on-default-prevented" },
        );
        skip.onClick(new Event("click", { cancelable: true }));
        if (skipped.length !== 0) throw new Error("Solid skip-source policy failed.");

        const html = renderToString(() => ssrElement("button", props, "go", false));
        // Solid 1.9's server renderer adds a trailing space inside class.
        if (!/class="source on target ?"/.test(html)) {
          throw new Error("Solid server rendering has the wrong class: " + html);
        }
        for (const expected of ['title="target"', 'data-source="1"', "color:red", "padding:4px"]) {
          if (!html.includes(expected)) {
            throw new Error("Solid server rendering is missing " + expected + ": " + html);
          }
        }
      `,
      "consumer.ts": `
        import {
          composeProps,
          isSolidHandlerKey,
          mergeSolidClass,
          mergeSolidStyle,
        } from "universal-slots/solid";
        import type {
          SolidCompositionOptions,
          SolidEventKey,
          SolidProps,
        } from "universal-slots/solid";

        type Expect<Value extends true> = Value;
        type EventKey = Expect<"onClick" extends SolidEventKey ? true : false>;

        const options: SolidCompositionOptions = {
          eventPolicy: "skip-source-on-default-prevented",
          mergeClass: (source, target) => [source, target],
        };
        const composed: SolidProps = composeProps({ class: "a" }, { class: "b" }, options);
        const handler: boolean = isSolidHandlerKey("onClick");
        const className: unknown = mergeSolidClass("a", { b: true });
        const style: unknown = mergeSolidStyle("color: red", { padding: "4px" });
        // @ts-expect-error eventPolicy accepts only the built-in policies.
        const invalid: SolidCompositionOptions = { eventPolicy: "first" };

        void composed;
        void handler;
        void className;
        void style;
        void invalid;
        type _Assertions = [EventKey];
      `,
    },
    { ...pinned, "solid-js": solid1 },
  );
  run("node", ["runtime.mjs"], solid1Dir);
  typecheck(solid1Dir);

  // Svelte consumers: the latest Svelte and the supported minimum, 5.33.5.
  // The adapter imports nothing from Svelte; each consumer compiles a real
  // component with its own compiler and renders it with svelte/server.
  async function verifySvelte(name, svelte) {
    const directory = await createConsumer(
      name,
      { svelte, typescript },
      {
        "Target.svelte": `
<script>
  import { composeProps } from "universal-slots/svelte";

  const source = {
    class: ["source", { on: true }],
    style: "color: blue; padding: 4px",
    title: "source",
    "data-source": "1",
    onclick: () => {},
  };
  const own = { class: "target", style: { color: "red" }, title: "target" };
</script>

<button {...composeProps(source, own)}>go</button>
`,
        "runtime.mjs": `
          import { readFile, writeFile } from "node:fs/promises";

          for (const framework of ["react", "preact", "vue", "solid-js", "lit"]) {
            let available = false;
            try {
              import.meta.resolve(framework);
              available = true;
            } catch {
              // The Svelte adapter must not require another framework.
            }
            if (available) {
              throw new Error(framework + " was unexpectedly installed in the Svelte consumer.");
            }
          }

          const { VERSION, compile } = await import("svelte/compiler");
          if (VERSION !== ${JSON.stringify(svelte)}) {
            throw new Error("Expected Svelte ${svelte}, found " + VERSION);
          }
          const { composeProps } = await import("universal-slots/svelte");

          const calls = [];
          const sourceAttach = Symbol("@attach");
          const targetAttach = Symbol("@attach");
          const props = composeProps(
            {
              class: ["source", { on: true }],
              style: "color: blue; padding: 4px",
              title: "source",
              onclick: () => calls.push("source"),
              onClick: "camel",
              [sourceAttach]: () => {},
            },
            {
              class: "target",
              style: { color: "red" },
              title: "target",
              onclick: () => calls.push("target"),
              [targetAttach]: () => {},
            },
          );
          if (props.class !== "source on target") {
            throw new Error("Svelte class composition failed: " + props.class);
          }
          if (props.style !== "color: red; padding: 4px") {
            throw new Error("Svelte style composition failed: " + props.style);
          }
          if (props.title !== "target") throw new Error("Svelte prop precedence failed.");
          if (props.onClick !== "camel") throw new Error("Svelte kept onClick as a handler.");
          props.onclick(new Event("click"));
          if (calls.join(",") !== "target,source") {
            throw new Error("Svelte handler composition failed: " + calls.join(","));
          }
          if (!(sourceAttach in props) || !(targetAttach in props)) {
            throw new Error("Svelte attachment keys were not kept.");
          }

          const skipped = [];
          const skip = composeProps(
            { onclick: () => skipped.push("source") },
            { onclick: (event) => event.preventDefault() },
            { eventPolicy: "skip-source-on-default-prevented" },
          );
          skip.onclick(new Event("click", { cancelable: true }));
          if (skipped.length !== 0) throw new Error("Svelte skip-source policy failed.");

          // Server rendering of a compiled component that spreads the composition.
          const { js } = compile(await readFile("Target.svelte", "utf8"), {
            filename: "Target.svelte",
            generate: "server",
          });
          await writeFile("Target.server.js", js.code);
          const { render } = await import("svelte/server");
          const { default: Target } = await import("./Target.server.js");
          const { body } = render(Target);
          for (const expected of [
            'class="source on target"',
            'title="target"',
            'data-source="1"',
            "color: red",
            "padding: 4px",
          ]) {
            if (!body.includes(expected)) {
              throw new Error("Svelte server rendering is missing " + expected + ": " + body);
            }
          }
          if (body.includes("onclick")) {
            throw new Error("Svelte server rendering wrote a handler: " + body);
          }
        `,
        "consumer.ts": `
          import {
            composeProps,
            isSvelteHandlerKey,
            mergeSvelteClass,
            mergeSvelteStyle,
          } from "universal-slots/svelte";
          import type {
            SvelteCompositionOptions,
            SvelteEventKey,
            SvelteProps,
          } from "universal-slots/svelte";

          type Expect<Value extends true> = Value;
          type Lowercase = Expect<"onclick" extends SvelteEventKey ? true : false>;
          type CamelCase = Expect<"onClick" extends SvelteEventKey ? false : true>;

          const options: SvelteCompositionOptions = {
            eventPolicy: "skip-source-on-default-prevented",
            mergeClass: (source, target) => [source, target],
          };
          const attach = Symbol("@attach");
          const composed: SvelteProps = composeProps(
            { class: "a", [attach]: () => {} },
            { class: "b" },
            options,
          );
          const handler: boolean = isSvelteHandlerKey("onclick");
          const className: unknown = mergeSvelteClass("a", { b: true });
          const style: unknown = mergeSvelteStyle("color: red", { padding: "4px" });
          // @ts-expect-error eventPolicy accepts only the built-in policies.
          const invalid: SvelteCompositionOptions = { eventPolicy: "first" };

          void composed;
          void handler;
          void className;
          void style;
          void invalid;
          type _Assertions = [Lowercase, CamelCase];
        `,
      },
      { ...pinned, svelte },
    );
    run("node", ["runtime.mjs"], directory);
    typecheck(directory);
  }
  await verifySvelte("svelte", readLockedCatalogVersion("svelte"));
  await verifySvelte(
    "svelte-floor",
    readLockedCatalogVersion("svelte", "svelte-floor"),
  );

  // Lit consumers: the latest Lit and the supported minimum, 3.0.0. lit@3.0.0
  // depends on its siblings with caret ranges, so all four Lit packages are
  // pinned. The directive imports Lit; the controller must not. The latest
  // consumer also renders the directive with @lit-labs/ssr, which needs
  // lit ^3.1.2.
  async function verifyLit(name, catalog, serverRendering) {
    const lit = {
      lit: readLockedCatalogVersion("lit", catalog),
      "lit-html": readLockedCatalogVersion("lit-html", catalog),
      "lit-element": readLockedCatalogVersion("lit-element", catalog),
      "@lit/reactive-element": readLockedCatalogVersion(
        "@lit/reactive-element",
        catalog,
      ),
    };
    const ssr = serverRendering
      ? { "@lit-labs/ssr": readLockedCatalogVersion("@lit-labs/ssr") }
      : {};
    const directory = await createConsumer(
      name,
      { ...lit, ...ssr, typescript },
      {
        "runtime.mjs": `
          import { readFile } from "node:fs/promises";
          import { fileURLToPath } from "node:url";

          for (const framework of ["react", "preact", "vue", "solid-js", "svelte"]) {
            let available = false;
            try {
              import.meta.resolve(framework);
              available = true;
            } catch {
              // The Lit adapter must not require another framework.
            }
            if (available) {
              throw new Error(framework + " was unexpectedly installed in the Lit consumer.");
            }
          }

          const { compose, SlotComposition } = await import("universal-slots/lit");
          if (typeof compose !== "function" || typeof SlotComposition !== "function") {
            throw new Error("The Lit adapter's exports are missing.");
          }
          if (JSON.stringify(globalThis.litHtmlVersions) !== JSON.stringify([${JSON.stringify(lit["lit-html"])}])) {
            throw new Error("Expected one lit-html ${lit["lit-html"]}, found " + globalThis.litHtmlVersions);
          }

          // The controller has no runtime import from Lit, and both modules
          // reach lib/dom through the package's one copy.
          const entry = fileURLToPath(import.meta.resolve("universal-slots/lit"));
          const directory = entry.slice(0, entry.lastIndexOf("/") + 1);
          const controller = await readFile(directory + "slot-composition.js", "utf8");
          if (/from\\s+["']lit/.test(controller)) {
            throw new Error("The Lit controller imports Lit at runtime.");
          }
          if (!controller.includes('from "universal-slots/web"')) {
            throw new Error("The Lit controller does not import universal-slots/web.");
          }
          const directive = await readFile(directory + "compose.js", "utf8");
          if (!directive.includes('from "../dom/index.js"')) {
            throw new Error("The Lit directive does not import the packaged lib/dom.");
          }

          if (${JSON.stringify(serverRendering)}) {
            const { html } = await import("lit");
            const { render } = await import("@lit-labs/ssr");
            const { collectResultSync } = await import("@lit-labs/ssr/lib/render-result.js");
            const markup = collectResultSync(
              render(html\`<a class="own" \${compose({ class: "src", attrs: { title: "src" } })}>P</a>\`),
            );
            // Server rendering is declared unsupported: the markup is the
            // target's own, and the contributions apply on hydration.
            if (!markup.includes('class="own"') || markup.includes("src")) {
              throw new Error("Lit server rendering wrote contributions: " + markup);
            }
          }
        `,
        "consumer.ts": `
          import { html, LitElement } from "lit";
          import { compose, SlotComposition } from "universal-slots/lit";
          import type {
            ComposeElementOptions,
            DomCompositionLayer,
            SlotCompositionOptions,
          } from "universal-slots/lit";

          const layer: DomCompositionLayer = {
            attrs: { role: "button", "aria-pressed": false },
            class: "btn",
            style: { paddingInline: "1rem" },
            on: { click: (event) => void event.clientX },
          };
          const options: ComposeElementOptions = {
            eventPolicy: "skip-source-on-default-prevented",
          };
          // @ts-expect-error eventPolicy accepts only the built-in policies.
          const invalid: ComposeElementOptions = { eventPolicy: "first" };

          class XButton extends LitElement {
            static override properties = { intent: {} };
            declare intent: string;
            readonly composition = new SlotComposition(
              this,
              () => ({ class: "btn btn--" + this.intent }),
              { onInvalidTarget: (error) => void error.message } satisfies SlotCompositionOptions,
            );

            protected override render() {
              return html\`<slot></slot>\`;
            }
          }

          const target: Element | undefined = new XButton().composition.target;
          const template = html\`<a href="/p" \${compose(layer, options)}>P</a>\`;

          void target;
          void template;
          void invalid;
        `,
      },
      { ...pinned, ...lit, ...ssr },
    );
    run("node", ["runtime.mjs"], directory);
    typecheck(directory);
  }
  await verifyLit("lit", "default", true);
  await verifyLit("lit-floor", "lit-floor", false);

  // Web Components consumer: no framework installed. jsdom provides the DOM
  // for a smoke check; real-browser behavior is covered by pnpm test:browser.
  const webPinned = { ...pinned, jsdom };
  const webDir = await createConsumer(
    "web",
    { jsdom, typescript },
    {
      "runtime.mjs": `
        import { JSDOM } from "jsdom";

        for (const framework of ["react", "preact", "vue", "solid-js", "svelte", "lit"]) {
          let available = false;
          try {
            import.meta.resolve(framework);
            available = true;
          } catch {
            // The Web Components adapter must not require a framework.
          }
          if (available) {
            throw new Error(framework + " was unexpectedly installed in the Web consumer.");
          }
        }

        const dom = new JSDOM("<!doctype html><html><body></body></html>");
        for (const name of ["window", "document", "MutationObserver", "AbortController", "Node"]) {
          globalThis[name] = dom.window[name];
        }
        const { composeElement, composeSlottedChild } = await import("universal-slots/web");

        const button = document.createElement("button");
        button.className = "target-class";
        button.style.color = "red";
        document.body.append(button);
        const calls = [];
        button.addEventListener("click", () => calls.push("target"));

        const handle = composeElement(button, {
          attrs: { title: "source", "aria-pressed": false },
          class: "source-class",
          style: { color: "blue", padding: "4px" },
          on: { click: () => calls.push("source") },
        });
        if (button.getAttribute("class") !== "source-class target-class") {
          throw new Error("Web class composition failed.");
        }
        if (button.style.color !== "red" || button.style.padding !== "4px") {
          throw new Error("Web style composition failed.");
        }
        if (button.getAttribute("aria-pressed") !== "false") {
          throw new Error("Web attribute composition failed.");
        }
        button.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
        if (calls.join(",") !== "target,source") {
          throw new Error("Web event composition failed: " + calls.join(","));
        }
        handle.dispose();
        if (button.getAttribute("class") !== "target-class" || button.hasAttribute("title")) {
          throw new Error("Web composition cleanup failed.");
        }

        const host = document.createElement("div");
        const anchor = document.createElement("a");
        host.append(anchor);
        const slotted = composeSlottedChild(host, { attrs: { role: "button" } });
        if (slotted.target !== anchor || anchor.getAttribute("role") !== "button") {
          throw new Error("Web slotted composition failed.");
        }
        slotted.dispose();
        dom.window.close();
      `,
      "consumer.ts": `
        import { composeElement, composeSlottedChild } from "universal-slots/web";
        import type {
          CompositionHandle,
          DomCompositionLayer,
          SlottedComposition,
        } from "universal-slots/web";

        declare const element: HTMLElement;

        const layer: DomCompositionLayer = {
          attrs: { role: "button", "aria-pressed": false },
          props: { config: { size: "lg" } },
          class: "btn",
          style: { paddingInline: "1rem" },
          on: { click: (event) => void event.clientX, "custom-press": (event) => void event.type },
          order: 1,
        };
        const invalid: DomCompositionLayer = {
          // @ts-expect-error Attribute contributions are primitives.
          attrs: { "data-config": { size: "lg" } },
        };
        const handle: CompositionHandle = composeElement(element, layer, {
          eventPolicy: "skip-source-on-default-prevented",
        });
        const slotted: SlottedComposition = composeSlottedChild(element, layer);

        void handle;
        void slotted;
        void invalid;
      `,
    },
    webPinned,
  );
  run("node", ["runtime.mjs"], webDir);
  typecheck(webDir);

  console.log(
    "\nPacked package passed Core-only, React, Preact, Vue, Solid 1.9 and 2.0, Svelte latest and 5.33.5, Lit latest and 3.0.0, and Web runtime/declaration checks.",
  );
} finally {
  await Promise.all(
    directories.map((directory) =>
      rm(directory, { recursive: true, force: true }),
    ),
  );
}
