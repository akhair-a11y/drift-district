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
// the redeveloped map (stage 27): an island in the sea, so the edge is the coast: its own check below, then out
if ((await import("../src/game/map-mode.js")).NEWMAP) { await newMapEdge(m); }
async function newMapEdge(m) {
  const V = m["04"], P = m["05"], S = m["35"], K = m["06"].keys;
  const WPL = await import("../src/game/world-plan.js"), WLY = await import("../src/game/world-layout.js");
  const { nearColliders } = await import("../src/game/01-city-layout.js");
  const { landHeightAt } = await import("../src/game/02-city-build.js");
  let bad = 0, t = 0;
  const fail = (msg) => { bad++; console.log("FAIL " + msg); }, ok = (msg) => console.log("ok   " + msg);
  const step = () => { t += 1 / 60; S.step(1 / 60, t); const W = m["11"].law; W.stars = 0; W.heat = 0; m["18"].pl.hp = 100; };
  for (let i = 0; i < 30; i++) step();
  m["07"].traffic.length = 0; m["08"].peds.length = 0;
  const B = WPL.BOUNDS, LAND = WPL.LAND, inLand = (x, z) => WLY.inPoly(x, z, LAND);
  const clear = (x, z) => !nearColliders(x, z, 3).some((c) => (c.h ?? 60) > landHeightAt(x, z, 50) + 0.3 && x > c.x0 - 2 && x < c.x1 + 2 && z > c.z0 - 2 && z < c.z1 + 2);
  // 1. the sea is drawn
  let sea = null; m["00"].scene.traverse((o) => { if (o.userData && o.userData.groundLayer === "sea") sea = o; });
  if (!sea) fail("no sea"); else ok("the sea is drawn round the island");
  // 2. from every side, run and drive at the coast: you stop on the land (or at most 1.5 m into the shallows)
  const cx = (B.x0 + B.x1) / 2, cz = (B.z0 + B.z1) / 2;
  let runs = 0, worst = -1e9;
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2, dx = Math.sin(a), dz = Math.cos(a);
    let r = 20; while (r < 900 && inLand(cx + dx * r, cz + dz * r)) r += 1;   // the coast along this ray
    let s0 = null;
    for (let back = 24; back < 140 && !s0; back += 4) {   // a clear 24 m run-up ending at the coast
      let okRun = true;
      for (let d = back; d >= 2 && okRun; d -= 2) { const x = cx + dx * (r - d), z = cz + dz * (r - d); okRun = inLand(x, z) && clear(x, z); }
      if (okRun) s0 = back;
    }
    if (!s0) continue;
    for (const mode of ["foot", "drive"]) {
      const x0 = cx + dx * (r - s0), z0 = cz + dz * (r - s0), y0 = landHeightAt(x0, z0, 50);
      for (const q of ["f", "b", "l", "r", "hb", "nitro", "atk", "sprint"]) K[q] = false;
      const pl = P.player, car = V.ownCar;
      if (mode === "foot") { P.session.mode = "foot"; pl.air = null; pl.down = 0; pl.tumble = null; pl.vel.set(0, 0, 0); pl.pos.set(x0, y0, z0); pl.heading = a; K.f = true; K.sprint = true; }
      else { V.set_car(car); P.session.mode = "drive"; car.wreck = false; car.health = 100; car.airborne = false; car.vy = 0; car.pos.set(x0, y0, z0); car.lastGH = y0; car.heading = a; car.vel.set(dx * 30, 0, dz * 30); car.steer = 0; }
      let out = -1e9;
      for (let i = 0; i < 60 * 6; i++) {
        if (mode === "drive" && i < 40) { car.vel.x = dx * 30; car.vel.z = dz * 30; car.heading = a; } else if (mode === "foot") pl.heading = a;
        step();
        const o = mode === "foot" ? pl.pos : car.pos;
        const past = (o.x - cx) * dx + (o.z - cz) * dz - r;   // how far past the coast along the ray
        if (!inLand(o.x, o.z)) out = Math.max(out, WLY.polyEdgeDist(o.x, o.z, LAND));
        if (o.x < B.x0 - 1 || o.x > B.x1 + 1 || o.z < B.z0 - 1 || o.z > B.z1 + 1) out = Math.max(out, 99);
        worst = Math.max(worst, past);
      }
      K.f = K.sprint = false;
      runs++;
      if (out > 1.5) fail(`${mode === "foot" ? "running" : "driving at 30 m/s"} ${(a * 180 / Math.PI).toFixed(0)}° from the middle got ${out.toFixed(1)} m out past the coast`);
    }
  }
  // 2b. stopped right beside the shore (touching the barrier or a little off it, nose a touch toward the sea or along
  // it), full throttle pulls the car away along the shore (the Dec 14 "still gets stuck edge of map" report)
  let tries = 0, slow = Infinity;
  const sd = (x, z) => (inLand(x, z) ? 1 : -1) * WLY.polyEdgeDist(x, z, LAND);   // + on the land
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2, dx = Math.sin(a), dz = Math.cos(a);
    let r = 20; while (r < 900 && inLand(cx + dx * r, cz + dz * r)) r += 1;
    const qx = cx + dx * (r - 1), qz = cz + dz * (r - 1);
    if (qx < B.x0 + 25 || qx > B.x1 - 25 || qz < B.z0 + 25 || qz > B.z1 - 25) continue;   // the north and west hills: no shore
    const gx = (sd(qx + 0.5, qz) - sd(qx - 0.5, qz)), gz = (sd(qx, qz + 0.5) - sd(qx, qz - 0.5)), gl = Math.hypot(gx, gz) || 1;
    const nx = gx / gl, nz = gz / gl;   // inland
    const car = V.ownCar;
    for (const gap of [0, 1.2]) for (const toe of [0, 0.15]) for (const side of [1, -1]) {
      const off = car.halfW + gap + 0.2 - sd(qx, qz);   // car's side that far from the shore line
      const x = qx + nx * off, z = qz + nz * off;
      if (!clear(x, z)) continue;
      // a cliff (a hill running into the sea, like Lantern Point) is a slope to climb, not the shore: skipped
      const hs = [[0, 0], [nx * 6, nz * 6], [-nz * 6, nx * 6], [nz * 6, -nx * 6]].map(([u, w]) => landHeightAt(x + u, z + w, 50));   // here, inland, either way along
      if (Math.max(...hs) - Math.min(...hs) > 2) continue;
      const along = Math.atan2(-nz * side, nx * side) , h = along + (side > 0 ? toe : -toe) * 1;   // along the shore, nose toward the sea by toe
      for (const q of ["f", "b", "l", "r", "hb", "nitro", "atk"]) K[q] = false;
      V.set_car(car); P.session.mode = "drive"; car.wreck = false; car.health = 100; car.airborne = false; car.vy = 0;
      const y = landHeightAt(x, z, 50); car.pos.set(x, y, z); car.lastGH = y; car.heading = h; car.vel.set(0, 0, 0); car.steer = 0;
      for (let i = 0; i < 10; i++) step();
      K.f = true; for (let i = 0; i < 180; i++) step(); K.f = false;
      const v = Math.hypot(car.vel.x, car.vel.z);
      tries++; slow = Math.min(slow, v);
      if (v < 5) fail(`stopped beside the shore at (${qx.toFixed(0)}, ${qz.toFixed(0)}) (gap ${gap} m, nose ${toe} rad toward the sea): only ${v.toFixed(1)} m/s after 3 s full throttle`);
    }
  }
  if (tries < 16) fail(`only ${tries} standing starts by the shore (want 16+)`); else ok(`${tries} standing starts beside the shore: slowest ${slow.toFixed(1)} m/s after 3 s full throttle`);
  if (runs < 16) fail(`only ${runs} coast runs found a clear run-up (want 16+)`);
  if (!bad) ok(`${runs} runs and drives at the coast from every side: everyone stops on the shore`);
  // 3. past the coast the sea floor stays under the water, and nothing solid stands in the sea
  let dry = 0, solid = 0;
  for (let k = 0; k < 400; k++) {
    const x = B.x0 + (k % 20) * ((B.x1 - B.x0) / 19), z = B.z0 + Math.floor(k / 20) * ((B.z1 - B.z0) / 19);
    if (inLand(x, z) || WLY.polyEdgeDist(x, z, LAND) < 30) continue;
    if (x < B.x0 || z < B.z0 || x > B.x1 || z > B.z1) continue;   // the ground grid ends at the bounds (open sea past them south and east)
    if (landHeightAt(x, z, 50) > WPL.SEA_Y - 0.5) { dry++; if (dry < 4) console.log("   dry", x.toFixed(0), z.toFixed(0), landHeightAt(x, z, 50).toFixed(2)); }
  }
  if (dry) fail(`${dry} points 30 m or more out at sea have ground above the water`); else ok("the sea floor stays under the water off the coast");
  console.log(bad ? `${bad} edge check(s) failed` : "new map edge: all good");
  process.exit(bad ? 1 : 0);
}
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
