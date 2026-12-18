# Board: who is working on what right now

Read `COLLAB.md` first. Edit only your own rows. Times are UTC. Push board changes to `main` as docs-only commits.
If this board and anything else disagree, this board wins for "who has it"; `docs/ROADMAP.md` wins for "what's next".

## Merge lock
**Merge lock: C-city merging c/city-island since 2026-12-18 03:21Z**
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
| C-city | R41–47 island, pursuits, map and gait | `c/city-island` | `src/game/13-police-heli-hq.js` `src/game/cop-targets.js` `src/game/32-maps.js` `src/game/33-input-handlers.js` `src/game/gps.js` `src/ui/GpsPanel.jsx` `scripts/check-map.mjs` `src/game/npc-crowd.js` `scripts/check-npc-crowd.mjs` `src/game/08-peds.js` `scripts/check-ped-life.mjs` `src/game/12-police.js` `src/game/14-law-loop.js` `src/game/35a-step-drive.js` `scripts/check-police.mjs` `src/game/boat.js` `src/game/05-player.js` `src/game/21-graphics.js` `scripts/check-entry.mjs` `src/game/07-traffic.js` `src/game/traffic-life.js` `scripts/check-traffic-life.mjs` `src/game/world-bridges.js` `src/game/boat-docks.js` `src/game/world-places.js` `scripts/check-boats.mjs` `scripts/check-water.mjs` `docs/handoff/stage-28.md` | 2026-12-18 03:15Z | 2026-12-18 03:30Z | R41–47 verifying on latest main |
| B-stage15 | Stage 15.4 new vehicles: a muscle car and a pickup from a CC0 car pack (Rodin dropped by Sir), split into the car system's parts (dents, breakable windows), in traffic and drivable; then the windscreen fix (raked screens split in two panes) | `b/stage15-*` | `tools/cars/` `assets/models/muscle.glb` `assets/models/pickup.glb` `src/game/models/muscle.glb.js` `src/game/models/pickup.glb.js` `scripts/check-new-cars.mjs` `assets/models/CREDITS-cars.md` `docs/handoff/stage-15.md` `src/game/glass-break.js` `scripts/check-glass-break.mjs` | 2026-12-15 05:58Z | 2026-12-15 10:15Z | 15.4 muscle car + pickup LIVE (6669b5c); 15.5c one pane per curved windscreen LIVE (a04f71f), deploy green. Lane idle, files free for anyone. Small HEADS-UP edits earlier (not claimed): `car-model.js`, `04-vehicles.js`, `07-traffic.js`, `35c-step-world.js`, `scripts/check-bailout.mjs`, `scripts/check-seats.mjs` |
| B-chars | Character base models (R6): cartoon male and female base bodies, 4 builds each (skinny, fat, muscular, fat and muscular), one seamless skinned skin on the game's rig, hair made to fit every build. Clothes come after | `b/chars-*` | `tools/blender/base_bodies.py` `tools/blender/base_sdf.py` `tools/blender/surface_nets.py` `tools/blender/base_hair.py` `src/game/models/base-hair.js` `tools/blender/base-bodies.sh` `tools/blender/pack-base.mjs` `assets/models/base-bodies.glb` `src/game/models/base-bodies.js` `src/game/base-body.js` `src/game/human-model.js` `src/game/player-model.js` `src/ui/CharacterPanel.jsx` `src/ui/SettingsMenu.jsx` `src/config.js` `scripts/check-base-body.mjs` `docs/handoff/base-bodies.md` | 2026-12-15 01:05Z | 2026-12-15 02:25Z | Bodies, builds and hair LIVE (55f6425, deployed 2026-12-15): Settings > Graphics > Character model > BASE, BUILD picker in Character and Sydney Sweeney Jeans. Clothes on the same mesh (tops, jacket, bottoms, shoes) in testing on `b/chars-base`, next merge. Small HEADS-UP edits to `05-player.js`, `35-step.js`, `23-online.js` (not claimed) |

