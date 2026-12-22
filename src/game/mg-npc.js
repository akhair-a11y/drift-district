// Stage 23.1: the shared enemy / wave system for the combat minigames (zombie survival, protect the VIP, the
// battle royale's rivals). One small system, reused:
//  - Enemies are ordinary pedestrians borrowed from the city's ped pool (08-peds.js): the same instanced bodies,
//    animation, bullet and punch hits, knock-downs and blood. A borrowed ped gets p.mg (its squad) and the state
//    "mg"; the ped loop calls the squad's step for it, nothing else picks it (police, ambulances, carjacks), and it
//    goes back to the pool (respawned somewhere out of sight) when the activity ends or a few seconds after it dies.
//  - Kinds (KINDS): walker, runner, brute (zombies), thug (fists), gunman (pistol), vip (the one to protect),
//    rival (a battle royale opponent with a gun). Each has its look, speed, health and attack.
//  - The host's game runs every enemy. Friends in the activity see them through the host's activity state
//    (hostNet, compact: [ped, x, z, heading, speed, kind, flags] each) drawn with full character rigs, and can
//    shoot and punch them: their hits go to the host as "cophit" (23-online.js) like hits on a friend's police.
//    An enemy hitting a friend sends them a direct "mg" message (activity.js actDirect -> squad's onDirect).
//  - Pathing: in an arena, a flow field on a 0.5 m grid (one breadth-first pass from every living player, redone
//    about 3x a second) walks enemies round containers and barricades. Without an arena (the royale's whole
//    city), they go along the street grid. Gunmen keep their distance and need a clear line (rayHit).
//  - Limits: NPC.maxActive enemies at once; nothing runs when no squad is alive.
import * as THREE from "three";
import { net, online, remoteTargets, scene } from "./00-scene.js";
import { BLOCK, N, ROAD, WALL, bx0, nearColliders } from "./01-city-layout.js";
import { car } from "./04-vehicles.js";
import { bendKnees, makeHuman, player, session } from "./05-player.js";
import { focusPos, inView, rr2 } from "./07-traffic.js";
import { pdArm, pdFore, pdHair, pdHead, pdLeg, pdPelvis, pdTorso, peds } from "./08-peds.js";
import { damageVehicle, simNow } from "./10-damage-explosions.js";
import { overlayT } from "./14-law-loop.js";
import { WEAPONS, WI, addTracer, buildWeapon, gunMat, muzzleFlash, pl, playerHurt, rayHit, woodMat } from "./18-combat-core.js";
import { npcFire } from "./19-melee-npc.js";
import { disposeGroup, netDirect } from "./23-online.js";
import { sfxGroan, sfxPunch } from "./37-audio.js";
import { NET, routeBetween, nearestRoad as netRoad, sectionOfBlock } from "./road-net.js";
import { NEWMAP } from "./map-mode.js";
import { landHeightAt } from "./02-city-build.js";
import { SEA_Y } from "./world-plan.js";

export const NPC = { maxActive: 12, cell: 0.5, flowEvery: 0.33, bodyR: 0.36, deadFor: 4, groan: [4, 9], sendHz: 12 };
export const KINDS = {
  walker: { id: 0, hp: 70, spd: 1.5, dmg: 10, reach: 1.35, cd: 1.1, wind: 0.45, hunch: 0.32, reachA: 1, sc: [0.95, 1.08], look: "zombie", hostile: true, groan: 0 },
  runner: { id: 1, hp: 40, spd: 4.3, dmg: 7, reach: 1.3, cd: 0.75, wind: 0.3, hunch: 0.45, reachA: 0.85, sc: [0.9, 1.0], look: "zombie", hostile: true, groan: 0, tw: 0.37 },
  brute: { id: 2, hp: 320, spd: 1.05, dmg: 24, reach: 1.65, cd: 1.6, wind: 0.65, hunch: 0.2, reachA: 0.7, sc: [1.3, 1.36], look: "brute", hostile: true, groan: 1, kb: 5, tw: 0.52 },
  thug: { id: 3, hp: 90, spd: 3.6, dmg: 12, reach: 1.35, cd: 1.0, wind: 0.4, brawl: true, sc: [0.98, 1.1], look: "thug", hostile: true },
  gunman: { id: 4, hp: 80, spd: 3.3, dmg: 9, gun: true, range: 30, keep: 10, rate: [0.9, 1.5], acc: 0.42, sc: [0.95, 1.08], look: "thug", hostile: true },
  vip: { id: 5, hp: 400, spd: 2.4, sc: [1, 1], look: "vip", hostile: false },
  rival: { id: 6, hp: 100, spd: 4.2, dmg: 12, gun: true, range: 34, keep: 12, rate: [0.7, 1.2], acc: 0.4, sc: [0.95, 1.08], look: "rival", hostile: true, roam: true },
  // R69 (mg-bounty.js): a bounty's target. Runs from the players along the streets, fires back when cornered, and gives
  // up (p.mgSurr: on its knees, hands up) instead of dying when the squad's activity says so; cuffed: p.mgCuffed
  mark: { id: 7, hp: 150, spd: 4.4, dmg: 8, gun: true, range: 24, keep: 8, rate: [1.1, 1.8], acc: 0.3, sc: [1.04, 1.1], look: "mark", hostile: true, mark: true },
};
const KIND_BY_ID = Object.values(KINDS).reduce((a, k) => ((a[k.id] = k), a), []);
export const kindName = (k) => Object.keys(KINDS).find((n) => KINDS[n] === k) || "?";

