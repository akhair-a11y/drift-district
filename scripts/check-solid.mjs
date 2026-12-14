// check:solid (QA): nothing solid is invisible. Every wall, post and tree trunk that stops you (a switched-on collider)
// has something drawn on it: a ray straight down onto it from above meets a drawn surface between knee height and a
// little over its top. Four trees round the Sweeney Jeans store were planted after the city build counted its trees,
// so they were solid but never drawn: invisible posts a car stopped dead on (his report, Dec 14).
// Left out: parked-car spots (their stand-in car is drawn as it comes near, 24-parked.js) and slabs up in the air
// (roofs: y0 over 2 m, checked by check:roofdrop).
import { bootGame } from "./headless.mjs";
const m = await bootGame();
await m["39"].warmupAll();
const THREE = await import("three");
const L = await import("../src/game/01-city-layout.js");
const Sc = await import("../src/game/00-scene.js");
const PK = await import("../src/game/24-parked.js");
const RN = await import("../src/game/road-net.js");
let bad = 0;
const fail = (s) => { bad++; if (bad <= 25) console.log("FAIL " + s); };
// pools: every tree and building box planted is drawn
for (const [name, mesh, n] of [["tree trunks", L.trunkMesh, L.nTree], ["tree tops", L.canopyMesh, L.nTree], ["building boxes", L.bMesh, L.nB]])
  if (mesh.count < n) fail(`${n - mesh.count} of ${n} ${name} are planted but not drawn (instanced count ${mesh.count})`);
// everything drawn, as world boxes on a grid (instances one by one)
Sc.scene.updateMatrixWorld(true);
const shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
const G = 8, grid = new Map(), mat = new THREE.Matrix4(), box = new THREE.Box3();
const put = (o, i, wm) => {
  box.copy(o.geometry.boundingBox).applyMatrix4(wm);
  const e = { o, wm: wm.clone(), b: box.clone() };
  for (let gx = Math.floor(e.b.min.x / G); gx <= Math.floor(e.b.max.x / G); gx++) for (let gz = Math.floor(e.b.min.z / G); gz <= Math.floor(e.b.max.z / G); gz++) {
    const k = gx * 4099 + gz; let a = grid.get(k); if (!a) grid.set(k, (a = [])); a.push(e);
  }
};
Sc.scene.traverse((o) => {
  if (!(o.isMesh || o.isInstancedMesh) || !o.geometry || !shown(o)) return;
  const mt = Array.isArray(o.material) ? o.material : [o.material];
  if (mt.every((x) => !x || x.visible === false || (x.transparent && x.opacity < 0.05))) return;
  if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
  if (o.geometry.boundingBox.isEmpty()) return;
  if (o.isInstancedMesh) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, mat); if (Math.abs(mat.determinant()) < 1e-9) continue; put(o, i, new THREE.Matrix4().multiplyMatrices(o.matrixWorld, mat)); }
  else put(o, -1, o.matrixWorld);
});
const probe = new THREE.Mesh(), rc = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), from = new THREE.Vector3(), seen = new Set();
const hitAt = (x, z, lo, hi) => {
  const a = grid.get(Math.floor(x / G) * 4099 + Math.floor(z / G));
  if (!a) return false;
  from.set(x, hi, z); rc.set(from, down); rc.far = hi - lo;
  for (const e of a) {
    if (x < e.b.min.x || x > e.b.max.x || z < e.b.min.z || z > e.b.max.z || e.b.max.y < lo || e.b.min.y > hi) continue;
    probe.geometry = e.o.geometry; probe.material = Array.isArray(e.o.material) ? e.o.material[0] : e.o.material;
    probe.matrixWorld.copy(e.wm);
    const side = probe.material.side; probe.material.side = THREE.DoubleSide;
    const hit = [];
    probe.raycast(rc, hit);
    probe.material.side = side;
    if (hit.length) return true;
  }
  return false;
};
const stand = new Set(); for (const o of PK.PARKED || []) if (o.c) stand.add(o.c);
let n = 0;
for (const c of L.colliders) {
  if (c.off || stand.has(c) || (c.y0 || 0) > 2) continue;
  const w = c.x1 - c.x0, d = c.z1 - c.z0;
  if (w > 200 || d > 200) continue;
  n++;
  const lo = (c.y0 || 0) + Math.min(0.3, (c.h - (c.y0 || 0)) * 0.5), hi = c.h + 1.5;   // above the ground it stands on
  // its middle, or anywhere on a few points across it (a wall's top may be a frame or a ledge)
  const pts = [[0.5, 0.5], [0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75], [0.5, 0.1], [0.5, 0.9], [0.1, 0.5], [0.9, 0.5]];
  if (!pts.some(([u, v]) => hitAt(c.x0 + w * u, c.z0 + d * v, lo, hi)))
    fail(`nothing drawn on a solid ${w.toFixed(1)} x ${d.toFixed(1)} m, ${c.h.toFixed(1)} m high at x ${c.x0.toFixed(1)}..${c.x1.toFixed(1)} z ${c.z0.toFixed(1)}..${c.z1.toFixed(1)} (${L.zoneAt((c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2)})`);
}
// and nothing solid stands in a road's lanes (1.5 m in from its edges; parked cars at the kerb are left out). The city
// redesign moves buildings and roads, so this holds wherever the roads end up.
let onRd = 0;
for (const c of L.colliders) {
  if (c.off || stand.has(c) || (c.y0 || 0) > 2) continue;
  const w = c.x1 - c.x0, d = c.z1 - c.z0;
  if (w > 200 || d > 200) continue;
  let k = 0;
  for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) if (RN.onRoad(c.x0 + (w * i) / 4, c.z0 + (d * j) / 4, -1.5)) k++;
  if (k) { onRd++; fail(`a solid ${w.toFixed(1)} x ${d.toFixed(1)} m stands in a road's lanes at x ${c.x0.toFixed(1)}..${c.x1.toFixed(1)} z ${c.z0.toFixed(1)}..${c.z1.toFixed(1)}`); }
}
if (!onRd) console.log("ok   no solid thing stands in a road's lanes");
console.log(bad ? `${bad} invisible solid(s)` : `ok   all ${n} solid things in the city have something drawn on them`);
process.exit(bad ? 1 : 0);
