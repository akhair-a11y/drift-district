# Going through walls (P8, QA lane, Dec 14)

Abdallah: "sometimes u go through a wall and its like a glitch, either with a vehicle or by yourself".

## What was wrong (found by `scripts/qa/wall-hunt.mjs`)
- Walls were only checked where you ended up each frame. A fast car, a sprint on a slow frame (the first seconds of a
  game run at 20-30 fps), a knockdown slide or a skydive covers more than a thin rail, post or wall in one frame and
  came out the other side.
- `circlePush` (01-city-layout.js) moved a centre that was inside a wall only R out from where it was, not out to the
  wall's face. Running into a wall or a corner of two walls every frame crept you through it a few cm a frame.
- Cars met walls with three circles down the middle: corners went ~0.35 m into a wall at an angle or when scraping
  along it, and a bus's sides ~0.9 m between its circles.
- A skydive landing on a low block next to a building sank into the block's top (bodies land a little low) and got
  pushed sideways into the building.

## The fix
- `sweepPush(pos, vel, c, R, rest, px, pz)` (01): circle vs box along the path from last frame's spot. If the move came
  in from outside, it stops at the face it came in by; if the centre was touching and is now inside, it goes back out
  the side it was on. No path given (a teleport) falls back to `circlePush`. `circlePush`'s inside case now pushes out
  to the nearest face.
- `pushWorld` (05) keeps each character's last pushed spot (`_wpx/_wpz/_wpy/_wpk`) and sweeps from it when it was on the
  last game step, at about the same height and under 4 m away (otherwise it's a teleport: plain push), two passes for
  corners. `tickWorld()` runs once per game step (35-step.js).
- Skydive (16 `stepAir`): sweeps from the frame's start, two passes; a block you were above at the start of the frame
  (allowing for the low landing) is something to land on, not a wall.
- Vehicles (34): every body circle sweeps from where it was before this frame's move (no path after a 12 m+ jump);
  `bodyCircles(v, R, off)` adds circles down the middle so long bodies have no gaps, and a 0.6 m circle at each corner
  for cars and bigger (not bikes). The helicopter's circle sweeps too.

## Checks
- `check:walls` (in check:all and deploy.yml) runs the wall hunter at two fixed seeds: cars, bikes, police cars,
  helis, running, sprinting, knocked flying, skydiving, into thin rails, posts, building walls and corners, at
  60/30/20 fps. Before the fix: 67 pass-throughs and 332 frames with a centre inside a wall; now none.
- More: `node scripts/qa/wall-hunt.mjs [seed] [trials] [what] [fps]`, `TRACE=what/fps/trial` prints one trial frame by
  frame, `V=1` prints as it finds things.

## Known, not fixed
- A helicopter coming down into a gap narrower than itself (between a low wall and a box) ends up overlapping one of
  them: its one 2.4 m circle can't fit. Rare; it isn't going through anything.

## Officers stuck behind walls (found while landing this, Dec 14)
`check:cops` started failing on this branch: the corner circles park police cars a metre differently, and with the
default seed every officer ended up pressed against the wall of a walled lot with no clear shot for 75 s (main fails
the same way with HEADLESS_SEED=9). Cause in `copShoot` (19-melee-npc.js): the sidestep "peek" spots could be on the
far side of the wall (the officer walked into the wall forever), and when none was clear they never went round.
Fix: a peek spot must be walkable in a straight line (`canWalkTo`), and if no sidestep clears the shot, the officer
heads to a spot on a ring round you at a firing distance (20-32 m), a little further round each try (`FLANK`).
check:cops passes on seeds 1-3, 9, 11-14 (main failed seed 9). Police/stage 20 owners: this is a small step, not the
living-world AI; replace it freely there.

## Second pass (Dec 14, after the full suite)
- `sweepPush` now only steps in when the centre's path goes within a quarter radius of a box (or across it); a slide
  along a face or round a corner is left to `circlePush`. The first version used the full-radius box, which made
  square corners: cars stopped on kerbside props (`check:laps`) and a player sliding along the gun shop front stuck
  at the wall's end (`check:ammo`).
- The skydive step records where you are for the next step on foot, so a landing slide is swept too.
- Still known: heli body (one 2.4 m circle) can overlap a box corner; `check:walls` runs with HELICLIP=0.
- You're swept from where the step began (`markStepStart` in 05, called from 35-step), so a teleport between steps
  (respawn, a check moving you) is never a path. A centre found inside a box goes straight out its nearest face
  (it used to move 0.35 m a frame). `check:seats`' key test had picked your own car, which `footAt` parks inside a
  block, so it now picks another parked car (test setup only; nothing it checks changed).