// ---------------------------------------------------------------- looks (instance colours of a borrowed ped)
const LOOKS = {
  zombie: { skin: [0x9fae8f, 0xa8b59a, 0x8c9a7e, 0xb3b6a0, 0x7f8f74], top: [0x4a4038, 0x3d4a3f, 0x5a3030, 0x6b6a60, 0x2e3440, 0x55402a], bot: [0x2b2a26, 0x3a3328, 0x40403c, 0x2c3338], hair: [0x2a2620, 0x4a4a40, 0x6b6b60, 0x1a1815] },
  brute: { skin: [0x8a9580, 0x9aa38c], top: [0x3a2c28, 0x2a2e33], bot: [0x232220], hair: [0x1a1815, 0x3a3a34] },
  thug: { skin: [0xf1c8a4, 0xe0ac7e, 0xc68642, 0x8d5524, 0x5c3a1e], top: [0x1d1d22, 0x2a2a30, 0x6b1c1c, 0x1c2a4a], bot: [0x1d1f26, 0x2b3a55], hair: [0x1a1a1f, 0x2a1a12] },
  vip: { skin: [0xe0ac7e, 0xf1c8a4, 0x8d5524], top: [0xe8e2d6], bot: [0x2e2f36], hair: [0x8a8a8a, 0x1a1a1f] },
  rival: { skin: [0xf1c8a4, 0xe0ac7e, 0xc68642, 0x8d5524], top: [0x3d7a4f, 0x7a4fa8, 0xd9a03a, 0x2f5fa8, 0xc23b3b], bot: [0x2b3a55, 0x3f3f46, 0x5a4a3a], hair: [0x1a1a1f, 0x2a1a12, 0x6b4a2a, 0xc8a060, 0x8a8a8a] },
  mark: { skin: [0xf1c8a4, 0xe0ac7e, 0xc68642, 0x8d5524], top: [0xd8742a], bot: [0x1d1f26], hair: [0x1a1a1f, 0x6b4a2b, 0xc9a35a] },   // a loud orange jacket: easy to pick out
};
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const _c = new THREE.Color();
function paint(p, L) {
  const c = (m, i, hex) => m.setColorAt(i, _c.setHex(hex));
  const top = pick(L.top), bot = pick(L.bot), skin = pick(L.skin), i = p.idx;
  c(pdTorso, i, top); c(pdPelvis, i, bot); c(pdHead, i, skin); c(pdHair, i, pick(L.hair));
  c(pdFore, i * 2, skin); c(pdFore, i * 2 + 1, skin); c(pdArm, i * 2, top); c(pdArm, i * 2 + 1, top); c(pdLeg, i * 2, bot); c(pdLeg, i * 2 + 1, bot);
  for (const m of [pdTorso, pdPelvis, pdHead, pdHair, pdArm, pdFore, pdLeg]) if (m.instanceColor) m.instanceColor.needsUpdate = true;
  return { skin, top, bot };
}

// ---------------------------------------------------------------- the flow field (arena pathing)
// grid of NPC.cell metres over [cx - half, cx + half] x [cz - half, cz + half]; blocked where a collider (or one of
// the arena's own, switched on) stands, grown by the body radius
export function makeArena(cx, cz, half, extra = []) {
  const cell = NPC.cell, n = Math.ceil((half * 2) / cell), A = { cx, cz, half, cell, n, x0: cx - half, z0: cz - half };
  A.blk = new Uint8Array(n * n);
  const R = NPC.bodyR, mark = (c) => {
    if (c.off || c.h < 0.6 || c.y0 > 1.7) return;
    const i0 = Math.max(0, Math.floor((c.x0 - R - A.x0) / cell)), i1 = Math.min(n - 1, Math.floor((c.x1 + R - A.x0) / cell));
    const j0 = Math.max(0, Math.floor((c.z0 - R - A.z0) / cell)), j1 = Math.min(n - 1, Math.floor((c.z1 + R - A.z0) / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) A.blk[j * n + i] = 1;
  };
  for (const c of nearColliders(cx, cz, half + 2)) mark(c);
  for (const c of extra) mark({ ...c, off: false });
  A.fields = new Map();   // goal -> { d: Uint16Array, t }
  A.q = new Int32Array(n * n);
  return A;
}
const cellOf = (A, x, z) => { const i = Math.floor((x - A.x0) / A.cell), j = Math.floor((z - A.z0) / A.cell); return i < 0 || j < 0 || i >= A.n || j >= A.n ? -1 : j * A.n + i; };
export const arenaBlocked = (A, x, z) => { const k = cellOf(A, x, z); return k < 0 || A.blk[k] === 1; };
// breadth-first distances (in cells, 8-way) from the sources [[x, z], ...]
function flow(A, goal, srcs) {
  let F = A.fields.get(goal);
  if (!F) { F = { d: new Uint16Array(A.n * A.n), t: -9 }; A.fields.set(goal, F); }
  const d = F.d, n = A.n, q = A.q, blk = A.blk;
  d.fill(65535);
  let h = 0, tl = 0;
  for (const [x, z] of srcs) { const k = cellOf(A, x, z); if (k >= 0 && d[k] !== 0) { d[k] = 0; q[tl++] = k; } }
  while (h < tl) {
    const k = q[h++], i = k % n, j = (k - i) / n, nd = d[k] + 1;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
      const kk = jj * n + ii;
      if (blk[kk] || d[kk] <= nd) continue;
      if (di && dj && (blk[j * n + ii] || blk[jj * n + i])) continue;   // no cutting corners
      d[kk] = nd; q[tl++] = kk;
    }
  }
  return F;
}
// where to walk next on a field: a few cells down the slope (a smooth line round corners), or null if unreachable
const _wp = { x: 0, z: 0 };
function downhill(A, F, x, z) {
  let k = cellOf(A, x, z);
  if (k < 0) return null;
  const n = A.n, d = F.d;
  if (d[k] === 65535) {   // standing in a blocked cell (pushed against a wall): the best neighbour
    let bk = -1, bd = 65535; const i = k % n, j = (k - i) / n;
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue; const kk = jj * n + ii; if (d[kk] < bd) { bd = d[kk]; bk = kk; } }
    if (bk < 0) return null;
    k = bk;
  }
  const path = [k];
  for (let s = 0; s < 4; s++) {
    if (d[k] === 0) break;
    const i = k % n, j = (k - i) / n;
    let bk = k, bd = d[k];
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
      const kk = jj * n + ii;
      if (d[kk] < bd) { bd = d[kk]; bk = kk; }
    }
    if (bk === k) break;
    k = bk; path.push(k);
  }
  // the farthest of those cells you can walk straight to (a line past a wall's corner would leave you pushing
  // into the corner, stuck: the nearer cell goes round it)
  const at = (kk) => { const i = kk % n; _wp.x = A.x0 + (i + 0.5) * A.cell; _wp.z = A.z0 + ((kk - i) / n + 0.5) * A.cell; return _wp; };
  for (let s = path.length - 1; s > 1; s--) { at(path[s]); if (clearLine(A, x, z, _wp.x, _wp.z)) return _wp; }
  return at(path[Math.min(1, path.length - 1)]);
}
// a straight walk with nothing blocking (checked on the grid)
function clearLine(A, x0, z0, x1, z1) {
  const L = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(L / (A.cell * 0.8));
  for (let k = 1; k < n; k++) if (arenaBlocked(A, x0 + ((x1 - x0) * k) / n, z0 + ((z1 - z0) * k) / n)) return false;
  return true;
}
// no arena: along the street grid (road centre lines between the blocks)
const roadC = (k) => bx0(k) - ROAD / 2;   // k = 0..N
const nearestRoad = (v) => { let b = roadC(0); for (let k = 0; k <= N; k++) if (Math.abs(roadC(k) - v) < Math.abs(b - v)) b = roadC(k); return b; };
// the redeveloped map (stage 27) has no grid: off a road, to its nearest point; on one, along the road route to the
// target (road-net.js routeBetween, kept a couple of seconds per start road and target spot)
const _routes = new Map();
function netStep(x, z, tx, tz) {
  if (Math.hypot(tx - x, tz - z) < 14) { _wp.x = tx; _wp.z = tz; return _wp; }
  const q = netRoad(x, z, 120);
  if (!q) { _wp.x = tx; _wp.z = tz; return _wp; }
  if (q.d > NET.edges[q.e].w / 2) { _wp.x = q.x; _wp.z = q.z; return _wp; }
  const key = q.e + ":" + Math.round(tx / 10) + "," + Math.round(tz / 10), now = performance.now();
  let R = _routes.get(key);
  if (!R || now - R.t > 2500) {
    if (_routes.size > 64) _routes.clear();
    R = { t: now, r: routeBetween(x, z, tx, tz) }; _routes.set(key, R);
  }
  const pts = R.r && R.r.pts;
  if (!pts) { _wp.x = tx; _wp.z = tz; return _wp; }
  let bi = 0, bd = Infinity;   // the route point nearest us, then the first one at least 5 m on from there
  for (let k = 0; k < pts.length; k++) { const d = Math.hypot(pts[k][0] - x, pts[k][1] - z); if (d < bd) { bd = d; bi = k; } }
  for (let k = bi; k < pts.length; k++) if (Math.hypot(pts[k][0] - x, pts[k][1] - z) > 5) { _wp.x = pts[k][0]; _wp.z = pts[k][1]; return _wp; }
  _wp.x = tx; _wp.z = tz; return _wp;
}
export function streetStep(x, z, tx, tz) {
  if (NEWMAP) return netStep(x, z, tx, tz);
  const rx = nearestRoad(x), rz = nearestRoad(z), onX = Math.abs(z - rz) < 3.5, onZ = Math.abs(x - rx) < 3.5;
  if (!onX && !onZ) { if (Math.abs(x - rx) < Math.abs(z - rz)) { _wp.x = rx; _wp.z = z; } else { _wp.x = x; _wp.z = rz; } return _wp; }
  const trx = nearestRoad(tx), trz = nearestRoad(tz);
  if (onX && Math.abs(x - trx) > 2) { _wp.x = trx; _wp.z = rz; return _wp; }   // along this road to the target's column
  if (onZ && Math.abs(z - trz) > 2) { _wp.x = rx; _wp.z = trz; return _wp; }
  if (onX) { _wp.x = trx; _wp.z = trz; return _wp; }
  _wp.x = tx; _wp.z = tz; return _wp;
}
// the nearest point on a road's centre line (an open spot to put someone)
export function roadSpot(x, z) {
  if (NEWMAP) {   // the nearest road point; far from any road, the spot itself when it's open dry ground
    const q = netRoad(x, z, 200);
    if (q && q.d < 20) return [q.x, q.z];
    const open = landHeightAt(x, z, 60) > SEA_Y + 0.6 && !nearColliders(x, z, 5).some((c) => !c.off && c.h > 0.4 && x > c.x0 - 2.5 && x < c.x1 + 2.5 && z > c.z0 - 2.5 && z < c.z1 + 2.5);
    return open || !q ? [x, z] : [q.x, q.z];
  }
  const rx = nearestRoad(x), rz = nearestRoad(z); return Math.abs(x - rx) < Math.abs(z - rz) ? [rx, z] : [x, rz]; }
