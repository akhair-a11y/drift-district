# Sea heists 41.9-41.11: the Anchorage ships, the Saltpan Rig, the Westwater Cut barge (and Kingfisher)

Two layers, both on `a/takeover-41-9` (A-seajobs, taking over C-anchorage):

- **Codex (C-anchorage, `c/online-41-9` up to c833a98)**: the staged scripts, pure and isolated: `data/sea-2.js`
  (`SHIP_JOBS`, `prepareShip`, `shipFinale`: roles, per-player views, the manifest code, the paired presses, the
  disconnect fallback), `data/sea-3.js` (`OFFSHORE`, `offshorePrep`, `bargePosition` on the cut's centreline,
  `offshoreFinale`), `data/sea-kingfisher.js` (`kingfisherPrep`, `islandPrepStep`, `islandFinale`), and their gates
  `check:anchorage`, `check:offshore`, `check:kingfisherjob`. Still there and still checked, unchanged (the live game
  uses `bargePosition` directly; the rest is the reference the runs follow).
- **Claude A (A-seajobs)**: 41.9 and 41.10 as real jobs in the game: `data/sea-jobs.js` (the five jobs, pure, shared
  with the server), `missions/sea-jobs.js` (the runs), the live half of `check:anchorage` / `check:offshore`
  (`scripts/sea-jobs-harness.mjs`). 41.11 Kingfisher is not live yet (see the end).

## What players see (41.9, 41.10)

Five crew heists on the job board, under **Iko Brandt (smuggler)** and **Elliot Crane (broker)**, group Heists, crew
2-4 for pay (crew only: a signed-in player alone plays for no pay, the 37.5 bridge's rule; guests play every one for
fun, alone or with friends, no pay, no API call). Each has a start circle and its own objective-tracker steps per role.

| Job (id) | Contact, Rep | Pay (server, before the crew bonus) | Roles | Start |
| --- | --- | --- | --- | --- |
| The Anchorage Job (`anchorage-job`) | smuggler, 4 | $50,000-$72,500; x1.1 scouted: up to $79,750 | Waiter / Climber | the south quay by Coral Point |
| Iron Tide (`iron-tide`) | broker, 4 | $60,000-$81,500; scouted up to $89,650 | Spotter / Crane operator | the same quay, further on |
| The Lucky Current (`lucky-current`) | broker, 5 | $70,000-$99,500; scouted up to $109,450 | Player / Diver | the same quay, further on |
| Saltpan Rig (`saltpan-rig`) | smuggler, 4 | $60,000-$90,500; scouted up to $99,550 | Hacker (helicopter) / Defender (boat) | by the docks heliport; the defender's boat at the marina |
| Westwater Cut (`westwater-cut`) | smuggler, 3 | $35,000-$60,000 (no scouting) | Jumper / Boat | the east end of the cut |

Then +25% per extra crew member and the crew split (crew-rules.js), all on the server. The run's loot = its main prize
(rolled from the run's own seed in whole $500s) + the optional extra ($2,000: the antique compass, the dispatch bag, the
high-limit chips, the drive in the crane cab, the strongbox). The fee and max are set so the scouted total stays inside
the PLAN's range. Cooldown 60 min (the job format's cap; the PLAN says 2 hours). Min 180 s, max 30 min.

- **The Anchorage Job**: scout the yacht from a boat 45-200 m off for 4 s (optional, +10%); the waiter collects the
  uniform at the caterer's spot on the quay and boards at the stern; the climber climbs the anchor chain, loops the
  cameras (4 s) and cuts the power (4 s) in the engine room; the safe room opens only with the handle and the relay
  at the same moment (two-person.js keycards, 1 s); the alarm brings guards out on deck (and 2 stars: the coast
  guard); empty the safe (5 s), grab the compass, everyone 250 m clear.
- **Iron Tide**: the spotter brings the work barge (a Harbor Queen, their own ride) alongside the freighter; both board
  (port or starboard); the spotter reads the manifest at the bridge door (3 s: the row, A/B/C, from the seed; guards at
  both ends) and the crane operator finds that row (3 s); the operator runs the crane (10 s) only while the spotter
  covers within 22 m; sail 250 m clear.
