# Getaway driver, street races for cash, side jobs (online plan 38.5)

Branch `a/online-38-5` (A-sidejobs). Gate `check:sidejobs` (in `check:all` after `check:pack1`).

## Files
- `src/game/missions/data/jobs.js` (pure, shared with the server, no imports): the getaway jobs (`GETAWAY`,
  `GETAWAYS`, `getawayLoot`, `JOBS_MISSIONS`, registered at the bottom of `catalogue.js`), the side jobs' prize tiers
  (`SIDE_JOBS`, `SIDE_PRIZES`, `sideTier`, `sidePay`, `sideKind`), the AI-race prizes (`RACE_AI_PRIZES`,
  `raceAiKind`) and the buy-in pots (`RACE_POT`, `potKey`, `potBuyIn`).
- `src/game/missions/side-jobs.js` (`registerSideJobs`, loaded by `minigames.js` with a dynamic import after pack 1):
  the two getaway activities and the four side-job activities, on the redeveloped map only.
- `src/game/race-pot.js`: the browser's side of buy-in races and the AI-race prize (no amount is ever sent).
- `src/game/28-race-flow.js`: the hooks (buy-in key, paying on ready, start, report, refund on leave, the prize).
- `src/game/race-lobby.js`: `grid.buyIn` on `setup`; `ready` needs the same buy-in (a stake change resets
  readiness, like a course change). No `GRID_VERSION` change: an old client readies fine on a no-stakes grid.
- `src/game/15-services.js`: `reachable` and `hoseSpray` exported (the spray is the AI crews' own, moved into a
  function with the same random draws); the side jobs also reuse `serviceInput` for the vigilante suspect.
- `worker/race-pots.js` (`RacePots`, `RACE_POTS_SCHEMA` = migration 15 in `worker/db.js`), routes in
  `worker/world.js`; `worker/money.js` reasons `race` (Cash only) and `racepot` (earnings); `worker/prizes.js`
  spreads in `SIDE_PRIZES` and `RACE_AI_PRIZES`.
- `scripts/check-sidejobs.mjs`; `scripts/check-contacts.mjs` counts the getaways as real fixer jobs;
  `scripts/check-worldwire.mjs` expects 15 migrations.

## Getaway driver (real jobs, 37.5 bridge)
| Job (id) | Contact | Rep | Stars | Pay (base + top-up) | Meet / job / safehouse (sites) |
| --- | --- | --- | --- | --- | --- |
| Getaway: the Lucky Seven cage (`getaway-casino`) | fixer (Nadia Voss) | 1 | 2 | $2,000-$4,500 | parking / casino / skatepark |
| Getaway: the Ledger Street bank (`getaway-bank`) | fixer | 2 | 3 | $2,500-$6,000 | automall / bank / freight |

Solo (crew 1, as the plan says), cooldown 15 min, min 75 s / max 15 min, 350 / 500 XP, `lootStep` 50.
The run (`needs: "car"`, police on, `restore: false`): take it at the meeting point in any car; the GPS and a beacon
show the job; the crew comes out 45-70 s after the start (seeded). Be within 22 m, stopped: the three robbers run to
the car and get in (2.6 m). Nobody there within 25 s: the cops get them (failed). All in: the job's stars. Lose them
(the drop goes back to "lose the cops" if they come back), then stop within 9 m of the safehouse's road point in the
same car. Top-up = `(max - min)` x (half time: full within 90 s of the pickup, zero 240 s later; half condition: 5
points free, then 1.5% a point), whole $50s down; the server caps it at the job's range. Lost: the car wrecked, time
up, wasted, busted, leaving.

## Side jobs (one prize per finished run)
| Service | Start circle | Vehicle | Tier by | Pay a run (tier 1 / 2 / 3) | Gap (s) |
| --- | --- | --- | --- | --- | --- |
| Taxi (`sj-taxi`) | taxi rank west of the hotel | a taxi | fare distance (<450 / <750 / more m) | $500 / $750 / $1,000 (40.5; was $250 / $500 / $800) | 35 / 50 / 70 |
| Ambulance (`sj-ambulance`) | clinic by the mall | ambulance | patient's distance from the clinic (<300 / <500 / more) | $500 / $750 / $1,000 (40.5; was $300 / $600 / $1,000) | 35 / 50 / 70 |
| Firefighter (`sj-fire`) | Station 7 by the construction site | fire engine | fires (1 / 2 / 3) | $500 / $750 / $1,000 (40.5; was $350 / $650 / $900) | 30 / 40 / 50 |
| Vigilante (`sj-vigilante`) | police scanner east of the police HQ | police cruiser | suspect's car (sedan / muscle / super) | $500 / $750 / $1,000 (40.5; was $300 / $600 / $1,000) | 25 / 35 / 45 |

