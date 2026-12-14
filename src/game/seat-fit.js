// Seat fit: whoever sits in a vehicle stays completely inside it (no head through the roof,
// no shoulder through the glass), for every vehicle design, including ones added later.
//
// How: the first time a seat is used, its occupant is checked against the vehicle's real meshes
// with ray casts. If the worst-case person (tallest hair or hat) would poke out, the seat is
// reclined, lowered and/or slid back until they fit. Results are cached per design + seat.
// scripts/check-seat-fit.mjs runs the same check on every vehicle and fails the build if any
// seat can't be fitted.
import * as THREE from "three";

// The seated person, in the rig's hips frame (hips pivot at the origin, +y up, +z forward).
// Probes cover every look SWEENEY JEANS offers (afro, mohawk, beanie, cap brim, long hair, beard...).
// Seated pedestrians are drawn at most full size (08-peds), so this covers them too.
export const FIT = {
  hipY: 0.42,                      // seated hips height above the seat point (rig + peds)
  shoulders: [[-0.35, 0.52, 0], [0.35, 0.52, 0], [-0.25, 0.58, 0], [0.25, 0.58, 0]],
  shoulderR: 0.06,
  pelvisDrop: 0.16,                // pelvis bottom below the hips pivot (box bottom at 0.15)
  gap: 0.02,                       // clearance kept between body and vehicle
};
const STEPS = (() => {             // candidate adjustments, cheapest first
  const out = [];
  for (let rec = 0; rec <= 0.9 + 1e-6; rec += 0.05)
    for (let dy = 0; dy >= -0.3 - 1e-6; dy -= 0.05)
      for (let dz = -0.6; dz <= 0.4 + 1e-6; dz += 0.05)
        out.push({ rec: +rec.toFixed(2), dy: +dy.toFixed(2), dz: +dz.toFixed(2), cost: rec * 0.6 - dy * 2.2 + Math.abs(dz) * 1.4 });
  return out.sort((a, b) => a.cost - b.cost);
})();
const cache = new Map();
const _rc = new THREE.Raycaster();
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Euler();
const fitMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });

