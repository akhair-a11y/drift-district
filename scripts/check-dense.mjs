// check:dense (stage 29, city density; 29.1 Downtown and the commercial streets, 29.2 the residential districts and
// the luxury hills). The gate for what dense-*.js build:
//  1. density: how many buildings 29.1 put up, of what kinds and heights, the business names on them, the pocket
//     plazas in Downtown's triangles, and how much of the developable street frontage is now built on
//  2. keep-clear: no new building stands on a road, its sidewalk or a junction, on a site (shops, garages, police,
//     minigames, heliports), a stage 27 lot or its front yard (its door), a parking spot or an activity place
//  3. colliders: every new solid thing is drawn (a ray down onto it meets a surface), stays off roads and sidewalks,
//     and does not overlap anything solid that was there before (nothing hidden inside an older wall)
//  4. alleys: every gap between new buildings wide enough to walk into leads somewhere (on foot; and by car where a
//     car fits): no closed slots to get stuck in
//  5. deterministic: a second boot lays out the same buildings and colliders (every player sees the same city)
//  6. cost: draw calls and triangles seen from street level in Downtown, Midtown and Northgate, and colliders, against
//     a boot without stage 29 (DD_DENSE=0)
// node scripts/check-dense.mjs            the gate (boots three times: this one, a repeat and one without 29.x)
// node scripts/check-dense.mjs --dump     (internal) one boot's lots, collider hash and costs as JSON
import * as THREE from "three";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { cpuMs } from "./cpu-time.mjs";

const DUMP = process.argv.includes("--dump");
// the 29.1 / 29.2 build times count the game thread's CPU time (cpu-time.mjs, src/game/work-clock.js), not the wall
// clock: beside other checks the wall clock read 800 to 3000 ms for builds of a few hundred
globalThis.__ddWorkClock = cpuMs;
const warn = console.warn; console.warn = (...a) => { if (!/power of two/.test(String(a[0]))) warn(...a); };   // (the headless renderer's texture notes)
const { districtLots, AREAS_293 } = await import("../src/game/dense-districts.js");
const VIEWS = {
  neonWay: [123, 1.7, 219, 112, 3, 248, true], dockRoad: [319, 1.7, -288, 310, 3, -324, true],   // street level (1.7 m and 1.2 m) and one from above, looking along the developed streets
  parkAve: [-36, 1.7, -61, 40, 6, -79], oldMill: [-30, 1.7, -159, 40, 6, -126], northgate: [120, 1.2, -224, 178, 6, -170],
  meridianN: [4, 1.2, -212, 40, 6, -170], garden: [-48, 1.7, 37, 40, 6, 16], harbor: [92, 1.7, -36, 178, 10, -124], above: [-90, 150, 130, 120, 0, -80],
  // 29.2 (y over the ground there)
  willow: [-59, 1.7, 238, -120, 4, 226, true], pineHollow: [-153, 1.7, 214, -230, 4, 228, true], orchard: [-80, 1.7, 82, -116, 4, 126, true],
  vistaDr: [-22, 1.7, -326, 60, 4, -306, true], eastridge: [238, 1.7, -165, 334, 6, -127, true], sunsetAbove: [-140, 140, 360, -140, 0, 130],
};
const tris = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;

const t0 = performance.now();
const { bootGame } = await import("./headless.mjs");
const m = await bootGame();
const bootMs = performance.now() - t0;
const L = await import("../src/game/01-city-layout.js");
const Z = await import("../src/game/00-scene.js");
const K = await import("../src/game/city-kit.js");
const DD = await import("../src/game/dense-downtown.js");
const { DENSE } = DD;
const DR = await import("../src/game/dense-residential.js");
const { RES, AREAS_292, ARENA_KEEP } = DR;
const DP = await import("../src/game/dense-plan.js");
const { WORLD } = await import("../src/game/world-net.js");

function viewCost(px, py, pz, lx, ly, lz, far = 540) {
  const cam = Z.camera, scene = Z.scene;
  cam.position.set(px, py, pz); cam.lookAt(lx, ly, lz); cam.aspect = 16 / 9; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  scene.updateMatrixWorld(true);
  K.updateCity(cam, 540);
  const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  let calls = 0, tri = 0;
  const sph = new THREE.Sphere();
  scene.traverseVisible((o) => {
    if (!o.isMesh && !o.isPoints && !o.isLine) return;
    const g = o.geometry; if (!g || !g.attributes.position) return;
    if (o.frustumCulled) {
      if (!g.boundingSphere) g.computeBoundingSphere();
      sph.copy(g.boundingSphere).applyMatrix4(o.matrixWorld);
      if (!fr.intersectsSphere(sph) || sph.center.distanceTo(cam.position) - sph.radius > far) return;
    }
    const n = o.isInstancedMesh ? o.count : 1; if (!n) return;
    calls += Array.isArray(o.material) ? o.material.length : 1; tri += tris(g) * n;
  });
  return { calls, tri: Math.round(tri) };
}
function snapshot() {
  const r2 = (v) => Math.round(v * 100) / 100;
  const lots = DENSE.lots.map((q) => [q.type, r2(q.x), r2(q.z), r2(q.w), r2(q.d), +q.ang.toFixed(4), r2(q.h), q.name]);
  let hash = 0;
  for (const c of L.colliders) if (c.dense) for (const v of [c.x0, c.x1, c.z0, c.z1, c.h, c.y0 || 0]) hash = (hash * 31 + Math.round(v * 100)) | 0;
  const cost = {};
  for (const [k, v] of Object.entries(VIEWS)) {
    const [px, py, pz, lx, ly, lz, rel] = v, g0 = rel ? Math.max(0, DP.groundAt(WORLD, px, pz)) : 0, g1 = rel ? Math.max(0, DP.groundAt(WORLD, lx, lz)) : 0;
    cost[k] = viewCost(px, py + g0, pz, lx, ly + g1, lz);
  }
  const res = RES.lots.map((q) => [q.type, r2(q.x), r2(q.z), r2(q.w), r2(q.d), +q.ang.toFixed(4), r2(q.h)]).concat(RES.wraps.map((q) => ["plot", r2(q.x), r2(q.z), r2(q.w), r2(q.d), +q.ang.toFixed(4)]));
  return { lots, res, districts: districtLots.map(q => [q.type, q.x, q.z, q.name]), d292: L.colliders.filter((c) => c.d292).length, resMs: RES.stats?.ms ?? 0, pockets: DENSE.pockets.length, hash, colliders: L.colliders.length, dense: L.colliders.filter((c) => c.dense).length, cityTris: K.cityStats.tris, cityMeshes: K.cityMeshes.length, bootMs: Math.round(bootMs), buildMs: DENSE.stats?.ms ?? 0, cost };
}
if (DUMP) { console.log("DUMP " + JSON.stringify(snapshot())); process.exit(0); }

