# Stage 19: environment (garage, rooftops, street objects)

Owner's doc: "World, Entertainment, Performance and Stability Update", Part A items 1, 2 and 7 (Phase 4 in roadmap.md).
Limits from the doc: same city size, same NPC and traffic counts, measure before and after each part, original designs only
(no brands or logos). Reference pictures (polish level only): `/mnt/project-files/drift-district/refs/ref-parking-garage.png`,
`ref-rooftop-terrace.png`.

Parts, in order: 19.1 drivable garage, 19.2 accessible rooftops (about 5), 19.3 street objects that tip and slide.

## 19.1 drivable parking garage (block 5,8): done
- `driveGarage()` in `city-designs.js` replaces the old half-block garage (and the CAFE NINE apartment next to it) on landmark
  block 5,8. Ground floor, levels 1 and 2, and a roof deck (`GARAGE.LV` = 3.2 m per level, roof at 9.6 m).
- Layout (lot frame, front = +z): two shear walls at x = +-8.1 split three lanes. The west lane holds ramp ground -> L1 (climbs
  toward the back), the east lane ramp L1 -> L2 (climbs toward the front), and the west lane again ramp L2 -> roof, right over
  the first. Front and back bands and the middle are floors. Enter at the front-west opening (green sign), leave at the
  front-east one (red sign). Rails with a yellow stripe close every floor edge that drops onto a ramp.
- Details: marked bays, aisle lines, columns, level-coloured stripes on the shear walls, ceiling light panels, wall bands,
  random parked cars on every level, PARKING sign on the front.
- **New system: decks** (`src/game/decks.js`). A deck is a flat or ramped floor above the ground. `groundHeightAt(x, z, y)` in
  `02-city-build.js` now takes an optional height: with `y`, it returns the highest deck at or just below you (`deckAt`), so
  cars, people and helicopters stand on the level they are on. Without `y` it is unchanged (the ground and the old ramps).
  `ceilingAt` gives the underside of the deck above you.
- **New: height-ranged colliders.** `addCollider(..., h, y0)`: a collider with `y0 > 0` only blocks between y0 and h, so a rail
  on level 2 doesn't stop you on level 1. Vehicles (`34-vehicle-physics.js`), the player (`05-player.js`), falls
  (`16-onfoot-falls.js`), peds (`08-peds.js`) and the camera skip a collider that is above or below them. Old colliders have no
  y0 and behave as before.
