# Armored trucks, the jewelry shop and the bank branch (online plan 38.1, co-op R64)

Branch `a/online-38-1` (A-rob2). Gate `check:missions2` (the stage-38 gate, in `check:all` after `check:pack1`).

## Files
- `src/game/missions/data/robberies-2.js` (pure, shared with the server, no imports): `TRUCK` + `TRUCKS`, `SHOP`,
  `JEWEL`, `BANK`, `SHOPS`, `CARRY_KG`, `shopLoot`, and the four jobs `ROBBERIES2_MISSIONS` (registered at the bottom of
  `catalogue.js`).
- `src/game/missions/armored-truck.js` (`registerTrucks`): the truck runs, one activity per truck job.
- `src/game/missions/jewelry-bank.js` (`registerShops`): the shop and the bank, one activity each.
- `minigames.js` loads both with a dynamic import after pack 1 (a static import there would load their dependencies
  earlier at start-up and shift the seeded headless runs, as 37.3 found). Nothing builds three.js objects at load time.
- `scripts/check-missions2.mjs`: the gate.
- Small hooks elsewhere: `05-player.js nearestVehicle` skips a vehicle with `noEnter` (the truck: nobody gets in).
- No server change: `worker/missions.js` already does crew-only jobs (`crewOnly`, `crew.min` 2), one crew at a time
  and the restock (`respawn`), whole bags / $250s / $500s (`lootStep`) and the caps.

## The jobs
| Job (id) | Contact | Rep | Crew | Pay (crew, before +25%/player) | Loot | Min / max time | Cooldown, restock |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Armored truck: Midtown run (`truck-midtown`) | gang boss | 2 | 2-4 | $10,000 + $2,000 a bag: $10,000-$26,000 | 8 bags, 8 kg each | 120 s / 25 min | 30 min, 20 min |
| Armored truck: Harbour run (`truck-harbour`) | broker | 3 | 2-4 | $10,000 + $2,000 a bag: $10,000-$30,000 | 10 bags | 120 s / 25 min | 40 min, 20 min |
| Jewelry shop: Opaline Jewellers (`jewel-marina`) | fixer | 2 | 1-4 | $5,000 + the cases: $5,000-$15,000 | 10 cases, $750-$1,250 each (whole $250s), 1 kg | 60 s / 15 min | 30 min, 30 min |
| Bank job: Ironbridge Savings (`bank-branch`) | fixer | 3 | 1-4 | $15,000 + the cash: $15,000-$40,000 | 3 drawers $1,000 (no weight), 4 vault bags $5,500 (10 kg) | 90 s / 20 min | 45 min, 45 min |

