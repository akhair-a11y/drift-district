# 15.4 second pair: Luxury Sedan and Off-road SUV

Finished Dec 21 by A-fleet (branch `a/takeover-15-4`), taking over Codex's C-fleet work on `c/fleet-15-4`.
This completes stage 15.4's four cars (Claude B did the Muscle Car and Pickup, docs/handoff/stage-15.md).

## What players get
- Two new street cars in traffic (3% of spawns each; sedan 27 -> 24%, SUV 16 -> 13%, so the total is unchanged),
  stealable and drivable, four opening doors, a driver and three passengers, cockpit view, breakable windows
  (every pane, door glass included), dents and the 15.1 damage stages, both looks (Settings > Car model) and both
  maps (new and `?map=old`).
- **Luxury Sedan** (`luxury`): long, low four-door; smooth and quick (maxSpd 65, between the sedan and the muscle
  car), soft refined engine (`ENGINE.luxury`). Catalogue: Sport, $72,000 (registration $10,800; may carry a tracker
  like other Sport cars; chop share 12%).
- **Off-road SUV** (`trail`): tall and heavy (mass 1.48), lower top speed (48), roof rails, gruff engine
  (`ENGINE.trail`). Catalogue: Everyday, $34,000 (registration $5,100; chop share 16%).

## Codex's part (C-fleet, `c/fleet-15-4`)
- Models: CC0 "Rally Cars Low Poly 3D Models" by Kayque Rotondo (`assets/models/CREDITS-fleet.md`):
  `rally_sedan_granito` (x1.15) and `rally_suv_aracati` (x1.12), split by `tools/cars/pack-car.mjs` into the car
  system's parts (body, cabin glass, four doors with their own windows, liner, hull), packed to
  `src/game/models/luxury.glb.js` / `trail.glb.js`.
- `car-model.js` `MODELS` / `MODEL_OF`; `07-traffic.js` TTYPES appended (network traffic indices stay stable),
  `hinges` (door pivots from the source transforms), `driverSpot` for the tapering cabins, TSHAPE / SEE_THRU;
  `04-vehicles.js` HANDLING, names, SHAPED, per-type `hinges`; `37-audio.js` two ENGINE entries; `interior.js` drops
  the luxury sedan's column 2.2 cm under its low windscreen; `vehicle-values.js` entries.
- Traffic: the reaction window is measured from the bumpers (grows with the pair's length) and a follower keeps a stop
  line behind a stopped car in its lane, so long cars don't overlap in a sudden queue. This fixed the
  `check:trafficlife` failure on 8bc6626; that run's `check:fit` and `check:cockpit` failures were fixed by the driver
  spot and the column drop.
- Gates: `check:fleet` (new); both cars added to `check:model`, `check:seats`, `check:trafficglass`.

## A-fleet's part (this branch)
- Merged main (online stages, 35.x owned cars, objective tracker); package.json keeps every check from both sides.
- `check:fleet` also covers what `check:glassbreak` and `check:damagelook` test for their hand-listed designs (those
  files belong to other lanes): each shot breaks one pane, the windscreen is one pane, door glass breaks, light knocks
  don't, a hard side crash breaks one pane on that side, a wreck loses all, repair restores and shared geometry is
  untouched, in both looks; damage stages light -> critical -> burnt wreck -> repaired. Plus catalogue tier and
  ranges, fee, chop share and the two cars' place in the handling table.

## Not done / notes
- Parked cars don't use the new types (`PARK_TYPES` in `24-parked.js`, another lane), same as the muscle car and
  pickup; no far-away LOD models for them (`LODS`).
- `check:heists` fails on this branch: the heist's safe spot comes from a `Math.random` seed, this branch shifts the
  headless random sequence, and the spot lands on a 23 m hill. `stand()` in `scripts/check-heists.mjs` moves only x/z,
  so the player falls into the vault and can't grab bags. Fix (A-heists' file): in `stand()`, when moving more than
  4 m, set `P.player.pos.y = landHeightAt(x, z)` and `P.player.vel.y = 0`. Verified locally: all heist checks pass.
- `DD_NEWMAP=0 check:seats` has one aim-angle failure that main has too (not from this work).
