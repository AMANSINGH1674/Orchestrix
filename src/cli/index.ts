#!/usr/bin/env node

import { Command } from "commander";
import chalk from "chalk";
import { resolveConfig } from "../orchestrator/config.js";
import { runReleasePipeline } from "../orchestrator/pipeline.js";
import { startWatcher } from "../daemon/watcher.js";
import { log } from "../utils/logger.js";

const program = new Command();

const banner = chalk.bold.cyan(`
  ╔══════════════════════════════════════╗
  ║     🚀  Release Manager  v1.0.0     ║
  ║   Autonomous Release Orchestration   ║
  ╚══════════════════════════════════════╝
`);

program
  .name("release-manager")
  .description("Fully Autonomous Release Manager — monitors repos, generates changelogs, bumps versions, opens PRs")
  .version("1.0.0");

// ── release (one-shot) ────────────────────────────────────────────
program
  .command("release")
  .description("Run the release pipeline once on the current repository")
  .option("-p, --path <path>", "Path to the git repository", process.cwd())
  .option("-b, --base <branch>", "Base branch name", "main")
  .option("--prefix <prefix>", "Release branch prefix", "release/")
  .option("--tag-prefix <prefix>", "Tag prefix", "v")
  .option("--no-pr", "Skip creating a pull request")
  .option("--no-push", "Skip pushing to remote")
  .option("--draft", "Create PR as draft")
  .option("--no-changelog", "Skip updating CHANGELOG.md")
  .option("--dry-run", "Show what would happen without making changes")
  .option("--labels <labels>", "Comma-separated PR labels", "release")
  .action(async (opts) => {
    console.log(banner);

    const config = resolveConfig({
      repoPath: opts.path,
      baseBranch: opts.base,
      branchPrefix: opts.prefix,
      tagPrefix: opts.tagPrefix,
      createPR: opts.pr !== false,
      push: opts.push !== false,
      draftPR: opts.draft ?? false,
      updateChangelog: opts.changelog !== false,
      dryRun: opts.dryRun ?? false,
      labels: opts.labels?.split(",").map((l: string) => l.trim()) ?? ["release"],
    });

    try {
      const result = await runReleasePipeline(config);

      if (result.commitCount === 0) {
        log.info("Nothing to release.");
        return;
      }

      console.log("");
      console.log(chalk.bold("═══ Release Summary ═══"));
      console.log(`  Version:  ${chalk.green(result.version)}`);
      console.log(`  Tag:      ${chalk.cyan(result.tag)}`);
      console.log(`  Branch:   ${chalk.cyan(result.branch)}`);
      console.log(`  Commits:  ${result.commitCount}`);
      if (result.prUrl) {
        console.log(`  PR:       ${chalk.underline(result.prUrl)}`);
      }
      if (result.dryRun) {
        console.log(chalk.yellow("  (dry run — no changes made)"));
      }
      console.log("");
    } catch (err) {
      log.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    }
  });

// ── watch (daemon mode) ──────────────────────────────────────────
program
  .command("watch")
  .description("Start daemon mode — poll for new commits and auto-release")
  .option("-p, --path <path>", "Path to the git repository", process.cwd())
  .option("-b, --base <branch>", "Base branch name", "main")
  .option("-i, --interval <seconds>", "Polling interval in seconds", "60")
  .option("--prefix <prefix>", "Release branch prefix", "release/")
  .option("--tag-prefix <prefix>", "Tag prefix", "v")
  .option("--no-pr", "Skip creating pull requests")
  .option("--draft", "Create PRs as draft")
  .option("--labels <labels>", "Comma-separated PR labels", "release")
  .action(async (opts) => {
    console.log(banner);

    const config = resolveConfig({
      repoPath: opts.path,
      baseBranch: opts.base,
      branchPrefix: opts.prefix,
      tagPrefix: opts.tagPrefix,
      createPR: opts.pr !== false,
      push: true,
      draftPR: opts.draft ?? false,
      pollInterval: parseInt(opts.interval, 10) * 1000,
      labels: opts.labels?.split(",").map((l: string) => l.trim()) ?? ["release"],
    });

    await startWatcher(config);
  });

// ── config (show current config) ─────────────────────────────────
program
  .command("config")
  .description("Show the default configuration")
  .action(() => {
    console.log(banner);
    console.log(chalk.bold("Default Configuration:"));
    console.log("");

    const entries: [string, unknown][] = [
      ["Base Branch", "main"],
      ["Branch Prefix", "release/"],
      ["Tag Prefix", "v"],
      ["Create PR", true],
      ["Push to Remote", true],
      ["Draft PR", false],
      ["PR Labels", "release"],
      ["Poll Interval", "60s"],
      ["Remote", "origin"],
      ["Update Changelog", true],
    ];

    for (const [key, value] of entries) {
      console.log(`  ${chalk.dim(key + ":")} ${chalk.white(String(value))}`);
    }
    console.log("");
  });

program.parse();
