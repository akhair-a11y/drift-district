# The bigger sea (online plan 41.1, lane A-sea)

Work in progress on branch `a/online-41-1`.

## Frame-time baseline (before any change)

`node scripts/sea-perf.mjs --json`, headless (stub WebGL, real three.js renderer: step + city chunks + renderFrame,
CPU only), seed 1, on untouched `origin/main` (1ce019d). Routes: the check:start route from the start spot, drives
through Downtown, along the beach front, the docks and Sunset Heights, and a camera pan from the promenade out to sea.
Three runs, one after another, nothing else running:

| run | median ms | p95 ms | draw calls / frame |
|---|---|---|---|
| 1 | 7.25 | 11.14 | 628 |
| 2 | 7.59 | 10.35 | 628 |
| 3 | 7.57 | 10.79 | 628 |
| **baseline (median of runs)** | **7.57** | **10.79** | **628** |
