# Customizer colours and drag to turn (Dec 14, 2026)

Owner's ask: skin and hair in the customizer looked darker than the swatches (screenshot at 05:20 in Sydney Sweeney
Jeans). He then said the colours match but the shading makes them look different; fix that, and let him turn the
character with the mouse like usual PC games, with the slow auto-turn kept as the default.

## What was wrong
Colours do apply (`applyLook` in 05-player.js). At night and indoors the only real light on a player is the dim blue
hemisphere light, the moon and the sky reflection (`scene.environment`); interiors fake their light with emissive and
have no real lights. So the preview showed the swatches dark and blue-grey.

## Fix
- `src/game/look-studio.js` `lookStudio(rig, on, {hemi, sun, exposure})`, called every frame from `renderFrame`
  (21-graphics.js) with `previewOn`. While on, each of the player's own materials (`rig.mats`) gets:
  - `envMapIntensity = 0` (no sky tint),
  - emissive = 75% of the swatch colour taken back through the ACES curve (`untoneMap`),
  - colour = the other 25% divided by the average light on the body (`studioLightLevel`: hemi average + sun x 0.24),
  so the average on-screen colour equals the swatch, with a little real shading left for shape.
- `applyLook` stores each material's real colour in `userData.base`; turning off restores colour, emissive and
  envMapIntensity. Online players and NPCs are never touched.
- Drag to turn: `previewGrab(e, onClick)` / `previewTurn(dx)` in 21-graphics.js. The style shop overlay and the
  Settings backdrop (character tab) start a drag on mouse down; under 4 px counts as a click (Settings still closes).
  Auto-turn waits 2.5 s after a drag, then eases back in over 1 s.

## Gate
`check:swatch` (scripts/check-swatch.mjs): every swatch of skin, hair, eyes, top, jacket, bottoms, shoes and hat at
night (5:20), dusk (19:12) and noon, on-screen colour within 0.07 of the swatch; closing restores every material;
dragging turns the view and the auto-turn pauses then resumes. Tuning lives in `FORM` and the sun factor in
look-studio.js; re-run the check after any lighting change in 00-scene.js or 21-graphics.js.
