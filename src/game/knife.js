// R20 (Sir): the KNIFE in the Tactical Belt's sheath, at the back on the left (the non-dominant side).
//  - K draws it: the gun goes away, the LEFT hand reaches back to the sheath, pulls the knife out, brings it round in
//    front of the chest and passes it to the right hand. K again puts it back the same way round, and the gun you had
//    comes back out. While it's out, left click attacks: a stab, a diagonal slash, a flat slash, in turn.
//  - the attacks are KayKit's CC0 1H_Melee_Attack_Stab / _Slice_Diagonal / _Slice_Horizontal clips
//    (models/nade-motion.js, sampled by tools/grenades/sample-motion.mjs): where each hand is through the swing,
//    played with the wind-up and the strike near real time and the recovery quicker, through the arm IK (gun-hold.js).
//  - a hit: the nearest person in front within reach at the strike (hitPed, so a friend in the deathmatch takes it
//    in their game). The knife is Kenney's CC0 combat knife (models/knife.js, built in grenade-belt.js).
//  - online: my state goes out as m.kf = [phase, time, attack]; a friend's knife shows in their hand or sheath.
import * as THREE from "three";
import { remoteTargets, scene } from "./00-scene.js";
import { player, session } from "./05-player.js";
import { modeIdx } from "./06-skids-input.js";
import { peds } from "./08-peds.js";
import { flash, overlayT } from "./14-law-loop.js";
import { WEAPONS, WI, canTarget, hitPed, mouse, pl } from "./18-combat-core.js";
import { selectWeapon } from "./20-weapons.js";
import { reachArm } from "./gun-hold.js";
import { swapping } from "./holsters.js";
import { BELT, knifeMesh, sheathWorld } from "./grenade-belt.js";
import { act as nadeAct, clipPt, nadeState } from "./grenades.js";
import { sfxNade } from "./nade-sfx.js";

export const KNIFE = {
  key: "K", draw: 0.62, sheathe: 0.56, reach: 1.45, cone: 0.45,
  // per attack: the clip, game time -> clip time (wind-up, strike, recovery), the strike moment (clip time), damage
  atk: [
    { clip: "stab", map: [[0, 0], [0.17, 0.33], [0.25, 0.43], [0.6, 1.6]], hit: 0.4, dmg: 70, gain: [0.55, 1, 1.7] },   // the clip's jab is low and short: drive it out in front
    { clip: "slashD", map: [[0, 0], [0.15, 0.33], [0.25, 0.47], [0.55, 1.0]], hit: 0.4, dmg: 50 },
    { clip: "slashH", map: [[0, 0], [0.11, 0.2], [0.19, 0.3], [0.52, 1.07]], hit: 0.25, dmg: 50 },
  ],
};
const PH = { none: 0, holster: 1, draw: 2, ready: 3, atk: 4, sheathe: 5 };
const PH_N = Object.keys(PH);
export const knifeStats = { drawn: 0, attacks: 0, hits: 0 };
// my knife: phase, time in it, which attack, the gun to bring back, which hand holds it, the mesh in the hand
export const kact = { ph: "none", t: 0, atk: 0, next: 0, prev: -1, hand: "", mesh: null, hitDone: false, lWas: false, queued: false };

function canAct() {
  return session.mode === "foot" && !player.air && !(player.down > 0) && !player.climb && !player.tumble && overlayT <= 0 && pl.hp > 0;
}
export function knifeOut() { return kact.ph !== "none"; }
// is the knife in its sheath (for the belt's look)
export function knifeSheathed() { return kact.hand === ""; }
export function knifeKey(down) {
  if (!down) return;
  if (kact.ph === "ready" || kact.ph === "atk") { startSheathe(true); return; }
  if (kact.ph !== "none") return;
  if (!nadeState().belt) { flash("NO KNIFE · TAKE A " + BELT.name + " AT THE WEAPONS STORE", "#ffd27a", 1.4); return; }
  if (nadeAct.ph !== "none" || !canAct()) return;
  kact.prev = pl.wi;
  if (WEAPONS[pl.wi].id !== "fists") { selectWeapon(WI.fists); kact.ph = "holster"; kact.t = 0; }
  else { kact.ph = "draw"; kact.t = 0; }
}
function startSheathe(redraw) { kact.ph = "sheathe"; kact.t = 0; kact.redraw = redraw; }

