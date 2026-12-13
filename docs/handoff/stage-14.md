# Stage 14 handoff: player and combat polish (Phase 2 of the "Gameplay, Physics and Vehicle Improvements" doc)

Owner: the stage 14 thread. If it runs out, a fresh Claude can pick this up from here.

## What stage 14 is
Sections 1, 3, 4 and 5 of Abdallah's doc: natural on-foot movement, hand-to-hand fighting, shooting feel, falls and
impact reactions. Build on what's there (stage 6 characters, stage 9 wrestling), no separate fighting engine, no
ragdoll, no bullet simulation. Keep dash, sprint, weapons, ammo, headshots, aim assist, sniper scope, drive-by,
fall damage, parachuting and multiplayer damage working. NPCs can stay simple. Original game only.

## Parts (each on its own branch, own check gate, merged one at a time)
1. **14.1 movement** (`stage-14.1-movement`, gate `check:move`)
2. **14.2 melee** (`stage-14.2-melee`, gate `check:melee`)
3. **14.3 shooting feel** (`stage-14.3-shooting`, gate `check:shoot`)
4. **14.4 falls and impact reactions** (gate to come)

## 14.1 movement: what changed
- `src/game/gait.js` (new): planted-feet gait. `gaitAdvance` keeps a phase per character (cadence = speed / (2 × stride)),
  a duty factor (how long each foot is down) and a smoothed "stepping" factor (shuffles when turning on the spot);
  `poseGait` solves each leg with two-bone IK (thigh 0.43, shin 0.456) so the stance foot stays put while the body
  passes over it, swings the arms with elbows, and returns the hips' height (walk vault, run compression). Works in
  the body's own frame, so strafing and backing up while aiming plant the feet too. `walkT` is still a phase in
  radians (footstep sounds use `floor(walkT / π)`).
- `35b-step-people.js`: velocity eases in/out with frame-rate independent `1 - exp(-rate·dt)` (13 stopping, 15 reversing,
  10 normal, 5.5 building into a sprint); turning is capped (16 rad/s walking down to 7.5 at a full sprint) and eased;
  a landing dip after a jump or drop (`landDip`, `BLEND.keepY` so the pose blend doesn't hide it); the upper-body lean
  is taken back off the legs so leaning never drags a planted foot.
- **Shared core change (small)**: `31-online-sync.js` `posePeer` runs the same gait for friends (`p.gait`).
- Removed: hips twist with leg counter-twist (it made the stance foot slip sideways; legs use Euler XYZ, which
  wrestling relies on, so it can't be fixed by changing the order).
- `check:move` (scripts/check-movement.mjs): foot slip while planted (walk, sprint, strafe and back up while aiming,
  a friend walking), start/stop times, the same distance at 30/60/144 fps, turn rates, jump airtime and landing dip,
  running on after a landing, dash distance, no NaN. Old code: the lowest foot drifted 124% of body speed.
- Per-frame cost (headless, walking, full world): 0.601 ms before, 0.552 ms after (noise; no new meshes).

## 14.2 melee: what changed
- `19-melee-npc.js`: new moves in the `ATK` table: **heavy punch** (hold RMB guard + LMB; slower, 30 damage, breaks a
  block and staggers), **front kick** (F or the middle mouse button) and a **roundhouse** (a second kick in time; breaks
  a block). `startMelee(type)` picks the move; kicks keep the arms in the guard so friends see the guard. Reach and arc
  are tighter (centre to centre plus a body width, no long-range punches; hooks wider, jabs narrower). How hard a hit
  was shows in the reaction (`reactAmp`: a jab nods the head, a heavy blow rocks the body), with a small impact puff,
  hit-stop and camera shake. **No stun-lock**: after a run of quick hits (4 on an NPC, 3 on you) the one being hit
  shakes it off for about a second (`poiseT`), still taking damage. **No spam**: a held button punches a beat slower
  than tapping, the next move buffers only from a fresh press late in the current one, finishers and heavies leave
  you open for 0.42 s.
- `35b-step-people.js`: kick leg poses (chamber, snap, recover) and the heavy punch lean.
- Small edits in shared files: `08-peds.js` (NPC reactions use `reactAmp`), `33-input-handlers.js` (middle mouse =
  `mouse.m`), `config.js` (kick and heavy punch in the key labels and controls help), `35e-step-hud.js` (the F hint).
- `check:melee` (scripts/check-melee.mjs): reach and arc limits (stepping in never teleports you), combo order,
  held or mashed buttons can't out-pace the animations, heavy punch breaks a guard (a jab doesn't), kicks and the
  roundhouse (the foot really comes up), stun-lock shaken off both ways, bat, a friend's kick pose, no NaN.
- Per-frame cost (headless, walking, full world): 0.528 ms before, 0.553 ms after (noise; no new meshes).

## 14.3 shooting feel: what changed
- `src/game/gun-hold.js` (new): `GRIP` (where the other hand holds each gun), `HAND` (where the gun hand sits for each
  gun, recoil travel, elbow out), `aimGunHand` (two-bone arm IK puts the gun hand in place and the wrist turns the
  barrel onto the aim point; recoil flips the gun by `WEAPONS[].flip`), `supportHand` (the other hand onto the grip or
  foregrip), `protract` (the support shoulder comes forward for long guns), `reachArm`, `wristAim`, `gripPoint`.
  Before this the barrel pointed about 14° off the aim and the other hand floated 22 to 40 cm off the gun.
- `35b-step-people.js` `holdGun`: aim blend in and out, long guns carried across the body when not aiming, shotgun pump
  and sniper bolt worked by the support hand, hand-worked reloads (mag out, to the belt, new mag in, slap, rack;
  revolver cylinder and speedloader; shotgun shells one at a time; rocket into the back of the tube).
- `18-combat-core.js`: per-gun `rec` (how fast recoil settles), `flip`, `climb` (cap on held full-auto climb), `flash`
  (flash size); `muzzleFlash` faces along the shot with a flame tongue; `impactFx` (dust and chips off streets and
  walls) and `metalFx` (sparks off cars) replace the single puff; casing colour bug fixed; magazines drop.
- `19-melee-npc.js` `playerFire`: flash, tracer start and brass come from the gun you see; pump guns eject on the pump;
  hit and kill markers. `20-weapons.js`: recoil decay per gun, reload start (mag drop, six revolver cases).
- Small edits in shared files: `31-online-sync.js` `posePeer` (friends aiming hold the gun the same way, small),
  `35e-step-hud.js` (white hit marker, bigger red kill marker).
- Not done here: hit sounds (left to the sound lane). No bullet simulation or attachments (per the doc).
- `check:shoot` (scripts/check-shooting.mjs): barrel on the aim and both hands on the gun for every gun (level, up,
  down, strafing) and for a friend, per-gun flip and settle, full-auto climb cap, flash at the muzzle and along the
  shot, brass to the right and landing, pump shells, revolver cases, mag drop, reload hand reaches the belt, dust and
  holes on the street, sparks on cars, body/head damage and markers, scope, drive-by, no NaN.
- Per-frame cost (headless, walking with aiming, full world): 0.553 ms before, 0.569 ms after (noise level).
