# P4 handoff: drive-bys

Owner: the vehicle thread (stages 12 and 13). Abdallah's ask (Dec 13, 21:28): "all passenger like players can use two
handed weapons and driver can only use one handed weapons, add some phsycis so the players sticks out the window a
little bit, aims and shoots, make it like gta."

## What it does
- **One hand on the wheel** (20-weapons.js): driving a car or a bike (not the helicopter, which has its own guns), a
  two-handed gun is swapped for `bestOneHanded` and saved in `pl.drivePrev`; picking another two-handed gun while
  driving is swapped the same way (and saved). On foot it's handed back. The driver aims (`pl.aimT`) with RMB, fires
  with LMB+RMB or F, as before.
- **Aim and lean** (35b `stepDriveAim`, state `DB` in driveby.js): the aim angle from the car's nose (`yawIn`, + is the
  car's left = local +x) is clamped for the driver (`clampDriver`: about 140° on your own side, 112° across, never
  straight back; `playerFire` in 19 clamps the shot the same way). `leanTarget`: own side = 1 (out of the window),
  across = 0.18 toward the far window, bikes tip toward the aim. `leanStep` is a spring (K 70, C 11, a small
  overshoot) that cornering (`latAccel`) throws about and each shot (`leanKick`) shoves back in.
- **Pose**: `leanOut(r, s)` tips the hips about the car's forward axis (pivot at the hips), slides them toward the
  window and up onto the sill, and counter-moves the legs (quaternion and position) so the feet stay in the
  footwell; it resets the legs' positions first every frame (`resetLean`, rest spots in `leg.userData.p0`). Driver:
  `driverTwist` turns the shoulders up to 0.38 rad, `holdGun` (35b) puts the gun arm on `oneHandAim`, the other arm
  stays on the wheel. Passengers riding with a friend: `twistSeated` (P5) then the same lean out of their own window,
  with any weapon.
- **The gun shows in the driver's hand** only while it's up (`driveGunUp`); the muzzle flash comes from it.
- **Camera** (35d `DRIVECAM`): with a free cursor, aiming a one-handed gun at the wheel pans the camera at the screen's
  edge (to ±115°), held while you aim, easing back 0.6 s after. Not while racing (RMB there shoots tyres).
- **Online**: `m.ay` / `m.ap` are sent while driving and aiming (23). 31-online-sync.js now draws a friend driving a
  car or bike in the driver's seat (`drawDriver`; before this, drivers weren't drawn at all), with no gun out unless
  they aim; aiming, they lean out with the same spring and pose. Riding friends lean out of their window too. Drawn
  drivers aren't added as shootable targets (same as before).

## Check
`npm run check:driveby` (scripts/check-driveby.mjs): the swap and the hand-back, the camera pan, leaning out (muzzle
past the car's side, knee in the footwell, barrel on the aim), a shot fires and kicks you in, across the car, the arc
clamp, sitting back after, the spring (overshoot, settle, cornering), my aim sent, a friend drawn in the seat and
leaning out, riding with a two-handed gun and leaning out. In deploy.yml after check:bikecrash.

## Not done / ideas
- No screenshots: the cloud browser can't draw the game. Looks are tuned by numbers (DRIVEBY in driveby.js).
- NPC passengers don't shoot. Helicopter passengers lean the same way as car passengers.
