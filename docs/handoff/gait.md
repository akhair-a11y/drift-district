# Handoff: natural posture and running (R23, lane B-gait)

Sir (Dec 15): characters stood goofy and ran like robots; copy postures from real people; body weight should change
the posture.

## What it is
- `src/game/models/mocap-cycles.js`: real motion capture (Quaternius Universal Animation Library, CC0), baked onto
  this game's skeleton by `tools/mocap/bake.mjs` (re-run it to re-bake; source is the J-Ponzo glTF mirror, credits in
  `assets/models/CREDITS-motion.md`). Walk, jog and sprint cycles (48 poses each: chest, head, arms, elbows, hips
  height, heel/toe roll, each foot's path) and a 2.5 s idle (breathing, weight shift, stagger of the feet).
- `src/game/gait.js` (same exports as before: `gaitParams`, `gaitAdvance`, `poseGait`, `legIK`, plus `bodyWeight`):
  blends idle -> walk -> jog -> sprint by speed (walk hands over to a jog between 1.6 and 3 m/s, human cadence),
  plays the captured chest, head and arm motion, and drives the feet along the captured paths with planted stance
  (a down foot moves back at exactly the body's speed), an exact two-bone solve for this rig's Euler order, heel rise
  behind and toe lead in front instead of hip dips, the run's footfall a little under the body.
- Body weight (`bodyWeight`: BASE sliders `look.mh.{fat,mus}`, else the build picker): fat widens the stance and the
  running track, holds the arms out, adds side sway, lowers the knee lift and lengthens foot contact; muscle stands
  taller with a broader chest and slightly flared arms. Continuous, so slider bodies blend.
- `poseGait(..., hipDrop, calm)`: a big hipDrop (crouch) keeps a walking foot contact; `calm` = aiming steadies the
  chest and head. `r.gaitPitch` = the hips' lean it solved under (online peers take it off the thighs);
  `r.footRoll`/`r.footK` drive the shoes' heel-toe roll in `stance.js` (none when standing still).

## Shared files touched (HEADS-UP in LOG)
- `35b-step-people.js`: passes aim as calm; dropped the old +0.2 sprint lean and most of `idleLife` (the capture
  breathes now; a small head glance and melee arm breathing stay).
- `31-online-sync.js` `posePeer`: crouch drop and aim into `poseGait`, lean taken off the thighs, old sprint lean gone.
- `stance.js` `shoes()`: the captured heel/toe roll while moving.

## Gate
`npm run check:mocap` (in check:all): capture present and credited; arms against legs, shoulders against hips, more
lean with speed; idle alive with feet still; planted feet on classic, new and four BASE bodies at 1.4/5.3/8.7 m/s;
body-weight effects; no joint pops from standing to a sprint and back; aiming steadies the chest.
