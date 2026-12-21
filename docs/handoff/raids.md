# Stage 39.3 · Raid start, breach kit, and fight-in handoff

`G-39-3` (`g/39-3`) delivers the client/shared pure rules and server-authoritative `Raids` engine as standalone modules (avoiding `worker/db.js` and `worker/world.js` while A's batch is in flight):

- `src/game/raids.js` — `RAID_RULES`, `breachKitCost`, `canStartRaid`, `createRaidFightState`, `useDefendButton`, `applyRaidDamage` (auto-detects outside property line for `0.25x` explosive cap), `stepRaidEmptyReset` (`2 min` reset via `house-guards.js` `resetHouseGuards`).
- `worker/raids.js` — `RAIDS_SCHEMA` (`raid_kits`, `active_raids`) and `class Raids` (`buyBreachKit`, `startRaid`, `alertsForOwner`, `useDefend`, `noteActivity`, `endRaid`, `isRaided`).
- `scripts/check-raidflow.mjs` — `npm run check:raidflow` gate tested against the real `World`, `Property`, `Wallet`, `Passive`, and `house-guards.js` modules.

## Verified behavior

- Offline owners cannot have a breach kit bought or a raid started against their house.
- Raider must hold the full list price in `cash + bank` to start a raid.
- Breach kit costs `2%` of the property list price (currently debited via existing `"fee"` ledger reason with source `raid_kit:<id>:<ts>` to avoid touching `worker/money.js` mid-batch; add `"breach_kit"` during the `world.js` mount), consumed on start.
- Starting a raid dispatches outside patrol guards to rush the attacker, turns passive mode off for both players via `passive.raid(uid, "start")`, locks property sale and vault emptying via `prop.raidLock`, and queues an owner alert with a one-time Defend button (`useDefend`).
- Explosives fired from outside the property line deal `25%` damage (`outsideExplosiveMult: 0.25`).
- Everyone leaving for `2 minutes` (`120000 ms`) resets the guards, ends the raid, and frees `raidLock` + calls `passive.raid(..., "end")` (starting the 5-min passive cooldown).

## Pending drop-in mount (after A's current batch lands)

1. In `worker/db.js`: import `RAIDS_SCHEMA` from `./raids.js` and append it as the next migration (and bump `scripts/check-worldwire.mjs` migration count accordingly).
2. In `worker/world.js`: instantiate `this.raids = new Raids(this.sql, now || Date.now, { prop: this.prop, wallet: this.wallet, passive: this.passive, isOnline })`, set `this.prop.raidLock = (id) => this.raids.isRaided(id)`, and mount `/api/raid/kit`, `/api/raid/start`, `/api/raid/alerts`, `/api/raid/defend`, and `/api/raid/activity`.
