// Online plan 32.2: deterministic world clock and weather from the wall clock.
// Runs directly in Node with no browser globals needed.   npm run check:worldclock
import {
  WORLD_DAY_SECONDS,
  WORLD_EPOCH_MS,
  envBakeT,
  rainOn,
  syncFromWallClock,
  tod,
  wet,
  worldClockAt,
} from "../src/game/03-time-weather.js";

let bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
const mod24 = (h) => ((h % 24) + 24) % 24;

// 0. Sanity: normal game flow is 1 game hour per 40 real seconds (960 s per 24-hour day).
if (WORLD_DAY_SECONDS !== 960) fail(`expected WORLD_DAY_SECONDS=960, got ${WORLD_DAY_SECONDS}`);
else console.log(`constants: WORLD_EPOCH_MS=${WORLD_EPOCH_MS}, WORLD_DAY_SECONDS=${WORLD_DAY_SECONDS} (1 game h / 40 s)`);

// 1. Two clients calling worldClockAt(t) agree identically across timestamps.
const samples = [
  WORLD_EPOCH_MS - 3_600_000,
  WORLD_EPOCH_MS - 1e-12,
  WORLD_EPOCH_MS,
  WORLD_EPOCH_MS + 40_000,
  WORLD_EPOCH_MS + 960_000 * 7 + 123_456,
  Date.UTC(2026, 11, 21, 6, 15, 0),
];
for (const t of samples) {
  const a = worldClockAt(t);
  const b = worldClockAt(t);
  if (a.tod !== b.tod || a.rain !== b.rain || a.dayIndex !== b.dayIndex || a.phase !== b.phase) {
    fail(`clients disagreed at t=${t}: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`);
  }
  if (!(a.tod >= 0 && a.tod < 24)) fail(`tod out of [0, 24) at t=${t}: ${a.tod}`);
  if (!(a.phase >= 0 && a.phase < 1)) fail(`phase out of [0, 1) at t=${t}: ${a.phase}`);
  if (typeof a.rain !== "boolean") fail(`rain not boolean at t=${t}: ${a.rain}`);
  if (!Number.isInteger(a.dayIndex)) fail(`dayIndex not integer at t=${t}: ${a.dayIndex}`);
}
console.log(`agreement: two clients matched identically across ${samples.length} timestamps`);

// 2. Advancing by 40 s, 1 real minute, and 1 real hour advances tod accurately and wraps mod 24.
const baseMs = WORLD_EPOCH_MS + 5 * WORLD_DAY_SECONDS * 1000 + 22 * 40_000; // tod = 22.0
const t0 = worldClockAt(baseMs);
const steps = [
  { label: "40 s", deltaMs: 40_000, expectedHours: 1 },
  { label: "1 real minute", deltaMs: 60_000, expectedHours: 1.5 },
  { label: "1 real hour", deltaMs: 3_600_000, expectedHours: 90 },
];
for (const s of steps) {
  const t1 = worldClockAt(baseMs + s.deltaMs);
  const expected = mod24(t0.tod + s.expectedHours);
  if (!near(t1.tod, expected, 1e-9)) {
    fail(`after ${s.label}: expected tod=${expected}, got ${t1.tod}`);
  }
}
const wrapCheck = worldClockAt(baseMs + 3 * 40_000); // 22 + 3 = 25 -> 1.0
if (!near(wrapCheck.tod, 1.0, 1e-9) || wrapCheck.dayIndex !== t0.dayIndex + 1) {
  fail(`midnight wrap failed: got ${JSON.stringify(wrapCheck)} from ${JSON.stringify(t0)}`);
} else {
  console.log("progression: 40 s (+1 h), 1 min (+1.5 h), 1 h (+90 h mod 24 = +18 h), and midnight wrap OK");
}

// Custom daySeconds check (e.g. 1 game hour = 1 real hour when daySeconds = 86400).
const customA = worldClockAt(baseMs, WORLD_EPOCH_MS, 86400);
const customB = worldClockAt(baseMs + 3_600_000, WORLD_EPOCH_MS, 86400);
if (!near(mod24(customB.tod - customA.tod), 1.0, 1e-9)) {
  fail(`custom daySeconds=86400 failed: delta=${mod24(customB.tod - customA.tod)}`);
}

// 3. Weather determinism: both clear and rain across a day, ~15% rain overall, non-flickering.
const dayStart = WORLD_EPOCH_MS + 100 * WORLD_DAY_SECONDS * 1000;
let dayRain = 0, dayClear = 0, flips = 0, prevRain = null;
const stepMs = 1_000;
for (let s = 0; s < WORLD_DAY_SECONDS; s++) {
  const r = worldClockAt(dayStart + s * stepMs).rain;
  if (r) dayRain++; else dayClear++;
  if (prevRain !== null && r !== prevRain) flips++;
  prevRain = r;
}
if (!dayRain || !dayClear) fail(`single day missing clear or rain: rain=${dayRain}s clear=${dayClear}s`);
if (flips > 6) fail(`weather flickered too much in one day: ${flips} transitions`);

// Sample 20 full days to verify average rain share is ~15%.
let totalRain = 0, totalSamples = 0;
let rainSampleMs = null, clearSampleMs = null;
for (let i = 0; i < 20 * 24 * 4; i++) { // every 15 game minutes (10 real s)
  const ms = dayStart + i * 10_000;
  const w = worldClockAt(ms);
  totalSamples++;
  if (w.rain) { totalRain++; if (rainSampleMs === null) rainSampleMs = ms; }
  else { if (clearSampleMs === null) clearSampleMs = ms; }
}
const rainFrac = totalRain / totalSamples;
if (rainFrac < 0.10 || rainFrac > 0.22) {
  fail(`rain fraction out of expected range (~0.15): ${(rainFrac * 100).toFixed(1)}%`);
} else {
  console.log(`weather: day had ${dayRain}s rain / ${dayClear}s clear (${flips} transitions); 20-day avg ${(rainFrac * 100).toFixed(1)}% rain`);
}

// 4. syncFromWallClock updates module state cleanly for both rain and clear timestamps.
if (rainSampleMs === null || clearSampleMs === null) {
  fail("could not find both rain and clear sample timestamps");
} else {
  const rs = syncFromWallClock(rainSampleMs);
  if (!near(tod, rs.tod) || rainOn !== true || wet !== 1 || envBakeT !== 0) {
    fail(`syncFromWallClock(rain) mismatch: tod=${tod} rainOn=${rainOn} wet=${wet} envBakeT=${envBakeT}`);
  }
  const cs = syncFromWallClock(clearSampleMs);
  if (!near(tod, cs.tod) || rainOn !== false || wet !== 0 || envBakeT !== 0) {
    fail(`syncFromWallClock(clear) mismatch: tod=${tod} rainOn=${rainOn} wet=${wet} envBakeT=${envBakeT}`);
  }
  console.log("syncFromWallClock: updated tod, rainOn, wet, and envBakeT cleanly for clear and rain");
}

if (bad) { console.log(`worldclock: ${bad} failure(s)`); process.exit(1); }
console.log("worldclock: all good");
process.exit(0);
