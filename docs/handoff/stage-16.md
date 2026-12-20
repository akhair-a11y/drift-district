# R59 performance

16.1 on c/city-diagnostics. Press F3 during gameplay to toggle additional data even if the basic FPS pill is off. Display refreshes at most four times per second. Average since activation excludes gaps of a second or more. Peak is the longest interval since the previous refresh. CPU times in ms are simulation total, including drive loop, world AI and network tick subsets, and render submission. These are sampled CPU costs. The browser does not report actual GPU time here. Counts cover local vehicles and traffic, living pedestrians, pooled particles and audio one-shots. JS heap only where supported.

Run npm run check:perf for F3, repeat, settings, fake 50 FPS, draw passes, ping, tab gaps, cleanup and overhead. Verify build, changed checks, GitHub Checks and Freshness before merge. Next 16.2 render profiling, then remaining R59. R60–76 shared queue lives in ROADMAP and REQUESTS for Codex and both Claude lanes.
- 16.1 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.

2026-12-19 23:31Z 16.1 live ab3883f. Optional F3 display for frame times, CPU work, draw counts, ping and populations. Deploy, stable and seed 7 simulation confirmed. Next 16.2.

16.2 c/city-render. Ground used one mesh of 105,750 triangles, submitted in full in all six city sample views. Split its index buffer into 25 tiles with shared positions, colours, normals and material. check:roadground checks full coverage, winding, bounds and a fixed view with 54,990 terrain triangles. Tradeoff is several extra draw calls. No measured hardware FPS claim. No physics, AI density or road surface edits. Check build, changed tests, GitHub suite, Freshness and deployment before release.
- 16.2 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.

2026-12-19 23:50Z 16.2 live 55a73d7. Spatial culling of static terrain without altering the driving surface. Deploy, stable and seed 7 simulation confirmed. Next 16.3.

16.3 c/city-memory. Reproduced missing disposal of all 36 private textures across 12 simulated teammate disconnects. Free the shirt print on disconnect and private tank tread textures on swaps and disconnects, including police tanks. The peercar regression checks 12 disconnects, 6 vehicle swaps, repeat packets, duplicate leave events and scene root count. All 36 freed once. This is a targeted resource lifecycle fix, not a GPU or long-session FPS benchmark. Next 16.4 input.
- 16.3 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.

2026-12-20 03:18Z 16.3 live 68bbecf. Dispose private teammate shirt and tread textures on disconnect and vehicle change. Deploy, stable and seed 7 simulation confirmed. Next 16.4.

16.4 c/city-input. Reproduced W + Up, A + Left, and both Shift keys dropping their shared action after one release. Track held physical keys in the window handlers after remapping. The menu and window focus loss reset the held keys, mouse buttons and steering, and look back. Movement checks cover both release orders for each direction and sprint, remapping, repeat and focus loss. Next 16.5 physics stability and latency repros.
- 16.4 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.

2026-12-20 03:36Z 16.4 live 0acfe9b. Prevent stuck or dropped simultaneous keyboard inputs. Deploy, stable and seed 7 simulation confirmed. Next 16.5.

16.5 c/city-physics. Three players in line reproduced a 9.5 cm overlap between cars and only 26 cm between players after ten updates. Resolve conflicting foot pushes at the nearest free circle intersection and correct residual car overlap on displayed bodies with the same wall sweep, without changing network anchors. Test both join orders and 140 ms packet age in check:peercar. Deliberately avoid teleporting a player through walls to resolve an impossible squeeze. This covers the simulated three-player cases, not every crowd layout or a live internet playtest. Next 17.1 distance detail.
- 16.5 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.

2026-12-20 03:53Z 16.5 live b4fb0fe. Three-player vehicle and foot separation in confined gaps. Deploy, stable and seed 7 simulation confirmed. Next 17.1.