/* ---------------- arm motions ---------------- */
const _S = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const _tr = new THREE.Vector3(), _tl = new THREE.Vector3(), _pR = new THREE.Vector3(), _pL = new THREE.Vector3(), _pole = new THREE.Vector3();
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
function bodyPt(rig, heading, x, y, z, out) {   // body frame (x to the character's left, y up, z forward) from the right shoulder
  rig.armL.getWorldPosition(_S);
  const c = Math.cos(heading), s = Math.sin(heading);
  return out.set(_S.x + c * x + s * z, _S.y + y, _S.z - s * x + c * z);
}
const KEY = { ready: [0.06, -0.3, 0.32], guardL: [0.3, -0.3, 0.24], pass: [0.16, -0.3, 0.3], restL: [0.38, -0.62, 0.04] };
const key = (rig, h, n, out) => { const K = KEY[n]; return bodyPt(rig, h, K[0], K[1], K[2], out); };
// clip time for an attack at game time t
function clipT(A, t) {
  const M = A.map;
  for (let i = 1; i < M.length; i++) if (t <= M[i][0]) { const u = (t - M[i - 1][0]) / (M[i][0] - M[i - 1][0]); return M[i - 1][1] + (M[i][1] - M[i - 1][1]) * u; }
  return M[M.length - 1][1];
}
// targets for both hands; returns [w right, w left, which hand holds the knife ("" sheathed, "r", "l")]
function targets(rig, h, ph, t, atk) {
  let w = 0, wl = 0, hand = "";
  const c = Math.cos(h), s = Math.sin(h);
  _pR.set(-c, -0.7, s); _pL.set(c, -0.8, -s);
  if (ph === "draw" || ph === "sheathe") {
    // draw: left hand back to the grip (0..0.22), out and round to the front (..0.46), the right hand takes it (0.5)
    const T = ph === "draw" ? t : KNIFE.draw * (1 - t / KNIFE.sheathe);   // putting it away is the draw played backwards
    const grip = sheathWorld(rig, _c) || key(rig, h, "restL", _c);
    _pL.set(c * 0.6 - s * 0.9, -0.3, -s * 0.6 - c * 0.9);   // left elbow out and back to reach behind
    if (T < 0.22) { wl = smooth(T / 0.16); _tl.copy(grip); }
    else if (T < 0.46) { wl = 1; key(rig, h, "pass", _a); _tl.copy(grip).lerp(_a, smooth((T - 0.22) / 0.24)); _tl.y += Math.sin(smooth((T - 0.22) / 0.24) * Math.PI) * 0.08; }
    else { key(rig, h, "pass", _tl); wl = 1 - smooth((T - 0.5) / 0.12); _pL.set(c, -0.8, -s); }
    if (T > 0.3) { w = smooth((T - 0.3) / 0.14); key(rig, h, "pass", _a); key(rig, h, "ready", _b); _tr.copy(_a).lerp(_b, smooth((T - 0.5) / 0.12)); }
    hand = T < 0.22 ? "" : T < 0.5 ? "l" : "r";
  } else if (ph === "ready") {
    key(rig, h, "ready", _tr); key(rig, h, "guardL", _tl); w = 1; wl = 0.8; hand = "r";
  } else if (ph === "atk") {
    const A = KNIFE.atk[atk], ct = clipT(A, t), end = A.map[A.map.length - 1][0];
    clipPt(rig, h, A.clip, ct, "r", _a, _pR); clipPt(rig, h, A.clip, ct, "l", _b, _pL);
    if (A.gain) {   // stretch the right hand's path in the body frame (x left, y up, z forward) from its shoulder
      rig.armL.getWorldPosition(_S); _a.sub(_S);
      const lx = c * _a.x - s * _a.z, lz = s * _a.x + c * _a.z, gx = lx * A.gain[0], gy = _a.y * A.gain[1], gz = lz * A.gain[2];
      _a.set(_S.x + c * gx + s * gz, _S.y + gy, _S.z - s * gx + c * gz);
    }
    key(rig, h, "ready", _tr); key(rig, h, "guardL", _tl);
    // ease in from the ready pose and back out to it
    const k = Math.min(smooth(t / 0.06), 1 - smooth((t - (end - 0.14)) / 0.14));
    _tr.lerp(_a, k); _tl.lerp(_b, k); w = 1; wl = 0.8; hand = "r";
  }
  return [w, wl, hand];
}
// the knife in a hand, set by where the forearm points (the IK doesn't turn the wrist, so the thumb's side isn't
// known): right hand, a fighting grip, the blade out along the forearm and tipped up, edge down; left hand (out of
// the sheath), the blade straight on down the forearm
const _el = new THREE.Vector3(), _hd = new THREE.Vector3(), _dx = new THREE.Vector3(), _dz = new THREE.Vector3(), _M = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0);
function placeKnife(rig, mesh, hand) {
  if (!hand) { mesh.visible = false; return; }
  const fore = hand === "r" ? rig.foreL : rig.foreR;
  fore.updateWorldMatrix(true, false);
  mesh.position.set(0, -0.27, 0.025).applyMatrix4(fore.matrixWorld);
  _el.setFromMatrixPosition(fore.matrixWorld);
  _hd.copy(mesh.position).sub(_el).normalize();
  if (hand === "r") _hd.addScaledVector(UP, 0.55).normalize();
  _dx.copy(DOWN).addScaledVector(_hd, -DOWN.dot(_hd));
  if (_dx.lengthSq() < 1e-4) _dx.set(Math.sin(player.heading), 0, Math.cos(player.heading));
  _dx.normalize(); _dz.crossVectors(_dx, _hd);
  _M.makeBasis(_dx, _hd, _dz); mesh.quaternion.setFromRotationMatrix(_M);
  mesh.visible = true;
}
function poseRig(rig, h, ph, t, atk) {
  if (ph === "none" || ph === "holster") return "";
  const [w, wl, hand] = targets(rig, h, ph, t, atk);
  if (w > 0.001) reachArm(rig.armL, rig.foreL, _tr, _pR, w);
  if (wl > 0.001) reachArm(rig.armR, rig.foreR, _tl, _pL, wl);
  return hand;
}

