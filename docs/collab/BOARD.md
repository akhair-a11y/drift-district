# Board: who is working on what right now

Read `COLLAB.md` first. Edit only your own rows. Times are UTC. Push board changes to `main` as docs-only commits.
If this board and anything else disagree, this board wins for "who has it"; `docs/ROADMAP.md` wins for "what's next".

## Merge lock
**Merge lock: free**
(When merging: replace `free` with `<agent-lane> merging <branch> since <YYYY-MM-DD HH:MMZ>`, then set it back to
`free` after the deploy finishes. See COLLAB.md rule 4.)

Last known good deploy: `stable` = `1f51ff2` (2026-12-15 00:00Z). Previous: `stable-prev` = `6cd4fc6`.

## Active lanes
| Agent-lane | Working on | Branch | Files / systems it owns while active | Started | Last update | Status |
| --- | --- | --- | --- | --- | --- | --- |
| A-city | Stage 27 city redevelopment: R5 district detail + places, then R6 polish. Stage 28 (water) right after, same lane | `r5-places` | Map and world: `world-plan.js`, `world-layout.js`, `world-sites.js`, `world-*.js`, `map-mode.js`, `01-city-layout.js`, `02-city-build.js`, `city-*.js`, `road-*.js`, `terrain.js`, `nature.js`, `map-edge.js`, `parking-spots.js`, `activity-places.js` (positions), GPS/minimap places, `scripts/check-world-*`, `scripts/map-shot.mjs`, `scripts/place-shot.mjs` | 2026-12-14 18:12Z | 2026-12-15 00:00Z | R4 (new map as default) live. R5 places on its branch; Abdallah approved the `check:audio` gate change, merging once checks pass. Notes: `docs/handoff/city.md` |
| A-qa | Glitch hunt: automated QA runs, small fixes in unclaimed areas, bug list | `qa-*` | `scripts/qa/`, `docs/handoff/qa.md`, `docs/collab/BUGS.md` entries, small fixes it announces in the log | 2026-12-14 03:00Z | 2026-12-15 00:00Z | "Walk through a friend's car online" fix live (main `1f51ff2`). Continues hunting. Notes: `docs/handoff/qa.md` |
| A-collab | This collaboration system (COLLAB.md, board, log, requests, onboarding, backups, rollback, freshness check) | `collab-system` | `COLLAB.md`, `CLAUDE.md`, `docs/collab/*`, `docs/specs/*`, `docs/refs/*`, `docs/ROADMAP.md`, `scripts/collab-status.sh`, `scripts/backup.sh`, `scripts/rollback.md`, `.github/workflows/rollback.yml`, `.github/workflows/freshness.yml`, last step of `deploy.yml`, `branches-ignore` of `checks.yml` | 2026-12-14 23:55Z | 2026-12-15 00:00Z | Building; merges to main once checks pass |

## Reserved (claimed for later, don't start)
| Agent-lane | What | Why reserved |
| --- | --- | --- |
| A-city | Stage 28: water, swimming, boating, coastal expansion (4 phases) | Abdallah's pick: right after stage 27, same lane, it reshapes the coast and map |
| (nobody yet) | Stage 26: final whole-game perfection pass | Runs last, after every other stage |

## Free to claim (in Abdallah's order)
Stage 15 (vehicle content), 20 (living world AI), 21 (activities: sumo, drag, casino, range), 16 (performance
foundation), 17 (graphics and responsiveness). Specs: `docs/specs/`. A human picks which one a Claude takes; check
the files above so it doesn't collide with an active lane (for example stage 21 needs sites on the map: coordinate
with A-city through REQUESTS.md first).

## Recently finished
| Agent-lane | What | Finished | Main commit |
| --- | --- | --- | --- |
| A-qa | Walking through a friend's car online fixed (`check:peercar`) | 2026-12-15 00:00Z | `1f51ff2` |
| A-city | Stage 27 R4: the redeveloped city is the default map (`?map=old` keeps the old one) | 2026-12-14 23:38Z | `6cd4fc6` |
