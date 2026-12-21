# Mission pack 1: store holdups, assassination contracts, car export orders (online plan 37.4)

Branch `a/online-37-4` (A-pack1). Gate `check:pack1` (in `check:all` after `check:robbery`).

## Files
- `src/game/missions/data/pack1.js` (pure, shared with the server; its one import is the 35.1 catalogue
  `vehicle-values.js`): `HOLDUP` + `STORES`, `CONTRACT` + `CONTRACTS` + `METHODS`, `EXPORT` + `EXPORT_ORDERS`,
  `exportPay`, `exportCondition`, `exportLoot`, and the nine jobs `PACK1_MISSIONS` (registered at the bottom of
  `catalogue.js`).
- `src/game/missions/holdup.js` (`registerHoldups`), `assassination.js` (`registerContracts`), `export.js`
  (`registerExports`): the runs, one activity per job id. `minigames.js` loads them with a dynamic import after the
  robbery houses (a static import would load their dependencies earlier at start-up and shift the seeded headless
  runs, as 37.3 found). Nothing builds three.js objects at load time.
- `scripts/check-pack1.mjs`: the gate. `scripts/check-contacts.mjs` counts pack 1 as real jobs (one line).
- No server change: `worker/missions.js` already does per-store holdups (`respawn`), the method bonus (`bonuses`),
  the briefcase and $50 steps (`lootStep`) and the caps.

## The jobs
| Job (id) | Contact | Rep | Pay (crew, before +25%/player) | Loot | Min / max time | Cooldown |
| --- | --- | --- | --- | --- | --- | --- |
| Holdup: 24/7 on Pike Row (`hold-pike`) | gang boss (Dez Holloway) | 1 | $500-$2,000 | the bag, till $1,500 | 30 s / 10 min | 10 min, store 15 min |
| Holdup: 24/7 by the Arcade (`hold-arcade`) | gang boss | 1 | $500-$1,700 | till $1,200 | 30 s / 10 min | 10 min, store 15 min |
| Holdup: Eastgate 24/7 (`hold-eastgate`) | gang boss | 1 | $500-$2,500 | till $2,000 | 30 s / 10 min | 10 min, store 15 min |
| The Ledger Man (`hit-ledger`) | broker (Elliot Crane) | 2 | $5,000-$6,000, x1.25 melee | briefcase $1,000 | 90 s / 20 min | 25 min |
| The Night Courier (`hit-courier`) | broker | 2 | $8,000-$9,000, x1.25 from a car | briefcase $1,000 | 90 s / 20 min | 25 min |
| The Harbour Broker (`hit-harbour`) | broker | 2 | $11,000-$12,000, x1.25 no alarm ($15,000 top) | briefcase $1,000 | 90 s / 20 min | 25 min |
| Export order: a sedan (`export-sedan`) | car exporter (Rosa Quintero) | 1 | up to $4,000 (25% of $16,000) | pay x condition | 60 s / 20 min | 20 min |
| Export order: an SUV (`export-suv`) | car exporter | 1 | up to $5,600 (20% of $28,000) | pay x condition | 60 s / 20 min | 20 min |
| Export order: a muscle car (`export-muscle`) | car exporter | 2 | up to $12,750 (15% of $85,000) | pay x condition | 60 s / 20 min | 20 min |

Crew: holdups and exports 1-2, contracts 1-4. Export pay: `payout.min` 0, `payout.max` = `limits.maxLoot` =
`exportPay(model, share)` (whole $50s, down); a delivered car reports `exportLoot`: the first 5 points of damage
free, then 1.5% of the pay a point, never under a quarter; a wreck can't be delivered.

## Store holdup (holdup.js)
- **Where:** the built map's 24/7 convenience-store lots on the Neon Mile (`WORLD.parcels` of kind `venue` that
  world-build.js builds as `convenience`; `STORES[].near` picks the lot), turned to their road the way world-build.js
  does. The door is under the canopy; the start circle (`HU.startR`) out front, clear of the lot, on open ground.
- **Inside:** a 10 x 8 m box shop (`makeRoom`: shelves, a fridge, the counter, the till) built once, the first time a
  run starts there, at `HOLDUP.skyY` (400 m) + 12 m x index above its lot; solids and decks only on during a run. E at
  the door takes you in and out (each player moves themselves).
