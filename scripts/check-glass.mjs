// check:glass — every window looks like a window. For each vehicle model, rays are cast from six views
// (front, rear, both sides, high front, high rear) through points spread over its glass, and two things are counted:
//   covered: the ray hits body paint within 10 cm in front of the glass (a body panel sits over a window)
//   painted cabin: looking through the glass, the first solid surface is body paint low inside the glasshouse
//                  (the cabin reads as a body-coloured panel instead of a dark interior)
// Both must stay near zero. The roof and the bonnet or boot seen through a window don't count.
// For the shaped cars it also checks that the dark cabin liner never shows outside the glass, and that no part of
// the windscreen or rear window is painted as roof (a steeply raked windscreen once was: a tilted painted panel).
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const THREE = await import("three");
const V = m["04"], T = m["07"];
let failed = 0;
const fail = (msg) => { failed++; console.error("FAIL:", msg); };
const ty = (n) => T.TTYPES.find((t) => t.name === n);
const makers = {
  gt: () => V.ownCar,
  sedan: () => V.buildFromTraffic(ty("sedan"), 0x2f5d9c),
  taxi: () => V.buildFromTraffic(ty("taxi"), 0xf2c12e),
  suv: () => V.buildFromTraffic(ty("suv"), 0xe8e8e6),
  super: () => V.buildFromTraffic(ty("super"), 0xd81b1b),
  van: () => V.buildFromTraffic(ty("van"), 0xdedcd6),
  truck: () => V.buildFromTraffic(ty("truck"), 0x2a7bd4),
  bus: () => V.buildFromTraffic(ty("bus"), 0xf2b531),
  police: () => m["12"].buildPolice(),
  ems: () => V.buildEmergency("ems"),
  fire: () => V.buildEmergency("fire"),
};
const isGlass = (mat) => mat && mat.transparent && mat.opacity > 0.4 && mat.opacity < 0.95 && mat.type !== "MeshBasicMaterial" && mat.blending !== THREE.AdditiveBlending;   // window glass (not lamp glows or shadow blobs)
const matOf = (hit) => (Array.isArray(hit.object.material) ? hit.object.material[hit.face.materialIndex] : hit.object.material);
const rc = new THREE.Raycaster();
const rows = [];
for (const [name, make] of Object.entries(makers)) {
  const v = make();
  v.pos.set(0, 0, 0); v.heading = 0; v.group.position.set(0, 0, 0); v.group.rotation.set(0, 0, 0);
  v.group.updateMatrixWorld(true);
  const meshes = [], samples = [];
  v.group.traverse((o) => { if (o.isMesh && o.visible && !o.isInstancedMesh) meshes.push(o); });
  const paints = new Set([v.paint]);
  // glass triangles (centroid + normal, in world space)
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (const o of meshes) {
    const g = o.geometry, p = g.attributes.position; if (!p) continue;
    const groups = Array.isArray(o.material) ? g.groups : [{ start: 0, count: g.index ? g.index.count : p.count, materialIndex: 0 }];
    for (const gr of groups) {
      const mat = Array.isArray(o.material) ? o.material[gr.materialIndex] : o.material;
      if (!isGlass(mat)) continue;
      for (let i = gr.start; i + 2 < gr.start + gr.count; i += 3) {
        const ix = (j) => (g.index ? g.index.getX(j) : j);
        a.fromBufferAttribute(p, ix(i)).applyMatrix4(o.matrixWorld); b.fromBufferAttribute(p, ix(i + 1)).applyMatrix4(o.matrixWorld); c.fromBufferAttribute(p, ix(i + 2)).applyMatrix4(o.matrixWorld);
        const n = new THREE.Vector3().subVectors(c, b).cross(new THREE.Vector3().subVectors(a, b)).normalize();
        const area = new THREE.Vector3().subVectors(c, b).cross(new THREE.Vector3().subVectors(a, b)).length() / 2;
        if (area > 1e-4) samples.push({ p: a.clone().add(b).add(c).multiplyScalar(1 / 3), n, area });
      }
    }
  }
  if (!samples.length) { rows.push({ name, glass: 0 }); continue; }
  // spread: keep the biggest-area triangles first, up to 500
  samples.sort((x, y) => y.area - x.area);
  const pick = samples.filter((s, i) => i % Math.max(1, Math.floor(samples.length / 500)) === 0).slice(0, 500);
  const bb = new THREE.Box3(); for (const s of samples) bb.expandByPoint(s.p);
  const yLow = bb.min.y + 0.3;   // below this inside the glasshouse is the cabin (not the roof)
  const D = 8, eyes = [[0, 2.2, D], [0, 2.2, -D], [D, 1.6, 0], [-D, 1.6, 0], [2.5, 4.5, 6], [-2.5, 4.5, -6]].map((e) => new THREE.Vector3(...e));
  let rays = 0, covered = 0, painted = 0;
  for (const s of pick)
    for (const eye of eyes) {
      const dir = new THREE.Vector3().subVectors(s.p, eye); const dist = dir.length(); dir.normalize();
      if (-dir.dot(s.n) < 0.25) continue;   // glass facing away from this view
      rc.set(eye, dir); rc.far = dist + 6;
      const hits = rc.intersectObjects(meshes, false);
      const firstGlass = hits.find((h) => isGlass(matOf(h)));
      if (!firstGlass || Math.abs(firstGlass.distance - dist) > 0.05) {   // something solid in front of this glass point
        const blocker = hits.find((h) => h.distance < dist - 0.02 && !isGlass(matOf(h)));
        if (blocker && dist - blocker.distance > 0.1) continue;   // glass buried inside the body (a window box's hidden end): nothing to see
        rays++;
        if (blocker && paints.has(matOf(blocker))) { covered++; if (process.env.DBG === name) console.log("covered", s.p.toArray().map((x) => x.toFixed(2)).join(" "), "by", blocker.point.toArray().map((x) => x.toFixed(2)).join(" "), "eye", eye.toArray().join(" ")); }
        continue;
      }
      rays++;
      const behind = hits.find((h) => h.distance > firstGlass.distance + 0.001 && !isGlass(matOf(h)));
      if (behind && paints.has(matOf(behind)) && behind.point.y < yLow &&
          behind.point.x > bb.min.x && behind.point.x < bb.max.x && behind.point.z > bb.min.z + 0.15 && behind.point.z < bb.max.z - 0.15) { painted++; if (process.env.DBG === name) console.log("painted at", behind.point.toArray().map((x) => x.toFixed(2)).join(" "), "eye", eye.toArray().join(" "), "obj", behind.object.geometry.type); }
    }
  rows.push({ name, glass: samples.length, rays, covered: covered / Math.max(1, rays), painted: painted / Math.max(1, rays) });
}
for (const r of rows)
  console.log(`${r.name.padEnd(7)} ${r.glass ? `${String(r.rays).padStart(5)} rays  covered by paint ${(r.covered * 100).toFixed(1).padStart(5)} %  painted cabin seen through ${(r.painted * 100).toFixed(1).padStart(5)} %` : "no glass"}`);
