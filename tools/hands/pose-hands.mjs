// R15.6 (Sir: "take inspiration from online models ... use artifacts"): the hands that hold the guns are a real,
// rigged hand model posed onto each gun, not shapes built in code. Source: the "generic-hand" models from the WebXR
// Input Profiles assets (Amazon, MIT licence; see assets/models/CREDITS-weapons.md), copied to assets/models/hands/.
// Each finger is curled joint by joint until it meets the gun (the way VR grab poses are made), the index finger is
// laid on the trigger, the thumb wraps the far side. The posed meshes are baked in the gun's grip space and written to
// src/game/models/hands.js (int16 positions at 0.1 mm, uint16 indices, base64), read by src/game/grip-hands.js.
//   node tools/hands/pose-hands.mjs
import { readFileSync, writeFileSync } from "node:fs";
import * as THREE from "three";

const DIR = new URL("../../assets/models/hands/", import.meta.url);
function loadHand(file) {
  const b = readFileSync(new URL(file, DIR)), jl = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + jl).toString());
  const bin = b.subarray(20 + jl + 8, 20 + jl + 8 + b.readUInt32LE(20 + jl));
  const N = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
  const acc = (i) => {
    const a = j.accessors[i], bv = j.bufferViews[a.bufferView], n = N[a.type];
    const T = { 5126: [4, "readFloatLE"], 5125: [4, "readUInt32LE"], 5123: [2, "readUInt16LE"], 5121: [1, "readUInt8"] }[a.componentType];
    const st = bv.byteStride || n * T[0], off = (bv.byteOffset || 0) + (a.byteOffset || 0), out = new Array(a.count * n);
    for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = bin[T[1]](off + k * st + c * T[0]);
    return out;
  };
  const mi = j.nodes.findIndex((n) => n.mesh != null), prim = j.meshes[j.nodes[mi].mesh].primitives[0];
  const skin = j.skins[j.nodes[mi].skin];
  const joint = {}, rest = {};
  skin.joints.forEach((ni, k) => {
    const n = j.nodes[ni];
    joint[n.name] = k;
    rest[n.name] = new THREE.Vector3(...(n.translation || [0, 0, 0]));
  });
  return { pos: acc(prim.attributes.POSITION), J: acc(prim.attributes.JOINTS_0), W: acc(prim.attributes.WEIGHTS_0), idx: acc(prim.indices), joint, rest, n: skin.joints.length };
}

const FING = ["index-finger", "middle-finger", "ring-finger", "pinky-finger"];
const SEG = ["phalanx-proximal", "phalanx-intermediate", "phalanx-distal", "tip"];
const TH = ["thumb-metacarpal", "thumb-phalanx-proximal", "thumb-phalanx-distal", "thumb-tip"];
const RAD = [0.0095, 0.0085, 0.0075];   // finger thickness (half), proximal to distal

