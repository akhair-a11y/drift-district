// Stage 14.5: climbing. Facing a wall, ledge or crate within reach, SPACE climbs it instead of jumping:
//   step   (0.45 to 1.0 m): a knee up and a step onto it
//   vault  (0.75 to 1.25 m, thin, running at it): both hands on top and the legs swing over; you land on the far side
//   hop    (0.55 to 0.75 m, thin; R12): a low vault, one hand planted on top, knees tucked, straight over and
//          running again (low cover in the deathmatch yard, low walls round the city)
//   stride (0.35 to 0.55 m, thin; R12): too low to put a hand on: a hurdle step over it, arms swinging
//   (a thin wall you can't stand on is vaulted even from a walk, just slower)
//   mantle (1.0 to 1.6 m): both hands on top, push up, a knee on, stand up
//   grab   (1.6 to 2.4 m): jump, catch the edge, hang a moment, pull up, a knee on, stand
// Above 2.4 m it's an ordinary jump. A jump that meets a ledge in the air can still catch it.
// The body follows a scripted path that stays outside the obstacle until it is above it (no clipping); the limbs are
// solved onto the edge (hands) and the wall (feet) with the same two-bone reaches as the get-up (falls.js).
import * as THREE from "three";
import { nearColliders } from "./01-city-layout.js";
import { landHeightAt } from "./02-city-build.js";
import { legIK } from "./gait.js";
import { reachArm } from "./gun-hold.js";

export const CLIMB = { MIN: 0.45, MAX: 2.4, REACH: 0.95, VAULT_MIN: 0.35, STRIDE_MAX: 0.55, HOP_MAX: 0.75, VAULT_MAX: 1.25, VAULT_SPEED: 3.2 };
export const KINDS = ["step", "vault", "mantle", "grab", "hop", "stride"];   // (index sent to friends: add new kinds at the end)
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, k) => a + (b - a) * k;

