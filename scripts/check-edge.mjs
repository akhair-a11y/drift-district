// The world past the map edge (map-edge.js), in the real game code:
//  1. every side has its scenery: the south beach and amusement pier, the east harbour and lighthouse, the north hills
//     and forest, the west desert, rocky headlands at the corners, the sea;
//  2. none of it reaches into the playable square (only the low edge line stands just inside it, at HALF - 0.6), and
//     it adds no colliders: it is scenery only;
//  3. the edge still stops you, on foot and in a car at speed (the stop itself belongs to the city lane; this only
//     makes sure the scenery never opens a way out);
//  4. the ground past the edge: still a ring round the city with the city's hole, low enough everywhere for
//     check:flicker's rays (under 4.5 m), sea floor under the water on the coast sides, dry land on the others,
//     a dry beach with wet sand and sea beyond it;
//  5. it moves: boats bob, the wheel turns, turbines spin; the lighthouse beam and lights come on at night;
//     the plants and rocks thin out unless the graphics are on Ultra;
//  6. cost: draw calls, triangles and the per-frame step stay small.
// Exit code 1 on any failure.   npm run check:edge
import * as THREE from "three";
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const V = m["04"], P = m["05"], S = m["35"], K = m["06"].keys, L = m["01"];
const E = await import("../src/game/map-edge.js");
const TW = await import("../src/game/03-time-weather.js");
const G21 = await import("../src/game/21-graphics.js");
const { scene } = m["00"];
const { HALF } = L, EDGE = E.EDGE;
let bad = 0;
const fail = (msg) => { bad++; if (bad < 40) console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
let t = 0;
const calm = () => { const W = m["11"].law; W.stars = 0; W.heat = 0; W.reports.length = 0; };
const step = () => { t += 1 / 60; calm(); S.step(1 / 60, t); };
m["07"].traffic.length = 0;
scene.updateMatrixWorld(true);

/* ---- 1. every side has its scenery ---- */
if (!EDGE.built) fail("the map edge was not built");
const named = (n) => EDGE.meshes.find((o) => o.name === n);
const all = (n) => EDGE.meshes.filter((o) => o.name === n);
const full = (n) => all(n).reduce((a, o) => a + o.userData.full, 0), shown = (n) => all(n).reduce((a, o) => a + o.count, 0);
const want = {
  "south beach and piers": ["edge-props-S", "edge-palms", "edge-umbrellas", "edge-wheel", "edge-gondolas"],
  "east harbour": ["edge-props-E", "edge-rocks-harbour", "edge-beam", "edge-freighter"],
  "north hills and forest": ["edge-props-N", "edge-pines", "edge-rocks-hills"],
  "west desert": ["edge-props-W", "edge-cacti", "edge-scrub", "edge-rocks-desert", "edge-turbine-blades", "edge-billboard"],
  "corner headlands": ["edge-props-C"],
  "the sea": ["edge-water", "edge-sailboats", "edge-motorboats", "edge-buoys"],
};
for (const [side, names] of Object.entries(want)) {
  const miss = names.filter((n) => !named(n));
  if (miss.length) fail(`${side}: missing ${miss.join(", ")}`); else ok(`${side}: ${names.length} parts`);
}
// enough of each kind of plant to read as a forest / desert / beach
for (const [n, min] of [["edge-pines", 900], ["edge-cacti", 120], ["edge-palms", 50], ["edge-umbrellas", 40], ["edge-rocks-harbour", 300]]) {
  if (full(n) < min) fail(`${n}: only ${full(n)} (want ${min}+)`);
}
const L1 = EDGE.lighthouse;
if (!L1 || L1.top < 18) fail("no lighthouse on the breakwater"); else ok(`lighthouse at the end of the breakwater, lantern ${L1.top.toFixed(0)} m up`);

/* ---- 2. outside the playable square, no colliders ---- */
{
  const v = new THREE.Vector3(), mm = new THREE.Matrix4(), im = new THREE.Matrix4();
  let inside = 0, where = "";
  for (const o of EDGE.meshes) {
    const Pa = o.geometry.attributes.position, cnt = o.isInstancedMesh ? o.userData.full : 1;
    for (let k = 0; k < cnt; k++) {
      mm.copy(o.matrixWorld); if (o.isInstancedMesh) { o.getMatrixAt(k, im); mm.multiply(im); }
      for (let i = 0; i < Pa.count; i++) { v.fromBufferAttribute(Pa, i).applyMatrix4(mm); if (Math.abs(v.x) < HALF - 1 && Math.abs(v.z) < HALF - 1) { if (!inside) where = `${o.name} at ${v.x.toFixed(1)}, ${v.z.toFixed(1)}`; inside++; } }
    }
  }
  if (inside) fail(`${inside} points of the edge scenery reach into the playable square (first: ${where})`); else ok("nothing past the edge reaches into the playable square");
  // the drawn edge line's inner face is where the vehicle code stops cars (EDGE_IN), so a car never stops short of it
  const { EDGE_IN } = await import("../src/game/34-vehicle-physics.js");
  let face = -Infinity;
  for (const n of ["edge-props-S", "edge-props-N"]) {   // the inner face toward the city: the edge line's innermost vertex on each side
    const o = named(n), Pa = o.geometry.attributes.position, sgn = n.endsWith("S") ? 1 : -1;
    let near = -Infinity; for (let i = 0; i < Pa.count; i++) { v.fromBufferAttribute(Pa, i).applyMatrix4(o.matrixWorld); const din = HALF - sgn * v.z; if (Math.abs(v.x) < HALF - 20 && v.y < 1.2 && v.y > 0.2 && din >= 0 && din < 3) near = Math.max(near, din); }
    face = Math.max(face, Math.abs(near - EDGE_IN));
  }
  if (face > 0.06) fail(`the drawn edge line is ${face.toFixed(2)} m off where cars stop (HALF - ${EDGE_IN})`); else ok(`the drawn edge line stands where cars stop (HALF - ${EDGE_IN})`);
  const out = L.colliders.filter((c) => c.x1 > HALF || c.x0 < -HALF || c.z1 > HALF || c.z0 < -HALF);
  if (out.length) fail(`${out.length} colliders past the edge (the scenery adds none)`); else ok("no colliders past the edge: scenery only");
}

/* ---- 3. the edge still stops you ---- */
{
  const pl = P.player, car = V.car, ses = P.session;
  for (const k of ["f", "b", "l", "r", "hb", "nitro", "atk"]) K[k] = false;
  // on foot, running south onto the beach
  ses.mode = "foot"; pl.air = null; pl.down = 0; pl.vel.set(0, 0, 0); pl.pos.set(-40, 0, HALF - 12); pl.heading = 0;
  K.f = true; K.sprint = true;
  for (let i = 0; i < 60 * 6; i++) { pl.heading = 0; step(); }
  K.f = false; K.sprint = false;
  if (pl.pos.z > HALF - 0.5) fail(`on foot you got out to z ${pl.pos.z.toFixed(1)} (edge ${HALF})`); else ok(`on foot: stopped at ${(HALF - pl.pos.z).toFixed(1)} m inside the edge`);
  // in a car at 35 m/s, east toward the harbour
  ses.mode = "drive"; car.wreck = false; car.pos.set(HALF - 60, 0, 40); car.heading = Math.PI / 2; car.vel.set(35, 0, 0);
  let far = -1e9;
  for (let i = 0; i < 60 * 5; i++) { if (i < 60) { car.vel.x = Math.max(car.vel.x, 35); car.heading = Math.PI / 2; } step(); far = Math.max(far, car.pos.x); }
  if (far > HALF - 0.5) fail(`a car at speed got out to x ${far.toFixed(1)} (edge ${HALF})`); else ok(`in a car at 35 m/s: stopped ${(HALF - far).toFixed(1)} m inside the edge`);
  ses.mode = "foot";
}

/* ---- 4. the ground past the edge ---- */
{
  const g = L.ground, rc = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0);
  g.updateMatrixWorld(true);
  const hit = (x, z) => { rc.set(new THREE.Vector3(x, 20, z), down); const h = rc.intersectObject(g); return h.length ? h[0].point.y : null; };
  let hole = 0, tall = 0;
  for (let k = 0; k < 120; k++) { if (hit((k % 11) * 55 - 300, Math.floor(k / 11) * 55 - 300) !== null) hole++; }
  for (let k = 0; k < 400; k++) {
    const a = (k / 400) * Math.PI * 2, d = 5 + (k * 37) % 500, c = Math.cos(a), sn = Math.sin(a), sc = (HALF + d) / Math.max(Math.abs(c), Math.abs(sn)), x = c * sc, z = sn * sc;
    const y = hit(x, z); if (y === null || y > 4.5 || y < -15) { tall++; if (tall < 6) console.log("   ground", x.toFixed(0), z.toFixed(0), y); }
  }
  if (hole) fail(`the ground lies under the city at ${hole} points`);
  if (tall) fail(`${tall} of 400 points past the edge have no ground under 4.5 m`); else if (!hole) ok("the ground keeps the city's hole and stays under 4.5 m past the edge");
  const h = E.edgeHeight;
  const checks = [
    ["south sea floor 60 m out", h(0, HALF + 60) < E.WL - 1],
    ["east sea floor 60 m out", h(HALF + 60, 0) < E.WL - 1],
    ["north land 30 m out", h(100, -HALF - 30) > E.WL + 2],
    ["west land 30 m out", h(-HALF - 30, -100) > E.WL + 2],
    ["south dry beach 12 m out", h(-50, HALF + 12) > E.WL + 0.1],
    ["south wet sand 40 m out", h(-50, HALF + 40) < E.WL],
    ["the edge itself level with the city", Math.abs(h(0, HALF + 0.5)) < 0.01 && Math.abs(h(-HALF - 0.5, 0)) < 0.01],
  ];
  for (const [what, good] of checks) if (!good) fail(what);
  if (checks.every((c) => c[1])) ok("sea floor on the coast sides, land on the others, a dry beach into the water");
}

