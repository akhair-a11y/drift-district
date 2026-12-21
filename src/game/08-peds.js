// pedestrians (instanced), walking, crossing, fighting poses
import * as THREE from "three";
import { doorSeat } from "./seat-fit.js";
import { scene } from "./00-scene.js";
import { BLOCK, N, PLAY, _wc, bcen, blockIdx, bx0, circlePush, nearColliders, unitBox } from "./01-city-layout.js";
import { lightState } from "./02-city-build.js";
import { NET, lanePoint, nearestRoad, sectionOfBlock } from "./road-net.js";
import { NEWMAP } from "./map-mode.js";
import { roadY, wetStep } from "./road-surface.js";
import { car, vehicles } from "./04-vehicles.js";
import { player, session, spawnP, vLocalToWorld, zeroM } from "./05-player.js";
import { SPAWN } from "./06-skids-input.js";
import { camFwd, focusPos, inView, rr2, spawnTraffic, traffic } from "./07-traffic.js";
import { simNow } from "./10-damage-explosions.js";
import { crime, law } from "./11-wanted.js";
import { updateCop } from "./12-police.js";
import { updateWorker } from "./15-services.js";
import { updateFighter } from "./19-melee-npc.js";
import { stepSway } from "./melee-feel.js";
import { LIFE_STATES, farSkip, lifeFrame, lifeReset, steerAround, stepLife, tryCross, walkStuck } from "./ped-life.js";

// state owned by this file
export let PEDS, INS, SKINS, HAIRS, TOPS, BOTS, pedMat, mkPedMesh;
export let pdTorso, pdPelvis, pdHead, pdHair, pdArm, pdFore, pdLeg, pdGun;
export let peds, NEIGH, CORNER_IX, _pHips, _pr, _ph, _pl, _pq;
export let _pe, _pv, _pS, GUARD_L, GUARD_R, BLOCK_L, BLOCK_R, ATK;
export let COMBO, lerp4, ease, easeIO, _pU, _pE, _pG, _aL;
export let _aR;

// stage 27 new map: people walk the sidewalks of the road network instead of loops round square blocks. There a
// walker's bi is the road (edge), bj the side (+1 right of the road's own direction, -1 left), k the step along it
// (about 14 m apart, 0 at its start), and cw the way they walk it (+1 along the road's direction, -1 against)
const PSTEP = 14, _lw = { x: 0, z: 0, h: 0 };
let WALKS = null;
// Routine sidewalk loops stay ashore. Responders and fleeing pedestrians
// can still reach a bridge and must stand on its deck there.
const isWalk = (e) => (e.walk > 0 || e.cls === "walk") && !e.bridgeK?.some(Boolean);
const pSteps = (e) => Math.max(1, Math.round(e.len / PSTEP));
const sideLat = (e) => (e.cls === "walk" ? 0 : e.w / 2 + e.walk / 2);
export const pedGround = (x, z) => (NEWMAP ? roadY(x, z) : 0);
function walkEdges() {
  if (!WALKS) { WALKS = NET.edges.filter(isWalk); WALKS.total = WALKS.reduce((a, e) => a + e.len, 0); }
  return WALKS;
}
function pickWalk() {
  const W = walkEdges();
  let r = Math.random() * W.total;
  for (const e of W) { r -= e.len; if (r <= 0) return e; }
  return W[W.length - 1];
}
function netCorner(bi, bj, k, out) {
  const e = NET.edges[bi], n = pSteps(e);
  lanePoint(e, 1, (Math.max(0, Math.min(n, k)) / n) * e.len, bj * sideLat(e), _lw);
  return out.set(_lw.x, roadY(_lw.x, _lw.z), _lw.z);
}
// a spot on a sidewalk of the new map from three numbers in 0..1 (the same numbers give the same spot on every
// machine); near = { x, z, r }: only sidewalks that pass within r of (x, z)
export function sidewalkSpot(u1, u2, u3, out, near = null) {
  let W = walkEdges();
  if (near) {
    const W2 = W.filter((e) => e.pts.some((p) => Math.hypot(p[0] - near.x, p[1] - near.z) < near.r));
    if (W2.length) W = W2;
  }
  const e = W[Math.min(W.length - 1, Math.floor(u1 * W.length))], n = pSteps(e);
  let k = Math.floor(u3 * (n + 1));
  if (near) {   // the step nearest the spot asked for, give or take one
    let bk = 0, bd = 1e9;
    for (let i = 0; i <= n; i++) { netCorner(e.id, 1, i, out); const d = Math.hypot(out.x - near.x, out.z - near.z); if (d < bd) { bd = d; bk = i; } }
    k = Math.max(0, Math.min(n, bk + Math.floor(u3 * 3) - 1));
  }
  return netCorner(e.id, u2 < 0.5 ? 1 : -1, k, out);
}
export function cornerPos(bi, bj, k, out) {
  if (NEWMAP) return netCorner(bi, bj, k, out);
  const x0 = bx0(bi), z0 = bx0(bj);
  return out.set(
    k === 0 || k === 3 ? x0 + INS : x0 + BLOCK - INS, 0,
    k === 0 || k === 1 ? z0 + INS : z0 + BLOCK - INS);
}
   // intersection offset per corner
