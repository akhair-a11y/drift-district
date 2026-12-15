# Spec for stages 16, 17, 20 and 21

Abdallah's own words, copied from his "Drift District — World, Entertainment, Performance and Stability Update" doc
(Dec 13 2026). The doc has six phases; the roadmap numbers them:

| Doc phase | Stage | Sections | State |
| --- | --- | --- | --- |
| Phase 1, performance foundation | 16 | 26, 18, 23, 24, 22 | to do (an FPS / ping counter is already on the HUD: `docs/handoff/perf-hud.md`) |
| Phase 2, graphics and responsiveness | 17 | 19, 20, 21, 8, 9 | to do |
| Phase 3, audio and interface | 18 | 10, 11, 12, 13 | live, left out below |
| Phase 4, environment | 19 | 1, 2, 7 | live, left out below |
| Phase 5, living world | 20 | 3, 4, 5, 6 | to do |
| Phase 6, activities | 21 | 14, 15, 16, 17 | to do; must use the existing activity manager from stage 22.1 (`activity-places.js` and the `mg-*.js` modules), not a second one |

Notes from what's been built since (check them before starting):
- Stage 27 moved the whole map. The casino site and a shooting range site are placed in the master layout
  (`src/game/world-plan.js`, NEON MILE: casino, 3INCH Punisher + range); see `docs/handoff/city.md` before building.
- Police already had big changes (P6 shared-world wanted, `cop-targets.js`; helicopters; second station) and a known
  open bug list in `docs/collab/BUGS.md` (B1 officers piling up). Stage 20.3 builds on those.
- Wall/physics fixes from the QA lane (`sweepPush`, `check:walls`) cover part of section 22.
- Reference images for stage 21: `docs/refs/ref-car-sumo.png`, `ref-drag-start.png`, `ref-shooting-range.png`
  (look and polish level only; original designs, no copied logos, names or sponsor boards).

---

Improve Drift District’s city interactions, NPC behavior, presentation, recreational activities and overall performance.

Remember that this is a personal browser-based GTA-style game played by approximately 3–4 friends. I want noticeable improvements without excessive processing requirements, unnecessary development complexity or exhausting my Claude Duet usage allowance.

Inspect the latest GitHub repository and ARCHITECTURE.md before making changes. Some features may already have been implemented during previous updates. Improve or extend those implementations rather than duplicating them.

## PART A — WORLD AND ENVIRONMENT (sections 3 to 6 = stage 20)

### 3. Pedestrian AI

Keep the existing NPC population and simple character models.

Improve behavior by allowing pedestrians to occasionally:

* Sit on benches.
* Wait near bus stops.
* Stand outside businesses.
* Talk to nearby NPCs using idle animations.
* Cross roads at designated locations.
* Walk through parks.
* React to accidents, gunfire and explosions.
* Run away from danger.
* Occasionally fight each other.

Improve basic obstacle avoidance and prevent pedestrians from repeatedly walking into buildings, vehicles or walls.

Use lightweight behavior states rather than complicated AI.

Distant pedestrians should receive less frequent updates where safe.

### 4. Traffic AI

Improve existing traffic behavior without increasing the vehicle population.

Focus on:

* Better following distances.
* Smoother braking and acceleration.
* Reliable traffic-light behavior.
* Smoother intersection turns.
* Slowing down around accidents.
* Avoiding blocked intersections.
* Basic obstacle avoidance.
* Recovering from collisions and stuck positions.

Vehicles should not continuously drive into stationary objects or each other.

If a vehicle becomes permanently stuck, attempt a simple recovery or safely recycle it when sufficiently far from all players.

Do not rebuild the entire traffic navigation system or introduce expensive continuous pathfinding.

### 5. Police pursuits

Improve the existing pursuit system while preserving police deployment from Police HQ.

Police should:

* Follow wanted players more reliably.
* Navigate intersections more effectively.
* Avoid repeatedly crashing into buildings.
* Recover when their vehicles become stuck.
* Adjust speed when cornering.
* Search nearby streets after losing sight of a player.
* Position vehicles more naturally before officers exit.

Make lower wanted levels relatively lenient and higher wanted levels progressively more challenging.

If straightforward, add occasional scripted roadblocks at higher wanted levels.

Preserve the existing five-star system, helicopters, respray shop, individual wanted levels and busted/wasted screens.

Ensure wanted levels drain correctly when the player successfully escapes, particularly when iamgod is active.

(Note from Claude A: Abdallah later set the iamgod rule as: with the cheat on, stars never go away and crimes only raise them. `check:law` covers it. Keep that.)

