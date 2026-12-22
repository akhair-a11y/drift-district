# Stage 37: Mission framework, pack 1 and playing with friends (8 parts)

Goal (PLAN.md, "Missions"): one engine runs every mission from a data file; the server reserves it, hands out a
token, checks the result and pays. Pack 1: house robbery (6 houses first), store holdup, assassination, car export,
the fence. Runs in parallel with stage 38 once 36 is live (38 needs 37.1). Stage gate: `check:missions`.

## 37.1 Mission engine, tokens and payouts
- Depends on: 36 (stage), 33.1.
- Files: `src/game/missions/engine.js` (built on `activity.js`), `src/game/missions/format.md` (the data format),
  `worker/missions.js` (table `missions`: reservations, tokens, cooldowns, results), `scripts/check-missions.mjs`.
- Build: start asks the server to reserve and returns a token; solo or crew up to 4; split evenly or by a
  leader-set split with at least 15% each; finish sends the token and what happened; the server checks the token,
  time and loot limits and pays once; fail pays nothing; per-player cooldowns 5-60 real minutes; a 2-minute hold on
  disconnect (with 32.3).
- Checks: `check:missions` (token required; double payout refused; cooldown honoured; split sums to the total;
  impossible time or loot refused and logged).

- Built (A-missions, a/online-37-1): `src/game/missions/engine.js` (on the activity manager's frame; `missions`,
  `missionList()`), `src/game/missions/catalogue.js` (shared data + `checkMission`; built-in `courier-test`, a test
  job the live server never starts), `src/game/missions/format.md`, `worker/missions.js` (routes
  `/api/mission/start|accept|finish|fail|status`, migration 7), gate `check:missions`. Crew members accept the
  server's invite before they count; payouts use crew-rules.js. Guests play for fun with no money. Not mounted (37.6).
  Notes `docs/handoff/missions.md`.

## 37.2 Contacts, reputation and the job board
- Depends on: 37.1. Beside: 37.3, 37.4.
- Files: `src/game/missions/contacts.js`, `src/ui/JobBoard.jsx` (phone and laptop), map icons via `gps.js`
  map uses, `worker/missions.js` (reputation).
- Build: original contacts (a fixer, a broker, a car exporter at the docks, a gang boss, a smuggler at the marina, a
  bail bondsman), reputation 1-5 each unlocking bigger jobs, calls when a job unlocks.
- Checks: reputation gates a level-3 job; the board lists only jobs you can take.

- Built (A-jobs, a/online-37-2): `src/game/missions/contacts.js` (six original contacts, reputation 1-5 from XP
  0/500/1,500/3,500/7,000, calls, board sections), reputation on the server in `worker/missions.js` (earned per
  finished job and frozen into its result; no new table; `start` gates `minRep` on the leader; `status` returns
  `rep`), the board as `src/ui/job-board.jsx` + `JobMenu.jsx` contact mode (O opens it; a Jobs button on phones;
  `LaptopMenu.jsx` can show it), mounted from `src/main.jsx`. Gate `check:contacts`. Map icons wait for `gps.js`
  (held by C-signs). Notes `docs/handoff/contacts.md`. Real jobs come with 37.3/37.4: until then the board shows the
  contacts and "No jobs here yet" on the live world.

## 37.3 House robbery and the fence
- Depends on: 37.1, 34.1 (house interiors kit). Beside: 37.2, 37.4.
- Files: `src/game/missions/robbery.js`, `src/game/missions/data/houses-1.js` (6 houses), `src/game/fence.js`,
  `scripts/check-robbery.mjs`.
- Build: optional scouting (+10%); stealth (lock, window, view cones, alarm panel in 30 s) or loud (alarm, police in
  60-90 s, 2 stars); guards by tier; lockers, drawers and a safe minigame (keypad or drill); valuables with weight;
  get out and lose stars; cash at once, valuables at the fence; night pays 20% more; the house is reserved for the
  crew and its loot respawns after about an hour.
- Checks: one full robbery played stealth and loud by two players together; payout inside $3,000-$25,000 by tier.

- Built (A-robbery, a/online-37-3): `src/game/missions/data/houses-1.js` (six houses on Sunset Heights plots no
  buyable home uses: two cottages $3,000-$6,000 Rep 1, two houses $6,000-$12,000 Rep 2 with 2 guards, two houses
  $12,000-$19,000 Rep 3 with 3 guards; +10% scouted, +20% night: the top is $24,700), `src/game/missions/robbery.js`
  (one activity per house through the 37.5 bridge: window scouting, lock / window / kicked door, the 30 s alarm
  panel, guards with view cones, drawers, lockers, valuables with weight, the safe by code or drill, police 60-90 s
  after it goes loud with 2 stars; interiors built lazily as box houses above their plots), `src/game/fence.js` (a
  pawn back room near the Neon Mile; valuables sold there; one mission token pays cash + fenced). Server
  (`worker/missions.js`): one crew per house, loot back after an hour, the night bonus at most once per 12 minutes per
  leader. Guests play for fun (no pay, no API call). Gate `check:robbery`. Notes `docs/handoff/robbery.md`.

