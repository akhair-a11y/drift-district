# Street dressing and ground texture (R17, B-map)

Sir asked (R17): fine-tune the roads, fix overlaps and bugs, make the streets look good, add just enough to guide
players onto the roads, tidy the small house roofs, improve the map and QOL. Later: "grounds need more texture".

## What this lane added (new map only; the old map is untouched)

- `src/game/street-dress.js`, called from `street-props.js` `buildProps()` (one line) and `updateProps()` (one line):
  - **Sidewalks rebuilt.** `world-build.js` draws each road's sidewalk as one ribbon that stops a fixed distance
    before a junction. That ran sidewalks across other roads where no junction joins them (Harbor Boulevard's
    diagonal through Downtown, cul-de-sac turning circles over their stem, the inner side of tight bends) and left a
    bare corner at every junction. The same ribbons are rebuilt piece by piece (1 m, refined to 0.25 m at a cut):
    a piece is kept only when it's off every other road's asphalt and off its own road's asphalt, so the sidewalk
    now reaches the crossing road's edge (corners filled) and never crosses a road. The new geometry goes into the
    old mesh (same material and draw order); nothing else in `world-build.js` changes.
  - **Kerbs.** A pale kerb stone (`groundLayer: "kerb"`, `groundDecal` at 0.078) along every sidewalk's road
    edge and a low face down to the asphalt.
  - **Corner hydrants.** One fire hydrant per town junction corner (`st`/`av` roads with sidewalks), at the back
    edge of the sidewalk, solid (0.3 m box, 0.8 m): a car turning wide over the kerb still makes the corner, but
    can't carry on across the corner plaza or lawn. The model is the CC0 Poly Haven fire_hydrant, baked by
    `tools/street-props/bake-hydrant.py` into `src/game/models/hydrant.js` (near copy ~5.3k triangles within 45 m,
    far copy ~1.2k within 150 m, none beyond; re-picked when the camera moves 4 m). Credits in
    `assets/models/CREDITS-street.md`. Placed on the first frame (`finishStreetDress()`), after every module has
    added its walls. About 107. `DRESS.bollards` keeps its old name.
- `src/game/ground-tex.js`: surface detail on the ground. Four real CC0 photo textures (ambientCG, see public/tex/ground/CREDITS.md) replace the old code-drawn ones (tileable noise,
  512 px, RGB = detail + bump slope): asphalt (grit, stones, darker patches), grass (clumps, blades), dirt (clods,
  pebbles), pavement (blotches, grit). Each is laid by world position at two sizes and angles with a slow
  large-scale shade, so no tile repeat shows; it fades with distance. It patches the shader of the asphalt,
  sidewalk, kerb, site pad and terrain materials (grass where the vertex colour is green, dirt elsewhere) and keeps
  their colours, draw order and rain wetness. Browser only (headless checks skip it). If a graphics driver can't
  compile the lines, a guard puts every material back within a few seconds.
  - Why code and not photos: the free texture sites (ambientCG, Poly Haven) are blocked from this workspace. To
    swap in CC0 photo textures later, replace `makeTexture()`'s output with a loaded image of the same layout.
- `scripts/check-street-dress.mjs` (`npm run check:dressing`, in `check:all`): no sidewalk on a road, corners
  filled, kerb length, bollards off roads / out of buildings / solid, the shader hooks land in three.js's
  standard shader, headless untouched, build time.
- `scripts/map-audit.mjs` (`node scripts/map-audit.mjs [--max N] [--json f]`): lists map problems by kind
  (sidewalk over a road, bare corner, road overlap, lip beside a road, tree or lamp on a sidewalk or in a building).

## Found in A-city's files (asked in LOG as HEADS-UP, not changed by this lane)

- Road overlaps: Shoreline Drive over Pine Hollow near (-240, 225); Pine Hollow over Willow Crescent near
  (-143, 184); Willow Crescent over Bayview Terrace near (-49, 238).
- A tree trunk on the sidewalk at (142, -55); a lamp inside a building at (49, -156).
- Route 9: ground 1.7 m above the road at (-144, -234), 1.25 m below at (-386, -160).
- House roofs (`city-kit.js` `gable`): single quads, no fascia, eave thickness or ridge cap.
- `ground-order.js` `groundBias()` replaces `"#include project_vertex"`, but three r128 writes
  `#include <project_vertex>`: the replace finds nothing, so the merged city ground gets no vertex bias.

## R50 C-city on c/city-hydrants
Owner wants corner hydrants to break and spray instead of stopping the car. R17 was already live at 189bdc5. The 109 solid corner models now use a separate swept probe in 34, no rebound, damage or ejection. They switch off in the collision grid and both instance lists for this loaded city. street-props passes dt to the existing pool effect (5 seconds, at most 3 jets). 23-online forwards an impact once per connected peer. No history replay for later joiners. Decorative non-solid facade details remain scenery.
check:dressing passed 2 and 42 m/s approaches. Two local game clients in the real room code with 80 ms delay and 60 ms jitter saw the same post disappear and spray. Next verify changed checks, build, GitHub and Deploy. Owner asked to PAUSE after this, no stage 28 work until resume. Previous 20.4 deployed 1b83245, local check:entry timing inconsistent on both previous and new versions, GitHub all green.
- R50 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.

2026-12-18 22:36Z R50 live 29798ee. Corner hydrants break on vehicle contact. An independent probe uses the vehicle sweep without transferring an impact impulse. Both mesh levels and the solid switch off. Up to three five-second sprays use the existing particle pool. Current online peers receive one direct message per hit. Later joiners do not receive previous hits. Deploy, stable and two-minute seed 7 smoke confirmed. PAUSED by owner. On explicit resume, pull main and check BOARD before claiming stage 28.3 (online boating, combat, R8 sounds), see docs/handoff/stage-28.md. No work-in-progress code or merge lock outstanding. Then 28.4, waterfront 29.4, 21, 16, 17. Ask before 26.
Later pursuit work R51 is queued in REQUESTS.md and the roadmap. No implementation started.
