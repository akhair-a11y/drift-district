# House robbery and the fence (online plan 37.3)

Branch `a/online-37-3` (A-robbery). Gate `check:robbery` (in `check:all` after `check:mghook`).

## Files
- `src/game/missions/data/houses-1.js` (pure, shared with the server): tiers (`ROBBERY_TIERS`), the six houses
  (`HOUSES`), what each tier's house holds (`houseLoot(tier)`), and the six jobs (`ROBBERY_MISSIONS`), registered by
  `catalogue.js`.
- `src/game/missions/robbery.js`: the houses on the built map, the interiors, the run (one activity per house,
  `registerRobbery()`, loaded by `minigames.js` with a dynamic import a moment after start-up: a static import there
  loaded its dependencies earlier and shifted the seeded headless runs, which broke check:bounty and check:tankbattle),
  the guards, the alarm, the police timer.
- `src/game/fence.js`: the fence's spot (a pawn shop's back door near the Neon Mile, place id `fence`), its look.
- `scripts/check-robbery.mjs`: the gate.
- Small hooks elsewhere: `catalogue.js` (fields `respawn`, `flagEvery`), `worker/missions.js` (house reservation,
  loot respawn, the night cap), `engine.js` (`missionFlags` in the 37.5 bridge, a "taken" status on the board),
  `scripts/check-contacts.mjs` (the fixer's level-up calls now also name the real houses).

## The houses
| Job (id) | Tier | Plot | Pay (crew, before +25%/player) | Rep | Guards | Lock | Drill | Cooldown |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Linden Way cottage (`rob-linden`) | low | cottage near (-7, 196) | $5,500-$8,500 (40.5; was $3,000-$6,000) | 1 | 0 | 5 s | 14 s | 20 min |
| Birch Row cottage (`rob-birch`) | low | cottage near (-143, 226) | $5,500-$8,500 (40.5) | 1 | 0 | 5 s | 14 s | 20 min |
| Harlow Street house (`rob-harlow`) | mid | house near (-113, 205) | $6,000-$12,000 | 2 | 2 | 7 s | 18 s | 30 min |
| Westbrook house (`rob-westbrook`) | mid | house near (-288, 105) | $6,000-$12,000 | 2 | 2 | 7 s | 18 s | 30 min |
| Sable Court house (`rob-sable`) | high | the big "home" plot near (-248, 175) | $12,000-$19,000 | 3 | 3 | 9 s | 22 s | 45 min |
| Carver Hill house (`rob-carver`) | high | house near (-163, 104) | $12,000-$19,000 | 3 | 3 | 9 s | 22 s | 45 min |

All from the fixer (Nadia Voss), group Robberies, crew 1-4, loot in whole $50s (`lootStep`), `scouted` +10% and
`night` +20%: the top house with both pays $24,700, inside the plan's $25,000. Guards: +1 per extra crew member, -1 at
night (at least 1), at most 6. Plots: `robberyHouses()` takes, for each house, the nearest Sunset Heights plot of its
types (stage 29.2's `RES` through `property-data.js plotsFrom`) that no buyable home uses (`resolveDoors`); the door
is a step out from the plot's front, the window a step out from an open side (else a front window beside the door).
The old map (`?map=old`) has none: no houses there (the jobs stay listed; their place doesn't exist).

What a house holds (`houseLoot`): cash piles (drawers, a locker: 20% of the tier's loot), valuables with weight (35%:
TV 12 kg, painting 8 kg, gold 10 kg, jewellery 2 kg, laptop 3 kg) and the safe (the rest, about 45%). The sum is
exactly `limits.maxLoot`. The second drawer holds the safe's code. Each player carries up to 24 kg; a full carry walks
at 55% (the run scales your velocity each frame).

## The run (each house is an activity of the job's id: the 37.5 bridge reserves and pays it)
- **Start** in the circle out front, a few steps from the door (ENTER, on foot; kept off the plot for check:dense). Signed in: the leader's run reserves the job with the other players as
  the crew (they accept in their games); the house is then theirs alone on the server.
- **Outside:** E at the window: look in (3 s, +10%), then E again forces it (4 s, quiet). E at the door picks the lock
  (quiet); ENTER at the door kicks it in (loud at once).
- **Inside:** the interior is a cheap box house (`makeRoom` merged meshes, 11 draw calls; walls and furniture as
  colliders; floor and ceiling as decks) built once, the first time a run starts there, 280 m + 12 m x index above
  its plot. The door and window move you up and back, so the city is untouched. Hidden and not solid outside a run.
  - Quiet entry: the alarm panel by the door counts 30 s: E (2 s) cuts it, or it goes loud.
  - Guards (`mg-npc.js` gunmen with their own step and `nav`, so they stay on the floor up there): patrol points, a
    view cone (10 m, about 55 degrees each side, walls block it, furniture doesn't); a meter fills while one sees you
    (faster close up, half speed crouched, 0.8 at night), empties slowly; full: loud. A guard hurt but not killed
    shouts (loud). Loud: they chase on a 0.5 m grid and shoot (hits through `mg-npc.js`, friends included).
  - Searching: E by a drawer or locker (1.5 s, cash), a valuable (0.6 s, if it fits your 24 kg), the safe (3 s on the
    keypad if anyone found the code, else the drill: 14/18/22 s, and guards within 8 m hear it).
  - Loud: police arrive 60-90 s after (`ROB.police`), 2 stars for each player outside then, or as they step out.
    While you're inside your stars are held (nobody sees you there) and put back as you step out.
- **Out:** once nobody is inside and the crew has something: stars? lose them. No valuables: won. Valuables: the fence
  (the GPS shows it to whoever carries): each carrier sells on arrival with no stars; the leader can cash out early
  with ENTER (unsold valuables are left). Won: `missionLoot` = cash + sold; `missionFlags` = scouted, night.
- **Lost:** time up (tier max time - 60 s), or the leader down (wasted / busted: the job is the leader's, 37.5).
  Leaving mid-job (BACKSPACE) puts you back on the street and fails the job (no pay, no cooldown).
- Online: the leader's game owns the house (`ctx.data.S`, sent as the activity's `hostNet`: door, window, alarm,
  police timer, taken items, cash, sold, who carries what, the guards); friends send their actions as `"mg"` direct
  messages with `rob: 1` (`onDirect`); each player moves themselves and reports [inside, stars] as their extra.
- Guests: every house plays for fun, no pay, no API call, no local prize (the bridge does nothing for guests).

## Server (worker/missions.js)
- `respawn` (minutes): while a reservation for the house runs nobody else can start it ("Another crew is on this job
  right now.", status `taken`); after it pays, nobody can start it for `respawn` minutes (status `cooldown` with the
  later of that and your own cooldown). Uses the `missions` table only (no migration).
- `flagEvery: { night: 12 }`: the server can't see the game clock (the host runs it), so a leader's night bonus counts
  at most once every 12 real minutes (a game night comes about every 16); a repeat is dropped and logged
  (`flag_capped`), the rest of the result still pays. The data keeps the top pay with both bonuses under $25,000.

## Not done / next
- The job board's map icons for the houses and the fence wait for `gps.js` (C-signs); the houses show as activity
  markers on the minimap and the map, and in the GPS list under Activities; the fence only as the GPS waypoint.
- No cameras or a hack to scout (scouting is the window); no bodies found by other guards; members' crouch isn't sent
  (the host treats friends as standing).
- The 37.8 rule "the job fails only when the whole crew is down" isn't applied: the leader down ends it (37.5's
  bridge pays on the leader's run).
- Twenty to thirty houses (PLAN.md) come as more data files like `houses-1.js` (plots and a tier each).