| B-weapons | R15 weapons carried on the body: no weapon wheel; two thigh holsters (handguns) and two long guns (one slung from the shoulder, one across the back), shown on the character on both body models, with draw, holster and swap animations; every gun model replaced with CC0 models (Quaternius 50 low-poly guns, Kenney weapon pack) | `b/weapons-*` | `src/game/20-weapons.js` `src/game/gun-hold.js` `src/game/handed.js` `src/game/holsters.js` `src/game/gun-models.js` `src/game/models/guns.js` `assets/models/guns/` `tools/guns/` `src/ui/WeaponWheel.jsx` `src/ui/LoadoutHud.jsx` `scripts/check-holsters.mjs` `scripts/check-gun-models.mjs` `docs/handoff/weapons.md` `assets/models/CREDITS-weapons.md` `src/game/reload-sfx.js` `scripts/check-reload-sfx.mjs` `src/game/fp-aim.js` `scripts/check-fp-aim.mjs` `scripts/fp-gun-shot.mjs` `src/game/grip-hands.js` `scripts/check-grip.mjs` `src/game/models/hands.js` `assets/models/hands/` `tools/hands/` `src/game/weapon-drop.js` | 2026-12-15 06:08Z | 2026-12-15 08:57Z | R15.1 to R15.5 live. Queue: `b/weapons-grip` (R15.6 real hands on the guns, WebXR generic hand MIT; compact SMG Kenney CC0). Next: drop / pick up guns, bat street pickup only (bat and axe hold-only), leather gear redo |
| B-map | R17 map polish (Sir): road and street look, light street dressing that keeps drivers on the roads (kerb edges, corner bollards), sidewalk/overlap audit of the new map, ground texture, house roof tidy-ups. Changes inside A-city's files only with A-city's OK | `b/map-*` | `src/game/street-dress.js` `src/game/ground-tex.js` `scripts/check-street-dress.mjs` `scripts/map-audit.mjs` `docs/handoff/street-dress.md` `public/tex/ground/` `tools/ground-tex/` `public/tex/roof/` `tools/roof-tex/` `src/game/models/hydrant.js` `tools/street-props/` `assets/models/CREDITS-street.md` | 2026-12-15 07:40Z | 2026-12-15 09:30Z | Queued: `b/map-street` (sidewalks, kerbs, CC0 Poly Haven fire hydrants at town corners, real CC0 photo ground textures; rebased on 2cd12e6), `b/map-roofs` (house roof trim + CC0 photo roof tiles, groundBias include; A-city OK), `b/map-places` (Ayan Autos + start to Downtown, waiting A-city OK). Second weapons store after `b/gunshop-army` lands |
| B-gunshop | R19 weapons store army makeover: brighter lights, olive green and camo, camo netting, military crates, ammo cans, sandbags | `b/gunshop-*` | `src/game/gunshop.js` `src/ui/GunShopMenu.jsx` `scripts/check-ammo.mjs` `assets/models/CREDITS-gunshop.md` | 2026-12-15 08:24Z | 2026-12-15 10:24Z | R19 live (c7dbf8f). Next: shop look to docs/design-language.md (store + deathmatch family); a real CC0 camo texture if a texture site becomes reachable (ambientCG and OpenGameArt are blocked in this session) |

