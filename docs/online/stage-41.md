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

- Built (folded in by A-merge3, a/batch-online-3): `src/game/isles/gull-rock.js`, `wreck.js`, `far-lod.js` (simple shape past 300 m), gate `check:isles`. Spots moved to `docs/handoff/sea.md`'s (Gull Rock (-400, 590), the wreck (-180, 690)). Not in the world yet: no game import, no `SEA_BED` shelf; build lazily when a player comes near (seeded checks, sea.md).

## 41.3 Coral Key
- Depends on: 41.1, 34.1 (the villa is a guarded home). **Can start on a stub.**
- Files: `src/game/isles/coral-key.js`, an entry in `src/game/property-data.js` for the island villa (ask its owner),
  `scripts/check-isles.mjs`.
- Build: ~180 m resort island ~450 m south: resort, beach bar, helipad, one guarded villa for sale reachable only by
  boat or helicopter (strong to defend in raids). Resort security only during heists.

- Built (folded in by A-merge3, a/batch-online-3): `src/game/isles/coral-key.js` at (40, 780), gate `check:coralkey`. Not in the world yet; its villa entry is not added to `property-data.js` (that would change the live homes list).

## 41.4 Kingfisher Island
- Depends on: 41.1. **Can start on a stub.**
- Files: `src/game/isles/kingfisher.js`, `scripts/check-isles.mjs`.
- Build: ~350 m island ~650 m south-east: the mansion with a vault below, docks, helipad, guard towers with
  searchlights, a generator, a radio mast. The heavy dressing only within about 300 m.

- Built (folded in by A-merge3, a/batch-online-3): `src/game/isles/kingfisher.js` at (780, 740), gate `check:kingfisher`. Not in the world yet; nothing spawns while idle.

## 41.5 Saltpan Rig and the Anchorage
- Depends on: 41.1. **Can start on a stub.**
- Files: `src/game/isles/saltpan-rig.js` (~80 m offshore platform ~500 m east: crane, cargo deck, server room),
  `src/game/isles/anchorage.js` (open water ~350 m south-east: moorings where a superyacht, a freighter and a casino
  boat appear only while their heist is on), `scripts/check-isles.mjs`.

- Built (folded in by A-merge3, a/batch-online-3): `src/game/isles/saltpan-rig.js` at (830, -60) and `anchorage.js` at (550, 500), gate `check:saltpan`. Not in the world yet.

## 41.6 Island guard AI
- Depends on: 39.1 (house guards), 41.2-41.5.
- Files: `src/game/isles/isle-guards.js` (on the 39.1 guard AI and `mg-npc.js`; ask their owners before editing),
  `scripts/check-isleguards.mjs`.
- Build: patrol routes on open ground, towers with searchlight cones, a detection meter (dim light and crouching slow
  it), radios (a guard who sees a body or a cut fence calls it in), an alarm that brings patrol boats and, on
  Kingfisher Island, a helicopter; killing the radio-desk guard or cutting the radio mast delays the alarm.
- Checks: detection slower in the dark and crouched; a body seen raises the alarm; cutting the mast delays it.

- Built (folded in by A-merge3, a/batch-online-3): `src/game/isles/isle-guards.js` (pure), gate `check:isleguards`. Guards are created only by a heist or a landing; not wired yet.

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
- **Not live yet** (A-seajobs): Codex's script (`data/sea-kingfisher.js`, `check:kingfisherjob`) is in, but the island
  itself isn't placed in the world (sea bed, walkable ground, lazy colliders and LOD: runtime island placement, 41.12)
  and the night-only start needs a decision; the job follows the 41.9-41.10 pattern once it is. See
  `docs/handoff/anchorage.md`.

## 41.12 Stage gate and frame-rate check
- Depends on: 41.8-41.11.
- Files: `scripts/check-seaheists.mjs`, `scripts/sea-perf.mjs`, `docs/handoff/sea.md`.
- Checks: `check:seaheists` (two players finish each sea heist stealthy and loud; every two-person action needs two
  players or the slower fallback; payouts in range and split by the crew rules); mainland frame time against the 41.1
  baseline, before and after, written in `docs/handoff/sea.md`.
