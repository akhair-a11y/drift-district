# More target houses, daily challenges, random street events (online plan 38.6, co-op R76)

Branch `a/online-38-6` (A-daily). Gate `check:daily` (in `check:all` after `check:missions2`).

## Files
- `src/game/missions/data/houses-2.js` (pure; imports only `houses-1.js`): eighteen more houses (`HOUSES_2`) and their
  jobs (`HOUSES2_MISSIONS`, registered at the bottom of `catalogue.js`), with the fixer's and the broker's names
  (`HOUSE_CONTACT_NAME`).
- `src/game/missions/daily.js` (pure, shared with the server): the Arizona day (`dailyDay`, `dayStartMs`,
  `nextResetMs`), the challenges (`DAILY`), the pick (`pickDaily`), the counting (`dailyHave`), and the street events'
  table (`STREET_EVENTS`, `EVENT_PRIZES`).
- `src/game/missions/street-events.js` (the game): the events (`registerStreetEvents`, loaded by `minigames.js` with one
  chained dynamic import after 38.4's rescues), and the "DAILY DONE" flash.
- `worker/missions.js`: `daily(userId)` (picks, counts and pays); `status` returns `daily`, `finish` settles the crew's
  dailies and returns the leader's; `repXp(userId, before)` (reputation at the day's start). No migration.
- `worker/prizes.js`: spreads `EVENT_PRIZES` into `PRIZES` (one import, one line).
- `src/game/missions/robbery.js`: builds and registers every house (`houses-1.js` then `houses-2.js`), the blurb names
  the house's contact. `src/ui/job-board.jsx`: the "Today" list (`TodayList`, `boardData().daily`).
- `scripts/check-daily.mjs`: the gate. `check-robbery.mjs` counts every house on the map (37.3's six first);
  `check-contacts.mjs` counts the new houses as real jobs.

## The houses (24 in all)
Same tiers, loot, bonuses, respawn and interiors as 37.3 (`docs/handoff/robbery.md`); each tier from both contacts,
Rep 1/2/3 with that contact. Plots: Sunset Heights plots no buyable home uses, picked in order after 37.3's six (their
plots and interior heights didn't move); every `near` is the plot's own centre. Three townhouse plots were tried and
dropped (their doors and windows aren't on open ground): only one townhouse is used (Wicker Lane).

| Tier | Fixer (Nadia Voss) | Broker (Elliot Crane) |
| --- | --- | --- |
| low, Rep 1 | Pell Street cottage, Kestrel Row house, Wicker Lane townhouse | Ashgrove Lane cottage, Orchard End cottage, Dunmore Terrace house |
| mid, Rep 2 | Brannock Street, Marlowe Place, Quarry Hill houses | Halcyon Drive, Fenwick Avenue, Tamsin Road, Selby Row houses |
| high, Rep 3 | Ravenscourt, Juniper Ridge, Glenmere houses | Hollis Park, Thornbury houses |

## Daily challenges
- Three a day per player, $2,000-$5,000, from `DAILY` (15: two store holdups, a scratch-free export, a street race won
  (AI race prize or a race pot), any house, a mid house at night, a high house, three side jobs, two street events, a
  lab raid or turf war, a courier run, a bounty, a contract, a getaway, a job with a crew of 2+, any three jobs).
- Pick: a seeded shuffle of `<account id>:<day>`, among the challenges whose jobs the player's reputation at the day's
  start opens (prize ones always), one per family. Same set all day, new at Arizona midnight (07:00 UTC, all year).
- Progress (server only): that day's finished, not cheated missions the player was in (leader or accepted; their
  checked loot, flags and crew size) and the ledger's `prize` / `racepot` rows. Test jobs never count. No route takes a
  number from the browser.
- Paid once: `wallets().change(uid, reward, "mission", "daily:<day>:<id>")`. When: a finished job settles every crew
  member's dailies at once (the leader's come back in the finish answer); prize-based ones pay on the next
  `/api/mission/status` (the game refreshes right after an event prize; the board refreshes when opened and every 5
  min). With the 33.5 cheat flag on the payment is refused and the row shows `held: true` until it's off.
- On screen: the job board (O) shows a "Today" box above the jobs (progress, Done / Paid, reward, the time to the
  reset); a "DAILY DONE" flash when a status shows a newly paid one. Guests: none, no API call.

## Street events
| Event (activity id) | Prize kind, pay | Players | What |
| --- | --- | --- | --- |
| Mugging (`sev-mugging`) | `ev-mugging`, $300 | 1-4 | a mugger (fists; two with a crew): take them down |
| Gang shootout (`sev-shootout`) | `ev-shootout`, $2,000 | 1-4 | 4 of them (+1 a player, at most 7), mostly guns |
| Crashed armored van (`sev-van`) | `ev-van`, $3,000 | 1-4 | a wrecked van (solid, `noEnter`) and 2+ guards; then 3 s at its back doors |
| Car thief (`sev-carjack`) | `ev-carjack`, $800 | 1, in a car | a car drives off (road grid, `serviceInput`): disable it (health 25), wreck it or take it |
| Police chase (`sev-chase`) | `ev-chase`, $1,500 | 1, in a car | the same with a faster car and a cruiser on its tail (kind `evcop`: lights only, not a police unit) |
| Rare car delivery (`sev-rare`) | `ev-rare`, $2,500 | 1, on foot | a supercar at the curb: drive it to a curb 350-600 m away and stop there; wrecked: off |

- When: every 3-6 minutes of free roam (2 minutes before the first), on a curb 60-130 m from you; never while a job,
  an activity (yours or a friend's), stars, a death, a helicopter or a boat, or 60 m up (interiors). Nobody steps in
  within 2 minutes, or you go 320 m off: it fades.
- Opt in: the event's circle is its activity's zone (`definePlace` on the first spawn, `movePlace` after; the
  activity's `place` is `sev-none` while there's no event, so no zone, marker or GPS entry). E (`configure`) or ENTER
  opens it; friends get the usual "opened" flash and join by coming into the circle (the host's spot and seed go out as
  the lobby's params, and their game shows the circle there). The host's game runs the enemies (mg-npc squad on a flow
  grid); friends see and shoot them (`showHostEnemies`, `mgHurt`).
- Pay: each player who won asks for the prize (`side-jobs.js payRun`: waits out "too soon" once). The server's table
  (`EVENT_PRIZES` in `worker/prizes.js`): fixed amounts, one run id pays once, one shared group `street` with each
  kind's gap (60-120 s), the 24-hour prize cap. Guests play for fun: no prize asked, no API call.
- Headless: `SE.auto` is off (no spawning on its own) so the seeded checks don't shift; `check:daily` switches it on.

## Not done / next
- Car events are one player's (the car is only in that player's world); fights and the van take a crew.
- No victim for the mugging, no real police in the chase (the cruiser only follows); events have no minimap icon
  of their own (the activity dot shows when it's near).
- The board's "Today" box isn't on the laptop's Jobs tab separately (it is part of `JobBoardPanel`, so it shows there
  too when the laptop uses the panel).