// the first box face the ray from (x, z) along (dx, dz) enters within `range`: distance, the face normal, how far
// through the box the ray stays (its depth along the ray)
function rayBox(x, z, dx, dz, c) {
  let t0 = -Infinity, t1 = Infinity, nx = 0, nz = 0;
  for (let ax = 0; ax < 2; ax++) {
    const p = ax ? z : x, d = ax ? dz : dx, lo = ax ? c.z0 : c.x0, hi = ax ? c.z1 : c.x1;
    if (Math.abs(d) < 1e-6) { if (p < lo || p > hi) return null; continue; }
    let a = (lo - p) / d, b = (hi - p) / d;
    if (a > b) { const q = a; a = b; b = q; }
    if (a > t0) { t0 = a; nx = ax ? 0 : d > 0 ? -1 : 1; nz = ax ? (d > 0 ? -1 : 1) : 0; }   // the face you enter, facing you
    if (b < t1) t1 = b;
  }
  if (t0 > t1 || t1 < 0) return null;
  return { t: t0, nx, nz, depth: t1 - Math.max(0, t0) };
}
const tallAt = (x, z, y, r) => {   // anything standing more than 0.4 m above y within r of (x, z)?
  for (const c of nearColliders(x, z, r + 0.5))
    if (c.h > y + 0.4 && !(c.y0 > y + 1.7) && x > c.x0 - r && x < c.x1 + r && z > c.z0 - r && z < c.z1 + r) return true;
  return false;
};
// what's ahead to climb: { kind, D (distance to the face), H (top above your feet), dir, depth, far (ground beyond) }
export function findLedge(pos, heading, speed, inAir) {
  const fx = Math.sin(heading), fz = Math.cos(heading);
  let best = null;
  for (const c of nearColliders(pos.x, pos.z, 2.5)) {
    const H = c.h - pos.y;
    if (H < (inAir ? 0.3 : CLIMB.VAULT_MIN) || H > CLIMB.MAX + (inAir ? 0.4 : 0)) continue;
    const hit = rayBox(pos.x, pos.z, fx, fz, c);
    if (!hit || hit.t < 0 || hit.t > CLIMB.REACH) continue;
    // square up to the wall: you can't climb a face you're nearly running along
    const facing = -(hit.nx * fx + hit.nz * fz);
    if (facing < 0.55) continue;
    if (!best || hit.t < best.hit.t) best = { c, H, hit };
  }
  if (!best) return null;
  const { c, H, hit } = best;
  // climb straight at the face
  const dx = -hit.nx, dz = -hit.nz;
  const D = Math.max(0, Math.min(rayBox(pos.x, pos.z, dx, dz, c)?.t ?? hit.t, hit.t));
  const ex = pos.x + dx * D, ez = pos.z + dz * D;   // where you meet the face
  const across = rayBox(ex - dx * 0.01, ez - dz * 0.01, dx, dz, c), depth = across ? across.depth : 0;
  const L = { c, H, D, dx, dz, depth, heading: Math.atan2(dx, dz), far: 0 };
  // a thin wall up to waist height with ground beyond and you running: vault it (a low one: hop it)
  if (!inAir && H >= CLIMB.VAULT_MIN && H <= CLIMB.VAULT_MAX && depth <= 1.1 && (speed > CLIMB.VAULT_SPEED || depth < 0.6)) {
    const bx = ex + dx * (depth + 0.75), bz = ez + dz * (depth + 0.75);
    const g = landHeightAt(bx, bz, pos.y + 0.3);
    if (g <= pos.y + 0.35 && g >= pos.y - 1.6 && !tallAt(bx, bz, g, 0.35)) { L.kind = H < CLIMB.STRIDE_MAX ? "stride" : H < CLIMB.HOP_MAX ? "hop" : "vault"; L.far = g - pos.y; return L; }
  }
  if (H < (inAir ? 0.3 : CLIMB.MIN)) return null;   // lower than a step and not vaulted: an ordinary jump
  // somewhere to stand on top: wide enough, not under something taller
  const tx = ex + dx * 0.45, tz = ez + dz * 0.45;
  if (Math.min(c.x1 - c.x0, c.z1 - c.z0) < 0.7 || depth < 0.6) return null;
  if (Math.abs(landHeightAt(tx, tz, c.h + 0.05) - c.h) > 0.05 || tallAt(tx, tz, c.h, 0.3)) return null;
  L.kind = inAir ? (H > 1.0 ? "grab" : "step") : H <= 1.0 ? "step" : H <= 1.6 ? "mantle" : "grab";
  return L;
}
// the path, as distance along the climb (a) and height (y), both from where it started. Keys: [u, a, y]
function pathKeys(L) {
  const { D, H } = L, w = D - 0.3, I = 0.45;
  switch (L.kind) {
    case "step": return [[0, 0, 0], [0.5, Math.min(D - 0.26, Math.max(0, D - 0.26)), H + 0.05], [1, D + I, H]];
    case "vault": { const o = D + L.depth; return [[0, 0, 0], [0.2, D - 0.42, 0.15 * H], [0.34, D - 0.25, H + 0.04], [0.46, D + L.depth / 2, H + 0.04], [0.62, o + 0.2, H], [1, o + 0.85, L.far]]; }
    case "hop": { const o = D + L.depth; return [[0, 0, 0], [0.2, D - 0.4, 0.05], [0.34, D - 0.25, H + 0.06], [0.46, D + L.depth / 2, H + 0.08], [0.65, o + 0.15, H * 0.5], [1, o + 0.95, L.far]]; }
    case "stride": { const o = D + L.depth; return [[0, 0, 0], [0.25, D - 0.25, H + 0.05], [0.42, D + L.depth / 2, H + 0.1], [1, o + 0.9, L.far]]; }
    case "mantle": return [[0, 0, 0], [0.28, w, 0], [0.66, w, H - 0.45], [0.82, D - 0.26, H + 0.02], [1, D + I, H]];
    default: { const hang = Math.max(L.y0 ?? 0, H - 1.86); return [[0, 0, L.y0 ?? 0], [0.2, w, hang + 0.25], [0.32, w, hang], [0.44, w, hang], [0.74, w, H - 0.5], [0.86, D - 0.26, H + 0.02], [1, D + I, H]]; }
  }
}
export function climbDur(L) {
  return L.kind === "step" ? 0.42 + 0.15 * L.H : L.kind === "vault" ? 0.6 : L.kind === "hop" ? 0.52 : L.kind === "stride" ? 0.4 : L.kind === "mantle" ? 0.85 : 1.2;
}
const _k = [0, 0];
export function samplePath(L, u) {
  const K = L.keys || (L.keys = pathKeys(L));
  let i = 1;
  while (i < K.length - 1 && u > K[i][0]) i++;
  const a = K[i - 1], b = K[i], k = sstep(a[0], b[0], u);
  _k[0] = mix(a[1], b[1], k); _k[1] = mix(a[2], b[2], k);
  return _k;
}

