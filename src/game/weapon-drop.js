// R15.7 drop and pick up (Sir: "there should be a way to drop weapons and unequip them basically", the bat only
// from the street: "you gotta drop it to use other weapons you cant store it on you").
//  - B drops what is in your hand: the hand opens, the gun (or the bat) falls, tumbles, bounces once and lies on its
//    side where it lands, with whatever ammo was in it. It stays there.
//  - E next to something lying on the ground picks it up: you crouch, the gun hand reaches down and takes it, you
//    stand back up with it (a gun you already carry two of its kind of goes onto your body, put away).
//  - the bat (and the axe) are held only: no holster, no number key; holding one, Q and the number keys do nothing
//    until you drop it.
//  - friends see what you dropped, lying where it fell, and see you crouch and reach for it.
//  - 36.2 (signed in, carry-limit.js): one weapon per slot. E on a gun whose slot is taken swaps: yours goes down
//    (dropToGround) and this one comes up; the prompt says so. E also takes the swap a street pickup offers.
//  - 36.4 (death-weapons.js): the gun in your hand when you die (signed in, free roam) drops where you fell with a 60 s
//    life (then it's gone) and a number friends can ask for: their E near it sends { k: "cash", c: "gun", op: "ask" }
//    (the cash message kind, give-cash.js cashMsg passes it here); the dropper's game hands it to the first friend who
//    asks while it's still there ({ op: "give", w, mag, res }) or says it's gone. It's a street pickup for them: never
//    recorded as theirs.
import * as THREE from "three";
import { scene, net, online } from "./00-scene.js";
import { player, session } from "./05-player.js";
import { flash, overlayT } from "./14-law-loop.js";
import { WEAPONS, WI, buildWeapon, curW, godOn, gunMat, gunModels, pl, woodMat } from "./18-combat-core.js";
import { STANCE } from "./stance.js";
import { landHeightAt } from "./02-city-build.js";
import { reachArm } from "./gun-hold.js";
import { finishSwap, loadout, slotOf, swapping, syncLoadout } from "./holsters.js";
import { simNow } from "./10-damage-explosions.js";
import { placeGun } from "./grip-hands.js";
import { CARRY_NAME, carryBlocker, carryOffer, carrySlot, setCarryOffer } from "./carry-limit.js";   // 36.2 one weapon per slot

// carried in the hands only: no place on the body, so to use anything else you drop it
export const HELD_ONLY = new Set(["bat", "axe"]);
export const heldOnly = (id) => HELD_ONLY.has(id);
export const holdingHeldOnly = () => !!(WEAPONS[pl.wi] && HELD_ONLY.has(WEAPONS[pl.wi].id));

const MAX = 12, REACH = 1.5, G = 9.8;
export const DROPS = [];   // { id, mag, res, mesh, pos, vel, q, qRest, spin, half, rest, age }
const PU = { on: false, t: 0, item: null, want0: "stand", grabbed: false };
const DA = { t: 9 };   // the let-go motion of the gun hand after a drop
const T_DOWN = 0.36, T_GRAB = 0.42, T_END = 0.85, T_LET = 0.38, LEAN = 0.95;

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
const _s = new THREE.Object3D(), _sp = new THREE.Vector3(), _sq = new THREE.Quaternion(), _box = new THREE.Box3(), _up = new THREE.Vector3(0, 1, 0), _pole = new THREE.Vector3();

function modelFor(id) {   // a copy of the hand model (shared geometry and materials)
  const src = gunModels[WI[id]];
  const g = src ? src.clone(true) : buildWeapon(WEAPONS[WI[id]], gunMat, woodMat);
  g.visible = true; g.position.set(0, 0, 0); g.quaternion.identity(); g.scale.setScalar(1);
  g.traverse((o) => { o.visible = o.userData.warhead ? false : o.visible; if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
  return g;
}
// lying on its side: the gun's side (+x in gun space) up, the barrel level, turned to yaw
function restQuat(yaw, out) {
  // gun space: barrel -y, top +z, side +x. Lying down: side up (x -> world y), barrel along the ground.
  _m.makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)));
  return out.setFromRotationMatrix(_m);
}
function halfThick(mesh) {   // half the gun's thickness (gun space x), so it lies on the ground, not in it
  const save = mesh.quaternion.clone(), sp = mesh.position.clone();
  mesh.quaternion.identity(); mesh.position.set(0, 0, 0); mesh.updateWorldMatrix(true, true);
  _box.setFromObject(mesh);
  mesh.quaternion.copy(save); mesh.position.copy(sp); mesh.updateWorldMatrix(true, true);
  return { low: Math.max(0.01, -_box.min.x) };   // lying side up, its lowest point is that far under its origin
}

