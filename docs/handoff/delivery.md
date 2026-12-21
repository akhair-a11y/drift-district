# Courier run, boat smuggling, helicopter cargo drop (online plan 38.2, co-op R72)

Branch `a/online-38-2` (A-delivery). Gate `check:delivery` (in `check:all` after `check:missions2`).

## Files
- `src/game/missions/data/delivery.js` (pure, shared with the server, no imports): `COURIER` + `COURIERS`, `SMUGGLE` +
  `SMUGGLES`, `CARGO` + `CARGOS`, the courier top-up maths (`courierLoot`, `courierTimer`, `packageCondition`),
  `cratesLeft`, and the six jobs `DELIVERY_MISSIONS` (registered at the bottom of `catalogue.js`).
- `src/game/missions/courier.js` (`registerCouriers`): the two courier activities. Its top half is helpers the other
  two files share: `rng`, `makeBeacon`, `gpsTo`, `dropVehicle`, `roadBeside`, `curbNear`, `hostState`, `followHost`.
- `src/game/missions/smuggle.js` (`registerSmuggling`): the two smuggling activities and their patrol boats.
- `src/game/missions/cargo-drop.js` (`registerCargoDrops`): the two cargo drops; `flatRoof` / `roofAt` find the roofs.
- `minigames.js` loads the three with one chained dynamic import after 38.5's side jobs (as 38.1 found, a static import
  there would load their dependencies earlier at start-up and shift the seeded headless runs). Nothing builds three.js
  objects at load time.
- `scripts/check-delivery.mjs`: the gate. `scripts/check-contacts.mjs` counts these as real jobs.
- No server change: `worker/missions.js` already checks the times, the loot cap, the loot step, the Rep and pays once.

## The jobs
| Job (id) | Contact | Rep | Crew | Pay | Loot | Min / max time | Cooldown |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Courier: the Uptown parcel (`courier-uptown`) | fixer (Nadia Voss) | 1 | 1 | $1,000 + top-up: $1,000-$2,500 | $50s | 45 s / 15 min | 10 min |
| Courier: the dockside satchel (`courier-docks`) | smuggler (Iko Brandt) | 1 | 1 | $1,500 + top-up: $1,500-$4,000 | $50s | 45 s / 15 min | 10 min |
| Smuggling: the east reef run (`smuggle-east`) | smuggler | 2 | 1-4 | $10,000 + 4 crates x $2,500: $10,000-$20,000 | crates | 120 s / 25 min | 30 min |
| Smuggling: the long south run (`smuggle-south`) | smuggler | 3 | 1-4 | $10,000 + 6 crates x $2,500: $10,000-$25,000 | crates | 120 s / 25 min | 40 min |
| Cargo drop: the tower roofs (`cargo-towers`) | smuggler | 2 | 1-4 | $6,000 + 3 crates x $2,000: $6,000-$12,000 | crates | 90 s / 20 min | 20 min |
| Cargo drop: the harbour roofs (`cargo-harbour`) | broker (Elliot Crane) | 2 | 1-4 | $7,000 + 4 crates x $2,000: $7,000-$15,000 | crates | 90 s / 20 min | 20 min |

Crew pay is the server's (+25% a player, split by `crew-rules.js`). Every run is on the redeveloped map only.

## Courier (courier.js)
- **Where:** the start circle on an open curb by the `from` site (`curbNear`: open dry ground 3-14 m off a
  ground-level road), the drop on one by the `to` site (`racehq` -> `freight`, 572 m by road; `containers` -> `farm`).
- **The run** (solo, police off, weapons on, `restore: false`): in a road car you keep it, otherwise a courier van waits
  on the road beside the circle with you at the wheel (`v.mission`, removed at the end). The timer is the road route
  (`routeBetween`) / 10 m/s + 40 s. 6 s in, the rivals (muscle cars, `kind` "rival" so the street code leaves them
  alone, 70 health) appear 90-150 m away on a ground-level road out of sight, and chase you: `serviceInput` (the
  services' route-following, as 38.5's vigilante suspect) toward a point a little ahead of you, then straight at you
  (ramming) within 26 m. A rival left 420 m behind and out of sight comes round again (6 times a run at most); one
  wrecked or under 15 health is out.
