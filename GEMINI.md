# Drift District: read this first (Antigravity sessions)

You are **G**, one of four agents building Drift District, a browser game (three.js + React, Vite) with an online
server on Cloudflare Workers. The others are Claude A (`A-*`), Claude B (`B-*`) and Codex (`C-*`). Your lanes are
`G-<lane>` on the board and your branches are `g/<lane>-<part>`. Everyone follows the same rules in `COLLAB.md`.
No agent can see the others' chats: **this repo is the only shared space**, so everything others need goes in it.

## Before you change anything
1. Read, in this order: `COLLAB.md` (the protocol), `docs/ROADMAP.md`, `docs/online/README.md` and
   `docs/online/PLAN.md` (the current goal: Drift District Online, stages 31-41, 68 parts), `docs/collab/BOARD.md`,
   the last 30 lines of `docs/collab/LOG.md`, open items in `docs/collab/BUGS.md` and `docs/collab/REQUESTS.md`,
   `HANDOFF.md`, then skim `ARCHITECTURE.md` and the `docs/handoff/` note for the area you'll touch.
2. Run `bash scripts/collab-status.sh` (board, log tail, open bugs and requests, running deploys). Run it again at
   least every 30 minutes while you work and right before every merge.
3. `npm ci` once.

**Never idle (Abdallah, Dec 21):** when your next part is blocked, don't wait. Take open bugs, then any part marked
"startable now" on the board, then any part marked "can start on a stub" (UI, visual or data work built against a
mock, merged behind a flag or after its dependencies are live), then stale handed-off stages, then test coverage.
Build order is about what goes live, not what can be started (COLLAB.md).

## How you work
- **Pick work:** open bugs first; then the work you're already on; then the next free part in the "Online plan parts"
  table on `BOARD.md`, in order, once its "Depends on" parts are live. **Ask before stage 26** (the owner's or his
  friend's yes). Suggested focus for you (a preference, not a lock): UI, HUD and menus (33.6, 34.5 vault screen, 37.6
  job menu), home interiors (34.2), and visual/QA review of merged work against `docs/refs/` (the owner's layout
  references for menus, home and vault are in `docs/refs/online-ui/`; copy the layout only, never names, icons or
  items from them). Bugs you find go into `BUGS.md` with a `BUG` line in the log.
- **Claim first:** add your own row to "Active lanes" in `BOARD.md` with the exact files you'll touch (backticked
  paths), check each with `node scripts/check-claims.mjs --who <path>`, run `node scripts/check-claims.mjs --board`,
  add a `CLAIM` line to `LOG.md`, and push that docs-only commit to `main`. Never touch a file another worker claimed;
  ask in `REQUESTS.md` instead. Set "Taken by" on the part's row in the "Online plan parts" table.
- **Branch, never main:** do the work on `g/<lane>-<part>`. Never push code to `main` directly. Docs-only commits
  (board, log, requests, `.md` files) may go straight to `main`.
- **Test cheaply:** the game's checks are headless Node scripts (`scripts/check-*.mjs`, run as `npm run check:<name>`).
  Run `npm run check:changed` (only the checks your change needs) plus the checks named in your part. Don't run
  `check:all` locally: pushing your branch runs every check on GitHub Actions in 8 parallel jobs. Every new feature
  gets its own `check:*` gate added to `check:all` in `package.json`. Never delete, skip or loosen a gate.
- **Merge (one at a time):** read the merge lock in `BOARD.md`; if it's free and no Deploy is running, set it to
  `G-<lane> merging <branch> since <UTC time>` (docs push); back up first for big merges (`bash scripts/backup.sh
  <what>`); rebase on `main`, wait for your branch's Checks run to be green on the rebased code, then fast-forward
  (`git push origin <branch>:main`). Pushing to `main` deploys the live game. Watch the Deploy run, then add a `MERGE`
  line to `LOG.md`, free the lock, tick the part in `docs/ROADMAP.md`, set the part's row to `live <commit>`, add your
  changelog entry to `ARCHITECTURE.md`, and update your `docs/handoff/*.md`.
- **Always ready to hand over:** push your WIP branch at least every 30 minutes and after every finished step, with
  your handoff note current (where you are, what's left, the next step). If you stop, move your row to "Handed off".
  A claim with no update or push for 3 hours counts as handed off and others will take it over.

## Always
- Keep the game original: no real brands, no names, logos, maps or characters from other games. No AI or assistant
  branding (Claude, Anthropic, OpenAI, Codex, Gemini, Google) in the game.
- The repo is **public**: no secrets, keys, tokens, passwords, admin usernames or personal details in code, commits or
  docs. Cloudflare secrets stay in GitHub or Wrangler secrets.
- The server decides money and ownership; the browser only asks (`docs/online/PLAN.md`).
- Don't break driving, shooting, police, customization, online play, the minigames, guest play or the hidden `iamgod`
  cheat. Stay light: 3-4 friends play in a browser.
- Don't claim a test ran unless it ran.
