// R15.6 hands that grip the gun: while a gun is in the hand, the gun hand closes into a fist round the grip
// (palm on the outside of the grip, three fingers wrapped round the front, the index finger curled onto the
// trigger, the thumb over the top on the far side), and the other hand, when it is on the gun, cups the
// foregrip from below (fingers up the far side, thumb along the near side) or, on a pistol, wraps over the gun
// hand's fingers.
// The hands are built here in code (tubes along curved paths, rounded palms; three r128 has no capsule) once per
// gun from a few numbers about its grip, and ride on the gun itself, so they always sit on it: in first and
// third person, aiming, walking, shooting and swapping. The body's own hand hides meanwhile (NEW and classic: the
// hand piece; BASE: its hand bone shrinks to the wrist), and comes back the moment the gun is put away or the
// other hand leaves the gun (reloads, pumps, bolts, one-handed holds).
// placeGun() puts the gun in the hand so the fist's wrist meets the end of the forearm (fp-aim.js calls it).
import * as THREE from "three";

// each gun's grip, in gun space (barrel -y, top +z, origin at the top of the grip): centre of the grip's top
// (y, z), half depth (front to back), half width, slant back from upright (rad), and where the other hand
// goes (gun y; "pistol" = over the gun hand)
const GRIPS = {
  pistol:   { y: 0.022, z: -0.004, d: 0.026, w: 0.018, tilt: 0.22, sup: "pistol" },
  revolver: { y: -0.004, z: -0.012, d: 0.022, w: 0.015, tilt: 0.42, sup: "pistol" },
  smg:      { y: 0.022, z: -0.016, d: 0.026, w: 0.017, tilt: 0.12 },
  rifle:    { y: 0.026, z: -0.006, d: 0.023, w: 0.013, tilt: 0.38 },
  sniper:   { y: 0.034, z: -0.008, d: 0.027, w: 0.018, tilt: 0.34 },
  shotgun:  { y: 0.034, z: 0.006, d: 0.028, w: 0.018, tilt: 0.9 },
  rpg:      { y: 0.02, z: -0.03, d: 0.024, w: 0.016, tilt: 0.15 },
};
export const gripSpec = (id) => GRIPS[id] || null;

