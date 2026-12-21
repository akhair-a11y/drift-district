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
- (Heli wedge: fixed in the heli pass below.) A heli box corner can still sit up to 0.22 m into a wall (its 2.4 m
  circle doesn't quite reach the 1.05 x 2.4 m box corners); under the 0.3 m limit.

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
- (Heli overlap was skipped here with HELICLIP=0; the heli pass below turned it back on.)
- You're swept from where the step began (`markStepStart` in 05, called from 35-step), so a teleport between steps
  (respawn, a check moving you) is never a path. A centre found inside a box goes straight out its nearest face
  (it used to move 0.35 m a frame). `check:seats`' key test had picked your own car, which `footAt` parks inside a
  block, so it now picks another parked car (test setup only; nothing it checks changed).

## Heli pass (QA round 2, Dec 14)
- Found with `HELICLIP=1 node scripts/qa/wall-hunt.mjs <seed> 80 heli`: up to 2.3 m of heli body inside low walls.
  Two causes. (1) Sinking: a heli over a rail or low wall (above `top - 0.3`, so it ignored it) drifted down past the
  top while its circle still covered it, and from then on it was inside it (between two rails 3 m apart it can't be
  pushed out of either). (2) Wedging: in a gap narrower than its 4.8 m circle, the one push pass moved it out of one
  wall into the next.
- Fix in `simHeli` (34): sinking past a wall's `top - 0.3` while the circle overlaps it stops it there (vy 0, hard
  landing damage as on the ground); horizontal pushes run up to 3 passes; if it still overlaps it goes back to where
  it was this frame (`heliOverlap` / `heliDepth`, `HELI_R`).
- `check:walls` now counts heli body overlap (HELICLIP=1) and adds heli-only runs at seeds 10 and 1 (40 trials),
  both of which fail on the old code. `check:heli`, `check:heliswing`, `check:heliroute` pass.
- The hunt's TRACE now also lists every collider the body overlaps each frame, with its top.

## Knockdown slide into a wall over a low box (QA round 3, Dec 14)
- Wall hunt seed 31 (`knock/30/10`): knocked flying at 30 m/s over a 0.45 m box into the wall behind it. The ground
  was looked up before the wall push, out where the wall had stopped you, so you sank into the box for about 0.4 s
  and then popped up on it; the slide speed also kept pushing into the wall every frame.
- Fix in the knocked-flat step (35b): after `pushWorld`, the speed into the wall is removed and the ground is looked
  up again where you were pushed to. `check:walls` adds a knockdown run at seed 31. Wider hunt, seeds 21-32 (all
  kinds, about 5,900 trials): nothing else found.

## Helicopters through roofs (QA, Dec 14 afternoon)
- His report: a heli flew down through the roof of Ayan Autos and Race HQ. Cause: hollow buildings (walls with a roof on top)
  had colliders for the walls only, so above the walls there was nothing to land on and the heli dropped inside.
- Fix, shared code: `addRoofOf(mesh)` in 01-city-layout.js adds a roof slab collider (y0 = the roof's underside, h = its top)
  from the roof mesh's box. Called for every hollow building: Ayan Autos and the style studio (17), Race HQ (26), the gun shop,
  the respray canopy (13). A new hollow building only needs `addRoofOf(roof)`.
- Code that reads colliders now respects y0 (a slab above you doesn't block you): bullets (18), police heli and wanted line of
  sight (13, 11), traffic pushes (07), climbing (climb.js). Players, peds, cars, camera, landHeightAt already did.
- Heli wedge, second case: sinking into a gap between a tall wall and a low box narrower than the heli wedged it 0.3 m into
  the box. The wedge fallback now also puts it back at the frame's start height when only that kept it over the box.
- Gate: `npm run check:roofdrop` drops a heli at full descent onto each of those roofs (60/30/20 fps, centre and off centre,
  8 and 30 m/s); it must stay on the roof. Fails on the old game (59 of 60 drops went through). The wall hunt also has a
  `roof` mode (random heli drops onto roof slabs and tall tops).

## Invisible posts round Sweeney Jeans (QA, Dec 14 evening)
- His report: his car stopped dead on open ground next to Sweeney Jeans. Cause: the four trees round the store
  (17-garage-style.js) are planted after the city build sets the tree pool's drawn count (02-city-build.js), so they
  had their 0.6 m x 3.5 m collider but were never drawn: four invisible posts.
- Fix, shared code: addTree and addBox (01-city-layout.js) keep the instanced count current, so anything planted or
  built later, by any lane or the city redesign, is drawn as well as solid.
- Gate: `npm run check:solid`: every planted tree and box is drawn; a ray straight down onto every switched-on collider
  (not parked-car spots or roof slabs) meets a drawn surface above knee height; no collider stands in a road's lanes
  (road-net onRoad, 1.5 m in from the edge). Fails on the old game with exactly those four posts.
- Also checked: the whole map driven in straight lines (about 1000 runs): no other stop with nothing drawn in front.

### Bank roof (Dec 14)
The Meridian Trust bank (bank.js) is hollow like the garages, so it gets a roof slab too (addRoofOf on its roof trim)
and a drop spot in check:roofdrop. check:heist's "blocked" test skips roof slabs (y0 >= 2), same rule as the others.
The wall hunter aims only at standing walls (no y0 > 0.5), so adding a roof slab doesn't reshuffle a seed's trials.
B9 regression covered by seed 7. The original box moved, so the hunter rebuilds it after the random hunt and replays 31 headings each for the player and police cars at 90 m/s and 30 fps. No clipping reproduced. No physics changes.

### Walking through a friend's car online (Dec 14)
His report: online, he stood inside PLAYER42's parked car with the ride-along prompt showing. Friends' cars are drawn
from the network (31-online-sync.js builds them and drops them from `vehicles`, and netTick refills `remoteVehs` with
them every frame), so the on-foot push (pushFromVehicles) and the roof test (vehicleTopAt) in 05-player.js never saw
them. Both now loop over carsAround(): your world's cars plus every visible car in remoteVehs. You stop at the side of
a friend's car (0.37 m out, well inside the 3.2 m ride-along reach), a friend's car rolling into you pushes you aside,
and you can stand on its roof. Gate: check:peercar, on the old map and the new one (fails on the old code: 0.91 m inside, falls through the roof).
Note for the test: passing traffic shoves you too (35c-step-world.js), so check:peercar keeps traffic off every frame; a traffic
car can still squeeze you against a parked car for a frame or two, left as is.
- B9 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.
