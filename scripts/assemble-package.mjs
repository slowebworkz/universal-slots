import {
  copyFile,
  cp,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { fileURLToPath, URL } from "node:url";

const rootDir = fileURLToPath(new URL("../", import.meta.url));
const packageDir = join(rootDir, "packages/universal-slots");
const distDir = join(packageDir, "dist");
const workspaces = [
  { name: "core", source: join(rootDir, "lib/core/dist") },
  { name: "adapter-utils", source: join(rootDir, "lib/adapter-utils/dist") },
  { name: "react", source: join(rootDir, "implementations/react/dist") },
  { name: "preact", source: join(rootDir, "implementations/preact/dist") },
  { name: "vue", source: join(rootDir, "implementations/vue/dist") },
  { name: "solid", source: join(rootDir, "implementations/solid/dist") },
  { name: "svelte", source: join(rootDir, "implementations/svelte/dist") },
  { name: "dom", source: join(rootDir, "lib/dom/dist") },
  { name: "web", source: join(rootDir, "implementations/web-components/dist") },
  { name: "lit", source: join(rootDir, "implementations/lit/dist") },
];

// Private workspaces have no export-map entry. Public code reaches them
// through a relative path inside the published `dist` tree.
const privateWorkspaces = {
  "@universal-slots/adapter-utils": join(distDir, "adapter-utils", "index.js"),
  "@universal-slots/dom": join(distDir, "dom", "index.js"),
};

async function listFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await listFiles(path)));
    else files.push(path);
  }
  return files;
}

await rm(distDir, { recursive: true, force: true });
await mkdir(distDir, { recursive: true });

for (const workspace of workspaces) {
  const entrypoints = ["index.js", "index.d.ts"];
  for (const entrypoint of entrypoints) {
    await readFile(join(workspace.source, entrypoint)).catch(() => {
      throw new Error(
        `Missing ${workspace.name} build output ${entrypoint}; build the workspace first.`,
      );
    });
  }

  await cp(workspace.source, join(distDir, workspace.name), {
    recursive: true,
  });
}

// Internal workspaces are developed against private package names. Rewrite
// those specifiers in emitted JavaScript and declarations. Core is public, so
// it maps to the root export map's self-reference. Private workspaces map to a
// relative path (see `privateWorkspaces`).
for (const workspace of [
  "adapter-utils",
  "react",
  "preact",
  "vue",
  "solid",
  "svelte",
  "dom",
  "web",
  "lit",
]) {
  const files = await listFiles(join(distDir, workspace));
  for (const path of files) {
    if (!/\.(?:js|mjs|cjs|d\.ts)$/.test(path)) continue;
    const source = await readFile(path, "utf8");
    // Web is public too: the Lit adapter reaches it through `universal-slots/web`,
    // so both share one lib/dom instance.
    let output = source
      .replaceAll("@universal-slots/core", "universal-slots/core")
      .replaceAll("@universal-slots/web-components", "universal-slots/web");
    for (const [specifier, entry] of Object.entries(privateWorkspaces)) {
      const relativeEntry = relative(dirname(path), entry)
        .split("\\")
        .join("/");
      output = output.replaceAll(
        specifier,
        relativeEntry.startsWith(".") ? relativeEntry : `./${relativeEntry}`,
      );
    }
    if (output !== source) await writeFile(path, output);
  }
}

// `pnpm pack` only includes files inside the package directory, so stage the
// repository-level files listed in the package manifest's `files` field.
const manifest = JSON.parse(
  await readFile(join(packageDir, "package.json"), "utf8"),
);
for (const file of manifest.files) {
  if (file === "dist") continue;
  const target = join(packageDir, file);
  await mkdir(dirname(target), { recursive: true });
  await copyFile(join(rootDir, file), target);
}

const emittedFiles = await listFiles(distDir);
for (const path of emittedFiles) {
  if (!/\.(?:js|mjs|cjs|d\.ts)$/.test(path)) continue;
  const source = await readFile(path, "utf8");
  if (
    source.includes("@universal-slots/core") ||
    source.includes("@universal-slots/adapter-utils") ||
    source.includes("@universal-slots/dom") ||
    source.includes("@universal-slots/web-components") ||
    source.includes("@universal-slots/vue") ||
    source.includes("@universal-slots/solid") ||
    source.includes("@universal-slots/svelte") ||
    source.includes("@universal-slots/lit") ||
    /(?:workspace:|catalog:|link:|file:)/.test(source)
  ) {
    throw new Error(
      `Unresolved workspace reference in ${relative(rootDir, path)}.`,
    );
  }
}

console.log(
  "\nAssembled public package outputs in packages/universal-slots/dist (core, react, preact, vue, solid, svelte, web, lit, and private adapter-utils and dom).",
);
