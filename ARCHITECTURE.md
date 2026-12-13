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
| `02-city-build.js` | 375 | ramps, buildings per district, curbside parked props, lit windows, streetlights, traffic signals, boundary wall | wedgeGeo, addRamp, groundHeightAt, landHeightAt, lightState, updateSignals |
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
| `16-onfoot-falls.js` | 348 | knockdowns, jump out of moving cars (dive + roll along the road), helicopter bail, skydiving (belly / flare / track / head-down dive with air drag), parachute, fall damage, bike bail-offs | knockPlayer, updateHelipads, heliToPad, heliBail, makeChute, updateAir, poseAir, airLimbs, hipPivot, airLow, updateChute, jumpOut, startTumble, updateTumble, poseTumble, tumbleQuat, tumbleLift … |
| `17-garage-style.js` | 208 | Ayan Autos garage, FEEL BLONDE style studio (character looks, no PvP), free camera, cheats (iamgod, buzzer) | openStyle, closeStyle, garageState, openGarage, closeGarage, updateGarage |
| `18-combat-core.js` | 565 | weapons table, player state, tracers/muzzle flash, ray hits, applyHit, auto-target | toggleFreeCam, updateFreeCam, buzzer, buildWeapon, addTracer, ejectCasing, updateCasings, bulletHole, muzzleFlash … |
| `19-melee-npc.js` | 354 | melee combos, NPC brawlers, NPC gunfire, cops on foot | startMelee, meleeHit, resolveMelee, updateMelee, npcStrike, playerFire, npcFire, updateFighter, setFs … |
| `20-weapons.js` | 251 | pickups, weapon select/wheel, helicopter minigun + homing missiles, per-frame combat (firing, reload) | updatePickups, selectWeapon, cycleWeapon, openWheel, closeWheel, heliAim, heliScan, updateHeliGuns, updateCombat |
| `21-graphics.js` | 611 | ULTRA pipeline (bloom, god rays, SSAO...), shadows, character preview camera, renderFrame | probeTargets, applyRefl, pass, sizeTargets, setUltra, previewCam, applyShadows, renderFrame, toggleGraphics |
| `22-game-api.js` | 50 | gameApi (what menus call), test hooks |  |
| `23-online.js` | 308 | rooms, websocket, peers, name tags, host hand-over, direct messages (PvP, kills) | netSend, netEvent, netDirect, netUI, hashId, makeNameTag, addPeer, disposeGroup, removePeer … |
| `24-parked.js` | 60 | real parked cars near you | parkedShow, updateParked |
| `25-passengers.js` | 114 | riding in a friend's car/heli | seatLocal, seatWorld, friendRideNear, askRide, myRiders, rideRequest, startRide, endRide, updateRide |
| `26-race-core.js` | 229 | race settings (laps), Race HQ garage, race car body | checkerTex, canvasTex, textSprite, makeRaceSkin, setRaceSkin, setFlats, raceSkinTick |
| `27-race-track.js` | 576 | raceway layout (MAIN_PTS), shortcuts, terrain, river, tunnel, bridge, grandstands, pickups, minimap | vnoise, fbm, riverDist, makePath, nearestOn, buildTrack |
| `28-race-flow.js` | 472 | locating cars on the track, lobby, grid, countdown, laps/results, AI rivals | raceLocate, makeArch, placeArch, inRing, openLobbyNearby, newRace, raceReturn, raceLeave, raceKey … |
| `29-race-physics.js` | 121 | race handling: gears, nitro, steering/drift (raceLateral), barriers, banking | raceLongitudinal, raceLateral, raceGround, raceBarrier, racePose |
| `30-race-tyres.js` | 74 | shooting tyres in races | tyreWorld, raceOpponents, bestTyre, punctureLocal, raceShot |
| `31-online-sync.js` | 411 | world snapshots host->guests, guest events, peer interpolation, remote cars | buildRemoteVehicle, sendWorld, applyWorld, simClockBase, guestTraffic, hostEvent, netAnchors, remoteVehContact, updateRemoteCops … |
| `32-maps.js` | 190 | minimap background, full map (M), map clicks that set / remove the waypoint | toggleMap, drawBigMap, mapClick |
| `33-input-handlers.js` | 206 | keyboard + mouse handlers (keys, mouse look, sensitivity) |  |
| `34-vehicle-physics.js` | 283 | helicopter flight + car physics (simVehicle) | simHeli, simVehicle |
| `35-step.js` | 20 | per-frame step: runs the parts below in order | step |
| `35a-step-drive.js` | 92 | per-frame start: pause, slow-mo, environment, your driving input, vehicle physics for every car | stepDrive |
| `35b-step-people.js` | 259 | per-frame people: on-foot movement, jumps/falls, riding roofs, doors, poses | stepPeople |
| `35c-step-world.js` | 80 | per-frame world: traffic, pedestrians, police, services, combat, races, online | stepWorld |
| `35d-step-camera.js` | 209 | per-frame cameras: chase, aim-down-sights, race, helicopter, free cam | stepCamera |
| `35e-step-hud.js` | 248 | per-frame HUD: speedo, crosshair, weapon icon, health, prompts, minimap, zone names | stepHud |
| `36-main-loop.js` | 66 | animation loop + cleanup (also calls `updateAudio` each frame and `stopAudio` on cleanup) |  |
| `37-audio.js` | 509 | sound manager: one AudioContext made on the first click or key; busses (master → limiter, music + reverb, world → muffle → sfx / vehicles / ambience, interface) with the six volume settings; a fixed set of looping voices made once and steered every frame (player engine with a simulated gearbox, tyre squeal, two rotor voices, two sirens with Doppler, two nearby AI engines, rain, wind, traffic hum, city bed); capped one-shots (40 at once, freed by the audio clock); game events read from state (footsteps, landings, doors, starter, stars, evaded, WASTED/BUSTED, reload, weapon switch, swings); pause/menu/background-tab handling; radio + chase music; `N` = next station | unlockAudio, updateAudio, stopAudio, sfxShot, sfxRocket, sfxBoom, sfxCrash, sfxPunch, uiBeep, nextStation, nextSong, audioInfo, audioDebug |
| `38-wrestling.js` | — | DD Arena (block 4,6): builds the venue, switches its lights on only when you're near, `C` by the ring climbs through the ropes / onto or off the apron (scripted move, `stepHold`), the ring prompt; later parts add matches | arena, ringMove, startRingMove, stepHold, arenaPrompt, arenaKey, stepArena, inRing |
| `audio-synth.js` | — | every sound effect made from noise and oscillators, no sound files: guns (pistol, revolver, SMG, rifle, shotgun, sniper, minigun), rocket, reload, explosions, crashes, body hits, punches, swings, footsteps, doors, starter, stings, interface beeps | noiseBuffers, impulse, gunshot, explosion, crash, punch, footstep, door, sting, uiSound … |
| `audio-music.js` | — | the generated soundtrack (all original, nothing copyrighted): a seeded composer per genre writes whole songs (key, chords, arrangement, drums, bass, chords, arp, melody motif) and a look-ahead scheduler plays them; six stations (synthwave, lo-fi, house, hip-hop, ambient, drum & bass) plus PURSUIT chase music; made-up song titles | STATIONS, CHASE, makePlayer, songTitle, rng |
| `arena-model.js` | — | the DD Arena venue, built once and merged per material: raised ring (canvas with the DDW logo, branded apron, padded turnbuckles, 3 ropes a side), steel steps, ringside barricades, 4-tier seats, outer walls with a gate and sign, lighting truss, light cones; walkable colliders (platform top, steps) and blocking ones (ropes, posts, barricades, seats, walls) | RING, buildArena |
| `heli-model.js` | — | the helicopter look shared by player, friends' and police helis: smooth lofted fuselage with real glass and accent stripe, inner cabin lining, cockpit (seats, panel, stick), drooped rotor blades with motion blur, tail rotor, skids, lights and a flashing beacon; parts merged per material to keep draw calls low | buildHeliModel, dressHeliDoor, heliRotorFx |
| `human-model.js` | — | the player character's shapes (players only; pedestrians keep their simple instanced boxes): rounded torso per build (male / female), neck, deltoids, tapered arms with elbows, hands with fingers and thumb, legs with knees and calves, a real head shape with jaw, chin and ears, eyes, lids, brows, nose, lips; facial hair; 14 hair styles cut along real hairlines; cap, beanie, beret, headband; tee, long sleeve, tank, hoodie, open jacket over a tee; pants, shorts; sneakers, boots. Geometries are built once and shared by every player (marked `userData.shared`, so `disposeGroup` skips them) | torsoGeo, jacketGeo, headGeo, faceGeo, hairGeo, hatGeo, facialGeo, ARM, LEG, BUILD, HAIR_STYLES, HATS, HIDES_UNDER_HAT |
| `car-detail.js` | — | the realistic car look on top of the extruded side profile: sculpted body width (sill tuck, shoulder roll, tapered nose and tail), tumblehome glass, crease-aware smooth shading that survives dents, and the detail kit (lamp housings, framed grille with badge, lower intake with fog lights, diffuser, spoiler lip, door seams and handles, mirrors on stalks, pillars, wipers, antenna, a dashboard inside), merged per material | bodyDetails, bodyForm, glassForm, cabinGeo, creaseNormals, reshade, densify, sculpt |
| `waypoint.js` | — | map waypoint: shortest route along the road grid (turns and U-turns cost extra, a driver doesn't set off backwards), kept current every 0.3 s (trimmed as you go, re-planned only when you leave it), arrival, the light column at the spot, drawing on the minimap and the full map; local to each player, never sent online | planRoute, setWaypoint, clearWaypoint, updateWaypoint, drawWaypointMini, drawWaypointBig |
| `seat-fit.js` | — | fits every seat so whoever sits there stays fully inside the vehicle (recline, lower, slide, leg angle), cached per design | FIT, seatFit, doorSeat, seatPokesOut, pointsOutside |

Files `35a`–`35e` have no `init()`: they are the parts of the per-frame `step()` in `35-step.js`.

## Rule: nobody pokes out of a vehicle

Nobody sitting in any vehicle may poke out of it: no head or hair through the roof, no shoulder through the glass, no feet through the floor or wheel arches, no hands through the windscreen.
- Seats are not placed by hand. `doorSeat(v, door)` (driver) and `seatLocal(v, k)` in `25-passengers.js` (passengers) go through `seat-fit.js`, which tests the seated person against the vehicle's real meshes and reclines, lowers or slides the seat, and picks a leg angle, until everything is inside. Renderers apply the result (`seatRec`, `seatLeg`) in `35b-step-people.js`, `08-peds.js` and `31-online-sync.js`.
- The probes in `seat-fit.js` cover every hair style, hat, beard and the shades from `human-model.js`. **If you add a bigger look, add its shape to `PROBES`.** If you change the seated pose (arm, leg or head angles), change `seat-fit.js` to match.
- A back seat nobody can fit in is simply not offered (`rideSeats`). Driver seats must always fit.
- **Before pushing a new or changed vehicle, character look or seated pose, run `npm run check:fit`, `npm run check:rig`, `npm run check:bail`, `npm run check:dive`, `npm run check:law`, `npm run check:heli`, `npm run check:cops`, `npm run check:cars`, `npm run check:waypoint`, `npm run check:audio`, `npm run check:chase`, `npm run check:look` and `npm run check:wrestle` (or all at once: `npm run check:all`).** (`check:bail` also covers bailing out at speed and the passenger-side slide; `check:dive` covers skydiving speeds, the auto parachute and landings.) All of them run before every deploy, and a failure stops the deploy. `check:fit` tests every seat of every vehicle with the probes; `check:rig` puts the real character in every car through the door animation with each big look and checks every vertex. If one fails, make the cabin bigger (roof height, floor, wheel tubs), don't hide the check.
- `scripts/headless.mjs` boots the real game modules in Node (stub DOM + WebGL), for checks like these.

## Changelog

### Dec 13, 2026 (stage 9 part 1: DD Arena)
- **New venue on block 4,6** (`arena-model.js`, run by `38-wrestling.js`): an open-air wrestling arena with a raised ring (canvas with the DDW logo, branded apron, padded turnbuckles, three ropes a side), steel steps, ringside barricades with an entrance aisle, four tiers of seats, outer walls with a gate and sign, and a lighting truss. The block's generated buildings are hidden with `ghostBlock` while their random numbers are still drawn, so every other block of the city comes out exactly as before.
- Walk in through the south gate and up the steps; `C` by the ring climbs through the ropes, out onto the apron, or (holding S) down to the floor. Elsewhere `C` still looks back. The ring light and light cones only run when you're within 60 m. The arena is marked on the minimap in dark red.
- `check:wrestle` covers the block, walking in, climbing, the ropes and the lights.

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

- `npm run dev` / `npm run build`. Work goes on a branch first: pushing any branch except `main` runs every check and the build (`.github/workflows/checks.yml`) without deploying. Merge to `main` only when that passes; push to `main` deploys to Cloudflare (after `check:fit`, `check:rig`, `check:bail`, `check:dive`, `check:law`, `check:heli`, `check:cops`, `check:cars`, `check:waypoint`, `check:audio` and `check:chase` pass). Before a big change, note the last good `main` commit in the changelog so it can be restored (`git revert` or reset to it).
- Find where something lives: `grep -n "export function NAME\|export let.*\bNAME\b" src/game/*.js`.