Do not add advanced coordinated police tactics or unnecessarily increase the police population.

### 6. Emergency responses

Give existing ambulances and fire trucks simple functional purposes.

When a suitable incident occurs:

* Dispatch an emergency vehicle.
* Activate lights and sirens.
* Drive toward the incident.
* Stop nearby.
* Perform a brief scripted response.
* Leave afterward.

Ambulances can briefly attend injured NPCs. Fire trucks can use a simple particle effect to extinguish vehicle fires.

Limit emergency responses to one or two simultaneous incidents.

Do not implement detailed medical treatment, complex firefighter animations or realistic water physics.

Reuse existing road navigation and vehicle systems.

## PART B — GRAPHICS AND PRESENTATION (sections 8 and 9 = part of stage 17)

### 8. Visual effects

Improve existing effects to make gameplay feel more satisfying.

Focus on:

* Tire smoke during drifting.
* Dust when driving off-road.
* Sparks during vehicle collisions.
* Engine smoke and vehicle fires.
* More convincing explosions.
* Muzzle flashes.
* Bullet impact effects.
* Subtle melee impact effects.
* Rain particles and small water splashes.

Use existing particle systems and reuse particle objects wherever possible.

Limit particle counts, lifetimes and transparency effects.

Lower graphics settings should automatically use simpler effects.

Avoid volumetric smoke, expensive fluid simulation and unnecessary post-processing.

### 9. Cinematic gameplay presentation

Make ordinary gameplay feel more dynamic through subtle camera and presentation improvements.

Include:

* Slight field-of-view changes at high speeds.
* Controlled camera shake during major impacts.
* Smooth transitions when entering or exiting vehicles.
* Subtle camera movement during acceleration and braking.
* Improved camera behavior during jumps and parachuting.
* Better presentation of wasted and busted screens.

Integrate these effects into the existing camera controller.

Do not force cinematic camera angles that interfere with aiming, driving or movement.

Allow players to reduce or disable camera shake.

No elaborate cutscenes, replay systems or expensive motion blur.

## PART C — MULTIPLAYER ACTIVITIES (sections 14 to 17 = stage 21)

Create a small reusable activity manager for the following minigames. It should handle starting, participants, countdowns, rules, results and returning to ordinary gameplay.

(Note from Claude A: this manager exists since stage 22.1. Use it.)

Do not create separate complex multiplayer systems for each activity.

No invitations, public matchmaking, spectators, rankings or dedicated servers are needed.

### 14. Car sumo

Add a small car sumo arena, preferably within an existing stunt or recreational area.

The arena should include:

* A large raised platform.
* Clearly marked boundaries.
* Starting positions for up to four vehicles.
* A simple surrounding environment.

Players compete by using their vehicles to push each other off the platform.

Rules:

* Two to four participating players.
* Short countdown before starting.
* Players are eliminated when their vehicles fall off.
* The last remaining player wins.
* Display the winner and offer a restart.

Reuse existing vehicle collisions and driving physics.

Give participants comparable vehicles to keep matches fair.

Disable unrelated weapons and cheat advantages during the activity.

No special vehicle physics or complicated destruction mechanics.

### 15. Drag racing

Add a dedicated straight-line drag racing location using an existing suitable road or small separate track.

Include:

* Two or four starting lanes.
* Starting lights.
* Countdown.
* Finish line.
* Simple barriers.
* Results display.

Players compete to reach the finish line first.

Record elapsed time and finishing position.

Allow racing against friends or a basic AI opponent.

Reuse existing acceleration, gearing, nitro and race systems wherever applicable.

Prevent premature starts and ensure all players receive the same countdown.

Avoid building a separate complicated racing engine.

### 16. Casino

Add a small accessible casino building with a recognizable interior.

Include:

* Reception area.
* Decorative lighting.
* A few gaming tables.
* Slot machines.
* Seating and simple decorative NPCs if already available.

Start with two simple games:

Blackjack

* Player versus computer dealer.
* Hit and stand controls.
* Standard basic scoring.
* Clear results.

Slot machines

* Three rotating reels.
* Several recognizable symbols.
* Simple randomized outcomes.

Roulette can be added later if straightforward.

Implement the games through lightweight UI panels when interacting with casino tables or machines.

Use fictional in-game currency only, with no purchases using real money, cash-out functionality or real-money prizes.

If the game does not yet have an economy, use temporary fictional casino chips.

(Note from Claude A: there is an in-game cash balance now, used by the gun shop and DD Arena; players start with $5,000. See `docs/handoff/ammo.md`.)

Each player can play independently. No synchronized casino-table multiplayer is necessary.