## 37.4 Store holdup, assassination contract, car export order
- Depends on: 37.1, 35.1 (car values). Beside: 37.2, 37.3.
- Files: `src/game/missions/data/pack1.js`, `src/game/missions/holdup.js`, `assassination.js`, `export.js`,
  `scripts/check-missions.mjs`.
- Build: holdup ($500-$2,500, the clerk may fight back), assassination ($5,000-$15,000, method bonus), car export
  (10-25% of the listed model's value, delivered undamaged to the docks). Folds in the store part of co-op R64.
- Checks: each completes and fails cleanly and pays inside its range.

- Built (A-pack1, a/online-37-4): `src/game/missions/data/pack1.js` (three 24/7 stores on the Neon Mile from the gang
  boss, Rep 1, $500 + the bag, $500-$2,500, one crew per store and its till back after 15 min; three contracts from the
  broker, Rep 2, fee + a $1,000 briefcase, +25% for the client's method (melee / from a car / no alarm),
  $5,000-$15,000; three export orders from Rosa, Rep 1-2, a sedan, an SUV and a muscle car at 25/20/15% of the 35.1
  catalogue value, damage taking it down to a quarter), `holdup.js` (aim at the clerk to fill the bag; a clerk who
  fights back by chance; the silent alarm's 1-2 stars), `assassination.js` (a target at a spot or on a route with 2-5
  guards; the alarm makes it run and it can get away), `export.js` (three bays at the docks; the car is taken on
  delivery). All through the 37.5 bridge (one token pays once, crew split); guests play for fun with no API call. No
  server change. Gate `check:pack1`. Notes `docs/handoff/pack1.md`.

## 37.5 Hook finished minigames into missions
- Depends on: 37.1.
- Files: `src/game/missions/data/existing.js`, small hooks in `src/game/mg-bounty.js` (BOUNTY BOARD, co-op R69),
  `src/game/mg-holdout.js` (LAST STAND, co-op R71), `src/game/mg-heist.js` (the Meridian Job, R63); claim each file.
- Build: their prizes become server payouts through mission tokens (bounty $3,000-$10,000 per the plan; bondsman
  contact); gameplay stays as built; guests keep playing them for fun with no money.
- Checks: each pays once through the server; guest play unchanged.

- Built (A-mghook, a/online-37-5): `src/game/missions/data/existing.js` (Bounty Board from the bail bondsman,
  $3,000-$10,000 by marks; Last Stand from the gang boss, $2,000-$4,000 by waves; the Meridian Job from the fixer,
  $2,000-$5,000 by bags; all Rep 1, solo or crew), the minigame bridge in `engine.js` (`minigameJobs`, called from
  `activity.js` go / results / wrap-up; leader reserves, crew members accept, a win reports the measured loot, a loss
  fails), `missionLoot` in `mg-bounty.js`, `mg-holdout.js`, `mg-heist.js`, the three (and `holdout-endless`) removed
  from `worker/prizes.js`, `lootStep` checked by `worker/missions.js`. Gate `check:mghook`. Notes
  `docs/handoff/missions.md` ("Minigames as jobs").

## 37.6 Job menu, XP and levels (Abdallah's references)
- Depends on: 37.1, 33.6 (the menu). Beside: 37.2-37.5.
- Files: `src/ui/JobMenu.jsx` (the Jobs tab of the 33.6 menu; replaces the plain `JobBoard.jsx` list of 37.2 or wraps
  it), `worker/missions.js` (XP and level per account), `src/ui/TopBar.jsx` (level and XP bar, HEADS-UP to its owner),
  `scripts/check-jobmenu.mjs`. References: `docs/refs/online-ui/2-*.png`, `3-*.png`.
- Build: sub-tabs Jobs / Side jobs / Contracts; sections (Heists, Robberies, Street jobs, Racing, Bounties, Turf), two
  cards per row; each card: icon, name, risk tag (Low/Medium/High/Extreme), tags (Armed, On the move), payout, XP,
  status (Ready, Opens in mm:ss, Next in mm:ss, In progress, or what unlocks it); hover or tap shows a description and
  crew size; start from the card. XP from finished jobs on the server, levels that unlock jobs with reputation; a
  "Suggested job" line on the HUD with Ignore.
- Checks: `check:jobmenu` (cards show the server's status and timers; a job on cooldown can't start; XP only from a
  server payout; level unlocks).

- Built (folded in by A-merge3, a/batch-online-3): `src/ui/JobMenu.jsx`, gate `check:jobmenu`. Hidden: not mounted (waits for 37.1's server jobs and 33.6's menu). Notes `docs/handoff/job-menu.md`.
## 37.7 Mission invites and joining (Abdallah, Dec 20: "Playing missions with friends")
- Depends on: 37.1. Builds on the live crew system (`src/game/crew.js`, R60: invites, party, crew HUD, shared GPS):
  don't rebuild it. Beside: 37.2-37.6.
- Files: `src/game/missions/join.js`, `src/ui/MissionInviteCard.jsx`, `worker/missions.js` (the reservation holds the
  accepted roster), hooks in `src/game/crew.js` (claim it or ask its owner), `scripts/check-missionjoin.mjs`.
- Build: the leader starts a mission and picks who to invite (whole crew, chosen members, or nearby players not in
  the crew). Each gets a card: mission name, player count, their payout share, Accept / Decline; it expires after
  30 s (counts as decline; declining leaves you in the crew and free roam). Everyone who accepted gets a GPS route to
  the start and a 2-minute timer; over 400 m away they can Quick travel (a short fade, then at the start point; not
  while wanted or in another mission). Launch only when every accepted player is in the start circle; when the timer
  runs out the leader picks Wait 1 more minute or Start without them. A crew member who missed the start or
  reconnects can join through a Join card on the phone until the first objective is complete.
- Checks: `check:missionjoin` (two and three clients under lag: card expiry is a decline; launch waits for everyone
  in the circle; wait/start-without; quick travel refused while wanted; late join allowed before the first objective
  and refused after).

- Built (folded in by A-merge3, a/batch-online-3): `src/game/missions/join.js` and `src/ui/MissionInviteCard.jsx`, gate `check:missionjoin`. Hidden: not mounted (waits for 37.1). Notes `docs/handoff/mission-join.md`.
- Wired (A-mountaudit, `a/mount-audit`, Dec 22; gate `check:mounts`, notes `docs/handoff/mount-audit.md`): `src/game/mission-invites.js`: a leader in a crew starts board jobs with the crew invited (`crewStart`, set as the board's start in `job-board.jsx`); a member's game polls its invites every 4 s while in a crew and shows `MissionInviteCard` (`src/ui/InviteHud.jsx`): Accept / ENTER, Decline / BACKSPACE, 30 s then declined. Not yet: the gather circle, quick travel and late join (need a gather deadline on the server).
- Live (A-crewjoin, `a/crew-join`, Dec 22; gates `check:missionjoin`, `check:mounts`; notes `docs/handoff/mission-join.md`): the leader picks who to invite on a picker card (crew ticked, nearby players not; cap by the job), sets the split, and starts with a 2-minute gather held by the server (`gather_until`, migration 19). Invitees get the card; accepted players get the gather card and the tracker's route to the start; the leader's game launches once every accepted player is in the 12 m circle; at time-up the leader picks Start without them (they become `missed`) or Wait 1 more minute (3 times), or calls it off. Quick travel: over 400 m, before the launch, on foot, not wanted, not in a minigame (fade, then inside the circle). Late join: the Join card for declined / missed / left / dropped players until the first objective (the leader's game starts the run: `/api/mission/progress`).

## 37.8 Crew rules during a mission
- Depends on: 37.1, 37.7. Beside: 37.2-37.6.
- Files: `src/game/missions/crew-rules.js`, `worker/missions.js` (split and scaling on the server),
  `src/game/crew-rescue.js` (R61 revive; claim it or ask its owner), `scripts/check-missionjoin.mjs`.
- Build: payout split evenly by default; the leader can change the split before the start, at least 15% each; the
  server pays each share to its own account. Enemies, guard numbers and police response scale with crew size, and
  so does the payout (+25% per extra player, capped at 4 players). Each mission is flagged Solo or crew, or Crew only
  (2+); every heist is crew only. A downed player can be revived by a teammate within 30 s (R61); the mission fails
  only when the whole crew is down. Leaving or disconnecting for more than 2 minutes removes you with no share; the
  rest carry on and take over your role (one player can do both halves of a two-person action, at a slower pace).
- Checks: split sums to the total and respects 15%; scaling numbers per crew size; Crew only refuses a solo start;
  revive within 30 s; a 2-minute disconnect drops the share and hands the role over.

- Built (folded in by A-merge3, a/batch-online-3): `src/game/missions/crew-rules.js` (pure; payouts are worked out for the server to use, never paid from the browser), gate `check:crewrules`. Not wired (waits for 37.1). Notes `docs/handoff/crew-rules.md`.
- Wired (A-mountaudit, `a/mount-audit`, Dec 22; gate `check:mounts`, notes `docs/handoff/mount-audit.md`): the split and crew bonus are the server's (worker/missions.js) and the invite card shows the share; the browser-side revive / disconnect state is still unused.
- Live (A-crewjoin, `a/crew-join`, Dec 22; gates `check:crewrules`, `check:crew`; notes `docs/handoff/crew-rules.md`): the leader changes the split before the launch (picker and gather card, +/- 5%, Even; `/api/mission/split` refuses under 15%, not 100, or a name left out); members see their share on the invite, Join and gather cards and the crew strip. Every member's game pings; quiet over 2 minutes = `dropped` (no share; the rest are paid the split over the players still in, each keeping at least 15%), back within 2 minutes = still in. Revive: 30 s on a crew job, also inside the job's own run. The tracker's subtitle and the crew strip show who is in, away, down or out. Not done: role hand-over inside the minigames (each runs its own rules) and the whole-crew-down fail (the minigames decide).
