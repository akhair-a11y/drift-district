# Online 33.1 server accounting

C-money on c/money-33-1, preparation only. The Worker has no public money endpoint.
Call wallets(ctx.storage).balance(authenticatedUserId) on the server for initial access.
Use change(userId, amount, reason, source) only from verified Worker actions.
Derive amount from a server catalogue, an authorized transfer or a validated event.
Source is the server event identifier, unique per reason and account. Never pass
a browser-provided amount, user id, reason or event identifier straight through.

The first access for each account creates the $1,000 starting balance and opening
entry inside the same SQLite transaction. This avoids writing all dormant accounts
on a migration. Existing saves and guest local money stay untouched. The banking
and shopping reason codes are internal primitives for later stages.

The shared db.js now appends walletSchema. Preserve migration order when rebasing.
The migration test starts before this version with a user and a save. Local Wrangler
also passed two simultaneous $800 purchases against $1,000 and a restart with $200
and two ledger entries. No player-facing activation until stages 31 and 32 are live.

# Online 33.2 client money and server prizes (A-econ, a/online-33-2)

**Client** `src/game/economy.js` is the only place the browser talks money. Signed in (`serverMoney()`), it mirrors
the server's `{ cash, bank }` from `/api/wallet` on sign-in, every 30 s and after every prize; read `econ` or
subscribe with `onEcon(fn)`. It never sends an amount. `requestPrize(kind, id)` names a prize kind from
`worker/prizes.js` and a run id (`prizeId(base)` makes one); it asks nothing for guests, while iamgod is on, for an
unknown kind or for an id it already sent. Guests: no request at all; `38-wrestling.js` `addMoney(n)` and `wallet`
are the old local `dd_money` wallet, unchanged. Signed in, `addMoney(n)` with no kind changes nothing (an old caller
can't make money), `addMoney(0, kind, id)` asks for that prize, and `wallet` mirrors the server's Cash (the gun shop
shows it). A paid prize flashes "+$1,000 CASH" (38-wrestling.js wires `notify` and the iamgod test).

**Who asks.** `activity.js` `runPrize`: a won run of any activity in the table asks once (kind = the activity id,
id = its session id plus time). Not if iamgod is on now or was on when the run started (activities switch it off
while they run). DD Arena (`38-wrestling.js` `payMatch`): `arena-win`, or `arena-lose` for showing up. The heist and
the bounty board show their guest amounts on screen only for guests. 37.5: BOUNTY BOARD, LAST STAND and the Meridian
Job ask no prize any more: signed in they're real missions (`src/game/missions/data/existing.js`, paid once through
`/api/mission/finish`; see `docs/handoff/missions.md`), and `runPrize` skips any activity that runs as a mission.
Casino chips stay practice chips (no money in or out; `mg-casino.js` unchanged).

**Server** `/api/prize { token, kind, id }` -> `{ ok, amount, cash, bank }` or `{ ok: false, error, wait? }`
(401 signed out, 400 unknown kind or bad id, 409 already paid, 429 too soon or the daily cap). `worker/prizes.js`
`prizes(wallet, sql, now).pay(uid, kind, id)`: the amount comes from `PRIZES` only; source `"<kind>:<id>"` pays once
(ledger UNIQUE); a kind can't pay again sooner than its `gap` (shared by a `group`: arena win and lose), no prize
within `MIN_GAP` (20 s) of the last, at most `DAY_CAP` ($75,000) in 24 hours. No await between the checks and
`wallets().change`, so the Durable Object can't interleave two claims. No migration (reads the ledger).

