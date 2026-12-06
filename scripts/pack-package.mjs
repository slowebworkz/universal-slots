import { spawnSync } from "node:child_process";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { exit } from "node:process";
import { fileURLToPath, URL } from "node:url";

import {
  copyToHandoff,
  findPackageTarball,
  removePackageTarballs,
} from "./package-artifacts.mjs";

const rootDir = fileURLToPath(new URL("../", import.meta.url));
const packageDir = join(rootDir, "packages/universal-slots");
const artifactDir = join(rootDir, "artifacts");

for (const entrypoint of [
  "core/index.js",
  "core/index.d.ts",
  "react/index.js",
  "react/index.d.ts",
  "preact/index.js",
  "preact/index.d.ts",
  "vue/index.js",
  "vue/index.d.ts",
  "solid/index.js",
  "solid/index.d.ts",
  "svelte/index.js",
  "svelte/index.d.ts",
  "web/index.js",
  "web/index.d.ts",
  "lit/index.js",
  "lit/index.d.ts",
]) {
  await readFile(join(packageDir, "dist", entrypoint)).catch(() => {
    throw new Error(
      `Missing dist/${entrypoint}. Run the package build before packing.`,
    );
  });
}

await mkdir(artifactDir, { recursive: true });
await removePackageTarballs(rootDir);

const result = spawnSync("pnpm", ["pack", "--pack-destination", artifactDir], {
  cwd: packageDir,
  stdio: "inherit",
});
if (result.error) throw result.error;
if (result.status !== 0) exit(result.status ?? 1);

const tarballPath = await findPackageTarball(rootDir);
const listing = spawnSync("tar", ["-tzf", tarballPath], {
  encoding: "utf8",
});
if (listing.error) throw listing.error;
if (listing.status !== 0) {
  throw new Error(`Unable to inspect package tarball: ${listing.stderr}`);
}

const files = listing.stdout.split(/\r?\n/).filter(Boolean);
const required = [
  "package/package.json",
  "package/LICENSE",
  "package/README.md",
  "package/dist/core/index.js",
  "package/dist/core/index.d.ts",
  "package/dist/react/index.js",
  "package/dist/react/index.d.ts",
  "package/dist/preact/index.js",
  "package/dist/preact/index.d.ts",
  "package/dist/vue/index.js",
  "package/dist/vue/index.d.ts",
  "package/dist/solid/index.js",
  "package/dist/solid/index.d.ts",
  "package/dist/svelte/index.js",
  "package/dist/svelte/index.d.ts",
  "package/dist/web/index.js",
  "package/dist/web/index.d.ts",
  "package/dist/lit/index.js",
  "package/dist/lit/index.d.ts",
];
for (const file of required) {
  if (!files.includes(file)) {
    throw new Error(`Packed package is missing ${file}.`);
  }
}

const allowedPrefixes = ["package/dist/"];
const allowedFiles = new Set([
  "package/package.json",
  "package/LICENSE",
  "package/README.md",
  "package/docs/design/polymorphic-composition.md",
  "package/docs/design/react-slot-semantics.md",
  "package/docs/design/typescript-composition.md",
  "package/docs/design/preact-slot-semantics.md",
  "package/docs/design/vue-slot-semantics.md",
  "package/docs/design/solid-slot-semantics.md",
  "package/docs/design/svelte-slot-semantics.md",
  "package/docs/design/web-components-slot-semantics.md",
  "package/docs/design/lit-slot-semantics.md",
]);
const unexpected = files.filter(
  (file) =>
    !file.endsWith("/") &&
    !allowedFiles.has(file) &&
    !allowedPrefixes.some((prefix) => file.startsWith(prefix)),
);
if (unexpected.length > 0) {
  throw new Error(`Unexpected files in package: ${unexpected.join(", ")}`);
}

const packedManifestResult = spawnSync(
  "tar",
  ["-xOzf", tarballPath, "package/package.json"],
  { encoding: "utf8" },
);
if (packedManifestResult.error) throw packedManifestResult.error;
if (packedManifestResult.status !== 0) {
  throw new Error(
    `Unable to read packed package manifest: ${packedManifestResult.stderr}`,
  );
}
const packedManifest = JSON.parse(packedManifestResult.stdout);
for (const section of [
  "dependencies",
  "optionalDependencies",
  "peerDependencies",
]) {
  for (const [name, version] of Object.entries(packedManifest[section] ?? {})) {
    if (/^(workspace:|catalog:|link:|file:)/.test(version)) {
      throw new Error(
        `Packed dependency ${name} has unresolved protocol ${version}.`,
      );
    }
  }
}
for (const exportTargets of Object.values(packedManifest.exports ?? {})) {
  for (const target of Object.values(exportTargets)) {
    if (typeof target !== "string") continue;
    const archivePath = `package/${target.replace(/^\.\//, "")}`;
    if (!files.includes(archivePath)) {
      throw new Error(`Packed export target is missing: ${target}`);
    }
  }
}

console.log(`\nLocal package artifact: ${tarballPath}`);

const handoffPath = await copyToHandoff(tarballPath);
if (handoffPath !== undefined) {
  console.log(
    `Copied for local consumers: ${handoffPath} (set UNIVERSAL_SLOTS_HANDOFF_DIR= to disable)`,
  );
}
