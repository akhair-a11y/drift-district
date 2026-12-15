// R20 (Sir): GRENADES, thrown from the TACTICAL BELT (grenade-belt.js). Hold Z to get one ready, aim with the arc,
// let go to throw. Every step is a motion of the body, in third and first person, and friends online see it:
//  1. the gun in your hand goes back to its holster first (holsters.js does that motion), so the right hand is free;
//  2. the right hand reaches back to the belt (the pouches at the back on the right), takes the next grenade and
//     brings it in front of the chest; that grenade leaves the belt (5 on a full belt, one fewer each throw);
//  3. the left hand comes over, hooks the ring and pulls the pin out (the pin and ring fall away, with a click);
//  4. while Z is held the arm cocks back over the shoulder and the arc shows where it will land (a dotted line and a
//     ring on the ground). Keep holding past COOK_AT and you let the spoon go: the grenade is cooking, the fuse runs
//     in your hand (the countdown shows); hold it to the end and it goes off in your hand;
//  5. let go of Z: the arm swings over and through, the grenade leaves the hand on the arc you saw (the spoon flies
//     off if it was still on), the arm follows through and the gun you had comes back out.
// The grenade bounces off the ground, walls, roofs, cars and people, rolls to a stop, and goes off when its fuse runs
// out (NADE.fuse from the moment the spoon goes). The blast: damage that falls off with distance (much less behind a
// wall), a shove, the game's explosion (10-damage-explosions.js explodeAt: fire, smoke, sound, shake, cars, chain
// reactions, online booms). In the deathmatch it hurts the rivals and counts as your kill.
// Online: friends see the grenades you throw fly and bounce (`m.gq`), your arms do the same motions (`m.gn`) and the
// belt with the grenades left on it (`m.gb`); the blast reaches them as an explosion (chain-boom.js).
// check:grenades covers it.
import * as THREE from "three";
import { camera, online, scene, remoteTargets } from "./00-scene.js";
import { landHeightAt } from "./02-city-build.js";
import { player, session, spawnP } from "./05-player.js";
import { modeIdx } from "./06-skids-input.js";
import { rr2 } from "./07-traffic.js";
import { peds } from "./08-peds.js";
import { explodeAt } from "./10-damage-explosions.js";
import { flash, overlayT } from "./14-law-loop.js";
import { WEAPONS, WI, aimPoint, hitPed, pl, rayHit } from "./18-combat-core.js";
import { selectWeapon } from "./20-weapons.js";
import { reachArm } from "./gun-hold.js";
import { swapping } from "./holsters.js";
import { BELT, grenadeMesh, noRays, pouchWorld, updateBelt } from "./grenade-belt.js";
import { GRENADE_R, GRENADE_TOP } from "./models/grenade.js";
import { preloadNadeSfx, sfxNade } from "./nade-sfx.js";
import { MOTION } from "./models/nade-motion.js";
import { clearKnife, dropPeerKnife, knifeNet, knifeOut, knifeSheathed, posePeerKnife, stepKnife } from "./knife.js";

export const NADE = {
  key: "Z", fuse: 3.6, speed: 17, lift: 4.6, g: 13, bounce: 0.34, slide: 0.55, roll: 7,
  R: 9, dmg: 175, lethal: 4.2, wallK: 0.3, power: 0.85,
  draw: 0.46, pin: 0.4, cock: 0.22, cookAt: 0.75, throwT: 0.34, release: 0.13, follow: 0.46,
  max: 8, peerMax: 6, stale: 0.8,
};
export const nadeStats = { thrown: 0, booms: 0, bounces: 0, inHand: 0, sent: 0, shown: 0 };
export const grenades = [];          // live grenades in the world: { m, pos, vel, fuse, spoon, rest, id, net }
const PH = { none: 0, holster: 1, draw: 2, pin: 3, hold: 4, throw: 5, follow: 6, belt: 7 };
const PH_N = Object.keys(PH);
// my action: phase, time in it, the gun to bring back, is Z held, is it armed (pin out), is it cooking
export const act = { ph: "none", t: 0, prev: -1, held: false, armed: false, cook: -1, hand: null, pouch: 0, w: 0, wl: 0, quick: false };

/* ---------------- belt state (saved) ---------------- */
const SAVE = "dd_tacbelt";
export function nadeState() {
  if (!pl.tac) {
    pl.tac = { belt: false, n: 0 };
    try { const s = JSON.parse(localStorage.getItem(SAVE) || "null"); if (s && s.b) { pl.tac.belt = true; pl.tac.n = Math.max(0, Math.min(BELT.cap, s.n | 0)); } } catch (e) { /* none */ }
  }
  return pl.tac;
}
function save() { const T = nadeState(); try { localStorage.setItem(SAVE, JSON.stringify({ b: T.belt ? 1 : 0, n: T.n })); } catch (e) { /* private mode */ } }

