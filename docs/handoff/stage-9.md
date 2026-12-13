# Stage 9: wrestling minigame (DD Arena)

The owner's spec is the "WRESTLING MINIGAME" part of his update list; the summary is in `ARCHITECTURE.md` (stage 9 entries)
and in the headers of `src/game/38-wrestling.js` and `scripts/check-wrestling.mjs`. He asked for it to go live in parts.
Keep it original: no WWE names, logos, wrestlers or likenesses (the ring says DDW, the wrestlers are THE TITAN,
THE PHANTOM, THE VIPER and THE SURGEON).

## Parts
1. **Arena and ring (9.1): live.** Commit 6cef433 (restore point before it: c412500). Block 4,6 (`ghostBlock` hides its
   buildings without changing the rest of the city), `src/game/arena-model.js`, `C` climbs into and out of the ring.
2. **Matches against the four NPC wrestlers (9.2 to 9.7): finished, going through checks on branch `stage-9`.**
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
     (`sfxRing`: bell, slam, count, whiff, cheer).
   - `check:wrestle` sections 6 to 12 test every control, every grapple and finisher, pins, 16 AI-vs-AI matches
     (nothing through the canvas or the ropes, every match ends) and the restore after a match.
3. **Online friends and ring extras (9.8): not started.** Plan:
   - Show matches to everyone in the room: `sendState` (23-online) adds a `wr` field with both wrestlers' pose state
     (position, heading, state, move, time, style, hp); `netTick` (31-online-sync) poses a peer's rig from it instead of
     the walk pose, and poses the local ringside NPC rig for an NPC opponent.
   - Friend matches: both players in the ring, one presses `E` by the other, the other accepts with `E` (1 to 4 picks
     style while the prompt shows). The challenger's game runs the match; the friend sends inputs with
     `netDirect(..., { k: "wi" })` (move direction already in world space, button presses since the last send) and
     receives snapshots `{ k: "ws" }` about 15 times a second, and draws them with `poseFighter`. Handle `wi`/`ws` and
     the ask/accept/quit messages in `directMsg`.
   - One match at a time: if any peer's state has `wr`, nobody else can start one ("RING IN USE").
   - A friend leaving the room, leaving foot mode or 5 s without messages ends the match as no contest.
   - Optional extras (spec section 11): running into the ropes bounces you back; `C` at a corner climbs the turnbuckle,
     attack dives onto a grounded opponent (reuse the `splash` dive move). Skip if they cost too much.
   - Then mark stage 9 live here and in `HANDOFF.md`.

## How to test
`npm run check:wrestle` (about 3 minutes). Scratch scripts used while tuning poses lived in `scripts/tmp/` (not committed).
