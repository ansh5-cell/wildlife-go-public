#!/bin/sh
# Updates the public copy of the game (github.com/ansh5-cell/wildlife-go-public) with the latest save.
# The public copy gets only the game: no session transcripts, no course files (.claude, .githooks,
# CLAUDE.md, whose settings carry the personal course-reporting link), and no history, since every
# save in this repository's history carries the transcripts. Run with `npm run publish:public`.
set -eu

PUBLIC_REPO="https://github.com/ansh5-cell/wildlife-go-public.git"
# GitHub's private address for ansh5-cell, so the public saves don't show a school email.
AUTHOR="ansh5-cell <330649490+ansh5-cell@users.noreply.github.com>"
PRIVATE_PATHS=".claude .claude-sessions .githooks CLAUDE.md"

project=$(git rev-parse --show-toplevel)
latest=$(git -C "$project" rev-parse --short HEAD)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# The public copy as it is now (or a new one, the first time).
if ! git clone --quiet "$PUBLIC_REPO" "$work/copy" 2>/dev/null; then
  git init --quiet -b main "$work/copy"
  git -C "$work/copy" remote add origin "$PUBLIC_REPO"
fi

# Replace its files with the latest save's, minus the private ones.
find "$work/copy" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
git -C "$project" archive HEAD | tar -x -C "$work/copy"
for path in $PRIVATE_PATHS; do
  rm -rf "$work/copy/$path"
done

cd "$work/copy"
git add -A
if git diff --cached --quiet; then
  echo "The public copy already matches the latest save ($latest)."
  exit 0
fi
git -c user.name="${AUTHOR% <*}" -c user.email="$(echo "$AUTHOR" | sed 's/.*<\(.*\)>/\1/')" \
  commit --quiet --no-verify -m "Update to the latest save ($latest)"
git push --quiet origin main
echo "The public copy now matches the latest save ($latest)."
