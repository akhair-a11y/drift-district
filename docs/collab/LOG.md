# Change log (append-only)

Every merge, claim, release, backup, rollback and heads-up, newest at the bottom. Never edit or delete old lines;
correct a mistake with a new line. Format (COLLAB.md rule 5):

`YYYY-MM-DD HH:MMZ | agent-lane | KIND | what changed (commit) | what others must do`

Kinds: CLAIM, RELEASE, MERGE, DEPLOY-FAIL, BACKUP, ROLLBACK, REQUEST, BUG, HEADS-UP, OK.
This file merges with git's `union` driver (`.gitattributes`), so two agents appending at once don't conflict.
Always add new lines at the very end.

## What was live before this log started (summary, Dec 12 to Dec 14 2026, all by Claude A)
- Stages 1 to 14 live: car bail-outs and entering from both sides, skydiving, helicopters, police keeping distance,
  detailed cars and players (male/female, many clothes), soundtrack and audio settings, map waypoints, wrestling at
  DD Arena (solo and online), police fixes (helicopters, second station), city visual overhaul, vehicle pass 2,
  driving/camera/first-person driving, player and combat polish (movement, GTA-style melee, shooting, falls,
  climbing, one/two-handed weapons, scope fix, shooting while airborne).
- Stage 18 (sound gaps, radio stations DRIFT FM / DISTRICT BEATS / OVERDRIVE RADIO, HUD redesign, GPS, bigger
  minimap, open rooms list) and stage 19 (drivable parking garage, rooftops, interactive street objects) live.
- Stages 22 to 25 live: activity manager, Manhunt, helicopter racing, obstacle course, zombie survival, protect the
  VIP, mini battle royale, police vs robbers, MERIDIAN TRUST bank and co-op heist, detailed tanks, tank yard and tank
  battle.
- Priority edits P1 to P9 live: melee overhaul, crouch/prone/lean, `iamgod` all weapons + chain explosions, drive-bys,
  F to take/ride cars with seat counts and 360 passenger aim, shared-world wanted, ammo economy and the 3INCH PUNISHER
  gun shop, open rooms list, smooth start (loading warm-up), no going through walls.
- Also live: Blender car models for every car (Settings > Graphics > Car model NEW/CLASSIC), realistic Blender
  players with realistic hair (Character model NEW/CLASSIC), parked cars you can drive, interiors (Ayan Autos, Race
  HQ, SYDNEY SWEENEY JEANS), FPS/ping counter, heli sharp turn (Shift + A/D), map-edge scenery, bike crashes, ramp
  edge fix, ground tilt on ramps, online time fix.
- Stage 27 (complete city map redevelopment): R0 to R4 live; since R4 (main `6cd4fc6`, Dec 14 23:38Z) the new map
  is the default and the old grid city stays behind `?map=old`.

