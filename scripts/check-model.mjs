// Blender car model checks (headless, real game code), for every car made in Blender (tools/blender, src/game/car-model.js):
//  1. each packed model in the game (src/game/models/<name>.glb.js) is exactly assets/models/<name>.glb, and it parses
//     with every part the game uses, inside its triangle budget, quickly;
//  2. NEW and CLASSIC (Settings > Graphics > Car model) switch cleanly both ways on every car that wears one: one body
//     on show, the right lamps, rims and tyres, the door decal on the door, roof gear (light bar, taxi sign) on the roof;
//  3. seats: the driver's and front passenger's seats fit fast enough for the start-up warm-up, and both bodies offer
//     the same passenger seats;
//  4. dents and repairs reach the body on show;
//  5. instanced traffic swaps to the model's parts and back.
// Exit code 1 on any failure.   npm run check:model
import { compactFromGLB } from "../tools/blender/compact.mjs";
import { bootGame } from "./headless.mjs";
import { readFileSync } from "node:fs";

const m = await bootGame();
const THREE = await import("three");
const V = m["04"], D = m["10"], PA = m["25"], T = m["07"];
const CM = await import("../src/game/car-model.js");
const SF = await import("../src/game/seat-fit.js");
const { buildPolice } = await import("../src/game/12-police.js");
let bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
const tri = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
let t;

// 1. the models themselves (budget: the whole car, four wheels included)
const FILES = { gt: "ayan-gt", sedan: "sedan", suv: "suv", super: "super", van: "van", truck: "truck", bus: "bus", ems: "ems", fire: "fire", bike: "bike", muscle: "muscle", pickup: "pickup", luxury: "luxury", trail: "trail" };
const BUDGET = { gt: 13500, sedan: 13000, suv: 13000, super: 13000, van: 13000, truck: 12000, bus: 12000, ems: 12000, fire: 12000, bike: 9000, muscle: 9000, pickup: 9000, luxury: 9000, trail: 9000 };
for (const key in CM.MODELS) {
  const name = FILES[key];
  if (!name) { fail(`no file name listed for model ${key}`); continue; }
  const GLB = (await import(`../src/game/models/${name}.glb.js`)).default;
  const file = readFileSync(new URL(`../assets/models/${name}.glb`, import.meta.url));
  const packed = Buffer.from(GLB, "base64");
  if (packed.compare(compactFromGLB(file)) !== 0) fail(`src/game/models/${name}.glb.js is not assets/models/${name}.glb (run tools/blender/build.sh)`);
  t = performance.now();
  const got = CM.readModel(new Uint8Array(packed));   // the game reads each once, at start-up (carModel caches it)
  const parseMs = performance.now() - t;
  {   // the compact copy is the .glb: same points, same triangles, and normals that face the same way
    const ref = CM.readGLB(new Uint8Array(file));
    let worst = 0, dots = 0, nn = 0;
    for (const [node, list] of ref) {
      const mine = got.get(node);
      if (!mine || mine.length !== list.length) { fail(`${name}: part ${node} didn't survive packing`); continue; }
      list.forEach((p, i) => {
        const q = mine[i];
        if (q.pos.length !== p.pos.length || String(q.idx && q.idx.length) !== String(p.idx && p.idx.length) || q.mat !== p.mat) { fail(`${name}: part ${node} changed in packing`); return; }
        for (let k = 0; k < p.pos.length; k++) worst = Math.max(worst, Math.abs(p.pos[k] - q.pos[k]));
        if (p.idx) for (let k = 0; k < p.idx.length; k++) if (p.idx[k] !== q.idx[k]) { fail(`${name}: part ${node} triangles changed in packing`); break; }
        for (let k = 0; k < p.nor.length; k += 3) { dots += p.nor[k] * q.nor[k] + p.nor[k + 1] * q.nor[k + 1] + p.nor[k + 2] * q.nor[k + 2]; nn++; }
      });
    }
    if (worst > 1e-6) fail(`${name}: packing moved points by up to ${(worst * 1000).toFixed(2)} mm`);
    if (dots / nn < 0.97) fail(`${name}: the worked-out normals don't match the model's (mean ${(dots / nn).toFixed(3)})`);
    else ok(`${name}: compact copy ${(packed.length / 1024).toFixed(0)} KB matches the .glb (normals agree ${(dots / nn).toFixed(3)})`);
  }
  const P = CM.carModel(key);
  const PARTS = ["Body", "Cabin", "Trim", "Chrome", "Tail", "Dash", "LampL", "LampR", "Tyre", "Rim", "Plates"];
  if (key !== "bike") PARTS.push("DoorFL", "DoorFR");   // (a bike has no doors)
  if (P.DoorRL || P.DoorRR) PARTS.push("DoorRL", "DoorRR");
  for (const k of PARTS) if (!P[k] || !P[k].geo || !tri(P[k].geo)) fail(`${name}: model part ${k} is missing or empty`);
  let tris = 0;
  for (const k of PARTS) if (P[k] && P[k].geo) tris += tri(P[k].geo) * (k === "Tyre" || k === "Rim" ? (key === "bike" ? 2 : 4) : 1);
  for (const k of PARTS) if (P[k] && P[k].geo) for (const x of P[k].geo.attributes.position.array) if (!Number.isFinite(x)) { fail(`${name}: model part ${k} has broken vertices`); break; }
  if (tris > BUDGET[key]) fail(`${name}: model too heavy: ${tris} triangles (budget ${BUDGET[key]})`);
  if (parseMs > 400) fail(`${name}: model took ${parseMs.toFixed(0)} ms to read (keep it well under the start-up budget)`);
  ok(`${name}: ${(file.length / 1024).toFixed(0)} KB, ${tris} triangles with its wheels, read in ${parseMs.toFixed(0)} ms`);
}