Each player carries up to 24 kg (`CARRY_KG`, as the 37.3 houses): 3 truck bags, 2 vault bags. A full carry walks at
55%. The trucks are `crewOnly` (the server refuses one started alone and won't pay one whose crew never joined); a
signed-in player alone plays it for fun (the 37.5 bridge's start is refused: "NO PAY THIS RUN", the HUD says it pays
with a crew of 2-4).

## Armored truck (armored-truck.js)
- **Where:** the contact meets you on open ground off the road near `meet` (`meetSpot`). The truck drives one of three
  road loops per job (`loops`: road junctions, routed with `road-net.js routeBetween`, kept in the right lane as
  `call-car.js planPath`; `loopPath`), picked from the run's seed, starting 220 m along it from the meeting spot.
- **The truck:** a box truck (`buildFromTraffic` "truck") with a dark steel shell and back doors (`dress`), `kind`
  "armored" (no stolen-car cleanup), `noEnter` (nobody gets in), `chain` (never set off by a nearby blast), `armor` 1
  (a rocket or a blast next to it dents it like a tank instead of destroying it). Driven by the host's game with the
  real physics (`v.motorInput`, as 35.4's called car): it steers for a point ahead on its loop, slows for bends,
  brakes for traffic and people; held up for 5 s it pulls out to pass, for 8 s it skips 25 m on if nobody can see it
  (`call-car.js inSight`), for 10 s it shoves through. Its health never drops under 15 (it never burns).
- **Stop it:** the engine meter (0-100, stops at 45): what the truck loses each frame, bullets and bumps x4 (tyres,
  engine; a pistol stops it in about 9 shots), a blast as it is (`freshBoom`: the blast light of `boomFx` within 10 m
  this moment). Or box it in: it wants to drive and can't move for 3 s with a player within 25 m (or a player's car
  right in front of it). Stopped: 2 stars for whoever is within 140 m (each game for itself), and the guards get out
  (mg-npc gunmen, `def.guards` +1 per extra crew member, at most 5, the default street AI). Six minutes on its rounds
  without being stopped: it makes its drop, the job fails.
- **The doors:** an explosion at the stopped truck (a grenade, a sticky bomb, a rocket), or the charge: hold E at the
  back for 2 s, it goes off 5 s later (`explodeAt` there, as the player's). 3 stars for whoever is within 140 m.
- **The bags:** on the road behind it (meshes); E at the back takes one (0.6 s), 3 a player at most.
- **Out:** won once every player carrying is 150 m from where it stopped with no stars; loot = the bags carried
  (`missionLoot`). Bags left in the truck are lost; a carrier who goes down loses theirs. Lost: time up, the leader
  down, the drop. Leaving mid-job fails it (no pay, no cooldown).
- Online: the host's game drives and owns it (`hostNet`: place, heading, speed, health, the engine meter, stop, doors,
  charge, bags left, who carries what, the stop spot, the guards). Friends build a copy (`motorHold`, placed from that
  state); what their copy loses goes to the host as `{ k: "mg", at: 1, a: "hit", d, b }` (b: a blast), their plant and
  grab as `a: "plant" | "grab"`. Each player reports [stars] as their extra; the host reads friends' places from
  `ctx.peers()`.

## The jewelry shop and the bank (jewelry-bank.js)
- **Where:** each on a built lot (`near`, of `kinds`: the shop on a Marina shopfront, the bank on a Northgate block),
  turned to its road as world-build.js does. The door: the first spot out from the lot's middle past its front that the
  building doesn't stand on; the start circle out in front on open ground; the getaway spot (`escape`) open dry ground
  a few metres off a road, about 120 m off. The inside: a box room (`makeRoom`, 8-9 draw calls) built once, lazily,
  440 m + 12 m x index above its lot, walls and furniture as colliders (off outside a run), floor and ceiling decks.
  The case tops, the vault door and the vault bags are separate meshes that change in a run.
- **The shop:** 10 cases (E, 1.2 s each: smash and take). The first sets the alarm off; the police are 45 s out.
- **The bank:** the tellers' drawers (E 2 s, over the counter: the alarm), the manager's desk (E 3 s: the keycard,
  quiet), the reader (E 3 s with the card: the vault opens, quiet) or the drill (E at the vault door, 25 s, loud from
  the first second), the vault bags (E 0.8 s: the vault's sensor sets the alarm off). Guards: 2 (+1 per extra crew
  member, at most 4) at their posts (mg-npc gunmen with this file's own step: they stay put, up there); once the alarm
  goes, or one is hurt, they turn on whoever's inside and shoot. Police 75 s out.
- **The alarm:** while you're inside your stars are held (nobody sees you up there). Step out: 2 stars, or 3 once the
  police are there (and the shop's shutters are down: nothing more to take).
- **The getaway spot:** reaching it (on foot or in a car) with something on you banks it and the driver loses your
  stars. Go back in for more if there's time. Won once something is banked, nobody is inside or carrying, and the place
  is empty, the police are there, or the leader calls it (ENTER). Loot = banked (`missionLoot`).
- Online: the leader's game owns the place (`hostNet`: taken items, who carries what, banked, the alarm, the police
  timer, the card, the vault, the guards); friends send `{ k: "mg", jb: 1, a, i }` (take, card, noise, vault, bank),
  report [inside, stars].

## Guests
Every job plays for fun: no pay, no API call (the bridge does nothing for guests; no local prize either).

## Not done / next
- Map icons for the meeting spots, the shop and the bank wait for `gps.js` (C-signs); they show as activity markers
  (and in the GPS list under Activities); the getaway spot only as the GPS waypoint.
- The truck's escort is the guards riding in it; no escort car follows it yet. Shooting the tyres counts toward the
  engine meter like any hit (no flat tyres or wheel-by-wheel damage on the truck).
- Bags carried show in the HUD, not on the player's back. Nobody else sees a friend carry.
- The bank's guards don't walk or take cover; the shop has no guard (a clerk, a hands-up animation could come later).
- The 37.8 rule "fails only when the whole crew is down" isn't applied: the leader down ends a run (37.5's bridge).
- A friend's copy of the truck follows the host's state (smoothed, not driven); a friend boxing it in with their car
  counts in the host's game (`playerCarAhead` reads friends' cars), but a friend's car doesn't push the host's truck.
