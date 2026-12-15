# Stage 15: vehicle content (Claude B, lane B-stage15)

Spec: `docs/specs/stage-15-vehicle-content.md`. Parts in order, each deployed alone; Sir picks when the next starts.

## 15.1 damage stages (Dec 15)
- `src/game/damage-look.js`: stage from health (0 clean >85, 1 light >60, 2 moderate >40, 3 heavy >15, 4 critical >0,
  5 wreck). `updateDamageLook(v)` runs at the top of `vehicleFx` (10-damage-explosions.js) and only does work when the
  stage changes (heavy also keeps headlamps hidden, since a car-model switch re-shows them).
- Paint: roughness, metalness and clear coat move toward matte per stage; the originals are kept in `v.dmgLook.base`.
- Glass: windows are shared materials, so each gets one shared cracked copy and one sooty copy (`crackedOf`,
  `sootyOf`), swapped per mesh; the originals are never changed. A window = transparent, opacity 0.4-0.95, no map.
- Warm-up: `warmDamageLook` adds tiny copies to the rocket's warm group in `10`'s init, so no shader compiles mid-game.
- Sparks on hits over 12 damage (damageVehicle). Small flames at critical (vehicleFx). Performance loss under 50
  health already existed in `34-vehicle-physics.js` (`eff`).
- Online: health and wreck are in every snapshot, so friends' cars show the same stage. Nothing new on the wire.
- Gate: `check:damagelook`.
- Left out: flat tyres outside races (only `setFlats` on the race skin exists), per-car damage on instanced traffic.

## 15.2 vehicle sound gaps (Dec 15)
- Most of the spec's sound list already existed (starter, idle/rev from `gearbox.js`, skids, handbrake, hard braking,
  horns, crashes, air brakes, distance fade, 2-voice cap, volume sliders). Added only the gaps, all in `37-audio.js`:
  friends' cars online (`remoteVehs`) in `updateAiEngines`; upshift clunk (`gearClunk`); exhaust pops and lift-off
  crackle for `SPORTY` engines (`exhaustPop`, keys `pop`/`crackle` with gaps); engine-off on leaving the driver's seat
  (`engineOff`, key `off`); skid loop zeroed in `updateEngine`'s early return.
