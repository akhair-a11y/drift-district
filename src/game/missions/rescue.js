// Online plan 38.4 (co-op R68): the PRISON BREAK, and the kit the other 38.4 jobs share (convoy.js, hostage.js,
// base-raid.js): the people you get out (followers), the cheap insides built high above a lot, guards who hold their
// posts, the crew's places for the host. Data and pay: data/rescues.js.
//
// The prison break (the bail bondsman, Rep 3, a crew of 2-4; real job through the 37.5 minigame bridge):
//  1. The precinct's back door (the start circle): E takes you into the holding cells, a box room built once, lazily,
//     high above it (like 38.1's bank): nothing in the city changes. Officers (2, +1 per extra crew member, at most 4)
//     stand at their posts; they shoot once the alarm goes (one of them hurt, or the lock cut).
//  2. The cell: the keys from the front desk (E, 3 s, quiet), then unlock it (E, 2 s); or cut the lock (E, 10 s, loud:
//     the alarm). The client comes out and follows whoever opened it (E on them: they follow you instead).
//  3. Out the door with them (they come out with you): the break is found out, 3 stars for whoever is near. Get them in a
//     car (drive up to them: they get in) and to the safehouse on your GPS with no stars. Won when they're there.
//     Pay: the fee + the top-up for speed (data/rescues.js rescueLoot, whole $2,500s from the release), server-capped.
//  Lost: time up, the leader down (wasted / busted: the job is the leader's). Leaving fails it (no pay, no cooldown).
//
// Followers (the client here, the convoy's prisoner, the hostages): the host's game moves them (stepFollowers): each
// follows one player (`f`), walks after them (street steps outside), gets into their car from close by (`st: "car"`,
// riding with them), comes out of a building with them. Every game shows them as borrowed street peds placed from the
// host's state (showFollowers); they can't be hurt by players (nothing they do depends on a ped being there).
// Online: the host's game owns the job (hostNet); friends send "mg" direct messages ({ rs: 1, a, i }); every player
// reports [inside, stars, in a tank, the tank's health] as their extra.
import * as THREE from "three";
import { online, scene } from "../00-scene.js";
import { addCollider, lastCollider } from "../01-city-layout.js";
import { landHeightAt } from "../02-city-build.js";
import { car } from "../04-vehicles.js";
import { player, session } from "../05-player.js";
import { focusPos } from "../07-traffic.js";
import { pedGround, peds, respawnPed } from "../08-peds.js";
import { addStars, law } from "../11-wanted.js";
import { clearPolice, flash } from "../14-law-loop.js";
import { addTracer, muzzleFlash } from "../18-combat-core.js";
import { netDirect } from "../23-online.js";
import { actCur, actFmt, onActivityNetTick, onActivityTick, registerActivity } from "../activity.js";
import { definePlace, place } from "../activity-places.js";
import { addDeck, DECKS } from "../decks.js";
import { M, glow, makeRoom, std } from "../interior-kit.js";
import { NEWMAP } from "../map-mode.js";
import { openDry } from "../mg-bounty.js";
import { clearHostEnemies, endSquad, hostRigCount, mgHurt, newSquad, playerTargets, showHostEnemies, spawnEnemy, squadNet, stepHostEnemies, streetStep, tickSquad } from "../mg-npc.js";
import { nearestRoad } from "../road-net.js";
import { WORLD } from "../world-net.js";
import { PRISON, RESCUE, rescueLoot } from "./data/rescues.js";
import { minigameJobs } from "./engine.js";
import { jobMarks, jobStep, xz, xzy } from "./job-steps.js";
import { crewDown, hostCopy } from "./crew-run.js";   // crew-mg: a crew job fails only when the whole crew is down

// ---------------------------------------------------------------- small helpers (shared by the 38.4 jobs)
export function rng(seed) {   // mulberry32: the run's own numbers
  let a = (seed >>> 0) || 1;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const siteXZ = (id) => { const s = (WORLD.sites || []).find((q) => q.id === id); return s ? [s.x, s.z] : null; };
export const myPos = () => (session.mode === "drive" ? car.pos : player.pos);
export const usd = (n) => "$" + Math.round(n).toLocaleString("en-US");
export const bar = (v, col) => `<span style="display:inline-block;vertical-align:middle;width:64px;height:8px;background:#222;border:1px solid #555"><span style="display:block;height:100%;width:${Math.round(Math.max(0, Math.min(1, v)) * 100)}%;background:${col}"></span></span>`;
// open dry ground near `at`, lo-hi metres from a road's middle (null: none within 70 m)
export function openNear(at, pad = 2.5, lo = 3, hi = 14) {
  if (!at) return null;
  for (let r = 0; r < 70; r += 1.5)
    for (let a = 0; a < 6.28; a += 0.35) {
      const x = at[0] + Math.cos(a) * r, z = at[1] + Math.sin(a) * r;
      if (!openDry(x, z, pad)) continue;
      const q = nearestRoad(x, z, 40);
      if (!q || q.d < lo || q.d > hi) continue;
      return { x, z };
    }
  return null;
}
// the host's shared state (the host: its own)
export function sharedOf(ctx) {
  if (ctx.owner) return ctx.data.S || null;
  const h = ctx.host();
  return h && h.d && h.age < 6 ? h.d : null;
}
// an action: the host applies it, a friend sends it to the host
export function sendAct(ctx, apply, a, extra = {}) {
  if (ctx.owner) return apply(ctx, { a, ...extra }, ctx.me);
  const c = actCur(), to = c ? c.owner : null;
  if (to && online()) netDirect(to, { k: "mg", rs: 1, a, ...extra });
  return true;
}
// is this run a paid job (the 37.5 bridge has it as the leader's or a crew member's)
export function paidRun(ctx) {
  const r = minigameJobs.run();
  return !!(r && r.sid === ctx.sid && (r.role === "leader" || r.role === "member"));
}
// every player's report: [inside, stars, in a tank, the tank's health]
export function report(ctx) {
  const D = ctx.data, tk = session.mode === "drive" && car && car.isTank && !car.wreck;
  ctx.setExtra([D.in ? 1 : 0, law.stars | 0, tk ? 1 : 0, tk ? Math.round(car.health) : 0]);
}
// the crew as the host sees it: me and my friends in the run
export function crewOf(ctx) {
  const D = ctx.data, drv = session.mode === "drive" && car, mp = myPos();
  const out = [{ id: ctx.me, me: true, name: "YOU", x: mp.x, z: mp.z, drive: !!drv, veh: drv ? car : null, inside: D.in ? 1 : 0, stars: law.stars | 0,
    alive: ctx.done !== 2, tank: !!(drv && car.isTank && !car.wreck), thp: drv && car.isTank ? car.health : 0 }];
  for (const q of ctx.peers()) {
    const p = q.p, x = Array.isArray(q.extra) ? q.extra : [], d = !!(p && p.st && p.st.m === "d" && p.veh);
    out.push({ id: q.id, me: false, name: q.name, x: d ? p.veh.pos.x : p ? p.x ?? NaN : NaN, z: d ? p.veh.pos.z : p ? p.z ?? NaN : NaN, drive: d, veh: d ? p.veh : null,
      inside: x[0] | 0, stars: x[1] | 0, alive: !!p && !q.gone && q.done !== 2, tank: !!x[2], thp: Number(x[3]) || 0 });
  }
  return out;
}
let beaconMesh = null;
export function beacon(P, col) {
  if (!P) { if (beaconMesh) beaconMesh.visible = false; return; }
  if (!beaconMesh) {
    try {
      beaconMesh = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 60, 18, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }));
      beaconMesh.renderOrder = 2; scene.add(beaconMesh);
    } catch { return; }
  }
  beaconMesh.material.color.set(col || "#ffd34d");
  beaconMesh.position.set(P.x, landHeightAt(P.x, P.z, 0) + 30, P.z); beaconMesh.visible = true;
}
// (40.6: no job sets the player's own purple waypoint any more: the way is the objective tracker's yellow route)
// each player's own alarm stars (once, up to `want`, when within reach)
export function stamp(D, want, near) {
  if ((D.stamped || 0) >= want || !near) return;
  D.stamped = want;
  if ((law.stars | 0) < want) addStars(want - (law.stars | 0));
}
export function clearStars() {
  law.stars = 0; law.heat = 0; law.reports.length = 0; law.contact = false;
  try { clearPolice(); } catch { /* not ready */ }
}

