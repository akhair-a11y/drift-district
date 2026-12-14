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
   straight stops, real handbrake slide that recovers. **Dec 14:** Abdallah found the steering "hard and stiff": the
   yaw-rate cap (tyre grip / speed) cut a full-lock turn at 60 km/h to 40 % of the old one. Up to 100 km/h the steering is
   now exactly the pre-stage-13 steering again (no cap, heavy vehicles' wheel no slower); above 100 km/h full lock stops
   adding sideways g. Gate `npm run check:steer` runs old vs new handling side by side (30/60/100 km/h, every class). AI and police keep
   their handling. Check: `npm run check:drive`.
2. **Chase camera** (`35d-step-camera.js`): the camera is carried along with what it follows (smoothing only eases
   turns, no lag at speed), a bit farther and higher at speed, walls pull it in at once and it eases back out,
   never inside your own vehicle, reversing view looks back. Check: `npm run check:camera`.
3. **Vehicle animation**: spring body roll, pitch and heave for non-racing cars (bikes keep the old lean), landing
   and kerb kicks (`v.susY`, `v.rollV`, `v.pitchV`); doors swing with a spring and a small bounce (`stepDoor` in
   `35b-step-people.js`); bike riders lean their hips and head with the bike. Check: `npm run check:anim`.
4. **First-person driving** (V until first person, in the driver's seat of any car; bikes and the helicopter keep
   the old simple view): the view starts at your own eyes (`fpEye` in `35d-step-camera.js`, from your head's
   frame, so it follows the seat, recline and body lean); your head, neck and hood are hidden, and so are a boxy
   cab's dark window backings (`v.winBacks`, they would block the view from inside); the near plane drops to
   `FP_NEAR` 0.05 in the seat. Mouse look works as before. In your own car the steering wheel turns with the
   steering and a binnacle with speed and rev needles sits behind it (`cockpit`/`stepCockpit` in `interior.js`;
   other cars keep a static wheel and binnacle in their merged interior, checked by `check:fit`). Shaped cars are
   solid up to the belt line, so `fpSetup` (once per car, about 50 ms) lifts your eyes clear of it, sits you up in a
   tall cab until you see through the windscreen, brings the wheel and dials up so their top shows, keeps them
   inside the car, and raises the dials if the rim hides them. Check: `npm run check:cockpit` (11 cars).

## Status
- **Live** Dec 14 (merged as c16bffd; first successful deploy with it: ca37a68). Stage 13 is done.
- Parts 1-4 were built on branch `stage13-drive`, on top of the window fix (775b5df on main). Measured cost: body spring
  about 5 µs per car per step, cockpit about 7 µs per step, first-person setup about 50 ms once per car (CPU,
  headless). GPU FPS can't be measured in this sandbox.
- Shared core files touched (small changes): `34-vehicle-physics.js` (player only, not racing), `35d-step-camera.js`,
  `35b-step-people.js` (door spring, bike lean), `35-step.js` (passes dt to `stepInteriors`), `04-vehicles.js`
  (`v.winBacks` list only).
- Merged with stage 19 (garage, rooftops, street objects): in `35d-step-camera.js` the garage ceiling clamp is
  applied both to the camera target (`camState.pos`, which `check:garage` reads) and to the final position after the
  wall pull-in and roof lift; a jump of over 6 m in one frame (a lift, a respawn) cuts the camera straight to the new
  view (`check:roofs`). In `34-vehicle-physics.js` the sideways slide of your car fades out below about 10 km/h, so
  tight garage ramps drive as before (`check:garage` drives the down ramp).
- Shared change outside this lane: `38-wrestling.js` keeps the arena's point light in the scene (brightness 0 when
  off) instead of hiding it. Hiding it changed the number of lights, so every material on screen compiled a new shader
  the first time it was seen in the other light state (`check:entry` caught it once the camera cut to a teleported
  player). `check:wrestle` and `check:entry` pass. The dial needles use the interior material with vertex colours, so
  your own car's cockpit adds no shader either.
- `check:camera` and `check:cockpit` move traffic off the road near your car during their driving runs (a crossing
  car could crash into yours and fail them by chance).
- Next: merge once checks pass, report, and stop. Stages 14 and 15 wait for his go. After that: priority edit P4
  (drive-by shooting), which waits for stage 14.6 (one-hand / two-hand weapon split) to be on main.
