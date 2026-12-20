# Handoff guide

Read this first if you are picking up work on Drift District (for example from a regular Claude chat). It says how
to work on the game safely, what state every stage is in, and where the detailed notes for unfinished stages are.
It is kept up to date with every merge; anything that no longer matters is removed.

Three agents share this repo: **Claude A** (paused, `A-*`, `a/*`), **Claude B** (`B-*`, `b/*`) and
**Codex** (taking over Claude A’s unfinished work, `C-*`, `c/*`). All follow the same rules. Every session
follows `COLLAB.md`: sync with `bash scripts/collab-status.sh`, claim on `docs/collab/BOARD.md` before starting, one
merge at a time by the merge lock, log every merge in `docs/collab/LOG.md`, asks in `docs/collab/REQUESTS.md`, bugs in
`docs/collab/BUGS.md`. The roadmap is `docs/ROADMAP.md`; reference images are in `docs/refs/`.

## The project
- Repo: `akhair-a11y/drift-district` (public since Dec 13: never commit secrets or personal details). Live game: https://drift-district.akhair.workers.dev
- React + three.js r128 + Vite, served by a Cloudflare Worker (`worker/index.js`, rooms as Durable Objects).
- Code map: `ARCHITECTURE.md` (every module in `src/game/`, what it owns, and a changelog per stage). Read it before editing.
- Always `git pull` first: several sessions edit this repo.

## Rules (from the owner, apply to every change)
- Keep the game original: no real brands, no names, logos, maps or characters from other games (no GTA, no WWE).
- No Claude, Anthropic, OpenAI or Codex branding anywhere in the game.
- Don't break driving, shooting, police, customization, online play or the hidden `iamgod` cheat (with it on, wanted stars never go away, and crimes raise them from 0 too: they only go up).
- Stay light: 3 to 4 friends play in the browser. No big libraries; keep draw calls and triangles close to now.
- If a feature is too hard or too costly, simplify or skip it and say so in the changelog.

## Setup and testing
```bash
npm install
npm run dev          # quick dev server (no online rooms)
npm run check:changed  # only the checks your change needs (R9); GitHub runs everything on your branch
npm run check:all    # every game check, headless (real game code, no browser), 20+ min serial
npm run build
```
- The checks run the real game modules in Node through `scripts/headless.mjs` (`bootGame()` loads every `src/game/NN-*.js`). There are no screenshots: a browser that can draw the 3D game can't run in the cloud sessions, so test with headless checks.
- **Checks are repeatable**: `headless.mjs` replaces `Math.random` with a seeded generator (seed 1), so every run sees the same traffic, police and fights. A check that fails therefore fails every time until fixed: fix the cause, don't re-run it. To hunt for weak spots, run a check with other seeds (`HEADLESS_SEED=7 npm run check:cops`); a new check should pass on a handful of seeds, not just the default. Changes elsewhere shift the random sequence, so a check that only passes on lucky numbers can still break later. Note: three.js draws a random id for every object, geometry and material it makes, so a change that makes more or fewer of them shifts the seeded traffic and fights too (the Blender players did); a check that then fails was leaning on one traffic layout, so make it robust (`check:audio`'s handbrake slide now retries its run-up).
- Each stage added its own check (`check:fit`, `check:rig`, `check:bail`, `check:dive`, `check:law`, `check:heli`, `check:cops`, `check:cars`, `check:waypoint`, `check:audio`, `check:sounds`, `check:radio`, `check:chase`, `check:look`, `check:wrestle`, `check:city`, `check:entry`, `check:lock`, `check:chain`, `check:copnet`, `check:netrocket`, `check:meleefx`, `check:perf`, `check:heliswing`, `check:activity`, `check:manhunt`, `check:heliroute`, `check:obstacle`). Add a check for new features and add it to `check:all` (the workflows read that list). `check:interiors` covers the Ayan Autos, Race HQ and FEEL BLONDE interiors. `check:stance` covers crouch, prone and the body lean. `check:ammo` covers the ammo economy and the gun shop. `check:players` covers the Blender people. `check:swatch` covers the customizer preview light and drag-to-turn. `check:reflect` covers reflections keeping their colour (shader guards against NaN / over-bright pixels, `safe-shade.js`).
- GitHub Actions (Dec 13): the repo is public, so Actions minutes are free. Both workflows skip pushes that only change `.md` files or `docs/`, cache `node_modules`, and a newer push to the same branch cancels the older checks run. Slowest gate: `check:bail` (~9 of its ~11 min are the passenger-slide body test raycasting every body point every third frame); speeding that up is a possible later job for its owner.
- Parallel checks (R9, Dec 15): `checks.yml` and `deploy.yml` both call `check-suite.yml`: the build plus `check:all` split into 8 jobs by `scripts/check-suite.mjs` (balanced by `scripts/check-times.json`; `--show 8` prints the split). Deploy skips the checks when a branch run already passed the same code (`scripts/code-hash.sh`, recorded as a `passed-<hash>` artifact). Timing-bound checks (`check:cops`, `check:chase`, `check:audio`) are re-run once in the job on failure and flagged with a warning (`RETRY_ONCE` in `check-suite.mjs`). Any other failure: re-run just that job (`gh api -X POST repos/akhair-a11y/drift-district/actions/runs/<id>/rerun-failed-jobs`); don't change the test.
- Scratch scripts that import `three` must live inside the repo (e.g. `scripts/tmp/`); never commit them.

