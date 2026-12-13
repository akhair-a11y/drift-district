# Priority edit P2: crouch, prone and body lean

Owner's ask (Dec 13): "player body tilt according while moving on foot, like some physics add to it, adding C for crouching ability and Shift C for prone ability."

State: built on branch `stance-p2`, gate `check:stance` (in `check:all` and the deploy). See "Live" below once merged.

## What it does
- **C on foot**: crouch (again: stand). Hips 0.34 m lower, knees bent over planted feet (gait.js `hipDrop`), chest over the knees, shoes turned flat (there is no ankle joint, so the shoe meshes are turned about the ankle in shin space). About 2.5 m/s, no sprint, no dash. Holding SHIFT while moving for 0.3 s gets you up and running.
- **SHIFT + C on foot**: prone (again: stand; C from prone: crouch). The whole rig turns face down, centred on `player.pos` (head 0.85 m ahead, feet 0.85 m behind), propped on the elbows, crawling at about 1.2 m/s with a knee-up crawl. Turning is capped at 2.6 rad/s. You can't lie down if the head or feet would be in a wall or over an edge or step (`proneRoom`); while prone, head and feet are pushed out of walls (`pushWorld` on both ends).
- **SPACE** while low stands you up (no jump); the next SPACE jumps. A punch or swing from prone gets you onto a knee (crouch). Vehicles, shops, riding with a friend, the wrestling ring, falling, tumbling and knockdowns stand you up.
- **In a vehicle C is still look behind.** One bind (`lookback`, default C) does both; its label and the Controls help say so.
- **Guns**: crouched or prone, the gun is held at the low ready (barrel forward and down) instead of hanging or carried across; aiming works in every stance (gun-hold.js IK, barrel within 0.2° in the check). The bullet leaves from 1.00 m crouched and 0.32 m prone, a little further forward when prone.
- **Camera** follows you down (third person 2.2 / 1.78 / 1.10 m above the feet; first person is moved forward to the head when prone).
- **Hitbox**: crouched, the body spheres are lower and forward (a head-height shot misses); prone, four spheres along the ground (a waist-height shot misses, a low one hits; the front sphere is the head for headshots). NPCs and police aim lower at you (`stanceAimY`). Friends' proxies carry `stc` so your shots use their stance too.
- **Online**: `sendState` sends `stc: [crouch, prone]` (only while low); `posePeer` eases it (prone at the same pace as the player) and poses friends with the same `poseStance`.
- **Body lean**: a spring-damper per axis (k 95, c 12, a little under-damped) driven by how you speed up / slow down (pitch) and the sideways pull of a turn (roll). It leans into a start (about 9° at a sprint start, on top of the old sprint lean), rocks back on a stop and banks into turns, then settles in about half a second. Less while aiming, less crouched, none prone. Legs are counter-turned so planted feet stay planted; the head keeps the eyes level.

## Files
- New `src/game/stance.js` (all of the above lives here).
- Small hooks in shared files (keep them small if you change these files):
  - `35b-step-people.js`: walk speed x `stanceSpeed()`, no sprint when low, `sprintStand`, `stepStance` + `stepLean` after movement, crouch depth added to the gait dip, `posePlayerStance` before the pose blend, low-ready in `holdGun`, aim pitch from the lowered shoulder.
  - `33-input-handlers.js`: C on foot calls `toggleStance(keys.nitro)`; in vehicles it's still look behind.
  - `20-weapons.js`: SPACE stands you up when low; no dash when low; rocket start lowered.
  - `18-combat-core.js`: `personHit(o, d, pos, down, who)` takes an optional stance holder (`who.stc`, `who.heading`); headshots on a crouched / prone friend use `stanceHead`.
  - `19-melee-npc.js`: NPC aim height and the player's bullet start follow the stance.
  - `35d-step-camera.js`: camera focus lowered by `stanceDrop()` (a copy; `player.pos` is never moved).
  - `23-online.js` (`stc` in the state) and `31-online-sync.js` (proxy `stc`, `poseStance` on friends).
  - `config.js` Controls rows, `35e-step-hud.js` key hints.
- Gate `scripts/check-stance.mjs` (`npm run check:stance`).

## Measured
- Frame step in the headless runner: stand 0.23 ms, crouch 0.21 ms, prone 0.20 ms; the stance's own maths about 1 µs a frame. No new meshes or draw calls.

## Ideas not done
- Cover (snapping to walls) and peeking, a crouch-walk sound, slide from a sprint into a crouch.
