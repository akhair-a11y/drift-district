# Stage 41: Islands and sea heists (12 parts)

Goal (PLAN.md "Sea heists and islands", added by Abdallah Dec 20): the sea grows to about 700 m out on the south and
east sides, six new places, island guards, and eight sea heists built for 2 players doing different jobs at once.
Depends on 28.1 and 28.2 (water, swimming, boats: live, see `docs/handoff/city.md`), 37.1 (mission engine), 37.7-37.8
(crew joining and rules) and 39.1 (guard AI). Layout, models and data parts can start now on a stub; heists wait for
37.1 and 39.1. Stage gate: `check:seaheists`. Keep it light: nothing here may slow the mainland.

## 41.1 The bigger sea (and the frame-rate baseline)
- Depends on: 28.1, 28.2 (live). **Startable now.**
- Files: `src/game/world-plan.js` (`SEA_MARGIN`, a far-sea extent on the south and east only; core file: HEADS-UP),
  `src/game/sea-far.js` (deeper water further out, a far ocean plane, coarse sea floor), small hooks in `water.js`
  and `map-edge.js` (the map edge moves out at sea only; check their claims), `scripts/check-bigsea.mjs`,
  `scripts/sea-perf.mjs`.
- Build: open water to about 700 m south and east, deeper further out; boats, swimming and the Coast Guard work out
  there; the map and minimap show it. Before changing anything, record the mainland frame-time baseline
  (`scripts/sea-perf.mjs` on the same routes as `check:perf`) into `docs/handoff/sea.md`.
- Checks: `check:bigsea` (a boat reaches 650 m out south and east; the land edge is unchanged elsewhere; swimming and
  the Coast Guard work out there); mainland frame time within 5% of the recorded baseline.
- **Built** (A-sea, branch `a/online-41-1`): `SEA_FAR` in `world-plan.js` (700 m south and east; west and north keep
  `SEA_MARGIN`), `PLAY` grown in `01-city-layout.js`, `src/game/sea-far.js` (deeper bed past 150 m out, about 32 m from
  420 m; `SEA_BED` hooks for islands; far floor only under water), `terrain.js` `setOutsideFn`, maps (`drawSeaBack`).
  `map-edge.js` (old map only) and `water.js` needed no change. Baseline and after, island spots in world
  coordinates: `docs/handoff/sea.md`. Gate `check:bigsea`.

## 41.2 Gull Rock and the wreck
- Depends on: 41.1. **Can start on a stub** (models and layout in their own files, placed once 41.1 lands).
- Files: `src/game/isles/gull-rock.js` (~60 m rock ~300 m off Lantern Point: lighthouse with a lamp switch,
  smugglers' dock, a sea cave you can swim into), `src/game/isles/wreck.js` (a sunken cargo ship 15-25 m deep between
  Gull Rock and Coral Key, a strongroom), `src/game/isles/far-lod.js` (shared: far islands as simple shapes until about
  300 m), `scripts/check-isles.mjs`.
- Build: the places only; guards and boats exist only during a heist or when a player lands.
- Checks: `check:isles` (solid where they should be, the cave and the strongroom reachable by swimming, simple far
  shapes beyond 300 m, nothing spawned while nobody is near).

