#!/bin/sh
# Commit every unfinished change in the main tree and in all worktrees, so that a stopped agent,
# a usage limit or a reboot loses nothing. Safe to run at any time; does nothing where the tree is clean.
#   sh scripts/dev/checkpoint.sh ["message"]
msg=${1:-"checkpoint: work in progress"}
cd "$(dirname "$0")/../.." || exit 1
git worktree list --porcelain | sed -n 's/^worktree //p' | while read -r wt; do
  if [ -n "$(git -C "$wt" status --porcelain)" ]; then
    git -C "$wt" add -A && git -C "$wt" -c user.name="ManufSim checkpoint" -c user.email="checkpoint@localhost" commit -q -m "$msg" && echo "committed: $wt ($(git -C "$wt" branch --show-current))"
  fi
done
