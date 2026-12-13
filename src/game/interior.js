// Car interiors: seats (cushion, backrest, headrest) and a steering wheel, placed where seat-fit.js put each
// occupant (so a reclined or lowered seat matches the person in it). Visual only: the mesh is userData.noFit and
// one draw call per car. Seats appear once their fit is known (worked out when somebody first sits there), so
// furnishing never stalls a frame. Door cards (inner door trim) are added by addDoor in 04-vehicles.js.
import * as THREE from "three";
import { colorMerge, vehicles } from "./04-vehicles.js";
import { rideSeats, seatArgs } from "./25-passengers.js";
import { pointsOutside, seatFitPeek } from "./seat-fit.js";

let interiorMat;
const GEO = new Map();   // merged interior geometry per vehicle type and set of seats
const SEAT = [0.21, 0.22, 0.25], BOLSTER = [0.15, 0.16, 0.19], WHEEL = [0.09, 0.09, 0.1], STITCH = [0.5, 0.5, 0.52];

// one seat in its fitted frame: the occupant's root at the origin, hips 0.42 up, facing +z, reclined by rec
function seatParts(rec, out, m, tag, back) {
  const hip = new THREE.Vector3(0, 0.34, -0.06);   // recline pivot (recline parts are given relative to it)
  const add = (geo, col, recline) => {
    if (recline) geo.applyMatrix4(new THREE.Matrix4().makeRotationX(-rec)).translate(hip.x, hip.y, hip.z);
    out.push([geo.applyMatrix4(m), col, `${tag}:${out.length}`]);
  };
  if (!back) {   // a back seat's cushion is hidden below the door line anyway (and the floor there is low)
    add(new THREE.BoxGeometry(0.36, 0.08, 0.46).translate(0, 0.27, 0.12), SEAT);                   // cushion
    for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.05, 0.07, 0.42).translate(sx * 0.18, 0.32, 0.12), BOLSTER);   // cushion bolsters
  }
  add(new THREE.BoxGeometry(0.38, 0.46, 0.06).translate(0, 0.35, -0.11), SEAT, true);             // backrest
  for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.05, 0.38, 0.1).translate(sx * 0.18, 0.32, -0.09), BOLSTER, true);   // side bolsters
  add(new THREE.BoxGeometry(0.34, 0.012, 0.012).translate(0, 0.38, -0.08), STITCH, true);       // stitch line
  add(new THREE.BoxGeometry(0.26, 0.16, 0.06).translate(0, 0.68, -0.13), SEAT, true);            // headrest
  for (const sx of [-1, 1]) add(new THREE.CylinderGeometry(0.008, 0.008, 0.1, 5).translate(sx * 0.07, 0.56, -0.13), STITCH, true);   // headrest posts
}
// steering wheel in front of the driver; the hands end up about here for any recline (arms keep a fixed world angle)
function wheelParts(rec, out, m) {
  const sh = new THREE.Vector3(0, 0.42 + 0.45 * Math.cos(rec), -0.45 * Math.sin(rec));   // shoulders
  const c = sh.add(new THREE.Vector3(0, -0.22, 0.4));
  const tilt = new THREE.Matrix4().makeRotationX(-0.45);
  const at = (geo) => geo.applyMatrix4(tilt).translate(c.x, c.y, c.z).applyMatrix4(m);
  out.push([at(new THREE.TorusGeometry(0.165, 0.018, 6, 22)), WHEEL, "wheel"]);                        // rim
  out.push([at(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 12).rotateX(Math.PI / 2)), WHEEL, "wheel"]);   // boss
  for (const a of [0, Math.PI, -Math.PI / 2]) out.push([at(new THREE.BoxGeometry(0.15, 0.03, 0.012).translate(0.085, 0, 0).rotateZ(a)), WHEEL, "wheel"]);   // spokes
  out.push([at(new THREE.CylinderGeometry(0.03, 0.035, 0.16, 8).rotateX(Math.PI / 2).translate(0, 0, 0.1)), WHEEL, "wheel"]);   // column
}
function fits(v) {
  const d = v.doors[0], list = [];
  const drv = seatFitPeek(v, v.seatX ?? d.side * 0.42, v.spec.seatY, d.hingeZ - 0.52);
  if (!drv || !drv.ok) return list;
  list.push(["d", drv]);
  // passenger seats: their own fit once worked out (someone sat there), else the front one mirrors the driver's
  // and the back ones sit at their nominal spot, lowered like the driver's (the key changes when a real fit arrives)
  const n = v.name === "Ambulance" ? 1 : v._rideSeats ?? (v.twoSeater ? 1 : 3);   // the ambulance's back seats are inside its box
  for (let k = 0; k < n; k++) {
    const a = seatArgs(v, k, true), f = seatFitPeek(v, a[0], a[1], a[2], k > 0 ? drv.z - 0.5 : Infinity);
    let s = f && f.ok ? f : null, tag = "p" + k;
    if (!s && f) continue;   // fitted and nobody fits there: no seat
    if (!s) { tag += "n"; s = k === 0 ? { ...drv, x: -drv.x } : { x: a[0], y: a[1] + Math.min(0, drv.y - a[1]), z: Math.min(a[2], drv.z - 0.5), rec: 0 }; }
    if (!list.some(([, g]) => Math.abs(g.x - s.x) < 0.05 && Math.abs(g.z - s.z) < 0.05)) list.push([tag, s]);
  }
  return list;
}
// (re)build a car's interior when more of its seats are known
export function furnish(v, diag = false) {
  if (v.isBike || v.isHeli || !v.doors || !v.doors.length || !v.spec) return;
  const list = fits(v);
  const key = `${v.fitKey || v.name || v.kind}|${list.map(([k]) => k).join(",")}`;
  if (key === v.interiorKey && !diag) return;
  v.interiorKey = key;
  if (v.interior) { v.body.remove(v.interior); v.interior = null; }
  if (!list.length) return;
  let geo = diag ? null : GEO.get(key);
  if (!geo) {
    const parts = [], m = new THREE.Matrix4();
    for (const [k, f] of list) {
      m.makeTranslation(f.x, f.y, f.z);
      seatParts(f.rec || 0, parts, m, k, /^p[12]/.test(k));
      if (k === "d") wheelParts(f.rec || 0, parts, m);
    }
    geo = colorMerge(parts);
    if (diag) {   // checks only (slow): which pieces would stick out of the body
      const pts = [], owner = [];
      parts.forEach(([g, , lab], i) => { const a = (g.index ? g.toNonIndexed() : g).attributes.position.array; for (let j = 0; j < a.length; j += 3) { pts.push(new THREE.Vector3(a[j], a[j + 1], a[j + 2])); owner.push(lab); } });
      const out = new Set(pointsOutside(v, pts)), bad = new Set();
      pts.forEach((p, i) => { if (out.has(p)) { if (diag === "pts" && !bad.has(owner[i])) console.log(owner[i], p.x.toFixed(2), p.y.toFixed(2), p.z.toFixed(2)); bad.add(owner[i]); } });
      v.interiorOut = [...bad];
      return;
    }
    geo.userData.shared = true;
    GEO.set(key, geo);
  }
  if (!interiorMat) interiorMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.05, vertexColors: true });
  const mesh = new THREE.Mesh(geo, interiorMat);
  mesh.userData.noFit = true;
  v.body.add(mesh);
  v.interior = mesh;
}
// a few cars a frame: cheap cache look-ups only
let turn = 0;
export function stepInteriors() {
  const n = vehicles.length;
  if (!n) return;
  for (let i = 0; i < Math.min(3, n); i++) furnish(vehicles[turn++ % n]);
}