/** B: drop what is in your hand. Returns true if something was dropped. */
export function dropHeld() {
  if (godOn()) { flash("ALL WEAPONS · SWITCH WITH Q", "#9fe870", 1.2); return false; }
  const w = curW();
  if (!w || w.id === "fists") { flash("NOTHING IN YOUR HAND TO DROP", "#c9f6ff", 1); return false; }
  if (session.mode !== "foot" || overlayT > 0 || PU.on || player.climb || player.down > 0) return false;
  const inv = pl.inv[w.id], model = gunModels[pl.wi];
  const mesh = modelFor(w.id);
  // where it leaves the hand (the hand model's world place this frame)
  if (model) { model.updateWorldMatrix(true, false); model.matrixWorld.decompose(mesh.position, mesh.quaternion, _v); }
  else mesh.position.set(player.pos.x, player.pos.y + 1, player.pos.z);
  layDown(w, inv, mesh, 0.4);
  // the hand lets go: empty hand, no holster motion
  inv.owned = false; inv.mag = 0; inv.res = 0;
  pl.prevWi = WI.fists; pl.wi = WI.fists; pl.reloadT = 0; pl.atk = null; pl.lock = null; pl.cool = Math.max(pl.cool || 0, 0.25);
  finishSwap();
  syncLoadout(pl, "fists", simNow);
  DA.t = 0;
  flash("DROPPED " + w.name, "#c9f6ff", 1.1);
  return true;
}
// a new thing on the ground: it falls from where the mesh is, tumbling, and lies down by your feet
function layDown(w, inv, mesh, push) {
  scene.add(mesh);
  const h = player.heading, fx = Math.sin(h), fz = Math.cos(h);
  const it = {
    id: w.id, mag: w.melee ? 0 : inv.mag, res: w.melee ? 0 : inv.res, mesh,
    pos: mesh.position, q: mesh.quaternion, qRest: restQuat(h + 1.2 + (Math.random() - 0.5) * 0.8, new THREE.Quaternion()),
    vel: new THREE.Vector3(fx * push + (player.vel ? player.vel.x * 0.6 : 0), 0.2, fz * push + (player.vel ? player.vel.z * 0.6 : 0)),
    spin: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(5 + Math.random() * 3),
    rest: false, age: 0, bounced: false, ...halfThick(mesh),
  };
  DROPS.push(it);
  while (DROPS.length > MAX) removeItem(DROPS[0]);
  return it;
}
/** 36.2: put a weapon you carry on the ground at your feet, with its rounds (a swap gives it up; 36.4 can drop the one
 *  in your hand on death the same way). Off you at once; the hand empties if it held it. Returns the thing dropped. */
export function dropToGround(id, at = null) {   // at (36.4): where, when you aren't standing there (in a car)
  const w = WEAPONS[WI[id]], inv = pl.inv[id];
  if (!w || id === "fists" || !inv || !inv.owned) return null;
  const mesh = modelFor(id), h = player.heading + 0.9, p = at || player.pos;
  mesh.position.set(p.x + Math.sin(h) * 0.35, p.y + 0.9, p.z + Math.cos(h) * 0.35);
  mesh.quaternion.setFromEuler(new THREE.Euler(Math.PI / 2, h, 0));
  const it = layDown(w, inv, mesh, 0.25);
  inv.owned = false; inv.mag = 0; inv.res = 0;
  if (WEAPONS[pl.wi].id === id) { pl.prevWi = WI.fists; pl.wi = WI.fists; pl.reloadT = 0; pl.atk = null; pl.lock = null; finishSwap(); }
  else if (pl.prevWi != null && WEAPONS[pl.prevWi] && WEAPONS[pl.prevWi].id === id) pl.prevWi = WI.fists;
  syncLoadout(pl, WEAPONS[pl.wi].id, simNow);
  return it;
}
/** 36.4: the gun in your hand when you die: down where you fell for `life` seconds (then gone), with a number friends
 *  can ask for it by (death-weapons.js). Returns the thing dropped, or null. */