Each run is solo, police off (no wanted level), cheats off, put back where you started (`restore: true`). The job's
vehicle waits on the road beside the circle with you at the wheel (`v.mission`, never registrable); it's taken away
at the end. The scene is seeded by the run (`ctx.seed`): curb spots on ground-level roads (`curbSpot`).
- Taxi: stop within 10 m of the fare's curb for 1 s (a street ped stands there while you're close), then at their
  stop. Ambulance: stop beside the patient (a ped lies there) for 3 s while they're loaded, then on the road by the
  clinic. Firefighter: 1-3 fires around the call (particles); park within 18 m, stopped, and the hose (`hoseSpray`)
  puts the nearest out in 3 s. Vigilante: the suspect's car (kind `suspect`, so the street code doesn't hand it back
  to traffic) drives the road grid with `serviceInput` to far junctions; ram or shoot it to 75% damage. 380 m away
  once you've seen it: it got away.
- Lost: the vehicle wrecked, 45 s out of it, time up (5 min; vigilante 4 min).
- Pay: a won run calls `payRun(sj-<svc>-<tier>, run id)` (`economy.js requestPrize`): the server's table amount, once
  per run id; all side jobs share the `sidejob` group, so the next can't pay sooner than its tier's gap. A "too soon"
  answer waits the server's `wait` and asks again with a fresh id (the first paid nothing); up to 3 times.
- Peds (fare, patient, robbers) are borrowed street peds in state `mg` (the AI services and the street code skip
  them; `canDamage` false) and handed back (`respawnPed` out of view, or walking off) when the part is done or the
  run ends. Nothing depends on one being there.

## Street races for cash
- **Against the AI** (a solo grid with the three rivals): a won race asks `race-ai-1` ($1,500, 1 lap or a sprint,
  gap 50 s), `race-ai-3` ($2,500, 2-3 laps, 90 s) or `race-ai-5` ($4,000, 5 laps, 150 s), once (`race.prized`).
- **Between players** (a shared grid): the organizer picks a buy-in with **Shift + ↑/↓** in the lobby: none, $250,
  $500, $1,000 or $1,250 (a full grid of 8 at $1,250 = $10,000). The card shows the stake, the pot and whether you're
  in. Readying pays the buy-in from Cash (signed in, cheats off; it can't: you race for fun, outside the pot). Guests
  race for fun and make no call.
- The pot's key is `"<grid id>:<buy-in>"`, so a new stake is a new pot (the old one is left: refunded). The grid
  starting starts the pot (any paid racer; fewer than 2 paid: refunded). Leaving the lobby: your buy-in back; leaving
  mid-race: you're out (it stays in the pot).
- **Who wins (what the server can check):** at the results each paid racer's game reports the first **paid** racer
  across the line as it saw it (`paidWinner`) and its own finish time. The pot pays when every racer still in has
  reported and all reports name the same racer, who is still in, named themselves, and reported a time of at least
  20 s a lap; at the deadline (25 min after the start) more than half of the racers still in agreeing is enough. A
  lone racer left in (everyone else quit) wins on their own report. Anything else (a disagreement, nobody finished,
  too few reports, an impossible time, the winner's cheat flag) refunds every buy-in. A report sooner than 20 s a lap
  after the start (server clock) is "too soon" (the client waits and sends it again). So a faked winner can void a
  pot but never take it, and no money is made: the pot is only the racers' own buy-ins.
- Ledger: `race` (buy-in, Cash only) `race:<pot>`; `racepot` (earnings) `racepot:<pot>`; `refund` `race-refund:<pot>`.
  Pots never started are refunded after 10 minutes.

## Routes (POST, signed in; 401 otherwise)
`/api/race/buyin { pot, laps }`, `/api/race/leave { pot }`, `/api/race/start { pot }`,
`/api/race/finish { pot, winner, time }`, `/api/race/pot { pot }`; answers `{ ok, pot, buyIn, laps, state, total,
racers, me, winner, why }`. Side jobs and AI races use `/api/prize` (no new route).

## Not done / next
- Side jobs are solo (crew 1); getaways too, as the plan's table says. Co-op taxi or ambulance could come later.
- No map icons of their own (activity markers and the GPS list, like pack 1); the vigilante suspect isn't shown to
  friends (it's this browser's car).
- The pot trusts what the racers' games agree on: two racers who both lie can move their own buy-ins between them
  (no money is made). A server-side race referee would need the race on the server.
- Side jobs pay as prizes, so they share the prize day cap ($75,000) with minigames and AI races.