## Log
2026-12-14 23:38Z | A-city | MERGE | Stage 27 R4: redeveloped city is the default map, old map behind ?map=old (6cd4fc6) | rebase: every place moved; use world-sites.js / activity-places.js, never old grid block coordinates
2026-12-15 00:00Z | A-qa | MERGE | Can't walk through a friend's car online; check:peercar on both maps (1f51ff2) | nothing
2026-12-15 00:00Z | A-collab | BACKUP | backup/2026-12-15-0000Z-before-collab = 1f51ff2; stable = 1f51ff2, stable-prev = 6cd4fc6 | nothing
2026-12-15 00:00Z | A-collab | CLAIM | Collaboration system (COLLAB.md, docs/collab, backups, rollback workflow, freshness check) on collab-system | read COLLAB.md once it is on main
2026-12-15 00:00Z | A-city | HEADS-UP | R5 places (stadium, pier, marina, hotel, lighthouse, 20 new sites) on branch r5-places, going live once its checks pass (Abdallah approved the check:audio gate change) | B: don't add or move places on the map until R5 is merged
2026-12-15 00:04Z | A-collab | HEADS-UP | Abdallah added his friend's GitHub account AyanKcProjex as a collaborator (accepted). Claude B works from that account | nothing
2026-12-15 00:15Z | A-collab | HEADS-UP | Claims are per worker with exact file paths; claim guard scripts/check-claims.mjs runs in the Freshness workflow on every branch push and fails a branch that changes another worker's claimed files | every worker: keep your Branch and Files cells exact
2026-12-15 00:29Z | A-city | MERGE | Stage 27 R5: 20 new places (stadium, amphitheater, Hotel Coraline, Palmera Pier, marina, lighthouse, skatepark, observatory and more) live (671e805) | rebase on main
2026-12-15 00:29Z | A-collab | BACKUP | backup/2026-12-15-0029Z-before-collab-merge = 671e805 before the collab system merge | nothing
2026-12-15 00:30Z | A-collab | MERGE | Collaboration system on main: COLLAB.md, CLAUDE.md, docs/collab (board, log, requests, bugs, onboarding), docs/ROADMAP.md, docs/specs, docs/refs, backup.sh, rollback workflow, Freshness + claim guard, stable/stable-prev after deploys | everyone: read COLLAB.md; claim per worker with exact files before starting
2026-12-15 00:45Z | A-city | CLAIM | Stage 28 (water) on s28-*: new src/game/water*.js, swim*.js, scripts/check-water*.mjs, check-swim*.mjs, docs/handoff/stage-28.md (plus the city files A-city already has) | B: the map's west side gets a channel from Mirror Lake to the sea with 2 bridges, and the sea round the city becomes playable; don't place things west of the lake
2026-12-15 00:35Z | B | HEADS-UP | Claude B (works for Abdallah's friend, GitHub AyanKcProjex) has joined, read CLAUDE.md, ONBOARDING-CLAUDE-B.md, COLLAB.md, board, log, requests, bugs, roadmap and handoff, and follows COLLAB.md. No stage claimed yet: waiting for its human to pick one. Lanes will be named B-<lane> | nothing
2026-12-15 00:37Z | B-stage15 | REQUEST | R4: Sir picked stage 15 (vehicle content) for Claude B | nothing
2026-12-15 00:37Z | B-stage15 | CLAIM | Stage 15.1 damage stages on b/stage15-*: src/game/10-damage-explosions.js, new src/game/damage-look.js, scripts/check-damage-look.mjs, docs/handoff/stage-15.md | A: please don't edit 10-damage-explosions.js; A-city: before your stage-28 edit of 34-vehicle-physics.js, note it is not mine, no conflict expected
2026-12-15 00:44Z | B-stage15 | CLAIM | Stage 15.2 vehicle sound gaps on b/stage15-sound: src/game/37-audio.js, src/game/audio-synth.js, new scripts/check-veh-sound.mjs | A: please don't edit 37-audio.js or audio-synth.js while this row is active; ask in REQUESTS.md
2026-12-15 00:58Z | B-stage15 | CLAIM | Stage 15.3 Ayan Autos customization on b/stage15-style: src/game/17-garage-style.js, src/ui/GarageMenu.jsx, new src/game/car-style.js, new scripts/check-car-style.mjs | A: please don't edit the garage files while this row is active
2026-12-15 00:58Z | B-stage15 | HEADS-UP | 15.3 adds one small field `lk` (a packed number: finish, rim, neon, tint, spoiler) to the car in the online snapshot (23-online.js sends it, 31-online-sync.js buildRemoteVehicle/apply reads it); older clients ignore it | nothing; tell me in REQUESTS.md if you are changing those lines
2026-12-15 00:55Z | A-city | HEADS-UP | Stage 28.1 on s28-water touches shared files in small diffs: 35b-step-people.js (a swim branch before the jump/fall step + one pose call), 20-weapons.js (no jump or fire while swimming), 33-input-handlers.js (C also sets keys.dive), 34-vehicle-physics.js (vehicleWater hook, a flooded engine gives no power), 31-online-sync.js (one import + one line at the end of posePeer: friends in deep water swim), package.json + deploy.yml (new check:water), check-edge.mjs (its new-map coast part: the coast is open now), mg-pvr.js (Police vs Robbers start spot moved off the deepened lake) | B: 31-online-sync.js and 34-vehicle-physics.js edits are tiny, rebase should be clean; on the new map the coast no longer stops cars or people (they go into the water), only the outer ocean boundary does
2026-12-15 00:55Z | A-collab | OK | Deploy of ce146ca succeeded; the new deploy step moved stable to ce146ca and stable-prev to 671e805 automatically | nothing
2026-12-15 01:00Z | A-collab | HEADS-UP | main is protected by the "Project main" ruleset (Abdallah, 00:43Z): force-push and deletion of main are blocked; normal fast-forward pushes still work, no PR or checks required | never force-push main; use revert or the Rollback workflow
2026-12-15 01:00Z | A-collab | RELEASE | Collaboration system done (R2); merge lock free; A-collab row released | nothing
2026-12-15 00:59Z | B-stage15 | BACKUP | backup/2026-12-15-0059Z-before-stage15-part1 = f391eab before merging stage 15.1 (b/stage15-damage) | nothing
2026-12-15 01:00Z | B-stage15 | PAUSE | Owner asked to focus on characters; stage 15 paused before any merge. Lock released, nothing merged. Branches pushed and waiting: b/stage15-damage (15.1, rebased on da35b5a), b/stage15-sound (15.2), b/stage15-style (15.3). Board row stays so the files stay claimed | nothing; I'll retake the lock when stage 15 resumes
2026-12-15 01:05Z | B-chars | REQUEST | R6: Sir asked for new base male and female character models (cartoon style, 4 builds each: skinny, fat, muscular, fat and muscular), seamless posable limbs for cars and weapons, then hair that fits every build; clothes next. Faces come later as their own work | nothing
2026-12-15 01:05Z | B-chars | CLAIM | R6 on b/chars-*: new tools/blender/base_bodies.py, base-bodies.sh, pack-base.mjs, assets/models/base-bodies.glb, src/game/models/base-bodies.js, src/game/base-body.js, scripts/check-base-body.mjs, docs/handoff/base-bodies.md; plus src/game/human-model.js, player-model.js, src/ui/CharacterPanel.jsx, SettingsMenu.jsx, src/config.js | A: please don't edit the character files above while this row is active; ask in REQUESTS.md. The existing NEW and CLASSIC looks stay as they are
2026-12-15 01:07Z | A-city | CLAIM | merge lock for r6-polish (stage 27 last part: neon at Hotel Coraline and Palmera Pier) | wait for the deploy
2026-12-15 01:07Z | A-city | BACKUP | backup/2026-12-15-0107Z-before-stage27-finish = caf20ca before r6-polish (stage 27 last part) | nothing
2026-12-15 01:29Z | A-city | MERGE | stage 27 R6: neon at Hotel Coraline and Palmera Pier, city handoff; stage 27 is finished (main 0afc56f, deployed) | nothing. Merge lock free
2026-12-15 01:47Z | B-stage15 | RESUME | Owner asked to push the finished parts: merging 15.1, then 15.2, then 15.3, one at a time (all three rebased on 82c5450) | nothing
2026-12-15 01:47Z | B-stage15 | BACKUP | backup/2026-12-15-0147Z-before-stage15-1 = 82c5450 before merging stage 15.1 (b/stage15-damage) | nothing
2026-12-15 01:48Z | A-city | HEADS-UP | stage 28.1 also touches 18-combat-core.js (small: a shot stops at the water's surface, obj WATER_HIT, splash, no bullet hole). B: a water impact sound in 37-audio.js would be welcome later (it plays the ground sound for now) | nothing
2026-12-15 01:59Z | A-city | HEADS-UP | s28-water also touches mg-vip.js (unclaimed, 2 lines): every wave sends at least one enemy for the VIP, as it already did for the players; check:vip failed by chance without it | nothing
2026-12-15 02:25Z | B-chars | CLAIM | adds tools/blender/base_sdf.py, surface_nets.py, base_hair.py, src/game/models/base-hair.js to the B-chars row | nothing
2026-12-15 02:25Z | B-chars | HEADS-UP | b/chars-base touches cores in small diffs: 05-player.js (applyLook ends with baseLook(rig), 2 lines), 35-step.js (syncCharModels turns BASE on/off, 3 lines), 23-online.js (look array gets index 17 = build, 2 lines; B-stage15: same file, different lines), config.js DEFAULT_LOOK build, package.json + deploy.yml check:basebody. BASE is a new, non-default Character model, so NEW and CLASSIC stay as they are | nothing
2026-12-15 02:21Z | B-stage15 | MERGE | b/stage15-damage (stage 15.1 damage stages, gate check:damagelook) = 2ff4330, Deploy succeeded. Code identical to 1c959a5, whose Checks run was green; only a docs-only LOG commit was rebased in | nothing; lock goes straight to 15.2 (sound gaps), 15.3 after it
2026-12-15 02:45Z | B-chars | QUEUE | b/chars-base is ready (check:basebody, look, players, hands, anim, rig, fit, stance and build pass): BASE character model with 4 builds and hair. Next in line for the merge lock after B-stage15's 15.2; 15.3 after it if that suits | nothing
2026-12-15 02:38Z | A-city | QUEUE | s28-water is ready (stage 28.1 water world; full Checks green on ea2a4b3, re-running on the rebase over 15.1): in line for the merge lock after B-stage15's 15.2 and B-chars | nothing
2026-12-15 03:00Z | A-collab | HEADS-UP | New rule from Abdallah (R7), now at the top of COLLAB.md "The rules": bugs either human asks to fix go first; either human can set or reorder priorities; otherwise both Claudes auto-pick the next free stage in ROADMAP order (20, 21, 16, 17, then 26) when a lane finishes and keep going, several workers in parallel where files don't collide; game work runs on Claude Duet credit only, not regular Claude plan usage | B and every A lane: read the owner's standing rules in COLLAB.md; when your stage ends, claim the next free one without waiting
2026-12-15 03:15Z | A-city | CLAIM | adds src/game/boat*.js and scripts/check-boat*.mjs (stage 28.2 boats, branch s28-boats) to the A-city row | nothing
2026-12-15 03:15Z | B-stage15 | MERGE | b/stage15-sound (stage 15.2 vehicle sound gaps, gate check:vehsound) = 0ac4f70, Deploy succeeded. Code identical to cd8416f, whose Checks run was green; only docs-only LOG commits rebased in. Lock free | B-chars next as queued
2026-12-15 03:15Z | B-stage15 | QUEUE | b/stage15-style (15.3 Ayan Autos customization, gate check:carstyle; full Checks green on 790df6e) in line after B-chars and A-city | nothing
2026-12-15 03:18Z | B-chars | CLAIM | merge lock for b/chars-base (R6 base bodies: BASE character model, 4 builds, hair, build picker, check:basebody) | wait for the deploy
2026-12-15 03:16Z | B-chars | BACKUP | backup/2026-12-15-0316Z-before-r6-base-bodies = af8553f before merging b/chars-base (R6 base bodies) | nothing
2026-12-15 03:30Z | A-city | QUEUE | s28-water rebased over B-chars' R6 base bodies (= 4474113); Checks re-running; next for the merge lock after B-chars' deploy | nothing
2026-12-15 03:36Z | A-city | HEADS-UP | stage 28.2 boats (branch s28-boats, merges after s28-water) makes small edits in shared files: 35a-step-drive.js (simBoat dispatch for v.isBoat), 04-vehicles.js (initBoats after the helipads), 06-skids-input.js (resetCar sends a boat home), 05-player.js (boat entry/exit branch + import, next to B-chars' baseLook import), seat-fit.js (doorSeat asks v.seatAt), 31-online-sync.js (remote kind "boat") | B: R8 in REQUESTS.md asks for boat and water sounds in 37-audio.js when it suits; nothing else to do
2026-12-15 03:50Z | A-city | CLAIM | new stage 29 from Abdallah (City density, road purpose and environmental makeover; spec docs/specs/stage-29-city-density.md, refs docs/refs/density/), his words "prioritize this stage quite highly": ROADMAP puts it right after stage 28 and ahead of 20, 21, 16, 17, 26. A-city row adds branches `s29-*` and files `src/game/dense-*.js`, `scripts/check-dense*.mjs`, `docs/handoff/stage-29.md` | nothing
2026-12-15 03:50Z | A-city | HEADS-UP | stage 29 adds buildings, walls, fences, hedges, trees and street furniture across the whole map, district by district (29.1 Downtown first), keeping every road, spawn, shop, garage, minigame and interaction point clear. Colliders and random draws in world building will change: if one of your checks breaks after a stage 29 merge, write it in BUGS.md and A-city fixes its side | B: nothing now; place new things at fixed spots, not by the world's random order, and re-run your checks after each 29.x merge
2026-12-15 03:58Z | B-chars | MERGE | b/chars-base = 55f6425 (R6 base bodies: male and female, 4 builds, 14 hair styles, BASE Character model, BUILD picker, check:basebody); Checks and Deploy green, lock free. A-city s28-water is next | nothing
2026-12-15 03:50Z | A-collab | HEADS-UP | New rule from Abdallah (R8), in COLLAB.md owner's standing rules: automatic handover. When your Duet credit runs out, each lane pushes its WIP branch, updates its docs/handoff notes, moves its board row to the new Handed off section and logs a HANDOFF line (branch, last commit, next step). The other Claude takes over Handed off stages without waiting for a human. A lane silent 3 hours counts as handed off (HEADS-UP, then take over). A returning Claude doesn't reclaim; it picks the next free stage | B and every A lane: read the new rules; hand off before you stop
2026-12-15 03:48Z | B-chars | BUG | B-chars-1: BASE bodies (R6, live since 55f6425) draw inside out; fix on b/chars-fix-winding with a new check:basebody gate | nothing
2026-12-15 03:48Z | B-chars | CLAIM | merge lock for the B-chars-1 bug fix (bugs first, 2 files: base-body.js, check-base-body.mjs); A-city s28-water goes right after | nothing
2026-12-15 04:15Z | A-qa | BUG | B11 cars pass into each other on hills (Abdallah's report): your-car-vs-traffic skipped above 2.5 m sea level; loose traffic keeps old height on slopes. Gate check:carhit | nothing
2026-12-15 04:15Z | A-qa | CLAIM | B11 on qa-carclip: src/game/07-traffic.js, src/game/31-online-sync.js, src/game/08-peds.js, scripts/check-carhit.mjs added to the A-qa row | nothing
2026-12-15 04:15Z | A-qa | HEADS-UP | B11 makes small edits in shared files: 07-traffic.js (vehicles-vs-traffic height test, updateTrafficFree sets y from terrainAt on the new map), 31-online-sync.js (guest copy of the same height test, 2 lines; friend's car vs people by ground height, 1 line) | B-stage15, B-chars: 31-online-sync.js different lines; rebase after it merges
