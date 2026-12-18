// Shared-world police (priority edit P6). Each player's game still runs its own police force, sent out while that
// player is wanted. What changed: every officer and every police car now picks its target among all wanted players
// nearby (you, and friends online whose stars are above 0), by one fixed rule, and sticks with it:
//   score = distance - stars * COPTEAM.starM - (COPTEAM.ownBias if it's the player this force was sent for)
//           + COPTEAM.crowd for every other unit of mine already on that player (so the heat is shared out)
// lowest score wins; a unit keeps its target for at least COPTEAM.hold seconds and only switches to someone whose
// score is COPTEAM.switchBy better, so cops don't flip between players. A friend more than COPTEAM.remoteMax away is
// never picked (the force goes back to its own player). Players with no stars are never targets.
// A friend targeted by my cops is shot at (hits go to their game as "copfire"), chased, rammed only at 4+ of THEIR
// stars, and can be cuffed ("bust"). Friends' cops count as watching me: while one has eyes on me I can't evade.
import * as THREE from "three";
import { net, online } from "./00-scene.js";
import { car } from "./04-vehicles.js";
import { waterAt, SWIM_DEPTH } from "./water.js";
import { player, session } from "./05-player.js";
import { rr2 } from "./07-traffic.js";
import { damageVehicle } from "./10-damage-explosions.js";
import { hasLOS, law } from "./11-wanted.js";
import { busted, overlayT } from "./14-law-loop.js";
import { addTracer, muzzleFlash, playerHurt, rayHit } from "./18-combat-core.js";
import { netDirect } from "./23-online.js";

export const COPTEAM = { hold: 6, switchBy: 12, starM: 12, ownBias: 8, crowd: 3, remoteMax: 90, seeCar: 72, seePed: 48 };
export const copStats = { switches: 0, fired: 0, hits: 0, busts: 0, seenBy: 0 };
const ME = { id: "me", me: true, pos: new THREE.Vector3(), vel: new THREE.Vector3(), stars: 0, foot: true, peer: null };
const remotes = new Map();
export const wantedList = [];