export function setPedLook(p) {
  const c = (m, i, hex) => m.setColorAt(i, _wc.setHex(hex));
  const top = TOPS[Math.floor(Math.random() * TOPS.length)];
  const bot = BOTS[Math.floor(Math.random() * BOTS.length)];
  c(pdTorso, p.idx, top); c(pdPelvis, p.idx, bot);
  const skin = SKINS[Math.floor(Math.random() * SKINS.length)];
  c(pdHead, p.idx, skin);
  c(pdFore, p.idx * 2, skin); c(pdFore, p.idx * 2 + 1, skin);
  c(pdHair, p.idx, HAIRS[Math.floor(Math.random() * HAIRS.length)]);
  c(pdArm, p.idx * 2, top); c(pdArm, p.idx * 2 + 1, top);
  c(pdLeg, p.idx * 2, bot); c(pdLeg, p.idx * 2 + 1, bot);
  for (const m of [pdTorso, pdPelvis, pdHead, pdHair, pdArm, pdFore, pdLeg])
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  p.scale = rr2(0.9, 1.08);
  p.tw = rr2(0.38, 0.5);
  p.walkSpd = rr2(1.1, 1.6);
}
// (each try writes p.pos; a respawn that finds no spot puts the ped back where it was, so it doesn't walk off across
// the map to its old sidewalk in a straight line, through buildings and the lake)
const _rsp = new THREE.Vector3();
export function respawnPed(p, minR, maxR, hide) {
  _rsp.copy(p.pos);
  for (let tries = 0; tries < 40; tries++) {
    let bi, bj, k;
    if (NEWMAP) {   // a random spot on a random sidewalk, longer roads more often
      const e = pickWalk();
      bi = e.id; bj = Math.random() < 0.5 ? 1 : -1; k = Math.floor(Math.random() * (pSteps(e) + 1));
      netCorner(bi, bj, k, p.pos);
      const d = Math.hypot(p.pos.x - focusPos.x, p.pos.z - focusPos.z);
      if (d < minR || d > maxR) continue;
    } else {
      bi = Math.floor(Math.random() * N); bj = Math.floor(Math.random() * N);
      if (sectionOfBlock(bi, bj)) continue;   // stage 27 sections have their own lots, no square sidewalk loop (yet)
      const d = Math.hypot(bcen(bi) - focusPos.x, bcen(bj) - focusPos.z);
      if (d < minR || d > maxR) continue;
      k = Math.floor(Math.random() * 4);
      cornerPos(bi, bj, k, p.pos);
    }
    if (hide && tries < 30 && inView(p.pos.x, p.pos.z, 160)) continue;
    p.bi = bi; p.bj = bj; p.k = k;
    p.cw = Math.random() < 0.5 ? 1 : -1;
    p.state = "walk"; p.timer = 0; p.tilt = 0; p.lean = 0; p.lift = 0;
    p.seat = 0; p.veh = null; p.cop = false; p.bustT = 0;
    lifeReset(p);   // stage 20.1 (ped-life.js)
    p.ko = false; p.worker = null; p.emsBy = null; p.revived = false;
    const tr = Math.random();
    p.hp = 100; p.armed = tr < 0.09; p.fighter = tr < 0.27; p.mad = 0;
    p.shootT = 0; p.punchT = 0; p.flinch = 0; p.cool = 0;
    p.fs = "approach"; p.fsT = 0; p.fsDur = 1; p.react = 0; p.kbx = 0; p.kbz = 0;
    p.vel.set(0, 0, 0);
    nextCorner(p);
    // start partway along the edge
    p.pos.lerp(p.target, Math.random() * 0.8);
    if (NEWMAP) {
      if (wetStep(p.pos.x, p.pos.z)) p.pos.copy(p.target);
      p.pos.y = pedGround(p.pos.x, p.pos.z);
    }
    setPedLook(p);
    return;
  }
  p.pos.copy(_rsp);
}
export function nextCorner(p) {
  if (NEWMAP) {
    const e = NET.edges[p.bi], n = pSteps(e);
    p.k += p.cw;
    if (p.k > n || p.k < 0) {   // at a junction: on along another sidewalk (or back, at a dead end)
      const node = NET.nodes[p.k > n ? e.b : e.a], rel = p.bj * p.cw;   // rel: +1 = walking with the road on the left
      const opts = node.arms.filter((m) => m.e !== e.id && isWalk(NET.edges[m.e]));
      if (opts.length) {
        const m = opts[Math.floor(Math.random() * opts.length)], e2 = NET.edges[m.e];
        p.bi = e2.id; p.cw = m.end === 0 ? 1 : -1; p.k = m.end === 0 ? 1 : pSteps(e2) - 1; p.bj = rel * p.cw;
        p.k = Math.max(0, Math.min(pSteps(e2), p.k));
      } else { p.cw = -p.cw; p.k = Math.max(0, Math.min(n, p.k + 2 * p.cw)); }
    }
    netCorner(p.bi, p.bj, p.k, p.target);
    return;
  }
  p.k = (p.k + p.cw + 4) % 4;
  cornerPos(p.bi, p.bj, p.k, p.target);
}
// walk back onto the sidewalk loop of whatever block they're beside
export function rejoinWalk(p) {
  if (NEWMAP) {   // back to the nearest sidewalk, at the nearest step, on the side they're on
    const q = nearestRoad(p.pos.x, p.pos.z, 400, (id) => !isWalk(NET.edges[id]));
    if (!q) { respawnPed(p, 0, 1e9, false); return; }
    const e = NET.edges[q.e], n = pSteps(e);
    lanePoint(e, 1, q.s, 1, _lw);
    p.bi = e.id; p.k = Math.round((q.s / e.len) * n);
    p.bj = Math.hypot(_lw.x - p.pos.x, _lw.z - p.pos.z) < Math.hypot(2 * q.x - _lw.x - p.pos.x, 2 * q.z - _lw.z - p.pos.z) ? 1 : -1;
    p.cw = p.cw === -1 ? -1 : 1;
    netCorner(p.bi, p.bj, p.k, p.target);
    p.state = "walk";
    return;
  }
  p.bi = blockIdx(p.pos.x); p.bj = blockIdx(p.pos.z);
  if (sectionOfBlock(p.bi, p.bj)) {   // in a stage 27 section: walk back to the nearest ordinary block's loop
    let bb = null, bdd = 1e9;
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
      const i = p.bi + a, j = p.bj + b;
      if (i < 0 || j < 0 || i >= N || j >= N || sectionOfBlock(i, j)) continue;
      const dd = (bcen(i) - p.pos.x) ** 2 + (bcen(j) - p.pos.z) ** 2;
      if (dd < bdd) { bdd = dd; bb = [i, j]; }
    }
    if (bb) { p.bi = bb[0]; p.bj = bb[1]; }
  }
  let best = 0, bd = 1e9;
  for (let k = 0; k < 4; k++) {
    cornerPos(p.bi, p.bj, k, p.target);
    const dd = p.target.distanceToSquared(p.pos);
    if (dd < bd) { bd = dd; best = k; }
  }
  p.k = best; cornerPos(p.bi, p.bj, best, p.target);
  p.state = "walk";
}
export function turnToward(p, tx, tz, rate, dt) {
  const th = Math.atan2(tx, tz);
  if (!Number.isFinite(th) || !Number.isFinite(dt) || (tx === 0 && tz === 0)) return;
  if (!Number.isFinite(p.heading)) p.heading = th;
  let dh = th - p.heading;
  while (dh > Math.PI) dh -= Math.PI * 2;
  while (dh < -Math.PI) dh += Math.PI * 2;
  p.heading += dh * Math.min(1, rate * dt);
}
export function knockPed(p, vx, vz, spd) {
  if (p.state === "down") return;
  p.state = "down";
  p.timer = rr2(3, 4.5);
  p.vel.set(vx * 0.65, 2 + spd * 0.13, vz * 0.65);
  p.spinV = 0;   // a punch that floors them sets a spin after this (P1 melee)
  p.heading = Math.atan2(-vx, -vz);       // facing the car, falls backward
  if (spd > 13) { p.ko = true; p.koT = 0; } // a hard hit knocks them out cold
  for (let i = 0; i < 4; i++)
    spawnP(p.pos.x + rr2(-0.4, 0.4), 0.15, p.pos.z + rr2(-0.4, 0.4), rr2(-1.2, 1.2), rr2(0.2, 0.8), rr2(-1.2, 1.2), rr2(0.12, 0.24), 0.5, 0xb9a184);
}
export function scarePed(p, ax, az, dur) {
  if (p.state === "down" || p.state === "getup" || p.state === "cop" || p.state === "work" || p.state === "fight" || p.mg) return;
  p.state = "flee";
  p.timer = dur;
  p.flee.set(ax, 0, az).normalize();
}
// vehicle box vs peds: knock if fast, shove if slow
export function vehicleVsPeds(px, pz, heading, halfW, halfL, vel, src) {
  const c = Math.cos(heading), s = Math.sin(heading);
  const spd = Math.hypot(vel.x, vel.z);
  for (const p of peds) {
    if (p.seat > 0) continue;
    const dx = p.pos.x - px, dz = p.pos.z - pz;
    if (Math.abs(dx) > 4 || Math.abs(dz) > 4) continue;
    const lx = dx * c - dz * s, lz = dx * s + dz * c;
    if (Math.abs(lx) > halfW + 0.3 || Math.abs(lz) > halfL + 0.3) continue;
    if (spd > 3) {
      const wasUp = p.state !== "down";
      knockPed(p, vel.x, vel.z, spd);
      if (p.mg && src !== car) p.mgBy = "world";   // stage 23: run over by traffic, nobody's kill (mg-npc.js)
      if (wasUp && src && src === car && session.mode === "drive") crime(p.cop ? "ramcop" : "hitped");
    }
    else if (p.state !== "down") {
      const pushX = Math.abs(lx) / (halfW + 0.3), pushZ = Math.abs(lz) / (halfL + 0.3);
      let nlx = lx, nlz = lz;
      if (pushX > pushZ) nlx = Math.sign(lx || 1) * (halfW + 0.31);
      else nlz = Math.sign(lz || 1) * (halfL + 0.31);
      pushPed(p, px + nlx * c + nlz * s, pz - nlx * s + nlz * c);
    }
  }
}
// Crowd separation runs after walking, so it needs the same shore guard.
function pushPed(p, x, z) {
  if (NEWMAP && !p.mg?.nav && wetStep(x, z)) return;
  p.pos.x = x; p.pos.z = z;
}
// Filter actual displacement in world space. A blocked step, backpedal or
// sidestep must not look like a full forward stride. Ignore teleport frames.
export function measureStride(p, dx, dz, dt) {
  const d2 = dx * dx + dz * dz;
  const rate = dt > 0 && d2 <= 100 * dt * dt ? 1 / dt : 0;
  const k = Math.min(1, dt * 15);
  p.strideX = (p.strideX || 0) * (1 - k) + dx * rate * k;
  p.strideZ = (p.strideZ || 0) * (1 - k) + dz * rate * k;
  p.animSpeed = Math.sqrt(p.strideX ** 2 + p.strideZ ** 2);
}
export function updatePeds(dtAll, now) {
  lifeFrame(dtAll, now);   // stage 20.1: benches, chats, crossings, crowds at crashes, scuffles (ped-life.js)
  const driving = session.mode === "drive";
  const cfx = Math.sin(car.heading), cfz = Math.cos(car.heading);
  const cspd = car.vel.length();
  for (const p of peds) {
    let dt = dtAll;
    // a carjack victim rides in (or is dragged out of) a stolen car
    if (p.state === "seated" || p.state === "pulled") {
      const v = p.veh;
      if (!v || vehicles.indexOf(v) < 0) { p.state = "init"; p.seat = 0; p.veh = null; continue; }
      const d = v.doors[0];
      const st = doorSeat(v, 0);
      let lx = st.x, lz = st.z, y = v.pos.y + st.y;
      p.seatRec = st.rec; p.seatLeg = st.leg ?? 1.5;
      if (p.state === "pulled") {
        p.timer = Math.min(1, p.timer + dt / 0.55);
        const e = p.timer * p.timer * (3 - 2 * p.timer);
        lx = THREE.MathUtils.lerp(lx, d.side * (v.halfW + 0.85), e);
        lz = THREE.MathUtils.lerp(lz, d.hingeZ - 0.4, e);
        y = THREE.MathUtils.lerp(y, v.pos.y, e);
        p.seat = 1 - e;
        p.tilt = -0.3 * e;                       // stumbling backward
        if (p.timer >= 1) {
          vLocalToWorld(v, lx, lz, p.pos);
          p.pos.y = v.pos.y;
          const ox = Math.cos(v.heading) * d.side, oz = -Math.sin(v.heading) * d.side;
          p.state = "walk"; p.seat = 0; p.veh = null;
          knockPed(p, ox * 4.5, oz * 4.5, 4);     // thrown to the tarmac
          continue;
        }
      } else p.seat = 1;
      vLocalToWorld(v, lx, lz, p.pos);
      p.pos.y = y;
      p.heading = v.heading;
      p.strideX = p.strideZ = p.animSpeed = 0;
      continue;
    }
    const far = Math.hypot(p.pos.x - focusPos.x, p.pos.z - focusPos.z);
    const busy = (p.cop && law.stars > 0) || p.worker || p.emsBy;
    if ((far > 150 && !(busy && far < 220) && !p.mg) || p.state === "init") { respawnPed(p, 55, 135, true); continue; }   // (a minigame's enemy stays put: stage 23, mg-npc.js)
    dt = farSkip(p, far, dtAll);   // stage 20.1: a walker far away and out of sight moves in bigger, rarer steps
    if (dt === 0) continue;
    // sense a speeding player car coming at them
    if (driving && cspd > 8 && p.state !== "down" && p.state !== "getup" && p.state !== "flee") {
      const dx = p.pos.x - car.pos.x, dz = p.pos.z - car.pos.z;
      const ahead = dx * cfx + dz * cfz, lat = dx * cfz - dz * cfx;
      if (ahead > 0 && ahead < 6 + cspd * 0.6 && Math.abs(lat) < 3.2) {
        const side = lat >= 0 ? 1 : -1;
        scarePed(p, cfz * side, -cfx * side, rr2(1.6, 2.6));
      }
    }
    const oldX = p.pos.x, oldZ = p.pos.z;
    let spd = 0;
    if (p.state === "walk") {
      const dx = p.target.x - p.pos.x, dz = p.target.z - p.pos.z, d = Math.hypot(dx, dz);
      if (d < 0.25) {
        // at a corner: maybe cross the street to a neighboring block
        const opts = NEWMAP ? [] : NEIGH[p.k].filter(([a, b]) => p.bi + a >= 0 && p.bi + a < N && p.bj + b >= 0 && p.bj + b < N && !sectionOfBlock(p.bi + a, p.bj + b));
        if (opts.length && Math.random() < 0.4) {
          const [a, b, tk] = opts[Math.floor(Math.random() * opts.length)];
          const [oi, oj] = CORNER_IX[p.k];
          p.cross = { bi: p.bi + a, bj: p.bj + b, k: tk, ii: p.bi + oi, jj: p.bj + oj, axis: a !== 0 ? 0 : 1 };
          cornerPos(p.cross.bi, p.cross.bj, tk, p.target);
          p.state = "wait"; p.wait = 0;
        } else if (!tryCross(p)) nextCorner(p);   // stage 20.1: on the new map, now and then over the road at the junction
      } else {
        spd = p.walkSpd;
        const u = steerAround(p, dx / d, dz / d, dt);   // stage 20.1: round a car parked across the sidewalk
        p.pos.x += u.x * spd * dt; p.pos.z += u.z * spd * dt;
        turnToward(p, u.x, u.z, 8, dt);
        walkStuck(p, d, dt);   // and not walking into a wall for ever
      }
    } else if (p.state === "wait") {
      const dx = p.target.x - p.pos.x, dz = p.target.z - p.pos.z;
      turnToward(p, dx, dz, 6, dt);
      p.wait += dt;
      // cross only when the traffic they're crossing has a red
      if (lightState(p.cross.ii, p.cross.jj, p.cross.axis, now) === 2) p.state = "cross";
      else if (p.wait > 20) { p.state = "walk"; nextCorner(p); }
    } else if (p.state === "cross") {
      const dx = p.target.x - p.pos.x, dz = p.target.z - p.pos.z, d = Math.hypot(dx, dz);
      // hurry if the light is about to change
      const st = lightState(p.cross.ii, p.cross.jj, p.cross.axis, now);
      spd = st === 2 ? p.walkSpd * 1.15 : 3.4;
      if (d < 0.25) {
        p.bi = p.cross.bi; p.bj = p.cross.bj; p.k = p.cross.k;
        p.state = "walk"; nextCorner(p);
      } else {
        p.pos.x += (dx / d) * Math.min(spd * dt, d); p.pos.z += (dz / d) * Math.min(spd * dt, d);
        turnToward(p, dx, dz, 8, dt);
      }
    } else if (p.state === "flee") {
      p.timer -= dt;
      spd = 4.6;
      p.pos.addScaledVector(p.flee, spd * dt);
      turnToward(p, p.flee.x, p.flee.z, 12, dt);
      if (p.timer <= 0) {
        if (p.cop && law.stars > 0) p.state = "cop";
        else rejoinWalk(p);
      }
    } else if (p.state === "cop") {
      spd = updateCop(p, dt);
    } else if (p.state === "work") {
      spd = updateWorker(p, dt);
    } else if (p.state === "fight") {
      spd = updateFighter(p, dt);
    } else if (p.state === "mg") {   // stage 23: run by a minigame (mg-npc.js)
      spd = p.mg ? p.mg.step(p, dt, now) : 0;
    } else if (LIFE_STATES.has(p.state)) {   // stage 20.1 (ped-life.js)
      spd = stepLife(p, dt);
    } else if (p.state === "down") {
      p.timer -= dt;
      p.vel.y -= 22 * dt;
      p.pos.addScaledVector(p.vel, dt);
      if (NEWMAP && !p.mg?.nav && wetStep(p.pos.x, p.pos.z)) {
        p.pos.x = oldX; p.pos.z = oldZ;
        p.vel.x = p.vel.z = 0;
      }
      const gy = pedGround(p.pos.x, p.pos.z);   // 0 on the old map
      if (p.pos.y <= gy) {
        p.pos.y = gy;
        p.vel.y = Math.abs(p.vel.y) > 3 ? -p.vel.y * 0.25 : 0;
        p.vel.x *= Math.exp(-5 * dt); p.vel.z *= Math.exp(-5 * dt);
      }
      p.tilt += (-Math.PI / 2 - p.tilt) * Math.min(1, 9 * dt);
      p.lift = 0.13;
      if (p.spinV) { p.heading += p.spinV * dt; p.spinV *= Math.exp(-(p.pos.y > gy + 0.02 ? 2.5 : 10) * dt); if (Math.abs(p.spinV) < 0.05) p.spinV = 0; }   // twists as they fly, skids to a stop
      if (p.ko) { p.koT += dt; if (p.koT > 70) p.ko = false; }
      else if (p.timer <= 0 && p.pos.y <= gy + 0.01) { p.state = "getup"; p.timer = 0.9; }
    } else if (p.state === "getup") {
      p.timer -= dt;
      p.tilt += (0 - p.tilt) * Math.min(1, 5 * dt);
      p.lift *= Math.exp(-6 * dt);
      if (p.timer <= 0) {
        p.tilt = 0; p.lift = 0;
        p.state = "walk";   // must leave "getup" before scarePed accepts them
        if (p.mg) p.state = "mg";   // stage 23: back to the minigame
        else if (p.cop && law.stars > 0) p.state = "cop";
        else if (p.revived) { p.revived = false; rejoinWalk(p); }
        else if (p.fighter && p.mad > 0) { p.state = "fight"; p.fightT = 0; }   // gets up swinging
        else scarePed(p, p.pos.x - car.pos.x, p.pos.z - car.pos.z, rr2(4, 6));
      }
    }
    if (p.state !== "down" && (p.kbx || p.kbz)) {   // shoved back by a punch
      p.pos.x += p.kbx * dt; p.pos.z += p.kbz * dt;
      const kd = Math.exp(-7 * dt); p.kbx *= kd; p.kbz *= kd;
      if (Math.abs(p.kbx) + Math.abs(p.kbz) < 0.05) p.kbx = p.kbz = 0;
    }
    p.react = Math.max(0, (p.react || 0) - dt);
    if (p.sw && p.sw.on) { if (p.state === "down") p.sw.on = false; else stepSway(p.sw, dt); }   // P1 melee: springy hit reactions
    // Arena navigation supplies both the collision-free path and its floor height.
    if (p.state !== "down" && !p.mg?.nav) {
      for (const c of nearColliders(p.pos.x, p.pos.z, 1.5)) if (!(c.y0 > 1.7)) circlePush(p.pos, null, c, 0.3, 0);
      p.pos.x = THREE.MathUtils.clamp(p.pos.x, PLAY.x0, PLAY.x1);
      p.pos.z = THREE.MathUtils.clamp(p.pos.z, PLAY.z0, PLAY.z1);
      // Include shoves and panic runs after collision resolution.
      if (NEWMAP && wetStep(p.pos.x, p.pos.z)) {
        p.pos.x = oldX; p.pos.z = oldZ;
        if (p.state === "flee") p.flee.negate();
        else if (p.state === "walk") { p.cw *= -1; rejoinWalk(p); }
        spd = 0;
      }
      p.pos.y = pedGround(p.pos.x, p.pos.z);
    }
    if (!p.mg && p.state !== "down" && p.state !== "getup") measureStride(p, p.pos.x - oldX, p.pos.z - oldZ, dt);
    else p.animSpeed += (spd - p.animSpeed) * Math.min(1, 8 * dt);
    p.shootT = Math.max(0, (p.shootT || 0) - dt);
    p.punchT = Math.max(0, (p.punchT || 0) - dt);
    p.flinch = Math.max(0, (p.flinch || 0) - dt);
    p.lean = p.state === "flee" ? 0.22 : p.flinch > 0 ? -0.35 * (p.flinch / 0.25) : 0;
  }
  // personal space: peds + player on foot
  for (let a = 0; a < peds.length; a++) {
    const A = peds[a];
    if (A.state === "down" || (A.seat > 0 && A.state !== "work")) continue;
    if (!(A.lodA > 0)) for (let b = a + 1; b < peds.length; b++) {
      const B = peds[b];
      // Keep offscreen walkers on their batched cadence. Separating on
      // skipped frames makes them oscillate in place against each other.
      if (B.lodA > 0) continue;
      const dx = B.pos.x - A.pos.x, dz = B.pos.z - A.pos.z;
      if (Math.abs(dx) > 0.7 || Math.abs(dz) > 0.7 || B.state === "down" || B.seat > 0) continue;
      const d = Math.hypot(dx, dz);
      if (d < 0.6 && d > 1e-4 && (!(A.mg?.nav || B.mg?.nav) || Math.abs(A.pos.y - B.pos.y) < 1.6)) {
        const push = (0.6 - d) * 0.5;
        pushPed(A, A.pos.x - (dx / d) * push, A.pos.z - (dz / d) * push);
        pushPed(B, B.pos.x + (dx / d) * push, B.pos.z + (dz / d) * push);
      }
    }
    if (session.mode === "foot") {
      const dx = A.pos.x - player.pos.x, dz = A.pos.z - player.pos.z, d = Math.hypot(dx, dz);
      if (d < 0.65 && d > 1e-4 && (!A.mg?.nav || Math.abs(A.pos.y - player.pos.y) < 1.6)) pushPed(A, player.pos.x + (dx / d) * 0.65, player.pos.z + (dz / d) * 0.65);
    }
  }
  // vehicles vs peds
  for (const v of vehicles) if (v.pos.y - pedGround(v.pos.x, v.pos.z) < 1.5) vehicleVsPeds(v.pos.x, v.pos.z, v.heading, v.halfW, v.halfL, v.vel, v);
  for (const t of traffic)
    if (t.mode !== "off" && t.speed > 0.5)
      vehicleVsPeds(t.pos.x, t.pos.z, t.heading, t.type.body[0] / 2, t.type.body[2] / 2, t.vel);
}
export function pedPart(mesh, i, base, ox, oy, oz, rx, py, sx, sy, sz, ry = 0, rz = 0) {
  // base * T(o) * R(rx,ry,rz) * T(0,py,0) * S(s)
  _pq.setFromEuler(_pe.set(rx, ry, rz));
  _pv.set(ox, oy, oz); _pS.set(1, 1, 1);
  _pl.compose(_pv, _pq, _pS);
  _pl.premultiply(base);
  _ph.makeScale(sx, sy, sz).setPosition(0, py, 0);
  mesh.setMatrixAt(i, _pl.multiply(_ph));
}
   // same curve under a name nothing inside step() shadows
