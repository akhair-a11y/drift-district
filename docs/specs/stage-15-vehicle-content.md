# Spec for stage 15: vehicle content and immersion

Abdallah's own words, copied from his "Drift District — Gameplay, Physics and Vehicle Improvements" doc (Dec 13
2026). That doc had three phases: Phase 1 became stage 13 (live), Phase 2 became stage 14 (live). Phase 3 below is
stage 15, still to do. Sections 1 to 7 and 12 of the doc are done and left out here; the shared requirements at the
end apply to stage 15 too.

Already in the game that overlaps (build on it, don't duplicate): engine sounds per vehicle type, skids, horns,
collisions and sirens (stages 7 and 18, `37-audio.js`), Ayan Autos paint, rims and neon (garage), Blender car models
(`docs/handoff/blender.md`), dents/smoke/fire/wrecks (vehicle damage code). Read `ARCHITECTURE.md` first.

Roadmap parts: 15.1 damage and destruction stages; 15.2 engine and vehicle sounds (fill gaps only: startup, skids,
horns, collisions, cleanup on exit/respawn); 15.3 Ayan Autos customization; 15.4 four new vehicles (muscle car and
pickup first). New vehicles today should follow the Blender car pipeline in `docs/handoff/blender.md`.

---

Remember that this is a personal browser-based multiplayer game played by approximately 3–4 friends. Work within the existing procedural engine, prioritize performance and avoid unnecessarily consuming my Claude Duet usage allowance.

Inspect the latest GitHub repository and build upon the current implementation rather than rewriting working systems.

## 8. Vehicle damage and destruction

Improve the existing dents, smoke, fire, explosions and burnt wrecks.

Add lightweight visual damage effects such as:

* Cracked windshield textures.
* Broken headlights and taillights.
* Damaged bumper appearance.
* More noticeable dents.
* Scratched or damaged paint.
* Flat tires where supported.
* Sparks during severe collisions.
* Improved smoke and fire effects.
* More convincing burnt vehicle materials.

Damage should become progressively visible as vehicle health decreases.

Suggested progression:

* Light damage: scratches and small dents.
* Moderate damage: larger dents and cracked glass.
* Heavy damage: smoke and broken lights.
* Critical damage: fire.
* Destroyed: explosion and burnt wreck.

Where straightforward, heavily damaged vehicles can experience slightly reduced performance.

Use existing damage values, textures, material changes and simple mesh adjustments.

Do not implement detailed real-time metal deformation or simulate dozens of detached vehicle parts.

Ensure destroyed vehicles are eventually cleaned up appropriately to prevent performance degradation.

Preserve existing damage synchronization between online players.

## 9. Vehicle engine sounds

Add or improve a lightweight engine sound system. If no audio system exists yet, create a simple reusable audio manager.

Vehicle engine pitch and volume should respond naturally to speed, acceleration and estimated engine RPM.

Include:

* Engine startup where appropriate.
* Idle engine sound.
* Acceleration.
* Deceleration.
* Gear-change sounds where supported.
* Tire skidding.
* Handbrake drifting.
* Hard braking.
* Vehicle collisions.
* Car horns.

Give different vehicle categories recognizable sounds.

* Sports cars: sporty, higher-pitched engine sounds.
* Muscle cars: deeper, aggressive engine sounds.
* Sedans: quieter ordinary engine sounds.
* Trucks and buses: deeper heavy-duty engine sounds.
* Motorcycles: faster, higher-pitched engine sounds.
* Helicopters: distinct rotor sounds.

Use Web Audio-generated sounds or small appropriately licensed compressed audio assets.

Reduce the volume of distant vehicles and limit the number of simultaneous audio sources.

Handle browser audio activation properly.

Ensure audio does not duplicate, become stuck or continue playing incorrectly after leaving a vehicle, respawning or disconnecting.

Add basic master and vehicle sound volume controls.

Do not implement a complicated audio engine or radio system as part of this task.

## 10. Vehicle customization

Improve the existing Ayan Autos customization system without rebuilding the garage.

Preserve current paint, rims and neon options.

Add a few manageable customization options:

Exterior

* Glossy, metallic and matte paint finishes.
* Additional rim colors.
* Window tint levels.
* A few simple spoiler designs for compatible sports cars.
* Additional neon colors.

Performance

If straightforward to integrate, add a few basic upgrade levels for:

* Engine power.
* Braking.
* Handling.

Performance upgrades should use bounded adjustments to existing vehicle parameters rather than introducing new physics.

Avoid making upgraded vehicles uncontrollably fast.

Maintain the existing rule that cheat-related advantages do not interfere with competitive racing. Ensure upgrade behavior is consistent with existing race rules.

Customization should remain synchronized in multiplayer and persist using the existing saving system if one exists.

Do not introduce a separate economy, complicated purchasing system or dozens of body kits during this task.

## 11. Additional vehicle variety

Add a small number of new vehicles using the improved existing procedural vehicle-generation system.

Prioritize these four vehicles:

American-style muscle car

* Long hood.
* Wide muscular body.
* Large front grille.
* Thick rear tires.
* Powerful acceleration.
* Deep engine sound.

Luxury sedan

* Long passenger cabin.
* Smooth executive-style bodywork.
* Chrome-style trim.
* Elegant headlights.
* Comfortable, stable handling.

Pickup truck

* Distinct front passenger cab.
* Open rear cargo bed.
* Larger tires.
* Higher ground clearance.
* Heavy but capable handling.

Off-road SUV

* Rugged body design.
* Large tires.
* Protective bumpers.
* Higher ground clearance.
* Good stability on uneven surfaces.

Give each vehicle its own recognizable silhouette and handling characteristics.

Reuse existing wheels, materials, interiors, lights and physics systems wherever possible.

Do not simply make four identical cars with different colors.

All vehicles should match the improved visual quality of the current redesigned cars.

Do not increase the total active traffic population. Introduce these vehicles into the existing traffic selection.

If four new vehicles require excessive effort, prioritize the muscle car and pickup truck.

## Performance and development requirements (whole doc)

This is a small browser game, so performance and stability are more important than perfect realism.

* Reuse existing systems, geometry, materials and animations.
* Do not increase active traffic or pedestrian counts.
* Avoid expensive physics simulation.
* Avoid large external libraries.
* Avoid excessive particles and dynamic light sources.
* Avoid creating new geometry or materials every frame.
* Limit active audio sources.
* Preserve existing low-quality graphics settings.
* Do not rewrite the multiplayer architecture.
* Do not transmit unnecessary animation or physics information over the network.
* Ensure the game remains responsive with 3–4 connected players.

Measure performance before and after substantial changes under comparable conditions. Aim to keep average FPS within approximately 10% of the previous version, while avoiding new stuttering or memory problems.

If an improvement requires excessive processing power, simplify it.

## Implementation and testing (whole doc)

Phase 3 — Vehicle content and immersion

* Vehicle destruction.
* Engine sounds.
* Vehicle customization.
* Additional vehicles.

Before modifying the game, preserve a recoverable working version in GitHub and verify the automatic deployment configuration.

After each phase:

* Run relevant existing automated tests.
* Test actual browser gameplay where available.
* Check for console errors.
* Check movement, physics, cameras and collisions.
* Verify multiplayer compatibility where relevant.
* Compare performance against the previous version.
* Fix reproducible bugs introduced by the changes.
* Commit the stable implementation to GitHub after verification.

Do not claim tests were performed if they were not actually run.

Do not repeatedly rewrite entire modules or spend excessive usage trying to perfect minor cosmetic details.

If a feature requires major architectural changes, simplify it or report the limitation.

Preserve existing racing, police, helicopter, weapon, customization, multiplayer and cheat-code functionality.

The goal is a noticeably smoother, more realistic and more enjoyable GTA-style game, not a complete recreation of GTA V.

Prioritize quality, responsiveness and stability over the number of features implemented.