// a posed hand: per joint a matrix (hand space, rest -> posed). Chains bend about their own joints.
function poser(H, palmN) {
  const M = Array.from({ length: H.n }, () => new THREE.Matrix4());
  const rotAbout = (p, axis, a) => new THREE.Matrix4().makeTranslation(p.x, p.y, p.z)
    .multiply(new THREE.Matrix4().makeRotationAxis(axis, a)).multiply(new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));
  // the axis a joint bends about: across the finger, so the tip goes toward the palm
  const axisOf = (names, i) => {
    const d = H.rest[names[i + 1]].clone().sub(H.rest[names[i]]).normalize();
    return d.cross(palmN).normalize();
  };
  // chain: names[0..3] joints (the last is the tip), angles per bending joint, extra: a matrix the whole chain moves by
  function chain(names, ang, base = new THREE.Matrix4(), axes = null) {
    let B = base.clone();
    const out = [];
    for (let i = 0; i < names.length; i++) {
      if (i < ang.length) B = B.clone().multiply(rotAbout(H.rest[names[i]], axes ? axes[i] : axisOf(names, i), ang[i]));
      M[H.joint[names[i]]] = B;
      out.push(B);
    }
    return out;
  }
  // points along a chain (posed), with their thickness, for the collision test
  function samples(names, mats, from = 0) {
    const pts = [];
    for (let i = from; i < names.length - 1; i++) {
      const a = H.rest[names[i]].clone().applyMatrix4(mats[i]), b = H.rest[names[i + 1]].clone().applyMatrix4(mats[i]);
      for (let k = 1; k <= 4; k++) pts.push([a.clone().lerp(b, k / 4), RAD[Math.min(2, i)]]);
    }
    return pts;
  }
  function skinned() {
    const out = new Float32Array(H.pos.length), v = new THREE.Vector3(), s = new THREE.Vector3();
    for (let i = 0; i < H.pos.length / 3; i++) {
      v.set(H.pos[i * 3], H.pos[i * 3 + 1], H.pos[i * 3 + 2]);
      let x = 0, y = 0, z = 0, wt = 0;
      for (let k = 0; k < 4; k++) {
        const w = H.W[i * 4 + k];
        if (w <= 0) continue;
        s.copy(v).applyMatrix4(M[H.J[i * 4 + k]]);
        x += s.x * w; y += s.y * w; z += s.z * w; wt += w;
      }
      out[i * 3] = x / wt; out[i * 3 + 1] = y / wt; out[i * 3 + 2] = z / wt;
    }
    return out;
  }
  return { M, chain, samples, axisOf, skinned };
}

// curl a chain until it meets the obstacle (sdf in target space; place: hand -> target): first all its joints
// together (the way a hand closes), then each joint on from the knuckle out, until that part touches. A touch is
// the finger's surface reaching the obstacle (the finger may start a little sunk in: only going deeper counts).
const SINK = 0.6;   // of the finger's half thickness: how far a finger may press into the grip (soft skin)
function curl(P, names, place, sdf, max, base, axes, ratio = [1, 1.15, 0.8]) {
  const depth = (ang, from) => {
    const mats = P.chain(names, ang, base, axes);
    let d = Infinity;
    for (const [p, r] of P.samples(names, mats, from)) d = Math.min(d, sdf(p.clone().applyMatrix4(place)) - r * SINK);
    return d;
  };
  const n = max.length, d0 = Math.min(0, depth(new Array(n).fill(0), 0));
  let s = 0;
  for (let t = 0; t <= 1.6; t += 0.02) {
    const ang = ratio.slice(0, n).map((k, j) => Math.min(max[j], t * k));
    if (depth(ang, 0) < d0) break;
    s = t;
  }
  const ang = ratio.slice(0, n).map((k, j) => Math.min(max[j], s * k));
  for (let j = 0; j < n; j++) {
    const dj = Math.min(0, depth(ang, j));
    for (let t = ang[j]; t <= max[j]; t += 0.02) {
      const a2 = ang.slice(); a2[j] = t;
      if (depth(a2, j) < dj) break;
      ang[j] = t;
    }
  }
  P.chain(names, ang, base, axes);
  return ang;
}

// the palm: where it lies, from the mesh (the middle of the palm side, between the knuckles and the wrist)
function palmPoint(H, side) {
  const c = H.rest["middle-finger-metacarpal"].clone().lerp(H.rest["middle-finger-phalanx-proximal"], 0.5);
  let best = side > 0 ? -Infinity : Infinity;
  for (let i = 0; i < H.pos.length / 3; i++) {
    const x = H.pos[i * 3], y = H.pos[i * 3 + 1], z = H.pos[i * 3 + 2];
    if (Math.abs(y - c.y) < 0.012 && Math.abs(z - c.z) < 0.012) best = side > 0 ? Math.max(best, x) : Math.min(best, x);
  }
  return new THREE.Vector3(best, c.y, c.z);
}
const basis = (x, y, z) => new THREE.Matrix4().makeBasis(new THREE.Vector3(...x), new THREE.Vector3(...y), new THREE.Vector3(...z));
const ell = (a, b, cx = 0, cy = 0) => (p) => (Math.hypot((p.x - cx) / a, (p.y - cy) / b) - 1) * Math.min(a, b);
const union = (...f) => (p) => Math.min(...f.map((g) => g(p)));
const slab = (f, z0, z1) => (p) => Math.max(f(p), z0 - p.z, p.z - z1);

