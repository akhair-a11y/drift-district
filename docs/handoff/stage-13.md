# Stage 13 handoff: driving, camera, vehicle animation, first person (Phase 1)

Owner: the stage 13 thread (same thread as stage 12). If it runs out, a fresh Claude can pick this up from here.

## What stage 13 is
Phase 1 of Abdallah's "Drift District — Gameplay, Physics and Vehicle Improvements" doc. Stages 14 (Phase 2) and
15 (Phase 3) wait until 13 is live and reported. His rules for all of it:
- Build on the existing code; don't replace the vehicle controller; no tyre simulator.
- Racing handling and drift scoring stay as they are (everything here is skipped when `v.racing`).
- Camera smoothing must not add aim delay (aiming and scoped views still snap).
- Animations are visual only: no effect on collisions or wheel positions.
- First person: no clipping, your own face hidden, no mirror cameras, a simple interior.
- FPS within about 10%; no new geometry per frame; low-quality settings still work; no multiplayer rewrite.
- After each part: checks, console errors, multiplayer still works, performance, commit. Never claim a test that didn't run.

## Parts
1. **Driving feel** (`34-vehicle-physics.js`, player car only, `v === car && !v.racing`): throttle and brake ease in,
   straight stops, real handbrake slide that recovers, yaw-rate cap so it doesn't twitch at speed. AI and police keep
   their handling. Check: `npm run check:drive`.
2. **Chase camera** (`35d-step-camera.js`): the camera is carried along with what it follows (smoothing only eases
   turns, no lag at speed), a bit farther and higher at speed, walls pull it in at once and it eases back out,
   never inside your own vehicle, reversing view looks back. Check: `npm run check:camera`.
3. **Vehicle animation**: spring body roll, pitch and heave for non-racing cars (bikes keep the old lean), landing
   and kerb kicks (`v.susY`, `v.rollV`, `v.pitchV`); doors swing with a spring and a small bounce (`stepDoor` in
   `35b-step-people.js`); bike riders lean their hips and head with the bike. Check: `npm run check:anim`.
4. **First-person driving**: eye level, dashboard, turning wheel, gauges, look around, no clipping, own head hidden.
   *(not started)*

## Status
- Parts 1-3 on branch `stage13-drive` (built on the window fix branch `fix-window-glass`). Measured cost of the
  new body spring: about 5 µs per car per step (CPU, headless). GPU FPS can't be measured in this sandbox.
- Next: merge parts 1-3 once checks pass, then part 4, then report and stop.
