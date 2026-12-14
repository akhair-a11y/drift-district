# Stage 22: Multiplayer minigames, batch 1

Owner: the original thread. Spec: his "Multiplayer Minigames Expansion" message (Dec 13), roadmap stage 22.
Order: 22.1 manager first, then 22.2 Manhunt, 22.3 Helicopter racing, 22.4 Obstacle course. Stage 21 (sumo, drag,
casino, range) must reuse this manager, not a second one.

## 22.1 Shared activity manager (`src/game/activity.js`, `src/game/activity-places.js`)

### Places: all in one list (for the stage 27 map makeover)
- `activity-places.js` holds every activity location: `definePlace({ id, name, at: () => [x, z], h, r, col, exit, pieces })`.
  `at()` is read lazily (the city layout is ready by then); `B(i, j)` gives a block centre.
- Pieces (routes, rings, platforms, checkpoints) are **local** points `[lx, lz, y, ...]` around the anchor and its
  heading. `piece(id, name)` turns them into world points. `movePlace(id, x, z, h)` moves an activity: its zone,
  marker, GPS entry and every piece follow. Nothing else hardcodes activity coordinates.
- Stage 27: to relocate an activity, change its `at` / `h` in `activity-places.js` (or call `movePlace`).
  Pieces that must thread between buildings (helicopter rings) may need re-placing after the new layout.

### Registering an activity
`registerActivity({ id, name, place?, col, rules: [..], blurb?, min, max, solo, needs: "foot"|"car"|undefined,
duration?, scoreLabel ("TIME" or e.g. "SCORE"), scoreUnit?, lowWins, noPolice, noCheats, noWeapons, restore,
canStart?(), setup(ctx), stepCount?(dt, ctx, left), onGo?(ctx), step(dt, ctx), aiRows?(ctx), result?(ctx, rows),
onEnd?(ctx, res), cleanup(ctx), winText?, finishText? })`.
- `ctx`: `sid, seed, params, data, members, slot, solo, owner, me, t (run time), left (time left), place`,
  `finish(score?)` (default score = run time), `lose(msg)`, `setScore`, `setExtra(x)` (small, sent to friends),
  `peers()` (other members: `{ id, name, gone, phase, score, done, extra }`), `hud(html)` (extra HUD line), `big(text, col)`.
- Helpers: `dismountNow(x, z, h)` (out of any vehicle, standing there), `seatNow(v)` (at the wheel instantly).

### Flow
- ENTER in the zone opens it. Solo: 0.4 s lobby. With friends online: 15 s lobby; friends join by walking or driving
  into the zone; ENTER again starts now; BACKSPACE cancels (owner) or leaves.
- Countdown 5 s with the rules on the card and 3-2-1-GO; then the run with a timer (or score) and the time left.
- Ends when everyone is finished or out, at the time limit, or when the host says so. Results card 10 s:
  ENTER plays again (host or solo), BACKSPACE leaves. Then everything is put back.
- One shared activity at a time: while a friend's is open or running, nobody can open another.
- Saved at the countdown and put back after: health, armour, every weapon's ammo, the held weapon, the cheat,
  and (if `restore`) where you were: on foot back at your spot, or back at the wheel of your car, which is moved back
  to where you left it.
- Switched off while it runs, as the activity asks: police and the wanted level (`noPolice`, default on), the cheat
  (`noCheats`, default on), weapons (`noWeapons`), street races (always).
- Safe ends: host leaves in the lobby or countdown -> cancelled for everyone; host leaves mid-run -> the others play
  on and end it themselves; you lose the connection -> solo-capable activities carry on solo, others end; wasted ->
  out, cleaned up, no teleport (the respawn takes over).

### Online (compact)
- Every member: `ac = [sid, phase, score, done (0 playing, 1 finished, 2 out), extra]`.
- Host: `ao = [sid, activity id, phase, seconds left, members, seed, params]`. Times are "seconds from now"
  (no shared clock needed); members resync if more than 0.25 s off.

### Shared files touched (small hooks)
- `35c-step-world.js`: `stepActivity(dt)` at the top of `stepWorld` (before law and combat).
- `33-input-handlers.js`: ENTER / BACKSPACE go to `actKey` first (the street race gets them otherwise).
- `35b-step-people.js`: the activity prompt (`actHint`) in the prompt chain.
- `23-online.js`: `actNet()` adds `ac` / `ao` to my state.
- `35e-step-hud.js` (minimap starts), `32-maps.js` (full map labels), `gps.js` (an "Activities" group).
- `DriftDistrict.jsx`: three HUD elements (`actHudRef`, `actBigRef`, `actResRef`).