// the weapons store's row (gunshop.js / GunShopMenu.jsx)
export function beltShopItem() {
  const T = nadeState();
  return { id: "tacbelt", name: BELT.name, owned: T.belt, n: T.n, cap: BELT.cap, full: T.belt && T.n >= BELT.cap, free: true };
}
// take the belt (or fill it): free. Puts it on with a motion (both hands at the buckle)
export function takeBelt(quiet = false) {
  const T = nadeState();
  if (T.belt && T.n >= BELT.cap) return false;
  const fresh = !T.belt;
  T.belt = true; T.n = BELT.cap; save();
  if (fresh && session.mode === "foot" && act.ph === "none") { act.ph = "belt"; act.t = 0; sfxNade("belt", player.pos); }
  if (!quiet) flash(fresh ? BELT.name + " · 5 GRENADES (HOLD " + NADE.key + ") · KNIFE (K)" : "+ GRENADES · " + BELT.cap + "/" + BELT.cap, "#9fd26a", 1.6);
  return true;
}

/* ---------------- input ---------------- */
function canAct() {
  return session.mode === "foot" && !player.air && !(player.down > 0) && !player.climb && !player.tumble && overlayT <= 0 && pl.hp > 0;
}
export function nadeKey(down) {
  act.held = down;
  if (!down) return;
  if (act.ph !== "none" || knifeOut()) return;
  const T = nadeState();
  if (!T.belt) { flash("NO GRENADES · TAKE A " + BELT.name + " AT THE WEAPONS STORE", "#ffd27a", 1.4); return; }
  if (T.n <= 0) { flash("BELT EMPTY · REFILL AT THE WEAPONS STORE", "#ffd27a", 1.4); return; }
  if (!canAct()) return;
  act.prev = pl.wi;
  act.armed = false; act.cook = -1; act.quick = false;
  if (WEAPONS[pl.wi].id !== "fists") { selectWeapon(WI.fists); act.ph = "holster"; act.t = 0; }
  else startDraw();
}
function startDraw() {
  const T = nadeState();
  act.ph = "draw"; act.t = 0;
  act.pouch = Math.max(0, T.n - 1);   // the last grenade on the belt goes first
}