// ---------- the body (yours and friends'): ledge-relative, so it doesn't need the world, only these numbers ----------
// zW: how far ahead the face is, yT: the top above your feet, u: progress
const _v = new THREE.Vector3(), _p = new THREE.Vector3();
function legTo(r, side, fz, fy, hy, lean) {
  const leg = side ? r.legR : r.legL, shin = side ? r.shinR : r.shinL;
  const c = Math.cos(lean), s = Math.sin(lean), y = fy - hy, z = fz;
  const ly = y * c + z * s + 0.05, lz = -y * s + z * c;
  const [a, b] = legIK(lz, ly);
  leg.rotation.set(-a, 0, 0);
  if (shin) shin.rotation.x = b;
}
// per kind: [u, hipsY, lean, hands on the edge (0..1), footL [z from the face, y from the top] or null, footR …, head]
const POSE = {
  step: [[0, 0.9, 0.15, 0, null, null], [0.35, 0.84, 0.35, 0.6, null, [-0.05, 0]], [0.6, 0.78, 0.4, 0.4, [-0.1, -0.3], [0.05, 0]], [1, 0.94, 0, 0, null, null]],
  // the low vault: hips stay high, a lean onto the leading hand, knees tucked to the side, landing in a run
  hop: [[0, 0.9, 0.15, 0, null, null], [0.2, 0.72, 1.0, 1, null, null], [0.34, 0.56, 0.85, 1, null, null], [0.45, 0.6, 0.45, 0.2, null, null], [0.7, 0.84, 0.15, 0, null, null], [1, 0.94, 0, 0, null, null]],
  // the hurdle step over a kerb-high wall: upright, a lean, no hands
  stride: [[0, 0.92, 0.15, 0, null, null], [0.4, 0.9, 0.35, 0, null, null], [0.7, 0.88, 0.2, 0, null, null], [1, 0.94, 0, 0, null, null]],
  vault: [[0, 0.88, 0.2, 0, null, null], [0.2, 0.9, 0.88, 1, null, null], [0.33, 0.62, 0.95, 1, null, null], [0.42, 0.52, 0.6, 0.2, null, null], [0.6, 0.62, 0.25, 0, null, null], [0.8, 0.8, 0.15, 0, null, null], [1, 0.94, 0, 0, null, null]],
  mantle: [[0, 0.9, 0.1, 0.3, null, null], [0.28, 0.9, 0.1, 1, null, null], [0.66, 0.6, 0.85, 1, [-0.12, -0.75], [-0.1, -0.55]], [0.82, 0.55, 0.7, 0.8, [0.05, 0], [-0.1, -0.2]], [1, 0.94, 0, 0, null, null]],
  grab: [[0, 0.86, 0.05, 0, null, null], [0.2, 0.94, -0.05, 0.4, null, null], [0.32, 0.94, -0.1, 1, [-0.12, -1.75], [-0.1, -1.6]], [0.44, 0.94, -0.05, 1, [-0.12, -1.7], [-0.1, -1.55]],
    [0.74, 0.6, 0.85, 1, [-0.12, -0.75], [-0.1, -0.55]], [0.86, 0.55, 0.7, 0.8, [0.05, 0], [-0.1, -0.2]], [1, 0.94, 0, 0, null, null]],
};
let _zFar = 9;   // the far face: past it (a vault coming down the other side) the wall no longer matters
function clear(pt, zMax, yT) { return pt.z <= zMax + 1.2 * sstep(yT - 0.03, yT + 0.2, pt.y) || pt.z >= _zFar; }
function pushOut(obj, rot, at, zMax, yT) {
  if (clear(at(), zMax, yT)) return;
  const x0 = rot.x;
  let lo = 0, hi = 0;
  for (let it = 0; it < 12; it++) {           // coarse: find an angle that clears
    hi += 0.12; rot.x = x0 + hi; obj.updateWorldMatrix(false, true);
    if (clear(at(), zMax, yT)) break;
    lo = hi;
  }
  for (let it = 0; it < 5; it++) {            // fine: the smallest one that does
    const m = (lo + hi) / 2; rot.x = x0 + m; obj.updateWorldMatrix(false, true);
    if (clear(at(), zMax, yT)) hi = m; else lo = m;
  }
  rot.x = x0 + hi; obj.updateWorldMatrix(false, true);
}
export function poseClimb(r, kind, u, zW, yT, dt = 1 / 60, depth = 9) {
  const K = POSE[kind] || POSE.mantle;
  let i = 1;
  while (i < K.length - 1 && u > K[i][0]) i++;
  const a = K[i - 1], b = K[i], k = sstep(a[0], b[0], u);
  const hy = mix(a[1], b[1], k), lean = mix(a[2], b[2], k), hw = mix(a[3], b[3], k);
  r.hips.position.y = hy; r.hips.rotation.set(lean, 0, 0);
  r.headG.rotation.set(-lean * 0.6 - (kind === "grab" && u < 0.45 ? 0.35 : 0), 0, 0);
  // legs: tucked (knees up) through the move, blended toward feet planted on the wall / the top where the keys say
  for (let side = 0; side < 2; side++) {
    const leg = side ? r.legR : r.legL, shin = side ? r.shinR : r.shinL;
    const fa = a[4 + side], fb = b[4 + side], wf = (fa ? 1 - k : 0) + (fb ? k : 0);
    const tuck = Math.sin(Math.PI * Math.min(1, u)) * (side ? 0.7 : 1.1);
    const tx = -tuck - lean, ts = tuck * 1.3;
    if (wf > 0.001) {
      const A = fa || fb, B = fb || fa;
      legTo(r, side, zW + mix(A[0], B[0], k), yT + mix(A[1], B[1], k), hy, lean);
      leg.rotation.x = mix(tx, leg.rotation.x, wf); shin.rotation.x = mix(ts, shin.rotation.x, wf);
    } else { leg.rotation.set(tx, 0, 0); shin.rotation.x = ts; }
  }
  // legs can't snap: each joint turns at most so fast from the last frame (the wall rule below still has the last word)
  const LG = [r.legL, r.shinL, r.legR, r.shinR], mem = r._climbLegs, cap = 7 * Math.min(0.05, dt);
  if (mem && mem.kind === kind && u >= mem.u && u - mem.u < 0.2) LG.forEach((o, i) => { o.rotation.x = mem.x[i] + Math.max(-cap, Math.min(cap, o.rotation.x - mem.x[i])); });
  // knees and feet never go into the wall below the top: swing the thigh back until the knee clears, then the shin.
  // The limit eases off as the joint rises past the top, and the angle is found finely, so it moves smoothly frame to frame.
  _zFar = zW + depth + 0.08;
  r.g.updateWorldMatrix(true, true);
  for (let side = 0; side < 2; side++) {
    const leg = side ? r.legR : r.legL, shin = side ? r.shinR : r.shinL;
    pushOut(leg, leg.rotation, () => r.g.worldToLocal(shin.getWorldPosition(_v)), zW - 0.1, yT);
    pushOut(shin, shin.rotation, () => r.g.worldToLocal(shin.localToWorld(_v.set(0, -0.456, 0))), zW - 0.08, yT);
  }
  r._climbLegs = { kind, u, x: LG.map((o) => o.rotation.x) };
  // arms: reaching up for the edge, hands on it, pressing down as you rise over it
  r.g.updateWorldMatrix(true, true);
  for (const side of [-1, 1]) {
    const arm = side < 0 ? r.armL : r.armR, fore = side < 0 ? r.foreL : r.foreR;
    const up = kind === "grab" && u < 0.32 ? sstep(0, 0.26, u) : 0;
    arm.rotation.set(-0.3 - 2.6 * up, 0, side * 0.15); fore.rotation.set(-0.5 * (1 - up), 0, 0);
    if (kind === "stride") { const sw = Math.sin(Math.PI * Math.min(1, u)) * side; arm.rotation.set(-0.2 + 0.7 * sw, 0, side * 0.2); fore.rotation.set(-0.7, 0, 0); continue; }   // arms swing as in the run
    if (kind === "hop" && side > 0) { const sw = Math.sin(Math.PI * Math.min(1, u)); arm.rotation.set(-0.3 - 0.9 * sw, 0, 0.15 + 0.9 * sw); fore.rotation.set(-0.6 * sw, 0, 0); continue; }   // the free arm out for balance
    if (hw < 0.01) continue;
    arm.updateWorldMatrix(false, true);
    const free = r.g.worldToLocal(fore.localToWorld(_p.set(0, -0.25, 0)));
    _v.set(mix(free.x, side * 0.24, hw), mix(free.y, yT + 0.03, hw), mix(free.z, zW + 0.06, hw));
    if (_v.y < yT && _v.z > zW - 0.05) _v.z = zW - 0.05;   // below the top: in front of the wall, not in it
    r.g.localToWorld(_v);
    _p.set(side * 0.7, -0.2, -0.6).transformDirection(r.g.matrixWorld);   // elbows out and back
    reachArm(arm, fore, _v, _p, 1);
  }
}

