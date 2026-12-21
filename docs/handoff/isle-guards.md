# Island guard AI (`41.6` stub)

- Module: `src/game/isles/isle-guards.js` (pure, zero DOM/three.js deps, immutable, deterministic).
- Gate: `npm run check:isleguards` (`scripts/check-isleguards.mjs`, included in `check:all`).

## Conventions
- Coordinates & heading match `src/game/mg-npc.js`: `heading = Math.atan2(dx, dz)`, forward vector `(Math.sin(heading), Math.cos(heading))`.
- `dt` arguments (`stepPatrol`, `stepDetection`, `tickAlarm`) are in **seconds**; tuning alarm delays (`alarmDelayMs`, `mastCutDelayBonusMs`, `radioDeskDownDelayBonusMs`) are in **milliseconds**.

## Exports
- `ISLE_GUARD_TUNING`: `baseDetectRate`, `crouchMult` (`< 1`), `nightMult` (`< 1`), `searchlightMult` (`> 1`), `searchlightOnlyRate`, `detectDecayRate`, `patrolSpeed`, `towerSweepSpeed`, `alarmDelayMs`, `mastCutDelayBonusMs`, `radioDeskDownDelayBonusMs`, `patrolBoatCount`, `kingfisherHeliEnabled`.
- `createIsleGuardSystem({ islandId, guards, towers, hasHeli, radioDeskGuardId, radioMastIntact })`
- `stepPatrol(sys, dt, { blackout })` — advances alive guards along `patrolPoints` (wrapping) and sweeps active tower searchlight cones; blackout forces `searchlightOn: false`.
- `stepDetection(sys, target, { dt, isNight, crouched, blackout })` — computes detection delta (slower at night and crouched, faster in active searchlight cones, tower cones disabled on blackout). Hitting `1.0` starts radio call and alarm countdown.
- `reportSuspicious(sys, kind, pos)` — `"body"` or `"cut_fence"` triggers radio call and alarm countdown.
- `disableRadioMast(sys)` / `incapacitateRadioDesk(sys)` — idempotently delays alarm (adds bonus immediately if counting down, or raises total delay before a call starts; `incapacitateRadioDesk` also marks `radioDeskGuardId` not alive).
- `tickAlarm(sys, dt)` — advances countdown; once expired sets `alarmActive: true` and `reinforcements: { patrolBoats, helicopter: hasHeli && kingfisherHeliEnabled }`.
- Helpers: `isPointInCone`, `computeAlarmDelayMs`.

## Wiring into `39.1` house guards & `mg-npc.js`
Once `39.1` (`src/game/house-guards.js`) and `41.2`-`41.5` island placements are live:
1. Build one `createIsleGuardSystem(...)` per active island instance on host only when a player nears or during a sea heist (per `stage-41.md`: nothing runs when no player is near). Pass `hasHeli: true` only for Kingfisher Island (`41.4`).
2. Sync each living guard's `{ x, z, heading, alive }` with its `mg-npc.js` squad ped each tick (do not bypass `mg-npc.js` hit/knockdown handling; forward guard death for `radioDeskGuardId` to `incapacitateRadioDesk(sys)`).
3. Feed line-of-sight / occlusion checks from `rayHit` before or around `stepDetection` (the stub checks cone geometry only) so walls/buildings block sight on the live island.
4. Connect Kingfisher's generator blackout switch to `{ blackout: true }`, its radio mast sabotage interaction to `disableRadioMast(sys)`, and guard body / cut-fence discovery triggers to `reportSuspicious(sys, kind, pos)`.
5. When `sys.alarmActive` transitions from `false` to `true`, alert the `39.1` / `mg-npc.js` combat squad and spawn `sys.reinforcements.patrolBoats` Coast Guard/smuggler boats (plus a helicopter when `sys.reinforcements.helicopter` is `true`).