/* ---------------- the arm motions ---------------- */
const _S = new THREE.Vector3(), _f = new THREE.Vector3(), _r = new THREE.Vector3(), _tg = new THREE.Vector3(), _tl = new THREE.Vector3();
const _pole = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion();
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
// a point in the body's frame (x: to the character's left, y: up, z: forward) from the right shoulder
function bodyPt(rig, heading, x, y, z, out) {
  rig.armL.getWorldPosition(_S);
  const c = Math.cos(heading), s = Math.sin(heading);
  return out.set(_S.x + c * x + s * z, _S.y + y, _S.z - s * x + c * z);
}
// first person: a point in the camera's frame (x right, y up, z forward)
function camPt(x, y, z, out) {
  camera.updateMatrixWorld();
  return out.set(x, y, -z).applyMatrix4(camera.matrixWorld);
}
// KayKit's CC0 Throw clip (models/nade-motion.js): where each hand is, relative to its shoulder, through a real
// overarm throw. Right hand: the wind-up behind the head, the whip over the top, the follow-through; left hand: the
// counterweight that reaches out toward the target and swings back. Scaled to the game's arm.
const ARM = 0.5;
const _poleR = new THREE.Vector3(), _poleL = new THREE.Vector3();
export function clipPt(rig, heading, clip, t, side, out, pole) {
  const C = MOTION[clip], F = C.fr, x = Math.max(0, Math.min(F.length - 1.001, (t / C.dur) * (F.length - 1))), i = Math.floor(x), f = x - i;
  const a = F[i], b = F[i + 1], o = side === "l" ? 6 : 0, L = (k) => a[o + k] + (b[o + k] - a[o + k]) * f;
  (side === "l" ? rig.armR : rig.armL).getWorldPosition(_S);
  const c = Math.cos(heading), s = Math.sin(heading);
  const hx = L(0) * ARM, hy = L(1) * ARM, hz = L(2) * ARM;
  out.set(_S.x + c * hx + s * hz, _S.y + hy, _S.z - s * hx + c * hz);
  if (pole) pole.set(c * L(3) + s * L(5), L(4), -s * L(3) + c * L(5));
  return out;
}
// the Throw clip's moments (seconds into it): hand at the side, cocked behind the head, the release, end of the follow-through
const TH = { start: 0.3, cocked: 0.57, release: 0.7, through: 0.91, end: 1.367 };
// the keyed hand spots: third person (body frame) and first person (camera frame)
const KEY_TP = { chest: [0.15, -0.24, 0.3], mouthL: [0.2, -0.2, 0.34], pullL: [0.46, -0.22, 0.3], buckle: [0.19, -0.6, 0.22] };
const KEY_FP = { chest: [0.12, -0.22, 0.38], mouthL: [0.06, -0.18, 0.38], pullL: [-0.24, -0.26, 0.36], buckle: [0, -0.55, 0.3] };
function key(rig, heading, fp, name, out) {
  const K = (fp ? KEY_FP : KEY_TP)[name];
  return fp ? camPt(K[0], K[1], K[2], out) : bodyPt(rig, heading, K[0], K[1], K[2], out);
}
// where the right hand goes and how much (w), and the left hand (wl), for a phase at time t; hold: cock amount
let clipPoles = false;
function handTargets(rig, heading, fp, ph, t, pouch, outR, outL) {
  let w = 0, wl = 0;
  clipPoles = false;
  if (ph === "draw") {
    const P = pouchWorld(rig, pouch, _tl) || bodyPt(rig, heading, -0.08, -0.55, -0.15, _tl);
    if (t < 0.26) { w = smooth(t / 0.12); outR.copy(P); outR.y += 0.02; }
    else { const u = (t - 0.26) / (NADE.draw - 0.26); key(rig, heading, fp, "chest", _a); outR.copy(P).lerp(_a, smooth(u)); w = 1; }
  } else if (ph === "pin") {
    key(rig, heading, fp, "chest", outR); w = 1;
    // the left hand: to the ring (the grenade's top, in the right hand), grab, pull away
    const ring = handNadeTop(rig, _a);
    if (t < 0.2) { wl = smooth(t / 0.14); key(rig, heading, fp, "mouthL", _b); outL.copy(_b).lerp(ring, smooth(t / 0.2)); }
    else if (t < 0.26) { wl = 1; outL.copy(ring); }
    else { const u = (t - 0.26) / (NADE.pin - 0.26); key(rig, heading, fp, "pullL", _b); outL.copy(ring).lerp(_b, smooth(Math.min(1, u * 1.6))); wl = 1 - smooth((u - 0.55) / 0.45); }
  } else if (ph === "hold") {   // the wind-up: from the chest into the clip's cocked arm, the left hand reaching out
    const u = smooth(t / NADE.cock), ct = TH.start + (TH.cocked - TH.start) * u;
    key(rig, heading, fp, "chest", _a); clipPt(rig, heading, "throw", ct, "r", _b, _poleR);
    outR.copy(_a).lerp(_b, u); w = 1;
    clipPt(rig, heading, "throw", ct, "l", outL, _poleL); wl = u; clipPoles = true;
  } else if (ph === "throw") {   // the clip in real time: over the top, let go, through
    const ct = TH.cocked + (TH.through - TH.cocked) * Math.min(1, t / NADE.throwT);
    clipPt(rig, heading, "throw", ct, "r", outR, _poleR); clipPt(rig, heading, "throw", ct, "l", outL, _poleL);
    w = wl = 1; clipPoles = true;
  } else if (ph === "follow") {   // the rest of the clip, easing back into the body's own pose
    const u = t / NADE.follow, ct = TH.through + (TH.end - TH.through) * Math.min(1, u);
    clipPt(rig, heading, "throw", ct, "r", outR, _poleR); clipPt(rig, heading, "throw", ct, "l", outL, _poleL);
    w = wl = 1 - smooth((u - 0.4) / 0.6); clipPoles = true;
  } else if (ph === "belt") {   // putting the belt on: both hands to the buckle, tug it tight
    const T = 0.9, u = t / T, tug = Math.sin(Math.min(1, Math.max(0, (u - 0.35) / 0.4)) * Math.PI) * 0.05;
    key(rig, heading, fp, "buckle", outR); outR.x += 0; key(rig, heading, fp, "buckle", outL);
    const c = Math.cos(heading), s = Math.sin(heading);
    outR.x -= c * (0.07 + tug); outR.z += s * (0.07 + tug);   // right hand a little to the right, pulling
    outL.x += c * 0.07; outL.z -= s * 0.07;
    w = wl = smooth(u / 0.25) * (1 - smooth((u - 0.75) / 0.25));
  }
  return [w, wl];
}
// the grenade in the hand: at the right hand's grip point on the forearm, top up the forearm
const HAND = 0.25;
function handSpot(rig, out, quat) {
  rig.foreL.updateWorldMatrix(true, false);
  out.set(0, -HAND - 0.02, 0.025).applyMatrix4(rig.foreL.matrixWorld);
  if (quat) rig.foreL.getWorldQuaternion(quat);
  return out;
}
function handNadeTop(rig, out) {
  handSpot(rig, out);
  return out.addScaledVector(_f.set(0, 1, 0), GRENADE_TOP * 0.8);
}
// the pose for a phase on any rig (mine, or a friend's from their state)
function poseRig(rig, heading, fp, ph, t, pouch) {
  if (ph === "none" || ph === "holster") return [0, 0];
  const [w, wl] = handTargets(rig, heading, fp, ph, t, pouch, _tg, _tl);
  // elbows: right elbow out to the right and down (back when reaching to the belt), left out to the left
  const c = Math.cos(heading), s = Math.sin(heading);
  _pole.set(-c, -0.7, s);
  if (ph === "draw" && t < 0.3) _pole.set(-c - s * 0.6, -0.2, s - c * 0.6);
  if (clipPoles) _pole.copy(_poleR);
  if (w > 0.001) reachArm(rig.armL, rig.foreL, _tg, _pole, w);
  if (wl > 0.001) { if (clipPoles) _pole.copy(_poleL); else _pole.set(c, -0.8, -s); reachArm(rig.armR, rig.foreR, _tl, _pole, wl); }
  return [w, wl];
}

