# Reference images (shared by both Claudes)

Everything here is for look and feel only. **Keep the game original**: no copied maps, buildings, logos, brand
names, sponsor boards or characters. Several pictures are screenshots of other games or web images (marked
"third-party"); use them to judge polish level and mood, never as something to copy. This repo is public.

To look at an image in a cloud session, open it with your file-reading tool (it shows pictures). Add new images
with a line here.

## Quality targets
| File | What | Used for |
| --- | --- | --- |
| `vehicle-quality-1.png`, `vehicle-quality-2.png` | third-party car renders | stage 12 / Blender cars: polish level for vehicles |
| `character-quality-1.png`, `character-quality-2.png` | third-party character renders | stage 6 / Blender players: polish level for people |
| `blender/ayan-gt-blender-*.png` | our Blender Ayan GT (front, rear, side) | the car look that's live now |
| `blender/in-game-classic.png`, `blender/in-game-new.png` | the same car in game, CLASSIC vs NEW model | Settings > Graphics > Car model |
| `shots/realistic-hair.png` | our realistic Blender hair | NEW character model |
| `fp-after-cars.png` | first-person cockpit views after the stage 13 fix | first-person driving |

## Stage 21 activities and stage 19 environment (from Abdallah's phone, third-party)
| File | What |
| --- | --- |
| `ref-car-sumo.png` | car sumo on a raised platform (stage 21.1) |
| `ref-drag-start.png` | drag race start gantry (stage 21.2). Don't copy its sponsor logos |
| `ref-shooting-range.png` | indoor shooting range lanes (stage 21.4) |
| `ref-parking-garage.png` | multistory garage (stage 19.1, live) |
| `ref-rooftop-terrace.png` | rooftop terrace (stage 19.2, live) |

## Map (stage 27 city redevelopment, Claude A's city lane)
| File | What |
| --- | --- |
| `map-redev-ref-1.png` to `map-redev-ref-3.png` | third-party open-world map screenshots: feel of a natural city (curves, districts, coast). Never copy the layout |
| `map-ref-hills-downtown.png`, `map-ref-suburbs-scenic-terrain-industrial.png` | third-party: hills by downtown, suburbs, terrain, industry |
| `map-sketch.svg` | Abdallah's own sketch for the earlier map makeover |
| `redev/master-layout-v1.png` | the approved master layout of the new map (plan view) |
| `redev/map-before-old.png`, `redev/map-after-new.png`, `redev/map-after-r5.png`, `redev/before-after-v1.png`, `redev/before-1.png` | real top-down renders of the old and new city (`scripts/map-shot.mjs`) |

## Water (stage 28, reserved for Claude A's city lane)
| File | What |
| --- | --- |
| `water/water-plan-sketch.svg` | Abdallah's plan with 7 numbered spots (lake marina, channel + bridges, west dock, pier, east marina, Coast Guard, ocean route) |
| `water/ref-channels-marinas.png`, `water/ref-cruiser-coastguard.png`, `water/ref-pier-underwater.png` | third-party feel references |

## Stage 29 city density (Abdallah, Dec 15, third-party plus his diagram)
| File | What |
| --- | --- |
| `density/ref-urban-streets-residential.png` | dense urban street; proper residential properties (third-party) |
| `density/ref-hillside-commercial.png` | hillside road with retaining walls; commercial neighborhood (third-party) |
| `density/ref-industrial-waterfront.png` | industrial street; developed waterfront (third-party) |
| `density/diagram-road-purpose.png` | his diagram: empty surroundings make a road pointless vs buildings and plots that give it purpose |

## Bug screenshots (from playing the live game)
| File | Bug | State |
| --- | --- | --- |
| `bug-blender-bike-broken.png` | Blender motorbike drawn broken | fixed |
| `bug-car-interior-fp.png` | first-person car interior wrong | fixed (stage 13) |
| `bug-customizer-colours.png` | style studio preview colours | fixed (`check:swatch`) |
| `bug-invisible-wall-sweeney.png` | invisible wall by the jeans store (undrawn trees) | fixed Dec 14 |
| `bug-obstacle-course-jump.png` | obstacle course jump impossible | fixed |
| `bug-stuck-map-edge-2.png` | car stopping dead at the map edge | fixed (`check:laps`) |
| `bug-walk-through-online-car.png` | walking through a friend's car online | fixed Dec 15 (`check:peercar`) |
