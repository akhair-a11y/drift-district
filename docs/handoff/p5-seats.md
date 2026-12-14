# P5 handoff: E controls, seat counts, passengers aim out of their own window

Owner: the vehicle thread (stages 12 and 13). Abdallah's ask (Dec 14, 00:03): "e hold will enter as passenger and just
e will remove passenger if there is any and take the car, for online too with other players, for passenger, should be
able to turn and shoot all directions, now its fixed straight ... some cars should have 2 capacities and some have 4
capacities. helis have 3 capacities."

## What it does
- **Tap E next to a friend at the wheel** (online): their game pulls them out and you get into the same car.
  - Mine: `ePress(p)` on E down (33-input-handlers.js), `eRelease()` on E up = a tap -> `takeFromPeer(p)` sends
    `{k: "yank"}` (25-passengers.js). Refused locally above `TAKE_MAX` (6 m/s, about 22 km/h).
  - Theirs: `yankRequest(from)` refuses mid-race, fast or airborne (`yanked`, ok 0); otherwise `jumpOut()`, then
    `sendHome(v)`: own car back to `SPAWN`, helicopter to its pad (`heliToPad`), a stored garage car stays, anything
    else (stolen traffic, police) is disposed. Answers `{k: "yanked", ok: 1, v: vehData(v)}`.
  - Mine again: `yankDone` builds the car with `buildRemoteVehicle`, makes it local (`remote = false`, pushed into
    `vehicles`, `taken = true`, a friend's own car becomes kind `jacked`), hides their copy, `startEnter`, `crime("jack")`.
  - NPC traffic and empty cars: E works as before (tap or hold: steal / get in). Riding with an NPC isn't a thing.
- **Hold E** (0.35 s, `E_HOLD`) next to a friend's car asks for a seat (`askRide`), as plain E did before.
  `stepEHold(dt)` runs first in `35-step.js`.
- **Seats** (`rideSeats` in 25-passengers.js counts passengers): `v.twoSeater` on the Ayan GT (`buildOwnCar`), supercar,
  box truck and van (`buildFromTraffic`) and ambulance (`buildEmergency`) = 1 passenger; other cars 3; helicopter 2.
  `interior.js` draws seats from the same count, so those cars show no back seats.
- **Riding along**: the camera (35d) keeps `carCamOff` while riding (it was forced to 0 with a free cursor, which was
  the "fixed straight"); A / D turn it 2.2 rad/s, the mouse at the screen edge pans it while aiming, and 1.5 s with no
  input it drifts back. `updateRide` (25) sets `pl.aimAt`, `pl.aimYaw` / `aimPitch` from the car's nose; `ride-aim.js`
  eases a body turn (up to `TWIST` = 2.5 rad) and `twistSeated` turns the hips and undoes it on the legs (quaternion
  premultiply, so the thighs stay in the footwell). Online: `m.ay` / `m.ap` are sent while riding and aiming (23);
  31-online-sync.js draws a riding friend turned with `twistSeated` and the gun on `aimGunHand`.

## Check
`npm run check:seats` (in check:all and deploy.yml): seat counts; tap = yank, then you drive their car (spot, colour,
damage), no double; fast friend can't be pulled out; hold = ride request only; pulled out of your own car: on foot,
car home, friend told; a stolen car leaves your world; mid-race refused; riding: A turns the camera and it stays,
aiming behind with the cursor turns the body over 80° with thighs within 20°, pistol within 20° of the aim, aim sent
online, turn eases back; a friend riding and aiming behind is drawn turned.

## Next (P4 drive-bys, same thread)
Driver one-handed only, passengers two-handed allowed; lean out of the window with some body physics; works online.
Build on `ride-aim.js` (the passenger turn) and handed.js (`isOneHanded`, `bestOneHanded`, `oneHandAim`).

## Dec 14: vehicles are on F now (Abdallah: "default get in and out vehicles should be F")
- `BIND_DEFS` (src/config.js): `enter` default `KeyF` (get in / out, steal, jump out, tap / hold next to a friend),
  new `use` default `KeyE` (the look shop, the gun shop, rooftop lifts; wrestlers stay on E through `arenaKey`),
  `attack` (kick / fire) moved from F to `KeyX`. The game logic listens for the defaults, so in
  33-input-handlers.js `case "KeyF"` is the vehicle key, `case "KeyE"` is use, `case "KeyX"` sets `keys.atk`;
  `eRelease()` is on F up. Everything written "E" above about P5 means the enter key, now F.
- `migrateCfg` ver 5: a save whose `binds.enter` is still "KeyE" or `binds.attack` still "KeyF" drops them, so old
  players get the new defaults; a key they changed to something else is kept.
- Prompts (35b-step-people.js) show the enter key for vehicles and the use key (`kU`) for shops and lifts.
- check:seats part 6 presses the real keys: E by a car does nothing, F gets in and out, X is attack, old saves move.


## Dec 14: passengers aim only out of their own window (Abdallah: "In the car, the passenger player still can rotate 360 to aim. Fix that bug.")
This replaces "aim all the way round" above.
- **The arc** (ride-aim.js `PASS`, `clampRideYaw`, `clampRidePitch`, `clampRidePoint`): from 8° (`arcIn` 0.14) to
  172° (`arcOut` 3.0) off the car's nose, on the seat's own side only; never across the car, through the driver or
  straight back. Pitch -29° to +24°. The side comes from the seat (`rideSide(v, seat)` in 25-passengers.js: the sign of
  `seatLocal().x`, +1 left, -1 right), so front, back and helicopter seats all work the same. A bike's pillion
  (side 0) has no window: either side from 34° (`bikeIn`) to 160° (`bikeOut`), not forward through the rider.
  Aiming further round holds you at the nearest edge (behind or across behind: the back edge; ahead or across: the
  front edge).
- **Where it's applied**: `updateRide` clamps the aim point (`clampRideAt`), so the body turn (`rideAimStep`), the
  gun hand, the lean out of the window (35b `stepDriveAim`) and the aim sent to friends (`m.ay` / `m.ap`) all follow;
  `playerFire` (19) clamps the shot itself; the camera (35d) eases into the arc while you aim (looking round without
  aiming stays free); 31-online-sync.js clamps a riding friend's `ay` / `ap` by their seat, so an older game's 360
  aim is drawn on their side too. `TWIST` (the body turn in the seat) is now 2.0 rad (about 115°), was 2.5.
- **Check**: check:seats part 5c: the arc for every direction and both sides plus the pillion, pitch limits, riding
  in the front right and back left seats: aiming across swings the camera back, a cursor on a spot through the
  windscreen and the driver is pulled to your side, the body never turns across, the shot leaves on your side,
  straight back is held at the back edge, the aim sent online is clamped, a friend sending an aim across is drawn on
  their own side. Part 5 now aims behind on the seat's own side.
