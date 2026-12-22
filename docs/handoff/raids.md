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
| `/api/raid/alerts` | `{}` | `{ ok, alerts: [{ propertyId, raiderId, raider, price, startedAt, level, defendAvailable, captureMs }], trespass: [{ propertyId, at, who }], pendingCash }`: the owner polls this (every ~5 s while online). `trespass`: Fortress alarms on homes you own now, from the last 2 minutes (follow-ups, below) |
| `/api/raid/defend` | `{ id }` | `{ ok, propertyId, defendAvailable: false }` once; again: `409 { ok: false, used: true }`. Owner only. The game puts the owner inside |
| `/api/raid/activity` | raider: `{ id, inside: true\|false }`; owner: `{ id, inRoom: true\|false }`; anyone: `{ id, trespass: true }` (the Fortress alarm: `{ ok, alarm, at?, why?, limited? }`, see follow-ups) | `{ ok, raid: view, ... }`; raider: also `didReset` (then `outcome: "reset"`, `raid: null`), `remainingMs`. Raider: send every ~5 s (whether you're on the property). Owner: send when entering/leaving the office and every ~2 s while in it (contests the capture for 5 s per report). Over: `404 { over: true }` |
| `/api/raid/capture` | `{ id, inRoom: true\|false }` | raider only, about once a second while at the deed terminal: `{ ok, captured: false, contested, captureMs, progressPct, captureHoldMs }`; done: `{ ok, captured: true, propertyId, oldOwnerId, newOwnerId, securityResetTo: 1, newOwnerShieldUntil, buyout: { total, ownerBank, removed }, vault: { total, raiderCut, ownerCash }, locker: { toRaider, toMotel, overflow, overflowPayout }, impoundedCars }`; a retry after it: `{ ok, captured: true, already: true }`; failed at the end (money gone, 2 houses): `409 { ok: false, failed: true }` |
| `/api/raid/end` | `{ id, why: "died" \| "left" }` | raider only: `{ ok, outcome ("failed" or "raider_killed"), failedLockUntil, raiderBannedUntil }` (`died`: 2 h ban for you on that house; both: 1 h lock on the house); already over: `{ ok, already: true, outcome }` |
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
| `/api/security` | `{ id }` | owner only: `{ ok, id, level, paidUntil, lapsed, dailyUpkeep, guards, raid, levels: [{ level, label, installCost, dailyUpkeep, outsideGuards, cameras, alarm, heavyGunner, armoredDoors }], sale: { price, vault } }` (`sale`: what `/api/home/sell` pays now) |
| `/api/security/buy` | `{ id, level: 1\|2\|3 }` | `{ ok, id, level, paid, paidUntil, dailyUpkeep, cash?, bank? }`; the level you have: `{ ok, already: true, paid: 0 }`; 1 switches off (nothing back). Refused during a raid and with cheats on |
| `/api/homes` | | `now` (World clock); each owned guarded home also has `security` (1-3, the level whose guards to spawn), `raid` (true while under raid) and, for this viewer, `friend`, `shieldUntil`, `lockUntil` (the later of the 1 h lock and the viewer's 2 h ban), `bannedUntil` (0 = none) |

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

## Mounted (A-raidserver, `a/raids-server`, Dec 22)

- `worker/db.js`: `RAIDS_SCHEMA` is migration 17 (`active_raids` gained `level`, `inside_at`, `capture_at`,
  `owner_room_at`, `ended_at` before it ever shipped), `SECURITY_SCHEMA` (`home_security`, worker/property.js) 18;
  `check:worldwire` asserts 18 in order.
- `worker/world.js`: `this.raids = new Raids(sql, clock, { prop, wallet, passive, cheating, isOnline })`, where online is
  a session seen in the last 5 minutes (`ONLINE_MS`, as the leaderboards' crown); `prop.raidLock = isRaided`,
  `prop.onGuardedBuy = protectNewOwner` (the 24 h shield on a purchase too), `prop.cheating`. Routes as in the contract
  above; `/api/loss` with `kind: "death"` from a raider in a raid calls `raids.raiderDied` (the 2 h ban).
- `worker/money.js`: reasons `breach_kit` (Bank first), `security`, `security_upkeep` (Bank first), `raid_buyout` and
  `raid_locker_sale` (new `bankcredit` mode: straight into Bank), `raid_vault`, `raid_vault_owner` (Cash). `creditWallet`
  now goes through `wallets().change` (no direct ledger writes; the source makes each payment once-only).
- Server-side timers: the 2-minute empty rule is applied on every read of a raid (`Raids.live`), so a raider who closes
  the game can't keep a house locked; the capture clock is the World's clock between capture pings (`RAID_NET`:
  counted only when pings are at most 5 s apart; the owner's office report contests for 5 s).
- Takeover extras: the vault's income is worked out up to the moment first (39.2 `accrue`); `owned_properties.price`
  becomes the list price the raider paid; the guns that go to the raider or are sold stop being the old owner's in
  `owned_weapons`; a raid-impounded car (`due = 0`, `home = 'impound'`) is free at `/api/car/release` and gets the
  old owner's biggest garage with room (else the motel's). Before the first write it checks the raider's money and
  2-house limit (`MAX_GUARDED`); either missing fails the raid (1 h lock).
- One raider account per raid (the one who bought the kit and started it): friends can help in the fight in the game,
  but the server tracks that raider's reports. Client trust: where a player is (on the property, in the office) is the
  browser's word, as for every fight in the game; times, amounts and outcomes are the server's.
- Gate: `npm run check:raids` (stage gate, 39.1-39.5 through the routes); `check:raidflow` keeps the engine checks.

## Follow-ups (A-raidfollow, `a/raids-follow`, Dec 22)

Details in `docs/handoff/raid-follow.md`.
- `/api/homes`: `now`, and per owned guarded home for the viewer `friend` (the owner's `car_friends` list),
  `shieldUntil`, `lockUntil`, `bannedUntil` (`Raids.boardInfo` through `Property.raidBoard`, set in the Raids
  constructor). The game reads these instead of polling `/api/raid/state` for each board.
- The Fortress alarm: `/api/raid/activity { id, trespass: true }` (Level 3, an owner, no raid, not the owner or a
  friend) records an alarm within `TRESPASS` (1 a minute per house, 5 minutes per stranger, shown 2 minutes; kept in
  `raid_cooldowns` scopes `trespass` / `trespass_house`); `/api/raid/alerts` gives the owner `trespass`.
- `/api/security` quotes the sale (`sale: { price, vault }`); `/api/home/sell` still refuses during a raid.
- A friend on the list is not kept from raiding (an owner can't make rivals raid-proof by adding them).
