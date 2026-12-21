# Board: who is working on what right now

Read `COLLAB.md` first. Edit only your own rows. Times are UTC. Push board changes to `main` as docs-only commits.
If this board and anything else disagree, this board wins for "who has it"; `docs/ROADMAP.md` wins for "what's next".

## Merge lock
**Merge lock: A-online merging g/32-1 (for G-32-1, handed off) since 2026-12-21 09:02Z**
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
| A-online | Online plan 31.4 saves + 31.5 secrets gate, then 32.3 rejoin rules (31.1-31.3 live) | `a/online-31-*` | `worker/accounts.js` `worker/blocklist.js` `scripts/worker-harness.mjs` `scripts/check-worlddb.mjs` `scripts/check-accounts.mjs` `docs/online/stage-31.md` `worker/saves.js` `src/game/save.js` `scripts/check-save.mjs` `scripts/check-secrets.mjs` `src/game/account.js` `src/DriftDistrict.jsx` `src/game/resume.js` `scripts/check-resume.mjs` | 2026-12-21 04:26Z | 2026-12-21 04:26Z | building (HEADS-UP edits, core files: `worker/index.js` one export + one route line, `wrangler.toml` WORLD binding + migration v3) |
| A-property | Online plan 34.1 property catalogue, places and buy/sell (money hook stubbed until 33.1 is live) | `a/online-34-1*` | `src/game/property-data.js` `worker/property.js` `scripts/check-property.mjs` `docs/handoff/property.md` | 2026-12-21 06:11Z | 2026-12-21 06:11Z | building on a stub |
| A-sea | Online plan 41.1 the bigger sea (south and east to ~700 m) + mainland frame-time baseline | `a/online-41-1*` | `src/game/sea-far.js` `src/game/water.js` `src/game/map-edge.js` `src/game/world-edge.js` `scripts/check-bigsea.mjs` `scripts/sea-perf.mjs` `docs/handoff/sea.md` | 2026-12-21 06:26Z | 2026-12-21 06:26Z | building (HEADS-UP small edits to core `src/game/world-plan.js` and `src/game/01-city-layout.js` sea extent; `src/game/32-maps.js` if the map needs it) |
| B-stage15 | Stage 15.4 new vehicles: a muscle car and a pickup from a CC0 car pack (Rodin dropped by Sir), split into the car system's parts (dents, breakable windows), in traffic and drivable; then the windscreen fix (raked screens split in two panes) | `b/stage15-*` | `tools/cars/` `assets/models/muscle.glb` `assets/models/pickup.glb` `src/game/models/muscle.glb.js` `src/game/models/pickup.glb.js` `scripts/check-new-cars.mjs` `assets/models/CREDITS-cars.md` `docs/handoff/stage-15.md` `src/game/glass-break.js` `scripts/check-glass-break.mjs` | 2026-12-15 05:58Z | 2026-12-15 10:15Z | 15.4 muscle car + pickup LIVE (6669b5c); 15.5c one pane per curved windscreen LIVE (a04f71f), deploy green. Lane idle, files free for anyone. Small HEADS-UP edits earlier (not claimed): `car-model.js`, `04-vehicles.js`, `07-traffic.js`, `35c-step-world.js`, `scripts/check-bailout.mjs`, `scripts/check-seats.mjs` |
| B-chars | Character base models (R6): cartoon male and female base bodies, 4 builds each (skinny, fat, muscular, fat and muscular), one seamless skinned skin on the game's rig, hair made to fit every build. Clothes come after | `b/chars-*` | `tools/blender/base_bodies.py` `tools/blender/base_sdf.py` `tools/blender/surface_nets.py` `tools/blender/base_hair.py` `src/game/models/base-hair.js` `tools/blender/base-bodies.sh` `tools/blender/pack-base.mjs` `assets/models/base-bodies.glb` `src/game/models/base-bodies.js` `src/game/base-body.js` `src/game/human-model.js` `src/game/player-model.js` `src/ui/CharacterPanel.jsx` `src/ui/SettingsMenu.jsx` `src/config.js` `scripts/check-base-body.mjs` `docs/handoff/base-bodies.md` | 2026-12-15 01:05Z | 2026-12-15 02:25Z | Bodies, builds and hair LIVE (55f6425, deployed 2026-12-15): Settings > Graphics > Character model > BASE, BUILD picker in Character and Sydney Sweeney Jeans. Clothes on the same mesh (tops, jacket, bottoms, shoes) in testing on `b/chars-base`, next merge. Small HEADS-UP edits to `05-player.js`, `35-step.js`, `23-online.js` (not claimed) |


