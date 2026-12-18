// Ground flicker from up high (helicopter, skydive, rooftops), in the real game code:
//  1. the outskirts ground has a hole where the city is, so it never lies just under the asphalt;
//  2. every pair of overlapping ground-level surfaces (asphalt, sidewalks, road paint, the city's lot floors, paths,
//     yards and markings) has the higher one drawn at least MIN_UNITS depth steps nearer the camera than the lower
//     one, by polygonOffset and the per-height ground bias. That holds at any distance, so they can't flicker;
//  3. no other flat thing lies at ground level without being ordered that way;
//  4. the camera's near plane rises in open air (helicopter, skydive, rooftop), never reaching what it follows or a
//     wall or vehicle near it, and stays 0.1 m in first person; the depth step at 300 m is reported.
// Exit code 1 on any failure.   npm run check:flicker
import * as THREE from "three";
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const V = m["04"], P = m["05"], S = m["35"], I = m["06"], L = m["01"];
const { scene, camera } = m["00"];
for (const mesh of scene.children.filter(m => m.userData.streetDress && m.userData.groundLayer)) {
  const p = mesh.geometry.attributes.position;
  const a = new THREE.Vector3(), b = a.clone(), c = a.clone();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p,i); b.fromBufferAttribute(p,i+1); c.fromBufferAttribute(p,i+2);
    if (b.sub(a).cross(c.sub(a)).y < 0) throw Error("Inverted " + mesh.userData.groundLayer + " at " + a.toArray());
  }
}
const K = await import("../src/game/city-kit.js");
const { nearColliders } = L;
const { LEDGES } = await import("../src/game/lifts.js");
let bad = 0;
const fail = (msg) => { bad++; if (bad < 40) console.log("FAIL " + msg); };
const MIN_UNITS = 2, LOW = 0.2, SAFE_GAP = 0.03;   // 3 cm apart is safe up high, where the near plane is raised (see part 4)
const HALF = L.HALF;

/* 1. outskirts ground */
{
  const g = L.ground.geometry, rc = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0);
  L.ground.updateMatrixWorld();
  let under = 0, outside = 0;
  for (let k = 0; k < 200; k++) {
    const x = (Math.random() * 2 - 1) * (HALF - 1), z = (Math.random() * 2 - 1) * (HALF - 1);
    rc.set(new THREE.Vector3(x, 5, z), down); if (rc.intersectObject(L.ground).length) under++;
    // a point outside the city square (but inside the 2600 m ground)
    const side = Math.random() < 0.5 ? 1 : -1, along = (Math.random() * 2 - 1) * 1250, out = side * (HALF + 5 + Math.random() * 500);
    const [ox, oz] = Math.random() < 0.5 ? [out, along] : [along, out];
    rc.set(new THREE.Vector3(ox, 5, oz), down); if (rc.intersectObject(L.ground).length) outside++;
  }
  if (under) fail(`the outskirts ground lies under the city at ${under} of 200 points`);
  if (outside < 200) fail(`the outskirts ground is missing outside the city at ${200 - outside} of 200 points`);
}

