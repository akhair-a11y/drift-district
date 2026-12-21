# Stage 38: Mission pack 2 (7 parts)

Goal (PLAN.md, "Missions", mission ideas): the rest of the idea list, 20-30 target houses in total, daily challenges,
random street events, reworked heists. Every mission is data on the 37.1 engine with a server payout inside its
listed range. Runs beside stage 37 once 36 is live; every part needs 37.1 merged. The parts below can all run in
parallel with each other (each has its own files). Folds in co-op items R63-R64, R67-R68, R70-R73, R75-R76.
Stage gate: `check:missions2` (every mission completes and fails cleanly and pays inside its range).

## 38.1 Armored truck, jewelry shop, bank jobs (co-op R64)
- Files: `src/game/missions/data/robberies-2.js`, `src/game/missions/armored-truck.js`, `scripts/check-missions2.mjs`.
- Build: stop a moving armored truck on a variable route, blow the doors, grab cash bags ($10,000-$30,000, 2-4
  players); jewelry shop and small bank branch jobs with escape points.
- Built (A-rob2, `a/online-38-1`): two truck jobs (the gang boss's Midtown run, Rep 2; the broker's Harbour run,
  Rep 3; crew 2-4, $10,000 + $2,000 a bag, $10,000-$30,000), each on one of three road loops per run; stop it (shot up,
  rammed, boxed in), blow the back (any blast or a planted charge), grab the bags (24 kg a player), get clear. The
  jewelry shop (fixer, Rep 2, $5,000-$15,000: smash cases before the police, 45 s) and the bank branch (fixer, Rep 3,
  $15,000-$40,000: tellers, keycard or drill, vault bags, two guards), each with a getaway spot. Also adds
  `jewelry-bank.js` and `check:missions2` (this stage's gate, it grows with each part); notes
  `docs/handoff/robberies-2.md`.

## 38.2 Courier run, boat smuggling, helicopter cargo drop (co-op R72)
- Files: `src/game/missions/data/delivery.js`, `src/game/missions/courier.js`, `smuggle.js`, `cargo-drop.js`.
- Build: courier across the map before the timer with rivals chasing ($1,000-$4,000); pick up cargo at sea past the
  coast patrol (`coast-guard.js`, $10,000-$25,000); fly crates between rooftops ($6,000-$15,000).
- **Built** (A-delivery, `a/online-38-2`, gate `check:delivery`, notes `docs/handoff/delivery.md`): two courier runs
  (the fixer's and the smuggler's, Rep 1, solo, $1,000-$2,500 and $1,500-$4,000: a timer from the road route, two or
  three rival cars that chase and ram, top-up for time and the package's condition); two smuggling runs from Iko Brandt
  (Rep 2 $10,000-$20,000 and Rep 3 $10,000-$25,000, crew 1-4: a job boat, cargo at sea, patrol boats that spot (2
  stars, the coast guard joins) and board you, crates washed overboard by hits, land at the cove with no stars); two
  cargo drops (the smuggler's and the broker's, Rep 2, $6,000-$12,000 and $7,000-$15,000: a job helicopter, hook each
  crate on a roof and set it down on its own roof, a knock drops it). All through the 37.5 bridge.

## 38.3 Drug-lab raid and turf war (co-op R71, R75)
- Files: `src/game/missions/data/gangs.js`, `src/game/missions/turf.js`, `lab-raid.js`.
- Build: clear a gang hideout and take the product ($8,000-$20,000); turf war defends or takes a corner against
  waves, reusing LAST STAND's hold-the-point code (`mg-holdout.js`) ($4,000-$12,000).
- **Built** (A-gangs, `a/online-38-3`, gate `check:gangs`, notes `docs/handoff/gangs.md`): two lab raids from the
  gang boss (the Dry Creek cook house, Rep 2, $8,000-$14,000; the Dockside chem lab, Rep 3, $10,000-$20,000): a room
  high above its lot, gunmen with view cones, crates of product (6 kg, four a player), get 140 m clear with no stars to
  bank. Three turf corners (Eastridge defend, Rep 1, $4,000-$8,000; Midtown take, Rep 1, $5,000-$10,000; Neon Row take,
  Rep 2, $6,000-$12,000): take the ring off a garrison, then hold it through waves with LAST STAND's hold helpers
  (`waveSizeOf`, `steerToHold`, `ringCount`, `holdBar`, now exported from `mg-holdout.js`). All real jobs through the
  37.5 bridge, crew 1-4; guests play for fun.

## 38.4 Rescue, prison break, convoy ambush, hostage rescue, military base raid (co-op R67, R68, R70, R73)
- Files: `src/game/missions/data/rescues.js`, `src/game/missions/rescue.js`, `convoy.js`, `hostage.js`, `base-raid.js`.
- Build: break a contact out of a police convoy or the station ($15,000-$35,000); hostages out of a guarded building
  to a safe zone; the base raid steals a tank (`tank.js`, `army-response.js`) and gets the crew out together.
- Built (A-rescues, `a/online-38-4`, gate `check:rescues`, notes `docs/handoff/rescues.md`): five real jobs through the
  37.5 bridge. The convoy ambush (the gang boss, Rep 3, crew 2-4: a prisoner van between two cruisers on a road loop;
  stop it, break or blow the van's lock, the prisoner into a car and to the safehouse with no stars) and the prison
  break (the bondsman, Rep 3, crew 2-4: the precinct's cells, keys or a cut lock, out, the car, the safehouse), both
  $15,000 + a speed top-up, $15,000-$35,000; two hostage rescues (the bondsman Rep 2, $10,000-$18,000; the broker Rep 3,
  $13,000-$25,000; crew 1-4: free the hostages before the kidnappers' clock, walk or drive them to the safe zone); the
  base raid (the gang boss, Rep 4, crew 2-4: the tank yard's soldiers, a tank, 5 stars and the army's tank, the tank
  and the whole crew to the drop-off; $25,000 + the tank's condition, $25,000-$50,000).

## 38.5 Getaway driver, street races for cash, side jobs
- Files: `src/game/missions/data/jobs.js`, `src/game/missions/side-jobs.js`, small hooks in `src/game/28-race-flow.js`
  (claim it; races are Race HQ's) for buy-in pots.
- Build: getaway driver ($2,000-$6,000); buy-in races, winner takes the pot (players) or a set prize (NPCs);
  taxi, ambulance, firefighter, vigilante ($200-$1,000 a run, reuse `15-services.js`).
- **Built** (A-sidejobs, `a/online-38-5`, gate `check:sidejobs`, notes `docs/handoff/side-jobs.md`): two getaway jobs
  from the fixer ($2,000-$4,500 and $2,500-$6,000, real jobs through the 37.5 bridge); side jobs at four start
  circles, one server prize per run by tier ($250-$1,000); a solo race won against the AI pays $1,500-$4,000; buy-in
  races ($250-$1,250, Shift + up/down in the Race HQ lobby) put the buy-ins in a server pot (`worker/race-pots.js`)
  that the first paid racer takes when every paid racer's report agrees, and is refunded otherwise.

## 38.6 Remaining target houses, daily challenges, random street events (co-op R76)
- Files: `src/game/missions/data/houses-2.js` (to 20-30 houses), `src/game/missions/daily.js`,
  `src/game/missions/street-events.js`, `worker/missions.js` (daily set).
- Build: 3 daily challenges ($2,000-$5,000); random events (a mugging, a crashed armored van, a car being stolen,
  police chases, gang shootouts, rare vehicle deliveries) that crews can opt into together ($200-$3,000).
- **Built** (A-daily, `a/online-38-6`, gate `check:daily`, notes `docs/handoff/daily.md`): 18 more target houses (24 in
  all) from the fixer and the broker, each tier from both, Rep 1-3, on free Sunset Heights plots (`houses-2.js`, built
  and run by 37.3's `robbery.js`); daily challenges (`daily.js`: 15 kinds, three a day per player picked by the server
  from the account and the Arizona day among what the player's reputation opens, one per family; progress only from
  the server's finished missions and prize ledger; paid once, reason `mission`, source `daily:<day>:<id>`, when the game
  asks `/api/mission/daily`; a "Today" box on the job board); six street events (`street-events.js`: mugging $300,
  gang shootout $2,000, crashed armored van $3,000 (crews 1-4), car thief $800, police chase $1,500, rare car delivery
  $2,500 (one player)), every 3-6 minutes of free roam near you, never during a job or an activity, E in the circle to
  step in, friends join by walking in, each player paid once by the server (`ev-<kind>` prizes, one shared group).

## 38.7 Reworked heists with prep and crew payouts (co-op R63)
- Files: `src/game/mg-heist.js` (claim it; coordinate with whoever finished R63), `src/game/missions/data/heists.js`.
- Build: the bank heist and other heists with prep missions and a crew split ($50,000-$150,000), paid through the
  server.
- **Built** (A-heists, `a/online-38-7`, gate `check:heists`, notes `docs/handoff/heists.md`): two heists, each a crew-only
  finale (2-4) and its prep jobs, all real jobs through the 37.5 bridge. The Meridian Vault (the fixer, Rep 3: two
  keycards turned together at the time lock, the drill, 8 bags, $50,000-$114,000) with three preps (steal the getaway
  van, grab the time-lock keycard, case the bank); the Dockside Consignment (the broker, Rep 4: cut a container's lock
  in the yard, 8 crates, $60,000-$150,000) with two preps (steal the box truck, grab the manifest). Preps pay a flat
  $2,000 and count for 2 hours, or until the leader's next finished finale; `worker/missions.js` refuses a finale until
  its leader's preps are done and lists `prep: { done, missing, of, until }` on its status row. Crew split by the
  leader (15% at least each) and +25% per extra player, as every job. The plain Meridian Job (37.5) is unchanged.
