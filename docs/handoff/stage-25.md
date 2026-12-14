# Stage 25: Tanks (batch 4)

Owner: the original thread. Spec: roadmap stage 25 (his Dec 13 12:35 PM ask: detailed tanks, parked in the city,
a tank battle in the real map). Started without asking after batch 3 (his Dec 14 "make sure the mini games and
city are fully done"). Status: see HANDOFF row 25.

## 25.1 The tank (`tank.js`)
- `buildTank(col)`: `newVehicle("tank", HANDLING.tank)` with a procedural model: extruded hull profile, fenders,
  side skirts, bins, grilles, exhaust, tow hooks, periscopes; faceted turret group (cupola, hatches, sight, smoke
  launchers, basket, MG, antenna, "D.D. GUARD" chevron, random number); gun group (mantlet, barrel, bore evacuator,
  muzzle brake). Fictional camo, no real-army markings.
- Tracks: a ribbon around the wheels (convex hull of circles), each side its own canvas tread texture whose
  `offset.y` scrolls with that side's run (forward plus turn), so a turn on the spot runs them opposite ways.
  16 wheels (road wheels, sprocket, idler) sit in `v.wheels`, so the physics turns them.
- Paint is a MeshStandardMaterial with the camo map (swapped in for the car paint, same slot in `reflectList`),
  so the first tank in view compiles no new shader (`check:entry`).
- `v.turret = {g, gun, bar, yaw, want, elev, wantE, cool, kick}`; `aimTankAt`, `stepTank` (traverse/elevation rates,
  recoil, tread scroll). `fireTank(v, byPlayer)` uses `fireRocket` (hits, explosions, online sync) with `TANK`
  shell speed, reload `TANK.reload`; a player shot is heard (`shotsHeard`) and is a crime ("tank", heat 75).
- Armour: `v.armor` scales `damageVehicle`; `blowUp` on an armoured car does `TANK_HIT` damage instead (3 direct
  hits). Online carhit: armoured cars don't insta-explode, cap 120.
- Driving: HANDLING.tank (slow, heavy); 34-vehicle-physics adds a pivot turn at low speed for `v.isTank`.
  In a tank the mouse aims the turret (`tankGun()`), left click / attack fires; the weapon wheel and hand weapons
  are off (20-weapons `wheelHand`/`canAct`, 33-input mouse steering).
- Online: 23-online sends `tu`, `ge`, `fk` with the car; 31-online-sync builds a remote tank (`d.k === "tank"`)
  and steps its turret. Warm-up job "design tank".

## 25.2 Tanks in free roam (`tank-yard.js`, place "tankyard", block 11,1 next to the FREIGHT YARD)
- `buildTankYard()` (17-garage-style): pad, 3 bays, chain-link fence with south and east gates, boom gate, booth,
  sign, floodlights, containers, 2 ramps, barriers (all with colliders). 01-city-layout `special "11,1": "tankyard"`.
- `yardHook.step` (from `updateTanks`): bays fill within `TANK.yardR` up to `TANK.max` tanks after `TANK.refill`
  with nobody near; parked bay tanks clear when you're far; a driven-off tank clears beyond `TANK.keepR` or once
  burnt out. Taking one is a crime ("jack"), so the police respond.

## 25.3 Tank battle (`mg-tank.js`, place "tankbattle", the street south of the yard)
- Activity "TANK BATTLE" (KILLS, high wins, no police, no cheats, restore). Zone `TB.R` 72 m round both yards,
  green wall, outside hurts after a grace. 8 seeded road spawn spots; you respawn at the spot farthest from others.
- Solo: you vs one AI tank (`npcInput`: follows the streets with `streetStep` from mg-npc when walls or containers
  are in the way, circles at fighting range, backs off when close, reverses when stuck, leads its aim with an
  error and fires with a line of sight). Win at `TB.soloGoal` knockouts, lose after `TB.lives` tanks or time.
- Friends 2-4: free for all, a "kill" netDirect to whoever hit you last (within 10 s) is their point; first to
  `TB.goal` or the most at time up. Cleanup puts you back in your own car and clears the battle tanks.
- `check:tank` (model, yard, driving, turret, cannon, armour, upkeep, online) and `check:tankbattle` (place, solo,
  zone, loss, friends, results, cleanup).

## For the city redesign
"tankyard" (34 x 34 lot, gates south and east) and "tankbattle" are shared places like "bank": the new map
should give the tank yard a lot in its industrial area; the battle start and zone follow `place("tankyard")`.