// 1b. the far-away versions (parked cars, 24-parked.js): packed right, light, all four parts there
for (const key in CM.LODS) {
  const name = `${FILES[key]}-lod`;
  const GLB = (await import(`../src/game/models/${name}.glb.js`)).default;
  const file = readFileSync(new URL(`../assets/models/${name}.glb`, import.meta.url));
  if (Buffer.from(GLB, "base64").compare(compactFromGLB(file)) !== 0) fail(`src/game/models/${name}.glb.js is not assets/models/${name}.glb (run tools/blender/build.sh)`);
  const L = CM.lodParts(key);
  let tris = 0;
  for (const k of ["paint", "glass", "trim", "lamps"]) { const n = L[k] ? tri(L[k]) : 0; if (!n) fail(`${name}: no ${k} triangles`); tris += n; }
  if (tris > 1100) fail(`${name}: ${tris} triangles (budget 1100: up to 170 of these are drawn at once)`);
  if (!L.lamps.attributes.color) fail(`${name}: the lamps have no colours (they'd draw black)`);
  ok(`${name}: ${(file.length / 1024).toFixed(0)} KB, ${tris} triangles`);
}

const CARS = [["Ayan GT", () => V.buildOwnCar()], ["Sedan", () => V.buildFromTraffic(T.TTYPES[0], 0x8a8f99)],
  ["Taxi", () => V.buildFromTraffic(T.TTYPES.find((x) => x.taxi), 0xf2c12e)], ["Police Cruiser", () => buildPolice()],
  ...[["suv", "SUV"], ["super", "Supercar"], ["van", "Van"], ["truck", "Box Truck"], ["bus", "City Bus"], ["bike", "Motorcycle"], ["muscle", "Muscle Car"], ["pickup", "Pickup"], ["luxury", "Luxury Sedan"], ["trail", "Off-road SUV"]].map(([n, label]) => [label, () => V.buildFromTraffic(T.TTYPES.find((x) => x.name === n), 0x5a7a6e)]),
  ["Ambulance", () => V.buildEmergency("ems")], ["Fire Truck", () => V.buildEmergency("fire")]];
