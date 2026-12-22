# The islands in the world (online plan 41.2-41.5 placed, 41.3's villa, 41.11 live; lane A-islands)

Owner's words (PLAN.md "Sea heists and islands"): "far islands are drawn as simple shapes until you are within about
300 m; guards and boats on them only exist during a heist or when a player lands; no new traffic at sea".

Branch `a/online-41-isles`. Gate `npm run check:isleworld` (in `check:all` after `check:bigsea`); the Kingfisher job's
gate is `check:kingfisherjob` (Codex's pure part, then the live job through `scripts/sea-jobs-harness.mjs`).

## What players see

- Out at sea, south and east of the city: **Gull Rock** with its lighthouse (-400, 590), **Coral Key** (40, 780),
  **Kingfisher Island** (780, 740), the **Saltpan Rig** (830, -60) and the **Anchorage**'s three buoys (550, 500); the
  **wreck** lies 23 m down at (-180, 690). From the beach the near islands show as simple shapes in the haze; within
  300 m of an island's centre the detailed place shows.
- You can land on them: swim in and wade out up Coral Key's or Kingfisher's beach, step off a boat at a dock (climb onto
  Gull Rock's dock from the water with SPACE), walk anywhere on the ground, walk back into the sea and swim. Buildings,
  walls, towers, the lighthouse and the rig are solid; a boat run at a beach grounds on the shore.
- Gull Rock: a stair from the dock up the east rock; the cave is open water under its rock roof (you can walk on the roof).
- Kingfisher Island: stand at a guard tower's foot for a moment and you go up onto its platform (its corner takes you
  down); stand at the vault stairs on the mansion's east side and you go down into the vault under the mansion (8 m
  down, walls round it, the ceiling keeps the camera in), and back up the same way.
