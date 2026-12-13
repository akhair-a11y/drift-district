// Skydiving in the real game code:
//  1. body position changes how fast you fall: belly ~187 km/h, flare slower, head-down dive much faster,
//     a track (dive + forward) turns the fall into a forward glide;
//  2. the auto parachute still saves you from a full-speed dive;
//  3. landing while moving rolls you along the ground (no NaN, back on your feet), a straight drop knocks you down;
//  4. the body never sinks into the ground before the landing registers (head-first dives included);
//  5. a normal on-foot hop is unchanged (no dive pose);
//  6. the parachute is a full ram-air wing (cells, ribs, lines, slider) over your head, light enough, a different colour
//     scheme each jump, and friends see the same scheme.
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

/* ---- 6. the parachute itself ---- */
{
  const CM = await import("../src/game/chute-model.js");
  const ch = F.myChute, wing = ch.userData.wing, g = wing.geometry, pa = g.attributes.position, ca = g.attributes.color;
  const tris = g.index.count / 3;
  if (tris < 1500) fail(`the canopy is too plain (${tris} triangles)`);
  if (tris > 4000) fail(`the canopy is too heavy (${tris} triangles)`);
  let minY = 1e9, maxX = 0, finite = true;
  for (let i = 0; i < pa.count; i++) {
    const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i);
    if (!isFinite(x + y + z)) finite = false;
    minY = Math.min(minY, y); maxX = Math.max(maxX, Math.abs(x));
  }
  if (!finite) fail("canopy has broken points");
  if (minY < 3.2) fail(`the canopy hangs down to ${minY.toFixed(2)} m, too close to your head`);
  if (maxX < 2.2) fail(`the canopy is only ${(maxX * 2).toFixed(1)} m across`);
  const lines = ch.children.find((o) => o.isLineSegments);
  if (!lines || lines.geometry.attributes.position.count < 120) fail("the parachute is missing its lines");
  // seams: the rib columns are darker than the middle of their cells
  let seamDark = 0, seamN = 0;
  const info = wing.userData.info;
  for (let v = 0; v < info.length / 4; v++) if (info[v * 4 + 3] === 0 && info[v * 4 + 2] < 0.8) { seamN++; seamDark++; }
  if (!seamN) fail("no seams along the ribs");
  // a different colour scheme each jump, and the canopy really changes colour
  const seen = new Set(); let prev = -1, repeat = 0, colChange = 0;
  for (let j = 0; j < 12; j++) {
    drop(400); K.hb = true; step(); K.hb = false; step();
    if (!pl.air || !pl.air.chute) { fail("the parachute didn't open on the key"); break; }
    const sc = pl.air.cs;
    if (sc === prev) repeat++;
    if (ch.userData.scheme !== sc) fail(`the canopy shows scheme ${ch.userData.scheme}, not ${sc}`);
    const c0 = [ca.getX(0), ca.getY(0), ca.getZ(0)].join();
    if (prev >= 0 && CM.CHUTE_SCHEMES[prev][0] !== CM.CHUTE_SCHEMES[sc][0] && c0 !== (ch.userData.lastC0 || "")) colChange++;
    ch.userData.lastC0 = c0;
    seen.add(sc); prev = sc;
  }
  if (repeat) fail(`the same colours came up twice in a row ${repeat} times`);
  if (seen.size < 5) fail(`only ${seen.size} colour schemes in 12 jumps`);
  if (!colChange) fail("the canopy's colours didn't change between jumps");
  // friends: my state carries the scheme, and their canopy uses it
  const O = m["23"], net = m["00"].net;
  let sent = null;
  try {
    const st = (() => { const msgs = []; const ws = net.ws; net.ws = { readyState: 1, send: (x) => msgs.push(JSON.parse(x)) }; try { O.sendState(); } finally { net.ws = ws; } return msgs.find((q) => q.t === "s"); })();
    sent = st;
  } catch (e) { sent = null; }
  if (!sent) fail("couldn't read my online state");
  else if (sent.cs !== pl.air.cs) fail(`the online state doesn't carry the parachute colours (${sent.cs} vs ${pl.air.cs})`);
  const other = CM.makeChute(0); CM.paintChute(other, pl.air.cs);
  if (other.userData.scheme !== pl.air.cs) fail("a friend's parachute doesn't take their colours");
  console.log(`parachute: ${tris} triangles, ${(maxX * 2).toFixed(1)} m span, ${lines ? lines.geometry.attributes.position.count / 2 : 0} line pieces, ${seen.size} schemes in 12 jumps`);
  pl.air = null; keysOff();
}

console.log(bad ? `${bad} problem(s)` : "dive checks passed");
process.exit(bad ? 1 : 0);
