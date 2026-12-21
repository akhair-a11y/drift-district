# Online 36.1: gun prices, owned weapons on the server (A-guns, a/online-36-1)

Signed-in players buy each gun once at the 3INCH PUNISHER gun shop; the server records it and gives back only owned
guns on sign-in. Guests keep the free shop exactly as before (TAKE EVERYTHING, every gun free, no requests).
Ammo boxes, grenade refills and body armour keep their 33.4 prices (`docs/handoff/prices.md`).

## Server
- `worker/prices.js`: `GUNS` (price per gun), `FREE_MELEE` (fists, bat, axe: free, never recorded),
  `OWNED_WEAPONS_SCHEMA`, `armory(sql, now)` (`list`, `owns`, `grant(uid, gun, how)`, `revoke`), `keepOwned(save, guns)`.
  `shop(wallet, arms).buy(uid, { kind: "weapon", item, id })`: the price is `GUNS[item]`, reason `weapon` (Cash first),
  source `weapon:<gun>:<id>`, then a row in `owned_weapons`. A gun you own: 409 "You already own that gun." with
  `owned: true` and `guns` (nothing charged). Melee, unknown guns, qty other than 1: "That isn't for sale.".
  Not enough money: 402 with the price. If recording the gun fails after the charge, the money is refunded.
- Migration 10 (`worker/db.js`): `owned_weapons(user_id, weapon, at, how, PRIMARY KEY (user_id, weapon))`.
  `how` is "bought" now; 36.3 / 36.4 can grant mission pickups and `revoke` on arrest or a locker raid.
- `worker/world.js`: `/api/load` answers `{ ok, save, guns, now }` with the save's `weapons` filtered through
  `keepOwned` (guns not owned are left out; melee stays). The stored save is untouched; the check runs on every load.
  `/api/buy` passes `this.arms`; new `/api/guns { token } -> { ok, guns, prices }`.
- Cheats: the cheat flag (33.5) doesn't change prices; iamgod guns are session only (never in `owned_weapons`).

## Client
- `src/game/guns-owned.js` (new, imports only account.js): the server's list (`setOwnedGuns`, `ownsGun`,
  `ownedKnown`, `onOwnedGuns`); forgotten on sign-out or a different account.
- `src/game/save.js` `loadSave`: `setOwnedGuns(r.guns)` before `applySave`. `shop-buy.js` `buy()` passes on `r.guns`;
  `fetchOwnedGuns()` asks `/api/guns`.
- `src/game/gunshop.js`:
  - `syncOwnedGuns()` (on the first list after a sign-in): guns not owned on the server are taken away (the free
    starting kit, a guest's free guns, a faked save); owned guns not carried are handed back loaded with a box (the
    save then sets the exact rounds). Later lists (after a purchase) don't strip anything.
  - `buyGun(id)` signed in: priced guns go through `paidBuy("weapon", ...)` (charged, then handed over); a gun the
    server has as yours but you don't carry: TAKE · YOURS, free. Melee: free as before. `takeAll()` signed in: refused
    ("GUNS ARE BOUGHT ONE AT A TIME"). localStorage `dd_guns` is only read and written for guests.
  - `applyKit()`: the respawn kit (14-law-loop.js `respawnPlayer` gives every gun in `START_AMMO`). Signed in with the
    list known, gun ids you don't own are removed from the `START_AMMO` object; guests / signed out get the full kit
    back (the original numbers are kept in `KIT`; `ammoCap` reads `kitAmmo`). Done here because 14-law-loop.js is
    A-losses' file; a cleaner one-line check there (skip guns `ownsGun` says no to when signed in) can replace it.
  - Each frame, signed in: never left holding a gun you don't carry (respawn picks the pistol) -> fists.
  - `gunShopState()` items carry `price` (signed-in GUNS price, 0 for melee and guests), `free`, `yours`.
- `src/ui/GunShopMenu.jsx`: signed in, gun rows show BUY · $price, TAKE · YOURS (owned, not carried), ON YOU (carried
  but not yours: a pickup, a minigame loaner, iamgod) or OWNED; no TAKE ALL GUNS button. Guests: unchanged.

## What players see
- Guest: the same free shop (TAKE EVERYTHING · FREE, TAKE · FREE).
- Signed in: a new account carries no guns (fists, plus melee it picks up); the respawn kit is only your own guns.
  Buy a gun once; it comes loaded with one box. Sign out and back in: your guns come back with their saved rounds.
- Street pickups, police drops, dead players' guns, minigame loadouts and iamgod guns work for the session but are not
  recorded as yours: after the next sign-in they're gone.

## Prices (first pass; balance in stage 40)
| Gun | Price |
| --- | --- |
| Pistol | $1,200 |
| Revolver | $2,200 |
| SMG | $5,500 |
| Shotgun | $4,000 |
| Assault rifle | $12,000 |
| Sniper rifle | $20,000 |
| Rocket launcher | $50,000 |
| Fists, bat, axe | free |