/* 2 and 3. every flat at ground level, with its depth order */
// depth steps nearer the camera than plain geometry: polygonOffset units, plus the ground bias for biased materials
const factor = (mat) => (mat.polygonOffset ? -mat.polygonOffsetFactor : 0);
const units = (mat, y) => (mat.polygonOffset ? -mat.polygonOffsetUnits : 0) + (mat.userData && mat.userData.groundBias ? K.groundBiasUnits(y) : 0);
const flats = [];   // { name, y, x0, x1, z0, z1, mat, paint }
const tmpM = new THREE.Matrix4(), v = new THREE.Vector3(), w = new THREE.Vector3(), u = new THREE.Vector3();
function addFaces(obj, name, mat, matrix) {
  const pos = obj.geometry.attributes.position, idx = obj.geometry.index;
  const n = idx ? idx.count : pos.count;
  for (let i = 0; i < n; i += 3) {
    const a = idx ? idx.getX(i) : i, b = idx ? idx.getX(i + 1) : i + 1, c = idx ? idx.getX(i + 2) : i + 2;
    v.fromBufferAttribute(pos, a).applyMatrix4(matrix); w.fromBufferAttribute(pos, b).applyMatrix4(matrix); u.fromBufferAttribute(pos, c).applyMatrix4(matrix);
    if (!Number.isFinite(v.y + w.y + u.y)) continue;   // unused instance slots (zero matrix)
    if (Math.abs(v.y - w.y) > 1e-4 || Math.abs(v.y - u.y) > 1e-4 || v.y > LOW || v.y < -0.01) continue;
    const x0 = Math.min(v.x, w.x, u.x), x1 = Math.max(v.x, w.x, u.x), z0 = Math.min(v.z, w.z, u.z), z1 = Math.max(v.z, w.z, u.z);
    if (x1 - x0 < 0.05 || z1 - z0 < 0.05) continue;
    flats.push({ name, y: v.y, x0, x1, z0, z1, mat, paint: mat.transparent && !mat.depthWrite });
  }
}
const unknown = new Set();
const label = (o, mat, k) => `${k} ${o.geometry.type.replace("Geometry", "").toLowerCase()} #${mat.color ? mat.color.getHexString() : "?"}${mat.name ? " " + mat.name : ""}`;
scene.updateMatrixWorld(true);
scene.traverse((o) => {
  if (!o.isMesh || !o.geometry || !o.geometry.attributes.position || o === L.ground) return;
  const mats = Array.isArray(o.material) ? o.material : [o.material];
  if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
  const bb = o.geometry.boundingBox;
  if (o.isInstancedMesh) {
    if (bb.max.y - bb.min.y > 0.01) return;                       // not a flat
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, tmpM); tmpM.premultiply(o.matrixWorld);
      const y = new THREE.Vector3().setFromMatrixPosition(tmpM).y;
      if (y > LOW) continue;
      const name = o.userData.groundLayer || o.name || label(o, mats[0], "instanced");
      if (!o.userData.groundLayer && !mats[0].polygonOffset) unknown.add(name);
      addFaces(o, name, mats[0], tmpM);
    }
    return;
  }
  const name = o.userData.groundLayer || (o.userData.city ? "city " + o.userData.layer : o.name || label(o, mats[0], "mesh"));
  if (o.userData.city && !["ground", "paint"].includes(o.userData.layer)) return;   // walls, trim: checked by check:city
  if (!o.userData.city && !o.userData.groundLayer) {
    // something else: only a flat lying at ground level matters
    const wb = new THREE.Box3().copy(bb).applyMatrix4(o.matrixWorld);
    if (wb.max.y - wb.min.y > 0.01 || wb.min.y > LOW || wb.max.y < -0.01) return;
    if (!mats[0].polygonOffset) unknown.add(name);
  }
  addFaces(o, name, mats[0], o.matrixWorld);
});
if (unknown.size) console.log(`  (flat at ground level with no depth order of their own, fine while nothing lies within ${SAFE_GAP * 100} cm under them: ${[...unknown].join(", ")})`);
// overlapping pairs: the higher one must be MIN_UNITS steps nearer
const C = 6, grid = new Map();
flats.forEach((f, i) => {
  if (f.x1 - f.x0 > 200) return;   // the big planes are handled below
  for (let gx = Math.floor(f.x0 / C); gx <= Math.floor(f.x1 / C); gx++) for (let gz = Math.floor(f.z0 / C); gz <= Math.floor(f.z1 / C); gz++) {
    const k = gx * 100003 + gz; let a = grid.get(k); if (!a) grid.set(k, (a = [])); a.push(i);
  }
});
const big = flats.filter((f) => f.x1 - f.x0 > 200);
const pairs = new Map(), worst = {};
const judge = (A, B) => {
  const dy = Math.abs(A.y - B.y);
  if (A.mat === B.mat) return;                                      // same material: same look, nothing to flicker
  if (A.paint && B.paint) return;                                   // see-through paint on paint: drawn in order
  if (dy >= SAFE_GAP) return;                                       // far enough apart for the depth buffer
  const lo = A.y < B.y ? A : B, hi = lo === A ? B : A;
  // the one meant to show: the higher one, or at equal height the paint over the solid one
  const top = dy < 1e-4 ? (A.paint ? A : B.paint ? B : (units(A.mat, A.y) >= units(B.mat, B.y) ? A : B)) : hi, bot = top === A ? B : A;
  const gap = units(top.mat, top.y) - units(bot.mat, bot.y);
  const key = `${bot.name} (${bot.y.toFixed(3)}) under ${top.name} (${top.y.toFixed(3)})`;
  if (gap < MIN_UNITS - 0.01 || factor(top.mat) < factor(bot.mat)) pairs.set(key, (pairs.get(key) || 0) + 1);
  worst[key] = Math.min(worst[key] ?? 1e9, gap);
};
const seen = new Set();
for (const list of grid.values()) for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) {
  const A = flats[list[a]], B = flats[list[b]];
  if (A.x1 <= B.x0 + 0.02 || B.x1 <= A.x0 + 0.02 || A.z1 <= B.z0 + 0.02 || B.z1 <= A.z0 + 0.02) continue;
  const key = list[a] * 1e7 + list[b]; if (seen.has(key)) continue; seen.add(key);
  judge(A, B);
}
// the big planes (asphalt) lie under everything in the city
const seenKinds = new Set();
for (const P0 of big) for (const f of flats) {
  if (f === P0 || f.x1 - f.x0 > 200) continue;
  const kk = f.name + f.y.toFixed(3) + f.mat.uuid; if (seenKinds.has(kk)) continue; seenKinds.add(kk);
  judge(P0, f);
}
for (const [k, n] of pairs) fail(`${k}: ${n} overlapping places not drawn in order (needs ${MIN_UNITS}+ depth steps ahead and no smaller polygonOffset factor; worst ${worst[k].toFixed(1)} steps), they can flicker`);
const orderedKinds = Object.keys(worst).length;
console.log(`ground layers: ${flats.length} flat pieces, ${orderedKinds} kinds of overlap, all at least ${MIN_UNITS} depth steps apart: ${pairs.size ? "no" : "yes"}`);

