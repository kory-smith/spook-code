#!/bin/bash
# Run in a new Ghostty window by the fork's "Update fork" button. The window closes when the script
# exits, so a failure waits for Return to leave its report on screen.
cd "$(dirname "$0")/../.."
if scripts/fork-update/update.sh "$@"; then
  sleep 3
else
  read -r -p "Update failed. Press Return to close this window." _
fi
