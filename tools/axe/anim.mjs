// Samples the CC0 Quaternius "Adventurer" animations (from @netforge/asset-library-files 0.2.0, library/lowpoly/
// adventurer.glb; licence in assets/models/CREDITS-axe.md) and retargets them onto the game's simple rig for the
// battle axe (src/game/models/axe-anim.js):
//   - "Sword_Slash" -> the axe swing; "Idle_Sword" -> how you hold the axe at rest; "HitRecieve" -> the victim's
//     flinch at the moment of impact (before the tumble takes over).
// For each frame the clip is played on its own skeleton (forward kinematics), the right upper arm and forearm
// directions are read in the character's space (+z forward, +y up), mirrored onto the game's weapon arm (armL,
// the +x side), and the arm's Euler angles (XYZ) and elbow bend are solved so the game's arm points the same way.
// The chest's turn and lean against the feet become the hips' twist and lean.
// Run (needs @gltf-transform/core, @gltf-transform/extensions, meshoptimizer; three from the repo):
//   NODE_PATH=<their node_modules> node tools/axe/anim.mjs <library/lowpoly dir> [out.js]
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import * as THREE from "three";
const require = createRequire(process.env.NODE_PATH.replace(/\/?$/, "/") + "x.js");
const { NodeIO } = require("@gltf-transform/core");
const { ALL_EXTENSIONS } = require("@gltf-transform/extensions");
const { MeshoptDecoder } = require("meshoptimizer");
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
const doc = await io.read(`${process.argv[2]}/adventurer.glb`);
const root = doc.getRoot();
const nodes = root.listNodes();
const byName = Object.fromEntries(nodes.map((n) => [n.getName(), n]));
const parentOf = new Map();
for (const n of nodes) for (const c of n.listChildren()) parentOf.set(c, n);

function sampleClip(anim, t) {
  const pose = new Map();
  for (const ch of anim.listChannels()) {
    const s = ch.getSampler(), inp = s.getInput(), out = s.getOutput(), path = ch.getTargetPath(), node = ch.getTargetNode();
    const n = inp.getCount(), w = path === "rotation" ? 4 : 3;
    let k = 0; while (k < n - 2 && inp.getScalar(k + 1) <= t) k++;
    const t0 = inp.getScalar(k), t1 = inp.getScalar(Math.min(n - 1, k + 1));
    const f = s.getInterpolation() === "STEP" || t1 <= t0 ? 0 : Math.min(1, Math.max(0, (t - t0) / (t1 - t0)));
    const a = out.getElement(k, []), b = out.getElement(Math.min(n - 1, k + 1), []);
    let v;
    if (w === 4) v = new THREE.Quaternion(...a).slerp(new THREE.Quaternion(...b), f);
    else v = new THREE.Vector3(...a).lerp(new THREE.Vector3(...b), f);
    (pose.get(node) || pose.set(node, {}).get(node))[path] = v;
  }
  return pose;
}
function worldOf(node, pose, cache) {
  if (cache.has(node)) return cache.get(node);
  const p = pose.get(node) || {};
  const m = new THREE.Matrix4().compose(p.translation || new THREE.Vector3(...node.getTranslation()),
    p.rotation || new THREE.Quaternion(...node.getRotation()), p.scale || new THREE.Vector3(...node.getScale()));
  const par = parentOf.get(node);
  if (par) m.premultiply(worldOf(par, pose, cache));
  cache.set(node, m); return m;
}
const posOf = (name, pose, cache) => new THREE.Vector3().setFromMatrixPosition(worldOf(byName[name], pose, cache));