/* ---------------- a grenade in the hand, and loose ones ---------------- */
function handMesh() {
  if (!act.hand) { act.hand = grenadeMesh(); act.hand.visible = false; scene.add(act.hand); }
  return act.hand;
}
const debris = [];   // the pin and ring, the spoon: little parts that fall and fade
function flyPart(kind, from, vel) {
  const m = grenadeMesh();
  for (const c of m.children) c.visible = kind === "pin" ? !!c.userData.pin : !!c.userData.lever;
  m.position.copy(from); scene.add(m);
  debris.push({ m, vel: vel.clone(), t: 0, spin: new THREE.Vector3(rr2(-14, 14), rr2(-14, 14), rr2(-14, 14)) });
}
function hidePart(m, kind) { for (const c of m.children) if (c.userData[kind]) c.visible = false; }
function showAll(m) { for (const c of m.children) c.visible = true; }
let nextId = 1;
function launch(from, vel, fuse, spoonOn) {
  const m = grenadeMesh(); hidePart(m, "pin"); if (!spoonOn) hidePart(m, "lever");
  m.position.copy(from); scene.add(m);
  const g = { m, pos: from.clone(), vel: vel.clone(), fuse, rest: false, id: nextId++, spin: new THREE.Vector3(rr2(-8, 8), rr2(-3, 3), rr2(-8, 8)), lastHit: 0 };
  grenades.push(g);
  if (spoonOn) flyPart("lever", from, _a.set(vel.x * 0.2 + rr2(-1, 1), 2.5, vel.z * 0.2 + rr2(-1, 1)));
  if (grenades.length > NADE.max) boom(grenades[0]);
  return g;
}

