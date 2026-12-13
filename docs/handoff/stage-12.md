# Stage 12 handoff: second vehicle visual pass

Owner: the stage 12 thread. If it runs out, a fresh Claude can pick this up from here.

## What stage 12 is
The second vehicle visual pass, from Abdallah's "Vehicle Visual Improvements" doc and the vehicle part of his
"Practical Game Improvement Update" doc. In short:
- Every class: sports cars and the Ayan GT, sedans and taxis, SUVs, vans, buses and trucks, motorcycles, police and emergency, helicopters.
- Tinted see-through glass (not black), integrated lights, recessed rims with brake discs and calipers, simple interiors.
- Materials: glossy paint, matte rubber, metal, matte plastic. No odd black rectangular panels. Smoother bodies, each class keeps its look.
- Cosmetic only: no physics, networking or damage changes. Nobody may poke out of any vehicle (`check:fit`, `check:rig`, `check:cars`).
- Keep performance close to now. Original designs only: no real brands, logos or copied cars, no Claude/Anthropic branding.
- Simplify or skip anything that costs too much effort or performance (he doesn't want his Claude Duet usage wasted).

## Parts
1. **Cars**: body clean-up, glass, lights, materials. *(see status below)*
2. Rims, brake discs, calipers. Calipers go on the wheel's steering group `g` (from `addWheels`), not on the spinning rim `h`.
3. Interiors (seats, wheel, dash, console, door panels), kept `userData.noFit` like the existing `cabin` mesh.
4. Bus, truck, ambulance, fire truck. Traffic truck/bus are unit-box instanced meshes in `07-traffic.js`; they need shaped instanced parts like `TSHAPE`.
5. Motorcycles and helicopters.

## Status
- Part 1 **live** (main 9fdd0a0): `carShape` hood/boot `lift` over the arches, painted rockers, roof split from the glass top (`splitFaces`); drivable cars draw glass + roof as ONE closed mesh with two materials (`shp.shell`, `[shapeGlassMat, v.paint]`) because the seat-fit check uses ray parity per mesh. Lamps: `slimHeadGeo` (strip + projectors), `slimTailGeo` (ring), `shp.glow` + `lampGlowMat` (brighter at night in `renderTraffic`). `disposeGroup` (23-online.js) handles material arrays.
- Parts 2 to 4 **merged to main** (72cbbeb): part 2 `rimGeo` (vertex coloured, ~744 triangles, drivable and traffic `tRim`) and calipers on each wheel's steering group; part 3 `src/game/interior.js` (seats + wheel from cached seat fits via `seatFitPeek`, `stepInteriors()` in 35-step.js), door cards in `addDoor`, interior test in `check-seat-fit.mjs`; part 4 rounded `vBox` panels, `src/game/heavy-detail.js` (`dressHeavy` drivable, `heavyTrafficGeos` traffic), `HEAVY` instanced sets in 07-traffic.js. Note: `InstancedMesh.setColorAt` sizes its buffer by `count`, so call it before `count = 0`.
- Part 5 **live** (6b376ed): `bikePanels()` (round tank, tapered tail, nose fairing, tinted screen) and a "bike" detail kit in heavy-detail.js, used by `buildBike` and by traffic bikes (`HEAVY.bike`, new `glass` part). Bike lamps scaled to bike size. Helicopters were left as they are: stage 3 already gave them a detailed model.
- Stage 12 is done (roadmap item 12 [x]). Possible extras if he asks: nicer traffic bike rider (still a box torso + helmet).
- Window fix (branch `fix-window-glass`): he saw the Ayan GT's windscreen as a tilted painted panel. Roof split now limited to the flat top (`splitFaces` with a z range), dark cabin liner `shp.liner` over the painted deck under the glass, darker tint, dark backings behind boxy vehicles' window boxes and windows in their cab doors. Guarded by `check:glass`. See the ARCHITECTURE.md changelog entry.
- Render tips: `NOGLASS=1 NOPAINT=1 node scripts/shot.mjs sedan --out DIR` gives a cutaway to see interiors; `TONLY=bike node scripts/shot.mjs traffic --out DIR` renders one traffic type close up.

## Tools
- `node scripts/shot.mjs sedan gt super --out DIR [--night]` renders vehicle sheets on the CPU (the cloud browser can't draw WebGL; headless Chromium installs are blocked here, don't retry).
- Before merging: `npm run check:all` (about 15 min), then push the branch (checks.yml), rebase on main, merge, and confirm the deploy run and the live site.
- Police checks (`check:cops`, `check:chase`) fail by chance about 1 run in 12: re-run once before treating it as real.
