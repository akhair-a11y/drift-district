// Street objects that react when hit (stage 19.3): traffic cones, trash cans, small sign posts, construction barriers
// and newspaper boxes. The city designs register them (addProp) instead of drawing them into the merged city mesh;
// here they are drawn as one instanced mesh per kind (no shadows), so a hit one can move.
// The reaction is scripted, not rigid-body physics: a car (yours, police, traffic) or you on foot gives an object a
// push along your way, a little hop and a spin; light ones tip over onto their side, and it slides to a stop with
// friction and a bump off walls. At most MAX_MOVING move at once (the oldest one stops where it is if more are hit).
// A knocked object goes back to its spot once it has lain still for a while and you're away from it.
// Every client runs its own: other players don't see the same cones fall.
import * as THREE from "three";
import { circlePush, nearColliders } from "./01-city-layout.js";
import { landHeightAt } from "./02-city-build.js";
import { NEWMAP } from "./map-mode.js";
import { terrainAt } from "./terrain.js";
import { buildStreetDress, finishStreetDress } from "./street-dress.js";
import { colorMerge, vehicles } from "./04-vehicles.js";
import { player, session } from "./05-player.js";
import { camState } from "./06-skids-input.js";
import { traffic } from "./07-traffic.js";
import { sfxCrash } from "./37-audio.js";

export const MAX_MOVING = 16;      // objects moving at once
const RESET_AFTER = 20, RESET_AWAY = 40, CELL = 8;
const rgb = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
// per kind: radius, how far a hit throws it (x car speed), hop, spin, the speed that tips it, friction,
// how far its side sits from its axis when lying (lift), drag on the car
export const KINDS = {
  cone:    { r: 0.3,  k: 1.25, hop: 0.2,  spin: 8,   tip: 0,   fric: 7.0, lift: 0.22, drag: 0.002, snd: 1.2 },
  sign:    { r: 0.25, k: 1.1,  hop: 0.12, spin: 6,   tip: 0,   fric: 6.5, lift: 0.05, drag: 0.005, snd: 2 },
  bin:     { r: 0.32, k: 0.85, hop: 0.14, spin: 5,   tip: 2.5, fric: 6.5, lift: 0.28, drag: 0.01,  snd: 2.5 },
  news:    { r: 0.34, k: 0.9,  hop: 0.1,  spin: 4,   tip: 4,   fric: 5.5, lift: 0.24, drag: 0.012, snd: 2.5 },
  barrier: { r: 0.95, k: 0.75, hop: 0.05, spin: 2.5, tip: 6,   fric: 7.0, lift: 0.25, drag: 0.03,  snd: 3.5 },
  // explosive barrels (priority edit P3, chain-boom.js): knock about like a bin; a blast or bullets set them off
  barrel:  { r: 0.33, k: 0.8,  hop: 0.12, spin: 4,   tip: 3,   fric: 6.0, lift: 0.3,  drag: 0.015, snd: 2.5 },
};
// fixed things that blow up but don't move (gas pumps), for chain-boom.js: { kind, x, z, y }
export const HAZARDS = [];
export function addHazard(kind, x, z, y = 0) { const h = { kind, x, z, y, off: 0, hits: 0, burn: 0 }; HAZARDS.push(h); return h; }
export const PROPS = [];           // every street object (for tests): { kind, bx, bz, byaw, x, y, z, yaw, ... }
const grid = new Map(), moving = [];
const key = (x, z) => Math.floor(x / CELL) * 10007 + Math.floor(z / CELL);
let meshes = {}, built = false;
export const propStats = { hits: 0, resets: 0, frozen: 0 };

export function clearProps(scene) {
  for (const k in meshes) if (scene) scene.remove(meshes[k]);
  meshes = {}; PROPS.length = 0; HAZARDS.length = 0; grid.clear(); moving.length = 0; built = false;
  propStats.hits = propStats.resets = propStats.frozen = 0;
}
// forget every object registered from index n on (a muted city block, stage 27)
export function dropPropsFrom(n) {
  for (const p of PROPS.splice(n)) { const c = grid.get(p.cell); if (c) { const i = c.indexOf(p); if (i >= 0) c.splice(i, 1); } }
}
// register one (world position, world yaw); col: plate colour for signs, body colour for news boxes
export function addProp(kind, x, z, yaw, col) {
  const p = { kind, K: KINDS[kind], bx: x, bz: z, by: 0, byaw: yaw, col, x, y: 0, z, yaw, tilt: 0, tiltT: 0, tiltV: 0, tiltDir: 0,
    vx: 0, vy: 0, vz: 0, spin: 0, state: 0, still: 0, cool: 0, mesh: null, i: 0, cell: 0 };
  PROPS.push(p);
  bucket(p);
  return p;
}
function bucket(p) {
  const k = key(p.x, p.z);
  if (p.cell === k && grid.get(k)?.includes(p)) return;
  const old = grid.get(p.cell);
  if (old) { const i = old.indexOf(p); if (i >= 0) old.splice(i, 1); }
  p.cell = k;
  if (!grid.has(k)) grid.set(k, []);
  grid.get(k).push(p);
}
function near(x, z, out) {
  out.length = 0;
  const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
  for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) { const l = grid.get(i * 10007 + j); if (l) for (const p of l) out.push(p); }
  return out;
}