### 17. Shooting range

Add a small dedicated target-practice location.

Include:

* Several shooting lanes.
* Stationary targets at different distances.
* Optional simple moving targets.
* Clearly marked firing areas.
* Score display.
* Timed challenges.

Possible challenges:

* Accuracy challenge.
* Timed target challenge.
* Moving target challenge.

Reuse existing weapons, aiming, ammunition and hit detection.

Display targets hit, accuracy, time and final score.

Allow friends to compare results or compete in simultaneous timed rounds.

Prevent shooting-range activity from unnecessarily triggering the wanted system inside the designated area. Normal crime rules should resume immediately after leaving.

Do not add complicated new weapons or shooting mechanics specifically for this activity.

## PART D — PERFORMANCE AND SMOOTHNESS (sections 18 to 26 = stages 16 and 17)

This section is a high priority. I want the game to remain smooth even as more content is added.

### 18. Rendering optimization

Inspect actual rendering bottlenecks before changing the graphics system.

Where appropriate:

* Reuse geometries and materials.
* Batch repeated static objects.
* Use instanced meshes for compatible repeated scenery.
* Avoid rendering objects outside the camera view.
* Reduce unnecessary shadow-casting objects.
* Limit active particles.
* Avoid redundant rendering updates.
* Cache procedural textures.

Prioritize optimization of repeated buildings, trees, street decorations, traffic vehicles and NPC models.

Do not unnecessarily replace the current rendering engine.

Maintain the existing high-quality appearance wherever possible.

### 19. Distance-based detail

Introduce simple distance-based detail reduction where supported by the current architecture.

Nearby objects should retain their normal detail.

Distant objects can use:

* Simpler geometry.
* Reduced shadows.
* Fewer decorative components.
* Simplified vehicle interiors.
* Reduced particle effects.
* Less frequent animation updates.

Do not visibly remove essential gameplay objects.

Other online players, relevant vehicles, police and active gameplay targets must remain recognizable.

Avoid abrupt or distracting changes when objects transition between detail levels.

Do not create a complicated LOD framework if simpler optimization is sufficient.

### 20. Adaptive graphics

Add an optional automatic graphics mode that responds to sustained performance problems.

When performance remains consistently low, gradually reduce expensive visual settings such as:

* Shadow quality.
* Particle counts.
* Reflection quality.
* Distant decorative details.
* Post-processing effects.
* Rendering resolution, if already supported.

Allow quality to recover gradually when performance improves.

Use averaged frame-time measurements and cooldown periods so settings do not constantly fluctuate.

Preserve manual graphics settings and allow players to disable automatic adjustment.

Graphics changes must not alter gameplay physics, hit detection or multiplayer behavior.

### 21. Multiplayer smoothing

Improve the visual smoothness of other online players and shared vehicles.

Focus on:

* Remote player movement.
* Remote vehicle steering and movement.
* Helicopter movement.
* Animation transitions.
* Passenger positioning.
* Shared world events.

Use interpolation between received network updates where appropriate.

Allow only limited prediction or extrapolation when updates are temporarily delayed.

Avoid excessive teleporting, jitter and abrupt changes in direction.

Preserve authoritative gameplay decisions and existing networking behavior.

Ensure local controls remain responsive.

Do not increase network update frequency unnecessarily or transmit individual animation joints every frame.

Test ordinary latency, disconnects, reconnects and existing host migration.

Do not rewrite the multiplayer architecture.

### 22. Physics stability

Review existing physics for reproducible problems.

Focus on preventing:

* Characters falling through floors.
* Vehicles passing through buildings.
* Cars getting launched unrealistically after minor collisions.
* Players becoming trapped inside objects.
* Unstable vehicle collisions.
* Incorrect landing reactions.
* Floating or sinking vehicles.
* Invalid positions and physics values.
* Large physics jumps after browser inactivity.

Use consistent time-step handling where compatible with the existing system.

Clamp excessive frame-time jumps and use appropriate collision checks.

Add safe recovery behavior for invalid positions or corrupted movement states.

Preserve existing enjoyable arcade-style driving and movement. Do not replace the physics engine.

### 23. Memory optimization

Check whether game performance deteriorates during longer sessions.

Inspect:

* Repeated vehicle spawning and destruction.
* NPC creation and removal.
* Particle creation.
* Audio sources.
* Building and activity transitions.
* Respawning.
* Multiplayer connections and disconnections.
* Graphics setting changes.

Reuse temporary objects where appropriate.

Clean up unused geometries, materials, textures, audio sources, timers and event listeners.

