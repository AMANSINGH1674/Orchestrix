import { exec } from "../utils/exec.js";

export interface PROptions {
  cwd: string;
  title: string;
  body: string;
  baseBranch: string;
  headBranch: string;
  draft?: boolean;
  labels?: string[];
}

export interface PRResult {
  url: string;
  number: number;
}

/**
 * Check if GitHub CLI is available and authenticated.
 */
export async function checkGhCli(cwd: string): Promise<boolean> {
  const result = await exec("gh", ["auth", "status"], cwd);
  return result.exitCode === 0;
}

/**
 * Create a pull request using GitHub CLI.
 */
export async function createPullRequest(opts: PROptions): Promise<PRResult> {
  const args = [
    "pr",
    "create",
    "--title", opts.title,
    "--body", opts.body,
    "--base", opts.baseBranch,
    "--head", opts.headBranch,
  ];

  if (opts.draft) {
    args.push("--draft");
  }

  if (opts.labels && opts.labels.length > 0) {
    args.push("--label", opts.labels.join(","));
  }

  const result = await exec("gh", args, opts.cwd);

  if (result.exitCode !== 0) {
    throw new Error(`Failed to create PR: ${result.stderr}`);
  }

  // gh pr create outputs the PR URL
  const url = result.stdout.trim();
  const numberMatch = url.match(/\/pull\/(\d+)/);
  const number = numberMatch ? parseInt(numberMatch[1], 10) : 0;

  return { url, number };
}

/**
 * Check if a PR already exists for the given branch.
 */
export async function prExists(
  cwd: string,
  headBranch: string
): Promise<boolean> {
  const result = await exec(
    "gh",
    ["pr", "list", "--head", headBranch, "--json", "number", "--limit", "1"],
    cwd
  );

  if (result.exitCode !== 0) return false;

  try {
    const prs = JSON.parse(result.stdout) as Array<{ number: number }>;
    return prs.length > 0;
  } catch {
    return false;
  }
}
