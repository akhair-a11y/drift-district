# Job map: job starts on the full map and in the GPS list (A-signs, Dec 21)

Code: `src/game/gps.js` (the "Job map" block), `src/ui/GpsPanel.jsx` (the JOBS toggle), `src/game/32-maps.js` (re-reads
its pins when the toggle flips). Gate: `check:jobmap` (`scripts/check-job-map.mjs`); `check:mapuses` verifies each new use.

## What players see
- Every job start the game registers is a place with the use `job`, named after its mission (`LINDEN WAY COTTAGE`,
  `HOLDUP: 24/7 ON PIKE ROW`, `COURIER: THE UPTOWN PARCEL` ...): robbery houses, holdup stores, contract corners,
  export bays, truck meeting spots, the jewelry shop and the bank, courier / smuggling / cargo starts, labs, turf
  corners, the prison break, convoy, hostages, the base raid, heist preps and finales, getaways, and the four side-job
  circles (taxi, ambulance, firefighter, vigilante). Plus the fence (`PAWN BACK ROOM (FENCE)`, use `fence`).
- Icons follow the job board's groups (JobMenu.jsx), all in the jobs' gold (`#ffc23d`); the GPS type list has them as
  `Jobs · Robberies` (store), `Jobs · Heists` (vault), `Jobs · Street` (package), `Jobs · Turf` (flag),
  `Jobs · Contracts` (target; contracts and bounties), `Jobs · Side jobs` (briefcase). The fence: a $ sign.
- **Clean map:** only the jobs you can take now are shown: the board's own status from `missions/engine.js`
  (`missionList`: `ready` or `active`; locked by reputation, cooling down, taken by another crew or waiting on preps are
  left off). Before the board has loaded (it loads lazily, like the board itself): the level-1 jobs. Guests see what a
  guest can take (level 1). Today that is 23 pins for a new player (8 houses, 3 holdups, 2 exports, a getaway, 2
  couriers, 2 turf corners, 4 side jobs, the fence) and more as reputation grows.
- **JOBS layer:** a toggle at the top of the GPS panel (`JOBS ON · 23` / `JOBS OFF`), on by default, remembered on this
  browser (`localStorage` `dd-map-jobs`). Off: no job pins and no jobs in the list. A job the GPS is routing to stays
  pinned either way. Plain minigames (Bounty Board, Last Stand, the Meridian Job, races, the casino ...) stay
  Activities and aren't affected.
- Search finds jobs by name, kind ("robbery", "taxi", "fence") and contact ("nadia voss").
- **Leaderboards:** the plaza's leaderboard screen (40.1) is a place (`LEADERBOARDS`, use `boards`) while it has
  something to show (signed in or in the shared world, with an answer from the server).

## Notes and leftovers
- Contacts work by phone; they have no place in the world (`contacts.js` `place: null` stays), so there's no contact
  pin. Each job pin carries its contact's name in the search instead. The job board (O) still routes to a job you
  take there through the objective tracker (40.6).
- The handoff notes that said "map icons wait for gps.js" (robbery, robberies-2, pack1, delivery, gangs, rescues,
  contacts) are covered by this; their files weren't touched (other rows).
- Street events (`sev-*`) have no fixed start, so no pin. Sea jobs (41.x) get pins by themselves once they register an
  activity with a mission of the same id.
- `jobOfActivity(id)` -> `{ kind, mission }` | null tells a job start from a plain minigame (a mission whose id and
  minigame are the activity's id, or an `sj-` side job).