for (const [label, make] of CARS) {
  // 2. switching
  const v = make();
  if (!v.cm) { fail(`${label} wasn't dressed with its Blender model`); continue; }
  const P = CM.carModel(v.cm.key);
  const shown = (list) => list.filter((o) => o.visible).length;
  const bodyShown = () => v.dents.filter((d) => d.mesh.visible);
  const check = (mode) => {
    const G = v.cm, on = mode === "new";
    if (shown(G.neu.meshes) !== (on ? G.neu.meshes.length : 0)) fail(`${label} ${mode}: new parts ${on ? "hidden" : "still showing"}`);
    if (shown(G.classic.meshes) !== (on ? 0 : G.classic.meshes.length)) fail(`${label} ${mode}: classic parts ${on ? "still showing" : "hidden"}`);
    if (bodyShown().length !== (on ? 1 : v.dents.length - 1)) fail(`${label} ${mode}: ${bodyShown().length} bodies on show`);   // (the classic big ones are several dentable boxes)
    if (v.lamps !== (on ? G.neu.lamps : G.classic.lamps) || !v.lamps.every((l) => l.visible)) fail(`${label} ${mode}: the wrong headlights are lit`);
    for (const l of on ? G.classic.lamps : G.neu.lamps) if (l.visible) fail(`${label} ${mode}: the other body's headlights show`);
    v.wheels.forEach((w, i) => {
      const c = G.classic.wheel[i];
      if ((w.h.geometry === P.Rim.geo) !== on || (w.t.geometry === P.Tyre.geo) !== on) fail(`${label} ${mode}: wheel ${i} has the wrong rim or tyre`);
      if (!on && (w.g.position.x !== c.x || !w.t.scale.equals(c.ts))) fail(`${label} classic: wheel ${i} isn't back where it was`);
      // drawn: the rim, the tyre and everything they hang from (a bike's wheels hang off its body)
      for (const k of ["h", "t"]) for (let o = w[k]; o && o !== v.group.parent; o = o.parent) if (!o.visible) { fail(`${label} ${mode}: wheel ${i} isn't drawn (${k === "h" ? "rim" : "tyre"})`); break; }
    });
    {   // on its wheels: the tyres touch the ground (within 3 cm) and no part on show hangs below them
      v.group.updateMatrixWorld(true);
      const inv = new THREE.Matrix4().copy(v.group.matrixWorld).invert(), box = new THREE.Box3(), low = { tyre: Infinity, part: Infinity, name: "" };
      v.group.traverse((o) => {
        if (!o.isMesh) return;
        for (let p = o; p && p !== v.group.parent; p = p.parent) if (!p.visible) return;
        o.geometry.computeBoundingBox();
        box.copy(o.geometry.boundingBox).applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
        const tyre = v.wheels.some((w) => w.t === o);
        if (tyre) low.tyre = Math.min(low.tyre, box.min.y);
        else if (box.min.y < low.part) { low.part = box.min.y; low.name = o.name || (o.material && o.material.name) || o.type; }
      });
      if (!(low.tyre < Infinity)) fail(`${label} ${mode}: no tyre on show`);
      else if (low.part < low.tyre - 0.03) fail(`${label} ${mode}: a part (${low.name}) hangs ${((low.tyre - low.part) * 100).toFixed(0)} cm below the tyres`);
    }
    for (const d of v.doors) if (d.decal && Math.abs(d.decal.position.x - (on ? d.decalX.neu : d.decalX.classic)) > 1e-6) fail(`${label} ${mode}: a door decal is off its door`);
    for (const L of G.lift) {   // roof gear sits on the roof on show (within 4 cm), not sunk into it or floating
      const roof = on ? CM.topAt(G.neu.meshes.filter((x) => !x.userData.doorSkin), 0, L.m.position.z) : CM.topAt(G.classic.meshes, 0, L.m.position.z);
      L.m.geometry.computeBoundingBox();
      const base = L.m.position.y + L.m.geometry.boundingBox.min.y;
      if (base > roof + 0.12 || base < roof - 0.06) fail(`${label} ${mode}: roof gear sits at ${base.toFixed(2)} m, the roof is at ${roof.toFixed(2)} m`);
    }
  };
  check("new");
  CM.setCarMode(v, "classic"); check("classic");
  CM.setCarMode(v, "new"); check("new");
  CM.setCarMode(v, "classic"); CM.setCarMode(v, "classic"); check("classic");
  CM.setCarMode(v, "new");
  if (label === "Police Cruiser") for (const d of v.doors) if (!d.skin || d.skin.material[0] !== d.pivot.children[0].material) fail("Police Cruiser: the new doors aren't the white police doors");
  ok(`${label}: NEW and CLASSIC switch cleanly both ways`);

  // 3. seats (each body has its own fit key, so both are fitted from scratch)
  const seats = {};
  for (const mode of ["new", "classic"]) {
    const c = make(); CM.setCarMode(c, mode);
    let front = -1, drv = null, ms = Infinity;
    for (let k = 1; k < c.doors.length; k++) if (c.doors[k].side !== c.doors[0].side && (front < 0 || c.doors[k].hingeZ > c.doors[front].hingeZ)) front = k;
    // best of two from scratch: a garbage-collection pause can double one run on a busy machine
    for (let run = 0; run < 2 && ms > 400; run++) {
      SF.clearSeatFitCache();
      t = performance.now();
      drv = SF.doorSeat(c, 0);
      if (front > 0) SF.doorSeat(c, front);
      ms = Math.min(ms, performance.now() - t);
    }
    if (!drv.ok) fail(`${label} ${mode}: the driver's seat doesn't fit (${drv.why})`);
    if (ms > 1000) fail(`${label} ${mode}: fitting the front seats took ${ms.toFixed(0)} ms (the start-up warm-up does this in one frame)`);
    seats[mode] = PA.rideSeats(c);
    for (let k = 0; k < (c.isBike ? 0 : seats[mode]); k++) {   // (a bike is ridden astride, open by design) both sides: the fit is worked out on one side and mirrored
      const q = PA.seatLocal(c, k, new THREE.Vector3()), why = SF.seatPokesOut(c, q.x, q.y, q.z, q.rec);
      if (why) fail(`${label} ${mode}: passenger seat ${k} lets the ${why} poke out`);
    }
    if (!c.isBike) for (const d of c.doors) { const f = SF.doorSeat(c, c.doors.indexOf(d)); if (SF.seatPokesOut(c, f.x, f.y, f.z, f.rec)) fail(`${label} ${mode}: the seat by a door lets someone poke out`); }
    ok(`${label} ${mode}: driver reclined ${drv.rec}, front seats fitted in ${ms.toFixed(0)} ms, ${seats[mode]} passenger seat(s)`);
    V.disposeVehicle(c);
  }
  if (seats.new < seats.classic) fail(`${label}: the new body offers ${seats.new} passenger seat(s), the classic ${seats.classic}`);

  // 4. damage reaches the body on show
  let fine = true;
  for (const mode of ["new", "classic"]) {
    CM.setCarMode(v, mode);
    const d = bodyShown()[0], before = d.geo.attributes.position.array.slice();
    D.dentVehicle(v, 0, v.halfL, 30);
    let moved = 0; const a = d.geo.attributes.position.array;
    for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - before[i]) > 1e-4) moved++;
    if (!moved) { fine = false; fail(`${label} ${mode}: a crash doesn't dent the body on show`); }
    D.repairVehicle(v);
    let left = 0; for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - d.orig[i]) > 1e-5) left++;
    if (left) { fine = false; fail(`${label} ${mode}: repair left ${left} dented points`); }
  }
  if (fine) ok(`${label}: dents and repairs reach the body on show`);
  V.disposeVehicle(v);
}

