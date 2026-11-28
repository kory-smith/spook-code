You are updating Kory's personal fork of T3 Code, in this checkout, to upstream's release
{{RELEASE}}. `scripts/fork-update/update.sh` started the merge and called you for one task, given at
the end. It checks your work after you return: no unmerged paths or conflict markers, then the
fork's checks and tests, then a build. Do only the task; do not commit, push, install, or build.

## What the fork is

Branch `custom` is upstream T3 Code (pingdotgg/t3code, remote `origin`) plus a small set of fork
changes. `git log --oneline --no-merges {{RELEASE}}..HEAD` lists them. The fork exists for:

- **Vim mode**, from upstream PR #31242 (closed unmerged, so the fork carries it): vim keys in the
  composer and every text box, and keys for moving around the app. Its code lives in
  `apps/web/src/vim-*.ts`, `composer-vim-*.ts` and `textarea-vim.ts`, with a few hooks in upstream
  files (the composer editor, settings, `appInit.tsx`, the sidebar).
- **Environment tabs**: one sidebar tab per environment, switched by Cmd-Shift-[ and ]
  (`sidebar.previousEnvironment`/`nextEnvironment`), in `components/sidebar/SidebarEnvironmentTabs.tsx`
  plus the scope filtering it feeds in `Sidebar.tsx`. Thread navigation moved to Cmd-Up/Down
  (`thread.previous`/`next`) to make room.
- **Fork plumbing**: the Spook Code name and signing identity, and the update button and scripts
  (`scripts/fork-update/`, `forkUpdate.ts`, `SidebarForkUpdatePill.tsx`).

## How to resolve

- Upstream wins. Take upstream's version of each conflicted region, then put the fork's change
  back on top of it in the smallest form that keeps the fork's behavior. Where upstream rewrote
  the code around a fork hook, re-add the hook in upstream's new code; do not restore the old code.
- Most conflicts are both sides adding lines at the same place (imports, list entries, props):
  keep both.
- Where upstream changed an API the fork uses (a renamed helper, translated strings through
  `gt()`, a new settings-row helper), follow upstream's new API in the fork's code.
- Fork-only behavior belongs in fork-owned files. Do not move fork logic into upstream files, and
  do not edit upstream's tests to make them pass.
- Read the fork's side with `git show HEAD:<path>` and the release's with `git show {{RELEASE}}:<path>`
  when the conflict markers are not enough context.
- Verify what you can: `cd apps/web && vp run typecheck`, and the fork's tests with
  `cd apps/web && vp test run fork vim Sidebar.shortcuts`.

Finish with a short list: each file you changed and, in one line, how you resolved it. Flag
anything where you were unsure the fork's behavior survived.
