# Stage 36: Weapons and locker (4 parts)

Goal (PLAN.md, "Weapons and the locker"): guns are bought, carried and can be lost; the home locker is safe. Guests
keep today's free gunshop. Stage gate: `check:locker`.

## 36.1 Gunshop prices, ammo and armour
- Depends on: 33.4.
- Files: `worker/prices.js` (weapon prices), `src/game/gunshop.js`, `src/ui/GunShopMenu.jsx`, `scripts/check-prices.mjs`.
- Build: pistol $800-2,500, SMG $4,000-8,000, shotgun $3,000-6,000, rifle $9,000-15,000, sniper $20,000, launchers
  and heavy $40,000-60,000; ammo sold separately; body armour $1,000. Weapons owned are saved on the server (31.4).
- Checks: buying charges the right price and saves ownership; guest still free.
- Built (A-guns, `a/online-36-1`): prices in `worker/prices.js` `GUNS` (pistol $1,200, revolver $2,200, SMG $5,500,
  shotgun $4,000, assault rifle $12,000, sniper $20,000, rocket launcher $50,000; melee free). Bought once (reason
  `weapon`), recorded in `owned_weapons` (migration 11, `armory()`); `/api/load` gives back only owned guns (plus
  melee), `/api/guns` lists them. Signed in: a new account carries no guns, no take-all, the respawn kit is only your
  own guns; pickups, police drops, minigame loaners and iamgod guns are session only. Guests unchanged. 36.2-36.4 can
  use `armory().grant/revoke` (mission pickups, confiscation). Gate `check:gunsowned`; notes
  `docs/handoff/guns-owned.md`.

## 36.2 Carry limit
- Depends on: 36.1. Beside: 36.3.
- Files: `src/game/20-weapons.js`, `src/ui/WeaponWheel.jsx`, `scripts/check-locker.mjs`.
- Build: 6 weapons on you, one per slot (melee, pistol, SMG, shotgun, rifle, heavy); throwables counted separately.
  Picking up a 7th asks to swap.
- Checks: the 7th is refused or swapped.
- Built (A-carry, `a/online-36-2`): signed-in players only (PLAN.md keeps guest play as today). Slots: melee (bat,
  axe), pistol (pistol, revolver), SMG, shotgun, rifle (assault rifle and sniper rifle), heavy (rocket launcher); fists
  take none; the Tactical Belt (grenades, knife) never counts. A street pickup or a gun on the ground whose slot is
  taken asks first (E swaps, walking away keeps yours); the gun you give up lies on the ground with its rounds
  (`weapon-drop.js` `dropToGround`, for 36.4 too). The gun shop puts your old gun away if it's yours (owned, not
  carried: TAKE · YOURS hands it back with its rounds; 36.3 lockers can store it: `carry-limit.js` `stowGun`/`stash`)
  or leaves a pickup on the floor. iamgod and a running minigame bypass the limit; when they end, and after the
  respawn kit or a load, `enforceCarry` trims to one a slot. The wheel's state lists the 6 slots. Gate `check:carry`
  (the plan's `check:locker` name is left to 36.3); notes `docs/handoff/guns-owned.md`.

## 36.3 Lockers
- Depends on: 34.3 (homes), 36.1.
- Files: `worker/lockers.js` (table `lockers`), `src/game/locker.js`, `scripts/check-locker.mjs`.
- Build: 2-12 slots by home tier, one weapon with its ammo per slot; each home's locker is separate; cheat weapons
  (the iamgod loadout) can't be stored and vanish when cheats go off; mission pickups are yours and can be stored.
- Checks: store, take, full locker refuses, cheat weapon refused.
- Built (A-locker, `a/online-36-3`): `worker/lockers.js` (table `lockers`, migration 12) and `src/game/locker.js`.
  Slots by tier: motel 2, apartment 4, house 6, villa 8, mansion 12 (`property-data.js` `locker`). The locker stands
  beside each owned home's door (the interiors of 34.2/34.5 aren't live yet; move `spotsFor` to the vault room's
  lockers when they are); E opens a panel: Store from your carried guns or guns put away at the gun shop, Take, or
  Swap when the carry limit has that slot filled by a gun of yours. The server checks ownership (`owned_weapons`),
  one locker per gun, the iamgod flag, the slot count and a per-gun rounds cap. Mission pickups: no mission records
  a gun as yours yet, so only owned guns can be stored (a mission that grants one with `armory().grant(uid, gun,
  "mission")` makes it storable). A gun in a locker isn't given back on load, by the shop or by the respawn kit.
  Gate `check:locker` (the 36.4 stage-gate cases go into it later); notes `docs/handoff/lockers.md`.

## 36.4 Death and arrest weapon rules
- Depends on: 36.2.
- Files: `src/game/14-law-loop.js`, `src/game/weapon-drop.js`, `scripts/check-locker.mjs`.
- Build: on death drop the weapon in your hand (others can pick it up for 60 s) and lose 50% of carried ammo; on arrest
  police take every carried weapon except melee.
- Checks: `check:locker` stage gate (buy, store, die: locker still full; arrest removes carried guns; cheat loadout
  can't be stored).
- Built (A-death, `a/online-36-4`): signed in, free roam only (guests and minigames unchanged). Death: every carried
  gun keeps half its rounds; the gun in your hand drops where you fell for 60 s (you or a friend online can take it:
  E asks the dropper's game, the first one gets it as a street pickup), then it's gone. The dropped gun is lost (PLAN:
  "Everything else stays with you"): `/api/loss { hand }` revokes it. Arrest: the police take every carried gun but
  melee; `/api/loss { guns }` revokes the ones you own that aren't in a locker (`Lockers.holds`). Both once per event
  id (table `weapon_losses`, migration 13), recorded even when no Cash was lost; a second report is refused
  (`armsAgain`). The respawn gives no free kit or top-up any more (signed in). iamgod: only guns carried before it
  are reported. Fix: cash messages between players used `t`, which netDirect overwrote, so they never arrived; now
  `c`. `src/game/death-weapons.js`, `weapon-drop.js` (`dropOnDeath`, friend pickup), `worker/losses.js`
  (`weaponLoss`). Gate `check:locker` (36.4 cases); notes `docs/handoff/death-weapons.md`.