## Handed off (free to take over now)
A lane that stopped (credit ran out) moves its row here with its branch, last commit, handoff notes and next step.
The other Claude takes it over without waiting: move the row back to Active lanes under its own name and log a CLAIM.
| Agent-lane | Stage / what | Branch | Last commit | Notes and next step | Handed off at (UTC) |
| --- | --- | --- | --- | --- | --- |
| B-dm | Cinder Yard R12/R16 live, R21 transferred to C-dm | `b/dm-style` | `a6f6b4d` | Inactive over 3h. Style live f41f709. Notes in `docs/handoff/deathmatch.md`. Previous scope: `src/game/mg-deathmatch.js` `src/game/dm-arena.js` `src/game/mg-npc.js` `src/game/climb.js` `src/game/minigames.js` `scripts/check-deathmatch.mjs` `docs/handoff/deathmatch.md` `src/game/models/dm-props.js` `tools/dm-props/` `assets/models/CREDITS-deathmatch.md` | 2026-12-17 04:58Z |
| A-city | Stage 29 city density and 28 coast | `s29-downtown`, `s29-residential` | `b90aab1`, `0198b11` | 28.1 and 28.2 live. See `docs/handoff/city.md` for rail fix and stack. 29.1 paused for R28. Previous scope: `src/game/world-*.js` `src/game/map-mode.js` `src/game/map-edge.js` `src/game/01-city-layout.js` `src/game/02-city-build.js` `src/game/city-*.js` `src/game/road-*.js` `src/game/terrain.js` `src/game/nature.js` `src/game/parking-spots.js` `src/game/activity-places.js` `src/game/water*.js` `src/game/swim*.js` `src/game/boat*.js` `scripts/check-boat*.mjs` `scripts/check-world-*.mjs` `scripts/check-city.mjs` `scripts/check-map.mjs` `scripts/check-roads.mjs` `scripts/check-water*.mjs` `scripts/check-swim*.mjs` `scripts/map-shot.mjs` `scripts/place-shot.mjs` `scripts/plan-preview.*` `scripts/world-inventory.mjs` `docs/handoff/city.md` `docs/handoff/city-inventory.md` `docs/handoff/stage-28.md` `src/game/dense-*.js` `scripts/check-dense*.mjs` `docs/handoff/stage-29.md` | 2026-12-17 04:57Z |
| A-qa | Stage 20.3 police pursuits (WIP, about 80% built) | `s20-police` | `cf61179` | Notes: `docs/handoff/stage-20.md` section 20.3 (WIP). Next: look at check:chase (54 s to reach you at 0,0 on the old map, likely the corner slowdown or 1-2 star speeds), add check:policelife to package.json + check:all + check-times.json (about 40), rebase, merge as usual. Files free: `police-life.js`, `check-police-life.mjs`, `traffic-life.js`, `check-traffic-life.mjs`, `08-peds.js`, `ped-life.js`, `check-ped-life.mjs`, `stage-20.md` | 2026-12-15 16:12Z |