// ---------------------------------------------------------------- shapes
// a tube along points with a radius at each point, closed with rounded ends (rings shrink to a point)
function tube(pts, rad, seg = 10) {
  const n = pts.length, T = [], N = [], B = [];
  for (let i = 0; i < n; i++) T.push(pts[Math.min(n - 1, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize());
  // parallel-transported frames
  let nv = Math.abs(T[0].z) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
  nv = nv.sub(T[0].clone().multiplyScalar(nv.dot(T[0]))).normalize();
  for (let i = 0; i < n; i++) {
    if (i > 0) { nv = nv.sub(T[i].clone().multiplyScalar(nv.dot(T[i]))).normalize(); }
    N.push(nv.clone()); B.push(T[i].clone().cross(nv).normalize());
  }
  const pos = [], idx = [];
  const ring = (c, nn, bb, r) => { const s = pos.length / 3; for (let k = 0; k < seg; k++) { const a = k / seg * Math.PI * 2; pos.push(c.x + (nn.x * Math.cos(a) + bb.x * Math.sin(a)) * r, c.y + (nn.y * Math.cos(a) + bb.y * Math.sin(a)) * r, c.z + (nn.z * Math.cos(a) + bb.z * Math.sin(a)) * r); } return s; };
  const rings = [];
  const CAP = 3;
  for (let k = CAP; k >= 1; k--) {   // start cap
    const a = k / CAP * Math.PI / 2;
    rings.push(ring(pts[0].clone().addScaledVector(T[0], -Math.sin(a) * rad[0]), N[0], B[0], Math.cos(a) * rad[0] + 1e-5));
  }
  for (let i = 0; i < n; i++) rings.push(ring(pts[i], N[i], B[i], rad[i]));
  for (let k = 1; k <= CAP; k++) {   // end cap
    const a = k / CAP * Math.PI / 2;
    rings.push(ring(pts[n - 1].clone().addScaledVector(T[n - 1], Math.sin(a) * rad[n - 1]), N[n - 1], B[n - 1], Math.cos(a) * rad[n - 1] + 1e-5));
  }
  for (let j = 0; j + 1 < rings.length; j++) for (let k = 0; k < seg; k++) {
    const a = rings[j] + k, b = rings[j] + (k + 1) % seg, c = rings[j + 1] + k, d = rings[j + 1] + (k + 1) % seg;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}
// a rounded box (superellipsoid): centre, half sizes, roundness (2 = ellipsoid, higher = boxier)
function blob(c, h, e = 3, rot) {
  const g = new THREE.SphereGeometry(1, 14, 10), p = g.attributes.position, v = new THREE.Vector3();
  const f = (x) => Math.sign(x) * Math.pow(Math.abs(x), 2 / e);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    v.set(f(v.x) * h[0], f(v.y) * h[1], f(v.z) * h[2]);
    if (rot) v.applyEuler(rot);
    p.setXYZ(i, v.x + c[0], v.y + c[1], v.z + c[2]);
  }
  return g.toNonIndexed ? g : g;
}
function merge(geos) {
  const pos = [], idx = [];
  for (const g of geos) {
    const s = pos.length / 3, p = g.attributes.position;
    for (let i = 0; i < p.count; i++) pos.push(p.getX(i), p.getY(i), p.getZ(i));
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + s);
    else for (let i = 0; i < p.count; i++) idx.push(i + s);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
function shade(g, tone) {   // a flat skin tone for vertex-coloured skin materials (the creases a touch darker)
  const n = g.attributes.position.count, c = new Float32Array(n * 3).fill(tone);
  g.setAttribute("color", new THREE.BufferAttribute(c, 3));
  return g;
}
// radius along a finger: knuckle bumps at the joints, a slimmer tip
function fingerRad(r, n, joints = [0.42, 0.72]) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const s = i / (n - 1);
    let k = 1.02 - 0.16 * s;
    for (const j of joints) k += 0.07 * Math.exp(-(((s - j) / 0.07) ** 2));
    out.push(r * k);
  }
  return out;
}
// points round an ellipse (half axes ax, ay, in the x-y plane at height z) from angle a0, for a length len
function wrap(ax, ay, z0, z1, a0, len, lead, n = 16) {
  const pts = [];
  // a short straight lead from the knuckle first (the finger's first bone runs along the palm's edge)
  const p0 = new THREE.Vector3(ax * Math.cos(a0), ay * Math.sin(a0), z0);
  const t0 = new THREE.Vector3(-ax * Math.sin(a0), ay * Math.cos(a0), 0).normalize();
  if (lead > 0) { pts.push(p0.clone().addScaledVector(t0, -lead)); }
  let a = a0, s = 0;
  pts.push(p0.clone());
  const step = (len - lead) / n;
  for (let i = 0; i < n; i++) {
    // advance the angle by arc length
    const da = step / Math.hypot(ax * Math.sin(a), ay * Math.cos(a));
    a += da; s += step;
    pts.push(new THREE.Vector3(ax * Math.cos(a), ay * Math.sin(a), z0 + (z1 - z0) * (s / (len - lead))));
  }
  return pts;
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function curve(points, n = 14) { return new THREE.CatmullRomCurve3(points).getPoints(n); }

// the gun hand round a grip, in grip space (grip top at the origin, grip running down -z, front -y, the palm on
// the -x side). Returns { geo, wrist } (the wrist end in grip space)
function fistGeo(G) {
  const w = G.w, d = G.d, parts = [];
  const px = -(w + 0.012);
  // palm and back of the hand: along the side of the grip, wrist at the back, knuckles at the front
  parts.push(blob([px, 0.012, -0.04], [0.0125, 0.047, 0.041], 3.2));
  // the heel of the hand under the thumb and the outer edge (fills the side of the grip)
  parts.push(blob([px * 0.82, d * 0.7, -0.018], [0.012, 0.022, 0.018], 2.4));
  parts.push(blob([px * 0.9, d * 0.55, -0.07], [0.011, 0.02, 0.014], 2.4));
  // middle, ring and little fingers wrapped round the front of the grip
  const F = [[-0.033, 0.0098, 0.09], [-0.051, 0.0092, 0.085], [-0.068, 0.0082, 0.068]];
  for (const [z, r, len] of F) {
    const a0 = Math.atan2(-0.62 * d / (d + r), -(w + r) / (w + r)) ;   // the knuckle, on the palm side near the front
    const pts = wrap(w + r * 1.02, d + r * 1.02, z, z - 0.004, a0, len, 0.012);
    parts.push(tube(pts, fingerRad(r, pts.length), 9));
  }
  // the index finger: out along the frame, then curled onto the trigger
  {
    const r = 0.0095, z = -0.013, kx = -(w + r), ky = -d * 0.62;
    const pts = curve([V(kx, ky + 0.012, z), V(kx, ky, z), V(kx * 0.95, ky - 0.024, z + 0.001), V(kx * 0.45, ky - 0.042, z - 0.002), V(-0.001, ky - 0.044, z - 0.006)], 14);
    parts.push(tube(pts, fingerRad(r, pts.length, [0.45, 0.78]), 9));
  }
  // the thumb: from the heel of the hand over the back of the grip, down the far side, tip forward
  {
    const pts = curve([V(px * 0.9, d * 0.9, -0.022), V(-w * 0.2, d + 0.012, -0.004), V(w + 0.009, d * 0.35, -0.006), V(w + 0.01, -d * 0.35, -0.012)], 14);
    const rad = pts.map((_, i) => 0.0122 - 0.0028 * i / (pts.length - 1));
    parts.push(tube(pts, rad, 9));
  }
  // the wrist: back from the palm, ending in a round plug as wide as the forearm's end (it bends there)
  parts.push(tube([V(px * 0.9, 0.05, -0.04), V(px * 0.6, 0.085, -0.036)], [0.027, 0.031], 12));
  parts.push(blob([px * 0.6, 0.085, -0.036], [0.035, 0.035, 0.035], 2));
  return { geo: merge(parts), wrist: V(px * 0.6, 0.085, -0.036) };
}
// the other hand round a pistol: over the gun hand's fingers (palm on the +x side, fingers round the front to
// the -x side under the trigger guard, thumb forward along the frame)
function supPistolGeo(G) {
  const w = G.w + 0.02, d = G.d + 0.014, parts = [];
  const px = w + 0.011;
  parts.push(blob([px, 0.006, -0.05], [0.0125, 0.046, 0.04], 3.2));
  const F = [[-0.022, 0.0098, 0.095], [-0.04, 0.0095, 0.095], [-0.058, 0.009, 0.085], [-0.074, 0.008, 0.07]];
  for (const [z, r, len] of F) {
    // mirrored wrap: from the +x side round the front (-y) to -x
    const a0 = Math.atan2(0.6 * d / (d + r), 1);
    const pts = wrap(w + r, d + r, z, z - 0.004, a0, len, 0.012);
    // wrap() goes counter-clockwise (toward +y from +x): mirror y to go round the front
    for (const p of pts) p.y = -p.y;
    parts.push(tube(pts, fingerRad(r, pts.length), 9));
  }
  const pts = curve([V(px * 0.95, d * 0.4, -0.02), V(px * 0.95, -d * 0.2, -0.006), V(G.w + 0.012, -d - 0.02, 0.002)], 12);
  parts.push(tube(pts, pts.map((_, i) => 0.012 - 0.003 * i / (pts.length - 1)), 9));
  parts.push(tube([V(px * 0.95, 0.045, -0.05), V(px * 1.1, 0.08, -0.055)], [0.026, 0.03], 12));
  parts.push(blob([px * 1.1, 0.08, -0.055], [0.034, 0.034, 0.034], 2));
  return { geo: merge(parts), wrist: V(px * 1.1, 0.08, -0.055) };
}
// the other hand under a foregrip, in "guard space": origin on the underside of the gun, barrel along -y, up +z;
// palm under, fingers up the -x side, thumb along the +x side
function cupGeo() {
  const parts = [], rh = 0.021, C = 0.021;   // the foregrip taken as round, centre rh above the underside
  parts.push(blob([0.004, 0.006, -0.015], [0.03, 0.042, 0.0145], 3, new THREE.Euler(0, 0, -0.5)));
  const F = [[-0.026, 0.0095, 0.052], [-0.008, 0.0098, 0.056], [0.01, 0.0092, 0.052], [0.026, 0.0082, 0.042]];
  for (const [y, r, len] of F) {
    // round the foregrip in the x-z plane: from under it, up the -x side
    const pts = [];
    let a = -Math.PI / 2 - 0.2, s = 0;
    const R = rh + r;
    const n = 14, step = len / n;
    pts.push(V(Math.cos(a) * R + 0.012, y + 0.002, Math.sin(a) * R + C));
    pts.push(V(Math.cos(a) * R, y, Math.sin(a) * R + C));
    for (let i = 0; i < n; i++) { a -= step / R; s += step; pts.push(V(Math.cos(a) * R, y - s * 0.08, Math.sin(a) * R + C)); }
    parts.push(tube(pts, fingerRad(r, pts.length), 9));
  }
  const pts = curve([V(0.03, 0.03, -0.01), V(0.032, 0.0, 0.008), V(0.027, -0.04, 0.02)], 12);
  parts.push(tube(pts, pts.map((_, i) => 0.012 - 0.003 * i / (pts.length - 1)), 9));
  parts.push(tube([V(0.03, 0.04, -0.016), V(0.052, 0.07, -0.026)], [0.025, 0.027], 12));
  return { geo: merge(parts), wrist: V(0.052, 0.07, -0.026) };
}

// grip space → gun space
function gripMatrix(G) {
  return new THREE.Matrix4().compose(V(0, G.y, G.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(-G.tilt, 0, 0)), V(1, 1, 1));
}
const BUILT = {};
function built(id) {
  if (BUILT[id]) return BUILT[id];
  const G = GRIPS[id];
  if (!G) return null;
  const M = gripMatrix(G);
  const f = fistGeo(G);
  f.geo.applyMatrix4(M); f.wrist.applyMatrix4(M);
  let sup = null;
  if (G.sup === "pistol") { sup = supPistolGeo(G); sup.geo.applyMatrix4(M); sup.wrist.applyMatrix4(M); sup.fixed = true; }
  else { sup = cupGeo(); sup.fixed = false; }
  return (BUILT[id] = { fist: f, sup });
}
export const fistWrist = (id) => { const b = built(id); return b ? b.fist.wrist : null; };

// ---------------------------------------------------------------- per rig
// the gun group's place in the forearm so the fist's wrist meets the end of the forearm (forearm space wrist
// at y -0.2; the old palm point was y -0.25): turning the gun bends it at the wrist
const _w = new THREE.Vector3();
export function gunOffset(id, out) {   // gun origin from the palm point (0,-0.25,0), in gun space
  const wr = fistWrist(id);
  if (!wr) return out.set(0, 0, 0);
  return out.set(0, 0.05, 0).sub(wr);
}
export function placeGun(gunGroup, id) {   // third person: pivot at the wrist
  const wr = fistWrist(id);
  if (!wr) { gunGroup.position.set(0, -0.25, 0); return; }
  _w.copy(wr).applyQuaternion(gunGroup.quaternion);
  gunGroup.position.set(0, -0.2, 0).sub(_w);
}

const ST = new WeakMap();
function stateOf(rig, gunGroup) {
  let s = ST.get(rig);
  if (s) return s;
  const mat = new THREE.MeshStandardMaterial({ color: 0xd9a878, roughness: 0.7 });
  const fist = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  fist.name = "grip-fist"; fist.castShadow = true; fist.visible = false;
  const sup = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  sup.name = "grip-support"; sup.castShadow = true; sup.visible = false;
  gunGroup.add(fist); gunGroup.add(sup);
  // the wrist between the support cup and the forearm (it follows the forearm each frame)
  const link = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, 1, 12, 1, true).translate(0, 0.5, 0), mat);
  link.name = "grip-link"; link.visible = false;
  gunGroup.add(link);
  s = { fist, sup, link, mat, id: null, geos: {}, on: false, supOn: false, base: null };
  ST.set(rig, s);
  return s;
}
function skinOf(rig) {   // the material the body's hands wear now (BASE: its skin), for colour and vertex tone
  if (rig.base && rig.base.mesh && rig.base.mesh.visible) return { mat: rig.base.mats[0], tone: 0.92 };
  const h = rig.partsL && rig.partsL.hand;
  if (!h) return null;
  let tone = 1;
  const c = h.geometry.attributes.color;
  if (c && h.material.vertexColors) {   // match the baked shading's average
    let sum = 0; for (let i = 0; i < c.count; i += 7) sum += c.getX(i) + c.getY(i) + c.getZ(i);
    tone = sum / (Math.ceil(c.count / 7) * 3);
  }
  return { mat: h.material, tone };
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0);
const _mi = new THREE.Matrix4();
/**
 * Each frame, after the arms and the gun are posed. rig: the person's rig; gunGroup: the group in its gun hand;
 * model: the gun model in the hand (visible) or null; id: the gun's id; support: is the other hand meant to be
 * on the gun now (not reloading, not one-handed); under(y): the gun's underside height at gun y.
 */
