import { execFile } from "node:child_process";

export interface ExecResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

/**
 * Execute a command safely without shell=true (security: no injection).
 * Modeled after BashTool's secure execution pattern.
 */
export function exec(
  cmd: string,
  args: string[],
  cwd?: string
): Promise<ExecResult> {
  return new Promise((resolve) => {
    execFile(
      cmd,
      args,
      { cwd, maxBuffer: 10 * 1024 * 1024, encoding: "utf-8" },
      (error, stdout, stderr) => {
        resolve({
          stdout: (stdout ?? "").trim(),
          stderr: (stderr ?? "").trim(),
          exitCode: error?.code
            ? typeof error.code === "number"
              ? error.code
              : 1
            : 0,
        });
      }
    );
  });
}