// ---------------------------------------------------------------- followers
// S.fl: [{ x, z, st: held | free | car | safe | dead, f: who they follow ("" = nobody), in: 1 inside a building }]
export function follower(x, z, inside = 0, st = "held") { return { x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10, st, f: "", in: inside ? 1 : 0 }; }
// host: move them after whoever they follow; o: { outDoor: { x, z } (where they come out of a building), max: seats a car }
export function stepFollowers(ctx, S, dt, o = {}) {
  const crew = crewOf(ctx), by = new Map(crew.map((c) => [c.id, c]));
  const seats = new Map();
  for (const f of S.fl) if (f.st === "car") seats.set(f.f, (seats.get(f.f) || 0) + 1);
  for (const f of S.fl) {
    if (f.st !== "free" && f.st !== "car") continue;
    const L = f.f ? by.get(f.f) : null;
    if (!L || !L.alive || !Number.isFinite(L.x)) {   // they lost who they followed: they wait for someone to tell them (E)
      if (f.st === "car" && L && Number.isFinite(L.x)) { f.x = L.x + 2; f.z = L.z; }
      if (f.st === "car") f.st = "free";
      f.f = ""; continue;
    }
    if (f.st === "car") {
      if (!L.drive) { f.st = "free"; f.in = 0; f.x = L.x + 1.4; f.z = L.z + 0.6; }   // you got out: so do they
      else { f.x = L.x; f.z = L.z; }
      continue;
    }
    if (f.in && !L.inside) { if (o.outDoor) { f.in = 0; f.x = o.outDoor.x + (Math.random() - 0.5) * 1.2; f.z = o.outDoor.z + (Math.random() - 0.5) * 1.2; } continue; }
    if (!f.in && L.inside) continue;   // they wait outside
    const dx = L.x - f.x, dz = L.z - f.z, d = Math.hypot(dx, dz);
    if (L.drive && !f.in && d < RESCUE.boardR + ((L.veh && L.veh.halfW) || 1) && (seats.get(L.id) || 0) < (o.max || 3)) {
      f.st = "car"; f.x = L.x; f.z = L.z; seats.set(L.id, (seats.get(L.id) || 0) + 1);
      if (L.me) flash("IN THE CAR", "#9fe870", 1.2);
      continue;
    }
    if (d <= RESCUE.followR || d > 90) continue;   // close enough, or left far behind (go back for them)
    let wx = L.x, wz = L.z;
    if (!f.in && d > 9) { const w = streetStep(f.x, f.z, L.x, L.z); wx = w.x; wz = w.z; }
    const ex = wx - f.x, ez = wz - f.z, el = Math.hypot(ex, ez) || 1, s = Math.min(RESCUE.walk * dt, d - RESCUE.followR * 0.8);
    f.x += (ex / el) * s; f.z += (ez / el) * s;
  }
}
// everyone: the peds that show them (host: exactly; friends: smoothed toward the host's state)
function borrowPed(x, z) {
  let best = null, bd = -1;
  for (const p of peds) {
    if (p.seat > 0 || p.cop || p.worker || p.emsBy || p.mg || p.veh || p.state !== "walk") continue;
    const d = p.pos.distanceToSquared(focusPos);
    if (d > bd) { bd = d; best = p; }
  }
  if (!best) return null;
  best.pos.set(x, pedGround(x, z), z); best.vel.set(0, 0, 0); best.cross = null;
  best.state = "mg"; best.tilt = 0; best.lift = 0; best.seat = 0; best.ko = false; best.rsSpd = 0;
  best.mg = { rs: true, nav: {}, step: (p) => p.rsSpd || 0, canDamage: () => false };
  return best;
}
function freePed(p) {
  if (!p || !p.mg || !p.mg.rs) return;
  p.mg = null; p.mgSurr = false; p.mgCuffed = false; p.tilt = 0; p.lift = 0; p.rsSpd = 0;
  respawnPed(p, 120, 220, true);
}
// o: { roomY: the inside's floor, hide: (f, i) => true to show nobody (in the van) }
export function showFollowers(ctx, fl, dt, o = {}) {
  const D = ctx.data;
  D.fp = D.fp || [];
  (fl || []).forEach((f, i) => {
    const vis = (f.st === "held" || f.st === "free" || f.st === "dead") && !(o.hide && o.hide(f, i));
    let p = D.fp[i];
    if (p && p.mg && !p.mg.rs) p = D.fp[i] = null;   // (taken back by someone else)
    if (!vis) { if (p) { freePed(p); D.fp[i] = null; } return; }
    const y = f.in && o.roomY != null ? o.roomY : pedGround(f.x, f.z);
    if (!p) { p = D.fp[i] = borrowPed(f.x, f.z); if (!p) return; p.pos.set(f.x, y, f.z); }
    const k = ctx.owner ? 1 : 1 - Math.exp(-12 * dt), jump = Math.hypot(f.x - p.pos.x, f.z - p.pos.z) > 8;
    const nx = jump ? f.x : p.pos.x + (f.x - p.pos.x) * k, nz = jump ? f.z : p.pos.z + (f.z - p.pos.z) * k;
    const mv = Math.hypot(nx - p.pos.x, nz - p.pos.z);
    if (mv > 0.01 && !jump) p.heading = Math.atan2(nx - p.pos.x, nz - p.pos.z);
    p.rsSpd = jump || dt <= 0 ? 0 : Math.min(5, mv / dt);
    p.pos.set(nx, y, nz); p.vel.set(0, 0, 0);
    p.mgSurr = f.st === "held"; p.mgCuffed = f.st === "held";
    if (f.st === "dead") { p.mgSurr = false; p.mgCuffed = false; p.tilt = -Math.PI / 2; p.lift = 0.13; p.rsSpd = 0; } else { p.tilt = 0; p.lift = 0; }
  });
}
export function dropFollowers(D) {
  for (const p of D.fp || []) freePed(p);
  D.fp = [];
}
// the follower nearest me that E can tell to follow me (free and nobody's, or mine to hand on)
export function followTarget(ctx, sh, inside, r = 1.6) {
  if (!sh || session.mode !== "foot" || !sh.fl) return null;
  let best = null, bd = r;
  sh.fl.forEach((f, i) => {
    if (f.st !== "free" || f.f === ctx.me || !!f.in !== !!inside) return;
    const d = Math.hypot(player.pos.x - f.x, player.pos.z - f.z);
    if (d < bd) { bd = d; best = { i, x: f.x, z: f.z }; }
  });
  return best;
}
export function applyFollow(S, i, who) {
  const f = S.fl[i | 0];
  if (!f || f.st !== "free") return false;
  f.f = who;
  return true;
}

