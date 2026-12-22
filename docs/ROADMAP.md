# Drift District roadmap (source of truth)

This file is the one roadmap for everyone working on the game (Claude A, Claude B and the humans). It was copied
from Claude A's project notes on Dec 14 2026 and is kept here from now on: update a stage's line when it changes
state, in the same push as the work (or a docs-only push right after).

- Who is working on what right now: `docs/collab/BOARD.md`. Claims there beat anything written below.
- What changed and when: `docs/collab/LOG.md`. How we work together: `COLLAB.md`.
- `message cmsg_...` ids below point at Abdallah's messages in Claude A's chat. Claude B can't open them; the full
  text of the specs for the stages nobody has started yet is in `docs/specs/`. If you need another one, ask a human
  to paste it, or ask Claude A to copy it into `docs/specs/`.
- `refs/...` below now lives at `docs/refs/...`. "Thread" names (city thread, QA thread...) are Claude A's lanes.

## Order from here (Dec 14 2026, Abdallah's picks)
1. In progress (Claude A): stage 28 water expansion (28.1 connected water world on `s28-water`). Stage 27 city redevelopment is finished and live (main 0afc56f, Dec 15).
   QA glitch hunt runs alongside.
2. Stage 29 city density makeover (his new spec Dec 15, "prioritize this stage quite highly"): runs NOW in parallel
   with stage 28 as a second A-city worker (branches `s29-*`), parts in his district order; 29.4 (waterfront) waits
   for stage 28's coastal work.
3. Then, in this order: 15, 20, 21, 16, 17, and 26 (final pass) last. Parts that touch different systems may run in
   parallel (his standing ask), so Claude B can take one of these now if a human picks it and it doesn't collide
   with a claimed lane on the board.

Status: [ ] to do, [~] in progress, [x] live

---

# Original list (Abdallah, Dec 12 2026), with every addition since

Work on one stage at a time, in this order. Each stage gets built, tested (screenshots where possible), pushed to main, its deploy confirmed, and noted in the changelog before the next stage starts. Max effort on every stage.
Full wording of each request: Abdallah's message cmsg_01CqXgG77dcF2qxEtxnZq2GR8oid2wgg16kJ1S2cc6FX5f. The wrestling spec is in that message too.

Status: [ ] to do, [~] in progress, [x] live

1. [x] Jumping out of a moving car: realistic physics (roll along the ground, tumble). Enter a car from either side; once inside, the character shifts across to the driver's seat.
2. [x] Skydiving and diving: a real dive mechanic when flying or falling from the sky. Diving makes you fall faster, with proper physics and body poses.
3. [x] Helicopter graphics: much closer to a real helicopter.
4. [x] Cops keep more distance from the player so he can shoot properly.
5. [x] Car graphics: far more detailed, very close to real cars. Keep the no-clipping fit check passing. Live Dec 13 (commit 81d8df9): sculpted bodies, lamps, grille, mirrors, seams, dashboard; traffic draws only cars in use; check:cars gate; branch checks workflow. Truck, bus, ambulance, fire truck and bikes not yet reworked (doc section 6).
6. [x] Players and customization: much more detailed, human-like characters. Add gender (male or female). Many more clothing options, such as t-shirts and jackets over t-shirts, like current games offer. Better and more refined hairstyles and every other option. Test every option and combination so nothing clips or covers the face (right now the beanie hides the eyes). Add an automated check for this. Live Dec 13 (commit c412500, on top of eeb9966), with his character doc folded in: rounded human players (head, face, ears, neck, hands, shaped torso and limbs), male and female builds, 7 tops (tee, polo, button shirt, long sleeve, tank, hoodie, jacket over tee), jeans, joggers, shorts, sneakers or boots, more hair and hats; collars, buttons, pockets; back prints and university shirts sewn onto the cloth; matte skin and fabric; bending knees, idle breathing, 0.2 s pose blends; check:look gate (every hair, hat, top, bottom and gender combination: face never covered, nothing pokes through). NPCs stay simple. Skipped: finger, facial and skeletal animation, new weapon grip poses.
7. [x] Soundtrack: a detailed soundtrack plus an audio settings menu (music, effects and other volumes) like a real game. Live Dec 13 (commit 61a7790): generated sound effects for engines, tyres, crashes, guns, explosions, sirens, rotors, footsteps, punches, weather and menus; six original radio stations plus chase music (N changes station); Settings → Audio with six volumes, music mode, stations; check:audio gate. Also covers doc section 5 (sound system).
8. [x] Map waypoints: mark a spot on the map and the minimap guides you there with a route, like open-world games. Live Dec 13 (commit 5df7fb9): click the map to set, click the pin or right-click to remove; purple road route on minimap and map, distance under the minimap, light column at the spot; per player, never sent online; check:waypoint gate.
9. [x] Wrestling minigame: a new arena building with a 1v1 wrestling minigame, built per the spec in his message and in its priority order (sub-stages 9.1 to 9.8, each tested). Keep it original: no WWE names, logos or likenesses, and the ring apron carries Drift District or FEEL BLONDE style branding. Minor changes to the spec are fine where needed to fit the game. Part 1 live Dec 13 (commit 6cef433): DD Arena on block 4,6, C climbs in and out of the ring. Parts 2 (matches) and 3 (online, extras) next. Part 2 (NPC matches) live Dec 13 (commit 103bf2e). Part 3 (friends online, rope bounce, turnbuckle dive) live Dec 13 (commit 7f47c4c, deployed with 9fdd0a0). Stage 9 done.

Rules for every stage: keep the game original with no Claude or Anthropic branding. Don't break driving, shooting, police, customization, multiplayer or the iamgod cheat. Stay performance-friendly, since 3 to 4 friends play in the browser.

## Added Dec 12, 11:54 PM (message cmsg_01CqXgG77dcF2qxEtxnZq2GRKaXs259uY1xpXdnJ6pQKF7). Do these after stage 9.