- **The package:** every point of damage your vehicle takes on the way. Stop within 9 m of the drop's road point (or
  walk there): delivered. Top-up = (max - min) x (half time: full with 40% of the timer left, none at zero; half
  condition: 5 points free, then 1.2% a point), whole $50s down. Lost: time up ("TOO LATE"), your car wrecked.

## Boat smuggling (smuggle.js)
- **Where:** the start circle on the quay near `start` (open dry ground with a spot 9-24 m off in the water where a
  speed boat fits, nose to the open sea: the job boat's). The east run starts at the marina, the south run by the pier.
  Pickups (one per run, seeded): east (640, 230) / (680, 160); south (260, 600) / (280, 560), all open sea at least
  150 m clear of Gull Rock, the wreck, Coral Key, the Anchorage, the Saltpan Rig and Kingfisher Island (checked).
  Coves: north-east (384, -430), the lighthouse cove (-330, 318): shallow water by the shore.
- **The run** (police on, `restore: true`): a Sea Viper (`v.sideJob` "smuggle") with you at the helm, or your own boat
  if you're at a helm when it starts. Stop (under 4 m/s) within 14 m of the floating crates for 3 s: loaded (a small
  stack on the deck). The patrol boats (`buildBoat("patrol")` + `fitGuard`, `v.smugglePatrol`, driven with
  `v.motorInput` by `steerBoat`: a fan of headings checked against open sea and `clearAt`, five times a second) circle
  their rings at 9 m/s. With the cargo aboard, one within 80 m sees you: 2 stars (so `coast-guard.js` sends its own
  launches too) and it chases at 24 m/s for 25 s, or until you're 220 m off. One within 10 m for 3 s while you're
  slow: "BOARDED · CARGO SEIZED" (lost). Every 15 points of damage your boat takes with the cargo aboard washes a crate
  overboard; none left: lost. At the cove, stopped within 16 m for 2 s with no stars: landed, loot = crates x $2,500.
  Lost too: the boat sunk / wrecked, 45 s out of it, time up.
- Online: the leader's game owns the boat, the patrols and the cargo (`hostNet`: phase, crates, spotted, won / lost,
  loot, distance). Friends' games build nothing; they ride in the leader's boat (the passenger seats) or follow in
  their own, show the leader's HUD line and end with the leader's run (`followHost`).

## Helicopter cargo drop (cargo-drop.js)
- **Where:** the start circle on open ground 20+ m from the heliport (`hp-pd`, `hp-docks`: clear of the heli races'
  circles) with open sky for the job helicopter. Roofs: the flat open roof nearest each data point (`flatRoof`:
  `roofAt` = at least 18 m up, level within 0.4 m 5.5 m round, nothing taller within 10 m). Towers: pickup (292, -56)
  24.6 m, drops at (-16, 12) 35.8 m, (16, 52) 27.6 m, (16, -32) 21.2 m. Harbour: pickup (188, -220) 24.6 m, drops
  (372, -120) 36.2 m, (328, -104) 32.6 m, (16, -160) 18.6 m, (132, -196) 18.6 m.
- **The run** (police and weapons off, `restore: true`): a job helicopter (`v.sideJob` "cargo") hovers 14 m over the
  circle with you at the controls, held there through the countdown (or your own helicopter). Hook a crate: within
  7 m sideways and up to 14 m over the pickup roof (landing on it counts), under 4 m/s, for 2 s; it hangs under you on
  a line. Set it down the same way over its own drop roof (one roof per crate, in order). A knock that costs the
  helicopter 20 health while a crate's on the hook drops it (lost; on to the next). Won once every crate is delivered
  or lost, with at least one delivered: loot = delivered x the crate's value. Lost: crashed, 45 s out of it, nothing
  delivered, time up.
- Online: as smuggling (the leader's game owns it; friends ride in the passenger seat).

## Guests
Every job plays for fun: no pay, no API call (the bridge does nothing for guests).

## Not done / next
- Map icons for the start circles wait for `gps.js` (C-signs); they show as activity markers and in the GPS list.
- Friends don't see the patrol boats or the crates (only the leader's game builds them); their copy of the run follows
  the leader's state. The courier is solo.
- The crate on the hook hangs straight down (no swing physics) and doesn't collide; a crate washed overboard isn't
  drawn floating away.
- Patrol boats don't shoot (the coast guard's own launches do, at 3 stars and up).
- The 37.8 rule "fails only when the whole crew is down" isn't applied: the leader's run decides.