// ---------------------------------------------------------------- the insides (built once, lazily, high above a lot)
// R: { key, origin: { x, y, z }, W, D, wallH, door: [lx, lz] (inside, by the door), solids: [[x0, z0, x1, z1, h, kind]],
//      dress(room, m, R) (extra furniture), out: { x, z } (outside the door), h (facing out) }
const MATS = {};
function mats() {
  if (MATS.wall) return MATS;
  Object.assign(MATS, {
    wall: std("rs-wall", { color: 0xd8d4c8, roughness: 0.85 }), floor: std("rs-floor", { color: 0x7d7a72, roughness: 0.6 }),
    ceil: std("rs-ceil", { color: 0xeeece6, roughness: 0.9 }), wood: std("rs-wood", { color: 0x6a4a30, roughness: 0.6 }),
    steel: std("rs-steel", { color: 0x7b858c, metalness: 0.8, roughness: 0.35 }), crate: std("rs-crate", { color: 0x8a6b3e, roughness: 0.85 }),
    cell: std("rs-cell", { color: 0xb9b4a6, roughness: 0.9 }), dark: M.matteBlack(), lamp: glow(0xf6f2e4, 1.4), mark: glow(0xffd34d, 2.0),
  });
  return MATS;
}
const barRods = (room, mat, b, y0, h, tag) => {   // a row of bars along x (or z) with rails
  const alongX = b[2] - b[0] >= b[3] - b[1], L = alongX ? b[2] - b[0] : b[3] - b[1], cx = (b[0] + b[2]) / 2, cz = (b[1] + b[3]) / 2;
  for (let s = 0.12; s < L; s += 0.26) {
    const x = alongX ? b[0] + s : cx, z = alongX ? cz : b[1] + s;
    room.cyl(mat, 0.025, 0.025, h, x, y0 + h / 2, z, 6, tag);
  }
  for (const y of [y0 + 0.06, y0 + h - 0.06, y0 + h * 0.5]) room.box(mat, alongX ? L : 0.06, 0.06, alongX ? 0.06 : L, cx, y, cz, 0, tag);
};
export function buildRoom(R) {
  if (R.room) { ensureDecks(R); return R.room; }
  const m = mats(), Y = R.origin.y, ox = R.origin.x, oz = R.origin.z, hw = R.W / 2, hd = R.D / 2;
  const room = makeRoom("rs-" + R.key, { x0: ox - hw, x1: ox + hw, z0: oz - hd, z1: oz + hd });
  const wbox = (mat, b, y0, y1, tag) => room.box(mat, b[2] - b[0], y1 - y0, b[3] - b[1], ox + (b[0] + b[2]) / 2, (y0 + y1) / 2, oz + (b[1] + b[3]) / 2, 0, tag);
  room.box(m.floor, R.W + 0.4, 0.2, R.D + 0.4, ox, Y - 0.1, oz, 0, "floor");
  room.box(m.ceil, R.W + 0.4, 0.2, R.D + 0.4, ox, Y + R.wallH + 0.1, oz, 0, "ceiling");
  R.dynG = null; R.cdoorCol = null;
  const dyn = new THREE.Group();
  for (const b of R.solids) {
    const kind = b[5], h = b[4];
    if (kind === "wall") wbox(m.wall, b, Y, Y + h, "wall");
    else if (kind === "cellwall") wbox(m.cell, b, Y, Y + h, "cell-wall");
    else if (kind === "desk") wbox(m.wood, b, Y, Y + h, "desk");
    else if (kind === "crate") wbox(m.crate, b, Y, Y + h, "crate");
    else if (kind === "bars") barRods(room, m.steel, [ox + b[0], oz + b[1], ox + b[2], oz + b[3]], Y, h, "bars");
    else if (kind === "cdoor") {   // the cell door (it goes when the cell opens)
      const sub = makeRoom("rs-" + R.key + "-door", { x0: ox + b[0], x1: ox + b[2], z0: oz + b[1], z1: oz + b[3] });
      barRods(sub, m.steel, [ox + b[0], oz + b[1], ox + b[2], oz + b[3]], Y, h, "cell-door");
      const g = sub.finish(dyn);
      R.cdoorMesh = g.group;
    }
  }
  const dw = { x: ox + R.door[0], z: oz + hd };
  room.box(m.steel, 1.3, 2.3, 0.08, dw.x, Y + 1.15, dw.z - 0.14, 0, "door");
  for (let x = -hw + 3; x < hw; x += 6) for (let z = -hd + 2.5; z < hd; z += 4.5) room.box(m.lamp, 0.8, 0.05, 0.8, ox + x, Y + R.wallH - 0.03, oz + z, 0, "lamp");
  if (R.dress) R.dress(room, m, R);
  R.room = room.finish(scene);
  R.room.group.visible = false;
  R.mk = new THREE.Mesh(new THREE.OctahedronGeometry(0.12), m.mark);
  dyn.add(R.mk);
  dyn.visible = false;
  scene.add(dyn);
  R.dynG = dyn;
  R.cols = [];
  for (const b of R.solids) {
    addCollider(ox + b[0], ox + b[2], oz + b[1], oz + b[3], Y + b[4], Y + 0.001);
    if (lastCollider) { R.cols.push(lastCollider); if (b[5] === "cdoor") R.cdoorCol = lastCollider; }
  }
  for (const c of R.cols) c.off = true;
  ensureDecks(R);
  return R.room;
}
function ensureDecks(R) {
  if (R.floor && DECKS.includes(R.floor)) return;
  const ox = R.origin.x, oz = R.origin.z, Y = R.origin.y, hw = R.W / 2 + 0.3, hd = R.D / 2 + 0.3;
  R.floor = addDeck(ox - hw, oz - hd, ox + hw, oz + hd, Y, Y);
  R.ceil = addDeck(ox - hw, oz - hd, ox + hw, oz + hd, Y + R.wallH + 0.3, Y + R.wallH + 0.3);
}
export function activateRoom(R, on) {
  if (!R || !R.room) return;
  R.room.group.visible = on;
  for (const c of R.cols) c.off = !on;
  if (R.dynG) R.dynG.visible = on;
  if (R.cdoorMesh) R.cdoorMesh.visible = on;
}
export function cellOpen(R, open) {   // the cell door gone (or back)
  if (R.cdoorMesh) R.cdoorMesh.visible = !open && R.room.group.visible;
  if (R.cdoorCol) R.cdoorCol.off = !!open || !R.room.group.visible;
}
export const roomW = (R, lx, lz) => ({ x: R.origin.x + lx, z: R.origin.z + lz });
export const roomDoorIn = (R) => roomW(R, R.door[0], R.door[1]);
export const insideRoom = (R, x, y, z) => Math.abs(y - R.origin.y) < 2.5 && Math.abs(x - R.origin.x) < R.W / 2 + 0.5 && Math.abs(z - R.origin.z) < R.D / 2 + 0.5;
export function teleport(x, y, z, h) {
  player.air = null; player.down = 0; player.tumble = null; player.vel.set(0, 0, 0);
  player.pos.set(x, y, z); player.heading = h; player.tilt = 0;
  if (player.rig) { player.rig.g.position.copy(player.pos); player.rig.g.rotation.set(0, h, 0, "YXZ"); }
}
// in: nobody outside sees you in there, so your stars wait for you; out: they come back
export function enterRoom(ctx, R) {
  if (session.mode !== "foot") { flash("ON FOOT ONLY", "#ff6b5c", 1.6); return false; }
  const D = ctx.data, at = roomDoorIn(R);
  D.held = Math.max(D.held || 0, law.stars | 0);
  clearStars();
  teleport(at.x, R.origin.y + 0.02, at.z, Math.PI);
  D.in = 1;
  return true;
}
export function leaveRoom(ctx, R, quiet) {
  const D = ctx.data;
  if (!D.in) return;
  D.in = 0; D.task = null;
  teleport(R.out.x, landHeightAt(R.out.x, R.out.z, 0.5), R.out.z, R.h || 0);
  if (quiet) return;
  if (D.held) { addStars(Math.max(0, D.held - (law.stars | 0))); D.held = 0; }
}
// in the room: stars wait (and a respawn somewhere else counts as out)
export function roomUpkeep(ctx, R) {
  const D = ctx.data;
  if (D.in && !insideRoom(R, player.pos.x, player.pos.y, player.pos.z)) { if (player.pos.y > R.origin.y - 3) leaveRoom(ctx, R); else { D.in = 0; D.task = null; } }
  if (D.in && (law.stars || law.heat || law.reports.length)) { D.held = Math.max(D.held || 0, law.stars | 0); law.stars = 0; law.heat = 0; law.reports.length = 0; }
}

