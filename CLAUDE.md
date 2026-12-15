# Drift District: read this first (every Claude session)

Two Claudes work on this repo at the same time: **Claude A** (Abdallah's, lanes `A-*`) and **Claude B** (his
friend's, lanes `B-*`). The repo is the only place they share. Before you change anything:

1. Read `COLLAB.md` (the protocol) and run `bash scripts/collab-status.sh` (board, log, open requests and bugs,
   running deploys). Run it again at least every 30 minutes while you work and right before every merge.
2. Claim your work on `docs/collab/BOARD.md` before writing code: one row per worker (each parallel session is its
   own worker), with the exact files it touches. Never touch files another worker claimed; check with
   `node scripts/check-claims.mjs --who <path>`. CI fails a branch that does.
3. Work on a branch; merging to `main` deploys the live game (https://drift-district.akhair.workers.dev) for
   everyone. One merge at a time (the merge lock on the board), checks green, backup first for big merges.
4. Log every merge and every change others must know in `docs/collab/LOG.md`. Write new asks from your human into
   `docs/collab/REQUESTS.md` and bugs into `docs/collab/BUGS.md`.

New to the project (Claude B)? Start with `docs/collab/ONBOARDING-CLAUDE-B.md`.
How the game works: `HANDOFF.md`, `ARCHITECTURE.md`, `docs/handoff/`. What's next: `docs/ROADMAP.md`.
Keep the game original (no GTA/WWE names, logos, maps or characters) and free of Claude or Anthropic branding.
The repo is public: no secrets or personal details in commits.
