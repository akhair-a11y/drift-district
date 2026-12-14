// Rockets online: friends see my rockets (launcher on foot, missiles from a helicopter or any vehicle) fly, and I see
// theirs. Each of my rockets in the air goes out with my player state (`m.rq`: id, position, velocity, about 12 times a
// second); a friend's game draws it, moves it along its velocity between updates and eases it onto each new position,
// with the smoke trail and glow, and plays the launch sound the first time it sees it. When an id stops coming the
// rocket is gone: the blast itself arrives as an explosion (`m.bm`, chain-boom.js), so it's seen, heard and chains.
// A friend's rocket here is only a picture: it hits nothing (their game decides the hit).
import * as THREE from "three";
import { online, scene } from "./00-scene.js";
import { spawnP } from "./05-player.js";
import { rr2 } from "./07-traffic.js";
import { rocketFire, rocketFlameG, rocketG, rocketM, rocketTip, rockets } from "./10-damage-explosions.js";
import { sfxRocket } from "./37-audio.js";

export const NETROCKET = { max: 6, stale: 0.8, snap: 15 };
export const netRocketStats = { sent: 0, shown: 0, live: 0 };
let nextId = 1;
const shown = new Map();   // "peer:id" -> { m, pos, vel, t }
let clock = 0;
const r1 = (v) => Math.round(v * 10) / 10;

// my rockets in the air, for my player state (or 0)
export function rocketsOut() {
  if (!online()) return 0;
  const out = [];
  for (const r of rockets) {
    if (r.fromNet || out.length >= NETROCKET.max) continue;
    if (!r.nid) r.nid = nextId++;
    out.push([r.nid, r1(r.pos.x), r1(r.pos.y), r1(r.pos.z), r1(r.vel.x), r1(r.vel.y), r1(r.vel.z)]);
  }
  netRocketStats.sent += out.length;
  return out.length ? out : 0;
}
function makeMesh() {
  const m = new THREE.Group();
  m.add(new THREE.Mesh(rocketG, rocketM));
  const tip = new THREE.Mesh(rocketTip, rocketM); tip.position.z = 0.65; m.add(tip);
  const f = new THREE.Mesh(rocketFlameG, rocketFire); f.position.z = -0.6; f.scale.set(1, 1, 2.2); m.add(f);
  scene.add(m);
  return m;
}
// a friend's player state: their rockets in the air now
export function peerRockets(peerId, rq) {
  if (!Array.isArray(rq)) return;
  for (const a of rq.slice(0, NETROCKET.max)) {
    if (!Array.isArray(a) || a.length < 7 || !a.every(Number.isFinite)) continue;
    const key = peerId + ":" + a[0];
    let e = shown.get(key);
    if (!e) {
      e = { m: makeMesh(), pos: new THREE.Vector3(a[1], a[2], a[3]), vel: new THREE.Vector3(a[4], a[5], a[6]), t: clock, peer: peerId };
      shown.set(key, e); netRocketStats.shown++;
      sfxRocket(e.pos);
    } else {
      e.t = clock; e.vel.set(a[4], a[5], a[6]);
      e.to = (e.to || new THREE.Vector3()).set(a[1], a[2], a[3]);
      if (e.pos.distanceTo(e.to) > NETROCKET.snap) e.pos.copy(e.to);
    }
    e.seen = clock;
  }
  // ids this friend no longer sends: blown up (the explosion comes separately)
  for (const [key, e] of shown) if (e.peer === peerId && e.seen !== clock) drop(key, e);
}
function drop(key, e) { scene.remove(e.m); shown.delete(key); }
const _d = new THREE.Vector3();
// every frame (updateRockets)
export function updateNetRockets(dt) {
  clock += dt;
  for (const [key, e] of shown) {
    if (clock - e.t > NETROCKET.stale) { drop(key, e); continue; }
    e.pos.addScaledVector(e.vel, dt);
    if (e.to) { e.to.addScaledVector(e.vel, dt); e.pos.lerp(e.to, Math.min(1, dt * 10)); }
    e.m.position.copy(e.pos);
    e.m.lookAt(e.pos.x + e.vel.x, e.pos.y + e.vel.y, e.pos.z + e.vel.z);
    _d.copy(e.vel).normalize();
    const step = e.vel.length() * dt;
    for (let q = 0; q < 2; q++)
      spawnP(e.pos.x - _d.x * (0.7 + q * step * 0.5), e.pos.y - _d.y * (0.7 + q * step * 0.5), e.pos.z - _d.z * (0.7 + q * step * 0.5), rr2(-0.5, 0.5), rr2(0.3, 1), rr2(-0.5, 0.5), rr2(0.35, 0.7), 1.4, q === 0 && Math.random() < 0.5 ? 0xffb060 : 0xc8c8cc, 1);
  }
  netRocketStats.live = shown.size;
}
export function netRocketsShown() { return [...shown.values()].map((e) => ({ peer: e.peer, pos: e.pos.clone() })); }
export function clearNetRockets() { for (const [key, e] of shown) drop(key, e); }