// ---------------------------------------------------------------- guards who hold their posts
// o: { posts: [{ x, z, y }], n, name, look, zone(t) (a target they can see), armed() (they shoot), spot (m: seeing a
//      target this close raises the alarm), onAlarm(), range, acc, shot: [min, max] s }
const _o = new THREE.Vector3(), _d = new THREE.Vector3();
export const LOOKS = {
  police: { skin: [0xf1c8a4, 0xc68642, 0x8d5524], top: [0x1f2f55], bot: [0x1a1d24], hair: [0x1a1a1f, 0x3b2a1a] },
  army: { skin: [0xf1c8a4, 0xc68642, 0x8d5524], top: [0x4b5a32, 0x56603a], bot: [0x3c452a], hair: [0x1a1a1f] },
  gang: { skin: [0xf1c8a4, 0xc68642, 0x8d5524], top: [0x2a2a2e, 0x5a2a2a, 0x3a4a2a], bot: [0x2d3a5a, 0x222222], hair: [0x1a1a1f, 0x3b2a1a] },
};
export function postSquad(ctx, o) {
  const D = ctx.data;
  let seed = (ctx.seed || 1) * 7 + 3;
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const sq = newSquad({ nav: {}, brains: new Map(), targets: () => playerTargets(ctx, !ctx.done), rivalStep: (S0, p, dt, hit) => {
    if (p.mgDead || !p.post) return 0;
    p.pos.x = p.post.x; p.pos.z = p.post.z; p.pos.y = p.post.y;
    if (p.hp < p.mgHp0 - 0.5 && o.onAlarm) o.onAlarm("hurt");
    let tg = null, bd = 1e9;
    for (const t of S0.T || []) {
      if (!t.alive || !o.zone(t)) continue;
      const d = Math.hypot(t.x - p.pos.x, t.z - p.pos.z);
      if (d < bd) { bd = d; tg = t; }
    }
    if (tg && o.spot && bd < o.spot && o.onAlarm) o.onAlarm("seen");
    if (!tg || !o.armed()) { p.mgAim = false; return 0; }
    let dh = Math.atan2(tg.x - p.pos.x, tg.z - p.pos.z) - p.heading;
    while (dh > Math.PI) dh -= Math.PI * 2;
    while (dh < -Math.PI) dh += Math.PI * 2;
    p.heading += dh * Math.min(1, 8 * dt);
    p.mgAim = true;
    p.mgCd = (p.mgCd || 0) - dt;
    if (p.mgCd <= 0 && Math.abs(dh) < 0.35 && bd < (o.range || 14)) {
      const sh = o.shot || [0.9, 1.4];
      p.mgCd = sh[0] + r() * (sh[1] - sh[0]);
      p.mgFired = (p.mgFired || 0) + 1;
      _o.set(p.pos.x + Math.sin(p.heading) * 0.5, p.pos.y + 1.4, p.pos.z + Math.cos(p.heading) * 0.5);
      _d.set(tg.x, (tg.y || p.pos.y) + 1.2, tg.z);
      try { muzzleFlash(_o, false); addTracer(_o, _d, true); } catch { /* no effects headless */ }
      if (r() < (o.acc ?? 0.45) - bd * 0.015) hit(tg);
    }
    return 0;
  } });
  sq.frozen = false;
  for (let i = 0; i < Math.min(o.n, o.posts.length); i++) {
    const at = o.posts[i];
    const p = spawnEnemy(sq, "gunman", at.x, at.z, { name: o.name, h: at.h ?? Math.PI, look: o.look });
    if (p) { p.pos.y = at.y; p.post = at; p.mgAim = false; }
  }
  D.sq = sq;
  return sq;
}
export const guardsLeft = (sq) => (sq ? sq.peds.filter((p) => !p.mgDead && p.hp > 0).length : 0);
export function endGuards(D) {
  if (D.sq) { endSquad(D.sq); D.sq = null; }
  clearHostEnemies();
}
// a friend's game shows the host's guards (as 38.1's jobs do)
export function friendEnemies(defs) {
  onActivityNetTick((dt) => {
    const c = actCur(), ctx = c && c.ctx;
    const mine = c && defs.includes(c.def) && (c.phase === "count" || c.phase === "run") && ctx && !ctx.owner;
    if (!mine) { if (c && defs.includes(c.def) && hostRigCount()) clearHostEnemies(); return; }
    const h = ctx.host();
    if (h && h.d && h.d.e) showHostEnemies(h.d.e, h.p);
    stepHostEnemies(dt);
  });
}
export const enemyNet = (D) => (D.sq ? squadNet(D.sq) : []);
// crew-mg2: the old host's guards who hold their posts, back on a new host's game: the living ones of its last state's
// rows (squadNet), each at the place it stood (o: postSquad's options without posts and n). 0 if none were standing.
export function adoptPosts(ctx, rows, y0, o) {
  const live = Array.isArray(rows) ? rows.filter((r) => Array.isArray(r) && r.length >= 7 && !(r[6] & 1) && Number.isFinite(r[1]) && Number.isFinite(r[2])) : [];
  if (!live.length) return 0;
  postSquad(ctx, { ...o, posts: live.map((r) => ({ x: r[1], z: r[2], y: Number.isFinite(r[7]) ? r[7] : y0, h: Number.isFinite(r[3]) ? r[3] : 0 })), n: live.length });
  return guardsLeft(ctx.data.sq);
}
export { mgHurt };

