#!/usr/bin/env bash
# One look at everything the two Claudes share (COLLAB.md rule 1).
# Run before starting work, at least every 30 minutes while working, and right before merging.
# Reads the shared files from the latest origin/main, so it works from any branch and never touches your work.
set -u
cd "$(git rev-parse --show-toplevel)" || exit 1
REPO=akhair-a11y/drift-district

git fetch -q origin main 2>/dev/null || echo "!! git fetch origin main failed (network?): what follows may be old"
show() { git show "origin/main:$1" 2>/dev/null || echo "($1 not on main yet)"; }

echo "=== main is at: $(git log -1 --format='%h %cr: %s' origin/main)"
branch=$(git rev-parse --abbrev-ref HEAD)
if [ "$branch" != "main" ] && [ "$branch" != "HEAD" ]; then
  base=$(git merge-base HEAD origin/main 2>/dev/null || true)
  if [ -z "$base" ]; then
    echo "=== your branch $branch: can't find where it left main (shallow clone?): git fetch --depth=200 origin main"
  else
    code=$(git diff --name-only "$base" origin/main | grep -vE '^docs/|\.md$' || true)
    if [ -n "$code" ]; then
      echo "=== your branch $branch is BEHIND main in code ($(echo "$code" | wc -l) files). Rebase before merging:"
      echo "$code" | head -15 | sed 's/^/    /'
    else
      echo "=== your branch $branch has all of main's code."
    fi
  fi
fi

if command -v gh >/dev/null 2>&1; then
  echo
  echo "=== latest Actions runs (Deploy on main = the live game)"
  gh api "repos/$REPO/actions/runs?per_page=6" \
    --jq '.workflow_runs[] | "  \(.name)\t\(.head_branch)\t\(.head_sha[0:7])\t\(.status)\t\(.conclusion // "-")\t\(.created_at)"' 2>/dev/null \
    || echo "  (couldn't read Actions runs)"
fi

echo
echo "=== claim guard (scripts/check-claims.mjs)"
node scripts/check-claims.mjs 2>&1 | sed 's/^/  /'
node scripts/check-claims.mjs --board main 2>&1 | sed 's/^/  /'

echo
echo "=================== BOARD (docs/collab/BOARD.md) ==================="
show docs/collab/BOARD.md | sed -n '/^## Merge lock/,$p'
echo
echo "=================== LOG, last 25 lines (docs/collab/LOG.md) ==================="
show docs/collab/LOG.md | sed -n '/^## Log/,$p' | tail -n 25
echo
echo "=================== OPEN REQUESTS (docs/collab/REQUESTS.md) ==================="
show docs/collab/REQUESTS.md | sed -n '/^## Open/,/^## Done/p' | grep -E '^\| R' || echo "  (none)"
echo
echo "=================== OPEN BUGS (docs/collab/BUGS.md) ==================="
show docs/collab/BUGS.md | grep -E '^## ' | grep -v -E 'FIXED|DONE|NOT A BUG|WONTFIX' || echo "  (none)"