/* ---- 5. it moves; night and detail ---- */
{
  const sail = named("edge-sailboats"), mA = new THREE.Matrix4(), mB = new THREE.Matrix4();
  E.stepEdge(100); sail.getMatrixAt(0, mA); const wa = EDGE.wheel.a, ta = EDGE.inst.blade.instanceMatrix.array[0];
  E.stepEdge(101.5); sail.getMatrixAt(0, mB);
  if (mA.equals(mB)) fail("the boats don't bob");
  if (EDGE.wheel.a === wa) fail("the Ferris wheel doesn't turn");
  if (EDGE.inst.blade.instanceMatrix.array[0] === ta) fail("the wind turbines don't turn");
  if (!mA.equals(mB) && EDGE.wheel.a !== wa) ok("boats bob, the wheel and the turbines turn");
  const beam = EDGE.lighthouse.beam, todWas = TW.tod;
  const at = (h) => { TW.set_tod(h); TW.updateEnvironment(1e-4); E.stepEdge(200 + h); return { on: beam.visible, nf: TW.nightF, glow: m["00"] && 0 }; };
  const nightRes = at(1), dayRes = at(13);
  TW.set_tod(todWas); TW.updateEnvironment(1e-4);
  if (!nightRes.on) fail(`the lighthouse beam is off at 1 AM (night factor ${nightRes.nf.toFixed(2)})`);
  if (dayRes.on) fail("the lighthouse beam is on at 1 PM");
  if (nightRes.on && !dayRes.on) ok("the lighthouse beam sweeps at night and is off by day");
  const ultraWas = G21.gfx.ultra;
  G21.gfx.ultra = false; E.stepEdge(300); const lo = shown("edge-pines");
  G21.gfx.ultra = true; E.stepEdge(301); const hi = shown("edge-pines");
  G21.gfx.ultra = ultraWas; E.stepEdge(302);
  if (!(lo < hi && hi === full("edge-pines"))) fail(`detail doesn't follow the graphics setting (pines ${lo} / ${hi})`); else ok(`plants and rocks thin out below Ultra (pines ${lo} of ${hi})`);
}

