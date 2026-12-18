# Owner fixes R34–40 on c/city-priority

Resume from this branch after checking main and BOARD. R33 race HQ parked at 42fb113 (B21 entry failed locally and CI), rebase separately after priorities. See stage-29.md.
- R34 corrected 42,380 reversed sidewalk triangles plus 11,346 kerb triangles after B-map swaps meshes. R36 sample floors and ceilings along camera ray. R37 carry boat velocity into jump and swim. R38 immediate map routing with expanded snap and distance cost for drivers. Local flicker, camera, garage, boats, waypoint and gps passed, added downhill coverage.
- Next R35 automatic shared lobby with synced edits and two client check, R39 compact live HUD, R40 adaptive render passes. Run check:changed, build, check-claims, backup, lock/rebase and CI before main. No GPU or human testing here.