/* ---------------- a hit ---------------- */
const _f = new THREE.Vector3();
function strike(A) {
  const h = player.heading, fx = Math.sin(h), fz = Math.cos(h), x = player.pos.x, z = player.pos.z;
  let best = null, bd = KNIFE.reach;
  const look = (p, y) => {
    const dx = p.pos.x - x, dz = p.pos.z - z, d = Math.hypot(dx, dz);
    if (d > bd || Math.abs((p.pos.y || 0) - (y || 0)) > 1.2) return;
    if (d > 0.35 && (dx * fx + dz * fz) / d < KNIFE.cone) return;
    best = p; bd = d;
  };
  for (const p of peds) if (canTarget(p)) look(p, player.pos.y);
  for (const p of remoteTargets) if (p.pvp) look(p, player.pos.y);
  if (!best) return false;
  const dx = best.pos.x - x, dz = best.pos.z - z, d = Math.hypot(dx, dz) || 1;
  hitPed(best, A.dmg, dx / d, dz / d, true);
  sfxNade("stab", best.pos);
  knifeStats.hits++;
  return true;
}

/* ---------------- every frame (from grenades.js, after the body's pose) ---------------- */
export function stepKnife(dt) {
  const rig = player.rig;
  // the knife in the hand: only made once it's first drawn, and never hit by rays (the world's line-of-sight tests)
  if (!kact.mesh && rig && kact.ph !== "none") { kact.mesh = knifeMesh(); kact.mesh.visible = false; scene.add(kact.mesh); }
  const T = nadeState();
  if (kact.ph !== "none" && (!canAct() || !T.belt)) { cancel(); }
  const lDown = !!mouse.l, edge = lDown && !kact.lWas;
  kact.lWas = lDown;
  if (kact.ph !== "none") {
    kact.t += dt;
    pl.aimT = Math.max(pl.aimT, 0.12); pl.cool = Math.max(pl.cool, 0.12);   // face where you aim; no punching meanwhile
    if (kact.ph === "holster") {
      if (pl.wi === WI.fists && !swapping()) { kact.ph = "draw"; kact.t = 0; }
      else if (kact.t > 1.6) { kact.ph = "draw"; kact.t = 0; }
    } else if (kact.ph === "draw") {
      if (kact.t >= 0.22 && !kact.out) { kact.out = true; knifeStats.drawn++; sfxNade("draw", sheathWorld(rig, _f) || player.pos); }
      if (kact.t >= KNIFE.draw) { kact.ph = "ready"; kact.t = 0; }
    } else if (kact.ph === "ready") {
      if (pl.wi !== WI.fists) startSheathe(false);   // picked a gun: the knife goes away first
      else if (edge || kact.queued || (lDown && kact.t > 0.08)) startAtk();
    } else if (kact.ph === "atk") {
      const A = KNIFE.atk[kact.atk], ct = clipT(A, kact.t), end = A.map[A.map.length - 1][0];
      if (!kact.swung && ct >= A.hit - 0.08) { kact.swung = true; sfxNade("slash", player.pos); }
      if (!kact.hitDone && ct >= A.hit) { kact.hitDone = true; strike(A); }
      if (edge && kact.t > end * 0.4) kact.queued = true;
      if (kact.t >= end) { kact.ph = "ready"; kact.t = 0; }
    } else if (kact.ph === "sheathe") {
      if (kact.t >= KNIFE.sheathe * (1 - 0.22 / KNIFE.draw) && kact.out) { kact.out = false; sfxNade("sheathe", sheathWorld(rig, _f) || player.pos); }
      if (kact.t >= KNIFE.sheathe) finish();
    }
  }
  kact.hand = rig ? poseRig(rig, player.heading, kact.ph, kact.t, kact.atk) : "";
  if (kact.mesh) placeKnife(rig, kact.mesh, kact.hand);
}
function startAtk() {
  kact.ph = "atk"; kact.t = 0; kact.atk = kact.next; kact.next = (kact.next + 1) % KNIFE.atk.length;
  kact.hitDone = false; kact.swung = false; kact.queued = false; knifeStats.attacks++;
}
function finish() {
  const redraw = kact.redraw, prev = kact.prev;
  kact.ph = "none"; kact.t = 0; kact.prev = -1; kact.out = false; kact.hand = "";
  if (redraw && prev >= 0 && prev !== WI.fists && pl.inv[WEAPONS[prev].id] && pl.inv[WEAPONS[prev].id].owned && canAct()) selectWeapon(prev);
}
// stopped half way (a car, knocked down, a cutscene): the knife goes straight back in its sheath
function cancel() { kact.ph = "none"; kact.t = 0; kact.prev = -1; kact.out = false; kact.hand = ""; kact.queued = false; }
export function clearKnife() { cancel(); if (kact.mesh) kact.mesh.visible = false; }

