# Backups and rollback

## What exists
| Bookmark | Points at | Moved by |
| --- | --- | --- |
| `stable` | the last commit that deployed successfully | the last step of `deploy.yml`, automatically |
| `stable-prev` | the deploy before that | the same step |
| `backup/<YYYY-MM-DD-HHMM>Z-<what>` | `main` right before a major merge | whoever merges, with `bash scripts/backup.sh <what>` |
| `restore/before-map-27` | the old grid city before stage 27 started | made once by the city lane |

All of these are plain branches (git tags can't be pushed from the cloud sessions). They never run checks or deploy
on their own. Plus, inside the game: the old grid city is still built in and opens with `?map=old` on the URL
(https://drift-district.akhair.workers.dev/?map=old).

## The live game is broken: put a good version back (about 3 to 5 minutes)
1. Run the **Rollback** workflow on the version to put live (usually `stable`; if `stable` is itself the bad one, use
   `stable-prev` or a `backup/...` branch):
   - On GitHub: Actions tab > Rollback > Run workflow > type the branch or commit > Run workflow.
   - From a Claude session:
     ```bash
     gh api -X POST repos/akhair-a11y/drift-district/actions/workflows/rollback.yml/dispatches \
       -f ref=main -f 'inputs[ref]=stable'
     gh api 'repos/akhair-a11y/drift-district/actions/runs?per_page=3' \
       --jq '.workflow_runs[]|[.name,.head_branch,.status,.conclusion]|@tsv'
     ```
   It builds that version and deploys it. It waits for a deploy that is already running, then goes.
2. Add a `ROLLBACK` line to `docs/collab/LOG.md` (what went live, why) and set the merge lock in
   `docs/collab/BOARD.md` to `<agent-lane> fixing main after rollback since <time>`, so nobody merges on top.
3. `main` still holds the bad commit, and **the next push to main deploys it again**. Fix it on a branch (or revert
   the bad commit: `git revert <sha>` on a branch), let Checks pass, fast-forward main, watch the deploy, then free
   the lock and log it.

## When main itself must go back (rare: the history is wrong, not just the code)
Don't force-push `main`. Make a branch from `main`, `git revert` the bad commits on it (newest first), push it,
let Checks pass, and fast-forward main to it. History stays intact for the other Claude.

## Limits
- The room server (`worker/index.js`, Durable Objects) is deployed with the game. Its storage classes are listed as
  migrations in `wrangler.toml` (`v1` Room, `v2` Lobby for the open rooms list, Dec 14). Rolling back to a commit
  older than the `v2` Lobby migration will probably be refused by Cloudflare. `stable`, `stable-prev` and backups
  from Dec 15 on are all newer, so they are fine. If you ever add a migration, note it in the log.
- A rollback doesn't touch players' saved settings in their browsers.
