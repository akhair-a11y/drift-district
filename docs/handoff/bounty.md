# R69 · Bounty hunting (A-bounty)

Owner's ask: "Bounty hunting. Track and capture dangerous NPCs as a crew."
Branch `a/bounty-1` (Claude A worker). Not merged yet: the coordinator merges and ticks the roadmap.

## How it plays
- Start: **BAIL BONDS OFFICE**, the open plaza in front of the police HQ (new map about (250, -56), on the HQ's
  -z side, 10 m west of the doors). ENTER opens **BOUNTY BOARD**. 1 to 4 players, solo too, co-op (no friendly fire),
  police and the cheat off, your own weapons plus a pistol and an SMG with ammo (all put back after). 15 min limit.
- Three bounties in a row. Each: a target (orange jacket, a gun) with guards hides on a sidewalk somewhere in the city.
  1. TRACK: an amber dashed search circle on the minimap and the full map, and the GPS on its middle. Every 6 s it's
     redrawn round the target with radius = 0.45 x the nearest player's distance (22 m min, the bounty's start radius
     max); the HUD says "last seen N m <compass>" (or "close by" inside it). Target and guards stand still.
  2. CHASE: spotted within 40 m with a clear line (rayHit, 3x a second), or 14 m whatever, or once any of them is shot.
     The target runs from the nearest player along the streets (a street spot 45 m on, away from them, dry, out of
     other places), slows to 80% after 25 s, fires back inside 9 m. Guards (gunmen / brawlers) fight. Over 110 m
     away for 10 s: lost, back to TRACK with a fresh circle.
  3. CAPTURE: at or under 30% health the target gives up (kneels, hands up) instead of dying. A single non-headshot
     hit that would kill it leaves it on 1 health instead; a knock-out (punch, car) gives up too unless it went past
     -40. Headshots (1000 damage) kill. Hold E (the use key) within 2.4 m for 2 s to cuff it (let go after 0.2 s or
     step away: stopped; a quick tap, like the phone's Use button, keeps going while you stay next to it; the keyup
     comes from a window listener in mg-bounty.js, `useReleased()`). A target left alone (nobody within 25 m) for 14 s gets up and runs again.
  4. DELIVER: once cuffed it kneels with hands behind its back, then after 1.2 s is taken away by whoever cuffed it.
     They bring it to the drop-off (the start, r + 4 m) within 150 s (anyone in the crew, if they're out). Backup:
     2 gunmen on the streets 45 m round them every 22 s (6 alive at most). Too slow: it got away, no pay.
  - Killing the target (a headshot, or shooting it after it gave up, after a 0.8 s grace) pays half straight away.
- Bounties: 1) 2 guards, target x1.3 health, 110-190 m out, circle 120 m, $2000; 2) 3 guards, x1.8, 150-250 m,
  160 m, $3500; 3) 4 guards, x2.4, 190-310 m, 200 m, $5000. Guards get x1 / x1.25 / x1.5 health, more gunmen each time.
- Pay: the bounty / crew size each, added with `addMoney` (38-wrestling.js) once per player per bounty. Score =
  your money made; a win = all three done with something earned.

## Files
- `src/game/mg-bounty.js` (new): place, activity, host logic, HUD, map circle, cuffing, pay. Numbers in `BB`.
- `src/game/mg-npc.js`: new kind `mark` (id 7, `KINDS.mark`, orange look) with `markStep` (flee / fire back /
  kneel when `p.mgSurr`); `p.mgSurr`, `p.mgSurrT`, `p.mgCuffed`, `p.mgWp`, `p.mgFleeT`, `p.mgTire` set in
  spawnEnemy and cleared in release; `releaseEnemy(S, p)` (give one back now, not a kill); squadNet flags 256 gave up,
  512 cuffed; members' rigs kneel (hands up / behind) for those flags; RIG_LOOK[7]. Squad hooks used: `fleeTo`,
  `absorb`, `canDamage`, `onKill`, `frozen`. Every other kind unchanged.
- `src/game/08-peds.js` (small, not claimed): the kneeling, hands-up / hands-behind pose for `p.mgSurr` /
  `p.mgCuffed` (pose only, nothing else reads it).
- `src/game/minigames.js`: import + `registerBounty()`.
- `src/game/gps.js`: no edit needed. Every registered minigame's place is already on the map through
  `actGpsPlaces()` with use "activity" (R82), so the BAIL BONDS OFFICE gets its pin and GPS entry by itself
  (check:mapuses and check:map pass).
- `scripts/check-bounty.mjs`, `package.json` (`check:bounty`, in `check:all` after check:vip). About 14 s.

## Online
- Host runs the target and guards; `hostNet` = `{ b, st, c: [x, z, r], tl, pd: [[bounty, perHead, 1 alive / 2 dead /
  0 got away]], n: name, e: squadNet }` (about 220 bytes). Members draw the rigs (showHostEnemies), shoot them
  (cophit), read the circle / stage / payouts, and pay themselves once per `pd` entry.
- A member's cuff: holding E next to the host's target row (kind 7, flag 256) for 2 s sends a direct
  `{ k: "mg", bc: <bounty> }`; the host checks the bounty number, that the target gave up and that the sender stands
  within 4.9 m (`from.x / from.z`), then cuffs it for them. Host gone for 3.5 s: "HOST LEFT".

## The gate (`npm run check:bounty`, also with DD_NEWMAP=0)
Start on open dry ground clear of every place, prompt, nothing running idle; solo start with police off; target far
off on a dry street spot clear of places with the right guards; circle holds it and shrinks (120 -> ~24 m at 55 m);
spotted at 12 m it runs and the guards fight; wounding makes it give up instead of dying; E held next to it cuffs it;
taken, then delivering pays the full bounty once; bounty 2 tougher with more guards, a kill pays half once; bounty 3
shot after giving up = half; three bounties = finished and a win with the right score; quitting puts every ped
back; as host with a fake friend: compact state, a friend's cuff from 30 m doesn't count, next to it does, only the
cuffer delivers, pay split in half and in the host state; as member: host's target (kneeling) and guards drawn and
shootable, HUD follows, letting go of E half way stops it, holding it sends my cuff to the host, payouts once, host leaving ends it. hideout() checked over 171
seed/bounty pairs: all valid (93-327 m out).

## Where I stopped / next steps
- Built and green locally (see the report): track, spot, flee, guards, surrender, cuff, deliver with backup, dead or
  alive pay, three bounties, online state. Not merged.
- Next (optional): the captive walking behind its captor or sitting in their car instead of being "taken";
  a target that steals a car to flee; a small bail-bonds booth/sign prop at the start; per-bounty mugshot card.