- `ENGINE.muscle` + `spec.sound` override in `engineKind`: 15.4 cars set `sound: "muscle"` etc.
- Gate: `check:vehsound` (note: the test pushes friends' cars into `remoteVehs` after `S.step`, which clears it).

## 15.3 Ayan Autos customization (Dec 15)
- `car-style.js` (new) holds the looks; `17-garage-style.js` only wires the menu to it. Paint finish (STOCK, GLOSS,
  METALLIC, MATTE: roughness/metalness/clearcoat on `v.paint`, set as the damage look's base via `setPaintBase` so
  damage wears from it and repair restores it), 11 rim colours, 11 neon colours, window tint (STOCK, LIGHT, DARK,
  LIMO: shared tinted copies of the glass from `damage-look.js` `tintOf`, cracks and soot wrap the tinted glass),
  spoilers (LIP, WING, GT WING) on sports cars only (`canSpoiler`), placed on the car's own rear deck by a raycast
  (`rearDeck`); the Ayan GT's built-in ducktail is hidden while one is fitted.
- Handling upgrade L1 to L3: grip +5% a level (+15% max), steering +3% a level, on top of engine and brakes
  (`applyStyleMods`). Races use their own model, so none of the upgrades change a race.
- Online: the look is one number, `lk` in the car snapshot (`packLook`/`applyLook`, 23-online.js and
  31-online-sync.js); a friend's copy only rebuilds what changed. Older clients ignore the field.
- Saving: your own car (paint, look, upgrades) is kept in the browser (`localStorage` `dd_car`), loaded at start.
- Gate: `check:carstyle`.

## 15.5 Breakable windows (Dec 15, lane B-glass)
- `glass-break.js` (new). The first time a full vehicle's glass is hit, each showing glass mesh gets its own copy of
  its geometry (model glass is shared between cars; the copy goes on `v.geoms`) and its window triangles are split
  into panes: by facing in car space (front, rear, left, right, top; side from where a triangle sits, so the inner
  skin goes with the outer), then pieces that touch or lie within 3 cm, then long side glass cut into ~1 m panes,
  slivers merged into the nearest pane. State: `v.glass` (`byMesh`, `panes`).
- Bullets: `applyHit` (18-combat-core.js) and NPC fire at your car (19-melee-npc.js) call `shootGlass(v, point, dir)`:
  a ray against the car's own showing meshes breaks the first pane it meets, unless paint is in front of it. A broken
  pane's triangles collapse to points, so the next bullet goes into the car (and can break the far window).
- Crashes and blasts: `damageVehicle` calls `crashGlass` (amount over 14, about 75 km/h into a wall; two panes over
  35) for the panes nearest the hit; hits at the car's centre (landings, relayed hits) break none. `explodeVehicle`
  calls `shatterAll`. `repairVehicle` calls `restoreGlass` (the shared geometry goes back, the copies are disposed).
- Shards: one instanced mesh of 240 flakes that fall and lie on the road for 2-4 s, stepped in its own
  `onBeforeRender` (no main-loop hook); warmed with the rocket warm group. Sound: `sfxGlass` (`glassShatter` synth).
- Not covered: instanced traffic (no per-car windows), parked cars until they wake into real cars, and online (a
  friend's car isn't broken locally; your broken windows aren't sent). Cracked/sooty/tinted glass still applies to
  the panes that are left.
- Gate: `check:glassbreak` (every design in its model and classic look: panes found, a shot breaks exactly one pane,
  windscreen, both sides and door glass break, paint below the windows stops a bullet, crash side and thresholds,
  wreck clears all, repair restores, shared geometry never changed, shards land and go).

## 15.5b Traffic car windows (Dec 15, lane B-tglass)
- `traffic-glass.js` (new). At the end of `07-traffic.js` init, `initTrafficGlass(TSHAPE, HEAVY)` moves each shape's
  and heavy type's glass mesh out of the per-part loops (`S.glass` / `H.glass` deleted, now `S.tg.whole`) and cuts
  its classic and model glass geometry into four zones (0 windscreen, 1 rear, 2 the +x side, 3 the -x side: the same
  facings as glass-break.js panes), each zone its own InstancedMesh with the same material. The Blender/classic swap
  for glass is done in `glassEnd` (watches `S.on`), not `syncTrafficModels`. New traffic types get this by
  themselves if they live in `TSHAPE` or `HEAVY`.
- Per slot: `t.glassZ` bitmask of broken zones; cleared by `spawnTraffic` and whenever the slot holds another type or
  colour (online the host recycles slots); a wreck counts as all broken. `renderTraffic`: `glassBegin`, `glassPut`
  per shaped/heavy car (intact cars on the whole-glass mesh, so the usual frame has no extra draw calls), `glassEnd`.
  The plain `tGlass` boxes (classic truck and bus windscreens, van and bus side bands) hide with their zone
  (`glassBoxGone`; a bike's box is its rider's legs, never hidden).
- Bullets: `applyHit` traffic branch calls `shootTrafficGlass(t, point, dir)`: the ray from the hit-box point, in the
  car's frame, against the glass box (the glass mesh's bounds, or the type's glass boxes): its entry face picks the
  zone; the top face is the roof (no break), a zone with no glass doesn't break. Shards (own 160-flake pool) and
  `sfxGlass`. `rayHit`'s traffic box now starts at the car's height on the new map (`NEWMAP`, hills).
- Carjack: `startJack` calls `glassToVehicle(t, v)` (breaks the drivable car's panes of the broken facings, quietly;
  the top pane only if all four are gone); `returnToTraffic` calls `glassFromVehicle(v, slot)`.
- Not covered: crashes and blasts on traffic (only a wreck takes all its glass), online sync (a guest's broken
  traffic glass stays in its own game). The note at the top of glass-break.js that traffic glass doesn't break is
  out of date.
- Gate: `check:trafficglass` (zones add up to the glass, per type and look: windscreen, rear, each side break one
  zone a shot, paint below and the roof don't, drawn without the broken zones, wreck draws none, classic truck box,
  recycled slot whole, carjack keeps the windows on the same side and back to traffic).

## R18 Ayan Autos spotlight and satin wrap (B-autos, Dec 15)
- Sir's ask: "ayans autos needs a spotlight. the matte paint should have more sheen to it it should look like a wrap."
- `src/game/garage-spot.js` (new): `CAR_SPOT`, `updateGarageSpot(scene, on, pos, cam, dt)`; a white spotlight 4.4 m
  over the car (under the 4.8 m ceiling), 1.6 m toward the turntable camera, aimed 0.55 m up the car, cone 0.78 rad,
  penumbra 0.4, no shadows, no falloff, fades in and out (`fade` 5). On while `session.mode === "garage"`. Hook: one
  line in `renderFrame` (21-graphics.js) beside the SWEENEY JEANS `studio-spot`.
- MATTE finish (`FINISH[3]` in `car-style.js`): r 0.78, no clear coat -> r 0.46, metalness 0.1, clear coat 0.35 with
  clear coat roughness 0.4: a satin vinyl wrap. Damage now visibly wears it too (wear lerps from these bases).
- Gate: `check:carstyle` 1 (matte is a satin wrap: roughness 0.38..0.55, clear coat 0.2..0.5 and blurrier than gloss)
  and 7 (spotlight off while driving, on in the garage, above the car, whole car inside the cone, fades out after).

## 15.4 Muscle car and pickup (B-stage15, Dec 15)
- Sir dropped the Rodin AI cars ("fk the rodin cars find something else"); both cars are now real CC0 models from
  "Rally Cars Low Poly 3D Models" by Kayque Rotondo (github.com/kayquer/rally-cars-low-poly-3d-models), credited in
  `assets/models/CREDITS-cars.md`: `rally_coupe_brasa` (rear-drive coupe, x1.12) is the Muscle Car,
  `rally_pickup_ticao` (rear-drive sports pickup, x1.06) the Pickup.
- `tools/cars/pack-car.mjs SRC.glb NAME --scale S [--eye Y,Z]` (no dependencies but three's ConvexHull): reads the pack's .glb,
  regroups it by node and material into the game's parts (Body paint, Cabin glass, Trim, Chrome, Tail, LampL/LampR,
  Dash, DoorFL/DoorFR with their own windows, Liner = the cabin lining), drops the livery, seats, wheels and shadow,
  adds a plain dash where a model has none (the pickup), and a `Hull` (convex hull of the lining and every window,
  material `fit`), then runs `tools/blender/pack-glb.mjs`.
- `car-model.js`: `MODELS.muscle` / `MODELS.pickup` (gt wheels scaled to the pack's 0.30/0.315 m wheels), `MODEL_OF`.
  `dressCar` adds `Liner` if a model has one, and `Hull` with `HULL_MAT` (no colour, no depth, "transparent" so
  `shootGlass` ignores it, opacity 1 so `seat-fit.js` counts it): the pack's cabins aren't closed meshes, and the seat
  fit keeps people inside closed parts. `trafficParts` adds the lining to traffic trim.
- `07-traffic.js` TTYPES `muscle` and `pickup` (4% of spawns each, the sedan went 35% -> 27%; axles `wz` from the
  models, own colour lists), `twoDoor: [door front z, length, front seat z]`, `seatX` (pickup 0.36: narrow cab).
  Both are TSHAPE keys (instanced traffic wears the model; breakable traffic glass comes with that). `04-vehicles.js`:
  `HANDLING.muscle` (maxSpd 74, engine 10.5, loose rear, `sound: "muscle"`, the 15.2 V8) and `HANDLING.pickup`
  (mass 1.4), names, `SHAPED`, two seaters, and the `twoDoor` branch: one door a side on the model's real hinge, with
  `hingeZ` set to seat z + 0.52 afterwards (seats, getting in and out go by `hingeZ - 0.52`).
- Full-gate fixes (pack-car.mjs): the body's inner panels (pickup bed walls and liner, wheel tubs: faces turned in
  towards the centre line) go on `Inner` (painted or black, not dented) so `check:cars` sees an outward body; each
  door's window and its frame (everything above the window's bottom) go on `DoorFLWin` / `DoorFRWin`, a second mesh
  on the door's hinge; `--eye 1.21,-0.40` (muscle) presses the lining and the gauge hood in front of the driver's eye
  under an 11 degree line (`check:cockpit`); the never-drawn hull reaches 16 cm under the cabin floor (seat frames,
  `check:fit`).
- Gates: `check:newcars` (new), and both cars added to `check:model`, `check:glassbreak` and `check:trafficglass`.
  `scripts/shot.mjs muscle pickup` draws them (it now skips meshes drawn with `colorWrite: false`).
- Not done: far-away parked versions (`LODS`; parked cars don't use the two types), a classic code-built pickup bed
  (CLASSIC mode shows the coupe-style shaped body).

## 15.5c One pane per windscreen (B-stage15, Dec 15)
- Sir: shooting a windscreen broke only part of it. `splitPanes` called any glass with normal y > 0.8 "roof", so a
  raked screen split into a front pane and a roof strip (sedan, police, GT, super, muscle and more). Roof now needs
  y > 0.95, and flat glass welded to a windscreen or rear window that leans the same way (n.z > 0.1 for the front,
  < -0.1 for the rear) takes that window's facing, spreading strip by strip. Box glass (classic looks) is unchanged.
- `check:glassbreak` fails if a forward-leaning flat pane shares a corner with a front pane (it failed 8 designs on the
  old code).

## Next
More vehicles the same way (tools/cars/pack-car.mjs takes any car of the pack). Claim files on the board before each.
