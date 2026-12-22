// The clock for the build-time stats (dense-downtown.js DENSE.stats.ms, dense-residential.js RES.stats.ms): the wall
// clock in the browser. A headless check may set globalThis.__ddWorkClock (scripts/cpu-time.mjs) before the game
// loads, to time only the game thread's own work when other checks share the machine (check:dense's 600 / 900 ms).
export const workMs = () => (typeof globalThis.__ddWorkClock === "function" ? globalThis.__ddWorkClock() : performance.now());