// a city block that's ordinary (no stage 27 hillside or lake): for spawn spots and the royale's zone
export function plainBlock(bi, bj) { return bi >= 0 && bj >= 0 && bi < N && bj < N && !sectionOfBlock(bi, bj); }
export const blockOf = (x) => Math.floor((x - bx0(0)) / (BLOCK + ROAD));

// ---------------------------------------------------------------- a squad (one per run, in the host's game)
// opts: { arena, targets() -> [{ id, x, z, y, foot, me, peer, alive }], vip?(): the vip ped, onKill(p, by), onTargetHit? }
// R12 (the deathmatch, mg-deathmatch.js): targetsFor(p) -> the targets for that one enemy, which can include other
// enemies ({ id, ped, x, z, alive }: they shoot each other too, kill credit "ai:" + name); perTarget: in an arena,
// each enemy walks its own flow field to its own target instead of the shared one to the nearest player
export function newSquad(opts) {
  const S = { ...opts, peds: [], dead: [], frozen: true, t: 0, flowT: 0, kills: 0, byKills: {}, sendT: 0, out: [], alive: true };
  S.step = (p, dt, now) => pedStep(S, p, dt, now);
  SQUADS.add(S);
  return S;
}
const SQUADS = new Set();
export const activeSquads = () => SQUADS.size;
export const livingEnemies = (S) => S.peds.filter((p) => p.mgK.hostile && !p.mgDead).length;