let bad = 0;
const fail = (s) => { bad++; if (bad <= (+process.env.DENSE_FAILS || 40)) console.log("FAIL " + s); };
const RN = await import("../src/game/road-net.js");
const { PARK_SPOTS } = await import("../src/game/parking-spots.js");
const AP = await import("../src/game/activity-places.js");
const { NET, nearestRoad } = RN;
const { streets } = await import("../src/game/dense-street.js");
if (streets.gardens.length !== WORLD.plan.ROUNDABOUTS.length) fail("roundabout missing its planting");
for (const g of streets.gardens) if (g.radius + g.width >= g.r) fail("flower bed encroaches on the lane");
if (!streets.crossings.length) fail("no crossings on level streets");
for (const c of streets.crossings) {
  const road = nearestRoad(c.x,c.z,5);
  if (!road || road.e !== c.e || road.d > 0.1) fail("crossing outside its approach");
}
console.log("29.5:", streets.gardens.length, "gardens,", streets.crossings.length, "crossings");
const here = snapshot();
if (!DENSE.on) { console.log("FAIL stage 29 is switched off (DD_DENSE=0)"); process.exit(1); }

// ---- 1. density ----
const lots = DENSE.lots, by = {};
for (const q of lots) by[q.type] = (by[q.type] || 0) + 1;
const names = new Set(lots.map((q) => q.name).filter(Boolean));
const flat = WORLD.blocks.filter((B) => B.kind === "flatiron").length;
const core = lots.filter((q) => q.prof === "core"), comm = lots.filter((q) => q.prof === "commercial");
console.log(`density: ${lots.length} buildings (${core.length} on Downtown's outer streets, ${comm.length} on the commercial streets): ${Object.entries(by).map(([k, v]) => k + " " + v).join(", ")}`);
console.log(`  ${names.size} business names: ${[...names].sort().join(", ")}`);
console.log(`  ${DENSE.pockets.length} pocket plazas in Downtown's ${flat} triangles (${DENSE.pockets.filter((p) => p.kiosk).length} with a kiosk); heights ${Math.min(...lots.map((q) => q.h)).toFixed(0)} to ${Math.max(...lots.map((q) => q.h)).toFixed(0)} m`);
if (lots.length < 15) fail(`only ${lots.length} new buildings (at least 15)`);
if (names.size < 8) fail(`only ${names.size} business names (at least 8)`);
if (DENSE.pockets.length !== flat) fail(`${DENSE.pockets.length} pocket plazas for ${flat} triangles`);
if (!by.garage) fail("no multi-storey car park");
if (!by.plaza) fail("no pedestrian plaza");
if (!core.length || !comm.length) fail("no buildings on Downtown's outer streets or none on the commercial streets");
for (const q of lots) if (!(q.h > 3 || q.type === "plaza") || q.h > 125) fail(`${q.type} at ${q.x.toFixed(0)},${q.z.toFixed(0)}: height ${q.h}`);
// how much of the frontage band (1 to 9 m past the sidewalk) in the developed area is built on: before and now
{
  const M = DENSE.map;
  let band = 0, open = 0, mine = 0;
  for (let j = 0; j < M.nz; j += 2) for (let i = 0; i < M.nx; i += 2) {
    const x = M.x0 + (i + 0.5) * M.cell, z = M.z0 + (j + 0.5) * M.cell, q = nearestRoad(x, z, 30);
    if (!q) continue;
    const e = NET.edges[q.e]; if (e.cls === "hw") continue;
    const dd = q.d - e.w / 2 - (e.walk || 0); if (dd < 1 || dd > 9) continue;
    const v = M.a[j * M.nx + i];
    if (v === DP.KEEP.WATER) continue;
    band++; if (v === DP.KEEP.FREE) open++; if (v === DP.KEEP.NEW) mine++;
  }
  console.log(`  frontage band: ${band} m2 sampled, ${mine} now built by 29.1, ${open} still open (${((100 * open) / band).toFixed(0)}%; the rest roads' corners, sites and stage 27 lots)`);
  if (mine < 400) fail(`29.1 built on only ${mine} m2 of the frontage band`);
}

