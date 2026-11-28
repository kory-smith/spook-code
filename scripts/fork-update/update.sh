#!/bin/bash
# Updates the fork to upstream's latest release: merges it, checks the fork's changes against it,
# builds, and installs. A clean merge needs no agent. Claude is called only to resolve conflicts
# or to fix checks the merge broke, and every result it hands back is checked here again.
#
#   update.sh                         update `custom` and install
#   update.sh --branch B --no-install update branch B and stop after the build (a dry run)
#   update.sh --release vX.Y.Z        merge that release instead of the latest
#
# When prepare.sh has already merged, checked and built the release for this branch's current
# commit, the update fast-forwards to its result and installs that build instead.
#
# On failure the branch is reset to where it started and the attempt is kept on
# `fork-update/failed-<release>` to look at. Logs go to ~/Library/Logs/spook-fork-update.
# FORK_UPDATE_CLAUDE replaces the `claude` command, to test the failure path with a stub.
set -Eeuo pipefail
cd "$(dirname "$0")/../.."
export PATH="$HOME/.local/bin:$HOME/.local/share/vite-plus/bin:$HOME/.cargo/bin:/opt/homebrew/bin:$PATH"

branch=custom
install=1
release=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --branch) branch="$2"; shift 2 ;;
    --no-install) install=0; shift ;;
    --release) release="$2"; shift 2 ;;
    *) echo "Unknown option $1" >&2; exit 2 ;;
  esac
done

# Run from a Claude session, its variables would make the Claude below a nested session and
# follow the relaunched app into every terminal it opens.
while IFS= read -r name; do unset "$name"; done < <(compgen -e | grep -E '^(CLAUDE|AI_AGENT$)')

step() { printf '\n\033[1m==> %s\033[0m\n' "$*"; }
installed_version() {
  plutil -extract CFBundleShortVersionString raw "/Applications/Spook Code.app/Contents/Info.plist" 2>/dev/null ||
    echo none
}

if [[ "$(git branch --show-current)" != "$branch" ]]; then
  echo "Check out $branch first; this checkout is on $(git branch --show-current)." >&2
  exit 1
fi
if [[ -n "$(git status --porcelain)" ]]; then
  echo "The checkout has uncommitted changes; commit or stash them first." >&2
  git status --short >&2
  exit 1
fi

git fetch --quiet origin --tags
[[ -n "$release" ]] || release="$(gh release view --repo pingdotgg/t3code --json tagName --jq .tagName)"
start="$(git rev-parse HEAD)"
log_dir="$HOME/Library/Logs/spook-fork-update/$(date +%Y%m%d-%H%M%S)"
mkdir -p "$log_dir"
agent_changed=""

fail() {
  trap - ERR
  echo >&2
  echo "Update to $release failed: $*" >&2
  git merge --abort >/dev/null 2>&1 || true
  if [[ "$(git rev-parse HEAD)" != "$start" ]]; then
    git branch -f "fork-update/failed-$release" HEAD
    echo "The attempt is kept on fork-update/failed-$release." >&2
  fi
  git reset --quiet --hard "$start"
  echo "$branch is back where it started; run \`vp i\` before working in it. Logs: $log_dir" >&2
  exit 1
}
trap 'fail "unexpected error on line $LINENO"' ERR

install_build() {
  if [[ "$install" == 0 ]]; then
    echo "Built $1; not installing (--no-install)."
    return
  fi
  step "Installing"
  scripts/fork-update/install.sh "$1" || fail "install.sh failed"
}

build_and_install() {
  step "Building"
  scripts/fork-update/build.sh >"$log_dir/build.log" 2>&1 || { tail -40 "$log_dir/build.log"; fail "the build failed"; }
  install_build "$PWD/release"
}

if git merge-base --is-ancestor "$release" HEAD; then
  # A run that merged but never installed (a failed install, a closed window) finishes here.
  if [[ "$install" == 1 && "$(installed_version)" != "${release#v}" ]]; then
    echo "$branch already has $release, but the installed app is $(installed_version)."
    build_and_install
  else
    echo "Already on upstream $release; nothing to update."
  fi
  exit 0
fi

prepared="$(dirname "$PWD")/$(basename "$PWD")-update"
if [[ -f "$prepared/release/.prepared" && "$(cat "$prepared/release/.prepared")" == "$release $start" ]]; then
  step "Installing $release, prepared in the background"
  git merge --quiet --ff-only fork-update/prepared || fail "could not fast-forward to the prepared merge"
  git --no-pager log --oneline "$start..HEAD" --first-parent
  vp i >"$log_dir/install.log" 2>&1 || fail "vp i failed (see $log_dir/install.log)"
  install_build "$prepared/release"
  exit 0
fi

step "Upstream $release"
gh release view "$release" --repo pingdotgg/t3code --json body --jq '.body | split("\n## New Contributors")[0] | split("\n") | map(select(test("^- \\*\\*"))) | join("\n")' || true

