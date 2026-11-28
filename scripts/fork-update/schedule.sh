#!/bin/bash
# Installs, or refreshes, the launchd job that runs prepare.sh every six hours. Run it again after
# moving the checkout. Remove the job with:
#   launchctl bootout "gui/$(id -u)/software.spook.fork-update.prepare"
set -euo pipefail
repo="$(cd "$(dirname "$0")/../.." && pwd)"
label=software.spook.fork-update.prepare
plist="$HOME/Library/LaunchAgents/$label.plist"
logs="$HOME/Library/Logs/spook-fork-update"
mkdir -p "$logs" "$(dirname "$plist")"

cat >"$plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$label</string>
  <key>ProgramArguments</key>
  <array><string>/bin/bash</string><string>$repo/scripts/fork-update/prepare.sh</string></array>
  <key>StartInterval</key><integer>21600</integer>
  <key>RunAtLoad</key><true/>
  <key>LowPriorityIO</key><true/>
  <key>Nice</key><integer>10</integer>
  <key>StandardOutPath</key><string>$logs/prepare.log</string>
  <key>StandardErrorPath</key><string>$logs/prepare.log</string>
</dict>
</plist>
EOF

launchctl bootout "gui/$(id -u)/$label" >/dev/null 2>&1 || true
launchctl bootstrap "gui/$(id -u)" "$plist"
echo "Scheduled $label: prepare.sh runs at login and every six hours; log at $logs/prepare.log."
