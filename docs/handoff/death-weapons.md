# Online 36.4: death and arrest weapon rules (A-death, a/online-36-4)

PLAN.md "Weapons and the locker" and "Death, arrest and fairness": a death drops the gun in your hand and costs half
your rounds; an arrest costs every gun you carry except melee. Guns in a home locker are always safe. Signed-in
players in free roam only (the same cases 33.5 charges Cash for: not in a minigame, a race or a race test drive).
Guests and minigames: exactly as before, no request.

## What players see
- **Wasted:** the gun in your hand falls where you died (in a car: by the car) and lies there 60 seconds, then it's
  gone. Every gun you carry keeps half its rounds (magazine and spare together, rounded down; the dropped gun too).
  The gun you dropped is no longer yours: the gun shop sells it to you again. You (after the respawn) or a friend
  online can pick it up in those 60 s; then it's a street pickup (works this session, never recorded as yours).
- **Busted:** the police take every gun you carry (pistol slot to heavy); your bat or axe stays. They're no longer
  yours: buy them again. Guns in a locker, and guns put away at the gun shop (36.2, not carried), are untouched.
- **Respawn:** no free kit and no free top-up any more (signed in, free roam): you walk out with what you carry.
- **iamgod:** its loadout is session only. On an arrest with it on, only the guns you carried before turning it on are
  reported (and taken); on a death the gun in your hand drops only if it's one of those; no rounds are halved. The
  loadout still can't be stored (36.3) and still vanishes when cheats go off (36.2).

## Ownership decision
The dropped gun is **lost**: PLAN.md says "Drop the one in your hand ... Everything else stays with you" and "Guns are
bought, carried on you, and can be lost". So the server revokes it (once per death), the same way it revokes the guns
taken on an arrest. Whoever picks it up has a street pickup (36.1 rule), not an owned gun.

## Server (`worker/losses.js`)
- `/api/loss` (33.5) also takes `hand` (death: the gun that dropped) or `guns` (arrest: every gun carried, at most 16
  ids). `Losses.loss` = `cashLoss` (33.5, unchanged) then `weaponLoss`.
- `weaponLoss`: only with the armory (`setArms(arms, holds, GUNS)`, called in `worker/world.js` after the lockers are
  built). The first report of an event id records it in `weapon_losses (user_id, kind, event_id, at, revoked)`
  (migration 13, `WEAPON_LOSSES_SCHEMA`) and revokes each named gun that is in `GUNS`, owned (`armory.owns`) and not
  in one of your lockers (`Lockers.holds`). The same event again: `armsAgain: true`, nothing revoked (even a gun you
  bought back since). Recorded whether or not Cash was lost (a $0 arrest still takes the guns). Answer adds
  `revoked: [...]` and `guns: [...]` (what you own now).
- The browser says what it carried; the server only ever takes away guns it has as yours, so a faked report can only
  cost the faker. A client that never reports keeps its guns (as with the Cash loss): the server can't see deaths.

## Client
- `src/game/death-weapons.js` (new): `weaponFate(kind)` changes what you carry and returns `{ hand }` / `{ guns }`;
  `fateWithArms(kind, cashFate)` (from `14-law-loop.js` `wasted()` / `busted()`) sends it with the Cash report
  (`give-cash.js cashFate(kind, arms)` -> `economy.js reportLoss(kind, killer, id, arms)`) and `weaponAnswer` puts the
  server's `guns` list into `guns-owned.js` (the guns being reported are forgotten right away, before the answer).
  `armsActive()` = signed in and free roam (`armsRule.force` for tests); `noFreeKit()` = that and the owned list known
  (`14-law-loop.js respawnPlayer` skips the kit loop). `stepDeathWeapons()` (from `updateLaw`) remembers what you
  carried while iamgod is off. `armsLog`: the last events (checks).
- `src/game/weapon-drop.js`: `dropToGround(id, at)` (a spot when you're in a car); `dropOnDeath(id, at, life)` marks the
  drop with `dieAt` (game time, `simNow`, so the wasted screen counts) and a number `nid`; `dropLeft(it)`; `stepDrops`
  removes it at 0. Friends: `dropNet` adds the `nid` as a 9th number for death drops; `peerDrops` keeps it
  (`p.drops[i].nid`, `taken`); `nearPeerDrop()`, `dropPrompt` and `pickupKey` offer it ("E — PICK UP SMG" or the 36.2
  swap line). E sends `{ op: "ask", n, w }` to the dropper; their `gunMsg` hands it to the first friend within ~4 m
  while it lasts (`{ op: "give", w, mag, res }`, removed from their ground) or answers `gone`; the taker's rounds are
  clamped (magazine size, 2,000 spare) and go through the same `receive` as a pickup from the ground (carry limit
  swap included). Messages ride the cash kind: `{ k: "cash", c: "gun", ... }` through `give-cash.js cashMsg`
  (`gunLink.send`, set by give-cash.js, so weapon-drop.js doesn't import 23-online.js). Hand drops (B) and swap
  drops stay local-only as before (friends see them, can't take them).
- Fix on the way: cash messages carried their kind in `t`, which `netDirect` overwrote ({ t: "d", to, ...o }), so the
  room server dropped cash-bag, bag-gone and gift messages between players. They now use `c` (`cashMsg` reads `c`, or
  `t` for a message handed in directly).

## Known gaps
- A friend's pickup has no crouch animation (the gun just arrives when the dropper's game answers).
- If the dead player leaves the room, their death drop goes with them (it lives in their game).
- Stowed rounds (36.2 stash) are still memory only.
- Gate: `check:locker` (36.4 stage-gate cases), plus `check:money`, `check:carry`, `check:gunsowned`, `check:drop`.
