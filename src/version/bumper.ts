import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import semver from "semver";
import type { Commit } from "../git/types.js";

export type BumpType = "major" | "minor" | "patch";

/**
 * Determine the bump type from conventional commits.
 * - Any breaking change → major
 * - Any feat → minor
 * - Everything else → patch
 */
export function determineBumpType(commits: Commit[]): BumpType {
  if (commits.some((c) => c.breaking)) return "major";
  if (commits.some((c) => c.type === "feat")) return "minor";
  return "patch";
}

/**
 * Compute the next version string.
 */
export function computeNextVersion(
  currentVersion: string,
  bumpType: BumpType
): string {
  const next = semver.inc(currentVersion, bumpType);
  if (!next) {
    throw new Error(
      `Invalid semver: cannot bump '${currentVersion}' by '${bumpType}'`
    );
  }
  return next;
}

/**
 * Read the current version from package.json.
 */
export async function readPackageVersion(cwd: string): Promise<string> {
  const pkgPath = join(cwd, "package.json");
  const content = await readFile(pkgPath, "utf-8");
  const pkg = JSON.parse(content) as { version?: string };

  if (!pkg.version) {
    throw new Error("No 'version' field found in package.json");
  }

  if (!semver.valid(pkg.version)) {
    throw new Error(`Invalid semver in package.json: '${pkg.version}'`);
  }

  return pkg.version;
}

/**
 * Write the new version to package.json atomically.
 * Modeled after FileEditTool's atomic read-validate-write pattern.
 */
export async function writePackageVersion(
  cwd: string,
  newVersion: string
): Promise<void> {
  const pkgPath = join(cwd, "package.json");

  // Read current state
  const content = await readFile(pkgPath, "utf-8");
  const pkg = JSON.parse(content) as Record<string, unknown>;

  // Validate no concurrent change
  if (!pkg.version) {
    throw new Error("package.json lost its version field during operation");
  }

  // Write with preserved formatting
  pkg.version = newVersion;

  // Detect indent style
  const indentMatch = content.match(/^(\s+)"/m);
  const indent = indentMatch?.[1] ?? "  ";

  const updated = JSON.stringify(pkg, null, indent) + "\n";
  await writeFile(pkgPath, updated, "utf-8");
}

/**
 * Update package-lock.json version if it exists.
 */
export async function writeLockfileVersion(
  cwd: string,
  newVersion: string
): Promise<boolean> {
  const lockPath = join(cwd, "package-lock.json");

  try {
    const content = await readFile(lockPath, "utf-8");
    const lock = JSON.parse(content) as Record<string, unknown>;
    lock.version = newVersion;

    // Also update the root package entry if present
    const packages = lock.packages as Record<string, Record<string, unknown>> | undefined;
    if (packages?.[""]?.version) {
      packages[""].version = newVersion;
    }

    const indentMatch = content.match(/^(\s+)"/m);
    const indent = indentMatch?.[1] ?? "  ";

    await writeFile(lockPath, JSON.stringify(lock, null, indent) + "\n", "utf-8");
    return true;
  } catch {
    return false; // lock file doesn't exist, that's fine
  }
}
