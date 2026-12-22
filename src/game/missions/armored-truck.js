// Online plan 38.1 (co-op R64): the armored truck job (PLAN.md "Missions": armored trucks, $10,000-$30,000, a crew of
// 2-4). Two trucks (data/robberies-2.js TRUCKS), each one real job (the gang boss's Midtown run, the broker's Harbour
// run), each run as an activity of the same id at the contact's meeting spot, so the 37.5 minigame bridge
// (missions/engine.js) reserves the job, invites the crew by account name and pays once through the server when the
// run is won (loot = the bags the crew got away with). Guests (and a signed-in player alone: the job needs a crew of 2
// on the server) play it for fun: no pay.
//
// The run:
//  1. The truck drives one of its road loops (picked per run from the seed), in its lane, with the real car physics
//     (v.motorInput, 35a-step-drive.js, as 35.4's called car). The GPS follows it. Two or three guards ride in it.
//  2. Stop it: shoot it up (bullets count extra: tyres, engine), ram it, or box it in (it can't move for 3 s with one of
//     you close by). Stopped, it radios in (2 stars for whoever is near) and the guards get out shooting. Missed: after
//     six minutes on its rounds it makes its drop and the job is off.
//  3. Blow the back doors: any explosion at the stopped truck (a grenade, a sticky bomb, a rocket), or plant the charge
//     at the back (hold E, 2 s) and get clear: it goes off 5 s later. 3 stars for whoever is near.
//  4. Grab the bags at the back (E, 0.6 s each; 8 kg a bag, 24 kg a player; carrying slows you), then get 150 m clear
//     of where it stopped and lose the cops. Won once every player carrying is clear with no stars; the loot is the
//     bags they carry. Bags left in the truck are lost; a carrier who goes down loses theirs.
//  Lost: time up, the leader down (wasted / busted: the job is the leader's), the truck's drop. Leaving fails it.
//
// The truck never burns (the cash is inside: its health stops at TRUCK.floor) and never chain-explodes; nobody can
// get in it (v.noEnter, 05-player.js nearestVehicle). Online: the leader's game drives the truck and owns the job
// (hostNet: the truck's place and state, the bags, the guards); friends see a copy of the truck (motorHold: placed
// from the host's state), their hits on it and their actions (plant, grab) go to the host as "mg" direct messages
// (at: 1). Each player reports their stars as their extra.
import * as THREE from "three";
import { net, online } from "../00-scene.js";
import { buildFromTraffic, car, disposeVehicle, vehicles } from "../04-vehicles.js";
import { inSight } from "../call-car.js";
import { player, session } from "../05-player.js";
import { TTYPES, traffic } from "../07-traffic.js";
import { peds } from "../08-peds.js";
import { boomLight, boomT, explodeAt } from "../10-damage-explosions.js";
import { addStars, law } from "../11-wanted.js";
import { flash } from "../14-law-loop.js";
import { netDirect } from "../23-online.js";
import { actCur, actFmt, onActivityNetTick, onActivityTick, registerActivity } from "../activity.js";
import { definePlace, place } from "../activity-places.js";
import { NEWMAP } from "../map-mode.js";
import { openDry } from "../mg-bounty.js";
import { clearHostEnemies, endSquad, hostRigCount, mgHurt, newSquad, playerTargets, showHostEnemies, spawnEnemy, squadNet, stepHostEnemies, tickSquad } from "../mg-npc.js";
import { nearestRoad, routeBetween } from "../road-net.js";
import { roadY } from "../road-surface.js";
import { CARRY_KG, TRUCK, TRUCKS } from "./data/robberies-2.js";
import { jobMarks, jobStep, xz } from "./job-steps.js";
import { minigameJobs } from "./engine.js";
import { DROP, adoptSquad, crewDown, dropKey, dropLoot, dropMarks, dropNear, hideDrops, hostCopy, showDrops, sweepCarried, yieldSquads } from "./crew-run.js";   // crew-mg: a crew job fails only when the whole crew is down; crew-mg2: the hand-over, dropped bags

export const TK = { startR: 2.6, col: "#4fb3a8", dropSec: 360, look: 6, guardsMax: 5, paint: 0x2f3a40 };
const PER = Math.floor(CARRY_KG / TRUCK.kg);   // bags a player can carry (3)

