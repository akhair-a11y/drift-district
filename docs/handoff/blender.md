# Blender car models (Dec 14, 2026)

Owner's ask: "add blender ... so the 3d animations and cars look even better". Trial: one car, the Ayan GT (your own
car), modelled in Blender and loaded in the game, with the old code-built car kept behind a setting to compare.
Then (Dec 14, his words): "okay do all the cars, and also do the players really realistic with the blender, make sure
the physics stays good". Cars go in batches, police first; players are another thread (not this file).

## State
- Live: the Ayan GT uses the Blender model by default. Settings > Graphics > Car model: NEW / CLASSIC (switches live).
- Restore point: `6174dc7` (the `main` before this; tag pushes are refused). CLASSIC also brings back the old look
  without a redeploy.
- Batch 1 (sedan body): the police cruiser, taxis and sedans, both the cars you drive and the instanced traffic.
- Batch 2 (`suv.py`, `super.py`, `van.py`): SUVs, supercars and vans, driven and in traffic. The van has one door a
  side (no `DoorR` in its spec; `dressCar` copes).
- Batch 3 (`tools/blender/heavy_kit.py` + `tools/blender/heavy/{truck,bus,ems,fire}.py`): box truck, city bus,
  ambulance, fire truck, driven and (truck, bus) in traffic. The emergency light bars are kept (`userData.keep`) and
  lifted onto the new roof.
