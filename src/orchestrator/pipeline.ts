import { writeFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import ora from "ora";

import {
  getLatestTag,
  getCommitsSinceTag,
  getCurrentBranch,
  createBranch,
  checkoutBranch,
  stageFiles,
  commit,
  createTag,
  pushBranch,
  pushTags,
  hasUncommittedChanges,
  fetchRemote,
} from "../git/index.js";
import { generateChangelog, generateChangelogForPR } from "../changelog/index.js";
import {
  determineBumpType,
  computeNextVersion,
  readPackageVersion,
  writePackageVersion,
  writeLockfileVersion,
} from "../version/index.js";
import { checkGhCli, createPullRequest, prExists } from "../pr/index.js";
import { log } from "../utils/logger.js";
import type { ReleaseConfig } from "./config.js";

export interface ReleaseResult {
  version: string;
  tag: string;
  branch: string;
  changelog: string;
  prUrl?: string;
  prNumber?: number;
  dryRun: boolean;
  commitCount: number;
}

export async function runReleasePipeline(
  config: ReleaseConfig
): Promise<ReleaseResult> {
  const { repoPath, baseBranch, branchPrefix, tagPrefix, remote } = config;
  const spinner = ora();

  // ── Step 1: Validate state ──────────────────────────────────────
  spinner.start("Checking repository state...");

  const dirty = await hasUncommittedChanges(repoPath);
  if (dirty) {
    spinner.fail("Repository has uncommitted changes. Commit or stash first.");
    throw new Error("Dirty working tree");
  }

  const branchInfo = await getCurrentBranch(repoPath);
  if (branchInfo.current !== baseBranch) {
    spinner.fail(
      `Not on '${baseBranch}' branch (current: '${branchInfo.current}'). Checkout '${baseBranch}' first.`
    );
    throw new Error(`Not on ${baseBranch}`);
  }

  spinner.succeed("Repository is clean and on base branch");

  // ── Step 2: Fetch and get latest tag ────────────────────────────
  spinner.start("Fetching remote and reading tags...");

  await fetchRemote(repoPath, remote);
  const latestTag = await getLatestTag(repoPath);
  const previousTag = latestTag?.tag ?? null;

  spinner.succeed(
    latestTag
      ? `Latest tag: ${latestTag.tag} (${latestTag.date.split("T")[0]})`
      : "No previous tags found — this will be the first release"
  );

  // ── Step 3: Gather commits ──────────────────────────────────────
  spinner.start("Analyzing commits...");

  const commits = await getCommitsSinceTag(repoPath, previousTag);

  if (commits.length === 0) {
    spinner.info("No new commits since last tag. Nothing to release.");
    return {
      version: latestTag?.version ?? "0.0.0",
      tag: previousTag ?? "none",
      branch: baseBranch,
      changelog: "",
      dryRun: config.dryRun,
      commitCount: 0,
    };
  }

  const bumpType = determineBumpType(commits);
  spinner.succeed(
    `Found ${commits.length} commit(s) → bump type: ${bumpType}`
  );

  // ── Step 4: Compute next version ───────────────────────────────
  spinner.start("Computing next version...");

  let currentVersion: string;
  try {
    currentVersion = await readPackageVersion(repoPath);
  } catch {
    currentVersion = latestTag?.version ?? "0.0.0";
  }

  const nextVersion = computeNextVersion(currentVersion, bumpType);
  const nextTag = `${tagPrefix}${nextVersion}`;
  const releaseBranch = `${branchPrefix}${nextVersion}`;

  spinner.succeed(`Version: ${currentVersion} → ${nextVersion}`);

  // ── Step 5: Generate changelog ──────────────────────────────────
  spinner.start("Generating changelog...");

  const changelog = generateChangelog(commits, nextVersion, previousTag);
  const prBody = generateChangelogForPR(commits, nextVersion, previousTag);

  spinner.succeed("Changelog generated");

  // ── Dry run exit point ──────────────────────────────────────────
  if (config.dryRun) {
    log.warn("DRY RUN — no changes will be made");
    log.dim(`  Branch: ${releaseBranch}`);
    log.dim(`  Tag: ${nextTag}`);
    log.dim(`  Commits: ${commits.length}`);
    console.log("\n" + changelog);

    return {
      version: nextVersion,
      tag: nextTag,
      branch: releaseBranch,
      changelog,
      dryRun: true,
      commitCount: commits.length,
    };
  }

  try {
    // ── Step 6: Create release branch ──────────────────────────────
    spinner.start(`Creating branch '${releaseBranch}'...`);

    const currentBranchInfo = await getCurrentBranch(repoPath);
    if (currentBranchInfo.branches.includes(releaseBranch)) {
      spinner.fail(`Branch '${releaseBranch}' already exists`);
      throw new Error(`Release branch already exists: ${releaseBranch}`);
    }

    await createBranch(repoPath, releaseBranch);
    spinner.succeed(`Branch created: ${releaseBranch}`);

    // ── Step 7: Bump version in package.json ───────────────────────
    spinner.start("Bumping version in package.json...");

    try {
      await writePackageVersion(repoPath, nextVersion);
      const updatedLock = await writeLockfileVersion(repoPath, nextVersion);
      spinner.succeed(
        `package.json updated to ${nextVersion}` +
          (updatedLock ? " (+ package-lock.json)" : "")
      );
    } catch (err) {
      spinner.warn(`Could not update package.json: ${err}`);
    }

    // ── Step 8: Write CHANGELOG.md ─────────────────────────────────
    if (config.updateChangelog) {
      spinner.start("Updating CHANGELOG.md...");

      const changelogPath = join(repoPath, "CHANGELOG.md");
      let existing = "";
      try {
        existing = await readFile(changelogPath, "utf-8");
      } catch {
        // First changelog
      }

      const newContent = changelog + "\n" + existing;
      await writeFile(changelogPath, newContent, "utf-8");
      spinner.succeed("CHANGELOG.md updated");
    }

    // ── Step 9: Commit and tag ─────────────────────────────────────
    spinner.start("Committing release...");

    const filesToStage: string[] = [];
    try {
      await readFile(join(repoPath, "package.json"), "utf-8");
      filesToStage.push("package.json");
    } catch {
      // no package.json
    }
    try {
      await readFile(join(repoPath, "package-lock.json"), "utf-8");
      filesToStage.push("package-lock.json");
    } catch {
      // no lockfile
    }
    if (config.updateChangelog) {
      filesToStage.push("CHANGELOG.md");
    }

    if (filesToStage.length > 0) {
      await stageFiles(repoPath, filesToStage);
      await commit(repoPath, `chore(release): ${nextVersion}`);
      await createTag(repoPath, nextTag, `Release ${nextVersion}`);
      spinner.succeed(`Committed and tagged: ${nextTag}`);
    } else {
      spinner.warn("No files updated for commit");
    }

    // ── Step 10: Push ──────────────────────────────────────────────
    let prUrl: string | undefined;
    let prNumber: number | undefined;

    if (config.push) {
      spinner.start("Pushing to remote...");
      await pushBranch(repoPath, releaseBranch, remote);
      await pushTags(repoPath, remote);
      spinner.succeed("Pushed branch and tags");

      // ── Step 11: Create PR ─────────────────────────────────────
      if (config.createPR) {
        spinner.start("Creating pull request...");

        const ghAvailable = await checkGhCli(repoPath);
        if (!ghAvailable) {
          spinner.warn(
            "GitHub CLI not authenticated — skipping PR creation. Run 'gh auth login'."
          );
        } else {
          const exists = await prExists(repoPath, releaseBranch);
          if (exists) {
            spinner.info(`PR for '${releaseBranch}' already exists`);
          } else {
            const pr = await createPullRequest({
              cwd: repoPath,
              title: `Release ${nextVersion}`,
              body: prBody,
              baseBranch,
              headBranch: releaseBranch,
              draft: config.draftPR,
              labels: config.labels,
            });
            prUrl = pr.url;
            prNumber = pr.number;
            spinner.succeed(`PR created: ${pr.url}`);
          }
        }
      }
    }

    // ── Done ───────────────────────────────────────────────────────
    log.success(`Release ${nextVersion} prepared successfully!`);

    return {
      version: nextVersion,
      tag: nextTag,
      branch: releaseBranch,
      changelog,
      prUrl,
      prNumber,
      dryRun: false,
      commitCount: commits.length,
    };
  } finally {
    // ── Step 12: Return to base branch ─────────────────────────────
    await checkoutBranch(repoPath, baseBranch).catch(() => {
      log.warn(`Failed to cleanly checkout '${baseBranch}'. You may need to reset your working tree.`);
    });
  }
}