// ---------------------------------------------------------------- the loops on the built map (worked out once)
const loopCache = new Map();
// a loop's road path, kept to the right lane: { path: [[x, z]...] closed (the last point leads back to the first), cum, len }
export function loopPath(def, li) {
  const key = def.id + ":" + li;
  if (loopCache.has(key)) return loopCache.get(key);
  const L = def.loops[li], P = [];
  let hx = null, hz = null;
  for (let i = 0; i < L.length; i++) {
    const a = L[i], b = L[(i + 1) % L.length];
    const r = routeBetween(a[0], a[1], b[0], b[1], hx, hz, false);
    if (!r || r.pts.length < 2) { loopCache.set(key, null); return null; }
    for (const p of r.pts.slice(1, -1)) { const l = P[P.length - 1]; if (!l || Math.hypot(l[0] - p[0], l[1] - p[1]) > 0.5) P.push([p[0], p[1]]); }
    const n = P.length;
    if (n >= 2) { const dx = P[n - 1][0] - P[n - 2][0], dz = P[n - 1][1] - P[n - 2][1], dl = Math.hypot(dx, dz) || 1; hx = dx / dl; hz = dz / dl; }
  }
  if (P.length > 2 && Math.hypot(P[0][0] - P[P.length - 1][0], P[0][1] - P[P.length - 1][1]) < 0.5) P.pop();
  const n = P.length;
  if (n < 4) { loopCache.set(key, null); return null; }
  const out = [];
  for (let i = 0; i < n; i++) {   // to the right of the road's middle (as call-car.js planPath)
    const a = P[(i - 1 + n) % n], b = P[(i + 1) % n];
    let dx = b[0] - a[0], dz = b[1] - a[1];
    const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
    out.push([P[i][0] - dz * TRUCK.lane, P[i][1] + dx * TRUCK.lane]);
  }
  out.push(out[0].slice());   // closed
  const cum = [0];
  for (let i = 1; i < out.length; i++) cum.push(cum[i - 1] + Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]));
  const lp = { path: out, cum, len: cum[cum.length - 1] };
  loopCache.set(key, lp);
  return lp;
}
// a point at distance s along a loop (wraps): { x, z, h, k }
function along(lp, s) {
  s = ((s % lp.len) + lp.len) % lp.len;
  let k = 0;
  while (k < lp.path.length - 2 && lp.cum[k + 1] < s) k++;
  const a = lp.path[k], b = lp.path[k + 1], f = (s - lp.cum[k]) / ((lp.cum[k + 1] - lp.cum[k]) || 1);
  return { x: a[0] + (b[0] - a[0]) * f, z: a[1] + (b[1] - a[1]) * f, h: Math.atan2(b[0] - a[0], b[1] - a[1]), k };
}
// how far along the loop the point nearest (x, z) is
function nearestS(lp, x, z) {
  let bs = 0, bd = Infinity;
  for (let i = 0; i < lp.path.length - 1; i++) {
    const a = lp.path[i], b = lp.path[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1;
    const f = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2));
    const d = Math.hypot(x - a[0] - dx * f, z - a[1] - dz * f);
    if (d < bd) { bd = d; bs = lp.cum[i] + (lp.cum[i + 1] - lp.cum[i]) * f; }
  }
  return bs;
}
// the contact's meeting spot: open ground near `meet`, off the road
const meetCache = new Map();
export function meetSpot(def) {
  if (meetCache.has(def.id)) return meetCache.get(def.id);
  let at = null;
  for (let r = 0; r < 30 && !at; r += 1.5)
    for (let a = 0; a < 6.28 && !at; a += 0.5) {
      const x = def.meet[0] + Math.cos(a) * r, z = def.meet[1] + Math.sin(a) * r;
      const q = nearestRoad(x, z, 40);
      if (openDry(x, z, TK.startR + 0.6) && (!q || q.d > 6)) at = { x, z };
    }
  at = at || { x: def.meet[0], z: def.meet[1] };
  meetCache.set(def.id, at);
  return at;
}

// ---------------------------------------------------------------- the truck (a box truck in dark steel)
let steelMat = null, doorMat = null;
function dress(v) {
  if (!steelMat) {
    steelMat = new THREE.MeshStandardMaterial({ color: 0x3d474d, metalness: 0.75, roughness: 0.35 });
    doorMat = new THREE.MeshStandardMaterial({ color: 0x4a555c, metalness: 0.7, roughness: 0.4 });
  }
  const T = TTYPES.find((t) => t.name === "truck"), u = T.up;
  const shell = new THREE.Mesh(new THREE.BoxGeometry(u[0] + 0.06, u[1] + 0.04, u[2] + 0.04), steelMat);
  shell.position.set(0, u[3], u[4]);
  const doors = new THREE.Group();
  for (const sx of [-1, 1]) {
    const d = new THREE.Mesh(new THREE.BoxGeometry(u[0] / 2 - 0.02, u[1] - 0.1, 0.06), doorMat);
    d.position.set((sx * u[0]) / 4, 0, 0);
    doors.add(d);
  }
  doors.position.set(0, u[3], u[4] - u[2] / 2 - 0.05);
  shell.userData.keep = true; doors.userData.keep = true;
  v.group.add(shell); v.group.add(doors);
  v.armorBits = { shell, doors };
}
// a truck in my game: the host's drives (motorInput); a friend's copy is placed from the host's state (motorHold)
function makeTruck(x, z, h, copy) {
  const T = TTYPES.find((t) => t.name === "truck");
  const v = buildFromTraffic(T, TK.paint);
  v.kind = "armored"; v.origin = "mission"; v.noEnter = true; v.chain = true;   // (chain: never set off by a nearby blast)
  v.armor = TRUCK.armor;
  v.pos.set(x, roadY(x, z), z); v.vel.set(0, 0, 0); v.heading = h;
  if (v.group) { v.group.position.copy(v.pos); v.group.rotation.y = h; }
  if (copy) v.motorHold = true;
  try { dress(v); } catch { /* headless: no meshes needed */ }
  return v;
}
function dropTruck(D) {
  const v = D.v;
  D.v = null;
  if (!v) return;
  if (v.motorInput === D.inp) v.motorInput = null;
  if (vehicles.indexOf(v) >= 0) { try { disposeVehicle(v); } catch { /* gone */ } }
}
// the back doors, in the world
export function backOf(v) {
  const s = Math.sin(v.heading), c = Math.cos(v.heading), r = v.halfL + 0.9;
  return { x: v.pos.x - s * r, z: v.pos.z - c * r };
}

