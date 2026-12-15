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

## Next
15.2 sound gaps (`37-audio.js`), 15.3 Ayan Autos customization (`17-garage-style.js`, `v.mods`), 15.4 new vehicles
(Blender pipeline, `docs/handoff/blender.md`). Claim files on the board before each.
