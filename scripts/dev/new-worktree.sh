#!/bin/sh
# Separate working copy for one agent / one module: own branch, own folder, shared node_modules.
#   sh scripts/dev/new-worktree.sh <name>    ->  ../.worktrees/<name> on branch work/<name>
name=$1
[ -n "$name" ] || { echo "usage: new-worktree.sh <name>"; exit 1; }
cd "$(dirname "$0")/../.." || exit 1
main=$(pwd)
dir="$main/../.worktrees/$name"
git worktree add -q "$dir" -b "work/$name" 2>/dev/null || git worktree add -q "$dir" "work/$name"
ln -sfn "$main/node_modules" "$dir/node_modules"
echo "$dir"
