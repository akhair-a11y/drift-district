// Car interiors: seats (cushion, backrest, headrest) and a steering wheel, placed where seat-fit.js put each
// occupant (so a reclined or lowered seat matches the person in it). Visual only: the mesh is userData.noFit and
// one draw call per car. Seats appear once their fit is known (worked out when somebody first sits there), so
// furnishing never stalls a frame. Door cards (inner door trim) are added by addDoor in 04-vehicles.js.
import * as THREE from "three";
import { car, colorMerge, vehicles } from "./04-vehicles.js";
import { voices } from "./37-audio.js";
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
// steering wheel in front of the driver; the hands end up about here for any recline (arms keep a fixed world angle).
// Behind it, a small instrument binnacle with two dials (stage 13.4). In your own car the rim, boss and spokes go in
// spin[] instead (built round the wheel's centre, so they can turn with the steering) and pivot gets the wheel's frame.
const BINN = [0.06, 0.06, 0.07], DIAL = [0.03, 0.03, 0.035], RING = [0.75, 0.75, 0.78];
export const DIALS = [0.066, -0.066], DIAL_Y = 0.045;   // dial centres across the binnacle (speed on the driver's left, revs on the right)
function wheelParts(rec, out, m, spin, pivot, clus) {
  const sh = new THREE.Vector3(0, 0.42 + 0.45 * Math.cos(rec), -0.45 * Math.sin(rec));   // shoulders
  const c = sh.add(new THREE.Vector3(0, -0.22, 0.4));
  const frame = new THREE.Matrix4().makeTranslation(c.x, c.y, c.z).multiply(new THREE.Matrix4().makeRotationX(-0.45)).premultiply(m);
  if (pivot) pivot.copy(frame);
  const at = (geo) => geo.applyMatrix4(frame);
  const wheel = spin ? (geo, col) => spin.push([geo, col, "wheel"]) : (geo, col) => out.push([at(geo), col, "wheel"]);
  wheel(new THREE.TorusGeometry(0.165, 0.018, 6, 22), WHEEL);                                           // rim
  wheel(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 12).rotateX(Math.PI / 2), WHEEL);                  // boss
  for (const a of [0, Math.PI, -Math.PI / 2]) wheel(new THREE.BoxGeometry(0.15, 0.03, 0.012).translate(0.085, 0, 0).rotateZ(a), WHEEL);   // spokes
  wheel(new THREE.CylinderGeometry(0.03, 0.035, 0.11, 8).rotateX(Math.PI / 2).translate(0, 0, 0.075), WHEEL);   // column (round, so it can turn too), into the binnacle
  // binnacle (dark hood) and two dials facing the driver, seen through the top of the rim
  const fixed = clus ? (geo, col) => clus.push([geo, col, "wheel"]) : (geo, col) => out.push([at(geo), col, "wheel"]);
  // (low and close behind the rim, so you see them through the top of the wheel from a high seat as well as a low one)
  fixed(new THREE.BoxGeometry(0.3, 0.09, 0.06).translate(0, DIAL_Y, 0.075), BINN);
  fixed(new THREE.BoxGeometry(0.3, 0.018, 0.05).translate(0, DIAL_Y + 0.052, 0.062), BINN);   // its brow
  for (const x of DIALS) {
    fixed(new THREE.CircleGeometry(0.041, 20).rotateY(Math.PI).translate(x, DIAL_Y, 0.044), DIAL);
    fixed(new THREE.RingGeometry(0.035, 0.041, 20).rotateY(Math.PI).translate(x, DIAL_Y, 0.043), RING);
  }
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
  const own = v === car && !diag && list.length > 0 && list[0][0] === "d";   // your own car: a wheel that turns, live dials
  const key = `${v.fitKey || v.name || v.kind}|${list.map(([k]) => k).join(",")}${own ? "|own" : ""}`;
  if (key === v.interiorKey && !diag) return;
  v.interiorKey = key;
  if (v.interior) { v.body.remove(v.interior); v.interior = null; }
  if (v.cockpit) { v.body.remove(v.cockpit.wheel, v.cockpit.dials); v.cockpit = null; }
  if (!list.length) return;
  let geo = diag ? null : GEO.get(key);
  let ck = own ? GEO.get(key + "|wheel") : null;
  if (!geo || (own && !ck)) {
    const parts = [], m = new THREE.Matrix4(), spin = own ? [] : null, pivot = own ? new THREE.Matrix4() : null, clus = own ? [] : null;
    for (const [k, f] of list) {
      m.makeTranslation(f.x, f.y, f.z);
      seatParts(f.rec || 0, parts, m, k, /^p[12]/.test(k));
      if (k === "d") wheelParts(f.rec || 0, parts, m, spin, pivot, clus);
    }
    geo = colorMerge(parts);
    if (own) { ck = { geo: colorMerge(spin), cgeo: colorMerge(clus), pivot }; ck.geo.userData.shared = ck.cgeo.userData.shared = true; GEO.set(key + "|wheel", ck); }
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
  if (own) cockpit(v, ck);
}
// your own car's moving parts: the steering wheel (turns about its column) and the two dial needles
let needleGeo;
function cockpit(v, ck) {
  const wheel = new THREE.Group(), dials = new THREE.Group();
  ck.pivot.decompose(wheel.position, wheel.quaternion, wheel.scale);
  dials.position.copy(wheel.position); dials.quaternion.copy(wheel.quaternion);
  const rim = new THREE.Mesh(ck.geo, interiorMat); rim.userData.noFit = true; wheel.add(rim);
  const binn = new THREE.Mesh(ck.cgeo, interiorMat); binn.userData.noFit = true; dials.add(binn);
  if (!needleGeo) {   // orange through vertex colours on the interior material: no extra shader to compile on first entry
    needleGeo = new THREE.BoxGeometry(0.0045, 0.034, 0.003).translate(0, 0.013, 0);
    const c = new THREE.Color(0xff7a1a), n = needleGeo.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    needleGeo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    needleGeo.userData.shared = true;
  }
  const needles = DIALS.map((x) => {
    const n = new THREE.Mesh(needleGeo, interiorMat);
    n.position.set(x, DIAL_Y, 0.039); n.userData.noFit = true; dials.add(n);
    return n;
  });
  wheel.userData.noFit = dials.userData.noFit = true;
  v.body.add(wheel, dials);
  v.cockpit = { wheel, dials, rim, binn, needles, spd: 0, rpm: 0.1, home: ck.pivot, eyeDy: null };
}
// first person, worked out once per car: in a shaped car the body under the glass is solid up to the belt line, so
// the true wheel (placed for the seated driver, who sits low) is buried. Bring the wheel and dials up just far enough
// that their top shows above that line in front of you, and lift your eyes if the seat put them at the belt line.
// eye: your eyes (body frame). Returns how far to lift the eyes (body frame, metres).
const _r = new THREE.Raycaster(), _o = new THREE.Vector3(), _d = new THREE.Vector3(), _inv = new THREE.Matrix4();
export function fpSetup(v, eye, skip) {
  const ck = v.cockpit;
  if (!ck) return 0;
  if (ck.eyeDy !== null) return ck.eyeDy;
  const solid = [];
  v.body.updateMatrixWorld(true);
  v.body.traverse((o) => {
    if (!o.isMesh || o.userData.fpInner || o === v.interior || o === ck.rim || o === ck.binn || ck.needles.includes(o) || (v.winBacks && v.winBacks.includes(o))) return;
    for (let p = o; p; p = p.parent) if (p === skip) return;
    solid.push(o);
  });
  const glass = (h) => { const mt = Array.isArray(h.object.material) ? h.object.material[h.face.materialIndex] : h.object.material; return mt.transparent && mt.opacity < 0.95; };
  _inv.copy(v.body.matrixWorld).invert();
  // the surface (not glass) below a point of the body frame, and the roof above it
  const cast = (x, y, z, up) => {
    _o.set(x, y, z).applyMatrix4(v.body.matrixWorld);
    _d.set(0, up ? 1 : -1, 0).transformDirection(v.body.matrixWorld);
    _r.set(_o, _d); _r.far = 3;
    const h = _r.intersectObjects(solid, false).find((x) => !glass(x));
    return h ? h.point.applyMatrix4(_inv).y : up ? y + 3 : y - 3;
  };
  // looking straight ahead from a height: is the first thing in front the windscreen? (the glass is one-sided,
  // facing out, so count it from inside too while we look)
  const sides = new Map();
  for (const o of solid) for (const mt of [].concat(o.material)) if (mt.transparent && !sides.has(mt)) { sides.set(mt, mt.side); mt.side = THREE.DoubleSide; }
  const seesOut = (y) => {
    _o.set(eye.x, y, eye.z).applyMatrix4(v.body.matrixWorld);
    _d.set(0, 0, 1).transformDirection(v.body.matrixWorld);
    _r.set(_o, _d); _r.far = 4;
    const h = _r.intersectObjects(solid, false)[0];
    return !!h && glass(h);
  };
  const deck = cast(eye.x, eye.y, eye.z, false), roof = cast(eye.x, eye.y, eye.z, true);
  let want = Math.max(eye.y, deck + 0.2);
  want = Math.min(want, roof - 0.12);
  if (roof - deck < 0.29) want = (deck + roof) / 2;
  // a tall cab can seat you below its windscreen: sit up until you see out through it
  if (!seesOut(want)) for (let y = want; y < roof - 0.12; y += 0.03) if (seesOut(y)) { want = Math.min(y + 0.1, roof - 0.15); break; }
  for (const [mt, sd] of sides) mt.side = sd;
  ck.eyeDy = Math.max(0, want - eye.y);
  // the wheel: its centre a little under the surface in front of you, so the top half and the dials show
  const p = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  ck.home.decompose(p, q, sc);
  const sill = cast(p.x, eye.y + ck.eyeDy, p.z, false);
  const y0 = p.y;
  if (ck.eyeDy > 0.05) { ck.wheel.position.y += ck.eyeDy; ck.dials.position.y += ck.eyeDy; p.y += ck.eyeDy; }   // sat up: the wheel comes up with you
  if (sill > p.y - 0.03) {
    const lift = sill - 0.03 - p.y;
    ck.wheel.position.y += lift; ck.dials.position.y += lift;
  }
  // The luxury sedan has a low windscreen. Drop the column and its instruments together.
  if (v.cm?.key === "luxury") { ck.wheel.position.y -= 0.022; ck.dials.position.y -= 0.022; }
  // and once moved it has to stay inside the car (where it was, check:fit already proves that): where the windscreen
  // leans in over it, bring it back toward you
  const moved = ck.wheel.position.y - y0 > 0.001;
  for (let i = 0; i < 10 && moved && pointsOutside(v, cockpitPoints(ck)).length; i++) { ck.wheel.position.z -= 0.025; ck.dials.position.z -= 0.025; }
  // from a high seat you look down through the wheel steeply and its rim can hide the dials: raise them (up the
  // column's tilt) until you see both over the rim's inner edge, as long as they stay inside the car
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(ck.dials.quaternion);
  const eyeW = new THREE.Vector3(eye.x, eye.y + ck.eyeDy, eye.z).applyMatrix4(v.body.matrixWorld);
  const seen = () => {
    v.body.updateMatrixWorld(true);
    return ck.needles.every((n) => {
      const c = new THREE.Vector3(0, 0.005, 0).applyMatrix4(n.matrixWorld);
      _r.set(eyeW, _d.copy(c).sub(eyeW).normalize()); _r.far = c.distanceTo(eyeW);
      return !_r.intersectObject(ck.rim, false).length;
    });
  };
  const base = ck.dials.position.clone();
  for (let k = 1; k <= 8 && !seen(); k++) {
    ck.dials.position.copy(base).addScaledVector(up, 0.02 * k);
    ck.dials.updateMatrix();
    if (pointsOutside(v, cockpitPoints(ck)).length) { ck.dials.position.copy(base); break; }
  }
  v.body.updateMatrixWorld(true);
  return ck.eyeDy;
}
// the wheel's and dials' outline, in the body frame: points round the rim's outer edge and the binnacle's
// corners (few points, so the one-time setup stays quick; check:cockpit tests every vertex)
export function cockpitPoints(ck) {
  const out = [];
  ck.wheel.updateMatrix(); ck.dials.updateMatrix();
  for (let i = 0; i < 16; i++) {   // the rim tube: its outer edge and both faces, with a few mm to spare
    const a = (i / 16) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
    for (const [r, z] of [[0.185, 0], [0.166, 0.02], [0.166, -0.02]]) out.push(new THREE.Vector3(c * r, sn * r, z).applyMatrix4(ck.wheel.matrix));
  }
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; out.push(new THREE.Vector3(Math.cos(a) * 0.04, Math.sin(a) * 0.04, 0.135).applyMatrix4(ck.wheel.matrix)); }   // end of the column
  ck.binn.geometry.computeBoundingBox();
  const b = ck.binn.geometry.boundingBox;
  const e = 0.003;
  for (let k = 0; k < 8; k++) out.push(new THREE.Vector3(k & 1 ? b.max.x + e : b.min.x - e, k & 2 ? b.max.y + e : b.min.y - e, k & 4 ? b.max.z + e : b.min.z - e).applyMatrix4(ck.dials.matrix));
  return out;
}
// needles sweep from lower left (-135 degrees) clockwise, as the driver sees them, to lower right
const SWEEP0 = -2.36, SWEEP = 4.72;
export const WHEEL_TURN = 2.4;   // steering wheel angle (radians) at full steering lock
export function stepCockpit(v, dt) {
  const ck = v.cockpit;
  if (!ck) return;
  ck.rim.rotation.z = -(v.steer || 0) * WHEEL_TURN;   // v.steer < 0 is right: clockwise as the driver sees it
  const sp = Math.abs(v.vel.x * Math.sin(v.heading) + v.vel.z * Math.cos(v.heading));
  const max = (v.spec && v.spec.maxSpd) || 60;
  const e = voices && voices.engine && v === car ? voices.engine.rpm : Math.min(1, 0.12 + sp / max);
  const k = Math.min(1, dt * 10);
  ck.spd += (Math.min(1, sp / (max * 1.15)) - ck.spd) * k;
  ck.rpm += (Math.min(1, Math.max(0, e)) - ck.rpm) * k;
  ck.needles[0].rotation.z = SWEEP0 + SWEEP * ck.spd;
  ck.needles[1].rotation.z = SWEEP0 + SWEEP * ck.rpm;
}
// a few cars a frame: cheap cache look-ups only
let turn = 0;
export function stepInteriors(dt = 1 / 60) {
  const n = vehicles.length;
  if (!n) return;
  for (let i = 0; i < Math.min(3, n); i++) furnish(vehicles[turn++ % n]);
  if (car) { furnish(car); stepCockpit(car, dt); }
}
// First person (Dec 14, "car interior view fix the bug"): the car's body, roof and pillars are drawn one-sided, facing
// out, so from the driver's seat the roof, the A-pillars and the door tops vanish and the mirrors float in the air.
// In first person your own car gets the inside of those panels drawn too, in a dark trim colour (back faces only,
// sharing the panels' geometry, so dents carry over). Built once per car, shown only while you look from the seat.
let innerMat = null, skipMat = null;
export function fpInner(v, on) {
  // only shaped cars with a glasshouse (v.form, not oneBox): a boxy cab (truck, bus) or a one-box van is a solid painted
  // body with window panes laid over it, so its inside would cover the windows; from inside it already reads as glass
  if (!v || !v.body || !v.form || v.oneBox) return;
  if (on && !v.fpInner) {
    innerMat ||= new THREE.MeshStandardMaterial({ color: 0x1c1e23, roughness: 0.92, metalness: 0, side: THREE.BackSide });
    skipMat ||= new THREE.MeshBasicMaterial({ visible: false });
    const ck = v.cockpit, list = [];
    // people are never copied (Dec 15, "pov glitch"): the driver, or a friend in the seat beside you, sits inside the
    // car's body when this is built, and a copy of a skinned body is drawn unbent, standing up round your eyes
    const walk = (o) => { if (o.userData.isRig || o.isSkinnedMesh) return; visit(o); for (const c of o.children) walk(c); };
    const visit = (o) => {
      if (!o.isMesh || o.userData.noFit || o.userData.fpInner || o === v.interior) return;
      if (ck && (o === ck.rim || o === ck.binn || ck.needles.includes(o))) return;
      const mats = [].concat(o.material);
      const solid = (mt) => mt && !mt.transparent && mt.type !== "MeshBasicMaterial" && !(mt.emissiveIntensity > 0.5 && mt.emissive && mt.emissive.getHex());
      if (!mats.some(solid)) return;
      list.push([o, Array.isArray(o.material) ? o.material.map((mt) => (solid(mt) ? innerMat : skipMat)) : innerMat]);
    };
    walk(v.body);
    v.fpInner = [];
    for (const [o, mt] of list) {
      const m = new THREE.Mesh(o.geometry, mt);
      m.userData.fpInner = true; m.userData.noFit = true; m.castShadow = false; m.receiveShadow = false;
      o.add(m); v.fpInner.push(m);
    }
  }
  if (v.fpInner) for (const m of v.fpInner) m.visible = on;
}