/* ---------------- throw velocity and the arc ---------------- */
const _aim = new THREE.Vector3(), _dir = new THREE.Vector3();
export function throwVel(out) {
  aimPoint(_aim);
  _dir.subVectors(_aim, camera.position);
  if (_dir.lengthSq() < 1e-6) camera.getWorldDirection(_dir);
  _dir.normalize();
  // the crosshair's direction, a little upward (a lob), as fast as an overarm throw
  return out.copy(_dir).multiplyScalar(NADE.speed).add(_a.set(0, NADE.lift, 0));
}
// one physics step for a grenade: gravity, then bounce off whatever it hits. Returns true if it hit something
const _n = new THREE.Vector3(), _seg = new THREE.Vector3(), _np = new THREE.Vector3();
function stepBody(g, dt, sound = true) {
  let hit = false;
  if (!g.rest) g.vel.y -= NADE.g * dt;
  _seg.copy(g.vel).multiplyScalar(dt);
  const len = _seg.length();
  if (len > 1e-5) {
    _dir.copy(_seg).divideScalar(len);
    const h = rayHit(g.pos, _dir, len + GRENADE_R, "player", null);
    if (h.kind && h.kind !== "ground" && h.t <= len + GRENADE_R) {
      surfaceNormal(h, _n);
      g.pos.copy(h.point).addScaledVector(_n, GRENADE_R + 0.01);
      const vn = g.vel.dot(_n);
      if (vn < 0) { g.vel.addScaledVector(_n, -(1 + NADE.bounce) * vn); g.vel.multiplyScalar(NADE.slide); }
      if (h.kind === "ped" && h.obj && Math.abs(vn) > 6) hitPed(h.obj, 4, _dir.x, _dir.z, true);   // a knock on the head
      hit = Math.abs(vn) > 1.2; g.rest = false;
    } else g.pos.add(_seg);
  }
  // the ground, roofs and hills under it
  const gy = landHeightAt(g.pos.x, g.pos.z, g.pos.y + 0.3) + GRENADE_R;
  if (g.pos.y <= gy) {
    g.pos.y = gy;
    if (g.vel.y < 0) {
      const vy = -g.vel.y;
      if (vy > 1.4) { g.vel.y = vy * NADE.bounce; g.vel.x *= NADE.slide; g.vel.z *= NADE.slide; hit = vy > 2.2; }
      else { g.vel.y = 0; g.rest = true; }
    }
    if (g.rest) {   // rolling: slows to a stop
      const sp = Math.hypot(g.vel.x, g.vel.z), ns = Math.max(0, sp - NADE.roll * dt);
      if (sp > 1e-4) { g.vel.x *= ns / sp; g.vel.z *= ns / sp; }
    }
  } else if (g.rest && g.pos.y > gy + 0.05) g.rest = false;   // rolled off an edge
  if (hit && sound) { nadeStats.bounces++; sfxNade("bounce", g.pos); }
  return hit;
}
function surfaceNormal(h, out) {
  const p = h.point, o = h.obj;
  if (h.kind === "wall" && o) {
    const d = [[Math.abs(p.x - o.x0), -1, 0, 0], [Math.abs(p.x - o.x1), 1, 0, 0], [Math.abs(p.z - o.z0), 0, 0, -1], [Math.abs(p.z - o.z1), 0, 0, 1], [Math.abs(p.y - o.h), 0, 1, 0], [Math.abs(p.y - (o.y0 || 0)), 0, -1, 0]];
    d.sort((a, b) => a[0] - b[0]);
    return out.set(d[0][1], d[0][2], d[0][3]);
  }
  if (o && o.pos) {
    out.set(p.x - o.pos.x, 0, p.z - o.pos.z);
    if (h.kind === "veh" && o.bodyY != null && p.y > o.pos.y + o.bodyY + 0.6) out.set(0, 1, 0);
    if (out.lengthSq() < 1e-6) out.set(0, 1, 0);
    return out.normalize();
  }
  return out.set(0, 1, 0);
}
// the arc you see while holding: the same physics, to the first landing
const ARC_N = 64, ARC_DT = 1 / 30;
let arcLine = null, arcRing = null;
const arcPts = new Float32Array(ARC_N * 3);
export const arcInfo = { land: new THREE.Vector3(), n: 0, on: false };
function arcMeshes() {
  if (arcLine) return;
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(arcPts, 3));
  arcLine = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffe08a, size: 0.09, transparent: true, opacity: 0.85, depthWrite: false }));
  arcLine.frustumCulled = false; arcLine.renderOrder = 5; arcLine.visible = false; scene.add(arcLine);
  arcRing = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.75, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffb040, transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide }));
  arcRing.visible = false; arcRing.renderOrder = 5; scene.add(arcRing);
  noRays(arcLine); noRays(arcRing);
}
const _ag = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), rest: false };
function updateArc(show, from) {
  arcMeshes();
  arcInfo.on = show;
  if (!show) { arcLine.visible = arcRing.visible = false; return; }
  throwVel(_ag.vel); _ag.pos.copy(from); _ag.rest = false;
  let n = 0;
  for (; n < ARC_N; n++) {
    arcPts[n * 3] = _ag.pos.x; arcPts[n * 3 + 1] = _ag.pos.y; arcPts[n * 3 + 2] = _ag.pos.z;
    if (stepBody(_ag, ARC_DT, false) || _ag.rest) { n++; break; }
  }
  for (let k = n; k < ARC_N; k++) { arcPts[k * 3] = _ag.pos.x; arcPts[k * 3 + 1] = _ag.pos.y; arcPts[k * 3 + 2] = _ag.pos.z; }
  arcLine.geometry.attributes.position.needsUpdate = true;
  arcLine.geometry.setDrawRange(0, n);
  arcLine.visible = true;
  arcInfo.n = n; arcInfo.land.copy(_ag.pos);
  arcRing.position.set(_ag.pos.x, _ag.pos.y - GRENADE_R + 0.04, _ag.pos.z); arcRing.visible = true;
}

/* ---------------- the blast ---------------- */
const _bd = new THREE.Vector3(), _bo = new THREE.Vector3();
function blocked(x, y, z, tx, ty, tz) {
  _bo.set(x, y + 0.3, z); _bd.set(tx - x, ty - y - 0.3, tz - z);
  const d = _bd.length(); if (d < 0.5) return false;
  _bd.divideScalar(d);
  const h = rayHit(_bo, _bd, d - 0.4, "player", null);
  return h.kind === "wall";
}
export function nadeDamage(d) { return d >= NADE.R ? 0 : NADE.dmg * Math.pow(1 - d / NADE.R, 1.25); }
function boom(g) {
  const i = grenades.indexOf(g);
  if (i >= 0) grenades.splice(i, 1);
  scene.remove(g.m);
  blast(g.pos.x, g.pos.y, g.pos.z);
}
function blast(x, y, z) {
  nadeStats.booms++;
  // damage with falloff (the game's explosion below adds the shove, the fire and the cars)
  for (const p of peds) {
    if (p.seat > 0 || (p.state === "down" && p.ko)) continue;
    const dx = p.pos.x - x, dz = p.pos.z - z, d = Math.hypot(dx, dz, (p.pos.y + 0.9) - y);
    if (d >= NADE.R) continue;
    let dmg = d < NADE.lethal ? 1000 : nadeDamage(d);
    if (blocked(x, y, z, p.pos.x, p.pos.y + 1, p.pos.z)) dmg *= NADE.wallK;
    hitPed(p, dmg, dx / (d || 1), dz / (d || 1), true);
  }
  for (const p of remoteTargets) {   // friends in a fight (the deathmatch): their game takes the hit
    if (!p.pvp) continue;
    const dx = p.pos.x - x, dz = p.pos.z - z, d = Math.hypot(dx, dz);
    if (d >= NADE.R) continue;
    let dmg = d < NADE.lethal ? 160 : nadeDamage(d);
    if (blocked(x, y, z, p.pos.x, (p.pos.y || 0) + 1, p.pos.z)) dmg *= NADE.wallK;
    hitPed(p, dmg, dx / (d || 1), dz / (d || 1), true);
  }
  explodeAt(x, z, NADE.power, null, true, Math.max(y, 0.3));
}

