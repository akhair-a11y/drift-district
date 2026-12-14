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

### State
- 22.1 and 22.2: built, checked (see the changelog for live status).
- 22.3 Helicopter racing, 22.4 Obstacle course: next.