10. [x] Police fixes: (a) when you commit crimes, police helicopters chase you too, and you can shoot them down; (b) bug: sometimes ground cops never show up, and the game says "evaded" and clears the stars while he hasn't moved. Cops should actually arrive and follow for a while before you can evade. Add another police station if that helps coverage. Respect the iamgod rule: with the cheat on, stars never clear. Live Dec 13 (commit eeb9966, on top of 61a7790): the out-of-sight clock now waits until police have found you and they stay on you 10 s + 3 s per star; Sunset Precinct second station (west); police helicopters from 3 stars (2 at 5 stars) with a door gunner from 4, can be shot down (about 20 rifle hits or one rocket), replacement after 30 s; officers move for a clear shot; check:chase gate. Police helicopters are not synced online.
11. [x] City visual overhaul, the first task of his "Practical Game Improvement Update" doc (in that message): 8 to 12 reusable procedural building designs, better exteriors, distinct districts (Downtown, Midtown, Sunset Heights, Parkside, The Docks), parks and landmarks, street decorations, collision and performance testing. Follow that doc's constraints: no engine rewrite, same map size and NPC counts, no big dependencies, performance close to now, test on a branch and keep a recoverable version before deploying. Then STOP and report. Don't start the doc's other sections (sound, vehicles, characters, money and jobs) on your own. Record them in the changelog or ARCHITECTURE.md as future tasks, noting where stages 5 to 7 already covered them. (live Dec 13: a6adafe buildings, 809f11c landmarks, ac84581 street details)

From stage 5 on, follow his usage note: don't burn effort repeatedly on an optional feature that's hard to do. Simplify it or skip it and say why.

## Added Dec 13, 12:20 AM (message cmsg_01CqXgG77dcF2qxEtxnZq2GRCPmevzpnSiSJm5v8RxJF3o)

12. [x] Vehicle visual pass 2, the last item. Done Dec 13: part 1 9fdd0a0 (glass, lights, bodies), parts 2-4 07e3109, ae753a2, 72cbbeb (rims, car shapes, trucks/buses/emergency), part 5 6b376ed (motorbikes). Helicopters kept from stage 3. A window fix (painted-over windscreen) follows as its own commit. Follow his "Vehicle Visual Improvements" doc in that message, and fold in the vehicle section of the stage 11 doc (the boxy bus, truck, ambulance, fire truck and motorcycles), so stage 11's "stop" doesn't apply to this. Build on stage 5's shared components. Cover every class: sports cars and the Ayan GT, sedans and taxis, SUVs, vans, buses and trucks, motorcycles, police and emergency vehicles, and helicopters. That means tinted glass instead of black windows, integrated lights, recessed rims with brake discs and calipers, interiors (seats, wheel, dash, console, door panels), and materials (glossy paint, matte rubber, metal, matte plastic). It's mostly cosmetic: don't change physics, networking or damage. Keep the clearance and fit checks passing, and keep performance close to now. Quality reference images: refs/vehicle-quality-1.png and refs/vehicle-quality-2.png. Use them only to aim for that level of polish; the designs stay original, with no real or game brand logos, names or copied car designs. If a detail costs too much effort or performance, simplify it or skip it.

## Added Dec 13, 12:24 AM: folded into stage 6 (message cmsg_01CqXgG77dcF2qxEtxnZq2GRFnmZLfKkHeACyuad3ogJNT)
Stage 6 now also follows his "Player Character Visual Improvements" doc: natural, non-blocky body shapes, a real head and face, better hair and facial hair, clothing that looks like garments (t-shirts, hoodies, jackets, polos, formal shirts, jeans, joggers, shorts, sneakers), matte skin and fabric materials, better procedural animations and weapon grips, and seat fit in every vehicle. Only real players (local and online) get the full upgrade; NPCs keep their simpler models. Keep every existing Style Studio option (FEEL BLONDE), the university shirts and the 360 preview. Gender (male or female) and more clothing variety from stage 6 still stand, but no slider-heavy character creator. Quality refs: refs/character-quality-1.png and refs/character-quality-2.png (polish level only, original designs).

## Added Dec 13, 11:18 AM (message cmsg_01CqXgG77dcF2qxEtxnZq2GRGDG3qPLuFYqCp2DQxFuqXC): "Gameplay, Physics and Vehicle Improvements"
His words: split into stages and parts, take time, perfection matters. Follow that doc's phase order, one phase at a time, each verified and live before the next. Its performance, testing and "preserve" rules apply to all three (recoverable version first, FPS within ~10%, no traffic/pedestrian increase, no multiplayer rewrite, don't claim tests not run).

13. [x] Phase 1, driving and responsiveness. Live Dec 14 (merged c16bffd, deployed with ca37a68). Parts: 13.1 driving physics (acceleration/braking, steering, traction and drifting, per-class differences; keep race handling and drift scoring); 13.2 camera (smoothing, wall collision, transitions, speed FOV, reversing); 13.3 vehicle animations (suspension, body lean, brake dive, landing, door animation, bike rider lean; visual only); 13.4 first-person driving (eye level, dashboard, rotating wheel, gauges, look around, no clipping).
14. [x] Phase 2, player and combat polish. Parts: 14.1 movement; 14.2 melee combat; 14.3 shooting feel; 14.4 falling and impact reactions. Wrestling and stage 6 characters already exist; build on them. 14.1 to 14.4 live Dec 13 (6dcc29d). Added Dec 13: 14.5 climbing and vaulting; 14.6 one- and two-handed weapons, parachute bag, shooting one-handed under the canopy; 14.7 sniper scope fix (P1); 14.8 shooting while jumping and falling, heavier weapons slow you (P1). 14.5 to 14.8 merged to main Dec 14 (5601b46); not deployed yet because main's deploy stops on check:cockpit (near plane), broken by the helicopter ground-flicker fix (aa38f2f/28e5c1b, city thread), not by stage 14. Phase 2 (14) is done once that deploy goes out.
15. [~] Phase 3, vehicle content and immersion (Claude B, lane B-stage15; 15.1 damage stages on branch b/stage15-damage, 15.2 sound gaps on b/stage15-sound, 15.3 Ayan Autos customization on b/stage15-style, Dec 15). Parts: 15.1 damage and destruction stages; 15.2 engine and vehicle sounds (stage 7 plus the Dec 13 smoother engine already cover much; fill gaps: startup, skids, horns, collisions, cleanup on exit/respawn); 15.3 Ayan Autos customization (finishes, rim colors, tint, spoilers, neon, bounded upgrades consistent with race rules); 15.4 four new vehicles (muscle car, luxury sedan, pickup, off-road SUV; muscle car and pickup first; Dec 21: done, muscle car and pickup by B, luxury sedan and off-road SUV by C-fleet finished by A-fleet, `check:newcars`, `check:fleet`); 15.5 breakable car windows (R11, lane B-glass, Dec 15: done, `check:glassbreak`).