// the vehicle's solid parts as stand-ins in its body frame (double-sided, so rays from inside hit)
function solids(v) {
  v.body.updateMatrixWorld(true);
  const inv = _m.copy(v.body.matrixWorld).invert();
  const list = [];
  v.body.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || !o.visible || o.userData.noFit) return;
    for (let p = o; p && p !== v.body; p = p.parent) if (p.userData.isRig || !p.visible) return;   // people, hidden parts
    const mt = o.material;
    if (mt && (mt.blending === THREE.AdditiveBlending || (mt.transparent && mt.opacity < 0.3))) return;   // light beams, glows
    const s = new THREE.Mesh(o.geometry, fitMat);
    s.matrixAutoUpdate = false;
    s.matrixWorld.multiplyMatrices(inv, o.matrixWorld);
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    s.box = o.geometry.boundingBox.clone().applyMatrix4(s.matrixWorld);   // quick reject: a point outside the box can't be inside the part
    list.push(s);
  });
  return list;
}
function firstHit(list, from, dir, far) {
  _rc.set(from, dir); _rc.near = 0; _rc.far = far;
  const h = _rc.intersectObjects(list, false);
  return h.length ? h[0].distance : Infinity;
}
// is a point inside the vehicle (inside any of its closed parts)? ray parity, best of three rays
const PAR = [new THREE.Vector3(0.13, 0.98, 0.17), new THREE.Vector3(0.91, 0.21, -0.36), new THREE.Vector3(-0.27, -0.3, 0.92)].map((d) => d.normalize());
function inside(list, pt) {
  for (const s of list) {
    if (!s.box.containsPoint(pt)) continue;
    let votes = 0;
    for (let k = 0; k < 3 && votes < 2 && votes + (3 - k) >= 2; k++) {
      _rc.set(pt, PAR[k]); _rc.near = 0; _rc.far = 40;
      if (countHits(s) % 2 === 1) votes++;
    }
    if (votes >= 2) return true;
  }
  return false;
}
const _hits = [];
function countHits(s) {
  _hits.length = 0;
  s.raycast(_rc, _hits);
  // drop duplicate hits where the ray crosses a shared edge
  _hits.sort((a, b) => a.distance - b.distance);
  let n = 0, last = -1;
  for (const h of _hits) { if (h.distance - last > 1e-4) n++; last = h.distance; }
  return n;
}
// world point of a probe for a seat (x, y = seat height, z) reclined by rec.
// Head probes are in the head's own frame: the head tilts forward by 0.7 x recline (eyes stay level), as every
// renderer of seated people does (35b-step-people, 08-peds, 31-online-sync)
const HEAD_PIVOT = 0.7, HEAD_TILT = 0.7;
const _e2 = new THREE.Euler(), _d2h = new THREE.Vector3();
function place(out, x, y, z, rec, o) {
  if (o[3] === "hand") {   // arms keep their angle to the world when the seat reclines: shoulder (rides the hips) + fixed reach
    place(out, x, y, z, rec, o[4]);
    return out.add(_d2h.set(o[0], o[1], o[2]));
  }
  out.set(o[0], o[1], o[2]);
  if (o[3] === "head") out.applyEuler(_e2.set(HEAD_TILT * rec, 0, 0)).y += HEAD_PIVOT;
  _e.set(-rec, 0, 0);
  return out.applyEuler(_e).add(_d.set(x, y + FIT.hipY, z));
}
// the points that must stay inside: every hair style, hat and beard the Style Studio offers (05-player makeHuman),
// pushed out by the gap; the shoulders; the pelvis
const PROBES = (() => {
  const out = [], g = FIT.gap, C = [0, 0.05, -0.02];   // rough centre of the head, to push points outward from
  const add = (x, y, z) => { const dx = x - C[0], dy = y - C[1], dz = z - C[2], L = Math.hypot(dx, dy, dz) || 1; out.push([x + (dx / L) * g, y + (dy / L) * g, z + (dz / L) * g, "head"]); };
  const sphere = (cx, cy, cz, r, sy = 1, minEl = -30) => { add(cx, cy + r * sy, cz); for (const el of [50, 20, 0, -30]) if (el >= minEl) for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2, e = (el * Math.PI) / 180; add(cx + r * Math.cos(e) * Math.sin(a), cy + r * sy * Math.sin(e), cz + r * Math.cos(e) * Math.cos(a)); } };
  const box = (cx, cy, cz, w, h, d) => { for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) add(cx + (sx * w) / 2, cy + (sy * h) / 2, cz + (sz * d) / 2); };
  sphere(0, 0.07, -0.025, 0.2);                 // afro (also covers the bare head, cap hair and bun)
  box(0, 0.17, -0.01, 0.05, 0.13, 0.27);        // mohawk
  sphere(0, 0.02, 0, 0.16, 1.15, 0);           // beanie
  sphere(0, 0.025, 0, 0.155, 1, 0);            // cap dome
  box(0, 0.035, 0.16, 0.2, 0.015, 0.12);        // cap brim
  add(0, 0.22, 0); for (let k = 0; k < 7; k++) { const a = (k / 7) * Math.PI * 2; add(0.16 * Math.sin(a), 0.08, 0.16 * Math.cos(a)); }   // spiky
  box(0, 0.12, -0.12, 0.13, 0.13, 0.13);        // bun
  box(0, -0.15, -0.165, 0.08, 0.22, 0.08);      // low pony
  box(0, -0.2, -0.125, 0.25, 0.42, 0.11);       // long and wavy hair down the back
  box(0, -0.13, -0.1, 0.22, 0.27, 0.08);        // braids
  sphere(0, 0.03, -0.005, 0.17, 1.1, 0);        // bob crown, beret
  for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; add(0.21 * Math.sin(a), 0.11, -0.03 + 0.21 * Math.cos(a)); }   // headband over an afro
  box(0, -0.072, 0.045, 0.235, 0.105, 0.17);    // beard
  box(0, 0.03, 0.12, 0.21, 0.05, 0.05);         // shades
  for (const s of FIT.shoulders) {
    out.push([s[0], s[1] + FIT.shoulderR, s[2], "shoulder"]);
    out.push([s[0] + Math.sign(s[0]) * FIT.shoulderR, s[1], s[2], "shoulder"]);
  }
  for (const px of [-0.22, 0.22]) for (const pz of [-0.11, 0.11]) out.push([px, -FIT.pelvisDrop, pz, "hips"]);   // pelvis box, bottom corners
  // seated arms (35b-step-people): upper arm 0.7 rad forward of straight down, forearm 1.42 rad; elbow and hand ends
  for (const sx of [-1, 1]) {
    const sh = [sx * 0.29, 0.5, 0, "shoulderPivot"];
    const ey = -0.27 * Math.cos(0.7), ez = 0.27 * Math.sin(0.7);
    for (const r of [0.07, 0.35]) out.push([0, ey - r * Math.cos(1.42), ez + r * Math.sin(1.42), "hand", sh]);
    out.push([0, ey - 0.33 * Math.cos(1.42) - 0.06, ez + 0.33 * Math.sin(1.42), "hand", sh]);   // under the hand
  }
  return out;
})();
// does a person at this seat pose stay inside? (null = fits, else the first part that pokes out)
let lastFail = 0;   // the probe that failed last is the likeliest to fail next: try it first
function pokesOut(list, x, y, z, rec) {
  if (!inside(list, place(_p, x, y, z, rec, PROBES[lastFail]))) return PROBES[lastFail][3];
  for (let i = 0; i < PROBES.length; i++) if (i !== lastFail && !inside(list, place(_p, x, y, z, rec, PROBES[i]))) { lastFail = i; return PROBES[i][3]; }
  return null;
}
// legs: the angle from straight down (1.5 = stretched out in front) that keeps both legs and shoes inside
const LEG_ANGLES = [1.5, 1.35, 1.2, 1.65, 1.05, 1.8, 0.9];
const LEG_PTS = [];   // leg-frame points: shin box corners at the far end, shoe corners
for (const sx of [-0.06, 0.06]) LEG_PTS.push([sx, -0.81, 0.17], [sx, -0.89, 0.17], [sx, -0.89, -0.07], [sx, -0.81, -0.07], [sx, -0.45, 0.075], [sx, -0.45, -0.075]);
const _lq = new THREE.Vector3(), _le = new THREE.Euler(), _d2 = new THREE.Vector3();
function legsOut(list, f, a) {
  let n = 0;
  for (const side of [-0.13, 0.13]) {
    const pivot = place(_d2, f.x, f.y, f.z, f.rec, [side, -0.05, 0]);
    _le.set(-a, 0, 0);
    for (const p of LEG_PTS) if (!inside(list, _lq.set(p[0], p[1], p[2]).applyEuler(_le).add(pivot))) n++;
  }
  return n;
}
function fitLegs(list, f) {
  let best = 1.5, bestN = Infinity;
  for (const a of LEG_ANGLES) { const n = legsOut(list, f, a); if (n < bestN) { best = a; bestN = n; } if (!n) break; }
  f.legsOut = bestN;
  return best;
}
// the fitted seat for a nominal seat point (x, y, z in the vehicle body frame)
// maxZ keeps a back-row seat behind the row in front of it
export function seatFit(v, x, y, z, maxZ = Infinity) {
  if (x < 0) { const m = seatFit(v, -x, y, z, maxZ); return m.mirror || (m.mirror = { ...m, x }); }   // vehicles are left/right symmetric
  const key = `${v.fitKey || v.name || v.kind}|${x.toFixed(2)}|${y.toFixed(2)}|${z.toFixed(2)}|${maxZ.toFixed(2)}`;
  let f = cache.get(key);
  if (f) return f;
  if (v.isBike) f = { x, y, z, rec: 0, ok: true };   // astride, open to the sky by design
  else {
    const list = solids(v);
    let tries = 0;
    for (const s of STEPS) {
      const sy = y + s.dy;
      if (z + s.dz > maxZ) continue;
      if (pokesOut(list, x, sy, z + s.dz, s.rec)) continue;
      const c = { x, y: sy, z: z + s.dz, rec: s.rec, ok: true };
      c.leg = fitLegs(list, c);
      if (!f) f = c;                      // the cheapest pose that keeps head and body in
      if (!c.legsOut) { f = c; break; }   // ...or a dearer one that keeps the feet in too
      if (++tries > 120) break;
    }
    if (!f) {
      f = { x, y, z, rec: 0, ok: false, why: pokesOut(list, x, y, z, 0) };
      console.warn(`[seat-fit] ${v.name || v.kind}: no seat pose keeps the occupant inside (${f.why}) at seat ${x.toFixed(2)},${z.toFixed(2)}; that seat is not used.`);
    }
  }
  cache.set(key, f);
  return f;
}
// the fitted seat only if it has been worked out already (no fitting here, so it costs nothing); null otherwise
export function seatFitPeek(v, x, y, z, maxZ = Infinity) {
  const ax = Math.abs(x), key = `${v.fitKey || v.name || v.kind}|${ax.toFixed(2)}|${y.toFixed(2)}|${z.toFixed(2)}|${maxZ.toFixed(2)}`;
  const f = cache.get(key);
  if (!f || x >= 0) return f || null;
  return f.mirror || (f.mirror = { ...f, x });
}
// nominal seat points (before fitting) for a vehicle's doors and passenger seats
export function doorSeat(v, door) {
  const d = v.doors[door] || v.doors[0];
  // a helicopter's seat is set by its door's side (pilot left, co-pilot right); a car's by seatX if it has one
  const x = v.isHeli ? d.side * Math.abs(v.seatX ?? 0.42) : v.seatX ?? d.side * 0.42;
  return seatFit(v, x, v.spec.seatY, d.hingeZ - 0.52);
}
export function clearSeatFitCache() { cache.clear(); }
// for checks: what pokes out of v for an occupant at this exact pose (null = nothing)
export function seatPokesOut(v, x, y, z, rec = 0) { return pokesOut(solids(v), x, y, z, rec); }
// for checks: which of these body-frame points lie outside v
export function pointsOutside(v, pts) { const list = solids(v); return pts.filter((p) => !inside(list, p)); }