// ---- 2. keep-clear: every new footprint ----
const inRect = (R, x, z, m = 0) => { const c = Math.cos(R.ang), s = Math.sin(R.ang), dx = x - R.x, dz = z - R.z; return Math.abs(dx * c + dz * s) <= R.w / 2 + m && Math.abs(-dx * s + dz * c) <= R.d / 2 + m; };
const samples = (R) => {
  const out = [], c = Math.cos(R.ang), s = Math.sin(R.ang), nu = Math.ceil(R.w), nv = Math.ceil(R.d);
  for (let a = 0; a <= nu; a++) for (let b = 0; b <= nv; b++) { const u = -R.w / 2 + (a / nu) * R.w, v = -R.d / 2 + (b / nv) * R.d; out.push([R.x + u * c - v * s, R.z + u * s + v * c]); }
  return out;
};
const GPS = await import("../src/game/gps.js");
GPS.gpsPlaces();   // registers every minigame (and so its place) first, as check:map does
const places = AP.allPlaces().filter(Boolean);
const gpsSpots = GPS.gpsPlaces().map((p) => ({ name: p.name, xz: p.id === "mycar" ? null : p.at() })).filter((p) => p.xz);
const lotOwnSpots = new Set();
for (const q of lots) for (const s of PARK_SPOTS) if (inRect(q, s.x, s.z, 0.5)) lotOwnSpots.add(s);
let clearBad = 0;
for (const type of ["shop", "freight", "warehouse"]) {
  const count = districtLots.filter(q => q.type === type).length;
  console.log("29.3 " + type + " " + count);
  if (!count) fail("29.3 missing " + type);
}
for (const q of districtLots) {
  if (q.type === "shop" && K.SIGN_ID[q.name] == null) fail("unregistered sign " + q.name);
  // A person must be able to cross the container yard end to end.
  if (q.type === "freight") for (let z=-q.d/2; z<=q.d/2; z+=0.5) {
    const x = q.x + z*q.face[0], w = q.z + z*q.face[1];
    if (L.colliders.some(c => !c.off && c.h > 0.3 && x>c.x0-.4 && x<c.x1+.4 && w>c.z0-.4 && w<c.z1+.4)) {
      fail("closed freight aisle at " + q.x + "," + q.z); break;
    }
  }
}
for (const q of [...lots, ...districtLots]) {
  const tag = `${q.type} "${q.name}" at ${q.x.toFixed(1)},${q.z.toFixed(1)}`;
  const why = new Set();
  for (const [x, z] of samples(q)) {
    const r = nearestRoad(x, z, 40);
    if (r) { const e = NET.edges[r.e]; if (r.d < e.w / 2 + (e.walk || 0) + 0.3) why.add(`on ${e.name || "a road"}${r.d < e.w / 2 ? "" : "'s sidewalk"}`); }
    for (const S of WORLD.sites) if (Math.abs(x - S.x) < S.w / 2 && Math.abs(z - S.z) < S.d / 2) why.add(`on site ${S.id}`);
    for (const B of WORLD.blocks) { const xs = B.poly.map((p) => p[0]), zs = B.poly.map((p) => p[1]); if (x > Math.min(...xs) && x < Math.max(...xs) && z > Math.min(...zs) && z < Math.max(...zs)) why.add("in a Downtown block"); }
    for (const p of WORLD.parcels) {
      if (inRect(p, x, z, 0.3)) why.add("on a stage 27 lot");
      if (p.face && inRect({ x: p.x + p.face[0] * (p.d / 2 + 2.5), z: p.z + p.face[1] * (p.d / 2 + 2.5), w: p.w, d: 5, ang: p.ang }, x, z)) why.add("in front of a stage 27 lot's door");
    }
    for (const s of PARK_SPOTS) if (!lotOwnSpots.has(s) && Math.hypot(x - s.x, z - s.z) < 2.6) why.add(`on a ${s.kind} parking spot`);
    for (const p of places) if (Math.hypot(x - p.x, z - p.z) < p.r + 1) why.add(`in activity place ${p.id}`);
    for (const p of gpsSpots) if (Math.hypot(x - p.xz[0], z - p.xz[1]) < 3) why.add(`on the GPS spot ${p.name}`);
  }
  for (const n of NET.nodes) if ((n.arms.length > 2 || n.ring) && inRect(q, n.x, n.z, 8)) why.add("at a junction");
  if (why.size) { clearBad++; fail(`${tag}: ${[...why].join(", ")}`); }
}
for (const p of DENSE.pockets) for (const [x, z] of [[p.x, p.z]]) {
  const r = nearestRoad(x, z, 40);
  if (r && r.d < NET.edges[r.e].w / 2 + (NET.edges[r.e].walk || 0)) fail(`pocket plaza at ${x.toFixed(0)},${z.toFixed(0)} is on a road`);
}
{   // the player's car where a new game starts has open ground straight ahead (check:vehsound floors it from there)
  const V = m["04"], car = V.ownCar, sx = Math.sin(car.heading), sz = Math.cos(car.heading);
  for (let d = 0; d <= 70; d += 1) for (const s of [-1.5, 0, 1.5]) {
    const x = car.pos.x + sx * d + sz * s, z = car.pos.z + sz * d - sx * s;
    const q = lots.find((L) => inRect(L, x, z, 0.5));
    if (q) { clearBad++; fail(`${q.type} at ${q.x.toFixed(0)},${q.z.toFixed(0)} stands ${d} m ahead of your car's starting spot`); d = 1e9; break; }
  }
}
console.log(`keep-clear: ${lots.length + districtLots.length} footprints against roads, sidewalks, junctions, ${WORLD.sites.length} sites, ${WORLD.parcels.length} lots and their doors, ${PARK_SPOTS.length} parking spots, ${places.length} activity places, ${gpsSpots.length} GPS spots: ${clearBad ? clearBad + " in the way" : "all clear"}`);

