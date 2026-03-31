export interface Commit {
  hash: string;
  shortHash: string;
  subject: string;
  body: string;
  author: string;
  date: string;
  type: CommitType;
  scope: string | null;
  message: string;
  breaking: boolean;
}

export type CommitType =
  | "feat"
  | "fix"
  | "chore"
  | "docs"
  | "refactor"
  | "test"
  | "perf"
  | "ci"
  | "build"
  | "style"
  | "revert"
  | "other";

export interface TagInfo {
  tag: string;
  version: string;
  hash: string;
  date: string;
}

export interface BranchInfo {
  current: string;
  branches: string[];
}
