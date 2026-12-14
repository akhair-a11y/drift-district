# Interiors upgrade (Ayan Autos, Race HQ, FEEL BLONDE)

Owner's ask (Dec 13): make the interiors of Ayan HQ (the Ayan Autos garage), Race HQ and the FEEL BLONDE store
much nicer: futuristic and far more realistic. Done in three parts, one room per part, each merged and deployed
on its own.

| Part | Room | State |
| --- | --- | --- |
| 1 | Ayan Autos | live (restore point before it: `38d8575`) |
| 2 | Race HQ | live (restore point before it: `93dc434`) |
| 3 | FEEL BLONDE | live (restore point before it: `258a6cf`) |

## How it's built
- `src/game/interior-kit.js`: room builder. Pieces (boxes, cylinders, planes, tori) are merged into one mesh per
  material per room, with UVs kept so textured panels work. Every piece's box is kept in `room.pieces` for the
  check. Shared materials (`M.chrome()`, `M.gunmetal()` …), HDR glow materials (`glow(hex, k)`) and an
  "indoor light" emissive term so rooms under a roof (in the sun's shadow) and at night still look lit.
  No real lights are added: they would slow every material in the city.
- `src/game/interiors.js`: one builder per room (`buildAyanInterior`, …). Floors are canvas-painted in world
  metres with baked light pools under the lamps, soft dark edges along walls and furniture, and an emissive map
  for the pools and LED inlays.
- The shells stay where they were: walls, roof, door sign and the gameplay rings in `17-garage-style.js`
  (Ayan Autos, FEEL BLONDE) and `26-race-core.js` (Race HQ). Those files only call the builders.
- `npm run check:interiors` (`scripts/check-interiors.mjs`): budgets, everything inside the walls, and the
  gameplay spaces kept clear of furniture and colliders (Ayan: drive-in path from the door + the shop camera's
  orbit, radius 8 around the ring; Race HQ: doorway, start pad, the 4 parking spots cars return to after a race;
  FEEL BLONDE: doorway + the 360 preview orbit around the changing spot). It also drives a car onto the Ayan
  ring and checks the shop still opens. It's in `check:all` and `deploy.yml`.

## Ayan Autos (part 1)
Graphite panel walls with LED light slots, hexagon LED ceiling over the bay, epoxy floor with a turntable
graphic under the ring and chevrons in from the door, a diagnostics video wall (car line art, dyno curves, tune
bars), red tool-cabinet runs with pegboard tool walls, a tyre rack, a workbench with a scan monitor and parts,
a nitro fill column, wall-mounted rims over a paint sample board, a lounge sofa and a reception counter.
About 23 draw calls and 9k triangles when it's in view.

## Race HQ (part 2)
Concrete floor with kerb bands, a chequered start strip at the door, pit-lane lines, numbered pit boxes on the
return parking spots, and a dark launch pad with speed lines under the start ring. Carbon-fibre lower walls with
concrete above, red and amber light lines, "STREET RACE SERIES" banners, two light trusses and a red/white halo
over the pad. The back wall is a timing video wall (track map with sectors, laps, P1 to P4) over a pit desk with
monitors. Along the walls: tyre stacks on trolleys with compound stripes, tool cabinets, a charge column, a spare
front wing, a sim rig, a trophy cabinet, helmets, a lounge and a drinks fridge. About 28 draw calls, 24k triangles.
The pit-box numbers follow `raceSpot()` in `interiors.js`, which copies the formula in `28-race-flow.js`
(`raceReturn`); change both together.

## FEEL BLONDE (part 3)
White marble floor with soft veins and tile joints, a pale pink disc with gold rings round the changing spot and a
blush runner from the door. Fluted white lower walls with blush plaster above, gold trims and a lilac cove light.
Two halo pendants and a big gold and pink halo over the changing spot. The back wall has a neon arch sign
("FEEL BLONDE / HAIR · STYLE · LOOKS"). Two styling stations (round mirror with a ring light, vanity shelf, salon
chair), the two clothes rails restyled with coloured garments on hangers and lit shelves above (wig heads on the
west side, folded stacks on the east), two dressed mannequins on lit plinths, a reception podium, a pouf and
plants. About 21 draw calls, 31k triangles. The rails' colliders now come from `buildBlondeInterior` (they used to
be in `17-garage-style.js`); the rail positions are still worked out in `17-garage-style.js` and passed in.

## Testing without a GPU
The cloud browser can't draw the game. For a look at a room, a scratch renderer was used outside the repo:
dump the room meshes + canvas textures with a real canvas (`@napi-rs/canvas`, installed outside the repo) and
rasterise them in Python. It's a rough preview only (no bloom, simple lighting); nothing of it is committed.

## Renamed (Dec 14, 2026)
FEEL BLONDE became SWEENEY JEANS, then SYDNEY SWEENEY JEANS (Dec 14, owner's pick after the real-name risk was raised; name only, no likeness or photos). The name is one constant, `STYLE_NAME` in `01-city-layout.js`, used by the door sign (17-garage-style.js), door arch (interiors.js, one word per line), map label (32-maps.js), GPS (gps.js), zone banner (ZONE_NAMES), billboard (city-kit.js) and customizer title (DriftDistrict.jsx). check:interiors fails if any of them writes a name out again. When the city redesign moves the store, only STYLE's position moves; the name stays. Code ids (`style`, `blonde`, room "blonde") are unchanged on purpose.
