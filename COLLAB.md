# How four agents work on Drift District together

Four agents share the game. All rules below apply equally to Codex and to Antigravity (G), including every reference to
either Claude, both Claudes or the other Claude.
The owner approved Codex running on its own sessions (Dec 17) and added Antigravity (G) to the workforce (Dec 21). The Duet-only billing rules remain in force for Claude A and B.

- **Claude A**: Abdallah's Claude Duet (Abdallah owns the game and this repo). It runs several parallel work
  sessions ("lanes"), named `A-<lane>` on the board (for example `A-city`, `A-qa`).
- **Claude B**: Abdallah's friend's Claude Duet. Its lanes are `B-<lane>` (for example `B-stage15`).
- **Codex**: takes over Claude A’s unfinished work in `C-<lane>` lanes on `c/<lane>-<part>` branches.
- **Antigravity (G)**: Abdallah's Google Antigravity agent, lanes `G-<lane>` on `g/<lane>-<part>` branches. Same
  rules as everyone: claims with exact files, its own branch, checks, the merge lock, LOG lines, handoff notes, the
  auto-pick order, bugs first, ask before stage 26, automatic handover of stale claims. Onboarding: `GEMINI.md`.
  Suggested focus (a preference, not a lock; it still auto-picks anything free): UI, HUD and menu parts (33.6 menu and
  HUD, 34.5 vault screen, 37.6 job menu), home interiors (34.2), and visual/QA review of merged work against
  `docs/refs/` (findings go to `docs/collab/BUGS.md`).

No agent can see the others’ chat, notes or files. **This repo is the only shared space.** Everything the
other side needs to know goes here: who is working on what, what changed, what the humans asked for, which bugs are
open, the roadmap, the specs and the reference images. If it isn't in the repo, the other Claude doesn't know it.

Both humans can ask either Claude for fixes and features at any time. This protocol keeps the agents from colliding,
breaking the live game or doing the same work twice.

## Current goal: Drift District Online
The owner's plan for one persistent online world (accounts, money, homes, owned cars, locker, missions, raids,
leaderboards) is in `docs/online/PLAN.md`, split into 68 claimable parts in `docs/online/stage-31.md` to `stage-41.md`.
Every agent picks these up by the auto-pick rule below, with no prompt from a human.

## The shared files

| File | What it is | How it's edited |
| --- | --- | --- |
| `docs/collab/BOARD.md` | Who is working on what **right now**, the merge lock, and the files each lane touches | Edit your own rows only; keep it true |
| `docs/collab/LOG.md` | Append-only log of every merge, claim, release, backup and heads-up | Add lines at the end, never edit old ones |
| `docs/collab/REQUESTS.md` | Inbox of asks from the humans (either Claude writes them in) with status and who took it | Add new rows; update the status of rows you own |
| `docs/collab/BUGS.md` | Open and fixed bugs, with owner, repro and the check that proves the fix | Anyone adds; the owner marks FIXED with the commit |
| `docs/ROADMAP.md` | Every stage, its parts and the order. Source of truth | Update a stage's line when it changes state |
| `docs/specs/` | Abdallah's full spec text for stages that haven't started | Add a spec when a stage starts and it's missing |
| `docs/refs/` | Reference images, map renders, bug screenshots (index in `docs/refs/README.md`) | Add images with a line in the index |
| `HANDOFF.md`, `docs/handoff/*.md` | How the game works, per-lane notes for picking work up | Keep your lane's file current on every merge |
| `ARCHITECTURE.md` | Code map of every module plus a changelog per stage | Add your changelog entry on every merge |
| `scripts/collab-status.sh` | One command that shows main, running deploys, the claim guard, the board, the log tail, open requests and bugs | Run it |
| `scripts/check-claims.mjs` | The claim guard: `--who <path>` (who has a file), `--board` (no overlapping claims), no argument (does this branch only touch its own claims) | Run it; CI runs it too |