for (const r of rows) {
  if (!r.glass) continue;
  if (r.covered > 0.03) fail(`${r.name}: body paint sits over ${(r.covered * 100).toFixed(1)} % of its window views`);
  if (r.painted > 0.07) fail(`${r.name}: ${(r.painted * 100).toFixed(1)} % of looks through its windows land on a body-coloured panel inside`);
}
// the dark cabin liner of each shaped car stays inside its glasshouse (none of it shows on the bonnet or boot)
for (const [key, shp] of Object.entries(V.carShape.cache || {})) {
  if (!shp.liner) continue;
  const top = new THREE.Mesh(V.mergeGeos([shp.glass, shp.roof]), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  top.updateMatrixWorld(true);
  const p = shp.liner.attributes.position.array; let out = 0, n = 0;
  for (let i = 0; i < p.length; i += 3) {
    n++;
    rc.set(new THREE.Vector3(p[i], p[i + 1] + 0.003, p[i + 2]), new THREE.Vector3(0, 1, 0)); rc.far = 3;
    if (!rc.intersectObject(top, false).length) out++;
  }
  // the painted roof stays between the top edges of the windscreen and the rear window (none of the glass is painted)
  const q = shp.roof.attributes.position.array; let onGlass = 0;
  for (let i = 0; i < q.length; i += 9) {
    const cz = (q[i + 2] + q[i + 5] + q[i + 8]) / 3;
    if (cz > shp.zf - shp.rake + 0.05 || cz < shp.zr + shp.rear - 0.05) onGlass++;
  }
  console.log(`${key.padEnd(7)} cabin liner: ${out} of ${n} points outside the glass; ${onGlass} roof triangles painted on the windscreen or rear window`);
  if (out) fail(`${key}: the dark cabin liner pokes out past the glass (${out} points)`);
  if (onGlass) fail(`${key}: ${onGlass} triangles of the windscreen or rear window are painted as roof`);
}
if (failed) console.error(`glass: ${failed} problem(s)`); else console.log("glass: all good");
process.exit(failed ? 1 : 0);