# Claude is told what to do and checked by this script; it never commits, installs, or pushes.
agent() {
  local task="$1" log="$2"
  local prompt
  prompt="$(sed "s/{{RELEASE}}/$release/g" scripts/fork-update/prompt.md)"$'\n\n'"## Your task"$'\n\n'"$task"
  "${FORK_UPDATE_CLAUDE:-claude}" -p --permission-mode acceptEdits \
    --allowedTools "Read" "Edit" "Write" "Grep" "Glob" \
    "Bash(git status:*)" "Bash(git diff:*)" "Bash(git log:*)" "Bash(git show:*)" \
    "Bash(git add:*)" "Bash(git checkout --theirs:*)" "Bash(git checkout --ours:*)" \
    "Bash(git merge-base:*)" "Bash(git rev-parse:*)" "Bash(git grep:*)" "Bash(gh pr view:*)" \
    "Bash(cd:*)" "Bash(vp test run:*)" "Bash(vp run typecheck)" "Bash(vp run check:changed:*)" \
    -- "$prompt" 2>&1 | tee "$log"
}

unmerged() { git diff --name-only --diff-filter=U; }
# Resolved index entries, so a before/after comparison shows every file Claude changed.
index_snapshot() { git ls-files -s | awk -F'\t' '$1 ~ / 0$/' | sort; }

step "Merging $release into $branch"
git config rerere.enabled true
git config rerere.autoupdate true
git merge --no-ff --no-commit "$release" >"$log_dir/merge.log" 2>&1 || true
# The lockfile is regenerated below, so upstream's copy is the right starting point.
if unmerged | grep -qx pnpm-lock.yaml; then
  git checkout --theirs pnpm-lock.yaml && git add pnpm-lock.yaml
fi
conflicted="$(unmerged)"
if [[ -n "$conflicted" ]]; then
  echo "Conflicts:"; sed 's/^/  /' <<<"$conflicted"
  step "Claude is resolving the conflicts"
  before="$(index_snapshot)"
  agent "Resolve every merge conflict below, then stage each resolved file with \`git add\`.
Conflicted files:
$conflicted" "$log_dir/resolve.log" || fail "Claude exited with an error (see $log_dir/resolve.log)"
  [[ -z "$(unmerged)" ]] || fail "conflicts left unresolved: $(unmerged | tr '\n' ' ')"
  # shellcheck disable=SC2086 # one path per line, none with spaces
  marked="$(grep -lE '^(<<<<<<<|=======|>>>>>>>)( |$)' $conflicted 2>/dev/null || true)"
  [[ -z "$marked" ]] || fail "conflict markers left in: $(tr '\n' ' ' <<<"$marked")"
  agent_changed="$(comm -13 <(echo "$before") <(index_snapshot) | cut -f2)"
fi

step "Installing dependencies"
vp i >"$log_dir/install.log" 2>&1 || fail "vp i failed (see $log_dir/install.log)"
# Browser tests cannot start when a release bumps Playwright.
apps/web/node_modules/.bin/playwright install chromium-headless-shell >>"$log_dir/install.log" 2>&1 ||
  fail "installing Playwright's browser failed"
git add -A
git commit --quiet --no-edit
merge_commit="$(git rev-parse HEAD)"

# check:changed covers what the fork changes relative to the release; the fork's own tests run by
# name too, as a fork file that did not change can still break on an upstream API.
run_checks() {
  local log="$1"
  {
    vp run check:changed "$release" &&
      (cd apps/web && vp test run fork vim)
  } >"$log" 2>&1
}

step "Checking the fork's changes against $release"
if ! run_checks "$log_dir/checks.log"; then
  tail -60 "$log_dir/checks.log"
  step "Checks failed; Claude is fixing what the merge broke"
  agent "The merge is committed, but the checks below fail. Fix the fork's code so they pass,
re-run the failing tests to confirm, and stage your fixes with \`git add\`.
Failing output (last 200 lines; the full log is $log_dir/checks.log):
$(tail -200 "$log_dir/checks.log")" "$log_dir/fix.log" || fail "Claude exited with an error (see $log_dir/fix.log)"
  git add -A
  git diff --cached --quiet || git commit --quiet -m "fix(fork): adapt to upstream $release"
  agent_changed="$(printf '%s\n%s' "$agent_changed" "$(git diff --name-only "$merge_commit" HEAD)" | sort -u | sed '/^$/d')"
  run_checks "$log_dir/checks-2.log" || { tail -60 "$log_dir/checks-2.log"; fail "checks still fail after Claude's fixes"; }
fi

step "Merged $release"
git --no-pager log --oneline "$start..HEAD" --first-parent
pr="$(gh pr view 25069 --repo pingdotgg/t3code --json state --jq .state 2>/dev/null || echo unknown)"
echo "Upstream's environment filter PR #25069 is $pr."
if [[ "$pr" == "MERGED" ]]; then
  echo "It merged: the fork's environment tabs may now duplicate upstream's filter; move them onto it."
fi

build_and_install
# Installed: nothing below may roll the merge back.
trap - ERR

if [[ -n "$agent_changed" ]]; then
  step "Claude changed these files during the update"
  sed 's/^/  /' <<<"$agent_changed"
  tests="$(grep -E '\.test\.' <<<"$agent_changed" || true)"
  [[ -z "$tests" ]] || { echo "Including tests, which deserve a look:"; sed 's/^/  /' <<<"$tests"; }
  echo "Its notes are in $log_dir (resolve.log, fix.log)."
  if [[ -t 0 ]]; then read -r -p "Press Return to close." _ || true; fi
fi
