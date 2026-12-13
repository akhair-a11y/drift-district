# P1 melee overhaul handoff (GTA-style fist fights with physics)

Owner: the batch 2 / wrestling thread (moved here from stage 14 on Dec 13). From Abdallah's priority list (P1 in
`roadmap.md`): "melle attach should be alot more exaggerated and like gta 5, add all the physcis on it."
Builds on stage 14.2's moves (`docs/handoff/stage-14.md`, gate `check:melee`); no new fighting engine, no ragdoll.

## What changed
- `src/game/melee-feel.js` (new, pure functions and small state objects, no meshes):
  - `exaggerate(ATK, GUARD_L, GUARD_R)`: run once from `19-melee-npc.js` `init` after every move is defined. Wind-ups
    are pulled 1.3x further from the guard (`WIND_EX`), hip twist 1.35x (`TWIST_EX`), knockback 1.5x (`KB_EX`); the big
    shots wind up slower (`TIMING`: hook, upper, heavy, roundhouse, bat) and floor more often (`KNOCK`). Each move gets
    `kind` and `pw` (power 0.6 to 1.7). Jab and cross keep their timing. This changes the shared `ATK` table, so
    the player, brawling NPCs and friends all get it.
  - `attackBody(a, t)` / `applyAttackBody(rig, a, t)`: coil back and dip in the wind-up, lean through the hit and
    follow through, a side roll on hooks and the bat. Used by the player rig (`35b`) and friends (`31 posePeer`);
    brawling NPCs do the same with their own lean in `08-peds.js`.
  - Springy reactions: `newSway`, `swayKick`, `swayHit(sway, kind, side, amp)`, `stepSway`, `applySway`. One damped
    spring each for lean, twist, roll and head (underdamped: the body swings back past centre once and settles in
    about 1.4 s). `hitFeel(o, ...)` kicks it and bumps `o.hitN` (the counter friends watch).
- `19-melee-npc.js`:
  - `meleeHit`: the victim's body rocks (`p.sw`), your weight goes through the hit, punch combos build (+8% per landed
    punch in a run, up to +32%), longer hit-stop on big shots (heavy 0.15 s, knockout 0.23 s, jab 0.06 s), a floored
    foe is launched back (about 4 m on a heavy) with a spin (`p.spinV`); a knockout flies further.
  - `resolveMelee`: a heavy, uppercut, roundhouse or bat swing at nothing carries you forward (0.2 to 0.6 m) and adds
    0.14 s to the recovery (`pl.whiff`). Remembers the last one you hit (`pl.lastHit`).
  - `startMelee`: mid-combo (or mid-kick-chain), with no auto-aim target, you go after the last one you hit if they're
    within 3 m, so a combo still lands after the bigger knockback.
  - `npcStrike`: you rock with a hit (`hitFeel`), a little on the guard. Brawlers step into their punches.
- `08-peds.js` (small): `knockPed` zeroes `spinV`; a downed ped turns by `spinV` while flying and skids to a stop;
  `p.sw` is stepped with the ped and added to lean, twist and head; brawlers coil back in the wind-up and lean
  through the strike.
- `35b-step-people.js` (small): `applyAttackBody` during your swings; `pl.sw` stepped and applied after the hit poses.
- **Shared online files (small):** `23-online.js` `sendState` adds `rn` (hit counter), `ra` (how hard), `rs` (side);
  a friend's punch (`pvp`) rocks you with `hitFeel`. `31-online-sync.js` `posePeer` kicks the friend's sway once per
  new `rn` (or a fresh `rk`, e.g. a bullet hit), applies `attackBody` to their swings; when you land a punch on a
  friend their body rocks straight away (`peer.predN/predT`) and their next update doesn't rock them a second time.
  Friends on an older game (no `rn`) still get the old plain hit pose.
- Not changed: damage numbers per move, reach and arcs, stun-lock rules (poise), block rules, kicks' leg poses.

## Gate
`npm run check:meleefx` (`scripts/check-melee-feel.mjs`, in `check:all` and `deploy.yml`): bigger wind-ups/twist/kb,
heavier timing, body range through a heavy, whiff carry, hit-stop jab < heavy < knockout, cross shove, launch
(distance, height, spin, lands, gets up), sway wobbles and settles (them and you), hit counter, a four-punch combo
lands with auto-aim off, friend sway once per hit / no double after a predicted hit / old-game pose, friends' swing
body motion, `sendState` carries `rn/ra/rs`, a friend's punch rocks you, no NaN, ms per frame in a brawl.

## Cost
Headless brawl, full world: about 0.32 ms per frame. No new meshes; one small spring state per body that was hit.
