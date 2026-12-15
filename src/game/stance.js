// Priority edit P2: stance and body lean for the player (and how friends see them online).
//  - C on foot: crouch (again: stand). SHIFT + C: lie prone (again: stand). SPACE, or sprinting off from a crouch,
//    stands you up. In a vehicle C still looks behind (same key, see 33-input-handlers.js).
//  - Crouched: hips 0.34 m lower with the knees bent over planted feet (gait.js hipDrop), chest over the knees,
//    about half walking speed, no sprint or dash. Prone: flat on the belly, propped on the elbows, crawling slowly;
//    the body is centred on player.pos (head 0.85 m ahead, feet 0.85 m behind) and both ends are pushed out of walls.
//    Aiming works in every stance (the gun-hand IK in gun-hold.js works in the body's own frame).
//  - The camera, the hitbox (what bullets hit), where NPCs and police aim, and the online state all follow the stance.
//  - Body lean: a spring-damper per axis drives the upper body from how you speed up, slow down and turn, so it
//    leans into a start, rocks back on a stop and banks into a turn, with a little overshoot; the legs are counter-turned
//    so planted feet stay planted, and the head keeps the eyes level.
import * as THREE from "three";
import { player, pushWorld, session } from "./05-player.js";
import { landHeightAt } from "./02-city-build.js";
import { nearColliders } from "./01-city-layout.js";

const CROUCH_DROP = 0.34, PRONE_BACK = 0.85, PRONE_LIFT = 0.2;
export const STANCE = {
  want: "stand",   // stand | crouch | prone
  c: 0, p: 0,      // eased amounts: crouch 0..1, prone 0..1 (prone passes through a crouch)
  crawl: 0,        // crawl cycle phase (radians)
  prevH: null,
  // body lean spring state: pitch (forward +) and roll (to the body's right +)
  lp: 0, lpv: 0, lr: 0, lrv: 0, pvx: 0, pvz: 0, ph: null, turn: 0,
};
export const stanceLow = () => STANCE.want !== "stand";
export const isProne = () => STANCE.want === "prone";
// how fast you move in this stance (multiplies the walk speed); sprint and dash are off while low
export const stanceSpeed = () => 1 - 0.52 * STANCE.c * (1 - STANCE.p) - 0.78 * STANCE.p;
// how far down the camera, the eyes and the chest go
export const stanceDrop = () => 0.42 * STANCE.c * (1 - STANCE.p) + 1.1 * STANCE.p;
// the chest height other people aim at (standing 1.15 m)
export const stanceAimY = (c = STANCE.c, p = STANCE.p) => 1.15 - 0.33 * c * (1 - p) - 0.93 * p;

const _e = new THREE.Vector3(), _f = { pos: new THREE.Vector3() };
function endBlocked(x, z, y) {
  for (const c of nearColliders(x, z, 1)) if (c.h > y + 0.4 && !(c.y0 > y + 1.2) && x > c.x0 - 0.2 && x < c.x1 + 0.2 && z > c.z0 - 0.2 && z < c.z1 + 0.2) return true;
  return false;
}
// can you lie down here? head and feet both need floor room
export function proneRoom() {
  const s = Math.sin(player.heading), c = Math.cos(player.heading), y = player.pos.y;
  for (const k of [-PRONE_BACK, 0.45, PRONE_BACK]) {
    const x = player.pos.x + s * k, z = player.pos.z + c * k;
    if (endBlocked(x, z, y)) return false;
    if (Math.abs(landHeightAt(x, z, y + 0.5) - y) > 0.35) return false;   // an edge or a step: not flat enough
  }
  return true;
}
export function canChangeStance() {
  return session.mode === "foot" && !player.air && !player.tumble && !(player.down > 0) && !player.attached;
}
// C: crouch / stand. SHIFT + C: prone / stand.
export function toggleStance(prone) {
  if (!canChangeStance()) return false;
  if (prone) STANCE.want = STANCE.want === "prone" ? "stand" : proneRoom() ? "prone" : STANCE.want;
  else STANCE.want = STANCE.want === "stand" ? "crouch" : STANCE.want === "prone" ? "crouch" : "stand";
  return true;
}
// SHIFT held while moving from a crouch (not prone) for a moment: get up and run
export function sprintStand(dt, moving, shift) {
  STANCE.sh = STANCE.want === "crouch" && moving && shift ? (STANCE.sh || 0) + dt : 0;
  if (STANCE.sh > 0.3) { STANCE.want = "stand"; STANCE.sh = 0; }
}
export function standUp() { STANCE.want = "stand"; }
export function resetStance() { STANCE.want = "stand"; STANCE.c = 0; STANCE.p = 0; STANCE.lp = STANCE.lpv = STANCE.lr = STANCE.lrv = 0; STANCE.ph = null; STANCE.prevH = null; }