// borrow a ped (the farthest from you that's free) and make it an enemy of this kind at x, z
export function spawnEnemy(S, kindName, x, z, extra = {}) {
  const K = KINDS[kindName];
  if (!K || S.peds.length >= NPC.maxActive + (K.hostile ? 0 : 1)) return null;
  let best = null, bd = -1;
  for (const p of peds) {
    if (p.mg || p.seat > 0 || p.cop || p.worker || p.emsBy || p.state === "seated" || p.state === "pulled") continue;
    const d = p.pos.distanceToSquared(focusPos);
    if (d > bd) { bd = d; best = p; }
  }
  if (!best) return null;
  const p = best;
  p.mgPitch = p.mgReload = 0;
  p.mg = S; p.mgK = K; p.mgKind = kindName; p.state = "mg"; p.mgDead = false; p.mgDeadT = 0; p.mgBy = null;
  p.pos.set(x, 0, z); p.vel.set(0, 0, 0); p.target.set(x, 0, z);
  p.hp = K.hp * (extra.hpMul || 1); p.mgHp0 = p.hp; p.ko = false; p.koT = 0; p.tilt = 0; p.lift = 0; p.lean = 0; p.flinch = 0; p.react = 0; p.kbx = p.kbz = 0;
  p.cop = false; p.armed = false; p.fighter = false; p.mad = 0; p.worker = null; p.emsBy = null; p.revived = false; p.cross = null;
  p.mgHostile = K.hostile; p.mgAim = !!K.gun; p.mgBrawl = !!K.brawl; p.reachA = K.reachA || 0; p.hunch = K.hunch || 0; p.headTilt = 0;
  p.fs = "approach"; p.fsT = 0; p.fsDur = 1; p.atkKind = "jab"; p.mgCd = rr2(0.3, 1.2); p.mgTg = null; p.mgTgT = 0;
  p.mgGoal = extra.goal || "players"; p.mgR = Math.random(); p.mgGroanT = rr2(...NPC.groan) * Math.random();
  p.mgHome = extra.home || null; p.mgName = extra.name || ""; p.mgFired = 0;
  p.mgSurr = false; p.mgSurrT = 0; p.mgCuffed = false; p.mgWp = null; p.mgFleeT = 0; p.mgTire = 1;   // (R69 the bounty's target)
  p.heading = extra.h ?? Math.atan2(S.arena ? S.arena.cx - x : 0, S.arena ? S.arena.cz - z : 1);
  const lk = paint(p, extra.look || LOOKS[K.look] || LOOKS.zombie);
  p.mgLook = lk;
  p.scale = rr2(K.sc[0], K.sc[1]); p.tw = K.tw || rr2(0.4, 0.48); p.walkSpd = K.spd;
  S.peds.push(p);
  return p;
}
// a spot for a new enemy: the first of spots (local list [[x, z], ...]) that isn't in view (or any, if all are)
export function spawnSpot(spots, avoid) {
  const order = spots.slice().sort(() => Math.random() - 0.5);
  for (const s of order) if (!inView(s[0], s[1], 200) && !(avoid && avoid(s))) return s;
  return order[0];
}
function release(p) {
  p.mg = null; p.mgK = null; p.mgHostile = false; p.mgAim = false; p.mgBrawl = false; p.reachA = 0; p.hunch = 0; p.headTilt = 0;
  p.mgSurr = false; p.mgCuffed = false;
  p.state = "init";   // the ped loop respawns it somewhere out of sight, in its own clothes
}
// R69: give one enemy back to the city now (a bounty taken away in cuffs), without counting it as a kill
export function releaseEnemy(S, p) {
  const k = S.peds.indexOf(p);
  if (k >= 0) S.peds.splice(k, 1);
  if (p.mg === S) release(p);
}
export function endSquad(S) {
  for (const p of S.peds) release(p);
  S.peds.length = 0; S.alive = false;
  SQUADS.delete(S);
}

