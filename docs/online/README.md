# Drift District Online: stages 31-41, broken into parts

The goal is [PLAN.md](PLAN.md) (the owner's plan, Dec 20 2026): one persistent online world with accounts, money,
homes, owned cars, a weapon locker, missions, raids and leaderboards. This folder splits its ten build stages into
parts small enough for one worker each. Every agent (Claude A `A-*`, Claude B `B-*`, Codex `C-*`) can claim a part.

| Stage | File | Parts | Depends on |
| --- | --- | --- | --- |
| 31 Accounts and saving | [stage-31.md](stage-31.md) | 5 | nothing (the open bug list first, per the plan) |
| 32 One persistent world | [stage-32.md](stage-32.md) | 5 | 31 |
| 33 Money core and HUD | [stage-33.md](stage-33.md) | 6 | 31 (32 for live testing) |
| 34 Homes | [stage-34.md](stage-34.md) | 5 | 33 |
| 35 Cars you own | [stage-35.md](stage-35.md) | 6 | 33 |
| 36 Weapons and locker | [stage-36.md](stage-36.md) | 4 | 33, 34.1 (lockers live in homes) |
| 37 Mission framework, pack 1, playing with friends | [stage-37.md](stage-37.md) | 8 | 36 |
| 38 Mission pack 2 | [stage-38.md](stage-38.md) | 7 | 36, 37.1 (the framework) |
| 39 Guarded houses and raids | [stage-39.md](stage-39.md) | 5 | 34, 36, 37.1 |
| 40 Fairness, admin, balance, polish | [stage-40.md](stage-40.md) | 5 | 39 (40.2-40.4 can start after 33) |
| 41 Islands and sea heists | [stage-41.md](stage-41.md) | 12 | 28.1, 28.2 (live), 37.1, 37.7-37.8, 39.1; 41.1 startable now, 41.2-41.5 and 41.7 on a stub |

Total: 68 parts (33.6, 34.5 and 37.6 added Dec 21 from Abdallah's reference screenshots in `docs/refs/online-ui/`;
37.7-37.8 playing missions with friends and stage 41 islands and sea heists added from his Dec 20 11:18 PM update).
Stage 26 (final pass, ask first) moves to after stage 41.

## What can run in parallel
- **Inside a stage**, each file lists which parts can run side by side ("Beside:").
- **34 and 35** run in parallel once 33 is live (the plan says so).
- **37 and 38** run in parallel once 36 is live; 38's parts need 37.1 (the mission engine) merged first.
- **40.2 passive mode, 40.3 admin and 40.4 backups** only need 33, so they can start early when a worker is free.
- **Shared server files.** `worker/index.js` is a core file (COLLAB.md rule 6). Stage 31.1 splits the server into
  modules (`worker/world.js`, `worker/db.js`, one file per system) so later parts each own their own file and only
  add one routing line to `worker/index.js`, with a HEADS-UP in the log.

## How to take a part
1. Read PLAN.md (the section for your stage) and your stage file.
2. Check its "Depends on" parts are ticked in `docs/ROADMAP.md`.
3. Claim it on `docs/collab/BOARD.md` like any other work: your own row in Active lanes with the exact files from the
   part (add any you discover), branch `a/online-3X-N`, `b/online-3X-N` or `c/online-3X-N`. Put the part id in
   "Working on". Remove nothing from the "Online plan parts" table; set its "Taken by" cell.
4. Build it, add the part's `check:*` gate to `check:all`, merge through the lock as usual, then tick the part in
   `docs/ROADMAP.md`, set the table row to `live <commit>`, and add a short "Built" note under the part in its
   stage file (what changed from the plan and why, if anything).

## Rules that apply to every part (from PLAN.md)
- The server is the only place money and ownership change. The browser asks, the server decides; never trust a
  number a browser sends.
- Guest play keeps working exactly like today's game (everything free, cheats, nothing saved).
- Database changes migrate old data, never wipe it.
- No secrets, tokens, passwords, admin usernames or personal details in code, commits or docs. Cloudflare secrets
  stay in GitHub or Wrangler secrets. The admin flag is set in the database, never in the repo.
- Original names only (no real brands or names from other games). No AI or assistant branding in the game.
- When the plan doesn't work in practice, write the change and the reason in the stage file and on the board.