- **The Lucky Current**: the player picks up the invitation at the pier kiosk, boards by the gangway and plays the
  manager's table (6 s); the diver boards from below (swimming only, at the bow) and takes the crew card (3 s); both
  keycards at once at the cash cage's doors; empty the cage (6 s); fight off, 250 m clear.
- **Saltpan Rig**: the hacker flies the job helicopter out (helicopters now reach the far sea: the
  `34-vehicle-physics.js` bound grew to the play area south and east), lands on the helipad and takes the ladder down;
  the defender brings a boat to the rig's boat landing; the download (45 s) runs only while the defender is on the rig,
  three guard waves come up from the landing; the drive in the crane cab; the hacker back in the helicopter and
  everyone 250 m clear.
- **Westwater Cut**: the cash barge sails down the cut at 2.5 m/s 8 s after the start (about two minutes to the sea);
  the jumper gets onto the first bridge and drops onto it (the barge carries whoever stands on it); throws the three
  bags over the side (1.5 s each; the barge crew calls the police: 2 stars); the boat fishes them out (within 4 m);
  the strongbox by the wheelhouse; lose the police; meet at the drop point west of the cut's mouth. The barge reaching
  the sea with bags still aboard: lost.

Alone (a guest, or the partner gone): one player does role A's steps, then B's; paired presses use two-person.js's
fallback (15 s apart instead of 1 s), paired holds run at 0.55 pace. Members 3-4 back the crew up (fight; their steps
say so). Climbing aboard: swim to a climb point (or stop a boat at it) and you go up onto the deck; the rig has ladders
(stand at an end for a moment) between the boat landing, the cargo deck and the helipad.

## How it works (`missions/sea-jobs.js`)

- Every member's game builds the place while the run is on, the same on every game: the ship
  (`createAnchorageManager(...).setHeistActive(kind, true)`), the rig (`buildSaltpanRig`), the barge (its own mesh on
  `bargePosition`). Walkable: shaped decks (`addShapedDeck`, on only while the run is on); solid: colliders (`.off`
  while idle): the ship's hull as boxes along its length (boats and swimmers stop at it), the rig's walls, legs,
  containers and crane. The barge moves on each game from the run's own clock (no netcode). Nothing is built at load.