/* 4. near plane */
let t = 0;
const calm = () => { const W = m["11"].law; W.stars = 0; W.heat = 0; W.reports.length = 0; };
const step = (n = 1) => { for (let k = 0; k < n; k++) { t += 1 / 60; calm(); S.step(1 / 60, t); } };
step(30);
const depthStep = (d) => (d * d) / (camera.near * 16777216);
const clearance = () => {
  const p = camera.position; let d = 1e9;
  for (const c of nearColliders(p.x, p.z, 12)) {
    const dx = Math.max(c.x0 - p.x, 0, p.x - c.x1), dz = Math.max(c.z0 - p.z, 0, p.z - c.z1), dy = Math.max((c.y0 || 0) - p.y, 0, p.y - c.h);
    d = Math.min(d, Math.hypot(dx, dy, dz));
  }
  return d;
};
function report(tag, subj, wantNear) {
  const n = camera.near, ds = subj.distanceTo(camera.position), cl = clearance();
  console.log(`  ${tag}: near plane ${n.toFixed(2)} m (camera ${ds.toFixed(1)} m from what it follows, ${cl < 1e8 ? cl.toFixed(1) + " m" : "far"} from walls), depth step at 300 m ${(depthStep(300) * 100).toFixed(2)} cm (was ${((300 * 300) / (0.1 * 16777216) * 100).toFixed(2)} cm)`);
  if (n > 0.5 * ds) fail(`${tag}: near plane ${n.toFixed(2)} m with what you follow ${ds.toFixed(1)} m away (could cut it off)`);
  if (n > 0.5 * cl) fail(`${tag}: near plane ${n.toFixed(2)} m with a wall or roof ${cl.toFixed(1)} m from the camera`);
  if (wantNear && n < wantNear) fail(`${tag}: near plane only ${n.toFixed(2)} m (want ${wantNear} m or more up there)`);
}
const heli = V.vehicles.find((x) => x.isHeli);
if (!heli) fail("no helicopter");
else {
  V.set_car(heli); P.session.mode = "drive";
  for (const alt of [30, 80, 150, 300]) {
    heli.pos.set(0, alt, 0); heli.vel.set(0, 0, 0); heli.vy = 0; heli.health = 100; heli.wreck = false;
    for (let k = 0; k < 120; k++) { heli.pos.y = alt; heli.vy = 0; heli.vel.set(0, 0, 0); step(); }
    report(`helicopter at ${alt} m`, heli.pos, alt >= 80 ? 2 : 1);
  }
  // online: a friend's helicopter (or the friend) right beside the camera pulls the near plane back in, so nothing
  // of theirs is cut off. The net code refills these lists every frame; here they're filled by hand for one look.
  const { nearTarget } = await import("../src/game/cam-near.js");
  const sc = m["00"], cp = camera.position.clone(), alone = nearTarget(cp, heli.pos);
  sc.remoteVehs.push({ pos: cp.clone().add(new THREE.Vector3(4, 0, 0)), halfL: 2.5 });
  const withHeli = nearTarget(cp, heli.pos); sc.remoteVehs.length = 0;
  sc.remoteTargets.push({ pos: cp.clone().add(new THREE.Vector3(0, -2.5, 0)) });
  const withFriend = nearTarget(cp, heli.pos); sc.remoteTargets.length = 0;
  console.log(`  online at 300 m: near plane ${alone.toFixed(2)} m alone, ${withHeli.toFixed(2)} m with a friend's helicopter 4 m away, ${withFriend.toFixed(2)} m with a friend 2.5 m away`);
  if (withHeli > 0.45 * 0.5 + 0.01) fail(`online: a friend's helicopter 4 m from the camera, near plane ${withHeli.toFixed(2)} m (could cut it off)`);
  if (withFriend > 0.45 * 1.0 + 0.01) fail(`online: a friend 2.5 m from the camera, near plane ${withFriend.toFixed(2)} m (could cut them off)`);
  if (alone < 2) fail(`online check: near plane alone only ${alone.toFixed(2)} m at 300 m`);
  // first person keeps 0.1
  I.set_modeIdx?.(1);
  if (I.modeIdx === 1) { step(30); if (camera.near > 0.11) fail(`first person in the helicopter: near plane ${camera.near.toFixed(2)} m (want 0.1)`); else console.log("  first person: near plane 0.10 m"); I.set_modeIdx(0); step(5); }
  heli.pos.set(0, 0.5, 0); heli.vy = 0; step(30);
}
const pl = P.player;
V.set_car(V.ownCar); P.session.mode = "foot";
pl.pos.set(0, 1200, 0); pl.vel.set(0, 0, 0);
pl.air = { vx: 0, vz: 0, vy: 0, chute: false, t: 1, hbPrev: false, openT: 0 };
for (let k = 0; k < 120; k++) { pl.pos.y = 1200; if (pl.air) pl.air.vy = 0; step(); }
report("skydiving at 1200 m", pl.pos, 1);
pl.air = null;
// the tallest roof you can walk on: stand in the open, a few metres in from its edge, camera behind you
const roof = [...LEDGES].sort((a, b) => b.y - a.y)[0];
if (roof) {
  const cx = (roof.x0 + roof.x1) / 2, cz = (roof.z0 + roof.z1) / 2;
  pl.pos.set(cx, roof.y, cz); pl.vel.set(0, 0, 0); step(150);
  report(`on the ${roof.y.toFixed(0)} m roof`, pl.pos, 0.5);
} else fail("no walkable roof");
// (the redeveloped map, stage 27: a straight street of the road network; the old map: a grid street)
const NEWM = (await import("../src/game/map-mode.js")).NEWMAP, lane = NEWM ? (await import("./test-spots.mjs")).straightLane(60, ["st", "av"]) : null;
if (lane) pl.pos.set(lane.x, lane.y, lane.z); else pl.pos.set(L.roadPos[7] + 3, 0, L.roadPos[7] + 9);
pl.air = null; step(120);
report("on the street", pl.pos, 0);
if (camera.near > 0.3) fail(`on the street the near plane is ${camera.near.toFixed(2)} m (want about 0.1)`);

console.log(bad ? `\n${bad} problem(s)` : "\nflicker: all good");
process.exit(bad ? 1 : 0);