// per frame, after on-foot movement (35b): ease the stance, cap prone turning, keep a prone body out of walls
export function stepStance(dt, busy, attacking) {
  if (attacking && STANCE.want === "prone") STANCE.want = "crouch";   // a punch or a swing from the floor: up onto a knee first
  if (session.mode !== "foot" || player.air || player.tumble || player.down > 0 || busy) {
    if (STANCE.want !== "stand" || STANCE.c || STANCE.p) resetStance();
    STANCE.prevH = player.heading;
    return;
  }
  const wc = STANCE.want === "stand" ? 0 : 1, wp = STANCE.want === "prone" ? 1 : 0;
  // getting down: crouch first, then forward onto the belly; getting up: off the belly, then up off the knees
  const rc = 5.5, rp = 2.4;   // down onto the belly in about 0.4 s
  if (wp > STANCE.p) { STANCE.c += (1 - STANCE.c) * Math.min(1, rc * 1.6 * dt); if (STANCE.c > 0.6) STANCE.p = Math.min(1, STANCE.p + rp * dt); }
  else if (wp < STANCE.p) { STANCE.p = Math.max(0, STANCE.p - rp * dt); STANCE.c = Math.max(STANCE.c, 0.85); }
  else STANCE.c += (wc - STANCE.c) * Math.min(1, rc * dt);
  if (Math.abs(STANCE.c - wc) < 0.002 && STANCE.p === wp) STANCE.c = wc;
  // lying down you turn slowly (a body has to shuffle round on its elbows)
  if (STANCE.prevH != null && STANCE.p > 0.3) {
    let dh = player.heading - STANCE.prevH;
    while (dh > Math.PI) dh -= Math.PI * 2;
    while (dh < -Math.PI) dh += Math.PI * 2;
    const mx = 2.6 * dt;
    if (Math.abs(dh) > mx) player.heading = STANCE.prevH + Math.sign(dh) * mx;
  }
  STANCE.prevH = player.heading;
  if (STANCE.p > 0.05) {
    // head and feet out of walls, poles and cars' worth of colliders: push the body along with them
    const s = Math.sin(player.heading), c = Math.cos(player.heading), k = PRONE_BACK * STANCE.p;
    for (const sg of [1, -1]) {
      _f.pos.set(player.pos.x + s * k * sg, player.pos.y, player.pos.z + c * k * sg);
      _e.copy(_f.pos);
      pushWorld(_f, 0.22);
      player.pos.x += _f.pos.x - _e.x; player.pos.z += _f.pos.z - _e.z;
    }
    STANCE.crawl += Math.min(player.vel.length(), 2) * 5.2 * dt;
  }
}

// body lean from acceleration and turning (spring-damper, a little under-damped so it settles with a sway)
const LK = 95, LC = 12;
export function stepLean(dt, vel, heading, aiming) {
  if (dt <= 0) return;
  if (STANCE.ph == null) { STANCE.ph = heading; STANCE.pvx = vel.x; STANCE.pvz = vel.z; }
  const ax = (vel.x - STANCE.pvx) / dt, az = (vel.z - STANCE.pvz) / dt;
  STANCE.pvx = vel.x; STANCE.pvz = vel.z;
  let dh = heading - STANCE.ph;
  while (dh > Math.PI) dh -= Math.PI * 2;
  while (dh < -Math.PI) dh += Math.PI * 2;
  STANCE.ph = heading;
  STANCE.turn += (dh / dt - STANCE.turn) * Math.min(1, 10 * dt);
  const s = Math.sin(heading), c = Math.cos(heading);
  const af = ax * s + az * c;                          // speeding up along where you face
  const sp = Math.hypot(vel.x, vel.z);
  const lat = sp * STANCE.turn;                        // sideways (centripetal) acceleration of a turn, to the left +
  const low = 1 - 0.6 * STANCE.c * (1 - STANCE.p);    // crouched: a lower, steadier body
  const k = (aiming ? 0.35 : 1) * low * (1 - STANCE.p);
  const tp = THREE.MathUtils.clamp(af * 0.02, -0.14, 0.16) * k;
  const tr = THREE.MathUtils.clamp(-lat * 0.022, -0.15, 0.15) * k;   // bank into the turn
  const h = Math.min(dt, 1 / 30);
  STANCE.lpv += (LK * (tp - STANCE.lp) - LC * STANCE.lpv) * h; STANCE.lp += STANCE.lpv * h;
  STANCE.lrv += (LK * (tr - STANCE.lr) - LC * STANCE.lrv) * h; STANCE.lr += STANCE.lrv * h;
  if (!Number.isFinite(STANCE.lp + STANCE.lr)) STANCE.lp = STANCE.lpv = STANCE.lr = STANCE.lrv = 0;
}