let nidSeq = 0;
export function dropOnDeath(id, at = null, life = 60) {
  const it = dropToGround(id, at);
  if (it) { it.dieAt = simNow + life; it.nid = (nidSeq = (nidSeq % 1e6) + 1); }
  return it;
}
// seconds a death drop has left (game time, so the wasted screen counts too); Infinity for anything else
export const dropLeft = (it) => (it && it.dieAt != null ? it.dieAt - simNow : Infinity);
function removeItem(it) {
  const i = DROPS.indexOf(it);
  if (i >= 0) DROPS.splice(i, 1);
  if (it.mesh.parent) it.mesh.parent.remove(it.mesh);
}

// the nearest thing on the ground you could pick up now
export function nearDrop() {
  if (session.mode !== "foot" || PU.on || player.air || player.climb || player.down > 0) return null;
  let best = null, bd = REACH;
  for (const it of DROPS) {
    if (!it.rest && it.age < 0.4) continue;
    const d = Math.hypot(it.pos.x - player.pos.x, it.pos.z - player.pos.z);
    if (d < bd && Math.abs(it.pos.y - player.pos.y) < 1.4) { bd = d; best = it; }
  }
  return best;
}
// ---- 36.4: a gun a friend dropped when they died (their game keeps it; we ask, the first to ask gets it)
export const gunLink = { send: null };   // give-cash.js: (to, o) -> a direct message of the cash kind
const ASK = { peer: null, n: 0, id: null, at: -1e9 };
const ASK_MS = 3000;
export function nearPeerDrop() {
  if (!online() || session.mode !== "foot" || PU.on || player.air || player.climb || player.down > 0 || overlayT > 0) return null;
  let best = null, bd = REACH;
  for (const p of net.peers.values()) for (const d of p.drops || []) {
    if (!d || !d.nid || !d.mesh || d.taken) continue;
    const q = d.mesh.position, dist = Math.hypot(q.x - player.pos.x, q.z - player.pos.z);
    if (dist < bd && Math.abs(q.y - player.pos.y) < 1.4) { bd = dist; best = { peer: p, d }; }
  }
  return best;
}
function askPeer(pd) {
  const now = performance.now();
  if (ASK.peer === pd.peer.id && ASK.n === pd.d.nid && now - ASK.at < ASK_MS) return true;   // asked already: wait for them
  if (!gunLink.send) return false;
  ASK.peer = pd.peer.id; ASK.n = pd.d.nid; ASK.id = pd.d.id; ASK.at = now;
  gunLink.send(pd.peer.id, { op: "ask", n: pd.d.nid, w: pd.d.id });
  return true;
}
const finiteXZ = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.z);
/** a direct message about a gun dropped on death (give-cash.js cashMsg passes { c: "gun" } here) */
export function gunMsg(m, from) {
  if (!m || !from) return;
  if (m.op === "ask") {   // a friend wants the gun I dropped when I died: the first one still next to it gets it
    const it = DROPS.find((x) => x.nid && x.nid === m.n && x.id === m.w && dropLeft(x) > 0 && !(PU.on && PU.item === x));
    const near = it && finiteXZ(from) && Math.hypot(from.x - it.pos.x, from.z - it.pos.z) < REACH * 2.5;
    if (!near) { if (gunLink.send) gunLink.send(from.id, { op: "gone", n: m.n }); return; }
    removeItem(it);
    if (gunLink.send) gunLink.send(from.id, { op: "give", n: m.n, w: it.id, mag: it.mag, res: it.res });
  } else if (m.op === "give" || m.op === "gone") {   // the answer to my ask
    if (ASK.peer !== from.id || ASK.n !== m.n) return;
    const id = ASK.id;
    ASK.peer = null; ASK.n = 0;
    const d = (from.drops || []).find((x) => x && x.nid === m.n);
    if (d) { d.taken = true; if (d.mesh) d.mesh.visible = false; }   // (their next update drops it from the list)
    if (m.op === "gone" || m.w !== id || WI[id] == null || id === "fists") { flash("SOMEONE GOT THERE FIRST", "#c9f6ff", 1.2); return; }
    const w = WEAPONS[WI[id]];
    const n = (v, hi) => Math.max(0, Math.min(hi, Number.isFinite(v) ? Math.floor(v) : 0));
    receive({ id, mag: w.melee ? 0 : n(m.mag, w.mag || 0), res: w.melee ? 0 : n(m.res, 2000) });   // a street pickup: never yours on the server
  }
}
export function dropPrompt(kU) {
  // 36.2: a street pickup whose slot is taken asks first (20-weapons.js updatePickups sets the offer)
  if (carryOffer && session.mode === "foot") return `${kU} — SWAP YOUR ${WEAPONS[WI[carryOffer.old]].name} FOR THE ${WEAPONS[WI[carryOffer.id]].name} · WALK AWAY TO KEEP IT`;
  const it = nearDrop() || (nearPeerDrop() || {}).d;   // 36.4: or one a friend dropped when they died
  if (!it) return "";
  const old = carryBlocker(it.id);   // 36.2: one weapon per slot (signed in): taking it leaves yours here
  return old ? `${kU} — SWAP YOUR ${WEAPONS[WI[old]].name} FOR THE ${WEAPONS[WI[it.id]].name} (${CARRY_NAME[carrySlot(it.id)]} SLOT)` : `${kU} — PICK UP ${WEAPONS[WI[it.id]].name}`;
}
/** E: pick up the nearest thing on the ground. Returns true if a pick-up started. */
export function pickupKey() {
  if (carryOffer && session.mode === "foot" && !PU.on && !swapping()) { const o = carryOffer; setCarryOffer(null); return o.accept() !== false; }   // 36.2 swap at a street pickup
  const it = nearDrop();
  if (!it && !swapping()) { const pd = nearPeerDrop(); if (pd) return askPeer(pd); }   // 36.4: a friend's death drop
  if (!it || swapping()) return false;
  PU.on = true; PU.t = 0; PU.item = it; PU.grabbed = false; PU.want0 = STANCE.want;
  if (STANCE.want === "stand") STANCE.want = "crouch";
  // face it
  player.heading = Math.atan2(it.pos.x - player.pos.x, it.pos.z - player.pos.z);
  pl.atk = null; pl.reloadT = 0;
  return true;
}
export const pickingUp = () => PU.on;