// arm pose for an attack at time t (wind-up -> impact -> recover back to guard)
export function attackPose(out, a, t, guard) {
  const w1 = a.at * 0.5;
  if (t < w1) return lerp4(out, guard, a.wind, ease(t / w1));
  if (t < a.at) return lerp4(out, a.wind, a.hit, ease((t - w1) / (a.at - w1)));
  const r = Math.min(1, (t - a.at) / (a.dur - a.at));
  return lerp4(out, a.hit, guard, ease(Math.max(0, (r - 0.15) / 0.85)));
}
export function attackTwist(a, t) {
  const w1 = a.at * 0.5;
  if (t < w1) return a.tw[0] * ease(t / w1);
  if (t < a.at) return a.tw[0] + (a.tw[1] - a.tw[0]) * ease((t - w1) / (a.at - w1));
  return a.tw[1] * (1 - ease(Math.min(1, (t - a.at) / (a.dur - a.at))));
}
// two-segment ped arm: upper arm (shirt) + forearm with hand (skin); returns the forearm frame
export function pedArm(i, s, hips, side, tw, a) {
  _pq.setFromEuler(_pe.set(a[0], a[1], a[2]));
  _pv.set(side * (tw / 2 + 0.06), 0.5, 0); _pS.set(1, 1, 1);
  _pU.compose(_pv, _pq, _pS).premultiply(hips);
  _ph.makeScale(0.1, 0.29, 0.1).setPosition(0, -0.135, 0);
  pdArm.setMatrixAt(i * 2 + s, _pl.copy(_pU).multiply(_ph));
  _pq.setFromEuler(_pe.set(a[3], 0, 0)); _pv.set(0, -0.27, 0);
  _pE.compose(_pv, _pq, _pS).premultiply(_pU);
  _ph.makeScale(0.088, 0.3, 0.088).setPosition(0, -0.13, 0);
  pdFore.setMatrixAt(i * 2 + s, _pl.copy(_pE).multiply(_ph));
  return _pE;
}
export function renderPeds(dt) {
  for (const p of peds) {
    const run = THREE.MathUtils.smoothstep(p.animSpeed, 1.8, 4.6);
    p.walkT += Math.min(13, p.animSpeed * (4.1 - 1.35 * run)) * dt;
    const amp = Math.min(p.animSpeed / 1.6, 1) * (0.4 + 0.34 * run);
    const sw = Math.sin(p.walkT);
    const down = p.state === "down" || p.state === "getup";
    const sprawl = down ? -p.tilt / (Math.PI / 2) : 0;
    const tw = p.tw, i = p.idx;
    const brawl = ((p.state === "fight" && !p.armed) || (p.state === "mg" && p.mgBrawl) || p.state === "spar") && !down && p.seat === 0;
    const mgp = p.state === "mg" && !down;   // stage 23: a minigame's enemy (mg-npc.js sets the pose fields)
    const aiming = !down && (p.shootT > 0 || (p.armed && p.state === "fight") || (p.cop && p.state === "cop" && law.stars >= 2) || (mgp && p.mgAim));
    const rec = (p.seatRec || 0) * p.seat;   // reclined seat in a low car (seat-fit.js)
    const sit = Math.max(p.seat, p.sitB || 0);   // in a car, or on a bench (stage 20.1)
    let lean = p.lean - rec, twist = 0, headX = rec * 0.7, headY = 0;
    let hipY = THREE.MathUtils.lerp(0.94, 0.42, sit) + Math.abs(Math.cos(p.walkT)) * 0.05 * amp;
    // arms: walk swing with a natural elbow bend (more when running)
    const eb = -0.22 - 0.9 * run - sit * 0.5;
    _aL[0] = -sw * amp * 0.8 - sprawl * 2.6 - sit * 0.7 + rec; _aL[1] = 0; _aL[2] = 0.06 + sprawl * 0.4; _aL[3] = eb;
    _aR[0] = sw * amp * 0.8 - sprawl * 2.6 - sit * 0.7 + rec; _aR[1] = 0; _aR[2] = -0.06 - sprawl * 0.4; _aR[3] = eb;
    if (down && p.pos.y - pedGround(p.pos.x, p.pos.z) > 0.04) {   // mid-fall: arms thrown up, flailing
      const f = Math.sin(simNow * 17 + i) * 0.5;
      _aL[0] = -2.5 + f; _aL[2] = -0.5; _aR[0] = -2.5 - f; _aR[2] = 0.5; _aL[3] = _aR[3] = -0.5;
    } else if (mgp && p.mgSurr) {   // R69: a bounty's target that gave up (mg-npc.js): on its knees, hands up (cuffed: behind it)
      if (p.mgCuffed) { _aL[0] = 0.55; _aL[2] = 0.25; _aL[3] = -1.2; _aR[0] = 0.55; _aR[2] = -0.25; _aR[3] = -1.2; }
      else { _aL[0] = -2.85; _aL[2] = 0.3; _aL[3] = -0.5; _aR[0] = -2.85; _aR[2] = -0.3; _aR[3] = -0.5; }
      hipY = 0.52; headX = 0.2;
    } else if (mgp && p.mgReload > 0) {
      const bend = Math.sin(p.mgReload * Math.PI / 1.65);
      _aL[0] = -.8; _aL[2] = .2; _aL[3] = -.8;
      _aR[0] = -.8 + .4*bend; _aR[2] = -.4; _aR[3] = -1.5 + bend;
      headX = .18 * bend;
    } else if (aiming) {
      const lift = mgp && p.mg?.nav ? p.mgPitch + Math.max(0, p.shootT - .12) : 0;
      _aL[0] = -1.52 - lift; _aL[1] = 0; _aL[2] = 0.25; _aL[3] = 0;
      _aR[0] = -1.15 - lift; _aR[1] = 0; _aR[2] = -0.55; _aR[3] = -0.7;
    } else if (mgp && p.reachA > 0) {   // stage 23: a zombie, arms out in front, clawing (and lunging when it strikes)
      const r = p.reachA, cl = Math.sin(simNow * 7 + i * 1.7) * 0.16, st = p.fs === "strike" ? 1 - p.fsT / (p.fsDur || 0.2) : 0;
      const wu = p.fs === "windup" ? 1 - p.fsT / (p.fsDur || 0.4) : 0;
      _aL[0] = -1.35 * r + cl - wu * 0.9 + st * 0.6; _aL[1] = 0; _aL[2] = 0.14; _aL[3] = -0.25 - wu * 0.6 + st * 0.2;
      _aR[0] = -1.25 * r - cl - wu * 0.9 + st * 0.6; _aR[1] = 0; _aR[2] = -0.14; _aR[3] = -0.3 - wu * 0.6 + st * 0.2;
      lean += (p.hunch || 0) + st * 0.25; headY = p.headTilt || 0; headX = -0.2 * (p.hunch || 0);
    } else if (brawl) {
      // boxing stance: hands up, knees soft, a little bounce
      hipY -= 0.07 - Math.abs(Math.sin(simNow * 6.5 + i)) * 0.025;
      lean += 0.1;
      const blocking = p.fs === "block";
      lerp4(_aL, _aL, blocking ? BLOCK_L : GUARD_L, 1); lerp4(_aR, _aR, blocking ? BLOCK_R : GUARD_R, 1);
      const a = ATK[p.atkKind || "jab"];
      if (p.fs === "windup") {            // telegraph: the arm draws back, the shoulders turn
        const k = ease(Math.min(1, 1 - p.fsT / p.fsDur));
        lerp4(a.side ? _aR : _aL, a.side ? GUARD_R : GUARD_L, a.wind, k);
        twist = a.tw[0] * k;
        lean -= 0.12 * k * (a.pw || 1); hipY -= 0.03 * k * (a.pw || 1);   // P1: coil back before the swing
      } else if (p.fs === "strike") {     // snap out, then back to guard
        const k = 1 - p.fsT / p.fsDur;
        const e = k < 0.35 ? ease(k / 0.35) : 1 - ease((k - 0.35) / 0.65);
        lerp4(a.side ? _aR : _aL, a.side ? GUARD_R : GUARD_L, a.hit, e);
        twist = a.tw[1] * e;
        lean += 0.24 * e * (a.pw || 1);   // P1: throw the weight into it
      } else if (p.fs === "stagger") {
        const k = p.fsT / (p.fsDur || 0.4);
        _aL[0] += 0.4 * k; _aR[0] += 0.4 * k; _aL[3] += 0.8 * k; _aR[3] += 0.8 * k;
      }
    } else if (p.lpose && p.state === "lstand") {   // stage 20.1: standing about (ped-life.js)
      const t = simNow + i * 1.37;
      if (p.lpose === "phone") { _aR[0] = -1.25; _aR[2] = -0.45; _aR[3] = -2.0; headX = 0.12; headY = -0.12 + Math.sin(t * 0.7) * 0.08; }
      else if (p.lpose === "browse") { headX = 0.1; headY = Math.sin(t * 0.55) * 0.4; _aL[0] = 0.25; _aR[0] = 0.25; _aL[3] = _aR[3] = -0.35; }
      else if (p.lpose === "chat") {
        if ((p.ltalk || 0) > 0) { _aR[0] = -0.55 + Math.sin(t * 3.1) * 0.25; _aR[2] = -0.2; _aR[3] = -1.25 + Math.sin(t * 2.2) * 0.2; _aL[0] = -0.3 + Math.sin(t * 2.4) * 0.18; _aL[3] = -0.9; headX = Math.sin(t * 4.2) * 0.07; }
        else { _aL[2] = 0.5; _aL[3] = -1.55; _aR[2] = -0.5; _aR[3] = -1.55; headX = 0.05 + Math.max(0, Math.sin(t * 1.9)) * 0.1; }
      } else if (p.lpose === "gawk") { _aR[0] = -1.05; _aR[2] = -0.12; _aR[3] = -1.95; headX = -0.06; lean -= 0.05; }
      else { headY = Math.sin(t * 0.45) * 0.5; }   // look: taking in the view
    }
    // hit reactions: the head snaps with the punch, the body rocks
    if (p.react > 0 && !down) {
      const r = Math.min(1, p.react / 0.42), rs = Math.sin(r * Math.PI * 0.5) * (p.reactAmp || 1);
      if (p.reactKind === "hook") { headY = p.reactSide * 0.75 * rs; twist += p.reactSide * 0.35 * rs; lean -= 0.12 * rs; }
      else if (p.reactKind === "upper") { headX = -0.9 * rs; lean -= 0.45 * rs; hipY += 0.04 * rs; }
      else if (p.reactKind === "body") { lean += 0.5 * rs; headX = 0.25 * rs; hipY -= 0.05 * rs; }
      else { headX = -0.55 * rs; lean -= 0.28 * rs; }
    }
    if (p.sw && p.sw.on && !down) { lean += p.sw.l; twist += p.sw.t; headX += p.sw.hx; headY += p.sw.hy; }
    _pv.set(p.pos.x, p.pos.y + p.lift, p.pos.z);
    _pq.setFromEuler(_pe.set(p.tilt, p.heading, 0, "YXZ"));
    const sc = p.seat > 0 ? Math.min(p.scale, 1) : p.scale;   // seats are fitted for a full-size adult: tall folks shrink a touch to fit
    _pS.set(sc, sc, sc);
    _pr.compose(_pv, _pq, _pS);
    _pq.setFromEuler(_pe.set(lean, twist, 0));
    _pv.set(0, hipY, 0);
    _pS.set(1, 1, 1);
    const hips = _pHips.compose(_pv, _pq, _pS).premultiply(_pr);
    pedPart(pdTorso, i, hips, 0, 0.3, 0, 0, 0, tw, 0.52, 0.21);
    pedPart(pdPelvis, i, hips, 0, -0.05, 0, -twist, 0, tw * 0.95, 0.2, 0.22);
    pedPart(pdHead, i, hips, 0, 0.7, 0, headX, 0, 0.27, 0.3, 0.28, headY);
    pedPart(pdHair, i, hips, 0, 0.72, -0.01, headX, 0, 0.29, 0.3, 0.3, headY);
    const fL = pedArm(i, 0, hips, -1, tw, _aL);
    if (aiming || (mgp && p.mgReload > 0)) {
      _ph.makeScale(0.06, 0.3, 0.1).setPosition(0, -0.4, 0.04);
      pdGun.setMatrixAt(i, _pG.copy(fL).multiply(_ph));
    } else pdGun.setMatrixAt(i, zeroM);
    pedArm(i, 1, hips, 1, tw, _aR);
    for (let s2 = 0; s2 < 2; s2++) {
      let leg = (s2 ? -sw : sw) * amp - sprawl * 0.15 - p.seat * (p.seatLeg ?? 1.5) - Math.max(0, sit - p.seat) * 1.5 + rec;
      if (brawl && p.animSpeed < 1.5) leg += s2 ? -0.22 : 0.28;   // lead foot forward
      if (mgp && p.mgSurr) leg = 1.05;   // R69: kneeling (mg-npc.js)
      pedPart(pdLeg, i * 2 + s2, hips, (s2 ? 1 : -1) * 0.12, -0.05, 0, leg - (brawl ? 0.06 : 0), -0.44, 0.15, 0.88, 0.15);
    }
  }
  for (const m of [pdTorso, pdPelvis, pdHead, pdHair, pdArm, pdFore, pdLeg, pdGun]) m.instanceMatrix.needsUpdate = true;
}

