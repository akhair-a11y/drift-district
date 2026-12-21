# Registration shops, chop shop, trackers (online plan 35.2, A-register, Dec 21 2026)

Branch `a/online-35-2`. Gate `check:register`. PLAN.md "Cars you own", steps 1-4.

## How it plays
- Steal a street car (from traffic or a parked one), drive it onto a **Clean Plates** ring, stop and press **E** (use).
  - Registered: the fee (15% of the car's value, min $1,000) is paid (Bank first, then Cash: reason `registration`),
    the car gets plates with your username (`NAME`, then `NAME 2`, ...) and a garage slot, colour and mods kept.
  - Refused for **no free slot** or **not enough money**: the prompt changes to "E — PARK IT AT HOME FOR 24 H"; E parks
    it (free, no slot, at most 2 at once) and you step out; the car leaves the street. After 24 real hours it's gone.
  - Other refusals say why: damaged 50% or more, wanted, a car that isn't a street car (your starter car, police,
    emergency, tank, cheat-spawned, race, minigame, mission, stolen with cheats on), already registered (yours or
    someone else's), already parked or sold.
- **Rustbucket Salvage** (chop shop): E sells the car for 10-20% of its value (`chopShare`: Beater 20%, Everyday 16%,
  Sport 12%, Exotic 10%, minus up to 5 points for damage; never below 10% or above 20%, `CHOP_MIN`/`CHOP_MAX`). Once per
  car, one sale every 4 minutes (`CHOP_COOLDOWN_MS`), at most 4 a real day (`CHOP_DAILY`). Ledger reason `carsale` (an
  earning, like a sell-back), source `chop:<key>`: the cheat flag pays $0 for it (refused with code `cheats`, nothing
  sold), and the Earners board and `/api/stats` count it (stats name it "Chop shop").
  Dec 21 pace fix (`docs/handoff/pace.md` "Known fast paths"): was reason `sale` (not an earning, not counted), 12-25%,
  2 minutes apart, 8 a day: $30,000-$45,000 in about 25 minutes. Now an SUV-only chopper gets 4 sales, about $18,000,
  in a day (`check:pace` "the chop shop fast path").
- **Trackers:** about half of the Sport (muscle) and Exotic (super) street cars a signed-in player drives carry one
  (decided the first time you drive it; parked cars by spot id). After 30 s of driving it, if any police car or officer
  is within 200 m (`copsNear`) a wanted star comes; otherwise "TRACKER LOST". Out of the car it waits; registering
  removes it.
- **Guests:** nothing changes. No shops on the map or in the GPS, no trackers, no API call; at a ring the prompt says
  "SIGN IN TO REGISTER CARS".

## Where things are
- Shops: `SHOPS` in `src/game/car-register.js` (new map only): Clean Plates West End (-278, -150), Beach Lot
  (-110, 280), Harbour (280, 40); Rustbucket Salvage (234, -296) by the warehouse. Probed for dry, level, open ground
  within 18 m of a road and 15 m clear of other named places (`check:register` re-proves it every run). Ring radius 5 m;
  the sign floats 5 m up over the ring (no collider).
- Server: `worker/vehicles.js` `Vehicles` (`register`, `park`, `chop`, `list`, `slots`, `check`), table `vehicles`
  (migration 8). `registrationQuote` (35.1) is reused for the can't-register flags. Slots: `Property.mine(uid)` plus the
  motel room's 1 slot; the biggest garage fills first, the motel last.
- Routes (`worker/world.js`): `/api/cars` (list + slots), `/api/car/register`, `/api/car/park`, `/api/car/chop`, all
  `{ token, car: { key, model, col, mods, damage, wanted, flags, regId? } }`; signed out answers 401.
- Client hooks (one line each): `35c-step-world.js` `stepCarRegister`, `35b-step-people.js` `regHint` (drive prompt),
  `33-input-handlers.js` `regKey` (E), `gps.js` `regGpsPlaces` + `USES.plates/chop`, `09-carjack.js` `startJack` sets
  `v.origin = "street"` (parked cars are known by `v.parkSpot`). `check:mapuses` verifies the two new uses.

## Trust (for a later stage)
The server takes the value from the catalogue by model id and refuses any model not in it or any flag; damage and the
wanted level are reported by the browser (capped 0-100 / 0-5). A modified browser could still claim a street supercar
it doesn't have; the chop shop's cooldown and daily cap limit what that's worth. A later stage can record thefts on the
server (35.1's note) and check damage/wanted there.

## Left for 35.3+
- Done in 35.3 (`docs/handoff/owned-cars.md`): the garage, one car out, returns home, insurance, impound, selling back
  (50%), registering a parked car later from the garage.
- Plates aren't drawn on the car body (the plate text is on the server row and `v.plate`).
- "Better cars park in richer areas" (stage-35.md) isn't done: it needs `24-parked.js`'s type pick by area.
- (35.3) `applyAnswer` now refreshes the Cash/Bank HUD (`economy.js` `refreshEcon`).
- Admin "reset player" (40.3) doesn't clear `vehicles` rows yet.