| Kind | Prize | Gap (s) | Kind | Prize | Gap (s) |
| --- | --- | --- | --- | --- | --- |
| arena-win | $1,000 | 40 (arena) | manhunt | $2,500 | 90 |
| arena-lose | $100 | 40 (arena) | pvr | $2,500 | 90 |
| drag | $1,000 | 30 | royale | $4,000 | 90 |
| sumo | $1,500 | 30 | deathmatch | $4,000 | 120 |
| range | $1,000 | 50 | vip | $3,000 | 120 |
| heli-skyline, heli-hop, heli-ringroad | $2,000 | 60 | zombies, zombies-endless | $3,000 | 150 (zombies) |
| obstacle | $2,000 | 60 | | | |
| tankbattle | $2,500 | 60 | | | |

Not prizes since 37.5 (an `/api/prize` claim for them is refused as unknown): `bounty` (was $4,000), `holdout` and
`holdout-endless` (was $3,000; the endless mode never wins), `heist` (was $5,000). They pay as missions: Bounty Board
$3,000-$10,000, Last Stand $2,000-$4,000, the Meridian Job $2,000-$5,000 (by marks, waves and bags; +25% per extra
player, split across the crew).

Old guest amounts (unchanged for guests): DD Arena $500 win / $50 lose, heist $750 a bag, bounty its price split.