## Handed off (free to take over now)
A lane that stopped (credit ran out) moves its row here with its branch, last commit, handoff notes and next step.
The other Claude takes it over without waiting: move the row back to Active lanes under its own name and log a CLAIM.
| Agent-lane | Stage / what | Branch | Last commit | Notes and next step | Handed off at (UTC) |
| --- | --- | --- | --- | --- | --- |
| C-fleet | Stage 15.4 remaining luxury sedan and off-road SUV | `c/fleet-15-4` | (pushed branch) | Owner paused this agent until Dec 22 morning (limit reached). Previous scope: `src/game/04-vehicles.js` `src/game/07-traffic.js` `src/game/car-model.js` `src/game/37-audio.js` `src/game/audio-synth.js` `src/game/models/luxury.glb.js` `src/game/models/trail.glb.js` `assets/models/luxury.glb` `assets/models/trail.glb` `assets/models/CREDITS-fleet.md` `docs/handoff/fleet.md` `scripts/check-fleet.mjs` `scripts/check-model.mjs` `scripts/check-seats.mjs` `scripts/check-traffic-glass.mjs`. Last status: R85 B-stage15 marked idle, separate files for remaining two models | 2026-12-21 09:02Z |
| C-values | 35.1 street model data | `c/values-35-1` | (pushed branch) | Owner paused this agent until Dec 22 morning (limit reached). Previous scope: `src/game/vehicle-values.js` `worker/vehicles.js` `scripts/check-carvalue.mjs` `docs/handoff/vehicle-values.md` `docs/online/stage-35.md`. Last status: Static table and server eligibility, hold for 33.1 | 2026-12-21 09:02Z |
| C-jobs | 37.6 job menu UI | `c/jobs-37-6` | (pushed branch) | Owner paused this agent until Dec 22 morning (limit reached). Previous scope: `src/ui/JobMenu.jsx` `scripts/check-jobmenu.mjs` `docs/handoff/job-menu.md`. Last status: 462ddc2 UI prepared, integration after 37.1 and 33.6 | 2026-12-21 09:02Z |
| C-ui | 33.6 menu and HUD | `c/ui-33-6` | (pushed branch) | Owner paused this agent until Dec 22 morning (limit reached). Previous scope: `src/ui/MainMenu.jsx` `src/ui/SideMenu.jsx` `src/ui/TopBar.jsx` `scripts/check-menu.mjs` `docs/handoff/online-menu.md`. Last status: c7bd3af tested with injected panels. Integrate after 33.2. | 2026-12-21 09:02Z |
| C-homes | 34.2 private interiors | `c/homes-34-2` | (pushed branch) | Owner paused this agent until Dec 22 morning (limit reached). Previous scope: `src/game/home-interior.js` `scripts/check-homes.mjs` `docs/handoff/home-interior.md` `docs/online/stage-34.md`. Last status: 1e6b92c mock tests pass, city integration after 34.1 | 2026-12-21 09:02Z |
| C-money | 33.1 server wallets and ledger | `c/money-33-1` | (pushed branch) | Owner paused this agent until Dec 22 morning (limit reached). Previous scope: `worker/money.js` `scripts/check-money.mjs` `docs/online/stage-33.md` `docs/handoff/money.md`. Last status: 0f244cb passes SQLite and local Worker, awaiting db.js release from A-online. | 2026-12-21 09:02Z |
| C-bugs | B9 fast corner collision | `c/bugs-b9` | (pushed branch) | Owner paused this agent until Dec 22 morning (limit reached). Previous scope: `src/game/34-vehicle-physics.js` `scripts/qa/wall-hunt.mjs` `docs/handoff/walls.md`. Last status: B9 verifying on latest main | 2026-12-21 09:02Z |
| G-32-1 | Online plan 32.1 join `world:main` with no room code (8 per live copy, overflow to copy 2+) | `g/32-1` | (pushed branch) | Owner paused this agent until Dec 22 morning (limit reached). Previous scope: `worker/index.js` `worker/live-copy.js` `src/game/23-online.js` `src/game/22-game-api.js` `src/ui/OnlinePanel.jsx` `scripts/check-worldjoin.mjs` `docs/handoff/world-join.md` `docs/online/stage-32.md`. Last status: d871c9a ALL 8/8 CI shards + build green; waiting on C-bugs lock to merge | 2026-12-21 09:02Z |
| G-34-5 | Online plan 34.5 vault room and vault screen (stub against refs docs/refs/online-ui/4..6) | `g/34-5` | (pushed branch) | Owner paused this agent until Dec 22 morning (limit reached). Previous scope: `src/game/vault-room.js` `src/ui/VaultScreen.jsx` `scripts/check-vault.mjs` `docs/handoff/vault.md`. Last status: c94eb86 check:vault + check:uistyle + build green; CI queued | 2026-12-21 09:02Z |
| G-32-2 | Online plan 32.2 world clock and weather from wall clock (client + pure formula; server hook after world.js free) | `g/32-2` | (pushed branch) | Owner paused this agent until Dec 22 morning (limit reached). Previous scope: `src/game/03-time-weather.js` `scripts/check-worldclock.mjs` `docs/handoff/world-clock.md`. Last status: 2b0c01e check:worldclock + check:nettime + Claims OK; pushed, CI queued (rebase before merge) | 2026-12-21 09:02Z |
| G-32-5 | Online plan 32.5 usage meter (SQLite counter module + admin-only check; world.js hook after A-online) | `g/32-5` | (pushed branch) | Owner paused this agent until Dec 22 morning (limit reached). Previous scope: `worker/usage.js` `scripts/check-usage.mjs` `docs/handoff/usage.md`. Last status: 9ef2a31 check:usage 34/34 + Claims OK; pushed, CI queued (rebase before merge) | 2026-12-21 09:02Z |
| G-40-3 | Online plan 40.3 admin account and page (stub; refuses non-admins, ledger/usage hooks injected) | `g/40-3` | (pushed branch) | Owner paused this agent until Dec 22 morning (limit reached). Previous scope: `worker/admin.js` `src/ui/AdminPage.jsx` `scripts/check-admin.mjs` `docs/handoff/admin.md`. Last status: 91ced3c check:admin + check:uistyle + Claims OK; pushed, CI queued (rebase before merge) | 2026-12-21 09:02Z |
| G-33-3 | Online plan 33.3 bank, ATMs and home vault API client/math (leaves worker/money.js to C-money) | `g/33-3` | (pushed branch) | Owner paused this agent until Dec 22 morning (limit reached). Previous scope: `src/game/atm.js` `scripts/check-bank.mjs` `docs/handoff/bank.md`. Last status: 83cd2a6 check:bank + Claims OK (8 dry-land off-road ATMs); pushed | 2026-12-21 09:02Z |
| G-34-3 | Online plan 34.3 inside a home: bed, wardrobe, laptop, vault hook, garage door (stub) | `g/34-3` | (pushed branch) | Owner paused this agent until Dec 22 morning (limit reached). Previous scope: `src/game/home-actions.js` `src/ui/LaptopMenu.jsx` `scripts/check-home-actions.mjs` `docs/handoff/home-actions.md`. Last status: e5003d2 check:homeactions + check:uistyle + Claims OK; pushed | 2026-12-21 09:02Z |
| G-40-4 | Online plan 40.4 daily JSON DB backups + 7-day retention + restore check (no wrangler.toml R2 change until owner yes) | `g/40-4` | (pushed branch) | Owner paused this agent until Dec 22 morning (limit reached). Previous scope: `worker/backup.js` `scripts/check-backup.mjs` `docs/handoff/backup.md`. Last status: 7a09b3d check:backup 38/38 + Claims OK; pushed | 2026-12-21 09:02Z |
| G-37-7 | Online plan 37.7 mission invites & joining UI/logic (stub; leaves crew.js untouched) | `g/37-7` | (pushed branch) | Owner paused this agent until Dec 22 morning (limit reached). Previous scope: `src/game/missions/join.js` `src/ui/MissionInviteCard.jsx` `scripts/check-missionjoin.mjs` `docs/handoff/mission-join.md`. Last status: 085e92a check:missionjoin + check:uistyle + Claims OK; pushed | 2026-12-21 09:02Z |
| G-37-8 | Online plan 37.8 crew rules during a mission (stub; leaves crew-rescue.js untouched) | `g/37-8` | (pushed branch) | Owner paused this agent until Dec 22 morning (limit reached). Previous scope: `src/game/missions/crew-rules.js` `scripts/check-crewrules.mjs` `docs/handoff/crew-rules.md`. Last status: 2f6f527 check:crewrules + Claims OK; pushed | 2026-12-21 09:02Z |
| G-41-7 | Online plan 41.7 sea heist chain and two-person actions (stub against fake mission token) | `g/41-7` | (pushed branch) | Owner paused this agent until Dec 22 morning (limit reached). Previous scope: `src/game/missions/sea-chain.js` `src/game/missions/two-person.js` `scripts/check-seachain.mjs` `docs/handoff/sea-chain.md`. Last status: ac8e9d9 check:seachain 55/55 + Claims OK; pushed | 2026-12-21 09:02Z |
| G-41-2 | Online plan 41.2 Gull Rock, wreck, and shared far-LOD helper (stub; placed once 41.1 lands) | `g/41-2` | (pushed branch) | Owner paused this agent until Dec 22 morning (limit reached). Previous scope: `src/game/isles/far-lod.js` `src/game/isles/gull-rock.js` `src/game/isles/wreck.js` `scripts/check-isles.mjs` `docs/handoff/isles.md`. Last status: a696b2b check:isles + Claims OK; pushed | 2026-12-21 09:02Z |
| G-41-4 | Online plan 41.4 Kingfisher Island (stub; placed once 41.1 lands) | `g/41-4` | (pushed branch) | Owner paused this agent until Dec 22 morning (limit reached). Previous scope: `src/game/isles/kingfisher.js` `scripts/check-kingfisher.mjs` `docs/handoff/kingfisher.md`. Last status: bf1e3fc check:kingfisher + Claims OK; pushed | 2026-12-21 09:02Z |
| G-41-5 | Online plan 41.5 Saltpan Rig and the Anchorage (stub; placed once 41.1 lands) | `g/41-5` | (pushed branch) | Owner paused this agent until Dec 22 morning (limit reached). Previous scope: `src/game/isles/saltpan-rig.js` `src/game/isles/anchorage.js` `scripts/check-saltpan.mjs` `docs/handoff/saltpan.md`. Last status: a4605fc check:saltpan + Claims OK; pushed | 2026-12-21 09:02Z |
| G-41-3 | Online plan 41.3 Coral Key resort island (stub; leaves property-data.js to A-property) | `g/41-3` | (pushed branch) | Owner paused this agent until Dec 22 morning (limit reached). Previous scope: `src/game/isles/coral-key.js` `scripts/check-coralkey.mjs` `docs/handoff/coral-key.md`. Last status: building in parallel worktree | 2026-12-21 09:02Z |
| G-41-6 | Online plan 41.6 Island guard AI (stub; leaves mg-npc.js untouched) | `g/41-6` | (pushed branch) | Owner paused this agent until Dec 22 morning (limit reached). Previous scope: `src/game/isles/isle-guards.js` `scripts/check-isleguards.mjs` `docs/handoff/isle-guards.md`. Last status: building in parallel worktree | 2026-12-21 09:02Z |
| G-41-8 | Online plan 41.8 Gull Rock Cache and Deep Ledger heist data (stub) | `g/41-8` | (pushed branch) | Owner paused this agent until Dec 22 morning (limit reached). Previous scope: `src/game/missions/data/sea-1.js` `scripts/check-seaheists.mjs` `docs/handoff/sea-heists.md`. Last status: building in parallel worktree | 2026-12-21 09:02Z |
| B-dm | Cinder Yard R12/R16 live, R21 transferred to C-dm | `b/dm-style` | `a6f6b4d` | Inactive over 3h. Style live f41f709. Notes in `docs/handoff/deathmatch.md`. Previous scope: `src/game/mg-deathmatch.js` `src/game/dm-arena.js` `src/game/mg-npc.js` `src/game/climb.js` `src/game/minigames.js` `scripts/check-deathmatch.mjs` `docs/handoff/deathmatch.md` `src/game/models/dm-props.js` `tools/dm-props/` `assets/models/CREDITS-deathmatch.md` | 2026-12-17 04:58Z |
| A-city | Stage 29 city density and 28 coast | `s29-downtown`, `s29-residential` | `b90aab1`, `0198b11` | 28.1 and 28.2 live. See `docs/handoff/city.md` for rail fix and stack. 29.1 paused for R28. Previous scope: `src/game/world-*.js` `src/game/map-mode.js` `src/game/map-edge.js` `src/game/01-city-layout.js` `src/game/02-city-build.js` `src/game/city-*.js` `src/game/road-*.js` `src/game/terrain.js` `src/game/nature.js` `src/game/parking-spots.js` `src/game/activity-places.js` `src/game/water*.js` `src/game/swim*.js` `src/game/boat*.js` `scripts/check-boat*.mjs` `scripts/check-world-*.mjs` `scripts/check-city.mjs` `scripts/check-map.mjs` `scripts/check-roads.mjs` `scripts/check-water*.mjs` `scripts/check-swim*.mjs` `scripts/map-shot.mjs` `scripts/place-shot.mjs` `scripts/plan-preview.*` `scripts/world-inventory.mjs` `docs/handoff/city.md` `docs/handoff/city-inventory.md` `docs/handoff/stage-28.md` `src/game/dense-*.js` `scripts/check-dense*.mjs` `docs/handoff/stage-29.md` | 2026-12-17 04:57Z |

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
| 31.4 | Save and load the player | 31.2 | docs/online/stage-31.md | A-online |
| 31.5 | Security sweep and stage gate | 31.2-31.4 | docs/online/stage-31.md | A-online |
| 32.1 | Join world:main with no room code | 31.3 | docs/online/stage-32.md | G-32-1 |
| 32.2 | World clock and weather from the wall clock | 32.1 | docs/online/stage-32.md | G-32-2 |
| 32.3 | Rejoin rules | 31.4, 32.1 | docs/online/stage-32.md | A-online (branch `a/online-32-3`, merges after 31.4) |
| 32.4 | Message diet | 32.1 | docs/online/stage-32.md | free |
| 32.5 | Usage meter | 32.1 | docs/online/stage-32.md | G-32-5 |
| 33.1 | Wallets and the ledger on the server | 31.2 | docs/online/stage-33.md | C-money |
| 33.2 | Cash and Bank on the HUD; one client money module | 33.1 | docs/online/stage-33.md | free |
| 33.3 | Bank, ATMs and home vault API | 33.1 | docs/online/stage-33.md | G-33-3 (stub) |
| 33.4 | Prices on everything | 33.2 | docs/online/stage-33.md | free |
| 33.5 | Death and arrest losses, giving cash, cheats earn nothing | 33.2 | docs/online/stage-33.md | free |
| 33.6 | Menu and HUD layout (refs docs/refs/online-ui/) | 33.2 | docs/online/stage-33.md | C-ui |
| 34.1 | Property catalogue, places and buy/sell | 33.1 | docs/online/stage-34.md | A-property |
| 34.2 | Private interior copies | 34.1 | docs/online/stage-34.md | C-homes |
| 34.3 | Inside a home: bed, wardrobe, laptop, vault, garage door | 34.2, 33.3 (vault API) | docs/online/stage-34.md | G-34-3 (stub) |
| 34.4 | Guarded house purchase rules and signs | 34.1 | docs/online/stage-34.md | free |
| 34.5 | Vault room and vault screen (refs docs/refs/online-ui/) | 34.3, 33.3 (weapons after 36.3) | docs/online/stage-34.md | G-34-5 (stub) |
| 35.1 | Car values and can't-register flags | 33.1 | docs/online/stage-35.md | C-values |
| 35.2 | Registration shops, chop shop, trackers | 35.1, 34.1 (garage slots) | docs/online/stage-35.md | free |
| 35.3 | Garage slots, one car out, insurance, impound | 35.2 | docs/online/stage-35.md | free |
| 35.4 | Call your car (K) | 35.3 | docs/online/stage-35.md | free |
| 35.5 | Mods and paint saved to the car | 35.3 | docs/online/stage-35.md | free |
| 35.6 | Boats and helicopters (from co-op R66) | 35.3 | docs/online/stage-35.md | free |
| 36.1 | Gunshop prices, ammo and armour | 33.4 | docs/online/stage-36.md | free |
| 36.2 | Carry limit | 36.1 | docs/online/stage-36.md | free |
| 36.3 | Lockers | 34.3 (homes), 36.1 | docs/online/stage-36.md | free |
| 36.4 | Death and arrest weapon rules | 36.2 | docs/online/stage-36.md | free |
| 37.1 | Mission engine, tokens and payouts | 36 (stage), 33.1 | docs/online/stage-37.md | free |
| 37.2 | Contacts, reputation and the job board | 37.1 | docs/online/stage-37.md | free |
| 37.3 | House robbery and the fence | 37.1, 34.1 (house interiors kit) | docs/online/stage-37.md | free |
| 37.4 | Store holdup, assassination contract, car export order | 37.1, 35.1 (car values) | docs/online/stage-37.md | free |
| 37.5 | Hook finished minigames into missions | 37.1 | docs/online/stage-37.md | free |
| 37.7 | Mission invites and joining (crew.js R60) | 37.1 | docs/online/stage-37.md | G-37-7 (stub) |
| 37.8 | Crew rules during a mission | 37.1, 37.7 | docs/online/stage-37.md | G-37-8 (stub) |
| 37.6 | Job menu, XP and levels (refs docs/refs/online-ui/) | 37.1, 33.6 | docs/online/stage-37.md | C-jobs |
| 38.1 | Armored truck, jewelry shop, bank jobs (co-op R64) | 36, 37.1 | docs/online/stage-38.md | free |
| 38.2 | Courier run, boat smuggling, helicopter cargo drop (co-op R72) | 36, 37.1 | docs/online/stage-38.md | free |
| 38.3 | Drug-lab raid and turf war (co-op R71, R75) | 36, 37.1 | docs/online/stage-38.md | free |
| 38.4 | Rescue, prison break, convoy ambush, hostage rescue, military base raid (co-op R67, R68, R70, R73) | 36, 37.1 | docs/online/stage-38.md | free |
| 38.5 | Getaway driver, street races for cash, side jobs | 36, 37.1 | docs/online/stage-38.md | free |
| 38.6 | Remaining target houses, daily challenges, random street events (co-op R76) | 36, 37.1 | docs/online/stage-38.md | free |
| 38.7 | Reworked heists with prep and crew payouts (co-op R63) | 36, 37.1 | docs/online/stage-38.md | free |
| 39.1 | House guards and security levels | 34.4, 36 (stage) | docs/online/stage-39.md | free |
| 39.2 | Daily house income | 34.3 (vault) | docs/online/stage-39.md | free |
| 39.3 | Raid start, breach kit and the fight in | 39.1 | docs/online/stage-39.md | free |
| 39.4 | Office capture, buy-out, vault, locker and garage | 39.3 | docs/online/stage-39.md | free |
| 39.5 | Cooldowns and protections | 39.4 | docs/online/stage-39.md | free |
| 40.1 | Leaderboards | 39 (stage) for the landlord and raider boards; the rest after 37 | docs/online/stage-40.md | free |
| 40.2 | Passive mode and griefing rules | 33.5 | docs/online/stage-40.md | free |
| 40.3 | Admin account and page | 33.1 | docs/online/stage-40.md | G-40-3 (stub) |
| 40.4 | Backups | 33.1 | docs/online/stage-40.md | G-40-4 (stub) |
| 40.5 | Balance, tutorial and stats | 37, 38, 39 | docs/online/stage-40.md | free |
| 41.1 | The bigger sea (and the frame-rate baseline) | 28.1, 28.2 (live) | docs/online/stage-41.md | A-sea |
| 41.2 | Gull Rock and the wreck | 41.1. **Can start on a stub** (models and layout in their own files, placed once 41.1 lands) | docs/online/stage-41.md | G-41-2 (stub) |
| 41.3 | Coral Key | 41.1, 34.1 (the villa is a guarded home) | docs/online/stage-41.md | G-41-3 (stub) |
| 41.4 | Kingfisher Island | 41.1 | docs/online/stage-41.md | G-41-4 (stub) |
| 41.5 | Saltpan Rig and the Anchorage | 41.1 | docs/online/stage-41.md | G-41-5 (stub) |
| 41.6 | Island guard AI | 39.1 (house guards), 41.2-41.5 | docs/online/stage-41.md | G-41-6 (stub) |
| 41.7 | Sea heist chain and two-person actions | 37.1, 37.7, 37.8. **Can start on a stub** (the engine against a fake mission token) | docs/online/stage-41.md | G-41-7 (stub) |
| 41.8 | Gull Rock Cache and Deep Ledger (the first two) | 41.2, 41.6, 41.7 | docs/online/stage-41.md | G-41-8 (stub) |
| 41.9 | The Anchorage Job, Iron Tide and The Lucky Current | 41.5, 41.6, 41.7 | docs/online/stage-41.md | free |
| 41.10 | Saltpan Rig heist and the Westwater Cut barge | 41.5, 41.6, 41.7 | docs/online/stage-41.md | free |
| 41.11 | Kingfisher Island (the big one) | 41.4, 41.6, 41.7 | docs/online/stage-41.md | free |
| 41.12 | Stage gate and frame-rate check | 41.8-41.11 | docs/online/stage-41.md | free |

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
| A-signin | Online 31.3 sign-in screen (check:signin) | 2026-12-21 05:55Z | 00016a3 |
| A-online | Online 31.1-31.2 World database and accounts API | 2026-12-21 05:55Z | 886cffc |
| C-city | R63.1 roles | 2026-12-21 04:43Z | 3c74913 |
| A-bugs | B1 officers on foot capped (check:copcap) | 2026-12-21 04:26Z | 494ab01 |
| A-holdout | R71 LAST STAND at Fort Halcyon (check:holdout) | 2026-12-21 04:26Z | 494ab01 |
| A-bounty | R69 BOUNTY BOARD (check:bounty) | 2026-12-21 04:26Z | 494ab01 |
| C-city | R62.2 swaps | 2026-12-21 00:30Z | d21d216 |
| C-city | R62.1 navigation | 2026-12-21 00:10Z | d01d544 |
| C-city | R61 rescues | 2026-12-20 21:45Z | d06a2f4 |
| C-city | R79–81 courses | 2026-12-20 21:21Z | adef43a |
| A-map | R82 map shows only playable places | 2026-12-20 17:42Z | dbd81e6 |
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
| A-collab | R9 faster testing: 8 parallel check jobs (~3-5 min, was ~21), deploy skips checks the same code passed (go-live 42 s, was ~20 min), check:changed, retry-once for timing-bound checks | 2026-12-15 05:22Z | `50295fc` |
| A-collab | Collaboration system: COLLAB.md, board, log, requests, onboarding, backups, Rollback workflow, stable bookmarks, Freshness + claim guard | 2026-12-15 00:55Z | `ce146ca` |
| A-qa | Stage 20.2 traffic AI: time gap to the car ahead, smooth pull-away, slow past crashes, wait when a junction is full or being crossed, knocked cars rejoin the road, stuck cars out of sight recycled; people respawn fix; dent re-shade stutter fixed (`check:trafficlife`) | 2026-12-15 15:57Z | `a749625` |
| A-qa | Stage 20.1 pedestrian AI: benches, bus stops, shop fronts, chats, park walks, crossings, crowds at crashes and blasts, rare scuffles, walk round parked cars, lighter updates far away (`check:pedlife`) | 2026-12-15 11:38Z | `4dfcfe7` |
| A-qa | Owner's bugs B12-B15 fixed: passengers aim all round, a passenger stays with their vehicle, every vehicle rests on and tilts with slopes (`check:slopes`), no copy of your own body in first person (`check:cockpit` with BASE) | 2026-12-15 08:25Z | `00ca1bb` |
| A-qa | Cars passing into each other on hills fixed, B11 (`check:carhit`) | 2026-12-15 05:20Z | `de6aff6` |
| A-qa | Walking through a friend's car online fixed (`check:peercar`) | 2026-12-15 00:00Z | `1f51ff2` |
| A-city | Stage 27 R4: the redeveloped city is the default map (`?map=old` keeps the old one) | 2026-12-14 23:38Z | `6cd4fc6` |