export function init() {
  /* =====================================================================
     PEDESTRIANS — instanced articulated people walking block loops,
     waiting for signals to cross, dodging cars, getting knocked down.
     ===================================================================== */
  PEDS = 44, INS = 1.5;
  SKINS = [0xf1c8a4, 0xe0ac7e, 0xc68642, 0x8d5524, 0x5c3a1e, 0xf6d5b8, 0xd7a17a];
  HAIRS = [0x1a1a1f, 0x3b2416, 0x6b4a2b, 0xc9a35a, 0x8a8a8a, 0x2a1a12, 0x7a3a1d];
  TOPS = [0xc23b3b, 0x2f5fa8, 0xe8e2d6, 0x2e2f36, 0x3d7a4f, 0xd9a03a, 0x7a4fa8, 0xe07a5f, 0x5fa8a0, 0xf2f2f2, 0x8a6a4a];
  BOTS = [0x2b3a55, 0x1d1f26, 0x5a4a3a, 0x8a8f96, 0x3f3f46, 0x6b5a45, 0x4a5a3a];
  pedMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75 });
  mkPedMesh = (geo, n) => {
    const m = new THREE.InstancedMesh(geo, pedMat, n);
    m.castShadow = true;
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(m);
    return m;
  };
  pdTorso = mkPedMesh(unitBox, PEDS);
  pdPelvis = mkPedMesh(unitBox, PEDS);
  pdHead = mkPedMesh(new THREE.SphereGeometry(0.5, 10, 8), PEDS);
  pdHair = mkPedMesh(new THREE.SphereGeometry(0.5, 10, 6, 0, Math.PI * 2, 0, 1.7), PEDS);
  pdArm = mkPedMesh(unitBox, PEDS * 2);
  // upper arms (shirt colour)
  pdFore = mkPedMesh(unitBox, PEDS * 2);
 // forearms + hands (skin)
  pdLeg = mkPedMesh(unitBox, PEDS * 2);
  pdGun = mkPedMesh(unitBox, PEDS);
  for (let i = 0; i < PEDS; i++) pdGun.setColorAt(i, new THREE.Color(0x15161a));
  peds = [];
  // per corner: [dbi, dbj, corner on the neighbor block]
  NEIGH = [[[-1, 0, 1], [0, -1, 3]], [[1, 0, 0], [0, -1, 2]], [[1, 0, 3], [0, 1, 1]], [[-1, 0, 2], [0, 1, 0]]];
  CORNER_IX = [[0, 0], [1, 0], [1, 1], [0, 1]];
  for (let k = 0; k < PEDS; k++) {
    const p = {
      idx: k, pos: new THREE.Vector3(), target: new THREE.Vector3(), vel: new THREE.Vector3(),
      heading: 0, state: "walk", timer: 0, walkT: Math.random() * 6, animSpeed: 0,
      bi: 0, bj: 0, k: 0, cw: 1, tilt: 0, lean: 0, lift: 0, scale: 1, tw: 0.44, walkSpd: 1.3,
      cross: null, flee: new THREE.Vector3(), wait: 0, seat: 0, veh: null,
    };
    peds.push(p);
  }
  _pHips = new THREE.Matrix4();
  _pr = new THREE.Matrix4(), _ph = new THREE.Matrix4(), _pl = new THREE.Matrix4();
  _pq = new THREE.Quaternion(), _pe = new THREE.Euler(), _pv = new THREE.Vector3(), _pS = new THREE.Vector3();
  /* ---- fighting poses, shared by the player rig and pedestrians.
     Arm pose = [shoulder x, shoulder y, shoulder z, elbow]; tw = hip twist at wind-up / impact.
     Left arm leads (jab, hook), right arm is the power hand (cross, uppercut). */
  GUARD_L = [-0.5, 0, 0.3, -2.0], GUARD_R = [-0.5, 0, -0.3, -2.0];
  BLOCK_L = [-0.78, 0, 0.48, -2.35], BLOCK_R = [-0.78, 0, -0.48, -2.35];
  ATK = {
    jab: { side: 0, wind: [-0.35, 0, 0.3, -2.3], hit: [-1.52, 0, 0.1, -0.08], tw: [-0.1, 0.24], dur: 0.34, at: 0.12, dmg: 12, reach: 1.3, kb: 1.6, knock: 0, react: "head" },
    cross: { side: 1, wind: [-0.25, 0, -0.2, -2.3], hit: [-1.52, 0, -0.12, -0.08], tw: [0.35, -0.42], dur: 0.4, at: 0.15, dmg: 16, reach: 1.35, kb: 2.3, knock: 0.04, react: "head" },
    hook: { side: 0, wind: [0, 1.5, 0.9, -1.4], hit: [0, -1.5, 0.9, -1.4], tw: [-0.35, 0.45], dur: 0.46, at: 0.2, dmg: 20, reach: 1.2, kb: 3.0, knock: 0.18, react: "hook" },
    upper: { side: 1, wind: [-0.15, 0, -0.05, -2.3], hit: [-1.45, 0, -0.05, -1.35], tw: [0.3, -0.35], dur: 0.56, at: 0.24, dmg: 28, reach: 1.15, kb: 4.2, knock: 0.6, react: "upper" },
    body: { side: 1, wind: [-0.2, 0, -0.2, -2.2], hit: [-1.15, 0, -0.18, -0.25], tw: [0.3, -0.4], dur: 0.42, at: 0.17, dmg: 14, reach: 1.25, kb: 1.4, knock: 0, react: "body" },
    bat: { side: 0, wind: [0, -1.35, -1.0, -0.3], hit: [0, -1.35, 1.45, -0.3], tw: [-0.55, 0.6], dur: 0.62, at: 0.27, dmg: 36, reach: 2.0, kb: 5.0, knock: 0.45, react: "hook", wide: true },
  };
  COMBO = ["jab", "cross", "hook", "upper"];
  lerp4 = (o, a, b, t) => { for (let k = 0; k < 4; k++) o[k] = a[k] + (b[k] - a[k]) * t; return o; };
  ease = (t) => t * t * (3 - 2 * t);
  easeIO = ease;
  _pU = new THREE.Matrix4(), _pE = new THREE.Matrix4(), _pG = new THREE.Matrix4();
  _aL = [0, 0, 0, 0], _aR = [0, 0, 0, 0];
  // initial population around the spawn
  focusPos.set(SPAWN.x, 0, SPAWN.z);
  camFwd.set(0, 0, 1);
  for (const t of traffic) spawnTraffic(t, 15, 175, false);
  for (const p of peds) respawnPed(p, 8, 130, false);
}