/* ---------------- looks ---------------- */
function shapes() {
  const B = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const C = (r0, r1, h, y, seg = 8) => new THREE.CylinderGeometry(r1, r0, h, seg).translate(0, y + h / 2, 0);
  const W = rgb(0xffffff);
  return {
    cone: [[B(0.5, 0.06, 0.5, 0, 0.03, 0), rgb(0x1a1a1a)], [C(0.22, 0.03, 0.7, 0.06, 6), rgb(0xe8641e)], [C(0.164, 0.137, 0.1, 0.36, 6), rgb(0xf2f2f2)]],
    bin: [[C(0.27, 0.27, 0.9, 0, 6), rgb(0x2a4a3a)], [C(0.3, 0.3, 0.06, 0.9, 6), rgb(0x1e2a24)]],
    sign: [[C(0.04, 0.04, 2.6, 0, 4), rgb(0x8a8f96)], [B(0.5, 0.6, 0.04, 0, 2.2, -0.05), W]],
    news: [[B(0.5, 0.95, 0.45, 0, 0.475, 0), W], [B(0.4, 0.3, 0.02, 0, 0.7, 0.235), rgb(0x404850)]],
    barrier: [[B(2.0, 0.8, 0.5, 0, 0.4, 0), rgb(0xe8e4dc)], [B(2.06, 0.2, 0.56, 0, 0.55, 0), rgb(0xd8341e)]],
    barrel: [[C(0.3, 0.3, 0.92, 0, 10), rgb(0xb3261e)], [C(0.315, 0.315, 0.05, 0.28, 10), rgb(0x5a1410)], [C(0.315, 0.315, 0.05, 0.62, 10), rgb(0x5a1410)],
      [C(0.305, 0.305, 0.12, 0.4, 10), rgb(0xf2c12e)], [C(0.26, 0.26, 0.03, 0.92, 10), rgb(0x3a1210)]],
  };
}
// build the instanced meshes once the city has registered its objects (02-city-build.js, after the city meshes)
export function buildProps(scene) {
  const S = shapes();
  // stage 27 new map: the ground under each one (hills, pads, plinths); the old map's city is flat at 0
  if (NEWMAP) for (const p of PROPS) { p.by = landHeightAt(p.bx, p.bz, terrainAt(p.bx, p.bz) + 0.6); if (!p.state) p.y = p.by; }
  const groups = {};
  for (const p of PROPS) {
    const g = p.kind === "sign" ? "sign" + (p.col ?? 0xf2f2f2) : p.kind;
    (groups[g] ||= []).push(p);
  }
  for (const [g, list] of Object.entries(groups)) {
    const kind = list[0].kind, parts = S[kind].map(([geo, c]) => [geo.clone(), c === undefined ? [1, 1, 1] : c]);
    if (kind === "sign") parts[1][1] = rgb(list[0].col ?? 0xf2f2f2);
    const geo = colorMerge(parts);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.05 });
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    im.frustumCulled = false; im.castShadow = false; im.receiveShadow = true;
    im.userData.streetProps = true; im.userData.noFit = true;
    list.forEach((p, i) => { p.mesh = im; p.i = i; if (kind === "news") im.setColorAt(i, new THREE.Color(p.col ?? 0xd8341e)); place(p); });
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    meshes[g] = im;
    scene.add(im);
  }
  built = true;
  buildStreetDress(scene);   // new map: tidy sidewalks, kerbs, corner bollards (street-dress.js, B-map)
  // The replacement ribbons run in opposite directions on opposite sides.
  // DoubleSide flips back-face normals even with explicit upward normals.
  // Orient each final triangle once so overlapping corners shade identically.
  for (const m of scene.children) {
    if (!m.userData.streetDress || !m.userData.groundLayer) continue;
    const p = m.geometry.attributes.position.array;
    for (let i = 0; i < p.length; i += 9) {
      const ny = (p[i+5]-p[i+2])*(p[i+6]-p[i]) - (p[i+3]-p[i])*(p[i+8]-p[i+2]);
      if (ny < 0) for (let j = i + 3; j < i + 6; j++) {
        const tmp = p[j]; p[j] = p[j+3]; p[j+3] = tmp;
      }
    }
    m.material.side = THREE.FrontSide;
  }
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(1, 1, 1), _v = new THREE.Vector3();
const Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
// pose: turned by yaw, then tipped over towards tiltDir by tilt (0 upright .. PI/2 on its side)
function place(p) {
  if (!p.mesh) return;
  if (p.gone) { _m.makeScale(0, 0, 0); p.mesh.setMatrixAt(p.i, _m); p.mesh.instanceMatrix.needsUpdate = true; return; }
  _q.setFromAxisAngle(Y, p.tiltDir);
  _q2.setFromAxisAngle(X, p.tilt); _q.multiply(_q2);
  _q2.setFromAxisAngle(Y, p.yaw - p.tiltDir); _q.multiply(_q2);
  _v.set(p.x, p.y + p.K.lift * Math.sin(p.tilt), p.z);
  _m.compose(_v, _q, _s);
  p.mesh.setMatrixAt(p.i, _m);
  p.mesh.instanceMatrix.needsUpdate = true;
}

