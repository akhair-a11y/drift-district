// Bake real motion-capture loops into the compact tables the game's gait uses (src/game/models/mocap-cycles.js).
// Source: Quaternius "Universal Animation Library" (standard, free), CC0 1.0, glTF copy at
//   https://github.com/J-Ponzo/gltf-universal-animation-library (glTF/AnimationLibrary_Godot_Standard.gltf + .bin)
// Usage: node tools/mocap/bake.mjs <path to AnimationLibrary_Godot_Standard.gltf>
//
// The game's people have a small rig (hips = whole torso, head, upper arms, forearms, thighs, shins), so this samples
// the full mocap skeleton and keeps what that rig can show, in the rig's own frame (y up, z forward):
//   chest turn (pitch, yaw, roll) against the clip's upright rest pose, the head against the chest,
//   each upper arm's orientation (along the bone + the elbow's bend plane) and the elbow angle,
//   each foot's path from its hip joint (side, along, lift) in leg lengths, the hip joint's height in leg lengths,
//   the foot's pitch (heel strike, toe off) for the shoes, and which part of the cycle each foot is on the ground.
// Cycles are re-timed to start when the rig's left foot (x < 0) touches down, so walk, jog and sprint blend in step.
import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";

const SRC = process.argv[2];
if (!SRC) { console.error("usage: node tools/mocap/bake.mjs <AnimationLibrary_Godot_Standard.gltf>"); process.exit(1); }
const G = JSON.parse(fs.readFileSync(SRC, "utf8"));
const BIN = fs.readFileSync(path.join(path.dirname(SRC), G.buffers[0].uri));
const OUT = new URL("../../src/game/models/mocap-cycles.js", import.meta.url);

function acc(i) {
  const a = G.accessors[i], v = G.bufferViews[a.bufferView];
  const n = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type];
  if (a.componentType !== 5126) throw new Error("float accessors only");
  const off = (v.byteOffset || 0) + (a.byteOffset || 0), stride = v.byteStride || n * 4;
  const out = new Float32Array(a.count * n);
  for (let k = 0; k < a.count; k++) for (let j = 0; j < n; j++) out[k * n + j] = BIN.readFloatLE(off + k * stride + j * 4);
  return { data: out, n, count: a.count };
}
// node tree
const nodes = G.nodes.map((nd) => {
  const o = new THREE.Object3D(); o.name = nd.name;
  if (nd.translation) o.position.fromArray(nd.translation);
  if (nd.rotation) o.quaternion.fromArray(nd.rotation);
  if (nd.scale) o.scale.fromArray(nd.scale);
  return o;
});
G.nodes.forEach((nd, i) => (nd.children || []).forEach((c) => nodes[i].add(nodes[c])));
const top = nodes.find((o) => !o.parent);
const REST = nodes.map((o) => [o.position.clone(), o.quaternion.clone(), o.scale.clone()]);
const byName = (n) => { const o = nodes.find((x) => x.name === n); if (!o) throw new Error("no bone " + n); return o; };
const B = {
  hips: byName("DEF-hips"), sp1: byName("DEF-spine.001"), chest: byName("DEF-spine.003"), neck: byName("DEF-neck"), head: byName("DEF-head"),
};
for (const s of ["L", "R"]) {
  B["up" + s] = byName("DEF-upper_arm." + s); B["fa" + s] = byName("DEF-forearm." + s); B["hand" + s] = byName("DEF-hand." + s);
  B["th" + s] = byName("DEF-thigh." + s); B["sh" + s] = byName("DEF-shin." + s); B["ft" + s] = byName("DEF-foot." + s); B["toe" + s] = byName("DEF-toe." + s);
}
function resetRest() { nodes.forEach((o, i) => { o.position.copy(REST[i][0]); o.quaternion.copy(REST[i][1]); o.scale.copy(REST[i][2]); }); }
function clip(name) {
  const a = G.animations.find((x) => x.name === name);
  if (!a) throw new Error("no clip " + name);
  const ch = a.channels.map((c) => {
    const s = a.samplers[c.sampler];
    return { node: nodes[c.target.node], path: c.target.path, t: acc(s.input).data, v: acc(s.output) };
  });
  const dur = Math.max(...ch.map((c) => c.t[c.t.length - 1]));
  return { name, dur, ch };
}
const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion();
function apply(c, time) {
  resetRest();
  for (const k of c.ch) {
    const t = k.t, n = t.length;
    let i = 0; while (i < n - 2 && t[i + 1] <= time) i++;
    const f = n > 1 ? Math.min(1, Math.max(0, (time - t[i]) / Math.max(1e-6, t[i + 1] - t[i]))) : 0;
    const d = k.v.data, w = k.v.n, i1 = Math.min(n - 1, i + 1);
    if (k.path === "rotation") {
      _qa.fromArray(d, i * 4); _qb.fromArray(d, i1 * 4); k.node.quaternion.copy(_qa).slerp(_qb, f);
    } else {
      const o = k.path === "translation" ? k.node.position : k.node.scale;
      o.set(d[i * w] + (d[i1 * w] - d[i * w]) * f, d[i * w + 1] + (d[i1 * w + 1] - d[i * w + 1]) * f, d[i * w + 2] + (d[i1 * w + 2] - d[i * w + 2]) * f);
    }
  }
  top.updateMatrixWorld(true);
}
const P = (o) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
const Q = (o) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(o.matrixWorld));

