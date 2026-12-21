# Boats and helicopters you own (online plan 35.6, from co-op R66, A-owncraft, Dec 21 2026)

Branch `a/online-35-6`. Gate `check:ownedcraft`. Scoped small: the cars' rules (35.2-35.4) for boats and
helicopters, one shared marina and one shared helipad. Builds on `docs/handoff/owned-cars.md`.

## How it plays (signed in, new map; guests see nothing new and make no call)
- **MARINA OFFICE** desk: a cyan ring and a "MARINA DESK" sign on the quay in front of Marina Bay's harbour office
  (300.5, 65). **HELIPAD DESK**: the same at the west edge of the main helipads' apron (-73, -106). Both are on the
  signed-in map / GPS ("MARINA OFFICE (YOUR BOATS)", use `boat`; "HELIPAD DESK (YOUR HELICOPTERS)", use `heli`).
- **Registering:** take one of the public boats (a dock's Bayrunner, Sea Viper or Harbor Queen) into the water by the
  marina (within 24 m of (316, 70)), stopped, or land one of the helipads' helicopters within 22 m of the main pads:
  "E — REGISTER THIS BOAT ($18,000)". Fee as cars: 15% of the value, at least $1,000, Bank first, reason
  `registration`. Values (`src/game/craft-values.js`): Bayrunner $45,000, Sea Viper $120,000, Harbor Queen $240,000,
  helicopter $300,000. The Coast Patrol launch is restricted (like a police car). Refused like cars: wanted, 50%+
  damaged, cheat-spawned or taken with cheats on, a minigame / race / mission one, the same take twice, not enough
  money (you stay in it, nothing charged), more than 3 of a kind.
  Registered: you step out, the public one goes back to its dock / pad (`boatHome` / `heliToPad`) and yours is
  waiting at a berth / pad by the desk. No plates, no garage slot.
- **The desk's list** (E on foot at the ring; you stand still while it's open, E or 6 m closes it): each of your boats
  (helicopters): **Take out** (at a berth / pad here), **Bring it here** (the one out), **Claim insurance $X**
  (destroyed: 2% of the value, $500-$5,000, as cars).
- **Calling:** on foot within 16 m of any dock berth (`boat-docks.js` BOAT_SPOTS, not the Coast Patrol's) or 14 m of a
  helipad on the ground (`HELIPADS`, not roof pads), with nothing to get into right beside you: "E — CALL YOUR BOAT
  HERE". Nothing drives or flies there: it appears at the nearest free spot by that berth / pad (up to 40 m) that you
  can't see, else the nearest; the one out is moved, not doubled. One call a minute per kind (shown "(IN N S)"; the
  server keeps it too). Within 30 m already: no prompt.
- **One of each out:** one boat and one helicopter, beside your car. Taking another boat out sends the first boat home.
- **It goes home** as cars do: destroyed (reported once; the claim is due; the wreck burns on and is cleared after
  25 s once out of sight), nobody near for 10 minutes, no word for 3 minutes, sign-out / closing the tab, on sign-in.
  Busted with one out: back to its berth / pad (no impound for boats and helicopters).
- **Locked to you online:** a friend who taps F at your landed helicopter is refused unless they're on your garage's
  friends list (`owned-cars.js` `ownedRefuse` → `craftRefuse`). Boats can't be taken anyway (`25-passengers.js`).

## Server (`worker/vehicles.js`; routes in `worker/world.js`)
- Same `vehicles` table, **no migration**: model `boat:<kind>` / `heli`, `home` = `marina` / `helipad` (that's how a
  row is a boat or helicopter), `plate` NULL, `status` registered, the 35.3 `state` / `trip` / `seen` / `near` / `due`.
- `CARS_ONLY` (`home` NULL or not marina/helipad) keeps every car query to cars: garage slots, the garage list,
  `call`'s pick, `bringOut`'s "one out" (now per kind). Car routes refuse a craft id: `/api/car/out`, `/api/car/call`,
  `/api/car/sell`, `/api/car/mods`, `/api/buy`'s car tag.
- `checkCraft` / `registerCraft` (`/api/craft/register { craft: { key, model, col, damage, wanted, flags } }`;
  `flags.public` must be true), `craftOut` (`/api/craft/out { id }`), `callCraft` (`/api/craft/call { kind, id? }`,
  cooldown `CALL_COOLDOWN_MS` per kind in `this.calls`, key `craft:<kind>:<uid>`), `craftRows` (`/api/cars` answers
  `craft` and `craftMax`). Ping, event (destroyed / arrested / home), claim and allHome are the 35.3 routes by id.
- Trust: as 35.2. The value is the catalogue's by model; the browser reports public/flags/damage/wanted (capped). A
  modified browser could register a boat it isn't in; the fee is still paid in full. Where it comes out is the
  browser's (no money in it).

## Game (`src/game/owned-craft.js`)
- `DESKS`, `CRAFT` (numbers), `craftSt` (state: `out.boat` / `out.heli` = `{ id, trip, kind, model, v, ... }`),
  `stepOwnedCraft` (from `car-register.js` `stepCarRegister`), `craftDriveHint` (from `regHint`), `craftKey` (from
  `regKey`), `craftFootHint` (via `ownedHooks.hint` in `ownedHint`), `craftGpsPlaces` (from `regGpsPlaces`).
- Spots: `berthOk` (deep enough, `boat.js` `clearAt`, nothing solid along the hull at the waterline, clear of other
  boats and peers), room ahead of the bow; `padOk` (dry, level over 4.5 m, nothing within 6.2 m up to 8 m high, 8 m
  off a road, clear of other vehicles); `spotsNear`, `pickSpot` (out of sight first: `call-car.js` `inSight`).
- A key per take of a public one (`craftKey`, `craftCheat` = iamgod or float wheels on when you got in).
- Meshes (desks, spawned boats / helicopters) are built on a local generator (seeded `Math.random` untouched).
- Cost: about 0.003 ms a frame (step + prompt, one boat out).

## Check (`scripts/check-ownedcraft.mjs`)
Server: fees, registering (out, beside the car), refusals, cars untouched (slots, list), car routes refuse craft,
sign-out home, take out, logged off, abandoned, calls and cooldown per kind, destroyed + claim, busted → home, 401.
Client (real game): desks dry/level/open with room for berths and pads, guest makes no call, register a Sea Viper
and a helicopter (the swap), climb aboard from the water and drive it, sign out/in, take out from the list, call the
boat to the lake marina (moved, out of sight) and the helicopter to another heliport, cooldown with no call,
destroyed + claim refreshes the HUD, busted, not enough money, frame cost, guest again.

## Left for later
- No phone/laptop button for calling; no Shift+K for craft (E at a berth / pad, or the desk's list).
- Boats and helicopters aren't sold back (the chop shop and Clean Plates are for cars) and take no Ayan Autos mods.
- Owned helicopters aren't parked on roofs or per-home helipads (one shared helipad, as scoped).
- Other players see your boat / helicopter only while you're in it (as with cars parked in the world).
- Admin "reset player" doesn't clear these rows (same as cars).