// ---- 3. colliders ----
const mine = L.colliders.filter((c) => c.dense), old = L.colliders.filter((c) => !c.dense && !c.off && (c.y0 || 0) < 3 && c.h > 0.2);
const G = 16, oldGrid = new Map();
for (const c of old) for (let gx = Math.floor(c.x0 / G); gx <= Math.floor(c.x1 / G); gx++) for (let gz = Math.floor(c.z0 / G); gz <= Math.floor(c.z1 / G); gz++) { const k = gx * 4099 + gz; let a = oldGrid.get(k); if (!a) oldGrid.set(k, (a = [])); a.push(c); }
let colBad = 0;
for (const c of mine) {
  const tag = `collider ${c.x0.toFixed(1)}..${c.x1.toFixed(1)}, ${c.z0.toFixed(1)}..${c.z1.toFixed(1)} h ${c.h.toFixed(1)}`;
  if (c.x1 > -297 && c.x0 < -211 && c.z1 > -292 && c.z0 < -229) {
    colBad++; fail(`${tag}: overlaps Cinder Yard or its approach (R13)`);
  }
  if (c.h > 125) { colBad++; fail(`${tag}: taller than 125 m`); }
  if (!c.off && (c.y0 || 0) < 2.5 && c.h > 0.3) {
    for (let x = c.x0; x <= c.x1 + 1e-6; x += Math.max(0.5, (c.x1 - c.x0) / 8)) for (let z = c.z0; z <= c.z1 + 1e-6; z += Math.max(0.5, (c.z1 - c.z0) / 8)) {
      const r = nearestRoad(x, z, 30);
      if (r && r.d < NET.edges[r.e].w / 2 + (NET.edges[r.e].walk || 0)) { colBad++; fail(`${tag}: on ${NET.edges[r.e].name || "a road"} or its sidewalk`); x = 1e9; break; }
    }
  }
  const seen = new Set();
  for (let gx = Math.floor(c.x0 / G); gx <= Math.floor(c.x1 / G); gx++) for (let gz = Math.floor(c.z0 / G); gz <= Math.floor(c.z1 / G); gz++) for (const o of oldGrid.get(gx * 4099 + gz) || []) {
    if (seen.has(o)) continue; seen.add(o);
    if (Math.min(c.x1, o.x1) - Math.max(c.x0, o.x0) > 0.05 && Math.min(c.z1, o.z1) - Math.max(c.z0, o.z0) > 0.05 && (c.y0 || 0) < (o.y0 || 0) + o.h && (o.y0 || 0) < (c.y0 || 0) + c.h) {
      colBad++; fail(`${tag}: overlaps an older collider ${o.x0.toFixed(1)}..${o.x1.toFixed(1)}, ${o.z0.toFixed(1)}..${o.z1.toFixed(1)}`);
    }
  }
}
// drawn: a ray straight down onto each new collider meets a drawn surface (as check:solid, for the new ones)
{
  await m["39"].warmupAll();
  Z.scene.updateMatrixWorld(true);
  const shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
  const GG = 8, grid = new Map(), mat = new THREE.Matrix4(), bx = new THREE.Box3();
  const put = (o, wm) => {
    bx.copy(o.geometry.boundingBox).applyMatrix4(wm);
    const e = { o, wm: wm.clone(), b: bx.clone() };
    for (let gx = Math.floor(e.b.min.x / GG); gx <= Math.floor(e.b.max.x / GG); gx++) for (let gz = Math.floor(e.b.min.z / GG); gz <= Math.floor(e.b.max.z / GG); gz++) { const k = gx * 4099 + gz; let a = grid.get(k); if (!a) grid.set(k, (a = [])); a.push(e); }
  };
  const inAreas = (x, z) => [DENSE.area, ...AREAS_292, ...AREAS_293].some((A) => x > A.x0 - 10 && x < A.x1 + 10 && z > A.z0 - 10 && z < A.z1 + 10);
  Z.scene.traverse((o) => {
    if (!(o.isMesh || o.isInstancedMesh) || !o.geometry || !shown(o)) return;
    const mt = Array.isArray(o.material) ? o.material : [o.material];
    if (mt.every((x) => !x || x.visible === false || (x.transparent && x.opacity < 0.05))) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    if (o.geometry.boundingBox.isEmpty()) return;
    if (o.isInstancedMesh) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, mat); if (Math.abs(mat.determinant()) < 1e-9) continue; const wm = new THREE.Matrix4().multiplyMatrices(o.matrixWorld, mat); const p = new THREE.Vector3().setFromMatrixPosition(wm); if (!inAreas(p.x, p.z)) continue; put(o, wm); }
    else put(o, o.matrixWorld);
  });
  const probe = new THREE.Mesh(), rc = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), from = new THREE.Vector3();
  const hitAt = (x, z, lo, hi) => {
    const a = grid.get(Math.floor(x / GG) * 4099 + Math.floor(z / GG)); if (!a) return false;
    from.set(x, hi, z); rc.set(from, down); rc.far = hi - lo;
    for (const e of a) {
      if (x < e.b.min.x || x > e.b.max.x || z < e.b.min.z || z > e.b.max.z || e.b.max.y < lo || e.b.min.y > hi) continue;
      probe.geometry = e.o.geometry; probe.material = Array.isArray(e.o.material) ? e.o.material[0] : e.o.material; probe.matrixWorld.copy(e.wm);
      const side = probe.material.side; probe.material.side = THREE.DoubleSide;
      const hit = []; probe.raycast(rc, hit); probe.material.side = side;
      if (hit.length) return true;
    }
    return false;
  };
  const PK = await import("../src/game/24-parked.js");
  const stand = new Set(); for (const o of PK.PARKED || []) if (o.c) stand.add(o.c);
  let unseen = 0;
  for (const c of mine) {
    if (c.off || stand.has(c)) continue;
    const y0 = c.y0 || 0, top = y0 + c.h, cx = (c.x0 + c.x1) / 2, cz = (c.z0 + c.z1) / 2;
    const pts = [[cx, cz], [c.x0 + 0.05, c.z0 + 0.05], [c.x1 - 0.05, c.z1 - 0.05]];
    if (!pts.some(([x, z]) => hitAt(x, z, Math.max(y0, top - Math.max(1.2, c.h) - 0.1) - 0.05, top + 0.6))) { unseen++; colBad++; fail(`collider ${c.x0.toFixed(1)}..${c.x1.toFixed(1)}, ${c.z0.toFixed(1)}..${c.z1.toFixed(1)} (y ${y0.toFixed(1)} to ${top.toFixed(1)}) has nothing drawn on it`); }
  }
  console.log(`colliders: ${mine.length} new, every one drawn${unseen ? " EXCEPT " + unseen : ""}; ${colBad ? colBad + " problems" : "none on a road or sidewalk, none inside an older one"}`);
}