// the targets: the living players this frame (me and members), built by the activity
const tgtPos = (t) => t;
function chooseTarget(S, p, dt) {
  p.mgTgT -= dt;
  if (p.mgGoal === "vip" && S.vip) { const v = S.vip(); if (v && !v.mgDead) return { id: "vip", x: v.pos.x, z: v.pos.z, y: 0, foot: true, vip: v, alive: true }; }
  if (p.mgTg && p.mgTgT > 0 && p.mgTg.alive) return p.mgTg;
  let best = null, bd = 1e9;
  for (const t of S.targetsFor ? S.targetsFor(p) : S.T) { if (!t.alive || t.ped === p) continue; const d = Math.hypot(t.x - p.pos.x, t.z - p.pos.z) - (t === p.mgTg ? 4 : 0); if (d < bd) { bd = d; best = t; } }
  p.mgTg = best; p.mgTgT = 1.2;
  if (!best && S.vip) { const v = S.vip(); if (v && !v.mgDead) return { id: "vip", x: v.pos.x, z: v.pos.z, y: 0, foot: true, vip: v, alive: true }; }
  return best;
}
function moveTo(S, p, tx, tz, spd, dt, goal) {
  const A = S.arena;
  let wx = tx, wz = tz;
  const dd = Math.hypot(tx - p.pos.x, tz - p.pos.z);
  if (A) {
    if (!(dd < 7 && clearLine(A, p.pos.x, p.pos.z, tx, tz))) {
      if (S.perTarget && p.mgTg && goal === p.mgGoal) goal = targetField(S, A, p.mgTg);
      const F = A.fields.get(goal);
      const w = F && downhill(A, F, p.pos.x, p.pos.z);
      if (w) { wx = w.x; wz = w.z; }
      else if (cellOf(A, p.pos.x, p.pos.z) < 0) { wx = A.cx; wz = A.cz; }   // outside the grid: head for the middle
    }
  } else if (dd > 9) { const w = streetStep(p.pos.x, p.pos.z, tx, tz); wx = w.x; wz = w.z; }
  const dx = wx - p.pos.x, dz = wz - p.pos.z, d = Math.hypot(dx, dz);
  if (d < 0.05) return 0;
  const s = Math.min(spd * dt, d);
  p.pos.x += (dx / d) * s; p.pos.z += (dz / d) * s;
  turnTo(p, dx, dz, 7, dt);
  return spd;
}
// R12: a flow field to one target (an enemy's own), redone at the shared rate
function targetField(S, A, t) {
  const key = "t:" + t.id, F = A.fields.get(key);
  if (!F || S.t - F.t >= NPC.flowEvery || F.t > S.t) flow(A, key, [[t.x, t.z]]).t = S.t;
  return key;
}
function turnTo(p, dx, dz, rate, dt) {
  let dh = Math.atan2(dx, dz) - p.heading;
  while (dh > Math.PI) dh -= Math.PI * 2;
  while (dh < -Math.PI) dh += Math.PI * 2;
  p.heading += dh * Math.min(1, rate * dt);
}
// one enemy, one frame (from the ped loop, state "mg")
function pedStep(S, p, dt) {
  const K = p.mgK;
  if (!K || p.mgDead) return 0;
  if (S.frozen) { p.mgAim = false; return 0; }
  if (S.rivalStep) return S.rivalStep(S, p, dt, t => hitTarget(S, p, t, S.brains.get(p)?.sniper ? 46 : K.dmg, 0, 0, 2, 0));
  if (K === KINDS.vip) return vipStep(S, p, dt);
  if (K.mark) return markStep(S, p, dt);
  const t = chooseTarget(S, p, dt);
  p.mgCd -= dt;
  p.mgAim = !!K.gun && !!t;
  if (K.look === "zombie" || K.look === "brute") {   // groans, a lurching walk, the head lolling
    p.mgGroanT -= dt;
    if (p.mgGroanT <= 0) { p.mgGroanT = rr2(...NPC.groan); if (Math.hypot(p.pos.x - focusPos.x, p.pos.z - focusPos.z) < 40) sfxGroan(p.pos.x, 1.5, p.pos.z, K.groan || 0); }
    p.headTilt = Math.sin(simNow * 1.3 + p.mgR * 9) * 0.35;
  }
  if (K.roam && S.roam) {   // a royale rival: stays in the zone, wanders when nobody's near (mg-royale.js)
    const g = S.roam(p, t);
    if (g) { p.mgAim = false; return moveTo(S, p, g.x, g.z, K.spd * (g.run ? 1 : 0.7), dt, p.mgGoal); }
  }
  if (!t) { p.fs = "approach"; return 0; }
  const tp = tgtPos(t), dx = tp.x - p.pos.x, dz = tp.z - p.pos.z, d = Math.hypot(dx, dz);
  if (K.gun) return gunStep(S, p, K, t, d, dx, dz, dt);
  // melee: approach, wind up, strike, recover
  const reach = K.reach + (t.foot ? 0 : 1.2);
  p.fsT -= dt;
  if (p.fs === "windup") {
    turnTo(p, dx, dz, 8, dt);
    if (p.fsT <= 0) { p.fs = "strike"; p.fsT = p.fsDur = 0.22; strike(S, p, K, t, d, dx / (d || 1), dz / (d || 1), reach); }
    return d > reach * 0.8 ? moveTo(S, p, tp.x, tp.z, K.spd * 0.4, dt, p.mgGoal) : 0;
  }
  if (p.fs === "strike") { if (p.fsT > 0.1 && d > 0.9) { p.pos.x += (dx / d) * 2.2 * dt; p.pos.z += (dz / d) * 2.2 * dt; } if (p.fsT <= 0) { p.fs = "recover"; p.fsT = p.fsDur = K.cd * rr2(0.4, 0.7); } return 1; }
  if (p.fs === "recover") { if (p.fsT <= 0) p.fs = "approach"; return d > reach ? moveTo(S, p, tp.x, tp.z, K.spd * 0.6, dt, p.mgGoal) : 0; }
  if (d < reach && p.mgCd <= 0 && Math.abs((tp.y || 0) - p.pos.y) < 1.6) {
    p.fs = "windup"; p.fsT = p.fsDur = K.wind; p.mgCd = K.cd;
    p.atkKind = ["jab", "cross", "hook", "body"][Math.floor(Math.random() * 4)];
    return 0;
  }
  if (d < reach * 0.85) { turnTo(p, dx, dz, 8, dt); return 0; }
  let spd = K.spd;
  if (K === KINDS.walker) spd *= 0.75 + 0.45 * Math.max(0, Math.sin(p.walkT * 0.5 + p.mgR * 6));   // a dragging, uneven gait
  return moveTo(S, p, tp.x, tp.z, spd, dt, p.mgGoal);
}
// the blow lands (if they're still in reach)
function strike(S, p, K, t, d, ux, uz, reach) {
  sfxPunch(p.pos.x, 1.2, p.pos.z, K.dmg >= 20, false);
  if (d > reach + 0.35) return;
  hitTarget(S, p, t, K.dmg, ux, uz, 1, K.kb || 0);
}
// deal damage to a target: me, a friend (a direct message to their game), or the VIP
function hitTarget(S, p, t, dmg, ux, uz, kind, kb) {
  if (t.vip) { S.vipHurt && S.vipHurt(dmg, p); return; }
  if (t.ped) { if (!t.ped.mgDead) { t.ped.hp -= S.absorb ? S.absorb(t.ped, dmg) : dmg; t.ped.flinch = .18; t.ped.mgBy = "ai:" + (p.mgName || p.idx); } return; }   // R12: enemy on enemy
  if (t.me) { mgHurt({ d: dmg, x: p.pos.x, z: p.pos.z, a: kind, kb }); S.onLocalHit?.(p); return; }
  if (t.peer) netDirect(t.peer.id, { k: "mg", rival: S.nav ? p.mgName : undefined, a: kind, d: Math.round(dmg), x: Math.round(p.pos.x * 10) / 10, z: Math.round(p.pos.z * 10) / 10, kb: kb || 0 });
}
// an enemy's hit arriving in my game (mine, or a friend's host sent it): a = 1 claw / punch, 2 bullet
export function mgHurt(m) {
  if (overlayT > 0) return;
  if (session.mode === "foot") {
    const dx = player.pos.x - m.x, dz = player.pos.z - m.z, d = Math.hypot(dx, dz) || 1;
    if (m.a === 1) {
      if (pl.dodgeT > 0.06) return;   // slipped it
      const fx = Math.sin(player.heading), fz = Math.cos(player.heading), blocked = pl.block && (dx * fx + dz * fz) / d < -0.35;
      playerHurt(m.d * (blocked ? 0.2 : 1), m.x, m.z);
      if (!blocked) { const k = 1.6 + (m.kb || 0); pl.kbx = (dx / d) * k; pl.kbz = (dz / d) * k; pl.react = 0.36; pl.reactKind = "body"; pl.reactSide = Math.random() < 0.5 ? 1 : -1; }
      sfxPunch(player.pos.x, player.pos.y + 1.2, player.pos.z, m.d >= 20, false);
    } else playerHurt(m.d, m.x, m.z);
  } else if (session.mode === "drive") {
    damageVehicle(car, m.d * (m.a === 1 ? 0.25 : 0.08), m.x, m.z);
    playerHurt(m.d * (car.isBike ? 0.8 : 0.15), m.x, m.z);
  }
}
// gunmen (and royale rivals): keep a distance, need a clear line, fire in bursts
const _o = new THREE.Vector3(), _d = new THREE.Vector3();
function gunStep(S, p, K, t, d, dx, dz, dt) {
  turnTo(p, dx, dz, 9, dt);
  p.mgLosT = (p.mgLosT || 0) - dt;
  if (p.mgLosT <= 0) {   // a real line check, a couple of times a second
    p.mgLosT = 0.4 + p.mgR * 0.2;
    _o.set(p.pos.x + Math.sin(p.heading) * 0.5, 1.4, p.pos.z + Math.cos(p.heading) * 0.5);
    _d.set(dx, (t.y || 0) + 1.1 - 1.4, dz).normalize();
    const h = rayHit(_o, _d, Math.min(d + 1, K.range + 2), p, null);
    p.mgLos = d < K.range && (h.t >= d - 1.2 || h.kind === "player" || (h.kind === "veh" && !t.foot) || (h.kind === "ped" && h.obj && (h.obj.remote || h.obj === t.vip || h.obj === t.ped)));
  }
  let spd = 0;
  if (!p.mgLos || d > K.range * 0.85) spd = moveTo(S, p, t.x, t.z, K.spd, dt, p.mgGoal);
  else if (d < K.keep * 0.6) { const s = 2.2 * dt; p.pos.x -= (dx / d) * s; p.pos.z -= (dz / d) * s; spd = 2.2; }
  else if (Math.sin(simNow * 0.7 + p.mgR * 10) > 0.3) { const s = 1.6 * dt * (p.mgR > 0.5 ? 1 : -1); p.pos.x += (dz / d) * s; p.pos.z -= (dx / d) * s; spd = 1.6; }   // sidestep now and then
  if (p.mgLos && p.mgCd <= 0 && d < K.range) {
    p.mgCd = rr2(...K.rate); p.shootT = 0.4; p.mgFired = (p.mgFired + 1) & 7;
    const acc = THREE.MathUtils.clamp(K.acc - d * 0.008 - (t.foot ? 0 : 0.1), 0.06, 0.6);
    if (t.me && !t.vip) npcFire(p, K.dmg, acc);   // the ordinary police / gang shot at me: tracer, sound, hit
    else {
      _o.set(p.pos.x + Math.sin(p.heading) * 0.5, 1.4, p.pos.z + Math.cos(p.heading) * 0.5);
      const miss = Math.random() > acc;
      _d.set(t.x - _o.x + (miss ? rr2(-1.6, 1.6) : 0), (t.y || 0) + 1.1 - 1.4 + (miss ? rr2(-0.4, 0.9) : 0), t.z - _o.z + (miss ? rr2(-1.6, 1.6) : 0));
      const L = _d.length(); _d.normalize();
      muzzleFlash(_o, false);
      _d.multiplyScalar(Math.min(L, K.range)); _d.add(_o);
      addTracer(_o, _d);
      if (!miss) hitTarget(S, p, t, K.dmg, dx / d, dz / d, 2, 0);
    }
  }
  return spd;
}
// R69 a bounty's target: given up, it kneels where it is; otherwise it runs from the nearest player along the streets
// (S.fleeTo(p, t) -> [x, z] picks where, else straight away from them), tiring as it goes, and fires back up close
function markStep(S, p, dt) {
  const K = p.mgK;
  p.mgCd -= dt;
  if (p.mgSurr) { p.mgAim = false; p.fs = "approach"; p.mgSurrT += dt; return 0; }
  const t = chooseTarget(S, p, dt);
  if (!t) { p.mgAim = false; return 0; }
  const dx = t.x - p.pos.x, dz = t.z - p.pos.z, d = Math.hypot(dx, dz);
  if (d < 9) { p.mgAim = true; return gunStep(S, p, K, t, d, dx, dz, dt); }
  p.mgAim = false;
  p.mgFleeT -= dt;
  if (!p.mgWp || p.mgFleeT <= 0 || Math.hypot(p.mgWp[0] - p.pos.x, p.mgWp[1] - p.pos.z) < 4) {
    p.mgFleeT = 4;
    p.mgWp = S.fleeTo ? S.fleeTo(p, t) : [p.pos.x - (dx / (d || 1)) * 45, p.pos.z - (dz / (d || 1)) * 45];
  }
  return moveTo(S, p, p.mgWp[0], p.mgWp[1], K.spd * (p.mgTire || 1), dt, p.mgGoal);
}
// the VIP: stays inside the protected area, keeps behind its cover spot, ducks (crouches) when enemies are near
function vipStep(S, p, dt) {
  const h = p.mgHome;
  p.mgAim = false; p.reachA = 0;
  let near = 1e9;
  for (const q of S.peds) if (q.mgHostile && !q.mgDead) near = Math.min(near, Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z));
  p.hunch = near < 14 ? 0.55 : 0.05;   // ducking
  if (!h) return 0;
  const dx = h[0] - p.pos.x, dz = h[1] - p.pos.z, d = Math.hypot(dx, dz);
  if (d > 0.3) { const s = Math.min(KINDS.vip.spd * dt, d); p.pos.x += (dx / d) * s; p.pos.z += (dz / d) * s; turnTo(p, dx, dz, 6, dt); return KINDS.vip.spd; }
  if (h[2] != null) turnTo(p, Math.sin(h[2]), Math.cos(h[2]), 3, dt);
  return 0;
}

