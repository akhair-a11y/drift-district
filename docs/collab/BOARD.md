# Board: who is working on what right now

Read `COLLAB.md` first. Edit only your own rows. Times are UTC. Push board changes to `main` as docs-only commits.
If this board and anything else disagree, this board wins for "who has it"; `docs/ROADMAP.md` wins for "what's next".

## Merge lock
**Merge lock: A-raidserver merging a/batch-online-18 since 2026-12-22 05:06Z**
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
| A-raidserver | Stage 39 server live: 39.5 cooldowns (taken over from G-39-5, stale: last push 2026-12-21 19:11Z), raids schema and /api/raid/* mounted in the World, 39.1 security levels and upkeep routes (worker/property.js, check-raids via A-income; money.js via A-losses) | `g/39-5` `a/raids-*` `a/batch-online-18` | `src/game/raids.js` `worker/raids.js` `scripts/check-raidflow.mjs` `docs/handoff/raids.md` `src/game/house-guards.js` `scripts/check-houseguards.mjs` `docs/handoff/house-guards.md` | 2026-12-21 19:08Z | 2026-12-22 03:45Z | taken over by Claude A 2026-12-22 03:45Z; building |
| A-raidlive | Stage 39 in the game: house guards live in owned homes, security level menu, breach kit and raid start at the sign, owner alert and Defend, deed terminal capture, vault screen (property-signs via A-signs, LaptopMenu via A-jobs) | `a/raids-*` `a/batch-online-18` | `src/game/raid-live.js` `src/game/house-guards-live.js` `src/ui/RaidHud.jsx` `src/ui/VaultScreen.jsx` `src/game/home-actions.js` `scripts/check-raidlive.mjs` `docs/handoff/raid-live.md` | 2026-12-22 03:45Z | 2026-12-22 03:45Z | building |
| A-seagate | Online plan 41.12 sea stage gate and frame-rate check; 41.8 Gull Rock Cache and Deep Ledger onto the job board as live jobs (catalogue/missions/sea-jobs via A-robbery, A-missions, A-seajobs rows) | `a/sea-gate*` `a/batch-online-18` | `scripts/check-seaheists.mjs` `scripts/sea-perf.mjs` `docs/handoff/sea.md` `src/game/missions/data/sea-1.js` `docs/handoff/sea-heists.md` | 2026-12-22 03:45Z | 2026-12-22 03:45Z | building |
| A-isleguards | Online plan 41.6 island guards wired into the live islands and the sea jobs (patrols, towers and searchlights, detection, radios, alarm with patrol boats and the Kingfisher helicopter); Coral Key villa boat berth (isles and sea-jobs files via A-islands/A-seajobs rows) | `a/online-41-6*` `a/batch-online-17` | `src/game/isles/isle-guards.js` `scripts/check-isleguards.mjs` `src/game/isles/guard-live.js` `docs/handoff/isle-guards.md` | 2026-12-22 02:25Z | 2026-12-22 02:25Z | live 53c13b4 |
| A-flake | Test reliability: check:crew `rescue.isDowned()` assert that fails under parallel load and in CI now and then, check:locker and check:carmods flakes | `a/flake-*` `a/batch-online-17` | `scripts/check-crew.mjs` `src/game/crew-rescue.js` | 2026-12-22 02:25Z | 2026-12-22 02:25Z | live 53c13b4 |
| A-islands | Online plan 41.2-41.5 islands into the live world (lazy build near the player, sea bed, walkable ground, colliders, far LOD), Coral Key villa, then 41.11 Kingfisher job (sea-jobs files via A-seajobs' row) | `a/online-41-isles*` `a/batch-online-16` `a/online-41-6*` `a/flake-*` `a/batch-online-17` `a/sea-gate*` `a/batch-online-18` | `src/game/isles/gull-rock.js` `src/game/isles/wreck.js` `src/game/isles/coral-key.js` `src/game/isles/kingfisher.js` `src/game/isles/saltpan-rig.js` `src/game/isles/anchorage.js` `src/game/isles/far-lod.js` `src/game/isles/isle-world.js` `src/game/sea-far.js` `scripts/check-isleworld.mjs` `docs/handoff/isle-world.md` | 2026-12-22 01:00Z | 2026-12-22 01:00Z | building (on batch 15) |
| A-seajobs | 41.9-11 ships, rig, barge, Kingfisher | `c/online-41-9` `a/takeover-41-9*` `a/batch-online-15` `a/batch-online-16` `a/online-41-isles*` `a/online-41-6*` `a/flake-*` `a/batch-online-17` `a/sea-gate*` `a/batch-online-18` | `src/game/missions/data/sea-2.js` `scripts/check-anchorage.mjs` `docs/handoff/anchorage.md` `docs/online/stage-41.md` `src/game/missions/data/sea-3.js` `scripts/check-offshore.mjs` `src/game/missions/data/sea-kingfisher.js` `scripts/check-kingfisher-job.mjs` `src/game/missions/data/sea-jobs.js` `src/game/missions/sea-jobs.js` `scripts/sea-jobs-harness.mjs` `src/game/34-vehicle-physics.js` | 2026-12-21 10:54Z | 2026-12-21 23:35Z | taken over by Claude A 2026-12-21 23:35Z (C-anchorage stale: last push 11:09Z); finishing c833a98 on the latest main, objectives steps |
| A-signs | 34.4 Guarded property signs, pins and purchases | `c/online-34-4` `a/takeover-34-4*` `a/batch-online-15` `a/batch-online-16` `a/raids-*` `a/batch-online-18` | `src/game/property-signs.js` `src/game/gps.js` `src/game/35c-step-world.js` `src/game/33-input-handlers.js` `scripts/check-homes.mjs` `docs/handoff/property-signs.md` `src/ui/GpsPanel.jsx` `scripts/check-job-map.mjs` `docs/handoff/job-map.md` | 2026-12-21 10:48Z | 2026-12-21 23:35Z | taken over by Claude A 2026-12-21 23:35Z (C-signs stale: last push 10:52Z); finishing on the latest main, then job map icons |
| A-fleet | Stage 15.4 luxury sedan and off-road SUV | `c/fleet-15-4` `a/takeover-15-4*` `a/batch-online-15` `a/batch-online-16` | `src/game/04-vehicles.js` `src/game/07-traffic.js` `src/game/car-model.js` `src/game/37-audio.js` `src/game/models/luxury.glb.js` `src/game/models/trail.glb.js` `assets/models/luxury.glb` `assets/models/trail.glb` `assets/models/CREDITS-fleet.md` `docs/handoff/fleet.md` `scripts/check-fleet.mjs` `scripts/check-seats.mjs` `scripts/check-model.mjs` `scripts/check-traffic-glass.mjs` `src/game/vehicle-values.js` `src/game/interior.js` | 2026-12-21 10:41Z | 2026-12-21 23:35Z | taken over by Claude A 2026-12-21 23:35Z (C-fleet stale: last push 10:56Z); finishing 922827c on the latest main |
| A-pace | Online plan 40.5 balance, tutorial and stats (prices and mission data via A-prices/A-* rows; raids' numbers stay G-39's) | `a/online-40-5*` `a/online-40-6b*` `a/batch-online-13` `a/batch-online-14` `a/batch-online-15` `a/batch-online-16` `a/online-41-isles*` `a/online-41-6*` `a/flake-*` | `src/game/tutorial.js` `src/ui/StatsScreen.jsx` `scripts/check-pace.mjs` `docs/handoff/pace.md` `worker/stats.js` `src/game/property-data.js` | 2026-12-21 20:40Z | 2026-12-21 20:40Z | building (on batch 13) |
| A-objpolish | 40.6 follow-ups: markers inside the sky interiors, crew members see the leader's steps, a friend's DD Arena match | `a/online-40-6b*` `a/online-40-5*` `a/batch-online-13` `a/batch-online-14` `a/batch-online-15` `a/batch-online-16` | `src/game/objectives.js` `src/game/obj-run.js` `src/game/missions/job-steps.js` `scripts/check-objectives-crew.mjs` `src/ui/hudTheme.js` | 2026-12-21 20:40Z | 2026-12-21 20:40Z | building (on batch 13) |
| A-objectives | Online plan 40.6 mission objective tracker: shared core, then wiring every mission and minigame (A-* mission files via their rows) | `a/online-40-6*` `a/batch-online-12` `a/batch-online-13` `a/online-40-5*` `a/online-40-6b*` `a/batch-online-14` `a/batch-online-15` `a/batch-online-16` `a/online-41-isles*` | `src/ui/ObjectivePanel.jsx` `src/game/hud-dom.js` `src/game/waypoint.js` `src/game/32-maps.js` `src/game/world-gps.js` `scripts/check-objectives.mjs` `docs/handoff/objectives.md` | 2026-12-21 18:55Z | 2026-12-21 18:55Z | building core (on batch 12) |
| A-daily | Online plan 38.6 more target houses, daily challenges, random street events (worker/missions.js via A-missions' row) | `a/online-38-6*` `a/batch-online-11` `a/batch-online-12` `a/online-40-6*` `a/batch-online-13` `a/online-40-5*` `a/online-40-6b*` `a/batch-online-14` `a/batch-online-15` `a/batch-online-16` | `src/game/missions/data/houses-2.js` `src/game/missions/daily.js` `src/game/missions/street-events.js` `scripts/check-daily.mjs` `docs/handoff/daily.md` | 2026-12-21 18:15Z | 2026-12-21 18:15Z | building (on batch 11) |
| A-heists | Online plan 38.7 reworked heists with prep and crew payouts (mg-heist.js via A-mghook's row) | `a/online-38-7*` `a/batch-online-11` `a/batch-online-12` `a/online-40-6*` `a/batch-online-13` `a/online-40-5*` `a/online-40-6b*` `a/batch-online-14` `a/batch-online-15` `a/batch-online-16` | `src/game/missions/data/heists.js` `src/game/missions/heist-prep.js` `scripts/check-heists.mjs` `docs/handoff/heists.md` | 2026-12-21 18:15Z | 2026-12-21 18:15Z | building (on batch 11) |
| A-boards | Online plan 40.1 leaderboards (the landlord and raider boards wait for stage 39) | `a/online-40-1*` `a/batch-online-11` `a/batch-online-12` `a/online-40-6*` `a/batch-online-13` `a/online-40-5*` `a/online-40-6b*` `a/batch-online-14` `a/batch-online-15` `a/batch-online-16` | `worker/leaderboards.js` `src/ui/Leaderboards.jsx` `src/game/plaza-screen.js` `src/game/minimap-peers.js` `scripts/check-boards.mjs` `docs/handoff/leaderboards.md` | 2026-12-21 18:15Z | 2026-12-21 18:15Z | building (on batch 11) |
| A-delivery | Online plan 38.2 courier run, boat smuggling, helicopter cargo drop (catalogue/minigames/check-contacts via A-robbery/A-jobs rows) | `a/online-38-2*` `a/batch-online-10` `a/batch-online-11` `a/batch-online-12` `a/online-40-6*` `a/batch-online-13` `a/online-40-5*` `a/online-40-6b*` `a/batch-online-14` `a/batch-online-15` `a/batch-online-16` | `src/game/missions/data/delivery.js` `src/game/missions/courier.js` `src/game/missions/smuggle.js` `src/game/missions/cargo-drop.js` `scripts/check-delivery.mjs` `docs/handoff/delivery.md` | 2026-12-21 16:58Z | 2026-12-21 16:58Z | building (on batch 10) |
| A-gangs | Online plan 38.3 drug-lab raid and turf war | `a/online-38-3*` `a/batch-online-10` `a/batch-online-11` `a/batch-online-12` `a/online-40-6*` `a/batch-online-13` `a/online-40-5*` `a/online-40-6b*` `a/batch-online-14` `a/batch-online-15` `a/batch-online-16` | `src/game/missions/data/gangs.js` `src/game/missions/turf.js` `src/game/missions/lab-raid.js` `scripts/check-gangs.mjs` `docs/handoff/gangs.md` | 2026-12-21 16:58Z | 2026-12-21 16:58Z | building (on batch 10) |
| A-rescues | Online plan 38.4 rescue, prison break, convoy ambush, hostage rescue, military base raid | `a/online-38-4*` `a/batch-online-10` `a/batch-online-11` `a/batch-online-12` `a/online-40-6*` `a/batch-online-13` `a/online-40-5*` `a/online-40-6b*` `a/batch-online-14` `a/batch-online-15` `a/batch-online-16` | `src/game/missions/data/rescues.js` `src/game/missions/rescue.js` `src/game/missions/convoy.js` `src/game/missions/hostage.js` `src/game/missions/base-raid.js` `scripts/check-rescues.mjs` `docs/handoff/rescues.md` | 2026-12-21 16:58Z | 2026-12-21 16:58Z | building (on batch 10) |
| A-truck | Online plan 38.1 armored truck, jewelry shop, bank jobs (catalogue.js/minigames.js via A-robbery's row) | `a/online-38-1*` `a/batch-online-9` `a/batch-online-10` `a/online-38-2*` `a/online-38-3*` `a/online-38-4*` `a/batch-online-11` `a/batch-online-12` `a/online-40-6*` `a/batch-online-13` `a/online-40-5*` `a/online-40-6b*` `a/batch-online-14` `a/batch-online-15` `a/batch-online-16` | `src/game/missions/data/robberies-2.js` `src/game/missions/armored-truck.js` `src/game/missions/jewelry-bank.js` `scripts/check-missions2.mjs` `docs/handoff/robberies-2.md` `src/game/05-player.js` | 2026-12-21 15:40Z | 2026-12-21 15:40Z | building (on batch 9) |
| A-sidejobs | Online plan 38.5 getaway driver, races for cash, side jobs | `a/online-38-5*` `a/batch-online-9` `a/batch-online-10` `a/batch-online-11` `a/batch-online-12` `a/online-40-6*` `a/batch-online-13` `a/online-40-5*` `a/online-40-6b*` `a/batch-online-14` `a/batch-online-15` `a/batch-online-16` | `src/game/missions/data/jobs.js` `src/game/missions/side-jobs.js` `src/game/28-race-flow.js` `src/game/15-services.js` `scripts/check-sidejobs.mjs` `docs/handoff/side-jobs.md` `worker/race-pots.js` `src/game/race-pot.js` `src/game/race-lobby.js` | 2026-12-21 15:40Z | 2026-12-21 15:40Z | building (on batch 9) |
| A-passive | Online plan 40.2 passive mode and griefing rules | `a/online-40-2*` `a/batch-online-9` `a/batch-online-10` `a/batch-online-11` `a/batch-online-12` `a/online-40-6*` `a/batch-online-13` `a/online-40-5*` `a/online-40-6b*` `a/batch-online-14` `a/batch-online-15` `a/batch-online-16` | `src/game/passive.js` `src/game/18-combat-core.js` `scripts/check-fairness.mjs` `docs/handoff/passive.md` `src/game/passive-pvp.js` `worker/passive.js` `src/game/chain-boom.js` `src/game/19-melee-npc.js` `src/ui/OnlinePanel.jsx` | 2026-12-21 15:40Z | 2026-12-21 15:40Z | building (on batch 9) |
| A-boats | Online plan 35.6 owned boats and helicopters (owned-cars/vehicles files via A-owncar's row) | `a/online-35-6*` `a/batch-online-8` `a/batch-online-9` `a/batch-online-10` `a/batch-online-11` `a/batch-online-12` `a/online-40-6*` `a/batch-online-13` `a/online-40-5*` `a/online-40-6b*` `a/batch-online-14` `a/batch-online-15` `a/batch-online-16` `a/batch-online-17` | `src/game/owned-craft.js` `scripts/check-ownedcraft.mjs` `docs/handoff/owned-craft.md` `src/game/craft-values.js` | 2026-12-21 14:58Z | 2026-12-21 14:58Z | building (on batch 8) |
| A-deathrules | Online plan 36.4 death and arrest weapon rules (14-law-loop, weapon-drop, check-locker via A-losses/A-carry/A-locker rows) | `a/online-36-4*` `a/batch-online-8` `a/batch-online-9` `a/batch-online-10` `a/batch-online-11` `a/batch-online-12` `a/online-40-6*` `a/batch-online-13` `a/online-40-5*` `a/online-40-6b*` `a/batch-online-14` `a/batch-online-15` `a/batch-online-16` | `src/game/death-weapons.js` `docs/handoff/death-weapons.md` | 2026-12-21 14:58Z | 2026-12-21 14:58Z | building (on batch 8) |
| A-income | Online plan 39.2 daily house income | `a/online-39-2*` `a/batch-online-8` `a/batch-online-9` `a/batch-online-10` `a/batch-online-11` `a/batch-online-12` `a/online-40-6*` `a/batch-online-13` `a/online-40-5*` `a/online-40-6b*` `a/batch-online-14` `a/batch-online-15` `a/batch-online-16` `a/raids-*` `a/batch-online-18` | `worker/property.js` `scripts/check-raids.mjs` `docs/handoff/house-income.md` | 2026-12-21 14:58Z | 2026-12-21 14:58Z | building (on batch 8) |
| A-mods | Online plan 35.5 mods and paint saved to the registered car (vehicles.js, owned-cars.js, GarageMenu.jsx via A-owncar/A-prices rows) | `a/online-35-5*` `a/batch-online-7` `a/batch-online-8` `a/online-35-6*` `a/batch-online-9` `a/batch-online-10` `a/batch-online-11` `a/batch-online-12` `a/online-40-6*` `a/batch-online-13` `a/online-40-5*` `a/online-40-6b*` `a/batch-online-14` `a/batch-online-15` `a/batch-online-16` `a/online-41-6*` `a/flake-*` `a/batch-online-17` | `src/game/car-mods-save.js` `docs/handoff/car-mods.md` `scripts/check-carmods.mjs` | 2026-12-21 14:05Z | 2026-12-21 14:05Z | building (on batch 7) |
| A-locker | Online plan 36.3 lockers in homes | `a/online-36-3*` `a/batch-online-7` `a/batch-online-8` `a/online-36-4*` `a/batch-online-9` `a/batch-online-10` `a/batch-online-11` `a/batch-online-12` `a/online-40-6*` `a/batch-online-13` `a/online-40-5*` `a/online-40-6b*` `a/batch-online-14` `a/batch-online-15` `a/batch-online-16` `a/online-41-6*` `a/flake-*` `a/batch-online-17` | `worker/lockers.js` `src/game/locker.js` `scripts/check-locker.mjs` `docs/handoff/lockers.md` | 2026-12-21 14:05Z | 2026-12-21 14:05Z | building (on batch 7) |
| A-pack1 | Online plan 37.4 store holdup, assassination contract, car export order | `a/online-37-4*` `a/batch-online-7` `a/batch-online-8` `a/batch-online-9` `a/batch-online-10` `a/batch-online-11` `a/batch-online-12` `a/online-40-6*` `a/batch-online-13` `a/online-40-5*` `a/online-40-6b*` `a/batch-online-14` `a/batch-online-15` `a/batch-online-16` | `src/game/missions/data/pack1.js` `src/game/missions/holdup.js` `src/game/missions/assassination.js` `src/game/missions/export.js` `scripts/check-pack1.mjs` `docs/handoff/pack1.md` | 2026-12-21 14:05Z | 2026-12-21 14:05Z | building (on batch 7) |
| A-callcar | Online plan 35.4 call your car (also owned-cars files via A-owncar's row) | `a/online-35-4*` `a/batch-online-7` `a/batch-online-6` `a/batch-online-8` `a/online-35-6*` `a/batch-online-9` `a/batch-online-10` `a/batch-online-11` `a/batch-online-12` `a/online-40-6*` `a/batch-online-13` `a/online-40-5*` `a/online-40-6b*` `a/batch-online-14` `a/batch-online-15` `a/batch-online-16` | `src/game/call-car.js` `scripts/check-callcar.mjs` `docs/handoff/call-car.md` `src/game/35e-step-hud.js` | 2026-12-21 12:55Z | 2026-12-21 12:55Z | building (on batch 6) |
| A-carry | Online plan 36.2 carry limit, 6 weapon slots | `a/online-36-2*` `a/batch-online-7` `a/batch-online-6` `a/online-36-3*` `a/batch-online-8` `a/online-36-4*` `a/batch-online-9` `a/batch-online-10` `a/batch-online-11` `a/batch-online-12` `a/online-40-6*` `a/batch-online-13` `a/online-40-5*` `a/online-40-6b*` `a/batch-online-14` `a/batch-online-15` `a/batch-online-16` | `src/game/20-weapons.js` `src/ui/WeaponWheel.jsx` `scripts/check-carry.mjs` `src/game/carry-limit.js` `src/game/weapon-drop.js` | 2026-12-21 12:55Z | 2026-12-21 12:55Z | building (on batch 6) |
| A-robbery | Online plan 37.3 house robbery and the fence | `a/online-37-3*` `a/batch-online-7` `a/batch-online-6` `a/online-37-4*` `a/batch-online-8` `a/batch-online-9` `a/online-38-1*` `a/online-38-5*` `a/batch-online-10` `a/online-38-2*` `a/online-38-3*` `a/online-38-4*` `a/batch-online-11` `a/online-38-6*` `a/online-38-7*` `a/batch-online-12` `a/online-40-6*` `a/batch-online-13` `a/online-40-5*` `a/online-40-6b*` `a/batch-online-14` `a/batch-online-15` `a/batch-online-16` `a/online-41-isles*` `a/sea-gate*` `a/batch-online-18` | `src/game/missions/robbery.js` `src/game/missions/data/houses-1.js` `src/game/fence.js` `scripts/check-robbery.mjs` `docs/handoff/robbery.md` `src/game/minigames.js` `src/game/missions/catalogue.js` | 2026-12-21 12:55Z | 2026-12-21 12:55Z | building (on batch 6) |
| A-owncar | Online plan 35.3 garage slots, one car out, insurance, impound (also `worker/vehicles.js` `src/game/car-register.js` via A-register's row) | `a/online-35-3*` `a/batch-online-5` `a/batch-online-6` `a/online-35-4*` `a/batch-online-7` `a/online-35-5*` `a/batch-online-8` `a/online-35-6*` `a/batch-online-9` `a/batch-online-10` `a/batch-online-11` `a/batch-online-12` `a/online-40-6*` `a/batch-online-13` `a/online-40-5*` `a/online-40-6b*` `a/batch-online-14` `a/batch-online-15` `a/batch-online-16` | `src/game/owned-cars.js` `scripts/check-ownedcar.mjs` `docs/handoff/owned-cars.md` | 2026-12-21 11:50Z | 2026-12-21 11:50Z | building (on batch 5) |
| A-guns | Online plan 36.1 gun prices and owned weapons (also `worker/prices.js` `src/game/gunshop.js` `src/ui/GunShopMenu.jsx` via A-prices' row) | `a/online-36-1*` `a/batch-online-5` `a/batch-online-6` `a/online-36-2*` `a/batch-online-7` `a/online-36-3*` `a/batch-online-8` `a/online-36-4*` `a/batch-online-9` `a/batch-online-10` `a/batch-online-11` `a/batch-online-12` `a/online-40-6*` `a/batch-online-13` `a/online-40-5*` `a/online-40-6b*` `a/batch-online-14` `a/batch-online-15` `a/batch-online-16` | `scripts/check-guns-owned.mjs` `docs/handoff/guns-owned.md` | 2026-12-21 11:50Z | 2026-12-21 11:50Z | building (on batch 5) |
| A-mghook | Online plan 37.5 finished minigames paid as missions | `a/online-37-5*` `a/batch-online-5` `a/batch-online-6` `a/batch-online-7` `a/batch-online-8` `a/batch-online-9` `a/online-38-1*` `a/online-38-5*` `a/batch-online-10` `a/online-38-2*` `a/online-38-3*` `a/online-38-4*` `a/batch-online-11` `a/online-38-6*` `a/online-38-7*` `a/batch-online-12` `a/online-40-6*` `a/batch-online-13` `a/online-40-5*` `a/online-40-6b*` `a/batch-online-14` `a/batch-online-15` `a/batch-online-16` | `src/game/missions/data/existing.js` `src/game/mg-bounty.js` `src/game/mg-holdout.js` `src/game/mg-heist.js` `worker/prizes.js` `scripts/check-mghook.mjs` | 2026-12-21 11:50Z | 2026-12-21 11:50Z | building (on batch 5) |
| A-prices | Online plan 33.4 prices on everything (clothes, ammo, armour, repairs, mods); guests free | `a/online-33-4*` `a/batch-online-5` `a/online-36-1*` `a/batch-online-6` `a/batch-online-7` `a/online-35-5*` `a/batch-online-8` `a/online-36-3*` `a/batch-online-9` `a/batch-online-10` `a/batch-online-11` `a/batch-online-12` `a/online-40-6*` `a/batch-online-13` `a/online-40-5*` `a/online-40-6b*` `a/batch-online-14` `a/batch-online-15` `a/batch-online-16` | `worker/prices.js` `src/game/gunshop.js` `src/ui/GunShopMenu.jsx` `src/ui/StyleMenu.jsx` `src/game/look-studio.js` `src/ui/GarageMenu.jsx` `scripts/check-prices.mjs` `docs/handoff/prices.md` `src/game/shop-buy.js` | 2026-12-21 11:15Z | 2026-12-21 12:40Z | LIVE ec38da5; files stay claimed for follow-ups (35.3, 36.1, 37.5 in batch 6) |
| A-losses | Online plan 33.5 death and arrest losses, giving cash, cheats earn nothing | `a/online-33-5*` `a/batch-online-5` `a/batch-online-6` `a/batch-online-7` `a/batch-online-8` `a/online-36-4*` `a/batch-online-9` `a/online-40-2*` `a/batch-online-10` `a/batch-online-11` `a/online-40-1*` `a/batch-online-12` `a/online-40-6*` `a/batch-online-13` `a/online-40-5*` `a/online-40-6b*` `a/batch-online-14` `a/batch-online-15` `a/batch-online-16` `a/raids-*` `a/batch-online-18` | `src/game/14-law-loop.js` `src/game/free-roam-cheats.js` `src/game/give-cash.js` `worker/money.js` `scripts/check-money.mjs` `worker/losses.js` | 2026-12-21 11:15Z | 2026-12-21 12:40Z | LIVE ec38da5; files stay claimed for follow-ups (35.3, 36.1, 37.5 in batch 6) |
| A-jobs | Online plan 37.2 contacts, reputation and the job board | `a/online-37-2*` `a/batch-online-5` `a/batch-online-6` `a/batch-online-7` `a/batch-online-8` `a/batch-online-9` `a/online-38-1*` `a/online-38-5*` `a/batch-online-10` `a/online-38-2*` `a/online-38-3*` `a/online-38-4*` `a/batch-online-11` `a/online-38-6*` `a/online-38-7*` `a/batch-online-12` `a/online-40-6*` `a/batch-online-13` `a/online-40-5*` `a/online-40-6b*` `a/batch-online-14` `a/batch-online-15` `a/batch-online-16` `a/online-41-isles*` `a/raids-*` `a/batch-online-18` | `src/game/missions/contacts.js` `src/ui/JobMenu.jsx` `src/ui/LaptopMenu.jsx` `scripts/check-contacts.mjs` `src/ui/job-board.jsx` `docs/handoff/contacts.md` | 2026-12-21 11:15Z | 2026-12-21 12:40Z | LIVE ec38da5; files stay claimed for follow-ups (35.3, 36.1, 37.5 in batch 6) |
| A-diet | Online plan 32.4 message diet (10 Hz, skip idle) | `a/online-32-4` `a/batch-online-4` `a/batch-online-5` `a/batch-online-6` `a/batch-online-7` `a/batch-online-8` `a/batch-online-9` `a/batch-online-10` `a/batch-online-11` `a/batch-online-12` `a/online-40-6*` `a/batch-online-13` `a/online-40-5*` `a/online-40-6b*` `a/batch-online-14` `a/batch-online-15` `a/batch-online-16` | `src/game/31-online-sync.js` `scripts/check-netdiet.mjs` | 2026-12-21 09:09Z | 2026-12-21 12:40Z | LIVE ec38da5; files stay claimed for follow-ups (35.3, 36.1, 37.5 in batch 6) |
| A-econ | Online plan 33.2 Cash and Bank on the HUD, client money module, prizes paid by the server; mount the 33.6 menu/top bar | `a/online-33-2*` `a/batch-online-4` `a/online-33-4*` `a/online-33-5*` `a/batch-online-5` `a/batch-online-6` `a/batch-online-7` `a/batch-online-8` `a/batch-online-9` `a/online-38-5*` `a/batch-online-10` `a/batch-online-11` `a/batch-online-12` `a/online-40-6*` `a/batch-online-13` `a/online-40-5*` `a/online-40-6b*` `a/batch-online-14` `a/batch-online-15` `a/batch-online-16` | `src/game/economy.js` `src/ui/TopBar.jsx` `src/ui/SideMenu.jsx` `src/ui/MainMenu.jsx` `src/ui/HudParts.jsx` `src/game/38-wrestling.js` `src/game/mg-casino.js` `src/DriftDistrict.jsx` `scripts/check-economy.mjs` `scripts/check-menu.mjs` | 2026-12-21 09:47Z | 2026-12-21 12:40Z | LIVE ec38da5; files stay claimed for follow-ups (35.3, 36.1, 37.5 in batch 6) |
| A-missions | Online plan 37.1 mission engine, server reservation, tokens, payouts, cooldowns (on a stub of 36) | `a/online-37-1*` `a/batch-online-4` `a/online-37-2*` `a/batch-online-5` `a/online-37-5*` `a/batch-online-6` `a/online-37-3*` `a/batch-online-7` `a/online-37-4*` `a/batch-online-8` `a/batch-online-9` `a/online-38-1*` `a/online-38-5*` `a/online-40-2*` `a/batch-online-10` `a/online-38-2*` `a/online-38-3*` `a/online-38-4*` `a/batch-online-11` `a/online-38-6*` `a/online-38-7*` `a/online-40-1*` `a/batch-online-12` `a/online-40-6*` `a/batch-online-13` `a/online-40-5*` `a/online-40-6b*` `a/batch-online-14` `a/batch-online-15` `a/batch-online-16` `a/online-41-isles*` `a/sea-gate*` `a/batch-online-18` | `src/game/missions/engine.js` `src/game/missions/format.md` `worker/missions.js` `scripts/check-missions.mjs` | 2026-12-21 09:47Z | 2026-12-21 12:40Z | LIVE ec38da5; files stay claimed for follow-ups (35.3, 36.1, 37.5 in batch 6) |
| A-register | Online plan 35.2 registration shops, chop shop, trackers | `a/online-35-2*` `a/batch-online-5` `a/online-35-3*` `a/batch-online-6` `a/batch-online-7` `a/online-35-5*` `a/batch-online-8` `a/online-35-6*` `a/batch-online-9` `a/batch-online-10` `a/batch-online-11` `a/batch-online-12` `a/online-40-6*` `a/batch-online-13` `a/online-40-5*` `a/online-40-6b*` `a/batch-online-14` `a/batch-online-15` `a/batch-online-16` | `src/game/car-register.js` `worker/vehicles.js` `scripts/check-register.mjs` | 2026-12-21 09:47Z | 2026-12-21 12:40Z | LIVE ec38da5; files stay claimed for follow-ups (35.3, 36.1, 37.5 in batch 6) |
| B-stage15 | Stage 15.4 new vehicles: a muscle car and a pickup from a CC0 car pack (Rodin dropped by Sir), split into the car system's parts (dents, breakable windows), in traffic and drivable; then the windscreen fix (raked screens split in two panes) | `b/stage15-*` | `tools/cars/` `assets/models/muscle.glb` `assets/models/pickup.glb` `src/game/models/muscle.glb.js` `src/game/models/pickup.glb.js` `scripts/check-new-cars.mjs` `assets/models/CREDITS-cars.md` `docs/handoff/stage-15.md` `src/game/glass-break.js` `scripts/check-glass-break.mjs` | 2026-12-15 05:58Z | 2026-12-15 10:15Z | 15.4 muscle car + pickup LIVE (6669b5c); 15.5c one pane per curved windscreen LIVE (a04f71f), deploy green. Lane idle, files free for anyone. Small HEADS-UP edits earlier (not claimed): `car-model.js`, `04-vehicles.js`, `07-traffic.js`, `35c-step-world.js`, `scripts/check-bailout.mjs`, `scripts/check-seats.mjs` |
| B-chars | Character base models (R6): cartoon male and female base bodies, 4 builds each (skinny, fat, muscular, fat and muscular), one seamless skinned skin on the game's rig, hair made to fit every build. Clothes come after | `b/chars-*` | `tools/blender/base_bodies.py` `tools/blender/base_sdf.py` `tools/blender/surface_nets.py` `tools/blender/base_hair.py` `src/game/models/base-hair.js` `tools/blender/base-bodies.sh` `tools/blender/pack-base.mjs` `assets/models/base-bodies.glb` `src/game/models/base-bodies.js` `src/game/base-body.js` `src/game/human-model.js` `src/game/player-model.js` `src/ui/CharacterPanel.jsx` `src/ui/SettingsMenu.jsx` `src/config.js` `scripts/check-base-body.mjs` `docs/handoff/base-bodies.md` | 2026-12-15 01:05Z | 2026-12-15 02:25Z | Bodies, builds and hair LIVE (55f6425, deployed 2026-12-15): Settings > Graphics > Character model > BASE, BUILD picker in Character and Sydney Sweeney Jeans. Clothes on the same mesh (tops, jacket, bottoms, shoes) in testing on `b/chars-base`, next merge. Small HEADS-UP edits to `05-player.js`, `35-step.js`, `23-online.js` (not claimed) |


## Handed off (free to take over now)
A lane that stopped (credit ran out) moves its row here with its branch, last commit, handoff notes and next step.
The other Claude takes it over without waiting: move the row back to Active lanes under its own name and log a CLAIM.
| Agent-lane | Stage / what | Branch | Last commit | Notes and next step | Handed off at (UTC) |
| --- | --- | --- | --- | --- | --- |
| B-dm | Cinder Yard R12/R16 live, R21 transferred to C-dm | `b/dm-style` | `a6f6b4d` | Inactive over 3h. Style live f41f709. Notes in `docs/handoff/deathmatch.md`. Previous scope: `src/game/mg-deathmatch.js` `src/game/dm-arena.js` `src/game/mg-npc.js` `src/game/climb.js` `src/game/minigames.js` `scripts/check-deathmatch.mjs` `docs/handoff/deathmatch.md` `src/game/models/dm-props.js` `tools/dm-props/` `assets/models/CREDITS-deathmatch.md` | 2026-12-17 04:58Z |

## Reserved (claimed for later, don't start)
| Agent-lane | What | Why reserved |
| --- | --- | --- |
| (nobody yet) | Stage 26: final whole-game perfection pass | Runs last, after every other stage. Ask first (Abdallah, 2026-12-15): don't start it until Abdallah or his friend says yes; when it's the only stage left, each Claude asks its own human and waits |

## Online plan parts (free to claim, in order)
Drift District Online, stages 31-41 (`docs/online/README.md`, plan `docs/online/PLAN.md`). Any agent (A, B, C) claims a part by adding its own row in Active lanes with the part's exact files (listed in its stage file) and writing its lane in "Taken by" here. Take parts in order once their "Depends on" parts are live; 34 and 35 run in parallel after 33, 37 and 38 after 36. **Stage 35 touches car files Claude B's stage 15 may hold: check `--who` and ask B through REQUESTS.md first.** Stage 26 runs after 41.

Status words: **startable now** = every dependency is live; **can start on a stub** = client, visual or data work that can be built
against a mock now and merged behind a flag (or kept on its branch until its dependencies are live). Update these marks when you
merge a part that unblocks others (COLLAB.md "Never idle").

| Part | What | Depends on | Stage file | Taken by |
| --- | --- | --- | --- | --- |
| 31.1 | Server database and modules | nothing | docs/online/stage-31.md | live 886cffc |
| 31.2 | Accounts API | 31.1 | docs/online/stage-31.md | live 886cffc |
| 31.3 | Sign-in screen and session on the client | 31.2 (API) | docs/online/stage-31.md | live 00016a3 |
| 31.4 | Save and load the player | 31.2 | docs/online/stage-31.md | live cb65ef7 |
| 31.5 | Security sweep and stage gate | 31.2-31.4 | docs/online/stage-31.md | live cb65ef7 |
| 32.1 | Join world:main with no room code | 31.3 | docs/online/stage-32.md | live cb65ef7 |
| 32.2 | World clock and weather from the wall clock | 32.1 | docs/online/stage-32.md | live 2fb0939 |
| 32.3 | Rejoin rules | 31.4, 32.1 | docs/online/stage-32.md | live cb65ef7 |
| 32.4 | Message diet | 32.1 | docs/online/stage-32.md | live ec38da5 |
| 32.5 | Usage meter | 32.1 | docs/online/stage-32.md | live 2fb0939 |
| 33.1 | Wallets and the ledger on the server | 31.2 | docs/online/stage-33.md | live cb65ef7 |
| 33.2 | Cash and Bank on the HUD; one client money module | 33.1 | docs/online/stage-33.md | live ec38da5 |
| 33.3 | Bank, ATMs and home vault API | 33.1 | docs/online/stage-33.md | live 2fb0939 |
| 33.4 | Prices on everything | 33.2 | docs/online/stage-33.md | live ec38da5 |
| 33.5 | Death and arrest losses, giving cash, cheats earn nothing | 33.2 | docs/online/stage-33.md | live ec38da5 |
| 33.6 | Menu and HUD layout (refs docs/refs/online-ui/) | 33.2 | docs/online/stage-33.md | live 2fb0939 |
| 34.1 | Property catalogue, places and buy/sell | 33.1 | docs/online/stage-34.md | live cb65ef7 |
| 34.2 | Private interior copies | 34.1 | docs/online/stage-34.md | live 2fb0939 |
| 34.3 | Inside a home: bed, wardrobe, laptop, vault, garage door | 34.2, 33.3 (vault API) | docs/online/stage-34.md | live 2fb0939 |
| 34.4 | Guarded house purchase rules and signs | 34.1 | docs/online/stage-34.md | live f5268cd |
| 34.5 | Vault room and vault screen (refs docs/refs/online-ui/) | 34.3, 33.3 (weapons after 36.3) | docs/online/stage-34.md | live 2fb0939 |
| 35.1 | Car values and can't-register flags | 33.1 | docs/online/stage-35.md | live 2fb0939 |
| 35.2 | Registration shops, chop shop, trackers | 35.1, 34.1 (garage slots) | docs/online/stage-35.md | live ec38da5 |
| 35.3 | Garage slots, one car out, insurance, impound | 35.2 | docs/online/stage-35.md | live c8132a7 |
| 35.4 | Call your car (K) | 35.3 | docs/online/stage-35.md | live 3f4e3c1 |
| 35.5 | Mods and paint saved to the car | 35.3 | docs/online/stage-35.md | live 72142a3 |
| 35.6 | Boats and helicopters (from co-op R66) | 35.3 | docs/online/stage-35.md | live f055f33 |
| 36.1 | Gunshop prices, ammo and armour | 33.4 | docs/online/stage-36.md | live c8132a7 |
| 36.2 | Carry limit | 36.1 | docs/online/stage-36.md | live 3f4e3c1 |
| 36.3 | Lockers | 34.3 (homes), 36.1 | docs/online/stage-36.md | live 72142a3 |
| 36.4 | Death and arrest weapon rules | 36.2 | docs/online/stage-36.md | live f055f33 |
| 37.1 | Mission engine, tokens and payouts | 36 (stage), 33.1 | docs/online/stage-37.md | live ec38da5 |
| 37.2 | Contacts, reputation and the job board | 37.1 | docs/online/stage-37.md | live ec38da5 |
| 37.3 | House robbery and the fence | 37.1, 34.1 (house interiors kit) | docs/online/stage-37.md | live 3f4e3c1 |
| 37.4 | Store holdup, assassination contract, car export order | 37.1, 35.1 (car values) | docs/online/stage-37.md | live 72142a3 |
| 37.5 | Hook finished minigames into missions | 37.1 | docs/online/stage-37.md | live c8132a7 |
| 37.7 | Mission invites and joining (crew.js R60) | 37.1 | docs/online/stage-37.md | live 2fb0939 |
| 37.8 | Crew rules during a mission | 37.1, 37.7 | docs/online/stage-37.md | live 2fb0939 |
| 37.6 | Job menu, XP and levels (refs docs/refs/online-ui/) | 37.1, 33.6 | docs/online/stage-37.md | live 2fb0939 |
| 38.1 | Armored truck, jewelry shop, bank jobs (co-op R64) | 36, 37.1 | docs/online/stage-38.md | live fa9c192 |
| 38.2 | Courier run, boat smuggling, helicopter cargo drop (co-op R72) | 36, 37.1 | docs/online/stage-38.md | live 73c34ee |
| 38.3 | Drug-lab raid and turf war (co-op R71, R75) | 36, 37.1 | docs/online/stage-38.md | live 73c34ee |
| 38.4 | Rescue, prison break, convoy ambush, hostage rescue, military base raid (co-op R67, R68, R70, R73) | 36, 37.1 | docs/online/stage-38.md | live 73c34ee |
| 38.5 | Getaway driver, street races for cash, side jobs | 36, 37.1 | docs/online/stage-38.md | live fa9c192 |
| 38.6 | Remaining target houses, daily challenges, random street events (co-op R76) | 36, 37.1 | docs/online/stage-38.md | live 73c34ee |
| 38.7 | Reworked heists with prep and crew payouts (co-op R63) | 36, 37.1 | docs/online/stage-38.md | live 73c34ee |
| 39.1 | House guards and security levels | 34.4, 36 (stage) | docs/online/stage-39.md | pure module live 9dd91c0 (server waits on A-income) |
| 39.2 | Daily house income | 34.3 (vault) | docs/online/stage-39.md | live f055f33 |
| 39.3 | Raid start, breach kit and the fight in | 39.1 | docs/online/stage-39.md | standalone modules live 37ff5ec (db.js/world.js mount waits on A batch) |
| 39.4 | Office capture, buy-out, vault, locker and garage | 39.3 | docs/online/stage-39.md | standalone takeover live 77c2e13 (db.js/world.js mount waits on A batch) |
| 39.5 | Cooldowns and protections | 39.4 | docs/online/stage-39.md | A-raidserver (taken over from G-39-5) |
| 40.1 | Leaderboards | 39 (stage) for the landlord and raider boards; the rest after 37 | docs/online/stage-40.md | live 73c34ee |
| 40.2 | Passive mode and griefing rules | 33.5 | docs/online/stage-40.md | live fa9c192 |
| 40.3 | Admin account and page | 33.1 | docs/online/stage-40.md | live 2fb0939 |
| 40.4 | Backups | 33.1 | docs/online/stage-40.md | live 2fb0939 |
| 40.5 | Balance, tutorial and stats | 37, 38, 39 | docs/online/stage-40.md | live 48fad86 |
| 40.6 | Mission objective tracker for every mission and minigame (owner's high priority) | none | docs/online/stage-40.md | live 48fad86 |
| 41.1 | The bigger sea (and the frame-rate baseline) | 28.1, 28.2 (live) | docs/online/stage-41.md | live cb65ef7 |
| 41.2 | Gull Rock and the wreck | 41.1. **Can start on a stub** (models and layout in their own files, placed once 41.1 lands) | docs/online/stage-41.md | live 2fb0939 |
| 41.3 | Coral Key | 41.1, 34.1 (the villa is a guarded home) | docs/online/stage-41.md | live 2fb0939 |
| 41.4 | Kingfisher Island | 41.1 | docs/online/stage-41.md | live 2fb0939 |
| 41.5 | Saltpan Rig and the Anchorage | 41.1 | docs/online/stage-41.md | live 2fb0939 |
| 41.6 | Island guard AI | 39.1 (house guards), 41.2-41.5 | docs/online/stage-41.md | live 53c13b4 |
| 41.7 | Sea heist chain and two-person actions | 37.1, 37.7, 37.8. **Can start on a stub** (the engine against a fake mission token) | docs/online/stage-41.md | live 2fb0939 |
| 41.8 | Gull Rock Cache and Deep Ledger (the first two) | 41.2, 41.6, 41.7 | docs/online/stage-41.md | live a42ed88 |
| 41.9 | The Anchorage Job, Iron Tide and The Lucky Current | 41.5, 41.6, 41.7 | docs/online/stage-41.md | live f5268cd |
| 41.10 | Saltpan Rig heist and the Westwater Cut barge | 41.5, 41.6, 41.7 | docs/online/stage-41.md | live f5268cd |
| 41.11 | Kingfisher Island (the big one) | 41.4, 41.6, 41.7 | docs/online/stage-41.md | live 857b083 |
| 41.12 | Stage gate and frame-rate check | 41.8-41.11 | docs/online/stage-41.md | A-seagate |

## Free to claim (in Abdallah's order)
**R77–R81 racing live** (shared lobby, individual cars and three original tracks), R61 rescues live, R62 getaways live, R63 roles live, remaining R63–R76 folded into Online. Original queue in
[the roadmap](../ROADMAP.md#shared-co-op-pve-queue). Codex, Claude A and Claude B can claim available items
through REQUESTS and this board. Check dependencies and existing claims first. Follow the Online parts table above. Stage 26 runs after stage 41. Specs: `docs/specs/`. Auto-pick (Abdallah's rule, 2026-12-15): when a lane finishes,
claim the next one here without waiting, unless a human set another priority; human-asked bug fixes go first. Check
the files above so it doesn't collide with an active lane (for example stage 21 needs sites on the map: coordinate
with A-city through REQUESTS.md first).

## Recently finished
| Agent-lane | What | Finished | Main commit |
| --- | --- | --- | --- |
| G-39-4 | Online plan 39.4 standalone 60s capture, 80/20 buyout, 10/90 vault, locker 2+motel+50%, garage->free impound (`check:raidflow`) | 2026-12-21 19:07Z | 77c2e13 |
| G-39-3 | Online plan 39.3 standalone raid start, breach kit, defend alert, outside-blast 25%, 2-min reset (`check:raidflow`) | 2026-12-21 18:49Z | 37ff5ec |
| G-39-1 | Online plan 39.1 pure house guards module (`check:houseguards`; server routes wait on A-income) | 2026-12-21 18:29Z | 9dd91c0 |
| G-41-8 | Online plan 41.8 Gull Rock Cache and Deep Ledger heist data (`check:seaheists`) | 2026-12-21 18:11Z | a42ed88 |
| C-bugs | B9 no longer reproduced, regression coverage | 2026-12-21 06:15Z | dc82026 |
| A-merge3 | Online batch 3: 32.2, 32.5, 33.3, 33.6, 34.2, 34.3, 34.5, 35.1, 37.6, 37.7, 37.8, 40.3, 40.4, 41.2-41.7 folded in from Antigravity and Codex (server routes live; UI modules not mounted yet) | 2026-12-21 09:47Z `a/batch-online-7` `a/batch-online-8` `a/batch-online-9` `a/batch-online-10` `a/batch-online-11` `a/batch-online-12` `a/online-40-6*` `a/batch-online-13` `a/online-40-5*` `a/online-40-6b*` `a/batch-online-14` | 2fb0939 |
| A-online | Online batch 2: 32.1 shared world (from G), 31.4 saves, 31.5 secrets gate, 32.3 rejoin rules, 34.1 homes, 41.1 bigger sea, 33.1 wallets (from C) | 2026-12-21 09:44Z `a/batch-online-7` `a/batch-online-8` `a/batch-online-9` `a/batch-online-10` `a/batch-online-11` `a/batch-online-12` `a/online-40-6*` `a/batch-online-13` `a/online-40-5*` `a/online-40-6b*` `a/batch-online-14` | cb65ef7 |
| A-signin | Online 31.3 sign-in screen (check:signin) | 2026-12-21 05:55Z `a/batch-online-7` `a/batch-online-8` `a/batch-online-9` `a/batch-online-10` `a/batch-online-11` `a/batch-online-12` `a/online-40-6*` `a/batch-online-13` `a/online-40-5*` `a/online-40-6b*` `a/batch-online-14` | 00016a3 |
| A-online | Online 31.1-31.2 World database and accounts API | 2026-12-21 05:55Z | 886cffc |
| C-city | R63.1 roles | 2026-12-21 04:43Z | 3c74913 |
| A-bugs | B1 officers on foot capped (check:copcap) | 2026-12-21 04:26Z `a/batch-online-7` `a/batch-online-8` `a/batch-online-9` `a/batch-online-10` `a/batch-online-11` `a/batch-online-12` `a/online-40-6*` `a/batch-online-13` `a/online-40-5*` `a/online-40-6b*` `a/batch-online-14` | 494ab01 |
| A-holdout | R71 LAST STAND at Fort Halcyon (check:holdout) | 2026-12-21 04:26Z `a/batch-online-7` `a/batch-online-8` `a/batch-online-9` `a/batch-online-10` `a/batch-online-11` `a/batch-online-12` `a/online-40-6*` `a/batch-online-13` `a/online-40-5*` `a/online-40-6b*` `a/batch-online-14` | 494ab01 |
| A-bounty | R69 BOUNTY BOARD (check:bounty) | 2026-12-21 04:26Z `a/batch-online-7` `a/batch-online-8` `a/batch-online-9` `a/batch-online-10` `a/batch-online-11` `a/batch-online-12` `a/online-40-6*` `a/batch-online-13` `a/online-40-5*` `a/online-40-6b*` `a/batch-online-14` | 494ab01 |
| C-city | R62.2 swaps | 2026-12-21 00:30Z | d21d216 |
| C-city | R62.1 navigation | 2026-12-21 00:10Z | d01d544 |
| C-city | R61 rescues | 2026-12-20 21:45Z | d06a2f4 |
| C-city | R79–81 courses | 2026-12-20 21:21Z | adef43a |
| A-map | R82 map shows only playable places | 2026-12-20 17:42Z `a/batch-online-7` `a/batch-online-8` `a/batch-online-9` `a/batch-online-10` `a/batch-online-11` `a/batch-online-12` `a/online-40-6*` `a/batch-online-13` `a/online-40-5*` `a/online-40-6b*` `a/batch-online-14` | dbd81e6 |
| C-city | R77–78 Race HQ | 2026-12-20 16:47Z | 9078ad1 |
| C-city | R60.4 crew activities | 2026-12-20 16:23Z | d9a496c |
| C-city | R60.3 crew HUD | 2026-12-20 16:08Z | 076c2a8 |
| C-city | R60.2 GPS sharing | 2026-12-20 15:50Z | 52b55b4 |
| C-city | R60.1 crew invitations | 2026-12-20 15:26Z | 91a93f0 |
| C-city | 17.5 camera and R59 | 2026-12-20 15:04Z | fe3a6a8 |
| C-city | 17.4 effects | 2026-12-20 05:37Z | 02a929e |
| C-city | 17.3 smoothing | 2026-12-20 05:01Z | dedc624 |
| C-city | 17.2 adaptive | 2026-12-20 04:46Z | 2f35761 |
| C-city | 17.1 detail | 2026-12-20 04:27Z | 67300ca |
| C-city | 16.5 physics | 2026-12-20 03:53Z | b4fb0fe |
| C-city | 16.4 input | 2026-12-20 03:36Z | 0acfe9b |
| C-city | 16.3 memory | 2026-12-20 03:18Z | 68bbecf |
| C-city | 16.2 render | 2026-12-19 23:50Z | 55a73d7 |
| C-city | 16.1 diagnostics | 2026-12-19 23:31Z | ab3883f |
| C-city | 21.4 range | 2026-12-19 23:02Z | d7a5a86 |
| C-city | R58 water | 2026-12-19 22:11Z | aacbb1a |
| C-city | 21.3 casino | 2026-12-19 21:49Z | 2873075 |
| C-city | 21.1–2 motorsport | 2026-12-19 17:48Z | 1f4e6da |
| C-city | 29.4 waterfront | 2026-12-19 17:27Z | a8b6bd8 |
| C-city | R51 directional police response and armor | 2026-12-19 16:53Z | 689e601 |
| C-city | 28.4 Coast Guard | 2026-12-19 05:05Z | b81cbec |
| C-city | 28.3 and R8 boat crews and audio | 2026-12-19 04:24Z | f6dfd72 |
| C-city | R53 and R57 cheat update | 2026-12-19 03:36Z | 96e9707 |
| C-city | Gun shop sign flicker R52 | 2026-12-19 03:04Z | 129c747 |
| B-weapons | R15.6–8 hands and carry system live, obsolete claim retired | 2026-12-15 12:08Z | d3ebb99 |
| C-city | Free roam cheats R54–56 | 2026-12-18 23:30Z | 66b586a |
| B-gunshop | Tactical signs live, menu work preserved on b/gunshop-style 79d303c | 2026-12-15 16:31Z | 2581bb9 |
| C-city | R50 corner hydrants | 2026-12-18 22:36Z | 29798ee |
| B-map | R17 street dressing and roofs (stale board row retired) | 2026-12-15 11:53Z | 189bdc5 |
| C-city | Emergency responses 20.4 | 2026-12-18 22:18Z | 1b83245 |
| C-city | Police pursuits 20.3 | 2026-12-18 21:59Z | 1f0e5cc |
| C-city | Street detail and optimisation | 2026-12-18 20:50Z | cb5e61b |
| C-city | R49 online performance and contacts | 2026-12-18 20:31Z | 601533b |
| C-city | Neon Mile and Docks | 2026-12-18 16:04Z | f3ac2b0 |
| C-city | Race HQ pilot R33 | 2026-12-18 15:32Z | 50fac4b |
| C-city | Owner fixes R41–47 | 2026-12-18 15:16Z | 15af077 |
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
| A-collab | R9 faster testing: 8 parallel check jobs (~3-5 min, was ~21), deploy skips checks the same code passed (go-live 42 s, was ~20 min), check:changed, retry-once for timing-bound checks | 2026-12-15 05:22Z `a/batch-online-7` `a/batch-online-8` `a/batch-online-9` `a/batch-online-10` `a/batch-online-11` `a/batch-online-12` `a/online-40-6*` `a/batch-online-13` `a/online-40-5*` `a/online-40-6b*` `a/batch-online-14` | `50295fc` |
| A-collab | Collaboration system: COLLAB.md, board, log, requests, onboarding, backups, Rollback workflow, stable bookmarks, Freshness + claim guard | 2026-12-15 00:55Z | `ce146ca` |
| A-qa | Stage 20.2 traffic AI: time gap to the car ahead, smooth pull-away, slow past crashes, wait when a junction is full or being crossed, knocked cars rejoin the road, stuck cars out of sight recycled; people respawn fix; dent re-shade stutter fixed (`check:trafficlife`) | 2026-12-15 15:57Z `a/batch-online-7` `a/batch-online-8` `a/batch-online-9` `a/batch-online-10` `a/batch-online-11` `a/batch-online-12` `a/online-40-6*` `a/batch-online-13` `a/online-40-5*` `a/online-40-6b*` `a/batch-online-14` | `a749625` |
| A-qa | Stage 20.1 pedestrian AI: benches, bus stops, shop fronts, chats, park walks, crossings, crowds at crashes and blasts, rare scuffles, walk round parked cars, lighter updates far away (`check:pedlife`) | 2026-12-15 11:38Z | `4dfcfe7` |
| A-qa | Owner's bugs B12-B15 fixed: passengers aim all round, a passenger stays with their vehicle, every vehicle rests on and tilts with slopes (`check:slopes`), no copy of your own body in first person (`check:cockpit` with BASE) | 2026-12-15 08:25Z | `00ca1bb` |
| A-qa | Cars passing into each other on hills fixed, B11 (`check:carhit`) | 2026-12-15 05:20Z | `de6aff6` |
| A-qa | Walking through a friend's car online fixed (`check:peercar`) | 2026-12-15 00:00Z | `1f51ff2` |
| A-city | Stage 27 R4: the redeveloped city is the default map (`?map=old` keeps the old one) | 2026-12-14 23:38Z | `6cd4fc6` |
