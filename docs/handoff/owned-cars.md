# Cars you own: garage, one car out, insurance, impound, sell back (online plan 35.3, A-owncar, Dec 21 2026)

Branch `a/online-35-3`. Gate `check:ownedcar`. PLAN.md "Cars you own", "Owning it".

## How it plays (signed in; guests see nothing new and make no call)
- **Registering** a stolen car at Clean Plates (35.2) makes it your **car out** right away (you're in it).
- **Your garage:** on foot at the door of a home you own (the motel room's door is everyone's), the prompt says
  "E — GARAGE (n CARS)". E opens a small list (plain DOM, `owned-cars.js` `renderMenu`; you stand still while it's
  open, E or walking 6 m away closes it):
  - cars kept at this home: **Take out** (the car appears on the drive in front of the door, else the kerb of the
    nearest road, with its colour, mods and plates),
  - cars at another of your homes ("in the garage at ..."; taken out at their own door),
  - **destroyed**: "Claim insurance $X" (2% of the value, $500-$5,000; Bank first, reason `insurance`),
  - **impounded**: "$500 at a police station",
  - **parked for the day** (35.2): "Register $fee" once a slot is free (the 35.2 fee, reason `registration`),
  - **friends who may drive your cars**: a name box and Allow, Remove per name.
- **One car out:** taking out (or registering, or getting one back from the impound) another sends the first home.
- **Locked to you:** online, a friend who taps E at your door to take the car (`25-passengers.js` `yankRequest`) is
  refused unless they're on your list; you get "X TRIED TO TAKE YOUR CAR". Riding along as a passenger still works.
  An allowed friend takes it as a plain car (it goes home on your side; their copy is no registered car).
- **It goes home** when: destroyed (the claim is due before it comes out again; the wreck burns on), busted while it's
  out (impounded), nobody in it or within 100 m for 10 minutes (abandoned), sign-out or closing the tab (a closing
  beacon; if that's lost, 3 minutes without a ping sends it home), and on sign-in (a fresh page has nothing on the
  street, so any car the server still has out goes home first).
- **Impound:** at either police station's lot (`stationSpots(S).pay`, 9 m) the prompt says "E — GET YOUR SEDAN BACK
  ($500)"; E pays (reason `fee`, source `impound:<id>:<trip>`) and the car comes out in the station's lot.
- **Sell back:** drive your car out onto a Clean Plates ring: "E — SELL IT BACK ($8,000, 50%)". Once (reason `carsale`,
  source `carsale:<id>`), the slot frees, you step out and it goes. The chop shop won't take your own car. `carsale`
  is an earning: with the account's cheat flag on (33.5) the sale is refused and the car stays yours.
- After any fee or sale the Cash/Bank HUD refreshes (`economy.js` `refreshEcon`; 35.2's registration and chop sales
  now do too).

## Server (`worker/vehicles.js`, migration 10 in `worker/db.js`)
- New columns on `vehicles`: `state` (home | out | wrecked | impound), `trip` (times it came out), `seen` (the
  browser's last ping), `near` (last time its owner was near), `due` (the claim). Table `car_friends(owner, friend)`.
- `Vehicles`: `takeOut`, `bringOut`, `settle` (out cars with no ping for `OFF_MS` = 3 min or no owner near for
  `ABANDON_MS` = 10 min go home; runs on every list/out/ping/release), `ping`, `event` (destroyed | arrested | home),
  `allHome`, `claim`, `release`, `sellBack`, `registerParked`, `friends`. `insuranceFee(value)`, `sellPrice(value)`.
- Trust: every event names the car's id and its current `trip`; the car must be yours, registered and out, and the
  state moves on, so each event applies once. Fees come from the catalogue value on the row; the browser never sends
  an amount. Near/far and "destroyed"/"busted" are the browser's word (not money). The station and the shop ring are
  checked by the browser only (a modified browser could pay the $500 impound fee from anywhere, or sell back anywhere;
  both pay the same as at the right place).
- Routes (`worker/world.js`, one block): `/api/car/out { id, at }`, `/api/car/ping { id, trip, near }`,
  `/api/car/event { id, trip, kind }`, `/api/car/home`, `/api/car/claim { id }`, `/api/car/release { id }`,
  `/api/car/sell { id, trip }`, `/api/car/regparked { id }`, `/api/car/friends { op: add | remove | list, name }`.
  `/api/cars` now also returns each car's `state`, `trip`, `due`, `claim`, `sell`, `fee`, plus `slots.free`, `homes`,
  `friends`, `back` (cars `settle` just sent home). Register answers `trip` and `sentHome`.

## Game (`src/game/owned-cars.js`)
- `own` (state), `stepOwnedCars` (from `car-register.js` `stepCarRegister`): busted is seen from `14-law-loop.js`
  `overlayT`/`lastFate` (no edit there), destroyed from `v.wreck`, a car taken off the street by anything else
  reports home; pings every 30 s (sooner once 10 minutes away).
- The out car is marked `v.stored = true` (so 06/09/35c stolen-car clean-ups leave it), `v.ownedId`, `v.regId`,
  `v.plate`. Released (`stored` off) when it stops being your car out.
- Hooks: `ownedKey` from `car-register.js` `regKey` (E), `ownedHint` in `35b-step-people.js` (one line, the prompt),
  `ownedRefuse` in `25-passengers.js` `yankRequest` (one line), `isMine`/`sellQuote`/`sellBack`/`registeredNow` from
  `car-register.js`. Doors: `property-data.js` `resolveDoors(plotsFrom(RES))` (called lazily if nobody did).

## Left for later
- 35.4 call your car is built (Shift+K, "Call it": `docs/handoff/call-car.md`). 35.5 mods saved from the
  customization shop is built: every Ayan Autos mod is saved to the car and comes back (`docs/handoff/car-mods.md`).
  35.6 boats and helicopters is built (the marina office and helipad desk: `docs/handoff/owned-craft.md`).
- Garage doors are on the new map only (the old map `?map=old` has no plots); the station works on both but the
  feature is new-map only like 35.2.
- Admin "reset player" doesn't clear `vehicles` or `car_friends` rows.