- Parked cars (owner, Dec 14: "lots of car around the map that are like blocks and not driveable, make them actual
  cars."): see "Parked cars" below.
- Batch 4 (`tools/blender/bike.py`): the motorcycle, driven and in traffic. Lofted tank, tail and nose fairing,
  front fender, screen, lamp pods, chrome forks and exhaust, plate under the tail. No doors (`dressCar` skips door
  parts a car doesn't have). Plates: a model can give `plateAt: [[y, z|null, dir]]` (dir -1 front, +1 rear) and
  `plateW` instead of the default raycast pair. `check:model` counts 2 wheels for it and skips the seat poke-out test
  (a rider sits on a bike, not in it).
- Far parked cars use materials the traffic already draws with (`tWheel.material`, `lampGlowMat`), so no new shader
  programs get built the first time one comes into view.
- Helicopter: stays as it is (owner, Dec 14: "heli is fine"). It is already a lofted model (`heli-model.js`), shared
  with the police helicopter.
- Lane closed Dec 14: every car, truck, bus, emergency vehicle and the motorcycle have Blender bodies, and parked cars
  are real. New vehicle types follow "Adding the next car" below.
- Promises to keep for every batch (owner agreed): a triangle budget per car and no textures; every model read at
  start-up, nothing loaded mid-play; frame cost measured before/after (stop and say so if it gets worse); all cars
  together well under 1 MB of download; physics, seats, doors, damage, paint and online unchanged; CLASSIC selectable.

## Files
- `tools/blender/car_kit.py` + `tools/blender/cars/<name>.py`: every car after the GT. The kit is the GT script made
  generic; a spec file is numbers only (profiles, door cut lines taken from the game's hinges, glasshouse, lamp
  pockets, CUTS for grilles/intakes, trim slabs, pipes, dash). `blender -b -P tools/blender/car_kit.py -- sedan OUT.glb
  [PREVIEW.png [width] [views]]`. Specs without `OWN_WHEELS` share the GT's rim and tyre (scaled in the game: `wr`,
  `tyreW` in `MODELS`), so they ship no wheels.
- `tools/blender/ayan_gt.py`: the bpy script that builds the GT (kept as it is; it's live) (profiles at the top: `W` width, `YB` floor, `YF`
  shoulder top, `YC` centre line, `SH` shoulder height, `HT`/`BW` glasshouse; `CABIN` squares the shoulders beside the
  seats). Game axes: x = car's left, y = up, z = forward; `G(x, y, z)` converts to Blender.
  `blender -b -P tools/blender/ayan_gt.py -- OUT.glb [PREVIEW.png [width] [views]]` (views: front, rear, side, top,
  nose, tail; Cycles, CPU, no denoiser).
- `tools/blender/pack-glb.mjs`: quantizes the export (int16 mm positions, int8 normals, u16 indices) into
  `assets/models/<name>.glb` (opens in any glTF viewer) and writes `src/game/models/<name>.glb.js`: base64 of the
  compact copy (`compact.mjs`), which `readModel()` in `car-model.js` reads (normals worked out at start-up).
  `check:model` proves the compact copy is the .glb (same points and triangles, normals agree).
- `tools/blender/build.sh [preview] [names]`: runs both for every model (or the ones named). Commit the two outputs
  together (`check:model` compares them).
- `src/game/car-model.js`: reader, `MODELS` (one entry per model: wheels, wheel x, plate heights), `MODEL_OF` (traffic
  type -> model), `dressCar(v, key, M)` / `setCarMode` (old names `dressGT` / `setGTMode` still work), `liftWithRoof`
  (police light bar, taxi sign ride on whichever roof shows) and `trafficParts(key)` (the instanced traffic parts, split
  by material because r128 tints every material of an instanced mesh). Per car: `buildOwnCar` and `buildFromTraffic`
  (end) dress the car; `12-police.js` paints the new door skins white (`d.skin`). Traffic: `07-traffic.js` init keeps
  both part sets per shape (`TSHAPE[key].classic` / `.neu`) plus `head` / `tail` instanced lamps (tail lit per car on
  braking); `syncTrafficModels(mode)` swaps geometries.
  `carModelMode()` and `syncCarModels()` live in `04-vehicles.js`; `35-step.js` calls `syncCarModels()` each frame
  and `syncTrafficModels(carModelMode())` each frame (cheap: they only act when the setting changes). Setting:
`carModel` in `src/config.js`, `SettingsMenu.jsx`.

## Parked cars
- One list: `src/game/parking-spots.js` (`PARK_SPOTS`, `addParkSpot`). Curbside spots come from the curb props of
  `02-city-build.js` (added in `24-parked.js` init; their old boxes are zeroed, their collider stays); car parks,
  garage decks, house drives and the dealership come from `lotCar()` in `city-designs.js` (it adds the spot and a
  collider; it no longer draws boxes and makes no R() calls, so the city's random layout is unchanged). Stage 27
  (map makeover) moves spots by moving those calls. 348 spots (177 curb, 171 lot) on Dec 14.
- `24-parked.js`: near you the spot is a real car (`buildFromTraffic`: enter with F, drive, dents, explodes), its
  collider off. `LIVE`: at most 8 live (plus all within 30 m; from 80 m), 2 built per half second, dropped past 130 m (a wreck
  or a badly hurt one doesn't come back as new). The rest, up to 120 within 360 m, are instanced: NEW draws the
  far-away model (`lodParts` in `car-model.js`, built by `tools/blender/lod.py` from the main .glb, about 900
  triangles, parts paint/glass/trim/lamps); CLASSIC draws the nearest 16 in the code-built shape and the rest with
  the far-away model. Far ones cast no shadows.
- Explosions: `explodeAt` calls `parkHooks.wake`, which makes the parked cars within 13 m real first (16 at most),
  so they take the blast and chain like any car.
- Taken spots: driving a parked car more than 3 m off its spot (or it being removed) empties the spot for good.
  Online the host keeps `parkTaken` and sends it as `pk` in the world message; a guest's take is a `pk` event to the
  host (`31-online-sync.js`).
- Gate `check:parked` (spot list, real car on the spot, far budget, F in and drive, explosion wake, online).
- LOD files: `build.sh` makes `<name>-lod` for `LODS="sedan suv super van"`. A full `build.sh` rerun rebuilds the
  main models too and their bytes change (Blender isn't byte-stable), so to remake only the far ones run `lod.py`
  on the committed `assets/models/<name>.glb` and pack it with `compact.mjs`.

## Adding the next car
1. Read the type's hard points from the game (`scripts/tmp/` scratch dump of `buildFromTraffic(type)`: body, doors'
   hinge z and length, wheel x/z/r, seats). Write `tools/blender/cars/<name>.py` (copy `sedan.py`).
2. `tools/blender/build.sh preview <name>` and look at `assets/models/<name>-preview-*.png` (don't commit those).
3. Add it to `MODELS`, `MODEL_OF` and the imports in `car-model.js`, and to `FILES`/`BUDGET`/`CARS` in
   `scripts/check-model.mjs`. If the type is instanced traffic, `07-traffic.js` picks it up from `MODEL_OF`.
4. `check:model`, `check:fit`, `check:cars`, `check:glass`, `check:entry`, then `node scripts/shot.mjs <name>` and
   `TONLY=<name> node scripts/shot.mjs traffic` (both take `CARMODEL=classic`).

## Installing Blender in a cloud session
`download.blender.org` is blocked by the proxy. Use apt: `apt-get install -y blender python3-numpy` (Blender 4.0.2;
numpy is needed by the glTF exporter). No Draco, no OpenImageDenoise.

## Rules learned
- Every closed part must stay closed (the seat fit uses ray parity). Door skins are solidified; the glasshouse is one
  closed shell that reaches below the belt.
- Seat fit: the driver needs about 0.84 m of inside width at y 0.80 near z 0, the back seat needs the roof at about
  1.14 at z -0.85 and a floor at 0.125. The body isn't perfectly mirror-symmetric after triangulation, so leave a
  couple of centimetres of margin (the fit is worked out on one side and mirrored). `check:model` tests every seat on
  both sides in both modes.
- Keep the inner arch cut at x 0.63 or wider, or the driver's feet poke into the wheel arch and seat fitting takes
  seconds (the start-up warm-up allows well under one).
- Seat fitting is about 6 times quicker since Dec 14 (`seat-fit.js` counts ray crossings over a flat triangle list
  instead of three's raycast; same seats to the millimetre on every vehicle, both modes). The fire truck's front seats
  went from about 600-1300 ms to about 150 ms, well under `check:model`'s 1 s.
- A bike's wheels hang off `v.body` (a car's off `v.group`): `dressCar` leaves every wheel group out of the classic set,
  or NEW mode hides them (the live bike had no wheels for a few hours on Dec 14). `check:model` now fails if a wheel
  isn't drawn or any part on show hangs more than 3 cm below the tyres.
- The classic inner door cards are hidden in NEW mode (they poke through the slimmer doors).
- Budget: car 16,000 triangles, 48 draws (`check:cars`); model with its wheels 13,500 (GT) / 13,000 (the rest)
  (`check:model`).
- Roof gear (light bar, taxi sign) is added after the body: call `liftWithRoof(v, meshes, z)`; anything added before
  `dressCar` that must stay in both modes needs `userData.keep = true`.

## Cost (measured Dec 14)
- With the bike: all model files (14, LODs included) 1,022 KB raw / 324 KB gzip / 239 KB brotli; the bike is 11 KB
  brotli. Frame (`perf-cmp`, classic -> new, bike traffic included): draws 1515 -> 1492, scene triangles 1503k ->
  1451k, shadow 472k -> 510k, step the same (noise).
- Model data in the bundle, all five so far (GT, sedan, SUV, supercar, van): 508 KB raw / 180 KB gzip / 134 KB
  brotli, about 30 KB brotli a model since the compact form (`tools/blender/compact.mjs`: delta-coded positions and
  indices, no stored normals). Before it, the base64 .glb copies cost about 50 KB brotli each. The rest of the cars
  (about eight more models) should land the set around 400 KB brotli, well under 1 MB.
- Batch 2 frame cost (`scripts/tmp/perf-cmp.mjs`, same city and traffic, classic -> new): draws 1484 -> 1467-1475,
  scene triangles 1061k -> 1045k, shadow triangles 486k -> 517k, step 0.67-0.77 ms -> 0.57-0.81 ms (noise).
- Parked cars (`scripts/tmp/perf-park.mjs`, NEW, whole scene uncounted for culling/fog, parked on vs none at all):
  draws 1183 -> 1491 (the old parked set, 10 live cars and boxes, was about the same), triangles 1227k -> 1448k
  (+127k far instanced, the rest the live cars), shadow 440k -> 507k (far ones cast none), step 0.62 -> 0.73 ms.
- Batch 1 frame cost: draws 1478 -> 1473, scene triangles 1066k -> 1067k, shadow 492k -> 511k, step the same.
- Download: +217 KB raw / +96 KB gzip / +75 KB brotli in the JS bundle (base64 doesn't compress well; a separate
  fetched .glb would be about 46 KB brotli, but the car would then have to wait for it).
- Start-up: about 40 ms once to read and prepare the model. Building a car: same as before.
- Per frame: fewer triangles (12,182 vs 14,878) and draws (28 vs 41) than the classic car.
- A crash dent: about 3 ms on the new body vs 1.7 ms on the classic (crease shading on more vertices); only on hits.

## Reflections going black and white (fixed Dec 14, `check:reflect`)
- Owner's report: "live reflection bug where suddenly turns black and white". Cause: the live reflection cube
  (Ultra, `21-graphics.js`) is a 128 px half-float picture. A glancing highlight on glossy paint or glass can come
  out above 65,504 (three's minimum roughness lets GGX reach about 1e5 or more), which a half float stores as
  infinity. Mip building spreads it, the maths after it makes NaN, every reflective surface turns black with white
  bloom round it (bloom clamps), and it stays, because the next cube is drawn from surfaces reflecting the bad one.
- Fix: `src/game/safe-shade.js`, called first thing in `00-scene.js` init, patches three's shared shader chunks:
  every material's colour leaves the shader with NaN set to 0 and clamped to 0..512 (`tonemapping_fragment`), and
  every reflection sample is cleaned the same way (`envmap_physical_pars_fragment`, `envmap_fragment`), so a cube
  that went bad heals within one cycle. 512 is far above what bloom (clamps at 60) or the screen can show.
- Rules: a new custom `ShaderMaterial` that reflects or can get very bright should `#include <tonemapping_fragment>`
  after writing `gl_FragColor` (the water in `map-edge.js` does). Reflective materials in `sharedRefl` /
  `reflectList` must stay built-in (`check:reflect` fails otherwise). If three is upgraded, the chunk text the patch
  looks for may change: `check:reflect` reports the guard counts.
