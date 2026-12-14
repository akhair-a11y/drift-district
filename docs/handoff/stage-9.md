# Stage 9: wrestling minigame (DD Arena): done, all parts live

The owner's spec is the "WRESTLING MINIGAME" part of his update list; the summary is in `ARCHITECTURE.md` (stage 9 entries)
and in the headers of `src/game/38-wrestling.js` and `scripts/check-wrestling.mjs`. He asked for it to go live in parts.
Keep it original: no WWE names, logos, wrestlers or likenesses (the ring says DDW, the wrestlers are THE TITAN,
THE PHANTOM, THE VIPER and THE SURGEON).

## Parts
1. **Arena and ring (9.1): live.** Commit 6cef433 (restore point before it: c412500). Block 4,6 (`ghostBlock` hides its
   buildings without changing the rest of the city), `src/game/arena-model.js`, `C` climbs into and out of the ring.
2. **Matches against the four NPC wrestlers (9.2 to 9.7): live.** (Commit 103bf2e, merged
   after part 1 and the handoff commit 8734b4f; restore point before it: 8734b4f).
   - `src/game/wrestle-moves.js`: styles, the 15 moves (timing, reach, damage), poses, synced grapple paths, get-ups,
     `poseFighter`. `plantFeet` bends a knee when a foot would sink into the canvas; `guard` lifts the body so nothing
     goes through it. `RISE_F`: how far the hips move forward while getting up; the match code moves the wrestler by it
     when a get-up ends (`shove` in 38).
   - `src/game/38-wrestling.js`: challenge (`E`), style pick (1 to 4), the fight loop, AI (`aiIntent`), strikes,
     grapples, block, reversals, finishers, pins and the kick-out bar, HUD, camera (`wrestleCam`), prize money
     (`wallet`, saved in localStorage `dd_money`), `endMatch` puts the player back. `glide` smooths one-frame jumps of
     the drawn body.
   - Wiring: `33-input-handlers` (keys go to `arenaKey` / `arenaKeyUp` first), `35-step` (`stepArena`),
     `35c-step-world` (no street combat during a match), `35d-step-camera` (`wrestleCam`), `37-audio` + `audio-synth`
     (`sfxRing`: bell, slam, count, whiff, cheer, rope).
   - `check:wrestle` sections 6 to 12 test every control, every grapple and finisher, pins, 16 AI-vs-AI matches
     (nothing through the canvas or the ropes, every match ends) and the restore after a match.
3. **Online friends and ring extras (9.8): live.** Commit 7f47c4c (deployed together with stage 12 part 1, 9fdd0a0;
   restore point before it: e0b2796). All in
   `38-wrestling.js` (the "online" section) plus small hooks:
   - Friend matches: both in the ring, `E` by the friend sends `{k:"wr",a:"ask"}`; they press `E` to accept (`a:"go"`
     with their style); the challenger's game runs the match (`startFriendMatch`, `b.peer` = friend id) and sends
     snapshots `{k:"ws"}` 15 a second (`sendSnapshot`, fighters packed by `packF`, plus sounds/banners in `fx`). The
     friend's game opens a mirror (`startMirror`, `match.mirror`), sends its buttons `{k:"wi"}` 20 a second and draws
     the snapshots (`stepMirror`, `applySnapshot`). Each side pays its own prize. A friend leaving, `{a:"quit"}` or 6 s
     without messages: `noContest` (no money).
   - Watching: `sendState` (23-online) adds `wr` = `wrState()`; `netTick` (31-online-sync) calls `wrestlePeer` before
     `posePeer`; it dresses and poses the friend and the ringside NPC they fight. `peerState` keeps `p.look` so ring gear
     can come off. `directMsg` routes `wr`/`wi`/`ws` to `wrestleNet`. `ringBusy()`: one match in the ring at a time.
   - Ring extras: running into the ropes bounces you back across (`ropeBounce`, `f.reb`); `C` by a corner climbs the
     turnbuckle (state `climb`, can't be hit), an attack from the top dives onto a downed opponent (`splash` with
     `f.top`, 1.25x damage).
   - `check:wrestle` sections 13 to 16: extras, a friend match run here (fake socket, fake peer), a mirrored match
     replaying the recorded snapshots, and watching a friend's match.
   - Not done / limits: the NPCs don't climb turnbuckles themselves; only one match in the ring at a time.
4. **Online fix (Dec 13, after his "the fight with an online player is really glitchy", "the player is far from me
   and no actions going on", on two devices).** Restore point: the main commit before it (72cbbeb).
   - The big one: `glide()` compared the drawn spot with the new hips, so once its slide offset passed ~0.9 m the
     offset's own decay counted as a new jump and the body stayed drawn up to 2.5 m away for the rest of the match.
     It now measures jumps against last frame's hips (`f.lhx/f.lhz`), threshold grows with the frame time, offset
     capped at 1.6 m. (This also affected NPC matches, rarely.)
   - Friend matches step on real time on both games (`stepArena`, `m.wall`; never less than the frame's dt), so a
     slow computer stays in step. `catchUp()` steps a hidden tab when news arrives.
   - The friend's own wrestler is predicted on their game (`ownStep`, `f.pred`): walking, punches and kicks start at
     once (~17 ms at 60 fps instead of 200-300 ms); the snapshot corrects it. The host follows the friend's own position
     (`wi.p` -> `m.bpos`, `followFriend`). The other wrestler is extrapolated from timed snapshots (`coast`, `m.rtt`).
   - Quick presses are buffered (`takeRemoteIn`, `m.redge`), the kick-out press is kept (`m.rkp`) and judged with the
     delay; the friend's kick-out bar runs locally; the host waits the round trip before the 3 on a friend
     (`stepPin` `waitFriend`); the reversal window grows by the round trip.
   - `WR_NET = 2`: ask/go/start carry `v`; two different game versions refuse with "BOTH RELOAD THE PAGE".
   - Test: `npm run check:wrnet` (not in check:all; ~70 s, real time). It runs `worker/index.js`'s `Room` in Node,
     starts two real game clients (`scripts/wrestle-net-client.mjs`) with lag/jitter/stalls injected, fights a scripted
     match and compares both screens. Env: `LAT`, `JIT`, `SECS`, `FPS_HOST`, `FPS_FRIEND`, `DUMP=file.json`.
     Passed at 70+50 ms, 160+140 ms, and 12 fps on either or both sides.

## How to test
`npm run check:wrestle` (about 4 minutes), `npm run check:wrnet` for two real online clients (about 70 s). Scratch scripts used while tuning poses lived in `scripts/tmp/` (not committed).

## QA gate (Dec 14)
- The QA lane traced `check:wrestle`'s "phantom vs phantom: no result" failures to the AI (not machine load): a
  full-meter Phantom waited for a standing opponent to fall before diving, so two of them stood still forever (about
  1 match in 6). The fix landed in 885c4fa. `check:wrestleai` (fixed random seed) keeps it from coming back:
  full-meter AI of every style still comes for a player who stands still, and every AI pairing 3 times always ends
  with a result.
