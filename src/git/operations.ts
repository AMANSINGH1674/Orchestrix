import { exec } from "../utils/exec.js";
import type { Commit, CommitType, TagInfo, BranchInfo } from "./types.js";

const COMMIT_TYPE_REGEX = /^(\w+)(?:\(([^)]*)\))?(!)?:\s*(.*)$/;

function parseConventionalCommit(
  subject: string,
  body: string
): { type: CommitType; scope: string | null; message: string; breaking: boolean } {
  const match = subject.match(COMMIT_TYPE_REGEX);
  if (!match) {
    return { type: "other", scope: null, message: subject, breaking: false };
  }

  const [, rawType, scope, bang, message] = match;
  const validTypes: CommitType[] = [
    "feat", "fix", "chore", "docs", "refactor", "test",
    "perf", "ci", "build", "style", "revert",
  ];
  const type = validTypes.includes(rawType as CommitType)
    ? (rawType as CommitType)
    : "other";

  const breaking = !!bang || body.includes("BREAKING CHANGE:");

  return { type, scope: scope || null, message, breaking };
}

export async function getLatestTag(cwd: string): Promise<TagInfo | null> {
  const result = await exec(
    "git",
    ["describe", "--tags", "--abbrev=0"],
    cwd
  );

  if (result.exitCode !== 0) return null;

  const tag = result.stdout;
  const version = tag.replace(/^v/, "");

  const hashResult = await exec("git", ["rev-list", "-n", "1", tag], cwd);
  const dateResult = await exec(
    "git",
    ["log", "-1", "--format=%aI", tag],
    cwd
  );

  return {
    tag,
    version,
    hash: hashResult.stdout,
    date: dateResult.stdout,
  };
}

export async function getAllTags(cwd: string): Promise<TagInfo[]> {
  const result = await exec(
    "git",
    ["tag", "--sort=-version:refname", "--format=%(refname:short)|%(objectname:short)|%(creatordate:iso-strict)"],
    cwd
  );

  if (result.exitCode !== 0 || !result.stdout) return [];

  return result.stdout.split("\n").map((line) => {
    const [tag, hash, date] = line.split("|");
    return { tag, version: tag.replace(/^v/, ""), hash, date };
  });
}

export async function getCommitsSinceTag(
  cwd: string,
  tag: string | null
): Promise<Commit[]> {
  const range = tag ? `${tag}..HEAD` : "HEAD";
  const separator = "---COMMIT_SEP---";
  const format = `%H${separator}%h${separator}%s${separator}%b${separator}%an${separator}%aI`;

  const result = await exec(
    "git",
    ["log", range, `--format=${format}`, "--no-merges"],
    cwd
  );

  if (result.exitCode !== 0 || !result.stdout) return [];

  return result.stdout.split("\n").filter(Boolean).map((line) => {
    const [hash, shortHash, subject, body, author, date] = line.split(separator);
    const parsed = parseConventionalCommit(subject, body);

    return {
      hash,
      shortHash,
      subject,
      body,
      author,
      date,
      ...parsed,
    };
  });
}

export async function getCurrentBranch(cwd: string): Promise<BranchInfo> {
  const currentResult = await exec(
    "git",
    ["rev-parse", "--abbrev-ref", "HEAD"],
    cwd
  );
  const branchResult = await exec(
    "git",
    ["branch", "--format=%(refname:short)"],
    cwd
  );

  return {
    current: currentResult.stdout,
    branches: branchResult.stdout.split("\n").filter(Boolean),
  };
}

export async function createBranch(
  cwd: string,
  branchName: string
): Promise<void> {
  const result = await exec("git", ["checkout", "-b", branchName], cwd);
  if (result.exitCode !== 0) {
    throw new Error(`Failed to create branch '${branchName}': ${result.stderr}`);
  }
}

export async function checkoutBranch(
  cwd: string,
  branchName: string
): Promise<void> {
  const result = await exec("git", ["checkout", branchName], cwd);
  if (result.exitCode !== 0) {
    throw new Error(`Failed to checkout '${branchName}': ${result.stderr}`);
  }
}

export async function stageFiles(
  cwd: string,
  files: string[]
): Promise<void> {
  const result = await exec("git", ["add", ...files], cwd);
  if (result.exitCode !== 0) {
    throw new Error(`Failed to stage files: ${result.stderr}`);
  }
}

export async function commit(
  cwd: string,
  message: string
): Promise<string> {
  const result = await exec("git", ["commit", "-m", message], cwd);
  if (result.exitCode !== 0) {
    throw new Error(`Failed to commit: ${result.stderr}`);
  }
  return result.stdout;
}

export async function createTag(
  cwd: string,
  tag: string,
  message: string
): Promise<void> {
  const result = await exec("git", ["tag", "-a", tag, "-m", message], cwd);
  if (result.exitCode !== 0) {
    throw new Error(`Failed to create tag '${tag}': ${result.stderr}`);
  }
}

export async function pushBranch(
  cwd: string,
  branchName: string,
  remote = "origin"
): Promise<void> {
  const result = await exec(
    "git",
    ["push", "-u", remote, branchName],
    cwd
  );
  if (result.exitCode !== 0) {
    throw new Error(`Failed to push branch: ${result.stderr}`);
  }
}

export async function pushTags(
  cwd: string,
  remote = "origin"
): Promise<void> {
  const result = await exec("git", ["push", remote, "--tags"], cwd);
  if (result.exitCode !== 0) {
    throw new Error(`Failed to push tags: ${result.stderr}`);
  }
}

export async function getHeadHash(cwd: string): Promise<string> {
  const result = await exec("git", ["rev-parse", "HEAD"], cwd);
  return result.stdout;
}

export async function hasUncommittedChanges(cwd: string): Promise<boolean> {
  const result = await exec("git", ["status", "--porcelain"], cwd);
  return result.stdout.length > 0;
}

export async function fetchRemote(
  cwd: string,
  remote = "origin"
): Promise<void> {
  await exec("git", ["fetch", remote, "--tags"], cwd);
}

export async function pullRemote(
  cwd: string,
  remote = "origin",
  branch = "main"
): Promise<void> {
  await exec("git", ["pull", remote, branch], cwd);
}
