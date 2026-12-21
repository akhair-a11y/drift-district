# Convoy ambush, prison break, hostage rescue, military base raid (online plan 38.4, co-op R67, R68, R70, R73)

Branch `a/online-38-4` (A-rescues). Gate `check:rescues` (in `check:all` after `check:missions2`).

## Files
- `src/game/missions/data/rescues.js` (pure, shared with the server, no imports): `RESCUE` (shared tuning), `CONVOY`,
  `PRISON`, `HOSTAGE` + `HOSTAGES`, `BASE`, the pay helpers `rescueLoot`, `hostageLoot`, `tankLoot`, and the five jobs
  `RESCUES_MISSIONS` (registered at the bottom of `catalogue.js`).
- `src/game/missions/rescue.js`: the prison break, and the kit the other three share (followers, the cheap insides,
  guards who hold their posts, the crew's places for the host, GPS / beacon / stars helpers).
- `src/game/missions/convoy.js`: the convoy ambush. Reuses `armored-truck.js` `loopPath`, `meetSpot`, `backOf`.
- `src/game/missions/hostage.js`: the two hostage rescues.
- `src/game/missions/base-raid.js`: the base raid at the tank yard (`tank-yard.js` `YARD`, `fillBay`).
- `minigames.js` loads the four with one chained dynamic import after 38.5's side jobs (each exports `register`).
  Nothing builds three.js objects or draws random numbers at load time.
- `scripts/check-rescues.mjs`: the gate. `scripts/check-contacts.mjs` counts these as real jobs.
- No server change: `worker/missions.js` already does crew-only jobs, one crew at a time and the restock, loot steps and
  the caps. No edit to `tank.js`, `army-response.js` or `tank-yard.js`.

## The jobs
| Job (id) | Contact | Rep | Crew | Pay (crew, before +25%/player) | Loot step | Min / max time | Cooldown, restock |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Convoy ambush (`convoy-ambush`) | gang boss | 3 | 2-4 (crew only) | $15,000 + speed top-up: $15,000-$35,000 | $2,500 | 150 s / 25 min | 40 min, 30 min |
| Prison break (`prison-break`) | bail bondsman | 3 | 2-4 (crew only) | $15,000 + speed top-up: $15,000-$35,000 | $2,500 | 150 s / 25 min | 40 min, 30 min |
| Hostage rescue: Corliss walk-up (`hostage-walkup`) | bail bondsman | 2 | 1-4 | $10,000 + $2,000 a hostage: $10,000-$18,000 | $2,000 | 90 s / 20 min | 30 min, 30 min |
| Hostage rescue: Halden offices (`hostage-offices`) | broker | 3 | 1-4 | $13,000 + $3,000 a hostage: $13,000-$25,000 | $3,000 | 90 s / 20 min | 40 min, 30 min |
| Military base raid (`base-raid`) | gang boss | 4 | 2-4 (crew only) | $25,000 + the tank's condition: $25,000-$50,000 | $5,000 | 120 s / 25 min | 60 min, 45 min |

- Speed top-up (`rescueLoot`): full ($20,000) when the contact is delivered within 150 s of the release, nothing at
  480 s, straight line between, rounded down to $2,500s.
- Tank condition (`tankLoot`): every 20% of the stolen tank's health is one $5,000 step (100% = $25,000).
- A signed-in player alone on a crew-only job plays it for fun (the server refuses the start; the HUD says it pays with
  a crew of 2-4). Guests play every one for fun: no pay, no API call.

## Followers (rescue.js)
The people you get out: the convoy's prisoner, the prison break's client, the hostages. The host's state holds
`S.fl = [{ x, z, st, f, in }]`: `st` held (tied / locked up), free (following `f`, a player id; "" = waiting), car
(riding in `f`'s car), safe, dead; `in` 1 inside a building.
- `stepFollowers` (host, every frame): a follower walks after `f` at 4.2 m/s (road steps outside, `mg-npc.js
  streetStep`), stays 1.8 m off, waits if `f` is 90 m+ away or went back inside; comes out of a building with `f` (put at
  the door outside); gets into `f`'s car from 5 m + the car's half width (three a car); gets out where `f` does. If `f`
  is down or gone, they wait: anyone can E on them ("TELL THEM TO FOLLOW YOU").
- `showFollowers` (everyone): a borrowed street ped per visible follower (state `mg`, `mg.nav` so the ped loop leaves
  its height alone, `canDamage` false), placed from the host's state (friends smoothed), tied hostages kneel with their
  hands behind (`mgSurr` + `mgCuffed`), the dead lie down; given back (`respawnPed` out of view) when they get in a car,
  are safe, or the run ends.
- Crew places for the host (`crewOf`): me, and each friend from `ctx.peers()` (their car when they drive) plus their
  extra `[inside, stars, in a tank, the tank's health]` (`report`).

## Convoy ambush (convoy.js)
- A white prisoner van (the traffic "van", blue stripes, `kind` "armored", `noEnter`, `chain`, `armor` 1) and two
  cruisers (`buildPolice`, `playerCar` so `clearPolice` leaves them and the police AI doesn't drive them, `noEnter`)
  `gap` 13 m in front and behind, all `motorHold` and placed along one of three loops (`armored-truck.js loopPath`, the
  loop from the run's seed) at the van's distance `s`. The speed: 10 m/s, slower for bends and for whatever is in front
  of the lead cruiser (traffic, peds, players); held up by traffic for 6 s out of everyone's sight it skips 30 m on;
  for 10 s in sight it shoves through for 3 s.
- Stop it: the van's damage meter (bullets x3, a blast as it is) at 45; an escort under 50% health; or boxed in (held
  up 3 s by a player, or with one within 25 m). Stopped: 3 stars for whoever is within 140 m, the officers get out
  (mg-npc gunmen in police colours, the default street AI: 2 a cruiser + the van's driver, +1 per extra player, at most
  6). Seven minutes on its rounds: it gets to the lockup, failed.
- Open the van: hold E 2 s at the back, or a blast at the stopped van. The prisoner follows whoever opened it (a blast:
  the nearest player). Delivered: within 9 m of the safehouse (+3 m in a car) with `f` at no stars.
- Online: the host moves the convoy (`hostNet` `c` the van, `es` the cruisers, `eng`, `stop`, `open`, `fl`, the
  officers `e`); friends place copies and send what their copies lost as `{ k: "mg", rs: 1, a: "hit", w, d, b }`.

## Prison break (rescue.js)
- The start circle and the door are one spot by the precinct (site `precinct`); the cells are a box room 520 m above it
  (`buildRoom`: walls, the front desk, a row of bars with the cell door as its own mesh and collider, benches).
- The keys (front desk, E 3 s, quiet), then unlock the cell (E 2 s, quiet); or cut the lock (E 10 s, the alarm from its
  first second). Officers (2, +1 per extra player, at most 4) hold their posts and shoot once the alarm goes (or one of
  them is hurt).
- Out the door with the client: the break is found out, 3 stars for whoever is within 140 m of the precinct. Then the
  car and the safehouse as the convoy.

## Hostage rescue (hostage.js)
- Each on a built `block` lot (found from `near`), the inside 548 / 562 m up (`RESCUE.skyY` + steps): four hostages
  kneel at the back, crates for cover, kidnappers (3 or 4, +1 per extra player, at most 5) at posts, shooting whoever
  is inside from the moment someone goes in.
- The clock: 35 s after the first player goes in, then every 25 s, while any kidnapper stands, a tied hostage is shot
  (seeded pick). A freed hostage is safe from that. Free one: E 1.5 s.
- Saved: within 9 m of the safe zone (+3 m in a car), outside. Won once nobody is held, free or in a car and at least
  one was saved; lost when every hostage is dead. Pay = fee + saved x per hostage.

## Military base raid (base-raid.js)
- The base is the tank yard (`tank-yard.js`): soldiers (3, +1 per extra player, at most 6) at posts by the gates and
  the bays (mg-npc gunmen in olive), standing still, turning and shooting (34 m) once the alarm goes: a player within
  22 m of one, or one hurt. The alarm: 3 stars for whoever is within 140 m.
- A tank: any of the yard's (if every bay is empty 2 s in, one is put in the first bay with `fillBay`). Whoever drives
  one gets 5 stars, so `army-response.js` sends its tank after them (nothing changed there).
- The drop-off: the driver's tank within 14 m, every player still in the job within 40 m. Won: the crew there lose
  their stars; loot = `tankLoot(the driver's tank health)`. Nobody in a working tank for 45 s after it was taken: lost.
- Every game has its own yard; the host goes by each player's extra (in a tank, its health).

## Not done / next
- Map icons wait for `gps.js` (C-signs): activity markers and the GPS list for now.
- The convoy's vehicles are placed along the loop, not driven by the physics: a big hit shoves them only for that frame.
  Escorts don't chase you once it stops (the officers on foot do).
- Followers walk without colliding with walls (they never block anyone); a friend sees them where the host's game puts
  them. Nobody can hurt them (only the kidnappers' clock kills hostages).
- Soldiers and officers in the rooms don't move or take cover (as 38.1's bank guards).
- The 37.8 rule "fails only when the whole crew is down" isn't applied: the leader down ends a run (37.5's bridge).
- The base raid's crew-together rule counts players still in the job; nobody has to ride in the tank.
