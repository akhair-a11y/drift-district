# Call your car (online plan 35.4, A-owncar, Dec 21 2026)

Branch `a/online-35-4`. Gate `check:callcar`. PLAN.md "Cars you own", "Call your car". Builds on 35.3
(`docs/handoff/owned-cars.md`).

## How it plays (signed in, new map; guests: a hint and nothing else)
- **Shift+K** on foot calls your car. Plain **K** is still the knife: the call key is a capture-phase `keydown`
  listener on the window (`call-car.js` `callKeyDown`), which takes Shift+K before `33-input-handlers.js` sees it (so
  Shift+K never draws the knife) and lets every other key through. It respects key remapping (`remapEv`), and does
  nothing while typing in a box, with the map or the menu open. In a car: "STEP OUT TO CALL YOUR CAR" (or "YOU'RE IN
  IT"). During a minigame: refused.
- **Call it** in the garage list (`owned-cars.js` `menuRows`): on the car that's out, and on a car kept at another of
  your homes (the car at this door still says Take out).
- Which car comes: the one you pick, else the car out, else the one you drove last. Destroyed: "claim the insurance
  first"; impounded: "get it back at a police station". No car: "register one at Clean Plates" (no call made when the
  garage list already shows none).
- **Where it appears:** a road spot 150-300 m from you (90-500 m at an edge of the map when nothing fits), not in front
  of the camera (angle cosine above 0.2, or within 12 m of it, counts as seen), 120 m+ from every other player online,
  dry, nothing parked there; the shortest road drive of the first four spots that work. If the car is already out it
  drives over from where it is, unless it's more than 300 m away and out of sight (then it's moved to such a spot).
  Within 30 m it just says "IS RIGHT HERE" (no call, no cooldown).
- **The drive:** the route from `road-net.js` `routeBetween` (the roads traffic uses), kept 2.1 m right of the road's
  middle, ending at the kerb beside you (your side of the road; 6 m short of you if you stand in it). It drives with the
  real car physics: `v.motorInput` (35a-step-drive.js feeds it to `simVehicle`, like the police and ambulances); steering
  for a point 5 m + 0.55 s ahead, about 54 km/h, slower in bends, a gentle stop. It brakes for traffic, cars, people and
  you in its path; a parked car (or a queue that hasn't moved for 8 s) is passed in the lane to the left; stuck against
  something it backs up and tries again; after three tries, or a jam that hasn't cleared in 20 s, it skips 30 m ahead
  along its route, only while nobody can see it or the spot it lands on. Held up in the last 25 m, or within 15 m of
  you: it stops there. You walk off more than 35 m: it re-routes every 3 s.
- **Parked:** "YOUR SEDAN IS HERE", tail lights blink amber (hazards: `v.tailMat` emissive colour swapped and restored)
  for 30 s or until you get in; the autopilot is off the moment it stops or you get in (`v.motorInput` cleared, so your
  own input drives it).
- **No road near you** (nothing within 25 m: a field, a roof): it drives to the nearest road point (up to 800 m) and
  parks there: "WILL WAIT AT THE NEAREST ROAD (SEE THE MAP)"; the blip stays until you're within 12 m. No road within
  800 m: "NO ROAD NEAR YOU", no call.
- **Blip:** a pulsing cyan dot on the minimap, pinned to the rim while it's far (`drawCallMini`, one line in
  `35e-step-hud.js` next to `drawActMini`), and "YOUR CAR (ON ITS WAY)" / "YOUR CAR" on the full map and in the GPS
  list (`callGpsPlaces`, added to `car-register.js` `regGpsPlaces`, use `car`). The full map's cyan dot for your car
  (32-maps.js, `v.stored`) was already there.
- **Cooldown 60 s:** the browser makes no call within 60 s ("CALL AGAIN IN N S"); the server refuses one anyway.

## Server (`worker/vehicles.js` `Vehicles.call`, `/api/car/call { token, id? }` in `worker/world.js`)
- `settle` first (35.3), then the cooldown (`CALL_COOLDOWN_MS` = 60 s per player, answer `code: "cooldown", wait`),
  then the car (`id`, else out, else home with the highest trip). A refused call doesn't start the cooldown.
- Home car: `bringOut` (trip + 1, the car out before goes home: `sentHome`); already out: same trip, `seen`/`near`
  refreshed, `already: true`. Answer `{ ok, called, already, car: { id, model, look, plate, home, trip, value } }`.
- The cooldown lives in the World object's memory (`this.calls`, a Map pruned past 5,000 entries): no migration, so no
  clash with other stages' migration numbers. A restart of the object forgets it (at worst one early call).

## Game (`src/game/call-car.js`)
- `callCar(id)`, `callKeyDown(ev)`, `startCallCar()` (adds the listener once), `stepCallCar(dt)` (from
  `car-register.js` `stepCarRegister`, after `stepOwnedCars`), `callSt` (state), `CALL` (numbers), `inSight`,
  `callTarget`, `planPath`, `spawnPlan`, `endCall`, `hazardsOn`, `drawCallMini`, `callGpsPlaces`, `gapWhy` (debug: what
  it's braking for).
- Uses 35.3's `spawnOwned`/`adoptOut`/`dropOut`/`refreshCars` and the new `ownedCall`/`ownedNow`/`ownedSigned`
  (`owned-cars.js`); `setCallHook` lets the garage list's button call `callCar` without an import cycle.
- Cost: about 0.01 ms a frame while driving; picking the spawn about 2-6 ms once per call.

## Check (`scripts/check-callcar.mjs`)
Server: cooldown, which car comes, wrecked/impounded/someone else's/signed out refused. Client, stepping the real game:
guest makes no call; plain K draws the knife, Shift+K doesn't; called from 450+ m away it appears 150-300 m away out of
view, is the owner's (plates, colour), stays on roads, parks within 9 m with hazards, blip while it comes; second press
within 60 s makes no call, the server refuses a skipped wait; "right here"; field fallback; out of the garage after
sign-out/in; frame cost. `CALLDBG=1` prints the drive every 2 s.

## Left for later
- Only cars (35.6 boats and helicopters would call to a berth or pad).
- It doesn't stop at red lights (traffic yields to it like any car).
- The phone/laptop has no "call car" button yet (only the key and the garage list).
- The old map (`?map=old`) has no owned cars at all (35.2/35.3 are new-map only).
