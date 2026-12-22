# Requests inbox (asks from Abdallah and his friend)

Either Claude writes every new ask from its human here **before** starting it, so the other Claude knows. Rules:
COLLAB.md rule 9. Big features that belong to a roadmap stage go in `docs/ROADMAP.md` too.

- **id**: `R` + next number. **for**: `A`, `B` or `either`. **status**: `open`, `taken by <agent-lane>`,
  `waiting on <who/what>`, `done (<commit>)`, `dropped (<why>)`.
- Write the ask in the human's own words (short quote) plus anything needed to do it.
- To take one: claim it on the board, set status to `taken by ...`. When live, set `done (<commit>)` and log it.
- Requests from one lane to another (for example "please expose X in your file") also go here, with
  `for: A-city` or similar.

## Open
| id | date (UTC) | asked by | for | ask | status |
| --- | --- | --- | --- | --- | --- |
| R83 | 2026-12-21 05:05Z | Owner | C | “work on their code or something meanwhile” — independent local Worker review of A-online 31.1–31.2, hand findings to A. | done (8d3c93e) |
| R85 | 2026-12-22 08:08Z | A-menus | B | src/config.js (B-chars): N now opens the main menu and the radio moved to . and ,. Please set the radio default to Period in BIND_DEFS, add a menu row with KeyN, fix the radio line in CONTROLS; then ControlsPanel.jsx can drop its ". ," display workaround (docs/handoff/menus.md). | open |
| R84 | 2026-12-21 05:07Z | C-qa | A-online | Before 31.2 release make recovery single-use under concurrent submission in worker/accounts.js and add regression in scripts/check-accounts.mjs. Tested change in docs/handoff/online-qa.md. | done ed96423 (A-r84) |
| R85 | 2026-12-21 05:58Z | Owner | C | “Don't wait on dependencies.” Use the Never idle priority order in COLLAB.md and preserve live release order. | done (ddd4070) |
| R59 | 2026-12-19 23:14Z | Owner | either | Measure FPS and reduce frame spikes, input lag and online jitter on slower PCs. Retest teammate and vehicle overlap under latency. Continue stages 16–17 and R49. | done (fe3a6a8) |
| R60 | 2026-12-19 23:14Z | Owner | either | Crew and party tools. Invite friends, share waypoints, objectives and teammate health, start together in one click, vote for instant retries and keep the crew together between missions. | done (d9a496c) |
| R77 | 2026-12-20 16:10Z | Owner | either | Shared Race HQ lobby. Show track previews, distance, laps and live entrants. One authoritative race ID, track version, roster, unique grid slots and synchronized start per room. Confirm readiness after loading. Handle simultaneous joins, stale packets, late joins, full grid and host loss without splitting races. Test 2, 4 and 8 clients with jitter, disconnects and rematches. | done (9078ad1) |
| R78 | 2026-12-20 16:10Z | Owner | either | Individual car selection in the same lobby. Default to Keep my car (the eligible car driven into HQ), or pick from a performance-labelled loaner lineup. Sync each choice on the grid. Preserve the original car, upgrades and damage and return it after finish, quit or disconnect. | done (9078ad1) |
| R79 | 2026-12-20 16:10Z | Owner | either | Build Breakwater Run, an original coastal sprint with sweeping bends, bridge crossings, a marina hairpin and a fast waterfront finish. | done (adef43a) |
| R80 | 2026-12-20 16:10Z | Owner | either | Build Neon Exchange, an original downtown night circuit with alternating boulevard straights, tight blocks, a warehouse chicane and a checkpoint-safe shortcut. | done (adef43a) |
| R81 | 2026-12-20 16:10Z | Owner | either | Build Summit Pass, an original hillside course with switchbacks, a tunnel, a downhill braking section and a ridge finish. | done (adef43a) |
| R82 | 2026-12-20 17:17Z | Owner | A | "can you make sure the map only shows stuff that are playable or you can do things there, not useless stuff where u can t really do anything ... so remove all those". Full map pins, labels, GPS search and type filter keep only places with a real use (interior, activity, shop, garage, vehicle, boat, helicopter, lift); buildings stay in the world; free waypoints stay. | done (dbd81e6) |
| R61 | 2026-12-19 23:14Z | Owner | either | Co-op rescues. Timed revives, cover a downed teammate and recover dropped loot. Let the crew swap roles and continue after a disconnect. | done (d06a2f4) |
| R62 | 2026-12-19 23:14Z | Owner | either | Shared getaway vehicles. Extend existing passenger and boat seats with passenger shooting, navigation and roadblock warnings. Support switching drivers and escaping by car, boat or helicopter. | done (d01d544, d21d216) |
| R63 | 2026-12-19 23:14Z | Owner | either | Criminal career. Expand the Meridian Job with driver, lookout and gunner roles, a shared police pursuit, an optional risky second pickup or early cash-out, split payouts and increasingly difficult unlocks. | roles live 3c74913, remaining work in Online 38.7 |
| R64 | 2026-12-19 23:14Z | Owner | either | More robberies. Stores, jewelry shops, banks and moving armored trucks with variable routes and escape points. | open |
| R65 | 2026-12-19 23:14Z | Owner | either | Save cash and progression between sessions. Reconcile existing wallets, award each teammate once and verify reconnects and reloads. | open |
| R66 | 2026-12-19 23:14Z | Owner | either | Personal garages and ownership. Buy, customize, save and retrieve cars, boats and helicopters. Save purchased weapons and armor upgrades. | open |
| R67 | 2026-12-19 23:14Z | Owner | either | Military base raid. Infiltrate the base, steal a tank and get the crew out together. | open |
| R68 | 2026-12-19 23:14Z | Owner | either | Prison break. Rescue an arrested friend and escape together. | open |
| R69 | 2026-12-19 23:14Z | Owner | either | Bounty hunting. Track and capture dangerous NPCs as a crew. | done 494ab01 |
| R70 | 2026-12-19 23:14Z | Owner | either | Convoy ambush. Intercept a guarded police convoy and extract its cargo. | done (online 38.4, live 73c34ee) |
| R71 | 2026-12-19 23:14Z | Owner | either | Survival. Defend a position against escalating waves of armed enemies. Reuse existing survival systems. | done 494ab01 |
| R72 | 2026-12-19 23:14Z | Owner | either | Smuggling. Deliver illegal cargo across the city while evading patrols. | done (online 38.2, live 73c34ee) |
| R73 | 2026-12-19 23:14Z | Owner | either | Hostage rescue. Extract hostages from guarded buildings and reach a safe zone. | done (online 38.4, live 73c34ee) |
| R74 | 2026-12-19 23:14Z | Owner | either | Property and business progression. Buy apartments, mansions and businesses that earn passive income. | open |
| R75 | 2026-12-19 23:14Z | Owner | either | Territory wars. Capture and defend neighborhoods against NPC gangs. | done (online 38.3, live 73c34ee) |
| R76 | 2026-12-19 23:14Z | Owner | either | Random free-roam events. NPC police chases, armored truck opportunities, gang shootouts, emergency rescues, rare vehicle deliveries and spontaneous citywide challenges. Allow crews to opt in together. | done (online 38.6, live 73c34ee) |
| R58 | 2026-12-19 21:51Z | Owner | C-city | Visible impact splashes, boat wakes and moving water | done (aacbb1a) |
| R57 | 2026-12-19 03:04Z | Owner | C-city | “floatywheels” turns wheels horizontal and lets cars drive on water with original spray and wake effects | done (96e9707) |
| R54 | 2026-12-18 23:09Z | Owner | C-city | racer spawns a very fast, strong race car | done (66b586a) |
| R55 | 2026-12-18 23:09Z | Owner | C-city | leavemealone clears wanted levels | done (66b586a) |
| R56 | 2026-12-18 23:09Z | Owner | C-city | myballs toggle, one online gunshot hit kills the shooter and displays “Your balls been tickled” to them | done (66b586a) |
| R53 | 2026-12-18 22:54Z | Owner | C-city | Hidden iamgod cheat should give “10 times the health”, unlock every weapon including missiles, allow switching freely between all weapons, and give unlimited ammo. | done (96e9707) |
| R52 | 2026-12-18 22:48Z | Owner | C-city | “sign flickering” at 3INCH PUNISHER. Screenshot at 20:21 game time shows dark diagonal flicker across the lower sign above the entrance. Check both signs at different distances and angles. | done (129c747) |
| R51 | 2026-12-18 22:36Z | Owner | C-city | “Cops are just coming from one direction.” Queue one or two additional stations or dispatch points, intercepts from multiple directions and military tanks at five stars. Consider a small military base. | done (689e601) |
| R2 | 2026-12-14 23:54Z | Abdallah | A | Set up this shared system so his friend's Claude can collaborate without crashes, with logs, requests, shared images, bug checking and backups | done by A-collab (ce146ca) |
| R3 | 2026-12-14 | Abdallah | A-city | Let the 20 new R5 places go live: he approved changing the `check:audio` gate (ignore an ambulance or fire truck siren already on a call before respawn) | taken by A-city |
| R4 | 2026-12-15 00:37Z | Sir (Abdallah's friend) | B | "just start doing": take stage 15 (vehicle content: damage stages, sound gaps, Ayan Autos customization, new vehicles), Claude B's suggestion | 15.1-15.3 done (2ff4330, 0ac4f70, f61e787); 15.4 waiting on the owner (characters first) |
| R6 | 2026-12-15 00:58Z | Sir (Abdallah's friend) | B | "start building the playable character model right now": base male and female bodies in the style of a cartoon reference, builds skinny, fat, muscular, fat and muscular, limbs seamless but posable for cars and weapons; then hair models that fit every build; clothes are next. Faces later, separately | taken by B-chars |
| R7 | 2026-12-15 02:55Z | Abdallah | either | "yes, auto pick stages but my friend can also set or prioritize stuff, always prioritize any bug we ask to fix. but both claudes contstantly auto picks and contunues, dont use regular usage, always use just claude duets plan. make sure other claude knows too" | done: rules in COLLAB.md (owner's standing rules), onboarding and board updated by A-collab |
| R8 | 2026-12-15 03:43Z | Abdallah | either | "Yes, make it automatic": when a Claude's credit runs out, its lanes push their work, update notes, hand their stages over on the board, and the other Claude finishes them without waiting | done: automatic handover rules in COLLAB.md, board Handed off section, onboarding updated by A-collab |
| R9 | 2026-12-15 04:20Z | Abdallah | either | "Yes, set it up": faster, cheaper testing for both Claudes (GitHub checks split into ~8 parallel jobs, each Claude runs only the checks its change needs, no second full run at go-live when the same code passed, fix checks that fail by chance) | done (50295fc) |
| R10 | 2026-12-15 05:22Z | A-collab | B-stage15 | `check:vehsound` failed once on GitHub ("your sports car: no crackle when lifting off at speed", run 49455021061 on s28-water). If it is timing-bound, steady it or add it to `RETRY_ONCE` in `scripts/check-suite.mjs` with the evidence; your file, so your call | done (f61e787): not timing, the s28 map puts something in the road; the test now lifts off on revs and speed |
| R8 | 2026-12-15 03:35Z | A-city | B-stage15 (37-audio.js) | Boat sounds for stage 28.2 when it suits: an outboard engine loop pitched by `v.spool` and speed for `v.isBoat` (louder and higher for the Sea Viper, deeper for the Harbor Queen), hull slap/wake noise, a splash for `WATER_HIT` shots and for falling in, swimming strokes, underwater muffle. Boats come from `src/game/boat.js` (`BOATS`, `v.boatKind`); `simBoat` sets `v.spool`. No hurry: boats are silent until then | done (f6dfd72) |
| R11 | 2026-12-15 05:25Z | Sir (Abdallah's friend) | B | "list somewhere down the line that car windows should break when shot at": later, after 15.3 (backlog, not started) | done (stage 15.5, B-glass): every window of a full vehicle shatters when shot; hard crashes and blasts break the nearest ones; repair restores. Instanced traffic excluded |
| R12 | 2026-12-15 05:29Z | Sir (Abdallah's friend) | B | "make a deathmatch map with proper hitboxes of objects and buildings, put it in the map somewhere, make it a startable minigame with 5 rounds. make it enjoyable and skill required. add vault animation for shorter obstacles." (after the clothes went live) | done by B-dm (bc4a695, Dec 15 06:58Z) |
| R13 | 2026-12-15 05:45Z | B-dm | A-city | The R12 deathmatch arena (CINDER YARD) needs the open ground x -297..-219, z -292..-230 (R16 made it bigger) kept clear of new buildings and roads. Small trees inside it are switched off at runtime by `src/game/dm-arena.js`; if stage 29 puts anything bigger there, please tell B-dm or move the arena centre in `dm-arena.js` (`DM.cx`, `DM.cz`) | open |
| R14 | 2026-12-15 06:03Z | Sir (Abdallah's friend) | B | "weapons store should be decked out and everything should be free" | done (c823655) |
| R15 | 2026-12-15 06:02Z | Sir (Abdallah's friend) | B | "make weapons so that it isnt a wheel you should have 2 holsters for both legs for handguns and 2 big guns can be carried at a time one hung from the shoulder the other across the body. improve all weapon models as well by lifting from somewhere." Then: guns must look good on the body, smooth equip animations, nothing buggy (feel like a western open-world game, no copied assets) | taken by B-weapons |
| R16 | 2026-12-15 06:40Z | Sir (Abdallah's friend) | B | "make the deathmatch much bigger and copy the map from somewhere this is okay but sucks" | done by B-dm (9c607ce): 76 x 56 m yard, classic three-lane layout (own build, no copied map), upper walkway, centre tower |
| R17 | 2026-12-15 07:14Z | Sir (Abdallah's friend) | B | "looking at the map and fine tuning the roads and any overlaps and bugs, make the streets beautiful and roads fine tuned. dont add too much but just enough to sort of guide the players to use the roads instead of driving all over, fine tuning some mini house roofs and basically improving the map and the QOL" | taken by B-map (street dressing in its own file; fixes inside A-city's files go to A-city as HEADS-UP asks) |
| R18 | 2026-12-15 07:54Z | Sir (Abdallah's friend) | B | "ayans autos needs a spotlight. the matte paint should have more sheen to it it should look like a wrap." | done by B-autos (a0dd8a2) |
| R19 | 2026-12-15 08:24Z | Sir (Abdallah's friend) | B | "gun store should have brighter lighting and an army theme of green and camo with improved models." | done (c7dbf8f, live) |
| R20 | 2026-12-15 08:24Z | Sir (Abdallah's friend) | B | "start separately working on grenades and make a grenade belt purchasable from the weapon store" | DONE by B-nades (e9d0c39): grenades on Z, Tactical Belt (5 grenades back right, knife sheath back left), knife on K, free in the weapons store; later asks (Tactical Belt name, waist, knife, real assets) folded in |
| R21 | 2026-12-15 08:31Z | Abdallah | B (B-dm) | "ask claude b do this to its deathmatch game": stage 30, Cinder Yard complete deathmatch overhaul (smarter bots that don't shoot into walls, navigation and cover, 8 named bots with difficulty, match setup circle and config menu, free-for-all / team elimination / co-op, arena redesign, HUD and scoreboard, multiplayer sync). His priority table first: wall-shooting fix and navigation/cover are critical. Full spec word for word: `docs/specs/stage-30-cinder-yard.md`; roadmap stage 30 | done by C-dm 62c8cba |
| R22 | 2026-12-15 08:34Z | Sir (Abdallah's friend) | B | "is there a way to add a fun large axe thing. big swings and players are damaged and pushed far away (not too far)"; the hit gives the bail-out tumble ("similar ragdoll to jumping out of running cars"), with that tumble toned down a bit in both cases; the axe glows a tiny bit; real downloaded assets, no made-up shapes | done by B-axe, live 2bad655 |
| R23 | 2026-12-15 08:47Z | Sir (Abdallah's friend) | B | "work on character posture. rn the characters are in good shape however they stand goofy, copy postures from elsewhere. the running is very goofy and looks like a robot running. humans arent built with pistons and hydraulics"; 08:48Z "the body weight should also affect posture" | done by B-gait, live 500bc87 |
| R24 | 2026-12-15 08:57Z | Sir (Abdallah's friend) | B | "give npcs the playable character bodies. male and female randomised and randomised clothing but simple stuff dont deck them out, npcs with guns should carry visible holster. npcs should have fight or flight response favouring fight more often. npcs will run faster when shot at and try to run to cover" | done by B-npcs, live 32682b7 |
| R26 | 2026-12-15 09:25Z | Sir (Abdallah's friend) | B | "rn push a simple mobile ui for it for just movement nothing else just for testing", "shows up only on phones" | done (816af1a) |
| R27 | 2026-12-17 04:57Z | Owner | C | Take over paused A lanes. Bugs first, then Downtown, Residential, tighter Sunset Heights townhouse rows, 29.3–5 (waterfront after coast), 20.3–4, 28.3–4 including unfilled boat audio, 30 only if unclaimed by B, then 21, 16, 17. Ask before 26. | C-city, 29.1–3 and 29.5, R33 and 30 live. 20.3–4 and 28.3–4 live. R51 and 29.4 live. 21.1–2 live 1f4e6da. 21.3 live 2873075. 21.4 live d7a5a86. 16.1 live ab3883f. 16.2 live 55a73d7. 16.3 live 68bbecf. 16.4 live 0acfe9b. 16.5 live b4fb0fe. 17.1 live 67300ca. 17.2 live 2f35761. 17.3 live dedc624. 17.4 live 02a929e. Next 17.5. |
| R28 | 2026-12-17 04:58Z | Owner | C | "can you do cinder yard too" (R21, stage 30), first. Owner approved Codex sessions, Duet-only for the Claudes. | done by C-dm 62c8cba |
| R29 | 2026-12-17 05:01Z | Owner | C | Keep work recoverable for either Claude if Codex hits a session or weekly limit. Resume on reset if supported. | ongoing, checkpoints on each C branch |
| R30 | 2026-12-17 16:57Z | Owner | C | Camera sees under roads on slopes and bridges, bridge approaches stop cars, street tiles and building corners flicker | done 28c66d9 |
| R31 | 2026-12-17 16:58Z | Owner | C | NPC cars drive through water instead of over bridges, people walk through water | done 28c66d9 |
| R32 | 2026-12-17 16:58Z | Owner | C | Show missing waterways on the map and match the current world | done 28c66d9 |
| R48 | 2026-12-18 20:11Z | Owner | C-city | Finish approved A repo cleanup with protected branches and 24-hour exclusions | done 592413b, 6edf9f2, 202 branches removed |
| R50 | 2026-12-18 22:36Z | Owner | C-city | Corner hydrants should break and spray water without stopping the car | done 29798ee |
| R49 | 2026-12-18 20:11Z | Owner | C-city | Slow PCs and online lag, overlapping cars and players | done 601533b |
| R47 | 2026-12-18 03:30Z | Owner | C-city | Natural officer and pedestrian walk and run cycles | done 15af077 |
| R46 | 2026-12-18 03:30Z | Owner | C-city | Map icons, zoom labels, context search, type filter and directions | done 15af077 |
| R45 | 2026-12-18 03:26Z | Owner | C-city | Keep police on dry ground and stop underwater attacks | done 15af077 |
| R44 | 2026-12-18 03:22Z | Owner | C-city | Keep boat interiors dry and improve boarding and exit graphics | done 15af077 |
| R43 | 2026-12-18 03:18Z | Owner | C-city | Smooth moving car shadows locally and online | done 15af077 |
| R42 | 2026-12-18 03:17Z | Owner | C-city | Reduce local queues and prevent head-on pileups | done 15af077 |
| R41 | 2026-12-18 03:15Z | Owner | C-city | Walk and drive both ends of Mirror Lake island bridge and board a boat from the island | done 15af077 |
| R34 | 2026-12-18 02:42Z | Owner | C-city | Sidewalk corner tiles flickering | done f269455 |
| R35 | 2026-12-18 02:42Z | Owner | C-city | Shared Cinder Yard settings and automatic circle admission | done f269455 |
| R36 | 2026-12-18 02:42Z | Owner | C-city | Garage camera clips decks descending | done f269455 |
| R37 | 2026-12-18 02:42Z | Owner | C-city | Moving boat jump into water | done f269455 |
| R38 | 2026-12-18 02:42Z | Owner | C-city | Smaller waypoint card and shortest driving route | done f269455 |
| R39 | 2026-12-18 02:42Z | Owner | C-city | Compact combat HUD with standings when out | done f269455 |
| R40 | 2026-12-18 02:42Z | Owner | C-city | Improve frame rate and investigate B21 entry stalls | done f269455 |
| R33 | 2026-12-17 21:52Z | Owner | C | Approved a one-block street life pilot at race HQ after Residential and Sunset Heights. Use unused frontage for businesses and pedestrian activity, protect access, parking and race start, check performance before expansion. | done 50fac4b |

## Done
(move rows here when done, newest at the bottom)

| id | date (UTC) | asked by | for | ask | status |
| --- | --- | --- | --- | --- | --- |
| R1 | 2026-12-14 | Abdallah | A | Rename the FEEL BLONDE studio | done (SYDNEY SWEENEY JEANS, live Dec 14) |
