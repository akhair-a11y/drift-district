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

## Stage 21 activities (from Abdallah's phone, third-party)
| File | What |
| --- | --- |
| `ref-car-sumo.png` | car sumo on a raised platform (stage 21.1) |
| `ref-drag-start.png` | drag race start gantry (stage 21.2). Don't copy its sponsor logos |
| `ref-shooting-range.png` | indoor shooting range lanes (stage 21.4) |

## Map (stage 27 city redevelopment, Claude A's city lane)
| File | What |
| --- | --- |
| `map-sketch.svg` | Abdallah's own sketch for the earlier map makeover |
| `redev/master-layout-v1.png` | the approved master layout of the new map (plan view) |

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

## Removed in the Dec 18 cleanup
Screenshots of fixed bugs, references for finished stages 19, 27 and 30 (garage, rooftop, third-party map
screenshots, old before/after map renders, Cinder Yard deathmatch refs). They are still in git history:
`git log --diff-filter=D --name-only -- docs/refs` lists them, and `git show <commit>^:<path>` brings one back.

## Online plan: menus, home and vault (Abdallah, Dec 21; third-party screenshots, layout only)
Abdallah's ask: "similar layout and not clustered and easy to access like here and similar interior of house, and u can
choose missions to do like this and vaults and all that". Copy the layout and feel only: no names, item names, icons,
currencies or logos from these pictures. Used by `docs/online/PLAN.md` "UI and interiors" (parts 33.6, 34.5, 37.6).
| File | What | Used for |
| --- | --- | --- |
| `online-ui/1-hud-side-menu-bedroom.png` | clean left-side menu list, money and level at the top, key hints at the right; a simple bedroom (bed, wardrobe, desk, armchair, rug, plant, big windows) | 33.6 menu and HUD, 34.2 home interior |
| `online-ui/2-missions-menu-heists.png`, `online-ui/3-missions-menu-street-jobs.png` | one tabbed menu; mission list in grouped sections, each row with icon, name, risk and tags, payout, XP and a status/timer | 37.6 mission menu |
| `online-ui/4-home-vault-door.png`, `online-ui/5-vault-room-lockers.png` | a vault room behind a heavy door: weapon lockers and a safe | 34.5 vault room |
| `online-ui/6-vault-ui-stored-backpack.png` | vault screen: Stored on the left (cash with quick amounts and a raid limit, then sections with slot counts), what you carry on the right | 34.5 vault screen |
