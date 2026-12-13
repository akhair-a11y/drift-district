# Drift District — code map

Edit a feature by opening only its file. The game files in `src/game/` are stitched, in order, into the effect in
`src/DriftDistrict.jsx` at build time (`scripts/includes.mjs`), so they all share one scope: anything declared in one
file can be used by the files after it (functions are visible everywhere).

## Shell + UI

| file | what's in it |
|---|---|
| `src/DriftDistrict.jsx` | React shell: state, refs, the include list, HUD markup |
| `src/config.js` | default settings, character look, key bindings + labels, controls help, weapon icons, invite links |
| `src/ui/CharacterPanel.jsx` | CharacterPanel component |
| `src/ui/ControlsPanel.jsx` | ControlsPanel component |
| `src/ui/GarageMenu.jsx` | GarageMenu component |
| `src/ui/OnlinePanel.jsx` | OnlinePanel component |
| `src/ui/SettingsMenu.jsx` | SettingsMenu component |
| `src/ui/WeaponWheel.jsx` | WeaponWheel component |
| `src/ui/menuParts.jsx` | menuParts component |

## Game (`src/game/`, in load order)

| file | lines | what's in it | main functions |
|---|---|---|---|
| `00-scene.js` | 126 | renderer, scene, seeded random, sky dome, sun/moon lights | rebakeEnv |
| `01-city-layout.js` | 254 | city grid constants (blocks, roads), districts/special blocks (zoneOf), colliders + spatial hash, ground, sidewalks, road paint, instanced pools | zoneOf, addCollider, nearColliders, circlePush, addBox, addBuilding, addTree |
| `02-city-build.js` | 368 | ramps, buildings per district, curbside parked props, lit windows, streetlights, traffic signals, boundary wall | wedgeGeo, addRamp, groundHeightAt, landHeightAt, lightState, updateSignals |
| `03-time-weather.js` | 196 | time of day clock, sky colours, sun/moon, rain, night length, shadow light | sunDirAt, skyMix, updateRain, clampLight, updateEnvironment |
| `04-vehicles.js` | 545 | handling table, vehicle builder, car body kit (shapes, paint, rims, plates), own car, helicopter, motorbike, emergency vehicles, headlights | mergeGeos, roundShape, extrudeSide, carShape, newVehicle, vBox, addDoor, addWheels … |
| `05-player.js` | 476 | character rig (faces, hair, hats), look editor apply, pushing/collisions, door enter/exit sequences, roofs you stand on | makeBackLabel, makeHuman, makeChar, applyLook, vLocalToWorld, boxDist, pushWorld, vehTop … |
| `06-skids-input.js` | 71 | tyre marks, keyboard state | dropSkid, resetCar |
| `07-traffic.js` | 487 | traffic types, instanced traffic rendering, lane AI, turns, collisions | pickType, startRoad, startTurn, evalT, minAnchorDist, inView, spawnTraffic, pairHit … |
| `08-peds.js` | 465 | pedestrians (instanced), walking, crossing, fighting poses | cornerPos, setPedLook, respawnPed, nextCorner, rejoinWalk, turnToward, knockPed, scarePed … |
| `09-carjack.js` | 108 | stealing traffic cars, returning them to traffic | shapeColor, paintTraffic, nearestTraffic, grabVictimPed, returnToTraffic, startJack |
| `10-damage-explosions.js` | 409 | dents, smoke/fire, traffic damage + wreck tint, rockets, fireball/smoke FX, explodeAt | dentVehicle, damageVehicle, repairVehicle, vehicleFx, placeSun, trafficOccupantHit, dumpBody, killRider … |
| `11-wanted.js` | 54 | heat, stars, crimes | heatStars, addHeat, copsWatching, addStars, crime, hasLOS |
| `12-police.js` | 174 | police cars: spawn at HQ, driving AI, officers on foot | buildPolice, spawnPolice, planNext, policeInput, deployOfficers, updateCop |
| `13-police-heli-hq.js` | 191 | police helicopter, respray garage, Police HQ building | updateHeli, updatePD |
| `14-law-loop.js` | 118 | busted/wasted, per-frame law update (evading, respray, cheat star fade) | flash, bigText, wasted, busted, clearPolice, reloadGun, respawnPlayer, updateLaw |
| `15-services.js` | 195 | ambulance + fire truck AI | spawnService, serviceInput, crewPed, firePos, extinguish, updateWorker, finishJob, updateServices |
| `16-onfoot-falls.js` | 188 | knockdowns, jump out of moving cars, helicopter bail, parachute, fall damage, bike bail-offs | knockPlayer, updateHelipads, heliToPad, heliBail, makeChute, updateAir, poseAir, updateChute … |
| `17-garage-style.js` | 190 | Ayan Autos garage, Style Studio (character looks, no PvP), free camera, cheats (iamgod, buzzer) | openStyle, closeStyle, garageState, openGarage, closeGarage, updateGarage |
| `18-combat-core.js` | 510 | weapons table, player state, tracers/muzzle flash, ray hits, applyHit, auto-target | toggleFreeCam, updateFreeCam, buzzer, buildWeapon, addTracer, ejectCasing, updateCasings, bulletHole … |
| `19-melee-npc.js` | 331 | melee combos, NPC brawlers, NPC gunfire, cops on foot | startMelee, meleeHit, resolveMelee, updateMelee, npcStrike, playerFire, npcFire, updateFighter … |
| `20-weapons.js` | 228 | pickups, weapon select/wheel, helicopter minigun + homing missiles, per-frame combat (firing, reload) | updatePickups, selectWeapon, cycleWeapon, openWheel, closeWheel, heliAim, heliScan, updateHeliGuns … |
| `21-graphics.js` | 584 | ULTRA pipeline (bloom, god rays, SSAO...), shadows, character preview camera, renderFrame | probeTargets, applyRefl, pass, sizeTargets, setUltra, previewCam, applyShadows, renderFrame … |
| `22-game-api.js` | 26 | gameApi (what menus call), test hooks |  |
| `23-online.js` | 286 | rooms, websocket, peers, name tags, host hand-over, direct messages (PvP, kills) | netSend, netEvent, netDirect, netUI, hashId, makeNameTag, addPeer, disposeGroup … |
| `24-parked.js` | 47 | real parked cars near you | parkedShow, updateParked |
| `25-passengers.js` | 95 | riding in a friend's car/heli | seatLocal, seatWorld, friendRideNear, askRide, myRiders, rideRequest, startRide, endRide … |
| `26-race-core.js` | 206 | race settings (laps), Race HQ garage, race car body | checkerTex, canvasTex, textSprite, makeRaceSkin, setRaceSkin, setFlats, raceSkinTick |
| `27-race-track.js` | 563 | raceway layout (MAIN_PTS), shortcuts, terrain, river, tunnel, bridge, grandstands, pickups, minimap | vnoise, fbm, riverDist, makePath, nearestOn, buildTrack |
| `28-race-flow.js` | 450 | locating cars on the track, lobby, grid, countdown, laps/results, AI rivals | raceLocate, makeArch, placeArch, inRing, openLobbyNearby, newRace, raceReturn, raceLeave … |
| `29-race-physics.js` | 105 | race handling: gears, nitro, steering/drift (raceLateral), barriers, banking | raceLongitudinal, raceLateral, raceGround, raceBarrier, racePose |
| `30-race-tyres.js` | 57 | shooting tyres in races | tyreWorld, raceOpponents, bestTyre, punctureLocal, raceShot |
| `31-online-sync.js` | 386 | world snapshots host->guests, guest events, peer interpolation, remote cars | buildRemoteVehicle, sendWorld, applyWorld, simClockBase, guestTraffic, hostEvent, netAnchors, remoteVehContact … |
| `32-maps.js` | 129 | minimap background, full map (M) | toggleMap, drawBigMap |
| `33-input-handlers.js` | 181 | keyboard + mouse handlers (keys, mouse look, sensitivity) |  |
| `34-vehicle-physics.js` | 265 | helicopter flight + car physics (simVehicle) | simHeli, simVehicle |
| `35-step-drive.js` | 69 | per-frame step: start, environment, player driving input | step |
| `36-step-people.js` | 237 | per-frame step: on-foot movement, air, doors, poses |  |
| `37-step-world.js` | 57 | per-frame step: traffic, peds, police, combat, races updates |  |
| `38-step-camera.js` | 191 | per-frame step: cameras (chase, aim, race, free) |  |
| `39-step-hud.js` | 225 | per-frame step: HUD (speedo, crosshair, weapon icon, health, prompts) |  |
| `40-main-loop.js` | 55 | animation loop + cleanup |  |

## Workflow

- `npm run dev` / `npm run build` (the build does the stitching).
- `node scripts/assemble.mjs` writes the full game as one file (`src/.assembled.jsx`) for linting or search.
- Push to `main` deploys to Cloudflare.