// the squad, once a frame in the host's game (the activity's world tick): fields, deaths, kill credit, clean-up
export function tickSquad(S, dt) {
  if (!S.alive) return;
  S.t += dt;
  S.T = S.targets();
  if (S.arena) {
    S.flowT -= dt;
    if (S.flowT <= 0) {
      S.flowT = NPC.flowEvery;
      const src = S.T.filter((t) => t.alive).map((t) => [t.x, t.z]);
      flow(S.arena, "players", src.length ? src : [[S.arena.cx, S.arena.cz]]);
      if (S.vip) { const v = S.vip(); if (v) flow(S.arena, "vip", [[v.pos.x, v.pos.z]]); }
    }
  }
  for (let k = S.peds.length - 1; k >= 0; k--) {
    const p = S.peds[k];
    if (p.mg !== S) { S.peds.splice(k, 1); continue; }   // (taken back somehow)
    if (p.mgK === KINDS.vip) { p.hp = 1e6; p.ko = false; continue; }   // the VIP: only the squad's vipHurt counts (your stray shots don't)
    if (!p.mgDead && (p.ko || p.hp <= 0) && p.mgK !== KINDS.vip) {
      p.mgDead = true; p.mgDeadT = 0; p.mgAim = false;
      if (p.state !== "down") { p.state = "down"; p.timer = 9; p.vel.set(0, 1.5, 0); p.ko = true; p.koT = 0; }
      const by = p.mgBy || "me";
      S.kills++; S.byKills[by] = (S.byKills[by] || 0) + 1;
      if (S.onKill) S.onKill(p, by);
    }
    if (!p.mgDead && p.mgBy && p.hp > 0) p.mgBy = null;   // a friend's hit that didn't kill: forget it
    if (p.mgDead) { p.mgDeadT += dt; if (p.mgDeadT > (S.deadFor ?? NPC.deadFor)) { release(p); S.peds.splice(k, 1); } }   // (41.6: a squad may keep its bodies longer)
  }
}
// compact enemies for friends: [ped, x, z, heading, speed, kind, flags], flags: 1 down, 2 winding up, 4 striking,
// 8 aiming, 16+ shot counter (so a friend draws each shot once), 128 ducking (the VIP), 256 given up, 512 cuffed (R69)
export function squadNet(S) {
  const out = [];
  const r1 = (v) => Math.round(v * 10) / 10;
  for (const p of S.peds) {
    const f = (p.state === "down" || p.mgDead ? 1 : 0) | (p.fs === "windup" ? 2 : 0) | (p.fs === "strike" ? 4 : 0) | (p.mgAim ? 8 : 0) | ((p.mgFired & 7) << 4) | (p.hunch > 0.4 && p.mgK === KINDS.vip ? 128 : 0) | (p.mgSurr ? 256 : 0) | (p.mgCuffed ? 512 : 0);
    const row = [p.idx, r1(p.pos.x), r1(p.pos.z), Math.round(p.heading * 100) / 100, r1(p.animSpeed), p.mgK ? p.mgK.id : 0, f];
    if (S.nav) row.push(r1(p.pos.y), p.mgLook.top, p.mgLook.bot, r1(p.mgReload), r1(p.mgPitch));
    out.push(row);
  }
  return out;
}

