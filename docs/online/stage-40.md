# Stage 40: Fairness, admin, balance and polish (5 parts)

Goal (PLAN.md, "Keeping a shared world fair", "Leaderboards", stage 40): leaderboards, passive mode, admin tools,
backups, and tuning to the target pace (starter apartment in 1-2 hours, mansion in 20-30). 40.2-40.4 only need stage
33 and can start early. Stage gate: `check:fairness`.

## 40.1 Leaderboards
- Depends on: 39 (stage) for the landlord and raider boards; the rest after 37.
- Files: `worker/leaderboards.js`, `src/ui/Leaderboards.jsx` (pause menu tab and phone), `src/game/plaza-screen.js`
  (top 3 on the downtown plaza screen), map crown via `minimap-peers.js` (HEADS-UP), `scripts/check-boards.mjs`.
- Build: net worth (never resets), landlords, raiders, earners, most wanted (weekly, Monday midnight Arizona time);
  worked out by the server from its own database every 5 minutes; weekly #1 gets $25,000 and a title for a week;
  guests, cheat earnings and admin accounts left out.
- Checks: numbers match the database; guests, cheats and admins excluded; the weekly reset pays the right winners.
- **Built (a/online-40-1):** `worker/leaderboards.js` and `/api/boards` (anyone may read; signed in adds your rank).
  Net worth, earners and most wanted are live; landlords and raiders answer their shape as "After raids" until raids
  (39.3-39.5). Most wanted ranks "heat" the server records (2 per paid job, 1 per full-bail arrest), since the time
  spent at 5 stars lives in the browser. Weekly #1s are paid $25,000 on the first read after Monday 00:00 Arizona
  (ledger reason `board`, once per board and week) and get a title on the boards for a week (not on name tags yet).
  MENU > ONLINE > LEADERBOARDS (`Leaderboards.jsx` in `OnlinePanel.jsx`; `SettingsMenu.jsx` is B-chars'), the CENTRAL
  PLAZA screen (`plaza-screen.js`, lazy), the crown on the minimap (`minimap-peers.js`; the full map has none yet).
  No migration. Gate `check:boards`; notes `docs/handoff/leaderboards.md`.

## 40.2 Passive mode and griefing rules
- Depends on: 33.5.
- Files: `src/game/passive.js`, `src/game/18-combat-core.js` (damage gate, HEADS-UP), `scripts/check-fairness.mjs`.
- Build: toggle with a 2-minute cooldown; no damage either way and no missions while passive; can't switch on during
  or within 5 minutes of a raid; killing a player pays only their dropped cash bag; repeat kills of one player within
  5 minutes drop nothing; offline players' cars are never in the world.
- Checks: each rule.
- **Built (a/online-40-2):** `worker/passive.js` (migration 16: `passive_mode`, `pvp_kills`), `/api/passive`, mission
  start/accept refused while passive, `losses.js` asks it before a bag drops (repeat kill within 5 minutes, passive
  victim or killer: none); `src/game/passive.js` (state, server calls) and `passive-pvp.js` (the gates, `ps` in my
  state, ghost name tags); gates in `18-combat-core.js`, `19-melee-npc.js`, `23-online.js`, `chain-boom.js`; the
  toggle is MENU → ONLINE → PASSIVE MODE (`OnlinePanel.jsx`). Guests have no passive mode. Passive doesn't apply
  inside minigames. Raid hook ready for 39.3 (`Passive.raid`, `passiveRaid`). Gate `check:fairness`; notes
  `docs/handoff/passive.md` (open: being run over by a friend's car, a line in `31-online-sync.js`).

## 40.3 Admin account and page
- Depends on: 33.1.
- Files: `worker/admin.js`, `src/ui/AdminPage.jsx` (or a page served by the worker), `scripts/check-admin.mjs`.
- Build: the admin flag is set directly in the database, never in the repo; give/take money (ledger rows), reset a
  password, kick, ban list, reset a player, view the ledger and the usage meter (32.5).
- Checks: the admin page and every admin route refuse non-admins.

- Built (folded in by A-merge3, a/batch-online-3): `worker/admin.js` wired into `worker/world.js` (`/api/admin/overview`, `ban`, `kick`, `reset-password`, `ledger`, `usage`, `reset-player`; each checks `users.admin`), migration 6 `admin_log`. `/api/admin/money` deliberately answers 501 (no money from a browser) and kick has no live hook yet. `src/ui/AdminPage.jsx` is not mounted. Gates `check:admin`, `check:worldwire`. Notes `docs/handoff/admin.md`.
- Wired (A-mountaudit, `a/mount-audit`, Dec 22; gate `check:mounts`, notes `docs/handoff/mount-audit.md`): MENU > ONLINE > ADMIN (`OnlinePanel.jsx` `AdminRow`, only for the database flag) opens `AdminPage.jsx` through `src/ui/admin-mount.jsx` (overview, bans, kick, password and save resets, the ledger, the usage meter). The money form is hidden (`money={false}`).

## 40.4 Backups
- Depends on: 33.1.
- Files: `worker/backup.js` (scheduled export to R2 free tier, or a JSON download for the admin), `wrangler.toml`
  (cron trigger and bucket binding: the bucket itself needs Abdallah's yes before it is created),
  `scripts/check-backup.mjs`.
- Build: daily export, 7 days kept.
- Checks: a backup restores into a fresh database with every table intact.

- Built (folded in by A-merge3, a/batch-online-3): `worker/backup.js` (export, checksummed restore, now ordered by foreign keys, 7-day pruning). Wired: `/api/admin/backup` gives an admin the whole database as a JSON download (sessions and sign-in failures left out). Not done: the daily R2 copy and cron; they need an R2 bucket binding in `wrangler.toml`, which waits for the owner's yes. Gates `check:backup`, `check:worldwire`. Notes `docs/handoff/backup.md`.
- Checked (A-mountaudit, Dec 22): still needs the owner's yes for an R2 bucket binding and a `[triggers] crons` line in wrangler.toml; nothing added. Admins can download the database now (`/api/admin/backup`).

## 40.5 Balance, tutorial and stats
- Depends on: 37, 38, 39.
- Files: `worker/prices.js`, mission data files, `src/game/tutorial.js`, `src/ui/StatsScreen.jsx`, `scripts/check-pace.mjs`.
- Build: tune prices, payouts, guard strength and house income to the target pace; tutorial pop-ups for new
  accounts; a stats screen; a first-time "how to make money" phone message.
- Checks: a fresh account played for 1 simulated hour can afford the starter apartment; no console errors in a
  4-player 1-hour headless session.
- **Built (a/online-40-5):** `scripts/check-pace.mjs` simulates fresh signed-in accounts through the real server code
  (a realistic mix of side jobs, Rep 1 jobs and what they open, prizes, one death or arrest, a pistol, ammo, armour and
  repairs, a few failed jobs). Before: the median account needed 77.8 minutes for the $40,000 starter. Tuned: the
  starter apartment $40,000 -> $25,000 (a decision for Abdallah: the plan said $40,000), low-tier houses $3,000-$6,000 ->
  $5,500-$8,500, side jobs to $500 / $750 / $1,000. After: median 52.2 minutes, 20 of 24 accounts within the hour; the
  first guarded house ~3.3 hours and the mansion ~22 hours of play (already inside the plan, untouched). Tutorial
  (`src/game/tutorial.js`): a phone message on how to make money and five tips (money, the job board O, the checklist,
  Clean Plates, homes), once per account, queued behind the objective cards. Stats: `/api/stats` (`worker/stats.js`)
  and MENU > ONLINE > STATS (`src/ui/StatsScreen.jsx`). A 4-player simulated hour logs no console errors. Gate
  `check:pace`; notes `docs/handoff/pace.md`.

## 40.6 Mission objective tracker (Abdallah, Dec 21, high priority)
- Owner's ask (Dec 21 11:05 AM Phoenix): "like there's a small taskbar in the corner that tells you what to do, and
  maybe in the map it also gives you a little marker to where to go. Make sure all the missions in this game do that.
  All the mini games or missions, everything has that little thing ... Like everything, make sure everything missions
  usually have in those other games. Our game has it."
- Depends on: nothing (works on every existing mission, job, heist, minigame and activity, online and offline).
- Files: `src/game/objectives.js` (one shared tracker), `src/ui/ObjectivePanel.jsx` or DOM in `src/game/hud-dom.js`,
  `src/game/waypoint.js` (an objective route beside the player's own waypoint), `src/game/32-maps.js` (map marker),
  `src/game/35e-step-hud.js` (minimap marker), `src/game/activity.js` and `src/game/missions/engine.js` (every activity
  and mission gets it automatically), then each mission and minigame file for its own step texts and targets,
  `scripts/check-objectives.mjs`.
- Build: a small checklist panel in a screen corner (current step highlighted, next steps below, ticks as steps
  finish); a marker on the minimap and full map plus a GPS route to the current objective (reuse `waypoint.js`'s
  route; a different colour from the player's own waypoint); a mission title card on start; a timer where the job has
  one; short objective text; markers above targets, pickups and drop-offs in the world; a pass or fail screen with the
  payout or the reason. The mission engine and the activity manager require objective steps, so a new mission or
  minigame without them fails its check. Audit and wire every existing one (16 minigames, the 37.x-38.x jobs, side
  jobs, races, events, sea heists).
- Checks: `check:objectives` (every registered activity and mission shows a title, at least one step and a target;
  steps tick in order on a scripted run of a sample of each kind; the map and minimap marker and route point at the
  current step; pass and fail screens show).
- **Built (core, a/online-40-6):** `src/game/objectives.js`: one shared tracker (`objBegin`, `objStep`, `objProgress`,
  `objTarget`, `objMarkers`, `objTimer`, `objEnd`, `objPaid`, `objClear`, `objState`, `objAudit`). The checklist panel
  is the last piece of the top-right HUD stack (`src/ui/ObjectivePanel.jsx`; phones: narrow, current step only), a
  title card on begin, a pass / fail card with the payout or the reason, a yellow GPS route and pin on the minimap and
  the full map (`waypoint.js` now shares its route follower and drawing with it; the purple waypoint is untouched), a
  light column over the target and instanced diamonds over markers (built lazily). Automatic: every activity run
  (`activity.js`: its `objectives`, else its blurb as one default step; the result or leaving ends it; a prize lands
  on the card) and every job taken on the board (`missions/engine.js`: its steps or `objectives`, places as targets,
  `limits.maxTime` as the timer, ticks, the end card with the pay). Required: `registerActivity` and `checkMission`
  refuse a list with no title or no step text; jobs with no step texts get made-up ones and are listed. Not yet: real
  steps for each activity (`objAudit()`: 93 of 159 still default, every activity; the next workers wire them, see
  `docs/handoff/objectives.md`), crew members don't mirror the leader's tracker beyond the shared activity steps.
  Gate `check:objectives`.