- Each member gets their own ride by the start (`rideSpot`: a boat; the rig's role A a helicopter), seated, dropped
  at the end.
- The leader's game runs the job (`hostStep`): reads where each member is (`playerTargets`), moves `S` on (hostNet),
  spawns the guards (mg-npc squads with `nav` and a `rivalStep`: posts on the deck, turn and shoot, kept on the deck;
  friends see the host's copies). Every game works out its own steps from `S` (`myBlocks` / `myIndex`), so a crew's
  checklists match, each with its own role's list (the tracker's subtitle names the role).
- Scripts (`shipScript`, `rigScript`, `cutScript`): blocks of steps (`par` blocks: A's and B's lists side by side).
  Types: scout, go, hold, board, pair (two-person.js keycards), duo (a hold that needs the partner covering), escape,
  custom.
- Pay: `missionLoot` = `seaLoot(J, S.main, S.extra)`, `missionFlags` = `["scouted"]` when scouted; the server checks
  the time, the loot cap and step, and pays once (no server code changed: the data's `bonuses.scouted`). As with the
  other board jobs, the loot within the cap is the leader's game's measure.

## Checks

- `check:anchorage`: Codex's pure scripts, then the three ships live (`runSeaJobsCheck`); `check:offshore`: the same
  for the rig and the barge. Live: data, server (crew only, Rep, pay, split, once, refusals), the board, the places
  (start circles clear, four rides, nothing out while idle), a guest playing each one alone start to finish (every
  step on the tracker with a target, guards out and shooting, the extra, zero API calls), a crew of two (the leader's
  game with a peer partner) for the Anchorage Job (the climber's steps while the waiter's ashore, the handle alone does
  nothing, both together by two players: no fallback) and the Saltpan Rig (the download waits while the defender's off
  the rig, full pace with them on it), signed in with a crew taken on the board (the bridge pays exactly what the
  server works out, once), and a run left mid-way (no pay, no cooldown). Each takes about 2.5 minutes.
- Entry frame time: unchanged (nothing at load). `check:entry` measured alone on the same machine: this branch's own
  car 25.6 ms (one run 45.8 ms), main 42.7 ms: the 45 ms line is noisy on main too (Codex saw 35-46 ms).

## Since then (A-islands, `a/online-41-isles`)

- The Anchorage's buoys and the Saltpan Rig are in the world now (`isles/isle-world.js`): `site.anch` is the world's
  manager and `rigOn` holds the world's rig with `isleForce`; the ships still appear only while their run is on.
- **41.11 Kingfisher Island is live** as `kingfisher-island` (night only; see `docs/handoff/isle-world.md`). The notes
  below are kept as they were.

## Not done yet / next (as of the takeover)

- **41.11 Kingfisher Island is not live.** The island isn't placed in the world yet: its land needs the sea bed raised
  (`sea-far.js` `SEA_BED` hooks), its ground walkable and its colliders and LOD loaded lazily near it, which is
  41.12 / runtime island placement work; and the PLAN's night-only finale and three preps need a decision on the start
  (the world clock). Codex's `data/sea-kingfisher.js` and `check:kingfisherjob` stay as the script to build on: once
  the island exists, a `kingfisher-island` entry in `data/sea-jobs.js` (PLAN $120,000-$200,000; the catalogue's cap
  is $250,000) and an `islandScript` in `sea-jobs.js` (preps as an in-run first part, the blackout at the generator,
  tower overwatch, the paired vault switches, boat or helicopter escape) follow the same pattern.
- Preps are in-run first steps (the uniform, the barge, the invitation), not separate prep jobs (38.7's `requires`
  would work for them: data plus one small activity each).
- The 2-hour sea cooldown is capped at the format's 60 minutes.
- (41.6, `a/online-41-6`) The ships are watched before the alarm now: deck patrols (`SHIPS[kind].posts`, guard-live.js
  `createWatch` in `watchStep`): seen long enough, the radio call, the alarm early (`S.early`; its guards and stars), the
  job goes on. The uniform / invitation (`disguise: true` steps, `S.disg`) keep them off role A. The rig and the cut have
  no watch (loud by design). See `docs/handoff/isle-guards.md`.
- A friend out at sea uses their own ride; nobody gets into the leader's escape boat automatically.

## Codex's original notes (c833a98)

```
# Stage 41.9 ship jobs

C-anchorage on c/online-41-9. Run check:anchorage, check:seachain, check:saltpan.
These are staged definitions and headless gameplay logic, outside the live registry.

- Use prepareShip with trusted roster, time, random source, token and cooldowns.
  Apply tagIntel, completePrep and choosePlan in sea-chain.js. Start shipFinale
  with the snapshot returned by the anchorage manager's setHeistActive.
- View is per player. Do not send the entire run or manifest to the crew.
  Interact uses validated positions and time. The manifest row index is the
  first letter of its code (A, B or C). The yacht relay and casino cards allow
  one second between presses. The barge requires a bridge defender and crane operator.
- For disconnects call departed after the crew reconnect grace period. Support
  takes over first, with slower solo operation if only one person remains.
- Before activation connect authoritative mission state, registered prep events,
  guard waves and alarms, moving casino coordinates, real escape craft checks and
  one-time server settlement. Result is a preview, never use it from a client.
  Ranges apply to the base prize. Optional loot adds 2000 before scouting.
  No economy, spawn or frame-loop changes on this branch.

## 41.10

Run check:offshore. Saltpan uses the built rig points. Westwater follows
CHANNELS.cut at 2.5 m/s. Both consume server-observed crew snapshots. The
host must verify who boarded, defended, blocked patrols or landed a craft.
Both use the scene-specific entry and escape types from the stage file.
Connect these to real vehicle/guard events, role handovers, crew settlement,
and the 41.12 performance pass before activating. No live route is registered.

## 41.11

Kingfisher has all three prep transitions, night-only blackout, tower overwatch,
paired vault switches and two crew exits. See check:kingfisherjob. Timed inputs
come from host observations. The heist scripts in 41.9-11 are unregistered.
All three isolated scenario checks passed locally. Entry exceeded 45 ms in
the smoke suite and passed separately (35.3 ms worst). Check latest CI, sync
main, then integrate behind the mission gate. 41.12 still needs 41.8 and live
actor, server, vessel and mission integration for meaningful frame measurements.
```