// ---------------------------------------------------------------- the prison break
export const PB = {
  col: "#5aa0e8", W: 16, D: 12, wallH: 3.4, door: [0, 5.3],
  desk: [-6.5, 0.8, -2.5, 1.8], keys: [-4.5, 2.5], cell: [0, -4.6], cellUse: [0, -1.5], unlockSec: 2,
  posts: [[-5.5, -0.8], [5.5, -0.8], [6, 3.5], [-7, 3.8]],
};
let pbPlace = null;
export function prisonPlace() {
  if (pbPlace) return pbPlace;
  if (!NEWMAP || !WORLD.sites) return null;
  const s = siteXZ(PRISON.site), start = s && openNear(s, 1.4, 3, 14), safe = openNear(PRISON.safe, 2.5, 3, 14);
  if (!start || !safe) return null;
  const q = nearestRoad(start.x, start.z, 40), h = q ? Math.atan2(q.x - start.x, q.z - start.z) : 0;
  const out = { x: start.x + Math.sin(h) * 1.6, z: start.z + Math.cos(h) * 1.6 };
  const R = { key: PRISON.id, origin: { x: start.x, y: RESCUE.skyY, z: start.z }, W: PB.W, D: PB.D, wallH: PB.wallH, door: PB.door, out, h,
    solids: pbSolids(), dress: (room, m, R2) => {
      const ox = R2.origin.x, oz = R2.origin.z, Y = R2.origin.y;
      room.box(m.dark, 0.3, 0.05, 0.2, ox + PB.keys[0], Y + 1.13, oz + PB.desk[1] + 0.4, 0, "keys");
      room.box(m.wood, 2.2, 0.5, 0.8, ox + 4.5, Y + 0.25, oz - 5.2, 0, "bench");
      room.box(m.wood, 2.2, 0.5, 0.8, ox - 4.5, Y + 0.25, oz - 5.2, 0, "bench");
    } };
  pbPlace = { start, safe, R };
  return pbPlace;
}
function pbSolids() {
  const hw = PB.W / 2, hd = PB.D / 2, th = 0.2, h = PB.wallH;
  return [
    [-hw, hd - th / 2, hw, hd + th / 2, h, "wall"], [-hw, -hd - th / 2, hw, -hd + th / 2, h, "wall"],
    [-hw - th / 2, -hd, -hw + th / 2, hd, h, "wall"], [hw - th / 2, -hd, hw + th / 2, hd, h, "wall"],
    [PB.desk[0], PB.desk[1], PB.desk[2], PB.desk[3], 1.1, "desk"],
    [-hw, -2.65, -1, -2.35, h, "bars"], [1, -2.65, hw, -2.35, h, "bars"], [-1, -2.65, 1, -2.35, h, "cdoor"],
    [-3.1, -hd, -2.9, -2.65, h, "cellwall"], [2.9, -hd, 3.1, -2.65, h, "cellwall"],
  ];
}
function pbApply(ctx, m, who) {
  const S = ctx.data.S;
  if (!S || S.won || S.lost) return false;
  switch (m.a) {
    case "enter": S.entered = 1; return true;
    case "keys": if (S.keys) return false; S.keys = 1; flash("THE CELL KEYS", "#9fe870", 1.6); return true;
    case "noise": pbAlarm(S); return true;
    case "open": {
      if (S.open || (m.i === 1 && !S.keys)) return false;
      if (m.i !== 1) pbAlarm(S);
      S.open = 1; S.rel = ctx.data.t;
      const f = S.fl[0]; f.st = "free"; f.f = who;
      flash("THE CELL IS OPEN · GET THEM OUT", "#9fe870", 2.2);
      return true;
    }
    case "follow": return applyFollow(S, m.i, who);
  }
  return false;
}
function pbAlarm(S) { if (!S.al) { S.al = 1; flash("ALARM · THE OFFICERS ARE ON YOU", "#ff6b5c", 2.2); } }
function pbHost(ctx, dt) {
  const D = ctx.data, S = D.S, P = D.P;
  if (!S || S.won || S.lost) return;
  D.t += dt;
  if (D.sq) tickSquad(D.sq, dt);
  if (crewDown(ctx)) { S.lost = 1; S.why = "down"; return; }
  stepFollowers(ctx, S, dt, { outDoor: P.R.out });
  const f = S.fl[0];
  if (S.open && !f.in) S.out = 1;
  if (!S.open) S.st = S.entered ? "cell" : "door";
  else if (f.in) S.st = "out";
  else S.st = f.st === "car" ? "drive" : "car";
  if (S.open && !f.in && (f.st === "free" || f.st === "car") && f.f) {
    const L = crewOf(ctx).find((c) => c.id === f.f);
    if (L && Math.hypot(f.x - P.safe.x, f.z - P.safe.z) < RESCUE.safeR + (f.st === "car" ? 3 : 0)) {
      if (L.stars > 0) S.st = "cops";
      else { f.st = "safe"; S.won = 1; S.st = "won"; S.loot = rescueLoot(PRISON, D.t - S.rel); flash(`DELIVERED · ${usd(S.loot)} TOP-UP`, "#9fe870", 2.6); }
    }
  }
}
function pbUse(ctx) {
  const D = ctx.data, P = D.P, R = P.R, sh = sharedOf(ctx);
  if (!sh || sh.won || sh.lost || session.mode !== "foot") return null;
  const near = (a, r) => Math.hypot(player.pos.x - a.x, player.pos.z - a.z) < r;
  const ft = followTarget(ctx, sh, D.in);
  if (ft) return { kind: "follow", i: ft.i, sec: 0, ...ft, text: "TELL THEM TO FOLLOW YOU" };
  if (!D.in) return near(P.start, 2.6) ? { kind: "in", sec: 0, ...P.start, text: "GO IN (THE BACK DOOR)" } : null;
  const di = roomDoorIn(R);
  if (near(di, 1.4)) return { kind: "out", sec: 0, ...di, text: "GO OUT" };
  const k = roomW(R, PB.keys[0], PB.keys[1]), c = roomW(R, PB.cellUse[0], PB.cellUse[1]);
  if (!sh.keys && near(k, 1.3)) return { kind: "keys", sec: PRISON.keySec, ...k, text: "TAKE THE CELL KEYS" };
  if (!sh.open && near(c, 1.4)) return sh.keys ? { kind: "open", i: 1, sec: PB.unlockSec, ...c, text: "UNLOCK THE CELL" } : { kind: "open", i: 2, sec: PRISON.cutSec, ...c, text: "CUT THE LOCK (LOUD)" };
  return null;
}
function pbDone(ctx, u) {
  const D = ctx.data;
  if (u.kind === "in") { if (enterRoom(ctx, D.P.R)) sendAct(ctx, pbApply, "enter"); }
  else if (u.kind === "out") leaveRoom(ctx, D.P.R);
  else sendAct(ctx, pbApply, u.kind, { i: u.i });
}
function pbStep(dt, ctx) {
  const D = ctx.data, P = D.P, R = P.R, sh = sharedOf(ctx);
  if (!sh) { if (!ctx.owner && ctx.t > 6) ctx.lose("HOST LEFT"); ctx.hud("waiting for the leader"); return; }
  if (sh.lost) { flash("THE JOB'S OFF", "#ff6b5c", 2.2); ctx.lose("JOB OFF"); return; }
  if (sh.won) { ctx.setScore(sh.loot); ctx.finish(sh.loot); return; }
  cellOpen(R, sh.open);
  roomUpkeep(ctx, R);
  if (!D.in && (sh.al || sh.out)) stamp(D, PRISON.stars, Math.hypot(myPos().x - P.start.x, myPos().z - P.start.z) < RESCUE.starR);
  showFollowers(ctx, sh.fl, dt, { roomY: R.origin.y });
  if (D.task) {
    const T = D.task;
    if (Math.hypot(player.pos.x - T.x, player.pos.z - T.z) > 2 || session.mode !== "foot" || !pbUse(ctx)) { D.task = null; flash("STOPPED", "#ffd38a", 1); }
    else { T.t += dt; if (T.t >= T.sec) { D.task = null; pbDone(ctx, T); } }
  }
  const f = sh.fl[0], mine = f && f.f === ctx.me;
  // 40.6: the tracker (the back door, the keys, the cell, the client, the safehouse: the yellow route); the
  // safehouse's beacon for whoever has the client
  pbTrack(ctx, sh, f, mine);
  if (sh.open && mine && !f.in) beacon(P.safe, PB.col); else beacon(null);
  if (R.mk) { const u = D.in && !D.task ? pbUse(ctx) : null; R.mk.visible = !!(u && u.kind !== "out"); if (u) R.mk.position.set(u.x, R.origin.y + 1.9, u.z); }
  report(ctx);
  ctx.setScore(sh.open ? 1 : 0);
  ctx.hud(pbHud(ctx, sh, f, mine));
}
// 40.6: the objective tracker's steps for a freed follower's getaway (the prison break, the convoy): get them in a car,
// lose the cops, the safehouse. `who`: the follower; `safe`: { x, z }
export function getawaySteps(who, safe, them = "them") {
  return [
    { id: "car", text: `Get ${them} in a car (drive up to ${them})`, at: () => { const f = who(); return f && !f.in && f.st === "free" ? [f.x, f.z] : null; }, kind: "talk" },
    { id: "cops", text: "Lose the cops", kind: "escape" },
    { id: "safe", text: "Drive to the safehouse", at: xz(safe), kind: "deliver" },
  ];
}
// which of those three is current (0, 1, 2): the follower out and on foot, in a car with stars about, in a car
export const getawayAt = (sh, f, mine) => (f.st !== "car" ? 0 : (mine && (law.stars | 0) > 0) || sh.st === "cops" ? 1 : 2);
function pbSteps(ctx) {
  const P = (ctx && ctx.data.P) || prisonPlace();
  if (!P) return [{ text: "Break the client out" }];
  const R = P.R, fol = () => { const sh = ctx && sharedOf(ctx); return sh && sh.fl ? sh.fl[0] : null; };
  return [
    { id: "in", text: "Go in by the precinct's back door", at: xz(P.start) },
    { id: "keys", text: "Take the keys, or cut the lock", at: xzy(roomW(R, PB.keys[0], PB.keys[1]), R.origin.y), kind: "collect" },
    { id: "cell", text: "Unlock the cell", at: xzy(roomW(R, PB.cellUse[0], PB.cellUse[1]), R.origin.y), kind: "hack" },
    { id: "out", text: "Get the client out", at: () => xzy(roomDoorIn(R), R.origin.y), kind: "escape" },
    ...getawaySteps(fol, P.safe),
  ];
}
function pbTrack(ctx, sh, f, mine) {
  const D = ctx.data, R = D.P.R;
  const k = !sh.entered ? 0 : !sh.open ? (sh.keys ? 2 : 1) : f.in ? 3 : 4 + getawayAt(sh, f, mine);
  jobStep(ctx, k);
  jobMarks(ctx, `${k}|${sh.keys}|${sh.open}`, () => {
    if (!sh.entered) return [];
    if (!sh.open) return [...(sh.keys ? [] : [{ at: xzy(roomW(R, PB.keys[0], PB.keys[1]), R.origin.y), kind: "pickup", label: "Keys" }]), { at: xzy(roomW(R, PB.cell[0], PB.cell[1]), R.origin.y), kind: "target", label: "Cell" }];
    return [{ at: () => { const s2 = sharedOf(ctx), q = s2 && s2.fl && s2.fl[0]; return q && q.st !== "car" ? (q.in ? [q.x, q.z, R.origin.y] : [q.x, q.z]) : null; }, kind: "pickup", label: "Client" },
      { at: xz(D.P.safe), kind: "dropoff", label: "Safehouse" }];
  });
}
function pbHud(ctx, sh, f, mine) {
  const D = ctx.data, u = D.task ? null : pbUse(ctx), parts = [];
  if (D.task) parts.push(`<b>${D.task.text}</b> ${bar(D.task.t / D.task.sec, "#ffd34d")}`);
  else if (u) parts.push(`<b>E</b> — ${u.text}`);
  if (sh.st === "door") parts.push("the precinct's back door: E to go in");
  else if (sh.st === "cell") parts.push(sh.keys ? "the cell: unlock it" : "the cell: the keys are on the front desk, or cut the lock (loud)");
  else if (sh.st === "out") parts.push("<b>GET THEM OUT</b> · they follow whoever opened the cell");
  else if (sh.st === "car" || sh.st === "drive" || sh.st === "cops") {
    const p = myPos(), d = Math.round(Math.hypot(p.x - D.P.safe.x, p.z - D.P.safe.z));
    parts.push(mine ? (f.st === "car" ? ((law.stars | 0) ? `<b style="color:#ff6b5c">LOSE THE COPS</b> · then the safehouse (${d} m)` : `<b>TO THE SAFEHOUSE</b> · ${d} m`) : `<b>GET THEM IN A CAR</b> · drive up to them`) : "cover the getaway");
    if (sh.rel != null) parts.push(`top-up now ${usd(rescueLoot(PRISON, D.t != null && ctx.owner ? D.t - sh.rel : (sh.el || 0)))}`);
  }
  if (sh.al) parts.push(`<b style="color:#ff6b5c">ALARM</b>`);
  if (!paidRun(ctx)) parts.push("<span style=\"color:#aaa\">pays with a crew of 2-4 signed in</span>");
  const tl = ctx.left;
  return `PRISON BREAK${Number.isFinite(tl) ? ` · ${actFmt(Math.max(0, tl))} left` : ""}<br>${parts.join(" · ")}`;
}

