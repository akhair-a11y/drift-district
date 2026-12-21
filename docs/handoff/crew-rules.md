# Stage 37.8 — Crew rules during a mission (stub)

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
