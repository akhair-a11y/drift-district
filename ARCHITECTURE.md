# Drift District — code map

The game is plain ES modules in `src/game/`, one per feature. Open only the file for the feature you're changing:
its `import` lines list exactly what it uses from other files, and its `export let` line lists the state it owns.

## Conventions

- **State** lives in the file that owns it as `export let name` (assigned in that file's `init()`). Other files import it and read it live.
- **Changing another file's state**: call its setter, `set_name(value)` (ES imports are read-only). Setters exist only where needed.
- **Functions** are `export function` at the top of each file; they can be called from anywhere at any time.
- **Start-up**: `src/DriftDistrict.jsx` runs every file's `init()` in file-number order (`GAME_INITS`). An init may use anything from files with a lower number.
- **React links**: DOM refs, React setters and settings (`cfgRef`, `lookRef`, `menuOpenRef` …) come in through `ui` from `src/game/ctx.js`, e.g. `ui.cfgRef.current.sens`.
- **New feature**: add `src/game/NN-name.js` with `export function init() {}`, then add it to the imports and `GAME_INITS` in `src/DriftDistrict.jsx` (and a row here).

## Shell + UI

| file | what's in it |
|---|---|
| `src/DriftDistrict.jsx` | React shell: state, refs, start-up order (`GAME_INITS`), HUD markup |
| `src/config.js` | default settings, character look, key bindings + labels, controls help, weapon icons, invite links |
| `src/game/ctx.js` | `ui`: the links from React into the game |
| `src/ui/CharacterPanel.jsx` | CharacterPanel |
| `src/ui/ControlsPanel.jsx` | ControlsPanel |
| `src/ui/GarageMenu.jsx` | GarageMenu |
| `src/ui/OnlinePanel.jsx` | OnlinePanel |
| `src/ui/SettingsMenu.jsx` | SettingsMenu |
| `src/ui/AudioPanel.jsx` | the Settings → Audio tab: six volume sliders, test sound, when music plays, chase music, now playing + next song, station grid, mute in the background |
| `src/ui/WeaponWheel.jsx` | WeaponWheel |
| `src/ui/menuParts.jsx` | menuParts |

## Game modules (`src/game/`, in start-up order)

| file | lines | what's in it | main functions |
|---|---|---|---|
| `00-scene.js` | 143 | renderer, scene, seeded random, sky dome, sun/moon lights | rebakeEnv |
| `01-city-layout.js` | 268 | city grid constants (blocks, roads), districts/special blocks (zoneOf), colliders + spatial hash, ground, sidewalks, road paint, instanced pools | zoneOf, addCollider, nearColliders, circlePush, addBox, addBuilding, ghostBlock, addTree |
| `lifts.js` | — | rooftop lifts (pairs of points, E at one takes you to the other), plus the registries of jump ledges and rooftop helipads; no imports | LIFTS, LEDGES, PADS, addLift, clearLifts, nearLift, useLift, liftPrompt |
| `rooftops.js` | — | pieces for roofs you can walk on (stage 19.2): roof floor, rails with height-ranged colliders, lift booth and call post, helipad, rooftop units, masts, dishes, benches, planters, tables, string lights, decking, jump ledge | roofFloor, roofRail, jumpLedge, liftBooth, liftPost, linkLift, helipad, roofUnit, mast, dish, roofBench, roofPlanter, umbrellaTable, stringLights, decking |
| `street-props.js` | — | street objects that react when hit (stage 19.3): cones, bins, sign posts, barriers, news boxes; instanced meshes, scripted tip/slide/spin, at most 16 moving, reset when you're away | PROPS, KINDS, MAX_MOVING, addProp, buildProps, clearProps, updateProps, knockProp, movingProps, resetAllProps, moveProp |
| `ground-tilt.js` | — | cars and bikes pitch and roll with the ground under their wheels: `groundSlope(v, out)`, `groundTilt(v, dt, air)` (poses `v.group`) |
| `ground-order.js` | — | depth order for everything flat at ground level (ground flicker fix): `groundDecal(mat, y)` for a flat at height y, `groundBias(mat)` shader version for the city kit's merged ground and paint | GB_BASE, GB_STEP, GB_UNITS, GB_TOP, groundBiasUnits, groundBias, groundDecal |
| `cam-near.js` | — | the camera's near plane, raised with height (0.1 m up to 4 m), kept short near what it follows, walls, vehicles and online friends; 0.1 m in first person and the scope | NEAR_MIN, NEAR_MAX, nearTarget, updateNear |
| `decks.js` | — | floors above the ground (garage levels, ramps, later roofs): addDeck, deckAt (highest floor at or just below a height), ceilingAt (underside of the floor above); used by groundHeightAt when it is given a height | DECKS, addDeck, clearDecks, deckAt, ceilingAt, surfaceY |
| `02-city-build.js` | 375 | ramps, buildings per district (district blocks come from `city-districts.js`), curbside parked props, lit windows, streetlights, traffic signals; calls `buildMapEdge()` where the boundary wall was | wedgeGeo, addRamp, groundHeightAt, landHeightAt, lightState, updateSignals |
| `03-time-weather.js` | 222 | time of day clock, sky colours, sun/moon, rain, night length, shadow light | sunDirAt, skyMix, updateRain, clampLight, updateEnvironment |
| `04-vehicles.js` | 569 | handling table, vehicle builder, car body kit (shapes, paint, rims, plates), own car, helicopter, motorbike, emergency vehicles, headlights | mergeGeos, roundShape, extrudeSide, carShape, newVehicle, vBox, addDoor, addWheels, addLamps … |
| `05-player.js` | 528 | character rig (built from `human-model.js`; every part is a swappable mesh in `rig.P`, `rig.partsL/R`, `rig.legPartsL/R` with knees in `rig.shinL/R`, `rig.face`), knee bends (`bendKnees`), look editor apply (build, tops, bottoms, shoes, hair under hats), pushing/collisions, door enter/exit sequences (either front door; slide across from the passenger side), roofs you stand on | makeBackLabel, makeHuman, makeChar, applyLook, vLocalToWorld, boxDist, pushWorld, vehTop, vehicleTopAt … |
| `06-skids-input.js` | 90 | tyre marks, keyboard state | dropSkid, resetCar |
| `07-traffic.js` | 522 | traffic types, instanced traffic rendering, lane AI, turns, collisions | pickType, startRoad, startTurn, evalT, minAnchorDist, inView, spawnTraffic, pairHit, toFree … |
| `08-peds.js` | 490 | pedestrians (instanced), walking, crossing, fighting poses | cornerPos, setPedLook, respawnPed, nextCorner, rejoinWalk, turnToward, knockPed, scarePed, vehicleVsPeds … |
| `09-carjack.js` | 120 | stealing traffic cars, returning them to traffic | shapeColor, paintTraffic, nearestTraffic, grabVictimPed, returnToTraffic, startJack |
| `10-damage-explosions.js` | 443 | dents, smoke/fire, traffic damage + wreck tint, rockets, fireball/smoke FX, explodeAt | dentVehicle, damageVehicle, repairVehicle, vehicleFx, placeSun, trafficOccupantHit, dumpBody, killRider, tintTraffic … |
| `11-wanted.js` | 75 | heat, stars, crimes, pursuit rules (`PURSUIT`) | heatStars, addHeat, copsWatching, addStars, crime, hasLOS |
| `12-police.js` | 191 | police cars: spawn at HQ, driving AI, officers on foot | buildPolice, spawnPolice, planNext, policeInput, deployOfficers, updateCop |
| `13-police-heli-hq.js` | 340 | police helicopters (3+ stars, door gunner, can be shot down), respray garage, police stations (HQ and Sunset Precinct) | updateHeli, damagePoliceHeli, rayPoliceHeli, heliNear, heliSees, liveHelis, buildStation, updatePD |
| `14-law-loop.js` | 136 | busted/wasted, per-frame law update (evading, respray, cheat star fade) | flash, bigText, wasted, busted, clearPolice, reloadGun, respawnPlayer, updateLaw |
| `15-services.js` | 212 | ambulance + fire truck AI | spawnService, serviceInput, crewPed, firePos, extinguish, updateWorker, finishJob, updateServices |
| `16-onfoot-falls.js` | 348 | knockdowns, jump out of moving cars (dive + roll along the road), helicopter bail, skydiving (belly / flare / track / head-down dive with air drag), parachute, fall damage, bike bail-offs | knockPlayer, hitByVehicle, staggerPlayer, updateHelipads, heliToPad, heliBail, makeChute, updateAir, poseAir, airLimbs, hipPivot, airLow, updateChute, jumpOut, startTumble, updateTumble, poseTumble, tumbleQuat, tumbleLift … |
| `chute-model.js` | — | the parachute: a nine-cell ram-air wing (airfoil skins, ribs, seams, weave, lines, slider) and its colour schemes, one picked per jump | CHUTE_SCHEMES, makeChute, paintChute, pickScheme |
| `17-garage-style.js` | 208 | Ayan Autos garage, FEEL BLONDE style studio (character looks, no PvP), free camera, cheats (iamgod, buzzer) | openStyle, closeStyle, garageState, openGarage, closeGarage, updateGarage |
| `18-combat-core.js` | 565 | weapons table, player state, tracers/muzzle flash, ray hits, applyHit, auto-target | toggleFreeCam, updateFreeCam, buzzer, buildWeapon, addTracer, ejectCasing, updateCasings, bulletHole, muzzleFlash … |
| `19-melee-npc.js` | 354 | melee combos (made GTA-style by `melee-feel.js`), NPC brawlers, NPC gunfire, cops on foot | startMelee, meleeHit, resolveMelee, updateMelee, npcStrike, playerFire, npcFire, updateFighter, setFs … |
| `melee-feel.js` | — | GTA-style melee feel: pushes the shared `ATK` moves further, body motion through a swing, springy hit reactions shared by the player, brawlers and friends | exaggerate, attackBody, applyAttackBody, newSway, swayHit, stepSway, applySway, hitFeel |
| `activity.js` | — | stage 22 shared minigame manager: start zones, lobby / join by walking in, synced countdown, timer, results, save and put back, police / cheat / weapons off, compact online state | registerActivity, stepActivity, actKey, actNet, actHint, dismountNow, seatNow |
| `minigames.js` | — | registers every minigame with the manager (once, on first use) | registerMinigames |
| `mg-manhunt.js` | — | 22.2 MANHUNT: fugitive vs hunters (head start, sightings, catch, rotate) or solo vs the police | registerManhunt, MH |
| `mg-heli-race.js` | — | 22.3 helicopter races: 3 ring routes from heliports, a race heli each, held through the countdown, first through the last ring wins, solo best times | registerHeliRaces, HELI_RACES, heliRings, HR |
| `mg-obstacle.js` | — | 22.4 obstacle course over the Stunt Park: platforms switched on only while it runs, stones, walkway, ramp, rotating barriers, sliding platform, lift, climb wall, checkpoints, fall back to checkpoint | registerObstacle, OB, OB_LAYOUT |
| `mg-npc.js` | — | stage 23 shared enemy / wave system: borrows city peds as minigame enemies (walker, runner, brute, thug, gunman, vip, rival), flow-field pathing round obstacles, melee and gun attacks on you / friends / the VIP, kill credit, compact host state, members draw the host's enemies as shootable rigs | NPC, KINDS, newSquad, spawnEnemy, tickSquad, squadNet, endSquad, showHostEnemies, stepHostEnemies, mgHurt, playerTargets, makeArena |
| `mg-zombies.js` | — | 23.1 zombie survival in the freight yard (5 waves or ENDLESS): yard dressing (barricades, burnt cars, flickering masts, pickups) on only while it runs, fog, waves, breathers, loadout | registerZombies, ZB, ZOMBIES, ZOMBIES_ENDLESS |
| `mg-vip.js` | — | 23.2 protect the VIP at The Courts: cover ring, VIP with a health bar, waves of brawlers and gunmen going for you or the VIP | registerVip, VP, VIP |
| `mg-royale.js` | — | 23.3 mini battle royale from the Gas Station: seeded shrinking circle, own drop spots, crates, AI rivals filling to 6, last one standing | registerRoyale, BR, zonePlan, zoneAt, royaleVisuals |
| `dm-lobby.js` | — | Cinder Yard pad settings, shared online rule editing, automatic admission, assignment of bots and humans to sides | lobby, botCount, assignTeams |
| `dm-finishes.js` | — | One procedural atlas and box face UVs for the yard | yardAtlas, finishBox |
| `dm-score.js` | — | Spectator, round and final standings | safe, scoreboard |
| `dm-nav.js` | — | Cinder Yard collision-derived ground and deck paths, stair connections and low obstacles | yardNav |
| `dm-ai.js` | — | Host decisions, cover, aiming, exact line of fire, eight rivals and difficulty tuning | ROSTER, SKILL, rivalStep, fireAt |
| `mg-deathmatch.js` | — | R12 DEATHMATCH at Cinder Yard: 3/5/7 rounds, FFA, elimination or co-op for up to eight humans and eight AI rivals (auto fills to four fighters), out of the round to the stand | registerDeathmatch, DEATHMATCH, DMC, spawnFor |
| `dm-arena.js` | — | R12 Cinder Yard arena (76 x 56 m, three lanes, an upper walkway with stairs, bridges and a centre tower): every box is one mesh + one collider from the same numbers, CC0 props (wrecks, generators, barrels) on hitboxes built from their vertices, gate, spectator stand; east gate with the start pad outside it; corner spawns behind cover | DM, SHEDS, SPAWNS, PICKUPS, ARENA_BOXES, PROP_PLACES, buildArena, ensureArena, setGate, toWorld, inYard |
| `mg-pvr.js` | — | 24.1 Police vs Robbers from Precinct Street: role picks, cop cruiser and uniform, objective then escape, arrest and surrender, team result | registerPvr, PVR, assignRoles, pickSpot |
| `bank.js` | — | 24.2 MERIDIAN TRUST bank on block 5,7 (place "bank"): shell, getaway lot, interior room, swinging vault door | buildBank, BANK, setVault, stepBank, inBank, inVault |
| `mg-heist.js` | — | 24.3 THE MERIDIAN JOB co-op heist: host-run drill, alarm, loot bags, safe spot, pay | registerHeist, HEIST |
| `look-override.js` | — | an activity's outfit on top of your look (effLook) | setLookOverride, effLook |
| `tank.js` | — | 25.1 the tank: procedural model, scrolling treads, turret aim, cannon (fireRocket), armour, remote turret | buildTank, TANK, fireTank, aimTankAt, stepTank, updateTanks, tankGun, clearTank |
| `tank-yard.js` | — | 25.2 the TANK YARD on block 11,1 (place "tankyard"): fenced bays, ramps, upkeep of parked tanks | buildTankYard, fillBay |
| `mg-tank.js` | — | 25.3 TANK BATTLE: zone, spawns, AI practice tank (street following), kills, results | registerTankBattle, TB, npcInput, spawnSpots |
| `act-fog.js` | — | a minigame's fog request (0 to 1), blended in by 03-time-weather | ACT_FOG |
| `moving-tops.js` | — | 22.4 moving things you can stand on (read by vehicleTopAt in 05-player.js) | MOVING_TOPS |
| `activity-places.js` | — | every minigame location in one list with stable ids; pieces are local to an anchor so stage 27 can move an activity | definePlace, place, piece, movePlace, toWorld |
| `perf-hud.js` | — | FPS and ping pill on the HUD (top right); ping uses the game server's ping / pong | stepPerfHud, onPong, resetPerf, PERF |
| `20-weapons.js` | 251 | pickups, weapon select/wheel, helicopter minigun + homing missiles, per-frame combat (firing, reload) | updatePickups, selectWeapon, cycleWeapon, openWheel, closeWheel, heliAim, heliScan, updateHeliGuns, updateCombat |
| `21-graphics.js` | 611 | ULTRA pipeline (bloom, god rays, SSAO...), shadows, character preview camera, renderFrame | probeTargets, applyRefl, pass, sizeTargets, setUltra, previewCam, applyShadows, renderFrame, toggleGraphics |
| `22-game-api.js` | 50 | gameApi (what menus call), test hooks |  |
| `23-online.js` | 308 | rooms, websocket, peers, name tags, host hand-over, direct messages (PvP, kills) | netSend, netEvent, netDirect, netUI, hashId, makeNameTag, addPeer, disposeGroup, removePeer … |
| `24-parked.js` | 230 | every parked car (spots from `parking-spots.js`): the nearest are real cars (enter with F, drive, crash, explode), the rest are drawn instanced (far-away Blender models in NEW, the code-built shape in CLASSIC) on their spot's collider; explosions wake the cars in reach; spots taken online sync through the host's world message | updateParked, wakeParkedNear, markParkTaken, parkTakenList, LIVE, parkStats |
| `parking-spots.js` | 20 | the one list of parked-car spots (curbside from `24-parked.js` init, car parks / garages / decks / dealership from `lotCar` in `city-designs.js`); the stage 27 map makeover moves spots here | PARK_SPOTS, addParkSpot, parkHooks |
| `25-passengers.js` | 114 | riding in a friend's car/heli | seatLocal, seatWorld, friendRideNear, askRide, myRiders, rideRequest, startRide, endRide, updateRide |
| `26-race-core.js` | 229 | race settings (laps), Race HQ garage; racing in your own car: `setRaceSkin` keeps the car's body and tracks its own wheels (`v.raceSkin.userData.wheels`, 2 on bikes), `setFlats` squashes a punctured wheel | checkerTex, canvasTex, textSprite, setRaceSkin, setFlats, raceSkinTick |
| `27-race-track.js` | 576 | raceway layout (MAIN_PTS), shortcuts, terrain, river, tunnel, bridge, grandstands, pickups, minimap | vnoise, fbm, riverDist, makePath, nearestOn, buildTrack |
| `28-race-flow.js` | 472 | locating cars on the track, lobby, grid, countdown, laps/results, AI rivals (VIPER is the ace: higher skill, later braking, keener nitro) | raceLocate, makeArch, placeArch, inRing, openLobbyNearby, newRace, raceReturn, raceLeave, raceKey … |
| `29-race-physics.js` | 121 | race handling: gears, nitro, steering/drift (raceLateral), barriers, banking | raceLongitudinal, raceLateral, raceGround, raceBarrier, racePose |
| `30-race-tyres.js` | 74 | shooting tyres in races | tyreWorld, raceOpponents, bestTyre, punctureLocal, raceShot |
| `31-online-sync.js` | 411 | world snapshots host->guests, guest events, peer interpolation, remote cars | buildRemoteVehicle, sendWorld, applyWorld, simClockBase, guestTraffic, hostEvent, netAnchors, remoteVehContact, updateRemoteCops … |
| `32-maps.js` | 190 | minimap background, full map (M), map clicks that set / remove the waypoint | toggleMap, drawBigMap, mapClick |
| `33-input-handlers.js` | 206 | keyboard + mouse handlers (keys, mouse look, sensitivity) |  |
| `34-vehicle-physics.js` | 283 | helicopter flight + car physics (simVehicle) | simHeli, simVehicle |
| `35-step.js` | 20 | per-frame step: runs the parts below in order | step |
| `35a-step-drive.js` | 92 | per-frame start: pause, slow-mo, environment, your driving input, vehicle physics for every car | stepDrive |
| `gait.js` | 82 | planted-feet gait for the player and friends: phase, duty factor, two-bone leg IK, arm swing (stage 14.1) | gaitParams, gaitAdvance, poseGait |
| `climb.js` | 222 | climbing and vaulting: finding a ledge, the step-up / vault / mantle / grab paths, friends' climbs (stage 14.5) | CLIMB, findLedge, startClimb, updateClimb, poseClimb, climbNet, poseClimbPeer |
| `chute-pack.js` | 104 | the parachute bag on your back (packed, or folded after use) (stage 14.6) | setPack |
| `falls.js` | 104 | getting up from your back or front, arms flailing while knocked over (stage 14.4) | GETUP, FRONT_SHIFT, poseGetup, poseFlail |
| `stance.js` | — | crouch (C), prone (SHIFT + C) and the body lean on foot (priority edit P2): stance state and easing, speeds, prone room / wall push, spring-damper lean, the stance pose for the player and friends (shoes turned flat), stance hitbox spheres and head test, camera / aim heights | STANCE, toggleStance, standUp, stanceLow, stanceSpeed, stanceDrop, stanceAimY, stepStance, stepLean, poseStance, posePlayerStance, stanceHit, stanceHead |
| `map-edge.js` | — | the world past the edge: reshaped outskirts ground, sea plane shader, beach and piers (S), harbour and lighthouse (E), hills and forest (N), desert and turbines (W), corner headlands, edge line; scenery only, no colliders | EDGE, buildMapEdge, stepEdge, edgeInfo, edgeHeight, SHORE, WL |
| `gunshop.js` | — | priority edit P7: the 3INCH PUNISHER gun shop on block 8,5 (shell, interior room "guns", counter ring, menu state, everything free since R14 + takeAll, saved guns) and the ammo boxes some downed cops drop | GUNSHOP, buildGunShop, nearGunRing, openGunShop, closeGunShop, buyGun, buyAmmo, gunShopState, restoreGuns, stepGunShop, stepAmmoDrops, AMMO_DROP, GUN_PRICE, AMMO_BOX |
| `gun-hold.js` | 103 | how a gun is held: arm IK for the gun hand and the support hand, wrist aim, grips per gun (stage 14.3) | GRIP, HAND, wristAim, reachArm, gripPoint, aimGunHand, protract, supportHand |
| `handed.js` | 65 | one- and two-handed weapons, canopy and in-air shooting rules, weapon weight (stages 14.6, 14.8) | HANDS, handsOf, isOneHanded, HANDLING, handling, WEIGHT, carry, ONE_HAND, CANOPY, AIR, airHop, skydive, skyGun, airFire, bestOneHanded |
| `move-yaw.js` | 11 | which way W points on foot (aim direction in the scope, camera direction otherwise) (stage 14.7) | moveYaw |
| `35b-step-people.js` | 259 | per-frame people: on-foot movement, jumps/falls, riding roofs, doors, poses | stepPeople |
| `35c-step-world.js` | 80 | per-frame world: traffic, pedestrians, police, services, combat, races, online | stepWorld |
| `35d-step-camera.js` | 209 | per-frame cameras: chase, aim-down-sights, race, helicopter, free cam | stepCamera |
| `35e-step-hud.js` | 248 | per-frame HUD: speedo, crosshair, weapon icon, health, prompts, minimap, zone names | stepHud |
| `36-main-loop.js` | 66 | animation loop + cleanup (also calls `updateAudio` each frame and `stopAudio` on cleanup) |  |
| `37-audio.js` | 509 | sound manager: one AudioContext made on the first click or key; busses (master → limiter, music + reverb, world → muffle → sfx / vehicles / ambience, interface) with the six volume settings; a fixed set of looping voices made once and steered every frame (player engine with a simulated gearbox, tyre squeal, two rotor voices, two sirens with Doppler, two nearby AI engines, rain, wind, traffic hum, city bed); capped one-shots (40 at once, freed by the audio clock); game events read from state (footsteps, landings, doors, starter, stars, evaded, WASTED/BUSTED, reload, weapon switch, swings); pause/menu/background-tab handling; radio + chase music; `N` = next station | unlockAudio, updateAudio, stopAudio, sfxShot, sfxRocket, sfxBoom, sfxCrash, sfxPunch, uiBeep, nextStation, nextSong, audioInfo, audioDebug |
| `38-wrestling.js` | — | DD Arena (block 4,6): builds the venue, lights only when near, `C` by the ring climbs through the ropes / onto or off the apron; the four ringside wrestlers; matches: challenge (`E`), style pick, the fight loop (player input or AI), strikes, grapples, blocking, reversals, finishers, pins with the count and kick-out bar, the match HUD and camera, prize money, putting everything back after; rope bounces and turnbuckle dives; online: friend matches (the challenger's game runs it on real time, the friend's mirrors it from snapshots and predicts its own wrestler; protocol version `WR_NET`), drawing friends' matches, one match in the ring at a time | arena, wrestlers, match, wallet, startMatch, startFriendMatch, endMatch, stepMatch, wrestleCam, arenaKey, arenaKeyUp, arenaPrompt, stepHold, stepArena, inMatch, inRing, wrestleNet, wrState, wrestlePeer |
| `39-warmup.js` | — | start-up warm-up behind the loading screen (a few jobs per frame, 12 ms budget): builds the raceway, fits the seats you get in by for every vehicle design (throwaway copies), compiles every shader, sends every texture to the GPU, then draws one full frame with everything shown and nothing culled (`fullFrame`); then sets `boot.ready` (ctx.js) so a click can start the game, and resets the dynamic-resolution history; `warmupAll()` runs it at once (checks) | warm, warmTick, warmupAll, fullFrame |
| `audio-synth.js` | — | every sound effect made from noise and oscillators, no sound files: guns (pistol, revolver, SMG, rifle, shotgun, sniper, minigun), rocket, reload, explosions, crashes, body hits, punches, swings, footsteps, doors, starter, stings, interface beeps | noiseBuffers, impulse, gunshot, explosion, crash, punch, footstep, door, sting, uiSound … |
| `audio-music.js` | — | the generated soundtrack (all original, nothing copyrighted): a seeded composer per genre writes whole songs (key, chords, arrangement, drums, bass, chords, arp, melody motif) and a look-ahead scheduler plays them; six stations (synthwave, lo-fi, house, hip-hop, ambient, drum & bass) plus PURSUIT chase music; made-up song titles | STATIONS, CHASE, makePlayer, songTitle, rng |
| `wrestle-moves.js` | — | the wrestling data and animation: the four styles (size, speed, power, moves, ring gear), every move's timing and damage, poses built from joint angles, the synced grapple paths (defender's hips in the attacker's frame), get-ups, and `poseFighter`, which poses and places a wrestler; feet that would sink bend their knees instead and a floor guard keeps every body part above the canvas | STYLES, MOVES, poseFighter, grappleEnd, RISE_F |
| `arena-model.js` | — | the DD Arena venue, built once and merged per material: raised ring (canvas with the DDW logo, branded apron, padded turnbuckles, 3 ropes a side), steel steps, ringside barricades, 4-tier seats, outer walls with a gate and sign, lighting truss, light cones; walkable colliders (platform top, steps) and blocking ones (ropes, posts, barricades, seats, walls) | RING, buildArena |
| `heli-model.js` | — | the helicopter look shared by player, friends' and police helis: smooth lofted fuselage with real glass and accent stripe, inner cabin lining, cockpit (seats, panel, stick), drooped rotor blades with motion blur, tail rotor, skids, lights and a flashing beacon; parts merged per material to keep draw calls low | buildHeliModel, dressHeliDoor, heliRotorFx |
| `interior-kit.js` | — | room builder for the interiors: boxes, cylinders, tori and textured panels merged into one mesh per material per room (UVs kept), shared interior materials with an "indoor light" glow so rooms under a roof still look lit, HDR glow materials, colour palettes (one material, colour picked by UV), every piece's box kept for check:interiors | makeRoom, std, glow, indoor, palette, palUV, toolCabinet, tyreGeo, INTERIORS |
| `interiors.js` | — | fits out the walk-in/drive-in rooms (the shells stay in `17-garage-style.js` and `26-race-core.js`): canvas-painted floors with baked light pools, wall cladding, ceiling lights, screens and furniture. Ayan Autos: hex LED ceiling, turntable bay, diagnostics video wall, tool cabinets, tyre rack, rims and paint samples, lounge, reception. Race HQ: kerb floor with pit boxes, carbon walls, light trusses, halo over the start pad, timing video wall and pit desk, tyre stacks, sim rig, trophies. FEEL BLONDE: marble floor, fluted walls, halo lights, neon arch, styling stations, lit rails and shelves, mannequins | buildAyanInterior, buildRaceInterior, buildBlondeInterior |
| `city-kit.js` | — | the city's merged-mesh kit: every building, sign and yard detail is drawn into a few shared materials (one facade atlas with five window patterns, one "solid" material whose roughness/metal/glow comes from a per-vertex `surf` attribute, one ground, one paint, one sign atlas that also holds lamp glows), merged per 3x3 map chunk and culled per chunk. Detail meshes hide beyond 230 m; anything past the fog hides. Faces are wound from their normals, so a shape can't come out inside-out. A box's `faces`/`sides` letters are in the lot's frame (`n` = front) | kitInit, frame, box, cbox, flat, sign, gable, cyl, disc, slab, kitFinish, updateCity, cityLights, SIGN_LIST |
| `city-designs.js` | — | the building designs, drawn in a lot frame (front faces the street): office tower, glass tower, apartment, storefront, cafe, convenience store, house, modern house, warehouse, hotel, parking garage, bank; plus whole-block landmarks and yard props (trailers, containers, cones, barriers, billboards). Every design adds its own colliders (marked `city`) and minimap footprints | officeTower, glassTower, apartment, storefront, cafe, convenience, house, modernHouse, warehouse, hotel, parkingGarage, bank |
| `city-districts.js` | — | which designs go on which district block (own seeded random, so the city is the same every time), and how a block is split into lots (whole, halves facing two streets, quarters facing their corner streets) | fillBlock, resetCityRng |
| `human-model.js` | — | the player character's shapes (players only; pedestrians keep their simple instanced boxes): rounded torso per build (male / female), neck, deltoids, tapered arms with elbows, hands with fingers and thumb, legs with knees and calves, a real head shape with jaw, chin and ears, eyes, lids, brows, nose, lips; facial hair; 14 hair styles cut along real hairlines; cartoon hair with swirling locks and painted shine (`paintHair`; plain cut under hats); cap, beanie, beret, headband; tee, long sleeve, tank, hoodie, open jacket over a tee; pants, shorts; sneakers, boots. Geometries are built once and shared by every player (marked `userData.shared`, so `disposeGroup` skips them). Two looks (Dec 14): NEW takes each shape from the Blender model (`player-model.js`) under the same key, CLASSIC builds it in code; `setHumanMode`, `BUILDS`, `HEAD_S`, `faceTargets` | torsoGeo, jacketGeo, headGeo, faceGeo, hairGeo, hatGeo, facialGeo, ARM, LEG, BUILD, HAIR_STYLES, HATS, HIDES_UNDER_HAT |
| `car-detail.js` | — | the realistic car look on top of the extruded side profile: sculpted body width (sill tuck, shoulder roll, tapered nose and tail), tumblehome glass, crease-aware smooth shading that survives dents, and the detail kit (lamp housings, framed grille with badge, lower intake with fog lights, diffuser, spoiler lip, door seams and handles, mirrors on stalks, pillars, wipers, antenna, a dashboard inside), merged per material | bodyDetails, bodyForm, glassForm, cabinGeo, creaseNormals, reshade, densify, sculpt |
| `waypoint.js` | — | map waypoint: shortest driving route along the road graph (one-way restrictions apply), kept current every 0.3 s (trimmed as you go, re-planned only when you leave it), arrival, the light column at the spot, drawing on the minimap and the full map; local to each player, never sent online | planRoute, setWaypoint, clearWaypoint, updateWaypoint, drawWaypointMini, drawWaypointBig |
| `chain-boom.js` | — | chain explosions (priority edit P3): every explosion (`explodeAt` calls `afterBoom`) sets off the cars, traffic, police helicopters, explosive barrels and gas pumps within `CHAIN.r` one after another with a short delay, under caps (links waiting, links per window); bullets set off barrels and pumps (`addTracer` calls `shotHazards`); explosions go online with player state (`m.bm`) and a friend's are shown here without chaining | CHAIN, afterBoom, updateChain, shotHazards, peerBooms, takeBooms |
| `glass-break.js` | — | stage 15.5 breakable windows: per-car copies of glass geometry split into panes on first hit; `shootGlass` (bullets, from `applyHit` and NPC fire), `crashGlass` (hard crashes and blasts, from `damageVehicle`), `shatterAll` (wreck), `restoreGlass` (repair); falling instanced shards; `sfxGlass` | glassOf, splitPanes, shootGlass, crashGlass, shatterAll, restoreGlass, breakPane, warmGlass, stepShards, isGlassMat |
| `traffic-glass.js` | — | stage 15.5b breakable traffic windows: per-shape glass cut into 4 zone instanced meshes (whole-glass mesh kept for intact cars), slot bitmask `t.glassZ`; hooks from `renderTraffic`/`init`/`spawnTraffic` (07), `applyHit` (18), `startJack`/`returnToTraffic` (09); own shard pool | initTrafficGlass, glassBegin, glassPut, glassEnd, glassBoxGone, shootTrafficGlass, trafficGlass, setTrafficGlass, glassToVehicle, glassFromVehicle, splitZones |
| `damage-look.js` | — | stage 15.1 damage stages read from health (clean, light, moderate, heavy, critical, destroyed): scratched paint, cracked glass (one shared cracked copy per window material), headlamps out, burnt shell with sooty glass; called from `vehicleFx` every frame, works on friends' cars from their synced health; `resetDamageLook` on repair; `warmDamageLook` compiles the glass behind the loading screen | STAGES, damageStage, updateDamageLook, resetDamageLook, crackedOf, sootyOf, warmDamageLook |
| `cop-targets.js` | — | shared-world police (priority edit P6): the wanted list (me and friends online with stars, `m.ws`), the target rule every police car and officer uses (`pickTarget`: distance minus 12 m a star, minus 8 m for its own player, plus 3 m per unit already on that player; held 6 s and switched only for a 12 m better score), shots and cuffs on a friend sent to their game (`copfire`, `bust`), and friends' police counting as watching me | COPTEAM, refreshTargets, pickTarget, remoteTarget, copFireRemote, copBustRemote, copNetMsg, friendsCopsSee |
| `net-rockets.js` | — | rockets online: my rockets in the air go out with player state (`m.rq`: id, position, velocity); a friend's are drawn here with trail and launch sound, moved along between updates and eased onto each one, hit nothing here, and vanish when the id stops (the blast arrives as `m.bm`) | NETROCKET, rocketsOut, peerRockets, updateNetRockets |
| `player-model.js` | — | Blender-made people: reads the compact packed `models/players.glb.js` (body, head, face, hands, clothes, shoes; 45 parts) and hands each part to `human-model.js` by its cache key; the face target points and head scale come with it (`playerModelMeta`). Source: `tools/blender/players.py` | readPlayersGLB, blenderPart, blenderKeys, playerModelMeta, playerModelStats |
| `car-model.js` | — | Blender-made car models: the Ayan GT, the sedan body (sedans, taxis, police), the SUV, supercar and van bodies, and the box truck, city bus, ambulance and fire truck (`tools/blender/heavy_kit.py`). `lodParts` gives the far-away versions (about 900 triangles, `tools/blender/lod.py`) used for parked cars. Reads each packed .glb (`models/<name>.glb.js`, base64 so it's there at start-up) with its own small reader, dresses a car built by `buildOwnCar` / `buildFromTraffic` with it (body that dents, glasshouse, trim, lamps, plates, door skins on the same hinges, rims and tyres) and keeps the classic code-built parts hidden on the car, so Settings > Graphics > Car model switches NEW / CLASSIC live (`syncCarModels` in `04-vehicles.js`, `syncTrafficModels` in `07-traffic.js`, both called from `35-step.js`). `trafficParts` gives instanced traffic its parts split by material; `liftWithRoof` keeps roof gear on the roof on show. Each mode has its own seat-fit key. Source: `tools/blender/` | readGLB, MODELS, MODEL_OF, carModel, gtModel, dressCar, dressGT, setCarMode, setGTMode, liftWithRoof, trafficParts, topAt, GT_WHEEL_X |
| `look-studio.js` | — | fitting-room light for the customizer preview: while the character tab or a style shop is open, your own character's materials get a soft fill (emissive) and a colour rescale worked out from the scene's hemi and sun/moon light and the ACES tone curve, so each part shows on screen at its swatch colour at any time of day or indoors; sky reflections off. Everything goes back when the preview closes. Online players are untouched | lookStudio, studioLightLevel, toneMap, untoneMap |
| `seat-fit.js` | — | fits every seat so whoever sits there stays fully inside the vehicle (recline, lower, slide, leg angle), cached per design | FIT, seatFit, doorSeat, seatPokesOut, pointsOutside |

Files `35a`–`35e` have no `init()`: they are the parts of the per-frame `step()` in `35-step.js`.

## Rule: nobody pokes out of a vehicle

Nobody sitting in any vehicle may poke out of it: no head or hair through the roof, no shoulder through the glass, no feet through the floor or wheel arches, no hands through the windscreen.
- Seats are not placed by hand. `doorSeat(v, door)` (driver) and `seatLocal(v, k)` in `25-passengers.js` (passengers) go through `seat-fit.js`, which tests the seated person against the vehicle's real meshes and reclines, lowers or slides the seat, and picks a leg angle, until everything is inside. Renderers apply the result (`seatRec`, `seatLeg`) in `35b-step-people.js`, `08-peds.js` and `31-online-sync.js`.
- The probes in `seat-fit.js` cover every hair style, hat, beard and the shades from `human-model.js`. **If you add a bigger look, add its shape to `PROBES`.** If you change the seated pose (arm, leg or head angles), change `seat-fit.js` to match.
- A back seat nobody can fit in is simply not offered (`rideSeats`). Driver seats must always fit.
- **Before pushing a new or changed vehicle, character look or seated pose, run `npm run check:fit`, `npm run check:rig`, `npm run check:bail`, `npm run check:dive`, `npm run check:law`, `npm run check:heli`, `npm run check:cops`, `npm run check:cars`, `npm run check:waypoint`, `npm run check:audio`, `npm run check:chase`, `npm run check:look`, `npm run check:wrestle`, `npm run check:city` and `npm run check:entry` (or all at once: `npm run check:all`).** (`check:bail` also covers bailing out at speed and the passenger-side slide; `check:dive` covers skydiving speeds, the auto parachute and landings.) All of them run before every deploy, and a failure stops the deploy. `check:fit` tests every seat of every vehicle with the probes; `check:rig` puts the real character in every car through the door animation with each big look and checks every vertex. If one fails, make the cabin bigger (roof height, floor, wheel tubs), don't hide the check.
- Car interiors (`interior.js`) are visual only and placed from the seat fits; keep them inside the body (`check:fit` tests them).
- `scripts/headless.mjs` boots the real game modules in Node (stub DOM + WebGL), for checks like these.

## Changelog

- 2026-12-21 04:43Z R63.1 live 3c74913. Meridian Job crew roles and police escalation. E picks a preference. The host assigns unique roles, coordinates backup and keeps assignments on crew retries.

- 2026-12-21 00:30Z R62.2 live d21d216. Press I as a crew passenger to request the wheel. Stop or land and press I to approve. The other riders retain their seats.

- 2026-12-21 00:10Z R62.1 live d01d544. U offers a GPS destination to the crew driver. U accepts for 15 seconds. A new roadblock alerts crew in the same car.

- 2026-12-20 21:45Z R61 live d06a2f4. Free-roam crew revives via private health messages with local injury and proximity checks. Hold J to revive, E to recover the dropped weapon.

- 2026-12-20 21:21Z R79–81 live adef43a. Breakwater Run sprint, Neon Exchange and Summit Pass circuits. Host selects with brackets, shared readiness resets, drivers choose their own car. Track gates follow actual distances.

- 2026-12-20 16:47Z R77–78 live 9078ad1. Shared Race HQ grid, synchronized readiness, individual car choices, original car restored.

- 2026-12-20 16:23Z R60.4 live d9a496c. Ordinary crew lobbies start together and offer unanimous retry. Custom ready rooms and role games retain existing rules.

- 2026-12-20 16:08Z R60.3 live 076c2a8. Compact display with crew health, shared pins and activity objectives.

- 2026-12-20 15:50Z R60.2 live 52b55b4. Optional shared GPS destinations with routes from each player’s location.

- 2026-12-20 15:26Z R60.1 live 91a93f0. Online menu crew invitations, health and leadership transfer.

- 2026-12-20 15:04Z 17.5 live fe3a6a8. Restored speed lift, subtle acceleration and braking, smoother impact shake, descent follow and result framing.

- 2026-12-20 05:37Z 17.4 live 02a929e. Visual effects.

- 2026-12-20 05:01Z 17.3 live dedc624. Smooth peer motion under latency.

- 2026-12-20 04:46Z 17.2 live 2f35761. Reduce bloom work under sustained load in Auto mode.

- 2026-12-20 04:27Z 17.1 live 67300ca. Simpler distant traffic wheels with full detail near the camera.

- 2026-12-20 03:53Z 16.5 live b4fb0fe. Three-player vehicle and foot separation in confined gaps.

- 2026-12-20 03:36Z 16.4 live 0acfe9b. Prevent stuck or dropped simultaneous keyboard inputs.

- 2026-12-20 03:18Z 16.3 live 68bbecf. Dispose private teammate shirt and tread textures on disconnect and vehicle change.

- 2026-12-19 23:50Z 16.2 live 55a73d7. Spatial culling of static terrain without altering the driving surface.

- 2026-12-19 23:31Z 16.1 live ab3883f. Optional F3 display for frame times, CPU work, draw counts, ping and populations.

- 2026-12-19 23:02Z 21.4 live d7a5a86. Two-lane pistol challenge beside the first gun shop, individual points and shared goal. Practice shot hook in playerFire.

- 2026-12-19 22:11Z R58 live aacbb1a. Surface motion in Classic and Ultra, impact crowns, swimmer rings and curved wakes from local and online boats in one bounded batch.

- 2026-12-19 21:49Z 21.3 live 2873075. Aurora Casino on Casino Row, private blackjack and slots with temporary practice chips. Traffic yields before crossing occupied turns.

- 2026-12-19 17:48Z 21.1 and 21.2 live 1f4e6da. Car sumo at Stunt Park, drag at beach parking. Temporary offshore decks, shared activity manager, vehicle physics and peer contact.

- 2026-12-19 17:27Z 29.4 live a8b6bd8. Waterfront destinations and food GPS filter, beach cottages, boardwalk and picnic shelters. Existing city batches, paths and counter visits.

- 2026-12-19 16:53Z R51 live 689e601. Dry road reinforcements use multiple approaches, including Sunset Heights and docks dispatch points. Five stars brings one armored unit with turret synchronization. No extra buildings.

- 2026-12-19 05:05Z 28.4 live b81cbec. Coast Guard launches use the existing wanted system and boat physics, with optional cg police snapshots. Wrecks flood and settle on the bed.

- 2026-12-19 04:24Z 28.3 and R8 live f6dfd72. Board a friend’s boat with F, stand and sit with Space. Crew position in hull coordinates extends rd. Optional pitch, heel and berth on v. Marine sound uses bounded Web Audio voices.

- 2026-12-19 03:36Z R53 and R57 live 96e9707. iamgod switches the health pool to 1,000 HP with proportional damage retained on toggle. Unlimited weapon cycling includes the launcher. floatywheels folds the wheel groups, supports a driver on the water and shares a single optional flag with online peers.

- 2026-12-19 03:04Z R52 live 129c747. Both gun shop signs now clear the lintel, roof lip and posts. check:ammo casts 225 rays at each store from three distances and three angles.

- 2026-12-18 23:30Z R54–56 live 66b586a. Menu input now retains twelve characters. Free-roam codes spawn an armored Apex R supercar with nitro, clear heat and witness reports, or return direct online gunshots with a one-use receipt matched to a recent hit on that peer.

- 2026-12-18 22:36Z R50 live 29798ee. Corner hydrants break on vehicle contact. An independent probe uses the vehicle sweep without transferring an impact impulse. Both mesh levels and the solid switch off. Up to three five-second sprays use the existing particle pool. Current online peers receive one direct message per hit. Later joiners do not receive previous hits.

- 2026-12-18 22:18Z 20.4 live 1b83245. Emergency vehicles follow roads until a clear short approach and use the handbrake during treatment. Dispatch limits incidents to one per role. Dry exits, shoreline recovery, elevated hoses and cancellation cleanup are covered by the response logic.

- 2026-12-18 21:59Z 20.3 live 1f0e5cc. Police brake for bends, search around actual last sightings and park occasional roadblocks on dry roads at four or five stars. Shoreline guards remain active.

- 2026-12-18 20:50Z 29.5 live cb5e61b. All three roundabouts have gardens, 141 level pedestrian crossing approaches are marked, and hidden render groups and shoreline planning cost less. 29.4 waits for coast work.

- 2026-12-18 20:31Z R49 live 601533b. Online vehicles and players separate on contact. Clients send strafe motion, limit prediction and skip queued traffic snapshots. Auto rendering reduces passes under sustained load. See docs/handoff/online-performance.md.

- Dec 18 R48 removed tracked Blender bytecode and stale reference images. Branch recovery list in docs/collab/deleted-branches.md.

- 2026-12-18 16:04Z 29.3 live f3ac2b0. Neon Mile has 11 new storefronts with lit marquees. The Docks have four warehouses and seven open freight passages. These are decorative exteriors batched with existing city geometry.

- 2026-12-18 15:32Z R33 live 50fac4b. Apex Coffee and Split Time Tires at Race HQ receive daytime customers. The café stays lit and open at night. The race start, driveway and parking remain open. The counters are scenery with pedestrian visits only.

- 2026-12-18 15:16Z R41–47 live 15af077. Mirror Lake bridge ramps, island launch, traffic queues, moving shadows, dry boat interiors, shoreline pursuits, searchable GPS symbols and directional NPC strides. See docs/handoff/stage-28.md.

- 2026-12-18 03:15Z R34–40 live f269455. Shared Cinder Yard lobby and compact combat HUD, repaired sidewalk winding, garage sightline, moving boat jump, instant driving GPS and adaptive rendering. See docs/handoff/priority.md.

- 2026-12-17 22:29Z Sunset Heights live d3a8212. Converted 10 older homes to 31 townhouses on Meridian Avenue, Orchard Court and Sunset Boulevard. Shared front gardens leave all 85 tested routes open, including each new front door.

- 2026-12-17 22:12Z 29.2 Residential live e8b1901. Added 21 plots including parks, townhouse rows and villas, plus yards for 37 existing homes. All 64 access tests and the B19 rebound passed, Cinder Yard clearance preserved. See docs/handoff/stage-29.md.

- 2026-12-17 21:58Z 29.1 Downtown live f336042. Added 17 buildings and 6 pocket plazas, protected Cinder Yard and kept functional sites clear. B19 skatepark backstops and trim pass the seed 7 replay and city geometry checks. Recovery in docs/handoff/stage-29.md.

- 2026-12-17 21:44Z B22–26 live 28c66d9. Clear bridge approaches, bank grading, deck-aware street traffic and chase camera, shore guards, curb faces, local paving depth order and shared water map. Ordinary pedestrian routes stay ashore. Headless coverage in check:roadclear. Visual playtest pending. See docs/handoff/road-clearance.md.

### Dec 17, 2026 (30.4, Cinder Yard, 62c8cba)
- Expanded capacity after headless testing with 7 simulated peers, one host and 8 rivals. Check
  `check:dmcapacity` for the measured scope and thresholds. Sixteen separate hidden starts. Same-side
  team spawns alternate ends. Reuse target records and cover routes. Stagger initial AI scans.
  Real devices, browser rendering and internet latency remain unmeasured.

### Dec 17, 2026 (30.3, Cinder Yard, df472b2)
- Added six routes, bridge supplies, weathered yard surfaces, distinct metal impacts, bot resupply,
  aiming and reload poses. Team and solo standings include kills, deaths, round wins and top scorers.
  The shared activity results card can now be customized. See `check:dmyard`.
- Kept equal loadouts, the protected fixed viewpoint and existing footstep audio. Deferred assists,
  extra dynamic lighting, smoke and camera switching to keep rendering and synchronization simple.
  Static markings replace separate stripe meshes. Verified headlessly, no human gameplay test.

### Dec 17, 2026 (30.2, Cinder Yard, 060fe31)
- The host sets rounds, timer, bots, teams and friendly fire at the gate. Guests opt in and ready up.
  Free-for-all, team elimination and cooperative play share the same rounds, damage checks, host pickup grants
  and scores. No new server or dependency. A lost match owner ends the match safely. Up to eight humans or
  eight bots, capped at twelve combined pending phase 4. See `check:dmteams` and `docs/handoff/deathmatch.md`.

### Dec 17, 2026 (30.1, Cinder Yard, 9000c48)
- E selects bot count and Backspace changes difficulty at the east pad. Auto preserves four fighters.
  Host-controlled rivals check each shot from the muzzle, look for cover while reloading, search the last
  visible position and use the stairs and tower. Members receive elevation and clothing colors.
- Simplifications for performance: shared pedestrian pool, simple low-wall traversal without hand planting,
  approximate rival gunfire locations. No new geometry or libraries. Four human slots until larger tests.
  Gates `check:dmai`, `check:deathmatch`. See `docs/handoff/deathmatch.md`.

### Dec 15, 2026 (R23: natural posture and running from real motion capture, Claude B-gait)
- Last good `main` before this: `64c5cc6`.
- Idle, walk, jog and sprint now play CC0 motion capture (Quaternius Universal Animation Library) baked onto the rig
  (`tools/mocap/bake.mjs` -> `game/models/mocap-cycles.js`); `game/gait.js` rewritten (same exports) to blend it by
  speed with planted feet, an exact leg solve, heel rise and toe lead, and body weight from the fat/muscle sliders
  (wider stance and track, arms out, more sway, lower step when heavy; flared arms when muscular).
- Shared edits: `35b-step-people.js` (aim calms the chest, old sprint lean and most of idleLife gone), `31-online-sync.js`
  (peers get the same gait, crouch and aim), `stance.js` (shoes roll heel to toe while moving).
- New gate `check:mocap` (in check:all). Handoff: `docs/handoff/gait.md`. Credits: `assets/models/CREDITS-motion.md`.

### Dec 15, 2026 (R24: street people on player bodies, fight or flight, Claude B)
- Last good `main` before this: see LOG.md MERGE line for b/npcs-crowd.
- `game/npc-crowd.js`: the nearest 10 street people (within 40 m) are drawn on the player rig (classic, new or BASE),
  random man or woman, plain everyday clothes from the free set (at most one small extra), cops in uniform; about 1 in 11 carry a
  handgun in a right thigh holster (`holsters.js`), drawn when they fight. Box parts hidden under the rig.
- `game/npc-fof.js`: fight or flight (`FOF`, fight 0.66 when shot at); new ped state `cover`: sprint (7.2 m/s) to a
  spot hidden from the shooter, crouch, armed fighters peek and shoot back, unarmed ones charge when close.
- Hooks in `18-combat-core.js` (provoke, shotsHeard), `23-online.js` (a friend's shot), `35c-step-world.js`.
  Check: `check:npccrowd`. Handoff: `docs/handoff/npcs.md`.

### Dec 15, 2026 (R22: two-handed battle axe, Claude B)
- New melee weapon `axe` (BATTLE AXE): free in the weapons store, taking it puts it in your hands. Big slow swing
  (1.12 s, lands at 0.5 s, 48 damage, 2.5 m reach) floors peds and shoves them; in online play a hit sends `rg: 1` and
  the target goes into the bail tumble, pushed a few metres away. Faint blue edge glow, brighter in a swing.
- Model, swing clip and sounds are CC0 (Quaternius, Kenney), baked by `tools/axe/`; credits in
  `assets/models/CREDITS-axe.md`. Code in `src/game/axe.js`, hooks in 16, 18, 19, 23, 31 and 35b. Bail tumble toned
  down (`TUMBLE` in `16-onfoot-falls.js`). Gate: `check:axe`. Handoff: `docs/handoff/axe.md`.
### Dec 15, 2026 (R19b: weapons store signs in the tactical design family, Claude B)
- Follows `docs/design-language.md` section 3 (store + deathmatch): the street signs, the EVERYTHING FREE boards and
  FREE tags in `game/gunshop.js` are bone `#ECE8DC` on olive `#3B4030` with a coyote-tan `#C8B48A` rule, upright
  Inter caps, no neon glow (text shrinks to fit its board); the entry ring is tan. Signs only (Sir); the store menu
  restyle waits on `b/gunshop-style`.

### Dec 15, 2026 (R19: weapons store army makeover, second store ready, Claude B)
- Last good `main` before this: `84bffec`.
- 3INCH PUNISHER (`game/gunshop.js`) can stand at more than one place: `buildGunShop(placeId)` builds the same store
  (shell, interior room "guns", "guns2", ..., ring, colliders) at any place from `world-sites.js`; `GUNSHOPS` lists
  them, `GUNSHOP` stays the first (map label, GPS, checks); `nearGunRing` / `inGunShop` cover every store.
- Army look: real CC0 props from Kenney (Blaster Kit gun cases and range targets, Space Kit drums on a pallet,
  single drums and a generator), baked by `tools/gunshop-props/bake.mjs` into `game/models/gunshop-props.js` and
  repainted olive drab / tan on one shared palette material (credits: `assets/models/CREDITS-gunshop.md`). Olive
  painted block walls, woodland camo on the counter, islands, rack, display panels and the awning, a camo net valance
  across the room (those three textures drawn in code), army-coloured ammo boxes, olive floor runner.
- Brighter: four white ceiling strips (was two red-trimmed), white light lines in place of the red, lit walls and a
  light concrete ceiling, stronger floor light pools. Room budget: 19 meshes, 19.7k tris (budget 26 / 20k).

### Dec 15, 2026 (R18: Ayan Autos spotlight, MATTE as a satin wrap, Claude B)
- New `game/garage-spot.js`: a showroom spotlight on your car while the Ayan Autos menu is open (1 line in
  `renderFrame`); `car-style.js` MATTE is now a satin vinyl wrap (roughness 0.46, soft clear coat). Gate
  `check:carstyle` (sections 1 and 7). Notes: `docs/handoff/stage-15.md`.

### Dec 15, 2026 (R14: weapons store decked out, everything free, Claude B)
- Last good `main` before this: `383b5db`.
- 3INCH PUNISHER (`game/gunshop.js`, `ui/GunShopMenu.jsx`): every gun and ammo box is free (price 0, no cash check, the
  wallet is never touched); new TAKE EVERYTHING (`takeAll`: every gun, loaded, ammo filled to the cap). Ring prompt
  "TAKE FREE GUNS AND AMMO" (1 line in `35b-step-people.js`).
- Fit-out in the same "guns" room (22 meshes, 12.4k tris, budget 26 / 20k): two lit glass display islands with a
  featured gun on posts and track lights, long guns over both ammo shelves, handgun pegboards on the front wall,
  free ammo crates at the counter ends, "EVERYTHING FREE" neon inside and in the windows, FREE tags, a FREE A-frame
  by the door. Guns are drawn with `buildWeapon`, so new gun models appear on their own.
- Gate: `check:ammo` section 5 now checks the free rules (take with $0, cash untouched, TAKE EVERYTHING, price 0).

### Dec 15, 2026 (stage 15.1: damage stages, Claude B)
- Damage now shows step by step as health drops (`damage-look.js`): light = scratched, duller paint; moderate = cracked
  windows (crack texture); heavy = every headlamp out, plus the existing smoke; critical (under 15) = small flames
  under the bonnet before the real fire; destroyed = matte burnt paint and sooty glass. Hard hits (over 12) throw
  sparks. Repair puts it all back. Read from health alone, so friends see the same stage online with no new messages.
- Gate `check:damagelook` (every car design through every stage, repair, snapshot health, shared glass untouched).
- Not done: flat tyres outside races (only the race skin has squashable wheels), traffic cars (instanced) keep the
  existing darkening tint only.

### Dec 15, 2026 (stage 15.2: vehicle sound gaps, Claude B)
- `37-audio.js`: friends' cars online now get an engine voice (the two nearest-car voices take `remoteVehs` too, a
  friend's car a little ahead of a stranger's); a soft gearbox clunk on every upshift; sports, super, bike and muscle
  engines pop on a shift and crackle when you lift off at speed; getting out switches the engine off (a shudder, then
  hot metal ticking; not after a wreck or WASTED); the tyre loop is zeroed with the engine, so it can't stay on.
- New `muscle` engine profile (deep, lumpy V8). A car picks a profile with `spec.sound` (for the stage 15.4 cars);
  otherwise mass and top speed decide as before.
- `audio-synth.js`: `exhaustPop`, `gearClunk`, `engineOff`. Gate `check:vehsound`.

### Dec 15, 2026 (stage 15.5b: traffic car windows break, Claude B)
- The instanced traffic cars' windows break when shot too (`traffic-glass.js`, new): each traffic shape's glass mesh
  is cut into four zones (windscreen, rear, each side); a bullet breaks the zone its ray meets, with shards and the
  glass sound. Whole-glass cars stay on the one glass mesh per shape; only cars with broken glass draw from the zone
  meshes. Wrecks draw no glass, a fresh car in the slot has whole glass, carjacking carries the broken windows to the
  drivable car and back. The traffic hit box (`rayHit`) now sits at the car's height on the new map's hills.
  Local only online. Gate `check:trafficglass`.

### Dec 15, 2026 (stage 15.5: breakable car windows, Claude B)
- Each window of a full vehicle shatters on its own: bullets break the pane they hit (yours and NPCs'), hard crashes
  and blasts break the panes nearest the hit, a wreck loses all its glass, repair restores it (`glass-break.js`).
  Shards fall and lie on the road a few seconds; new glass sound. Instanced traffic and online sync not covered.
  Gate `check:glassbreak`.

### Dec 15, 2026 (stage 15.3: Ayan Autos customization, Claude B)
- Ayan Autos now has paint finishes (gloss, metallic, matte), window tint (light, dark, limo), spoilers (lip, wing,
  GT wing; sports cars only, sat on each car's own rear deck), a bounded handling upgrade (up to +15% grip) and more
  rim and neon colours. New module `car-style.js`; `17-garage-style.js` and `GarageMenu.jsx` call it.
- Damage wears from the chosen finish and repair restores it; tinted glass still cracks (`damage-look.js` tint cache).
- Friends see your look online (one packed number, `lk`); your own car's paint, look and upgrades are saved in the
  browser. Races are unchanged (their own physics). Gate `check:carstyle`.

### Dec 14, 2026 (passengers aim out of their own window only)
- A passenger could turn and aim a full 360° in the seat. Now the aim, the shot, the body turn, the camera while
  aiming and what friends see are held to the seat's own side (8° to 172° off the nose, small up/down limits; a
  bike's pillion either side but not through the rider). ride-aim.js `PASS` / `clampRideYaw` / `clampRidePoint`,
  `rideSide` / `clampRideAt` in 25-passengers.js. Body turn max 115° (was 145°). Gate: check:seats part 5c.
  Notes: docs/handoff/p5-seats.md.

### Dec 14, 2026 (sound smooth while moving)
- Last good `main` before this: `e624cae`.
- **Audio**: music schedules 0.5 s ahead and skips a step whose moment has passed (`audio-music.js`; a stalled frame used to play them all at once, late); `set()` in `37-audio.js` skips a target the same as the last one (1,200-1,800 automation events a second down to about 90-660); `latencyHint: "balanced"`. Gate `check:audioflow`. Details: `docs/handoff/stage-18.md`.

### Dec 14, 2026 (customizer colours and drag to turn)
- Last good `main` before this: `e624cae`.
- The customizer showed colours darker than their swatches at night and inside shops: the colours were right, but the
  only light on you there was the dim blue night sky, the moon and the sky reflection. New `look-studio.js`: while the
  preview is open your character gets a fitting-room light so skin, hair, eyes, clothes, shoes and hats read like
  their swatches (worst gap 0.055 over 192 views at night, dusk and noon). Restored on close; nothing changes in play.
- Drag the character to turn it (beside the panel, in Settings > Character and in the style shops). The slow
  auto-turn stays, waits 2.5 s after a drag and eases back in. A click without a drag still closes as before.
  `21-graphics.js` `previewGrab`/`previewTurn`. Gate: check:swatch. Notes: docs/handoff/look-studio.md.

### Dec 14, 2026 (ramp edge launch fix)
- Last good `main` before this: `79b6a5a`.
- Hitting the side of a ramp or the edge of a raised deck could shoot a car straight into the sky: the ground-follow
  climb speed (ground rise / dt) had no cap outside races, so a 1 m jump in one frame became 60 m/s up. New
  `rampEdge` in 34-vehicle-physics.js: a rise steeper than any ramp is an edge the car gets onto with a small hop
  (up to 1.1 m as before, a jolt above 0.3 m), landings never add upward speed, and climbs are capped by speed.
  Ramp jumps unchanged. Gate: check:rampedge. Notes: docs/handoff/ramp-edge.md.

### Dec 14, 2026 (realistic hair)
- Last good `main` before this: `99253d7`.
- In the NEW character look, hair without a hat is realistic: it grows out of the scalp with a soft hairline (and
  sideburns on men), clumps of strands swirl from the crown, long hair has layered ends, curls, buns and braids are
  wound coils, with baked strand shading and a thin highlight. Same 14 styles and cut edges, so the face stays clear;
  under a hat it's the plain cut as before; CLASSIC keeps the cartoon hair. One mesh as before (no extra draw calls),
  2,700 to 6,800 triangles per style. `human-model.js` `realHair`. Gate `check:players` part 6 and `check:look`.
  docs/handoff/blender-players.md.

### Dec 14, 2026 (smooth start: loading screen until the game is warm)
- The first seconds were slow because the start-up warm-up (raceway, seat fitting, shaders) ran while you could
  already play, things first seen were built and uploaded mid-play, and those slow frames made the dynamic
  resolution drop. Now a loading screen (DriftDistrict.jsx) covers the warm-up, the game starts only once it's done
  (`boot.ready` in ctx.js, checked in 33-input-handlers), the warm-up also sends every texture and draws one full
  frame, and the resolution history is reset after loading. Gate `check:start`. docs/handoff/smooth-start.md.

### Dec 14, 2026 (realistic Blender players)
- Last good `main` before this: `06ca3a9`.
- **Everyone on foot built by `makeHuman` (you, friends, remote cops, wrestlers) is now modelled in Blender**
  (`tools/blender/players.py`, packed by `pack-players.mjs`): real proportions, a sculpted face with lidded eyes, nose,
  lips, brows and ears, hands with fingers, shirts, jackets, hoodies with a hood and pocket, jeans, joggers with ribbed
  cuffs, shorts, sneakers with laces and tread, boots. Ambient occlusion baked into vertex colours.
- Physics unchanged: same joints, same foot height, same animation; arms sit narrower (`BUILDS.new`). Hair, hats and
  beards stay code-built (scaled with the head by `rig.headS`).
- Settings > Graphics > Character model: NEW / CLASSIC (`charModel`, `setCharModel`, `syncCharModels` in `35-step.js`).
- Cost: about 28k to 30k triangles per person (classic about 9k), same draw calls; the download grows by about 320 KB
  (brotli; the game keeps a compact copy, `tools/blender/compact-players.mjs`), read at start-up in about 15 ms.
- New gate `check:players`; `check:look` runs on both looks. Details: docs/handoff/blender-players.md.

### Dec 14, 2026 (SWEENEY JEANS renamed SYDNEY SWEENEY JEANS)
- The style studio's display name is one constant, `STYLE_NAME` in 01-city-layout.js, now "SYDNEY SWEENEY JEANS"
  (owner's pick). Sign, door arch, map, GPS, zone banner, billboard and customizer title all read it. Internal ids
  stay `style` / `blonde`, so saves are unchanged. check:interiors checks every user and that no copy of a name is left.

### Dec 14, 2026 (FEEL BLONDE renamed SWEENEY JEANS)
- The style studio's name on its sign, door arch, map, GPS, zone banner, city sign atlas and menu title is SWEENEY
  JEANS (owner's pick). Internal ids stay `style` / `blonde`, so saves and checks are unchanged.

### Dec 14, 2026 (first-person interior fix)
- First person at the wheel looks almost level (`FP_PITCH`), so the dash and wheel sit low; shaped cars get a dark
  inside lining (`fpInner` in `interior.js`, back faces of the body, only while you sit in first person) so the roof,
  A-pillars and door tops show from inside; bike and helicopter first person is from your own eyes with your head
  hidden. `check:cockpit` checks the central view cone, the dash height and the closed cabin (both Ayan GT bodies,
  bikes, helicopter). Review renders: `scripts/fp-shot.mjs`. See `docs/handoff/stage-13.md` part 5.

### Dec 14, 2026 (P8 open rooms list in Online)
- Last good `main` before this: `2bc8eaa`.
- **Open rooms**: the Online menu lists public rooms (host, players/8, JOIN / FULL) from `GET /lobby`; new rooms are public by default and the host can switch to private (code only). New `Lobby` Durable Object (`worker/index.js`, migration `v2` in `wrangler.toml`); rooms report on join, leave, switch and a 5-minute alarm; entries unheard for 11 min drop. Touches the shared online files lightly: `23-online.js` (`netJoin` pub param, `net.pub`, `netSetPub`), `22-game-api.js`. `check:wrnet` (wrestling lane, not in check:all) gets an in-memory `storage` in its fake room, since rooms now keep their privacy in storage. Gate `check:lobby`. Details: `docs/handoff/stage-18.md`.

### Dec 14, 2026 (chain explosions for every car, rockets online)
- **Chain explosions cover every regular vehicle**: parked cars and bikes, traffic, police cars and helicopters, your own parked car, and friends' parked cars and police online (sent as a car hit, so they blow in their game). A car someone is sitting in (yours or a friend's) is left out of the chain and takes the normal blast damage instead, so nobody dies instantly from a chain; it can still catch fire and blow 15 s later. Race cars mid-race and cars stored in a garage stay out too. Same caps. `check:chain` adds a bike, a friend's parked car, and checks that a driven car isn't chained.
- **Rockets online** (new `net-rockets.js`): friends now see each other's rockets from the launcher and from helicopter and vehicle missiles fly (with smoke trail, glow and launch sound), and the blasts (`m.bm`, from P3) where they land. Hits stay decided by the shooter's game. Touched `10-damage-explosions.js` (one line) and `23-online.js` (send `m.rq`, receive). Gate `check:netrocket`.

### Dec 14, 2026 (priority edit P6: shared-world wanted)
- **One clear rule for who the police go after online.** Before, each player's police only ever chased their own player, so with two friends wanted the cops split and seemed to switch at random. Now every police car and officer picks among all wanted players near it (you, and friends whose stars are above 0, within 90 m): lowest of distance minus 12 m per star, minus 8 m for the player that force was sent for, plus 3 m for each other unit already on that player, so the most wanted and nearest draws the heat and it's shared out. A unit keeps its pick at least 6 s and only switches for a target 12 m better; a friend who loses their stars is dropped at once. Friends with no stars are never targets. Ramming, tailing, stopping distance and when guns come out follow the target's own stars. New `cop-targets.js` (`COPTEAM` tuning).
- **Online sync**: my stars go out with my player state (`m.ws`). An officer of mine shooting a friend sends the hit to their game (`copfire`: same damage as at you, on foot or through their car), cuffing them sends `bust` (it only busts them if they're wanted). A friend's police car with a clear view within 72 m, or a friend's officer within 48 m, counts as watching you, so you can't evade under their noses. Officers getting out of a car start on that car's target.
- **Shared files touched, kept small**: `12-police.js` (`policeInput`, `updateCop`, `deployOfficers` use the unit's target), `14-law-loop.js` (wanted list each frame, deploy and evade checks), `19-melee-npc.js` (`copShoot` takes an optional friend target), `23-online.js` (`m.ws` out, `copNetMsg` in). Offline nothing changes.
- `check:copnet`: offline police only go after you; the rule picks nearest and most wanted and never a friend with no stars or over 90 m away; no switching while a friend paces 10 to 30 m, one switch to a 5-star friend after the hold, dropped when their stars go; a real chase with a 5-star friend next to you sends units after both and hits to the friend, with no unit flipping; a friend's officer hurts and busts you (only while wanted); a friend's police in sight count as watching; stars go out with player state.

### Dec 14, 2026 (stage 27.4: whole-map check)
- `check:map` (scripts/check-map.mjs): two boots must build the identical map (roads, ground, solids, decks,
  scenery), every minigame and GPS place is reachable from the hill and the lake, police reach you there, people stay
  on the ground and out of the lake, and traffic/people counts and map size match before the makeover.
- GPS lists every stage 27 section (`gps.js`); a section names its spot with `gps: [x, z]` in `sectionDefs()`.

### Dec 14, 2026 (stage 27.3: Vista Ridge and Mirror Lake)
- Terrain (`terrain.js`, new): a section can carry a hill, a height grid over its own rectangle built once from fixed numbers (mound, flat top, flat pads, its roads cut and filled in at an even grade, 0 at the rectangle's edge). `groundHeightAt` adds `terrainAt`, so every car, the player, landings and ground tilt follow it; Downtown and every activity spot stay flat. VISTA RIDGE (blocks 6..9 x 0..1): a 6 m hill with a road over the top, five villas with pools on stone terraces, a lookout over Downtown; no traffic on its roads (`noTraffic`), same traffic count. MIRROR LAKE (blocks 0..1 x 0..1): a park with a shallow decorative lake, beach, boulders, pier, benches, trees. Drawn by `nature.js` (new) from `road-draw.js`. A car or person found under a hill is lifted onto it. `check:roads` part 7 covers it; details in `docs/handoff/stage-27.md`.

### Dec 14, 2026 (stage 27.2: Sunset Heights' new streets)
- Three suburb sections (`sections272()` in `road-net.js`): PINE HOLLOW (winding street, side street, cul-de-sac), WILLOW CRESCENT (crescent, T, cul-de-sac), EASTRIDGE (Eastridge Parkway, a long diagonal with two cross streets). New road kinds: junctions part way along a grid road (`split`) and cul-de-sacs (`bulb`: one one-way road out, round the turning circle and back). Traffic's junction moves aim along the lanes where they start and end. Houses line the section streets (`road-draw.js`). `check:roads` covers every section; details in `docs/handoff/stage-27.md`.

### Dec 14, 2026 (stage 27.1: road network and curved roads)
- `road-net.js` (new) holds every road as a graph of junctions and polyline roads; traffic (`07-traffic.js`), online traffic sync, police and ambulance/fire routing (`12-police.js planNext`), GPS (`waypoint.js`), people, the minimap and the street dressing read it instead of assuming the 14 x 14 grid. Map sections (`sectionDefs()`) drop grid junctions/roads and add curved roads; `road-draw.js` draws them and their houses, trees and lamps. The first section, SUNSET BENDS (suburb, blocks 5..6 x 11..12), has an S-bend and a T-junction on the bend. The grid city is otherwise identical (section blocks are built muted so the random city doesn't shift). Gate `check:roads`; `check:laps`, `check:city`, `check:waypoint` updated for sections. Details: `docs/handoff/stage-27.md`.

### Dec 14, 2026 (map edge: the world carries on past the edge)
- Beach, piers and Ferris wheel (south), harbour, cranes and lighthouse (east), hills, forest, pylons (north), desert,
  mesas, turbines, billboard (west), sea to the horizon, headlands at two corners. `map-edge.js`; the striped barrier
  block in `02-city-build.js` is replaced by `buildMapEdge()`. Scenery only: no colliders, the city lane's clamp still
  stops you. Gate `check:edge`. docs/handoff/map-edge.md.

### Dec 14, 2026 (repeatable checks: no more chance failures)
- Last good `main` before this: `ce96423`.
- **Seeded checks**: `scripts/headless.mjs` makes `Math.random` a seeded generator (seed 1, `HEADLESS_SEED=<n>` for another), so CI runs are the same every time. Weak spots found by running the flaky checks on 12 to 44 seeds each, and fixed: `check:garage` parks the test car outside before the walk up the ramp (it was left at the ramp top); wrestling AI: a high-flyer with a full meter no longer stands still waiting to dive on a standing opponent (two phantoms froze); `check:wrestle` waits for the next snapshot for the kick-out bar; police: an officer backing off sidesteps for a clear shot without stepping in toward you (`12-police.js`), and `check:cops` retries the walk-at test if its officer gets knocked down; `check:sounds` clean-up ignores sounds the running game starts during its wait; `check:cockpit` also moves cars left on the street out of the speed-needle run. Full suite passed 3 times side by side.

### Dec 14, 2026 (Blender cars, batch 2: SUV, supercar, van)
- Last good `main` before this: the batch 1 merge.
- **SUVs, supercars and vans now wear Blender-made bodies** (`tools/blender/cars/suv.py`, `super.py`, `van.py`, built by the same kit), driven and in traffic. Original designs: a tall wagon with roof rails and a skid plate; a low mid-engine coupe with a splitter, diffuser and rear wing; a one-box cargo van with a sliding-look side and blank cargo walls. 6,000-6,700 triangles each before wheels (they share the GT's rim and tyre). Same car, same physics, seats, doors, dents, paint and online; NEW/CLASSIC switches them with the rest.
- `check:model` covers all five models and the three new types (switching, seats both sides both modes, dents). Frame cost: about the same as classic (see docs/handoff/blender.md).
- **Smaller models:** the game's copies (`src/game/models/*.glb.js`) are now a compact form of each .glb (`tools/blender/compact.mjs`: delta-coded positions and indices, normals worked out at start-up by `readModel` in `car-model.js`). All five models together: 134 KB brotli, down from about 250 KB; same shapes (`check:model` compares them with the .glb files).

### Dec 14, 2026 (Blender cars, batch 1: the sedan body, police first)
- Last good `main` before this: `bef11b1`.
- **The police cruiser, taxis and sedans now wear a Blender-made sedan body** (`tools/blender/car_kit.py` + `tools/blender/cars/sedan.py`; the kit is the Ayan GT script made generic, a car is a spec file of numbers). Original four-door saloon: grille, fog lamps, lamp pockets, a painted roof with glass front and back, quarter windows, door skins on the game's own hinges, a boot lip and a single tip. 6,426 triangles before wheels; it shares the GT's rim and tyre (scaled to r 0.36, 85% width), so it ships none. Police: white door skins and the light bar on the new roof; taxis: the sign on the new roof (`liftWithRoof`).
- **Instanced traffic too**: `07-traffic.js` keeps both part sets for the sedan shape and swaps them with the setting (`syncTrafficModels`); the new parts are split by material, with instanced head and tail lamps (tails still light per car when it brakes). A carjacked sedan comes out in the same body.
- Settings > Graphics > Car model (NEW / CLASSIC) now switches every Blender car, traffic included, live.
- Cost: +51 KB brotli download (+160 KB raw), read at start-up in a few ms; whole-city scene triangles about the same (1,066k vs 1,067k), traffic shaped bodies 103k -> 117k, step time unchanged. Seats: the same 3 passengers, front seats fit faster (42 ms vs 123 ms). Gate: `check:model` now checks every model and the Sedan, Taxi and Police Cruiser in both modes, plus the traffic swap.

### Dec 14, 2026 (vehicles on F, cars plough through bikes)
- Get in / out of vehicles is F (tap: drive / take a friend's car, hold: ride along); E is "use" (shops, lifts,
  wrestlers); kick / fire moved from F to X. Old saves on the old defaults move over (`migrateCfg` ver 5).
  docs/handoff/p5-seats.md.
- A car hitting a bike ploughs on (loses about 13% of the closing speed), the bike is shoved off spinning and the
  rider is knocked off; same online for guests and friends' bikes. docs/handoff/bike-crash.md.

### Dec 14, 2026 (P4 drive-bys)
- New `src/game/driveby.js` (lean spring, arc clamp, `leanOut` pose with legs held in the footwell, state `DB`).
- 35b `stepDriveAim` (driver aim + lean, passenger lean), `holdGun` driver branch (`oneHandAim`); 20 swaps two-handed
  guns while driving (`pl.drivePrev`), shows the driver's gun while it's up; 19 clamps the driver's shot, kicks the lean.
- 35d: the driver's camera pans at the screen edge while aiming (`DRIVECAM`). 23 sends `ay`/`ap` while driving.
- 31: friends driving a car or bike are now drawn in the driver's seat (`drawDriver`), leaning out when they aim.
- New gate `check:driveby`. Details: docs/handoff/p4-driveby.md.

### Dec 14, 2026 (bike crashes)
- Last good `main` before this: `ca37a68`.
- **Bikes don't fly away.** Shoot a rider off a traffic bike: they come off at about the bike's speed, low over the road; the bike tips onto its side and scrapes to a stop (Coulomb friction, mu 0.55: about 20 m from 54 km/h) instead of rolling on like a free car. Explosions push bikes as if they weighed at least 1.2 (they used to weigh 0.35, so were thrown at up to 40 m/s). A car hitting a ridden bike hard knocks the rider off. New `bike-fall.js`; hooks in `07-traffic.js` (`updateTrafficFree`, car vs traffic) and `10-damage-explosions.js` (`killRider`, `explodeAt`). Gate `check:bikecrash`. Details: `docs/handoff/bike-crash.md`.

### Dec 14, 2026 (P5: E controls, seat counts, passengers aim all round)
- Last good `main` before this: `09f45f3`.
- **Next to a friend at the wheel, a tap of E takes their car and holding E rides along** (online). The tap asks their game to pull them out (`yank`); their game throws them out through the driver's door (`jumpOut`), sends their car home (own car to the spawn, helicopter to its pad, a stolen one out of their world) and answers `yanked` with the car's kind, colour, spot and damage; yours builds the same car and you get in. Not above about 22 km/h, never mid-race. Held 0.35 s it asks for a seat as before. **Seats**: the Ayan GT, supercar, box truck, van and ambulance seat two; other cars four; helicopters three. **Riding along**: A / D (or the mouse at the screen's edge while aiming) turns the camera all round the car, and it drifts back when you stop; aiming turns your body up to 145° in the seat (legs stay put) and the gun arm reaches the rest; friends see the turn and the aim. New `ride-aim.js`; hooks in 04, 09 (a car with no traffic model is disposed, not parked), 23 (`yank`, `yanked`, aim sent while riding), 25, 31, 33 (E down / up), 35, 35b, 35d. Gate `check:seats`. Details: `docs/handoff/p5-seats.md`.

### Dec 14, 2026 (Blender car trial: the Ayan GT)
- Last good `main` before this: `6174dc7`.
- **Your own car, the Ayan GT, is now modelled in Blender** (`tools/blender/ayan_gt.py`, Blender 4.0 run headless; `tools/blender/build.sh` exports and packs it). One smooth lofted fastback body with real door cut lines, door skins on the existing hinges, arches, lamp pockets, intakes, bonnet vents, a closed glasshouse with painted pillars, splitter, skirts, diffuser, twin tips, LED lamps and a full-width tail light bar, plus new 5 twin-spoke rims and tyres. 12,182 triangles and 28 draw calls on the car (the classic body: 14,878 and 41). Packed as `assets/models/ayan-gt.glb` (154 KB, int16 positions, int8 normals) and embedded as base64 in `src/game/models/ayan-gt.glb.js`: the game download grows by about 75 KB (brotli). Read once at start-up in about 40 ms.
- **Old car kept for comparison**: Settings > Graphics > Car model, NEW (default) or CLASSIC, switches live. Physics, doors, paint, damage, seats, online and the cheat are the same in both; only the look changes. Dents only reach the body on show (`10-damage-explosions.js`, one line).
- Seats: all 4 seats fit in the new body (the roof, shoulders, floor and arch inner edges were shaped for the seat-fit probes). Gate: `check:model` (packed model matches the .glb, parts, budget, both modes switch cleanly, seats on both sides, dents). `check:cars` now tests both models. `scripts/shot.mjs` takes `CARMODEL=classic`.

### Dec 14, 2026 (steering back to its old quickness)
- 34-vehicle-physics.js: the stage 13 yaw-rate cap for your car only applies above 100 km/h now (it made steering stiff),
  and heavy vehicles' steering wheel turns at the normal rate again. New gate `check:steer` (old vs new turn at
  30/60/100 km/h); check:drive's swerve gate now allows the old turn rate.

### Dec 14, 2026 (gun shop doorway fix, $5,000 starting cash)
- Last good `main` before this: `6174dc7`.
- The gun shop's inside front wall face covered the open door (a wall you could walk through); now split either side of the door. `check:ammo` casts rays from the counter out through the door; `check:interiors` doorway zones now count wall cladding, for every room.
- New players start with $5,000 (`START_CASH` in `38-wrestling.js`); saves below it are topped up once (`dd_cash_start`). Gate: `check:ammo` section 7.

### Dec 14, 2026 (priority edit P7: ammo economy, 3INCH PUNISHER gun shop)
- Last good `main` before this: `611dd04`.
- More starting ammo; 4 in 10 downed cops drop an ammo box (two magazines for the gun in your hands); the 3INCH PUNISHER gun shop on Downtown block 8,5's empty lot sells every gun and ammo boxes for DD Arena cash (`game/gunshop.js`, `ui/GunShopMenu.jsx`). Gate: `check:ammo`. Details: `docs/handoff/ammo.md`.

### Dec 14, 2026 (stage 18: bigger minimap)
- Last good `main` before this: `89ae6d0`.
- **Minimap about 16% bigger**: `min(214px, 34vh)` instead of 184 px, shrinking on windows under 630 px tall so it stays clear of the top-left panels; the GPS strip follows it. Sizes in `ui/hudTheme.js` (`MM_PX`, `MM_SIZE`); the drawing already scales from `canvas.width`. Gate: `check:hud`.

### Dec 13, 2026 (stage 18.4: GPS)
- Last good `main` before this: `69e94cd` (the last main that passed its deploy checks before this).
- **GPS on top of the stage 8 waypoint** (`game/gps.js`, `ui/GpsPanel.jsx`): the full map has a list of named places (your car, Race HQ, Ayan Autos, Feel Blonde, Respray, DD Arena, police, helipads, the parking garage, every rooftop lift, city landmarks); picking one routes you there by road. A strip over the minimap shows the next turn ("Left in 120 m"), the place and the distance left; in a helicopter the arrow points straight at it. Arriving says "ARRIVED · <place>" and clears it; CLEAR ROUTE, the pin or right-click clear it. Routes are still planned only when set or when you leave them. Local to each player. Gate: `check:gps`. Details: `docs/handoff/stage-18.md`.

### Dec 14, 2026 (fix: cars stopping dead at the map edge)
- **The edge barrier no longer stops cars on the outer road.** Cause: vehicles were clamped at `WALL` (HALF - 3), which sits on the outer ring's outside lane, about 2 m inside the drawn barrier, and every frame there the clamp cut 20% of the speed along it, so a car touching it crawled to a stop. Now `edgeBarrier(v)` in `34-vehicle-physics.js` keeps the body (its real extent for the heading) inside the drawn barrier's inner face (`HALF - EDGE_IN`), bounces only the speed into it (x0.3), trims speed along it once per knock (a light rub while still leaning on it), and turns the nose along it on a glancing hit. People, traffic and the waypoint still use `WALL`. A lap probe of every road found no other stops in the travel lanes; stops in the curb lane were the visible parked cars. Gate `check:laps`.

### Dec 14, 2026 (fix: cars tilt with ramps)
- **Cars and bikes now pitch and roll with the ground** (stunt ramps, garage ramps, parked across a slope). Cause: the body only leaned from speed and turns; nothing read the ground's slope. `ground-tilt.js` samples the ground under the front and rear axles and the left and right wheels and tilts the whole vehicle (body and wheels), eased; past a lip the slope carries on, so a car leaves a ramp nose-up and levels out in the air. Physics, position and collisions are unchanged. Not in races (`racePose` already tilts). Friends' cars use the same function on their own copy of the city. Two-line hooks in `34-vehicle-physics.js` (stage 12 lane) and `31-online-sync.js`. Gate `check:tilt`.

### Dec 14, 2026 (fix: online time of day jumping back and forth)
- **A player who joins no longer sees the time jump back and forth.** Cause: the host's snapshot sent its fast-forward flag as `f`, which the game server overwrites with the sender's id, so every guest ran its clock 30x fast and kept snapping back. Also, each game counted time on its own capped frame time, so a slow or hidden host fell behind. Now the flag is `ff`; the host's time runs on real time and is the only clock; guests follow it (rate `rt`, set-on-purpose counter `te`) and never step back; the shared sim clock eases and never runs backwards (`followFrameClock`). Files: `03-time-weather.js` (`advanceTod`, `todRateAt`), `31-online-sync.js`, `23-online.js` (`resetWorldFollow`), one line each in `35a-step-drive.js` and `22-game-api.js`. Gate `check:nettime`. Details: `docs/handoff/nettime.md`.

### Dec 13, 2026 (fix: ground flickering from the helicopter)
- **Roads and ground no longer flicker from up high** (helicopter, skydive, tall roofs; online the same, since friends use the same scene and materials). Cause: the ground layers lie 0.5 to 2 cm apart (asphalt 0.005, sidewalks 0.02, road paint 0.03, lot floors, paths and markings 0.035 to 0.06), the 2600 m outskirts ground lay 5 mm under the whole city, and the camera's near plane was fixed at 0.1 m, so far away the depth buffer's step (5 cm at 300 m) was coarser than the gaps. Fix: the outskirts ground is a ring with a hole where the city is (`01-city-layout.js`); every ground-level flat is drawn in order of height by polygonOffset or a per-height shader bias (`ground-order.js`: asphalt < sidewalks < kit ground < paint and decals), applied to the city kit, sidewalks, road paint, skid marks, lamp light pools, heliport aprons, police HQ lot, garage and respray rings, pickup rings, race and waypoint rings, interior floors, car shadows; and the near plane rises with height (`cam-near.js`, one call in `35d-step-camera.js`), 15 to 40 times finer depth up high. Gate `check:flicker`. Details: `docs/handoff/flicker.md`.

### Dec 13, 2026 (stage 14.5 to 14.8: climbing, weapon hands, sniper scope fix, shooting in the air)
- Last good `main` before this: `ae4f36b`.
- **Climbing** (14.5): jump at a wall or ledge 0.45 to 2.4 m high to step up, mantle, or jump-grab and pull up; run at a thin waist-high wall to vault it. New `climb.js`, gate `check:climb`.
- **One- and two-handed weapons, parachute pack** (14.6): one-handed guns are quicker to raise, swap and walk with; two-handed ones are steadier. A parachute bag on your back. Under a canopy you steer with one hand and shoot one-handed guns with the other (two-handed ones swapped out and back). New `handed.js`, `chute-pack.js`, gate `check:hands`.
- **Sniper scope** (14.7): W/A/S/D no longer flip in the scope. New `move-yaw.js`, gate `check:scope`.
- **Shooting while jumping and falling, heavier guns slow you** (14.8): any gun in a jump or short drop, one-handed guns in freefall; heavier weapons cost a little walking speed. Gate `check:airgun`.
- Details: `docs/handoff/stage-14.md`.

### Dec 13, 2026 (priority edit P2: crouch, prone, body lean)
- **C crouches, SHIFT + C lies prone** on foot (C is still look behind in a vehicle). Slower, no sprint or dash, SPACE stands you up; the camera, the hitbox, the bullet's start, where NPCs aim and the online state follow the stance; guns at the low ready, aiming works in every stance; no lying down into walls. **Body lean**: spring-damper lean into starts, back on stops, banking into turns. New `stance.js` with small hooks in 18, 19, 20, 23, 31, 33, 35b, 35d, 35e and `config.js`. Gate `check:stance`. Details: `docs/handoff/stance.md`. Last good main before this: `6b2191c`.

### Dec 13, 2026 (priority edit P3: iamgod weapons, chain explosions)
- **iamgod hands you every weapon**: turning the cheat on (`set_god` in `18-combat-core.js`, `unlockAllWeapons`) owns and loads every weapon in `WEAPONS` (new ones from stage 14 included); they stay yours after it's off, like a pickup.
- **Chain explosions** (new `chain-boom.js`): any explosion sets off what can blow within 7.5 m (`CHAIN.r`): cars you're not in (not your stored garage cars, not race cars, not friends' cars), traffic, police helicopters, and new explosive barrels (9: construction site and freight yard) and the gas station's 4 pumps. Each link goes off 0.18 to 0.34 s after the blast that reached it. Caps: 8 links waiting (more in range just take normal blast damage) and 14 per 2.5 s (the rest wait). A chain you start counts as yours (blame). Bullets set off a barrel on the 2nd hit and a pump on the 4th; a blown pump burns about 25 s and can't blow again for 2 minutes; a barrel comes back after 90 s once you're away. Rockets still blow a car next to them on the spot, as before.
- **Online**: every explosion goes out with my player state (`m.bm`: x, y, z, power, barrel or pump id). Friends see and hear it, a barrel or pump it names blows in their game too, and it knocks and hurts them on foot next to it (their cars already took damage through the existing car-hit messages). A received explosion never chains there; the same blast seen in both games (a wrecked traffic car) isn't shown twice.
- **Shared files touched, kept small**: `street-props.js` (a `barrel` kind, a `gone` state, `setPropGone`, a `HAZARDS` list), `city-designs.js` (barrel spots, pump hazard spots; no extra random draws, so the city is unchanged), `10-damage-explosions.js` (two hook lines), `18-combat-core.js` (bullet hook, cheat unlock), `23-online.js` (send and receive `m.bm`). Street objects are now 8 instanced meshes.
- `check:chain`: the cheat unlocks and loads all weapons and keeps them; a row of cars and a barrel go off in order with a delay between each, nothing past the radius does; a 30-car pile-up stays inside the caps (worst frame about 4 ms headless); bullets blow barrels and pumps; a blown pump doesn't blow again; a barrel comes back; explosions queue to send with their barrel id; a friend's barrel explosion blows it here, hurts you next to it and starts no chain.

### Dec 13, 2026 (stage 13 part 4: first-person driving)
- First person in the driver's seat views from your own eyes (`fpEye`), hides your head, neck and hood and a boxy cab's window backings (`v.winBacks`), and uses a 0.05 near plane there. Your own car gets a turning steering wheel and live speed and rev needles (`cockpit`, `stepCockpit`, `fpSetup` in `interior.js`); other cars keep a static wheel plus binnacle. `npm run check:cockpit`: eye position, nothing cut by the near plane in any look direction, a clear view through the windscreen, dials in sight, wheel turning the right way, needles reading speed, everything inside the car, and all of it undone in third person.

### Dec 13, 2026 (stage 13 parts 1-3: driving feel, chase camera, vehicle animation)
- Last good `main` before this: `69e94cd`.
- Player car only, never in races: smoother throttle and brake, handbrake slides, yaw cap (`34-vehicle-physics.js`). Spring body roll, pitch and heave replace the old lerp for non-racing, non-bike vehicles; visual only (`v.body` pose and `v.susY`, wheels and colliders untouched).
- Chase camera carried with its target, pulled in at walls without snapping back, kept out of your own vehicle, reversing view (`35d-step-camera.js`). Aim and scope still snap.
- Doors: `stepDoor` spring with a small bounce; bike riders lean with the bike (`35b-step-people.js`).
- New checks: `check:drive`, `check:camera`, `check:anim` (also in `deploy.yml`). Notes: `docs/handoff/stage-13.md`.

### Dec 13, 2026 (stage 18.3: HUD redesign)
- Last good `main` before this: `96453c9`.
- **One HUD look** (`ui/hudTheme.js`, `ui/HudParts.jsx`, game side `game/hud-dom.js`): drawn wanted stars, a weapon card with magazine / reserve and a reload bar, a speed cluster with the gear (from the shared automatic gearbox in `game/gearbox.js`, so the gear you see is the gear you hear), a rev bar, vehicle health and nitro, a vitals panel under the minimap (health number, armour and stamina only when they matter), key-cap prompts, a minimap N that turns with the map. Corners adapt: driving shows the speed cluster, on foot shows the weapon card, the wasted screen hides both. Every HUD setting still works. Gate: `check:hud`. Details: `docs/handoff/stage-18.md`.

### Dec 13, 2026 (sound mix: engine bass, vehicle volume, footsteps)
- Last good `main` before this: `210349a` (18.2 radio and this went live in one push).
- **Engines have more bass** (every class): a low-shelf boost and a clean sine on the firing note for your engine, a low-shelf boost for passing cars. **Vehicle sound starts at 30%**; old saves on the old 85% default move to it, chosen volumes are kept (cfg `ver` 4). **Footsteps are soft**: a low heel thud and muffled scuffs instead of a bright click. Gate: `check:mix`. Details: `docs/handoff/stage-18.md`.

### Dec 13, 2026 (stage 18.2: radio)
- Last good `main` before this: `210349a`.
- Stations are now **DRIFT FM** (synthwave, was NEON AVENUE FM), **DISTRICT BEATS** (hip-hop instrumentals, was BLOCK 808) and the new **OVERDRIVE RADIO** (rock: new `rock` composer with distorted power-chord guitars, chugs, a guitar lead, picked bass and crashes in `audio-music.js`), then the four others. Saved station indexes move to the new order (`migrateCfg` in `config.js`, cfg `ver` 3).
- **N** goes past the last station to **RADIO OFF** and round again (SHIFT+N backwards); a RADIO OFF tile in Settings → Audio; chase music still plays with the radio off. New HUD label `ui/RadioHud.jsx` (station and song while driving; Settings → Camera & HUD → Radio on HUD). Music stays local (never sent online).
- `check:radio` (`scripts/check-radio.mjs`). Details: `docs/handoff/stage-18.md`.

### Dec 13, 2026 (stage 19.3: street objects you can knock over)
- **Cones, bins, sign posts, barriers and news boxes** tip, spin and slide when a car, traffic or you hit them (scripted, not rigid bodies; at most 16 moving; they go back once you're away). New `street-props.js`, drawn as 7 instanced meshes; the city designs register them instead of drawing them; one line in `35-step.js`. Barriers lost their collider. Gate `check:props`. Details: `docs/handoff/stage-19.md`.

### Dec 13, 2026 (stage 19.2: rooftops you can reach)
- **Five rooftops with lifts**: the garage roof, a terrace on Hotel Altair, helipads on two Downtown glass towers (7,7 and 7,8), rooftop units and seating on a third (7,5). E at the call post by the front door rides up; E at the roof booth rides down. Rails stop you walking off; a striped jump ledge through a gap in the rail lets you jump and parachute. Helicopters land on the rooftop pads. New `lifts.js`, `rooftops.js`; `ROOFS` in `city-districts.js`; decks got `under` (solid depth); falls look up the ground from where the frame's fall started. Gate `check:roofs`. Details: `docs/handoff/stage-19.md`.

### Dec 13, 2026 (stage 19.1: drivable parking garage)
- Last good `main` before this: `9febb06`.
- **Drivable garage on block 5,8** (`driveGarage` in `city-designs.js`): ground floor, two levels and a roof deck joined by three ramps, marked bays, columns, rails, ceiling lights, entrance and exit signs, parked cars. Floors are decks (`decks.js`); `groundHeightAt(x, z, y)` takes an optional height and returns the deck you are on. Colliders can have a height range (`addCollider(..., h, y0)`): vehicles, player, falls, peds and camera skip ones on another level. The camera stays under the ceiling. Gate `check:garage`. Details: `docs/handoff/stage-19.md`.

### Dec 13, 2026 (stage 14.4: falls and impact reactions)
- Last good `main` before this: `2e0d969` (14.1 to 14.4 went live in one push).
- **Falls look like falls**: you get back up for real (sit up and rise from your back; push up, hands and knees, step through from your front) instead of tipping up like a plank, arms fly up as you go over, and nothing sinks into the road. Cars hit in three sizes: a nudge staggers you, a slower car knocks you down, a fast one throws you into a roll. A drop of a few metres is a heavy landing (deep crouch, arms out, slower for a moment, no damage); a big drop still hurts and crumples you or rolls you. New `falls.js`. Details: `docs/handoff/stage-14.md`. Gate: `check:falls`.

### Dec 13, 2026 (stage 14.3: shooting feel)
- Last good `main` before this: `2e0d969` (14.1 to 14.4 went live in one push).
- **Shooting feels right**: both hands are on the gun and the barrel points where you aim (it was about 14° off). Each gun kicks and flips its own way (the revolver and shotgun hardest, held full-auto climbs only so far), the flash comes out of the muzzle along the shot, brass flies out to the right, pump guns eject when pumped, mags drop, reloads are done by hand, bullets kick up dust on the street and sparks off cars, and kills get their own marker. Friends hold guns the same way. New `gun-hold.js`. Details: `docs/handoff/stage-14.md`. Gate: `check:shoot`.

### Dec 13, 2026 (stage 14.2: hand-to-hand fighting)
- Last good `main` before this: `2e0d969` (14.1 to 14.4 went live in one push).
- **Fighting has more to it**: hold RMB and click for a heavy punch that breaks a block; F (or the middle mouse button) kicks, a second kick in time is a roundhouse. Punches only land at arm's length and in front of you. Hits show how hard they were, nobody gets stun-locked (after a few quick hits the one being hit shakes it off for a second), and mashing the button is slower than timing it. Details: `docs/handoff/stage-14.md`. Gate: `check:melee`.

### Dec 13, 2026 (stage 14.1: natural on-foot movement)
- Last good `main` before this: `2e0d969` (14.1 to 14.4 went live in one push).
- **Feet stay planted**: new `gait.js` (two-bone leg IK on a phase-driven gait with a duty factor) replaces the swinging-leg walk for you and for friends online; strafing and backing up while aiming plant the feet too. Starts and stops ease in and out the same at any frame rate, turns are capped and eased, a jump or drop lands with a knee dip. Details: `docs/handoff/stage-14.md`. Gate: `check:move`.

### Dec 13, 2026 (stage 18.1: sound gaps)
- Last good `main` before this: `ab2ae24`.
- **Horn** on H (new bind `horn`; pitched per vehicle kind, `HORN` in `audio-synth.js`), **traffic honks** when an AI car is held up 1.6 s within 45 m (once per hold-up), **bullet impacts** (wall / ground / metal, `sfxImpact` called from `19-melee-npc.js`), **dry-fire click** (`sfxDryFire`), **jump** whoosh, **thunder** in the rain, **air brakes** on buses and trucks, **race countdown** beeps, GO and finish fanfare (read from `race` in `26-race-core.js`), a **message chime** for new on-screen messages (not the radio name, not during races). All in `37-audio.js` (`pollMore`) and `audio-synth.js`.
- `config.js`: `buildRemap` now gives keys added after you saved custom keys their default (before, they were switched off).
- `check:sounds` (`scripts/check-sounds.mjs`); the Web Audio stand-in is now shared in `scripts/fake-audio.mjs`. Horn is not sent online yet. Details: `docs/handoff/stage-18.md`.

### Dec 13, 2026 (interiors part 3: FEEL BLONDE)
- Last good `main` before this: `258a6cf`.
- **FEEL BLONDE fitted out** (`buildBlondeInterior` in `interiors.js`, called from `17-garage-style.js`; the old floor, mirrors, rails and lamps are gone): white marble floor with a pink and gold changing spot and a blush runner, fluted white and blush walls with gold trims and a lilac cove light, halo pendants and a halo over the changing spot, a neon arch sign, two styling stations, the two clothes rails restyled with lit shelves (wig heads and folded stacks), two mannequins, a reception podium and plants. The rail colliders moved into the builder. About 21 draw calls and 31k triangles.
- `check:interiors` now also needs FEEL BLONDE and keeps its doorway and the 360 preview orbit clear.

### Dec 13, 2026 (interiors part 2: Race HQ)
- Last good `main` before this: `93dc434`.
- **Race HQ fitted out** (`buildRaceInterior` in `interiors.js`, called from `26-race-core.js`; the old floor, strips and lane lines are gone): concrete floor with kerb bands, chequered start strip, pit-lane lines and numbered pit boxes on the return parking spots, launch pad with speed lines under the ring; carbon-fibre and concrete walls with light lines and banners; light trusses and a halo over the pad; a timing video wall over a pit desk with monitors; tyre stacks, tool cabinets, charge column, spare wing, sim rig, trophy cabinet, helmets, lounge and drinks fridge. About 28 draw calls and 24k triangles.
- `check:interiors` now also needs Race HQ and keeps its doorway, start pad and parking spots clear.

### Dec 13, 2026 (window fix: no painted-over windscreens)
- Last good `main` before this: `4d638e8`.
- **Cause**: two things made windows look painted. (1) `carShape` split the painted roof off the glasshouse by height and normal only, so a steeply raked windscreen (the Ayan GT's) had its top third painted: a tilted body-coloured panel. The roof is now only the flat top between the windscreen's and rear window's top edges. (2) Stage 12 part 1 made the tint see-through, and under the glass the body is a solid extrusion whose top is a flat painted deck at the belt line, so the cabin read as paint.
- **Fix**: `shp.liner`, a dark grid laid 8 mm over that deck and kept inside the glass (tested with rays against the glass itself), added to the `cabin` mesh (drivable) and to the traffic `trim` instanced mesh; darker tint (`shapeGlassMat`, `tWinMatS`, opacity 0.8). Boxy vehicles (truck, bus, ambulance, fire truck): `vBox` with `glassMat` adds a dark backing just inside the glass box, and `addDoor` gives a door a window (backing + glass) where it crosses a side window band.
- `npm run check:glass` (also in `deploy.yml`): rays from six views through every window of every vehicle; fails if paint sits over glass, if the look through a window lands on a body-coloured panel inside, if the liner shows outside the glass, or if any windscreen triangle is painted as roof. `scripts/shot.mjs` takes `VIEW=ex,ey,ez,ax,ay,az` for one picture from any angle.

### Dec 13, 2026 (follow-up: cheat at 0 stars)
- **With the cheat on, wanted only goes up, from 0 too** (`crime` in `11-wanted.js`, `updateLaw` in `14-law-loop.js`): at 0 stars an unseen crime used to wait for a witness, who called it in only 70% of the time a few seconds later, while the heat cooled off, so with the cheat on the stars looked frozen. Now, with the cheat on, every crime (not a plain crash) is charged at once, the first one earns a star straight away, and the heat never cools, so stars only ever go up. Dying or getting busted still resets them. `check:law` now starts at 0 with the cheat on (each kind of crime raises a star, a steady run of crimes climbs to 4 stars and never drops) and fails on the old code.

### Dec 13, 2026 (interiors part 1: Ayan Autos)
- Last good `main` before this: `38d8575`.
- **Ayan Autos fitted out** (`interiors.js`, `interior-kit.js`, called from `17-garage-style.js`): graphite panel walls with LED light slots and a steel kick plate, a hexagon LED ceiling over the bay, a glossy epoxy floor with a turntable graphic under the ring, a dashed service bay, chevrons in from the door and a drain grate, a diagnostics video wall (car line art, dyno curves, tune bars) over a low console, red tool-cabinet runs with pegboard tool walls, a tyre rack, a workbench with a scan monitor and parts, a nitro fill column, three rims over a paint sample board, a lounge sofa with a glass table and plant, and a reception counter with stools. No real lights: light pools are painted into the floor and glow parts bloom on ULTRA. About 23 draw calls and 9k triangles when in view.
- The drive-in path and the shop camera's orbit stay clear; `npm run check:interiors` proves it (also in `deploy.yml`). Handoff notes: `docs/handoff/interiors.md`.

### Dec 13, 2026 (follow-up: missile lock window)
- **Homing only with a real lock** (`LOCK` in `18-combat-core.js`, `lockScan`/`updateLock` in `20-weapons.js`): helicopter missiles and the rocket launcher (on foot or drive-by) lock on only when you hold a target inside a small window round the crosshair (`LOCK.win`, 5% of the screen height, about 36 px at 720p, half the old helicopter window), within range (8 to 180 m on foot, 200 m from a helicopter) and in clear view (no building or ground in between), for `LOCK.time` (0.6 s). A quick wobble out (under `LOCK.grace`, 0.15 s) doesn't reset it. Fired without a lock, the rocket flies straight; the old rule that any car under the crosshair was homed on at any distance is gone. Works on people, players online (`remoteTargets`), cars (also other players' cars) and police helicopters. The lock state is the shared `hw.cand / hw.lockT / hw.lock`.
- **HUD ring** (`35e-step-hud.js`): with a launcher up the ring is the size of the window (white, no target), jumps onto a target and turns yellow while locking (shrinking as it closes), then red with a red tint when locked. Auto-aim doesn't apply to the rocket launcher (the lock replaces it).
- `check:lock`: acquiring before the lock time, locked after it, no lock just outside the window, out of range or behind a building, a downed player drops it, a parked car locks, unlocked rockets fly straight and locked ones home, the HUD colours, and the helicopter missiles use the same window.
### Dec 13, 2026 (follow-up: helicopter doors on both sides)
- **Get into a helicopter from either side, like a car**: `buildHeli` now has a door on each side (pilot's on the left, co-pilot's on the right, both dressed by `dressHeliDoor`, handle mirrored per side). `entryDoor` picks the nearer one for helicopters too; from the co-pilot's side you sit down and slide across to the pilot's seat (`doorSeat` mirrors the seat for that door). Getting out stays by the pilot's door, as in cars. Online sync needs no change (doors and the enter animation aren't synced). `check:bail` now runs the passenger-side entry on the helicopter too.
### Dec 13, 2026 (stage 12 part 5: motorcycles)
- **New motorbike look** (`bikePanels` + the "bike" kit in `heavy-detail.js`): round tank and tapered tail (both still dent), a nose fairing with running-light strips and a tinted screen, an engine with cooling fins and a radiator, twin-spar frame, swingarm and shock, rider and pillion seats, exhaust headers and a silencer, clip-on bars, mirrors, footpegs, indicators, tail light bar, dash screen. Bike-sized lamps.
- Traffic bikes use the same panels and kit (`HEAVY.bike` in `07-traffic.js`, with a `glass` part). Helicopters keep their stage 3 model.

### Dec 13, 2026 (stage 12 part 4: truck, bus, ambulance, fire truck)
- **Rounded bodywork**: `vBox` builds every painted (dentable) panel as a `RoundedBoxGeometry`, so the truck, bus, ambulance, fire truck and bike panels have soft edges instead of sharp blocks. Crashes still dent them.
- **Detail kit** (`heavy-detail.js`, `dressHeavy(v, kind)`): bumpers, grilles with chrome slats, mirrors on arms, amber and red marker lamps (lit, `lampGlowMat`), an exhaust stack and cargo-box ribs on the truck, window pillars, a lit destination sign, wipers, a roof air-con unit and a rear engine grille on the bus, rear door seams and corner lamps on the ambulance, compartment seams and handles on the fire truck. At most four meshes per vehicle, all `noFit`. The ambulance cab got a painted roof over its glass.
- **Traffic trucks and buses** (`07-traffic.js`, `HEAVY`): drawn with the same rounded body and detail sets as instanced meshes, packed per frame like the shaped cars (a few draw calls in total, not per car). The paint colour is copied from the slot's `tBody` colour, so carjack and wreck colours still work.

### Dec 13, 2026 (stage 12 part 3: interiors)
- **Seats and a steering wheel** (`interior.js`): each seat has a cushion, bolsters, a backrest with a stitch line and a headrest, placed and reclined where `seat-fit.js` put the person (so a reclined or lowered seat matches who sits in it). Seats appear once their fit is known: the driver's when somebody first drives that type, a front passenger mirrors the driver, back seats sit at their nominal spot until fitted. No fitting happens just for furniture, so it never stalls a frame. One draw call per car, `userData.noFit`. `stepInteriors()` (called from `35-step.js`) furnishes three cars a frame from cached fits only.
- **Door cards** (`addDoor`): a trim panel with an armrest and a pull inside every door.
- `check:fit` now also tests that the seats and wheel stay inside every car, both before and after the back seats are fitted (`furnish(v, true)` lists the pieces that stick out). Door cards sit between the door skin and the body and only show with the door open, so they aren't tested.
- The ambulance gets no back seats (they'd be behind its box wall). Back seats have no cushion (hidden below the door line).

### Dec 13, 2026 (stage 12 part 2: rims and brakes)
- **New rims** (`rimGeo` in `04-vehicles.js`, shared by drivable cars and traffic): five twin spokes set back from each face, a bright lip, hub and lug nuts, and a dark brake disc behind the spokes. Vertex coloured, so the garage rim colour still tints it. About 744 triangles.
- **Brake calipers** on drivable cars (`addWheels`): on the steering group, so they turn with the wheel but don't spin.

### Dec 13, 2026 (stage 7 follow-up: smoother engine sound)
- Last good `main` before this: `9383a8d`.
- The owner found the engine rev too rough and heavy. The engine is rebuilt (`37-audio.js`): no saw/square buzz, no distortion stage and no low throb. Each engine type has its own smooth waveform made from its firing harmonics (`engineWave`), played as two copies a hair apart, with a gentle low-pass that opens with throttle and revs, a soft intake rush, and a body resonance per type.
- Engine types (`ENGINE`, picked from the base handling in `engineKind`): sedan (smooth six), sports (V8 with a little burble), supercar (high, bright V10/V12), SUV (deeper V8), van, diesel (trucks, buses, fire trucks: slow and deep) and bike. Sports cars rev higher and brighter; heavy vehicles lower and darker.
- Revs glide instead of jumping, rise a bit slower than they fall, and a gear change drops quickly to the new gear with a short throttle lift (quieter and darker for a moment). Traffic engines nearby use the same waveforms.
- `check:audio` adds an engine tone section: nothing distorts the engine, each waveform is round (low crest factor), little harsh top end or roughness, pitch and brightness order by type (supercar > sports > sedan > bus), and accelerating from a stop shifts gears with no sudden pitch jumps.

### Dec 13, 2026 (fixes: car-entry freeze, glitchy building walls)
- **Car-entry freeze fixed** (`39-warmup.js`, `check:entry`): the first time you got into each kind of vehicle, its seat was fitted then (60 to 130 ms), and the first time you drove within 30 m of Race HQ the whole raceway was built (300 to 400 ms); on a real GPU, materials seen for the first time also compiled their shaders mid-game. All of that now runs in the first frames after start-up. Only the seats you get in by are warmed (driver door, front door on the other side); back seats are fitted only when a friend asks for a ride online, because a back seat that doesn't fit takes 2 to 3 s to rule out (own car, supercar). `check:entry` fails if any of it happens on first entry again.
- **Glitchy building walls fixed** (`city-kit.js`, `city-designs.js`, `check:city`): the speckled, streaky walls (his screenshot: a modern house in Sunset Heights) were faces drawn in exactly the same place as other faces, so the GPU flickers between them (z-fighting). Main cause: `box()` took the sides to draw or leave out (`faces`, `sides`) as world directions, while the designs meant the lot's own front/back/left/right, so on lots facing other streets a wall was drawn over the glass it should have left open (the modern house), and other faces went missing. Sides are now in the lot's frame (`n` = front, turned to world in `box()`). Also fixed in the designs: roofs and roof strips laid twice on notched and chamfered towers, the rooftop units and penthouse of short office towers standing on the parapet walls, parking-garage cars sunk into the deck below and columns in the edge walls, signs and bands flush with storefront walls, cars parked through house garage doors (the garage front now sits back so the car fits; houses shift so the garage and mailbox stay on the lot), and many smaller touching props. `check:city` now fails on any two faces that z-fight: in the whole city (same plane within 0.4 cm, walls within 1.2 cm) and in every design built on its own, turned all four ways (`scripts/city-overlaps.mjs`). Left alone: stacked ground layers (lawn, driveway, pool) 0.5 to 1 cm apart, seen only at grazing angles.


### Dec 13, 2026 (stage 12 part 1: car bodies, glass, lights)
- **Cleaner car bodies** (`carShape` in `04-vehicles.js`): the hood and boot rise smoothly over the wheel arches, so the inner wheel tubs no longer show through as black rectangles; painted rocker panels cover the floor pan under the doors; the painted roof sits flush on the glasshouse. Drivable cars draw glass and roof as one closed mesh with two materials (`shp.shell`), which the seat fit needs.
- **Tinted see-through glass**, matte plastic trim and matte rubber tyres. **Lamps**: running-light strip and two projectors in each headlamp, a lit ring in each tail lamp, and a rear light bar (`shp.glow`, `lampGlowMat`, brighter at night).
- `scripts/shot.mjs` renders vehicles to PNG on the CPU for visual checks (not a deploy gate). Handoff notes for this stage: `docs/handoff/stage-12.md`.
- Restore point: `main` at `7f47c4c` (before stage 12).

### Dec 13, 2026 (stage 11: city, parts 2 and 3: landmarks and street details)
- **Landmarks** (`LANDMARKS` in `city-districts.js`, designs in `city-designs.js`): Central Plaza with a two-tier fountain, planters, benches and a kiosk (7,6); Hotel Altair and the District Trust bank (6,7); a parking garage (5,8); a construction site with a half-built frame and a tower crane (8,6); Sundown Mall with its parking lot (4,7); the Auto Mall dealership (5,4); a gas station (9,5); a courts park with a basketball court and a playground (8,9); a mansion with a circular drive and pool (1,12); a freight yard with gantry cranes (12,1). Each stays 2.4 m inside its block so the sidewalk stays clear, and each is labelled on the full map (`32-maps.js`). The doc's "small sports arena" is the stage 9 DD Arena.
- Existing parks get a loop path with four ways in, benches and lamp posts (`parkPaths`).
- **Street details** on every block edge (`curbEdge`), by district: lamp posts, bus shelters with posters, benches, bins, hydrants, planters, mailboxes, newspaper boxes, sign posts, bike racks; cones and barriers at the docks and around the construction site. All sit in the curb strip between the road and the pedestrians' path, away from corners, signals and corner lamps. Only shelters, planters and barriers have (low) walls. Street furniture is its own mesh per chunk (`street` layer): no shadows, hidden beyond 230 m.
- **Stop lines** before every crossing, on the approach lane (`stopLines`). Parking bay markings were skipped: the curb cars are placed at random, so bays would not line up.
- Performance with all three parts: 371 to 671 draw calls per view (was 333 to 624 before stage 11), about 970k to 1050k triangles in view (was 856k to 891k), shadow triangles about the same as part 1, same step time. City: 54 merged meshes, about 200k triangles.
- **Dec 13: online wrestling fix.** The other wrestler could stay drawn up to 2.5 m away for the rest of a match (`glide` re-added its own slide). Friend matches now run on real time on both games, the friend's own moves start at once (predicted, corrected by the host), kick-outs are judged with the network delay, and two game versions can't start a match together. New `check:wrnet`: two real clients over the room server with lag. Restore point: 72cbbeb.
- **Dec 13, P1 melee overhaul (GTA-style).** Fist fights are bigger and weightier (`melee-feel.js`): wind-ups pulled further back, the body coils and leans through each hit, the big shots wind up slower, 1.5x knockback, a floored foe is launched about 4 m with a spin and lands limp, longer hit-stop on heavies and knockouts, springy hit reactions (lean, twist, head) for you, brawlers and friends, combos chase the one you hit, a missed big swing carries you through. Friends see one rock per hit (`rn` counter in the state). `check:meleefx`. Restore point: the main commit before it.
- **Dec 14, FPS and ping counter.** A small pill at the top of the top-right HUD stack (`perf-hud.js`): smoothed FPS from real frame times, and while online the round trip to the game server every 2 s, green / amber / red. Settings > Camera & HUD > FPS & ping. `check:perf`.
- **Dec 14, helicopter sharp turn.** Shift + A / D swings the tail round at up to 3.8 rad/s (A / D alone unchanged at 1.55): spin-up, run-on, you keep your height (Shift alone still descends), the momentum keeps sliding, it banks, the tail kicks out (`heliSwingPose`), the tail rotor spins harder; friends see it (`v.sw`). `check:heliswing`.
- **Dec 14, stage 22.1: shared activity manager.** `activity.js` runs every minigame: start zone and map / minimap / GPS marker from `activity-places.js` (one list, stable ids, local pieces, `movePlace` for stage 27), ENTER opens (solo or a 15 s lobby friends join by walking in), synced 5 s countdown with the rules, timer, results, play again, BACKSPACE leaves; one shared activity at a time; health, ammo, weapon, cheat and position or car saved and put back; police / cheat / weapons off as asked; host leaving, lost connection and being wasted handled. Small hooks in `35c`, `33`, `35b`, `23`, `35e`, `32`, `gps.js`, `DriftDistrict.jsx`. `check:activity`.
- **Dec 14, stage 22.2: MANHUNT** (Central Plaza, `mg-manhunt.js`). Friends: one fugitive (rotates each round), 20 s head start with hunters held, a 70 m sighting circle every 30 s (up to 45 m off, same for every hunter), fugitive hidden from hunters' minimap / map / tags, caught within 4 m, survive 5:00; weapons and police off. Solo: the police hunt you, 2 to 4 stars with no evading, hold out 3:00. Controls help has a Minigames tab. `check:manhunt`.
- **Dec 14, stage 22.3: HELICOPTER RACING** (`mg-heli-race.js`). SKYLINE SLALOM, HELIPAD HOP, RING ROAD RUSH from heliport aprons; a race heli each, held hovering through the countdown; glowing ring next, faint ring after, minimap / map route; first through the last ring wins, solo best times; heli guns off (`heliGun` hook in `20-weapons.js`). Rings come from the street grid as place pieces (`pieces` may be a function). `check:heliroute` checks clearance and has an autopilot fly every route.
- **Dec 14, stage 22.4: OBSTACLE COURSE** (`mg-obstacle.js`, `moving-tops.js`). A sky course over the Stunt Park, solid and shown only while it runs (friends not playing see it, not solid); stones, walkway, ramp, two rotating barriers, a sliding platform, a climb wall, a lift; falls put you back on your checkpoint; moving parts on the shared clock carried by a small `vehicleTopAt` hook (05-player.js); `onActivityTick` world tick in `activity.js`. `check:obstacle` has an autopilot run it on the keyboard. Batch 1 of the minigames done.
- **Dec 14, stage 23.1: shared enemy system + ZOMBIE SURVIVAL** (`mg-npc.js`, `mg-zombies.js`, `act-fog.js`). Enemies are city peds borrowed by a squad (`p.mg`, state `"mg"` in 08-peds; police, ambulances and carjacks skip them), with zombie / thug looks by instance colour, a zombie pose (arms out, hunch, lolling head), groans (`sfxGroan`). In an arena they path on a 0.5 m flow field round colliders. The host runs them (a world tick, so it carries on while the host is out); `ao[7]` carries a compact host state (`hostNet` / `ctx.host()` in activity.js); members draw them as rigs pushed into `remoteTargets` (`onActivityNetTick`, called from 31 netTick), their hits go back as `cophit`, enemy hits arrive as direct `mg` messages (`actDirect`); co-op `noPvp` (`actFriendly` in 23). Yard dressing and colliders only while playing; fog via `ACT_FOG` in 03. `check:zombies`.
- **Dec 14, stage 23.2: PROTECT THE VIP** (`mg-vip.js`). The Courts (8,9): sandbag ring, barriers, an armoured van, pickups; a VIP ped (kind `vip`) with a camera-facing health bar; 4 waves of thugs and gunmen, some after the VIP (second flow field), hurting it only through `squad.vipHurt`; the VIP down loses for everyone. `check:vip`.
- **Dec 14, stage 23.3: BATTLE ROYALE** (`mg-royale.js`). Seeded circle plan (same on every screen, 150 m to 0 in about 6 min), own drop spots on roads, 16 seeded crates, `rival` AI with a roam hook in mg-npc, filling to 6; zone damage to everyone; PvP `kill` messages go to `actDirect`; traffic kills on enemies count for nobody ("world"). `check:royale`.
- **Dec 15, R20: grenades, TACTICAL BELT and knife** (`grenades.js`, `grenade-belt.js`, `knife.js`, `nade-sfx.js`). Free belt at the weapons store (GEAR row), fitted to every body from its own waist vertices: 5 grenades in pouches back right that deplete, knife sheath back left. B: hold to aim (arc), let go to throw, hold longer to cook; blast with falloff and push. K: draw the knife, left click stab/slash. Friends see the belt, the throw, the knife and grenades in the air (`gb`, `gn`, `gq`, `kf`). Real CC0/CC-BY assets (Kenney, KayKit, Mindfront; `assets/models/CREDITS-grenades.md`). `check:grenades`; handoff `docs/handoff/grenades.md`.
- **Dec 15, R12: DEATHMATCH at CINDER YARD** (`mg-deathmatch.js`, `dm-arena.js`). Walled yard south-west of the Vista Ridge road; 5 rounds, last one standing, same gear each round, AI fill to 4 and fight each other; out of the round watches from a glass stand. Every arena box is one mesh and one collider from the same numbers; `rayHit` now tests collider height (shots over low walls pass, shots onto tops stop). Climbing adds `stride` and `hop` and plants the hands on vaults. CC0 cover props (Kenney Car Kit and Space Kit, `models/dm-props.js`, credits `assets/models/CREDITS-deathmatch.md`). `check:deathmatch`; handoff `docs/handoff/deathmatch.md`.
- **Dec 13, batch 2 part 2: parachute.** A realistic ram-air canopy (`chute-model.js`): nine cells with puffed airfoil skins, open mouths, ribs, seams, ripstop weave, A-D lines, brake lines and a slider, in a new colour scheme every jump (10 schemes, never the same twice in a row); friends see your scheme. Restore point: 93dc434.
- **Dec 13, batch 2 part 3: cartoon hair.** Players' hair is a stylised, slightly exaggerated cartoon cut (`hairGeo` in `human-model.js`): chunky swirling locks, extra volume, a pointed fringe and ends, painted shading with a shine band (`paintHair`, vertex colours on `mats.hairV` in `05-player.js`). Under a hat the plain cut is kept so hats still fit. Visual only. Restore point: ab2ae24.
- **Dec 13, batch 2 part 1: race in your own car.** No more swapped-in race body: you (and friends online) race the car, bike or truck you drove into RACE HQ, with its own size as the hitbox, and get it back unchanged. Tyre shooting and flats work on each vehicle's own wheels. AI rivals are stronger, and VIPER is noticeably quicker than the other two. New `check:race` (also in deploy). Restore point: the main commit before it.
- **Dec 14, obstacle course made doable** (his report): bigger stones, shorter gaps, `pl.course` jump help (late jump grace, capped run-up, sticky landing) only while running the course; `check:obstacle` sweeps 40 person-style jumps.
- **Dec 14, stage 24 (minigames batch 3):** Police vs Robbers (`mg-pvr.js`; E role picks via `actKey("use")` and `lobbyAssign`; `look-override.js`; `v.playerCar` police skips), MERIDIAN TRUST bank (`bank.js`, block 5,7 muted), THE MERIDIAN JOB heist (`mg-heist.js`). `check:pvr`, `check:heist`; the bank room in `check:interiors`.
- **Dec 14, stage 25 (tanks):** `tank.js`, `tank-yard.js`, `mg-tank.js`; armour in `damageVehicle`/`blowUp`; pivot turn for `v.isTank` in 34; `v.tankAI` input in 35a; remote tank turret in 23/31; `streetStep` exported from mg-npc; bank lot and floor moved up for check:flicker.
- `check:city` now tests the pedestrian band exactly (low curb furniture outside it is allowed). `check:wrestle` no longer requires hidden buildings on the arena block, since the city builds nothing there.

### Dec 13, 2026 (stage 11: city, part 1 of 3: buildings)
- Restore point: `main` at `c412500` (before any city work).
- **Real building designs in every district** (`city-kit.js`, `city-designs.js`, `city-districts.js`, called from `02-city-build.js`): the plain boxes are replaced by 12 designs with variations. Downtown: office towers with stone podiums, glass lobbies, canopies, setbacks and cornices, glass towers with lit crowns, hotels with a covered drop-off and a lit name on the roof, apartments. Midtown: storefronts with awnings and signs, cafes with terrace tables and umbrellas, 24/7 stores with lit canopies, parking garages with cars on the decks, apartments with balconies. Sunset Heights: houses with pitched roofs, porches, garages, driveways, lawns, fences or hedges, mailboxes; a few modern houses with pools. The Docks: warehouses with loading docks and roll-up doors, trailers, container yards. Special blocks are untouched.
- Shop and hotel names are original (Hotel Altair, District Trust, Noodle Bar, Cafe Nine, Iron Gym and so on).
- Windows glow at night through the shared facade material (`cityLights`, called from `03-time-weather.js`).
- Performance: the whole new city is 35 merged meshes (about 130k triangles). From street level about 24 to 34 more draw calls per view than before (about 5 to 7 percent) and about 60k more triangles; the time per game step didn't change measurably. `npm run perf:city` prints the numbers.
- New check `npm run check:city` (also a deploy gate): every city face points outward, the merged geometry is consistent, no city collider pokes onto a road or onto the sidewalk loop the pedestrians walk, nothing is built on a special block, buildings stay under 125 m, every downtown, midtown and docks block has buildings, and the city stays inside its mesh and triangle budget.
- Future tasks from the improvement doc, not started here: its sound, vehicle, character, and money and jobs sections. Stages 5 (cars), 6 (characters) and 7 (sound) already covered parts of those.

### Dec 13, 2026 (stage 9 part 1: DD Arena)
- **New venue on block 4,6** (`arena-model.js`, run by `38-wrestling.js`): an open-air wrestling arena with a raised ring (canvas with the DDW logo, branded apron, padded turnbuckles, three ropes a side), steel steps, ringside barricades with an entrance aisle, four tiers of seats, outer walls with a gate and sign, and a lighting truss. The block's generated buildings are hidden with `ghostBlock` while their random numbers are still drawn, so every other block of the city comes out exactly as before.
- Walk in through the south gate and up the steps; `C` by the ring climbs through the ropes, out onto the apron, or (holding S) down to the floor. Elsewhere `C` still looks back. The ring light and light cones only run when you're within 60 m. The arena is marked on the minimap in dark red.
- `check:wrestle` covers the block, walking in, climbing, the ropes and the lights.
- **Part 2 (same day): matches.** Four wrestlers wait at ringside: THE TITAN (powerhouse), THE PHANTOM (masked high-flyer), THE VIPER (striker) and THE SURGEON (technician). Walk up and press `E` to challenge one (not while wanted), then pick your style with 1 to 4; you keep your own face, take that style's size and ring gear, and your gun is put away. Controls: WASD move, Shift run, left / right mouse light / heavy (three-hit light combo), `E` grapple then light / heavy picks the slam, `R` reverse (a short window on big moves; missing locks it for a moment), hold `F` block (a quarter of strike damage, grapples still go through), `Space` finisher when momentum is full, `X` pin a grounded opponent, `G` lift them up, `1` taunt; running + attack is a clothesline or spear, attacking a grounded opponent is a stomp or elbow drop. 15 moves, health / stamina / momentum meters, a referee count with a kick-out bar (press Space in the green zone, which shrinks as you take damage), a ringside camera, bell, crowd and slam sounds, screen shake. The AI fights in its style, blocks, reverses, uses its finisher, pins and backs off to recover. Win $500, lose $50. Afterwards your look, size, gun, street health and controls come back and you stand at ringside. `check:wrestle` also plays every move from the real controls and 16 AI-vs-AI matches (every style against every wrestler), checking nothing goes through the canvas or ropes and every match ends.
- **Part 3 (same day): friends and ring extras.** Two friends in the ring: press `E` by your friend to challenge them, they press `E` to accept (1 to 4 picks your style first). The challenger's game runs the match and the friend's game shows it, about 15 updates a second; both see the same moves, health, pins and result, and each gets their own prize. Everyone else in the room sees the match too (also a friend's match against a ringside wrestler), and the ring is in use for anyone else until it ends. If a friend leaves or their game goes quiet for 6 seconds, it ends as no contest with no money. Ring extras: run into the ropes and they throw you back across the ring (attack then for a clothesline); `C` by a corner climbs the turnbuckle, and an attack from the top dives onto a downed opponent for extra damage. `check:wrestle` covers all of it with a stand-in friend.

### Dec 13, 2026 (stage 6: real-looking players, clothes and joints)
- **Players are no longer blocky** (`human-model.js`, used by `makeHuman` in `05-player.js`): rounded, tapered body parts on the same joints (so every animation, gun attachment and seat pose still works), a shaped head with a jaw, chin, ears, eyes with lids, brows, nose and lips, and facial hair that follows the jaw. Pedestrians, police and drivers keep their old simple instanced models on purpose (performance).
- **Style Studio (FEEL BLONDE)** gains: BODY (male / female builds), TOP (t-shirt, polo, button shirt, long sleeve, tank top, hoodie, jacket over a tee, with a jacket colour), BOTTOMS (jeans, joggers, shorts), SHOES (sneakers, boots), five new hair styles (side part, long wavy, bob, braids, curly) and two hats (beret, headband). Old saved looks still load; new fields go in the online look array at indices 12 to 16 (older clients see defaults).
- Hair that a hat would burst (afro, curly, spiky, mohawk, bun, side part) is swapped for a cropped cut under a cap, beanie or beret; a headband grows to fit an afro or curls. Long hair, ponytails and braids start below every hat's edge.
- The back print (UNIVERSITY OF TORONTO) moves with the build and sits on the jacket when one is worn.
- New check `npm run check:look` (also a deploy gate): every panel option exists in the model; for every build x hair x hat x facial hair x shades, both eyes, the nose and the mouth are the first thing seen from the front and both sides (fixes the beanie over the eyes); and nothing pokes through: head under hair, hair and head under hats, torso and belt under the jacket, arms under sleeves, legs under shorts, shoes under pant legs, for every combination. `check:rig` now also seats the female build in a jacket, hoodie and boots, wavy hair, a bob with a beret, braids, an afro with a headband and a pony under a cap.
- Cost: about 8k triangles and 33 draw calls per player (geometry shared between players).
- **Part 2 (same day):** POLO (folded collar, two-button placket) and BUTTON SHIRT (collar with points, full placket with six buttons, cuffs) tops; bottoms are now JEANS (back pockets on the seat), JOGGERS (tapered, elastic ankle cuffs, the ankle shows) and SHORTS. Materials are matte: skin, fabric and denim don't shine, hair has a slight sheen, the jacket and shoes look like leather, buttons are plastic. The back print is curved onto the real shirt or jacket surface (4 mm off it, found by casting rays at the mesh), sized to the build, and drawn with square pixels so letters never stretch (long names shrink to fit). Trim, buttons, pockets and the print are laid on with `torsoZ` / `laidPatch` in `human-model.js`. `check:look` also checks that the placket, buttons, back pockets and the print sit on the garment (neither floating nor sunk in).
- `check:bail` and `check:rig` sample every 3rd / 2nd vertex of the detailed body (points are about 1 cm apart), so the deploy checks stay a few minutes long.
- **Part 3 (same day): joints and motion.** Legs now bend at the knee: each leg has a `shin` group at `KNEE_Y` (-0.43), the leg meshes are cut there (`splitLeg`), and a knee ball the leg's size fills the joint. `bendKnees` (in `05-player.js`) flexes the knees most while a leg swings forward and more at a run; it's used by the local player, friends online and online cops, and the jump, skydive (knees bent belly-down, straight in a dive), parachute and roll-along-the-road poses set their own knees. Seated, knees stay straight (so `seat-fit.js` is unchanged). Standing still, the player breathes, shifts weight from foot to foot and glances around (`idleLife` in `35b-step-people.js`). Changing pose (raising or lowering a gun, reloading, guard, block, dodge, jump, fall, landing) blends over 0.2 s instead of snapping (`blendPose`); walk cycles, recoil and punches inside a pose are untouched, and seats are never blended.
- Not done (kept out on purpose, to keep the cost down): skeletal animation, finger and facial animation, new weapon grip poses beyond the existing two-handed aim.

### Dec 13, 2026 (stage 10: police fixes)
- Last good `main` before this: `61a7790` (stage 7).
- **Fixed: stars cleared ("EVADED") while you stood still and no police had shown up.** Cause: the out-of-sight clock started the moment you got a star, so at 1 star it ran out after 7.5 s, half a second after the first unit had even left HQ. Now (`11-wanted.js` `PURSUIT`, `14-law-loop.js`) the clock waits until police have actually found you (a car, an officer or a helicopter had eyes on you); then they stay on you for at least 10 s + 3 s per star before losing them can start the usual out-of-sight countdown. If no unit reaches you within 75 s, the normal countdown takes over. The cheat rule is unchanged: with iamgod on, stars never clear.
- **Second police station, Sunset Precinct** (block 2,4 in the west, `buildStation` in `13-police-heli-hq.js`, marked `precinct` in `01-city-layout.js`, on the map). Units and helicopters leave from whichever station is nearest you, so police reach the far side of town sooner (a far corner went from about 35 s to about 20 to 30 s).
- **Police helicopters chase you from 3 stars** (`13-police-heli-hq.js`): one at 3 and 4 stars, two at 5. They lift off the nearest station roof, circle you above the rooftops and keep you lit. From 4 stars the door gunner shoots at you (about 1 to 2 hits a few seconds; far less deadly than the officers). They follow you while any police can see you and can be outrun in a fast car (they top out at 30 m/s), then circle wider where you were last seen. Only the first one carries a real searchlight, to keep lighting cheap. They show on the big map.
- **You can shoot them down**: about 20 rifle hits (520 hp), a single rocket or homing missile, or a blast next to one. A downed helicopter spins down trailing smoke, explodes where it lands and burns out. Downing one is a cop kill. A replacement comes about 30 s later. Hooks: `rayHit` / `applyHit` (`18`), rockets and blasts (`10`), helicopter missile lock-on (`20`).
- New check `npm run check:chase` (also a deploy gate): police reach you from the far corners and you aren't "evaded" before they chase you, losing them still clears the stars, helicopter counts per star level, rooftop clearance, the door gunner, rifle and rocket kills, the crash, the replacement, outrunning one in a fast car, and the cheat rule. 
- Officers whose shot is blocked by a tree, pole, bench or parked prop now look a few steps to either side for a clear line and move there (`copShoot` in `19`, `updateCop` in `12`), still keeping their firing distance.
- Not synced online: each player's police helicopters are their own (same as the single police helicopter before).

### Dec 13, 2026 (stage 7: sound)
- Last good `main` before this: `5df7fb9` (stage 8).
- The game has sound for the first time: engines that rev and shift with speed (car, supercar, SUV, diesel and bike sounds), tyre squeal, crashes with glass, every gun its own shot, rockets, explosions with distance rumble, police sirens with Doppler, helicopter rotors, footsteps (wet in the rain), punches, doors, rain, wind in freefall and at speed, city ambience, menu clicks. All made in code, no sound files.
- Soundtrack: six original radio stations of generated songs and PURSUIT chase music from 2 stars until you've lost the police. `N` changes station (SHIFT + `N` goes back).
- Settings → Audio: master, music, effects, vehicles, ambience and interface volumes, when music plays (always / in vehicles / off), chase music on or off, station picker, next song, mute in the background. Saved with the other settings.
- The world goes quiet in the solo pause menu and muffled on WASTED/BUSTED; looping sounds are made once and only turned up and down, so switching vehicles, respawning or leaving never doubles a loop.
- New check `npm run check:audio` (also a deploy gate): runs the game with a stand-in audio system and checks no sound before a click, engine pitch and gears, squeal, silence when leaving a car or respawning, sirens, rotors, rain, wind, every effect, the 40-sound cap and clean-up, menus, volumes, music modes, chase music, background tab, no doubled loops, and that every station writes valid songs.

### Dec 13, 2026 (stage 8: map waypoints)
- **Mark a spot on the map and the minimap guides you there** (`waypoint.js`, wired into `32-maps.js` and `35e-step-hud.js`). Open the map (M) and click anywhere to set a waypoint; click its pin again or right-click to remove it. A spot clicked outside the city wall moves to the nearest point inside.
- The route follows the roads: the shortest way along the street grid, preferring fewer turns, and when you're driving it won't send you off backwards. It shows as a purple line on the minimap and the full map, with the waypoint marker pinned to the minimap's edge when it's off-screen and the distance left under the minimap. A soft purple light column stands at the spot in the city so you can see it in the street.
- Works on foot and in any vehicle. In a helicopter (or anywhere outside the city, like the raceway) it's a straight line instead. During a race the race's own checkpoint guide takes over the minimap.
- Light on performance: no pathfinding every frame. The route is checked every 0.3 s, trimmed as you pass it, and re-planned only when you leave it (a plan takes about 0.3 ms).
- It clears when you arrive (12 m in a car, 8 m on foot) with a "DESTINATION REACHED" message, and stays set through respawns and getting busted.
- Online, each player has their own waypoint: it lives only in your own game and is never sent to the room.
- New check `npm run check:waypoint` (also a deploy gate): 400 random routes stay on road centre lines free of buildings, start at you and end at the spot, and aren't much longer than the grid distance; driving and walking the route never re-plans it, leaving it does, arriving clears it; map clicks set and remove it; helicopters get a straight line; nothing about it goes online.

### Dec 13, 2026 (stage 5: detailed cars)
- **Cars look much closer to real ones** (`car-detail.js`, used by `carShape` in `04-vehicles.js`): bodies are no longer flat-sided slabs. The side profile gets extra points so it can bend, then the width is sculpted: sills tuck in, the shoulders roll over, the nose and tail taper in plan view, and the glasshouse leans in (tumblehome). Smooth shading with sharp creases kept (`creaseNormals`), also after crash dents and repairs (`reshade` in `10-damage-explosions.js`).
- New details on every shaped car: lamp housings with chrome reflectors and rounded lenses, a rear light bar, a framed grille with slats and a badge, a lower intake with fog lights, rear diffuser fins, a boot-lip spoiler, door seams and handles, mirrors on stalks, B-pillars, roof edge strips, wipers, a shark-fin antenna (roof rails on the SUV), arch trim, and a dashboard with gauge hood and console you can see through the glass. Doors follow the sculpted body.
- **Traffic is lighter than before**: each car shape's instanced meshes now hold only the cars currently using that shape (packed per frame in `renderTraffic`, paint kept per slot in `SHAPE_COL`), instead of all 24 slots per shape. About 16 shaped cars ≈ 40k body triangles a frame, against ~317k processed before this stage.
- New check `npm run check:cars` (also a deploy gate): body normals agree with their faces and face outward, the body is closed, doors sit within 4.5 cm of the curved body, lamps are on the outside, no trim floats away, each car stays under 16k triangles and 48 draw calls, a dent keeps clean shading and a repair restores it, and packed traffic draws exactly the active cars in their own colour and place.
- New `npm run check:all` runs every check; `.github/workflows/checks.yml` runs it on any branch other than `main` without deploying. The last good build before this stage is commit `39a6414` on `main`.
- Not changed: the boxy truck, bus, ambulance, fire truck and motorbikes (left for the later vehicle pass in the roadmap).

### Dec 13, 2026 (stage 4: police keep their distance)
- **Police give you room to fight back** (`12-police.js`, `14-law-loop.js`, `19-melee-npc.js`). All the distances are in `POLICE_GAP` at the top of the police code.
  - Police cars pull up about 18 m from you (28 m from 2 stars), on foot or when you're stopped in a car, and officers get out from there.
  - Officers without guns out run up to about 7 m and order you to stop. They only walk in to cuff you once you stop moving, so standing still still gets you busted.
  - Officers with guns out pick a firing distance of 24 to 34 m, close in if you're further, back off if you push 8 m closer, and sidestep now and then so they don't stand in a line. They shoot from up to 46 m, and their aim falls off more slowly with distance so they stay a threat.
  - In a car chase, police tail you instead of ramming until 4 stars.
  - Officers count as watching you out to 48 m, so stars don't clear while they stand back.
- New check `npm run check:cops` (also a deploy gate): stopped cars and officers stay back on foot at 3 stars and still hit you, an officer backs away when you walk at him, 1 star still busts you, and police don't drive into your stopped car at 2 stars.

### Dec 13, 2026 (stage 3: helicopter)
- **New helicopter look** (`heli-model.js`, used by `04-vehicles.js`, `13-police-heli-hq.js`, `34-vehicle-physics.js`, `31-online-sync.js`): a smooth modelled fuselage with a wraparound canopy, rear windows and a colour stripe, a tail boom with fin, stabiliser and endplates, skids on cross tubes, engine cowling with exhaust, a full cockpit (seats, rear bench, instrument panel with a screen, cyclic stick), a framed door with a window, drooped four-blade main rotor with tips and a tail rotor. Blades blur into a soft disc as the rotor spools up, and a red beacon flashes while it runs. The police helicopter uses the same model in navy and white with a searchlight pod. All three seats still fit (`check:fit`, `check:rig` now include the helicopter).
- Budget: about 10,600 triangles and 31 draw calls per helicopter (parts merged per material).
- New check `npm run check:heli` (also a deploy gate): the cabin is a closed shell, triangle and draw-call budget, rotor blur and a short flight, dents and repair, dispose and rebuild, and the police helicopter's parts.

### Dec 13, 2026 (cheat wanted-level fix)
- **Wanted level with the cheat on is now harder, not easier** (this replaces the earlier "stars melt away" change below, which was the opposite of what was asked). With the cheat on, stars never fade or clear: losing the police, waiting it out and the respray shop all leave them in place. Crimes count in full. Dying or getting busted still resets them, and turning the cheat off brings normal fading back. (`11-wanted.js`, `14-law-loop.js`)
- New check `npm run check:law` (also a deploy gate): stars stay for 60 s out of sight with the cheat on, dying resets them, and they clear normally with the cheat off.

### Dec 13, 2026 (stage 2: skydiving and diving)
- **Freefall is real physics now**: gravity against air drag that depends on how you hold your body, so you speed up and settle at a terminal speed. Belly to earth ~187 km/h; hold back to flare out (~144 km/h); hold SHIFT to dive head-down (~300 km/h); SHIFT + forward to track, a head-low dive where your body flies forward like a wing (about 180 km/h down and 180 km/h forward, roughly a 1:1 glide). Left/right steer on your belly and turn you while tracking. The body turns about the hips with matching arms and legs (spread, swept back, tight). (`16-onfoot-falls.js` updateAir / poseAir / airLimbs / hipPivot)
- The camera widens and follows tighter as you speed up, rides above you looking down when diving, with a light wind shake and white streaks rushing past at high speed. The speedo shows your full falling speed; the hint bar shows the dive keys in freefall and the canopy keys under the parachute; new "Skydiving" page in Controls. (`35d-step-camera.js`, `35e-step-hud.js`, `config.js`)
- The parachute opening bites harder the faster you were falling, and the auto-open happens higher when you're fast (about 47 m up on your belly, 70 m in a full dive) so it still saves you. Landing while moving across the ground rolls you along it (the stage 1 tumble) instead of a dead stop; a head-first dive meets the ground with the head, not the feet. Short drops off roofs keep the old fall (no flipping head-down when you sprint off one).
- Friends online see your body angle and dive pose (`23-online.js` sends `dv`, `31-online-sync.js` draws it).
- New check `npm run check:dive` (also a deploy gate): terminal speeds for belly / flare / dive / track, the auto chute from a 290 km/h dive, a running landing roll, a straight drop, no part of the body sinking into the ground, and a normal hop staying upright.

### Dec 13, 2026 (stage 1: getting in and out)
- **Bailing out of a moving car is a real tumble now**: you dive out of the door with most of the car's speed, hit the road shoulder first, bounce, and log-roll along it (body across the direction of travel, turning about its own long axis), arms wrapped round your head. The road slows you (rolling costs less than skidding sideways), you come to rest on your back or your front and get up. About 2 turns and 8 m at 30 km/h, 5 turns and 22 m at 60, 11 turns and 84 m at 140. Walls, poles and parked cars stop the whole body (feet, middle and head), and hitting one hard costs health. Bike crashes at speed use the same tumble. Friends online see you roll. (`16-onfoot-falls.js` startTumble / updateTumble / poseTumble; `35b-step-people.js`; `23-online.js` and `31-online-sync.js` send and draw it)
- **Get in from either side**: walk up to the passenger side and you get in by the front passenger door, then slide across to the wheel (`05-player.js` entryDoor and the "shift" phase). Getting out is still by the driver's door. A car with someone at the wheel still makes you go round and pull them out of the driver's door.
- Lying down after any knockdown can be face up or face down now (`player.lieSign`). You can't get into a car while you're still on the ground.
- New check `npm run check:bail` (also a deploy gate): bails at 30 to 140 km/h, a bail straight into a wall, a bike crash, and getting in from the passenger side of every car with three big hair styles, checking every body vertex stays inside the car on every frame of the slide. `check:rig` no longer fails at random (police could arrive mid-test after a cruiser entry).

### Dec 13, 2026
- **Wanted level with the cheat on** (replaced, see the cheat wanted-level fix above): stars now melt away, one every 2.5 s even in a chase, and all of them 2 s after the police lose sight of you (the helicopter alone doesn't count). Crimes add only 30% heat while it's on. (`11-wanted.js`, `14-law-loop.js`)
- **Police more lenient without the cheat**: one star now takes about 3 crimes in front of the police or 5 to 7 unseen (`STAR_HEAT[1]` 30 → 60; witness reports 70% likely, 4 to 8 s later; unwanted heat cools at 1.5/s). The first unit takes 7 s to roll out (`DISPATCH_DELAY`), and units arrive every 4 to 8 s (was 2.5 to 5).
- **Style studio renamed FEEL BLONDE** everywhere it's shown (menu, city sign, map, zone name).
- **Stronger brakes**: more braking force, no lurch into reverse when the car stops, and the tyres scrub off sideways slide while braking. From 54 km/h the GT stops in about 5 m (was 9 m). Race brakes stronger too. (`34-vehicle-physics.js`, `29-race-physics.js`)
- **Nobody pokes out of vehicles**: new `seat-fit.js`, checks and deploy gate (see the rule above). Cars built with `carShape` got a floor pan and wheel tubs (inner arch liners), the ambulance cab glass closes a gap, the supercar is a two-seater, and seated pedestrians are drawn at most full size.

## Workflow

- `npm run dev` / `npm run build`. Work goes on a branch first: pushing any branch except `main` runs every check and the build (`.github/workflows/checks.yml`) without deploying. Merge to `main` only when that passes; push to `main` deploys to Cloudflare (after `check:fit`, `check:rig`, `check:bail`, `check:dive`, `check:law`, `check:heli`, `check:cops`, `check:cars`, `check:waypoint`, `check:audio`, `check:chase`, `check:look`, `check:wrestle` and `check:city`, `check:garage`, `check:roofs`, `check:props`, `check:entry` pass). Before a big change, note the last good `main` commit in the changelog so it can be restored (`git revert` or reset to it).
- Find where something lives: `grep -n "export function NAME\|export let.*\bNAME\b" src/game/*.js`.

### R82 map shows only playable places (A-map)
- `gps.js` gives each named place a `use`; `mapPlaces()` (full map pins and the GPS panel) lists only places with one; docks with boats added; police stations, food counters, landmarks and plain sites left off. Gate `check:mapuses`. Notes: `docs/handoff/map-markers.md`.

### B1 officers on foot capped (A-bugs, Dec 21 2026)
- `12-police.js`: `footCap`, `spareOfficer`, `sendOfficersHome`; `deployOfficers` reuses far officers at the cap and
  records `v.ai.crew`. `14-law-loop.js`: cleared police cars send their far officers home. Gate `check:copcap`.
  Notes: `docs/handoff/police.md`.
### R71 Last Stand (A-holdout)
- New co-op minigame **LAST STAND** (and **LAST STAND ENDLESS**) at **FORT HALCYON**, open ground in the far south-west of the new map (`src/game/mg-holdout.js`, registered in `minigames.js`). A sandbag compound (solid only while playing) round a radio mast; 8 escalating waves of armed gangs (gunmen, brawlers, rivals from wave 3, armoured ones from wave 4) from the shared enemy system (`mg-npc.js`, unchanged). Hold the ring round the mast: enemies in it with nobody there fill a capture bar (12 s) that loses the game. Breathers between waves. 1 to 4 players, police and the cheat off, no PvP; host runs the enemies, friends see them. Score: waves x 500 + kills x 100. Gate `check:holdout`. Notes: `docs/handoff/holdout.md`.
### R69 Bounty hunting (A-bounty)
- New co-op minigame **BOUNTY BOARD** (`src/game/mg-bounty.js`), start at the **BAIL BONDS OFFICE** on the plaza in front of the police HQ. Three bounties in a row (more guards, a tougher target, a wider search each time): track the target in a search circle that shrinks as you close in (map, minimap, GPS, "last seen" on the HUD), spot it (it runs, its guards fight), wound it until it gives up (kneels, hands up), hold E next to it for 2 s to cuff it, then whoever cuffed it brings it back before the time runs out while backup gunmen chase. Dead or alive: a kill pays half. Pay split across the crew with `addMoney`, once per bounty. Police and the cheat off, no PvP, 1 to 4 players.
- `mg-npc.js`: new kind `mark` (flees along the streets, fires back up close, gives up instead of dying when the activity says so), `releaseEnemy()`, net flags 256 (gave up) and 512 (cuffed) with kneeling rigs for friends. `08-peds.js`: the kneeling pose. Every other kind unchanged.
- Online: the host runs the NPCs and sends `{ b, st, c, tl, pd, n, e }`; a friend's cuff is a direct `mg` message with `bc` that the host checks by distance. Handoff: `docs/handoff/bounty.md`. New gate `npm run check:bounty` (in `check:all`).

### Online plan 31.1-31.2: world database and accounts (A-online, Dec 21 2026)
- `worker/world.js` (`World` Durable Object, `world:main`, `/api/*`), `worker/db.js` (add-only migrations),
  `worker/accounts.js` (sign-up/in/out, recovery, PBKDF2, lockout, sessions), `worker/blocklist.js`.
  `worker/index.js` exports `World` and routes `/api/`; `wrangler.toml` binding `WORLD`, migration v3.
  Harness `scripts/worker-harness.mjs`; gates `check:worlddb`, `check:accounts`. Notes: `docs/handoff/online.md`.

### Online plan 31.3: sign-in screen (A-signin)
- `src/game/account.js` (client for `/api/signup|signin|signout|recover|me`, session `{ token, name }` in
  localStorage `dd_session`, offline falls back to guest), `src/ui/AccountPanel.jsx` (sign-in screen and account
  chip), hook in `src/DriftDistrict.jsx` (username becomes the player name). Gate `check:signin`. Notes:
  `docs/handoff/online.md`.

### Online plan 31.4: saves (A-online, Dec 21 2026)
- `worker/saves.js` (clean and store one save per account; `/api/save`, `/api/load` in `worker/world.js`),
  `src/game/save.js` (load on sign-in, save every 30 s, on close and before sign-out), `account.js` `beforeSignOut`,
  `DriftDistrict.jsx` starts saves and exposes `ui.setLook`. Gate `check:save`.
- 31.5: `scripts/check-secrets.mjs` (gate `check:secrets`): no secrets in the public repo.

### Online plan 32.3: rejoin rules (A-online, Dec 21 2026)
- `src/game/resume.js` decides where a returning player appears (back within 30 min, home, or arrested if they left
  wanted); `save.js` applies it after a load; `/api/load` returns the server clock. Gate `check:resume`.
### Online plan 34.1: home catalogue and ownership (A-property, Dec 21 2026)
- `src/game/property-data.js` (18 homes, doors on built plots), `worker/property.js` (buy/sell, one owner per guarded
  home, 2 per player; closed until stage 33 money), migration 2 `owned_properties`, `/api/homes`, `/api/home/buy|sell`.
  Gate `check:property`. Notes: `docs/handoff/property.md`.
### Online plan 41.1: the bigger sea (A-sea)
- The sea grows south (+z) and east (+x) only: `SEA_FAR = { e: 700, s: 700 }` (`world-plan.js`) next to `SEA_MARGIN`
  (150 m, still the west and north margin); `PLAY` (`01-city-layout.js`) is x -590..1120, z -590..1080 on the new map.
  The edge (people clamped, `coastPush`, boats clamped) reads `PLAY`, so it moved out at sea only.
- `src/game/sea-far.js` (new): `farBed` (past the ground grid the bed shelves from 7.5 m at 150 m out to about 32 m at
  420 m; installed into `terrainAt` through `terrain.js` `setOutsideFn`), `SEA_BED` hooks for the islands, `farOut`,
  `seaNearBox` / `seaBox`, `buildSeaLook` (world-build.js calls it: the depth-shaded water grid at its old size, the
  deep ring carries the far sea) and a coarse far sea floor drawn only under water (built on the first dive).
- Maps: `32-maps.js` `drawSeaBack` (the sea out to the edge under the map picture, full map and minimap via
  `35e-step-hud.js`); the full map zooms out further on the new map.
- Gate `check:bigsea`; perf `scripts/sea-perf.mjs` (mainland frame time, before/after in `docs/handoff/sea.md`: within
  5%, same draw calls). Island spots for 41.2-41.5 in world coordinates: `docs/handoff/sea.md`.
### Online plan 32.4: message diet (A-diet, Dec 21 2026)
- `src/game/31-online-sync.js` `DIET` (`hz` 10, `keep` 1 s, `close` 0.5 s, `predict` 0.2 s) and `dietGate`: my state
  goes out at 10 Hz (was 12) and is skipped while nothing moved and nothing changed, with keep-alives;
  `23-online.js` `sendState(gate)` asks the gate (no gate: always sends). Events, direct messages, the race grid and the
  host's world are unchanged. Idle 720 -> 60 messages a minute, moving 720 -> 600. Gate `check:netdiet`; notes in
  `docs/handoff/online.md`.
### Online plan 33.2: Cash and Bank on the HUD, prizes paid by the server (A-econ, Dec 21 2026)
- `src/game/economy.js` (new): the one client money module. Signed in: mirrors `{ cash, bank }` from `/api/wallet`
  (on sign-in, every 30 s, after every prize), `econ` + `onEcon`, `requestPrize(kind, id)` (no amount is ever sent;
  nothing asked while iamgod is on), `serverMoney()`. Guests: no request at all.
- `worker/prizes.js` (new) + `/api/prize` in `worker/world.js`: the prize table (amount, pace per kind or group, 20 s
  between any two prizes, $75,000 a day), paid once per run id through `wallets().change(uid, amount, "prize",
  "<kind>:<id>")`. No migration.
- `38-wrestling.js` `addMoney(n, kind, id)`: guests keep the local `dd_money` wallet; signed in, only a prize kind
  goes (to the server). `wallet` mirrors the server's Cash while signed in (gun shop). DD Arena results pay
  `arena-win` / `arena-lose`. `activity.js` `runPrize`: a won run asks for the activity's prize (not with iamgod on
  now or at the start). `mg-heist.js`, `mg-bounty.js`: on-screen amounts only for guests.
- HUD: `MainMenu.jsx` `MoneyHud` / `moneyPlace` / `TOP_BAR` (the 33.6 top bar with Cash, Bank and a level
  placeholder, top centre on wide screens; one line in the top-left stack on phones), mounted in `DriftDistrict.jsx`.
  The 33.6 side list and N menu stay unmounted. Gate `check:economy`; `check:menu` covers the mounted state. Notes:
  `docs/handoff/money.md`.
### Online plan 37.1: missions engine, server reservation, tokens and payouts (A-missions)
- `src/game/missions/catalogue.js` (pure, shared with the Worker): the mission list, `registerMissions` /
  `checkMission` (format in `src/game/missions/format.md`), built-in test job `courier-test` (never started by the
  live server). `src/game/missions/engine.js`: `createMissionEngine(deps)` and the game's `missions` instance, stepped
  by `activity.js` `onActivityTick`; step kinds `goto`, `hold`, `signal` (+ `registerStepKind`); not imported by the
  game yet (37.6 mounts it).
- `worker/missions.js` + migration 7 (`missions`, `mission_members`, `mission_cooldowns`, `mission_xp`,
  `mission_log`): `/api/mission/start|accept|finish|fail|status`. Random mission token (hash stored), invited crew
  must accept, finish checks time and loot and pays each share once through `wallets().change(..., "mission",
  "mission:<ref>:<uid>")`, cooldowns, XP, a 2-minute hold past the max time. Gate `check:missions`; notes
  `docs/handoff/missions.md`.


### Online plan 35.2: registration shops, chop shop, trackers (A-register)
- `worker/vehicles.js`: `Vehicles` (table `vehicles`, migration 7 in `worker/db.js`, `VEHICLES_SCHEMA`): `register`
  (15% of the catalogue value, min $1,000, through `wallets().change(uid, fee, "registration", "reg:<key>")`; plates
  from the username; a free garage slot = the slots of the homes you own, the motel room counts 1), `park` (24 real
  hours, no slot, at most 2), `chop` (10-20% by tier and damage, `chopShare`; reason `"carsale"`, an earning, source `"chop:<key>"`;
  4 min cooldown, 4 a day), `list`. Each refusal has a `code` and the shop's reason; one action per car key.
  Routes in `worker/world.js`: `/api/cars`, `/api/car/register`, `/api/car/park`, `/api/car/chop`.
- `src/game/car-register.js` (new): `SHOPS` (3 Clean Plates shops, Rustbucket Salvage chop shop, new map only; ring and
  sign), `carReport` (key, model, colour, mods, damage, wanted, flags), `regHint` / `regKey` (E in a car on a ring),
  trackers (`meetCar`, `stepTracker`: some Sport/Exotic street cars; a star after 30 s unless no police within 200 m),
  `regGpsPlaces` (map uses `plates` and `chop`, signed-in players only). Guests: no shops on the map, no trackers,
  no API call. One-line hooks: `35c-step-world.js` (step), `35b-step-people.js` (prompt), `33-input-handlers.js` (E),
  `gps.js` (places, uses), `09-carjack.js` (`v.origin = "street"`).
- Gate `check:register`; `check:mapuses` knows the two new uses; `check:worldwire` expects 7 migrations. Notes
  `docs/handoff/registration.md`.
### Online plan 33.4: prices on everything (A-prices, Dec 21 2026)
- `worker/prices.js` (new): the one price list (ammo per box, armour, clothes per item, repairs by damage %, respray
  and mods) and `shop(wallet).buy`; `/api/buy { token, kind, item, qty?, id }` in `worker/world.js` charges the listed
  price once per id through `wallets().change` (reasons ammo, armour, clothes, repair, mod). No migration.
- `src/game/shop-buy.js` (new): client `buy()` (guests: free, no request), garage press pricing, the clothes cart
  payment; refreshes `economy.js` after each purchase. `look-studio.js`: `clothesCart` / `revertCart`.
- Gun shop (`gunshop.js`, `GunShopMenu.jsx`): signed in, ammo, grenade refills and body armour cost money; guns stay
  free (36.1). `StyleMenu.jsx`: cart, prices, pay on leaving. `GarageMenu.jsx`: prices, pay before the change.
  Guests see every shop as before. Gate `check:prices`; notes `docs/handoff/prices.md`.
### Online plan 37.2: contacts, reputation and the job board (A-jobs, Dec 21 2026)
- `src/game/missions/contacts.js` (pure, shared with the Worker): six original contacts (Nadia Voss fixer, Elliot
  Crane broker, Rosa Quintero car exporter, Dez Holloway gang boss, Iko Brandt smuggler, Walt Pruitt bail bondsman),
  reputation levels 1-5 from XP (`REP_XP` 0 / 500 / 1,500 / 3,500 / 7,000), `callsFor` (a call per level-up, with the
  jobs it unlocked), `boardSections` (only jobs you can take, plus the next level as locked). Mission data: `contact`
  is checked against `CONTACT_IDS`, new optional `minRep` (1-5) and `repXp` (default the job's `xp`).
- `worker/missions.js`: reputation = the sum of `rep` frozen into each finished, uncheated job's `result` for the
  players in it (no new table, no migration). `start` refuses a job above the leader's level; `status` returns `rep`
  per contact and `locked` rows; `finish` returns the leader's new standing and `calls`.
- `engine.js`: rows carry `contact`, `contactName`, `minRep`; gated jobs are `locked` ("Rep 3 with ..."; guests stay
  at level 1); `rep()`, `takeCalls()` (a level-up seen on a refresh; localStorage `dd_rep_seen` per account name).
- `src/ui/job-board.jsx` (imported by `src/main.jsx`): the board on O (own React root, capture key listener added at
  load so it runs before the game and the radio), `JobMenu.jsx` in contact mode, call cards, a Jobs button on phones,
  a status refresh every 5 min while signed in. `LaptopMenu.jsx` takes `jobBoard` for its Jobs tab.
  Gate `check:contacts`; notes `docs/handoff/contacts.md`.
### Online plan 33.5: death and arrest losses, giving cash, cash bags, cheats earn nothing (A-losses)
- `worker/losses.js` (new) + migration 8 (`cheat_flags`, `cash_bags`): `/api/loss` (death 10% of Cash, min $100, max
  $10,000; arrest 20%, min $500, max $25,000; Cash only, once per event id; a player kill drops half as a cash bag,
  within the dead player's daily giving allowance), `/api/give` (Cash to a signed-in player by name, $10,000 a day per
  giver, never yourself), `/api/bag` (first to ask gets it, 5 minutes), `/api/cheats` (iamgod on: no earnings for 6
  hours, refreshed while on; off: 10-minute cool-down; a menu code: 10 minutes). All routed from one block in
  `worker/world.js`; a flagged leader's mission finishes with `cheats: true`.
- `worker/money.js`: reasons `death`, `arrest`, `give` (Cash only), `gift`, `bag`, `carsale` (credits); `EARNINGS`
  (prize, mission, bag, carsale) refused while `opts.noEarn(id)` (the cheat flag); `transfer()` for gives (two rows,
  one transaction). `worker/prizes.js` answers a flagged claim 403 "Cheats on: no earnings."
- Game: `src/game/give-cash.js` (new): `cashFate` from `14-law-loop.js` `wasted()` / `busted()` (signed in, free roam
  only), the killer from `hitMeT` (2 s), cash bags (meshes, `{ k: "cash" }` direct messages via `23-online.js`
  `directMsg`, pick up by walking or driving over), the O key give panel (4 m, on foot), `updateCash` each frame from
  `updateLaw`. `economy.js`: `reportLoss`, `giveCash`, `pickBag`, `syncCheats`, `cheatUsed`, `econ.noEarn`;
  `free-roam-cheats.js` menu codes call `cheatUsed()`. HUD: `TopBar.jsx` "Cheats on: no earnings" (from
  `DriftDistrict.jsx` `money.noEarn`). Guests: unchanged, no requests. Gate `check:money`; notes
  `docs/handoff/money.md`.
### Online plan 37.5: the finished minigames as missions (A-mghook)
- `src/game/missions/data/existing.js` (new, no imports): `EXISTING_MISSIONS` (Bounty Board / bail bondsman,
  Last Stand / gang boss, the Meridian Job / fixer: real jobs, Rep 1, solo or crew), `JOB_LOOT` and `bountyLoot`.
  `catalogue.js` imports it and registers it at the bottom; new optional fields `minigame` and `lootStep`,
  `missionByMinigame(actId)`; step kind `minigame`.
- `src/game/missions/engine.js`: the `minigame` step kind (board: GPS to the start via dep `guide`; done on
  `signal(<activity id>)`), `start(id, { fromActivity, cheated })`, quiet `fail`, `cheat()`, `leaveJob()`, and
  `createMinigameBridge` / `minigameJobs` (registered with `activity.js setMissionBridge`).
- `src/game/activity.js`: calls the bridge at run start (`go`) and end (`toResults`, `wrapUp`) for activities that
  run as missions, with `def.missionLoot(ctx)`; `runPrize` skips them. `mg-bounty.js`, `mg-holdout.js`,
  `mg-heist.js`: `missionLoot` (marks, waves, bags). `worker/prizes.js`: `bounty`, `holdout`, `holdout-endless`,
  `heist` removed. `worker/missions.js`: loot must be a whole number of `lootStep`. Guests unchanged, no API calls.
  Gate `check:mghook`; notes `docs/handoff/missions.md`.

### Online plan 35.3: garage slots, one car out, insurance, impound, sell back (A-owncar)
- `worker/vehicles.js` + migration 10 (`vehicles.state/trip/seen/near/due`, table `car_friends`): take out at your
  home's door (one car out), pings (3 min silent = logged off, 10 min nobody near = abandoned: home), events per trip
  (destroyed -> insurance claim $500-$5,000 by value, reason `insurance`; arrested -> impound, $500 reason `fee`, the
  car comes out at the station), sell back 50% once (`carsale`), register a parked car later, friends allowed to
  drive. Routes `/api/car/*` in one block of `worker/world.js`; `/api/cars` returns states, homes, friends.
- `src/game/owned-cars.js` (new): garage prompt and DOM list at doors (`property-data.js` doors), spawn at the drive
  or kerb, the out car kept off stolen-car clean-ups (`stored`), busted seen from `overlayT`/`lastFate`, HUD refresh.
  Hooks: `car-register.js` (step, E, sell-back prompt, registration adopts the car), `35b-step-people.js` (prompt
  line), `25-passengers.js` `yankRequest` (refuse a friend not allowed). Gate `check:ownedcar`; notes
  `docs/handoff/owned-cars.md`. `check:worldwire` now expects 10 migrations.
### Online plan 36.1: gun prices, owned weapons on the server (A-guns)
- `worker/prices.js`: `GUNS` (pistol $1,200 ... rocket launcher $50,000; melee free), kind `weapon` in `/api/buy`
  (reason `weapon`, once per gun), `armory(sql)` over the new `owned_weapons` table (migration 10, `worker/db.js`),
  `keepOwned`. `worker/world.js`: `/api/load` filters the save's weapons to owned guns plus melee and returns `guns`;
  new `/api/guns`.
- Game: `src/game/guns-owned.js` (new: the server's list), `save.js` hands it over on load, `shop-buy.js` after a
  purchase. `gunshop.js`: `syncOwnedGuns` (first list after sign-in strips guns you don't own, hands back owned ones),
  paid `buyGun`, TAKE · YOURS, no take-all signed in, `applyKit` (the respawn kit = your own guns), guests unchanged.
  `GunShopMenu.jsx`: BUY · $price / TAKE · YOURS / ON YOU. Gate `check:gunsowned`; notes `docs/handoff/guns-owned.md`.
### Online plan 37.3: house robbery and the fence (A-robbery)
- `src/game/missions/data/houses-1.js` (pure): six houses as real fixer jobs (low/mid/high, Rep 1/2/3, $3,000-$19,000
  plus +10% scouted, +20% night), what each tier's house holds. `catalogue.js` registers them (new fields `respawn`,
  `flagEvery`). `worker/missions.js`: one crew per house while it runs, its loot back an hour after it pays, the night
  flag at most once per 12 minutes per leader (`flag_capped` in the log); status `taken`.
- `src/game/missions/robbery.js`: one activity per house at its front door (registered from `minigames.js`), run
  through the 37.5 bridge (`engine.js` now also sends the activity's `missionFlags`). Interiors are box houses built
  once with `interior-kit.js`, high above their plots (decks for floor and ceiling, colliders switched on only during
  a run); guards are `mg-npc.js` peds with their own step (`nav`, view cones, a grid to chase on). Police stars wait
  while you're inside. `src/game/fence.js`: the fence (place `fence`) where valuables are sold. Gate `check:robbery`;
  notes `docs/handoff/robbery.md`.

### Online plan 35.4: call your car (A-owncar)
- `src/game/call-car.js` (new): Shift+K on foot (a window capture listener, so plain K stays the knife and
  `33-input-handlers.js` is untouched) or "Call it" in the garage list calls your car. `spawnPlan` picks a road spot
  150-300 m away out of the camera's view and away from other players; `planPath` routes it with `road-net.js`
  `routeBetween`, kept to the right lane, ending at the kerb beside you; `stepCallCar` drives it with the real physics
  through `v.motorInput` (lookahead steering, slows for bends, brakes for traffic, people and you, passes a parked car,
  backs up when stuck, skips ahead unseen after three tries or a jam that never clears), then hazards. No road where you
  stand: it parks at the nearest road point. Blip: `drawCallMini` (one line in `35e-step-hud.js`) and `callGpsPlaces`
  ("YOUR CAR" on the full map through `car-register.js` `regGpsPlaces`).
- `worker/vehicles.js` `Vehicles.call` + route `/api/car/call { id? }` in `worker/world.js`: the car out, else the one
  you drove last (or the chosen one) comes out; wrecked/impounded refused; 60 s cooldown per player kept in the World
  object's memory (no migration). `owned-cars.js`: `ownedCall`/`ownedNow`/`ownedSigned`, `setCallHook`, "Call it" on
  out rows and cars at another home. Gate `check:callcar`; notes `docs/handoff/call-car.md`.

### Online plan 36.2: carry limit, one weapon per slot (A-carry)
- Signed-in players carry at most 6 weapons, one per slot: melee (bat, axe), pistol (pistol, revolver), SMG,
  shotgun, rifle (assault rifle, sniper rifle), heavy (rocket launcher). Fists take no slot; the Tactical Belt's
  grenades and knife aren't weapons here and never count. Guests play as today (PLAN.md: guest play unchanged).
- `src/game/carry-limit.js` (new): the slot map (`CARRY_OF`, `carrySlot`), `carryActive()` (signed in, not under
  iamgod or a running minigame), `carryBlocker(id)`, `stowGun` (owned, not carried, rounds kept in `stash`) and
  `enforceCarry(now)`, run each frame from `20-weapons.js` `updateCombat`, which trims anything over one a slot
  (held gun first, then the one you've had longest, then the save's, then one you own) after iamgod or a minigame
  ends, the respawn kit, or a load.
- Swaps: `20-weapons.js` `updatePickups` offers a swap at a street pickup whose slot is taken (on foot; from a car it
  is left); `weapon-drop.js` shows it (`dropPrompt`), takes it on E (`pickupKey`), swaps a gun picked up off the
  ground, and has `dropToGround(id)` (the swapped gun lies at your feet with its rounds; 36.4 can reuse it).
  `gunshop.js` `slotRoom`: buying or TAKE · YOURS puts your old gun away if it's yours, else leaves it on the floor;
  `syncOwnedGuns` strips first, then hands back only into free slots; rows carry `swaps` (`GunShopMenu.jsx` SWAPS YOUR).
- Wheel: `wheelState()` adds `slots` (`carrySlots()`), drawn by `WeaponWheel.jsx`; `items` stays by weapon number for
  the pause menu. Gate `check:carry`; notes `docs/handoff/guns-owned.md` (carry limit).

### Online plan 37.4: store holdups, assassination contracts, car export orders (A-pack1)
- `src/game/missions/data/pack1.js` (pure, shared with the server; one import, the 35.1 car catalogue): three 24/7
  stores (`STORES`, the gang boss, Rep 1, $500 + the bag up to the till: $500-$2,500, `respawn` 15 min per store),
  three contracts (`CONTRACTS`, the broker, Rep 2, fee + a $1,000 briefcase as loot, a +25% bonus flag for the
  client's method: $5,000-$15,000), three export orders (`EXPORT_ORDERS`, Rosa, Rep 1-2: `payout.max` = the order's
  10-25% share of the model's catalogue value, worked out here so the server pays from the same numbers; damage scales
  the loot, `exportLoot`). `PACK1_MISSIONS` is registered by `catalogue.js`.
- `src/game/missions/holdup.js`, `assassination.js`, `export.js`: one activity per job (the job's id), loaded by
  `minigames.js` with a dynamic import after the robbery houses; the 37.5 bridge reserves and pays each. Holdup: a box
  shop inside high over each store's lot (like the houses), the clerk an mg-npc ped who fills the bag while covered by a
  gun, fights back by chance; the silent alarm's stars on the way out. Contract: the target and 2-5 guards (mg-npc peds
  with this file's own step) at a spot or walking street corners; the alarm makes the target run (it can get away);
  the method checked when the target goes down. Export: three bays at the docks; a street car of the model stopped in
  its bay is delivered and taken off your hands. No server change: `respawn`, `bonuses`, `lootStep` and the caps
  already do it. Gate `check:pack1`; notes `docs/handoff/pack1.md`.
### Online plan 35.5: mods and paint saved to the registered car (A-owncar)
- `src/game/car-mods-save.js` (new): `startCarMods` (from `car-register.js` `stepCarRegister`) sets three hooks in
  `shop-buy.js` (`setGarageHooks`): `tag` names your registered car out on a paid Ayan Autos purchase, `free` sends the
  car's whole look (`lookOf`) after a free change, `refused` turns the car into a plain one when the server no longer
  has it out. Other cars and guests: no hook fires.
- `worker/vehicles.js`: `cleanLook` keeps all ten mods (levels 0-3); `modChange(item, val)` maps a `MODS` item to a
  stored change (colours only from `MOD_PAINTS`/`MOD_RIMS`/`MOD_NEONS`, the shop's lists); `Vehicles.modTag` (checked
  before the charge), `saveMod` (after it), `saveFree` (free differences only). Routes in `worker/world.js`: `/api/buy`
  takes `car: { id, trip, val }` for kind `mod` (answers `saved`, `look`); `/api/car/mods { id, trip, look }`. No
  migration (the `look` JSON column from 35.2).
- `owned-cars.js` `spawnOwned` restores finish, tint, spoiler and handling as well; `GarageMenu.jsx` shows
  "SAVED TO YOUR CAR". Gate `check:carmods`; notes `docs/handoff/car-mods.md`.
### Online plan 36.3: weapon lockers in homes (A-locker)
- `worker/lockers.js` (new, table `lockers`, migration 12 in `worker/db.js`): a locker per home you own (the motel
  room is everyone's), slots by tier from `property-data.js` `locker` (motel 2, apartment 4, house 6, villa 8,
  mansion 12), one gun with its rounds per slot. Only guns in `owned_weapons` go in (pickups, melee and the iamgod
  loadout don't), none while the cheat flag says iamgod is on, each gun in one locker at a time (unique index),
  rounds capped per gun (`LOCKER_AMMO`). Take can swap (`put`: the carried gun into the same slot). Sold homes keep
  their rows (take only). Routes `/api/lockers`, `/api/locker/store`, `/api/locker/take` in `worker/world.js`;
  `/api/load` leaves locker guns out of the save's weapons and answers `stored` (also on `/api/guns`).
- `src/game/locker.js` (new): the locker spot beside each owned home's door (clear of the garage door's E), a tan
  ring, the prompt (`lockerHint`, one line in `35b-step-people.js`), E through its own capture listener, a plain DOM
  panel (Store / Take / Swap), `stepLocker` from `20-weapons.js` `updateCombat`. Signed in only; guests unchanged.
- `guns-owned.js` `setStoredGuns` / `inLocker` / `ownedFree` (from `save.js`); `gunshop.js` hands back, gives in the
  respawn kit and puts away only `ownedFree` guns (`GunShopMenu.jsx` IN YOUR LOCKER); `carry-limit.js` stows only
  those. Gate `check:locker`; notes `docs/handoff/lockers.md`.
### Online plan 35.6: boats and helicopters you own (A-owncraft)
- `src/game/craft-values.js` (new, pure data, also imported by the Worker): `craftValues` (`boat:motor`, `boat:speed`,
  `boat:cruiser`, `heli`; the Coast Patrol launch has none), `CRAFT_HOMES` (`marina`, `helipad`), `CRAFT_MAX` = 3.
- `worker/vehicles.js`: boats and helicopters are rows of `vehicles` whose `home` is `marina` or `helipad` (no
  migration). `CARS_ONLY` keeps the car queries (slots, the garage list, the car call, one car out) to cars; car routes
  refuse a craft id (out at a door, call, sell back, mods). `bringOut` sends home only one of the same kind (car, boat,
  helicopter). `event` "arrested" on a craft sends it home (no impound). New: `craftRows` (listed as `craft` on
  `/api/cars`), `checkCraft`, `registerCraft`, `craftOut`, `callCraft` (cooldown per kind in `this.calls`). Ping,
  event, claim and sign-out reuse the 35.3 routes. Routes `/api/craft/register`, `/api/craft/out`, `/api/craft/call`
  in `worker/world.js`.
- `src/game/owned-craft.js` (new): the two desks (`DESKS`, ring and sign built on a local generator, signed-in only),
  berth / pad finding (`spotsNear`, `berthOk` with the hull's waterline and room ahead, `padOk` with the rotor's
  clearance, `pickSpot` out of sight first, `callAnchors`), `spawnCraft` / `adoptCraft` / `dropCraft`,
  `stepOwnedCraft` (pings, destroyed, busted, the swap after registering, released wrecks cleared), prompts and E
  (`craftFootHint` through `owned-cars.js` `ownedHooks.hint`, `craftDriveHint` and `craftKey` from `car-register.js`
  `regHint` / `regKey`), the desk list (plain DOM), `craftRefuse` (the online lock through `ownedRefuse`),
  `craftGpsPlaces` (uses `boat` / `heli`). Gate `check:ownedcraft`; notes `docs/handoff/owned-craft.md`.

### Online plan 36.4: death and arrest weapon rules (A-death)
- `src/game/death-weapons.js` (new): `14-law-loop.js` `wasted()` / `busted()` call `fateWithArms(kind, cashFate)`:
  signed in and in free roam, a death halves every carried gun's rounds and drops the gun in your hand
  (`weapon-drop.js dropOnDeath`: 60 s of game time, a number friends can ask for), an arrest takes every carried gun
  but melee. What was dropped or taken rides the 33.5 Cash report (`give-cash.js cashFate(kind, arms)`,
  `economy.js reportLoss(..., arms)`); the answer's `guns` replaces the owned list. `respawnPlayer` skips the kit when
  `noFreeKit()` (signed in, free roam, list known). iamgod: only guns carried before it count.
- `worker/losses.js`: `/api/loss` also takes `hand` / `guns`; `weaponLoss` revokes owned, non-locker guns once per
  event id (`weapon_losses`, migration 13 in `worker/db.js`); `setArms` from `worker/world.js`.
- Friends take a death drop: `weapon-drop.js` `nearPeerDrop` / `gunMsg` over `{ k: "cash", c: "gun" }` direct
  messages (`give-cash.js cashMsg`; `gunLink.send`). Cash messages now carry their kind in `c` (`t` was overwritten by
  `netDirect`, so bags and gifts never crossed the network). Gate `check:locker`; notes
  `docs/handoff/death-weapons.md`.
### Online plan 39.2: daily house income (A-income)
- `worker/property.js`: `home_vaults` (migration 13 in `worker/db.js`) holds each owned home's vault cash, `accrued`
  (the World clock time income was worked out to) and `earned`. `accrue(user, id)` adds 1% of a guarded home's list
  price per real day (`INCOME_RATE`, `incomePerDay`), in whole dollars with the part-dollar carried, capped by the
  vault limit (time spent full earns nothing); called by `/api/homes` (answers `stored`, `earned`, `income`),
  `vault`, `move` and `sell`. Buying starts a fresh row; selling pays the vault out (reason `sale`) and deletes it.
- `worker/world.js`: `/api/vault`, `/api/vault/move` (cash only, the `VaultScreen.jsx` move shape); `moneyFor` adds
  `cashOf`, `stash`, `unstash`. `worker/money.js`: reasons `vault_deposit` (Cash only), `vault_withdraw` (credit).
  The cheat flag doesn't stop the income (the house's money, like `sale`). Server only: the vault screen isn't
  mounted yet. Gate `check:raids` (stage 39); notes `docs/handoff/house-income.md`.
### Online plan 38.1: armored trucks, the jewelry shop, the bank branch (A-rob2)
- `src/game/missions/data/robberies-2.js` (pure, no imports): two truck jobs (`TRUCKS`: the gang boss Rep 2, the broker
  Rep 3; `crewOnly`, crew 2-4; $10,000 + $2,000 a bag, $10,000-$30,000; three road loops each), the jewelry shop
  (`JEWEL`, the fixer Rep 2, ten cases, $5,000-$15,000) and the bank branch (`BANK`, the fixer Rep 3, tellers and four
  vault bags, $15,000-$40,000); `ROBBERIES2_MISSIONS` is registered by `catalogue.js`. One crew per job at a time with a
  restock (`respawn`); loot in whole bags / $250s / $500s (`lootStep`). No server change.
- `src/game/missions/armored-truck.js`: one activity per truck job, loaded by `minigames.js` with a dynamic import after
  pack 1; the 37.5 bridge reserves and pays it. The host's game drives the truck (a dressed box truck, `kind`
  "armored", `noEnter`, `chain`, `armor` 1, `v.motorInput` as 35.4's called car) round its loop; an engine meter
  (bullets and bumps x4, blasts as they are) or being boxed in for 3 s stops it; guards (mg-npc) get out; a blast or a
  planted charge opens the back; bags 8 kg, 24 kg a player; won 150 m clear with no stars. Friends drive a copy
  (`motorHold`) from the host's state and send their hits / plant / grab.
- `src/game/missions/jewelry-bank.js`: the shop and the bank as activities at their doors (lots found from `near`), box
  interiors 440 m + 12 m x index above their lots (interior-kit.js), the alarm and the police timer, the bank's guards
  (stationary mg-npc gunmen), keycard or drill for the vault, a getaway spot that banks what you carry and clears your
  stars; the leader calls it with ENTER.
- `05-player.js nearestVehicle` skips `v.noEnter`. Gate `check:missions2` (the stage-38 gate, in `check:all` after
  `check:pack1`); notes `docs/handoff/robberies-2.md`.

### Online plan 38.5: getaway driver, street races for cash, side jobs (A-sidejobs)
- `src/game/missions/data/jobs.js` (pure): two getaway jobs from the fixer (real jobs, `JOBS_MISSIONS`, registered in
  `catalogue.js`), the side jobs' prize tiers (`SIDE_PRIZES`), the AI-race prizes and the buy-in pot rules.
- `src/game/missions/side-jobs.js` (loaded by `minigames.js` after pack 1, redeveloped map only): activities
  `getaway-casino`, `getaway-bank` (37.5 bridge pays base + top-up for time and condition), `sj-taxi`,
  `sj-ambulance`, `sj-fire`, `sj-vigilante` (one `/api/prize` per won run, kind `sj-<svc>-<tier>`; a "too soon"
  waits the server's word). Reuses `15-services.js` (`reachable`, `hoseSpray`, `serviceInput` for the suspect).
- Street races: `race-lobby.js` `grid.buyIn` (organizer: Shift + up/down); `src/game/race-pot.js` pays the buy-in on
  ready, starts / reports / leaves the pot, asks the AI-race prize; `28-race-flow.js` calls it.
- `worker/race-pots.js` (migration 15): `/api/race/buyin|leave|start|finish|pot`. The pot pays the racer every paid
  racer's report names (still in, self-confirmed, a possible time); anything else refunds every buy-in. Reasons
  `race` (Cash only) and `racepot` (earnings) in `worker/money.js`. Gate `check:sidejobs`; notes
  `docs/handoff/side-jobs.md`.

### Online plan 40.2: passive mode and griefing rules (A-passive)
- `worker/passive.js` (new): `Passive` (`status`, `set` with the 2-minute cooldown, `isOn`, `raid(uid, phase)` for
  39.3, `killed(victim, killerName)` for the repeat-kill rule); tables `passive_mode`, `pvp_kills` (migration 15 in
  `worker/db.js`). `worker/world.js`: `/api/passive`; `/api/mission/start` and accepting an invite refused while
  passive. `worker/losses.js` `setFair`: no bag for a repeat kill of the same player within 5 minutes, or with a
  passive victim or killer (`noBag: true`).
- `src/game/passive.js` (new, imports only `account.js`): state, server calls, `passiveUi` for the menu, the client
  raid hook `passiveRaid`. `src/game/passive-pvp.js` (new): `passiveBlocks(peerId)`, `passiveNet` (`ps: 1` in my
  state), ghost-blue name tags. Gates: `23-online.js` (`netDirect`, the `pvp` / `carhit` handlers, friends'
  explosions), `18-combat-core.js` `ghostPeer` (hits, rays pass through, no lock-on), `19-melee-npc.js meleeHit`,
  `chain-boom.js peerBooms(bm, safe)`, `missions/engine.js blocked`. Toggle: MENU → ONLINE (`OnlinePanel.jsx`
  `PassiveRow`). Not inside minigames; guests have none. Gate `check:fairness`; notes `docs/handoff/passive.md`.

### Online plan 38.2: courier run, boat smuggling, helicopter cargo drop (A-delivery)
- `src/game/missions/data/delivery.js` (new, pure): `COURIERS`, `SMUGGLES`, `CARGOS` and their tuning, the courier
  top-up maths, `DELIVERY_MISSIONS` (six real jobs, registered at the bottom of `catalogue.js`; no server change).
- `src/game/missions/courier.js` (new): the courier activities (job van, rival cars on `v.motorInput` using
  `15-services.js serviceInput`) and the helpers the other two share (`curbNear`, `gpsTo`, `makeBeacon`,
  `dropVehicle`, `hostState` / `followHost` for crew jobs owned by the leader's game).
- `src/game/missions/smuggle.js` (new): job boat, floating cargo, patrol boats (`boat.js buildBoat("patrol")` +
  `fitGuard`, steered by `steerBoat` on `v.motorInput`, not `v.guard`, so `coast-guard.js` leaves them alone); a
  sighting adds 2 stars, which brings the coast guard's own launches.
- `src/game/missions/cargo-drop.js` (new): job helicopter, `flatRoof` / `roofAt` (open flat roofs from the colliders
  and `landHeightAt`), hook / set-down by hovering low and slow.
- `minigames.js`: one chained dynamic import after 38.5's side jobs. Gate `check:delivery` (in `check:all` after
  `check:missions2`); notes `docs/handoff/delivery.md`.

### Online plan 38.3: lab raids and turf wars (A-gangs)
- `src/game/missions/data/gangs.js` (new, pure): `LAB`/`LABS` (two labs on built lots, crates, gunmen), `TURF`/`CORNERS`
  (three corners: defend or take, waves, per-wave pay), `GANG_MISSIONS` (five real jobs, all the gang boss's, group
  "Turf"), registered at the bottom of `catalogue.js`.
- `src/game/missions/lab-raid.js` (new, `registerLabs`): one activity per lab: a room built lazily 500 m above its lot
  (`makeRoom`, decks, colliders off outside a run), mg-npc gunmen with their own step (view cones, close in, shoot),
  crates once they're down, 2 stars on stepping out after the shooting, 140 m clear with no stars banks. Host-owned
  state (`hostNet`), friends' actions as `{ k: "mg", lb: 1 }`.
- `src/game/missions/turf.js` (new, `registerTurf`): one activity per corner: a ring and flag built lazily, spawn spots
  checked against the run's flow grid, a take bar (garrison) then waves with LAST STAND's hold bar.
- `src/game/mg-holdout.js`: the hold-the-point maths exported as `waveSizeOf`, `steerToHold`, `ringCount`, `holdBar`
  (LAST STAND unchanged). `minigames.js`: one chained dynamic import after the side jobs.
- Gate `check:gangs`; notes `docs/handoff/gangs.md`.
### Online plan 38.4: convoy ambush, prison break, hostage rescue, military base raid (A-rescues)
- `src/game/missions/data/rescues.js` (pure, no imports): `CONVOY` (the gang boss Rep 3, crew-only 2-4), `PRISON` (the
  bondsman Rep 3, crew-only 2-4), both $15,000 + a speed top-up (`rescueLoot`, whole $2,500s) = $15,000-$35,000;
  `HOSTAGES` (the bondsman Rep 2 and the broker Rep 3, crew 1-4, the fee + so much a hostage saved, $10,000-$25,000);
  `BASE` (the gang boss Rep 4, crew-only 2-4, $25,000 + the tank's condition `tankLoot`, $25,000-$50,000).
  `RESCUES_MISSIONS` is registered by `catalogue.js`. No server change.
- `src/game/missions/rescue.js`: the prison break (the precinct's cells, a box room 520 m above it) and the shared kit:
  followers (`S.fl`, moved by the host, shown as borrowed street peds everywhere, follow / board a car / come out of a
  building with a player), `buildRoom` / `activateRoom` (interior-kit.js rooms with colliders off outside a run),
  `postSquad` (mg-npc gunmen holding posts, shooting once armed), `crewOf` / `report` (each player's extra
  `[inside, stars, in a tank, tank health]`).
- `src/game/missions/convoy.js`: a van and two cruisers placed along an `armored-truck.js loopPath` loop (`motorHold`),
  stopped by damage, an escort down or being boxed in; officers get out; the lock (E) or a blast frees the prisoner.
- `src/game/missions/hostage.js`: two buildings on `block` lots; kidnappers shoot a tied hostage every 25 s while any
  stands; free (E), out, to the safe zone.
- `src/game/missions/base-raid.js`: soldiers at the tank yard (`tank-yard.js`), any tank taken gives its driver 5 stars
  (`army-response.js` reacts as it is), the tank and the whole crew at the drop-off win.
- `minigames.js` loads the four after 38.5 (one chained dynamic import, each exports `register`). Gate `check:rescues`
  (in `check:all` after `check:missions2`); `check:contacts` counts the five as real jobs; notes
  `docs/handoff/rescues.md`.
### Online plan 41.8: Gull Rock Cache and Deep Ledger data (G-41-8, a42ed88)
- `src/game/missions/data/sea-1.js` (new, pure JS): exports `GULL_ROCK_CACHE` ($20,000-$35,000, `gull-rock`,
  `drive_shoot`), `DEEP_LEDGER` ($30,000-$50,000, `wreck`, `hack_defend`), `SEA_HEISTS_1`, `SEA_HEIST_DEFAULTS`
  (derived from `sea-chain.js`, `two-person.js`, `crew-rules.js`), `validateSeaHeistDef`, `seaHeistById`, and
  `toSeaChainConfig`. Contact is live `smuggler` (Iko Brandt); `worldAnchors` match `GULL_ROCK_SPEC` and `WRECK_SPEC`.
- Gate `check:seaheists` (`scripts/check-seaheists.mjs`) validates both definitions directly against live `41.2`,
  `41.6`, `41.7`, `37.8`, and `contacts.js`, plus negative schema and brand hygiene tests. Notes
  `docs/handoff/sea-heists.md`.

### Online plan 39.1 (pure module): house guards and security levels (G-39-1, 9dd91c0)
- `src/game/house-guards.js` (new, pure JS): guard counts from `property-data.js` (`house` 4, `villa` 6, `mansion` 8),
  `HOUSE_GUARD_TUNING` (150 hp armoured, 18 dmg = 2x street `gunman`, 0.72 acc, 5 s private-property warning, 28 m
  call-for-help, 25% outside explosive multiplier), `SECURITY_LEVELS` (L1 Base, L2 Patrol +4 outside / 10% / 0.25%/day,
  L3 Fortress +heavy gunner/cameras/owner alarm/armoured doors / 15% / 0.5%/day), `securityCosts`,
  `effectiveSecurityLevel` and `computeUpkeepDue` (unpaid upkeep switches paid levels off), `houseGuardNpcKinds`
  (`mg-npc.js` adapter), and immutable `createHouseGuardSystem` / `stepHouseGuards` / `applyGuardDamage` /
  `resetHouseGuards`.
- Gate `check:houseguards` (`scripts/check-houseguards.mjs`); notes `docs/handoff/house-guards.md`. Server routes in
  `worker/property.js` wait on `A-income` releasing that file.

### Online plan 40.1: leaderboards (A-boards)
- `worker/leaderboards.js` (`Leaderboards`, wired in `worker/world.js` as `this.boards`, route `/api/boards { token? }`):
  net worth (Cash + Bank + vault cash + homes at list price + registered vehicles; never resets), earners (weekly:
  ledger `prize`/`mission`/`carsale`), most wanted (weekly: 2 heat per paid job + 1 per full-bail arrest, from the
  ledger), landlords and raiders (shape only, "After raids" until 39.3-39.5). Admin and banned accounts left out; cheat
  earnings never reach the ledger. Worked out on a read when the copy is 5 minutes old or from an earlier week.
- Weekly reset Monday 00:00 Arizona (UTC-7): the first read after it pays each live weekly board's #1 $25,000 once
  (new ledger reason `board` in `worker/money.js`, credit, not an earning; source `board:<board>:<week>`), and the
  winners carry a title ("Top Earner", "Most Wanted") on the boards for the next week. No migration.
- Client: `src/game/plaza-screen.js` (polls `/api/boards` every 2 minutes when signed in or online, called from
  `14-law-loop.js` next to `updateCash`; builds the CENTRAL PLAZA screen lazily within 220 m: top 3 of each board on a
  canvas texture), `src/game/minimap-peers.js` (`setCrown`: a gold crown on the #1 net-worth player's minimap mark while
  they're online), `src/ui/Leaderboards.jsx` (top 10 and your rank), mounted as MENU > ONLINE > LEADERBOARDS
  (`OnlinePanel.jsx`). Gate `check:boards` (in `check:all` after `check:fairness`); notes `docs/handoff/leaderboards.md`.

### Online plan 38.7: reworked heists with prep jobs and crew payouts (A-heists)
- `src/game/missions/data/heists.js` (pure): two heists (the Meridian Vault, the Dockside Consignment), each a crew-only
  finale and 2-3 prep jobs; `prepStatus` (the window, a finale uses the preps up); registered in `catalogue.js`.
- `worker/missions.js`: `requires` on a finale: `start` checks the leader's finished preps (`preps()`), `status` lists
  the count on the finale's row. No new table (finished preps are mission rows).
- `src/game/missions/heist-prep.js`: the prep runs (steal, grab, scout; host-owned, crew 1-4), the finales' places (the
  bank with keycard readers, a container in the yard) and the signed-in prep gate; loaded last in `minigames.js`'s
  dynamic-import chain.
- `src/game/mg-heist.js`: `registerHeistFinale(H, site, deps)` beside the untouched plain Meridian Job: the two-person
  time lock (`two-person.js`), the drill, the alarm and host-owned guards, bags to a safe spot, whole-bag loot.
- Gate `check:heists` (in `check:all` after `check:missions2`); notes `docs/handoff/heists.md`.

### Online plan 38.6: more target houses, daily challenges, random street events (A-daily)
- `src/game/missions/data/houses-2.js` (pure; imports `houses-1.js`): 18 more robbery houses (`HOUSES_2`,
  `HOUSES2_MISSIONS`, registered by `catalogue.js`), the fixer's and the broker's, Rep 1-3 by tier; `robbery.js` builds
  and registers `houses-1.js` then `houses-2.js` (24 in all; the first six keep their plots and interior heights).
- `src/game/missions/daily.js` (pure, shared): the Arizona day (UTC-7), `DAILY` (15 challenges, $2,000-$5,000),
  `pickDaily` (seeded by account and day, reputation at the day's start, one per family), `dailyHave` (counts the
  server's records), and the street events' table (`STREET_EVENTS`, `EVENT_PRIZES`: $300-$3,000, group `street`).
- `worker/missions.js`: `daily(userId, pay)`; `status` carries `daily` (counts only); `/api/mission/daily` pays the done
  ones once (`mission`, `daily:<day>:<id>`); `repXp(userId, before)`. `worker/world.js`: the route added to the
  missions case. `worker/prizes.js`: `...EVENT_PRIZES`. No migration.
- `src/game/missions/street-events.js`: six events as activities `sev-<kind>` whose place exists only while an event
  is live (`place: "sev-none"` otherwise); spawned every 3-6 min of free roam (`SE.auto`, off headless), E in the
  circle opens the lobby, friends see the host's event at its spot and join by walking in; the host runs the enemies
  (mg-npc), each winner asks for the `ev-<kind>` prize (`side-jobs.js payRun`). It also asks `/api/mission/daily`
  when a status shows a done daily (`engine.js claimDaily`) and flashes "DAILY DONE". Loaded by `minigames.js` with one
  chained dynamic import after 38.4.
- `src/ui/job-board.jsx`: `boardData().daily` and the "Today" box (`TodayList`). Gate `check:daily` (after
  `check:missions2`); `check:robbery` counts every house on the map; `check:contacts` counts the new houses.
### Online plan 39.3 (standalone): raid start, breach kit, defend alert, reset (G-39-3, 37ff5ec)
- `src/game/raids.js` (new, pure JS): `RAID_RULES` (2% breach kit, 2-min empty reset, 25% outside explosive cap, 1
  Defend use), `breachKitCost`, `canStartRaid`, `createRaidFightState` (outside guards rush attacker),
  `useDefendButton`, `applyRaidDamage`, `stepRaidEmptyReset`.
- `worker/raids.js` (new, standalone): `RAIDS_SCHEMA` (`raid_kits`, `active_raids`) and `class Raids` (`buyBreachKit`,
  `startRaid`, `alertsForOwner`, `useDefend`, `noteActivity`, `endRaid`, `isRaided`) wired to `owned_properties`,
  `wallet.balance()` / `wallet.change()` (`fee` reason until `breach_kit` is added), `prop.raidLock`, and
  `passive.raid(uid, phase)`.
- Gate `check:raidflow` (`scripts/check-raidflow.mjs`) runs against real `worker-harness.mjs` World; notes
  `docs/handoff/raids.md`. Drop-in mount into `worker/db.js` and `worker/world.js` waits on A's batch.

### Online plan 39.4 (standalone): office capture, buy-out, vault, locker and garage (G-39-4, 77c2e13)
- `src/game/raids.js`: added `computeBuyoutSplit` (80% owner bank / 20% removed), `computeVaultSplit` (10% raider cash /
  90% owner spawn cash), `stepCaptureTerminal` (60 s uncontested hold, paused if defender enters or raider leaves), and
  `planLockerTransfer` (2 random to raider, rest to owner's motel locker, overflow sold at 50%).
- `worker/raids.js`: added `raid_pending_cash` table, `capture_ms` column, `creditWallet` (exact `ledger` rows),
  `recordCapture`, `completeTakeover` (deed transfer, security reset to 1, vault reset, locker transfer using `GUNS`,
  registered garage cars moved to free impound `due = 0`), and `claimSpawnCash`.
- Gate `check:raidflow` verifies all splits and exact ledger rows on real `worker-harness.mjs` World; notes
  `docs/handoff/raids.md`. Drop-in mount into `worker/db.js` and `worker/world.js` waits on A's batch.

### Online plan 40.6: the mission objective tracker, core (A-objectives)
- `src/game/objectives.js`: one tracker at a time (`objBegin` ... `objEnd`, `objState`, `objAudit`), stepped by
  `35e-step-hud.js` (`stepObjectives` after `updateWaypoint`; route re-plans only when the target moves 6 m or you
  leave it; the panel's DOM is rewritten only when the state, the distance in 10 m steps or the timer's second
  changes); `drawObjMini` (minimap, after the waypoint) and `drawObjBig` (`32-maps.js`, after the waypoint); a lazy
  beacon group and one `InstancedMesh` for up to 24 markers; nothing goes online.
- `src/game/waypoint.js`: `followRoute(G, dt, x, z)`, `planGuide`, `guideArrive`, `drawRouteMini`, `drawRouteBig`
  (the waypoint's own follower and drawing, now shared by any guide object; the waypoint behaves as before).
- `src/ui/ObjectivePanel.jsx`: the panel (last in the top-right stack) and the title / end cards; refs `objRef`,
  `objCardRef`, `objEndRef` in `DriftDistrict.jsx`; phone rules in `hudTheme.js` `HUD_CSS`.
- `src/game/activity.js`: `registerActivity` checks `objectives` and records the registering file; `actObjectives`;
  the tracker opens after `setup`, closes at results (`objClose`) or in `wrapUp`; `runPrize` passes the amount on.
- `src/game/missions/catalogue.js` (pure): `checkMission` requires a step text (or a valid `objectives`),
  `missionObjectives`, `defaultStepText`, `missionDefaulted`. `missions/engine.js`: the `track` dep
  (`missionTracker()` on the game's engine only; test engines don't touch the HUD).
- Gate `check:objectives` (in `check:all` after `check:hud`); notes `docs/handoff/objectives.md`.
- 2026-12-21 (40.6, the minigames' steps): `src/game/obj-run.js` (`objRun(ctx, id)`: change-only `step` / `progress` /
  `marks` / `target` / `timer` for an activity's own step code; `foeMarks` marks the enemies still up). Real
  `objectives` and step calls in every `mg-*.js` minigame (bounty, casino, deathmatch, heist + the 38.7 finales,
  heli races, holdout, manhunt, sumo, drag, obstacle, pvr, range, royale, tank battle, vip, zombies), side jobs,
  street events and heist preps; the street race (`28-race-flow.js`) and the DD Arena match (`38-wrestling.js`) begin
  their own trackers. The bounty board, side jobs and preps use the step's target instead of the player's waypoint.
  Gate `check:objectivesmg` (after `check:objectives`); table in `docs/handoff/objectives.md` "Steps per activity".

### Online plan 40.6: the jobs' own objective steps (A-objectives, the job files)
- `src/game/missions/job-steps.js` (new): `jobStep(ctx, k, have?, need?)`, `jobMarks(ctx, key, make)`, `jobTimer(ctx,
  left)`, `jobTracked(ctx)`: a job works out its current step from its own (shared) state every frame; these move the
  tracker only on a change and only while it shows that run (`"a:<id>:<sid>"`).
- `objectives` on every activity in robbery.js (one eight-step list for all 24 houses), holdup.js, assassination.js,
  export.js, armored-truck.js, jewelry-bank.js, courier.js, smuggle.js, cargo-drop.js, lab-raid.js, turf.js, rescue.js
  (+ `getawaySteps` / `getawayAt` shared with convoy.js), convoy.js, hostage.js, base-raid.js; each list reads with no
  run too (`ctx` null: the board, the checks). Steps, targets (moving ones as functions: the truck, the convoy, the
  target, the client), markers (cases, bags, the safe, the alarm panel, the vault door, hostages, crates, tanks, the
  fence, drop-offs) and progress (`n/m`) per job: `docs/handoff/objectives.md` "Steps per job (A, the job files)".
  The courier's own timer replaces the run's limit on the tracker.
- None of these files sets the purple waypoint any more (the `gps` / `gpsTo` helpers stay exported for other files);
  `missions/engine.js`'s `guide` (a minigame job taken on the board) points the tracker's step at the start
  (`guideNow`: only a step with no target of its own) and leaves the player's waypoint alone.
- Gate `check:objectivesjobs` (after `check:objectives`); `check:pack1` and `check:mghook` now read the tracker's
  target where they read the waypoint.

### Online plan 40.6 follow-ups: crews, the insides high above the city, the friend's arena match (A-objpolish)
- `src/game/objectives.js`: a target or marker's `at` may carry a height (`[x, z, y]` or `{ x, y, z }`). A height more
  than `SKY_Y` (150 m) over the ground is a floor of one of the insides built over their lots: the light column (short,
  2.8 m, gem at head height) and the diamonds stand on that floor while you're on foot on it (within 6 m), on the ground
  otherwise; a target with no height near you (40 m) while you're up on such a floor uses your floor (an inside a job
  didn't mark). The maps only use x and z. `objState()` adds `beaconY`, `indoor`, `markerYs`. `objPaid` also finds the
  last ended run's card (`S.lastEnd`, up to 90 s): a payout that arrives after the card went, or after another
  tracker began, brings the card back for a moment with the amount (a failed run takes none).
- `src/game/missions/job-steps.js`: `xzy(p, y)`. robbery.js, holdup.js, lab-raid.js, jewelry-bank.js, rescue.js
  (prison break) and hostage.js give their inside targets and markers the room's floor (`H.origin.y` / `R.origin.y`).
- courier.js and rescue.js: the unused `gpsTo` / `gps` helpers (the player's purple waypoint) are gone; no mission,
  job or minigame file sets or clears the purple waypoint (getaway.js's route a passenger sends the driver stays: a
  player's own pick).
- `src/game/38-wrestling.js`: the friend's mirrored DD Arena match shows its own tracker (`WRESTLING · VS <name>`, the
  style ticked, "Wear your opponent down", the pin and its count from the snapshots, YOU WIN / Pinned / No contest);
  the prize lands on the end card (a guest's at once, the server's when it answers). `28-race-flow.js`: an AI grid's
  prize and a won pot land on the race's end card.
- Crews: every activity's steps come from the host's shared state (`ctx.host()` / hostNet), so a friend's tracker
  follows the leader's; checked on six kinds (robbery, holdup, armored truck, turf, the Meridian finale, Last Stand).
  Per-player by design: the nearest thing to search / carry, each one's own way in (outside: "Go into the store").
- `src/ui/hudTheme.js`: phones: the panel never taller than a third of the screen (clear of the touch buttons).
- Gate `check:objectivescrew` (`scripts/check-objectives-crew.mjs`, after `check:objectivesjobs`).
### Online plan 40.5: balance, the tutorial and stats (A-balance, a/online-40-5)
- `scripts/check-pace.mjs` (new, gate `check:pace` after `check:boards`): a seeded economy simulation of fresh accounts
  through the real World (`simulate()`, `CATS`, targets in `PACE`), the stats route against the database, the tutorial
  controller, and a 4-player simulated hour in one booted game with no console errors.
- Tuning (old -> new): starter apartment `apt-ridge-1` $40,000 -> $25,000 (`property-data.js`); `ROBBERY_TIERS.low`
  $3,000-$6,000 -> $5,500-$8,500 (`houses-1.js`, loot unchanged); `SIDE_JOBS` tiers -> $500 / $750 / $1,000 (`jobs.js`).
  Median minutes to the starter apartment 77.8 -> 52.2. Expectations moved in `check:robbery`, `check:property`,
  `check:boards`. Table and reasons: `docs/handoff/pace.md`.
- `worker/stats.js` (new): `Stats.read(u)`, every number a query (jobs, earned week/total by the Earners board's
  reasons, biggest payout, homes, cars, guns, reputation, deaths, arrests); route `/api/stats` in `worker/world.js`.
- `src/ui/StatsScreen.jsx` (new) in a STATS row of `OnlinePanel.jsx` (MENU > ONLINE > STATS).
- `src/game/tutorial.js` (new, imported by `src/main.jsx`): `createTutorial` (queue, once per account in localStorage
  `dd_tutorial_v1`, held while an objective title/end card, the pause menu or the title screen is up), `tipHtml`, and
  a small DOM card on the left in the browser.
### Online plan 34.4 guarded property signs, and the job map (C-signs, then A-signs, a/takeover-34-4)
- `src/game/property-signs.js` (C-signs): boards by the 11 guarded doors (FOR SALE / PRIVATE RESIDENCE / YOUR HOME),
  E twice within 5 s buys through `/api/home/buy` (the Worker decides), map pins under Homes ("Yours" on your own),
  `guardedLine(id)` and `guardArea(id)` (stage 39's property lines and guard circles, from the map's plots).
  Wired in `gps.js` (use `home`), `35c-step-world.js` (`updateSigns`), `33-input-handlers.js` (E: `useSign`).
- `src/game/gps.js` job map (A-signs): job starts (mission activities and side-job circles) are places with the use
  `job` and per-group icons (`Jobs · Robberies / Heists / Street / Turf / Contracts / Side jobs`), the fence (use
  `fence`) and the plaza leaderboard screen (use `boards`). `mapPlaces()` shows only jobs you can take now (the board's
  `missionList` status, loaded lazily; level 1 before that) and only while the JOBS layer is on (`jobLayer`,
  `setJobLayer`, `jobCount`, `placesVersion`); a routed job stays pinned. `src/ui/GpsPanel.jsx`: the JOBS toggle.
  `src/game/32-maps.js`: re-reads its pins when `placesVersion` changes.
- Gates: `check:homes` (signs), `check:jobmap` (new, after `check:mapuses`), `check:mapuses` (verifies `job`, `fence`,
  `home`, `boards`). Notes `docs/handoff/property-signs.md`, `docs/handoff/job-map.md`.
- `src/game/missions/street-events.js` (`curbSpot`): a street event never spawns within 4 m of another activity's start
  circle (a robbery house, a job, a minigame): pressing E there started that job instead (also made `check:daily` flaky).

### Online plan 41.9-41.10: sea heists as real jobs (A-seajobs, on C-anchorage's 41.9-41.11 scripts)
- `src/game/missions/data/sea-jobs.js` (new, pure, shared with the server): `SEA_JOBS`, `SEA_JOB_RULES`, `seaMainPrize`,
  `seaLoot`, `SEA_JOBS_MISSIONS` (registered at the bottom of `catalogue.js`): The Anchorage Job, Iron Tide, The Lucky
  Current, Saltpan Rig, Westwater Cut; crew only 2-4, `bonuses.scouted` 0.1, whole $500s.
- `src/game/missions/sea-jobs.js` (new, loaded last in `minigames.js`'s chain): `registerSeaJobs` (one activity per
  job), the places built while a run is on (`isles/anchorage.js` ships, `isles/saltpan-rig.js`, a moving barge on
  `data/sea-3.js` `bargePosition`) as shaped decks and toggled colliders, each member's own ride, climbing aboard and
  rig ladders (each game, its own player), the leader's `hostStep` over block scripts with per-role steps (two-person.js
  pairs and fallback), deck guards (mg-npc squads with `nav` + `rivalStep`).
- `src/game/34-vehicle-physics.js`: the helicopter's bound reaches the play area's edge south and east (41.1's far sea).
- `scripts/sea-jobs-harness.mjs` (new): the live half of `check:anchorage` and `check:offshore`.
- 41.11 (Kingfisher): Codex's `data/sea-kingfisher.js` + `check:kingfisherjob` only; not live (the island isn't placed).


### Stage 15.4 second pair: Luxury Sedan and Off-road SUV (C-fleet, finished by A-fleet)
- `src/game/models/luxury.glb.js`, `trail.glb.js` (new, CC0, `assets/models/CREDITS-fleet.md`); `car-model.js`
  `MODELS.luxury` / `MODELS.trail`, `MODEL_OF`.
- `07-traffic.js`: TTYPES `luxury` and `trail` appended (3% each; `hinges` = door pivot z), `driverSpot` cases,
  TSHAPE / SEE_THRU; `updateTrafficAI` measures the obstacle window from the bumpers and keeps a stop line behind a
  stopped car in the same lane (no queue overlap).
- `04-vehicles.js`: `HANDLING.luxury` / `.trail` (`sound`), names, SHAPED, `type.hinges` in `buildFromTraffic`;
  `37-audio.js` `ENGINE.luxury` / `.trail`; `interior.js` luxury column drop; `vehicle-values.js` Sport $72,000 and
  Everyday $34,000.
- Gate `check:fleet` (doors, glass breaking, damage stages, driving, catalogue); both cars in `check:model`,
  `check:seats`, `check:trafficglass`. Handoff: `docs/handoff/fleet.md`.

## Changelog: the islands in the world, the Coral Key villa, Kingfisher Island live (online plan 41.2-41.5, 41.11; A-islands, Dec 22)
- `src/game/isles/isle-world.js` (new): the islands' ground on `sea-far.js` `SEA_BED` (pure hooks), lazy building
  within 600 m (`isolated`: Math.random swapped so no seeded check moves), merged static meshes, far shapes past 300 m,
  hidden past the fog, colliders and decks only within 120 m (`isleForce` for jobs), Kingfisher's tower and vault
  ladders, `drawIslesMap` / `drawIslesLabels`. Called from `35-step.js` (`stepIsles`, after the camera) and
  `32-maps.js` (`drawSeaBack`, the full map's labels).
- `isles/kingfisher.js`: dock berths at the beach's edge, the outer breaker out of the mansion's walls.
- `property-data.js`: `villa-coral` (Coral Key villa, $750,000) with `FIXED_PLOTS` (an island home's door).
- `missions/data/sea-jobs.js` + `missions/sea-jobs.js`: `kingfisher-island` (night-only start, `isleScript`, the quiet
  launch and the island's helicopter, guards on the plateau at the alarm); the Anchorage and the rig taken from
  `isle-world.js`.
- Gates: `check:isleworld` (new, in `check:all` after `check:bigsea`); `check:kingfisherjob` runs the live job through
  `scripts/sea-jobs-harness.mjs`; `check:property` (4 villas), `check:homes` (12 guarded); `check:bigsea` and
  `check:boats` routes clear of the islands. Handoff: `docs/handoff/isle-world.md`.

## Changelog: island guards live (online plan 41.6; A-isleguards, Dec 22)

- `src/game/isles/guard-live.js` (new): `createWatch(cfg)` runs one guarded place's `isle-guards.js` system on mg-npc
  gunmen (posts, sweeping towers, the radio desk and mast, bodies, the radio countdown, the alarm; `islandFight` once
  they're hostile; `clearSight` height-aware sight lines). `stepIsleGuards(dt)` (35-step.js, after `stepIsles`): Kingfisher
  in free roam only while you're near it (the warning, then fire, radio, alarm). `startIsleResponse`: the alarm's two
  speedboats (`motorInput`) and the island's helicopter (`motorHold`, flown by hand), each game its own, local.
- `isle-guards.js`: closer is faster (`proximityMult`), manned towers, `stepDetectionAll` (several targets, sight lines,
  disguises, `autoCall`), `seeBodies`, `killGuard`, `callIn`, `forceAlarm`, `placeGuard`, `calmDown`, `maxDetection`.
- `missions/sea-jobs.js`: the ships' deck patrols and Kingfisher's posts watch before the alarm (`watchCfg`,
  `watchStep`, the job's squad via `ensureSq`); seen: the alarm early (`S.early`); `S.sn` / `S.call` on the HUD;
  `disguise` steps (`S.disg`); Kingfisher's guards on the map after the rotation (`S.rot`); each member's boats and
  helicopter at Kingfisher's alarm.
- `kingfisher.js`: the searchlights tipped down at the ground (YXZ, swept by guard-live). `mg-npc.js`: a squad may keep
  its bodies longer (`S.deadFor`). `isle-world.js` `ISLE_BERTHS` + `owned-craft.js` `callAnchors`: Coral Key's landing is
  a call point for an owned boat.
- Gate: `check:isleguards` (the pure model, then `scripts/isle-guards-live.mjs` in the real game headless); frame cost
  ~14 µs a frame with Kingfisher's 10 guards out, nothing when nobody's near. Handoff: `docs/handoff/isle-guards.md`.

## Changelog: flaky checks (A-flake, Dec 22)
- `check:crew` sends a fresh pose before each hurt (a friend counts for a revive only while their pose is under 1.2 s
  old); `check:locker` waits for the server's iamgod flag to turn on before waiting for it to turn off.
- `car-mods-save.js`: free saves go one at a time with the look at send time (`modsIdle`), and `shop-buy.js`
  `garagePress` waits for them before a paid mod (an older look landing last could undo a paid level or nitro).
- Timing checks (`check:entry`, `check:dense`, `check:activity`, `check:drive`, `check:chain`, `check:boats`) read the
  game thread's CPU time (`scripts/cpu-time.mjs`), same limits; in-game build stats use `src/game/work-clock.js`
  (wall clock in the browser). Handoff: `docs/handoff/flaky-checks.md`.

## Changelog: raids and security on the server (online plan 39.1, 39.3-39.5; A-raidserver, Dec 22)
- `worker/db.js`: migration 17 `RAIDS_SCHEMA` (`raid_kits`, `active_raids`, `raid_pending_cash`, `raid_cooldowns`),
  migration 18 `SECURITY_SCHEMA` (`home_security`). `worker/world.js` mounts `Raids` (`/api/raid/state|kit|start|alerts|
  defend|activity|capture|end|spawn-cash`) and the security routes (`/api/security`, `/api/security/buy`); the owner is
  online when a session was seen in the last 5 minutes; a raider's own death report (`/api/loss`) ends their raid.
- `worker/raids.js`: the 2-minute empty rule on every read, the 60 s capture on the World's clock between the raider's
  pings (gaps and browser durations never count, the owner's office report contests), 39.5 (taken over from G-39-5):
  2 h killed-raider ban, 1 h failed-raid lock, 24 h shield for a new owner (bought or captured); money through
  `wallets().change` only.
- `worker/property.js` (39.1): Level 2 Patrol / Level 3 Fortress (`house-guards.js` numbers), upkeep a day ahead from
  the wall clock, unpaid upkeep switches the level off; `/api/homes` adds `security` and `raid`; no changes during a
  raid or with cheats on. `worker/money.js`: `breach_kit`, `security`, `security_upkeep`, `raid_buyout`,
  `raid_locker_sale` (new `bankcredit` mode), `raid_vault`, `raid_vault_owner`. `worker/vehicles.js`: a raid-impounded
  car is free to collect and gets a garage back.
- Gate: `check:raids` (stage gate through the routes); `check:raidflow`, `check:houseguards`, `check:worldwire` (18
  migrations). API contract and notes: `docs/handoff/raids.md`, `docs/handoff/house-guards.md`.
## Changelog: stage 39 in the game (A-raidlive, Dec 22)
- `house-guards-live.js`: an owned guarded home's guards on mg-npc squads (outside: the door pair and Level 2/3's patrol;
  inside: the rest and Level 3's heavy gunner), the 5 s warning and the fight from `house-guards.js`, raids from
  `raids.js`, the 25% outside-blast rule; the home's inside (`home-interior.js` `buildHome`, built once 700 m+ above its
  plot, colliders and decks, toggled off when unused) with `enterHouse` / `leaveHouse`.
- `raid-live.js`: the raid flow against `/api/raid/*` (board prompt, kit and start, breach, office, capture pings, end
  cards), the owner's alert / Defend / office reports, spawn cash, the security menu (`/api/security*`) and the vault
  (`/api/vault*`); E / ENTER / BACKSPACE hooks in `33-input-handlers.js`, the step in `35c-step-world.js`.
- `RaidHud.jsx` (its own React root, browser only); `VaultScreen.jsx` `notice` prop; `property-signs.js` `signRows`,
  `signHooks`, `boardNote` (UNDER RAID / PROTECTED / NO RAIDS FOR), rows with `friend`, `level`, `raided`.
- Gate: `check:raidlive` (the real game headless against the real World). Frame cost ~3 µs away, ~12 µs with guards out.
  Handoff: `docs/handoff/raid-live.md`.
## Changelog: 41.8 live and the 41.12 sea gate (A-seagate, Dec 22)
- `missions/data/sea-jobs.js`: two more sea heists, `gull-rock-cache` and `deep-ledger` (the smuggler, Rep 3; the
  stage file's ranges; `cache` / `dive` name their place), so `catalogue.js` and `worker/missions.js` register and pay
  them as they do the other six. `missions/sea-jobs.js`: `cacheScript` (the cave, the lamp lookout, the `haul` step type:
  crates into the boat held at the cave mouth), `diveScript` (the cut with air tanks down the line, `S.tank`; the
  winch), Gull Rock's and the wreck's watches (`watchCfg`), the alarm's own consequence (`raiseAlarm`, `alarmSpawns`: the
  smugglers' skiff, the rival salvage boat and divers), the foe boat (`FOE`, `S.fb`, drawn on every game, its crew riding
  it via `deckClamp(J, D)` / `guardStep`'s `G(pos, p)`). The Westwater barge now integrates its distance (`D.bd`) and slows
  to the solo pace once the leader's state says the crew's down to one (`S.solo`).
- `scripts/sea-jobs-harness.mjs`: `crewPlay(J, mode)` plays any sea job as a crew of two from its script (stealth,
  loud, drop); `runSeaJobsCheck(ids, label, { gate })` adds the stage gate (all eight: crew runs, the two-person parts,
  pay for crews of 3 and 4). `check:seaheists` (now in `check:all`) = G's pure 41.8 checks + 41.8 live + the gate.
- `scripts/sea-perf.mjs`: CPU time per frame (`cpu-time.mjs`), `--islands off` (the baseline), `--pairs n`
  (interleaved off/on in child processes), `--busy` (Kingfisher's plateau with its guards, then their alarm). Numbers
  and how to run the gate: `docs/handoff/sea.md`; the two jobs: `docs/handoff/sea-heists.md`.

## Changelog: check:holdout flake (A-holdout, Dec 22)
- `check:holdout`'s host part: the friend walks out to the wave's gunman (8 m, away from the middle) instead of
  waiting 17 m east for one to spawn on their side; a gunman locked on to me from past the 14 m drop stalled the wave.
  No game change. Handoff: `docs/handoff/flaky-checks.md`.
## Changelog: stage 39 follow-ups (A-raidfollow, Dec 22)
- `worker/raids.js`: `boardInfo` (per viewer: shield, lock, own ban, the owners whose `car_friends` list has them) wired
  into `Property.raidBoard` by the Raids constructor; the Fortress alarm `trespass` / `trespassFor` (`TRESPASS`: one a
  minute per house, 5 minutes per stranger, shown 2 minutes; `raid_cooldowns` scopes, no migration) on
  `/api/raid/activity { trespass: true }` and `/api/raid/alerts` `trespass`. A friend isn't kept from raiding.
- `worker/property.js`: `/api/homes` `now` and per owned guarded home `friend`, `shieldUntil`, `lockUntil`,
  `bannedUntil`; `saleQuote`, `/api/security` `sale`. `worker/vehicles.js`: the impound refusal says free for `due = 0`.
- Game: `property-signs.js` rows carry the times (no board polling in `raid-live.js`), YOU CAN'T RAID IT FOR;
  `raid-live.js` Sell at the laptop (`askSell` / `confirmSell`, refused during a raid), the stranger's alarm report
  (`LV.onEvent`) and the owner's "SOMEONE IS AT YOUR HOUSE"; `house-guards-live.js` a friend raiding is a raider;
  `RaidHud.jsx` `SellHome`; `owned-cars.js` free raid-impound texts. Gates: `check:raids`, `check:raidlive`.
  Handoff: `docs/handoff/raid-follow.md`.
## Changelog: stub parts mounted in the game (A-mountaudit, Dec 22)
- Audit of the online parts merged as stubs and what each player can reach: `docs/handoff/mount-audit.md`. Gate
  `check:mounts` (scripts/check-mounts.mjs, in `check:all`): the browser's import graph from `src/main.jsx` reaches
  every audited module, the hooks are called, the World answers every route, and the real game (headless, signed in
  against the real World) uses each part.
- 32.2: `23-online.js` `worldSkyFromClock()` on the world hello (first player in a copy). 33.3: `atm-live.js` (kiosks,
  `atmKey` / `atmHint` / `stepAtms`) + `ui/AtmScreen.jsx` (`/api/bank`). 34.1-34.5 for the motel and apartments:
  `safe-homes.js` (entrances beside the doors, the building list and buying, private insides from `home-interior.js`
  at 1000 m +, bed spawn through `resume.js resumeHooks.homeSpawn`, wardrobe, laptop, vault, selling; rights through
  `home-actions.js`) + `ui/SafeHomeHud.jsx` (building list, `LaptopMenu`, `VaultScreen`). 37.7: `mission-invites.js`
  (`crewStart` as the job board's start via `job-board.jsx setJobStart`; invite polling; ENTER / BACKSPACE) +
  `ui/InviteHud.jsx` (`MissionInviteCard`). 40.3: `OnlinePanel.jsx AdminRow` (database flag) + `ui/admin-mount.jsx`
  (`AdminPage money={false}`). Hooks: E in `33-input-handlers.js`, prompts in `35b-step-people.js`, steps in
  `35c-step-world.js`. Each new HUD is its own React root, mounted in the browser only.
- Not mounted (reasons in the audit): 40.4's daily R2 copy (needs a binding: owner's yes), 33.6's side list / N menu,
  37.7's gather circle / quick travel / late join.

## Changelog: crew jobs with friends, live (online plan 37.7 / 37.8; A-crewjoin, Dec 22)
- Server (`worker/missions.js`, migration 19 `MISSIONS_CREW_SCHEMA`: new columns only): a start with `gather: true`
  and invited players holds a gather phase (`gather_until`, 2 min; finish refused until launch). New routes, all
  leader-only through the mission token except ping: `/api/mission/launch` (`without` only after the timer: those
  players become `missed`; the job's clock starts at launch; replay refused), `/wait` (+1 min, 3 times),
  `/split` (before the launch only; every listed player >= 15%, sum 100), `/invite` (more players until the first
  objective; a changed roster resets the split), `/progress` (first objective done: late join closes), `/ping` (a
  member's game: presence). `accept` takes late joiners (declined, missed, left, dropped) before the first
  objective. Crew-flow members quiet for 2 minutes are `dropped` (no share). Finish pays the split over the players
  still in (`crew-rules.js computeLiveSplit`: proportional, each >= its 15%, sums exactly; even when the split doesn't
  name everyone). `status` adds `joinable` and a richer `active` (gather timer, crew presence, live shares).
- Game: `src/game/mission-invites.js` (the crew picker from the board's start, the gather card with the leader's
  split, auto-launch once every accepted player is in the 12 m circle, Wait / Start without / Call off when time runs
  out, quick travel with a fade, the Join card, the crew strip, the tracker "Meet the crew at ..." with the yellow
  route and the crew count, presence pings incl. a background-tab heartbeat), `src/ui/InviteHud.jsx` (one card at a
  time), `src/ui/MissionInviteCard.jsx` (`MissionCrewPicker`, `MissionGatherCard`, `MissionCrewStrip`),
  `missions/join.js` (`gatherRoster`, `quickTravelSpot`, `maxWaits`), `missions/crew-rules.js` (`computeLiveSplit`,
  `evenSplit`, `adjustSplit`, `presenceOf`, `PRESENCE`). Engine (`missions/engine.js`): `launch`, `waitMore`,
  `setSplit`, `inviteMore`, `progress`, `ping`; no clock while gathering; the minigame bridge keeps a crew-flow job
  (launches it if the leader starts the run early, invites run friends not on it, then closes late join) and makes a
  member who already accepted a member at once.
- Revive: `crew-rescue.js setRescueRules` (30 s on a crew job, and inside the job's own run); `activity.js
  setDownedCheck` keeps a downed player in the run while a teammate can still revive them.
- Gates: `check:missionjoin` (pure, the real World, the headless game, SSR), `check:crewrules` (pure + World),
  `check:crew` (30 s window), `check:mounts`, `check:worldwire` (19 migrations).
## Changelog: 33.6 the N menu and the clean edge layout (A-menus, Dec 22)
- `src/ui/MainMenu.jsx`: `MainMenu` rewritten as the one-press menu (tabs `MENU_TABS`: map, jobs, online, garage, homes,
  stats, style, settings; `tabsFor(guest)` drops garage and homes; `menuKey(event, active, blocked)`), `MoneyHud`
  unchanged. `src/ui/menu-panels.jsx` (new): `menuPanels(ctx)` hosts the existing panels (GpsPanel `embedded`,
  JobBoardPanel, OnlinePanel, StatsScreen + Leaderboards, CharacterPanel, SettingsMenu) plus Garage and Homes lists from
  `owned-cars.js` / `owned-craft.js` / `safe-homes.js`; `gameBusy()` says when N stays with the game.
- `src/DriftDistrict.jsx`: `dmenu` state (the open tab), `openDist` / `closeDist`, the N keydown listener (an effect
  before the game's init), `menuOpenRef` true while it's open, MENU button and room chip open it. Edge layout: the
  corner columns carry `ddtl` / `ddtr` / `ddbr`, `edgeCss()` from `src/ui/hud-layout.js` (new: `EDGE`, `edgeCss`,
  `edgeBoxes`, `overlaps`), the race controls moved into the top-left column, FPS and clock on one row, the camera chip
  fades (`ddcam`), centred cards at most 460 px.
- `src/game/37-audio.js`: the radio is `.` / `,` (a bare N no longer changes station). `ControlsPanel.jsx`,
  `AudioPanel.jsx`: the new keys. `touch-controls.js`: the Menu button opens the N menu. `SideMenu.jsx` retired.
- Gates: `check:menus` (new, in `check:all`), `check:menu` (updated). Handoff: `docs/handoff/menus.md`.
## Changelog: guards shared online (A-guardsnet, Dec 22)

- New `src/game/guards-net.js`: one player near runs each guard group (Kingfisher's free-roam guards, group `kf`; an
  owned guarded home's, `h:<id>`, the home's owner first) and sends its state straight to the others near (`gs`, 5 Hz,
  ~515 bytes for Kingfisher; nothing while nobody else is near); the others draw the same guards and boats and their
  hits count (`cophit` / `copcar` to the owner); guards' hits on them are `gdh`. Who runs it: an "I'm near" note in
  each state (`gd`, 17 bytes), ranked the same in every game; hand-over from the last state (guards, deaths, alarm,
  boats and helicopter carry on). Offline or alone: unchanged.
- `isles/guard-live.js`: several targets with their own warnings, the response chasing the nearest, `kfSnap` /
  `adoptKf` / `viewKf`, `startIsleResponse({ at })`. `isle-guards.js`: `placeGuard(..., waypointIdx)`,
  `setAlarmRemaining`. `house-guards-live.js`: `runGuards` with several targets (each stranger warned on their own
  screen), `houseSnap` / `adoptHouse` / `viewHouse`, `LV.rowsOf`. `mg-npc.js`: `enemyView(opts)` (the host-enemy view as
  a factory). `23-online.js`: `DIRECT_HANDLERS`. `31-online-sync.js`: the gate adds `gd`. `18-combat-core.js`,
  `19-melee-npc.js`: a `noCrime` stand-in isn't an officer.
- Gate `npm run check:guardsnet` (two real clients on the room server). Handoff: `docs/handoff/guards-net.md`.
## Changelog: the card lane for pop-up cards (A-notify, Dec 22)
- New `src/ui/notify-lane-core.js` (`createLane`, the `lane` singleton, `PRIORITY`, `MAX_SHOWN`, `laneSlot`, `laneShow`,
  `releaseSlot`, `laneKey`; plain JS so game modules can import it) and `src/ui/notify-lane.jsx` (`LaneCard`, a portal
  into the card's slot in `#dd-notify-lane`). Cards stack by priority (raid alert, raid card, raid status, invite, call,
  crew strip, tip), 2 show on a desktop and 1 on a phone, the rest queue; only the top shown card that takes keys gets
  ENTER / BACKSPACE.
- `src/ui/hud-layout.js`: `EDGE.lane`, `EDGE.promptLand`, `laneBox()`, the lane's CSS in `edgeCss()` (desktop top centre
  under the money bar; landscape phones between the GPS strip and the top-right column, the key prompt `.ddprompt`
  under it, the top-left column narrowed to meet it; portrait phones a band under the top columns while a card shows),
  `edgeBoxes(W, H, touch, { card })` with `notify` and the landscape `prompt`.
- Lane cards now: `InviteHud.jsx` (picker, invite, late join, gather, crew strip), `RaidHud.jsx` (`RaidAlert` per alert,
  status, end cards; no fixed spots), `job-board.jsx` (each call; `createJobBoard({ held })`, `CALL_MS`, `callId`),
  `game/tutorial.js` (the tip's element sits in the lane's slot; waits while the lane has no room).
  `33-input-handlers.js`: ENTER / BACKSPACE ask `laneKey` first, then the old inviteKey / raidKey order.
  `DriftDistrict.jsx`: the prompt carries `className="ddprompt"`.
- Gates: `check:notify` (new, in `check:all`), `check:menus` (the overlap notes became assertions). Handoff:
  `docs/handoff/notify-lane.md`.

## Changelog: crew rules inside the jobs (A-crewmg, Dec 22)

- New `src/game/missions/crew-run.js`: `crewDown`, `soloNow`, `successorOf`, `crewLineOf`, `adoptSquad`, `hostCopy`,
  `CREW_RUN`. `activity.js`: `ctx.crewJob` / `crewIn` / `crewOut()` / `soloNow`; the run's host hand-over
  (`def.adoptHost(ctx, last)`, `params.hv`, `def.yieldHost`), `def.hostWhileOut`, the crew's win for a member who went
  down, `jobEnd(..., { left, crewOn })`, the tracker's crew line. `adoptHost` on robbery.js, sea-jobs.js, mg-heist.js
  (the Meridian Job and both finales), rescue.js (prison break), mg-holdout.js. `crewDown` replaces "the leader is
  down" in armored-truck, assassination, base-raid, convoy, export, holdup, hostage, jewelry-bank, lab-raid, rescue,
  robbery. Sea jobs: the one left gets both roles' steps (`job-steps.js jobRetrack`).
- Server (`worker/missions.js`, no migration): `/api/mission/lead`, `fail { handover }`, leader calls need the member
  row to still lead, the leader's `seen` kept fresh, `active.leadOpen`, the last one in leaving fails the job.
  `crew-rules.js`: `CREW_MISSION_RULES.leadHandoverMs` (45 s). `engine.js`: `stepDown`, `claimLead`, bridge
  `takeLead` and `end(..., how)`.
- `crew-rescue.js`: job mates (not in the crew) on `jobHp` direct messages; helpers in my own run count.
  `23-online.js`: the crew health message's downed clock up to 60 s. `objectives.js`: `objCrew`.
  `mission-invites.js`: the 30 s window for any crew job's run; the background heartbeat while leading any job.
- Gate `npm run check:crewmg`. Handoff: `docs/handoff/crew-mg.md` (the per-job list of rules).
## Changelog: the own-car entry frame (A-entryperf, Dec 22)

- `src/game/holsters.js`: `fitKey` skips the rigid arm and head pieces that `measureBody` never reads (the grip fist
  shown while a hand grips a car door or a gun). Showing or hiding one refitted every holster (`measureBody` + `place`,
  10-20 ms) in the frame a car door opened; the fit is unchanged, it's just not redone. check:entry's own car: median
  31 → 24 ms, max 52 → 36 ms (20 runs alone), the other cars 12-16 ms.
- `src/game/07-traffic.js`: AI drivers also follow, along their way, a car on the same junction curve, on the road it
  leads to and on that road's curve (`laneLen`): the straight-ahead cone missed them and cars piled into each other at
  curves and very short roads between junctions (check:trafficlife's "stuck inside each other").
- `scripts/check-entry.mjs`: asserts a hand piece doesn't refit the holsters and a hip piece does (limit unchanged).
  Handoff: `docs/handoff/entry-perf.md` (cause, numbers, what's left: the start area's draw count).
## Changelog: a remote call's first police unit (A-police, Dec 22)

- `src/game/police-dispatch.js`: `patrolStart(pos, bay)` / `PATROL`. A remote call's first unit (no station within
  450 m, no unit on you yet, no contact) comes from a cruiser already on patrol on the bay's route, 600 m by road from
  you (up to 850 m back), on a straight bit of road that takes traffic, out of view and at least 150 m away, in its lane
  heading your way at 10 m/s; the bay sends it when the route is short or no spot fits. New map only.
  `src/game/12-police.js` `spawnPolice` tries it ahead of the bays (`v.ai.patrol`).
- check:chase "1 star at 0,0" (1 km by road from the precinct): 44.3-47.6 s → 25.4-25.7 s on seeds 1-10 (limit 45 s,
  unchanged); the other corners unchanged (22-34 s). Handoff: `docs/handoff/police-margin.md`.
## Changelog: AI traffic conflict zones (A-traffic / A-fleet, B39, Dec 22)

- `src/game/traffic-conflict.js` (new): every lane and junction move is a fixed path; where two come closer than two
  car bodies (2.5 m: shallow road meetings, junctions a few metres apart, a loop crossing a road, turns clipping a
  lane or a stop line) is a zone, found per path the first time a car drives it (`ensureZones`). Each frame
  (`indexCars`) cars are listed per path, tails included; `yieldZones` claims the zones on a car's way and stops it
  short of one claimed or occupied from the other side, one it can't get all the way through (never stop inside a
  zone), or one the other side has waited 3 s for. New map 1442 zones, old map 4696.
- `src/game/07-traffic.js`: `updateTrafficAI` runs it after lights and junction holds (a new `now` starts a frame,
  so checks that drive cars directly work); paths built in `init`; car objects get the zone fields up front; a
  stuck-for-good recycle respawns 60 m+ from the jam (`spawnTraffic(..., awayX, awayZ)`); a long body's stop-line
  setback is its front 0.1 m short of the line (bus 5.98 m, was 6.1; other types keep 3.5 m).
- check:trafficlife seeds 1-16: no pair stuck inside another on either map (main: 4 stuck pairs on the new map); new
  map seeds 8 and 11 still fail "pulled away" on a respawn the check counts as a pull-away (measurement fix proposed,
  not applied). Handoff: `docs/handoff/traffic-b39.md`.
