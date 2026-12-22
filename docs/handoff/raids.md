# Raids and security: the server API (contract for the game side)

Mounted in the World (`a/raids-server`, A-raidserver, Dec 22): `RAIDS_SCHEMA` is migration 17, `SECURITY_SCHEMA`
(`worker/property.js`) migration 18. Every route is `POST`, JSON body with `token` (or `Authorization: Bearer`),
signed-in accounts only (`401 { ok: false, error }` otherwise). Answers are `{ ok: true, ... }` or
`{ ok: false, error, ... }` with an HTTP status (400/402/403/404/409). `id` is always a home id from
`src/game/property-data.js` (`house-orchard`, `villa-…`, `mansion-vista`). Times are World-clock ms (compare with the
`now` that `/api/raid/state` returns, not the browser's clock). The server never takes an amount, price, time or
duration from the browser.

## Raids (`worker/raids.js`, `Raids.handle`)

| Route | Body | Answer |
|---|---|---|
| `/api/raid/state` | `{ id }` | `{ ok, id, guarded, price, owner (name or null), mine, ownerOnline, level (1-3), kitCost, hasKit, canBuyKit, kitError, canStart, startError, shieldUntil, lockUntil, bannedUntil (0 = none), raid (view or null), now }`; a home that isn't guarded: `{ ok, id, guarded: false }` |
| `/api/raid/state` | `{}` | `{ ok, raids: [view], pendingCash }`: raids I'm in (as raider or owner) |
| `/api/raid/kit` | `{ id }` | `{ ok, propertyId, cost, boughtAt, cash, bank }` (reason `breach_kit`, 2% of the price, Bank first). Refused (`ok: false`, `error`, `until?`): not guarded / no owner / your own / cheats on (403, `cheats`) / owner offline / under raid / 24 h shield / 1 h lock / 2 h ban / kit already held (`hasKit`: a retry never pays twice) / not enough money (402) |
| `/api/raid/start` | `{ id }` | `{ ok, raid: { propertyId, ownerId, raiderId, owner, price, kitCost, startedAt, level, defendAvailable } }`; the same raider again while it's on: `{ ok, again: true, raid: view }`. Needs: the kit (used up), the owner online, the full price in Cash + Bank, no shield/lock/ban, cheats off, fewer than 2 guarded homes. Turns passive off for both players |
| `/api/raid/alerts` | `{}` | `{ ok, alerts: [{ propertyId, raiderId, raider, price, startedAt, level, defendAvailable, captureMs }], pendingCash }`: the owner polls this (every ~5 s while online) |
| `/api/raid/defend` | `{ id }` | `{ ok, propertyId, defendAvailable: false }` once; again: `409 { ok: false, used: true }`. Owner only. The game puts the owner inside |
| `/api/raid/activity` | raider: `{ id, inside: true\|false }`; owner: `{ id, inRoom: true\|false }` | `{ ok, raid: view, ... }`; raider: also `didReset`, `remainingMs`. Raider: send every ~5 s (whether you're on the property). Owner: send when entering/leaving the office and every ~2 s while in it (contests the capture for 5 s per report). Over: `404 { over: true }` |
| `/api/raid/capture` | `{ id, inRoom: true\|false }` | raider only, about once a second while at the deed terminal: `{ ok, captured: false, contested, captureMs, progressPct, captureHoldMs }`; done: `{ ok, captured: true, propertyId, oldOwnerId, newOwnerId, securityResetTo: 1, newOwnerShieldUntil, buyout: { total, ownerBank, removed }, vault: { total, raiderCut, ownerCash }, locker: { toRaider, toMotel, overflow, overflowPayout }, impoundedCars }`; a retry after it: `{ ok, captured: true, already: true }`; failed at the end (money gone, 2 houses): `409 { ok: false, failed: true }` |
| `/api/raid/end` | `{ id, why: "died" \| "left" }` | raider only: `{ ok, status, failedLockUntil, raiderBannedUntil }` (`died`: 2 h ban for you on that house; both: 1 h lock on the house); already over: `{ ok, already: true, status }` |
| `/api/raid/spawn-cash` | `{}` | `{ ok, claimed, items: [{ propertyId, amount, reason }], cash, bank }`: the old owner's 90% of the vault, paid once (call at spawn; a second call claims 0) |

**view** (`raid` above; the raider and the owner): `{ propertyId, role: "raider"|"owner", active, status, level, raider,
owner, price, startedAt, defendAvailable, captureMs, captureHoldMs (60000), progressPct, ownerInRoom, contested, empty,
resetInMs }`. Anyone else sees only `{ propertyId, role: "other", active, status, level }`.

Rules the server applies: the capture clock is the World's clock between the raider's own capture pings, counted only
when they're at most 5 s apart (a gap or leaving the room pauses it, progress kept) and when the owner hasn't reported
`inRoom` in the last 5 s; the raider not reporting from the property (or reporting `inside: false`) for 2 minutes
resets the raid (a failed raid: 1 h lock), applied on any read; a raider's own `/api/loss` death during the raid ends
it as killed (2 h ban); `/api/home/sell`, emptying the vault and `/api/security/buy` are refused while a raid is on.

## Security levels (`worker/property.js`)

| Route | Body | Answer |
|---|---|---|
| `/api/security` | `{ id }` | owner only: `{ ok, id, level, paidUntil, lapsed, dailyUpkeep, guards, raid, levels: [{ level, label, installCost, dailyUpkeep, outsideGuards, cameras, alarm, heavyGunner, armoredDoors }] }` |
| `/api/security/buy` | `{ id, level: 1\|2\|3 }` | `{ ok, id, level, paid, paidUntil, dailyUpkeep, cash?, bank? }`; the level you have: `{ ok, already: true, paid: 0 }`; 1 switches off (nothing back). Refused during a raid and with cheats on |
| `/api/homes` | | each owned guarded home also has `security` (1-3, the level whose guards to spawn) and `raid` (true while under raid) |

Level 2 Patrol: 10% of the price, then 0.25% a day; Level 3 Fortress: 15%, then 0.5% a day (reasons `security`,
`security_upkeep`, Bank first). Upkeep is paid a day ahead, worked out on every read; a day the owner can't pay
switches the level off (back to 1). Selling or losing the house resets it to 1.

---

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
