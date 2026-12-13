# Batch 2 (Dec 13): races, parachute, hair

His ask (Dec 13): race in the car you get in with (players too), slightly better NPC racers with at least one better
than the others, a better and more realistic parachute with a different color each time, and higher-quality,
slightly exaggerated cartoon hair and character looks. (The HQ interiors are a separate helper's job:
`docs/handoff/interiors.md`.) Split into three parts, each deployed on its own.

1. **Race in your own car + stronger rivals: live** (commit 93dc434, restore point 775b5df).
   - `26-race-core.js`: the dedicated race body (`makeRaceSkin`, `rcGeo`...) is gone. `setRaceSkin(v, on)` keeps the
     vehicle's own body and builds an invisible `v.raceSkin` group whose `userData.wheels` point at `v.wheels`
     (`{g, t, sx, sz, front, flat, y0, s0}`). `setFlats` squashes a flat wheel's tyre and drops it a little;
     `raceSkinTick` only throws rim sparks.
   - `30-race-tyres.js`: tyre positions from each wheel's own `sx/sz` and the car's wheel radius `v.wr`; any number of
     wheels (bikes have 2). `23-online.js` checks the wheel index against the car's own count. `35e-step-hud.js`
     hides the two missing tyre squares on bikes.
   - `28-race-flow.js` rivals: VIPER (`ace`, rival 0) skill 0.985-0.995, the others 0.925-0.96; the ace brakes later
     (15 vs 13.5) and uses nitro more readily.
   - `npm run check:race`: races a sedan, super, bike and truck through the real pad -> key -> countdown flow, checks
     body, hitbox and wheel tracking stay the same, punctures, the restore at RACE HQ, shooting a rival's tyre, and
     that VIPER leads after 75 s of laps (rubber band off). The race clock follows real time, so the check makes
     `performance.now` follow the simulated time.
2. **Parachute: live** (commit ab2ae24, restore point 0bd619e). New `chute-model.js` (`16-onfoot-falls.js` re-exports `makeChute`):
   - A ram-air wing: 9 cells across a 5.3 m arc over the jumper, airfoil top and bottom skins that puff out between
     the ribs, open cell mouths at the front, rib walls inside, darker seams along each rib, a ripstop weave texture
     (`CanvasTexture`), four rows of lines (A to D) with cascades down to the risers, brake lines to the toggles and a
     slider. About 2,600 triangles; one canopy per jumper, only drawn while it's out.
   - Colour schemes: `CHUTE_SCHEMES` (10: main, second, trim, pattern: alternating cells, centre band, coloured tips,
     fade, chevron). `pickScheme()` never repeats the last one; `paintChute(g, i)` recolours the vertex colours.
     Opening picks one (`player.air.cs`); `sendState` sends it as `cs` while the chute is out and friends' canopies
     (`31-online-sync`) are painted with it (old games without `cs` show scheme 3).
   - The wing fills on opening: length first, then the span spreads out over 0.8 s (`updateChute`).
   - `check:dive` section 6: triangle budget, clearance over the head, span, lines, seams, a different scheme every
     jump with real colour changes, the online state carrying the scheme, and a friend's canopy taking it.
3. **Cartoon hair: live with this commit** (restore point ab2ae24). Visual only.
   - **Shared character files touched (stage 14 lane, player/combat, builds on these):** `human-model.js` (new
     `lockCap`, `lockSpike`, `tri`, `paintHair`, `LOCKS`; `sheet()` takes an optional `opts.rad(az, th, u, v)` radial
     offset) and `05-player.js` (new hair material `mats.hairV` with `vertexColors`, `P.hair` uses it, `applyLook`
     sets its colour, `hairGeo(style, f, hatted)`). No joints, rig parts, animation, seat pose or hitboxes changed.
   - `hairGeo(style, f, hatted)`: with no hat, the toon cut: chunky swirling lock ridges over a fuller cap, a fringe
     notched into pointed locks, pointed ends at the sides and back, plus per style extras (swept spikes, a 5-spike
     mohawk fin, a puffier afro that never grows past the old radius, twisted bun, curling ponytail lock, braid
     tufts, 22 curls). Under a hat the plain old cut is used, so every hat and the seat-fit probes still fit.
   - `paintHair` bakes the cartoon shading into vertex colours: darker grooves between locks and at the roots, a
     bright shine band. Brows and beards keep `mats.hair`.
   - Budget: 1.5k to 5.7k triangles per head (curly is the biggest); geometries are shared between players.
   - `check:look` now also checks the toon hair: colour attribute present, more detail than the plain cut, real
     shading range, under 40,000 points. `check:fit` and `check:rig` cover the shapes in seats.