/* ---------------- every frame ---------------- */
const _hp = new THREE.Vector3(), _hq = new THREE.Quaternion(), _v = new THREE.Vector3();
export function stepGrenades(dt) {
  const T = nadeState(), rig = player.rig;
  const fp = modeIdx === 1;
  // grenades in the world
  for (let i = grenades.length - 1; i >= 0; i--) {
    const g = grenades[i];
    g.fuse -= dt;
    if (g.fuse <= 0) { boom(g); continue; }
    const sub = Math.max(1, Math.ceil((g.vel.length() * dt) / 0.25));
    for (let k = 0; k < sub; k++) stepBody(g, dt / sub);
    g.m.position.copy(g.pos);
    const sp = g.vel.length();
    if (g.rest) { g.m.rotation.x += (g.vel.z / GRENADE_R) * dt * 0.5; g.m.rotation.z -= (g.vel.x / GRENADE_R) * dt * 0.5; }
    else { g.m.rotation.x += g.spin.x * dt; g.m.rotation.y += g.spin.y * dt; g.m.rotation.z += g.spin.z * dt; }
    if (sp < 0.05 && g.fuse < 1.2 && Math.random() < dt * 8) spawnP(g.pos.x, g.pos.y + 0.05, g.pos.z, rr2(-0.2, 0.2), rr2(0.4, 0.9), rr2(-0.2, 0.2), rr2(0.05, 0.09), 0.5, 0x9a9690, 1);   // fuse smoke
  }
  // the pin, the spoon
  for (let i = debris.length - 1; i >= 0; i--) {
    const d = debris[i]; d.t += dt;
    d.vel.y -= 9.8 * dt; d.m.position.addScaledVector(d.vel, dt);
    d.m.rotation.x += d.spin.x * dt; d.m.rotation.y += d.spin.y * dt; d.m.rotation.z += d.spin.z * dt;
    const gy = landHeightAt(d.m.position.x, d.m.position.z, d.m.position.y + 0.2) + 0.01;
    if (d.m.position.y < gy) { d.m.position.y = gy; d.vel.multiplyScalar(0.3); d.vel.y = Math.abs(d.vel.y) * 0.3; d.spin.multiplyScalar(0.4); }
    if (d.t > 6) { scene.remove(d.m); debris.splice(i, 1); }
  }
  // my action
  let inHand = act.ph === "draw" ? act.t >= 0.22 : act.ph === "pin" || act.ph === "hold" || (act.ph === "throw" && act.t < NADE.release);
  const busy = act.ph !== "none";
  if (busy && act.ph !== "belt" && !canAct()) cancel();
  if (act.ph !== "none") {
    act.t += dt;
    if (act.ph !== "belt") { pl.aimT = Math.max(pl.aimT, 0.12); pl.cool = Math.max(pl.cool, 0.1); }   // face where you aim; no shooting meanwhile
    if (act.ph === "holster") {
      if (pl.wi === WI.fists && !swapping() && pl.cool <= 0.11) startDraw();
      else if (act.t > 1.6) startDraw();
    } else if (act.ph === "draw" && act.t >= NADE.draw) { act.ph = "pin"; act.t = 0; }
    else if (act.ph === "pin") {
      if (!act.armed && act.t >= 0.26) {   // the pin comes out
        act.armed = true;
        handNadeTop(rig, _hp);
        flyPart("pin", _hp, _v.set(rr2(-0.5, 0.5) + Math.sin(player.heading + 1.5) * 1.2, 1.2, rr2(-0.5, 0.5) + Math.cos(player.heading + 1.5) * 1.2));
        hidePart(handMesh(), "pin");
        sfxNade("pin", _hp);
      }
      if (act.t >= NADE.pin) { act.ph = "hold"; act.t = 0; }
    } else if (act.ph === "hold") {
      if (act.cook < 0 && act.t >= NADE.cookAt && act.held) {   // let the spoon go: it's cooking
        act.cook = NADE.fuse;
        handSpot(rig, _hp); flyPart("lever", _hp, _v.set(rr2(-1, 1), 2.2, rr2(-1, 1)));
        hidePart(handMesh(), "lever"); sfxNade("spoon", _hp);
      }
      if (!act.held && act.t >= 0.12) { act.ph = "throw"; act.t = 0; }
    } else if (act.ph === "throw") {
      if (act.t >= NADE.release && act.hand && act.hand.visible) {
        handSpot(rig, _hp);
        launch(_hp, throwVel(_v), act.cook >= 0 ? act.cook : NADE.fuse, act.cook < 0);
        act.hand.visible = false; act.cook = -1; act.armed = false;
        nadeStats.thrown++; sfxNade("throw", _hp);
      }
      if (act.t >= NADE.throwT) { act.ph = "follow"; act.t = 0; }
    } else if (act.ph === "follow" && act.t >= NADE.follow) finish();
    else if (act.ph === "belt" && act.t >= 0.9) finish(false);
    if (act.cook >= 0) {
      act.cook -= dt;
      if (act.cook <= 0) {   // held too long: it goes off in the hand
        handSpot(rig, _hp); act.cook = -1; act.armed = false; if (act.hand) act.hand.visible = false;
        nadeStats.inHand++;
        blast(_hp.x, _hp.y, _hp.z);
        act.ph = "none"; act.t = 0;
      }
    }
  }
  // the grenade being taken off the belt, in the hand
  inHand = act.ph === "draw" ? act.t >= 0.22 : act.ph === "pin" || act.ph === "hold" || (act.ph === "throw" && act.t < NADE.release);
  if (act.ph === "draw" && act.t >= 0.22 && !act.took) { act.took = true; T.n = Math.max(0, T.n - 1); save(); const m = handMesh(); showAll(m); }
  if (act.ph === "none") act.took = false;
  // the belt on the body (the grenade in the hand is already off it)
  if (T.belt) preloadNadeSfx();   // the recordings, once there's sound
  if (rig) updateBelt(rig, T.belt, T.n, { dt, knife: knifeSheathed() });
  // the arms (after the body's own pose this frame)
  if (rig && act.ph !== "none") poseRig(rig, player.heading, fp && act.ph !== "belt", act.ph, act.t, act.pouch);
  if (act.hand) {
    act.hand.visible = !!inHand && act.ph !== "none";
    if (act.hand.visible) { handSpot(rig, _hp, _hq); act.hand.position.copy(_hp); act.hand.quaternion.copy(_hq); }
  }
  // the arc while you hold it ready
  if (act.ph === "hold" || (act.ph === "pin" && act.held)) { handSpot(rig, _hp); updateArc(act.ph === "hold", _hp); }
  else updateArc(false);
  stepKnife(dt);   // the knife (knife.js): its own arm motions, after the grenade's
  hud(T);
}
function finish(redraw = true) {
  act.ph = "none"; act.t = 0;
  if (redraw && act.prev >= 0 && act.prev !== WI.fists && pl.inv[WEAPONS[act.prev].id] && pl.inv[WEAPONS[act.prev].id].owned && canAct()) selectWeapon(act.prev);
  act.prev = -1;
}
// stopped half way (got in a car, knocked down, a cutscene): a live grenade drops at your feet, one not yet armed
// goes back on the belt
function cancel() {
  const T = nadeState(), rig = player.rig;
  if (act.armed && act.hand && act.hand.visible) {
    handSpot(rig, _hp);
    launch(_hp, _v.set(rr2(-0.5, 0.5), 0.5, rr2(-0.5, 0.5)), act.cook >= 0 ? act.cook : NADE.fuse, act.cook < 0);
  } else if (act.took) { T.n = Math.min(BELT.cap, T.n + 1); save(); }
  if (act.hand) act.hand.visible = false;
  act.ph = "none"; act.t = 0; act.armed = false; act.cook = -1; act.took = false; act.prev = -1;
}
export function clearGrenades() { for (const g of grenades.slice()) { scene.remove(g.m); } grenades.length = 0; for (const d of debris) scene.remove(d.m); debris.length = 0; cancel(); clearKnife(); }
// throw one right now (tests): from where, which way
export function throwNow(from, vel, fuse = NADE.fuse) { return launch(from, vel, fuse, true); }