### Check
`npm run check:activity` (test activity registered only in the check). Covers the zone prompt, map / GPS entries,
won't start while wanted, solo flow, police / cheat / weapons off, everything put back, the car restore, BACKSPACE,
wasted, host and member online flows, host leaving, one at a time, lost connection, relocation and idle cost.

- Minigames register themselves from `minigames.js` (`registerMinigames()`, called by the manager the first time it
  runs, so there's no import-order trouble). Stage 21 adds its activities there too.
- More hooks an activity can use: `duration`, `rules`, `noPolice`, `noWeapons`, `noCheats` may be functions of the
  ctx (e.g. different solo); `hidePeer(id, ctx)` hides a friend's minimap dot, map pin and name tag
  (`actHides`, used in `35e-step-hud.js`, `32-maps.js`, `31-online-sync.js`); `drawMini(g, fx, fz, MS, zoom, R, ctx)`
  and `drawBig(dot, label, ring, ctx)` draw on the minimap and the full map while it runs; `nextParams(params)` for
  "play again" (e.g. rotating roles); `ctx.done`.
- Wasted or busted mid-run: a loss (WASTED / BUSTED) on the results, and nothing teleports you back afterwards.
- No prompt while an activity runs (so "get in" and the other prompts still show); quitting is on the HUD card.

## 22.2 Manhunt (`src/game/mg-manhunt.js`, place `manhunt` = Central Plaza)
- With friends (2 to 4): one fugitive (`members[round % n]`, rotating each "play again"), the rest hunt.
  20 s head start (hunters held at the start), then every 30 s hunters get a sighting: a 70 m circle on the minimap
  and the map, centred up to 45 m off the fugitive's real spot (seeded, so every hunter sees the same circle).
  The fugitive's dot and name tag are hidden from hunters. A hunter within 4 m (and 3 m height) catches them
  (the fugitive's game decides). Survive 5:00 to win. Weapons and police off. Fugitive leaving ends it for hunters;
  every hunter leaving is a win for the fugitive.
- Solo: you're the fugitive and the real police hunt you: 2 stars at GO, 3 at 1:00, 4 at 2:00, no evading
  (they always know roughly where you are). Hold out 3:00. Busted or wasted loses. Weapons allowed.
- Tuning: `MH` in `mg-manhunt.js`. Check: `npm run check:manhunt` (shortened timings).

## 22.3 Helicopter racing (`src/game/mg-heli-race.js`, places `heli-skyline`, `heli-hop`, `heli-ringroad`)
- Three activities, one per route, each starting on a heliport apron (zone r 9 at the block centre):
  SKYLINE SLALOM (heliport 12,7: between the downtown towers at 30 to 50 m, a climb to 160 m, a ring over the top of
  the 150 m tower, a dive down the middle road, finish over the 8,12 pad), HELIPAD HOP (1,2: low over the 5,1, 2,9 and
  0,5 pads, up over the middle of the city), RING ROAD RUSH (13,10: low and fast round the outer roads).
- Rings are place pieces worked out from the street grid (`pieces` can now be a function of the anchor in
  `activity-places.js`), stored relative to the heliport, so `movePlace` moves the whole route. Stage 27: after moving
  buildings or a heliport, run `check:heliroute`: it fails if any line between rings comes within 4 m of a building,
  a ring has under 9 m of room at its height, or the autopilot can't fly it.
- Setup: each player gets their own race helicopter (`buildHeli`, the colour of the route), hovering 16 m over their
  start slot (`SLOTS`, by member order) facing the first ring, seated with `seatNow`; `stepCount` holds it there through
  the countdown. Flight physics untouched.
- A ring counts when the heli's path this frame passes within 8.5 m of its centre, in order only. The next ring is a
  bright additive torus, the one after faint (2 meshes, moved along); the last one is white. HUD: ring n / total,
  distance, up / down, your place (from friends' ring counts in `ac` extra) or your best time solo.
- Wrecked heli: out ("CRASHED") after 1.2 s. Out of the heli: no rings count till you're back in.
- Solo: time trial, best per route in localStorage `dd-heli-pb-<id>`. Friends: first through the last ring wins.
- Weapons, the cheat and police off. Heli guns too: one hook in `20-weapons.js` (`heliGun` is false while
  `actBlocks("Weapons")`).
- Cleanup: out of the race heli, it's disposed, your own car is the current car again, then the manager puts you back.
- Tuning: `HR` (ring size, hit radius, start height, time limits 3:00 solo / 4:00 friends).
- Check: `npm run check:heliroute` (clearance of every route, an autopilot flies each in the real heli with no damage
  in about 1:00 to 1:30, countdown hold, order, guns off, put back on foot and by car, crash, friend placing and
  first-wins, best time, movePlace, map drawing).

## 22.4 Obstacle course (`src/game/mg-obstacle.js`, `src/game/moving-tops.js`, place `obstacle`)
- Start zone on the ground in the middle of the Stunt Park (block 3,3, r 6). The course floats over the park at
  9 to 17.5 m (underside 8.4 m+, so stunt cars still jump underneath). Layout in `PLATS`, `RAMPS`, `MOVERS`, `BARS`,
  `CPS` at the top of the file, all local to the place (`movePlace` rebuilds it in the new spot; quarter turns only,
  colliders are axis-aligned).
- The way round: start (4 slots) → 3 stepping stones (2 m gaps, zig-zag, each a bit higher) → narrow walkway
  (0.8 m) → checkpoint 1 → sloped ramp (16 stepped colliders under one slab) → barrier deck with two red rotating
  arms (jump them, or time them; a hit shoves you with a hop, usually off) → sliding platform → checkpoint 2 →
  1.7 m wall (climb or jump; SPACE at the wall) = checkpoint 3 → lift up → jump to the finish.
- Only exists while it runs: colliders are made once with `off = true` and switched on in setup for the players;
  friends who aren't playing see it (moving in step) but it isn't solid for them. Idle = hidden, nothing solid,
  the Stunt Park exactly as before. Visible/solid/moving is handled by a world tick (`onActivityTick` in
  `activity.js`, new: `stepActivity(dt, now)` gets the shared world clock from `35c-step-world.js`).
- Moving platforms: entries in `MOVING_TOPS` (moving-tops.js). One small hook in `05-player.js` `vehicleTopAt`
  treats them like a car roof, so the usual riding code carries you (no new physics). They move on the shared
  clock (same as traffic lights), so friends see them in the same place.
- Falls: below 7 m you're put back on your latest checkpoint before you land, unhurt (also after finishing, back on
  the finish). Checkpoints and the finish only count in order; standing on the platform (not in the air).
- Solo best time in localStorage `dd-obstacle-pb`; friends: first to the finish wins; place from checkpoint counts.
- Weapons, police and the cheat off. Came by car: put back in it after.
- Tuning: `OB` (fall height, time limits 3:00 solo / 4:00 friends, barrier shove and hop).
- Made doable (Dec 14, his report: "almost feels impossible"): stepping stones 4x4 m with 1.5 m gaps (were 3x3 with
  2 m), walkway 1 m wide, finish 5 m long. While you run it `pl.course` is on (set in the obstacle world tick):
  a jump pressed up to 0.15 s after stepping off an edge still counts (walk-off air carries `walkOff`, 35b), the
  jump's run-up is capped at 6 m/s (`COURSE_JUMP`, 20-weapons) so a sprint jump doesn't fly past the next stone,
  and a course jump lands at 2.5 m/s at most (16-onfoot-falls) so you don't slide off. Free roam jumping unchanged.
  `check:obstacle` "human" sweep: 40 jumps with W held, walking or sprinting, SPACE from 1.5 m before the edge to
  just after stepping off, on every jump including lift to finish; all must land and stay.
- Check: `npm run check:obstacle` (layout clear of buildings and off when idle, an autopilot runs the whole course
  on the keyboard in about 0:40 with no falls, sliding platform and lift carry you for 40 s / 25 s without falling
  through, barrier knock, fall back to checkpoint unhurt, order, after-finish fall, put back, by car, friend place
  and first-wins, a friend's run shown without collisions, movePlace, map drawing).

### State
- Batch 1 (22.1 manager, 22.2 Manhunt, 22.3 Helicopter racing, 22.4 Obstacle course): built and checked (see the
  changelog for live status). The doc says to stop after batch 1: batch 2 waits for the user's go.
