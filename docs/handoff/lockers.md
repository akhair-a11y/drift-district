# Online 36.3: weapon lockers in homes (A-locker, a/online-36-3)

Every home you own has a weapon locker. The motel room is everyone's, so every signed-in player has a motel locker.
Guests get nothing new and make no locker call.

## Slots (from `src/game/property-data.js` `locker`)
| Home | Slots |
| --- | --- |
| Motel room | 2 |
| Apartment | 4 |
| Guarded house | 6 |
| Villa | 8 |
| Mansion | 12 |
One gun with its rounds per slot. Each home's locker is separate.

## Server (`worker/lockers.js`)
- Table `lockers (user_id, home, slot, weapon, ammo, at)`, migration 12 in `worker/db.js` (`LOCKERS_SCHEMA`); primary
  key `(user_id, home, slot)`; unique index `(user_id, weapon)`: you own one of each gun, so each sits in one locker.
- `Lockers(sql, now, { homesOf, arms, cheatsOn })`, built in `worker/world.js` with `prop.mine` (homes), `armory`
  (36.1, `owned_weapons`) and `losses.flag(uid).on` (iamgod on right now).
- Store: the home must be yours (or the motel); the gun must be in `GUNS` and in `owned_weapons`; not already in a
  locker; not while iamgod is on; a free slot (first free, or the one asked for). Melee: "Melee weapons stay with you."
  Rounds: capped per gun by `LOCKER_AMMO` (a full magazine plus `gunshop.js` `ammoCap`); bad numbers store as 0.
- Take: the slot must hold a gun. `put: { weapon, ammo }` swaps: the carried gun goes into the same slot in the same
  step, checked like a store first (nothing changes if it's refused).
- Sold homes: their rows stay; `list` shows them with `sold: true`; take works, store doesn't.
- `holds(uid, w)`: for 36.4 (a carried gun whose id is in a locker is a pickup copy, don't revoke the owned row on
  arrest for it).
- Routes (`worker/world.js`): `/api/lockers`, `/api/locker/store`, `/api/locker/take` (401 without a sign-in).
  `/api/load` leaves locker guns out of the save's weapons and adds `stored`; `/api/guns` adds `stored`.

## Client (`src/game/locker.js`)
- Where: the home interiors (34.2, 34.5's vault room with its locker rack) aren't mounted in the live game, so the
  locker stands beside the door of each home you own (`doorOf`), 5.6-12 m along the front and up to 1.2 m out, on the
  first spot that is dry and clear (`spotBy`), always out of the garage door's E reach (owned-cars.js 3.5 m). A tan
  ring marks it. Apartments sharing a building door share one spot (a tab per home in the panel). When interiors go
  live, point `spotsFor` at the vault room's `vault-locker` action point instead.
- Prompt `E — WEAPON LOCKER (n OF slots)` (`lockerHint`, after the garage's in `35b-step-people.js`); E (or Esc) via
  its own capture-phase key listener (`lockerKey`), so `33-input-handlers.js` is untouched.
- Panel (plain DOM): the slots (Take / "Swap for your <gun>" / why not), ON YOU (Store or why not), PUT AWAY AT THE GUN
  SHOP (36.2's stash: owned, not carried; stored with its stash rounds or a fresh box), LEFT IN HOMES YOU SOLD.
- Refused in the browser before any call: iamgod on (the panel closes too), a gun that isn't yours, a copy of a gun
  already in your locker, taking a gun you already carry, taking into a slot filled by a gun that isn't yours (drop it
  first, B). The server checks all of it again.
- `guns-owned.js`: `setStoredGuns(list)` (from `/api/load` in `save.js`, and every locker answer), `inLocker(id)`,
  `ownedFree(id)`. The gun shop (`gunshop.js`) shows IN YOUR LOCKER and won't hand a stored gun back or sell it again;
  the respawn kit and the sign-in hand-back give only `ownedFree` guns; the first sync after sign-in strips carried
  copies of locker guns; `carry-limit.js` stows only `ownedFree` guns.

## Mission pickups
No mission records a gun as yours yet (`worker/missions.js` pays money only), so there is nothing the server could
check: only owned guns can be stored. A mission that grants a gun with `armory().grant(uid, gun, "mission")` makes it
storable with no change here.

## Known gaps
- The stash rounds of a gun put away at the gun shop live in memory only (36.2); after a reload such a gun goes into
  the locker with a fresh box.
- Locker raids (stage 39) aren't built. 36.4 is (`docs/handoff/death-weapons.md`): locker guns are never taken on a
  death or an arrest (`holds`); its stage-gate cases are in `check:locker`.
- `/api/admin/reset-player` doesn't clear `lockers` (worker/admin.js not in this lane).
- Gate: `check:locker` (plus `check:carry`, `check:gunsowned`, `check:worldwire`).