// the game's arm: Euler XYZ on the upper arm, forearm bends about its own x; both hang along -y at rest
const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), DOWN = new THREE.Vector3(0, -1, 0);
function armDirs(a, U, F) {
  _q.setFromEuler(_e.set(a[0], a[1], a[2], "XYZ"));
  U.copy(DOWN).applyQuaternion(_q);
  _q2.setFromAxisAngle(new THREE.Vector3(1, 0, 0), a[3]);
  F.copy(DOWN).applyQuaternion(_q2).applyQuaternion(_q);
}
const _U = new THREE.Vector3(), _F = new THREE.Vector3();
function solveArm(d1, d2, seed) {
  const err = (a) => { armDirs(a, _U, _F); return _U.distanceToSquared(d1) + _F.distanceToSquared(d2) + 0.002 * a[1] * a[1] + (a[3] > 0 ? 4 * a[3] * a[3] : 0); };
  let a = seed.slice(), e = err(a);
  for (let step = 0.4; step > 1e-4; step *= 0.6)
    for (let it = 0; it < 40; it++) {
      let moved = false;
      for (let k = 0; k < 4; k++) for (const s of [step, -step]) {
        const b = a.slice(); b[k] += s; const eb = err(b);
        if (eb < e) { a = b; e = eb; moved = true; }
      }
      if (!moved) break;
    }
  return { a, e };
}
// character space: the Root's world frame (feet), +z forward. Mirror x: the source's right arm is the game's armL.
function frame(pose, side) {
  const cache = new Map();
  const rootInv = worldOf(byName.Root, pose, cache).clone().invert();
  const loc = (n) => posOf(n, pose, cache).applyMatrix4(rootInv);
  const sh = loc(`UpperArm.${side}`), el = loc(`LowerArm.${side}`), wr = loc(`Wrist.${side}`);
  const mir = (v) => v.set(-v.x, v.y, v.z);
  const d1 = mir(el.clone().sub(sh).normalize()), d2 = mir(wr.clone().sub(el).normalize());
  // chest turn and lean against the feet
  const cw = worldOf(byName.Chest, pose, cache).clone().premultiply(rootInv);
  const q = new THREE.Quaternion().setFromRotationMatrix(cw);
  const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(q), up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
  return { d1, d2, twist: -Math.atan2(fwd.x, fwd.z), lean: Math.atan2(up.z, up.y) };
}
function bake(clipName, N, side = "R") {
  const anim = root.listAnimations().find((a) => a.getName().endsWith(clipName));
  const dur = anim.listChannels()[0].getSampler().getInput().getMax([])[0];
  // the rest pose's chest, so twist / lean are relative to standing
  const out = []; let seed = [-0.3, 0, 0.2, -0.5], worst = 0;
  const f0 = frame(sampleClip(anim, 0), side);
  for (let i = 0; i < N; i++) {
    const t = (i / (N - 1)) * dur, f = frame(sampleClip(anim, t), side);
    const { a, e } = solveArm(f.d1, f.d2, seed); seed = a; worst = Math.max(worst, e);
    out.push([...a.map((v) => +v.toFixed(3)), +(f.twist).toFixed(3), +(f.lean).toFixed(3)]);
  }
  console.log(clipName, side, "dur", dur.toFixed(2), "frames", N, "worst fit", worst.toFixed(4), "rest twist", f0.twist.toFixed(2), "lean", f0.lean.toFixed(2));
  return { dur: +dur.toFixed(3), k: out };
}
const anims = {
  slash: bake("Sword_Slash", 25),
  idle: bake("Idle_Sword", 9),
  hit: bake("HitRecieve", 9),
  slashL: bake("Sword_Slash", 25, "L"),   // the other arm through the same swing (support hand)
};
// where in the swing the hand moves fastest after the wind-up (the body is coiled tightest at the twist minimum): the impact
const sl = anims.slash.k;
let coil = 0;
for (let i = 1; i < sl.length; i++) if (sl[i][4] < sl[coil][4]) coil = i;
let best = 0, bi = coil;
for (let i = coil + 1; i < sl.length; i++) {
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), D = new THREE.Vector3();
  armDirs(sl[i - 1], A, B); armDirs(sl[i], C, D);
  const hA = A.multiplyScalar(0.27).add(B.multiplyScalar(0.27)), hC = C.multiplyScalar(0.27).add(D.multiplyScalar(0.27));
  const s = hA.distanceTo(hC); if (s > best) { best = s; bi = i; }
}
anims.slash.coil = +(coil / (sl.length - 1)).toFixed(3);
anims.slash.impact = +(bi / (sl.length - 1)).toFixed(3);
console.log("impact at", anims.slash.impact, "of the clip");
for (const [k, v] of Object.entries(anims)) console.log(k, v.k.map((r) => r.join(" ")).join(" | "));
writeFileSync(process.argv[3] || "src/game/models/axe-anim.js",
  `// GENERATED by tools/axe/anim.mjs: Quaternius "Adventurer" CC0 clips retargeted to the game rig, see assets/models/CREDITS-axe.md.\n` +
  `// Each frame: [armX, armY, armZ, foreX, hipsTwist, chestLean] (rad), evenly spaced over dur seconds. impact: 0..1 of the slash.\n` +
  `export const AXE_ANIM = ${JSON.stringify(anims)};\n`);
