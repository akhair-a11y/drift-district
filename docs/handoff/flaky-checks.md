# Flaky checks: causes and fixes (A-flake, Dec 22)

Each check below failed now and then in CI or when several checks ran at once locally, and passed on a re-run. None
of the fixes deletes, skips or loosens a gate or raises a limit: each found what made the result depend on timing.
Branch `a/flake-crew`.

## check:crew: `assert.ok(rescue.isDowned())` (line ~143)
- **Cause (the check):** a friend only counts as nearby for a revive while their last pose is under 1.2 s old
  (`crew-rescue.js` `fresh`, wall clock: right for the game, where poses keep arriving). After the weapon-recovery part
  (190 frames with no pose from the friend) the check hurt the player again. Under load those frames took over 1.2 s,
  nobody counted as present, `tryRescue` refused and the player was wasted instead of downed.
- **Fix:** the check sends a fresh pose (`pulse(null)`) before that hurt, and before the last one (from gamma).
- **Proof:** failed 12 of 12 with 12 copies in parallel before; 20 of 20 with 10 in parallel after.

## check:locker: 5 assertions from "the shotgun goes in the apartment's locker"
- **Cause (the check):** the iamgod part turned cheats on, then off, then waited "until the server's flag is off". The
  game tells the server in the background (`economy.js syncCheats`, one call at a time), and nothing awaited between
  turning cheats on and that wait, so the "on" call hadn't landed: the flag read off and the wait ended at once. The
  late "on" then landed, and the next store raced the "off" call (each awaits its own token digest on a thread
  pool, so they finish in either order). When the store won, the server answered "Turn cheats off to use your
  locker." and the 4 assertions after it followed.
- **Fix:** wait for the server to hear "on" first (a new assertion, "the server's flag says iamgod is on"), then
  for "off". The store's failure message now prints the server's answer, not `undefined`.
- **Proof:** a log line in the old check shifted the timing enough to fail every run with exactly CI's 5 failures
  ("cheats": true); the same line in the fixed check passes. 20 of 20 under load (110 + 1 checks).

## check:carmods: "free changes (brakes down to L1, tint STOCK) are saved" (a real game bug)
- **Cause (the game):** a free change at Ayan Autos sent the car's whole look to `/api/car/mods` without waiting
  (`car-mods-save.js modFree`, fire-and-forget from `shop-buy.js garagePress`). Two quick presses put two saves in
  flight and the server can finish them in either order (token digest on the thread pool). The older look landing
  last was refused (a tint put back looks unpaid: CI's `unpaid: ["tint"]`), or, worse, accepted when it only lowered
  something: a free save in flight while you paid for nitro or a level could take the paid mod off the row.
- **Fix:** free saves go one at a time in press order, each with the look as it is when sent (`modsIdle()`), and a
  paid press waits for the free saves on their way (`setGarageHooks({ idle })`). The check's `settle` waits for them.
  New step: "nitro off, then straight back on: the free save lands first, the paid nitro stays on the row", which
  checks the order of the calls (it fails on the old code: buy sent before the free save finished).

## check:daily
- The CI failure (street events: `Cannot read properties of null (reading 'ctx')`) was fixed by A-signs' street
  event spawn fix (events never spawn on another activity's start circle), live on main. 20 of 20 with 10 in parallel.

## Frame and step timing (check:entry, check:dense, check:activity, check:drive, check:chain, check:boats)
- **Cause (the measurement):** they timed with the wall clock (`performance.now`, `hrtime`). With other checks on
  the machine the OS hands the CPU to other processes mid-frame, and that wait counted as the game's cost: 6 ms
  frames read 60 to 170 ms, a 25 µs physics step 70 to 80 µs, 29.2's ~470 ms build 2.5 to 3 s, the raceway warm-up job
  (~0.6 s) 1.5 to 1.8 s. With 12 copies on 4 cores all six failed in every run; min-of-N doesn't help when every
  batch is interrupted.
- **Fix:** `scripts/cpu-time.mjs` `cpuMs()` = the game thread's CPU time (`process.threadCpuUsage`: this thread's
  work, its own garbage collection included; other processes and V8's helper threads not). Same limits. Linux keeps
  it in scheduler ticks (1 to 4 ms), so it is read over a frame or a batch, and the 5 ms seat bar still separates a
  cache hit (µs, reads at most one tick) from a fit. Timings taken inside the game (stage 29's build stats,
  `39-warmup.js warm.ms`) go through `src/game/work-clock.js` `workMs()`: the wall clock in the browser, the CPU clock
  when a check sets `globalThis.__ddWorkClock` before boot. The warm-up's frame budget stays on the wall clock.
  (`process.cpuUsage`, every thread, was tried first: V8's helper threads made frames read up to 3 times their work.)
- **Proof:** 20 runs each, 12 copies at once on 4 cores (below).

## Not changed
- `check:start` compares the first 10 s of frames with steady play (95th percentile and slowest, ~6 ms frames) on the
  wall clock. It failed once here with 8 checks running at once ("95% 24.46 vs 12.41 ms") and passes alone; not seen
  in CI. Left as is: the CPU clock's 1 to 4 ms ticks would blur a percentile of 6 ms frames. If it starts failing in
  CI, measure each frame's CPU time over a batch of frames instead. `check:heists` ("five bags delivered", two CI runs today) was fixed on main by its `stand()` fix (a
  jump of more than 4 m puts the player on the ground first); not part of this sweep.
