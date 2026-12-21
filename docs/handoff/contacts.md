# Contacts, reputation and the job board (online plan 37.2)

Branch `a/online-37-2` (A-jobs). Gate `check:contacts` (in `check:all` after `check:missions`).

## What players see
- **O** opens the job board (full screen, same look as the other menus). **O** or **Esc** closes it; clicking outside
  the panel closes it too. On phones a small **Jobs** button sits left of the touch **Menu** button.
- Top: the six contacts, each with role, area and a reputation bar ("Rep 2 · 700 XP to 3").
- Tabs Jobs / Side jobs / Contracts (37.6), then one section per contact that has work in that tab. Cards are the 37.6
  cards: name, risk, tags, payout, XP and a status: Ready, Opens in mm:ss (cooldown), In progress, or "Rep 3 with
  Nadia Voss" (locked). Tap or hover a card for the description, crew size and **Start job** (Ready only); the board
  closes once the server reserves the job.
- When a reputation level goes up the contact **calls**: a card at the top right for 8 s with their line and the
  jobs that just unlocked, and a **See jobs (O)** button.
- Guests: the same board with a note ("just for fun here: no money, no reputation"); level-1 jobs are playable, higher
  ones say "Sign in: Rep 2 with ...". A guest's board makes no API call.
- The live world has no real jobs yet (only the test job, which it never offers), so the board shows the contacts and
  "No jobs here yet. Your contacts call you when they have work." Jobs appear as 37.3 / 37.4 / 38 add data files.

## Contacts (`src/game/missions/contacts.js`, original characters)
| id | Name | Role | Work | Area |
| --- | --- | --- | --- | --- |
| `fixer` | Nadia Voss | Fixer | Robberies and courier runs | Downtown |
| `broker` | Elliot Crane | Broker | Contracts | Uptown |
| `exporter` | Rosa Quintero | Car exporter | Export orders | The docks |
| `boss` | Dez Holloway | Gang boss | Turf and lab raids | East side |
| `smuggler` | Iko Brandt | Smuggler | Boat runs | The marina |
| `bondsman` | Walt Pruitt | Bail bondsman | Bounties | By the police station |

Each has a call line for levels 2-5 (`calls[level]`). `place` is null for all six until the map shows contacts.

## Reputation
- Levels 1-5 per contact and account. XP to reach a level: `REP_XP` = 0, 500, 1,500, 3,500, 7,000.
- Earned on the server only: when a job pays (`/api/mission/finish`, not cheated), every player in it (leader and
  accepted members; not one who never accepted or left) earns the job's `repXp` (default its `xp`) with its contact.
- Storage: no new table and no migration. `finish` writes `{ contact, rep }` into the job's `result` JSON as it pays;
  `Missions.repXp(uid)` sums them over the jobs the player finished in (`mission_members` x `missions`, state done).
  Rebalancing the data later doesn't change reputation already earned. If history ever gets pruned, add a
  `mission_rep (user_id, contact, xp)` table in a new migration and fold the sums into it first.
- Mission data: `contact` must be one of `CONTACT_IDS` (catalogue.js); `minRep` 1-5 (default 1); `repXp` optional.
- Gate: `/api/mission/start` refuses a job whose `minRep` is above the **leader's** level with its contact ("You need
  Rep 3 with Nadia Voss for this job.", `need`, `contact`). Crew members ride on the leader's standing.
- `/api/mission/status` adds `name`, `rep: { <contact>: { level, xp, floor, next } }` and lists gated jobs as
  `{ id, status: "locked", need }`. `finish` adds `rep: { contact, gained, level, xp, floor, next }` and `calls`
  (the leader's level-ups).

## Calls
- `callsFor(before, after, open)` (pure): one call per contact whose level went up, `{ contact, name, role, level, text,
  unlocks: [job names] }`, listing the jobs with `minRep` in (old, new] that this world offers.
- Client: every `engine.refresh()` compares the server's levels with the ones this browser last saw for that account
  (localStorage `dd_rep_seen`, keyed by lower-case name) and queues calls; `engine.takeCalls()` hands them out once.
  A fresh browser only remembers (no replay of old level-ups). The engine refreshes after every paid finish, so the
  leader's call comes right away; crew members get theirs on their next refresh (opening the board, sign-in, or the
  board's 5-minute refresh while signed in and the tab is visible).

## The board (`src/ui/job-board.jsx`, imported by `src/main.jsx`)
- Its own React root (`#job-board`) and a window **capture** keydown listener added when the module loads, i.e. before
  the game's listeners and the radio's, so: while open every key stays with the board (released inputs on open, the
  mouse unlocked); Enter/Space/Tab/arrows aimed at the board's buttons reach them and stop at the board's root; Esc
  and O close it (the pause menu doesn't open).
- Never opens: before the game has started, over the pause menu, the full map, the gun shop, the look shop, the
  carry panel, the garage, the free camera or the sign-in screen, while typing, on a held key, or with Ctrl/Alt/Meta.
- Key: `KeyO` (no game action uses it). It goes through the game's remapping (`32-maps.js remapEv`): a player who
  binds another action to O keeps that action. O isn't in the Controls list or rebindable yet, because `src/config.js`
  (BIND_DEFS / CONTROLS) is held by B-chars: adding `["jobs", "Job board", "KeyO"]` there needs its owner.
- `JobBoardPanel({ engine, account, onStarted })` is the board content; `LaptopMenu` shows it in its Jobs tab when
  given `jobBoard={<JobBoardPanel .../>}` (the old placeholder stays otherwise). `JobMenu` keeps its 37.6 mode
  (`groupBy="group"`) for the 33.6 menu.
- Pure helpers for the checks: `boardKeyAction`, `canOpenBoard`, `boardData`, `createJobBoard`.

## Not done
- Map icons for the contacts: `src/game/gps.js` (and `35c-step-world.js`) are held by C-signs. When free: a contact
  icon per `CONTACTS[i].place` (set the place ids then), tap to open the board on that contact.
- The 33.6 side menu / N menu: still unmounted (N is the radio key). When it's mounted, its Jobs panel can be
  `JobBoardPanel` (or `JobMenu` in contact mode) and O can stay as a shortcut.
- A "Suggested job" line on the HUD (37.6) and levels from total XP (37.6) are not part of 37.2.
