# Board: who is working on what right now

Read `COLLAB.md` first. Edit only your own rows. Times are UTC. Push board changes to `main` as docs-only commits.
If this board and anything else disagree, this board wins for "who has it"; `docs/ROADMAP.md` wins for "what's next".

## Merge lock
**Merge lock: A-city merging r6-polish since 2026-12-15 01:07Z**
(When merging: replace `free` with `<agent-lane> merging <branch> since <YYYY-MM-DD HH:MMZ>`, then set it back to
`free` after the deploy finishes. See COLLAB.md rule 4.)

Last known good deploy: `stable` = `671e805` (2026-12-15 00:29Z, R5 places). Previous: `stable-prev` = `1f51ff2`.
From now on the deploy workflow moves both after every successful deploy; this line is only a note.

## Active lanes
One row per **worker** (each parallel session/thread of a Claude is its own worker, e.g. `A-city`, `A-qa`,
`B-stage15`). The Branch and Files cells are read by `scripts/check-claims.mjs`, so write them as `backticked` items:
branches (globs allowed: `qa-*`) and exact repo paths or globs (`src/game/world-*.js`, folders end with `/`).
Never list files everyone edits (`package.json`, `.github/workflows/deploy.yml`, `checks.yml`, `HANDOFF.md`,
`ARCHITECTURE.md`, `docs/ROADMAP.md`, `docs/collab/*`): add to those with care instead (COLLAB.md rule 6).
Before adding a row: `node scripts/check-claims.mjs --who <path>` for each file, and after editing the board
`node scripts/check-claims.mjs --board` must pass.

| Agent-lane | Working on | Branch | Files / systems it owns while active | Started | Last update | Status |
| --- | --- | --- | --- | --- | --- | --- |
| A-collab | Collaboration system: COLLAB.md, board, log, requests, onboarding, backups, Rollback workflow, stable bookmarks, Freshness + claim guard | 2026-12-15 00:55Z | `ce146ca` |
| A-city | Stage 27 city redevelopment: R5 live, last part (neon at hotel and pier) on `r6-polish`. Stage 28 (water, swimming, boats) started on `s28-water`, same lane | `r?-*` `redev*` `s28-*` | `src/game/world-*.js` `src/game/map-mode.js` `src/game/map-edge.js` `src/game/01-city-layout.js` `src/game/02-city-build.js` `src/game/city-*.js` `src/game/road-*.js` `src/game/terrain.js` `src/game/nature.js` `src/game/parking-spots.js` `src/game/activity-places.js` `src/game/water*.js` `src/game/swim*.js` `scripts/check-world-*.mjs` `scripts/check-city.mjs` `scripts/check-map.mjs` `scripts/check-roads.mjs` `scripts/check-water*.mjs` `scripts/check-swim*.mjs` `scripts/map-shot.mjs` `scripts/place-shot.mjs` `scripts/plan-preview.*` `scripts/world-inventory.mjs` `docs/handoff/city.md` `docs/handoff/city-inventory.md` `docs/handoff/stage-28.md` | 2026-12-14 18:12Z | 2026-12-15 00:45Z | R5 live (`671e805`). `r6-polish` (neon, docs) waiting for its checks and the merge lock. 28.1 in progress: lake-to-sea channel west of Mirror Lake, 2 road bridges, deeper lake, open sea round the city, swimming. Will also edit cores `05-player.js`, `16-onfoot-falls.js`, `34-vehicle-physics.js`, `21-graphics.js` in small diffs with a HEADS-UP first (not claimed). Notes: `docs/handoff/city.md` |
| A-qa | Glitch hunt: automated QA runs, bug list, small fixes in unclaimed areas (announced in the log first) | `qa-*` | `scripts/qa/` `docs/handoff/qa.md` | 2026-12-14 03:00Z | 2026-12-15 00:00Z | "Walk through a friend's car online" fix live (`1f51ff2`). Continues hunting. Notes: `docs/handoff/qa.md` |
| B-chars | Character base models (R6): cartoon male and female base bodies, 4 builds each (skinny, fat, muscular, fat and muscular), one seamless skinned skin on the game's rig, hair made to fit every build. Clothes come after | `b/chars-*` | `tools/blender/base_bodies.py` `tools/blender/base-bodies.sh` `tools/blender/pack-base.mjs` `assets/models/base-bodies.glb` `src/game/models/base-bodies.js` `src/game/base-body.js` `src/game/human-model.js` `src/game/player-model.js` `src/ui/CharacterPanel.jsx` `src/ui/SettingsMenu.jsx` `src/config.js` `scripts/check-base-body.mjs` `docs/handoff/base-bodies.md` | 2026-12-15 01:05Z | 2026-12-15 01:05Z | Starting: Blender base bodies. Will also edit cores `05-player.js` and `35-step.js` in small diffs with a HEADS-UP first (not claimed) |
| B-stage15 | Stage 15 vehicle content. 15.1 damage stages (`b/stage15-damage`) and 15.2 sound gaps (`b/stage15-sound`) built, waiting for the merge lock. 15.3 Ayan Autos customization now. 15.4 later, files added to this row before it | `b/stage15-*` | `src/game/10-damage-explosions.js` `src/game/damage-look.js` `scripts/check-damage-look.mjs` `src/game/37-audio.js` `src/game/audio-synth.js` `scripts/check-veh-sound.mjs` `src/game/17-garage-style.js` `src/game/car-style.js` `src/ui/GarageMenu.jsx` `scripts/check-car-style.mjs` `docs/handoff/stage-15.md` | 2026-12-15 00:37Z | 2026-12-15 00:58Z | 15.1 and 15.2 ready, waiting for the lock. 15.3 in progress: paint finishes, more rim and neon colours, window tint, spoilers, handling upgrade, saved and synced online (small HEADS-UP edits to `23-online.js` and `31-online-sync.js`, not claimed) |

## Reserved (claimed for later, don't start)
| Agent-lane | What | Why reserved |
| --- | --- | --- |
| A-city | Stage 28: water, swimming, boating, coastal expansion (4 phases) | Abdallah's pick: right after stage 27, same lane, it reshapes the coast and map |
| (nobody yet) | Stage 26: final whole-game perfection pass | Runs last, after every other stage |

## Free to claim (in Abdallah's order)
Stage 15 (vehicle content), 20 (living world AI), 21 (activities: sumo, drag, casino, range), 16 (performance
foundation), 17 (graphics and responsiveness). Specs: `docs/specs/`. A human picks which one a Claude takes; check
the files above so it doesn't collide with an active lane (for example stage 21 needs sites on the map: coordinate
with A-city through REQUESTS.md first).

## Recently finished
| Agent-lane | What | Finished | Main commit |
| --- | --- | --- | --- |
| A-qa | Walking through a friend's car online fixed (`check:peercar`) | 2026-12-15 00:00Z | `1f51ff2` |
| A-city | Stage 27 R4: the redeveloped city is the default map (`?map=old` keeps the old one) | 2026-12-14 23:38Z | `6cd4fc6` |