// ---- 4. alleys: gaps between new buildings lead somewhere ----
// (a walkable grid over area A: solid(r) the cells a body of radius r can't stand in, reach() a flood fill; a 29.2
// terrace level with its street, and anything no higher than the ground at its high side, is walked onto)
function footGrid(A) {
  const C = 0.5, nx = Math.ceil((A.x1 - A.x0) / C), nz = Math.ceil((A.z1 - A.z0) / C);
  const gr = (x, z) => Math.max(0, DP.groundAt(WORLD, x, z));
  const solid = (r) => {   // cells a body of radius r can't stand in (a terrace whose top is level with the ground at its high side is walked onto)
    const g = new Uint8Array(nx * nz);
    for (const c of L.colliders) {
      if (c.off || (c.y0 || 0) > 1.5 || c.h < 0.5 || c.x1 < A.x0 || c.x0 > A.x1 || c.z1 < A.z0 || c.z0 > A.z1) continue;
      if (c.terrace || (!(c.y0 > 0) && c.h <= Math.max(gr(c.x0, c.z0), gr(c.x1, c.z0), gr(c.x0, c.z1), gr(c.x1, c.z1)) + 0.4)) continue;
      const i0 = Math.max(0, Math.floor((c.x0 - r - A.x0) / C)), i1 = Math.min(nx - 1, Math.floor((c.x1 + r - A.x0) / C));
      const j0 = Math.max(0, Math.floor((c.z0 - r - A.z0) / C)), j1 = Math.min(nz - 1, Math.floor((c.z1 + r - A.z0) / C));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) g[j * nx + i] = 1;
    }
    return g;
  };
  const reach = (g, x, z, far) => {   // from (x, z): does a body get `far` metres away (or onto another street)?
    const i = Math.floor((x - A.x0) / C), j = Math.floor((z - A.z0) / C);
    if (i < 0 || j < 0 || i >= nx || j >= nz || g[j * nx + i]) return null;
    const seen = new Uint8Array(nx * nz), q = [j * nx + i]; seen[q[0]] = 1;
    for (let h = 0; h < q.length && h < 60000; h++) {
      const k = q[h], ci = k % nx, cj = (k - ci) / nx, wx = A.x0 + (ci + 0.5) * C, wz = A.z0 + (cj + 0.5) * C;
      if (Math.hypot(wx - x, wz - z) > far) return true;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ii = ci + di, jj = cj + dj; if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue;
        const kk = jj * nx + ii; if (seen[kk] || g[kk]) continue; seen[kk] = 1; q.push(kk);
      }
    }
    return false;
  };
  return { C, nx, nz, solid, reach };
}
function alleys(A, lots, tag) {
  const { solid, reach } = footGrid(A);
  const foot = solid(0.35), car = solid(1.1);
  let gaps = 0, walk = 0, drive = 0, closed = 0, gapBad = 0;
  const groups = new Map();
  for (const q of lots) { const k = q.e + ":" + q.side + (q.back ? ":b" : ""); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(q); }
  for (const row of groups.values()) {
    row.sort((a, b) => a.s - b.s);
    for (let i = 1; i < row.length; i++) {
      const a = row[i - 1], b = row[i], gap = b.s - (a.s + a.w);
      if (gap > 20) continue;   // not neighbours: open ground between them
      gaps++;
      // the gap's mouth: midway between the two fronts, 2 m in from them
      const e = NET.edges[a.e], P = RN.pointAt(e, (a.s + a.w + b.s) / 2, { x: 0, z: 0, tx: 0, tz: 1 });
      const nxv = -P.tz * a.side, nzv = P.tx * a.side, off = e.w / 2 + (e.walk || 0) + 0.8 + 2;
      const mx = P.x + nxv * off, mz = P.z + nzv * off;
      if (gap < 0.7) { closed++; continue; }   // too narrow to step into: a seam between attached buildings
      const wr = reach(foot, mx, mz, 14);
      if (wr === null) { closed++; continue; }   // the mouth itself is solid (the buildings' walls fill it)
      walk++;
      if (!wr) { gapBad++; fail(`the ${gap.toFixed(1)} m gap between ${a.type} and ${b.type} at ${mx.toFixed(0)},${mz.toFixed(0)} is a closed slot on foot`); continue; }
      if (gap >= 2.6) {
        const cr = reach(car, mx, mz, 12);
        if (cr) drive++;
        else if (cr === false && gap >= 3.2) { gapBad++; fail(`the ${gap.toFixed(1)} m alley at ${mx.toFixed(0)},${mz.toFixed(0)} lets a car in but not through`); }
      }
    }
  }
  console.log(`alleys (${tag}): ${gaps} gaps between neighbouring new buildings: ${closed} closed seams, ${walk} walkable (all lead on: ${walk - gapBad}), ${drive} drivable`);
}
alleys(DENSE.area, lots, "29.1");
for (const area of AREAS_293) alleys(area, districtLots.filter(q => q.district === area.id), "29.3 " + area.id);