## 36.4 death and arrest
A death drops the gun in your hand (60 s, anyone can take it, then it's gone) and the server revokes it; an arrest
takes every carried gun but melee and the server revokes the ones you own that aren't in a locker. Notes:
`docs/handoff/death-weapons.md`.

## Known gaps
- Accounts that played before 36.1 lose the free guns their save held (no grandfathering: an old save can't be told
  from a faked one). They keep their money.
- ~~The respawn still tops up ammo of owned guns to half the starting amount for free~~ 36.4: signed in, in free
  roam, the respawn gives no kit and no top-up (`death-weapons.js noFreeKit`).
- The Tactical Belt (grenades.js) is still taken free; refills cost (33.4).
- The 3D shop interior still has its "EVERYTHING FREE" boards and FREE tags (true for guests).
- `/api/admin/reset-player` clears the save but not `owned_weapons` (worker/admin.js not in this lane).
- Gate: `check:gunsowned` (plus `check:prices`, `check:save`).

# Online 36.2: carry limit (A-carry, a/online-36-2)

Signed in: 6 weapons on you, one per slot. Guests: no limit (PLAN.md "Guest play ... plays exactly like today's game").

## Slots (`src/game/carry-limit.js` `CARRY_OF`)
| Slot | Weapons |
| --- | --- |
| Melee | baseball bat, battle axe (fists are always there and take no slot) |
| Pistol | pistol, revolver |
| SMG | SMG |
| Shotgun | shotgun |
| Rifle | assault rifle, sniper rifle |
| Heavy | rocket launcher |
A weapon added later without a line in `CARRY_OF` is guessed from its stats (`carrySlot`). The Tactical Belt
(grenades, knife, grenades.js) isn't in `WEAPONS` and never counts.

## How it works
- "On you" is still `pl.inv[id].owned`. `carryActive()` = signed in (`guns-owned.js signedIn`, tests can set
  `carryRule.force`) and not bypassed: iamgod (`godOn`) or any running minigame (`actCur`; deathmatch, royale, heist
  and bounty hand out loadouts and activity.js puts your guns back after).
- `carryBlocker(id)`: the other weapon in id's slot, or null. Every place that gives a weapon checks it:
  - street pickups (`20-weapons.js updatePickups`): on foot it offers a swap (`carryOffer`); the prompt (weapon-drop
    `dropPrompt`) says "E — SWAP YOUR PISTOL FOR THE REVOLVER · WALK AWAY TO KEEP IT"; E (`pickupKey`) drops yours
    (`dropToGround`) and hands you the new one. From a car the pickup is left ("PISTOL SLOT TAKEN").
  - a gun on the ground (`weapon-drop.js take`): E swaps, the prompt says so; yours goes down where you stand.
  - the gun shop (`gunshop.js slotRoom`, from `buyGun` / `handOver`): your old gun is put away if the server has it as
    yours (`stowGun`: off you, rounds kept in `stash`, TAKE · YOURS hands it back with them), else (a pickup, a
    minigame's) it's left on the shop floor. Rows carry `swaps` ("SWAPS YOUR PISTOL" in GunShopMenu.jsx).
  - `syncOwnedGuns` (sign-in): strips guns you don't own first, then hands back owned guns only into free slots.
- `enforceCarry(now)` each frame (20-weapons `updateCombat`): anything over one a slot is trimmed. Kept first: the
  gun in your hand, then the one you've had longest, then one the loaded save has, then one you own. Trimmed guns
  you own are stowed; others (iamgod's, the free kit's, a pickup's) are gone. Covers iamgod off, a minigame ending,
  the respawn kit (14-law-loop.js hands out the pistol even when you carry the revolver), a load. A message only for
  guns you had over a second ("ONE WEAPON PER SLOT · SNIPER RIFLE GONE").
- The wheel: `wheelState().slots` (`carrySlots()`: label, weapon number, name, rounds, `more` when a guest carries
  several) drawn by `WeaponWheel.jsx`. `items` stays by weapon number (the pause menu's loadout list picks by index).
  The wheel itself isn't opened in play since R15 (TAB is a quick swap); number keys and Q still go by the holster
  places (holsters.js), unchanged.

## For 36.3 / 36.4
- 36.3 is built: `docs/handoff/lockers.md`. A gun in a locker is owned but neither carried nor "put away"
  (`guns-owned.js` `inLocker`; `ownedFree` = owned and not in a locker is what the shop, the respawn kit and the carry
  limit now go by).
- Lockers: a stowed gun is "owned, not carried" (`ownsGun(id) && !pl.inv[id].owned`), its rounds in `stash[id]`
  (`takeStash`). A locker can take those, and `stowGun(id)` puts a carried gun away.
- Death: `dropToGround(id)` lays a weapon at your feet with its rounds (others can pick it up), no hand motion.

## Known gaps
- Stowed rounds live in memory only: after a reload a stowed gun comes back at the shop with a fresh box.
- Number keys and Q still go by the four holster places, so with three long guns (shotgun, rifle, heavy) one of them
  is reached through the carry panel (L) or by picking it in the pause menu, as before 36.2.
- Gate: `check:carry` (plus `check:gunsowned`, `check:drop`, `check:holsters`).
