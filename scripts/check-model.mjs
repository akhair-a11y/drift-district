// Blender car model checks (headless, real game code), for the Ayan GT made in Blender (tools/blender, src/game/car-model.js):
//  1. the packed model in the game (src/game/models/ayan-gt.glb.js) is exactly assets/models/ayan-gt.glb, and it parses
//     with every part the game uses, inside its triangle budget, quickly;
//  2. NEW and CLASSIC (Settings > Graphics > Car model) switch cleanly both ways: one body on show, the right lamps,
//     rims and tyres, and the door decal on the door;
//  3. seats: the driver's and front passenger's seats fit fast enough for the start-up warm-up, and both bodies offer
//     the same passenger seats;
//  4. dents and repairs reach the body on show.
// Exit code 1 on any failure.   npm run check:model
import { bootGame } from "./headless.mjs";
import { readFileSync } from "node:fs";

const m = await bootGame();
const THREE = await import("three");
const V = m["04"], D = m["10"], PA = m["25"];
const CM = await import("../src/game/car-model.js");
const SF = await import("../src/game/seat-fit.js");
const GLB = (await import("../src/game/models/ayan-gt.glb.js")).default;
let bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
const tri = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;

// 1. the model itself
const file = readFileSync(new URL("../assets/models/ayan-gt.glb", import.meta.url));
if (Buffer.from(GLB, "base64").compare(file) !== 0) fail("src/game/models/ayan-gt.glb.js is not assets/models/ayan-gt.glb (run tools/blender/build.sh)");
let t = performance.now();
CM.readGLB(new Uint8Array(file));   // the game reads it once, at start-up (gtModel caches it)
const parseMs = performance.now() - t;
const P = CM.gtModel();
const PARTS = ["Body", "Cabin", "Trim", "Chrome", "Tail", "Dash", "LampL", "LampR", "DoorFL", "DoorRL", "DoorFR", "DoorRR", "Tyre", "Rim", "Plates"];
for (const k of PARTS) if (!P[k] || !P[k].geo || !tri(P[k].geo)) fail(`model part ${k} is missing or empty`);
let tris = 0;
for (const k of PARTS) if (P[k] && P[k].geo) tris += tri(P[k].geo) * (k === "Tyre" || k === "Rim" ? 4 : 1);
for (const k of PARTS) if (P[k] && P[k].geo) for (const x of P[k].geo.attributes.position.array) if (!Number.isFinite(x)) { fail(`model part ${k} has broken vertices`); break; }
if (tris > 13500) fail(`model too heavy: ${tris} triangles (budget 13500)`);
if (parseMs > 400) fail(`model took ${parseMs.toFixed(0)} ms to read (keep it well under the start-up budget)`);
ok(`model: ${(file.length / 1024).toFixed(0)} KB, ${tris} triangles, read in ${parseMs.toFixed(0)} ms`);

// 2. switching
const v = V.buildOwnCar();
if (!v.gt) fail("the Ayan GT wasn't dressed with the Blender model");
const shown = (list) => list.filter((o) => o.visible).length;
const bodyShown = () => v.dents.filter((d) => d.mesh.visible);
const check = (mode) => {
  const G = v.gt, on = mode === "new";
  if (shown(G.neu.meshes) !== (on ? G.neu.meshes.length : 0)) fail(`${mode}: new parts ${on ? "hidden" : "still showing"}`);
  if (shown(G.classic.meshes) !== (on ? 0 : G.classic.meshes.length)) fail(`${mode}: classic parts ${on ? "still showing" : "hidden"}`);
  if (bodyShown().length !== 1) fail(`${mode}: ${bodyShown().length} bodies on show`);
  if (v.lamps !== (on ? G.neu.lamps : G.classic.lamps) || !v.lamps.every((l) => l.visible)) fail(`${mode}: the wrong headlights are lit`);
  for (const l of on ? G.classic.lamps : G.neu.lamps) if (l.visible) fail(`${mode}: the other body's headlights show`);
  v.wheels.forEach((w, i) => {
    const c = G.classic.wheel[i];
    if ((w.h.geometry === P.Rim.geo) !== on || (w.t.geometry === P.Tyre.geo) !== on) fail(`${mode}: wheel ${i} has the wrong rim or tyre`);
    if (!on && (w.g.position.x !== c.x || !w.t.scale.equals(c.ts))) fail(`classic: wheel ${i} isn't back where it was`);
  });
  for (const d of v.doors) if (d.decal && Math.abs(d.decal.position.x - (on ? d.decalX.neu : d.decalX.classic)) > 1e-6) fail(`${mode}: a door decal is off its door`);
};
check("new");
CM.setGTMode(v, "classic"); check("classic");
CM.setGTMode(v, "new"); check("new");
CM.setGTMode(v, "classic"); CM.setGTMode(v, "classic"); check("classic");
CM.setGTMode(v, "new");
ok("NEW and CLASSIC switch cleanly both ways");

// 3. seats (each body has its own fit key, so both are fitted from scratch)
const seats = {};
for (const mode of ["new", "classic"]) {
  const c = V.buildOwnCar(); CM.setGTMode(c, mode);
  SF.clearSeatFitCache();
  t = performance.now();
  const drv = SF.doorSeat(c, 0);
  let front = -1;
  for (let k = 1; k < c.doors.length; k++) if (c.doors[k].side !== c.doors[0].side && (front < 0 || c.doors[k].hingeZ > c.doors[front].hingeZ)) front = k;
  if (front > 0) SF.doorSeat(c, front);
  const ms = performance.now() - t;
  if (!drv.ok) fail(`${mode}: the driver's seat doesn't fit (${drv.why})`);
  if (ms > 1000) fail(`${mode}: fitting the front seats took ${ms.toFixed(0)} ms (the start-up warm-up does this in one frame)`);
  seats[mode] = PA.rideSeats(c);
  for (let k = 0; k < seats[mode]; k++) {   // both sides: the fit is worked out on one side and mirrored
    const q = PA.seatLocal(c, k, new THREE.Vector3()), why = SF.seatPokesOut(c, q.x, q.y, q.z, q.rec);
    if (why) fail(`${mode}: passenger seat ${k} lets the ${why} poke out`);
  }
  for (const d of c.doors) { const f = SF.doorSeat(c, c.doors.indexOf(d)); if (SF.seatPokesOut(c, f.x, f.y, f.z, f.rec)) fail(`${mode}: the seat by a door lets someone poke out`); }
  ok(`${mode}: driver reclined ${drv.rec}, front seats fitted in ${ms.toFixed(0)} ms, ${seats[mode]} passenger seat(s)`);
  V.disposeVehicle(c);
}
if (seats.new < seats.classic) fail(`the new body offers ${seats.new} passenger seat(s), the classic ${seats.classic}`);

// 4. damage reaches the body on show
for (const mode of ["new", "classic"]) {
  CM.setGTMode(v, mode);
  const d = bodyShown()[0], before = d.geo.attributes.position.array.slice();
  D.dentVehicle(v, 0, v.halfL, 30);
  let moved = 0; const a = d.geo.attributes.position.array;
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - before[i]) > 1e-4) moved++;
  if (!moved) fail(`${mode}: a crash doesn't dent the body on show`);
  D.repairVehicle(v);
  let left = 0; for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - d.orig[i]) > 1e-5) left++;
  if (left) fail(`${mode}: repair left ${left} dented points`);
}
if (!bad) ok("dents and repairs reach the body on show");
V.disposeVehicle(v);
console.log(bad ? `model: ${bad} problem(s)` : "model checks passed");
process.exit(bad ? 1 : 0);