- Camera (`35d-step-camera.js`): under a deck, the camera stays 0.3 m under the ceiling over you and over itself.
- Shared core files touched, each change small: `01-city-layout.js` (y0), `02-city-build.js` (decks in groundHeightAt),
  `05-player.js`, `08-peds.js`, `16-onfoot-falls.js`, `34-vehicle-physics.js` (skip colliders on other levels; pass the car's y),
  `35d-step-camera.js` (ceiling clamp). Every lane's checks were re-run (`check:all`).
- Gate: `npm run check:garage` (`scripts/check-garage.mjs`): drives in and up all three ramps to the roof (checks each level),
  then down from the roof and out the exit, drives the ground floor under the east ramp, rams 9 rails and walls at 43 km/h,
  a 72 km/h run up the first ramp (no hitting the floor above), floors under every point of every level, walks up the first
  ramp on foot, and checks the camera stays under the ceiling on levels 1 and 2 on foot and in a car. `check:city` also builds
  the garage on its own, all four ways, for z-fighting.
- Headless measure (`npm run perf:city`, draw calls and triangles, not real FPS): before (main 93dc434) and after are the same
  draw calls in every view (downtown 539, midtown 672, sunset 610, docks 589, parkside 772, heli 904); triangles 3 to 6k lower;
  72 more colliders (2495 -> 2567); city step time within noise.
- Not tested: real FPS on a device, and how it looks (the cloud browser can't draw the game). Not driven in a check: bikes,
  trucks and buses (same physics path as cars).

## 19.2 accessible rooftops: done
- Five roofs you can reach by lift: the drivable garage (block 5,8, roof deck), Hotel Altair (6,7, roof terrace), the
  tallest glass tower (7,7, helipad, ~108 m), a glass tower on 7,8 (helipad, ~69 m) and one on 7,5 (rooftop units,
  dishes, seating, ~64 m). Which Downtown lots get a roof: `ROOFS` in `city-districts.js` (block -> [lot number, kind]);
  the lot gets `lot.roof` and `glassTower` builds it. The hotel's is `roof: "terrace"` on the landmark.
- Lifts (`src/game/lifts.js`, no imports): each is a pair of points, a call post by the front door and a booth on the roof.
  On foot, E at one takes you to the other (prompt "E — LIFT TO THE ROOF" / "LIFT DOWN TO THE STREET"); the camera moves
  with you. Hooked in `33-input-handlers.js` (E) and `35b-step-people.js` (prompt), one line each.
- Roof pieces (`src/game/rooftops.js`): roof floor (a deck with `under`, see below), rail with colliders that only span
  the roof's height, lift booth and doors, call post, helipad (registered in `PADS`), rooftop units, masts with beacons,
  dishes, benches, planters, umbrella tables, string lights, decking, and a **jump ledge**: a striped platform through a
  gap in the rail (registered in `LEDGES`). There is no jump on foot, so the ledge is how you leave a roof to parachute.
  On glass towers it is long enough to clear the tier below. Nothing in rooftops.js draws random numbers.
- Decks got `under` (how deep the solid under a deck goes; roofs 1.5 to 3.2 m, garage slabs 0.3 m). Inside that you are
  put back on top, so a fast fall onto a roof can't end inside it.
- Falls (`16-onfoot-falls.js`, one line, shared with the player lane): the ground under a falling player is looked up from
  where that frame's fall started, so a fast fall can't pass through a thin floor (a garage deck).
- Gate: `npm run check:roofs` (`scripts/check-roofs.mjs`): for every lift (at least 5, and the 4 kinds by name): lift up
  lands you on the roof floor with the camera, walking the roof 8 ways you only leave by the jump ledge, off the ledge you
  fall, open the parachute and land, a 55 m/s fall lands on the roof floor, the lift down puts you in the street; a
  helicopter descending onto each rooftop helipad rests on the pad. A mutation run (rail colliders removed) made it fail.
  `check:city` also builds the helipad roof, rooftop-units roof and hotel terrace on their own, four ways.
- Headless measure (`perf:city`): same draw calls in every view as 19.1; about 3k more triangles (0.3%); 51 more colliders.
  Real FPS not measured.
- Not tested: how it looks (no screenshots here), and peds or police on roofs (they don't go there).
## 19.3 street objects: done
- Cones, trash cans, small sign posts, construction barriers and newspaper boxes react when hit
  (`src/game/street-props.js`). The city designs register them (`addProp` via `propAt` in `city-designs.js`: `cone`,
  `barrier`, `bin`, `newsBox`, `signPost`) instead of drawing them into the merged city mesh; the same random numbers are
  drawn as before, so the city is unchanged. They're drawn as one instanced mesh per kind (sign posts one per plate
  colour; news boxes tinted per instance): 7 draw calls, no shadows. Built by `buildProps(scene)` after `kitFinish` in
  `02-city-build.js`, cleared by `clearProps` at init. 763 in the city (366 signs, 254 bins, 68 cones, 67 news boxes,
  8 barriers).
- Reaction is scripted, not rigid bodies: a hit gives it a push along the hitter's way, a hop and a spin; light kinds
  tip onto their side (per-kind table `KINDS`: radius, throw, hop, spin, tip speed, friction, drag on the car), then it
  slides to a stop and bumps off walls (`circlePush` with the city colliders). Hit by: every vehicle in `vehicles`
  (yours, police, parked), traffic (`traffic[].vel`), and you on foot (a nudge; bins tip only when running).
  A car loses 0.2% to 3% of its speed on one. Barriers no longer have a collider (they slide instead).
- Limits: at most `MAX_MOVING` = 16 move at once (the oldest stops where it is). A knocked one goes home after lying still
  20 s with the camera over 40 m from it and from its home. One still moving 8 s after its last hit is stopped where it lies. Local only: friends don't see the same cones fall.
- Hook: one line in `35-step.js` (`updateProps(dt)` after `stepWorld`). Hydrants, planters, benches, mailboxes, bike
  racks and lamps stay static, as the doc asked.
- Gate: `npm run check:props` (`scripts/check-props.mjs`): every kind present, few meshes, all standing on the ground;
  your car at 15 m/s through each kind on a clear lane (thrown about 6 to 35 m, cones furthest since the car can hit them twice; tips; the car slows 3% at most); each comes to rest; a traffic car
  and walking into one; 40 hit at once never moves more than 16; 60 thrown at buildings end outside the walls; reset
  only when away; cost per frame (0.01 to 0.03 ms here).
- Headless measure (`perf:city`, not real FPS): 7 more draw calls per view (about 1%), about 15k to 20k more triangles
  drawn (1.5%) because the instanced objects aren't culled per chunk; the merged city mesh lost 18k triangles; 8 fewer
  colliders; step time within noise.
- Not tested: how it looks (no screenshots here) and real FPS.
