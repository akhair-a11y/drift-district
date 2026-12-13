# Stage 14 handoff: player and combat polish (Phase 2 of the "Gameplay, Physics and Vehicle Improvements" doc)

Owner: the stage 14 thread. If it runs out, a fresh Claude can pick this up from here.

## What stage 14 is
Sections 1, 3, 4 and 5 of Abdallah's doc: natural on-foot movement, hand-to-hand fighting, shooting feel, falls and
impact reactions. Build on what's there (stage 6 characters, stage 9 wrestling), no separate fighting engine, no
ragdoll, no bullet simulation. Keep dash, sprint, weapons, ammo, headshots, aim assist, sniper scope, drive-by,
fall damage, parachuting and multiplayer damage working. NPCs can stay simple. Original game only.

## Parts (each on its own branch, own check gate, merged one at a time)
1. **14.1 movement** (`stage-14.1-movement`, gate `check:move`)
2. **14.2 melee** (`stage-14.2-melee`, gate `check:melee`)
3. **14.3 shooting feel** (`stage-14.3-shooting`, gate `check:shoot`)
4. **14.4 falls and impact reactions** (gate to come)

## 14.1 movement: what changed
- `src/game/gait.js` (new): planted-feet gait. `gaitAdvance` keeps a phase per character (cadence = speed / (2 × stride)),
  a duty factor (how long each foot is down) and a smoothed "stepping" factor (shuffles when turning on the spot);
  `poseGait` solves each leg with two-bone IK (thigh 0.43, shin 0.456) so the stance foot stays put while the body
  passes over it, swings the arms with elbows, and returns the hips' height (walk vault, run compression). Works in
  the body's own frame, so strafing and backing up while aiming plant the feet too. `walkT` is still a phase in
  radians (footstep sounds use `floor(walkT / π)`).
- `35b-step-people.js`: velocity eases in/out with frame-rate independent `1 - exp(-rate·dt)` (13 stopping, 15 reversing,
  10 normal, 5.5 building into a sprint); turning is capped (16 rad/s walking down to 7.5 at a full sprint) and eased;
  a landing dip after a jump or drop (`landDip`, `BLEND.keepY` so the pose blend doesn't hide it); the upper-body lean
  is taken back off the legs so leaning never drags a planted foot.
- **Shared core change (small)**: `31-online-sync.js` `posePeer` runs the same gait for friends (`p.gait`).
- Removed: hips twist with leg counter-twist (it made the stance foot slip sideways; legs use Euler XYZ, which
  wrestling relies on, so it can't be fixed by changing the order).
- `check:move` (scripts/check-movement.mjs): foot slip while planted (walk, sprint, strafe and back up while aiming,
  a friend walking), start/stop times, the same distance at 30/60/144 fps, turn rates, jump airtime and landing dip,
  running on after a landing, dash distance, no NaN. Old code: the lowest foot drifted 124% of body speed.
- Per-frame cost (headless, walking, full world): 0.601 ms before, 0.552 ms after (noise; no new meshes).