// ---------------------------------------------------------------- driving (the host's game, every frame)
function gapAhead(v, fx, fz, reach, shift = 0, noPeds = false) {
  let gap = Infinity, kind = "";   // (kind: what the loop below is looking at)
  const hw = v.halfW || 1.1;
  const look = (x, z, half) => {
    const dx = x - v.pos.x, dz = z - v.pos.z;
    if (Math.abs(dx) > reach + 6 || Math.abs(dz) > reach + 6) return;
    const ahead = dx * fx + dz * fz;
    if (ahead <= 0 || ahead > reach) return;
    if (Math.abs(-(dx * fz - dz * fx) - shift) > hw + half + 0.35) return;
    const g = ahead - (v.halfL || 2.8) - half;
    if (g < gap) gap = g;
  };
  kind = "traffic"; for (const t of traffic || []) if (t.mode !== "off") look(t.pos.x, t.pos.z, 1.1);
  kind = "ped"; if (!noPeds) for (const p of peds) if (p.seat === 0 || p.seat == null) look(p.pos.x, p.pos.z, 0.35);
  kind = "you"; if (session.mode === "foot") look(player.pos.x, player.pos.z, 0.4);
  return gap;
}
// a player's car (mine, or a friend's) in its way: it pushes on into it (it can be boxed in), it doesn't wait
function playerCarAhead(v, fx, fz) {
  const near = (x, z) => { const dx = x - v.pos.x, dz = z - v.pos.z, a = dx * fx + dz * fz; return a > 0 && a < v.halfL + 6 && Math.abs(dx * fz - dz * fx) < 2.6; };
  if (session.mode === "drive" && car && car !== v && near(car.pos.x, car.pos.z)) return true;
  if (online() && net.peers) for (const p of net.peers.values()) if (p && p.st && p.st.m === "d" && p.veh && near(p.veh.pos.x, p.veh.pos.z)) return true;
  return false;
}
// jump the truck on along its loop while nobody can see it or where it lands (a jam that never clears)
function skipAhead(D, m) {
  const v = D.v, p = along(D.lp, D.s + m);
  if (inSight(v.pos.x, v.pos.z) || inSight(p.x, p.z) || nearestPlayer(D, p.x, p.z) < 60) return false;
  v.pos.set(p.x, roadY(p.x, p.z), p.z); v.vel.set(0, 0, 0); v.heading = p.h;
  if (v.group) { v.group.position.copy(v.pos); v.group.rotation.y = p.h; }
  D.s += m; D.S.run += m;
  return true;
}
function drive(D, dt) {
  const v = D.v, S = D.S, lp = D.lp, inp = D.inp;
  if (!v || !lp) return;
  if (S.stop) { inp.f = false; inp.b = false; inp.hb = true; inp.steer = 0; return; }
  // where it is along the loop (searching a little around the last place)
  const s0 = D.s;
  let best = s0, bd = Infinity;
  for (let ds = -6; ds <= 30; ds += 1.5) {
    const p = along(lp, s0 + ds), d = Math.hypot(p.x - v.pos.x, p.z - v.pos.z);
    if (d < bd) { bd = d; best = s0 + ds; }
  }
  if (bd > 12) best = nearestS(lp, v.pos.x, v.pos.z) + Math.floor(s0 / lp.len) * lp.len;   // knocked off its line: find it again
  if (best > D.s) S.run += best - D.s;
  D.s = best;
  const vF = v.vel.x * Math.sin(v.heading) + v.vel.z * Math.cos(v.heading);
  // held up by traffic or people: after a while it pulls out and passes (and, out of everyone's sight, skips on)
  D.passT = Math.max(0, (D.passT || 0) - dt);
  const shift = D.passT > 0 ? -2.8 : 0;
  const tg = along(lp, D.s + TK.look + Math.abs(vF) * 0.5);
  if (shift) { const t2 = along(lp, D.s + TK.look + 2); tg.x += -Math.cos(t2.h) * shift; tg.z += Math.sin(t2.h) * shift; }
  let e = Math.atan2(tg.x - v.pos.x, tg.z - v.pos.z) - v.heading;
  while (e > Math.PI) e -= Math.PI * 2;
  while (e < -Math.PI) e += Math.PI * 2;
  // slow for the bends in the next 20 m
  const a = along(lp, D.s), b = along(lp, D.s + 20);
  let bend = Math.abs(b.h - a.h);
  if (bend > Math.PI) bend = Math.PI * 2 - bend;
  let tgt = TRUCK.cruise * (1 - Math.min(0.6, bend / 1.6)) * (1 - Math.min(0.75, Math.abs(e) / 1.4));
  const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
  const gap = gapAhead(v, fx, fz, 6 + Math.abs(vF) * 1.3, shift, D.holdT > 3);
  D.holdT = gap < Infinity && Math.abs(vF) < 1 ? (D.holdT || 0) + dt : Math.max(0, (D.holdT || 0) - dt);
  if (D.holdT > 5 && D.passT <= 0) D.passT = 4;
  if (D.holdT > 8 && skipAhead(D, 25)) D.holdT = 0;
  if (D.holdT > 10) D.shoveT = 3;   // a jam that never clears in plain sight: it shoves its way through (it's armoured)
  D.shoveT = Math.max(0, (D.shoveT || 0) - dt);
  if (gap < Infinity && D.shoveT <= 0) tgt = Math.min(tgt, Math.max(0, (gap - 2.5) * 0.9));
  if (D.shoveT > 0) { tgt = Math.max(tgt, 4); D.holdT = 0; }
  const pushing = playerCarAhead(v, fx, fz);
  if (D.revT > 0) { D.revT -= dt; inp.f = false; inp.b = true; inp.hb = false; inp.steer = D.revSteer; return; }
  inp.steer = Math.max(-1, Math.min(1, e * 2.2));
  inp.f = vF < tgt; inp.b = vF > tgt + 1.5; inp.hb = tgt < 0.3 && Math.abs(vF) < 1;
  // boxed in: it wants to go and can't, with a player close by (or a player's car right in front)
  const wants = tgt > 2.5 || pushing;
  const near = nearestPlayer(D, v.pos.x, v.pos.z) < TRUCK.blockR;
  if (wants && Math.abs(vF) < 1 && (near || pushing)) D.blockT += dt;
  else D.blockT = Math.max(0, D.blockT - dt * 2);
  if (D.blockT > TRUCK.blockSec) { stopTruck(D, "BOXED IN"); return; }
  // stuck on something with nobody about (a kerb, a wall, a parked car): back up and try again
  if (inp.f && Math.abs(vF) < 0.6 && gap === Infinity && !near && !pushing) D.stuckT += dt; else D.stuckT = Math.max(0, D.stuckT - dt * 2);
  if (D.stuckT > 2.5) { D.stuckT = 0; D.revT = 1.2; D.revSteer = -(Math.sign(e) || 1); }
}
// the nearest player to (x, z): me and my friends in the run
function nearestPlayer(D, x, z) {
  const me = session.mode === "drive" ? car.pos : player.pos;
  let d = Math.hypot(me.x - x, me.z - z);
  for (const t of D.ctx ? playerTargets(D.ctx, true) : []) if (!t.me && t.alive && Number.isFinite(t.x)) d = Math.min(d, Math.hypot(t.x - x, t.z - z));
  return d;
}

