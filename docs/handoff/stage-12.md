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
- Part 2 on branch `stage12-part2-rims`: new `rimGeo` (vertex coloured via `colorMerge`, about 744 triangles, used by drivable cars and traffic `tRim`; both materials have `vertexColors: true`), and a caliper (`caliperGeo`, `caliperMat`, `noFit`) on each wheel's steering group `g` in `addWheels`.
- Part 3 on branch `stage12-part3-interior` (stacked on part 2): `src/game/interior.js` (seats + wheel from cached seat fits via `seatFitPeek`, one mesh per car, `stepInteriors()` in 35-step.js), door cards in `addDoor`, and the interior test in `scripts/check-seat-fit.mjs`. `seatArgs` in 25-passengers.js is now exported.
- Part 4 on branch `stage12-part4-heavy` (stacked on part 3): rounded `vBox` panels, `src/game/heavy-detail.js` (`dressHeavy` for drivable, `heavyTrafficGeos` for traffic), `HEAVY` instanced sets in 07-traffic.js. Note: `InstancedMesh.setColorAt` sizes its buffer by `count`, so call it before setting `count = 0`.
- Next: part 5, motorcycles (`buildBike` in 04-vehicles.js and the traffic bike in 07-traffic.js) and helicopters (`buildHeli`, `buildHeliModel`). Then mark roadmap item 12 [x] with the commits.
- Render tips: `NOGLASS=1 NOPAINT=1 node scripts/shot.mjs sedan --out DIR` gives a cutaway to see interiors.

## Tools
- `node scripts/shot.mjs sedan gt super --out DIR [--night]` renders vehicle sheets on the CPU (the cloud browser can't draw WebGL; headless Chromium installs are blocked here, don't retry).
- Before merging: `npm run check:all` (about 15 min), then push the branch (checks.yml), rebase on main, merge, and confirm the deploy run and the live site.
- Police checks (`check:cops`, `check:chase`) fail by chance about 1 run in 12: re-run once before treating it as real.