// ---------- running a climb (yours) ----------
export function startClimb(ch, L, speed) {
  L.dur = climbDur(L) * (L.kind === "vault" || L.kind === "hop" || L.kind === "stride" ? Math.max(0.95, Math.min(1.1, 5 / Math.max(3, speed))) : 1);
  ch.climb = { L, t: 0, x0: ch.pos.x, y0: ch.pos.y, z0: ch.pos.z, h0: ch.heading, speed };
  ch.vel.set(0, 0, 0);
}
// moves the body along the path; returns true on the frame it ends
export function updateClimb(ch, dt) {
  const C = ch.climb, L = C.L;
  C.t += dt;
  const u = Math.min(1, C.t / L.dur);
  const [a, y] = samplePath(L, u);
  ch.pos.set(C.x0 + L.dx * a, C.y0 + y, C.z0 + L.dz * a);
  let dh = L.heading - C.h0;
  while (dh > Math.PI) dh -= Math.PI * 2;
  while (dh < -Math.PI) dh += Math.PI * 2;
  ch.heading = C.h0 + dh * sstep(0, 0.18, u);   // square up to the wall
  C.u = u; C.zW = L.D - a; C.yT = L.H - y;
  if (u < 1) return false;
  ch.climb = null;
  if (L.kind === "vault" || L.kind === "hop" || L.kind === "stride") ch.vel.set(L.dx, 0, L.dz).multiplyScalar(Math.max(C.speed > CLIMB.VAULT_SPEED ? 3.5 : 1.2, C.speed * 0.85));   // keep running (or walking)
  return true;
}
// what friends need to replay it: kind, progress, and the shape of the ledge
export function climbNet(C, r2) {
  const L = C.L;
  return [KINDS.indexOf(L.kind), r2(C.u || 0), r2(L.D), r2(L.H), r2(L.depth), r2(L.far), r2(L.dur)];
}
// a friend's climb: progress runs on locally between updates (so it's smooth) and leans toward what they send
export function poseClimbPeer(p, r, cl, dt, age = 0) {
  const kind = KINDS[cl[0]] || "mantle";
  let P = p.climb;
  if (!P || P.kind !== kind || Math.abs(P.L.D - cl[2]) > 0.05 || Math.abs(P.L.H - cl[3]) > 0.05 || cl[1] < P.u - 0.25)
    P = p.climb = { kind, u: cl[1], L: { kind, D: cl[2], H: cl[3], depth: cl[4], far: cl[5], dur: cl[6] || 0.8 } };
  P.u = Math.min(1, P.u + dt / P.L.dur);
  P.u += (Math.min(1, cl[1] + age / P.L.dur) - P.u) * Math.min(1, dt * 4);   // lean toward where they are by now
  const [a, y] = samplePath(P.L, P.u);
  poseClimb(r, kind, P.u, P.L.D - a, P.L.H - y, dt, P.L.depth);
}