export function stepGripHands(rig, gunGroup, model, id, support, under) {
  const s = stateOf(rig, gunGroup);
  const B = built(id);
  const on = !!(model && B && model.visible && model.parent === gunGroup && gunGroup.visible);
  const sk = on ? skinOf(rig) : null;
  if (on && sk) {
    if (s.id !== id || s.tone !== sk.tone) {
      s.id = id; s.tone = sk.tone;
      s.fist.geometry = shade(B.fist.geo.clone(), sk.tone);
      s.sup.geometry = shade(B.sup.geo.clone(), sk.tone);
    }
    s.mat.color.copy(sk.mat.color);
    if (sk.mat.vertexColors !== s.mat.vertexColors) { s.mat.vertexColors = !!sk.mat.vertexColors; s.mat.needsUpdate = true; }
    s.mat.roughness = sk.mat.roughness ?? 0.7;
  }
  const fistOn = on && !!sk;
  s.fist.visible = fistOn;
  setHand(rig, "L", !fistOn);

  // the other hand: on the gun when it's meant to be and its palm is close to the gun
  let supOn = false;
  if (fistOn && support) {
    rig.foreR.updateWorldMatrix(true, false);
    gunGroup.updateWorldMatrix(true, false);
    _mi.copy(gunGroup.matrixWorld).invert();
    rig.foreR.localToWorld(_a.set(0, -0.25, 0)).applyMatrix4(_mi);   // the palm, in gun space
    rig.foreR.localToWorld(_b.set(0, -0.2, 0)).applyMatrix4(_mi);    // the wrist, in gun space
    if (B.sup.fixed) {
      s.sup.position.set(0, 0, 0); s.sup.quaternion.identity();
      s.supD = _b.distanceTo(B.sup.wrist); supOn = s.supD < 0.09;
      _c.copy(B.sup.wrist);
    } else {
      // under the gun at the palm's place along it
      // (only under a foregrip or barrel: a hand under a magazine or a stock keeps its own open shape)
      const y = Math.min(-0.02, _a.y), z = under(y);
      s.sup.position.set(0, y, z); s.sup.quaternion.identity();
      _c.copy(B.sup.wrist).add(s.sup.position);
      s.supD = _a.distanceTo(s.sup.position);
      s.supOnGuard = z > -0.065;
      supOn = s.supOnGuard && s.supD < (id === "rpg" ? 0.16 : 0.1);
    }
    if (supOn) {   // the wrist from the cup to the end of the forearm
      _b.sub(_c);
      const len = _b.length();
      if (len > 0.004) {
        s.link.visible = true;
        s.link.position.copy(_c);
        s.link.quaternion.setFromUnitVectors(_up, _b.multiplyScalar(1 / len));
        s.link.scale.set(1, len + 0.01, 1);
      } else s.link.visible = false;
    }
  }
  s.sup.visible = supOn;
  if (!supOn) s.link.visible = false;
  setHand(rig, "R", !supOn);
  s.on = fistOn; s.supOn = supOn;
  return s;
}
// show or hide the body's own hand (BASE: shrink the hand bone to the wrist)
function setHand(rig, side, show) {
  const h = rig["parts" + side] && rig["parts" + side].hand;
  if (h && !show) { h.visible = false; h.userData.gripHidden = true; }
  else if (h && h.userData.gripHidden) { h.visible = true; h.userData.gripHidden = false; }
  const bone = rig.base && rig.base.B && rig.base.B["hand" + side];
  if (bone) { const k = show ? 1 : 0.001; if (bone.scale.x !== k) bone.scale.setScalar(k); }
}
export function gripState(rig) { return ST.get(rig) || null; }
