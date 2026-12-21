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
the bounty board show their guest amounts on screen only for guests; signed in, the activity's prize is paid.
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
| obstacle | $2,000 | 60 | holdout, holdout-endless | $3,000 | 150 (holdout) |
| tankbattle | $2,500 | 60 | bounty | $4,000 | 180 |
| | | | heist | $5,000 | 180 |

Old guest amounts (unchanged for guests): DD Arena $500 win / $50 lose, heist $750 a bag, bounty its price split.

**Later parts.** 33.5: a server-side cheat flag (today only the client holds back with iamgod on), losses on death
and arrest. 33.4: prices (the gun shop still gives everything free; it shows the server's Cash). 37.x: XP and the
level in the top bar (a "Level 1" placeholder now). 40: balance the table.

**HUD.** `MainMenu.jsx` `MoneyHud` (the 33.6 `TopBar`): top centre in `TOP_BAR`'s box on screens 920 px and wider
(Cash, Bank, level), hidden under the pause menu, the account chip, the full map, the free camera and the look
studio; on phones and narrow windows one line in the top-left stack under MENU. Guests see nothing new.
Not mounted yet: the 33.6 side list and the N menu. Why: N is the radio key (and a wrestling key), the gun shop,
garage and look studio are menus you open at their place in the world, and Settings is its own full-screen menu.
Mounting them needs: a new menu key or a radio rebind (owner's call), embedded modes for those panels, moving the
top-left stack (MENU, room chip, crew, hints) for the rail, and the input lock. Gates: `check:economy`, `check:menu`.
