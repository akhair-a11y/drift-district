# Stage 35: Cars you own (6 parts)

Goal (PLAN.md, "Cars you own"): steal, register for a value-based fee, keep it in your garage, get it back after a
crash, call it to you. Runs in parallel with stage 34. Folds in co-op item R66 (garages and ownership).

**Coordinate with Claude B's stage 15.** B's open vehicle parts hold car files (`car-model.js`, `04-vehicles.js`,
`car-style.js`, `assets/models/*`). Before changing any of them, run `node scripts/check-claims.mjs --who <file>`; if
B holds it, write the exact change in REQUESTS.md for B instead. New files below avoid B's files where they can.

## 35.1 Car values and can't-register flags

Prepared on c/values-35-1. The Worker imports the display catalogue directly to prevent price drift. Registration remains disabled until the server can supply trusted vehicle records. The ten values are initial tuning within the plan ranges.
- Depends on: 33.1. Beside: 35.2.
- Files: `src/game/vehicle-values.js` (every street model: tier and value, Beater / Everyday / Sport / Exotic),
  `worker/vehicles.js` (the same table on the server), `scripts/check-carvalue.mjs`.
- Build: values per model; flags that refuse registration: cheat-spawned, mission and minigame vehicles,
  police/emergency/military, race event cars, another player's registered car, anything stolen with cheats on.
