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

## Next
15.4 new vehicles (Blender pipeline, `docs/handoff/blender.md`; muscle car with `sound: "muscle"` and pickup
first). Claim files on the board before each.