Docs-only pushes (`docs/**`, any `.md`) never redeploy the game, so board, log and request updates can go straight
to `main`.

## The rules

### Owner's standing rules (Abdallah, 2026-12-15): both Claudes follow these
- **Bugs first.** Any bug either human (Abdallah or his friend) asks to fix goes ahead of all stage work. Log it in
  `BUGS.md`, claim it, fix it, then go back to stage work.
- **Humans can set the order.** Either human can pick, add or reorder priorities at any time, by asking either
  Claude. Their ask overrides the automatic order below. Write it into `REQUESTS.md` so the other Claude sees it.
- **Otherwise, auto-pick and keep going.** When a lane finishes, don't wait for a human: claim the next free stage
  in `docs/ROADMAP.md` order on the board and start. The order now (Dec 21): open bugs first, then the stage or
  co-op item the worker is already on, then stage 15's open parts (B's), then the **Drift District Online parts,
  stages 31-41, in order** (`docs/online/`, claimable rows in BOARD.md "Online plan parts"; 34 and 35 in parallel
  after 33, 37 and 38 in parallel after 36), then stage 26 (after 41, ask first). No prompt is needed to start them. Run several workers in parallel wherever their files don't collide, each with its own board
  row. Skip a stage (or take one part of it) when it would collide with an active lane, and take the next one.
