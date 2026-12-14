# Blender car models (Dec 14, 2026)

Owner's ask: "add blender ... so the 3d animations and cars look even better". Trial: one car, the Ayan GT (your own
car), modelled in Blender and loaded in the game, with the old code-built car kept behind a setting to compare.

## State
- Live: the Ayan GT uses the Blender model by default. Settings > Graphics > Car model: NEW / CLASSIC (switches live).
- Restore point: `6174dc7` (the `main` before this; tag pushes are refused). CLASSIC also brings back the old look
  without a redeploy.
- Not done yet: other cars. Traffic is instanced from `07-traffic.js` shapes, so a Blender traffic car would need its
  parts packed per shape (body, glass, trim...) rather than per car.

## Files
- `tools/blender/ayan_gt.py`: the bpy script that builds the car (profiles at the top: `W` width, `YB` floor, `YF`
  shoulder top, `YC` centre line, `SH` shoulder height, `HT`/`BW` glasshouse; `CABIN` squares the shoulders beside the
  seats). Game axes: x = car's left, y = up, z = forward; `G(x, y, z)` converts to Blender.
  `blender -b -P tools/blender/ayan_gt.py -- OUT.glb [PREVIEW.png [width] [views]]` (views: front, rear, side, top,
  nose, tail; Cycles, CPU, no denoiser).
- `tools/blender/pack-glb.mjs`: quantizes the export (int16 mm positions, int8 normals, u16 indices) into
  `assets/models/ayan-gt.glb` and writes `src/game/models/ayan-gt.glb.js` (base64).
- `tools/blender/build.sh [preview]`: runs both. Commit the two outputs together (`check:model` compares them).
- `src/game/car-model.js`: reader + `dressGT` / `setGTMode`. Called from `buildOwnCar` (`04-vehicles.js`, end).
  `carModelMode()` and `syncCarModels()` live in `04-vehicles.js`; `35-step.js` calls `syncCarModels()` each frame
  (cheap: it only acts when the setting changes). Setting: `carModel` in `src/config.js`, `SettingsMenu.jsx`.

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
- The classic inner door cards are hidden in NEW mode (they poke through the slimmer doors).
- Budget: car 16,000 triangles, 48 draws (`check:cars`); model 13,500 triangles (`check:model`).

## Cost (measured Dec 14)
- Download: +217 KB raw / +96 KB gzip / +75 KB brotli in the JS bundle (base64 doesn't compress well; a separate
  fetched .glb would be about 46 KB brotli, but the car would then have to wait for it).
- Start-up: about 40 ms once to read and prepare the model. Building a car: same as before.
- Per frame: fewer triangles (12,182 vs 14,878) and draws (28 vs 41) than the classic car.
- A crash dent: about 3 ms on the new body vs 1.7 ms on the classic (crease shading on more vertices); only on hits.