- The minimap and the full map draw every place (sand, terraces, rock, the rig's deck, the wreck, the buoys); the full
  map names them.
- **Coral Key villa** (`villa-coral`, $750,000, a guarded villa: 6 garage slots, 8 locker slots, $1,000,000 vault, 6
  guards): buyable like the other villas; its door is the villa's east gate on the island (17.6, 792), reached only by
  boat or helicopter. (Its garage cars come out on the island's sand in front of the gate: no boat berth yet.)
- **Kingfisher Island** (41.11) is a real job: see "The Kingfisher job" below.

## How it works (`src/game/isles/isle-world.js`)

| Part | What |
|---|---|
| Ground | `gullGround`, `wreckGround`, `coralGround`, `kingGround`: pure functions on `sea-far.js` `SEA_BED` (registered at load; the first step registers them again if a module cycle ever ran this file first). `terrainAt` there is the island, so `landHeightAt`, `waterAt`, swimming, boats, the far floor and the map all see it. Heights match the meshes: Gull Rock's box tops (the cave under none of them), Coral Key's mound 1.6 m / terrace 2.1 m / villa rise 3.0 m over the sea, Kingfisher's beach 0, mid terrace 5.5, plateau 11 (world y), the vault floor 3.0 under the mansion. Each beach shelves into wading water; past it the bed blends back to the far bed (`ISLE_REACH`: 112 / 152 / 252 m). |
| Lazy build | `stepIsles(dt)` (35-step.js, after the camera): a place is built when the camera (or you) comes within `ISLE.BUILD` (600 m) of its edge, one a frame, and disposed past 750 m. The module's own near/far switch (300 m from the centre: `far-lod.js` / `updateLod`) picks the detailed place or the simple far shape; past the fog (`scene.fog.far` + 40 m) the whole place is hidden; the wreck shows only within 330 m. |
| No seed shift | `isolated(fn)` builds with `Math.random` swapped for a local generator (three.js takes every new mesh's id from `Math.random`, which the seeded checks share: sea.md "a trap for the islands"). Checked: building Kingfisher draws nothing from the shared stream. |
| Merged | `mergeStatic` merges each place's static opaque meshes by material (Kingfisher's near place 215 meshes -> 54 draw calls; searchlights and transparent ones stay separate). |
| Solid near | Colliders and decks are made the first time a place is built (positions never change) and are on only within `ISLE.SOLID` (120 m) of its edge, or while a job holds it (`isleForce`). Colliders carry `isle: id` (the rig's also `seaJob: "rig"`, as 41.10's run had them). Decks: Gull Rock's cave roof (9 m, 4.8 m thick), the four tower platforms, Kingfisher's vault ceiling, the rig's slabs. Kingfisher's own tower colliders are replaced by the legs (solid to the platform) plus the platform deck; the vault gets four walls and the bulkhead. A rebuilt map's dropped colliders and decks are put back (`keepIn`). |
| Ladders | `KF_LADDERS` (four towers: foot -> platform corner; the vault: (22.5, 11, -20) local -> (9, 3, -3)); stand at an end `ISLE.LADDER_SEC` (0.9 s); the end you arrive at waits until you step off it. `LADDER.hint` is the line the Kingfisher job shows. |
| Maps | `drawIslesMap(g, X, Y)` from `32-maps.js` `drawSeaBack` (both maps), `drawIslesLabels` on the full map. Canvas shapes only. |
| For jobs | `isleForce(id, on)` (a counter: built, shown, solid wherever you are while > 0), `isleObj(id)`, `isleAnchorage()`, `isleSet(id, { blackout })` (Kingfisher's searchlights), `kingPt(name)` (Kingfisher's spots in world coordinates). |

The Anchorage's manager and the Saltpan Rig are the world's now: `missions/sea-jobs.js` takes them from here
(`site.anch` is `isleObj("anchorage")`; `rigOn` holds the rig with `isleForce`), so the buoys and the rig are out at sea
all the time and the 41.9/41.10 runs use the same objects.

Kingfisher changes in `kingfisher.js` (positions only): the three dock berths moved out to the beach's edge (r 169) so
they reach over the water (centres still inside the 175 m radius, as `check:kingfisher` wants), their decks at -0.55
(flush with the sand); the outer breaker moved out of the mansion's walls to (25.5, 11, -17) local.

## The Kingfisher job (41.11, `kingfisher-island`)

Iko Brandt (smuggler), Rep 5, crew 2-4 (crew only for pay; guests for fun, no API call). Pay (server): $120,000 fee +
the run's loot up to $181,500, x1.1 scouted (to $199,650: the PLAN's $120,000-$200,000), then +25% per extra member and
the crew split. Extra: the gold-leaf ledger (+$2,000, in the vault once the alarm's up). Roles Sniper (A) / Runner (B).

**Night only:** the start circle (on the quay by Coral Point, about (325, 134)) opens only from 8 PM to 5:30 AM on the
game's clock (`03-time-weather.js` `tod`; online it follows the shared world clock, so a crew agrees). `canStart`
says "KINGFISHER ISLAND OPENS AT NIGHT (8 PM - 5:30 AM)" in the day. Decision: the server can't check the game clock (it
is the browser's), so night is a gate in the game only and no pay flag: a `night` bonus (37.3's capped flag) would just be
money for a claim nobody can check. A run that starts at night carries on past dawn.

Steps (each role its own list; alone you do both, the paired press within 15 s, the covered crossing at 0.55 pace):
1. Scout the compound from the water, 200-420 m from the centre, 4 s (optional, +10%).
2. A: steal the quiet launch (a dark Bayrunner moored along the quay from the start).
3. A: bring it in at the quiet berth (west), plant the charge on the generator (4 s) | B: copy the guard rotation at the
   radio mast's shack (4 s).
4. A: black out the compound at the generator (3 s): the searchlights go out on every game.
5. A: up the south-west tower | B: onto the mansion plateau.
6. B crosses to the vault stairs (3 s) only while A is on the tower (the duo step: paused when A isn't).
7. A: down to the breaker by the mansion | B: down the vault stairs.
8. The breaker (A, outside) and the vault panel (B, inside) within 1 s (two-person.js keycards): the alarm, guards on
   the plateau, 2 stars.
9. Empty the vault (6 s, anyone). 10. Everyone 430 m from the centre: by boat, or in the island's helicopter, which waits
   on the east helipad from the start (each member's game its own copy).

## Gull Rock and the wreck for 41.8 (G's Gull Rock Cache and Deep Ledger)

Positions unchanged (GULL_ROCK_SPEC / WRECK_SPEC default centres). In the world they're built with `seaY = SEA_Y`
(-2.2), so the built object's world points are right: `isleObj("gull-rock").points` (lampSwitch, caveMouth,
caveCenter, dock, mooringPoint), `.crateSpots`; `isleObj("wreck").points` (strongroomDoor, airTankDrop,
surfaceBuoy, winchPoint), `.lootSpots`. A heist holds a place with `isleForce("gull-rock", true)` (and `false` at the
end), as `missions/sea-jobs.js` does for Kingfisher. The cave is swimmable (5-6 m deep, the roof 4.2 m over the sea);
the strongroom is open to divers (its ceiling and the door's lintel are left out of the colliders, so a diver isn't
pushed out of the room). Note the spec's local `y` values are relative to the sea; add `SEA_Y` for world heights.

## Frame cost

- `stepIsles`: 3.6 µs a frame with every place built (check:isleworld); a far-sea terrain query with the hooks ~170 ns.
- Draw calls: near places 11 (Gull Rock), 8 (wreck), 17 (Coral Key), 54 (Kingfisher), 10 (rig), 9 (Anchorage); far
  shapes 18 in all. Nothing is drawn in the middle of the city.
- `scripts/sea-perf.mjs --json`, interleaved on the same machine (batch-15 base, branch, base, branch): total median
  9.43 / 8.60 / 9.29 / 7.16 ms, p95 15.4 / 16.9 / 13.6 / 12.3 ms; draw calls 677 -> 678 (beach front +2, sea view +3:
  the far shapes in the haze). Within the machine's noise; check:perf, check:entry (alone) pass.

## Checks

- `check:isleworld`: nothing at load, no shared random numbers drawn; the ground where the meshes are; dry islands,
  water round them, the cave and the wreck; wading beaches; lazy build, LOD, fog, removal; solid near only; swim in, walk
  up Coral Key's beach, swim back; a wall stops you; a boat grounds; Kingfisher's tower and vault ladders, the vault's
  walls and ceiling; Gull Rock's stair, cave roof, lighthouse; the maps; frame cost; the villa sold by the server; the
  Kingfisher job's data, night gate and the island held during a run.
- `check:bigsea` now keeps its routes and samples clear of the islands (`ISLE_REACH`) and checks the islands are the only
  dry land out at sea; `check:boats`' open-water ride now runs east (due south is Coral Key's beach).

## Not done / next

- (41.6 done, `a/online-41-6`: Kingfisher's guards near it in free roam and before the job's alarm, the searchlights
  sweep and point at the ground, the alarm's boats and helicopter; Coral Key's landing is a call point for owned boats.
  See `docs/handoff/isle-guards.md`.) The villa's garage cars still come out on the sand.
- No shore foam or shallow-water shading round the islands (the far sea's surface is the plain deep ring).
- 41.12's stage gate (`check:seaheists` across all eight) is still open.
