// Stage 14.4: falling over and getting back up, procedurally (no ragdoll).
//  - poseFlail: while you're knocked off your feet the arms fly up, the knees buckle and the hips fold
//  - poseGetup: from lying on your back (sit up → tuck into a crouch → stand) or your front (push up to hands and knees
//    → step a foot through → stand). The rig stands upright (no tilt) and the body is laid out in the hips' frame:
//    hips placed and turned, feet and hands put on the ground with the two-bone reaches, so nothing sinks in.
// Lying flat is the same as the old tilted rig (hips 0.94 m from the feet, 0.13 m up), so the hand-over is seamless.
import * as THREE from "three";
import { legIK } from "./gait.js";
import { reachArm } from "./gun-hold.js";

export const GETUP = 1.1;            // seconds from lying still to standing
export const FRONT_SHIFT = 0.27;     // a front get-up ends with the feet this far ahead of where they started
const HALF = Math.PI / 2;
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, k) => a + (b - a) * k;

// keys: u, hips [y, z, lean], feet z [left, right], hands [z, y] (null = free), head tilt
const FRONT = [
  { u: 0, fy: 0.13, hip: [0.13, 0.94, HALF], feet: [0, 0], hands: [1.22, 0.02], head: -0.35 },
  { u: 0.2, hip: [0.34, 0.88, 1.2], feet: [0, 0], hands: [1.05, 0], head: -0.5 },
  { u: 0.4, hip: [0.52, 0.46, 1.32], feet: [0, 0], hands: [0.95, 0], head: -0.55 },
  { u: 0.62, hip: [0.64, 0.3, 0.62], feet: [0.55, 0], hands: null, head: -0.2 },
  { u: 0.84, hip: [0.86, 0.29, 0.16], feet: [0.42, 0.2], hands: null, head: -0.05 },
  { u: 1, hip: [0.94, FRONT_SHIFT, 0], feet: [FRONT_SHIFT, FRONT_SHIFT], hands: null, head: 0 },
];
const BACK = [
  { u: 0, fy: 0.13, hip: [0.13, -0.94, -HALF], feet: [0, 0], hands: [-0.62, 0.02], head: 0.25 },
  { u: 0.3, hip: [0.14, -0.74, -0.2], feet: [0, 0], hands: [-0.95, 0], head: 0.15 },
  { u: 0.56, hip: [0.42, -0.14, 0.62], feet: [0, 0.03], hands: null, head: -0.1 },
  { u: 0.8, hip: [0.78, -0.03, 0.22], feet: [0, 0], hands: null, head: -0.02 },
  { u: 1, hip: [0.94, 0, 0], feet: [0, 0], hands: null, head: 0 },
];
const _v = new THREE.Vector3(), _p = new THREE.Vector3(), _q = new THREE.Vector3(), _hk = [0, 0, 0], _ft = [0, 0];

function sample(K, u) {
  let i = 1;
  while (i < K.length - 1 && u > K[i].u) i++;
  const a = K[i - 1], b = K[i], k = sstep(a.u, b.u, u);
  for (let j = 0; j < 3; j++) _hk[j] = mix(a.hip[j], b.hip[j], k);
  _ft[0] = mix(a.feet[0], b.feet[0], k); _ft[1] = mix(a.feet[1], b.feet[1], k);
  // hands: on the ground while either key has them there, fading out as they let go
  const ha = a.hands, hb = b.hands;
  const hands = ha || hb ? { z: mix((ha || hb)[0], (hb || ha)[0], k), y: mix((ha || hb)[1], (hb || ha)[1], k), w: ha && hb ? 1 : ha ? 1 - k : k } : null;
  return { fy: mix(a.fy || 0, b.fy || 0, k), hands, head: mix(a.head, b.head, k), lift: Math.sin(Math.PI * k) * (Math.abs(a.feet[0] - b.feet[0]) + Math.abs(a.feet[1] - b.feet[1]) > 0.05 ? 0.08 : 0), moving: [Math.abs(a.feet[0] - b.feet[0]) > 0.05, Math.abs(a.feet[1] - b.feet[1]) > 0.05] };
}