## Added Dec 13, 11:28 AM (message cmsg_01CqXgG77dcF2qxEtxnZq2GRTXwcWH6cyAjtTFUwNw2yrm): "World, Entertainment, Performance and Stability Update"
Do after stages 13 to 15, in this doc's phase order, one phase per stage, each verified, live and reported before the next. Its limits apply throughout (same city size and NPC/traffic counts, 3-4 players, measure FPS before/after, investigate >10% regressions, recoverable version first, don't claim tests not run, simplify or postpone costly optional features). Reference images in refs/ (ref-car-sumo, ref-rooftop-terrace, ref-parking-garage, ref-shooting-range, ref-drag-start) show the look he wants; polish level only, original designs, no real or GTA brand names/logos (the drag gantry's sponsor logos are not to be copied).
Already exists, extend rather than duplicate: stage 8 waypoints with road routes (item 13 GPS: add named-location picks only if missing), stage 7 sound + 6 radio stations + audio settings (items 10-11: fill gaps, map his 3 station names onto existing ones only if he wants), stage 11 parking garages as buildings (item 1: make one drivable), stage 10 police (item 5), Dec 13 engine sound.

16. [x] Phase 1, performance foundation: 16.1 [x] diagnostics overlay (ab3883f) (item 26); 16.2 [x] rendering optimization (55a73d7) (18); 16.3 [x] memory (68bbecf) (23); 16.4 [x] input responsiveness (0acfe9b) (24); 16.5 [x] reproducible physics fixes (b4fb0fe) (22).
17. [x] Phase 2, graphics and responsiveness: 17.1 [x] distance detail (67300ca) (19); 17.2 [x] adaptive graphics (2f35761) (20); 17.3 [x] multiplayer smoothing (dedc624) (21); 17.4 [x] visual effects (02a929e) (8); 17.5 [x] cinematic presentation (fe3a6a8) (9).
18. [x] Phase 3, audio and interface: 18.1 sound gaps (10); 18.2 radio (11); 18.3 HUD redesign (12); 18.4 GPS (13).
19. [x] Phase 4, environment: 19.1 drivable parking garage (1); 19.2 accessible rooftops (2); 19.3 interactive street objects (7).
20. [x] Phase 5, living world (A-qa and C-city, 20.1 live Dec 15 4dfcfe7, 20.2 live Dec 15 a749625, 20.3 live 1f0e5cc, 20.4 live 1b83245): 20.1 pedestrian AI (3); 20.2 traffic AI (4); 20.3 police pursuits (5); 20.4 emergency responses (6).

    - [ ] Later pursuit follow-up R51, queued only. Add one or two more police stations or dispatch points to cover cross-map escapes. Send units via different reachable routes ahead and behind, with a fair escape once sight is genuinely lost. At five stars deploy military units with tanks, potentially from a small base. Check dry-road access, online consistency and frame times with capped units. Wait for owner resume.
21. [x] Phase 6, activities: shared activity manager, then 21.1 [x] car sumo (14); 21.2 [x] drag racing (15); 21.3 [x] casino, fictional chips only, no real money (16); 21.4 [x] shooting range (17).

## Dec 13, 12:18 PM: run in parallel (his standing ask, message cmsg_01CqXgG77dcF2qxEtxnZq2GR6VcnXB2n42G5G8zwwYU7wa)
"Can you work across multiple things at the same time without breaking stuff, if so go ahead and do it, always do that." Stages that touch different systems now run at once; parts inside a stage stay in order.
Lanes now: 13 driving (stage 12 thread, after motorcycles + window fix), 14 player/combat (new thread), 18 audio/HUD/GPS (stage 7 sound thread), 19 environment (stage 11 city thread), plus batch 2 (original thread), interiors, iamgod fix.
Waits because it touches what others are changing: 15 after 13; 20 after 13 and 14; 21 after 14 and 19; 16 and 17 (performance/graphics across everything) after the others settle, with 16.1 diagnostics overlay allowed early as additive.
No-breakage rules for every thread:
1. Own branch per part. Before merging: fetch, rebase on the latest main, run npm run check:all, and run the FPS measure for your area.
2. Merge one at a time: check `gh run list` and don't merge while another deploy or checks run on main is in progress; if main moved since your check:all, rebase and re-run.
3. Stay in your lane's files. If you must touch a shared core file (main loop, net sync, vehicle or player core), keep the change small, say so in your docs/handoff/stage-N.md, and re-run the other lanes' checks.
4. Never delete or loosen another lane's check:* gate. A real failure in someone else's gate after your change means your change gets fixed or reverted, not the gate.
5. Keep handoff notes current per part (HANDOFF.md index + docs/handoff/stage-N.md).

## Added Dec 13, 12:31 PM (message cmsg_01CqXgG77dcF2qxEtxnZq2GRRWKCwjuFUEhKpcNz9yBttA): "Multiplayer Minigames Expansion"
His words: do these before some of the other updates, but finish what's already in progress first. Split into stages and parts. Build a new world area where a game needs one (like Race HQ's raceway), otherwise build on the current city. The last stage checks performance, graphics and online-play glitches until it's smooth with no glitches.
New order once current lanes finish (12 remaining parts, 13, 14, 18, 19, batch 2, interiors, iamgod): 22 -> 23 -> 24 -> 25, then 15, 20, 21, 16, 17, then 26 last. The doc's batches stay in order: finish, test, and make each batch live before the next. Parts inside a batch may run in parallel after its first part, following the no-breakage rules above.
Doc limits: personal game for 3-4 players; no matchmaking, invites, public lobbies, spectators or global rankings; reuse existing vehicles, weapons, NPCs, animations, places, physics and netcode; limited NPC counts; clean up everything after an activity; compact network messages; no big dependencies or engine rewrite; keep graphics settings; simplify or postpone anything that needs a major rewrite; tell automated tests apart from human play.
Stage 21 (sumo, drag, casino, range) must use the 22.1 activity manager, not a second one.

