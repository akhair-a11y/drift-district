# Drift District: read this first (every agent session)

Four agents share this repo: **Claude A** (`A-*`, `a/*`), **Claude B** (`B-*`, `b/*`), **Codex** (`C-*`, `c/*`) and
**Antigravity** (`G-*`, `g/*`; onboarding in `GEMINI.md`). All follow the same rules. Before you change anything:

1. Read `COLLAB.md` (the protocol) and run `bash scripts/collab-status.sh` (board, log, open requests and bugs,
   running deploys). Run it again at least every 30 minutes while you work and right before every merge.
2. Claim your work on `docs/collab/BOARD.md` before writing code: one row per worker (each parallel session is its
   own worker), with the exact files it touches. Never touch files another worker claimed; check with
   `node scripts/check-claims.mjs --who <path>`. CI fails a branch that does.
3. Work on a branch; merging to `main` deploys the live game (https://drift-district.akhair.workers.dev) for
   everyone. One merge at a time (the merge lock on the board), checks green, backup first for big merges.
4. Log every merge and every change others must know in `docs/collab/LOG.md`. Write new asks from your human into
   `docs/collab/REQUESTS.md` and bugs into `docs/collab/BUGS.md`.

New to the project? Start with `docs/collab/ONBOARDING-CLAUDE-B.md`.
How the game works: `HANDOFF.md`, `ARCHITECTURE.md`, `docs/handoff/`. What's next: `docs/ROADMAP.md`.
**Current goal (Dec 21): Drift District Online**, the owner's plan in `docs/online/PLAN.md`, split into parts in
`docs/online/stage-31.md` to `stage-40.md`. After open bugs and your current stage, claim the next free part from the
"Online plan parts" table on `docs/collab/BOARD.md` without waiting for a prompt.
Keep the game original (no GTA/WWE names, logos, maps or characters) and free of Claude, Anthropic, OpenAI or Codex branding.
The repo is public: no secrets or personal details in commits.

**Never idle (Abdallah, Dec 21):** when your next part is blocked, don't wait. Take open bugs, then any part marked
"startable now" on the board, then any part marked "can start on a stub" (UI, visual or data work built against a
mock, merged behind a flag or after its dependencies are live), then stale handed-off stages, then test coverage.
Build order is about what goes live, not what can be started (COLLAB.md).

## Session limits and resuming (R29)

Push each finished step and at least every 30 minutes with the current handoff note on the branch. Include
completed work, verification, failures and the exact next step. Before a known cutoff follow the automatic
handover in COLLAB.md so either Claude can continue. After an abrupt cutoff, use the three-hour rule there.
On resuming, sync and check the board, log, remote branch tip and Actions first. Respect any takeover.