// ---- 7. 29.2: the residential districts and the luxury hills ----
{
  const rl = RES.lots, wraps = RES.wraps, cnt = {};
  for (const q of rl) cnt[q.type + (q.back ? " (second row)" : "")] = (cnt[q.type + (q.back ? " (second row)" : "")] || 0) + 1;
  const homes = rl.filter((q) => ["home", "homeL", "cottage"].includes(q.type)).length, villas = rl.filter((q) => q.type === "villa").length;
  const rows = rl.filter((q) => q.type === "townrow" || q.type === "walkup").length, plays = rl.filter((q) => q.type === "play").length;
  const d292 = L.colliders.filter((c) => c.d292);
  console.log(`29.2: ${rl.length} new plots (${Object.entries(cnt).map(([k, v]) => v + " " + k).join(", ")}), ${wraps.length} stage 27 houses given plots, ${RES.trees} trees, ${d292.length} colliders; by area ${AREAS_292.map((A) => A.id + " " + rl.filter((q) => q.area === A.id).length + "+" + wraps.filter((q) => q.area === A.id).length).join(", ")}`);
  if (rl.length < 18) fail(`29.2 built only ${rl.length} new plots (at least 18)`);
  if (homes < 10) fail(`only ${homes} new houses (at least 10)`);
  if (villas < 2) fail(`only ${villas} villas on the hills (at least 2)`);
  if (rows < 2) fail(`only ${rows} townhouse rows or walk-ups (at least 2)`);
  if (plays < 2) fail(`only ${plays} play parks on the cul-de-sacs (at least 2)`);
  const converted = wraps.filter(q => q.entries);
  const doors = converted.flatMap(q => q.entries);
  if (converted.length !== 10 || doors.length < 20) fail("missing Sunset Heights rows or entries");
  for (const q of converted) {
    if (q.area !== "sunset" || q.boxes < 1 || q.entries.length < 2 || (q.w - 1) / q.entries.length < 4.4)
      fail("invalid Sunset Heights row at " + q.x + "," + q.z);
  }
  console.log("Sunset Heights:", converted.length, "replacement rows,", doors.length, "front doors");
  if (wraps.length < 25) fail(`only ${wraps.length} stage 27 houses given plots (at least 25)`);
  for (const A of AREAS_292) if (!rl.some((q) => q.area === A.id)) fail(`nothing new in ${A.id}`);
  // drawn on the minimap: every building among them leaves a footprint (the city's buildings list, as 29.1's)
  for (const q of rl) if (q.type !== "play" && !(q.boxes > 0)) fail(`${q.type} at ${q.x.toFixed(0)},${q.z.toFixed(0)} is not on the minimap`);
  // keep-clear: plots (and second-row drives, up to the sidewalk) against everything that was there
  const lotOwn = new Set();
  for (const q of [...rl, ...wraps]) for (const sp of PARK_SPOTS) if (inRect(q, sp.x, sp.z, 0.5)) lotOwn.add(sp);
  const shrink = (R, by) => { const c = Math.cos(R.ang), s = Math.sin(R.ang); return { ...R, x: R.x + s * by / 2, z: R.z - c * by / 2, d: R.d - by }; };   // the road end of a drive left off
  let bad292 = 0;
  const clearOf = (R, tag, own) => {
    const why = new Set();
    for (const [x, z] of samples(R)) {
      const r = nearestRoad(x, z, 40);
      if (r) { const e = NET.edges[r.e]; if (r.d < e.w / 2 + (e.walk || 0) + 0.3) why.add(`on ${e.name || "a road"}${r.d < e.w / 2 ? "" : "'s sidewalk"}`); }
      for (const S of WORLD.sites) if (Math.abs(x - S.x) < S.w / 2 && Math.abs(z - S.z) < S.d / 2) why.add(`on site ${S.id}`);
      for (const p of WORLD.parcels) {
        if (p === own) continue;
        if (inRect(p, x, z, 0.3)) why.add("on a stage 27 lot");
        if (p.face && inRect({ x: p.x + p.face[0] * (p.d / 2 + 2.5), z: p.z + p.face[1] * (p.d / 2 + 2.5), w: p.w, d: 5, ang: p.ang }, x, z)) why.add("in front of a stage 27 lot's door");
      }
      for (const L2 of DENSE.lots) if (inRect(L2, x, z, 0.3)) why.add("on a 29.1 building");
      for (const sp of PARK_SPOTS) if (!lotOwn.has(sp) && Math.hypot(x - sp.x, z - sp.z) < 2.6) why.add(`on a ${sp.kind} parking spot`);
      for (const p of places) if (Math.hypot(x - p.x, z - p.z) < p.r + 1) why.add(`in activity place ${p.id}`);
      for (const p of gpsSpots) if (Math.hypot(x - p.xz[0], z - p.xz[1]) < 3) why.add(`on the GPS spot ${p.name}`);
      if (Math.hypot(x - ARENA_KEEP.x, z - ARENA_KEEP.z) < ARENA_KEEP.r) why.add("on the deathmatch ground");
    }
    for (const n of NET.nodes) if ((n.arms.length > 2 || n.ring) && inRect(R, n.x, n.z, 8)) why.add("at a junction");
    if (why.size) { bad292++; fail(`${tag}: ${[...why].join(", ")}`); }
  };
  for (const q of rl) {
    clearOf(q, `${q.type} at ${q.x.toFixed(1)},${q.z.toFixed(1)}`);
    if (q.drive) clearOf(shrink(q.drive.rect, 1.2), `the drive of the ${q.type} at ${q.x.toFixed(1)},${q.z.toFixed(1)}`);
  }
  for (const q of wraps) clearOf(q, `the plot round the stage 27 ${q.p.kind} at ${q.p.x.toFixed(1)},${q.p.z.toFixed(1)}`, q.p);
  for (let i = 0; i < rl.length; i++) for (let j = i + 1; j < rl.length; j++) if (Math.abs(rl[i].x - rl[j].x) < 60 && Math.abs(rl[i].z - rl[j].z) < 60 && DP.rectsNear(rl[i], rl[j], -0.05)) { bad292++; fail(`${rl[i].type} at ${rl[i].x.toFixed(0)},${rl[i].z.toFixed(0)} overlaps ${rl[j].type} at ${rl[j].x.toFixed(0)},${rl[j].z.toFixed(0)}`); }
  // the deathmatch ground: no collider of 29.2 on it
  const onArena = d292.filter((c) => Math.hypot(Math.max(c.x0, Math.min(ARENA_KEEP.x, c.x1)) - ARENA_KEEP.x, Math.max(c.z0, Math.min(ARENA_KEEP.z, c.z1)) - ARENA_KEEP.z) < ARENA_KEEP.r);
  if (onArena.length) { bad292++; fail(`${onArena.length} colliders of 29.2 on the deathmatch ground`); }
  // on foot from a road: every new plot, every stage 27 house given a plot (its door), and every activity place and GPS
  // spot within 40 m of them
  let walked = 0, unreach = 0, nostart = 0;
  for (const { area: A, map: M } of RES.maps) {
    const G = footGrid(A), foot = G.solid(0.35), nx = G.nx, nz = G.nz;
    const road = new Uint8Array(nx * nz);
    for (let k = 0; k < nx * nz; k++) if (M.a[k] === DP.KEEP.ROAD && !foot[k]) road[k] = 1;   // (the same 0.5 m cells over the same area)
    const cellAt = (x, z) => { const i = Math.floor((x - A.x0) / G.C), j = Math.floor((z - A.z0) / G.C); return i < 0 || j < 0 || i >= nx || j >= nz ? -1 : j * nx + i; };
    const toRoad = (k0) => {
      const seen = new Uint8Array(nx * nz), q = [k0]; seen[k0] = 1;
      for (let h = 0; h < q.length && h < 200000; h++) {
        const k = q[h]; if (road[k]) return true;
        const ci = k % nx, cj = (k - ci) / nx;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const ii = ci + di, jj = cj + dj; if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue;
          const kk = jj * nx + ii; if (seen[kk] || foot[kk]) continue; seen[kk] = 1; q.push(kk);
        }
      }
      return false;
    };
    const from = (R, u, v, tag) => {   // a point in R's frame (local +z toward its street), tried a little around
      const c = Math.cos(R.ang), s = Math.sin(R.ang);
      for (const [du, dv] of [[0, 0], [1, 0], [-1, 0], [0, -1], [2, 0], [-2, 0], [0, -2], [1.5, -1.5], [-1.5, -1.5], [3, 0], [-3, 0]]) {
        const x = R.x + (u + du) * c - (v + dv) * s, z = R.z + (u + du) * s + (v + dv) * c, k = cellAt(x, z);
        if (k < 0 || foot[k]) continue;
        walked++;
        if (!toRoad(k)) { unreach++; bad292++; fail(`${tag} at ${x.toFixed(1)},${z.toFixed(1)}: no way out to a road on foot`); }
        return;
      }
      nostart++; bad292++; fail(`${tag}: nowhere to stand in front of it`);
    };
    for (const q of rl) if (q.area === A.id) from(q, 0, q.d / 2 - (q.type === "villa" ? 4 : 2.5), `the ${q.type} at ${q.x.toFixed(0)},${q.z.toFixed(0)}`);
    for (const q of wraps) if (q.area === A.id) {
      if (q.entries) {
        for (const [u, v] of q.entries) from(q, u, v, "Sunset Heights townhouse entrance");
        continue;
      }
      const p = q.p, R = { x: p.x, z: p.z, w: p.w, d: p.d, ang: q.ang }, plan = q.plan;
      from(R, plan.path ? (plan.path[0] + plan.path[1]) / 2 : 0, p.d / 2 + 0.8, `the door of the stage 27 ${p.kind} at ${p.x.toFixed(0)},${p.z.toFixed(0)}`);
    }
    const near = (x, z) => [...rl, ...wraps].some((q) => Math.hypot(q.x - x, q.z - z) < Math.hypot(q.w, q.d) / 2 + 40);
    for (const p of places) if (p.x > A.x0 && p.x < A.x1 && p.z > A.z0 && p.z < A.z1 && near(p.x, p.z)) from({ x: p.x, z: p.z, w: 0, d: 0, ang: 0 }, 0, 0, `activity place ${p.id}`);
    for (const p of gpsSpots) { const [x, z] = p.xz; if (x > A.x0 && x < A.x1 && z > A.z0 && z < A.z1 && near(x, z)) from({ x, z, w: 0, d: 0, ang: 0 }, 0, 0, `the GPS spot ${p.name}`); }
    alleys(A, rl.filter((q) => q.area === A.id && !q.back), "29.2 " + A.id);
  }
  console.log(`29.2 keep-clear and access: ${rl.length} plots, ${rl.filter((q) => q.drive).length} second-row drives and ${wraps.length} stage 27 plots against roads, junctions, sites, lots, parking, places and the deathmatch ground; ${walked} doors and places walked out to a road${unreach + nostart ? ", " + (unreach + nostart) + " shut in" : ", all reachable"}; ${bad292 ? bad292 + " problems" : "all clear"}`);
}

