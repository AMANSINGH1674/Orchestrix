export interface ReleaseConfig {
  /** Path to the git repository */
  repoPath: string;
  /** Base branch to compare against (default: main) */
  baseBranch: string;
  /** Branch prefix for release branches (default: release/) */
  branchPrefix: string;
  /** Tag prefix (default: v) */
  tagPrefix: string;
  /** Whether to create a PR (default: true) */
  createPR: boolean;
  /** Whether to push to remote (default: true) */
  push: boolean;
  /** Whether to create as draft PR (default: false) */
  draftPR: boolean;
  /** PR labels to apply */
  labels: string[];
  /** Polling interval in ms for daemon mode (default: 60000) */
  pollInterval: number;
  /** Remote name (default: origin) */
  remote: string;
  /** Whether to update CHANGELOG.md file (default: true) */
  updateChangelog: boolean;
  /** Dry run — show what would happen without making changes */
  dryRun: boolean;
}

export const DEFAULT_CONFIG: ReleaseConfig = {
  repoPath: process.cwd(),
  baseBranch: "main",
  branchPrefix: "release/",
  tagPrefix: "v",
  createPR: true,
  push: true,
  draftPR: false,
  labels: ["release"],
  pollInterval: 60_000,
  remote: "origin",
  updateChangelog: true,
  dryRun: false,
};

export function resolveConfig(
  overrides: Partial<ReleaseConfig>
): ReleaseConfig {
  return { ...DEFAULT_CONFIG, ...overrides };
}