// once a frame (updateLaw): who is wanted right now, and where
export function refreshTargets(dt) {
  for (const t of wantedList) { t.n = t.nNext || 0; t.nNext = 0; }
  wantedList.length = 0;
  if (law.stars > 0) {
    ME.foot = session.mode === "foot";
    ME.pos.copy(ME.foot ? player.pos : car.pos); ME.vel.copy(ME.foot ? player.vel : car.vel); ME.stars = law.stars;
    wantedList.push(ME);
  }
  if (!online()) return;
  for (const p of net.peers.values()) {
    const s = p.st;
    if (!s || !(s.ws > 0)) { remotes.delete(p.id); continue; }
    let t = remotes.get(p.id);
    if (!t) { t = { id: p.id, me: false, peer: p, pos: new THREE.Vector3(), vel: new THREE.Vector3(), stars: 0, foot: true, prev: null }; remotes.set(p.id, t); }
    const driving = s.m === "d" && s.v;
    const x = driving ? p.vx ?? s.v.x : p.x ?? s.p[0], y = driving ? p.vy ?? s.v.y : p.y ?? s.p[1], z = driving ? p.vz ?? s.v.z : p.z ?? s.p[2];
    if (driving) t.vel.set(s.v.vx || 0, 0, s.v.vz || 0);
    else if (t.prev && dt > 0) t.vel.set((x - t.prev.x) / dt, 0, (z - t.prev.z) / dt).clampLength(0, 12);
    t.prev = t.prev || new THREE.Vector3(); t.prev.set(x, y, z);
    t.pos.set(x, y, z); t.stars = s.ws; t.foot = !driving;
    wantedList.push(t);
  }
}
const score = (t, x, z, u) => Math.hypot(t.pos.x - x, t.pos.z - z) - t.stars * COPTEAM.starM - (t.me ? COPTEAM.ownBias : 0) + COPTEAM.crowd * Math.max(0, (t.n || 0) - (u.tg === t ? 1 : 0));
const allowed = (t, x, z) => t.me || Math.hypot(t.pos.x - x, t.pos.z - z) < COPTEAM.remoteMax;
// a unit (police car or officer) at x, z: its target, kept stable
export function pickTarget(u, x, z, dt) {
  u.tgHold = (u.tgHold || 0) - dt;
  let cur = u.tg && wantedList.includes(u.tg) && allowed(u.tg, x, z) ? u.tg : null;
  let best = null, bs = 1e9;
  for (const t of wantedList) { if (!allowed(t, x, z)) continue; const s = score(t, x, z, u); if (s < bs) { bs = s; best = t; } }
  if (!cur || (best && best !== cur && u.tgHold <= 0 && bs < score(cur, x, z, u) - COPTEAM.switchBy)) {
    if (cur && best !== cur) copStats.switches++;
    cur = best; u.tgHold = COPTEAM.hold;
  }
  u.tg = cur;
  if (cur) cur.nNext = (cur.nNext || 0) + 1;   // units on each player, counted for the next frame
  return cur;   // null (nobody wanted) or ME: the caller chases me the usual way
}
// a friend this unit should go after, or null
export function remoteTarget(u, x, z, dt) { const t = pickTarget(u, x, z, dt); return t && !t.me ? t : null; }
// an officer firing at a friend: same odds as at you; a hit goes to their game
export function copFireRemote(p, t, dmg, accuracy) {
  const o = new THREE.Vector3(p.pos.x + Math.sin(p.heading) * 0.5, p.pos.y + 1.4, p.pos.z + Math.cos(p.heading) * 0.5);
  const miss = Math.random() > accuracy;
  const aim = new THREE.Vector3(t.pos.x + (miss ? rr2(-1.6, 1.6) : 0), t.pos.y + (t.foot ? 1.15 : 0.8) + (miss ? rr2(-0.5, 0.9) : 0), t.pos.z + (miss ? rr2(-1.6, 1.6) : 0));
  const d = aim.clone().sub(o); const L = d.length(); d.divideScalar(L || 1);
  const h = rayHit(o, d, L, p, null);
  const blocked = (h.kind === "wall" || h.kind === "ground") && h.t < L - 0.6;
  muzzleFlash(o, false);
  addTracer(o, blocked ? h.point : aim);
  copStats.fired++;
  if (!miss && !blocked) { copStats.hits++; netDirect(t.peer.id, { k: "copfire", d: dmg, x: Math.round(p.pos.x * 10) / 10, z: Math.round(p.pos.z * 10) / 10 }); }
}
export function copBustRemote(t) { copStats.busts++; netDirect(t.peer.id, { k: "bust" }); }
// Use actual elevation, including under piers and bridges. Peers send feet height.
export function swimmingTarget(pos, depth = SWIM_DEPTH - 0.22) {
  const w = waterAt(pos.x, pos.z);
  return !!w && pos.y < w.y - depth;
}
export function hiddenDiver() {
  return session.mode === "foot" && swimmingTarget(player.pos, SWIM_DEPTH + 0.3);
}
// messages from a friend's cops
export function copNetMsg(m) {
  // A delayed hit or arrest can arrive after the player has gone overboard.
  if ((m.k === "copfire" || m.k === "bust") && session.mode === "foot" && swimmingTarget(player.pos)) return true;
  if (m.k === "copfire") {
    if (overlayT > 0) return true;
    if (session.mode === "foot") playerHurt(m.d, m.x, m.z);
    else if (session.mode === "drive") { damageVehicle(car, m.d * 0.07, m.x, m.z); playerHurt(m.d * (car.isBike ? 0.8 : 0.12), m.x, m.z); }
    return true;
  }
  if (m.k === "bust") { if (law.stars > 0 && overlayT <= 0) busted(); return true; }
  return false;
}
// is one of my friends' cops watching me? (checked a few times a second)
let seeT = 0, seeing = false;
export function friendsCopsSee(at, dt) {
  seeT -= dt;
  if (seeT > 0) return seeing;
  seeT = 0.3; seeing = false;
  if (!online() || law.stars === 0) return false;
  for (const p of net.peers.values()) {
    if (!(p.st && p.st.ws > 0)) continue;
    for (const e of p.copCars?.values?.() || []) { const v = e.v; if (!v.wreck && v.pos.distanceTo(at) < COPTEAM.seeCar && hasLOS(v.pos, at)) { seeing = true; break; } }
    if (!seeing) for (const e of p.copPeds?.values?.() || []) if (e.proxy.state !== "down" && Math.hypot(e.x - at.x, e.z - at.z) < COPTEAM.seePed) { seeing = true; break; }
    if (seeing) break;
  }
  if (seeing) copStats.seenBy++;
  return seeing;
}
export function resetCopTeam() { remotes.clear(); wantedList.length = 0; seeT = 0; seeing = false; for (const k in copStats) copStats[k] = 0; }
