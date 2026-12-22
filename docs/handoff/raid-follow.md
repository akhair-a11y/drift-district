# Stage 39 follow-ups: friend flag and raid times on the homes list, the Fortress alarm, selling from inside, free impound (A-raidfollow)

Branch `a/raids-follow` (on stage 39, live at 6536699). The server still decides everything: ownership, money, who is a
friend, the shield / lock / ban times, whether an alarm counts. The browser asks and shows. Gates: `check:raids` (server,
through the routes) and `check:raidlive` (the real game headless against the real World).

## What players see

- **Boards without polling.** The board on someone else's guarded home shows PROTECTED n H (a new owner's 24 h),
  NO RAIDS FOR n MIN (a failed raid's 1 h lock) and, on your own screen only, YOU CAN'T RAID IT FOR n MIN (your 2 h ban
  after you were killed raiding it), straight from `/api/homes`. The game no longer reads `/api/raid/state` every 30 s
  for each board within 45 m; it still reads it when you press E at the board (the raid prompt).
- **Friends.** Players on the owner's allowed list (the garage's "Friends who may drive your cars", `car_friends`) get
  the server's `friend` flag: the guards stand on their posts and ignore them, and the front door says E — GO INSIDE.
  A friend can still raid the house (E at the board shows "You're on <owner>'s guest list. Raid …? E again to start"),
  and during that friend's own raid the guards treat them as any raider. Reason: an owner must not be able to make
  rivals raid-proof by adding them to the list.
- **The Fortress alarm.** A stranger on a Level 3 Fortress's property (no raid on it) is spotted by the cameras ("A
  SECURITY CAMERA HAS YOU"); their game tells the server and, when the server counts it, they see "THE ALARM WENT OFF ·
  THE OWNER KNOWS YOU'RE HERE". The owner, wherever they are, gets "SOMEONE IS AT YOUR HOUSE · <home>" and a card
  (their cameras caught <name> on the property; the alarm stays quiet for a minute). Not for the owner, friends, Level 1
  or 2 homes, or during a raid (the raid alert covers it). A card already up (a raid's, a sale's) isn't replaced: the
  flash still tells.
- **Selling from inside.** The laptop's menu (E — SECURITY) has "Sell this home": Sell… reads `/api/security` and shows
  the confirm: sale price (50% of what you paid), vault payout, the total to your cash, "The guards and the security
  level go with the house", **Sell for $X** and **Keep it**. Sell goes through `/api/home/sell`; you're put out at the
  front door with the "SOLD · <home>" card. During a raid the line reads "You can't sell a house while it's being
  raided." and there's no Sell button; if the game hadn't heard of the raid yet, the server's read or the sale itself
  refuses with the same words, and nothing is paid.
- **Raid-impounded cars.** A car that went to the impound lot because its house was taken in a raid (`due = 0`) shows
  in the garage as "impounded after a raid: free at a police station"; at the station the prompt says "E — GET YOUR
  <CAR> BACK (FREE)" (such a car is offered before a paid one) and collecting it flashes "FREE · YOUR <CAR> IS IN THE
  LOT". The server's refusals for taking it out of a garage or calling it say "free: its house was taken in a raid"
  instead of "$500".

## Contract changes (server)

| Where | Change |
|---|---|
| `/api/homes` | top level `now` (World clock ms). Each owned guarded home adds, for this viewer: `friend` (on the owner's `car_friends` list; false for the owner, strangers and signed-out reads), `shieldUntil` (new owner's 24 h), `lockUntil` (the later of the failed-raid 1 h lock and the viewer's own 2 h killed-raider ban), `bannedUntil` (that ban alone); 0 = none. Homes for sale and safe homes have none of these. |
| `/api/raid/activity` | `{ id, trespass: true }` from anyone: the Fortress alarm. Answers `{ ok, alarm: true, at }` when it counts, else `{ ok, alarm: false, why: "unowned"\|"owner"\|"friend"\|"raid"\|"level", limited?: true (why "repeat" or "house") }`; a home that isn't guarded: `400`. Other bodies work as before. |
| `/api/raid/alerts` | adds `trespass: [{ propertyId, at, who }]`: alarms on homes you own now (from after you bought them), from the last 2 minutes, oldest first. The game shows each `(propertyId, at)` once. |
| `/api/security` | adds `sale: { price, vault }`: what `/api/home/sell` would pay now (half of what you paid; the vault's cash, its income worked out first). |
| `/api/car/out`, `/api/car/call` | the impound refusal names the cost: `$500`, or "free: its house was taken in a raid" for `due = 0`. |

Rate limits (`TRESPASS` in `worker/raids.js`): one alarm a minute per house (`houseGapMs`), the same stranger once per
5 minutes per house (`repeatMs`), shown to the owner for 2 minutes (`showMs`). Kept in `raid_cooldowns` (scopes
`trespass`, user = the stranger, until = alarm + 5 min; `trespass_house`, user 0, until = alarm + 1 min); expired rows are
deleted when the next alarm is written. No new table, no migration. The game also sends at most one report a minute per
house. Where a player stands is the browser's word (as for every fight); the limits keep a false report from flooding
the owner, and an alarm never touches money.

Wiring: `Property.raidBoard` (default `() => null`) is set by the `Raids` constructor to `boardInfo(uid)` (one read of
the cooldowns and one of `car_friends` for the whole list). No change to `worker/world.js` or `worker/db.js`.

## Files

- `worker/raids.js`: `TRESPASS`, `isFriend`, `boardInfo`, `trespass`, `trespassFor`; `handle` routes `trespass: true`
  and adds `trespass` to alerts; the constructor sets `prop.raidBoard`.
- `worker/property.js`: `list` (the viewer fields, `now`), `saleQuote`, `security` (`sale`), `raidBoard` hook.
- `worker/vehicles.js` (A-register's file, `Claim-OK` trailer): `impoundCost` in the two refusal messages.
- `src/game/property-signs.js`: rows carry the times (turned into the browser's clock with the list's `now`), `friend`,
  `bannedUntil`, `cool` (the server sent them); `boardNote` YOU CAN'T RAID IT FOR.
- `src/game/raid-live.js`: `askSell` / `cancelSell` / `confirmSell` / `SELL_RAID`, `guardEvent` (on `LV.onEvent`),
  the trespass part of `pollAlerts`, `stepBoards` skips rows with `cool`, `noteState` keeps the ban, friends can raid,
  `settleChecks` ignores a sold home; `raidState().menu` has `sell` and `raided`.
- `src/game/house-guards-live.js`: `friendlyTo` is false for a friend during their own raid on that house.
- `src/ui/RaidHud.jsx`: `SellHome` in `SecurityMenu` (new props `sell`, `raided`, `onSell`, `onConfirmSell`,
  `onCancelSell`).
- `src/game/owned-cars.js` (A-owncar's file, `Claim-OK` trailer): `freeImpound`, `impounded()`, the free texts.
- Checks: `scripts/check-raids.mjs` (the follow-ups block), `scripts/check-raidlive.mjs` (board, friend, alarm, impound,
  sell, HUD parts).

## Not done / next

- The crew half of "friend": the server has no lasting crew (only a mission's), so `friend` is `car_friends` alone; the
  game still treats the owner in your crew right now as friendly (`friendlyTo`).
- The alarm is local to the stranger's game (as the guards are): a second stranger in the same moment sends their own
  report, which the server counts within its limits.
- Apartments and the motel still have no inside, so selling them is still only from the property list.
