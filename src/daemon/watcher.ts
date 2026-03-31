import { getHeadHash, pullRemote } from "../git/index.js";
import { runReleasePipeline } from "../orchestrator/index.js";
import { log } from "../utils/logger.js";
import type { ReleaseConfig } from "../orchestrator/config.js";

/**
 * Daemon mode: polls the remote for new commits on the base branch.
 * When a new commit is detected, triggers the release pipeline.
 *
 * Modeled after CronTool's recurring task pattern.
 */
export async function startWatcher(config: ReleaseConfig): Promise<void> {
  const { repoPath, baseBranch, remote, pollInterval } = config;

  log.info(
    `Daemon started — watching '${remote}/${baseBranch}' every ${pollInterval / 1000}s`
  );
  log.dim(`  Repository: ${repoPath}`);
  log.dim(`  Press Ctrl+C to stop\n`);

  let lastKnownHash = await getHeadHash(repoPath);
  log.dim(`  Current HEAD: ${lastKnownHash.slice(0, 8)}`);

  const poll = async (): Promise<void> => {
    try {
      await pullRemote(repoPath, remote, baseBranch);

      const currentHash = await getHeadHash(repoPath);

      if (currentHash !== lastKnownHash) {
        log.info(
          `New commits detected: ${lastKnownHash.slice(0, 8)} → ${currentHash.slice(0, 8)}`
        );
        lastKnownHash = currentHash;

        try {
          const result = await runReleasePipeline(config);
          if (result.commitCount > 0) {
            log.success(
              `Release ${result.version} completed${result.prUrl ? ` — PR: ${result.prUrl}` : ""}`
            );
          }
        } catch (err) {
          log.error(
            `Release pipeline failed: ${err instanceof Error ? err.message : String(err)}`
          );
        }
      } else {
        log.dim(
          `[${new Date().toLocaleTimeString()}] No new commits`
        );
      }
    } catch (err) {
      log.error(
        `Poll error: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  // Initial poll
  await poll();

  // Set up interval
  const intervalId = setInterval(poll, pollInterval);

  // Graceful shutdown
  const shutdown = () => {
    log.info("\nDaemon shutting down...");
    clearInterval(intervalId);
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  // Keep process alive
  await new Promise(() => {});
}
