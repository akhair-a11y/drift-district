# Stage 39: Guarded houses and raids (5 parts)

Goal (PLAN.md, "Guarded houses", "Raids and takeovers"): owned guarded houses defended by the owner's guards, daily
income, and raids that end in a buy-out. Raids only while the owner is online; old owner keeps 80% of the price; the
raider's vault cut is 10% (defaults until Abdallah answers). Stage gate: `check:raids`.

## 39.1 House guards and security levels
- Depends on: 34.4, 36 (stage).
- Files: `src/game/house-guards.js` (on the `mg-npc.js` enemy system; ask its owner on the board before editing it),
  `worker/property.js` (security level and upkeep), `scripts/check-raids.mjs`.
- Build: 4 guards in a house, 6 in a villa, 8 in a mansion, friendly to the owner and allowed friends; a 5-second
  "private property" warning, then they attack; armoured, accurate, call each other, twice street enemies' damage.
  Level 2 Patrol (+4 outside, 10% then 0.25% a day), Level 3 Fortress (cameras, alarm to the owner, a heavy gunner,
  armoured doors that need a breach charge; +15% then 0.5% a day); unpaid upkeep switches a level off.
- Checks: guards ignore the owner and attack a stranger after the warning; upkeep and switch-off.
- **Built (pure module, `G-39-1`, live `9dd91c0`)**: `src/game/house-guards.js` (zero DOM/Three imports: tiers 4/6/8
  from `property-data.js`, 2x street `gunman` damage, armoured/accurate, 5 s private-property warning, owner/friend
  ignore, call-for-help alerts, Level 2 Patrol / Level 3 Fortress costs and features, unpaid upkeep switch-off, outside
  explosive 25% damage, reset). Gate `check:houseguards`; notes `docs/handoff/house-guards.md`. Server routes in
  `worker/property.js` and `scripts/check-raids.mjs` wait on `A-income` releasing those files.
- **Built (server, A-raidserver, `a/raids-server`)**: `worker/property.js` `home_security` (migration 18), Level 2/3
  bought at 10% / 15%, upkeep 0.25% / 0.5% a day paid a day ahead from the World's clock, a day not covered switches
  the level off; `/api/security`, `/api/security/buy`; `/api/homes` adds `security` (the guards to spawn) and `raid`.
  Gate `check:raids`; contract `docs/handoff/raids.md`.
