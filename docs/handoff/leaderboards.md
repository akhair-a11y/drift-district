# Online 40.1: leaderboards (A-boards, a/online-40-1, Dec 21 2026)

**What players see.** MENU > ONLINE > LEADERBOARDS (SHOW): a tab per board (Net worth, Earners, Most wanted,
Landlords, Raiders), the top 10 with names and numbers, and a line with your own rank ("You: #14 of 52 · $61,200").
Weekly boards say when they reset and that #1 wins $25,000. Landlords and Raiders say "After raids" until house raids
exist. In the world: a big screen on posts at CENTRAL PLAZA's north edge, facing into the plaza, showing the top 3 of
each board; and a gold crown over the net-worth leader's mark on the minimap while that player is online. Last week's
winners carry a title next to their name on the boards ("TOP EARNER", "MOST WANTED"). Offline guests see none of
this (no request, no screen); guests in an online room can read the boards and see the crown, but aren't on them.

**Server: `worker/leaderboards.js`.** `/api/boards { token? }` -> `{ ok, at, week, resetsAt, boards, crown, titles }`.
Rows are `{ rank, name, value, title? }` only: no account ids, no admin flag, nothing but the in-game username.
Who is ranked: `users` rows with `admin = 0 AND banned = 0` (guests have no row).

| Board | Resets | Worked out from |
| --- | --- | --- |
| networth | never | `wallets.cash + bank` + `home_vaults.cash` (as stored; income a vault read hasn't added yet isn't counted) + each `owned_properties` home at its catalogue list price (`property-data.js`; the paid price if it left the catalogue) + `vehicles.value` where `status = 'registered'` (cars, boats, helicopters) |
| earners | weekly | ledger rows this week with reason `prize`, `mission` or `carsale` (each also in money.js `EARNINGS`, so the cheat flag refuses them). Not `gift`, `bag`, `racepot` (other players' money), `sale`, `vault_withdraw` (house money), `board` (this board's prizes) |
| wanted | weekly | heat: 2 per `mission` ledger row (a paid share of a job you were in) + 1 per `arrest` row of at least $500 (the full minimum bail; an arrest with less Cash on you doesn't count) |
| landlords | never | not live. `landlords()` already works out guarded homes held now, then days held |
| raiders | weekly | not live. `raiders()` returns nothing until raids (39.3-39.5) record takeovers and defences |

Why "heat" for most wanted: the plan's "longest time survived at 5 stars" is a clock that runs in the browser (the
wanted level is the browser's, like every fight); trusting a reported time with a $25,000 prize would let a console
script win. Paid jobs and arrests are recorded by the server itself. If 5-star time is wanted later, it needs a
server-side check first (for example police events the server sees).

Cheat earnings: never in the ledger (worker/money.js refuses `EARNINGS` while the account's cheat flag is on; a
cheated mission pays nobody), so no board can count them. Ties: the older account (lower id) ranks first. A board
whose best value is 0 ranks nobody.

**The 5-minute copy.** `refresh()` works the boards out when a read finds the copy older than `REFRESH_MS` (5 minutes)
or from an earlier Arizona week (so Monday 00:00 shows the new week at once). No timers or alarms. The crown's
online check (a session seen in the last 5 minutes, like giving cash) runs on every read, one small query.
`refreshes` counts the work (the check reads it).

**Weekly reset and prizes.** Week = Monday 00:00 Arizona (UTC-7, no DST) to the next; `weekStart(t)`, `weekKey()` =
that Monday's date (2026-12-21). Inside a refresh, `settle()` looks at each finished week since `BOARDS_START` (the week
of Dec 21 2026; at most `PAY_BACK` = 4 weeks back): for each live weekly board, if no ledger row has reason `board` and
source `board:<board>:<week>` (any account), it works that week out and pays its #1 `PRIZE` ($25,000) to Cash through
`wallets().change(id, 25000, "board", source)`. Reason `board` is new in money.js (credit, not in `EARNINGS`): the
winner earned it last week, so a cheat flag set since doesn't block it, it doesn't count as next week's earnings, and
it doesn't touch the minigame prizes' gap and daily cap (`prizes.js` reads `prize` rows). Because the check is per
board and week for any account, a winner banned or made admin later can't make it pay a second player, and a woken
object doesn't pay again. Titles: last week's `board` rows (survive a restart); a winner banned since loses it.

**Client: `src/game/plaza-screen.js`.** `updateBoards(focusPos)` runs every frame from `14-law-loop.js` (next to
`updateCash`). While signed in or online (`boardsWanted()`), it asks every 2 minutes (`fetchBoards`; the menu forces a
read, at most every 5 s), keeps the answer in `boards`, and hands the crown to `minimap-peers.js setCrown`. The plaza
screen (`buildScreen`) is built once, the first time the player comes within 220 m of `site("plaza")` with an answer
in hand: two posts, a frame and a 12 x 6 m unlit plane with a 1024 x 512 canvas texture, 13 m north of the plaza's
centre (turned with the block), on `terrainAt`. It repaints only when a new answer arrives (`screenLines()` = what it
shows). Signing out and leaving the room hides it and clears the crown. `configureBoards({ fetch, now, canvas })` and
`resetBoardsClient()` are for the checks.

**Crown.** `minimap-peers.js` `peerMarks` marks a peer whose name matches the server's crown name (case-blind) with
`crown: true`; `drawPeerMarks` draws a small gold crown above the dot (or inside the rim arrow). Room names are typed
by players, so a guest who picks the leader's name while the leader is online elsewhere would show a crown too; a
peer list with account names (not built) would fix that. The full map (`32-maps.js`) doesn't draw it yet.

**Not done.** Landlords and raiders go live with 39.3-39.5 (set `live: true` in `BOARDS`, fill `raiders()`, and give
the landlords board the right tie-break). Titles over name tags (the name tags are another worker's file; `titles` in
the answer is ready for it). The phone (LaptopMenu is A-jobs', not mounted). An index on `ledger(at)` would make the
weekly scans cheaper once the ledger is large (a migration; not needed yet).

Gate: `npm run check:boards` (scripts/check-boards.mjs, in `check:all` after `check:fairness`).