// ---- facing: the rest pose's toes say which way the character looks; map that to the rig's +z, keep y up
resetRest(); top.updateMatrixWorld(true);
const toeDir = P(B.toeL).sub(P(B.ftL)).setY(0).normalize();
const FACE = new THREE.Quaternion().setFromUnitVectors(toeDir, new THREE.Vector3(0, 0, 1));
const toRig = (v) => v.applyQuaternion(FACE);
// which mocap side is the rig's "L" (x < 0 in rig space)
const thLx = toRig(P(B.thL)).x;
const SIDE = thLx < 0 ? { L: "L", R: "R" } : { L: "R", R: "L" };
// leg length (hip joint -> ankle) and the standing heights in the rest pose
const legLen = P(B.thL).distanceTo(P(B.shL)) + P(B.shL).distanceTo(P(B.ftL));
const ankleRestY = (P(B.ftL).y + P(B.ftR).y) / 2;
// chest turn = the upper spine bone's rotation against its rest pose, seen in the rig's frame
const FACEi = FACE.clone().invert();
B.clL = byName("DEF-shoulder.L"); B.clR = byName("DEF-shoulder.R");
// the trunk: hips -> neck is "up", the two collarbone roots (by the breastbone) give the shoulder line
function trunkQ() {
  const up = toRig(P(B.neck).sub(P(B.hips))).normalize();
  const side = toRig(P(B["cl" + SIDE.R]).sub(P(B["cl" + SIDE.L]))).normalize();
  const fwd = new THREE.Vector3().crossVectors(side, up).normalize(), x = new THREE.Vector3().crossVectors(up, fwd);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, up, fwd));
}
const TR0i = trunkQ().invert(), HD0i = Q(B.head).invert();
const delta = (q, q0i) => FACE.clone().multiply(q.clone().multiply(q0i)).multiply(FACEi);
const r3 = (x) => Math.round(x * 1000) / 1000;
const eul = new THREE.Euler();
function sample(c, time) {
  apply(c, time);
  const out = {};
  const qT = trunkQ().multiply(TR0i), qTi = qT.clone().invert();
  eul.setFromQuaternion(qT, "XYZ"); out.torso = [eul.x, eul.y, eul.z];
  // head against the chest
  eul.setFromQuaternion(qTi.clone().multiply(delta(Q(B.head), HD0i)), "XYZ"); out.head = [eul.x, eul.y, eul.z];
  // arms in the chest's frame: rig rest arm hangs -y with its elbow hinge on -x (a bend brings the hand forward)
  for (const side of ["L", "R"]) {
    const m = SIDE[side];
    const sh = toRig(P(B["up" + m])), el = toRig(P(B["fa" + m])), wr = toRig(P(B["hand" + m]));
    const U = el.clone().sub(sh).applyQuaternion(qTi).normalize(), F = wr.clone().sub(el).applyQuaternion(qTi).normalize();
    let N = new THREE.Vector3().crossVectors(U, F);
    if (N.length() < 0.12) N.set(-1, 0, 0).addScaledVector(U, U.x).normalize();   // a straight arm: assume the usual hinge
    N.normalize();
    const W = new THREE.Vector3().crossVectors(U, N);
    const M = new THREE.Matrix4().makeBasis(U, N, W);
    const U0 = new THREE.Vector3(0, -1, 0), N0 = new THREE.Vector3(-1, 0, 0), W0 = new THREE.Vector3().crossVectors(U0, N0);
    const M0 = new THREE.Matrix4().makeBasis(U0, N0, W0);
    const R = M.multiply(M0.invert());
    eul.setFromRotationMatrix(R, "XYZ");
    out["arm" + side] = [eul.x, eul.y, eul.z];
    out["elb" + side] = -U.angleTo(F);
  }
  // legs in the clip's ground frame (the rig's facing, y up): foot path from its hip joint in leg lengths
  for (const side of ["L", "R"]) {
    const m = SIDE[side];
    const hip = toRig(P(B["th" + m])), an = toRig(P(B["ft" + m])), toe = toRig(P(B["toe" + m]));
    out["foot" + side] = [(an.x - hip.x) / legLen, (an.z - hip.z) / legLen, (an.y - ankleRestY) / legLen];
    out["hipH" + side] = (hip.y - ankleRestY) / legLen;
    // foot pitch: toe above the ankle line = toes up (heel strike), below = toes down (push off)
    const d = toe.clone().sub(an); out["fp" + side] = Math.atan2(d.y, Math.hypot(d.x, d.z));
    out["toeY" + side] = (toe.y - ankleRestY) / legLen; out["toeZ" + side] = (toe.z - hip.z) / legLen;
  }
  return out;
}
resetRest(); top.updateMatrixWorld(true);
const REST_S = { fpL: 0, fpR: 0, toeYL: 0, toeYR: 0 };
{
  for (const s of ["L", "R"]) { const m = SIDE[s]; const an = toRig(P(B["ft" + m])), toe = toRig(P(B["toe" + m])); const d = toe.clone().sub(an); REST_S["fp" + s] = Math.atan2(d.y, Math.hypot(d.x, d.z)); }
}
const N = 48;
const wrap = (x) => ((x % 1) + 1) % 1;
function bakeCycle(name) {
  const c = clip(name);
  const M = 480, raw = [];
  for (let i = 0; i < M; i++) raw.push(sample(c, (i / M) * c.dur));
  // a foot bears weight while its toe is on the floor (heel down, or rolling over the toes)
  const floorT = { L: Math.min(...raw.map((s) => s.toeYL)), R: Math.min(...raw.map((s) => s.toeYR)) };
  const floorA = { L: Math.min(...raw.map((s) => s.footL[2])), R: Math.min(...raw.map((s) => s.footR[2])) };
  const flat = (s, side) => s["foot" + side][2] < floorA[side] + 0.02;
  const down = (s, side) => s["toeY" + side] < floorT[side] + 0.03 || flat(s, side);
  const td = {}, D = {};
  for (const side of ["L", "R"]) {
    let i0 = 0;
    for (let i = 0; i < M; i++) if (down(raw[i], side) && !down(raw[(i - 1 + M) % M], side)) { i0 = i; break; }
    let n = 0; for (const s of raw) if (down(s, side)) n++;
    td[side] = i0 / M; D[side] = n / M;
  }
  // body speed: how fast a flat planted foot slides back (leg lengths per second)
  const sl = [];
  for (let i = 0; i < M; i++) {
    const a = raw[i], b = raw[(i + 1) % M];
    for (const s of ["L", "R"]) if (down(a, s) && down(b, s)) sl.push((a["toeZ" + s] - b["toeZ" + s]) * M / c.dur);
  }
  sl.sort((x, y) => x - y);
  const speedLL = sl[Math.floor(sl.length / 2)];
  // re-time: phase 0 = the rig's left foot touching down
  const at = (q) => raw[Math.round(wrap(q + td.L) * M) % M];
  const feet = {};
  for (const side of ["L", "R"]) {
    const q0 = wrap(td[side] - td.L);   // this foot's touchdown in the new phase
    const aTD = raw[Math.round(td[side] * M) % M]["foot" + side][1], aLO = raw[Math.round(wrap(td[side] + D[side]) * M) % M]["foot" + side][1];
    // per phase of the FOOT's own cycle (0 = touchdown): along mapped so touchdown = +1, lift-off = -1; ankle height; side
    const along = [], lift = [], side_ = [];
    for (let k = 0; k < N; k++) {
      const f = raw[Math.round(wrap(td[side] + k / N) * M) % M]["foot" + side];
      along.push(r3(-1 + 2 * (f[1] - aLO) / (aTD - aLO))); lift.push(r3(Math.max(0, f[2] - floorA[side]))); side_.push(r3(f[0]));
    }
    feet[side] = { td: r3(q0), duty: r3(D[side]), reach: r3(aTD - aLO), along, lift, side: side_ };
  }
  const tab = [];
  for (let k = 0; k < N; k++) {
    const s = at(k / N);
    tab.push({
      torso: s.torso.map(r3), head: s.head.map(r3), armL: s.armL.map(r3), armR: s.armR.map(r3), elbL: r3(s.elbL), elbR: r3(s.elbR),
      hipH: r3((s.hipHL + s.hipHR) / 2 - (floorA.L + floorA.R) / 2), fp: [r3(s.fpL - REST_S.fpL), r3(s.fpR - REST_S.fpR)],
    });
  }
  const stride = speedLL * c.dur;
  console.log(`${name}: ${c.dur.toFixed(2)} s loop, toe down L ${D.L.toFixed(2)} R ${D.R.toFixed(2)}, R touches down at ${feet.R.td}, ${(speedLL * legLen).toFixed(2)} m/s at mocap size, stride ${stride.toFixed(2)} leg lengths, stance reach ${feet.L.reach}`);
  return { dur: r3(c.dur), speed: r3(speedLL), stride: r3(stride), feet, tab };
}
function bakeIdle(name) {
  const c = clip(name), tab = [];
  const n = Math.round(c.dur * 12);
  for (let k = 0; k < n; k++) {
    const s = sample(c, (k / n) * c.dur);
    tab.push({ torso: s.torso.map(r3), head: s.head.map(r3), armL: s.armL.map(r3), armR: s.armR.map(r3), elbL: r3(s.elbL), elbR: r3(s.elbR),
      hipH: r3((s.hipHL + s.hipHR) / 2), feet: [s.footL.map(r3), s.footR.map(r3)] });
  }
  console.log(`${name}: ${c.dur.toFixed(2)} s, ${n} samples`);
  return { dur: r3(c.dur), tab };
}
const data = {
  source: "Quaternius Universal Animation Library (standard), CC0 1.0",
  legLen: r3(legLen),
  walk: bakeCycle("Walk_Loop"), jog: bakeCycle("Jog_Fwd_Loop"), sprint: bakeCycle("Sprint_Loop"),
  idle: bakeIdle("Idle_Loop"),
};
fs.writeFileSync(OUT, "// Baked by tools/mocap/bake.mjs from Quaternius' Universal Animation Library (CC0 1.0). Don't edit by hand.\n" +
  "// Credits: assets/models/CREDITS-motion.md\nexport const MOCAP = " + JSON.stringify(data) + ";\n");
console.log("wrote", OUT.pathname, (fs.statSync(OUT).size / 1024).toFixed(1), "KB; leg length", legLen.toFixed(3), "rig L side = mocap", SIDE.L);