function pack(H, pos, place) {
  const n = pos.length / 3, v = new THREE.Vector3(), buf = Buffer.alloc(n * 6 + H.idx.length * 2 + 4);
  let o = 0;
  for (let i = 0; i < n; i++) {
    v.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]).applyMatrix4(place);
    for (const c of [v.x, v.y, v.z]) { buf.writeInt16LE(Math.round(c * 10000), o); o += 2; }
  }
  for (const i of H.idx) { buf.writeUInt16LE(i, o); o += 2; }
  return { nv: n, ni: H.idx.length, b64: buf.subarray(0, o).toString("base64") };
}
const r4 = (v) => v.toArray().map((x) => +x.toFixed(4));

// the grips, as in src/game/grip-hands.js GRIPS (grip space: top of the grip at the origin, down -z, the front of
// the grip toward -y, the gun hand's palm on the -x side)
const GRIPS = {
  pistol: { d: 0.026, w: 0.018 }, revolver: { d: 0.022, w: 0.015 }, smg: { d: 0.026, w: 0.017 }, rifle: { d: 0.023, w: 0.013 },
  sniper: { d: 0.027, w: 0.018 }, shotgun: { d: 0.028, w: 0.018 }, rpg: { d: 0.024, w: 0.016 },
  bat: { d: 0.0165, w: 0.0165, round: true },   // R15.7 the bat's handle: round, running on up past the thumb
};
const R = loadHand("right.glb"), L = loadHand("left.glb");
const out = { fist: {}, sup: {}, cup: null };

// ---- the gun hand (the character's right): palm on the -x side of the grip, fingers round the front, index on the
// trigger, thumb over the back to the far side. Hand space -> grip space: x -> -x, y -> y, z -> -z.
for (const [id, G] of Object.entries(GRIPS)) {
  const P = poser(R, new THREE.Vector3(-1, 0, 0));
  const pp = palmPoint(R, -1);
  const rot = basis([-1, 0, 0], [0, 1, 0], [0, 0, -1]);
  // the middle knuckle a little in front of the middle of the grip; the index knuckle just under the frame
  const k = R.rest["middle-finger-phalanx-proximal"];
  // the knuckles (finger roots) just off the side of the grip, a little behind its middle
  const t = new THREE.Vector3(-(G.w + 0.0125), +G.d * 0.3, -0.034).sub(k.clone().applyMatrix4(rot));
  const place = new THREE.Matrix4().makeTranslation(t.x, t.y, t.z).multiply(rot);
  const grip = slab(ell(G.w, G.d), -0.16, G.round ? 0.4 : 0.0);
  const frame = slab(ell(G.w * 0.9, G.d * 2.4, 0, -G.d * 0.9), 0.0, 0.05);   // the gun above the grip: the hand stays under it
  const sdf = G.round ? grip : union(grip, frame);
  for (const f of G.round ? FING : ["middle-finger", "ring-finger", "pinky-finger"]) curl(P, SEG.map((s) => f + "-" + s), place, sdf, [1.75, 1.85, 1.3]);
  // index: out along the frame, the pad on the trigger (in front of the grip, just under the frame)
  if (!G.round) {
    const names = SEG.map((s) => "index-finger-" + s), trig = new THREE.Vector3(0, -G.d - 0.024, -0.01);
    let best = null;
    for (let a = 0; a <= 1.4; a += 0.05) for (let b = 0; b <= 1.6; b += 0.05) for (let c = 0; c <= 1.0; c += 0.1) {
      const m = P.chain(names, [a, b, c]);
      if (P.samples(names, m).some(([p, r]) => sdf(p.clone().applyMatrix4(place)) < r * SINK)) continue;
      const pad = R.rest[names[2]].clone().lerp(R.rest[names[3]], 0.6).applyMatrix4(m[2]).applyMatrix4(place);
      const e = pad.distanceTo(trig);
      if (!best || e < best[0]) best = [e, a, b, c];
    }
    P.chain(names, best.slice(1));
  }
  // thumb: swings across the back of the grip (about the wrist-thumb axis), then curls down the far side
  {
    const base = new THREE.Matrix4(), q = R.rest["thumb-metacarpal"];
    const across = R.rest["index-finger-metacarpal"].clone().sub(R.rest.wrist).normalize();
    let bestT = null;
    for (let s = 0; s <= 1.2; s += 0.05) {
      base.makeTranslation(q.x, q.y, q.z).multiply(new THREE.Matrix4().makeRotationAxis(across, -s)).multiply(new THREE.Matrix4().makeTranslation(-q.x, -q.y, -q.z));
      const m = P.chain(TH, [], base);
      if (P.samples(TH, m).some(([p, r]) => sdf(p.clone().applyMatrix4(place)) < r * SINK)) break;
      bestT = s;
    }
    base.makeTranslation(q.x, q.y, q.z).multiply(new THREE.Matrix4().makeRotationAxis(across, -(bestT || 0))).multiply(new THREE.Matrix4().makeTranslation(-q.x, -q.y, -q.z));
    curl(P, TH, place, sdf, [0, 0.9, 0.9], base);
  }
  const wrist = R.rest.wrist.clone().add(new THREE.Vector3(0, 0.012, 0)).applyMatrix4(place);
  out.fist[id] = { ...pack(R, P.skinned(), place), wrist: r4(wrist) };
  console.log(id, "fist wrist", r4(wrist));
}