/* ---------------- HUD ---------------- */
let hudEl = null, hudKey = "";
function hud(T) {
  if (typeof document === "undefined" || !document.body || !document.createElement) return;
  if (!hudEl) {
    hudEl = document.createElement("div");
    hudEl.style.cssText = "position:fixed;right:22px;bottom:150px;z-index:6;pointer-events:none;font:800 12px/1.2 ui-monospace,Menlo,monospace;letter-spacing:1.2px;color:rgba(255,255,255,0.92);text-shadow:0 1px 3px rgba(0,0,0,0.7);text-align:right";
    document.body.appendChild(hudEl);
  }
  const show = T.belt && session.mode === "foot" && overlayT <= 0;
  const cook = act.cook >= 0 ? act.cook.toFixed(1) : "";
  const k = show ? T.n + "|" + cook + "|" + act.ph : "";
  if (k === hudKey) return;
  hudKey = k;
  if (!show) { hudEl.style.display = "none"; return; }
  hudEl.style.display = "block";
  let pips = "";
  for (let i = 0; i < BELT.cap; i++) pips += `<span style="display:inline-block;width:9px;height:12px;margin-left:3px;border-radius:4px 4px 3px 3px;background:${i < T.n ? "#8fae4a" : "rgba(255,255,255,0.18)"};box-shadow:${i < T.n ? "inset 0 -3px 0 rgba(0,0,0,0.35)" : "none"}"></span>`;
  hudEl.innerHTML = `<div>GRENADES ${pips}</div><div style="opacity:.6;margin-top:3px">HOLD <b style="border:1px solid rgba(255,255,255,.5);border-radius:4px;padding:0 4px">${NADE.key}</b> THROW · KEEP HOLDING TO COOK</div>` +
    (cook ? `<div style="color:#ff6b4a;margin-top:4px;font-size:15px">COOKING ${cook}</div>` : "");
}

