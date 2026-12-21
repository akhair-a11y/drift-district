# Stages 39.3–39.5 · Raids, capture, takeover, cooldowns and protections handoff

`G-39-3` (`37ff5ec`), `G-39-4` (`77c2e13`), and `G-39-5` (`g/39-5`) deliver the complete standalone client/shared pure rules and server-authoritative `Raids` engine (avoiding `worker/db.js` and `worker/world.js` while A's batch is in flight):

- `src/game/raids.js` — `RAID_RULES`, `breachKitCost`, `canStartRaid`, `createRaidFightState`, `useDefendButton`, `applyRaidDamage`, `stepRaidEmptyReset`, `computeBuyoutSplit`, `computeVaultSplit`, `stepCaptureTerminal`, `planLockerTransfer`.
- `worker/raids.js` — `RAIDS_SCHEMA` (`raid_kits`, `active_raids`, `raid_pending_cash`, `raid_cooldowns`) and `class Raids` (`buyBreachKit`, `startRaid`, `alertsForOwner`, `useDefend`, `noteActivity`, `endRaid`, `failRaid`, `protectNewOwner`, `cooldownsFor`, `recordCapture`, `completeTakeover`, `claimSpawnCash`, `isRaided`).
- `scripts/check-raidflow.mjs` — `npm run check:raidflow` gate tested against the real `World`, `Property`, `Wallet`, `Passive`, `home_vaults`, `lockers`, `owned_weapons`, `vehicles`, and `house-guards.js`.

## Verified behavior

### 39.3 (live `37ff5ec`)
- Offline owners cannot have a breach kit bought or a raid started against their house.
- Raider must hold the full list price in `cash + bank` to start a raid.
- Breach kit costs `2%` of the property list price (currently debited via existing `"fee"` ledger reason with source `raid_kit:<id>:<ts>`; add `"breach_kit"` during `world.js` mount), consumed on start.
- Outside patrol guards rush the attacker; passive mode turns off via `passive.raid(uid, "start")`; property sale and vault emptying lock via `prop.raidLock`; owner receives alert with one-time Defend button.
- Explosives fired from outside the property line deal `25%` damage (`outsideExplosiveMult: 0.25`).
- Everyone leaving for `2 minutes` (`120000 ms`) resets the guards, ends the raid, and frees `raidLock`.

### 39.4 (live `77c2e13`)
- Holding the deed terminal for `60 s` with zero defenders in the room completes takeover; defender presence pauses (`contested: true`).
- Raider pays the full list price (`home` ledger debit); **80%** goes strictly to the old owner's **bank** (`raid_buyout`), **20%** is removed from the economy.
- Security resets to level `1`; the house vault resets to `$0` for the new owner.
- Vault cash splits **10%** to the raider's cash (`raid_vault`) and **90%** stored in `raid_pending_cash` for the old owner at next spawn (`claimSpawnCash`, `raid_vault_owner`).
- Locker weapons: **2 random** go to the raider (`owned_weapons`, `how='raid'`), remaining fit into the old owner's `"motel"` locker, and overflow guns sell at **50%** (`GUNS[weapon]`) into the old owner's bank (`raid_locker_sale`).
- Registered garage cars at the raided property move to `state='impound'`, `home='impound'`, `due=0` (free to collect).

### 39.5 (`g/39-5`)
- Raider killed during a raid cannot hit **that house** for **2 hours** (`7200000 ms`, `raider_killed`).
- Any failed raid (including 2-minute empty reset) locks that house for **1 hour** (`3600000 ms`, `failed_raid`).
- A new owner is protected for **24 hours** (`86400000 ms`, `new_owner_shield`, set automatically on takeover and callable via `protectNewOwner` on purchase).
- During an active raid the owner cannot sell the house or empty its vault (`prop.raidLock`).

## Pending drop-in mount (after A's current batch lands)

1. In `worker/db.js`: import `RAIDS_SCHEMA` from `./raids.js` and append it as the next migration (bumping `scripts/check-worldwire.mjs` migration count accordingly).
2. In `worker/world.js`: instantiate `this.raids = new Raids(this.sql, now || Date.now, { prop: this.prop, wallet: this.wallet, passive: this.passive, isOnline })`, set `this.prop.raidLock = (id) => this.raids.isRaided(id)`, and mount `/api/raid/kit`, `/api/raid/start`, `/api/raid/alerts`, `/api/raid/defend`, `/api/raid/activity`, `/api/raid/capture`, `/api/raid/fail`, and `/api/raid/spawn-cash`.
3. In `worker/property.js`: call `raids.protectNewOwner(id)` on purchase of a guarded property once `A-income` releases `worker/property.js`.
