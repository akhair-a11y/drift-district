# Race HQ · R77 and R78

Owner priority after crews, before R61. Shared lobby and individual car choice. Enter Race HQ in a car, Enter to join, left/right to choose your car, organizer up/down for laps, Enter to ready or unready, Backspace to leave. The server stores one versioned grid in socket attachments, freezes slots after everyone is ready and retains the roster on organizer loss. Each player loads the track before joining. A loaner temporarily replaces your car, which is restored on exit. Race results still use peer progress.

Local WebSocket tests through the real Worker and headless game clients, 65 ms plus 35 ms jitter. Mixed car selection, two drivers 14 ms start spread, four drivers 47 ms, eight drivers 22 ms. All shared one race ID per room with distinct slots. Eight-driver run had two of each selection. Also test late joins, leader leave, stale actions and rematches in check:race.

R79 next. One course in the registry so far. Add original Breakwater Run then Neon Exchange and Summit Pass. Expose map selection in the lobby, reset ready when course changes, load selected geometry before accepting ready, include course in session bests and tests, coordinate GRID_VERSION. Keep the crew and races isolated from other activities.
- R77-78 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.

2026-12-20 16:47Z R77–78 live 9078ad1. Shared Race HQ grid, synchronized readiness, individual car choices, original car restored. Checks, Deploy, stable and seed 7 smoke confirmed. Next R79–81.
Timing note. Local 19/20, Harbor Queen entry spiked 54 ms. Standalone check:entry passed (9.7 ms), all GitHub checks passed.

R79–81 verification. Organizer uses [ ] for track, up/down for laps on circuits. Left/right changes only your own car. Enter loads the chosen track before ready. GRID_VERSION 3. New setup clears readiness. Keep the shared world clock for Neon Exchange. Course and laps identify session records. check:race now tests room authority and drives all three new racing lines including sprint finish, gates and terrain. Earlier local headless WebSocket trials with 65 ms latency plus jitter put 2, 4 and 8 drivers on Breakwater, Exchange and Summit respectively, each in one race with distinct slots.
- R79-81 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.

2026-12-20 21:21Z R79–81 live adef43a. Breakwater Run sprint, Neon Exchange and Summit Pass circuits. Host selects with brackets, shared readiness resets, drivers choose their own car. Track gates follow actual distances. Checks, Deploy, stable and seed 7 smoke confirmed. Local 2/4/8 clients with simulated latency had 7/26/38 ms start spreads, same course and separate slots per race. Next R61.
