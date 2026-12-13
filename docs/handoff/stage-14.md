# Stage 14 handoff: player and combat polish (Phase 2 of the "Gameplay, Physics and Vehicle Improvements" doc)

Owner: the stage 14 thread. If it runs out, a fresh Claude can pick this up from here.

## What stage 14 is
Sections 1, 3, 4 and 5 of Abdallah's doc: natural on-foot movement, hand-to-hand fighting, shooting feel, falls and
impact reactions. Build on what's there (stage 6 characters, stage 9 wrestling), no separate fighting engine, no
ragdoll, no bullet simulation. Keep dash, sprint, weapons, ammo, headshots, aim assist, sniper scope, drive-by,
fall damage, parachuting and multiplayer damage working. NPCs can stay simple. Original game only.

## Parts (each on its own branch and own check gate)
Main kept moving under the four parts, so they went live together in one push on top of `2e0d969` (the restore
point for all of stage 14); each part is still its own pair of commits (code, then docs) on `main`.
1. **14.1 movement** (`stage-14.1-movement`, gate `check:move`)
2. **14.2 melee** (`stage-14.2-melee`, gate `check:melee`)
3. **14.3 shooting feel** (`stage-14.3-shooting`, gate `check:shoot`)
4. **14.4 falls and impact reactions** (`stage-14.4-falls`, gate `check:falls`)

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

## 14.4 falls and impact reactions: what changed
- `src/game/falls.js` (new): `poseGetup(rig, u, back)` lays the body out over the feet from lying (u 0) to standing
  (u 1). From your back: sit up on the hands, tuck the feet in, rise through a crouch. From your front: push up,
  hands and knees, step one foot through, stand (the feet end 0.27 m ahead, `FRONT_SHIFT`). Hips placed and turned,
  feet on the ground with the leg IK from `gait.js`, hands with `reachArm` from `gun-hold.js`; the first frame matches
  the old lying pose exactly. `poseFlail` throws the arms up and buckles the knees while you go over. `GETUP` = 1.1 s.
- `35b-step-people.js`: the knocked-down branch keeps the tilted rig while falling and lying, then for the last 1.1 s
  stands the rig upright and runs `poseGetup` (`player.getup`, `player.getupBack`). Face-down sprawl keeps the arms
  flat past the head (they used to go into the road). Heavy landings (`landDip`, `landState`): 5.5+ m/s down gives a
  deeper crouch, arms out, a small camera shake and 0.55 s of slower feet; no damage.
- `16-onfoot-falls.js`: `hitByVehicle(vx, vz, speed)`: 11+ m/s throws you into the existing tumble (roll along the
  road), 5 to 11 knocks you down, 1.5 to 5 is `staggerPlayer` (a flinch and a push, no fall). A big straight-down
  drop now crumples you onto your front; with speed across the ground it still rolls. Fall damage numbers unchanged.
  `knockPlayer` no longer turns you to face north when the hit has no direction.
- Small edits in shared files: `35c-step-world.js` (vehicle and traffic hits call `hitByVehicle` / `staggerPlayer`),
  `31-online-sync.js` (friends' cars call `hitByVehicle`, small), `23-online.js` (during a get-up friends get an eased
  tilt so they see you rise instead of a snap; they still draw the simpler plank get-up), `20-weapons.js` (stagger
  timer).
- NPCs keep their simpler knockdown (allowed by the doc).
- `check:falls` (scripts/check-falls.mjs): knocked down by a car (back) and a crumpling drop (front): feet, knees,
  hands and head never more than 3.5 cm into the ground while lying or getting up, something always on the ground,
  no part jumps more than 15 cm in a frame while getting up or just after, arms fly up going over, standing straight
  and able to walk at the end; nudge only staggers; fast car throws you into a roll and you get up; hop / heavy /
  hard landings, fall damage, rolling drop, parachute landing; never stuck; no NaN.
- Per-frame cost (headless): walking 0.527 ms before, 0.525 ms after; knocked down and getting up 0.470 ms before,
  0.452 ms after (no new meshes).