22. [x] Batch 1, simple activities: 22.1 shared activity manager (map marker, start prompt, solo/NPC, join by entering area, synced countdown, instructions, timer/score, win/lose, results, restart/leave, disable interfering features, save/restore health/weapons/vehicle, disconnect/cancel safe, one shared activity at a time); 22.2 Manhunt (fugitive head start, periodic approximate location, 5 min, rotate roles); 22.3 Helicopter racing (aerial rings through the skyline, 2-3 routes, solo time trial with best times, weapons off, reuse race framework, flight physics untouched); 22.4 Obstacle course at the Stunt Park (platforms, gaps, ramps, rotating barriers, moving platforms with reliable collisions, checkpoints, time trial).
23. [x] Batch 2, survival and combat: 23.1 shared wave/NPC combat system + Zombie survival in the freight yard or another industrial area (walker/runner/brute zombies made from existing peds, 5 waves + optional endless, 10-15 active max, pickups, police off); 23.2 Protect the VIP (reuses the wave system, VIP health bar, 3-5 waves, optional escort); 23.3 mini Battle Royale (shrinking circle on map and minimap, pickups, no respawn, cheats and wanted off, 5-8 min, optional few AI).
24. [x] Batch 3, police and missions: 24.1 Police vs Robbers (1v1, 1v2-3, 2v2, role menu, objectives, capture, escape); 24.2 bank building with small interior (reception, tellers, security desk, vault door and room, getaway parking); 24.3 co-op bank heist (arrive, timed vault, loot bags, alarm and NPC police, escape, deliver to a safe spot, fictional money).
25. [x] Batch 4, vehicle combat (changed Dec 13 12:35 PM, message cmsg_01CqXgG77dcF2qxEtxnZq2GRS4knaKWEJyohfc8z5sasvV: "add tanks in the map, with really good graphics and details, maybe have the tank game in the real world main map"): 25.1 highly detailed procedural tank at the stage 12 vehicle quality level or better (tracks with wheels and scrolling treads, turret, cannon, sloped armor, hatches, details, fictional paint, no real-army markings); 25.2 tanks as ordinary enterable vehicles parked in the main city (a few spots, e.g. the freight yard), with driving, turret aiming and a cannon with cooldown using existing projectiles and explosions; balance them so free-roam isn't broken (e.g. police response, limited count, respawn); 25.3 tank battle played in the main city, with a play zone around the freight/industrial area and barriers, containers and ramps added there, instead of a separate arena; 2-4 players plus solo practice vs an NPC tank.
26. [ ] Final perfection pass (MOVED: runs after stage 41 of the online plan, see the end of this file; runs last, after everything; ASK FIRST, Abdallah Dec 15: don't start it until Abdallah or his friend says yes; when it's the only stage left, each Claude asks its own human and waits): whole-game performance and glitch hunt, graphics check, online multiplayer with real clients and injected lag for every mode and minigame (start, join, countdown, roles, scoring, win/lose, disconnect, cancel, cleanup, return to the city), no console errors. Fix everything found. Goal: smooth, with no glitches.