let registered = false;
export const RESCUE_DEFS = [];
export function register() {
  if (registered) return;
  registered = true;
  if (!NEWMAP) return;   // the old map (?map=old) has no precinct here
  definePlace({ id: PRISON.id, name: "PRECINCT BACK DOOR", r: RESCUE.startR, col: PB.col,
    at: () => { const P = prisonPlace(); return P ? [P.start.x, P.start.z] : siteXZ(PRISON.site) || [0, 0]; },
    h: () => { const P = prisonPlace(); return P ? P.R.h : 0; } });
  RESCUE_DEFS.push(registerActivity({
    id: PRISON.id, name: "PRISON BREAK", col: PB.col, min: 1, max: 4, solo: true, needs: "foot",
    blurb: "Break Walt's client out of the precinct's holding cells.",
    noPolice: false, noCheats: true, noWeapons: false, noPvp: true, restore: false,
    duration: PRISON.maxTime - 60, scoreLabel: "OUT", lowWins: false, trackDepartures: true,
    rules: () => [
      "In through the precinct's back door (E). The officers shoot once the alarm goes (one of them hurt, or the lock cut).",
      `The cell: take the keys from the front desk (E, ${PRISON.keySec} s, quiet), or cut the lock (E, ${PRISON.cutSec} s, loud).`,
      "The client follows whoever opened the cell. Out the door with them: the break is found out (3 stars).",
      "Drive up to them and they get in. To the safehouse on your GPS with no stars. The quicker, the more it pays.",
      "Pays with a crew of 2-4 signed in.",
    ],
    canStart: () => (prisonPlace() ? "" : "NOT ON THIS MAP"),
    objectives: (ctx) => pbSteps(ctx),   // 40.6
    setup(ctx) {
      const D = ctx.data, P = prisonPlace();
      D.P = P; D.in = 0; D.task = null; D.held = 0; D.stamped = 0; D.t = 0; D.fp = [];
      buildRoom(P.R); activateRoom(P.R, true); cellOpen(P.R, false);
      if (ctx.owner) { const c = roomW(P.R, PB.cell[0], PB.cell[1]); D.S = { st: "door", entered: 0, keys: 0, open: 0, al: 0, out: 0, rel: null, fl: [follower(c.x, c.z, 1)], won: 0, lost: 0, loot: 0, why: "" }; }
      flash("PRISON BREAK", PB.col, 2);
    },
    onGo(ctx) {
      const D = ctx.data;
      if (!ctx.owner || !D.S) return;
      const R = D.P.R, n = Math.min(PRISON.officersMax, PRISON.officers + Math.max(0, ctx.members.length - 1));
      pbGuards(ctx, PB.posts.map(([x, z]) => ({ ...roomW(R, x, z), y: R.origin.y, h: 0 })), n);
    },
    // crew-mg: the leader's game left the run: this game hosts the break from the old host's last state (the cell, the
    // keys, the alarm, the client and who they follow); the officers stay at their posts (the living ones)
    adoptHost(ctx, last) {
      const D = ctx.data, S = hostCopy(last, ["e", "el"]);
      if (!S || !D.P) return;
      D.t = ctx.t;
      S.rel = last.rel != null ? D.t - (Number(last.el) || 0) : null;
      S.why = S.why || "";
      D.S = S;
      endGuards(D);
      const R = D.P.R, rows = Array.isArray(last.e) ? last.e.filter((r) => Array.isArray(r) && !(r[6] & 1)) : [];
      if (rows.length) pbGuards(ctx, rows.map((r) => ({ x: r[1], z: r[2], y: Number.isFinite(r[7]) ? r[7] : R.origin.y, h: r[3] || 0 })), rows.length);
    },
    yieldHost(ctx) { endGuards(ctx.data); },   // crew-mg2: a returning old host gives the officers back
    step: (dt, ctx) => pbStep(dt, ctx),
    onUse(ctx) {
      const D = ctx.data;
      if (D.task) return true;
      const u = pbUse(ctx);
      if (!u) return false;
      if (!u.sec) { pbDone(ctx, u); return true; }
      D.task = { ...u, t: 0 };
      if (u.kind === "open" && u.i === 2) sendAct(ctx, pbApply, "noise");   // the cutter is loud from its first second
      return true;
    },
    hostNet(ctx) {
      const D = ctx.data, S = D.S;
      if (!S) return null;
      return { st: S.st, entered: S.entered, keys: S.keys, open: S.open, al: S.al, out: S.out, rel: S.rel, el: S.rel != null ? Math.round(D.t - S.rel) : 0, fl: S.fl,
        won: S.won, lost: S.lost, loot: S.loot, e: enemyNet(D) };
    },
    onDirect(m, ctx, from) {
      if (m.rs) { if (ctx.owner) pbApply(ctx, m, from); return; }
      if (m.k === "mg") mgHurt(m);
    },
    result: (ctx) => ctx.done === 1 && !!(sharedOf(ctx) && sharedOf(ctx).won),
    // 37.5 bridge: the top-up the run measured (the leader's game); the server caps and checks it
    missionLoot: (ctx) => { const S = ctx.data.S; return S && S.won ? S.loot : 0; },
    winText: "BROKEN OUT",
    resultSummary: (ctx) => { const sh = sharedOf(ctx); return sh && sh.won ? `top-up ${usd(sh.loot)}` : ""; },
    onEnd(ctx) { pbTidy(ctx); },
    cleanup(ctx) { pbTidy(ctx); },
  }));
  onActivityTick((dt, now, myDef, myPhase) => {
    const c = actCur();
    if (!c || !RESCUE_DEFS.includes(myDef) || !c.ctx) return;
    if (c.ctx.owner && myPhase === "run") pbHost(c.ctx, dt);
  });
  friendEnemies(RESCUE_DEFS);
}
function pbGuards(ctx, posts, n) {
  const D = ctx.data, R = D.P.R;
  return postSquad(ctx, { posts, n, name: "officer", look: LOOKS.police,
    zone: (t) => insideRoom(R, t.x, t.y || 0, t.z), armed: () => !!(D.S && D.S.al), onAlarm: (why) => { if (why === "hurt" && D.S) pbAlarm(D.S); } });
}
function pbTidy(ctx) {
  const D = ctx.data, P = D.P;
  if (P && D.in) leaveRoom(ctx, P.R, true);
  endGuards(D);
  dropFollowers(D);
  D.task = null;
  beacon(null);
  if (P) activateRoom(P.R, false);
}
export const rescuePlace = (id) => place(id);
// for the checks
export const __test = { pbApply, pbUse, prisonPlace, stepFollowers, crewOf, openNear };
