# Helicopter sharp turn: Shift + A / D (his ask, Dec 14)

"shift d will have the heli back rotate so for sharper turn". Live.

- A / D alone turn exactly as before: 1.55 rad/s, straight away, stopping the moment you let go.
- Shift + A / D is a pedal turn: the tail rotor swings the tail round at up to 3.8 rad/s (about 220° a second,
  2.3x the normal turn). It spins up over about a quarter second and runs on about 40° after you let go.
- Shift normally means "descend" in the helicopter. With A or D held it's the swing instead and you keep your height;
  Shift alone still descends. Space still climbs during a swing.
- Physics: the nose turns but the momentum doesn't, so the helicopter slides the way it was going (a little extra
  drag from the sideways air). It banks into the swing (about 0.16 rad) with the nose down a touch, the body yaws
  behind the turn so the tail visibly kicks out (about 0.14 rad, `heliSwingPose` in `heli-model.js`), and the tail
  rotor spins faster. Everything settles after.
- No swing on the ground (same rule as normal turns: the rotor has to be lifting).
- Online: `swingK` (-1..1) goes out as `v.sw` in your state (helicopters only, only while swinging). A friend's
  helicopter eases toward it and shows the same bank, nose and tail kick (`31-online-sync.js`).
- Help: Controls > Helicopter lists "Shift + A / D: Sharp turn"; the on-screen helicopter hints show it too.

Files: `34-vehicle-physics.js` (`simHeli`, `HELI_SWING`), `heli-model.js` (`heliSwingPose`), `35a-step-drive.js`
(`playerInp.swing`), `35e-step-hud.js` (hint), `config.js` (controls help), `23-online.js` / `31-online-sync.js`
(one field each way).

Test: `npm run check:heliswing` (`scripts/check-heli-swing.mjs`, in `check:all` and `deploy.yml`).