- Built (folded in by A-merge3, a/batch-online-3): `src/game/isles/gull-rock.js`, `wreck.js`, `far-lod.js` (simple shape past 300 m), gate `check:isles`. Spots moved to `docs/handoff/sea.md`'s (Gull Rock (-400, 590), the wreck (-180, 690)).
- **In the world** (A-islands, branch `a/online-41-isles`): `src/game/isles/isle-world.js` places every island: the sea bed raised under it (`SEA_BED` hooks: Gull Rock's rock with a stair from the dock, the cave open water under its walkable roof; the wreck in a scour 23 m down), built lazily within 600 m (no shared random numbers drawn), the far shape past 300 m, hidden past the fog, solid only within 120 m, on the minimap and the full map. Positions unchanged for 41.8 (`isleObj("gull-rock").points` etc.). Gate `check:isleworld`; notes `docs/handoff/isle-world.md`.

## 41.3 Coral Key
- Depends on: 41.1, 34.1 (the villa is a guarded home). **Can start on a stub.**
- Files: `src/game/isles/coral-key.js`, an entry in `src/game/property-data.js` for the island villa (ask its owner),
  `scripts/check-isles.mjs`.
- Build: ~180 m resort island ~450 m south: resort, beach bar, helipad, one guarded villa for sale reachable only by
  boat or helicopter (strong to defend in raids). Resort security only during heists.

- Built (folded in by A-merge3, a/batch-online-3): `src/game/isles/coral-key.js` at (40, 780), gate `check:coralkey`.
- **In the world** (A-islands): walkable sand, terrace and villa rise (beaches you wade out of), its buildings and walls solid near (`isle-world.js`). The villa is a home: `villa-coral` in `property-data.js` (a guarded villa, $750,000, 6/8 slots, $1,000,000 vault), its door the villa's east gate on the island (`FIXED_PLOTS`), reached by boat or helicopter; the server sells it as any villa (`check:property`, `check:homes` now 12 guarded, `check:isleworld`). No boat berth for its garage yet.

## 41.4 Kingfisher Island
- Depends on: 41.1. **Can start on a stub.**
- Files: `src/game/isles/kingfisher.js`, `scripts/check-isles.mjs`.
- Build: ~350 m island ~650 m south-east: the mansion with a vault below, docks, helipad, guard towers with
  searchlights, a generator, a radio mast. The heavy dressing only within about 300 m.

- Built (folded in by A-merge3, a/batch-online-3): `src/game/isles/kingfisher.js` at (780, 740), gate `check:kingfisher`.
- **In the world** (A-islands): the beach, mid terrace and plateau walkable, the vault under the mansion (walls, ceiling), tower platforms and the vault stairs reached by standing at a tower's foot or the stairs a moment (`KF_LADDERS`), solid near, searchlights out in a blackout. `kingfisher.js`: the berths moved out to the beach's edge, the outer breaker out of the mansion's walls. Nothing spawns while idle.

## 41.5 Saltpan Rig and the Anchorage
- Depends on: 41.1. **Can start on a stub.**
- Files: `src/game/isles/saltpan-rig.js` (~80 m offshore platform ~500 m east: crane, cargo deck, server room),
  `src/game/isles/anchorage.js` (open water ~350 m south-east: moorings where a superyacht, a freighter and a casino
  boat appear only while their heist is on), `scripts/check-isles.mjs`.

- Built (folded in by A-merge3, a/batch-online-3): `src/game/isles/saltpan-rig.js` at (830, -60) and `anchorage.js` at (550, 500), gate `check:saltpan`.
- **In the world** (A-islands): the rig (decks, colliders) and the Anchorage's buoys are out at sea, built near; the 41.9/41.10 runs take the same objects from `isle-world.js` (`isleForce` holds them while a run is on).

## 41.6 Island guard AI
- Depends on: 39.1 (house guards), 41.2-41.5.
- Files: `src/game/isles/isle-guards.js` (on the 39.1 guard AI and `mg-npc.js`; ask their owners before editing),
  `scripts/check-isleguards.mjs`.
- Build: patrol routes on open ground, towers with searchlight cones, a detection meter (dim light and crouching slow
  it), radios (a guard who sees a body or a cut fence calls it in), an alarm that brings patrol boats and, on
  Kingfisher Island, a helicopter; killing the radio-desk guard or cutting the radio mast delays the alarm.
- Checks: detection slower in the dark and crouched; a body seen raises the alarm; cutting the mast delays it.

- Built (folded in by A-merge3, a/batch-online-3): `src/game/isles/isle-guards.js` (pure), gate `check:isleguards`. Guards are created only by a heist or a landing; not wired yet.
- **Built live** (A-isleguards, branch `a/online-41-6`): `src/game/isles/guard-live.js` puts the model on mg-npc gunmen.
  Kingfisher in free roam: 10 guards out only within ~285 m of the island (gone past ~345 m): patrols on open ground,
  three tower guards with sweeping searchlights (the fourth light unmanned), the radio desk; the meter (night, crouched,
  swimming and distance slow it; up close and a searchlight speed it); spotted: a 5 s warning (leave and they let you
  go), then they fire and radio it in; a wounded guard or a body found calls at once; the radio mast's cable (3 s at its
  foot) and the desk guard delay the alarm (5 s -> 11 s -> 15 s); the alarm: every guard fights, two of the compound's
  boats and the island's helicopter (no police stars). The sea jobs' ships and the Kingfisher job are watched before
  the alarm (seen: the alarm early, with its guards, stars and on Kingfisher the boats and a helicopter; the job goes
  on); the uniform / invitation keep the deck guards off role A; Kingfisher's guards show on the map after the rotation.
  Coral Key's landing is a call point for owned boats (the villa's dock). Pure additions: `proximityMult`,
  `stepDetectionAll`, manned towers, `seeBodies`, `killGuard`, `callIn`, `forceAlarm`, `placeGuard`, `calmDown`. Gate
  `check:isleguards` (pure + `scripts/isle-guards-live.mjs`). Notes `docs/handoff/isle-guards.md`. Not shared online in
  free roam (each game its own guards); no fence to cut; no gunshot hearing.