/* ---- 5b. patches past the fog are hidden, near ones shown ---- */
{
  const cam = m["00"].camera, was = cam.position.clone();
  const vis = (n) => all(n).filter((o) => o.visible).length;
  cam.position.set(-HALF + 5, 2, -HALF + 5); E.stepEdge(500);   // the north-west corner: forest and desert close, the beach far
  const nNear = vis("edge-pines"), sFar = vis("edge-palms");
  cam.position.set(HALF - 5, 2, HALF - 5); E.stepEdge(501);      // the south-east corner, by the beach and harbour
  const nFar = vis("edge-pines"), sNear = vis("edge-palms");
  cam.position.copy(was);
  if (!(nNear > nFar && sNear > sFar && sNear > 0 && nNear > 0)) fail(`patches don't follow the camera (pines ${nNear} near / ${nFar} far, palms ${sNear} near / ${sFar} far)`);
  else ok(`plant and rock patches past the fog are hidden (pine patches: ${nNear} shown in the north-west corner, ${nFar} from the south-east)`);
}

/* ---- 6. cost ---- */
{
  let draws = 0, tris = 0;
  for (const o of EDGE.meshes) { const g = o.geometry, n = (g.index ? g.index.count : g.attributes.position.count) / 3; draws++; tris += n * (o.isInstancedMesh ? o.userData.full : 1); }
  tris += L.ground.geometry.index.count / 3;
  if (draws > 90) fail(`${draws} meshes for the edge (budget 90; each is culled on its own)`);
  if (tris > 560000) fail(`${Math.round(tris / 1000)}k triangles for the edge at full detail (budget 560k)`);
  let sum = 0; for (let k = 0; k < 600; k++) { E.stepEdge(400 + k / 60); sum += EDGE.stepUs; }
  const us = sum / 600;
  if (us > 80) fail(`the edge's per-frame step costs ${us.toFixed(1)} µs`);
  console.log(`  ${draws} meshes, ${Math.round(tris / 1000)}k triangles at full detail (most culled off-screen or fogged), step ${us.toFixed(1)} µs a frame`);
}

console.log(bad ? `\n${bad} problem(s)` : "\nall map edge checks passed");
process.exit(bad ? 1 : 0);
