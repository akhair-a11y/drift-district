// Skydiving in the real game code:
//  1. body position changes how fast you fall: belly ~187 km/h, flare slower, head-down dive much faster,
//     a track (dive + forward) turns the fall into a forward glide;
//  2. the auto parachute still saves you from a full-speed dive;
//  3. landing while moving rolls you along the ground (no NaN, back on your feet), a straight drop knocks you down;
//  4. the body never sinks into the ground before the landing registers (head-first dives included);
//  5. a normal on-foot hop is unchanged (no dive pose).
// Exit code 1 on any failure.   npm run check:dive
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const THREE = await import("three");
const P = m["05"], S = m["35"], F = m["16"], C = m["18"], K = m["06"].keys;
const { landHeightAt } = await import("../src/game/02-city-build.js");
let t = 0, bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const calm = () => { const L = m["11"].law; L.stars = 0; L.heat = 0; L.reports.length = 0; };
const step = () => { t += 1 / 60; S.step(1 / 60, t); };
const pl = P.player;
const keysOff = () => { for (const k of ["f", "b", "l", "r", "hb", "nitro", "atk"]) K[k] = false; };
const box = new THREE.Box3();
function drop(y, extra = {}) {
  keysOff(); calm();
  P.session.mode = "foot"; pl.down = 0; pl.tumble = null; pl.tilt = 0; C.pl.hp = 100;
  pl.pos.set(0, y, 0); pl.heading = 0;
  pl.air = { vx: 0, vz: 0, vy: 0, chute: false, t: 1, hbPrev: false, openT: 0, ...extra };
}
// fly for sec seconds; returns the state at the end; checks NaN and that the body stays above the ground
let sink = 0;
function fly(sec) {
  for (let i = 0; i < Math.round(sec * 60) && pl.air; i++) {
    step(); if (i % 30 === 0) calm();
    const a = pl.air;
    if (a && [a.vx, a.vy, a.vz, pl.pos.x, pl.pos.y, pl.pos.z, pl.tilt].some((x) => !Number.isFinite(x))) { fail("NaN in the air"); return; }
    if (a) {
      box.setFromObject(pl.rig.g);
      const g = landHeightAt(pl.pos.x, pl.pos.z, pl.pos.y + 2);
      if (box.min.y < g - 0.3) sink = Math.max(sink, g - box.min.y);
    }
  }
}
const kmh = (v) => Math.round(v * 3.6);
const hs = () => Math.hypot(pl.air.vx, pl.air.vz);

/* ---- 1. body positions ---- */
drop(4000); fly(20); const belly = -pl.air.vy;
K.b = true; fly(12); const flare = -pl.air.vy; K.b = false;
K.nitro = true; fly(14); const dive = -pl.air.vy; const diveTilt = pl.tilt;
K.f = true; fly(10); const trackV = -pl.air.vy, trackH = hs();
keysOff();
console.log(`belly ${kmh(belly)} km/h · flare ${kmh(flare)} · head-down dive ${kmh(dive)} (body ${diveTilt.toFixed(2)} rad) · track: falling ${kmh(trackV)}, forward ${kmh(trackH)} km/h`);
if (belly < 45 || belly > 58) fail(`belly terminal speed ${kmh(belly)} km/h`);
if (flare > belly - 7) fail(`flaring doesn't slow you (${kmh(flare)} vs belly ${kmh(belly)})`);
if (dive < belly + 22) fail(`diving isn't much faster (${kmh(dive)} vs belly ${kmh(belly)})`);
if (diveTilt < 2.5) fail(`dive pose isn't head-down (${diveTilt.toFixed(2)})`);
if (trackH < 18) fail(`tracking doesn't glide forward (${kmh(trackH)} km/h)`);
if (trackV > dive - 5) fail(`tracking falls as fast as a dive`);

/* ---- 2. auto chute from a full dive ---- */
drop(900); K.nitro = true;
let opened = null, maxV = 0;
for (let i = 0; i < 60 * 60 && pl.air; i++) {
  fly(1 / 60); if (!pl.air) break;
  maxV = Math.max(maxV, -pl.air.vy);
  if (pl.air.chute && opened === null) opened = { h: pl.pos.y - landHeightAt(pl.pos.x, pl.pos.z, pl.pos.y), v: -pl.air.vy };
}
keysOff();
if (!opened) fail("auto parachute never opened from a dive");
else console.log(`auto chute from a ${kmh(maxV)} km/h dive: opened ${opened.h.toFixed(0)} m up, landed with health ${Math.round(C.pl.hp)}`);
if (C.pl.hp < 100) fail(`auto chute landing hurt you (health ${C.pl.hp})`);
for (let i = 0; i < 120; i++) step();

/* ---- 3. landings ---- */
drop(14, { vy: -10, vx: 11, vz: 0, noChute: true });
fly(5);
if (!pl.tumble) fail("landing at speed didn't roll"); else {
  const hp = C.pl.hp; let k = 0;
  while ((pl.tumble || pl.down > 0) && k++ < 60 * 15) { step(); if (!Number.isFinite(pl.pos.x + pl.pos.y + pl.pos.z)) { fail("NaN in the landing roll"); break; } }
  console.log(`running landing: rolled, health ${Math.round(hp)}, up again after ${(k / 60).toFixed(1)} s`);
  if (pl.tumble || pl.down > 0) fail("never got up after the landing roll");
  if (hp >= 100 || hp <= 0) fail(`landing roll hurt is off (${hp})`);
}
drop(14, { vy: -10, noChute: true });
fly(5);
if (pl.tumble) fail("a straight drop rolled");
if (!(pl.down > 0)) fail("a straight drop didn't knock you down");
for (let i = 0; i < 60 * 4; i++) step();

/* ---- 4. head-first: no sinking into the ground ---- */
if (sink > 0) fail(`the body went ${sink.toFixed(2)} m into the ground before landing`);

/* ---- 5. a hop stays a hop ---- */
keysOff(); pl.air = null; pl.down = 0; pl.tumble = null; pl.tilt = 0; pl.pos.y = landHeightAt(pl.pos.x, pl.pos.z, 5);
pl.air = { vx: 0, vz: 0, vy: 5, chute: false, t: 0.4, hbPrev: true, openT: 0, noChute: true, jump: true };
K.nitro = true; let maxTilt = 0;
for (let i = 0; i < 90 && pl.air; i++) { step(); maxTilt = Math.max(maxTilt, Math.abs(pl.tilt)); }
keysOff();
if (maxTilt > 0.05) fail(`a hop tilted the body (${maxTilt.toFixed(2)})`);

console.log(bad ? `${bad} problem(s)` : "dive checks passed");
process.exit(bad ? 1 : 0);