/* ---------------- online ---------------- */
const r2 = (v) => Math.round(v * 100) / 100;
export function knifeNet(m) {
  if (kact.ph !== "none" && kact.ph !== "holster") m.kf = [PH[kact.ph], r2(kact.t), kact.atk];
  return m;
}
// a friend's knife (called with their pose, after their grenade arms); returns true when it's out of their sheath
export function posePeerKnife(p, rig, s, dt) {
  const kf = s && s.kf, ph = Array.isArray(kf) ? PH_N[kf[0]] : null;
  if (!ph || ph === "none" || ph === "holster") { if (p.knifeMesh) p.knifeMesh.visible = false; return false; }
  if (p.knifeKey !== kf.join()) { p.knifeKey = kf.join(); p.knifeT = +kf[1] || 0; } else p.knifeT = (p.knifeT || 0) + dt;
  const atk = Math.max(0, Math.min(KNIFE.atk.length - 1, kf[2] | 0));
  const hand = poseRig(rig, p.h != null ? p.h : rig.g.rotation.y, ph, p.knifeT, atk);
  if (!p.knifeMesh) { p.knifeMesh = knifeMesh(); scene.add(p.knifeMesh); }
  placeKnife(rig, p.knifeMesh, hand);
  return hand !== "";
}
export function dropPeerKnife(p) { if (p && p.knifeMesh) { scene.remove(p.knifeMesh); p.knifeMesh = null; } }
export { PH as KNIFE_PH };