// ---------------------------------------------------------------- a member's view of the host's enemies
// full character rigs (made once per ped, kept while the activity runs), eased toward the host's positions;
// a stand-in per enemy goes into remoteTargets so my bullets, punches and auto-aim find them (hits -> the host)
function disposeRig(e) { scene.remove(e.rig.g); disposeGroup(e.rig.g); }
const RIG_LOOK = {
  0: () => ({ skin: pick(LOOKS.zombie.skin), hair: pick(LOOKS.zombie.hair), top: pick(LOOKS.zombie.top), bottom: pick(LOOKS.zombie.bot), shoe: 0x1a1815 }),
  2: () => ({ skin: pick(LOOKS.brute.skin), hair: pick(LOOKS.brute.hair), top: pick(LOOKS.brute.top), bottom: pick(LOOKS.brute.bot), shoe: 0x1a1815 }),
  3: () => ({ skin: pick(LOOKS.thug.skin), hair: pick(LOOKS.thug.hair), top: pick(LOOKS.thug.top), bottom: pick(LOOKS.thug.bot), shoe: 0x111111 }),
  5: () => ({ skin: pick(LOOKS.vip.skin), hair: pick(LOOKS.vip.hair), top: 0xe8e2d6, bottom: 0x2e2f36, shoe: 0x111111, jacket: 0x2e2f36 }),
  6: () => ({ skin: pick(LOOKS.rival.skin), hair: pick(LOOKS.rival.hair), top: pick(LOOKS.rival.top), bottom: pick(LOOKS.rival.bot), shoe: 0x222222 }),
  7: () => ({ skin: pick(LOOKS.mark.skin), hair: pick(LOOKS.mark.hair), top: LOOKS.mark.top[0], bottom: LOOKS.mark.bot[0], shoe: 0x111111 }),
};
RIG_LOOK[1] = RIG_LOOK[0]; RIG_LOOK[4] = RIG_LOOK[3];
// One view of someone else's enemies (rows in squadNet's format). The activities share the default one below; the
// shared free-roam guards (guards-net.js) keep one per guarded place. opts: { shots: draw each shot's flash and tracer
// even for nav rows (with colours), proxy: extra fields for each stand-in (e.g. noCrime: hitting it isn't a crime),
// stale: ms without news before it clears itself, hostileBit: flag 1024 says whether each one counts as a threat }
export function enemyView(opts = {}) {
  const RIGS = new Map();   // ped idx -> entry
  let rigSrc = null, rigPeer = null, rigSeen = 0;
  const stale = opts.stale ?? 4000;
  const show = (list, hostPeer) => { rigSrc = list; rigPeer = hostPeer; rigSeen = performance.now(); };
  const clear = () => { rigSrc = null; rigPeer = null; for (const e of RIGS.values()) disposeRig(e); RIGS.clear(); };
  const step = (dt) => {
    if (!rigSrc) return;
    if (performance.now() - rigSeen > stale || !rigPeer) { clear(); return; }
    const seen = new Set();
    const k = Math.min(1, 10 * dt);
    for (const a of rigSrc) {
      const [i, x, z, h, sp, kid, f, y = 0, top, bottom, reload = 0, pitch = 0] = a;
      seen.add(i);
      let e = RIGS.get(i);
      const K = KIND_BY_ID[kid] || KINDS.walker;
      if (!e || e.kid !== kid || e.top !== top) {
        if (e) disposeRig(e);
        const look = (RIG_LOOK[kid] || RIG_LOOK[0])();
        if (top != null) Object.assign(look, { top, bottom });
        const rig = makeHuman(look);
        const sc = K.sc[0]; rig.g.scale.setScalar(sc);
        let gun = null;
        if (K.gun) { gun = buildWeapon(WEAPONS[WI.pistol], gunMat, woodMat); gun.position.y = -0.25; rig.foreL.add(gun); }
        e = { rig, gun, kid, K, x, z, h, top, walkT: Math.random() * 6, tilt: 0, shots: f >> 4 & 7, groanT: rr2(...NPC.groan) * Math.random(),
          proxy: { pos: new THREE.Vector3(x, 0, z), seat: 0, state: "mg", mgHostile: K.hostile, remote: true, peer: rigPeer, idx: i, ko: false, heading: h, mad: 0, cop: false, ...opts.proxy } };
        RIGS.set(i, e);
      }
      e.proxy.peer = rigPeer;
      if (Math.hypot(x - e.x, z - e.z) > 6) { e.x = x; e.z = z; }
      e.x += (x - e.x) * k; e.z += (z - e.z) * k;
      let dh = h - e.h; while (dh > Math.PI) dh -= Math.PI * 2; while (dh < -Math.PI) dh += Math.PI * 2; e.h += dh * k;
      const down = !!(f & 1), r = e.rig;
      e.tilt += ((down ? -Math.PI / 2 : 0) - e.tilt) * Math.min(1, 8 * dt);
      const zomb = K.look === "zombie" || K.look === "brute", duck = !!(f & 128);
      r.g.position.set(e.x, y + (down ? 0.13 : 0), e.z); r.g.rotation.set(e.tilt, e.h, 0, "YXZ");
      e.walkT += sp * (sp > 3 ? 2.4 : 3.1) * dt;
      const amp = Math.min(sp / 4.6, 1) * 0.62, sw = Math.sin(e.walkT);
      r.legL.rotation.x = sw * amp; r.legR.rotation.x = -sw * amp; bendKnees(r, e.walkT, amp, down);
      r.hips.position.y = 0.94 + Math.abs(Math.cos(e.walkT)) * 0.05 * amp - (duck ? 0.3 : 0);
      r.hips.rotation.x = down ? 0 : zomb ? K.hunch + (f & 4 ? 0.25 : 0) : duck ? 0.5 : 0;
      const kneel = !down && !!(f & 256);   // R69: a bounty given up (on its knees, hands up; cuffed: hands behind)
      if (kneel) {
        r.hips.position.y = 0.52; r.hips.rotation.x = 0; r.legL.rotation.x = r.legR.rotation.x = 1.05;
        if (f & 512) { r.armL.rotation.set(0.55, 0, 0.25); r.armR.rotation.set(0.55, 0, -0.25); r.foreL.rotation.set(-1.2, 0, 0); r.foreR.rotation.set(-1.2, 0, 0); }
        else { r.armL.rotation.set(-2.85, 0, 0.3); r.armR.rotation.set(-2.85, 0, -0.3); r.foreL.rotation.set(-0.5, 0, 0); r.foreR.rotation.set(-0.5, 0, 0); }
      } else if (down) { r.armL.rotation.set(-2.4, 0, 0.2); r.armR.rotation.set(-2.4, 0, -0.2); }
      else if (zomb) {
        const cl = Math.sin(simNow * 7 + i) * 0.16, wu = f & 2 ? 0.9 : 0, st = f & 4 ? -0.6 : 0;
        r.armL.rotation.set(-1.35 * K.reachA + cl - wu - st, 0, 0.14); r.armR.rotation.set(-1.25 * K.reachA - cl - wu - st, 0, -0.14);
        r.foreL.rotation.set(-0.25, 0, 0); r.foreR.rotation.set(-0.3, 0, 0);
      } else if (reload > 0) {
        const bend = Math.sin(reload * Math.PI / 1.65);
        r.armL.rotation.set(-.8, 0, .2); r.foreL.rotation.set(-.8, 0, 0);
        r.armR.rotation.set(-.8 + .4 * bend, 0, -.4); r.foreR.rotation.set(-1.5 + bend, 0, 0);
      } else if (f & 8) { r.armL.rotation.set(-1.52 - pitch, 0, 0.25); r.foreL.rotation.set(0, 0, 0); r.armR.rotation.set(-1.15, 0, -0.55); r.foreR.rotation.set(-0.7, 0, 0); }
      else if (K.brawl) { const s2 = f & 4 ? -1.5 : f & 2 ? -0.3 : -0.5; r.armL.rotation.set(-0.5, 0, 0.3); r.armR.rotation.set(s2, 0, -0.3); r.foreL.rotation.set(-2.0, 0, 0); r.foreR.rotation.set(f & 4 ? -0.1 : -2.0, 0, 0); }
      else { r.armL.rotation.set(-sw * amp * 0.75, 0, 0.05); r.armR.rotation.set(sw * amp * 0.75, 0, -0.05); r.foreL.rotation.set(-0.25, 0, 0); r.foreR.rotation.set(-0.25, 0, 0); }
      if (e.gun) e.gun.visible = (!!(f & 8) || reload > 0) && !down && !kneel;
      const shots = (f >> 4) & 7;
      if ((top == null || opts.shots) && shots !== e.shots) {   // it fired: a flash and a tracer out ahead of it
        e.shots = shots;
        _o.set(e.x + Math.sin(e.h) * 0.5, (opts.shots ? y : 0) + 1.4, e.z + Math.cos(e.h) * 0.5); _d.set(Math.sin(e.h) * 24 + rr2(-1, 1), rr2(-0.5, 0.3), Math.cos(e.h) * 24 + rr2(-1, 1)).add(_o);
        muzzleFlash(_o, false); addTracer(_o, _d, true);
      }
      if (zomb && !down) { e.groanT -= dt; if (e.groanT <= 0) { e.groanT = rr2(...NPC.groan); sfxGroan(e.x, 1.5, e.z, K.groan || 0); } }
      if (!r.g.parent) scene.add(r.g);
      e.proxy.pos.set(e.x, y, e.z); e.proxy.heading = e.h; e.proxy.state = down ? "down" : "mg";
    if (opts.hostileBit) e.proxy.mgHostile = !!(f & 1024);   // (shared guards: a threat only once they're after someone)
      if (K.hostile) remoteTargets.push(e.proxy);
    }
    for (const [i, e] of RIGS) if (!seen.has(i)) { disposeRig(e); RIGS.delete(i); }
  };
  return { show, clear, step, count: () => RIGS.size, rigs: RIGS };
}
const HOST_VIEW = enemyView();
export const showHostEnemies = HOST_VIEW.show;
export const clearHostEnemies = HOST_VIEW.clear;
export const stepHostEnemies = HOST_VIEW.step;
export const hostRigCount = HOST_VIEW.count;

// the players this frame (for a squad's targets): me plus the members still in it
const TG = new Map();
export function playerTargets(ctx, meAlive) {
  const out = [];
  const me = TG.get("me") || { id: "me", me: true }; TG.set("me", me);
  const drv = session.mode === "drive";
  const mp = drv ? car.pos : player.pos;
  me.x = mp.x; me.z = mp.z; me.y = drv ? 0 : player.pos.y; me.foot = !drv; me.alive = meAlive && overlayT <= 0 && pl.hp > 0;
  out.push(me);
  if (online()) for (const q of ctx.peers()) {
    let t = TG.get(q.id); if (!t) { t = { id: q.id, me: false }; TG.set(q.id, t); }
    const p = q.p;
    t.peer = p; t.alive = !!p && !q.gone && q.done !== 2 && q.phase >= 1;
    if (p) {
      const d = p.st && p.st.m === "d" && p.veh;
      t.x = d ? p.veh.pos.x : p.x ?? 0; t.z = d ? p.veh.pos.z : p.z ?? 0; t.y = d ? 0 : p.y || 0; t.foot = !d;
    }
    out.push(t);
  }
  return out;
}
export { net };
