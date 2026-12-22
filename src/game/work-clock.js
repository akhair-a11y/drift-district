// The clock for the build-time stats (dense-downtown.js DENSE.stats.ms, dense-residential.js RES.stats.ms,
// 39-warmup.js warm.ms): the wall clock in the browser. A headless check may set globalThis.__ddWorkClock
// (scripts/cpu-time.mjs) before the game loads, to time only the game thread's own work when other checks share the
// machine (check:dense's 600 / 900 ms builds, check:entry's 1500 ms a warm-up job). Budgets that pace real frames
// (39-warmup.js warmTick) stay on the wall clock.
export const workMs = () => (typeof globalThis.__ddWorkClock === "function" ? globalThis.__ddWorkClock() : performance.now());