// ---------------------------------------------------------------- the job (the host's game)
const ownerId = () => { const c = actCur(); return c ? c.owner : null; };
function shared(ctx) {
  if (ctx.owner) return ctx.data.S || null;
  const h = ctx.host();
  return h && h.d && h.age < 6 ? h.d : null;
}
function act(ctx, a, extra = {}) {
  if (ctx.owner) return apply(ctx, { a, ...extra }, ctx.me);
  const to = ownerId();
  if (to && online()) netDirect(to, { k: "mg", at: 1, a, ...extra });
  return true;
}
function stopTruck(D, why) {
  const S = D.S, v = D.v;
  if (!S || S.stop || !v) return;
  S.stop = 1; S.why = why; S.sx = v.pos.x; S.sz = v.pos.z; S.al = 1;
  D.inp.f = false; D.inp.b = false; D.inp.hb = true; D.inp.steer = 0;
  flash(`THE TRUCK IS STOPPED (${why}) · THE GUARDS ARE OUT`, "#ffd34d", 2.4);
  spawnGuards(D);
}
function spawnGuards(D) {
  const v = D.v, ctx = D.ctx;
  if (!v || D.sq || !ctx) return;
  D.sq = newSquad({ targets: () => playerTargets(ctx, !ctx.done) });
  D.sq.frozen = false;
  const n = Math.min(TK.guardsMax, D.def.guards + Math.max(0, ctx.members.length - 1));
  const s = Math.sin(v.heading), c = Math.cos(v.heading);
  for (let i = 0; i < n; i++) {
    const side = i % 2 ? -1 : 1, back = -1 + (i >> 1) * 1.4;
    const x = v.pos.x + c * side * (v.halfW + 1) + s * back, z = v.pos.z - s * side * (v.halfW + 1) + c * back;
    spawnEnemy(D.sq, "gunman", x, z, { name: "truck guard", h: v.heading + side * 1.4, look: { skin: [0xf1c8a4, 0xc68642, 0x8d5524], top: [0x2d3a52], bot: [0x22252c], hair: [0x1a1a1f] } });
  }
}
function blowDoors(D, how) {
  const S = D.S;
  if (!S || S.doors) return;
  S.doors = 1; S.blown = 1; S.charge = 0;
  flash(`${how} · THE BACK IS OPEN · GRAB THE BAGS`, "#9fe870", 2.4);
  if (D.v && D.v.armorBits) D.v.armorBits.doors.visible = false;
}
// an explosion went off right by the truck this moment (the blast light, 10-damage-explosions.js boomFx)
function freshBoom(v) {
  return !!(boomLight && boomT > 0.45 && Math.hypot(boomLight.position.x - v.pos.x, boomLight.position.z - v.pos.z) < TRUCK.blastR);
}
// a hit on the truck (mine, or sent by a friend from their copy): d = the health it lost; blast: an explosion did it
function hitTruck(D, d, blast) {
  const S = D.S;
  if (!S || !(d > 0)) return;
  blast = blast && d >= TRUCK.blastMin;
  const was = S.stop;
  S.eng = Math.min(100, S.eng + (blast ? d : d * TRUCK.shotMul));
  if (!S.stop && S.eng >= TRUCK.stopAt) stopTruck(D, blast ? "BLOWN UP" : "SHOT UP");
  if (was && blast && !S.doors) blowDoors(D, "THE BLAST TORE THE DOORS");
}
// host: an action from me or a friend
export function apply(ctx, m, who) {
  const D = ctx.data, S = D.S;
  if (!S || S.won || S.lost) return false;
  switch (m.a) {
    case "hit": hitTruck(D, Math.min(120, Number(m.d) || 0), !!m.b); return true;
    case "plant":   // the charge at the back doors
      if (!S.stop || S.doors || S.charge) return false;
      S.charge = TRUCK.fuse; flash("CHARGE PLANTED · GET BACK", "#ffb347", 2); return true;
    case "grab": {
      if (!S.doors || S.left <= 0) return false;
      const n = S.cy[who] || 0;
      if (n >= PER) return false;
      S.left--; S.cy[who] = n + 1;
      return true;
    }
    case "pick": {   // crew-mg2: bags a crew member who's gone dropped (as many as I can carry)
      const d = Array.isArray(S.dr) ? S.dr[m.i | 0] : null, n = S.cy[who] || 0;
      if (!d || n >= PER) return false;
      const k = Math.min(PER - n, d.n | 0);
      S.cy[who] = n + k; d.n -= k;
      if (d.n <= 0) S.dr.splice(m.i | 0, 1);
      return true;
    }
  }
  return false;
}
function hostTick(ctx, dt) {
  const D = ctx.data, S = D.S, v = D.v;
  if (!S || S.won || S.lost) return;
  D.t += dt;
  if (crewDown(ctx)) { S.lost = 1; S.st = "lost"; S.why = "down"; return; }   // crew-mg: the whole crew is down (not the leader alone)
  if (!v || vehicles.indexOf(v) < 0) { S.lost = 1; S.st = "lost"; S.why = "gone"; return; }
  // its damage: what it lost since last frame (the armour already took its half), then held above the floor
  const lost = D.hp - v.health;
  if (lost > 0.01) hitTruck(D, lost, freshBoom(v));
  v.health = Math.max(TRUCK.floor, 100 - S.eng); v.burnT = 0; v.wreck = false;
  D.hp = v.health;
  if (!S.stop) {
    drive(D, dt);
    S.ht += dt;
    if (S.ht > TK.dropSec) { S.lost = 1; S.st = "lost"; S.why = "drop"; flash("THE TRUCK MADE ITS DROP", "#ff6b5c", 2.4); return; }
  }
  if (D.sq) tickSquad(D.sq, dt);
  if (S.charge > 0) {
    S.charge = Math.max(0, S.charge - dt);
    if (S.charge === 0 && !S.doors) {
      const b = backOf(v);
      try { explodeAt(b.x, b.z, 0.8, null, true, 1); } catch { /* no effects headless */ }
      D.hp = v.health = Math.max(TRUCK.floor, 100 - S.eng);
      blowDoors(D, "THE CHARGE BLEW THE DOORS");
    }
  }
  // the crew: who carries what, who's down (their bags are lost), who's clear with no stars
  // (crew-mg2: a carrier gone or out for good drops their bags where they were: any of the crew can pick them up)
  sweepCarried(ctx, (id) => (S.cy[id] | 0) > 0, (id, at, name) => {
    const n = S.cy[id] | 0;
    S.cy[id] = 0;
    if (dropLoot(S, at, { n })) flash(`${name} IS DOWN · ${n} BAG${n > 1 ? "S" : ""} DROPPED · PICK THEM UP`, "#ffd34d", 2.2);
    else { S.left += n; flash(`${name} IS GONE · THEIR BAGS ARE BACK IN THE TRUCK`, "#ffd34d", 2); }
  });
  const carried = Object.values(S.cy).reduce((s, n) => s + n, 0), dropped = Array.isArray(S.dr) && S.dr.length > 0;
  if (!S.stop) S.st = "hunt";
  else if (!S.doors) S.st = "doors";
  else if (S.left > 0 && !carried) S.st = "grab";
  else {
    let clear = true;
    const meD = Math.hypot((session.mode === "drive" ? car.pos.x : player.pos.x) - S.sx, (session.mode === "drive" ? car.pos.z : player.pos.z) - S.sz);
    if (S.cy[ctx.me] && (meD < TRUCK.clearR || (law.stars | 0) > 0)) clear = false;
    for (const q of ctx.peers()) {
      if (q.gone || q.done === 2 || !S.cy[q.id]) continue;
      const p = q.p, x = Array.isArray(q.extra) ? q.extra : null;
      const px = p && p.st && p.st.m === "d" && p.veh ? p.veh.pos.x : p ? p.x : S.sx, pz = p && p.st && p.st.m === "d" && p.veh ? p.veh.pos.z : p ? p.z : S.sz;
      if (Math.hypot(px - S.sx, pz - S.sz) < TRUCK.clearR || (x && (x[0] | 0) > 0)) clear = false;
    }
    S.st = carried ? "escape" : "grab";
    if (carried && clear && !dropped) {
      S.won = 1; S.st = "won"; S.loot = carried * D.def.bag; S.bags = carried;
      flash(`CLEAN GETAWAY · ${carried} BAG${carried > 1 ? "S" : ""} · $${S.loot.toLocaleString("en-US")}`, "#9fe870", 2.6);
    } else if (!carried && S.left <= 0 && !dropped) { S.lost = 1; S.st = "lost"; S.why = "bags"; }
  }
}