// 5. instanced traffic: the shapes with a model swap their parts in and back out
for (const mode of ["classic", "new", "classic", "new"]) {
  T.syncTrafficModels(mode);
  for (const key in T.TSHAPE) {
    const S = T.TSHAPE[key];
    if (!S.neu) continue;
    for (const part in S.classic) {
      const want = mode === "new" ? S.neu[part] : S.classic[part];
      if (S[part] && S[part].geometry !== want) fail(`traffic ${key} ${mode}: the ${part} isn't the ${mode} one`);
    }
  }
  for (const key of ["truck", "bus"]) {   // the big ones' instanced parts (HEAVY)
    const H = T.HEAVY[key];
    if (!H || !H.neu) { fail(`traffic ${key}: no Blender parts to swap in`); continue; }
    for (const part in H.classic) {
      const want = (mode === "new" ? H.neu[part] : H.classic[part]) || T.EMPTY_GEO;
      if (H[part] && H[part].geometry !== want) fail(`traffic ${key} ${mode}: the ${part} isn't the ${mode} one`);
    }
  }
}
for (let f = 0; f < 5; f++) T.renderTraffic(1 / 60);
for (const key in T.TSHAPE) if (T.TSHAPE[key].neu && T.TSHAPE[key].tail.count !== T.TSHAPE[key].body.count) fail(`traffic ${key}: ${T.TSHAPE[key].tail.count} tail lamps drawn for ${T.TSHAPE[key].body.count} cars`);
if (!bad) ok("traffic swaps to the Blender bodies and back");
console.log(bad ? `model: ${bad} problem(s)` : "model checks passed");
process.exit(bad ? 1 : 0);