- **Built in the game (A-raidlive, `a/raids-live`)**: `src/game/house-guards-live.js` puts the pure rules on mg-npc
  gunmen near an owned guarded home (2 at the door, Level 2/3's 4 on the property line, the rest inside the home's
  inside, Level 3's heavy gunner by the office), friendly to the owner and friends, the 5 s warning then fire, standing
  down when you're clear, 25% from outside blasts; the security menu at the home's laptop (`/api/security*`,
  `RaidHud.jsx`). Gate `check:raidlive`; notes `docs/handoff/raid-live.md`.

## 39.2 Daily house income
- Depends on: 34.3 (vault). Beside: 39.1.
- Files: `worker/property.js`, `scripts/check-raids.mjs`.
- Build: each guarded house adds 1% of its price per real day to its vault, worked out from the wall clock.
- Checks: income over several days lands in the vault, capped by the vault limit.
- Built (A-income, a/online-39-2): `worker/property.js` `accrue` (1% of the list price a day, from the World's clock on
  every vault or homes read, fractional days in whole dollars, capped, no back pay while full), the vault's cash in
  `home_vaults` (migration 14), `/api/vault` and `/api/vault/move` (cash in/out, reasons `vault_deposit` /
  `vault_withdraw`); selling pays the vault out as `sale`; the cheat flag doesn't stop it. Server only until the vault
  screen is mounted. Gate `check:raids`; notes `docs/handoff/house-income.md`.

## 39.3 Raid start, breach kit and the fight in
- Depends on: 39.1.
- Files: `src/game/raids.js`, `worker/raids.js`, `scripts/check-raids.mjs`.
- Build: only while the owner is online; the raider has the full price in bank and cash and buys a breach kit from the
  fixer (2% of the price); the owner gets an alert and a one-time Defend button; explosives from outside the property
  line do 25% to guards; outside guards rush attackers; everyone leaving for 2 minutes resets the guards.
- Checks: no raid on an offline owner; rockets from outside can't clear the house; the reset.
- **Built (standalone, `G-39-3`, live `37ff5ec`)**: `src/game/raids.js` (`RAID_RULES`, `breachKitCost` 2%,
  `canStartRaid`, `createRaidFightState`, `useDefendButton`, `applyRaidDamage` 25% outside blast, `stepRaidEmptyReset`
  2 min), `worker/raids.js` (`RAIDS_SCHEMA`, `class Raids` tested against real `World`/`Property`/`Wallet`/`Passive`).
  Gate `check:raidflow`; notes `docs/handoff/raids.md`. Mounting `RAIDS_SCHEMA` in `worker/db.js` and `/api/raid/*`
  in `worker/world.js` (plus `"breach_kit"` reason in `worker/money.js`) waits on A's in-flight batch.
- **Built in the game (A-raidlive)**: E at someone else's board reads `/api/raid/state` and shows what a raid takes; E
  again buys the kit and starts it; the tracker's steps; the breach (lock or a Level 3 breach charge); the owner's alert
  with Defend (ENTER, once) into the house by the office (`src/game/raid-live.js`).

## 39.4 Office capture, buy-out, vault, locker and garage
- Depends on: 39.3.
- Files: `src/game/raids.js`, `worker/raids.js`, `worker/money.js`, `worker/lockers.js`, `worker/vehicles.js`.
- Build: hold the deed terminal 60 s with no defender in the room; the raider pays the list price (80% to the old
  owner's bank, 20% removed); security resets; the raider takes 10% of the vault, the old owner gets 90% as cash at
  next spawn; 2 random weapons to the raider, the rest to the old owner's motel locker (overflow sold at 50%); garage
  cars go to the impound lot, free to collect.
- Checks: two players raid an online owner start to finish; 80/20 and 10/90 splits exact in the ledger.
- **Built (standalone, `G-39-4`, live `77c2e13`)**: `src/game/raids.js` (`computeBuyoutSplit` 80/20,
  `computeVaultSplit` 10/90, `stepCaptureTerminal` 60 s uncontested, `planLockerTransfer` 2 random + motel + 50%
  overflow), `worker/raids.js` (`raid_pending_cash`, `recordCapture`, `completeTakeover`, `claimSpawnCash`,
  garage cars moved to impound `due=0`). Gate `check:raidflow` verifies exact ledger rows on real
  `worker-harness.mjs` World; notes `docs/handoff/raids.md`. Mounting into `worker/db.js` / `worker/world.js` waits
  on A's batch.
- **Built in the game (A-raidlive)**: the 60 s hold at the deed terminal with the server's capture pings (paused while
  the owner reports being in the office), the capture card with the server's numbers, the old owner's lost-house card
  and the 90% claimed once at every spawn; the vault screen mounted at the home's vault door (`/api/vault*`).

## 39.5 Cooldowns and protections
- Depends on: 39.4.
- Files: `worker/raids.js`, `scripts/check-raids.mjs`.
- Build: a raider killed can't hit that house for 2 hours; a failed raid locks it for 1 hour; a new owner is safe for
  24 hours; during a raid the owner can't sell or empty the vault.
- Checks: `check:raids` stage gate (all of the above).
- **Built (A-raidserver, taken over from stale `g/39-5`; `a/raids-server`)**: `raid_cooldowns` in migration 17
  (`RAIDS_SCHEMA` mounted with `/api/raid/*` in the World); the 2 h ban for a raider killed (their own death report or
  `/api/raid/end` `why: "died"`), the 1 h lock after any failed raid (left, 2-minute reset, money gone at the end), the
  24 h shield for a new owner (bought or captured); selling, emptying the vault and changing security refused during a
  raid. Gate `check:raids` (39.1-39.5 through the routes); contract `docs/handoff/raids.md`.
- **Built in the game (A-raidlive)**: killed / left / called off end the raid (`/api/raid/end`) with a card explaining
  the 2 h ban and the 1 h lock; boards show UNDER RAID, PROTECTED n H and NO RAIDS FOR n MIN; the vault screen says the
  vault stays shut during a raid.
