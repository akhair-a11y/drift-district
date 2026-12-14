# Ramp edge launch fix (Dec 14, 2026)

User report: "on the ramp, sometimes if you hit the edge with a car, the car jumps to the sky straight, fix the glitch".

## Cause
Cars follow the ground by setting `v.vy = (gH - lastGH) / dt` (34-vehicle-physics.js). On a ramp that is the launch.
Driving into the side of a stunt ramp (02-city-build.js `ramps`) or onto the edge of a raised deck (decks.js), the
ground under the car jumps up to 1 m in one frame, so the car got up to 60 m/s straight up. Landing from the air onto a
ramp's side did the same. A push out of a wall (or a teleport) that moved the car onto higher ground did it too.

## Fix (all in shared physics, 34-vehicle-physics.js, so it covers every ramp and deck, including ones the city
## redesign moves or adds)
- `rampEdge(v, gH, prevX, prevZ, prevY, dt)`, called after the >1.1 m wall test, outside races:
  - a rise steeper than `EDGE_SLOPE` (0.55) over the last 25 cm of travel is an edge, not a slope (judged over a
    fixed 25 cm so a fast car still meets a kerb as a kerb);
  - up to `MOUNT` (1.1 m, the old wall limit): the car still gets up onto it as before, but with a small hop (climb
    speed capped at `KERB_VY`, 2.2 m/s); above `KERB` (0.3 m) the jolt also costs up to 30% speed. (An early version
    made 0.3-1.1 m a wall; that stopped cars at low platforms they used to drive onto, caught by check:anim);
  - higher (only reached when the outer >1.1 m wall test misses): a wall. The car keeps the move along the clear
    axis (slides along the edge), or bounces back head on;
  - terrain hills (stage 27.3, `terrainAt`) are skipped: they keep their own handling.
- Landing: `wasAir` -> the climb speed is never more than the speed you had before (a landing never launches you).
- Climb cap outside races: `vy <= 1.5 + horizontal speed * CLIMB_RAMP (0.34)`, or `CLIMB_HILL (1.1)` on terrain hills.
  Real ramps (steepest 0.28) still launch as before: straight up the longest ramp at 30 m/s it leaves at about 8.6 m/s.
- Races (`v.racing`) keep their own existing cap, untouched.

## Gate
`npm run check:rampedge` (scripts/check-rampedge.mjs, in check:all and deploy.yml, about 2.5 min): every stunt ramp's
sides and back at 0 to 75 degrees and 6 to 40 m/s (own car, sedan, bike), every low deck edge with a flat run-up at
0/50 degrees and 10/30 m/s, and that the ramp jump still works. Before the fix it found 202 launches (worst 59.6 m/s,
67 m up). Tuning knobs are the exported constants above.
