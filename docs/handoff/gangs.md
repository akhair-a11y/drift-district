# Lab raids and turf wars (online plan 38.3, co-op R71, R75)

Branch `a/online-38-3` (A-gangs). Gate `check:gangs` (in `check:all` after `check:missions2`).

## Files
- `src/game/missions/data/gangs.js` (pure, shared with the server, no imports): `CARRY_KG`, `RIVALS`, `LAB` + `LABS`,
  `TURF` + `CORNERS`, `labLoot`, `turfUnits`, `turfLoot`, and the five jobs `GANG_MISSIONS` (registered at the bottom
  of `catalogue.js`).
- `src/game/missions/lab-raid.js` (`registerLabs`): the two labs, one activity each (tuning and room layouts in `LR`).
- `src/game/missions/turf.js` (`registerTurf`): the three corners, one activity each (tuning in `TW`).
- `src/game/mg-holdout.js`: LAST STAND's hold-the-point maths moved out of `registerHoldout` into small exports,
  unchanged: `waveSizeOf(waves, w, n, perExtra)`, `steerToHold(S, hx, hz, R, pushNear)`, `ringCount(S, hx, hz, R)`,
  `holdBar(cap, foes, mates, dt, capT, drainT)`. LAST STAND calls them with its own numbers (`check:holdout` passes).
- `minigames.js` loads both with a dynamic import after 38.5's side jobs (nothing builds three.js objects at load time;
  the rooms, rings and flags are built the first time a run starts there).
- `scripts/check-gangs.mjs`: the gate. `scripts/check-contacts.mjs`: the five jobs added to its REAL list.
- No server change: `worker/missions.js` already does one crew at a time and the restock (`respawn`), whole crates /
  waves (`lootStep`), crew splits and the caps.

## The jobs (all Dez Holloway's, the gang boss; group "Turf"; crew 1-4)
| Job (id) | Rep | Pay (before +25%/player) | Loot | Cooldown, restock |
| --- | --- | --- | --- | --- |
| Lab raid: Dry Creek cook house (`lab-drycreek`) | 2 | $8,000 + crates: $8,000-$14,000 | 6 crates, $1,000 and 6 kg each | 30 min, 30 min |
| Lab raid: Dockside chem lab (`lab-docks`) | 3 | $10,000 + crates: $10,000-$20,000 | 10 crates | 40 min, 40 min |
| Turf war: Eastridge corner (`turf-eastridge`, defend) | 1 | $4,000 + $1,000 a wave: $4,000-$8,000 | 4 waves (5, 6, 8, 10) | 20 min, 15 min |
| Turf war: Midtown corner (`turf-midtown`, take) | 1 | $5,000 + $1,250 a unit: $5,000-$10,000 | the take + 3 waves | 20 min, 15 min |
| Turf war: Neon Row corner (`turf-neon`, take) | 2 | $6,000 + $1,200 a unit: $6,000-$12,000 | the take + 4 waves | 25 min, 20 min |

Min / max time: 90 s / 20 min for all. The rival crew is "the Kestrel Street crew" (rust-red tops); the labs are a
"cook house" and a "chem lab" with "product" in crates (no real drug names).

## Lab raid (lab-raid.js)
- **Where:** each on a built lot (`near`, of `kinds`: the Dry Creek barn, the docks warehouse), turned to its road as
  38.1's shop and bank. Door, start circle on open ground in front. The inside: a box room (`makeRoom`) built once,
  lazily, 500 m + 12 m x index above its lot: walls, steel cook tables, drums and pallets as colliders (off outside a
  run), floor and ceiling decks; the crates are separate meshes.
- **The gunmen:** `gunmen` (+1 per extra crew member, at most `maxGunmen`) at `LR[room].posts`, mg-npc gunmen with this
  file's own step (`gunStep`: they stay on the room's floor). Asleep, each watches a cone (`LR.view` 11 m, `LR.cone`
  1 rad): a player inside it, or one of them hurt, wakes them all (`S.al`, and `S.loud`: the shooting was heard).
  Awake they turn, close in to `LR.keep` round the furniture (a step into a table or out of the room isn't taken) and
  shoot (`LR.shot`, `LR.acc`, less with distance).
- **The product:** E at a table's front (`itemsOf`: one use spot per crate), 1 s, only once every gunman is down
  ("CLEAR THE GUNMEN FIRST"); 6 kg each, 24 kg a player (four crates); carrying slows you (55% at full).
- **Stars:** held while inside (nobody sees you up there); stepping out after the shooting: 2 stars (once a trip).
- **Banked:** a carrier outside, 140 m from the door with no stars (lose them however you like) banks what they carry.
  Go back in for more. Won once something is banked, nobody is inside or carrying, and the tables are empty or the
  leader calls it (ENTER). Loot = banked, whole crates (`missionLoot`). Lost: time up, the leader down. A carrier who
  goes down loses theirs. Leaving mid-job fails it (no pay, no cooldown).
- Online: the leader's game owns the place (`hostNet`: taken, who carries what, banked, the alarm, gunmen left, the
  gunmen for friends to draw); friends send `{ k: "mg", lb: 1, a, i }` (take, bank) and report [inside, stars].
- A raid needs a gun: a pistol with ammo for the run if you have none (the activity puts your own inventory back).

## Turf war (turf.js)
- **Where:** a ring (5 m) on open ground by a junction (`at`), the start circle a few metres off it on open ground.
  The ring and a flag pole are built once per corner, lazily, shown only while someone plays there. The police stay
  out (`noPolice`), no PvP, the cheat off; leaving the 36 m area for 10 s puts you out.
- **Spawns:** worked out per run (`spawnsFor`): open spots 15-22 m out that the run's flow grid (`makeArena`) can walk
  to the ring from (`grow`), at least 5 (the check proves it for every corner).
- **Take** (`mode: "take"`): a garrison (`garrison`, +30% a player) on and round the ring. Players in the ring with
  none of them in it fill the take bar (`TW.takeT` 10 s; empty ring: it drains). Full: the take counts as a unit held,
  a breather, then the waves.
- **Defend / hold:** LAST STAND's rules through the shared helpers: enemies in the ring with none of you there fill the
  hold bar (`TW.capT` 12 s; a player drains it over 24 s); full = "CORNER LOST". Waves (`waves`, +30% a player,
  `TW.maxAlive` 9 at once) of gunmen, brawlers and, from wave 2, rivals that push the ring; some armoured from wave 3.
  A breather between waves (+30 health, ammo top-up). Hold the last wave: won, loot = every unit x `perWave`.
- Online: the host runs the squad (`hostNet`: stage, wave, timer, left, both bars, units held, kills, the enemies);
  members draw the enemies (`showHostEnemies`) and score kills like LAST STAND.
- Loadout: a pistol and an SMG topped up for the run (put back after, as every activity).

## Guests
Every job plays for fun: no pay, no API call (the bridge does nothing for guests; no local prize either).

## Not done / next
- Map icons for the labs and corners wait for `gps.js` (C-signs); they show as activity markers (and in the GPS list
  under Activities).
- Lab gunmen have no cover or patrol; they close in round the tables on a straight line (no flow field in the room).
  There is no sneaking past them to the product: every gunman has to go down first.
- Crates carried show in the HUD, not on the player's back. Nobody else sees a friend carry.
- Turf corners are on the street: traffic still drives through the area during a run.
- The 37.8 rule "fails only when the whole crew is down" isn't applied: the leader down ends a run (37.5's bridge).
