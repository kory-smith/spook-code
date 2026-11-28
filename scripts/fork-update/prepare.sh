#!/bin/bash
# Prepares the next update in the background, so the update button only has to install it.
# launchd runs this every six hours (schedule.sh sets that up). It merges upstream's latest release
# into a copy of `custom` in the sibling worktree `<checkout>-update`, then checks and builds it
# there with update.sh. It never touches the main checkout or the installed app.
#
#   prepare.sh [--base BRANCH] [--release vX.Y.Z]
set -euo pipefail
repo="$(cd "$(dirname "$0")/../.." && pwd)"
worktree="$(dirname "$repo")/$(basename "$repo")-update"
export PATH="$HOME/.local/bin:$HOME/.local/share/vite-plus/bin:$HOME/.cargo/bin:/opt/homebrew/bin:$PATH"

base=custom
release=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --base) base="$2"; shift 2 ;;
    --release) release="$2"; shift 2 ;;
    *) echo "Unknown option $1" >&2; exit 2 ;;
  esac
done

notify() { osascript -e "display notification \"$1\" with title \"Spook Code update\"" >/dev/null 2>&1 || true; }

cd "$repo"
echo "== $(date '+%Y-%m-%d %H:%M') preparing $base"
git fetch --quiet origin --tags
[[ -n "$release" ]] || release="$(gh release view --repo pingdotgg/t3code --json tagName --jq .tagName)"
if git merge-base --is-ancestor "$release" "$base"; then
  echo "$base already has $release."
  exit 0
fi
# update.sh installs the prepared build only while this still matches.
stamp="$release $(git rev-parse "$base")"
marker="$worktree/release/.prepared"
if [[ -f "$marker" && "$(cat "$marker")" == "$stamp" ]]; then
  echo "$release is already prepared."
  exit 0
fi

[[ -d "$worktree" ]] || git worktree add --quiet --detach "$worktree" "$base"
git -C "$worktree" checkout --quiet --force -B fork-update/prepared "$base"
git -C "$worktree" clean -fdq
if "$worktree/scripts/fork-update/update.sh" --branch fork-update/prepared --release "$release" --no-install; then
  echo "$stamp" >"$marker"
  notify "$release is ready: click Update fork to install it."
else
  notify "Preparing $release failed; Update fork will try again in the foreground."
  exit 1
fi