## PRIORITY EDITS (do before stages 22+; added Dec 13 2:28 PM, message cmsg_01CqXgG77dcF2qxEtxnZq2GRPVGzrG6S3MJGf9Hk6qJEWV)
Repo is now PUBLIC (Dec 13 2:28 PM), so Actions minutes are free.
Also priority, from earlier today: engine bass + vehicle volume default 30% + softer footsteps (sound thread); climbing 14.5 and one/two-hand weapons + parachute bag + one-hand shooting under canopy 14.6 (stage 14 thread); helicopter-height ground flicker (city thread).
P1 [stage 14 thread] (DONE in 5601b46 except melee: scope fix, shoot while jumping and falling, heavier weapons slow you) sniper scope inverts X/Y look, fix it; shoot while jumping and falling; heavier weapons slow movement a tiny bit; [melee moved to the original thread, live in 0f1eb0f] melee much more exaggerated, GTA-style feel with full physics (big swings, knockback, stagger, ragdoll-like reactions).
P2 [interiors thread] on-foot body tilt/lean with movement physics; C = crouch, Shift+C = prone (movement, aiming, camera, collisions, online sync).
P3 [stage 10 police thread] iamgod unlocks all weapons; any explosion triggers other explodables (cars, barrels, etc.) within a fixed radius, chain-reaction style, capped for performance.
P4 [stage 12/13 vehicle thread, after stage 13 and after 14.6's one/two-hand split] drive-by: passengers can use two-handed weapons, driver only one-handed; the shooter leans out of the window, aims and shoots, GTA-style; works online. LIVE Dec 14 (bef11b1): driver gets one-handed guns only, leans out with spring physics, camera pans at the screen edge; passengers lean out with any gun; friends see it.

## PRIORITY EDITS batch 2 (Dec 13, 5:03 PM, message cmsg_01CqXgG77dcF2qxEtxnZq2GRXAGrn47dyyPMZcEJKt4vDD) — do before minigames, ahead of other queued work
- P5 vehicles (stage 12 thread, before/with drive-bys): tap E = take the car (pull out any driver); hold E = enter as passenger; works online with other players. Seat capacity: some cars 2, some 4, helis 3. Passengers can turn and aim/shoot in all directions (now fixed straight). LIVE Dec 14 (bef11b1), with the key moved to F on his ask (tap F drives / takes a friend's car, hold F rides along; E = use shops/lifts/wrestlers; kick moved to X). Bike crash physics and cars ploughing through bikes (no bounce) also live.
- P6 shared-world wanted (police thread): when several players are wanted, cop targeting is weird/split. Redesign so it's fair, clear and not glitchy (e.g. each cop picks the nearest/highest-wanted player with stable assignment, no flip-flopping, synced online).
- P7 ammo economy (interiors thread): more ammo by default; some killed cops (not all) drop ammo pickups; new gun shop "3inch Punisher" selling guns and ammo for in-game cash, with an interior.
- Rename FEEL BLONDE -> on hold: he asked for a real celebrity's name; asked him for an original name.
- P8 open rooms list (stage 18 / sound-HUD thread, added Dec 14 3:49 AM): Online menu lists public rooms (host, players/8, JOIN, FULL) so friends join with a click instead of a code. Rooms are public by default; the host can switch to private (code only) at creation or in the room. One lobby object on the server, updated on join/leave/switch, read only while the Online menu is open. Gate: check:lobby.

## Stage 27 — Complete city map redevelopment (replaces the old 4-phase makeover; Dec 14, 11:12 AM, message cmsg_01CqXgG77dcF2qxEtxnZq2GRMKJ1p9NtPGUTD66rnAmjwk, 20-section spec)
Owner: city thread (cmsg_01CqXgG77dcF2qxEtxnZq2GRKYDiPShEwmF156NbsJnXc3). Old 27.1-27.4 are live and folded into the new layout.
"Take time and do them over multiple stages and parts and keep deploying if needed ... it needs to be perfected."
Master layout: src/game/world-plan.js (data) + world-layout.js (generator); preview redev/master-layout-v1.png; details docs/handoff/city.md.
Phases, each tested and deployed, restore point before the switch:
R0 design: audit, inventory, master layout, top-down preview (done Dec 14; shown to the owner before any world move).
R1 groundwork with no visible change: central site registry, per-road widths, buildings/colliders at any angle, one ground height, traffic/people on road heights and sidewalks, parked cars on curbs.
R2 new world behind a test switch (?map=new): coast, terrain, roads, roundabouts, tunnel, Downtown, sites, lots, trees.
R3 systems on the new world: traffic, police, people, GPS, minimap/full map, spawns, heliports, interiors, minigames, coast barrier; checks to new coordinates.
R4 switch the default to the new map (the big world move).
R5 district detail; R6 polish and performance.
Status (Dec 15, 01:45Z): FINISHED and live (main 0afc56f): R0-R6 all live, the new map is the default, ?map=old keeps the old one. Earlier status (Dec 14, 4:15 PM Phoenix): R0-R3 live (new map behind ?map=new, all 79 check:all gates green on it). R4 switch on branch r4-switch, checks green, going live as soon as main is idle; ?map=old stays as the restore point. R5 part 1 on branch r5-places (on top of R4): 20 new places built (stadium, amphitheater, Hotel Coraline with roof helipad + helicopter + jump ledge, Palmera Pier, beach courts, beach lots, marina, Lantern Point lighthouse, skatepark, observatory, old warehouse, container yard, fuel tanks, freight terminal, dirt track, stunt ramp, Route 9 diner, Dry Creek lookout, Creek Farm), sites moved clear of roads, z-fighting free (check:city), look sheet with scripts/place-shot.mjs. R6 started: map build ~35% faster with the same world. Left: casino site (stage 21 lane) and tank yard (stage 25 lane) still grey pads; R6 full-map style pass and collider count.
Limits: modest size growth, same traffic/people counts, same map for every player, no big libraries, <= 25-35% of the city a regular grid.

## PRIORITY EDITS batch 3 (Dec 13, 9:19 PM, message cmsg_01CqXgG77dcF2qxEtxnZq2GR8ufVfKFHihjPjpW9VGWu8b)
- P8 wall clipping: player and vehicles sometimes pass through walls. QA thread finds every case (fast cars, bikes, ragdoll, crouch/prone, interiors, ramps) and fixes it (continuous collision / substeps / depenetration), with checks so it can't come back.
- P9 smooth start: first few seconds after starting are slow and glitchy. Interiors thread: warm up shaders/models/sounds behind the loading screen, spread heavy setup over frames, so the first second of play runs as smooth as the rest. Check: frame times in the first 10 s match steady play.
- Noted: NPC running/stopping randomly and smarter NPC cars, cops and people = stage 20 (living world AI), still queued in its order.
- Parked block cars -> real drivable cars (Blender car thread, Dec 13 9:16 PM).
- Public room list + private toggle (sound/HUD thread, Dec 13 8:49 PM).

## Stage 28 — Water, swimming, boating and coastal expansion (Dec 14, 4:48 PM, message cmsg_01CqXgG77dcF2qxEtxnZq2GR6ax6VWkgpVwvwe76KHufQs, full 25-section spec in that message)
Major stage, built on the new stage 27 map. ORDER (his pick Dec 14 4:51 PM): right after stage 27 finishes, before 15, 20, 21, 16, 17, 26. Refs: refs/water/ (his plan sketch water-plan-sketch.svg with 7 numbered spots: 1 central lake marina, 2 navigable channel + bridges, 3 western boat dock, 4 existing beachfront pier, 5 eastern coastal marina, 6 Coast Guard station, 7 ocean exploration route; plus 3 reference image sheets, feel only, map and names stay original).
Phases (finish and verify each, report after each):
28.1 [ ] Connected water world: lake-to-ocean curved channel, 1-2 drivable bridges with boat clearance, navigable coastline (open the mountain/rock edge, outer ocean boundary), underwater terrain/depths, shared water system (lake, channel, ocean, pools), swimming/diving/oxygen, better water graphics with low-quality setting.
28.2 [ ] Boats and exploration: 4 Blender GLB boats (motorboat, speedboat, cabin cruiser, Coast Guard patrol), arcade boat physics (grounds in shallows), spawning/docking, marinas/docks/pier upgrade/Coast Guard station/extra coastal spots, cameras, sounds, wakes, map/GPS icons.
28.3 [x] Multiplayer boating and combat: seats, walking on decks (boat-relative), climbing aboard from water, one-handed shooting while driving, all weapons standing on deck, sync.
28.4 [x] Coast Guard and polish: patrol boats in the existing wanted system, land-to-water pursuit handoff, boat damage/sinking, full acceptance list from the spec, perf before/after.
Simplify optional parts that cost too much credit (his words).

## Stage 29 — City density, road purpose and environmental makeover (Dec 15, 03:39Z, message cmsg_01CqXgG77dcF2qxEtxnZq2GR7YyqCUraMvyLJJw5xZyFRo, full 18-section spec in `docs/specs/stage-29-city-density.md`)
His words: "I'd prioritize this stage quite highly." ORDER: right after stage 28 (and alongside it, where files
don't collide), ahead of 20, 21, 16, 17, 26. Owner: A-city (second worker, branches `s29-*`). Refs:
`refs/density/` (third-party feel references and his "road purpose" diagram; map, buildings and businesses stay
original, no real brands). Keep the stage 27 road layout and every functional location; reuse building templates,
instancing, simple colliders; no invisible walls; FPS before/after; before-and-after aerial and street-level shots;
minimap updated; identical scenery online; recoverable version and regression checks. Report after each part.
29.1 [x] Downtown and commercial streets (dense blocks on both sides, alleys, garages, plazas, fictional businesses).
29.2 [x] Residential neighborhoods and luxury hills (plots, driveways, fences, hedges, gardens, pools, retaining walls).
29.3 [x] Entertainment and industrial areas (activity surroundings, warehouses, yards, containers, passages).
29.4 [x] Waterfront and natural areas (after stage 28's coast work: boats, swimmers and bridges keep clearance).
29.5 [x] Roadside details, roundabouts and intersections, shortcuts and discoveries, final optimization.

## Stage 30 — Cinder Yard complete deathmatch overhaul (Dec 15, 08:31Z, message cmsg_01CqXgG77dcF2qxEtxnZq2GR4NTtJJWXmeZCmMnPtWQFXs, full 19-section spec in `docs/specs/stage-30-cinder-yard.md`)
Abdallah's ask for Claude B. C-dm took over from B-dm (R28). Request R21. Build on the
existing arena and combat; don't rewrite. His priority: wall-shooting fix and smart navigation/cover first
(critical), then custom teams/bot config and fair difficulty (very high), then layout and routes, bot teamwork and
flanking (high), then scoreboard, character looks, environment details (medium). "I'd rather have eight genuinely
intelligent bots in a moderately detailed arena than eight stupid bots in a beautiful arena." 16 combatants (8
humans + 8 bots) passed host simulation tests and shipped in 62c8cba. The AI should be reusable by Battle Royale, Protect
the VIP, Bank Heist. Arena stays original (his reference images, feel only: `docs/refs/deathmatch/`, linked from the spec). Report after each phase; verify each phase before the next.
30.1 [x] Phase 1: bots stop shooting into walls (muzzle-to-target check), navigation, cover and aiming; eight configurable bots and difficulty.
30.2 [x] Phase 2: match configuration menu, participation circle, manual/automatic teams, free-for-all / team elimination / co-op modes, multiplayer sync.
30.3 [x] Phase 3: arena redesign, graphics and atmosphere, equipment placement, combat animations and effects, scoreboard and spectators.
30.4 [x] Phase 4: performance (test before enabling 16 combatants), regression, multiplayer and AI testing.

## Shared co-op PvE queue

Owner request, “We want to do more together against the game.” Codex, Claude A and Claude B can claim individual requests through the board. Work in order when dependencies allow. Use existing modes and vehicle systems. Stage 26 remains last and requires owner approval.

Test each multiplayer item with two clients under latency, then check a larger crew where supported. Verify shared objectives, retries, disconnects and consistent rewards. Record the release commit in REQUESTS and update this checklist.

- [x] R59 Measure FPS and reduce frame spikes, input lag and online jitter on slower PCs. Retest teammate and vehicle overlap under latency. Continue stages 16–17 and R49.
- [x] R60 Crew and party tools. Group starts and retries (d9a496c). Crew HUD live (076c2a8). Optional shared GPS live (52b55b4). Invitations, party membership and health live (91a93f0). Invite friends, share waypoints, objectives and teammate health, start together in one click, vote for instant retries and keep the crew together between missions.
- [x] R77 (9078ad1) Shared Race HQ lobby. Show track previews, distance, laps and live entrants. One authoritative race ID, track version, roster, unique grid slots and synchronized start per room. Confirm readiness after loading. Handle simultaneous joins, stale packets, late joins, full grid and host loss without splitting races. Test 2, 4 and 8 clients with jitter, disconnects and rematches.
- [x] R78 (9078ad1) Individual car selection in the same lobby. Default to Keep my car (the eligible car driven into HQ), or pick from a performance-labelled loaner lineup. Sync each choice on the grid. Preserve the original car, upgrades and damage and return it after finish, quit or disconnect.
- [x] R79 (adef43a) Build Breakwater Run, an original coastal sprint with sweeping bends, bridge crossings, a marina hairpin and a fast waterfront finish.
- [x] R80 (adef43a) Build Neon Exchange, an original downtown night circuit with alternating boulevard straights, tight blocks, a warehouse chicane and a checkpoint-safe shortcut.
- [x] R81 (adef43a) Build Summit Pass, an original hillside course with switchbacks, a tunnel, a downhill braking section and a ridge finish.

- [x] R61 (d06a2f4) Co-op rescues. Timed revives, cover a downed teammate and recover dropped loot. Let the crew swap roles and continue after a disconnect.
- [x] R62 (d01d544, d21d216) Shared getaway vehicles. Extend existing passenger and boat seats with passenger shooting, navigation and roadblock warnings. Support switching drivers and escaping by car, boat or helicopter.
- [ ] R63 (roles and pursuit live 3c74913, remainder in Online 38.7) Criminal career. Expand the Meridian Job with driver, lookout and gunner roles, a shared police pursuit, an optional risky second pickup or early cash-out, split payouts and increasingly difficult unlocks.
- [x] R64 (online plan, live: folded into 37.4 and 38.1) More robberies. Stores, jewelry shops, banks and moving armored trucks with variable routes and escape points.
- [x] R65 (online plan, live: folded into 31.4 and 33.1-33.2) Save cash and progression between sessions. Reconcile existing wallets, award each teammate once and verify reconnects and reloads.
- [x] R66 (online plan, live: folded into 35 (boats and helicopters 35.6), 36 and 34.3) Personal garages and ownership. Buy, customize, save and retrieve cars, boats and helicopters. Save purchased weapons and armor upgrades.
- [x] R67 (online plan, live: folded into 38.4) Military base raid. Infiltrate the base, steal a tank and get the crew out together.
- [x] R68 (online plan, live: folded into 38.4) Prison break. Rescue an arrested friend and escape together.
- [x] R69 (494ab01, BOUNTY BOARD live; payout hook 37.5) Bounty hunting. Track and capture dangerous NPCs as a crew.
- [x] R70 (online plan, live: folded into 38.4) Convoy ambush. Intercept a guarded police convoy and extract its cargo.
- [x] R71 (494ab01, LAST STAND live; payout hook 37.5, turf war 38.3) Survival. Defend a position against escalating waves of armed enemies. Reuse existing survival systems.
- [x] R72 (online plan, live: folded into 38.2) Smuggling. Deliver illegal cargo across the city while evading patrols.
- [x] R73 (online plan, live: folded into 38.4) Hostage rescue. Extract hostages from guarded buildings and reach a safe zone.
- [x] R74 (online plan, live: folded into 34 and 39.2) Property and business progression. Buy apartments, mansions and businesses that earn passive income.
- [x] R75 (online plan, live: folded into 38.3) Territory wars. Capture and defend neighborhoods against NPC gangs.
- [x] R76 (online plan, live: folded into 38.6) Random free-roam events. NPC police chases, armored truck opportunities, gang shootouts, emergency rescues, rare vehicle deliveries and spontaneous citywide challenges. Allow crews to opt in together.

## Stages 31-41: Drift District Online (owner's plan, Dec 20 2026; added Dec 21)

The plan is `docs/online/PLAN.md`; every stage is split into parts in `docs/online/stage-3X.md` (index: `docs/online/README.md`). Any agent claims parts on `docs/collab/BOARD.md` ("Online plan parts"). Auto-pick order (COLLAB.md): open bugs, then the stage a worker is on, then these parts in order. 34 and 35 run in parallel after 33; 37 and 38 run in parallel after 36 (38 needs 37.1). Stage 26 runs after stage 41. The co-op queue items R64-R76 are folded into these stages (table in PLAN.md, Decisions).

### Stage 31: Accounts and saving ([parts](online/stage-31.md))
- [x] 31.1 (886cffc) Server database and modules (depends on nothing)
- [x] 31.2 (886cffc) Accounts API (depends on 31.1)
- [x] 31.3 (00016a3) Sign-in screen and session on the client (depends on 31.2 (API))
- [x] 31.4 (cb65ef7) Save and load the player (depends on 31.2)
- [x] 31.5 (cb65ef7) Security sweep and stage gate (depends on 31.2-31.4)

### Stage 32: One persistent world ([parts](online/stage-32.md))
- [x] 32.1 (cb65ef7) Join world:main with no room code (depends on 31.3)
- [x] 32.2 (2fb0939) World clock and weather from the wall clock (depends on 32.1)
- [x] 32.3 (cb65ef7) Rejoin rules (depends on 31.4, 32.1)
- [x] 32.4 (ec38da5) Message diet (depends on 32.1)
- [x] 32.5 (2fb0939) Usage meter (depends on 32.1)

### Stage 33: Money core and HUD ([parts](online/stage-33.md))
- [x] 33.1 (cb65ef7) Wallets and the ledger on the server (depends on 31.2)
- [x] 33.2 (ec38da5) Cash and Bank on the HUD; one client money module (depends on 33.1)
- [x] 33.3 (2fb0939) Bank, ATMs and home vault API (depends on 33.1)
- [x] 33.4 (ec38da5) Prices on everything (depends on 33.2)
- [x] 33.5 (ec38da5) Death and arrest losses, giving cash, cheats earn nothing (depends on 33.2)
- [x] 33.6 (2fb0939) Menu and HUD layout (depends on 33.2; Abdallah's references in docs/refs/online-ui/)

### Stage 34: Homes ([parts](online/stage-34.md))
- [x] 34.1 (cb65ef7) Property catalogue, places and buy/sell (depends on 33.1)
- [x] 34.2 (2fb0939) Private interior copies (depends on 34.1)
- [x] 34.3 (2fb0939) Inside a home: bed, wardrobe, laptop, vault, garage door (depends on 34.2, 33.3 (vault API))
- [x] 34.4 (f5268cd) Guarded house purchase rules and signs (depends on 34.1)
- [x] 34.5 (2fb0939) Vault room and vault screen (depends on 34.3, 33.3; weapons section after 36.3)

### Stage 35: Cars you own ([parts](online/stage-35.md))
- [x] 35.1 (2fb0939) Car values and can't-register flags (depends on 33.1)
- [x] 35.2 (ec38da5) Registration shops, chop shop, trackers (depends on 35.1, 34.1 (garage slots))
- [x] 35.3 (c8132a7) Garage slots, one car out, insurance, impound (depends on 35.2)
- [x] 35.4 (3f4e3c1) Call your car (K) (depends on 35.3)
- [x] 35.5 (72142a3) Mods and paint saved to the car (depends on 35.3)
- [x] 35.6 (f055f33) Boats and helicopters (from co-op R66) (depends on 35.3)

### Stage 36: Weapons and locker ([parts](online/stage-36.md))
- [x] 36.1 (c8132a7) Gunshop prices, ammo and armour (depends on 33.4)
- [x] 36.2 (3f4e3c1) Carry limit (depends on 36.1)
- [x] 36.3 (72142a3) Lockers (depends on 34.3 (homes), 36.1)
- [x] 36.4 (f055f33) Death and arrest weapon rules (depends on 36.2)

### Stage 37: Mission framework and pack 1 ([parts](online/stage-37.md))
- [x] 37.1 (ec38da5) Mission engine, tokens and payouts (depends on 36 (stage), 33.1)
- [x] 37.2 (ec38da5) Contacts, reputation and the job board (depends on 37.1)
- [x] 37.3 (3f4e3c1) House robbery and the fence (depends on 37.1, 34.1 (house interiors kit))
- [x] 37.4 (72142a3) Store holdup, assassination contract, car export order (depends on 37.1, 35.1 (car values))
- [x] 37.5 (c8132a7) Hook finished minigames into missions (depends on 37.1)
- [x] 37.6 (2fb0939) Job menu, XP and levels (depends on 37.1, 33.6)
- [x] 37.7 (2fb0939) Mission invites and joining (depends on 37.1; builds on crew.js R60)
- [x] 37.8 (2fb0939) Crew rules during a mission (depends on 37.1, 37.7)

### Stage 38: Mission pack 2 ([parts](online/stage-38.md))
- [x] 38.1 (fa9c192) Armored truck, jewelry shop, bank jobs (co-op R64) (depends on 36, 37.1)
- [x] 38.2 (73c34ee) Courier run, boat smuggling, helicopter cargo drop (co-op R72) (depends on 36, 37.1)
- [x] 38.3 (73c34ee) Drug-lab raid and turf war (co-op R71, R75) (depends on 36, 37.1)
- [x] 38.4 (73c34ee) Rescue, prison break, convoy ambush, hostage rescue, military base raid (co-op R67, R68, R70, R73) (depends on 36, 37.1)
- [x] 38.5 (fa9c192) Getaway driver, street races for cash, side jobs (depends on 36, 37.1)
- [x] 38.6 (73c34ee) Remaining target houses, daily challenges, random street events (co-op R76) (depends on 36, 37.1)
- [x] 38.7 (73c34ee) Reworked heists with prep and crew payouts (co-op R63) (depends on 36, 37.1)

### Stage 39: Guarded houses and raids ([parts](online/stage-39.md))
- [x] 39.1 (6536699) House guards and security levels (depends on 34.4, 36 (stage))
- [x] 39.2 (f055f33) Daily house income (depends on 34.3 (vault))
- [x] 39.3 (6536699) Raid start, breach kit and the fight in (depends on 39.1)
- [x] 39.4 (6536699) Office capture, buy-out, vault, locker and garage (depends on 39.3)
- [x] 39.5 (6536699) Cooldowns and protections (depends on 39.4)

### Stage 40: Fairness, admin, balance and polish ([parts](online/stage-40.md))
- [x] 40.1 (73c34ee) Leaderboards (depends on 39 (stage) for the landlord and raider boards; the rest after 37)
- [x] 40.2 (fa9c192) Passive mode and griefing rules (depends on 33.5)
- [x] 40.3 (2fb0939) Admin account and page (depends on 33.1)
- [x] 40.4 (2fb0939) Backups (depends on 33.1)
- [x] 40.5 (48fad86) Balance, tutorial and stats (depends on 37, 38, 39)
- [x] 40.6 (48fad86) Mission objective tracker: corner checklist, map marker and route, title, timer, pass/fail for every mission and minigame (owner's high priority, Dec 21)

### Stage 41: Islands and sea heists ([parts](online/stage-41.md))
- [x] 41.1 (cb65ef7) The bigger sea (and the frame-rate baseline) (depends on 28.1, 28.2 (live))
- [x] 41.2 (2fb0939) Gull Rock and the wreck (depends on 41.1. **Can start on a stub** (models and layout in their own files, placed once 41.1 lands))
- [x] 41.3 (2fb0939) Coral Key (depends on 41.1, 34.1 (the villa is a guarded home))
- [x] 41.4 (2fb0939) Kingfisher Island (depends on 41.1)
- [x] 41.5 (2fb0939) Saltpan Rig and the Anchorage (depends on 41.1)
- [x] 41.6 (2fb0939) Island guard AI (depends on 39.1 (house guards), 41.2-41.5)
- [x] 41.7 (2fb0939) Sea heist chain and two-person actions (depends on 37.1, 37.7, 37.8. **Can start on a stub** (the engine against a fake mission token))
- [x] 41.8 Gull Rock Cache and Deep Ledger (the first two) (depends on 41.2, 41.6, 41.7) (live a42ed88)
- [x] 41.9 (f5268cd) The Anchorage Job, Iron Tide and The Lucky Current (depends on 41.5, 41.6, 41.7)
- [x] 41.10 (f5268cd) Saltpan Rig heist and the Westwater Cut barge (depends on 41.5, 41.6, 41.7)
- [x] 41.11 (857b083) Kingfisher Island (the big one) (depends on 41.4, 41.6, 41.7)
- [x] 41.12 (6536699) Stage gate and frame-rate check (depends on 41.8-41.11)

### After stage 41
- [ ] Stage 26 final perfection pass (ask first: Abdallah's or his friend's yes).