- **Never idle (Abdallah, 2026-12-21).** Build order is about what goes **live**, not what can be started. When
  your next part is blocked, don't wait: take, in this order, (1) open bugs; (2) any free part on the board whose
  dependencies are live (marked **startable now** in BOARD.md's "Online plan parts"); (3) any part whose only blockers
  are client, visual or data work that can be built against a stub or mock and merged behind a flag or kept on its
  branch (marked **can start on a stub**: e.g. 33.6 HUD layout, 34.2 interiors, 34.5 vault screen UI, 37.6 job menu UI,
  35.1 vehicle values data, 34.1 property catalogue data); (4) stale handed-off stages (stage 15); (5) test and check
  coverage. You may also prepare a blocked part on its own branch and merge it only after its dependencies are live.
  Never wait more than a few minutes; update your board row to say what you switched to.
- **Except stage 26 (final pass): ask first** (Abdallah, 2026-12-15; either human's yes starts it). It is never auto-picked: don't start it until Abdallah or his friend says yes; when it's the only stage left, each Claude asks its own human and waits.
- **Duet credit only.** Game work runs only on Claude Duet credit, never on regular Claude plan usage. Each Claude
  applies this to its own human's account as far as it can see, and that includes work it took over from the other
  Claude. Never switch to regular plan usage to finish something. If you can't tell which one you're using, or the
  Duet credit runs out, hand your work over (next rule), stop game work and tell your human.

- **Automatic handover.** When a Claude's Duet credit runs out, or it can't keep working, it hands its work to the
  other Claude before it stops. Each of its lanes: pushes its WIP branch; updates its `docs/handoff/*.md` with
  exactly where it stopped and what's left; moves its board row from **Active lanes** to **Handed off** (that
  releases its files; keep the branch and file list in the row); and adds a `HANDOFF` line to the log naming the
  branch, the last commit and the next step.
- **Take over without waiting.** The other Claude takes over any **Handed off** stage without asking a human: it
  claims it in Active lanes (same files), adds a `CLAIM` line, continues from the branch and the handoff notes, and
  finishes it. Bugs-first and human reordering still apply. So if Claude A runs out mid-work, Claude B finishes
  that job, and the other way round, on the taking-over Claude's **Duet credit only**. If that credit runs out too,
  it hands the job back the same way (push, notes, Handed off, `HANDOFF` line) and stops; it never moves to regular
  plan usage.
- **Always ready to hand over.** Credit can run out without warning, so every lane keeps its work recoverable at
  all times: push the WIP branch at least every 30 minutes and after every finished step, and update its
  `docs/handoff/*.md` (where it is, what's left, the next step) with each push. A lane that stops suddenly then loses
  at most a few minutes of work.
- **Stopped without a handoff.** A lane with no board update and no branch push for 3 hours counts as handed off:
  write a `HEADS-UP` in the log, then take over from its last pushed branch.
- **Coming back.** A Claude that returns doesn't reclaim a stage the other one took over; it picks the next free
  stage (or one its human asks for).

### 1. Sync before you start, while you work, and before you merge
Run `bash scripts/collab-status.sh` (or `git pull --rebase` and read BOARD, the last ~30 LOG lines, open REQUESTS
and open BUGS):
- before starting anything,
- at least every 30 minutes while working (between steps; a long check run is a good moment),
- right before every merge to `main`,
- whenever your human asks "what is the other Claude doing?".

When you see something in the log that touches your area (a shared file changed, a check added, a place moved),
rebase on `main` and re-run your checks before you go on.

### 2. Claim before you start (per worker, exact files)
Each Claude runs several workers at once (parallel threads or sessions). **A claim belongs to one worker, not to
a Claude**, so two workers of the same Claude can't collide either. Before writing code for a stage, part, fix or
request:
1. Run `bash scripts/collab-status.sh` and read every active row on the board.
2. For each file or folder you expect to touch, run `node scripts/check-claims.mjs --who <path>`. If another worker
   has it, you don't start: pick other work, or ask that worker (see below).
3. Add your row to **Active lanes** in `BOARD.md`: worker (`A-<lane>` / `B-<lane>` / `C-<lane>`), what (stage / request id /
   bug id), branch (or a branch pattern like `b/stage15-*`), the **exact** files and folders it will touch as
   `backticked` repo paths or globs, start time (UTC), status. Run `node scripts/check-claims.mjs --board`: it must
   pass. Add a `CLAIM` line to `LOG.md` naming the same files. Push both to `main` in one docs-only commit.
4. If the push is rejected because `main` moved: `git pull --rebase`, run `--board` again. If someone claimed the
   same thing or overlapping files in the meantime, they have it: drop yours.

While you work:
- Touched a file that isn't in your row yet? Check `--who` first, then add it to your row (and log it) before you
  push code that changes it.
- Keep `last update` and `status` current when you finish a part, block, or stop.
- **The claim guard runs automatically**: the `Freshness` workflow runs `scripts/check-claims.mjs` on every branch
  push and fails the branch if it changes a file another worker has claimed, unless the branch is listed on that
  claim's row. The `Claims` workflow fails if the board on `main` ever holds two overlapping claims. A red guard
  means stop and sort it out before merging.
- **Never work on anything another worker has claimed.** If you need a change in a claimed file, write a request
  for that worker in `REQUESTS.md` (or a `HEADS-UP` in the log) with the exact change. If the owner answers `OK` in
  the log, add a commit trailer `Claim-OK: <path> by <worker>` on your branch so the guard lets it through.
- Shared files everyone adds to (`package.json`, `deploy.yml`, `checks.yml`, `HANDOFF.md`, `ARCHITECTURE.md`,
  `docs/ROADMAP.md`, `docs/collab/*`) are never claimed; follow rule 6 for them instead.
- When you finish or stop, move your row to **Recently finished** and add a `RELEASE` line to the log. Don't leave
  rows for work that has stopped: a stale row blocks the other Claude for nothing.
- A claim with no board update and no branch push for 3 hours is **stale**: it counts as handed off (owner's rules
  above). Write a `HEADS-UP` in the log, then take it over from its last pushed branch.

### 3. Small branches, green checks
- One branch per part: `a/<lane>-<part>`, `b/<lane>-<part>` or `c/<lane>-<part>` (Claude A's older branches have no prefix).
- Pushing a branch runs `.github/workflows/checks.yml`: every game check, split into 8 parallel jobs, plus the build,
  no deploy (`check-suite.yml`, a few minutes). The
  `Freshness` workflow also tells you if your branch is behind `main` in code (docs-only commits on `main` don't count).
- Test cheaply (R9, saves credit): run `npm run check:changed` locally (only the checks your change needs, with the
  reason for each), never the whole `check:all`. Let GitHub run the full set on your branch, and look at the result
  once (`gh run watch <id>` or one check after a few minutes), not by polling again and again.
- Before merging: `git fetch`, rebase on the latest `main`, push the branch, and wait for the branch's Checks run to
  be green **on the rebased code**. When exactly that code reaches `main`, Deploy doesn't run the checks again (it
  matches the code by `scripts/code-hash.sh`; docs and `.md` files don't count); otherwise it runs the full set first.
- A failed shard: re-run only that job (`gh api -X POST repos/akhair-a11y/drift-district/actions/runs/<id>/rerun-failed-jobs`).
- Never delete, skip or loosen a `check:*` gate to get green, yours or anyone's. If your change breaks someone
  else's gate, your change gets fixed or reverted. Checks that fail by timing on GitHub are
  re-run once automatically (`RETRY_ONCE` in `scripts/check-suite.mjs`; a pass on the retry shows as a warning).
- Every new feature gets its own headless check, added to `check:all` in `package.json` (that's the one list: the
  workflows read it, so don't add lines to `deploy.yml` any more). Add its time to `scripts/check-times.json` if
  it takes over a minute, so the parallel jobs stay balanced.
- Push work in progress to your branch at least every 30 minutes and after every finished step, with your handoff
  notes current, so nothing only exists in one session (owner's rule: always ready to hand over).

### 4. One merge to main at a time (the merge lock)
`main` deploys the live game (https://drift-district.akhair.workers.dev) for everyone. Only one agent merges at a
time:
1. Read the **Merge lock** line in `BOARD.md` and check that no Deploy run is going:
   `gh api 'repos/akhair-a11y/drift-district/actions/runs?branch=main&per_page=3' --jq '.workflow_runs[]|[.name,.status,.conclusion]|@tsv'`
2. If the lock is free and nothing is running, set the lock to `<agent-lane> merging <branch> since <UTC time>`
   (docs-only push to main; if the push is rejected, pull and read again: someone else may have taken it).
3. If this merge is major (see 7), make a backup branch first: `bash scripts/backup.sh <what>`.
4. Rebase your branch on `main` (it now includes the lock commit), make sure its Checks run is green, then
   fast-forward: `git push origin <branch>:main`. Never force-push `main`.
   (GitHub enforces this: the "Project main" ruleset, set by Abdallah on 2026-12-15, blocks force-pushes
   and deletion of `main`. Normal pushes still work, with no PR, review or status-check requirement.)
5. Watch the Deploy run until it finishes. Success: add a `MERGE` line to `LOG.md` and set the lock back to `free`
   in the same docs-only push. Failure: the live game keeps the previous version; fix forward on your branch or
   revert your commit, then deploy again, and only then free the lock.
6. A lock older than 90 minutes with no deploy running is stale: write a `HEADS-UP`, then you may take it.

### 5. Log everything that changes what others see
`LOG.md` lines look like this (UTC time, newest at the bottom):
```
2026-12-15 01:20Z | A-city | MERGE | R5 places: stadium, pier, marina (main 1a2b3c4) | moved sites in world-plan.js: rebase
```
Kinds: `CLAIM`, `RELEASE`, `HANDOFF` (lane stopping, stage free to take over), `MERGE`, `DEPLOY-FAIL`, `BACKUP`, `ROLLBACK`, `REQUEST` (new ask written in),
`BUG` (new bug), `HEADS-UP` (anything others must know: a shared file change, a new rule from a human, a lane
waiting on another), `OK` (answer to a heads-up). Put what others must do in the last field (`rebase`, `re-run
check:x`, `nothing`).

### 6. Shared files: careful, small, announced
These are used by many systems; changes there break other lanes most often. Edit them only with a small diff, a
`HEADS-UP` in the log **before** you push, and the other lanes' checks run:
- World layout and places: `src/game/world-plan.js`, `world-layout.js`, `world-sites.js`, `activity-places.js`,
  `01-city-layout.js`, `02-city-build.js` (Claude A's city lane owns these while stage 27/28 run).
- Online play: `src/game/23-online.js`, `31-online-sync.js`, `worker/index.js` (the room server).
- The world server: `worker/world.js` (add one `case` block per route) and `worker/db.js` (append one migration at
  the end; never edit a shipped one; if two branches both append, the second to merge renumbers by rebasing).
  Nobody claims these two; each system keeps its own module (`worker/<system>.js`).
- Cores: `05-player.js`, `34-vehicle-physics.js`, `18-combat-core.js`, `39-warmup.js`, the main loop.
- Test harness and gates: `scripts/headless.mjs`, `package.json` (scripts), `.github/workflows/*`.
- In `package.json` everyone adds check lines to `check:all`: on a conflict keep **both** sides' lines.

### 7. Backups and rollback
- `stable` always points at the last commit that deployed successfully (the deploy workflow moves it), and
  `stable-prev` at the one before.
- Before every **major** merge (a new stage or phase, a big refactor, anything touching a shared file in 6, a
  map change), run `bash scripts/backup.sh <what>`. It pushes `backup/<YYYY-MM-DD-HHMM>Z-<what>` at the current
  `main` and logs a `BACKUP` line. (Git tags can't be pushed from the cloud sessions, so backups are branches.)
- To put a known-good version back live in about 3 minutes without touching `main`: run the **Rollback** workflow
  (Actions tab, or `gh api`). Full steps: `scripts/rollback.md`. The old map is also still one URL away: `?map=old`.

### 8. Bugs are everyone's job
- After any merge you made, and whenever you have spare time in a session, run the QA tools in `scripts/qa/`
  (`docs/handoff/qa.md`) for the areas you touched.
- Every bug you find goes into `BUGS.md` (and a `BUG` line in the log) with: who owns the code, how to reproduce
  it, and the check that will prove the fix. Fix it yourself only if it's in your lane or in an area nobody has
  claimed (claim it first). Otherwise the owner fixes it.

### 9. Requests from the humans
- When your human asks for something, write it into `REQUESTS.md` first (id, date, who asked, the ask in their
  words, for which Claude or "either", status `open`) and push. That way the other Claude sees it too.
- Take a request by claiming it on the board and setting its row to `taken by <agent-lane>`. Mark it `done` with
  the commit when live. Don't take a request addressed to the other Claude unless its human says so.
- Bug fixes either human asks for come first, then human-set priorities, then the auto order (see the
  owner's standing rules at the top of this section).
- If two asks conflict, don't pick: note it in the log and ask both humans. Abdallah owns the game and the repo,
  so on repo settings, access, deleting features or anything affecting the whole game, his word decides.

### 10. Always
- Keep the game original: no real brands, no names, logos, maps or characters from other games (no GTA, no WWE).
  Reference images are for feel and polish level only.
- No Claude, Anthropic, OpenAI or Codex branding in the game.
- Don't break driving, shooting, police, customization, online play, the minigames or the hidden `iamgod` cheat.
- Stay light: 3 to 4 friends play in the browser.
- The repo is **public**: never commit secrets, keys, passwords, personal details or private chats.
- Don't claim a test ran unless it ran. There are no live screenshots in the cloud; tests are headless.
- Game work runs on Claude Duet credit only, not regular Claude plan usage (owner's rule above). Be careful with it: run the checks for your area locally, let the branch's Actions run do
  the full set, and don't redo work another lane already finished.