- **The clerk** (an mg-npc `gunman` ped behind the counter with this file's step): covered (a gun in hand, within
  `HOLDUP.aimR` 7.5 m, facing them within 0.45 rad, or the camera on them) they fill the bag at till / `fillSec` a
  second; stop covering them for more than `aimHold` (0.6 s) and they stop. The silent alarm goes the moment they
  start. Fight back: rolled once per run (`fight` chance by store): at 30-70% of the till they come up shooting; a
  clerk who's hurt fights back too. Signed in, you need a gun you own (36.1), as anywhere.
- **The bag:** E at the counter takes it as it is (whole $50s) and the clerk stops; full, they hand it over. Clerk
  down: E at the till (3 s) takes the bag and half of what's left in the drawer.
- **Out:** the alarm's stars (`stars`, 1-2 by store) as each player steps out; lose them: won (`missionLoot` = the
  bag). Lost: time up, the leader down. Leaving mid-job fails it (no pay, no cooldown).
- Online: the leader's game owns the store (`hostNet`); friends send `{ k: "mg", hu: 1, a: "aim" | "take" | "till" }`
  and report [inside, stars].

## Assassination contract (assassination.js)
- **Where:** each contract's target stands at a sidewalk spot by a built place (`near`: a `WORLD.sites` id) or walks
  back and forth between street corners (`route` offsets, each snapped to an open sidewalk by its road; two that land
  on the same corner count once). The broker's contact (the start circle) is a sidewalk 85-110 m off, away from the
  other activities' places.
- **The squad** (mg-npc peds with this file's step; the host runs them, friends see and shoot them through
  `showHostEnemies`): the target (a `thug` at 35% health: one good hit kills) and `guards` gunmen (+1 per extra crew
  member, at most 5) at its side. The GPS follows the target.
- **The alarm:** a squad member hurt and still standing, a guard down, or a player in front of one of them (within
  3.5 m, or 14 m holding a gun; a meter fills) sets it off. Then the guards fight (clear line, bursts, leashed to the
  target) and the target runs for a street spot 150 m off; if it gets there the contract fails.
- **The kill:** 1 star for everyone within 120 m (2 if the alarm was on). The method (`S.mf`): `quiet` no alarm
  before it; `melee` the leader's own blow (credited "me") on foot with a melee weapon or fists; `car` the leader in a
  vehicle within 20 m. Then the briefcase lies by the body: E within 2.2 m (anyone; friends send `as: 1, a: "case"`).
  Won once the leader is 60 m clear and nobody has stars. `missionLoot` = briefcase, `missionFlags` = [method].

## Car export order (export.js)
- **Where:** three bays side by side, 8 m apart, on open ground 3-14 m from a road in the docks (found once from
  `EXPORT.near`), one per order; each bay is the order's start circle and drop-off.
- **The run:** the GPS shows the nearest parked car of the model still in its spot (24-parked.js), else find one in
  traffic. A car counts (`fitsOrder`): a street car (`car-register.js isStreet`) of the model, not your own
  registered car, not a cheat car or a friend's. It's marked `mission` while you have it (no registering it). Stopped
  in the bay (under 3 m/s): delivered at its health, you're put out by the bay and the car is disposed. The car you
  took wrecked: failed. Friends deliver with `{ k: "mg", ex: 1, a: "deliver", h }`.

## Guests
Every job plays for fun: no pay, no API call (the bridge does nothing for guests; no local prize either).

## Not done / next
- Map icons for the stores, the broker's contacts and the bays wait for `gps.js` (C-signs); they show as activity
  markers (and in the GPS list under Activities).
- A friend's kill counts for the contract, but the melee and car bonuses only for the leader's own blow (a friend's
  game would have to report its weapon); `quiet` works for anyone.
- No hands-up animation for the clerk (they duck: `hunch`); the clerk doesn't press a visible alarm button.
- Export orders are fixed (three models); rotating orders or a super car order at a lower share could come with 38.
- The 37.8 rule "fails only when the whole crew is down" isn't applied: the leader down ends a run (37.5's bridge).
- Only the three Neon Mile 24/7s; the gas station kiosk (`gas` site) and more stores could be added as data.
