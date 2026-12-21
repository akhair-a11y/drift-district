# Mods and paint saved to your registered car (online plan 35.5, A-owncar, Dec 21 2026)

Branch `a/online-35-5`. Gate `check:carmods`. PLAN.md "Cars you own": "Mods and paint done at the existing
customization shop are saved to the car".

## How it plays (signed in; guests see nothing new and make no call)
- Drive your registered car out (35.3: taken out, called or just registered) into Ayan Autos. Everything you buy there
  (respray, rims, neon, nitro, finish, tint, spoiler, engine, brakes, handling) is charged as before (33.4 prices) and
  is saved to the car: the line under the buttons says "PAID $X · SAVED TO YOUR CAR".
- Free changes (picking what's fitted, STOCK, neon OFF, no nitro, a lower engine / brakes / handling level) are saved
  too.
- Taking the car out of its garage (35.3) and calling it (35.4) bring it back exactly as you left it: paint, rims,
  neon, finish, tint, spoiler (sports cars only, as in the shop), engine, brakes, handling, nitro. Plates stay.
- Any other car (a street car, one you just stole) changes only that car, as before.

## How it's kept honest (worker/vehicles.js, worker/world.js)
- The stored look is the `look` JSON column from 35.2: `{ col, mods: { engine, brakes, handling, finish, tint,
  spoiler, nitro, rim, neon } }` (`cleanLook`; levels 0-3, colours as numbers). No migration.
- **Paid work rides on the purchase itself.** `src/game/shop-buy.js` `garagePress` names the car on the purchase:
  `/api/buy { kind: "mod", item, qty, id, car: { id, trip, val } }` (`val` = the colour for paint, rim and neon).
  Before charging, `/api/buy` runs `Vehicles.modTag`: the car must be yours, registered, out, on this trip; the item
  must be a known mod (`modChange`); a colour must be one the shop sells (`MOD_PAINTS` = `src/config.js` PAINTS,
  `MOD_RIMS` / `MOD_NEONS` = `car-style.js` RIMS / NEONS; the check keeps them equal). Refused = nothing charged
  (code `car`, `notout` with `home: true`, or `mod`). Then `prices.js` charges it (once per purchase id) and
  `saveMod` writes it to the row in the same step (no await between); a write that fails refunds (reason `refund`).
  So a paid level can only reach the row through its own purchase. (Chosen over reading the ledger later: the ledger's
  source has no car id, and this way the charge and the save can't drift apart.)
- **Free changes:** after a free press the browser sends the car's whole look to `/api/car/mods { id, trip, look }`.
  `saveFree` compares it with the row: every difference must be free (same value; neon off; nitro off; finish, tint or
  spoiler back to 0; engine, brakes or handling lower). Anything else (a new colour, rims, neon, a higher level, back up
  to a level you had before) is refused whole (`code: "unpaid"`, the list in `unpaid`); the row stays. Keys left out
  of the look stay as stored.
- What the server can't see: the browser could skip the free save (then the car comes back with the better parts it
  paid for, never more). Registration (35.2) still takes the stolen car's mods as the browser reports them (a modified
  browser could register a street car claiming paid levels it never bought; a later stage can tag street-car purchases
  with the car's key and check them at registration).

## Game (src/game/car-mods-save.js)
- `startCarMods()` (from `car-register.js` `stepCarRegister`, the first frame) sets `shop-buy.js` `setGarageHooks`:
  `modTag(fn, arg)` (only for your car out, `own.out.v === car`), `modFree(fn)`, `modRefused(r)` (the server no longer
  has it out: `dropOut`, it stays under you as a plain car, `refreshCars`). `lookOf(v)` is the look as the server keeps
  it; `modsSt` counts saves for the check.
- `owned-cars.js` `spawnOwned` now restores finish (`setFinish`), tint (`setTint`), spoiler (`setSpoiler`) and
  handling (before `applyStyleMods`) as well as colour, engine, brakes, nitro, rims and neon.
- `GarageMenu.jsx`: "PAID $X · SAVED TO YOUR CAR" when the answer says `saved`.

## Check (scripts/check-carmods.mjs, `check:carmods`)
Server: each mod bought for the car is charged once and saved; every `MODS` item maps; wrong colour, stale trip, a car
at home, another player's car: refused before any charge; forged free saves (raise a level, repaint, new rims, a GT
wing) refused whole; real free saves kept; the look survives sign-out/in and comes back on take out and on call.
Client (the real game through `garagePress`, as the menu does): ten paid presses saved; free presses saved; a forged
engine L3 refused; signed out and in, taken out and called: the same look and plates; a stale trip refused and the
car becomes plain; a street car changes alone; guests make no call.