**Later parts.** 33.5: a server-side cheat flag (today only the client holds back with iamgod on), losses on death
and arrest. 33.4: prices (the gun shop still gives everything free; it shows the server's Cash). 37.x: XP and the
level in the top bar (a "Level 1" placeholder now). 40: balance the table.

**HUD.** `MainMenu.jsx` `MoneyHud` (the 33.6 `TopBar`): top centre in `TOP_BAR`'s box on screens 920 px and wider
(Cash, Bank, level), hidden under the pause menu, the account chip, the full map, the free camera and the look
studio; on phones and narrow windows one line in the top-left stack under MENU. Guests see nothing new.
Update (33.6, A-menus, Dec 22): the N menu is mounted (docs/handoff/menus.md); the radio moved to . and ,; the side
list was retired. Earlier note: not mounted yet: the 33.6 side list and the N menu. Why: N is the radio key (and a wrestling key), the gun shop,
garage and look studio are menus you open at their place in the world, and Settings is its own full-screen menu.
Mounting them needs: a new menu key or a radio rebind (owner's call), embedded modes for those panels, moving the
top-left stack (MENU, room chip, crew, hints) for the rail, and the input lock. Gates: `check:economy`, `check:menu`.

# Online 33.5 losses, giving cash, cash bags, cheats earn nothing (A-losses, a/online-33-5)

**Death and arrest.** `14-law-loop.js` `wasted()` / `busted()` call `give-cash.js` `cashFate(kind)`. Signed in and in
free roam (no activity running for you, no race, no race test drive), it sends `/api/loss { token, kind, id, killer? }`
once (no amount: the server works it out from the Cash it holds). Death: 10% of Cash, min $100, max $10,000; arrest:
20%, min $500, max $25,000; never more than the Cash you carry (no Cash, no loss); Bank is never touched. The event
id is the ledger source (`death:<id>` / `arrest:<id>` rows), so a report sent twice is taken once (`again: true`).
Logging out while wanted (resume.js) goes through `busted()` and costs the arrest. Deaths inside minigames, the
arena and races cost nothing. The player sees `-$1,000 CASH · HOSPITAL` (or `· BAIL`) once the server answers.
Guests: nothing (no request; their local `dd_money` wallet never lost money and still doesn't).

**Cash bags.** A death within 2 s of a hit from another player (`23-online.js` stamps `peer.hitMeT` on every hit)
names them as the killer. The server then drops half the loss as a bag (`cash_bags`), capped by what's left of the
dead player's daily giving allowance ($10,000 a day, gives and bags together; past it nothing drops and the half is
gone), so two accounts can't farm money across with staged deaths. The dead player's game draws the bag where they
fell and tells everyone in the session (`{ k: "cash", c: "bag", id, x, y, z }`; 36.4 moved the kind from `t`, which
netDirect overwrote, to `c`). Any signed-in player who walks
(2.2 m) or drives (3.6 m) over it asks `/api/bag`; the first gets it (ledger reason `bag`, an earning), the others
are told `{ c: "gone" }`. A bag lasts 5 minutes; then the money is gone. 40.2 (`docs/handoff/passive.md`): a repeat
kill of the same player by the same killer within 5 minutes, or a death with a passive victim or killer, drops no bag. Guests don't see bags. Kept simple: the
bag's position is only the players' games' (the server knows its id and amount, not where it lies), so a console
script that learns a bag's id could claim it from anywhere; the money in it was already lost by the dead player.

**Giving cash.** On foot within 4 m of a friend on foot, a line shows `H — GIVE CASH TO <NAME>` (H, the horn key, on foot only; O went to the 37.2 job board; was free in the
game's key map; `remapEv` is honoured; it's a capture listener in `give-cash.js`, so `33-input-handlers.js` is
untouched). H opens a small panel: $100 / $500 / $1,000 / $5,000 / $10,000 or any whole amount; Enter gives, Esc
closes; while it's open the game gets no keys. `/api/give { token, to, amount, id }`: whole dollars, Cash only, at
most $10,000 a day per giver (rolling 24 h, bags dropped included), the recipient must be an account with a live
session (seen in the last 5 minutes), never yourself; `id` makes a double press pay once. One transaction writes
`give` (giver) and `gift` (recipient) rows with the same source. The friend's game gets `{ t: "gift" }` and only
re-reads its balance (no number from another player is shown or trusted).

**Cheats earn nothing.** `economy.js` `syncCheats()` (called every frame by `updateCash`) tells `/api/cheats` when
iamgod turns on (`on: true`: the account's flag holds for 6 hours, refreshed every 10 minutes while it stays on) or
off (`on: false`: earnings come back 10 minutes later), and on sign-in. A menu code (`racer`, `leavemealone`,
`floatywheels`, `myballs`) sends `used: true`: 10 minutes. Sign-out doesn't clear the flag (else signing out and in
would). While it's on, `wallets().change` refuses every earning (`EARNINGS`: `prize`, `mission`, `bag`, `carsale`)
with "Cheats on: no earnings": prizes answer 403 (also one typed in the console), a flagged leader's mission
finishes with `cheats: true` (pays $0, no XP; a flagged crew member's own share is refused and logged `pay_failed`),
a bag stays for someone else. A home sold back (`sale`) still refunds: it's your own purchase, not earnings. Gifts
and losses work as usual. The top bar shows "Cheats on: no earnings" (`econ.noEarn`, `TopBar.jsx`) while iamgod is
on or the server's flag runs. iamgod itself works exactly as before.

**Not done / limits.** The browser decides when you died or were busted (as for every fight in the game); a modified
browser could skip reporting a loss, never make money. The give panel is keyboard and mouse only (no touch button
yet). Car sales pay with reason `carsale`, so the flag covers them: a registered car sold back (35.3) and, since the
Dec 21 pace fix, a stolen car sold to the chop shop (35.2, source `chop:<key>`; it was `sale` before).

# Online 38.5 side jobs, street races for cash (A-sidejobs, a/online-38-5)

New prize kinds in `worker/prizes.js` (from `src/game/missions/data/jobs.js`): `sj-taxi-1..3`, `sj-ambulance-1..3`,
`sj-fire-1..3`, `sj-vigilante-1..3` ($500-$1,000 since 40.5, one shared `sidejob` group: gaps 25-70 s by tier) and `race-ai-1`
/ `-3` / `-5` ($1,500 / $2,500 / $4,000, a street race won against the AI rivals). New reasons in `worker/money.js`:
`race` (a street race's buy-in, Cash only) and `racepot` (the pot to its winner, earnings: refused with the cheat
flag on, then everyone's refunded). `worker/race-pots.js` (migration 15) holds the pots; the browser never names an
amount (the buy-in is in the pot's key). Getaways pay as missions. Details: `docs/handoff/side-jobs.md`.
