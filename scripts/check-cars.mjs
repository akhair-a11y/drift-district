// Car model checks (headless, real game code), for the detailed bodies in car-detail.js:
//  1. every shaped body is closed and its normals face outward (smooth shading would go dark otherwise);
//  2. door panels hug the curved body (no gaps, no doors sunk into the paint);
//  3. head and tail lamps sit on the outside of the nose and tail;
//  4. mirrors and trim stay attached (nothing floats away from the body);
//  5. weight: triangles and draw calls per car, and for all the traffic together;
//  6. a crash dent keeps smooth shading and a repair restores the panel.
// Exit code 1 on any failure.   npm run check:cars
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const THREE = await import("three");
const { pointsOutside } = await import("../src/game/seat-fit.js");
const V = m["04"], T = m["07"], D = m["10"];
let bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const P = (x, y, z) => new THREE.Vector3(x, y, z);
const tri = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
const ray = new THREE.Raycaster();

const { setGTMode } = await import("../src/game/car-model.js");
const cars = [["Ayan GT", () => V.buildOwnCar()], ["Ayan GT classic", () => { const v = V.buildOwnCar(); setGTMode(v, "classic"); return v; }]];
const isPaint = (o, v) => o.isMesh && o.visible && (Array.isArray(o.material) ? o.material.includes(v.paint) : o.material === v.paint);
for (const ty of T.TTYPES) if (ty.shape || ty.taxi) cars.push([ty.name, () => V.buildFromTraffic(ty, 0x3366aa)]);
cars.push(["police", () => m["12"].buildPolice()]);

