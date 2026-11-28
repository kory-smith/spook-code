import * as NodeChildProcess from "node:child_process";
import * as NodePath from "node:path";

/**
 * The fork's main checkout, also when a worktree builds the app (prepare.sh does): the installed
 * app's update button runs this checkout's scripts.
 */
export function forkRepoRoot(from: URL): string {
  const commonGitDir = NodeChildProcess.execFileSync(
    "git",
    ["rev-parse", "--path-format=absolute", "--git-common-dir"],
    { cwd: from, encoding: "utf8" },
  );
  return NodePath.dirname(commonGitDir.trim());
}
