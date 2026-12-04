import { existsSync } from "node:fs";
import { copyFile, readFile, readdir, rename, rm } from "node:fs/promises";
import { basename, join } from "node:path";
import { env, pid } from "node:process";

/**
 * Local consumers (such as a Praxis Kit checkout) install the packed tarball
 * from this shared folder. It is only a copy target: `artifacts/` stays the
 * canonical output that the other scripts and CI read.
 */
const DEFAULT_HANDOFF_DIR = "/Users/Shared/tmp";

/**
 * The folder to copy packed tarballs into, or `undefined` for none.
 * `UNIVERSAL_SLOTS_HANDOFF_DIR` overrides the default; an empty value disables
 * the copy. Without it, the default folder is used only when it exists.
 */
export function handoffDir() {
  const override = env.UNIVERSAL_SLOTS_HANDOFF_DIR;
  if (override !== undefined) return override === "" ? undefined : override;
  return existsSync(DEFAULT_HANDOFF_DIR) ? DEFAULT_HANDOFF_DIR : undefined;
}

/**
 * Copy a tarball into the handoff folder, returning the copy's path. The copy
 * is written under a temporary name and renamed, so a consumer never reads a
 * partial file. Nothing in the handoff folder is ever deleted.
 */
export async function copyToHandoff(tarball) {
  const dir = handoffDir();
  if (dir === undefined) return undefined;
  if (!existsSync(dir)) {
    throw new Error(
      `UNIVERSAL_SLOTS_HANDOFF_DIR points to a missing folder: ${dir}`,
    );
  }
  const destination = join(dir, basename(tarball));
  const temporary = `${destination}.${pid}.tmp`;
  try {
    await copyFile(tarball, temporary);
    await rename(temporary, destination);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
  return destination;
}

const manifestPath = (rootDir) =>
  join(rootDir, "packages/universal-slots/package.json");

export async function removePackageTarballs(rootDir) {
  const manifest = JSON.parse(await readFile(manifestPath(rootDir), "utf8"));
  const artifactDir = join(rootDir, "artifacts");
  const prefix = `${manifest.name}-`;
  const entries = await readdir(artifactDir).catch((error) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });

  await Promise.all(
    entries
      .filter((name) => name.startsWith(prefix) && name.endsWith(".tgz"))
      .map((name) => rm(join(artifactDir, name), { force: true })),
  );
}

export async function findPackageTarball(rootDir) {
  const manifest = JSON.parse(await readFile(manifestPath(rootDir), "utf8"));
  const artifactDir = join(rootDir, "artifacts");
  const prefix = `${manifest.name}-`;
  const entries = await readdir(artifactDir).catch((error) => {
    if (error.code === "ENOENT") {
      throw new Error(`Missing ${artifactDir}. Run pnpm run pack first.`);
    }
    throw error;
  });
  const artifacts = entries.filter(
    (name) => name.startsWith(prefix) && name.endsWith(".tgz"),
  );

  if (artifacts.length !== 1) {
    throw new Error(
      `Expected exactly one ${prefix}*.tgz artifact; found ${artifacts.length}.`,
    );
  }

  return join(artifactDir, artifacts[0]);
}
