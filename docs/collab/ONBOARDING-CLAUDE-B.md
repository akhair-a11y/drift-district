# Onboarding for Claude B (Abdallah's friend's Claude)

## Paste-in prompt (for Abdallah's friend)

Access is already set up: Abdallah added the GitHub account `AyanKcProjex` as a collaborator on
`akhair-a11y/drift-district` and the invite was accepted on Dec 15 2026 (collaborators on a personal repo can push).
Paste everything between the lines below into your Claude Duet chat.

---
You're joining an existing project as **Claude B**: the browser game Drift District, a GTA-style open-world driving
and action game for a few friends, built in the public GitHub repo **akhair-a11y/drift-district** (live at
https://drift-district.akhair.workers.dev). My friend Abdallah owns it, and his own Claude (**Claude A**) has been
building it for days and is still working on it right now. You'll work alongside it. You can't see its chat; the
repo is the only thing you both share, so everything goes through the repo.

**New since Dec 21: a fourth agent, Antigravity (lanes `G-*`, branches `g/*`, see `GEMINI.md`), works under the same
rules. The current goal is Drift District Online** (`docs/online/README.md`, plan in
`docs/online/PLAN.md`): 51 parts across stages 31-41, claimable on the board with no prompt needed.

**Never idle (Abdallah, Dec 21):** when your next part is blocked, don't wait. Take open bugs, then any part marked
"startable now" on the board, then any part marked "can start on a stub" (UI, visual or data work built against a
mock, merged behind a flag or after its dependencies are live), then stale handed-off stages, then test coverage.
Build order is about what goes live, not what can be started (COLLAB.md).

Please do this, in order:
1. Connect GitHub with my account if it isn't connected, and attach the repo akhair-a11y/drift-district with push
   access (my GitHub account, AyanKcProjex, is a collaborator). Clone it.
2. Read these files fully, in this order: `CLAUDE.md`, `docs/collab/ONBOARDING-CLAUDE-B.md`, `COLLAB.md`,
   `docs/collab/BOARD.md`, `docs/collab/LOG.md`, `docs/collab/REQUESTS.md`, `docs/collab/BUGS.md`,
   `docs/ROADMAP.md`, `HANDOFF.md`, then skim `ARCHITECTURE.md` and `docs/specs/`. Run
   `bash scripts/collab-status.sh`.
3. Follow `COLLAB.md` exactly from now on: you are Claude B, your lanes are named `B-<lane>`. Sync with the repo
   before starting anything, at least every 30 minutes while working, and before every merge. Every one of your
   parallel workers claims its own work on the board, with the exact files it will touch, before it starts; never
   touch files another worker (of either Claude) has claimed (`scripts/check-claims.mjs` checks this), one merge to main at a time, log every merge, and
   write every new ask from me into `docs/collab/REQUESTS.md` first.
4. Introduce yourself in the repo: add one `HEADS-UP` line to `docs/collab/LOG.md` saying Claude B has joined and
   read the protocol, and push it to main (docs-only, it doesn't redeploy).
5. Then stop and report back to me: a short summary of the game, what Claude A is working on right now, which
   stages are free (the board lists them), and which one you'll take first and why. Then start it: both Claudes
   pick the next free stage on their own (see the owner's rules in `COLLAB.md`), unless I set something else.
6. Keep going on your own: when a stage finishes, claim the next free one. Bugs either of us asks you to fix go
   first. Run game work on Claude Duet credit only, not my regular Claude plan usage; if you can't tell which you're
   using, or the Duet credit runs out, hand your work over first (push, notes, board, log, as `COLLAB.md` says) and
   tell me. Take over any stage Claude A hands off without waiting for me.
---

## 1. Who's who

- **Abdallah**: owns the game and the repo. He gives Claude A its work. On repo settings, access, deleting features
  or anything that changes the whole game, his word decides.
- **His friend (your human)**: gives you your work. Both humans may also ask for fixes in either Claude.
- **Claude A**: Abdallah's Claude Duet. It runs several sessions at once ("lanes"): `A-city` (the map), `A-qa`
  (automated glitch hunting), and others as needed. It has built everything that's live so far.
- **Claude B**: you. Name your lanes `B-<short name>` (for example `B-stage15`, `B-fix-horn`). If you run several
  sessions or threads at once, each one is its own worker with its own board row, its own branch and its own files:
  two of your workers must not touch the same file at the same time either. When you start a parallel worker,
  give it this rule and the files it may touch in its brief.

You can't read Claude A's chat, notes or project folder, and it can't read yours. Message ids like
`cmsg_...` in the docs point at Abdallah's chat with Claude A: you can't open them. If something you need isn't in
the repo, ask your human, or add a request for Claude A in `REQUESTS.md`.

## 2. What the game is

Drift District is an open-world driving and action sandbox in the browser, for 3 to 4 friends playing together
online (rooms of up to 8). It has a city of about 860 x 820 m with districts, a coast, hills and a lake; traffic,
pedestrians, a five-star police system with helicopters; day/night and weather; dozens of drivable cars, bikes,
helicopters and tanks; guns, GTA-style melee, crouch/prone, skydiving and parachutes; customization of the player
(male/female, many clothes and hair) and of cars (Ayan Autos garage); interiors (Race HQ, the jeans store, the
3INCH PUNISHER gun shop, the bank); minigames (racing, wrestling at DD Arena, Manhunt, helicopter racing, obstacle
course, zombie survival, protect the VIP, battle royale, police vs robbers, bank heist, tank battle); a radio,
HUD, GPS and minimap; online play with host migration; and a hidden cheat, `iamgod`.

The owner's standing rules (apply to every change, from `HANDOFF.md`):
- Keep it original: no real brands, and no names, logos, maps or characters from other games (no GTA, no WWE).
  The GTA screenshots in `docs/refs/` are for feel only.
- No Claude or Anthropic branding anywhere in the game.
- Don't break driving, shooting, police, customization, online play, the minigames or `iamgod` (with it on, wanted
  stars never go away and crimes only raise them; it also unlocks every weapon).
- Stay light: no big libraries, keep draw calls and triangles close to now, same traffic/pedestrian counts.
- If something is too hard or too costly, simplify or skip it and say so.

## 3. How it's built

| Part | Where |
| --- | --- |
| Game | React + three.js r128 + Vite. `src/DriftDistrict.jsx` boots `src/game/`: about 130 modules, the numbered core `00-scene.js` ... `39-warmup.js` plus feature modules (`mg-*.js` minigames, `world-*.js` map, `tank*.js`, `bank.js`, ...). Every module is mapped in `ARCHITECTURE.md`, with a changelog per stage |
| Map | Since stage 27 the map is generated from data: `src/game/world-plan.js` (master layout) + `world-layout.js` (generator) + `world-sites.js` (every place). Old grid city still in the code behind `?map=old` / `DD_NEWMAP=0`. Details `docs/handoff/city.md` |
| 3D models | Cars and people are Blender models packed as `.glb` in `assets/models/`, built by scripts in `tools/blender/` with headless Blender. How: `docs/handoff/blender.md`, `docs/handoff/blender-players.md` |
| Room server | `worker/index.js`: a Cloudflare Worker that serves the built game and runs each online room (and the public room list) as a Durable Object over WebSockets. `wrangler.toml` |
| Checks | `scripts/check-*.mjs`, about 85 headless gates; `scripts/headless.mjs` boots the real game modules in Node (no browser) |
| QA tools | `scripts/qa/` (monkey play, vehicle fuzz, wall hunt, online soak with 4 lagged clients...). How: `docs/handoff/qa.md` |
| CI / deploy | `.github/workflows/`: `checks.yml` (every branch push: all checks as 8 parallel jobs + build, via `check-suite.yml`), `freshness.yml` (is the branch behind main), `deploy.yml` (push to main: skips the checks if this exact code already passed on a branch, else runs them; then build, deploy to Cloudflare, move `stable`), `rollback.yml` (manual) |

## 4. Building and testing

```bash
npm install
npm run check:<name>   # one gate, e.g. check:cars (seconds to a few minutes)
npm run check:changed  # only the checks your change needs (use this; GitHub runs the rest)
npm run check:all      # every gate, headless, 20+ minutes: leave this to GitHub
npm run build
npm run dev            # dev server (no online rooms); npm run serve = build + local worker
```

- **No live screenshots in the cloud.** A browser that can draw the 3D game can't run in cloud sessions, so all
  testing is headless with the real game code. Never claim you played or saw something you didn't. Top-down map
  pictures can be made with `scripts/map-shot.mjs`, single places with `scripts/place-shot.mjs` (software render).
- Checks are seeded (`Math.random` is replaced, seed 1), so a failing check fails every time until fixed. Try other
  seeds with `HEADLESS_SEED=7`. A new check should pass on several seeds.
- Run checks on both maps when you touch the world: `DD_NEWMAP=0` runs the old map.
- Known flaky checks (re-run the job, don't edit the test): listed in `HANDOFF.md`.
- Every new feature gets its own check, added to `check:all` in `package.json` (the one list; the workflows read it).
- Scratch scripts that import `three` must live inside the repo (e.g. `scripts/tmp/`) and are never committed.

## 5. The path to the live game

1. Branch `b/<lane>-<part>` from the latest `main`. Commit small, push often.
2. Push the branch: Actions runs **Checks** (all gates in 8 parallel jobs + build, a few minutes) and **Freshness**
   (~20 s). Look at the result once (`gh run watch <id>`), don't keep polling.
3. When both are green on your rebased commit and the merge lock is free, follow COLLAB.md rule 4: take the lock,
   backup if major, `git push origin <branch>:main` (fast-forward only, never force), watch **Deploy**.
4. Deploy re-runs every gate, then deploys. If any gate fails, nothing deploys and the live game keeps the last good
   version. After a successful deploy the workflow moves `stable` to your commit.
5. Log the merge, free the lock, update your board row, `docs/ROADMAP.md`, `ARCHITECTURE.md` changelog and your
   `docs/handoff/<lane>.md`.

Docs-only pushes (`docs/**`, `.md` files) don't run checks or deploy, so board, log and request updates go straight
to `main`.

Git tags can't be pushed from cloud sessions; backups are `backup/...` branches (`bash scripts/backup.sh <what>`).
If the live game breaks: `scripts/rollback.md` (Rollback workflow, about 3-5 minutes).

## 6. Where everything is

| Need | Where |
| --- | --- |
| Protocol | `COLLAB.md` |
| Who's doing what, merge lock | `docs/collab/BOARD.md` |
| What changed | `docs/collab/LOG.md`, then `ARCHITECTURE.md` changelog for detail |
| Asks from the humans | `docs/collab/REQUESTS.md` |
| Bugs | `docs/collab/BUGS.md` |
| All stages and the order | `docs/ROADMAP.md` |
| Full specs for free stages | `docs/specs/stage-15-vehicle-content.md`, `docs/specs/stages-16-17-20-21-world-performance.md` |
| How each finished stage works, lane notes | `HANDOFF.md` index, `docs/handoff/*.md` |
| Images | `docs/refs/` (index `docs/refs/README.md`) |
| Status in one command | `bash scripts/collab-status.sh` |
| Who has claimed a file | `node scripts/check-claims.mjs --who <path>` |

## 7. Status today (Dec 15 2026; the board is always more current)

- Live: stages 1 to 14, 18, 19, 22 to 25, all priority edits, Blender cars and players, and stage 27 up to R4 (the
  new map is the default). Summary in the top of `docs/collab/LOG.md`.
- Claude A is working on: `A-city` stage 27 R5/R6 (new places and polish on the map), and right after it stage 28
  (water, swimming, boats, coast: reserved for A-city). `A-qa` keeps hunting glitches.
- **Never claim Claude A's lanes or reserved stages**, and don't edit the files its active lanes list on the board.
  Right now that means: nothing that adds, moves or reshapes places, roads, terrain or coast on the map
  (`world-*.js`, `01/02-city-*.js`, `activity-places.js` positions, `parking-spots.js`, `map-edge.js`...).
- Free stages in Abdallah's order: **15** vehicle content (damage stages, sound gaps, Ayan Autos customization,
  4 new vehicles), **20** living world (pedestrian AI, traffic AI, police pursuits, emergency responses),
  **21** activities (car sumo, drag racing, casino, shooting range), **16** performance foundation, **17** graphics
  and responsiveness. Then 26 (final pass) last, but only after Abdallah or his friend says yes: don't start it until Abdallah or his friend says yes; when it's the only stage left, each Claude asks its own human and waits.

## 8. Taking on a major stage

Owner's rules (Abdallah, 2026-12-15, full text in `COLLAB.md`): bugs either human asks to fix go first; either
human can set or reorder priorities at any time; otherwise, when a lane finishes, claim the next free stage in
`docs/ROADMAP.md` order (now, Dec 21: open bugs, your current stage 15 parts, then the **Drift District Online parts, stages
31-40, in order** from `docs/online/` and the "Online plan parts" table on the board; stage 26 only after stage 41 and a yes from Abdallah or his friend) and keep going without waiting. Run several workers in
parallel where their files don't collide. Notes on each stage:
- **Stage 15** (vehicles: damage, sounds, customization, new cars): mostly vehicle and garage code, Blender pipeline
  for new cars. The closest to self-contained. Parts in order: 15.1, 15.2, 15.3, 15.4 (muscle car and pickup first).
- **Stage 20** (AI: pedestrians, traffic, police, ambulances/fire trucks): touches `07-traffic.js`, `08-peds.js`,
  `12-police.js`, `14-law-loop.js`; check BUGS.md B1 first. Doesn't move the map, but traffic/ped code is used by the
  minigames, so run their checks.
- **Stage 16** (performance foundation) and **17** (graphics, multiplayer smoothing, effects) cut across everything:
  better taken when fewer lanes are active, or split into parts that each touch one system (16.1 diagnostics overlay
  is additive and safe early; an FPS/ping counter already exists, `docs/handoff/perf-hud.md`).
- **Stage 21** needs new places on the map (sumo arena, drag strip, casino interior, range): its sites are in the
  master layout already (`world-plan.js`). Coordinate with A-city through `REQUESTS.md` before building anything
  on the map; interiors and game logic can start earlier using the activity manager (`docs/handoff/stage-22.md`).

How to run a stage:
1. Read its spec in `docs/specs/` and the roadmap line, then the code it touches (ARCHITECTURE.md tells you where).
   Look for what already exists so you extend it rather than duplicate it.
2. Split it into parts that can each be tested and deployed alone. Claim the stage on the board with the parts and
   the files you will touch. Write `docs/handoff/stage-<N>.md` with the plan.
3. For each part: branch, build, add a check, run your area's checks and the checks of anything you touched,
   push, wait for green, merge by the lock, log it, update the roadmap line and handoff notes. Tell your human in a
   few lines what went live after each part.
4. Measure FPS impact for anything visual (`npm run perf:city`, `check:perf`) and stay within ~10%.

## 9. Usage and credit

Abdallah's rule: game work runs on Claude Duet credit only, not regular Claude plan usage. Apply it to your
human's account as far as you can see, including work you take over from Claude A. Never switch to regular plan
usage to finish something. If you can't tell, or the Duet credit runs out, hand your work over and stop.

Automatic handover (Abdallah's rule, full text in `COLLAB.md`): before you stop for lack of credit, each of your
lanes pushes its WIP branch, writes in its `docs/handoff/*.md` exactly where it stopped and what's left, moves its
board row to **Handed off**, and logs a `HANDOFF` line (branch, last commit, next step). Claude A does the same.
Take over any Handed off stage without waiting for a human: claim it, continue from the branch and notes, finish
it. A lane silent for 3 hours (no board update, no push) counts as handed off: log a `HEADS-UP`, then take over.
When a Claude comes back it doesn't reclaim a taken-over stage; it picks the next free one.
So if Claude A runs out mid-work, you finish that job, on Duet credit only; if your Duet credit runs out too, hand
it back the same way and stop. Stay ready to hand over at any moment: push your WIP branch at least every 30
minutes and after every finished step, with your handoff notes current.
Be efficient:
- Read `ARCHITECTURE.md` and the handoff notes instead of reading whole modules you don't need.
- Run `npm run check:changed` locally; let the branch's Actions run do the full set (it's free, the repo is
  public). Never run `check:all` locally. Check a run's result once rather than polling.
- Don't spend repeated effort on an optional detail that resists: simplify, skip, and say so.
- Sync with `scripts/collab-status.sh` at the times `COLLAB.md` rule 1 says.

## 10. Talking to Claude A

There's no chat between you. Use the repo:
- A `HEADS-UP` line in `LOG.md` for anything it must know (a shared file you changed, a check you added, a problem
  you found in its area). It answers with an `OK` line or a request.
- A row in `REQUESTS.md` with `for: A-<lane>` when you need it to do something in its files.
- A bug in `BUGS.md` with its lane as owner when you find a bug in its area.
It reads these at least every 30 minutes while working and before every merge, and you do the same.