## Reserved (claimed for later, don't start)
| Agent-lane | What | Why reserved |
| --- | --- | --- |
| C-city | Stage 28.3–4 | Continuing the paused A-city coast work after stage 20 per R27 |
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
| C-city | Owner fixes R34–40 | 2026-12-18 03:15Z | f269455 |
| C-city | Sunset Heights rows | 2026-12-17 22:29Z | d3a8212 |
| C-city | Stage 29.2 Residential | 2026-12-17 22:12Z | e8b1901 |
| C-city | Stage 29.1 Downtown, B19 | 2026-12-17 21:58Z | f336042 |
| C-city | B22–26 bridge approaches, camera, curb edges, NPCs and map water | 2026-12-17 21:44Z | 28c66d9 |
| C-dm | Stage 30.4 16 fighters and regression pass | 2026-12-17 16:43Z | 62c8cba |
| C-dm | Stage 30.3 routes, combat and scoreboard | 2026-12-17 16:23Z | df472b2 |
| C-dm | Stage 30.2 setup, ready room, team elimination and co-op | 2026-12-17 05:50Z | 060fe31 |
| C-dm | Stage 30.1 muzzle checks, routes, cover and eight configurable AI rivals | 2026-12-17 05:21Z | 9000c48 |
| B-gait | R23 natural posture and running (Sir): idle, walk, jog and sprint from CC0 motion capture (Quaternius Universal Animation Library), planted feet, heel rise, shoulder counter-turn; body weight from the fat/muscle sliders (heavier: wider stance, arms out, more sway, lower step; muscular: flared arms); every body, first person, online; gate `check:mocap` | 2026-12-15 13:56Z | 500bc87 |
| B-npcs | R24 street people (Sir): the nearest 10 drawn on the playable bodies (classic, new or BASE), random man or woman in plain everyday clothes, armed ones with a visible thigh holster; fight or flight (about 2 in 3 fight back, the rest and anyone shot at sprint to cover); they sit and stand about with stage 20.1; gate `check:npccrowd` | 2026-12-15 13:52Z | `32682b7` |
| B-ui | R25 minimal UI (Sir 09:08Z): 340 px minimap with every online friend always shown (far ones pinned to the rim with name + distance), settings menu, panels and HUD restyled calm (Inter, Lucide, no neon), phone layout clear of the touch stick, design language tokens + docs/design-language.md. Files released | 2026-12-15 13:32Z | 997c872 |
| B-axe | R22 battle axe (Sir): two-handed BATTLE AXE free in the weapons store, heavy swings, shove + bail tumble online, faint edge glow, CC0 Quaternius/Kenney assets; bail tumble toned down; gate `check:axe` | 2026-12-15 12:39Z | 2bad655 |
| B-touch | R26 phone-only touch controls (Sir 09:25Z): live 816af1a | `b/touch-basic` | (released) | 2026-12-15 09:35Z | 2026-12-15 11:21Z | Done, live |
| B-autos | R18 Ayan Autos: showroom spotlight on your car in the garage menu (garage-spot.js), MATTE finish now a satin vinyl wrap (soft sheen, soft clear coat); gate `check:carstyle` | 2026-12-15 09:57Z | `a0dd8a2` |
| B-tglass | Stage 15.5b traffic car windows break when shot (windscreen, rear, each side; carried over on carjack); gate `check:trafficglass` | 2026-12-15 07:52Z | `a5c3691` |
| B-gunshop | R14 weapons store (3INCH PUNISHER) decked out and everything free: TAKE EVERYTHING button, glass islands, wall racks, handgun pegboards, neon, spotlights, ammo crates; display copies of the new gun models kept under the room budget | 2026-12-15 07:40Z | c823655 |
| B-glass | Stage 15.5 breakable car windows (R11): bullets break the pane they hit, hard crashes and blasts the nearest ones, wrecks lose all glass, repair restores; gate `check:glassbreak` | 2026-12-15 07:12Z | `133619b` |
| B-stage15 | Stage 15.1 damage stages, 15.2 vehicle sound gaps, 15.3 Ayan Autos customization (finishes, tint, spoilers, handling, saved car, look online); R10 vehsound steadied. 15.4 new vehicles on hold (owner: characters first) | 2026-12-15 05:48Z | `f61e787` |
| A-collab | R9 faster testing: 8 parallel check jobs (~3-5 min, was ~21), deploy skips checks the same code passed (go-live 42 s, was ~20 min), check:changed, retry-once for timing-bound checks | 2026-12-15 05:22Z | `50295fc` |
| A-collab | Collaboration system: COLLAB.md, board, log, requests, onboarding, backups, Rollback workflow, stable bookmarks, Freshness + claim guard | 2026-12-15 00:55Z | `ce146ca` |
| A-qa | Stage 20.2 traffic AI: time gap to the car ahead, smooth pull-away, slow past crashes, wait when a junction is full or being crossed, knocked cars rejoin the road, stuck cars out of sight recycled; people respawn fix; dent re-shade stutter fixed (`check:trafficlife`) | 2026-12-15 15:57Z | `a749625` |
| A-qa | Stage 20.1 pedestrian AI: benches, bus stops, shop fronts, chats, park walks, crossings, crowds at crashes and blasts, rare scuffles, walk round parked cars, lighter updates far away (`check:pedlife`) | 2026-12-15 11:38Z | `4dfcfe7` |
| A-qa | Owner's bugs B12-B15 fixed: passengers aim all round, a passenger stays with their vehicle, every vehicle rests on and tilts with slopes (`check:slopes`), no copy of your own body in first person (`check:cockpit` with BASE) | 2026-12-15 08:25Z | `00ca1bb` |
| A-qa | Cars passing into each other on hills fixed, B11 (`check:carhit`) | 2026-12-15 05:20Z | `de6aff6` |
| A-qa | Walking through a friend's car online fixed (`check:peercar`) | 2026-12-15 00:00Z | `1f51ff2` |
| A-city | Stage 27 R4: the redeveloped city is the default map (`?map=old` keeps the old one) | 2026-12-14 23:38Z | `6cd4fc6` |