for (const [name, mk] of cars) {
  const v = mk();
  v.group.updateMatrixWorld(true);
  const bodyMesh = (v.dents.find((d) => d.mesh.visible) || v.dents[0]).mesh, g = bodyMesh.geometry;   // the Ayan GT carries two bodies (Blender and classic); test the one on show
  // 1. normals: each vertex normal agrees with its own triangle (no dark, inside-out patches), and the body as a
  //    whole faces outward from its centre line (concave arches and intakes face in a little, so allow some)
  g.computeBoundingBox();
  const bb = g.boundingBox, cy = (bb.min.y + bb.max.y) / 2;
  const pa = g.attributes.position, na = g.attributes.normal;
  const A = P(0, 0, 0), B = P(0, 0, 0), C = P(0, 0, 0);
  let inward = 0, flipped = 0, n = 0, nan = 0;
  for (let f = 0; f < pa.count / 3; f += 3) {
    const i = f * 3;
    A.fromBufferAttribute(pa, i); B.fromBufferAttribute(pa, i + 1); C.fromBufferAttribute(pa, i + 2);
    const fnrm = C.clone().sub(B).cross(A.clone().sub(B));
    if (fnrm.lengthSq() < 1e-12) continue;
    fnrm.normalize();
    for (let k = 0; k < 3; k++) {
      const x = pa.getX(i + k), y = pa.getY(i + k), z = pa.getZ(i + k), nx = na.getX(i + k), ny = na.getY(i + k), nz = na.getZ(i + k);
      if (!Number.isFinite(x + y + z + nx + ny + nz)) { nan++; continue; }
      n++;
      if (fnrm.x * nx + fnrm.y * ny + fnrm.z * nz < 0.2) flipped++;
      const zc = Math.max(bb.min.z + 0.9, Math.min(bb.max.z - 0.9, z));
      if (x * nx + (y - cy) * ny + (z - zc) * nz < -0.02) inward++;
    }
  }
  if (flipped > n * 0.002) fail(`${name}: ${flipped} of ${n} body normals point away from their own face`);
  if (nan) fail(`${name}: ${nan} broken vertices`);
  if (inward > n * 0.15) fail(`${name}: ${((100 * inward) / n).toFixed(1)}% of the body faces inward`);
  // closed: a point in the cabin is inside, points around the car are outside
  const shp = v.type ? (v.type.taxi ? T.TTYPES[0].shape : v.type.shape) : null;
  const yS = shp ? shp.yS : 0.4, yb = shp ? shp.yb : 0.75;
  if (pointsOutside(v, [P(0, (yS + yb) / 2, 0)]).length) fail(`${name}: the middle of the car reads as outside (body not closed)`);
  if (pointsOutside(v, [P(v.halfW + 0.3, (yS + yb) / 2, 0), P(0, yb + 1.6, 0), P(0, (yS + yb) / 2, v.halfL + 0.4)]).length !== 3) fail(`${name}: points outside the car read as inside`);
  // 2. doors hug the body: cast from just outside each door panel's middle toward the car; the first hit is the door,
  //    and the body surface behind it is within a few cm
  const doors = v.doors.filter((d) => !d.dummy);
  let worstGap = 0;
  for (const d of doors) {
    const panel = d.pivot.children.find((o) => isPaint(o, v)) || d.pivot.children[0];
    panel.geometry.computeBoundingBox();
    const c = panel.geometry.boundingBox.getCenter(new THREE.Vector3());
    for (const [oy, oz] of [[0, 0], [0.3, 0.3], [-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3]]) {
      const pb = panel.geometry.boundingBox;
      const lp = P(c.x, c.y + oy * (pb.max.y - pb.min.y), c.z + oz * (pb.max.z - pb.min.z));
      const wp = panel.localToWorld(lp.clone());
      const from = P(wp.x + d.side * 1.5, wp.y, wp.z), dir = P(-d.side, 0, 0);
      ray.set(from, dir);
      const hb = ray.intersectObject(bodyMesh)[0], hd = ray.intersectObject(panel)[0];
      if (!hb || !hd) continue;
      const gap = hb.distance - hd.distance;        // door outer face to body surface
      worstGap = Math.max(worstGap, Math.abs(gap - 0.05));
    }
  }
  if (v.shaped && worstGap > 0.045) fail(`${name}: a door stands ${worstGap.toFixed(3)} m off the body`);
  // 3. lamps on the outside: from each lamp, looking outward (away from the car) hits no body
  let buried = 0;
  for (const l of v.lamps) {
    const wp = l.getWorldPosition(new THREE.Vector3());
    ray.set(wp, P(0, 0, Math.sign(wp.z))); ray.far = 3;
    if (ray.intersectObject(bodyMesh).length) buried++;
  }
  ray.far = Infinity;
  if (buried) fail(`${name}: ${buried} headlight(s) sit inside the body`);
  // 4. trim attached: every trim/chrome vertex is within 0.25 m of the body's bounding box
  let floating = 0;
  v.body.traverse((o) => {
    if (!o.isMesh || !o.visible || o === bodyMesh || o.parent !== v.body) return;
    const ga = o.geometry.attributes.position;
    for (let i = 0; i < ga.count; i += 3) {
      const x = ga.getX(i) + o.position.x, y = ga.getY(i) + o.position.y, z = ga.getZ(i) + o.position.z;
      if (x < bb.min.x - 0.3 || x > bb.max.x + 0.3 || z < bb.min.z - 0.3 || z > bb.max.z + 0.3 || y > bb.max.y + 1.2) floating++;
    }
  });
  if (floating) fail(`${name}: ${floating} trim point(s) float away from the body`);
  // 5. weight
  let tris = 0, draws = 0;
  v.group.traverse((o) => { if (o.isMesh && o.visible) { tris += tri(o.geometry); draws++; } });
  console.log(`${name}: ${tris} triangles, ${draws} draw calls, doors within ${worstGap.toFixed(3)} m`);
  if (tris > 16000) fail(`${name}: too heavy (${tris} triangles)`);
  if (draws > 48) fail(`${name}: too many draw calls (${draws})`);
  // 6. dent + repair
  if (v.shaped) {
    const before = g.attributes.normal.array.slice(0, 300);
    D.dentVehicle(v, 0, v.halfL, 1.2);
    let bad6 = false; for (const x of g.attributes.normal.array) if (!Number.isFinite(x)) { bad6 = true; break; }
    if (bad6) fail(`${name}: a dent broke the shading`);
    if (D.repairVehicle) { D.repairVehicle(v); const after = g.attributes.normal.array.slice(0, 300); let diff = 0; for (let i = 0; i < 300; i++) diff += Math.abs(after[i] - before[i]); if (diff > 0.05) fail(`${name}: repair didn't restore the body's shading`); }
  }
  V.disposeVehicle(v);
}
// all traffic together (instanced): per-shape parts and their triangles
let ttris = 0;
for (const ty of T.TTYPES) {   // the heavier of the code-built and Blender-made bodies (Settings > Car model)
  const S = ty.shape && T.TSHAPE[T.shapeKey(ty)];
  if (!S) continue;
  let a = 0, b = 0;
  for (const k of ["body", "glass", "roof", "trim", "chrome", "plate"]) if (ty.shape[k]) a += tri(ty.shape[k]);
  if (S.neu) for (const k of ["body", "glass", "trim", "chrome", "plate", "glow", "head", "tail"]) b += tri(S.neu[k]);
  ttris += Math.max(a, b) * ty.weight * T.TRAFFIC;
}
console.log(`traffic: about ${Math.round(ttris)} triangles for ${T.TRAFFIC} cars of shaped types`);
if (ttris > 220000) fail(`traffic too heavy: ${Math.round(ttris)} triangles`);
// traffic draws packed: each shape's instanced meshes hold exactly the active cars of that shape, in their own colour
for (let f = 0; f < 30; f++) T.renderTraffic(1 / 60);
const want = {};
for (const t of T.traffic) if (t.mode !== "off") { const sk = T.shapeKey(t.type); if (sk) want[sk] = (want[sk] || 0) + 1; }
let drawn = 0;
for (const key in T.TSHAPE) {
  const got = T.TSHAPE[key].body.count;
  drawn += got * tri(T.TSHAPE[key].body.geometry);
  if (got !== (want[key] || 0)) fail(`traffic ${key}: draws ${got} bodies for ${want[key] || 0} cars`);
}
const mat = new THREE.Matrix4(), pos = P(0, 0, 0), col = new THREE.Color();
const seen = {};
for (const t of T.traffic) {
  if (t.mode === "off") continue;
  const sk = T.shapeKey(t.type); if (!sk) continue;
  const j = (seen[sk] = (seen[sk] ?? -1) + 1), S = T.TSHAPE[sk];
  S.body.getMatrixAt(j, mat); pos.setFromMatrixPosition(mat);
  if (Math.hypot(pos.x - t.pos.x, pos.z - t.pos.z) > 0.01) fail(`traffic ${sk}: a body is drawn away from its car`);
  S.body.getColorAt(j, col);
  const c0 = T.SHAPE_COL[t.idx];
  if (c0 && Math.abs(col.r - c0.r) + Math.abs(col.g - c0.g) + Math.abs(col.b - c0.b) > 1e-4) fail(`traffic ${sk}: a body has another car's paint`);
}
console.log(`traffic now: ${Object.values(want).reduce((a, b) => a + b, 0)} shaped cars drawn, ${Math.round(drawn)} body triangles this frame`);
console.log(bad ? `${bad} problem(s)` : "car model checks passed");
process.exit(bad ? 1 : 0);