## 41.7 Sea heist chain and two-person actions
- Depends on: 37.1, 37.7, 37.8. **Can start on a stub** (the engine against a fake mission token).
- Files: `src/game/missions/sea-chain.js` (scout tagging with binoculars: +10% and reveals in the finale; 1-2 preps as
  short missions; finale approach stealth swim / boat assault / helicopter drop and escape boat / helicopter /
  sub-dock; random main prize and extra loot; 2-hour cooldown per player), `src/game/missions/two-person.js`
  (actions only two players can do: two keycards within 1 s, hack while the other defends, drive while the other
  shoots; with 3-4 players the extras take support jobs; after a disconnect one player can do both halves, slower),
  `scripts/check-seachain.mjs`.
- Checks: every two-person action needs two players or the slower disconnect fallback; scouting adds 10%; the
  cooldown holds; payouts go through the 37.1 server checks and the crew split.

- Built (folded in by A-merge3, a/batch-online-3): `src/game/missions/sea-chain.js` and `two-person.js` (pure, against a mock mission token), gate `check:seachain`. Not wired (waits for 37.1).

## 41.8 Gull Rock Cache and Deep Ledger (the first two)
- Depends on: 41.2, 41.6, 41.7.
- Files: `src/game/missions/data/sea-1.js`, `scripts/check-seaheists.mjs`.
- Build: **Gull Rock Cache** ($20,000-$35,000): one swims into the cave and carries crates out; the other holds the
  boat at the cave mouth, snipes the guard at the lamp switch and fights off the smugglers' boat. **Deep Ledger**
  ($30,000-$50,000): the diver cuts the strongroom open while oxygen runs down; the partner sends down air tanks on a
  line, fights the rival salvage crew whose divers come down, and winches up heavy loot.
- **Built** (`G-41-8`, live `a42ed88`): `src/game/missions/data/sea-1.js` (`GULL_ROCK_CACHE`, `DEEP_LEDGER`,
  `SEA_HEISTS_1`, `SEA_HEIST_DEFAULTS`, `validateSeaHeistDef`, `seaHeistById`, `toSeaChainConfig`), pure JS aligned
  with live `41.2` (`GULL_ROCK_SPEC`, `WRECK_SPEC`), `41.6` (`createIsleGuardSystem`), `41.7` (`sea-chain.js`,
  `two-person.js`), `37.8` (`crew-rules.js`), and `contacts.js` (`smuggler`). Gate `check:seaheists`; notes
  `docs/handoff/sea-heists.md`. Registry wiring (`catalogue.js`, `worker/missions.js`) deferred to `41.12` while
  `A-robbery`/`A-missions` hold those files.
