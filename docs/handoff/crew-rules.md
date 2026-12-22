# Stage 37.8 — Crew rules during a mission (live)

Pure, shared logic in `src/game/missions/crew-rules.js` with zero browser/three.js dependencies so it can be imported directly by both the client and `worker/missions.js` once 37.1 lands.

## Exports

- `CREW_MISSION_RULES`: `{ minSharePct: 15, maxCrewSize: 4, extraPlayerPayoutBonus: 0.25, reviveWindowMs: 30000, disconnectHoldMs: 120000, soloFallbackSpeedMult: 0.55 }`.
- `validateMissionStart({ crewIds, crewOnly, isHeist })`: forces `crewOnly = true` on every heist, refuses solo starts when `crewOnly`, rejects duplicates/empty lists, and caps crew size at 4.
- `scaleForCrew(basePayout, baseEnemies, crewSize)`: scales payout `+25%` per extra player (`1x`, `1.25x`, `1.5x`, `1.75x`, capped at 4), integer enemy/guard count (`>= baseEnemies`), and police response (`starBonus`, `unitMult`, `reinforcementSpeedMult`).
- `computePayoutSplit(totalPayout, memberIds, customSharesPct = null)`: even split by default (remainder dollars assigned 1 each to the first members so sum === `totalPayout`); custom splits enforce matching member set, finite numbers, `>= 15%` each, sum within `0.01` of `100%`, and largest-remainder integer allocation so sum === `totalPayout`.
- `createCrewMissionState({ memberIds, rolesByMember, customSharesPct, twoPersonAction, now })` and pure helpers:
  - `markDowned(state, playerId, nowMs)` / `reviveMember(state, playerId, reviverId, nowMs)` (30 s window, living connected teammate required).
  - `checkMissionFailed(state, nowMs)` (fails only when the whole active crew is downed/expired or no eligible crew remains).
  - `markDisconnected(state, playerId, nowMs)` / `reconnectMember(state, playerId, nowMs)` / `pruneDisconnected(state, nowMs)` (2-minute hold; drops payout eligibility and hands roles to active teammates, flagging `soloFallback: true` and `speedMult: 0.55` when 1 player remains for a two-person action).
  - `computeEligiblePayoutSplit(state, totalPayout, customSharesPct)`: pays `$0` to dropped members and redistributes remaining shares proportionally with exact integer sum.

## Integration points

- **`src/game/crew-rescue.js` (R61):** Free-roam revives currently use a 20 s local rescue window with private `crewHp` aid signals. When inside a mission, extend/override the window to `CREW_MISSION_RULES.reviveWindowMs` (30 s) and report downed/revived transitions to the mission state rather than triggering immediate free-roam `wasted()`.
- **`worker/missions.js` (37.1):** Import `validateMissionStart`, `scaleForCrew`, `computePayoutSplit`, `pruneDisconnected`, and `computeEligiblePayoutSplit` on the server so reservations, crew-only/heist checks, enemy/payout scaling, disconnect pruning, and final per-account payouts are authoritative.

## Check

`npm run check:crewrules` (`scripts/check-crewrules.mjs`).

## Live (A-crewjoin, `a/crew-join`, Dec 22)

- **Split.** The leader sets it on the crew picker and, until the launch, on the gather card (+/- 5%, Even).
  `/api/mission/split` takes `{ name: pct }` for exactly the players still listed (leader, invited, accepted), each
  >= 15%, summing to 100 (`computePayoutSplit`), or `null` (even); a member's token, a launched job, an array or a
  string number are refused. A changed roster (`/api/mission/invite`) resets it to even. Finish ignores anything the
  browser sends about shares: it pays `computeLiveSplit(total, players still in, stored split)`: proportional over
  the players still in (each keeps at least their 15%), even when the split doesn't name them all, sums exactly.
- **Shares shown**: invite card (`invites[].sharePct`), Join card, gather card rows, crew strip (`active.shares`).
- **Presence** (crew-flow jobs only, `watch`): each member's game pings (`/api/mission/ping`, also any status); quiet
  over `CREW_MISSION_RULES.disconnectHoldMs` (2 min): `dropped` (no share; they may join late before the first
  objective); back sooner: still in. `presenceOf` gives here / away (12 s) / gone for the crew strip.
- **Revive**: `crew-rescue.js setRescueRules({ windowSec, jobRun })`, set each frame by mission-invites.js: 30 s on a
  crew job, and a downed player in the job's own run stays in it (`activity.js setDownedCheck`) until revived or out.
- New pure helpers: `PRESENCE`, `presenceOf`, `computeLiveSplit`, `evenSplit`, `adjustSplit`.
- Not done here: role hand-over and "one player does both halves" inside the minigames, and failing the job only when
  the whole crew is down. Done since by A-crewmg: see below.
- Gates: `check:crewrules` (pure + the real World: split edits and the floor, lock at launch, disconnect and return,
  dropped share, replay pays once), `check:crew` (the 30 s window), `check:missionjoin`.

## Inside the jobs (A-crewmg, `a/crew-mg`, Dec 22)

Details and the per-job list: `docs/handoff/crew-mg.md`. In short: a crew job fails only when the whole crew is down
(`crew-run.js crewDown`); the crew's win counts for a member who went down for good; when the leader's game leaves a
run, the next member hosts it (`adoptHost` on the robberies, sea heists, the Meridian Job and the heist finales, the
prison break, Last Stand) and takes the lead on the server (`/api/mission/lead`, a new mission token, the old one can't
finish; `/api/mission/fail { handover: true }` when the leader leaves with the crew still in;
`CREW_MISSION_RULES.leadHandoverMs` 45 s for a quiet leader); a partner gone on a two-role job: the one left does both
at the solo pace; job mates picked from nearby revive like crew; the tracker shows a crew line. Gate `check:crewmg`.
