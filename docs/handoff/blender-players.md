# Realistic Blender players (Dec 14, 2026)

Owner's ask (Dec 14): "do the players really realistic with the blender, make sure the physics stays good".
Every person built from `makeHuman` (you, friends online, remote cops, wrestlers) gets a body, head, face, hands,
clothes and shoes modelled in Blender. Pedestrians are a separate instanced crowd (`08-peds.js`) and stay as they were.

## State
- Live since Dec 14. Restore point: `06ca3a9` (the `main` before this). CLASSIC in the setting also brings back the
  old look without a redeploy.
- NEW look is the default. Settings > Graphics > Character model: NEW / CLASSIC (switches everyone live; CLASSIC is
  the old code-built look, so it doubles as a rollback without a redeploy).
- Hair, hats, beards, sunglasses and the back print are still built in code: hair stays cartoon-style because the
  owner asked for that look on Dec 13. Realistic hair is a possible next step (offered to him, not started).
- Physics unchanged: the joints the game moves (hips, legs, knees, head) and the foot height are the same in both
  looks, so walking, climbing, seats, ragdoll, fights and hitboxes behave the same. Only the shoulders sit narrower
  (`BUILDS.new` armX 0.215 m / 0.195 m female), which the gun-hold IK reads live. `check:players` tests this.
- Cost (measured headless): about 28,000 to 30,000 triangles per person (classic about 9,000), the same draw calls
  (35 to 39 per person); the game's copy of the model is 468 KB of base64 (about 320 KB more in the download after
  brotli compression), read in about 15 ms at startup. The headless checks can't measure GPU frame time; with 4 friends and a few wrestlers on
  screen that is roughly 250,000 extra triangles at most.

## Files
- `tools/blender/players.py`: the bpy script that builds every part (torso, jacket, pelvis, neck, arm parts, hands,
  leg variants, knees, shoes, head with sculpted face, eyes, nose, lips, brows, lashes, ears, hoodie pocket and hood),
  decimates each to its budget (`BUDGET` dict), clamps skin inside the clothes over it, bakes ambient occlusion into
  vertex colours, and writes the face target points (`meta.face`) and head scale (`meta.headS`). Game axes: x left/right,
  y up, z forward; `g2b`/`b2g` convert. `blender -b -P tools/blender/players.py -- OUT_DIR [preview]` (preview renders
  three people and three faces with Cycles).
- `tools/blender/pack-players.mjs`: quantizes (int16 positions, int8 normals, uint8 colours) into
  `assets/models/players.glb`, and writes `src/game/models/players.glb.js` as base64 of a compact form
  (`tools/blender/compact-players.mjs`: delta-coded positions and indices, 2-byte normals, grey shading; about 25%
  smaller over the wire than base64 of the .glb). `check:players` proves the two match.
- `tools/blender/players.sh`: runs both. Commit both outputs together. Blender install: see `blender.md`.
- `src/game/player-model.js`: reader; `blenderPart(key)`, `playerModelMeta()`, `playerModelStats`.
- `src/game/human-model.js`: `keep(key, make)` is keyed by mode; in NEW it takes the Blender part with the same key
  (falls back to the code-built one if missing). Parts laid onto others (shirt placket, buttons, back pockets, print)
  are still made in code and ray-cast onto whichever torso is active. `BUILDS`, `HEAD_S`, `setHumanMode`, `faceTargets`.
- `src/game/05-player.js`: `rig.headS` (head meshes live under it, scaled `HEAD_S` in NEW so code-built hair and hats
  still fit), left limbs mirrored with `scale.x = -1` in NEW, `setCharModel(mode)` swaps every rig's geometry,
  `dressMode(rig)`. `35-step.js` calls `syncCharModels()` each frame (only acts when the setting changes).
- Setting: `charModel` in `src/config.js`, `SettingsMenu.jsx`.

## Checks
- `check:look` runs every fit and face check on both looks.
- `check:players` (new): file loads with all parts, normals and colours; under 34k triangles per person; no more draw
  calls than classic; switching NEW/CLASSIC/NEW works; joints and foot height identical in both looks; no NaN.

## Changing a part
Edit `players.py`, run `tools/blender/players.sh` (about 2 minutes), then `npm run check:look` and `check:players`.
If skin pokes through a garment, the clamp step in `main()` is where skin is pulled inside the clothes over it.