- **Live** (A-seagate, branch `a/sea-gate`): both are real jobs on the board, under Iko Brandt (smuggler), Rep 3,
  crew 2-4 (crew only for pay; guests for fun), through `data/sea-jobs.js` (so `catalogue.js` and `worker/missions.js`
  register and pay them with no change of their own) and `missions/sea-jobs.js` (`cacheScript`, `diveScript`). Gull
  Rock Cache: $20,000 + loot to $31,500, x1.1 scouted (to $34,650); Deep Ledger: $30,000 + loot to $45,000 (to $49,500).
  Roles Cave swimmer / Boat overwatch and Strongroom diver / Surface tender (sea-1.js's primary roles; the 3rd and 4th
  back them up). Gull Rock: the lamp lookout, dock sentry and bluff patrol watch (41.6, the lighthouse beam manned by the
  lookout), the swimmer hauls three crates out of the cave into the boat held at the mouth (alone: your own boat moored
  there, the pickups at 0.55), the smugglers' skiff comes round at the first crate. Deep Ledger: the rival salvage boat's
  lookouts, the cut (14 s) runs only while the tender's on the buoy's line, fresh air tanks come down it, a third of the
  way in the rival divers come down and their boat comes over, the tender winches the cage up while the diver hooks it.
  The places are Gull Rock and the wreck in the world (`isleForce` while a run is on). Gate `check:seaheists` (G's pure
  part, then the live jobs). Notes `docs/handoff/sea-heists.md`.

## 41.9 The Anchorage Job, Iron Tide and The Lucky Current
- C-anchorage uses `check:anchorage` for this slice so 41.8 can keep its own test file. Include it in the 41.12 gate. The scripts are hidden until the mission server and scene are connected. See `docs/handoff/anchorage.md`.
- Depends on: 41.5, 41.6, 41.7.
- Files: `src/game/missions/data/sea-2.js`, `scripts/check-seaheists.mjs`.
- Build: **The Anchorage Job** ($50,000-$80,000): waiter disguise (prep) to the safe while the partner climbs the
  anchor chain, cuts cameras and power and opens the safe-room door from the engine room at the same moment; escape
  by jet ski or tender. **Iron Tide** ($60,000-$90,000): one reads the manifest at the bridge and calls the container
  code; the other searches the deck rows and runs the crane onto a barge while guards close from both ends.
  **The Lucky Current** ($70,000-$110,000): one plays inside the floating casino and gets the manager's keycard; the
  other boards from below; two keycards at once open the cash cage; fight out to a boat.