function take(it) { removeItem(it); receive(it); }
// into your inventory, and into your hand if it is held-only or your hand is empty ({ id, mag, res }: from the ground
// here, or 36.4 from a friend's game)
function receive(it) {
  const w = WEAPONS[WI[it.id]], inv = pl.inv[it.id];
  // 36.2: its slot is taken (signed in): yours goes down where this one lay, this one comes up
  const old = carryBlocker(it.id), oldName = old && WEAPONS[WI[old]].name;
  if (old) dropToGround(old);
  const had = inv.owned;
  inv.owned = true;
  if (!w.melee) { if (had) inv.res += it.mag + it.res; else { inv.mag = it.mag; inv.res = it.res; } }
  const hand = WEAPONS[pl.wi].id;
  if (HELD_ONLY.has(it.id) || hand === "fists") {
    // straight into the hand: it is already there, no holster motion
    pl.prevWi = pl.wi; pl.wi = WI[it.id]; pl.reloadT = 0; pl.atk = null; pl.cool = Math.max(pl.cool || 0, 0.2);
    finishSwap();
    syncLoadout(pl, it.id, simNow);
    if (!w.melee && inv.mag <= 0 && inv.res > 0) pl.reloadT = w.reload;
  } else syncLoadout(pl, hand, simNow);
  const s = slotOf(loadout(pl), it.id);
  if (old) flash(`SWAPPED: ${w.name} IN, ${oldName} LEFT ON THE GROUND`, "#c9f6ff", 1.4);
  else flash((had ? "+ AMMO: " : "PICKED UP ") + w.name + (s && !HELD_ONLY.has(it.id) && WI[it.id] !== pl.wi ? "  ·  ON YOUR BODY" : ""), "#c9f6ff", 1.2);
}

