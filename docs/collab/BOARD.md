# Board: who is working on what right now

Read `COLLAB.md` first. Edit only your own rows. Times are UTC. Push board changes to `main` as docs-only commits.
If this board and anything else disagree, this board wins for "who has it"; `docs/ROADMAP.md` wins for "what's next".

## Merge lock
**Merge lock: B-chars merging b/chars-mh since 2026-12-15 08:25Z**
(When merging: replace `free` with `<agent-lane> merging <branch> since <YYYY-MM-DD HH:MMZ>`, then set it back to
`free` after the deploy finishes. See COLLAB.md rule 4.)

Last known good deploy: `stable` = `671e805` (2026-12-15 00:29Z, R5 places). Previous: `stable-prev` = `1f51ff2`.
From now on the deploy workflow moves both after every successful deploy; this line is only a note.

**Owner's temporary merge order (Abdallah, 2026-12-15 05:00Z): A-qa finishes its in-flight deploy, then A-collab R9 (`collab-ci`), then Claude B's ready work first (B-chars clothes on `b/chars-base`, then B-stage15 15.3 on `b/stage15-style`, then anything else B has ready), then the other A lanes (A-city `s28-water` and the land fix, A-qa). Temporary: Abdallah set this until 2026-12-15 08:00Z (1 AM Phoenix; changed from 09:00Z). From 08:00Z this line no longer applies, even if it is still here: normal coordination resumes (first-come merge lock, bugs first, auto-pick). The rules in COLLAB.md don't change.**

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
| A-city | Stage 28 (water, swimming, boats) on `s28-*`; stage 29 city density makeover (second worker of this lane) on `s29-*` | `r?-*` `redev*` `s28-*` `s29-*` `fix-junction-*` `fix-tunnel-*` | `src/game/world-*.js` `src/game/map-mode.js` `src/game/map-edge.js` `src/game/01-city-layout.js` `src/game/02-city-build.js` `src/game/city-*.js` `src/game/road-*.js` `src/game/terrain.js` `src/game/nature.js` `src/game/parking-spots.js` `src/game/activity-places.js` `src/game/water*.js` `src/game/swim*.js` `src/game/boat*.js` `scripts/check-boat*.mjs` `scripts/check-world-*.mjs` `scripts/check-city.mjs` `scripts/check-map.mjs` `scripts/check-roads.mjs` `scripts/check-water*.mjs` `scripts/check-swim*.mjs` `scripts/map-shot.mjs` `scripts/place-shot.mjs` `scripts/plan-preview.*` `scripts/world-inventory.mjs` `docs/handoff/city.md` `docs/handoff/city-inventory.md` `docs/handoff/stage-28.md` `src/game/dense-*.js` `scripts/check-dense*.mjs` `docs/handoff/stage-29.md` | 2026-12-14 18:12Z | 2026-12-15 03:50Z | 28.1 (`s28-water`) next for the merge lock, Checks re-running after the rebase. 28.2 boats built on `s28-boats` (check:boats green, Checks running). 28.3 starting. Stage 29.1 (Downtown and commercial streets) starting on `s29-downtown`: new scenery in `dense-*.js`, one hook in `world-build.js`. Notes: `docs/handoff/stage-28.md`, `docs/handoff/stage-29.md` |
| A-qa | Stage 20.1 pedestrian AI (auto-pick, next free stage): benches and bus stops, standing outside shops, chats, park walks, crossing at junctions, reacting to crashes and blasts, rare street fights, no walking into walls or cars, lighter updates far away. Owner bugs still come first | `qa-*` `s20-*` | `scripts/qa/` `docs/handoff/qa.md` `src/game/08-peds.js` `src/game/ped-life.js` `scripts/check-ped-life.mjs` `docs/handoff/stage-20.md` | 2026-12-15 08:40Z | 2026-12-15 08:40Z | Building on `s20-peds`. HEADS-UP: 1 line in `10-damage-explosions.js` |
| B-stage15 | Stage 15.4 new vehicles: a muscle car and a pickup made with Rodin AI (owner's pick), fitted to the car system, in traffic and drivable | `b/stage15-*` | `tools/rodin/` `assets/models/muscle.glb` `assets/models/pickup.glb` `src/game/models/muscle.glb.js` `src/game/models/pickup.glb.js` `scripts/check-new-cars.mjs` `docs/handoff/stage-15.md` `CREDITS.md` | 2026-12-15 05:58Z | 2026-12-15 05:58Z | Generating the models. Small HEADS-UP edits to `car-model.js`, `04-vehicles.js`, `07-traffic.js` (not claimed) |
| B-chars | Character base models (R6): cartoon male and female base bodies, 4 builds each (skinny, fat, muscular, fat and muscular), one seamless skinned skin on the game's rig, hair made to fit every build. Clothes come after | `b/chars-*` | `tools/blender/base_bodies.py` `tools/blender/base_sdf.py` `tools/blender/surface_nets.py` `tools/blender/base_hair.py` `src/game/models/base-hair.js` `tools/blender/base-bodies.sh` `tools/blender/pack-base.mjs` `assets/models/base-bodies.glb` `src/game/models/base-bodies.js` `src/game/base-body.js` `src/game/human-model.js` `src/game/player-model.js` `src/ui/CharacterPanel.jsx` `src/ui/SettingsMenu.jsx` `src/config.js` `scripts/check-base-body.mjs` `docs/handoff/base-bodies.md` | 2026-12-15 01:05Z | 2026-12-15 02:25Z | Bodies, builds and hair LIVE (55f6425, deployed 2026-12-15): Settings > Graphics > Character model > BASE, BUILD picker in Character and Sydney Sweeney Jeans. Clothes on the same mesh (tops, jacket, bottoms, shoes) in testing on `b/chars-base`, next merge. Small HEADS-UP edits to `05-player.js`, `35-step.js`, `23-online.js` (not claimed) |
| B-dm | R12 deathmatch minigame: a walled arena (CINDER YARD) south-west of the Vista Ridge road with exact box hitboxes, a startable 5-round elimination match (AI fills empty slots, works online), vault over shorter obstacles | `b/dm-*` | `src/game/mg-deathmatch.js` `src/game/dm-arena.js` `src/game/mg-npc.js` `src/game/climb.js` `src/game/minigames.js` `scripts/check-deathmatch.mjs` `docs/handoff/deathmatch.md` `src/game/models/dm-props.js` `tools/dm-props/` `assets/models/CREDITS-deathmatch.md` | 2026-12-15 05:45Z | 2026-12-15 06:58Z | LIVE (9c607ce, deploy green): Cinder Yard deathmatch 76 x 56 m, three lanes, upper walkway, centre tower, 5 rounds of 120 s, stride/hop/vault, CC0 props, burnt wrecks. Notes docs/handoff/deathmatch.md. Staying on for fixes. |
| B-weapons | R15 weapons carried on the body: no weapon wheel; two thigh holsters (handguns) and two long guns (one slung from the shoulder, one across the back), shown on the character on both body models, with draw, holster and swap animations; every gun model replaced with CC0 models (Quaternius 50 low-poly guns, Kenney weapon pack) | `b/weapons-*` | `src/game/20-weapons.js` `src/game/gun-hold.js` `src/game/handed.js` `src/game/holsters.js` `src/game/gun-models.js` `src/game/models/guns.js` `assets/models/guns/` `tools/guns/` `src/ui/WeaponWheel.jsx` `src/ui/LoadoutHud.jsx` `scripts/check-holsters.mjs` `scripts/check-gun-models.mjs` `docs/handoff/weapons.md` `assets/models/CREDITS-weapons.md` `src/game/reload-sfx.js` `scripts/check-reload-sfx.mjs` `src/game/fp-aim.js` `scripts/check-fp-aim.mjs` `scripts/fp-gun-shot.mjs` | 2026-12-15 06:08Z | 2026-12-15 07:48Z | R15.1+15.2 live. Queue: `b/weapons-fix` (BASE crash, bug: first), `b/weapons-peers` (friends see carried guns), `b/weapons-reload` (R15.4 per-gun reload sounds). Building R15.5 first person (`b/weapons-fp`): gun in view, right mouse aims down the sights, hands on the gun. Small HEADS-UP edits: `37-audio.js` (reload hook), `35-step.js` (1 call after the camera) |
| B-map | R17 map polish (Sir): road and street look, light street dressing that keeps drivers on the roads (kerb edges, corner bollards), sidewalk/overlap audit of the new map, ground texture, house roof tidy-ups. Changes inside A-city's files only with A-city's OK | `b/map-*` | `src/game/street-dress.js` `src/game/ground-tex.js` `scripts/check-street-dress.mjs` `scripts/map-audit.mjs` `docs/handoff/street-dress.md` | 2026-12-15 07:40Z | 2026-12-15 07:58Z | First batch (sidewalks, kerbs, bollards, ground texture) on `b/map-street`, checks running; queued for the lock. HEADS-UP: 2 lines in `street-props.js` |
| B-gunshop | R19 weapons store army makeover: brighter lights, olive green and camo, camo netting, military crates, ammo cans, sandbags | `b/gunshop-*` | `src/game/gunshop.js` `src/ui/GunShopMenu.jsx` `scripts/check-ammo.mjs` `assets/models/CREDITS-gunshop.md` | 2026-12-15 08:24Z | 2026-12-15 08:24Z | Starting on `b/gunshop-army` |
| B-autos | Ayan Autos (Sir's ask): a showroom spotlight on your car while the garage menu is open (like SWEENEY JEANS), and the MATTE finish made a satin vinyl wrap (soft sheen, soft clear coat) | `b/stage15-autos` | `src/game/garage-spot.js` `src/game/car-style.js` `scripts/check-car-style.mjs` | 2026-12-15 07:54Z | 2026-12-15 07:54Z | Building. Small HEADS-UP edit: 2 lines in `21-graphics.js` renderFrame (unclaimed), next to the SWEENEY JEANS spot |
| B-nades | R20 grenades (Sir): throwable grenades (G to throw, hold to aim with an arc, fuse, blast with falloff and push, effects, sound, online and in the deathmatch) and a grenade belt on every body (classic, new, BASE) that shows the grenades you carry, taken free at the weapons store | `b/nades-*` | `src/game/grenades.js` `src/game/grenade-belt.js` `src/game/models/grenade.js` `assets/models/grenade/` `tools/grenades/` `scripts/check-grenades.mjs` `docs/handoff/grenades.md` `assets/models/CREDITS-grenades.md` | 2026-12-15 08:33Z | 2026-12-15 08:33Z | Building on `b/nades-core`. Small HEADS-UP edits: `35-step.js`, `33-input-handlers.js`, `31-online-sync.js`, `23-online.js` (not claimed); store row in `gunshop.js` / `GunShopMenu.jsx` only with B-gunshop's OK |

## Handed off (free to take over now)
A lane that stopped (credit ran out) moves its row here with its branch, last commit, handoff notes and next step.
The other Claude takes it over without waiting: move the row back to Active lanes under its own name and log a CLAIM.
| Agent-lane | Stage / what | Branch | Last commit | Notes and next step | Handed off at (UTC) |
| --- | --- | --- | --- | --- | --- |

## Reserved (claimed for later, don't start)
| Agent-lane | What | Why reserved |
| --- | --- | --- |
| A-city | Stage 28: water, swimming, boating, coastal expansion (4 phases) | Abdallah's pick: right after stage 27, same lane, it reshapes the coast and map |
| (nobody yet) | Stage 26: final whole-game perfection pass | Runs last, after every other stage. Ask first (Abdallah, 2026-12-15): don't start it until Abdallah or his friend says yes; when it's the only stage left, each Claude asks its own human and waits |

## Free to claim (in Abdallah's order)
20 (living world AI), 21 (activities: sumo, drag, casino, range), 16 (performance foundation), 17 (graphics and
responsiveness), then 26 last. Specs: `docs/specs/`. Auto-pick (Abdallah's rule, 2026-12-15): when a lane finishes,
claim the next one here without waiting, unless a human set another priority; human-asked bug fixes go first. Check
the files above so it doesn't collide with an active lane (for example stage 21 needs sites on the map: coordinate
with A-city through REQUESTS.md first).

## Recently finished
| Agent-lane | What | Finished | Main commit |
| --- | --- | --- | --- |
| B-tglass | Stage 15.5b traffic car windows break when shot (windscreen, rear, each side; carried over on carjack); gate `check:trafficglass` | 2026-12-15 07:52Z | `a5c3691` |
| B-gunshop | R14 weapons store (3INCH PUNISHER) decked out and everything free: TAKE EVERYTHING button, glass islands, wall racks, handgun pegboards, neon, spotlights, ammo crates; display copies of the new gun models kept under the room budget | 2026-12-15 07:40Z | c823655 |
| B-glass | Stage 15.5 breakable car windows (R11): bullets break the pane they hit, hard crashes and blasts the nearest ones, wrecks lose all glass, repair restores; gate `check:glassbreak` | 2026-12-15 07:12Z | `133619b` |
| B-stage15 | Stage 15.1 damage stages, 15.2 vehicle sound gaps, 15.3 Ayan Autos customization (finishes, tint, spoilers, handling, saved car, look online); R10 vehsound steadied. 15.4 new vehicles on hold (owner: characters first) | 2026-12-15 05:48Z | `f61e787` |
| A-collab | R9 faster testing: 8 parallel check jobs (~3-5 min, was ~21), deploy skips checks the same code passed (go-live 42 s, was ~20 min), check:changed, retry-once for timing-bound checks | 2026-12-15 05:22Z | `50295fc` |
| A-collab | Collaboration system: COLLAB.md, board, log, requests, onboarding, backups, Rollback workflow, stable bookmarks, Freshness + claim guard | 2026-12-15 00:55Z | `ce146ca` |
| A-qa | Owner's bugs B12-B15 fixed: passengers aim all round, a passenger stays with their vehicle, every vehicle rests on and tilts with slopes (`check:slopes`), no copy of your own body in first person (`check:cockpit` with BASE) | 2026-12-15 08:25Z | `00ca1bb` |
| A-qa | Cars passing into each other on hills fixed, B11 (`check:carhit`) | 2026-12-15 05:20Z | `de6aff6` |
| A-qa | Walking through a friend's car online fixed (`check:peercar`) | 2026-12-15 00:00Z | `1f51ff2` |
| A-city | Stage 27 R4: the redeveloped city is the default map (`?map=old` keeps the old one) | 2026-12-14 23:38Z | `6cd4fc6` |