- **Built** (A-seajobs on C-anchorage's scripts, branch `a/takeover-41-9`): the three are real jobs on the board
  (`anchorage-job` smuggler Rep 4, `iron-tide` broker Rep 4, `lucky-current` broker Rep 5; crew only 2-4; the ranges
  above with the +10% scouting inside them), data `src/game/missions/data/sea-jobs.js`, runs
  `src/game/missions/sea-jobs.js` (the ship built only while its run is on: decks, hull colliders; per-role tracker
  steps; guards on deck at the alarm; alone: both roles, the slower fallback). Gate `check:anchorage` (Codex's pure
  part + the live jobs, `scripts/sea-jobs-harness.mjs`). Notes `docs/handoff/anchorage.md`.

## 41.10 Saltpan Rig heist and the Westwater Cut barge
- C-anchorage uses `check:offshore` alongside `check:anchorage` so 41.8 retains its own file. Both feed the eventual 41.12 suite. Simulations only until server, guard and vessel wiring.
- Depends on: 41.5, 41.6, 41.7.
- Files: `src/game/missions/data/sea-3.js`, `scripts/check-seaheists.mjs`.
- Build: **Saltpan Rig** ($60,000-$100,000): land by helicopter; one runs the server download (hold-out timer), the
  other defends stairs and helipad from guard waves by boat; one flies out while the other mans the door gun.
  **Westwater Cut barge** ($35,000-$60,000): one drops from a bridge onto the cash barge in the city channel; the
  other follows in a speedboat, picks up the bags thrown overboard and blocks police boats.
- **Built** (A-seajobs on C-anchorage's scripts): `saltpan-rig` (smuggler Rep 4: the hacker flies in and runs the
  45 s download while the defender, by boat, holds the rig against three guard waves; helicopters now reach the far
  sea) and `westwater-cut` (smuggler Rep 3: the barge on `bargePosition`, a moving deck that carries you, three bags
  over the side, the police, the drop point; no scouting, so its max is $60,000). Gate `check:offshore`. Notes
  `docs/handoff/anchorage.md`.

## 41.11 Kingfisher Island (the big one)
- C-anchorage uses `check:kingfisherjob` for this job to avoid overlap with 41.8. Include it in 41.12. No live activation until the mission engine and real actors are connected.
- Depends on: 41.4, 41.6, 41.7.
- Files: `src/game/missions/data/sea-kingfisher.js`, `scripts/check-seaheists.mjs`.
- Build: $120,000-$200,000 with 3 preps (steal a quiet sub-style boat, get the guard rotation from the radio mast,
  plant a charge on the generator). Night finale: one blacks out the compound and goes up a tower as a sniper while
  the other crosses to the vault; they swap at the vault door (one at the panel inside, one at the breaker outside);
  escape by sea or by stealing the island's helicopter.
- **Built** (A-islands on Codex's script, branch `a/online-41-isles`): `kingfisher-island` is a real job (smuggler Rep
  5, crew only 2-4, $120,000-$181,500 x1.1 scouted: to $199,650) on the island in the world: steal the quiet launch,
  copy the rotation at the radio mast and plant the charge (in-run preps), the blackout, the runner's crossing only
  while the sniper covers from a tower, the breaker outside and the vault panel inside within 1 s, the vault, out by boat
  or the island's helicopter. Night only: the start circle opens 8 PM - 5:30 AM on the game's clock; the server can't
  check that clock, so night is a game gate, not a pay flag. Gate `check:kingfisherjob` (Codex's pure part + the live
  job). Notes `docs/handoff/isle-world.md`.

## 41.12 Stage gate and frame-rate check
- Depends on: 41.8-41.11.
- Files: `scripts/check-seaheists.mjs`, `scripts/sea-perf.mjs`, `docs/handoff/sea.md`.
- Checks: `check:seaheists` (two players finish each sea heist stealthy and loud; every two-person action needs two
  players or the slower fallback; payouts in range and split by the crew rules); mainland frame time against the 41.1
  baseline, before and after, written in `docs/handoff/sea.md`.
- **Built** (A-seagate, branch `a/sea-gate`): `check:seaheists` (in `check:all`) runs G's 41.8 pure checks, the 41.8
  live jobs, then the gate over all eight (`scripts/sea-jobs-harness.mjs` `runSeaJobsCheck(..., { gate })`): a crew of
  two (the leader role A, a peer role B, each their own role's steps from the job's script) finishes each one stealthy
  (every lookout down at once: no early alarm) and loud (spotted: the alarm early, the job goes on; the rig and the cut
  have no lookouts: loud by design); the first paired press needs both players (one side alone does nothing; together,
  no fallback) and the first covered hold waits while the partner's away (full pace with them); the partner
  disconnecting at the first two-person part leaves the leader doing both halves on the slower fallback (the cut: the
  barge slows to 0.55); crews of 3 (the leader's 50/30/20 split) and 4 (even) at the full scouted take: base inside the
  PLAN's range, +25% per extra member, shares by the crew rules, paid once (the replay refused), and a share under 15%
  refused. `scripts/sea-perf.mjs` (CPU time per frame; `--islands off` the baseline, `--pairs`, `--busy`): numbers in
  `docs/handoff/sea.md`.
