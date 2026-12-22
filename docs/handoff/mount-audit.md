# Mount audit: online plan parts merged as stubs (A-mountaudit, Dec 22)

Branch `a/mount-audit`. Several online plan parts were merged as standalone modules (pure rules, UI components,
gates) by G-* / C-* lanes and folded in by A-merge3 with "Hidden: not mounted" notes. This audit checks, for each part,
whether a player can actually reach it in the running game (src/main.jsx, the numbered game files, DriftDistrict.jsx,
the HUD roots) or in the World (worker/world.js routes + worker/db.js migrations). Gate: `npm run check:mounts`
(scripts/check-mounts.mjs) asserts every "live" row below.

Method: an import walk from `src/main.jsx` (what the browser loads), `grep` for each module's exports outside its
own file and its gate, the World's `case` list, and a read of each stage file's Build / Built lines and handoff doc.

## Before (origin/main cd2acd16)

| Part | What exists | Live? | How a player reaches it |
| --- | --- | --- | --- |
| 32.1 join world:main | `netJoinWorld` (23-online.js), live copies (worker/live-copy.js) | live | MENU > ONLINE > JOIN WORLD |
| 32.2 world clock | `worldClockAt` / `syncFromWallClock` (03-time-weather.js) | **no**: nothing calls them | - |
| 32.3 rejoin rules | resume.js `decideSpawn` / `applySpawn` (save.js) | live | sign in / load |
| 32.4 message diet | 31-online-sync.js `DIET` / `dietGate` | live | automatic |
| 32.5 usage meter | worker/usage.js, migration 4, `/api/admin/usage` | server only | no screen (the admin page wasn't mounted) |
| 33.1 wallets, ledger | worker/money.js | live | every money route |
| 33.2 Cash and Bank HUD | economy.js, `MoneyHud` | live | top bar when signed in |
| 33.3 bank, ATMs | `/api/wallet`, `/api/bank` (world.js), atm.js (8 `ATM_SPOTS`, rules) | **route only** | nothing in the game calls `/api/bank`; no ATM in the world, no ATM screen |
| 33.4 prices | worker/prices.js, `/api/buy`, shop-buy.js | live | shops |
| 33.5 losses, giving | worker/losses.js, give-cash.js | live | death, arrest, give |
| 33.6 side menu / N menu | MainMenu.jsx `MainMenu`, `TopBar` | top bar, N menu | mounted by A-menus (a/menus-n): N / MENU open one tabbed menu hosting the game's own panels (no duplicates); the side list was retired for the MENU button (docs/handoff/menus.md) |
| 34.1 property buy/sell | worker/property.js, `/api/homes`, `/api/home/buy|sell` | guarded homes only | the 11 guarded boards (property-signs.js); **apartments and the motel have no door, sign or buy** |
| 34.2 private interiors | home-interior.js `buildHome` | guarded homes only | house-guards-live.js builds the inside; **motel and apartments have none** |
| 34.3 home actions, laptop | home-actions.js, LaptopMenu.jsx | **partial** | guarded homes use home-actions for vault/laptop rights, but the laptop opens the security menu (RaidHud); **LaptopMenu.jsx is not mounted anywhere**; bed, wardrobe, garage door unreachable |
| 34.4 guarded signs | property-signs.js | live | boards at guarded doors |
| 34.5 vault room, screen | vault-room.js, VaultScreen.jsx, `/api/vault`, `/api/vault/move` | guarded homes only | E at a guarded home's vault (RaidHud); **apartment vaults ($20,000 cap) unreachable** |
| 37.6 job menu | JobMenu.jsx in job-board.jsx | live | O |
| 37.7 invites, gather, quick travel, late join | missions/join.js, MissionInviteCard.jsx | **no**: neither is imported | board jobs start solo (`engine.start(id)` with no crew); the server's invites (`/api/mission/status` `invites`) are only answered by the minigame bridge |
| 37.8 crew rules | missions/crew-rules.js | server side live | worker/missions.js uses the split and crew bonus; the revive / disconnect state isn't used in the browser |
| 40.1 leaderboards | worker/leaderboards.js, Leaderboards.jsx | live | MENU > ONLINE > LEADERBOARDS, plaza screen |
| 40.2 passive mode | worker/passive.js, passive.js | live | MENU > ONLINE > PASSIVE |
| 40.3 admin | worker/admin.js (routes, `admin_log`), AdminPage.jsx | **server only** | AdminPage.jsx not imported anywhere |
| 40.4 backups | worker/backup.js, `/api/admin/backup` | manual JSON export only | no daily copy: needs an R2 bucket binding and a cron trigger in wrangler.toml (owner's yes) |
| 40.5 stats | worker/stats.js, StatsScreen.jsx | live | MENU > ONLINE > STATS |

## What this branch wires (done, gate `check:mounts`)

| Part | What players now see | Files |
| --- | --- | --- |
| 32.2 | joining world:main as the first player in a copy sets the sky (time of day and rain) from the wall clock; guests follow the host as before | 23-online.js |
| 33.3 | an ATM (Meridian Trust) at each of the 8 spots; E at one opens the ATM screen: Cash and Bank, Deposit / Withdraw (amount or all) through `/api/bank`; the fee note above $25,000; guests see "Sign in to bank" | atm-live.js, AtmScreen.jsx, 33-input-handlers.js, 35c-step-world.js |
| 34.1-34.5 (safe homes) | a board at the motel's door and each apartment building's door: the motel room is everyone's; apartments FOR SALE with the price (E twice buys through `/api/home/buy`). E at your door goes inside your private copy (home-interior.js, built high above, like the guarded homes). Inside: laptop (LaptopMenu: overview, Jobs = the job board, garage slots, "Safe home: no raids", sell), vault (VaultScreen, apartments only, `/api/vault`), bed (save here: your next spawn), wardrobe (the look studio), garage door (your cars), door out | safe-homes.js, SafeHomeHud.jsx |
| 37.7 | a leader in a crew who takes a board job (O, or the laptop's Jobs tab) starts it with the crew invited (names the server refuses are dropped and the rest retried); a signed-in crew member's game asks for invites every 4 s while in a crew and not on a job, and shows the invite card (MissionInviteCard: job, leader, crew, your share, 30 s countdown). Accept / ENTER joins (`/api/mission/accept`), Decline / BACKSPACE or letting it run out declines | mission-invites.js, InviteHud.jsx, job-board.jsx, 33-input-handlers.js, 35c-step-world.js |
| 40.3 / 32.5 | admins (the database flag only) get MENU > ONLINE > ADMIN: the admin page with players, bans, kick, password reset, save reset, the ledger (read only), today's usage meter and the last 7 days. Everything goes through `/api/admin/*`, which checks the flag and writes `admin_log`. The money form is hidden (`AdminPage money={false}`: the World has no admin money route, it answers 501) | admin-mount.jsx, OnlinePanel.jsx (AdminRow), AdminPage.jsx (`money` prop) |

Not done here, and why:
- 40.4 daily backups: the design writes to an R2 bucket on a cron (`runScheduledBackup`). Both need new bindings in
  wrangler.toml (an R2 bucket and a `[triggers] crons` line), which wait for the owner's yes. Admins can download the
  whole database now (`/api/admin/backup`).
- 33.6 side list / N menu: since mounted by A-menus without duplicates (the tabs host the existing panels; see
  docs/handoff/menus.md). Original note: a HUD rework that would duplicate the game's own menus (its handoff says not to mount it
  beside them); left for a HUD lane.
- 37.8 revive / disconnect state in the browser and 37.7 gather circle / quick travel / late join: done since by
  A-crewjoin (below).
- Guarded homes keep their security-only laptop (raid-live.js, A-raidlive / A-raidfollow).

Notes for whoever picks these up next:
- The motel and the apartments keep their garage at the front door (owned-cars.js) and their weapon locker beside it
  (locker.js); the entrance stands a few metres along the front on the other side (safe-homes.js SH_CFG.tries). The
  laptop's "Enter garage" says so.
- The bed's spawn choice is kept in the browser (localStorage `dd_spawn_home`, per account name) and only used while
  the home is still yours; a server-side spawn would need a route and a column (worker/saves.js or property.js).
- An admin who signs in on the sign-in screen sees the ADMIN row after the next page load (account.js finish() sets
  `admin: false`; /api/me on load reads the flag). Left as is: changing finish() adds a call other checks count.
- Remote players see someone inside a safe home standing high above its door (as with the guarded homes' insides).

## 37.7 / 37.8 finished (A-crewjoin, `a/crew-join`, Dec 22)

| Part | What players now see | Files |
| --- | --- | --- |
| 37.7 | the board's start opens a crew picker (crew ticked, nearby players not, the split); the server holds a 2-minute gather; a gather card and the tracker's route to the start; launch once everyone accepted is in the circle; Wait 1 more minute / Start without them / Call it off; quick travel; the Join card until the first objective | mission-invites.js, InviteHud.jsx, MissionInviteCard.jsx, missions/join.js, missions/engine.js, worker/missions.js (migration 19) |
| 37.8 | the leader's split before the launch (>= 15% each, server-checked); shares on every card; presence pings: away / dropped after 2 minutes (no share); revive 30 s on a crew job, also inside the job's run; crew status on the tracker and the crew strip | crew-rules.js, crew-rescue.js, activity.js (setDownedCheck), worker/missions.js |