- Checks: `check:carvalue` (every street model has a value; each refused kind is refused, with the shop's reason).

- Built (folded in by A-merge3, a/batch-online-3): `src/game/vehicle-values.js` and `worker/vehicles.js` `registrationQuote`, gate `check:carvalue`. No route and nothing on screen until 35.2. Notes `docs/handoff/vehicle-values.md`.

## 35.2 Registration shops, chop shop, trackers
- Depends on: 35.1, 34.1 (garage slots).
- Files: `src/game/car-register.js`, `worker/vehicles.js` (table `vehicles`), shop places (2-3 "Clean Plates" shops,
  one chop shop; ask the city lane owner before touching world files), `scripts/check-register.mjs`.
- Build: register under 50% damage, no stars, a free slot and enough money; fee 15% of value, min $1,000; new plates
  with your username; colour and mods kept. No slot or money: park it temporarily for 24 real hours, or sell at the
  chop shop for 10-25%. Better cars park in richer areas; some carry a tracker (a star after 30 s unless you lose it).
- Checks: `check:register` (each condition; fee math; chop sale; tracker star).

- Built (A-register, a/online-35-2): `worker/vehicles.js` `Vehicles` (table `vehicles`, migration 7; routes `/api/cars`,
  `/api/car/register`, `/api/car/park`, `/api/car/chop` in `worker/world.js`) and `src/game/car-register.js` (three
  Clean Plates shops: West End -278,-150, Beach Lot -110,280, Harbour 280,40; the chop shop Rustbucket Salvage
  234,-296; on a signed-in player's map; trackers on some Sport/Exotic street cars). Chop sales use the ledger reason
  `sale` (source `chop:<key>`). The browser reports damage, wanted and the car's flags; the server refuses unknown
  models and any can't-register flag and takes the value from the catalogue. Not done here: "better cars park in
  richer areas" (needs `24-parked.js` type picks), plates on the car body, registering a parked car later (35.3).
  Notes `docs/handoff/registration.md`.

## 35.3 Garage slots, one car out, insurance, impound
- Depends on: 35.2.
- Files: `src/game/owned-cars.js`, `worker/vehicles.js`, `scripts/check-ownedcar.mjs`.
- Build: garage list per home; one personal car out at a time; locked to you and friends you allow; returns home when
  destroyed, abandoned 10 minutes or on log-off; destroyed needs an insurance claim ($500-$5,000 by value); arrest
  impounds it ($500 at the station); sell back at a shop for 50%.
- Checks: `check:ownedcar` (register, log out, log in, car in garage; destroyed returns after a claim; impound fee).

- Built (A-owncar, a/online-35-3): `src/game/owned-cars.js` and `worker/vehicles.js` (migration 10: car `state`
  home/out/wrecked/impound, `trip`, pings, `car_friends`; routes `/api/car/out|ping|event|home|claim|release|sell|
  regparked|friends`). Garage list at your homes' doors (E), take out at the drive/kerb, one car out, locked to friends
  you allow (online take refused), home when destroyed (claim 2% of value, $500-$5,000, reason `insurance`), busted
  (impound, $500 at a station's lot, reason `fee`), abandoned 10 min, log-off/sign-out; sell back at Clean Plates 50%
  once (`carsale`); a car parked for the day registers later from the garage. Registering makes the car your car out.
  Notes `docs/handoff/owned-cars.md`. For 35.4: `own.out` is the car out (`{ id, trip, v }`), `spawnOwned(info, at)`
  builds it and `adoptOut` marks it; 35.5: `cleanLook` in `worker/vehicles.js` is what comes back.

## 35.4 Call your car (K)
- Depends on: 35.3.
- Files: `src/game/call-car.js`, `src/game/33-input-handlers.js` (one key line, HEADS-UP), `scripts/check-callcar.mjs`.
- Build: the car appears out of sight 150-300 m away on a road and drives itself to you with the traffic pathing
  (`road-net.js`, `07-traffic.js`), parks beside you with lights flashing; map blip while it comes; no road route:
  parks at the nearest road; 60 s cooldown.
- Checks: `check:callcar` (arrives by road; never seen popping in; field fallback; cooldown).

- Built (A-owncar, a/online-35-4): key **Shift+K** on foot (plain K stays the knife; a capture listener in
  `src/game/call-car.js`, so `33-input-handlers.js` wasn't edited) and a **Call it** button in the garage list (the car
  out, or a car kept at another home). Server `Vehicles.call` / `/api/car/call { id? }`: the car out comes, else the one
  you drove last comes out of its garage (one car out); destroyed or impounded can't come; 60 s cooldown per player on
  the server (in memory, no migration) and in the browser. The car appears 150-300 m away on a road, out of the camera's
  view and 120 m+ from other players, drives the road network with its own physics (`v.motorInput`), parks at the kerb
  beside you with amber hazards for 30 s; no road within 25 m: it parks at the nearest road point and its blip stays.
  Blip on the minimap (`35e-step-hud.js`, one line) and "YOUR CAR" on the full map. Notes `docs/handoff/call-car.md`.

## 35.5 Mods and paint saved to the car
- Depends on: 35.3.
- Files: `worker/vehicles.js`, a small hook in the customization shop (`car-style.js` or `GarageMenu.jsx`; check B's
  claims first), `scripts/check-ownedcar.mjs`.
- Build: work done at the customization shop is saved to the registered car and comes back when it is taken out.
- Checks: mods survive log-out and log-in.

- Built (A-owncar, a/online-35-5): signed in, in your registered car out, every Ayan Autos change is kept on the car's
  row (`look = { col, mods }`, all ten: paint, rims, neon, finish, tint, spoiler, engine, brakes, handling, nitro).
  Paid work goes through the purchase itself: `shop-buy.js` `garagePress` names the car on `/api/buy`
  (`car: { id, trip, val }`); `worker/world.js` runs `Vehicles.modTag` BEFORE the charge (yours, registered, out, this
  trip; a known item; a colour from the shop's own lists) and `saveMod` right after it, in the same step (a write that
  fails refunds). Free changes (what's fitted, STOCK, neon off, no nitro, a lower level) send the whole look to
  `/api/car/mods`; `saveFree` keeps it only if every difference is free, else refuses it whole. Taking it out (35.3)
  and calling it (35.4) rebuild it with `spawnOwned`, which now restores finish, tint, spoiler and handling too.
  The garage line reads "PAID $X · SAVED TO YOUR CAR". Street cars and guests unchanged. Gate `check:carmods`; notes
  `docs/handoff/car-mods.md`.

## 35.6 Boats and helicopters (from co-op R66)
- Depends on: 35.3.
- Files: `src/game/owned-cars.js`, `worker/vehicles.js`, a marina berth and a helipad spot per qualifying home or a
  shared marina/helipad, `scripts/check-ownedcar.mjs`.
- Build: the same ownership for boats and helicopters (values, registration at a marina office / helipad desk,
  storage, call to the nearest berth or pad). Not in the owner's plan text; built only after 35.1-35.5, scoped small.
- Checks: register a boat, log out and in, take it out at the berth.

- Built (A-owncraft, a/online-35-6, scoped small): one shared marina and one shared helipad (new map only; guests see
  nothing and make no call). **MARINA OFFICE** desk on the quay in front of Marina Bay's harbour office (300.5, 65);
  **HELIPAD DESK** at the west edge of the main helipads' apron (-73, -106). Bring one of the public boats (Bayrunner,
  Sea Viper, Harbor Queen; never the Coast Patrol launch) into the water by the marina, stopped, or land one of the
  helipads' helicopters by the desk: "E — REGISTER THIS BOAT ($X)". The cars' fee (15%, min $1,000) from
  `src/game/craft-values.js` (Bayrunner $45,000, Sea Viper $120,000, Harbor Queen $240,000, helicopter $300,000); you
  step out, the public one goes back to its dock / pad and yours waits at a berth / pad by the desk. Up to 3 of each,
  no plates, no garage slot, one boat and one helicopter out beside your car. The desk's list: Take out, Bring it here,
  Claim insurance. Calling: on foot at any dock berth or ground helipad, "E — CALL YOUR BOAT / HELICOPTER HERE": it
  appears at the nearest free spot there you can't see (else the nearest); nothing drives there; one call a minute per
  kind. Destroyed: the cars' insurance claim; busted: back to its berth / pad (no impound); abandoned / logged off /
  signed out: home, all by the 35.3 routes. Server: `worker/vehicles.js` `registerCraft`, `craftOut`, `callCraft`,
  `craftRows`; rows in `vehicles` with `home` = `marina` / `helipad` (no migration; `CARS_ONLY` keeps every car query
  to cars). Routes `/api/craft/register|out|call`. Gate `check:ownedcraft`; notes `docs/handoff/owned-craft.md`.