// ---- 5. deterministic + 6. cost, against two more boots ----
const boot = (env) => {
  const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), "--dump"], { encoding: "utf8", timeout: 300000, env: { ...process.env, ...env } });
  const line = (r.stdout || "").split("\n").find((s) => s.startsWith("DUMP "));
  if (!line) { fail(`a second boot gave no result: ${(r.stderr || "").slice(-300)}`); return null; }
  return JSON.parse(line.slice(5));
};
const again = boot({}), off = boot({ DD_DENSE: "0" });
if (again) {
  const same = JSON.stringify(again.districts) === JSON.stringify(here.districts) && JSON.stringify(again.lots) === JSON.stringify(here.lots) && JSON.stringify(again.res) === JSON.stringify(here.res) && again.hash === here.hash && again.pockets === here.pockets;
  if (!same) {
    const a = [...again.lots, ...again.res].map((x) => JSON.stringify(x)), b = [...here.lots, ...here.res].map((x) => JSON.stringify(x));
    fail(`two boots built different streets: ${b.filter((x) => !a.includes(x)).slice(0, 3).join(" ")} / ${a.filter((x) => !b.includes(x)).slice(0, 3).join(" ")} (collider hash ${here.hash} vs ${again.hash})`);
  } else console.log(`deterministic: a second boot built the same ${here.lots.length} buildings, ${here.pockets} pocket plazas, ${here.res.length} residential plots and ${here.dense} colliders`);
}
if (off) {
  if (off.districts.length || off.lots.length || off.res.length || off.d292) fail("DD_DENSE=0 still built stage 29");
  console.log(`cost: colliders ${off.colliders} -> ${here.colliders} (+${here.colliders - off.colliders}); city triangles ${off.cityTris} -> ${here.cityTris} (+${(((here.cityTris - off.cityTris) / off.cityTris) * 100).toFixed(1)}%); city meshes ${off.cityMeshes} -> ${here.cityMeshes}; 29.1 build ${here.buildMs} ms (boot ${off.bootMs} -> ${here.bootMs} ms)`);
  if (here.cityMeshes > off.cityMeshes) fail(`29.1 added ${here.cityMeshes - off.cityMeshes} city meshes (it draws into the city kit's merged meshes: none should be new)`);
  if (here.buildMs > 600) fail(`29.1 takes ${here.buildMs} ms to lay out and build (600 at most)`);
  console.log(`  29.2: ${here.d292} colliders, build ${here.resMs} ms`);
  if (here.resMs > 900) fail(`29.2 takes ${here.resMs} ms to lay out and build (900 at most)`);
  for (const k of Object.keys(VIEWS)) {
    const a = off.cost[k], b = here.cost[k];
    const dc = (b.calls - a.calls) / a.calls, dt = (b.tri - a.tri) / a.tri;
    console.log(`  ${k.padEnd(10)} draw calls ${a.calls} -> ${b.calls} (${dc >= 0 ? "+" : ""}${(dc * 100).toFixed(1)}%), triangles ${Math.round(a.tri / 1000)}k -> ${Math.round(b.tri / 1000)}k (${dt >= 0 ? "+" : ""}${(dt * 100).toFixed(1)}%)`);
    if (dc > 0.1) fail(`${k}: draw calls up ${(dc * 100).toFixed(0)}% (10% at most)`);
    if (dt > 0.1) fail(`${k}: triangles up ${(dt * 100).toFixed(0)}% (10% at most)`);
  }
}
// B19. Repeat the seed 7 rebound even if later districts change the wall index.
// The car starts on the street, hits the post and comes back over the west deck.
{
  const v = m["04"].ownCar, h = .6918255664648181;
  const { ui } = await import("../src/game/ctx.js");
  ui.menuCtl.current = { isOpen:false, open() {}, close() {} };
  const guard = L.colliders.find(c => !c.off && c.x0 < -236.25 && c.x1 > -236.45 &&
    c.z0 < -143 && c.z1 > -126 && c.y0 > 5 && c.h > 6);
  if (!guard) fail("missing west quarter-pipe guard");
  else {
    m["04"].set_car(v);
    m["05"].session.mode = "drive";
    m["18"].set_god(true);
    m["06"].keys.f = true;
    v.pos.set(-231.9749041,3.9,-120.90151334);
    v.vel.set(Math.sin(h)*90,0,Math.cos(h)*90);
    Object.assign(v,{heading:h, vy:0, steer:0, airborne:false, lastGH:3.9, health:1e9, wreck:false, burnT:0, roll:0, pitch:0});
    v.group.position.copy(v.pos);
    let highest = 0, overlap = 0, reached = false;
    for (let frame=1; frame<=150; frame++) {
      m["35"].step(1/60,frame/60);
      highest = Math.max(highest,v.pos.y);
      if (v.pos.z > guard.z1 || v.pos.z < guard.z0) continue;
      reached = true;
      if (v.pos.y < guard.h-.15 && v.pos.y+1.6 >= guard.y0) {
        const span = Math.abs(Math.sin(v.heading))*v.halfL + Math.abs(Math.cos(v.heading))*v.halfW;
        overlap = Math.max(overlap, guard.x1 - (v.pos.x-span));
      }
    }
    if (!reached || highest < 7) fail("the high-speed rebound missed the quarter pipe");
    if (overlap > .3) fail(`car crossed west guard by ${overlap.toFixed(2)} m`);
    console.log(`skatepark rebound: peak ${highest.toFixed(2)} m, guard overlap ${overlap.toFixed(2)} m`);
  }
}
console.log(bad ? `dense: ${bad} problem(s)` : "dense: all good");
process.exit(bad ? 1 : 0);
