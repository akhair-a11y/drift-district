# Fix: ground flickering from the helicopter (Dec 13, 2026)

Owner's report: "when you go up helicopter, the roads and ground glitchy, its like flickering, fix that glitch, fix for online too".

## Cause
- The street-level surfaces are separate flat layers a few millimetres apart: outskirts ground 0.0, asphalt 0.005,
  sidewalks 0.02, road dashes and zebras 0.03, the city kit's lot floors, yards, paths and markings 0.035 to 0.06,
  plus decals (skid marks, lamp light pools, pads, rings, interior floors).
- The 2600 m outskirts ground plane lay right under the whole city, 5 mm below the asphalt.
- Only some layers had polygonOffset, and not in order of height.
- The camera's near plane was fixed at 0.1 m with a 24-bit depth buffer. The depth step at distance d is about
  d² / (near · 2^24): 1.3 cm at 150 m, 5 cm at 300 m. From up high you see a lot of ground far away, where the step is
  coarser than the gaps, so layers flickered through each other. Online is the same (same scene and materials).

## Fix
1. `01-city-layout.js`: the outskirts ground is a ring (ShapeGeometry with a ±HALF hole), so nothing lies under the city's asphalt.
2. `ground-order.js` (new): one depth order for every flat at ground level. Asphalt 0 < sidewalks 2 < kit ground
   4 + bias < paint and decals 6 + bias, in depth steps, where bias = 4 steps per 5 mm above 3 cm (below 20 cm).
   - `groundBias(mat)`: vertex-shader version for the city kit's merged ground and paint (faces at many heights).
   - `groundDecal(mat, y)`: polygonOffset version for a flat at height y. All polygonOffsetFactor -3 (sidewalks -1).
   - Applied in: `city-kit.js` (ground, paint), `01-city-layout.js` (sidewalks, road paint), `02-city-build.js` (park
     ponds, plaza rings), `03-time-weather.js` (lamp light pools), `04-vehicles.js` (heliport aprons; car blob
     shadows and pads -3/-8), `06-skids-input.js` (skid marks), `13-police-heli-hq.js` (police lot, lines, respray
     ring), `17-garage-style.js` (garage ring, bay lines, style ring), `19-melee-npc.js` (pickup rings),
     `26-race-core.js` (race start ring), `waypoint.js` (waypoint ring), `interiors.js` (painted floors).
   - New flat things at ground level: wrap the material in `groundDecal(mat, y)` (one material per height), or keep
     them 3 cm or more above anything under them. `check:flicker` fails otherwise.
3. `cam-near.js` (new), called once per frame in `35d-step-camera.js`: the near plane rises 5 cm per metre of
   height (0.1 m to 4 m), never past 0.3 × the distance to what the camera follows, 0.45 × the distance to any
   collider, vehicle, friend's vehicle or friend online. First person, the scope and the free camera keep 0.1 m.
   It drops at once and rises gently. Stage 13's first-person driver's seat near plane (`FP_NEAR`, 0.05 m) is passed
   in as the base: `nearT` in `35d-step-camera.js` is the near plane up close, and `updateNear` applies it (stage 13
   used to set `camera.near` every frame itself, which kept it at 0.1 m up high). Depth step at 300 m: 0.13 cm in a helicopter at 80 m and up, 0.25 cm
   skydiving, 0.35 cm on the 108 m roof (was 5.36 cm everywhere).

Shared core files touched (small): `35d-step-camera.js` (one call), `01-city-layout.js`, `city-kit.js`, `04-vehicles.js`.
Other lanes' files: one material line each (list above).

## Gate: `npm run check:flicker`
1. The outskirts ground has no triangle under the city and covers everything outside it.
2. Every pair of overlapping ground-level flats (whole scene, about 27,000 pieces) less than 3 cm apart is drawn in
   order: the higher one at least 2 depth steps nearer and with no smaller polygonOffset factor.
3. Near plane at a helicopter at 30, 80, 150 and 300 m, skydiving at 1200 m, on the tallest roof, on the street and
   in first person; online with a friend's helicopter 4 m away and a friend 2.5 m away (it must pull back in).
Headless only (no GPU here): it checks the depth order and near plane, not pixels on screen.

## If it comes back
- Flicker between two particular surfaces: run `check:flicker`, it names the pair and heights.
- Something close to the camera cut off when up high: lower `SUBJ`/`SOLID`/`NEAR_MAX` in `cam-near.js`, or add that
  thing to the checks there.
- To undo the near plane alone: remove the `updateNear(...)` line in `35d-step-camera.js` (near stays 0.1).