// each frame: things in the air fall, things on the ground stay; the pick-up runs
export function stepDrops(dt) {
  // 36.4: a gun dropped on death lies there 60 s, then it's gone
  for (let i = DROPS.length - 1; i >= 0; i--) if (dropLeft(DROPS[i]) <= 0) removeItem(DROPS[i]);
  for (const it of DROPS) {
    it.age += dt;
    if (it.rest) continue;
    it.vel.y -= G * dt;
    it.pos.addScaledVector(it.vel, dt);
    // tumbling in the air, settling onto its side as it comes down
    const sp = it.spin.length();
    if (sp > 0.01) { _q.setFromAxisAngle(_v.copy(it.spin).multiplyScalar(1 / sp), sp * dt); it.q.premultiply(_q); }
    const gy = landHeightAt(it.pos.x, it.pos.z, it.pos.y + 0.5);
    const lift = it.low;
    if (it.pos.y <= gy + lift + 0.25) it.q.slerp(it.qRest, Math.min(1, dt * 9));
    if (it.pos.y <= gy + lift) {
      it.pos.y = gy + lift;
      if (!it.bounced && it.vel.y < -1.6) { it.bounced = true; it.vel.y *= -0.28; it.vel.x *= 0.5; it.vel.z *= 0.5; it.spin.multiplyScalar(0.3); }
      else { it.rest = true; it.vel.set(0, 0, 0); it.q.copy(it.qRest); }
    }
    if (it.pos.y < -50) removeItem(it);
  }
  if (PU.on) {
    PU.t += dt;
    const it = PU.item;
    if (!it || !DROPS.includes(it) && !PU.grabbed || session.mode !== "foot" || player.down > 0 || player.air) return endPickup();
    if (!PU.grabbed && PU.t >= T_GRAB) { PU.grabbed = true; }
    if (PU.t >= T_DOWN + 0.05 && STANCE.want === "crouch" && PU.want0 === "stand") STANCE.want = "stand";
    if (PU.t >= T_END) { take(it); endPickup(); }
  }
}
function endPickup() {
  if (PU.on && STANCE.want === "crouch" && PU.want0 === "stand") STANCE.want = "stand";
  PU.on = false; PU.item = null; PU.grabbed = false;
}
const bell = (t, a, b, c) => (t <= a ? 0 : t < b ? (t - a) / (b - a) : t < c ? 1 - (t - b) / (c - b) : 0);
const ease = (x) => x * x * (3 - 2 * x);

// where a gun sits in the gun hand (as grip-hands.js places it), in the world: _sp, _sq
function inHand(rig, id) {
  rig.foreL.updateWorldMatrix(true, false);
  _s.quaternion.identity(); placeGun(_s, id); _s.updateMatrix();
  _m.multiplyMatrices(rig.foreL.matrixWorld, _s.matrix).decompose(_sp, _sq, _v);
}
/** the arms' part, after the pose is set for the frame (called with the holster swap, 20-weapons swapArms) */
export function dropArms(rig, dt) {
  // the let-go: the gun hand dips forward and comes back up, open
  if (DA.t < T_LET) {
    DA.t += dt;
    const k = Math.sin(Math.min(1, DA.t / T_LET) * Math.PI);
    rig.armL.rotation.x -= 0.45 * k; rig.foreL.rotation.x -= 0.25 * k;
  }
  if (!PU.on || !PU.item) return;
  const it = PU.item, k = ease(Math.min(1, bell(PU.t, 0.04, T_GRAB, T_END)));
  // lean over it (the legs keep their place on the ground)
  const lean = LEAN * k;
  rig.hips.rotation.x += lean; rig.legL.rotation.x -= lean; rig.legR.rotation.x -= lean;
  rig.headG.rotation.x -= lean * 0.35;
  // the gun hand down to the thing, elbow out
  _pole.set(-Math.cos(player.heading), -1, Math.sin(player.heading)).normalize();
  _w.copy(it.pos); _w.y += 0.02;
  reachArm(rig.armL, rig.foreL, _w, _pole, k);
  // the last bit: the fingers close on it and it comes up into the hand (a crouch only gets the hand so low)
  if (PU.t > T_GRAB - 0.1 && it.mesh) {
    inHand(rig, it.id);
    const f = PU.grabbed ? 1 : Math.min(1, (PU.t - (T_GRAB - 0.1)) / 0.1);
    it.pos.lerp(_sp, f * f); it.q.slerp(_sq, f * f);
    it.rest = true;
  }
}

