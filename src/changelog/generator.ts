import type { Commit, CommitType } from "../git/types.js";

interface ChangelogSection {
  title: string;
  emoji: string;
  types: CommitType[];
}

const SECTIONS: ChangelogSection[] = [
  { title: "Breaking Changes", emoji: "💥", types: [] }, // special: filtered by breaking flag
  { title: "Features", emoji: "🚀", types: ["feat"] },
  { title: "Bug Fixes", emoji: "🐛", types: ["fix"] },
  { title: "Performance", emoji: "⚡", types: ["perf"] },
  { title: "Refactoring", emoji: "♻️", types: ["refactor"] },
  { title: "Documentation", emoji: "📚", types: ["docs"] },
  { title: "Tests", emoji: "✅", types: ["test"] },
  { title: "CI/CD", emoji: "🔧", types: ["ci", "build"] },
  { title: "Chores", emoji: "🏠", types: ["chore", "style"] },
  { title: "Other", emoji: "📦", types: ["other", "revert"] },
];

function formatCommitLine(commit: Commit): string {
  const scope = commit.scope ? `**${commit.scope}:** ` : "";
  return `- ${scope}${commit.message} (\`${commit.shortHash}\`)`;
}

function formatDate(date?: Date): string {
  const d = date ?? new Date();
  return d.toISOString().split("T")[0];
}

export function generateChangelog(
  commits: Commit[],
  version: string,
  previousTag: string | null
): string {
  if (commits.length === 0) {
    return `# ${version}\n\n> No changes since last release.\n`;
  }

  const lines: string[] = [];
  const date = formatDate();

  lines.push(`# ${version} (${date})`);
  lines.push("");

  // Breaking changes first (from any type)
  const breakingCommits = commits.filter((c) => c.breaking);
  if (breakingCommits.length > 0) {
    lines.push(`## 💥 Breaking Changes`);
    lines.push("");
    for (const commit of breakingCommits) {
      lines.push(formatCommitLine(commit));
    }
    lines.push("");
  }

  // Grouped sections
  for (const section of SECTIONS) {
    if (section.types.length === 0) continue; // skip breaking (handled above)

    const sectionCommits = commits.filter(
      (c) => section.types.includes(c.type) && !c.breaking
    );

    if (sectionCommits.length === 0) continue;

    lines.push(`## ${section.emoji} ${section.title}`);
    lines.push("");
    for (const commit of sectionCommits) {
      lines.push(formatCommitLine(commit));
    }
    lines.push("");
  }

  // Contributors
  const authors = [...new Set(commits.map((c) => c.author))];
  if (authors.length > 0) {
    lines.push("## 👥 Contributors");
    lines.push("");
    for (const author of authors) {
      lines.push(`- ${author}`);
    }
    lines.push("");
  }

  // Stats
  lines.push("---");
  lines.push(
    `*${commits.length} commit(s) since ${previousTag ?? "initial commit"}*`
  );
  lines.push("");

  return lines.join("\n");
}

export function generateChangelogForPR(
  commits: Commit[],
  version: string,
  previousTag: string | null
): string {
  // Compact version for PR body
  const lines: string[] = [];
  lines.push(`## Release ${version}`);
  lines.push("");

  const breakingCommits = commits.filter((c) => c.breaking);
  if (breakingCommits.length > 0) {
    lines.push("### Breaking Changes");
    for (const c of breakingCommits) {
      lines.push(formatCommitLine(c));
    }
    lines.push("");
  }

  const features = commits.filter((c) => c.type === "feat" && !c.breaking);
  if (features.length > 0) {
    lines.push("### Features");
    for (const c of features) {
      lines.push(formatCommitLine(c));
    }
    lines.push("");
  }

  const fixes = commits.filter((c) => c.type === "fix" && !c.breaking);
  if (fixes.length > 0) {
    lines.push("### Bug Fixes");
    for (const c of fixes) {
      lines.push(formatCommitLine(c));
    }
    lines.push("");
  }

  const others = commits.filter(
    (c) => c.type !== "feat" && c.type !== "fix" && !c.breaking
  );
  if (others.length > 0) {
    lines.push("### Other Changes");
    for (const c of others) {
      lines.push(formatCommitLine(c));
    }
    lines.push("");
  }

  lines.push(
    `> ${commits.length} commit(s) since ${previousTag ?? "initial commit"}`
  );

  return lines.join("\n");
}