## Branch, merge, deploy
1. Work on a branch (`a/*`, `b/*` or `c/*`). Pushing a branch runs `.github/workflows/checks.yml` (all checks + build), no deploy.
2. When it passes, rebase on the latest `main` if it moved and fast-forward `main` to it.
3. Pushing `main` deploys (`deploy.yml` runs every check unless this exact code already passed on a branch, then builds and deploys). A failing check stops the deploy, so the live game keeps the last good version.
4. Backups: `stable` / `stable-prev` follow the last good deploys automatically; before a major merge run `bash scripts/backup.sh <what>` (a `backup/...` branch; tag pushes are refused). To put an old version live fast, run the Rollback workflow: `scripts/rollback.md`. Take the merge lock on the board first (COLLAB.md rule 4).
5. Changes that only touch `HANDOFF.md`, `docs/`, `ARCHITECTURE.md` or `README.md` don't redeploy.
6. Push work in progress to its branch often, so nothing exists only in one session.

## State of every stage (roadmap from the owner's update list)
| Stage | What | State |
| --- | --- | --- |
| 1 | Bailing out of moving cars, entering from either side | live |
| 2 | Skydiving and diving | live |
| 3 | Helicopter graphics | live |
| 4 | Cops keep their distance | live |
| 5 | Detailed cars (truck, bus, ambulance, fire truck, bikes left for stage 12) | live |
| 6 | Human-looking players, male/female, more clothes | live |
| 7 | Soundtrack and audio settings | live; engine sound reworked Dec 13 to be smoother and lighter after owner feedback (per-type engine waveforms in `37-audio.js`, see changelog) |
| 8 | Map waypoints | live |
| 9 | Wrestling minigame (DD Arena) | done, all 3 parts live (arena, NPC matches, friends online + ring extras) plus the Dec 13 online fix (`check:wrnet`): see `docs/handoff/stage-9.md` |
| 10 | Police fixes (helicopters, evade bug, second station) | live |
| 11 | City visual overhaul | live (3 parts) plus the car-entry freeze and glitchy-walls fixes: see `docs/handoff/stage-11.md` |
| 12 | Vehicle visual pass 2 | done, live: see `docs/handoff/stage-12.md` |
| 13 | Driving feel, chase camera, body sway and doors, first-person driving | live Dec 14 (first-person interior fix Dec 14, part 5): see `docs/handoff/stage-13.md` |
| Bikes | Bike crashes: riderless bikes tip over and scrape to a stop, explosions slide bikes instead of launching them | see `docs/handoff/bike-crash.md` |
| Ramps | Ramp edge fix: hitting a ramp's side or a deck edge bumps or deflects the car instead of launching it into the sky | see `docs/handoff/ramp-edge.md` |
| P4 | Drive-bys: driver one-handed only, leans out of the window (spring), camera pans to the side, friends see it | see `docs/handoff/p4-driveby.md` |
| P5 | F controls (tap takes a friend's car, hold rides along; E is "use", kick on X), seat counts, passengers aim only out of their own window (Dec 14) | see `docs/handoff/p5-seats.md` |
| 14 | Player and combat polish (movement, melee, shooting feel, falls, climbing, weapon hands, air shooting) | 14.1 to 14.8 live; melee overhaul by the original thread, see `docs/handoff/stage-14.md` |
| 19 | Environment: drivable garage, rooftops, street objects | 19.1 garage, 19.2 rooftops and 19.3 street objects live (stage 19 complete; all three went live in one push): see `docs/handoff/stage-19.md` |
| B2 | Batch 2: race in your own car + stronger rivals, parachute, hair | all 3 parts live (hair changes `human-model.js` / `05-player.js` visually only): see `docs/handoff/batch2.md` |
| P1 melee | GTA-style melee overhaul (exaggerated swings, knockback, launches, springy reactions, online) | live: see `docs/handoff/p1-melee.md` |
| FPS / ping | FPS and ping counter on the HUD (his ask, Dec 14) | live: see `docs/handoff/perf-hud.md` |
| Heli swing | Helicopter sharp turn: Shift + A / D swings the tail round (his ask, Dec 14) | live: see `docs/handoff/heli-swing.md` |
| 27 | Natural open-world map makeover (curved roads, T-junctions, organic blocks) | 27.1 (road network, curved-road support, test section SUNSET BENDS) and 27.2 (suburbs: PINE HOLLOW, WILLOW CRESCENT, EASTRIDGE parkway, cul-de-sacs, junctions part way along grid roads) and 27.3 (terrain: VISTA RIDGE hill with villas and a lookout, MIRROR LAKE park; `terrain.js`, `nature.js`): see `docs/handoff/stage-27.md`; restore point `restore/before-map-27`; 27.4 whole-map check (`check:map`: same map every boot, places reachable, police, people, counts). Stage 27 done |
| 18 | Audio and interface (sound gaps, radio, HUD, GPS) | done: 18.1 sound gaps, 18.2 radio, the sound mix fixes (engine bass, 30% vehicle volume, soft footsteps), 18.3 HUD redesign, 18.4 GPS and the bigger minimap all live, plus P8 open rooms list in Online (`check:lobby`); sound kept smooth while moving (`check:audioflow`): see `docs/handoff/stage-18.md` |
| 22 | Minigames batch 1: 22.1 shared activity manager (all places in `activity-places.js` for stage 27), then Manhunt, Helicopter racing, Obstacle course | Batch 1 live (22.1 manager, 22.2 Manhunt, 22.3 Helicopter racing, 22.4 Obstacle course): see `docs/handoff/stage-22.md` |
| 23 | Minigames batch 2, survival and combat: 23.1 shared enemy / wave system + Zombie survival, 23.2 Protect the VIP, 23.3 mini Battle Royale | 23.1 Zombie survival, 23.2 Protect the VIP and 23.3 mini Battle Royale LIVE since 5717dc4 (Dec 14) (`mg-npc.js`, `mg-zombies.js`, `mg-vip.js`, `mg-royale.js`, `check:zombies`, `check:vip`, `check:royale`): see `docs/handoff/stage-23.md` |
| 24 | Minigames batch 3: 24.1 Police vs Robbers, 24.2 the bank (MERIDIAN TRUST), 24.3 co-op bank heist (THE MERIDIAN JOB) | LIVE since fad6db4 + bank flicker fix 67f16f8 (Dec 14) (`mg-pvr.js`, `bank.js`, `mg-heist.js`, `look-override.js`, `check:pvr`, `check:heist`): see `docs/handoff/stage-24.md` |
| 25 | Tanks: 25.1 detailed tank, 25.2 tanks parked in the docks tank yard, 25.3 tank battle (solo vs AI, 2-4 friends) | LIVE since 37395db (Dec 14) (`tank.js`, `tank-yard.js`, `mg-tank.js`, `check:tank`, `check:tankbattle`): see `docs/handoff/stage-25.md` |
| 20 | Living world: 20.1 pedestrian AI, 20.2 traffic AI, 20.3 police pursuits, 20.4 emergency responses | 20.1 live (4dfcfe7), 20.2 live (a749625), 20.3 live (1f0e5cc), 20.4 live (1b83245). R50 corner hydrants live (29798ee). R54–56 live (66b586a), see `docs/handoff/cheats.md`. R52 signs live (129c747). R53 and R57 live (96e9707). R51 live 689e601. 21.1–2 live 1f4e6da. 21.3 live 2873075. R58 live aacbb1a. 21.4 live d7a5a86. 16.1 live ab3883f. 16.2 live 55a73d7. 16.3 live 68bbecf. 16.4 live 0acfe9b. 16.5 live b4fb0fe. 17.1 live 67300ca. 17.2 live 2f35761. 17.3 live dedc624. 17.4 live 02a929e. 17.5 live fe3a6a8. R60.1 live 91a93f0. Online menu crew invitations, health and leadership transfer. Next R60.2 shared routes. |
| 28 | Water, swimming, boating and the coast (owner's spec Dec 14): 28.1 connected water world (channel, bridges, open sea, swimming, diving, oxygen, water look), 28.2 boats and docks, 28.3 boats online and combat, 28.4 Coast Guard | 28.1 on `s28-water`, 28.2 boats on `s28-boats`: R41–47 live 15af077. Mirror Lake bridge ramps, island launch, traffic queues, moving shadows, dry boat interiors, shoreline pursuits, searchable GPS symbols and directional NPC strides. 28.3 live f6dfd72. 28.4 live b81cbec. See docs/handoff/stage-28.md. |
| 29 | City density (owner's spec Dec 15, `docs/specs/stage-29-city-density.md`): 29.1 Downtown and commercial streets, 29.2 residential and luxury hills, 29.3 entertainment and industrial, 29.4 waterfront and natural areas, 29.5 roadside details, junctions, optimisation | 29.1 live f336042. 29.2 live e8b1901. Sunset Heights live d3a8212. R33 live 50fac4b. Apex Coffee and Split Time Tires at Race HQ receive daytime customers. The café stays lit and open at night. The race start, driveway and parking remain open. The counters are scenery with pedestrian visits only. 29.3 live f3ac2b0. Neon Mile has 11 new storefronts with lit marquees. The Docks have four warehouses and seven open freight passages. These are decorative exteriors batched with existing city geometry. 29.5 live cb5e61b. All three roundabouts have gardens, 141 level pedestrian crossing approaches are marked, and hidden render groups and shoreline planning cost less. 29.4 live a8b6bd8. See docs/handoff/stage-29.md. |
| 18 | Audio and interface (sound gaps, radio, HUD, GPS) | done: 18.1 sound gaps, 18.2 radio, the sound mix fixes (engine bass, 30% vehicle volume, soft footsteps), 18.3 HUD redesign, 18.4 GPS and the bigger minimap all live: see `docs/handoff/stage-18.md` |
| 30 | Cinder Yard overhaul | 30.1 live (9000c48): muzzle checks, multi-level navigation, cover, eight bot profiles and three difficulties. 30.2 live (060fe31): setup at the east gate, opt-in teams and co-op. 30.3 live (df472b2) with roof flanks, loading bays, resupply and standings. 30.4 live (62c8cba) with 8 humans plus 8 bots. R34–40 live f269455. Shared Cinder Yard lobby and compact combat HUD, repaired sidewalk winding, garage sightline, moving boat jump, instant driving GPS and adaptive rendering. See docs/handoff/priority.md. See `docs/handoff/deathmatch.md` |

Details of what each live stage did are in the `ARCHITECTURE.md` changelog.

## Follow-up fixes after the stages

- 2026-12-17 21:44Z B22–26 live 28c66d9. Clear bridge approaches, bank grading, deck-aware street traffic and chase camera, shore guards, curb faces, local paving depth order and shared water map. Ordinary pedestrian routes stay ashore. Headless coverage in check:roadclear. Visual playtest pending. See docs/handoff/road-clearance.md.
- Smooth start (roadmap P9, owner's report Dec 14): a loading screen covers the start-up warm-up and the game starts only when it's done, so the first seconds run like steady play. Gate `check:start`. If you add something that is built or first shown mid-play (models, effects, interiors), add a warm job in `39-warmup.js`. See `docs/handoff/smooth-start.md`.
- Going through walls (P8, Dec 14, QA lane): walls are met along the path moved each frame (`sweepPush` in 01, used by `pushWorld`, the skydive and every vehicle), cars have corner circles (`bodyCircles` in 34); `check:walls`. See `docs/handoff/walls.md`.
- QA lane (Dec 14): automated glitch hunting tools in `scripts/qa/` and the running log in `docs/handoff/qa.md`; open bugs with owners and repro steps are in the project folder's `drift-district/bugs.md`.
- Helicopters: get in from either door and slide across from the co-pilot's side (live; restore point before it: `6b376ed`).
- Missile lock: helicopter missiles and the rocket launcher only home after you hold a target in a small window round the crosshair for 0.6 s (ring yellow, then red); otherwise they fly straight. Tuning is `LOCK` in `18-combat-core.js`; `check:lock` tests it (live; restore point before it: `afedb8c`).
- Interiors upgrade (Ayan Autos, Race HQ, FEEL BLONDE, now named SYDNEY SWEENEY JEANS; the name lives in `STYLE_NAME`, 01-city-layout.js), owner's ask from Dec 13, all three live: see `docs/handoff/interiors.md` for state and notes.
- Crouch (C), prone (SHIFT + C) and body lean on foot (priority edit P2, owner's ask from Dec 13): see `docs/handoff/stance.md`. Touches shared on-foot files with small hooks (listed there); gate `check:stance`.
- Ammo economy (priority edit P7, owner's ask from Dec 14): more starting ammo, some downed cops drop ammo boxes, and the 3INCH PUNISHER gun shop (Downtown block 8,5, across from Race HQ) selling guns and ammo for the DD Arena cash (players start with $5,000): see `docs/handoff/ammo.md`. Gate `check:ammo`.
- Cheat at 0 stars: with `iamgod` on, every crime is charged at once and stars only go up (`check:law` covers it; live; restore point before it: `8b0230b`).
- Ground flicker from the helicopter (also skydive, tall roofs, online): ground layers drawn in height order (`ground-order.js`), outskirts ground no longer under the city, near plane raised with height (`cam-near.js`); `check:flicker` tests it (restore point before it: `9febb06`). See `docs/handoff/flicker.md`.
- Online time jumping back and forth for players who join (owner's report Dec 14): the server overwrote the fast-forward flag, so guests ran 30x fast; the host's clock now runs on real time and guests follow it without ever stepping back. Touches shared net files lightly; gate `check:nettime`. See `docs/handoff/nettime.md`.
- Cars and bikes pitch and roll with the ground (ramps, garage ramps; owner's report Dec 14): `ground-tilt.js`, called from `34-vehicle-physics.js` (not in races, which have `racePose`) and for friends' cars in `31-online-sync.js`; gate `check:tilt`. Car physics is the stage 12 lane: the edit there is two lines.
- Cars no longer stop dead at the map edge (owner's report Dec 14): the edge barrier for vehicles now sits where it is drawn (`edgeBarrier` in `34-vehicle-physics.js`, inner face `HALF - EDGE_IN`), bounces only the speed going into it and turns the nose along it on a glancing hit; the old clamp at `WALL` sat on the outer lane and cut 20% of the speed every frame. `WALL` itself (people, traffic, waypoint) is unchanged. Gate `check:laps` drives every road both ways (outer ring right up to the barrier) and prints any stop with its position and nearby colliders. Stops in the curb lane are the parked cars (visible), not a bug.
- Blender cars (owner's ask Dec 14: "do all the cars"): the Ayan GT and the sedan, SUV, supercar, van, box truck, city bus, ambulance, fire truck and motorcycle bodies (police, taxis, traffic included) are Blender models read from packed .glb files; Settings > Graphics > Car model switches NEW / CLASSIC. Gate `check:model`. All done (the helicopter stays as it is, owner's word); rules and how to add a car: `docs/handoff/blender.md`.
- Parked cars (owner's ask Dec 14: "lots of car around the map that are like blocks and not driveable, make them actual cars"): every parked car (curbs, car parks, garage decks, the dealership; 348) is in `parking-spots.js`; `24-parked.js` makes the ones near you real cars (F, drive, crash, blow up) and draws the rest instanced (far-away Blender models). A spot someone drives off from stays empty online too. The stage 27 map makeover moves spots by moving the `addParkSpot` / `lotCar` calls. Gate `check:parked`. Details: `docs/handoff/blender.md`.
- Stage 27 is now the complete city map redevelopment (owner's spec Dec 14, 11:12 AM). Master layout: `src/game/world-plan.js` (data) + `src/game/world-layout.js` (generator), preview with `scripts/plan-preview.mjs`/`.py`, real top-down shots with `scripts/map-shot.mjs`. Phases R0-R6, audit, inventory and lane coordination: `docs/handoff/city.md` (inventory in `docs/handoff/city-inventory.md`). R0-R4 live (every check passed on both maps before the switch): since R4 the redeveloped city is the game's map; the old grid city stays as a restore point behind `?map=old` (`DD_NEWMAP=0` for checks). R5: the new places are built in `src/game/world-places.js` (one builder per site, in the site's own frame); `scripts/place-shot.mjs` draws them all for a look check. R6: load time and polish. Status and what still fails on the new map: `docs/handoff/city.md`.
- Map edge (owner's ask Dec 14): past the edge the world carries on: a beach, piers and a Ferris wheel to the south, a harbour and lighthouse to the east, hills and forest to the north, desert with mesas and wind turbines to the west, sea to the horizon. Scenery only: the stop at the edge is still the city lane's clamp. Built in `map-edge.js` (one small call in `02-city-build.js`); gate `check:edge`. See `docs/handoff/map-edge.md`.
- Realistic Blender players (owner's ask Dec 14): body, head, face, hands, clothes and shoes for everyone built by `makeHuman` are modelled in Blender; hair, hats and beards stay code-built. NEW has realistic hair (his yes Dec 14); CLASSIC keeps the cartoon hair (his Dec 13 ask). Physics unchanged (same joints and foot height). Settings > Graphics > Character model switches NEW / CLASSIC. Gate `check:players` (and `check:look` runs on both looks). See `docs/handoff/blender-players.md`.

- Priority edit P3: `iamgod` also unlocks every weapon; any explosion chains to cars, traffic, police helicopters, explosive barrels and gas pumps within 7.5 m, with a short delay per link, FPS caps, and online sync (`chain-boom.js`; tuning is `CHAIN`; `check:chain` tests it). Touched shared files lightly: `street-props.js`, `city-designs.js`, `23-online.js`; see the ARCHITECTURE changelog. Restore point before it: the main commit it was rebased on.
- Priority edit P6: shared-world wanted. Every police car and officer picks among all wanted players nearby (you and friends with stars) by one rule and sticks with it 6 s; shots and cuffs on a friend go to their game; a friend's police in sight stop you evading (`cop-targets.js`, tuning `COPTEAM`; `check:copnet` tests it). Touched `12-police.js`, `14-law-loop.js`, `19-melee-npc.js`, `23-online.js` lightly; see the ARCHITECTURE changelog.
- Rockets online: friends see each other's launcher and heli or vehicle missiles fly and blow up (`net-rockets.js`, `check:netrocket`). Chain explosions take every regular car except one someone is sitting in (that takes normal blast damage).

R48 cleanup completed (592413b and 6edf9f2). See docs/collab/deleted-branches.md. R49 online performance first, then resume c/city-streets d8800f4. A chain explosion can kill the winner in results in check:tankbattle. Move them away from the tanks before dismounting. Reuse R49 graphics changes.

R49 live 601533b. Online vehicles and players separate on contact. Clients send strafe motion, limit prediction and skip queued traffic snapshots. Auto rendering reduces passes under sustained load. See docs/handoff/online-performance.md.