/* ---------------- online ---------------- */
const r2 = (v) => Math.round(v * 100) / 100;
// my part of the player state: grenades in the air, my arms' motion, the belt
export function nadesOut(m) {
  const T = nadeState();
  if (T.belt) m.gb = 1 + T.n;
  knifeNet(m);
  if (act.ph !== "none") m.gn = [PH[act.ph], r2(act.t), act.pouch, act.hand && act.hand.visible ? 1 : 0, act.armed ? 1 : 0];
  if (grenades.length) {
    const out = [];
    for (const g of grenades) if (!g.net && out.length < NADE.peerMax) out.push([g.id, r2(g.pos.x), r2(g.pos.y), r2(g.pos.z), r2(g.vel.x), r2(g.vel.y), r2(g.vel.z)]);
    if (out.length) { m.gq = out; nadeStats.sent += out.length; }
  }
  return m;
}
const peerShown = new Map();   // "peer:id" -> { m, pos, vel, to, t, peer }
let clock = 0;
// a friend's state: their grenades in the air (pictures only: their game decides the blast, which comes as a boom)
export function peerNades(peerId, m) {
  if (!m || !Array.isArray(m.gq)) { for (const [k, e] of peerShown) if (e.peer === peerId) dropPeer(k, e); return; }
  for (const a of m.gq.slice(0, NADE.peerMax)) {
    if (!Array.isArray(a) || a.length < 7 || !a.every(Number.isFinite)) continue;
    const key = peerId + ":" + a[0];
    let e = peerShown.get(key);
    if (!e) {
      const gm = grenadeMesh(); hidePart(gm, "pin"); hidePart(gm, "lever"); scene.add(gm);
      e = { m: gm, pos: new THREE.Vector3(a[1], a[2], a[3]), vel: new THREE.Vector3(a[4], a[5], a[6]), to: new THREE.Vector3(a[1], a[2], a[3]), t: clock, peer: peerId };
      peerShown.set(key, e); nadeStats.shown++;
    } else { e.vel.set(a[4], a[5], a[6]); e.to.set(a[1], a[2], a[3]); e.t = clock; if (e.pos.distanceTo(e.to) > 6) e.pos.copy(e.to); }
    e.seen = clock;
  }
  for (const [k, e] of peerShown) if (e.peer === peerId && e.seen !== clock) dropPeer(k, e);
}
function dropPeer(k, e) { scene.remove(e.m); peerShown.delete(k); }
export function stepPeerGrenades(dt) {
  clock += dt;
  for (const [k, e] of peerShown) {
    if (clock - e.t > NADE.stale) { dropPeer(k, e); continue; }
    e.to.addScaledVector(e.vel, dt); e.pos.addScaledVector(e.vel, dt); e.pos.lerp(e.to, Math.min(1, dt * 10));
    e.m.position.copy(e.pos); e.m.rotation.x += dt * 6; e.m.rotation.z += dt * 4;
  }
}
// a friend's body: their belt and their arms doing what mine do (called from posePeer, after their pose)
export function posePeerNades(p, rig, s, dt) {
  const gb = s && s.gb | 0;
  const knifeInHand = posePeerKnife(p, rig, s, dt);
  updateBelt(rig, gb > 0, gb - 1, { dt, knife: !knifeInHand });
  const gn = s && s.gn;
  const ph = Array.isArray(gn) ? PH_N[gn[0]] : null;
  if (!ph || ph === "none") { if (p.nadeHand) p.nadeHand.visible = false; return; }
  // the phase time moves on between updates
  if (p.nadeKey !== gn.join()) { p.nadeKey = gn.join(); p.nadeT = gn[1]; } else p.nadeT = (p.nadeT || 0) + dt;
  poseRig(rig, p.h != null ? p.h : rig.g.rotation.y, false, ph, p.nadeT, gn[2] | 0);
  if (!p.nadeHand) { p.nadeHand = grenadeMesh(); hidePart(p.nadeHand, "pin"); scene.add(p.nadeHand); }
  p.nadeHand.visible = !!gn[3];
  if (p.nadeHand.visible) { handSpot(rig, _hp, _hq); p.nadeHand.position.copy(_hp); p.nadeHand.quaternion.copy(_hq); }
}
export function dropPeerNades(p) { if (p && p.nadeHand) { scene.remove(p.nadeHand); p.nadeHand = null; } dropPeerKnife(p); }
export function nadesShown() { return [...peerShown.values()].map((e) => ({ peer: e.peer, pos: e.pos.clone() })); }
export { PH, BELT };
