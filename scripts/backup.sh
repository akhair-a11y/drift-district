#!/usr/bin/env bash
# Backup before a major merge (COLLAB.md rule 7): pushes backup/<UTC date-time>Z-<what> at the current origin/main.
# Git tags can't be pushed from the cloud sessions, so backups are branches. They never run checks or deploy.
# Usage: bash scripts/backup.sh before-stage15-part1   (letters, digits and dashes)
set -eu
what=${1:?usage: bash scripts/backup.sh <what>   e.g. before-stage15-part1}
case "$what" in *[!A-Za-z0-9-]*) echo "use only letters, digits and dashes in <what>"; exit 1;; esac
cd "$(git rev-parse --show-toplevel)"
git fetch -q origin main
sha=$(git rev-parse origin/main)
name="backup/$(date -u +%Y-%m-%d-%H%M)Z-$what"
git push origin "$sha:refs/heads/$name"
echo
echo "Backup made: $name = ${sha:0:7}"
echo "Add this line at the end of docs/collab/LOG.md (with your agent-lane) and push it:"
echo "$(date -u '+%Y-%m-%d %H:%MZ') | <agent-lane> | BACKUP | $name = ${sha:0:7} before <what you are merging> | nothing"
