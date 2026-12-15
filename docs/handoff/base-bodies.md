# Base bodies (R6): cartoon male and female bodies, 4 builds, hair

**Where it shows:** Settings > Graphics > Character model > **BASE** (NEW stays the default, CLASSIC is unchanged).
The **BUILD** row (SKINNY, FAT, MUSCULAR, FAT + MUSCULAR) is in the character panel, so it is in Settings and in
Sydney Sweeney Jeans. BODY (male/female), skin colour, hair style and hair colour all apply to the base bodies.
Clothes are next; until then the bodies wear plain briefs (and a band top on her), coloured like the look's bottoms.
Hats, glasses and the old clothes are hidden in BASE.

## Files
- `tools/blender/base_sdf.py`: the bodies as signed distance fields (head, neck, torso V-taper, arms, big hands,
  legs), one formula with 3 dials: f (her), fat, mus. `BUILDS` gives the 4 builds; `arm_x` keeps a hanging arm
  clear of the ribs (an armpit gap, so a raised arm never tears the side).
- `tools/blender/surface_nets.py`: mesh from a field.
- `tools/blender/base_bodies.py`: one mesh (half of it, mirrored in the game) made from a middle build, decimated
  (hands kept fine), then moved onto each of the 8 bodies (same vertices, same triangles, so clothes made later fit
  every build by the same weights). Skin weights for the rig, underwear lines, ambient shading. Writes
  `src/game/models/base-bodies.js` (base64, about 320 KB, lazy-loaded).
- `tools/blender/base_hair.py`: the 14 hair styles fitted over every build's head (clear of the face, clear of the
  scalp by 2.4 mm or more, clear of the neck when the head turns). Writes `src/game/models/base-hair.js`.
- `tools/blender/base-bodies.sh`: rebuilds both, then runs the check.
- `src/game/base-body.js`: decodes the models (once, own chunk), puts a SkinnedMesh on each person's rig, swaps
  the build, colours, hair. Called from `applyLook` (05-player.js) and `syncCharModels` (35-step.js).

## The skeleton
The mesh is skinned to makeHuman's own joints (hips, head, arms, forearms, legs, shins), so every existing pose,
seat, punch, swim and gun hold moves it. base-body.js adds hands, fingers (2 joints), thumbs and feet as real
groups, and half-turn helpers at the neck, shoulders, elbows, hips and knees (so the joint keeps its volume). The
fingers close when the arm is raised forward (gun, steering wheel); `setBaseGrip(rig, "R"|"L", 0..1)` overrides it.
There is no spine joint yet: the torso bends at the hips.

## Check
`npm run check:basebody`: 8 bodies decode, mirror, skin weights add up, every body stays in one piece in rest, gun,
seated, punch and arms-out poses, hands follow the forearms, every hair style shows and stays off the face, the
panel's builds match the model's, an online look carries the build, BASE off gives the old look back.

## Next
Clothes (tops, bottoms, shoes) on the same mesh, then hats and glasses over the base hair. Faces are separate work.