// ---------------------------------------------------------------- a friend's copy of the truck
function friendTruck(ctx, sh, dt) {
  const D = ctx.data;
  if (!sh || !Number.isFinite(sh.x)) return;
  if (!D.v || vehicles.indexOf(D.v) < 0) { D.v = makeTruck(sh.x, sh.z, sh.h, true); D.hp = D.v.health = sh.hp || 100; }
  const v = D.v;
  // my hits on my copy go to the host (it lost health here: send what it lost, then put the host's back)
  const lost = D.hp - v.health;
  if (lost > 0.01) act(ctx, "hit", { d: Math.round(lost * 10) / 10, b: freshBoom(v) ? 1 : 0 });
  const k = 1 - Math.exp(-10 * dt);
  v.pos.x += (sh.x - v.pos.x) * k; v.pos.z += (sh.z - v.pos.z) * k; v.pos.y = roadY(v.pos.x, v.pos.z);
  let dh = sh.h - v.heading;
  while (dh > Math.PI) dh -= Math.PI * 2;
  while (dh < -Math.PI) dh += Math.PI * 2;
  v.heading += dh * k;
  v.vel.set(Math.sin(sh.h) * (sh.sp || 0), 0, Math.cos(sh.h) * (sh.sp || 0));
  if (v.group) { v.group.position.copy(v.pos); v.group.rotation.y = v.heading; }
  D.hp = v.health = Math.max(TRUCK.floor, sh.hp || 100); v.burnT = 0;
  if (v.armorBits) v.armorBits.doors.visible = !sh.doors;
}

// ---------------------------------------------------------------- E
const myPos = () => (session.mode === "drive" ? car.pos : player.pos);
function useTarget(ctx, sh) {
  const D = ctx.data, v = D.v;
  if (!sh || sh.won || sh.lost || session.mode !== "foot") return null;
  const di = dropNear(sh.dr, player.pos.x, player.pos.y, player.pos.z);   // crew-mg2: bags a crew member dropped
  if (di >= 0 && ((sh.cy && sh.cy[ctx.me]) || 0) < PER) { const d = sh.dr[di]; return { kind: "pick", i: di, sec: DROP.sec, x: d.x, z: d.z, text: `PICK UP ${d.n} DROPPED BAG${d.n > 1 ? "S" : ""}` }; }
  if (!v) return null;
  const b = backOf(v), d = Math.hypot(player.pos.x - b.x, player.pos.z - b.z);
  if (sh.stop && !sh.doors && !sh.charge && d < TRUCK.backR) return { kind: "plant", sec: TRUCK.chargeSec, x: b.x, z: b.z, text: "PLANT THE CHARGE ON THE DOORS" };
  if (sh.doors && sh.left > 0 && d < TRUCK.grabR + 0.6) {
    const mine = (sh.cy && sh.cy[ctx.me]) || 0;
    if (mine >= PER) return null;
    return { kind: "grab", sec: TRUCK.grabSec, x: b.x, z: b.z, text: `GRAB A BAG ($${D.def.bag.toLocaleString("en-US")}, ${TRUCK.kg} kg)` };
  }
  return null;
}
function onUse(ctx) {
  const D = ctx.data;
  if (D.task) return true;
  const u = useTarget(ctx, shared(ctx));
  if (!u) return false;
  D.task = { ...u, t: 0 };
  return true;
}

// is this run a paid job (the 37.5 bridge has it as the leader's or a crew member's)
function paidRun(ctx) {
  const r = minigameJobs.run();
  return !!(r && r.sid === ctx.sid && (r.role === "leader" || r.role === "member"));
}