// ---------------------------------------------------------------------------------------------------------- online
// what I dropped, for friends: [weapon number, x, y, z, qx, qy, qz, qw] per thing (at most 6, nearest first)
const r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000;
export function dropNet() {
  if (!DROPS.length) return 0;
  const near = DROPS.filter((it) => !(PU.on && PU.grabbed && PU.item === it)).slice(-6);
  return near.map((it) => {
    const a = [WI[it.id], r2(it.pos.x), r2(it.pos.y), r2(it.pos.z), r3(it.q.x), r3(it.q.y), r3(it.q.z), r3(it.q.w)];
    if (it.nid && dropLeft(it) > 0) a.push(it.nid);   // 36.4: friends may ask for this one (dropped on death)
    return a;
  });
}
// a friend picking something up: where their hand goes, and how far into the reach
export function pickupNet() { return PU.on && PU.item ? [r2(PU.item.pos.x), r2(PU.item.pos.y), r2(PU.item.pos.z), r2(PU.t)] : 0; }
// draw a friend's dropped things (meshes kept on the peer record) and their reach
export function peerDrops(p, a) {
  const list = Array.isArray(a) ? a : [];
  p.drops ||= [];
  for (let i = 0; i < Math.max(list.length, p.drops.length); i++) {
    const d = list[i], cur = p.drops[i];
    const w = d && WEAPONS[d[0]];
    if (!w || w.id === "fists") { if (cur) { scene.remove(cur.mesh); p.drops[i] = null; } continue; }
    if (!cur || cur.id !== w.id) { if (cur) scene.remove(cur.mesh); p.drops[i] = { id: w.id, mesh: modelFor(w.id) }; scene.add(p.drops[i].mesh); }
    const m = p.drops[i].mesh;
    m.position.set(d[1], d[2], d[3]); m.quaternion.set(d[4], d[5], d[6], d[7]).normalize();
    const nid = Number.isSafeInteger(d[8]) && d[8] > 0 ? d[8] : 0;   // 36.4: one friends can ask for
    if (p.drops[i].nid !== nid) { p.drops[i].nid = nid; p.drops[i].taken = false; }
    m.visible = !p.drops[i].taken;
  }
  p.drops.length = list.length;
}
export function clearPeerDrops(p) { if (p && p.drops) { for (const d of p.drops) if (d) scene.remove(d.mesh); p.drops = []; } }
export function peerPickupPose(r, pu, heading) {
  if (!Array.isArray(pu)) return;
  const t = pu[3] || 0, k = ease(Math.min(1, bell(t, 0.04, T_GRAB, T_END)));
  if (k <= 0) return;
  const lean = LEAN * k;
  r.hips.rotation.x += lean; r.legL.rotation.x -= lean; r.legR.rotation.x -= lean;
  _pole.set(-Math.cos(heading), -1, Math.sin(heading)).normalize();
  reachArm(r.armL, r.foreL, _w.set(pu[0], pu[1] + 0.02, pu[2]), _pole, k);
}
// a respawn, a new session: nothing left lying around
export function clearDrops() { while (DROPS.length) removeItem(DROPS[0]); endPickup(); DA.t = 9; }