const lerp = (a, b, k) => a + (b - a) * k;
function blendRot(o, x, y, z, k) { o.x = lerp(o.x, x, k); o.y = lerp(o.y, y, k); o.z = lerp(o.z, z, k); }
// put a rig into its stance on top of the pose it already has (shared by the player and friends).
// c / p: crouch and prone amounts; crawl: crawl phase; moving: 0..1; aiming: holding a gun up;
// lean: [pitch, roll] from stepLean (0 for friends, who get theirs from their speed); planted: the legs were posed by
// the planted-feet gait, so turning the hips must not swing the feet.
export function poseStance(r, pos, heading, c, p, crawl, moving, aiming, lean, planted) {
  poseStanceBody(r, pos, heading, c, p, crawl, moving, aiming, lean, planted);
  shoes(r, c, p, planted ? r.footRoll : null);
}
function poseStanceBody(r, pos, heading, c, p, crawl, moving, aiming, lean, planted) {
  const lp = lean ? lean[0] : 0, lr = lean ? lean[1] : 0;
  // lean (and the crouch's chest over the knees): turn the hips, turn the legs back so the feet don't move
  const crouchLean = 0.32 * c * (1 - p) * (aiming ? 0.45 : 1);
  const pitch = lp + crouchLean;
  if (pitch || lr) {
    r.hips.rotation.x += pitch; r.hips.rotation.z += lr;
    if (planted) { r.legL.rotation.x -= pitch; r.legR.rotation.x -= pitch; r.legL.rotation.z -= lr; r.legR.rotation.z -= lr; }
    r.headG.rotation.x -= pitch * 0.75; r.headG.rotation.z -= lr * 0.6;   // eyes stay level
  }
  if (!planted && c > 0 && p < 1) {   // no gait (a friend standing still, or the gait is off): bend the knees for the crouch
    const k = c * (1 - p);
    r.hips.position.y -= CROUCH_DROP * k;
    r.legL.rotation.x -= 1.05 * k; r.legR.rotation.x -= 1.05 * k;
    if (r.shinL) { r.shinL.rotation.x += 1.6 * k; r.shinR.rotation.x += 1.6 * k; }
  }
  if (p <= 0) return;
  // prone: the whole rig goes flat (face down), centred on pos, resting on the chest and elbows
  const k = p, sw = Math.sin(crawl) * moving;
  r.g.rotation.set(k * Math.PI / 2, heading, 0, "YXZ");
  const back = PRONE_BACK * k * (k < 1 ? k : 1);
  r.g.position.set(pos.x - Math.sin(heading) * back, pos.y + PRONE_LIFT * k, pos.z - Math.cos(heading) * back);
  r.hips.position.y = lerp(r.hips.position.y, 0.94, k);
  blendRot(r.hips.rotation, -0.2, 0, 0.04 * sw, k);   // chest up off the ground, on the elbows
  blendRot(r.headG.rotation, -0.85, 0, 0, k);   // head up, looking along the ground
  // legs straight back, slightly apart; crawling draws one knee up and out at a time
  const kl = Math.max(0, sw), kr = Math.max(0, -sw);
  blendRot(r.legL.rotation, 0.08 - 0.25 * kl, 0, 0.12 + 0.55 * kl, k);
  blendRot(r.legR.rotation, 0.08 - 0.25 * kr, 0, -0.12 - 0.55 * kr, k);
  if (r.shinL) { blendRot(r.shinL.rotation, 0.15 + 1.1 * kl, 0, 0, k); blendRot(r.shinR.rotation, 0.15 + 1.1 * kr, 0, 0, k); }
  if (!aiming) {   // propped on the forearms, reaching ahead in turn while crawling
    blendRot(r.armL.rotation, -1.75 - 0.35 * sw, 0, 0.3, k);
    blendRot(r.armR.rotation, -1.75 + 0.35 * sw, 0, -0.3, k);
    blendRot(r.foreL.rotation, -1.2 + 0.3 * sw, 0, 0, k);
    blendRot(r.foreR.rotation, -1.2 - 0.3 * sw, 0, 0, k);
  }
}
// there is no ankle joint: the shoe turns with the shin. Crouched, turn the shoe back flat on the ground (about the
// ankle); prone, point the toes back along the ground. Standing, the shoes are left exactly as the rig built them.
const ANK_Y = -0.4;
// roll: on planted-feet gait (gait.js r.footRoll, + = toes up; r.footK = how much it's striding): flat while a foot is
// down, heel strike and toe off as captured; crouching and lying down take over from it; standing still, as it was
function shoes(r, c, p, roll) {
  const B = r.base && r.base.shown && r.base.B;
  for (const [P, leg, shin, i] of [[r.legPartsL, r.legL, r.shinL, 0], [r.legPartsR, r.legR, r.shinR, 1]]) {
    const g = roll && r.footK > 0.02 ? (1 - c) * (1 - p) * Math.min(1, r.footK) : 0, flat = -(r.hips.rotation.x + leg.rotation.x + shin.rotation.x);
    const a = c > 0.001 || p > 0.001 || g ? flat * (c * (1 - p) + g) - (g ? roll[i] * g : 0) + 1.15 * p : 0;
    const F = B && B[i ? "footR" : "footL"];
    if (F) F.rotation.x = a;   // BASE: its foot bones turn about the ankle the same way
    if (!P || !P.shoe) continue;
    for (const m of [P.shoe, P.sole]) {
      if (!m) continue;
      if (!a) { if (m.rotation.x) { m.rotation.x = 0; m.position.set(0, 0, 0); } continue; }
      // rotate about the ankle (0, ANK_Y, 0) in shin space
      m.rotation.x = a;
      m.position.set(0, ANK_Y - (ANK_Y * Math.cos(a)), -(ANK_Y * Math.sin(a)));
    }
  }
}
// how the player's rig looks this frame (35b calls this before the pose blend and the gun hold)
export function posePlayerStance(ch, dt, planted, aiming, active) {
  if (!active) { shoes(ch.rig, 0, 0); return; }   // in a car, in the air, knocked down: just make sure the shoes are back
  const moving = Math.min(1, ch.animSpeed / 1.2);
  poseStance(ch.rig, ch.pos, ch.heading, STANCE.c, STANCE.p, STANCE.crawl, moving, aiming, [STANCE.lp, STANCE.lr], planted);
}