// u: 0 (lying) → 1 (standing); back: lying face up. The rig's group must already be upright at the feet point.
export function poseGetup(r, u, back) {
  const K = back ? BACK : FRONT, s = sample(K, Math.min(1, Math.max(0, u)));
  const [hy, hz, lean] = _hk;
  r.hips.position.set(0, hy, hz);
  r.hips.rotation.set(lean, 0, 0);
  r.headG.rotation.set(s.head, 0, 0);
  // feet on the ground (a stepping foot lifts a little on its way)
  const c = Math.cos(lean), sn = Math.sin(lean);
  for (let side = 0; side < 2; side++) {
    const leg = side ? r.legR : r.legL, shin = side ? r.shinR : r.shinL;
    const fy = (s.moving[side] ? s.lift : 0) + s.fy - hy, fz = _ft[side] - hz;
    // into the hips' frame (turned forward by `lean`), then from the hip joint (0.05 below the hips)
    const ly = fy * c + fz * sn + 0.05, lz = -fy * sn + fz * c;
    const [a, b] = legIK(lz, ly);
    leg.rotation.set(-a, 0, 0);
    if (shin) shin.rotation.x = b;
  }
  // arms: hands planted on the ground beside the body, or hanging loose and coming back to the sides. At the start the
  // hands travel (as points, so they stay above the ground) from where they lay, flung out past the head.
  const gy = r.g.position.y, sp = 1 - sstep(0, 0.3, u);
  const free = s.hands ? 1 - s.hands.w : 1;
  for (const side of [-1, 1]) {
    const arm = side < 0 ? r.armL : r.armR, fore = side < 0 ? r.foreL : r.foreR;
    arm.rotation.set(mix(0, back ? -0.5 : -0.6, Math.min(1, (1 - u) * 2)) * free, 0, side * 0.12);
    fore.rotation.set(-0.35 * free - 0.1, 0, 0);
    const w = Math.max(s.hands ? s.hands.w : 0, sp);
    if (w < 0.01) continue;
    const wasX = arm.rotation.x, wasZ = arm.rotation.z, wasF = fore.rotation.x;
    let tgt = null;
    if (sp > 0) {   // where the hand lay
      arm.rotation.set(back ? -2.4 : -3.05, 0, -side * 0.05); fore.rotation.set(back ? -0.52 : -0.1, 0, 0);
      r.g.updateWorldMatrix(true, true);
      tgt = fore.localToWorld(_q.set(0, -0.25, 0));
      arm.rotation.set(wasX, 0, wasZ); fore.rotation.set(wasF, 0, 0);
    }
    if (s.hands) {
      r.g.localToWorld(_v.set(side * 0.27, s.hands.y, s.hands.z));
      tgt = tgt ? tgt.lerp(_v, 1 - sp) : _v;
    }
    tgt.y = Math.max(tgt.y, gy + 0.05);
    _p.set(side * 0.6, 0.3, back ? -0.6 : -1); _p.transformDirection(r.g.matrixWorld);   // elbows out and back
    reachArm(arm, fore, tgt, _p, Math.min(1, w));
    fore.rotation.y = 0; fore.rotation.z = 0;
  }
}
// knocked off your feet (k: 0 → 1 over the fall): arms fly up, knees buckle, the hips fold toward the hit
export function poseFlail(r, k, t, air = 1) {
  const e = Math.sin(Math.PI * Math.min(1, k)) * Math.min(1, air * 1.6);
  if (e <= 0) return;
  r.armL.rotation.x += (-2.3 - r.armL.rotation.x) * e + Math.sin(t * 17) * 0.25 * e;
  r.armR.rotation.x += (-2.0 - r.armR.rotation.x) * e + Math.sin(t * 15 + 1) * 0.25 * e;
  r.armL.rotation.z -= 0.6 * e; r.armR.rotation.z += 0.6 * e;
  r.foreL.rotation.x = -0.8 * e; r.foreR.rotation.x = -0.6 * e;
  r.legL.rotation.x -= 0.45 * e; r.legR.rotation.x -= 0.15 * e;
  if (r.shinL) { r.shinL.rotation.x = 0.7 * e; r.shinR.rotation.x = 0.4 * e; }
  r.hips.rotation.x += 0.35 * e; r.headG.rotation.x += 0.35 * e;
}