/* ---------------- reactions ---------------- */
// give p a push from a hitter moving at (vx, vz) and centred at (hx, hz)
export function knockProp(p, vx, vz, hx, hz, onFoot = false) {
  const s = Math.hypot(vx, vz);
  if (s < 0.5 || p.cool > 0 || p.gone) return false;
  let rx = p.x - hx, rz = p.z - hz; const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
  let dx = (vx / s) * 0.7 + rx * 0.3, dz = (vz / s) * 0.7 + rz * 0.3; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
  const K = p.K, out = onFoot ? Math.max(1.2, s * 1.15) : s * K.k * (0.85 + Math.random() * 0.3);
  // already sliding faster than the hit along that way: nothing to add
  if (p.state === 1 && p.vx * dx + p.vz * dz > out - 0.3) return false;
  p.vx = dx * out; p.vz = dz * out;
  p.vy = onFoot ? 0 : Math.min(6, s * K.hop);
  p.spin = (Math.random() * 2 - 1) * K.spin * (onFoot ? 0.3 : 1);
  if (p.tilt < 0.05 && (onFoot ? s > 3.5 && K.tip <= 2.5 : s >= K.tip)) { p.tiltT = Math.PI / 2; p.tiltDir = Math.atan2(dx, dz); p.tiltV = 0; }
  p.cool = 0.2; p.still = 0; p.age = 0;
  if (p.state !== 1) {
    if (moving.length >= MAX_MOVING) { const o = moving.shift(); stopProp(o); propStats.frozen++; }
    moving.push(p); p.state = 1;
  }
  propStats.hits++;
  if (!onFoot) sfxCrash(p.x, p.y + 0.4, p.z, K.snd * Math.min(1.5, s / 10));
  return true;
}
function stopProp(p) {
  p.vx = p.vy = p.vz = p.spin = 0; p.cool = 0;
  if (p.tiltT > 0) { p.tilt = p.tiltT; p.tiltV = 0; }
  p.state = 2; p.still = 0;
  bucket(p); place(p);
}
function home(p) {
  p.x = p.bx; p.z = p.bz; p.y = p.by; p.yaw = p.byaw; p.tilt = p.tiltT = p.tiltV = 0; p.tiltDir = 0;
  p.vx = p.vy = p.vz = p.spin = 0; p.state = 0; p.still = 0; p.cool = 0;   // (a cone the cap stopped early can be hit again)
  bucket(p); place(p);
  propStats.resets++;
}
const _near = [], _pos = new THREE.Vector3(), _vel = new THREE.Vector3();
// a hitter: centre, heading, half width/length, velocity; checks the objects round it
function hitBy(x, y, z, h, hw, hl, vx, vz) {
  if (vx * vx + vz * vz < 1) return;
  const s = Math.sin(h), c = Math.cos(h);
  for (const p of near(x, z, _near)) {
    if (Math.abs(p.y - y) > 1.6) continue;
    const dx = p.x - x, dz = p.z - z, r = p.K.r;
    if (dx * dx + dz * dz > (hl + r + 1) * (hl + r + 1)) continue;
    const lz = dx * s + dz * c, lx = dx * c - dz * s;
    if (Math.abs(lx) < hw + r && Math.abs(lz) < hl + r && knockProp(p, vx, vz, x, z)) return p;
  }
  return null;
}
export function updateProps(dt) {
  if (!built) return;
  finishStreetDress(dt);   // street-dress.js: the corner bollards, once, on the first frame
  // hits: every vehicle that's moving (yours, police, parked ones pushed about), traffic, you on foot
  for (const v of vehicles) {
    if (v.isHeli && v.pos.y - landHeightAt(v.pos.x, v.pos.z, v.pos.y) > 1) continue;
    const p = hitBy(v.pos.x, v.pos.y, v.pos.z, v.heading, v.halfW || 1, v.halfL || 2.3, v.vel.x, v.vel.z);
    if (p) { const f = 1 - p.K.drag; v.vel.x *= f; v.vel.z *= f; }
  }
  for (const t of traffic) {
    if (!t || t.mode === "off" || !t.vel) continue;
    hitBy(t.pos.x, t.pos.y || 0, t.pos.z, t.heading, 1.0, 2.3, t.vel.x, t.vel.z);
  }
  if (session.mode === "foot" && !player.air) {
    const sp = Math.hypot(player.vel.x, player.vel.z);
    if (sp > 0.5) for (const p of near(player.pos.x, player.pos.z, _near)) {
      const dx = p.x - player.pos.x, dz = p.z - player.pos.z, r = p.K.r + 0.35;
      if (dx * dx + dz * dz < r * r && Math.abs(p.y - player.pos.y) < 1.2) knockProp(p, player.vel.x, player.vel.z, player.pos.x, player.pos.z, true);
    }
  }
  // the ones moving
  for (let n = moving.length - 1; n >= 0; n--) {
    const p = moving[n], K = p.K;
    p.cool -= dt; p.age += dt;
    p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt; p.vy -= 9.8 * dt;
    p.yaw += p.spin * dt;
    if (p.tilt < p.tiltT) { p.tiltV += 14 * dt; p.tilt = Math.min(p.tiltT, p.tilt + p.tiltV * dt); }
    // walls and buildings
    _pos.set(p.x, p.y, p.z); _vel.set(p.vx, 0, p.vz);
    for (const c of nearColliders(p.x, p.z, K.r + 1)) {
      if (c.h < p.y + 0.2 || (c.y0 && c.y0 > p.y + 0.8)) continue;
      if (circlePush(_pos, _vel, c, K.r, 0.3) > 0) { p.spin *= -0.5; }
    }
    p.x = _pos.x; p.z = _pos.z; p.vx = _vel.x; p.vz = _vel.z;
    const g = landHeightAt(p.x, p.z, p.y + 0.3);
    let onGround = false;
    if (p.y <= g) { p.y = g; onGround = true; p.vy = p.vy < -2.5 ? -p.vy * 0.25 : 0; }
    if (onGround) {
      const hs = Math.hypot(p.vx, p.vz), f = K.fric * (p.tilt > 0.5 ? 1.4 : 1) * dt;
      if (hs <= f) { p.vx = p.vz = 0; } else { p.vx *= (hs - f) / hs; p.vz *= (hs - f) / hs; }
      p.spin *= Math.exp(-3 * dt);
    }
    place(p);
    // still: on the ground, not sliding, tipped as far as it goes, hardly turning; or 8 s since the last hit, whatever it's doing
    const settled = (onGround && p.vy === 0 && p.vx * p.vx + p.vz * p.vz < 0.01 && p.tilt >= p.tiltT && Math.abs(p.spin) < 0.4) || (onGround && p.age > 8);
    if (settled || p.y < -20) { moving.splice(n, 1); if (p.y < -20) home(p); else stopProp(p); }
  }
  // knocked ones go home once they've lain still a while and you're away
  for (const p of PROPS) {
    if (p.state !== 2) continue;
    p.still += dt;
    if (p.still > RESET_AFTER && Math.hypot(p.x - camState.pos.x, p.z - camState.pos.z) > RESET_AWAY && Math.hypot(p.bx - camState.pos.x, p.bz - camState.pos.z) > RESET_AWAY) home(p);
  }
}
export function movingProps() { return moving.length; }
// tests: every object back home and still; move one object's home spot
export function resetAllProps() { moving.length = 0; for (const p of PROPS) if (p.state) home(p); }
// a blown-up barrel vanishes (gone) and comes back home later (chain-boom.js)
export function setPropGone(p, gone) {
  const i = moving.indexOf(p); if (i >= 0) moving.splice(i, 1);
  p.gone = gone;
  if (gone) { p.state = 0; place(p); } else home(p);
}
export function moveProp(p, x, z) { p.bx = p.x = x; p.bz = p.z = z; p.y = p.by = NEWMAP ? landHeightAt(x, z, terrainAt(x, z) + 0.6) : 0; bucket(p); place(p); }