// what a bullet hits on a standing, crouched or prone body: [height, radius] spheres up the body, or along it when flat
const _hs = [];
function sph(o, d, x, y, z, r) {
  const ox = o.x - x, oy = o.y - y, oz = o.z - z;
  const b = ox * d.x + oy * d.y + oz * d.z, cc = ox * ox + oy * oy + oz * oz - r * r, disc = b * b - cc;
  if (disc < 0) return Infinity;
  const t = -b - Math.sqrt(disc);
  return t > 0 ? t : cc < 0 ? 0.001 : Infinity;
}
export function stanceSpheres(pos, heading, c, p, out = _hs) {
  out.length = 0;
  const s = Math.sin(heading), co = Math.cos(heading);
  if (p > 0.5) {   // flat along the ground
    for (const [a, y, r] of [[-0.62, 0.18, 0.22], [-0.12, 0.2, 0.26], [0.38, 0.24, 0.27], [0.86, 0.32, 0.17]])
      out.push([pos.x + s * a, pos.y + y, pos.z + co * a, r]);
    return out;
  }
  const k = c, f = 0.16 * k;   // crouched: lower, and the chest and head forward over the knees
  out.push([pos.x, pos.y + lerp(0.6, 0.42, k), pos.z, 0.33]);
  out.push([pos.x + s * f, pos.y + lerp(1.25, 0.92, k), pos.z + co * f, 0.36]);
  out.push([pos.x + s * f * 1.4, pos.y + lerp(1.68, 1.25, k), pos.z + co * f * 1.4, 0.17]);
  return out;
}
export function stanceHit(o, d, pos, heading, c, p) {
  let t = Infinity;
  for (const q of stanceSpheres(pos, heading, c, p)) t = Math.min(t, sph(o, d, q[0], q[1], q[2], q[3]));
  return t;
}
// was this point a head hit? (the last sphere is the head)
export function stanceHead(pt, pos, heading, c, p) {
  const S = stanceSpheres(pos, heading, c, p), h = S[S.length - 1];
  return Math.hypot(pt.x - h[0], pt.y - h[1], pt.z - h[2]) < h[3] + 0.06 && (p > 0.5 || pt.y - pos.y > h[1] - pos.y - 0.15);
}
