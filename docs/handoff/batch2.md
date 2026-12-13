# Batch 2 (Dec 13): races, parachute, hair

His ask (Dec 13): race in the car you get in with (players too), slightly better NPC racers with at least one better
than the others, a better and more realistic parachute with a different color each time, and higher-quality,
slightly exaggerated cartoon hair and character looks. (The HQ interiors are a separate helper's job:
`docs/handoff/interiors.md`.) Split into three parts, each deployed on its own.

1. **Race in your own car + stronger rivals: live with this commit.**
   - `26-race-core.js`: the dedicated race body (`makeRaceSkin`, `rcGeo`...) is gone. `setRaceSkin(v, on)` keeps the
     vehicle's own body and builds an invisible `v.raceSkin` group whose `userData.wheels` point at `v.wheels`
     (`{g, t, sx, sz, front, flat, y0, s0}`). `setFlats` squashes a flat wheel's tyre and drops it a little;
     `raceSkinTick` only throws rim sparks.
   - `30-race-tyres.js`: tyre positions from each wheel's own `sx/sz` and the car's wheel radius `v.wr`; any number of
     wheels (bikes have 2). `23-online.js` checks the wheel index against the car's own count. `35e-step-hud.js`
     hides the two missing tyre squares on bikes.
   - `28-race-flow.js` rivals: VIPER (`ace`, rival 0) skill 0.985-0.995, the others 0.925-0.96; the ace brakes later
     (15 vs 13.5) and uses nitro more readily.
   - `npm run check:race`: races a sedan, super, bike and truck through the real pad -> key -> countdown flow, checks
     body, hitbox and wheel tracking stay the same, punctures, the restore at RACE HQ, shooting a rival's tyre, and
     that VIPER leads after 75 s of laps (rubber band off). The race clock follows real time, so the check makes
     `performance.now` follow the simulated time.
2. **Parachute: next.** `makeChute` (also used by `31-online-sync` for friends); must keep `check:dive` passing.
3. **Hair and character looks: after that.** `human-model.js` / `applyLook`; `check:fit`, `check:rig`, `check:look`.