// ---------------------------------------------------------------- per frame, everyone
const bar = (v, col) => `<span style="display:inline-block;vertical-align:middle;width:64px;height:8px;background:#222;border:1px solid #555"><span style="display:block;height:100%;width:${Math.round(Math.max(0, Math.min(1, v)) * 100)}%;background:${col}"></span></span>`;
const money = (v) => "$" + Math.round(v).toLocaleString("en-US");
function step(dt, ctx) {
  const D = ctx.data, sh = shared(ctx);
  if (!sh) { if (!ctx.owner && ctx.t > 6) ctx.lose("HOST LEFT"); ctx.hud("waiting for the leader"); return; }
  if (sh.lost) { flash(sh.why === "drop" ? "THE TRUCK MADE ITS DROP · THE JOB'S OFF" : "THE JOB'S OFF", "#ff6b5c", 2.2); ctx.lose(sh.why === "drop" ? "MISSED IT" : "JOB OFF"); return; }
  if (sh.won) { ctx.setScore(sh.loot); ctx.finish(sh.loot); return; }
  if (!ctx.owner) friendTruck(ctx, sh, dt);
  const v = D.v, mp = myPos();
  // the alarms: stopped, it radios in (stars for whoever is near); the doors blown bring more
  if (sh.al && !D.alMe && v && Math.hypot(mp.x - v.pos.x, mp.z - v.pos.z) < TRUCK.starR) { D.alMe = 1; if ((law.stars | 0) < TRUCK.stars) addStars(TRUCK.stars - (law.stars | 0)); }
  if (sh.blown && !D.blMe && v && Math.hypot(mp.x - v.pos.x, mp.z - v.pos.z) < TRUCK.starR) { D.blMe = 1; if ((law.stars | 0) < TRUCK.blownStars) addStars(TRUCK.blownStars - (law.stars | 0)); }
  // carrying slows you (as the 37.3 houses)
  const mine = (sh.cy && sh.cy[ctx.me]) || 0, kg = mine * TRUCK.kg;
  if (kg > 0 && session.mode === "foot") {
    const f = 1 - 0.45 * (kg / CARRY_KG), a = 1 - Math.exp(-10 * dt), k = Math.max(0, (1 - a / f) / (1 - a));
    player.vel.x *= k; player.vel.z *= k;
  }
  if (D.task) {
    const T = D.task;
    if (Math.hypot(player.pos.x - T.x, player.pos.z - T.z) > TRUCK.backR + 0.8 || session.mode !== "foot" || !useTarget(ctx, sh)) { D.task = null; flash("STOPPED", "#ffd38a", 1); }
    else { T.t += dt; if (T.t >= T.sec) { D.task = null; act(ctx, T.kind, T.kind === "pick" ? { i: T.i } : {}); } }
  }
  tkTrack(ctx, sh, mine, mp);   // 40.6: the tracker follows the truck (its first steps' targets move with it)
  showBags(ctx, sh);
  showDrops(D, sh.dr);   // crew-mg2
  ctx.setExtra([law.stars | 0]);
  ctx.setScore((sh.cy ? Object.values(sh.cy).reduce((s, n) => s + n, 0) : 0) * D.def.bag);
  ctx.hud(hudLine(ctx, sh, mine));
}
function hudLine(ctx, sh, mine) {
  const D = ctx.data, u = D.task ? null : useTarget(ctx, sh), parts = [], v = D.v, mp = myPos();
  if (D.task) parts.push(`<b>${D.task.text}</b> ${bar(D.task.t / D.task.sec, "#ffd34d")}`);
  else if (u) parts.push(`<b>E</b> — ${u.text}`);
  if (sh.st === "hunt") parts.push(`${Number.isFinite(sh.drop) ? `drop in ${actFmt(Math.max(0, sh.drop))} · ` : ""}<b>STOP THE TRUCK</b> ${bar((sh.eng || 0) / TRUCK.stopAt, "#ff6b5c")} shoot it, ram it or box it in${v ? ` · ${Math.round(Math.hypot(mp.x - v.pos.x, mp.z - v.pos.z))} m` : ""}`);
  else if (sh.st === "doors") parts.push(sh.charge ? `<b style="color:#ffb347">CHARGE · ${Math.ceil(sh.charge)} s · GET BACK</b>` : "<b>BLOW THE BACK DOORS</b>: a grenade, a sticky bomb, a rocket, or plant the charge (E)");
  else if (sh.st === "grab") parts.push(`<b>GRAB THE BAGS</b> · ${sh.left} left in the truck`);
  else if (sh.st === "escape") {
    const d = Math.hypot(mp.x - sh.sx, mp.z - sh.sz);
    parts.push(mine ? (d < TRUCK.clearR ? `<b>GET CLEAR</b> · ${Math.round(TRUCK.clearR - d)} m more` : (law.stars | 0) ? `<b style="color:#ff6b5c">LOSE THE COPS</b>` : "clear · waiting for the crew") : "the crew is getting the bags away");
    if (sh.left > 0) parts.push(`${sh.left} bag${sh.left > 1 ? "s" : ""} still in the truck`);
  }
  if (!paidRun(ctx)) parts.push("<span style=\"color:#aaa\">pays with a crew of 2-4 signed in</span>");
  const tl = ctx.left, carried = sh.cy ? Object.values(sh.cy).reduce((s, n) => s + n, 0) : 0;
  return `${D.def.name.toUpperCase()} · bags ${carried} (${money(carried * D.def.bag)})${mine ? ` · you carry ${mine} (${mine * TRUCK.kg}/${CARRY_KG} kg)` : ""}` +
    `${Number.isFinite(tl) ? ` · ${actFmt(Math.max(0, tl))} left` : ""}<br>${parts.join(" · ")}`;
}
// 40.6: the tracker: stop the truck (moving), blow the doors, grab the bags (n/m), get clear, lose the cops
function tkSteps(ctx) {
  const D = ctx ? ctx.data : {}, truck = () => (D.v && vehicles.indexOf(D.v) >= 0 ? [D.v.pos.x, D.v.pos.z] : null), back = () => (D.v && vehicles.indexOf(D.v) >= 0 ? xz(backOf(D.v)) : null);
  return [
    { id: "stop", text: "Stop the armored truck", at: truck, kind: "kill" },
    { id: "doors", text: "Blow the back doors", at: back, kind: "hack" },
    { id: "bags", text: "Grab the cash bags", at: back, kind: "collect" },
    { id: "clear", text: `Get ${TRUCK.clearR} m clear of the truck`, kind: "escape" },
    { id: "cops", text: "Lose the cops", kind: "escape" },
  ];
}
function tkTrack(ctx, sh, mine, mp) {
  const D = ctx.data, far = Math.hypot(mp.x - sh.sx, mp.z - sh.sz) >= TRUCK.clearR;
  const k = !sh.stop ? 0 : !sh.doors ? 1 : sh.st === "grab" || (sh.left > 0 && !mine) ? 2 : !far ? 3 : 4;
  jobStep(ctx, k, k === 2 ? D.def.bags - sh.left : null, D.def.bags);
  const live = () => D.v && vehicles.indexOf(D.v) >= 0;
  jobMarks(ctx, `${k}|${sh.left > 0 ? 1 : 0}|${live() ? 1 : 0}|${dropKey(sh.dr)}`, () => (!live() ? [] : (k === 0 ? [{ at: () => (live() ? [D.v.pos.x, D.v.pos.z] : null), kind: "kill", label: "Truck" }]
    : k === 1 ? [{ at: () => (live() ? xz(backOf(D.v)) : null), kind: "target", label: "Doors" }]
      : sh.left > 0 ? [{ at: () => (live() ? xz(backOf(D.v)) : null), kind: "pickup", label: "Bags" }] : []).concat(dropMarks(sh.dr, "Dropped bags"))));
}
// the bags at the back of the open truck (one mesh each, on the road behind it)
let bagGeo = null, bagMat = null;
function showBags(ctx, sh) {
  const D = ctx.data, v = D.v;
  if (!D.bags) {
    try {
      bagGeo = bagGeo || new THREE.BoxGeometry(0.5, 0.35, 0.35);
      bagMat = bagMat || new THREE.MeshStandardMaterial({ color: 0x2b2f26, roughness: 0.9 });
      D.bags = new THREE.Group();
      for (let i = 0; i < D.def.bags; i++) D.bags.add(new THREE.Mesh(bagGeo, bagMat));
      v && v.group && v.group.parent && v.group.parent.add(D.bags);
    } catch { D.bags = { children: [], visible: false, position: { set() {} } }; }
  }
  if (!v || !sh.doors) { D.bags.visible = false; return; }
  const b = backOf(v), s = Math.sin(v.heading), c = Math.cos(v.heading);
  D.bags.visible = true;
  D.bags.children.forEach((m, i) => {
    m.visible = i < sh.left;
    const row = i % 4, col = Math.floor(i / 4);
    m.position.set(b.x + c * (row - 1.5) * 0.55 + s * col * 0.45, roadY(b.x, b.z) + 0.18, b.z - s * (row - 1.5) * 0.55 + c * col * 0.45);
  });
}