Ensure leaving an activity stops its associated updates.

Do not remove shared resources while other game objects are still using them.

Avoid creating unnecessary objects inside frequently executed update loops.

### 24. Input responsiveness

Improve how the game responds to keyboard and mouse input.

Focus on:

* Immediate movement response.
* Responsive steering and braking.
* Reliable sprinting and jumping.
* Consistent aiming and shooting.
* Reliable interaction keys.
* Smooth mouse camera movement.
* Proper handling of simultaneous inputs.

Preserve existing control remapping and sensitivity settings.

Avoid introducing excessive smoothing that creates input delay.

Prevent stuck movement keys when:

* Opening menus.
* Switching browser tabs.
* Losing browser focus.
* Exiting pointer lock.
* Entering or leaving vehicles.
* Changing activities.

Ensure controls are always restored correctly after menus, respawning and activity completion.

### 25. Bug fixing and regression testing

Focus on reproducible problems rather than speculative code rewrites.

Check existing gameplay systems, especially:

* Player movement and combat.
* Vehicle driving and destruction.
* Helicopters.
* Police and wanted levels.
* Racing.
* Character and vehicle customization.
* Multiplayer.
* Cheat codes.
* Cameras.
* Menus and controls.

Check newly added locations for correct collisions, entrances, floors and exits.

Test minigames for correct start conditions, participant handling, results and cleanup.

Verify that disconnecting or leaving an activity does not permanently trap players or disable their controls.

Run relevant existing automated tests and browser tests where available.

Do not claim manual gameplay testing was performed unless it actually was.

Fix critical and reproducible issues introduced by the update before deployment.

Avoid endless debugging of minor cosmetic issues.

### 26. Performance diagnostics

Add a lightweight optional performance overlay that can be enabled through settings or a debug shortcut.

Display available measurements such as:

* Current FPS.
* Average FPS.
* Frame time.
* Network latency.
* Connected player count.
* Active vehicles.
* Active NPCs.
* Active particles.
* Active audio sources.
* Draw calls.
* Rendered triangles.
* Memory usage, where supported by the browser.

Do not invent unavailable statistics.

Update diagnostic information a few times per second rather than unnecessarily updating the interface every frame.

The overlay should help identify whether performance problems originate from rendering, physics, AI or networking.

Keep the overlay hidden during ordinary gameplay.

## DEVELOPMENT AND PERFORMANCE LIMITS

Remember that this is a small personal browser game, not GTA V.

* Keep the existing city size.
* Keep approximately the existing traffic and pedestrian populations.
* Keep NPC models relatively simple.
* Optimize for approximately 3–4 connected players.
* Reuse existing game systems and components.
* Avoid large external libraries.
* Avoid expensive physics and graphical effects.
* Do not rewrite working modules unnecessarily.
* Do not duplicate previous improvements.
* Keep changes modular and recoverable.

Measure performance before and after each major phase using comparable locations, graphics settings, weather and player counts.

Aim to maintain or improve existing FPS. Investigate regressions greater than approximately 10%, including new stuttering or gradual memory degradation.

If an optional feature requires substantial architectural changes, excessive debugging or significant performance loss, simplify or postpone it.

## IMPLEMENTATION ORDER

Do not attempt all 26 upgrades simultaneously.

Phase 1 — Performance foundation

* Performance diagnostics.
* Rendering optimization.
* Memory optimization.
* Input responsiveness.
* Reproducible physics bug fixes.

Phase 2 — Graphics and responsiveness

* Distance-based detail.
* Adaptive graphics.
* Multiplayer smoothing.
* Visual effects.
* Cinematic presentation.

Phase 5 — Living world

* Pedestrian AI.
* Traffic AI.
* Police pursuits.
* Emergency responses.

Phase 6 — Activities

* Car sumo.
* Drag racing.
* Casino.
* Shooting range.

Before making changes, preserve a recoverable working version and verify the GitHub automatic deployment configuration.

After each phase:

* Run relevant tests.
* Check browser console errors.
* Compare performance.
* Fix reproducible issues introduced by the changes.
* Verify existing functionality.
* Commit the stable implementation to GitHub.
* Report completed features, test results and remaining limitations.

(Note from Claude A: Abdallah's later standing ask replaces "stop after one phase": work through parts in order, each tested and live before the next, with a short update to the humans after each.)

I do not want to unnecessarily exhaust my Claude Duet allowance.

The ultimate goal is a smoother, more polished and entertaining open-world game that remains stable during long multiplayer sessions with friends.

Prioritize actual gameplay quality, responsiveness and performance over adding excessive complexity.
