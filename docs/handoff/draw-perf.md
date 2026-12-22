# Draw calls where players start (lane A-drawperf)

The start area drew far more objects per frame than anywhere else (docs/handoff/entry-perf.md: ~1,650 with the shadow
map against ~370 at the other cars), so its frames cost several ms more of CPU. Branch `a/draw-perf`. Gate:
`npm run check:drawcalls` (scripts/check-drawcalls.mjs).

## What the start area drew (before, default seed, standing at the spawn, one heading)

Main view ~1,180 draws, shadow map ~690 (renderer.info counts the main view only; every draw, both passes, goes through
`renderer.renderBufferDirect`, which is what the check counts):

| what | main view | shadow map | why so many |
| --- | --- | --- | --- |
| the player's rig | 143 | 118 | one draw per body part: 32 finger segments, eyes, buttons, holsters... |
| street people's rigs (npc-crowd.js, the nearest 10 within 40 m) | ~200 | ~250 | the same rigs, 30-70 parts each |
| vehicles (own car, the three parked ones by Ayan Autos, two helicopters at 360-390 m, a boat) | ~270 | ~180 | 30-45 parts each; the far helicopters' 3 px parts too |
| instanced sets (street props, dressing, far traffic shapes) | ~160 | some | the game turns culling off for them (three would test one instance's sphere at the origin), so all ~160 draw every frame, behind the camera or not; 8 had 0 instances |
| interiors (interior-kit.js rooms) | ~130 | 0 | every room drew wherever you stood: the race HQ 142 m away, the studio 203 m, both gun shops, the bank behind the start |
| single meshes (building shells, signs, props) | ~260 | ~95 | one draw per wall box; tiny parts far away; 20 with no vertices yet |
| city chunks (city-kit.js) | ~40 | ~8 | already merged per chunk and layer |

Elsewhere (Sunset Heights, the beach) the main view was ~330: the player's 143 plus the city. The difference is the
people, the parked cars and every interior and instanced set in town.

## The change: draw-cull.js (no visible change, nothing in the game's state touched)

`src/game/draw-cull.js` replaces three's frustum test (`THREE.Frustum.prototype.intersectsObject`) with one that also
answers "would it show?", only while the game draws the world: `21-graphics.js drawWorld` brackets
`renderer.render` with `cullBegin(view, height)` / `cullEnd()`. Any other render (minimap, previews, the warm-up's full
frame) gets three's test unchanged. It never sets `.visible` (checked), creates no meshes (no seeded-stream shift),
and leaves alone anything with its own `onBeforeRender` (glass shards and the water step their state from it).

1. **Sub-pixel parts.** A mesh whose bounding sphere spans under `MAIN_PX` (2) pixels of a 1080-line view (or the
   real view if taller) isn't drawn; a shadow caster under `SHADOW_PX` (4) pixels or under one shadow-map texel
   (`SHADOW_TEXELS`, judged at no fewer than 2,048 texels so a device's smaller map only makes it skip less) casts
   nothing. Fog counts: the size is weighed by what the linear fog leaves of it, and past `fog.far` + 20 m nothing is
   drawn (city-kit's `updateCity` already hides chunks there). The sphere overstates the part (a thin pole is as big as
   its length), so what's skipped is smaller still: fingers, eyes and buttons of people 30-45 m away, a far car's badges
   and mirrors. Never skipped by size: anything that can bloom (an unlit or emissive colour at half white or more,
   additive blending, shader materials: a far tail light or neon), lines, points, sprites.
2. **Empty draws.** No vertices, a zero draw range or zero instances: three still set up the program for them, a
   zero-instance set even issued the draw.
3. **Instanced sets.** Each set the game left unculled is taken over (`frustumCulled = true`, found every 60 frames
   once the start-up warm-up is done) and tested with the sphere around all its instances (kept until its instance
   matrices change). Outside the world's draw they're drawn as before.
4. **Shadows that can't land in view.** A caster's shadow is its sphere swept along the sun's direction down to
   `FLOOR_Y` (-12, under the sea); when that capsule lies wholly outside one plane of the camera's frustum (casters
   behind you, far to the side) it isn't drawn into the shadow map. Sun on the horizon: no skip. The shadow map is
   rendered in the main pass, so in Ultra a reflection-cube face looking backwards reuses a map without those casters:
   inside the blurred car-paint reflection only.
5. **Rooms you can't see into.** Interiors with one open wall (`ROOM_DOOR`: ayan +x, race -x, blonde +z, bank +z,
   guns/guns2 -z, from each builder) aren't drawn when the camera is outside the room (1 m margin) and not in front of
   that wall: the closed walls hide them. Rooms not listed are always drawn; the casino isn't listed because its outer
   walls are part of its room.

## Before / after (check:drawcalls, per frame, mean over 8 headings on foot; thread CPU ms; 4-core box under load)

| spot | main view before → after | shadow map | all draws | CPU of the draw (renderFrame) | CPU of the whole frame |
| --- | --- | --- | --- | --- | --- |
| start (spawn) | 993 → 798 | 681 → 360 | 1,674 → 1,158 (-31%) | 10.6-11.3 → 9.5-10.1 | 14.2-14.7 → 12.6-13.2 |
| downtown (132, -78) | 718 → 559 | 809 → 297 | 1,527 → 856 (-44%) | noisy, ±0.5 | |
| beach promenade | 349 → 244 | 337 → 146 | 686 → 390 (-43%) | 8.2-9.3 → 5.9-7.8 | |
| docks | 823 → 561 | 373 → 137 | 1,196 → 698 (-42%) | 8.7-9.2 → 7.2-8.0 | |
| Sunset Heights | 451 → 311 | 314 → 151 | 765 → 462 (-40%) | 5.7-7.3 → 5.6-6.7 | |
| islands (Kingfisher) | 223 → 159 | 140 → 69 | 363 → 228 (-37%) | 4.7-6.2 → 3.1-4.1 | |

"Before" is the same run with `CULL.on = false` (identical to main). Draw counts are the same run to run (default
seed); CPU moved by about ±1 ms between runs with other workers' checks on the machine, the on/off difference stayed.
The new test itself costs ~0.4 ms a frame at the start spot (it runs for every object three considers, both passes);
the draws it saves are worth more.

## The gate (check:drawcalls)

Same start-up as check:start (warm-up, click), then at each spot on foot the camera turns 8 headings: draws counted
with the culling on and off in turn, then CPU in alternating blocks. Fails when: the start spot draws over 860 in the
main view or 1,260 with the shadow map; any spot draws more with the culling than without, or more than main did
(the "before" column) + 10%; the culling's draw CPU over all spots is more than 5% over without it; and the
must-draw cases: a box in front of the camera (and its shadow), far bright lights and emissive parts, an instanced set
with one instance in view, rooms from inside and from in front of the door (skipped from behind and beside); nothing
changes `.visible` / `frustumCulled` outside the instanced sets taken over. `--json` prints the numbers.

## What's left (not done here)

- People and cars are still one draw per part: a full rig is 30-140 draws, a car 30-45. Merging parts that share a
  bone and material, or a cheaper far body for people at 25-40 m, is the next big cut (npc-crowd.js, 05-player.js,
  car-model.js; other lanes' files).
- Building shells are one draw per wall box (the race HQ 7, the bank 14, the gun shop 7 plus 11 window bars each):
  merging per building and material would save ~40 at the start.
- `21-graphics.js updateVisibleRoots` updates every visible root's matrices with force = true each frame (~9-12% of
  the draw's CPU here, static city and interiors included). Not touched: something may rely on the forced update.