// ---- the other hand over a pistol's gun hand: palm on the +x side, fingers round the front to the -x side, thumb
// forward along the frame. Left hand space -> grip space: x -> -x (its palm faces +x), y -> y, z -> -z.
for (const id of ["pistol", "revolver", "smg"]) {
  const G = GRIPS[id], P = poser(L, new THREE.Vector3(1, 0, 0));
  const pp = palmPoint(L, 1), rot = basis([-1, 0, 0], [0, 1, 0], [0, 0, -1]);
  const k = L.rest["middle-finger-phalanx-proximal"];
  const W = G.w + 0.02, D = G.d + 0.014;
  const t = new THREE.Vector3(W + 0.003, -D * 0.45, -0.05).sub(new THREE.Vector3(pp.x, k.y, k.z).applyMatrix4(rot));
  const place = new THREE.Matrix4().makeTranslation(t.x, t.y, t.z).multiply(rot);
  const sdf = union(slab(ell(W, D), -0.17, -0.008), slab(ell(G.w * 0.9, G.d * 2.4, 0, -G.d * 0.9), -0.008, 0.05));
  for (const f of FING) curl(P, SEG.map((s) => f + "-" + s), place, sdf, [1.75, 1.85, 1.3]);
  const q = L.rest["thumb-metacarpal"], across = L.rest["index-finger-metacarpal"].clone().sub(L.rest.wrist).normalize();
  const base = new THREE.Matrix4().makeTranslation(q.x, q.y, q.z).multiply(new THREE.Matrix4().makeRotationAxis(across, 0.25)).multiply(new THREE.Matrix4().makeTranslation(-q.x, -q.y, -q.z));
  P.chain(TH, [0, 0.15, 0.1], base);
  const wrist = L.rest.wrist.clone().add(new THREE.Vector3(0, 0.012, 0)).applyMatrix4(place);
  out.sup[id] = { ...pack(L, P.skinned(), place), wrist: r4(wrist) };
  console.log(id, "support wrist", r4(wrist));
}

