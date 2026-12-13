# Stage 18: audio and interface (Phase 3 of the "World, Entertainment, Performance and Stability" update)

Owner's doc items 10 to 13, done in four parts, each on its own branch, each merged only after `check:all` passes.

| Part | What | State |
| --- | --- | --- |
| 18.1 | Sound gaps (item 10) | live (see below) |
| 18.2 | Radio: Drift FM, District Beats, Overdrive Radio (item 11) | next |
| 18.3 | HUD redesign (item 12) | not started |
| 18.4 | GPS to named places (item 13) | not started |

## 18.1 sound gaps
Everything the existing sound system (stage 7, `37-audio.js` + `audio-synth.js` + `audio-music.js`) didn't cover yet:
- Horn: hold **H** in any car (new bind `horn` in `config.js`, changeable in Controls). One looping voice, two notes a third
  apart, pitched by vehicle kind (`HORN` table in `audio-synth.js`: bus/truck deep, bikes high). Stops on release, when
  you get out, on focus loss. Not sent online (other players don't hear your horn yet: that needs the net sync code,
  a shared core file, so it was left out).
- Traffic honks: an AI car held up for 1.6 s (`t.waitT` from `07-traffic.js`) within 45 m honks with a 55% chance,
  once per hold-up, at most one honk every 2.5 s overall. Scanned every 0.25 s.
- Bullet impacts: `sfxImpact(h.kind, h.point)` (wall chips with an occasional ricochet whine, ground thud, metal ping
  for cars and helicopters). Called from `19-melee-npc.js` (one line each in `playerFire`, first pellet only, and `npcFire`).
- Dry fire: `sfxDryFire()` clicks when you pull the trigger with no ammo left at all (rate limited). Also one line in `playerFire`.
- Jump: a whoosh when you jump (`player.air.jump` with upward speed), not when you step off a ledge.
- Thunder: every 20 to 60 s while it rains, at a random side and distance (crack only when close).
- Air brakes: a bus or truck (engine kind `diesel`) hisses when you brake it to a stop.
- Race: beeps on 3, 2, 1, a higher one on GO, a fanfare at the finish, a short low sting if the race closes before you finish.
  Read from `race.phase` / `race.goAt` (`26-race-core.js`); the race code itself is untouched.
- Message chime: a soft chime when a new on-screen message appears (reads `ui.msgRef`), skipped for the radio's own
  station name and during races (lap times would chime every lap).

Shared files touched (small): `19-melee-npc.js` (3 calls, import), `config.js` (horn bind, Controls row, and
`buildRemap` now treats binds added after you saved yours as their defaults; before, a new key was disabled for
anyone with saved custom keys), `ui/ControlsPanel.jsx` (shows the default for such keys).

Merge note for lane 14.3 (shooting): its branch changes the `pl.hitMark` line right under the new
`if (k === 0) sfxImpact(h.kind, h.point);` line in `playerFire`, so git reports a conflict there. Keep both: the
`sfxImpact` line, then 14.3's two lines.

Test: `npm run check:sounds` (`scripts/check-sounds.mjs`): horn on/off/blur/get out, bus horn pitch, air brakes, honks
(only the stuck car, once per hold-up, none from far), impacts, dry fire, jump vs ledge, thunder only in rain, race
countdown 3-2-1-GO and finish, message chime vs radio, no leftover sounds or loops. The Web Audio stand-in both sound
checks use is `scripts/fake-audio.mjs`. Audio cost measured headless while driving in rain: about 0.03 ms per frame,
same as before.

Listen for (can't be heard in the cloud sessions): horn tone per car, honk volume in traffic jams, thunder loudness.