// ---------------------------------------------------------------- the activities (one per truck job)
let registered = false;
export const TRUCK_DEFS = [];
export function registerTrucks() {
  if (registered) return;
  registered = true;
  if (!NEWMAP) return;   // the old map (?map=old) has none of these roads
  for (const def of TRUCKS) {
    definePlace({ id: def.id, name: def.name.toUpperCase(), r: TK.startR, col: TK.col, at: () => { const m = meetSpot(def); return [m.x, m.z]; } });
    TRUCK_DEFS.push(registerActivity({
      id: def.id, name: def.name.toUpperCase(), col: TK.col, min: 1, max: 4, solo: true,
      blurb: `Hit the ${def.name.replace(/^Armored truck: /, "")} cash truck.`,
      noPolice: false, noCheats: true, noWeapons: false, noPvp: true, restore: false,
      duration: TRUCK.maxTime - 60, scoreLabel: "CASH", lowWins: false, trackDepartures: true,
      rules: () => [
        "The cash truck is on its rounds: the GPS follows it. Stop it: shoot it up, ram it, or box it in.",
        "Stopped, it radios in and the guards get out shooting.",
        "Blow the back doors: a grenade, a sticky bomb, a rocket, or plant the charge (hold E) and get back.",
        `Grab the bags (E, ${TRUCK.kg} kg each, ${PER} each at most), get ${TRUCK.clearR} m clear and lose the cops.`,
        "Pays with a crew of 2-4 signed in. Don't take six minutes: then it makes its drop.",
      ],
      canStart: () => (loopPath(def, 0) ? "" : "THE TRUCK'S ROUTE ISN'T ON THIS MAP"),
      objectives: (ctx) => tkSteps(ctx),   // 40.6
      setup(ctx) {
        const D = ctx.data;
        D.def = def; D.ctx = ctx; D.task = null; D.alMe = 0; D.blMe = 0; D.t = 0; D.v = null; D.sq = null;
        D.inp = { f: false, b: false, hb: false, steer: 0, nitro: false, swing: 0 };
        D.blockT = 0; D.stuckT = 0; D.revT = 0; D.revSteer = 0;
        const li = (ctx.seed || 0) % def.loops.length;
        D.li = loopPath(def, li) ? li : 0;
        D.lp = loopPath(def, D.li);
        if (ctx.owner) D.S = { st: "hunt", stop: 0, why: "", eng: 0, doors: 0, blown: 0, charge: 0, left: def.bags, cy: {}, al: 0, sx: 0, sz: 0, run: 0, ht: 0, won: 0, lost: 0, loot: 0, bags: 0, li: D.li };
        flash(def.name.toUpperCase(), TK.col, 2);
      },
      onGo(ctx) {
        const D = ctx.data;
        if (!ctx.owner || !D.lp) return;   // (friends: their copy of the truck comes with the host's state)
        const m = meetSpot(def);
        D.s = nearestS(D.lp, m.x, m.z) + TRUCK.spawnAhead;
        const p = along(D.lp, D.s);
        D.v = makeTruck(p.x, p.z, p.h, false);
        D.v.motorInput = D.inp;
        D.hp = D.v.health = 100;
      },
      step: (dt, ctx) => step(dt, ctx),
      onUse: (ctx) => onUse(ctx),
      hostNet(ctx) {
        const D = ctx.data, S = D.S, v = D.v;
        if (!S) return null;
        const r1 = (x) => Math.round(x * 10) / 10;
        return { st: S.st, x: v ? r1(v.pos.x) : NaN, z: v ? r1(v.pos.z) : NaN, h: v ? Math.round(v.heading * 100) / 100 : 0, sp: v ? r1(v.vel.length()) : 0, hp: v ? Math.round(v.health) : 100,
          eng: Math.round(S.eng), stop: S.stop, doors: S.doors, blown: S.blown, charge: r1(S.charge), left: S.left, cy: S.cy, al: S.al, sx: r1(S.sx), sz: r1(S.sz),
          won: S.won, lost: S.lost, why: S.why, loot: S.loot, drop: Math.round(TK.dropSec - S.ht), dr: S.dr || [], e: D.sq ? squadNet(D.sq) : [] };
      },
      // crew-mg2: the leader's game left the run: this game drives the truck from the old host's last state (where it
      // was, its damage, stopped or not, the doors, the charge, the bags left and carried, the clock to its drop); its
      // copy of the truck becomes the real one; the guards still standing stay where they stood
      adoptHost: (ctx, last) => adoptTruck(ctx, last),
      yieldHost(ctx) {
        const D = ctx.data;
        yieldSquads(D);
        if (D.v) { if (D.v.motorInput === D.inp) D.v.motorInput = null; D.v.motorHold = true; }
      },
      onDirect(m, ctx, from) {
        if (m.at) { if (ctx.owner) apply(ctx, m, from); return; }
        if (m.k === "mg") mgHurt(m);
      },
      result: (ctx) => ctx.done === 1 && !!(shared(ctx) && shared(ctx).won),
      // 37.5 bridge: the job's loot (the leader's game); the server caps and checks it (whole bags)
      missionLoot: (ctx) => { const S = ctx.data.S; return S && S.won ? S.loot : 0; },
      winText: "CLEAN GETAWAY",
      resultSummary: (ctx) => { const sh = shared(ctx); return sh && sh.won ? `${sh.loot / def.bag} bags · ${money(sh.loot)}` : ""; },
      onEnd(ctx) { tidy(ctx); },
      cleanup(ctx) { tidy(ctx); },
    }));
  }
  onActivityTick((dt, now, myDef, myPhase) => {
    const c = actCur();
    if (!c || !TRUCK_DEFS.includes(myDef) || !c.ctx) return;
    const ctx = c.ctx;
    if (ctx.owner && myPhase === "run") hostTick(ctx, dt);
  });
  onActivityNetTick((dt) => {
    const c = actCur(), ctx = c && c.ctx;
    const mine = c && TRUCK_DEFS.includes(c.def) && (c.phase === "count" || c.phase === "run") && ctx && !ctx.owner;
    if (!mine) { if (c && TRUCK_DEFS.includes(c.def) && hostRigCount()) clearHostEnemies(); return; }
    const h = ctx.host();
    if (h && h.d && h.d.e) showHostEnemies(h.d.e, h.p);
    stepHostEnemies(dt);
  });
}
const GUARD_LOOK = { skin: [0xf1c8a4, 0xc68642, 0x8d5524], top: [0x2d3a52], bot: [0x22252c], hair: [0x1a1a1f] };
function adoptTruck(ctx, last) {
  const D = ctx.data, S = hostCopy(last, ["e", "x", "z", "h", "sp", "hp", "drop"]);
  if (!S || !D.lp) return;
  S.ht = Math.max(0, TK.dropSec - (Number(last.drop) || 0)); S.run = 0; S.li = D.li; S.bags = 0;
  S.cy = S.cy && typeof S.cy === "object" ? S.cy : {}; S.dr = Array.isArray(S.dr) ? S.dr : [];
  D.S = S;
  if ((!D.v || vehicles.indexOf(D.v) < 0) && Number.isFinite(last.x)) D.v = makeTruck(last.x, last.z, last.h || 0, false);
  const v = D.v;
  if (v) {
    v.motorHold = false; v.motorInput = D.inp;
    D.hp = v.health = Math.max(TRUCK.floor, 100 - (S.eng || 0));
    D.s = nearestS(D.lp, v.pos.x, v.pos.z);
    if (v.armorBits) v.armorBits.doors.visible = !S.doors;
  }
  D.blockT = 0; D.stuckT = 0; D.revT = 0; D.holdT = 0; D.passT = 0; D.shoveT = 0;
  if (S.stop) { D.inp.f = false; D.inp.b = false; D.inp.hb = true; D.inp.steer = 0; }
  if (D.sq) { endSquad(D.sq); D.sq = null; }
  clearHostEnemies();
  if (S.stop) {   // (stopped: the guards are out; a squad even if none stands, so none come out again)
    D.sq = newSquad({ targets: () => playerTargets(ctx, !ctx.done) });
    D.sq.frozen = false; D.sq.T = D.sq.targets();   // (the peds may step before the squad's next tick)
    adoptSquad(D.sq, last.e, { extra: () => ({ name: "truck guard", look: GUARD_LOOK }) });
  }
}
function tidy(ctx) {
  const D = ctx.data;
  D.task = null;
  hideDrops(D);
  if (D.sq) { endSquad(D.sq); D.sq = null; }
  clearHostEnemies();
  if (D.bags && D.bags.parent) D.bags.parent.remove(D.bags);
  D.bags = null;
  dropTruck(D);
}
export const truckPlace = (id) => place(id);
// for the checks
export const __test = { along, nearestS, apply, hitTruck: (ctx, d, b) => hitTruck(ctx.data, d, b), PER, freshBoom };