// ---- R15.7 the bat: the other hand round the handle just above the gun hand (knuckles lined up, palm on the +x side)
{
  const G = GRIPS.bat, P = poser(L, new THREE.Vector3(1, 0, 0));
  const pp = palmPoint(L, 1), rot = basis([-1, 0, 0], [0, 1, 0], [0, 0, -1]);
  const k = L.rest["middle-finger-phalanx-proximal"];
  const t = new THREE.Vector3(G.w + 0.0125, G.d * 0.3, 0.052).sub(k.clone().applyMatrix4(rot));
  const place = new THREE.Matrix4().makeTranslation(t.x, t.y, t.z).multiply(rot);
  const sdf = slab(ell(G.w, G.d), -0.2, 0.4);
  for (const f of FING) curl(P, SEG.map((s) => f + "-" + s), place, sdf, [1.75, 1.85, 1.3]);
  const q = L.rest["thumb-metacarpal"], across = L.rest["index-finger-metacarpal"].clone().sub(L.rest.wrist).normalize();
  const base = new THREE.Matrix4().makeTranslation(q.x, q.y, q.z).multiply(new THREE.Matrix4().makeRotationAxis(across, 0.4)).multiply(new THREE.Matrix4().makeTranslation(-q.x, -q.y, -q.z));
  curl(P, TH, place, sdf, [0, 0.9, 0.9], base);
  const wrist = L.rest.wrist.clone().add(new THREE.Vector3(0, 0.012, 0)).applyMatrix4(place);
  out.sup.bat = { ...pack(L, P.skinned(), place), wrist: r4(wrist) };
  console.log("bat support wrist", r4(wrist));
}

// ---- the other hand under a foregrip ("guard space": origin on the underside of the gun, barrel -y, up +z; the
// foregrip taken as round, radius 0.021, its centre 0.021 above the underside): palm under, fingers up the -x side,
// thumb along the +x side. Left hand space -> guard space: x -> z (palm up), y -> x, z -> y (index toward the muzzle).
{
  const P = poser(L, new THREE.Vector3(1, 0, 0));
  const pp = palmPoint(L, 1), rot = basis([0, 0, 1], [1, 0, 0], [0, 1, 0]);
  const k = L.rest["middle-finger-phalanx-proximal"];
  const rh = 0.021;
  const t = new THREE.Vector3(0.006, 0.0, 0.001).sub(new THREE.Vector3(pp.x, k.y, k.z).applyMatrix4(rot));
  const place = new THREE.Matrix4().makeTranslation(t.x, t.y, t.z).multiply(rot);
  const fore = (p) => Math.max(Math.hypot(p.x, p.z - rh) - rh, Math.abs(p.y) - 0.12);
  const body = (p) => Math.max(Math.abs(p.x) - rh * 1.1, rh - p.z, Math.abs(p.y) - 0.2);   // the gun above the foregrip
  const sdf = union(fore, body);
  for (const f of FING) curl(P, SEG.map((s) => f + "-" + s), place, sdf, [1.6, 1.7, 1.2]);
  const q = L.rest["thumb-metacarpal"], across = L.rest["index-finger-metacarpal"].clone().sub(L.rest.wrist).normalize();
  const base = new THREE.Matrix4().makeTranslation(q.x, q.y, q.z).multiply(new THREE.Matrix4().makeRotationAxis(across, -0.5)).multiply(new THREE.Matrix4().makeTranslation(-q.x, -q.y, -q.z));
  curl(P, TH, place, sdf, [0, 0.25, 0.2], base);
  const wrist = L.rest.wrist.clone().add(new THREE.Vector3(0, 0.012, 0)).applyMatrix4(place);
  out.cup = { ...pack(L, P.skinned(), place), wrist: r4(wrist) };
  console.log("cup wrist", r4(wrist));
}

writeFileSync(new URL("../../src/game/models/hands.js", import.meta.url),
  "// generated by tools/hands/pose-hands.mjs from assets/models/hands/*.glb (WebXR Input Profiles generic hand, MIT,\n" +
  "// see assets/models/CREDITS-weapons.md): hands posed round each gun, in grip space. int16 positions (0.1 mm), uint16 indices.\n" +
  "export const HANDS = " + JSON.stringify(out) + ";\n");
console.log("wrote src/game/models/hands.js");
