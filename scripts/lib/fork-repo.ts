// oxlint-disable effecttsgo/node-builtin-import -- the desktop build config calls this before any Effect runtime exists.
import * as NodeChildProcess from "node:child_process";
import * as NodePath from "node:path";

/**
 * Fork: the main checkout, also when a worktree builds the app (scripts/fork-update/prepare.sh
 * does), since the installed app's update button runs this checkout's scripts.
 */
export function forkRepoRoot(from: URL): string {
  const commonGitDir = NodeChildProcess.execFileSync(
    "git",
    ["rev-parse", "--path-format=absolute", "--git-common-dir"],
    { cwd: from, encoding: "utf8" },
  );
  return NodePath.dirname(commonGitDir.trim());
}
