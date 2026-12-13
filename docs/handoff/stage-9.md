# Stage 9: wrestling minigame (DD Arena)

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
3. **Online friends and ring extras (9.8): built, on branch `stage-9-part3`, going through checks.** All in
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
   - Not done / limits: the NPCs don't climb turnbuckles themselves; the friend's kick-out bar is drawn from snapshots,
     so it moves in small steps (the green zone is a bit wider for them to make up for the delay); only one match in the
     ring at a time.
   - When it's live: mark stage 9 done here, in `HANDOFF.md` and in the roadmap.

## How to test
`npm run check:wrestle` (about 4 minutes). Scratch scripts used while tuning poses lived in `scripts/tmp/` (not committed).
