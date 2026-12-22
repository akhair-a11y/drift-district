// traffic types, instanced traffic rendering, lane AI, turns, collisions
import * as THREE from "three";
const _kd = { x: 0, z: 0 };
import { BIKE_HIT_MASS, KNOCK_KILL, KNOCK_OFF, bikeSlide, ploughShares } from "./bike-fall.js";
import { camera, isGuest, scene } from "./00-scene.js";
import { N, ROAD, PLAY, _wc, circlePush, nearColliders, roadPos, unitBox } from "./01-city-layout.js";
import { lightState } from "./02-city-build.js";
import { NET, arriveDir, endNode, lanePoint, leaveDir, startNode, waysOut } from "./road-net.js";
import { lightsOn, wet } from "./03-time-weather.js";
import { heavyTrafficGeos } from "./heavy-detail.js";
import { MODEL_OF, topAt, trafficParts } from "./car-model.js";
import { TRUCK_CAB, blobMat, car, carShape, chromeMat2, coneGeo, lampGlowMat, mergeGeos, plateMat, rimGeo, tyreLathe, vehicles } from "./04-vehicles.js";
import { player, session, spawnP } from "./05-player.js";
import { camState } from "./06-skids-input.js";
import { peds } from "./08-peds.js";
import { paintTraffic } from "./09-carjack.js";
import { crashDmg, damageTraffic, damageVehicle, killRider, massRatio, trafficFx } from "./10-damage-explosions.js";
import { crime, law } from "./11-wanted.js";
import { RACE } from "./26-race-core.js";
import { onTrackPos } from "./27-race-track.js";
import { guestTraffic, netAnchors } from "./31-online-sync.js";
import { NEWMAP } from "./map-mode.js";
import { roadY } from "./road-surface.js";
import { glassBegin, glassBoxGone, glassEnd, glassPut, initTrafficGlass } from "./traffic-glass.js";
import { CZ, buildZones, curPath, indexCars, stepPath, yieldZones } from "./traffic-conflict.js";
import { TLIFE, clearToPass, queued, follow, junctionBusy, junctionFull, slowForCrash, smoothSpeed, stuckForGood, tryRejoin } from "./traffic-life.js";

// state owned by this file
export let DIRV, DIRH, LANE, STOPD, inGrid, laneX, laneZ, TCOLS;
export let TTYPES, JACKETS, HELMETS, TRAFFIC, traffic, tWinMatS, tGlassMatV, tBody;
export let farWheels, tUp, tWheelGeo, tWheel, tHead, tTail, tSign, tCab, tBeam;
const WHITE_COL = new THREE.Color(0xffffff);
const EMPTY_GEO = new THREE.BufferGeometry();
EMPTY_GEO.setAttribute("position", new THREE.BufferAttribute(new Float32Array(0), 3)); EMPTY_GEO.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(0), 3));
export const SHAPE_N = {}, SHAPE_COL = [];   // per-frame instance count per shape; each traffic slot's paint
const HEAVY = {}, HEAVY_N = {}, HEAVY_PARTS = ["paint", "cargo", "trim", "chrome", "light", "glow", "glass", "plate", "head", "tail"], _hc = new THREE.Color();   // rounded truck and bus bodies + details (stage 12)
export { HEAVY, EMPTY_GEO };   // (scripts/check-model.mjs)
export let SEE_THRU, tPaintMat, tTrimMat, TSHAPE, TPARTS, shapeKey, tRim, tWin;
export let tRoof, tDrv, tDHd, tGlass, tHelm, focusPos, spawnAnchors, camFwd;
export let rr2, _hit, _tm, _tl, _tq, _tq2, _te, _tp;
export let _ts, ONE, TAIL_ON, TAIL_OFF;

export function pickType() {
  let r = Math.random();
  for (const t of TTYPES) { if ((r -= t.weight) <= 0) return t; }
  return TTYPES[0];
}
// ---- driving the road network (road-net.js, stage 27.1): a car drives edge t.e in direction t.dir (+1 a->b),
// t.s metres from its stop line at the start, then a junction curve (seg 1) into the next edge t.ne / t.ndir.
// Grid roads drive exactly as before; curved roads follow their polyline; lights only at grid junctions.
const trimAt = (n) => (n.gi >= 0 ? STOPD : n.trim || ROAD / 2 + 2.2);   // n.trim: the new map (world-net.js)   // stop line distance back from a junction centre
const _lp = { x: 0, z: 0, h: 0 };
// the driven length of a road's lane between its two stop lines (t.len on it, as startRoad sets)
function laneLen(e, dir) { const E = NET.edges[e]; return Math.max(0.5, E.len - trimAt(startNode(E, dir)) - trimAt(endNode(E, dir))); }
export function startRoad(t, e, dir) {
  const E = NET.edges[e], A = startNode(E, dir), B = endNode(E, dir);
  t.e = e; t.dir = dir; t.node = B.id;
  t.czP1 = t.czP2 = null;   // put on a road: nothing of it is left on the paths before (traffic-conflict.js)
  t.gi = B.gi; t.gj = B.gj;
  const [ax, az] = arriveDir(E, dir);
  t.ax = Math.abs(ax) > Math.abs(az) ? 1 : 0;   // which way the lights at the end see us (grid axis)
  t.s0 = trimAt(A);
  t.len = Math.max(0.5, E.len - t.s0 - trimAt(B));
  t.seg = 0; t.s = 0;
  lanePoint(E, dir, t.s0, LANE, _lp); t.p0.set(_lp.x, 0, _lp.z);
  lanePoint(E, dir, t.s0 + t.len, LANE, _lp); t.p2.set(_lp.x, 0, _lp.z);
  // pick the way on at the far junction: straight on 55% of the time, never back the way we came unless it's the only way
  // never onto a road that carries no traffic (stage 27.3: the hill roads), unless it's the only way on
  const ok = (w) => !NET.edges[w.e].noTraffic, all = waysOut(B), free = all.filter(ok);
  const outs = free.filter((w) => w.e !== e), opts = outs.length ? outs : free.length ? free : all;
  let straight = null, bd = 0.9;
  for (const w of opts) { const [x, z] = leaveDir(NET.edges[w.e], w.dir), d = x * ax + z * az; if (d > bd) { bd = d; straight = w; } }
  const pick = straight && Math.random() < 0.55 ? straight : opts[Math.floor(Math.random() * opts.length)];
  // Route new arrivals away from an existing queue without moving any
  // visible vehicle. Keep the original choice if every legal exit is busy.
  const alternate = opts.length > 1 && queued(traffic, pick.e, pick.dir) >= 2
    ? opts.find(w => !queued(traffic, w.e, w.dir)) : null;
  setNext(t, alternate ? alternate.e : pick.e, alternate ? alternate.dir : pick.dir);
}
// the junction move after this road: t.turn = 0 straight on, +1 / -1 a turn (sign as the old grid's dirSign)
export function setNext(t, ne, ndir) {
  t.ne = ne; t.ndir = ndir;
  const [ax, az] = arriveDir(NET.edges[t.e], t.dir), [lx, lz] = leaveDir(NET.edges[ne], ndir);
  const cross = ax * lz - az * lx, dot = ax * lx + az * lz;
  t.turn = dot > 0.9 ? 0 : cross < 0 ? 1 : -1;
}
export function startTurn(t) {
  const E = NET.edges[t.e], NE = NET.edges[t.ne], B = NET.nodes[t.node];
  t.seg = 1; t.s = 0;
  t.p0.copy(t.p2);
  lanePoint(NE, t.ndir, trimAt(B), LANE, _lp); t.p2.set(_lp.x, 0, _lp.z);
  // control point where the two lanes' lines meet (the old grid's corner); straight on: half way. The lines run
  // along the lanes where the move starts and ends (on a bend or a turning circle that isn't the road's end direction)
  const lx = Math.sin(_lp.h), lz = Math.cos(_lp.h);
  lanePoint(E, t.dir, t.s0 + t.len, LANE, _lp);
  const ax = Math.sin(_lp.h), az = Math.cos(_lp.h), den = ax * lz - az * lx;
  const dx = t.p2.x - t.p0.x, dz = t.p2.z - t.p0.z, u = Math.abs(den) > 0.15 ? (dx * lz - dz * lx) / den : -1;
  if (u > 0 && u < 40) t.p1.set(t.p0.x + ax * u, 0, t.p0.z + az * u);
  else t.p1.lerpVectors(t.p0, t.p2, 0.5);
  const chord = t.p0.distanceTo(t.p2);
  const poly = t.p0.distanceTo(t.p1) + t.p1.distanceTo(t.p2);
  t.len = Math.max(0.5, (2 * chord + poly) / 3);
}
export function evalT(t) {
  const u = Math.min(t.s / t.len, 1);
  if (t.seg === 0) {
    lanePoint(NET.edges[t.e], t.dir, t.s0 + Math.min(t.s, t.len), LANE, _lp);
    t.pos.set(_lp.x, NEWMAP ? roadY(_lp.x, _lp.z) : 0, _lp.z);   // stage 27: the new map's roads climb hills
    t.heading = _lp.h;
  } else {
    const a = (1 - u) * (1 - u), b = 2 * (1 - u) * u, c = u * u;
    t.pos.set(a * t.p0.x + b * t.p1.x + c * t.p2.x, 0, a * t.p0.z + b * t.p1.z + c * t.p2.z);
    if (NEWMAP) t.pos.y = roadY(t.pos.x, t.pos.z);
    const dx = 2 * (1 - u) * (t.p1.x - t.p0.x) + 2 * u * (t.p2.x - t.p1.x);
    const dz = 2 * (1 - u) * (t.p1.z - t.p0.z) + 2 * u * (t.p2.z - t.p1.z);
    if (dx * dx + dz * dz > 1e-6) t.heading = Math.atan2(dx, dz);
  }
}
// lights at the junction ahead: 0 go, 1 amber, 2 red (only grid junctions have signals)
const lightAhead = (t, now) => (t.gi >= 0 ? lightState(t.gi, t.gj, t.ax, now) : 0);
   // the host spawns traffic around every player in the room
export function minAnchorDist(x, z) {
  let m = Infinity;
  for (const a of spawnAnchors) m = Math.min(m, Math.hypot(x - a.x, z - a.z));
  return m;
}
export function inView(x, z, maxD) {
  const dx = x - camState.pos.x, dz = z - camState.pos.z;
  const d = Math.hypot(dx, dz);
  if (d > maxD) return false;
  return (dx * camFwd.x + dz * camFwd.z) / Math.max(d, 1e-3) > 0.35;
}
export function spawnTraffic(t, minR, maxR, hideFromCam, awayX, awayZ) {
  const A = spawnAnchors[Math.floor(Math.random() * spawnAnchors.length)];
  for (let tries = 0; tries < 50; tries++) {
    const E = NET.edges[Math.floor(Math.random() * NET.edges.length)];
    if (E.noTraffic) continue;
    startRoad(t, E.id, E.oneway || (Math.random() < 0.5 ? 1 : -1));
    t.s = Math.random() * t.len * 0.85;
    evalT(t);
    const dist = Math.hypot(t.pos.x - A.x, t.pos.z - A.z);
    if (dist < minR || dist > maxR) continue;
    if (spawnAnchors.length > 1 && minAnchorDist(t.pos.x, t.pos.z) < minR) continue;
    if (hideFromCam && A === focusPos && tries < 40 && inView(t.pos.x, t.pos.z, 230)) continue;
    if (Math.hypot(t.pos.x - car.pos.x, t.pos.z - car.pos.z) < 12) continue;
    if (awayX !== undefined && tries < 45 && Math.hypot(t.pos.x - awayX, t.pos.z - awayZ) < 60) continue;   // somewhere else
    let nearby = 0, crowded = false;
    for (const o of traffic) {
      if (o === t || o.mode === "off") continue;
      const d2 = o.pos.distanceToSquared(t.pos);
      if (d2 < 100 || (d2 < 26 * 26 && ++nearby >= 3)) { crowded = true; break; }
    }
    if (crowded) continue;
    t.type = pickType();
    const pk = (a) => a[Math.floor(Math.random() * a.length)];
    t.col = t.type.taxi ? 0xf2c12e : pk(t.type.cols || TCOLS);
    t.col2 = pk(JACKETS); t.col3 = pk(HELMETS);
    t.cruise = rr2(11, 15.5) * (t.type.box ? 0.82 : t.type.name === "bus" ? 0.72 : t.type.bike ? 1.12 : 1);
    t.speed = t.cruise * 0.6;
    t.acc = t.knotT = t.stuckT = t.fullT = t.holdT = t.busyT = 0;
    t.mode = "ai"; t.waitT = 0; t.freeT = 0; t.ang = 0; t.tilt = 0; t.pass = 0; t.off = 0;
    t.dmg = 0; t.wreck = false; t.burnT = 0; t.yieldT = 0; t.driverDead = false; t.riderGone = false; t.stunT = 0; t.glassZ = 0;
    t.vel.set(0, 0, 0);
    paintTraffic(t);
    return true;
  }
  t.mode = "off";
  return false;
}
// chains of circles along each body (enough to cover an 11 m bus): deepest overlap, normal from B to A
export function pairHit(ax, az, ah, aHalf, bx, bz, bh, bHalf, aR = 0.98, bR = 0.98) {
  const afx = Math.sin(ah), afz = Math.cos(ah), bfx = Math.sin(bh), bfz = Math.cos(bh);
  const na = Math.max(2, Math.ceil((aHalf * 2) / 1.6) + 1), nb = Math.max(2, Math.ceil((bHalf * 2) / 1.6) + 1);
  let best = 0;
  for (let i = 0; i < na; i++) {
    const sa = -1 + (2 * i) / (na - 1);
    const px = ax + afx * aHalf * sa, pz = az + afz * aHalf * sa;
    for (let j = 0; j < nb; j++) {
      const sb = -1 + (2 * j) / (nb - 1);
      const qx = bx + bfx * bHalf * sb, qz = bz + bfz * bHalf * sb;
      const dx = px - qx, dz = pz - qz, d = Math.hypot(dx, dz);
      const pen = aR + bR - d;
      if (pen > best && d > 1e-4) {
        best = pen;
        _hit.nx = dx / d; _hit.nz = dz / d; _hit.pen = pen;
        _hit.cx = (px + qx) / 2; _hit.cz = (pz + qz) / 2;
      }
    }
  }
  return best > 0 ? _hit : null;
}
export function toFree(t) {
  if (t.mode !== "ai") return;
  t.mode = "free"; t.freeT = 0;
  t.vel.set(Math.sin(t.heading) * t.speed, 0, Math.cos(t.heading) * t.speed);
}
// impulse between body A (vel aV, mass mA) and traffic car t, normal from t to A
export function impulse(aV, mA, t, h, crashFx) {
  const vn = (aV.x - t.vel.x) * h.nx + (aV.z - t.vel.z) * h.nz;
  if (vn >= 0) return 0;
  const J = (-(1.3) * vn) / (1 / mA + 1 / t.type.mass);
  aV.x += (J / mA) * h.nx; aV.z += (J / mA) * h.nz;
  t.vel.x -= (J / t.type.mass) * h.nx; t.vel.z -= (J / t.type.mass) * h.nz;
  const rx = h.cx - t.pos.x, rz = h.cz - t.pos.z;
  t.ang += ((rz * h.nx - rx * h.nz) * J * 0.18) / t.type.mass;
  if (crashFx && -vn > 5)
    for (let i = 0; i < Math.min(14, -vn); i++)
      spawnP(h.cx, 0.7, h.cz, rr2(-4, 4), rr2(1.5, 4.5), rr2(-4, 4),
        rr2(0.15, 0.4), 0.45, i % 3 ? 0x9aa0aa : 0xffb347);
  return -vn;
}
// a car (or truck, bus...) hits a traffic bike: the car keeps going, the bike is shoved off tumbling and the rider comes off
const _push = { x: 0, z: 0 };
export function carHitsBike(v, t, h, relN) {
  if (t.mode === "ai" && (relN < -0.5 || v.vel.length() > 1.5)) toFree(t);
  const S = ploughShares(v.spec.mass);
  if (t.mode === "ai") { v.pos.x += h.nx * h.pen; v.pos.z += h.nz * h.pen; }   // a bare touch at walking pace: it holds its line
  else {
    v.pos.x += h.nx * h.pen * S.pos; v.pos.z += h.nz * h.pen * S.pos;
    t.pos.x -= h.nx * h.pen * (1 - S.pos); t.pos.z -= h.nz * h.pen * (1 - S.pos);
  }
  if (relN >= 0 || t.mode === "ai") return 0;
  const hs = -relN;
  v.vel.x -= relN * S.car * h.nx; v.vel.z -= relN * S.car * h.nz;
  _push.x = relN * S.bike * h.nx; _push.z = relN * S.bike * h.nz;
  t.vel.x += _push.x; t.vel.z += _push.z;
  const rx = h.cx - t.pos.x, rz = h.cz - t.pos.z;
  t.ang += THREE.MathUtils.clamp((rz * h.nx - rx * h.nz) * hs * 0.35, -4, 4);   // hit off-centre, it spins away
  if (!t.riderGone && hs > KNOCK_OFF) { _kd.x = -h.nx; _kd.z = -h.nz; killRider(t, _kd, hs > KNOCK_KILL, _push); }
  damageVehicle(v, crashDmg(hs, massRatio(BIKE_HIT_MASS, v.spec.mass)), h.cx, h.cz);
  damageTraffic(t, crashDmg(hs, massRatio(v.spec.mass, t.type.mass)));
  if (hs > 5) for (let i = 0; i < Math.min(10, hs); i++) spawnP(h.cx, 0.6, h.cz, rr2(-3, 3), rr2(1, 3), rr2(-3, 3), rr2(0.12, 0.3), 0.4, i % 3 ? 0x9aa0aa : 0xffb347);
  if (hs > 6 && v === car && session.mode === "drive") crime("crash");
  return hs;
}
export function updateTrafficAI(t, dt, now) {
  // a new frame (also when a check drives the cars directly): where every car is, for the conflict zones
  if (CZ.now !== now) { CZ.now = now; if (!CZ.built && NET.built) buildZones(trimAt, LANE); indexCars(traffic); }
  let desired = t.cruise * (1 - 0.18 * wet);   // drivers ease off in the rain
  if (t.stunT > 0) { t.stunT -= dt; desired = 0; }   // they hit someone: they stop
  const fx = Math.sin(t.heading), fz = Math.cos(t.heading);
  // Keep the front bumper back from the crossing even at a red light (a long body: its front, half + rad, 0.1 m short of
  // the line; every car but the bus stops 3.5 m back anyway)
  const setback = Math.min(t.len*.45, Math.max(3.5, t.type.half + t.type.rad + 0.1));
  let stopLine = Infinity;
  if (t.seg === 0) {
    const rem = t.len - t.s;
    if (t.turn && rem < 18) desired = Math.min(desired, 6.5 + rem * 0.45);
    const E = NET.edges[t.e];
    if (E.minR < 200) desired = Math.min(desired, Math.sqrt(3.4 * E.minR));   // bends: about 0.35 g sideways at most
    const ls = lightAhead(t, now);
    if (ls === 2 || (ls === 1 && rem > 7)) {
      stopLine = t.len - setback;
      desired = Math.min(desired, Math.sqrt(Math.max(0, 10 * (rem - setback))));
      if (rem < setback+.05) desired = 0;
    }
  } else if (t.turn) desired = Math.min(desired, 7);
  // obstacles ahead: cars, the player, pedestrians
  const look = 7 + t.speed * 1.3;
  let blocked = false, blockStatic = false;
  const obs = (ox, oz, latLim, gap, ohx, ohz, isStatic, vLead = 0, other) => {
    const dx = ox - t.pos.x, dz = oz - t.pos.z;
    // Measure the reaction window from the bumpers. At a crawl a bus
    // and an SUV already touch before their centres get within 7 m.
    const range = look + Math.max(0, gap - 6);
    if (Math.abs(dx) > range + 3 || Math.abs(dz) > range + 3) return;
    const ahead = dx * fx + dz * fz;
    if (ahead <= 0.5 || ahead > range) return;
    if (Math.abs(dx * fz - dz * fx) > latLim) return;
    if (ohx !== undefined && t.waitT > 3 && Math.abs(ohx * fx + ohz * fz) < 0.5) return;
    // A suddenly stopped queue can leave less than a frame of braking
    // room. Keep the follower behind the actual rear bumper on its lane.
    if (other && other.mode === "ai" && other.speed < .3 && t.seg === 0 && other.seg === 0 &&
        other.e === t.e && other.dir === t.dir && other.s > t.s) {
      const clearance = t.type.half + other.type.half + t.type.rad + other.type.rad + .1;
      stopLine = Math.min(stopLine, other.s - clearance);
    }
    desired = Math.min(desired, follow(t.speed, ahead, gap, vLead));   // stage 20.2: a time gap, matching the car ahead
    blocked = true;
    if (isStatic) blockStatic = true;
  };
  // (stage 27) a knot in a junction (cars mid-turn crawling or waiting on each other): the one stuck longest, past 8 s,
  // goes on through the slow cars in the junction that have waited less, so the knot unties instead of standing for good
  t.knotT = t.seg === 1 && t.speed < 1.5 ? (t.knotT || 0) + dt : 0;
  const knot = t.knotT > 8;
  for (const o of traffic)
    if (o !== t && o.mode !== "off" && !(knot && o.speed < 1.5 && (o.seg === 1 || (o.mode === "ai" && o.len - o.s < 3)) && (o.knotT || 0) < t.knotT)) obs(o.pos.x, o.pos.z, 1.8, 3 + o.type.half + t.type.half, Math.sin(o.heading), Math.cos(o.heading), o.mode !== "ai", o.vel.x * fx + o.vel.z * fz, o);
  // on a junction's curve the car ahead can sit outside the straight-ahead cone (the arc turns it away from the
  // follower's heading) until it's too late to stop, as can one on the next road or its own curve past a short road
  // between two junctions: follow those along the way this car will drive, as along a lane
  const rest = t.len - t.s;
  for (const o of traffic) {
    if (o === t || o.mode !== "ai") continue;
    let ahead = -1;
    if (o.seg === 1 && o.e === t.e && o.dir === t.dir && o.node === t.node && o.turn === t.turn) ahead = t.seg === 1 ? o.s - t.s : rest + o.s;   // the same curve
    else if (t.seg === 1 && o.e === t.ne && o.dir === t.ndir) ahead = rest + (o.seg === 0 ? o.s : laneLen(t.ne, t.ndir) + o.s);   // the road after it
    if (ahead <= 0) continue;
    if (knot && o.speed < 1.5 && (o.knotT || 0) < t.knotT) continue;
    const gap = 3 + o.type.half + t.type.half;
    if (ahead > look + Math.max(0, gap - 6)) continue;
    desired = Math.min(desired, follow(t.speed, ahead, gap, o.speed));
    blocked = true;
    if (o.speed < 0.3) stopLine = Math.min(stopLine, t.s + ahead - (t.type.half + o.type.half + t.type.rad + o.type.rad + 0.1));
  }
  for (const v of vehicles) obs(v.pos.x, v.pos.z, v.halfW + 0.95, 4 + t.type.half, Math.sin(v.heading), Math.cos(v.heading), v.vel.length() < 0.5, v.vel.x * fx + v.vel.z * fz);
  if (session.mode === "foot") obs(player.pos.x, player.pos.z, 1.5, 2.2 + t.type.half);
  for (const p of peds) if (p.seat === 0) obs(p.pos.x, p.pos.z, 1.5, 2.2 + t.type.half, undefined, undefined, p.state === "down");

  // stage 20.2: slow right down past a crash; hold before a junction whose way out is blocked (for up to 8 s)
  t.crashSlow = false;
  desired = slowForCrash(t, traffic, fx, fz, desired);
  if (t.seg === 0 && t.len - t.s < 24) {
    // the far side full: wait up to 20 s; a crossing car in the way: up to 6 s, a little back from the junction so a
    // car turning across the corner can get by
    // only start waiting where there's room to stop gently (about 4 m/s²); otherwise carry on through, as at amber
    const room = (back) => (t.holdT || 0) > 0 || t.speed * t.speed / 8 < t.len - t.s - back;
    t.fullT = room(setback) && junctionFull(t, traffic) ? (t.fullT || 0) + dt : 0;
    // A car already past the line owns the crossing. Even a driver
    // too close for a comfortable stop must not start another conflicting
    // arc, or the two noses can lock together in the middle of the turn.
    const conflict = junctionBusy(t, traffic);
    const occupied = conflict && traffic.some(o => o !== t && o.mode === "ai" &&
      o.node === t.node && o.seg === 1 && o.e !== t.e && o.s < o.len - 2);
    t.busyT = conflict && (occupied || room(setback)) ? (t.busyT || 0) + dt : 0;
    const full = t.fullT > 0 && t.fullT < 20, busy = occupied || (t.busyT > 0 && t.busyT < 6);
    t.holdT = full || busy ? Math.max(t.fullT, t.busyT) : 0;
    if (full || busy) {
      stopLine = Math.min(stopLine, t.len - setback);
      const rem = stopLine - t.s;
      desired = Math.min(desired, Math.sqrt(Math.max(0, 10 * rem)));
      if (rem < 0.05) desired = 0;
      blocked = true;
    }
  } else t.holdT = t.fullT = t.busyT = 0;
  // B39: a crossing, a shallow merge or a turn clipping a lane on the way ahead (traffic-conflict.js): one car through
  // at a time, never stopping inside one
  const zs = yieldZones(t, dt, stopLine, setback);
  if (zs < stopLine) {
    stopLine = zs;
    const rem = zs - t.s;
    desired = Math.min(desired, Math.sqrt(Math.max(0, 7 * rem)));
    if (rem < 0.05) desired = 0;
    blocked = true;
  }
  // pull over for a police car coming up behind with lights on
  t.yieldT = Math.max(0, (t.yieldT || 0) - dt);
  for (const v of vehicles) {
      if (!v.ai || !v.ai.active || !(v.siren || (v.kind === "police" && law.stars > 0))) continue;
      const dx = v.pos.x - t.pos.x, dz = v.pos.z - t.pos.z;
      const behind = -(dx * fx + dz * fz);
      if (behind > 0 && behind < 28 && Math.abs(dx * fz - dz * fx) < 4) { t.yieldT = 1.5; break; }
    }
  if (t.yieldT > 0) desired = Math.min(desired, 3);
  // real drivers: ~2.6 m/s² pulling away, ~5 m/s² braking, up to 9 in an emergency
  t.speed = smoothSpeed(t, desired, dt);   // stage 20.2: eased speed changes, full brakes only in an emergency
  t.brake = desired < t.speed + 0.15 && (desired < t.cruise - 0.5 || t.speed < 0.5);
  t.waitT = t.speed < 0.3 && blocked ? t.waitT + dt : 0;
  if (blockStatic && t.waitT > 2.5 && t.seg === 0 && clearToPass(t, traffic, fx, fz)) t.pass = 5;
  t.pass = Math.max(0, (t.pass || 0) - dt);
  const offT = t.pass > 0 && t.seg === 0 ? 3.2 : t.yieldT > 0 && t.seg === 0 ? -1.0 : 0;   // overtake / pull over
  t.off = (t.off || 0) + THREE.MathUtils.clamp(offT - (t.off || 0), -1.6 * dt, 1.6 * dt);
  if (t.pass > 0) desired = Math.max(desired, blocked ? 0 : 4);
  // Do not overshoot the line on the last braking frame or snap backwards
  // if a new obstruction appears while already inside the buffer.
  if (t.s+t.speed*dt >= stopLine) {
    t.s = Math.max(t.s, stopLine);
    t.speed = t.acc = 0;
    t.brake = true;
  } else t.s += t.speed * dt;
  if (t.s >= t.len) {
    if (t.seg === 0) {
      if (lightAhead(t, now) === 2 || t.holdT > 0) { t.s = t.len; t.speed = 0; t.acc = 0; t.brake = true; }
      else { const over = t.s - t.len, was = curPath(t); startTurn(t); t.s = over; stepPath(t, was); }
    } else {
      const over = t.s - t.len, was = curPath(t), p1 = t.czP1, l1 = t.czL1;
      startRoad(t, t.ne, t.ndir);
      t.s = over; t.czP1 = p1; t.czL1 = l1; stepPath(t, was);
    }
  }
  evalT(t);
  if (t.off) {   // lateral lane offset toward the driver's left
    t.pos.x += Math.cos(t.heading) * t.off;
    t.pos.z -= Math.sin(t.heading) * t.off;
    if (NEWMAP) t.pos.y = roadY(t.pos.x, t.pos.z);
  }
  t.vel.set(Math.sin(t.heading) * t.speed, 0, Math.cos(t.heading) * t.speed);
}
export function updateTrafficFree(t, dt) {
  t.freeT += dt;
  if (t.type.bike && t.riderGone) {   // a riderless bike tips over and scrapes to a stop (bike-fall.js)
    bikeSlide(t, dt);
    for (const c of nearColliders(t.pos.x, t.pos.z, 4))
      if (!(c.y0 > t.pos.y + 1.5) && (!c.bridge || c.h > t.pos.y) && circlePush(t.pos, t.vel, c, 1.0, 0.2) > 0) t.ang *= -0.5;   // (roof slabs overhead: addRoofOf)
    t.pos.x = THREE.MathUtils.clamp(t.pos.x, PLAY.x0, PLAY.x1);
    t.pos.z = THREE.MathUtils.clamp(t.pos.z, PLAY.z0, PLAY.z1);
    if (NEWMAP) t.pos.y = roadY(t.pos.x, t.pos.z);   // a fallen bike lies on the slope it slides down
    t.speed = t.vel.length(); t.brake = true;
    if (t.speed > 3 && Math.abs(t.tilt) > 1 && Math.random() < 0.6)   // sparks off the scraping side
      spawnP(t.pos.x, 0.12, t.pos.z, rr2(-1, 1), rr2(0.4, 1.2), rr2(-1, 1), rr2(0.05, 0.09), 0.25, 0xffc061);
    return;
  }
  const fx = Math.sin(t.heading), fz = Math.cos(t.heading);
  let vF = t.vel.x * fx + t.vel.z * fz;
  let vR = t.vel.x * fz - t.vel.z * fx;
  vF *= Math.exp(-0.9 * dt);
  vR *= Math.exp(-4.5 * dt);
  t.heading += t.ang * dt;
  t.ang *= Math.exp(-2.2 * dt);
  const nfx = Math.sin(t.heading), nfz = Math.cos(t.heading);
  t.vel.set(nfx * vF + nfz * vR, 0, nfz * vF - nfx * vR);
  t.pos.addScaledVector(t.vel, dt);
  for (const c of nearColliders(t.pos.x, t.pos.z, 4))
    if (!(c.y0 > t.pos.y + 1.5) && (!c.bridge || c.h > t.pos.y) && circlePush(t.pos, t.vel, c, 1.25, 0.3) > 0) t.ang *= -0.6;
  t.pos.x = THREE.MathUtils.clamp(t.pos.x, PLAY.x0, PLAY.x1);
  t.pos.z = THREE.MathUtils.clamp(t.pos.z, PLAY.z0, PLAY.z1);
  if (NEWMAP) t.pos.y = roadY(t.pos.x, t.pos.z);   // knocked loose, it stays on the hill it slides on (was left at its old height)
  t.speed = t.vel.length();
  t.brake = true;
  // shed sideways tire smoke while sliding
  if (Math.abs(vR) > 4 && Math.random() < 0.5)
    spawnP(t.pos.x, 0.3, t.pos.z, rr2(-1, 1), rr2(0.6, 1.5), rr2(-1, 1),
      rr2(0.5, 0.9), 0.8, 0xd8d9de);
}
// stage 20.2: a car knocked loose that comes to rest, still driveable and by its lane, drives on after a few seconds
// (not while your car is touching it, and only a small nudge back into the lane if anyone could see it)
function rejoinRoad(t, dt) {
  t.stillT = t.speed < 0.4 ? (t.stillT || 0) + dt : 0;
  if (t.stillT < 4 || t.freeT < 4) return;
  for (const v of vehicles) if (Math.abs(v.pos.x - t.pos.x) < 7 && Math.abs(v.pos.z - t.pos.z) < 7 && Math.hypot(v.pos.x - t.pos.x, v.pos.z - t.pos.z) < 6.5) return;
  if (session.mode === "foot" && Math.hypot(player.pos.x - t.pos.x, player.pos.z - t.pos.z) < 4) return;
  const r = tryRejoin(t, inView(t.pos.x, t.pos.z, 120));
  if (!r) { t.stillT = 0; return; }   // look again in 4 s
  startRoad(t, r.e, r.dir);
  if (r.sd - t.s0 < 0 || r.sd - t.s0 > t.len - 0.5) { t.stillT = 0; return; }   // in a junction: wait to be recycled
  t.s = r.sd - t.s0;
  t.mode = "ai"; t.speed = 0; t.acc = 0; t.waitT = 0; t.stunT = 0; t.pass = 0; t.yieldT = 0; t.stillT = 0; t.ang = 0;
  evalT(t);
  t.off = r.off;   // eases back to 0 (into the lane) as it pulls away
  t.pos.x += Math.cos(t.heading) * t.off; t.pos.z -= Math.sin(t.heading) * t.off;
  t.vel.set(0, 0, 0);
  TLIFE.stats.rejoin++;
}
export function updateTraffic(dt, now) {
  focusPos.copy(session.mode === "foot" ? player.pos : car.pos);
  if (onTrackPos(focusPos.x, focusPos.z)) focusPos.set(RACE.ring.x - 20, 0, RACE.ring.z);
  camFwd.set(camState.look.x - camState.pos.x, 0, camState.look.z - camState.pos.z).normalize();
  if (isGuest()) { guestTraffic(dt); return; }   // the host runs the traffic; we just draw it
  netAnchors(spawnAnchors);
  for (const t of traffic) {
    if (t.mode === "off") { spawnTraffic(t, 90, 190, true); continue; }
    const far = minAnchorDist(t.pos.x, t.pos.z);
    const stale = t.mode === "free" && t.freeT > 30 && far > 70 && !inView(t.pos.x, t.pos.z, 200);
    if (far > 215 || stale) { spawnTraffic(t, 90, 190, true); continue; }
    t.stuckT = t.mode === "ai" && t.speed < 0.3 ? (t.stuckT || 0) + dt : 0;
    if (stuckForGood(t, far, inView(t.pos.x, t.pos.z, 200))) { TLIFE.stats.recycle++; spawnTraffic(t, 90, 190, true, t.pos.x, t.pos.z); continue; }   // stage 20.2 (not back into the same jam: B39)
    if (t.mode === "free") rejoinRoad(t, dt);
    trafficFx(t, dt);
    if (t.mode === "ai") updateTrafficAI(t, dt, now);
    else updateTrafficFree(t, dt);
  }
  // your vehicles (driven or parked) vs traffic
  for (const v of vehicles)
    for (const t of traffic) {
      // (by height difference, not sea level: on the new map's hills every road is well above 2.5 m; his report, Dec 15)
      if (t.mode === "off" || Math.abs(v.pos.y - t.pos.y) > 2.5) continue;
      if (Math.abs(t.pos.x - v.pos.x) > 8 || Math.abs(t.pos.z - v.pos.z) > 8) continue;
      const h = pairHit(v.pos.x, v.pos.z, v.heading, v.half, t.pos.x, t.pos.z, t.heading, t.type.half, v.rad, t.type.rad);
      if (!h) continue;
      const relN = (v.vel.x - t.vel.x) * h.nx + (v.vel.z - t.vel.z) * h.nz;
      if (t.type.bike && !v.isBike) { carHitsBike(v, t, h, relN); continue; }   // a car ploughs through a bike, no bounce
      if (t.mode === "ai" && (relN < -2.2 || v.vel.length() > 5)) toFree(t);
      if (t.mode === "ai") {
        v.pos.x += h.nx * h.pen; v.pos.z += h.nz * h.pen;
        if (relN < 0) { v.vel.x -= relN * h.nx * 1.2; v.vel.z -= relN * h.nz * 1.2; }
        continue;
      }
      v.pos.x += h.nx * h.pen * 0.5; v.pos.z += h.nz * h.pen * 0.5;
      t.pos.x -= h.nx * h.pen * 0.5; t.pos.z -= h.nz * h.pen * 0.5;
      const hs = impulse(v.vel, v.spec.mass, t, h, true);
      if (v.isBike && hs > 6) v.bail = true;
      if (t.type.bike && !t.riderGone && hs > 5) { _kd.x = -h.nx; _kd.z = -h.nz; killRider(t, _kd, hs > 12); }   // a hard hit knocks the rider off
      damageVehicle(v, crashDmg(hs, massRatio(t.type.mass, v.spec.mass)), h.cx, h.cz);
      damageTraffic(t, crashDmg(hs, massRatio(v.spec.mass, t.type.mass)));
      if (hs > 6 && v === car && session.mode === "drive") crime("crash");
    }
  // pile-ups: a sliding car knocks others loose
  for (let a = 0; a < traffic.length; a++) {
    const A = traffic[a];
    if (A.mode === "off") continue;
    for (let b = a + 1; b < traffic.length; b++) {
      const B = traffic[b];
      if (B.mode === "off" || (A.mode === "ai" && B.mode === "ai")) continue;
      if (Math.abs(A.pos.x - B.pos.x) > 7 || Math.abs(A.pos.z - B.pos.z) > 7) continue;
      const h = pairHit(A.pos.x, A.pos.z, A.heading, A.type.half, B.pos.x, B.pos.z, B.heading, B.type.half, A.type.rad, B.type.rad);
      if (!h) continue;
      const relN = (A.vel.x - B.vel.x) * h.nx + (A.vel.z - B.vel.z) * h.nz;
      if (relN < -1.5) { toFree(A); toFree(B); }
      const ma = A.mode === "free" ? 0.5 : 0, mb = B.mode === "free" ? 0.5 : 0;
      A.pos.x += h.nx * h.pen * ma; A.pos.z += h.nz * h.pen * ma;
      B.pos.x -= h.nx * h.pen * mb; B.pos.z -= h.nz * h.pen * mb;
      if (A.mode === "free" && B.mode === "free") {
        const hs = impulse(A.vel, A.type.mass, B, h, true);
        damageTraffic(A, crashDmg(hs, massRatio(B.type.mass, A.type.mass)));
        damageTraffic(B, crashDmg(hs, massRatio(A.type.mass, B.type.mass)));
      }
    }
  }
}
export function tPart(mesh, idx, x, y, z, rx, ry, sx, sy, sz) {
  _tq2.setFromEuler(_te.set(rx, ry, 0));
  _tp.set(x, y, z); _ts.set(sx, sy, sz);
  _tl.compose(_tp, _tq2, _ts);
  mesh.setMatrixAt(idx, _tl.premultiply(_tm));
}
// Past street-view detail range a rim is only a few pixels wide. Draw
// its hub and tyre as one closed, vertex-coloured wheel with the same axle.
function simpleWheel() {
  const profile = [[0,-.5],[.3,-.5],[.34,-.5],[.5,-.42],[.5,.42],[.34,.5],[.3,.5],[0,.5]];
  const g = new THREE.LatheGeometry(profile.map(([r,x]) => new THREE.Vector2(r,x)), 12);
  const rgb = [], tyre = new THREE.Color(0x141518), hub = new THREE.Color(0x81858b);
  for (let i = 0; i < g.attributes.position.count; i++) {
    const c = profile[i % profile.length][0] <= .3 ? hub : tyre;
    rgb.push(c.r, c.g, c.b);
  }
  g.setAttribute("color", new THREE.Float32BufferAttribute(rgb, 3));
  return g.rotateZ(Math.PI / 2);
}

export function renderTraffic(dt) {
  let nearCount = 0, farCount = 0;
  for (const key in TSHAPE) SHAPE_N[key] = 0;
  for (const key in HEAVY) HEAVY_N[key] = 0;
  glassBegin();   // stage 15.5b: traffic windows break (traffic-glass.js draws the glass)
  for (const t of traffic) {
    const k = t.idx;
    if (t.mode === "off") {
      _tm.makeScale(0, 0, 0);
      for (const [m, n] of [[tBody, 1], [tUp, 1], [tSign, 1], [tCab, 1], [tBeam, 1], [tHelm, 1], [tGlass, 3], [tHead, 2], [tTail, 2], [tWin, 1], [tRoof, 1], [tDrv, 1], [tDHd, 1]])
        for (let q = 0; q < n; q++) m.setMatrixAt(k * n + q, _tm);
      continue;   // shaped bodies are packed per frame below, so a parked-off slot simply isn't written

    }
    const ty = t.type, b = ty.body, u = ty.up;
    // body lean into turns (bikes really lean) / braking dive for weight
    const turning = t.mode === "ai" && t.seg === 1 && t.turn !== 0;
    const dirSign = t.turn > 0 ? 1 : -1;
    const lean = ty.bike && t.riderGone ? 1.4 : turning ? dirSign * (ty.bike ? -0.32 : 0.04) : 0;   // a riderless bike lies on its side
    t.tilt += (lean - t.tilt) * Math.min(1, 6 * dt);
    _tp.set(t.pos.x, NEWMAP ? t.pos.y : 0, t.pos.z);
    // stage 27: on the new map's slopes the body follows the road's grade (nose up climbing)
    const grade = NEWMAP ? Math.atan((roadY(t.pos.x + Math.sin(t.heading) * 2, t.pos.z + Math.cos(t.heading) * 2) - roadY(t.pos.x - Math.sin(t.heading) * 2, t.pos.z - Math.cos(t.heading) * 2)) / 4) : 0;
    _tq.setFromEuler(_te.set((t.brake && t.speed > 1 ? 0.025 : 0) - grade, t.heading, t.tilt, "YXZ"));
    _tm.compose(_tp, _tq, ONE);
    const sk = shapeKey(ty);
    if (sk) {   // packed: each shape draws only the cars that use it (instance j), not all TRAFFIC slots
      const j = SHAPE_N[sk]++, S = TSHAPE[sk], c = SHAPE_COL[k] || WHITE_COL;
      for (const part of TPARTS) if (S[part]) S[part].setMatrixAt(j, _tm);
      glassPut(S, t, _tm);
      S.body.setColorAt(j, c); if (S.roof) S.roof.setColorAt(j, c);
      if (S.tail) S.tail.setColorAt(j, t.brake ? TAIL_ON : TAIL_OFF);
    }
    const hv = HEAVY[ty.name];
    if (hv) {   // packed like the shaped cars; the paint colour is the slot's tBody colour
      const j = HEAVY_N[ty.name]++;
      for (const part of HEAVY_PARTS) if (hv[part]) hv[part].setMatrixAt(j, _tm);
      glassPut(hv, t, _tm);
      if (tBody.instanceColor) tBody.getColorAt(k, _hc); else _hc.setHex(0xffffff);
      hv.paint.setColorAt(j, _hc);
      if (hv.on) hv.tail.setColorAt(j, t.brake ? TAIL_ON : TAIL_OFF);
    }
    if (sk || hv) tPart(tBody, k, 0, -9, 0, 0, 0, 0, 0, 0);
    else tPart(tBody, k, 0, b[3], 0, 0, 0, b[0], b[1], b[2]);
    const see = SEE_THRU[ty.name];
    if (see) {   // see-through cabin, painted roof, someone at the wheel (left seat)
      tPart(tUp, k, 0, -9, 0, 0, 0, 0, 0, 0);
      tPart(tWin, k, 0, -9, 0, 0, 0, 0, 0, 0);     // the shaped glasshouse + roof take over
      tPart(tRoof, k, 0, -9, 0, 0, 0, 0, 0, 0);
      const { dx, dz, hy } = driverSpot(ty), dead = t.driverDead;
      tPart(tDrv, k, dx, hy - 0.36, dz - (dead ? 0.05 : 0), dead ? 0.55 : 0, 0, 0.4, 0.46, 0.28);
      tPart(tDHd, k, dx + (dead ? 0.05 : 0), dead ? hy - 0.16 : hy, dz + (dead ? 0.2 : -0.02), 0, 0, 0.21, 0.25, 0.23);
    } else {
      if ((ty.bike && t.riderGone) || sk || (hv && !ty.bike)) tPart(tUp, k, 0, -9, 0, 0, 0, 0, 0, 0);
      else tPart(tUp, k, 0, u[3], u[4], 0, 0, u[0], u[1], u[2]);
      for (const m of [tWin, tRoof, tDrv, tDHd]) tPart(m, k, 0, -9, 0, 0, 0, 0, 0, 0);
    }
    const NS = sk && TSHAPE[sk].on ? TSHAPE[sk] : hv && hv.on ? hv : null;   // wearing the Blender-made body
    if (ty.taxi) tPart(tSign, k, 0, u[3] + u[1] / 2 + 0.12 + (NS ? NS.signLift : 0), u[4], 0, 0, 0.6, 0.22, 0.3);
    else tPart(tSign, k, 0, -9, 0, 0, 0, 0, 0, 0);
    if (ty.box && !hv) tPart(tCab, k, 0, TRUCK_CAB[3], TRUCK_CAB[4], 0, 0, TRUCK_CAB[0], TRUCK_CAB[1], TRUCK_CAB[2]);
    else tPart(tCab, k, 0, -9, 0, 0, 0, 0, 0, 0);
    if (ty.bike && !t.riderGone) tPart(tHelm, k, 0, 1.78, -0.1, 0, 0, 0.34, 0.36, 0.38);
    else tPart(tHelm, k, 0, -9, 0, 0, 0, 0, 0, 0);
    for (let q = 0; q < 3; q++) {
      const g = ty.glass && ty.glass[q];
      if (g && !glassBoxGone(t, g)) tPart(tGlass, k * 3 + q, 0, g[3], g[4], 0, 0, g[0], g[1], g[2]);
      else tPart(tGlass, k * 3 + q, 0, -9, 0, 0, 0, 0, 0, 0);
    }
    tPart(tBeam, k, 0, b[3] + 0.05, b[2] / 2, 0.055, 0, ty.bike ? 0.7 : 1.3, 1, 1);
    t.wheel += (t.speed / ty.wr) * dt;
    const wx = NS ? NS.neu.wheelX : ty.wx ?? b[0] / 2 - 0.06, wz = ty.wz ?? b[2] / 2 - 0.85;
    const ww = ty.bike ? 0.14 : NS ? 0.26 * NS.neu.tyreW : 0.26;
    // Separate thresholds keep a car near the boundary from flickering.
    const distance2 = camera.position.distanceToSquared(t.pos);
    t.farWheels = distance2 > (t.farWheels ? 64 * 64 : 76 * 76);
    for (const sx of [-1, 1]) {
      if (ty.bike && sx > 0) continue;
      for (const sz of [-1, 1]) {
        if (t.farWheels) {
          tPart(farWheels, farCount++, sx * wx, ty.wr, sz * wz, t.wheel, 0, ww, ty.wr * 2, ty.wr * 2);
        } else {
          tPart(tRim, nearCount, sx * wx, ty.wr, sz * wz, t.wheel, 0, ww * 1.04, ty.wr * 2, ty.wr * 2);
          tPart(tWheel, nearCount++, sx * wx, ty.wr, sz * wz, t.wheel, 0, ww, ty.wr * 2, ty.wr * 2);
        }
      }
    }
    const lx = ty.lampX ?? 0.6;
    for (let q = 0; q < 2; q++) {
      const sx = q ? lx : -lx;
      if ((ty.bike && q) || NS) {   // (the Blender body has its own lamps, tail lamps lit per car through S.tail)
        tPart(tHead, k * 2 + q, 0, -9, 0, 0, 0, 0, 0, 0);
        tPart(tTail, k * 2 + q, 0, -9, 0, 0, 0, 0, 0, 0);
        continue;
      }
      const sh = ty.taxi ? TTYPES[0].shape : ty.shape;
      if (sh) {   // slim lamps set into the shaped nose and tail
        tPart(tHead, k * 2 + q, sx, sh.lampY, sh.L + 0.012, 0, 0, 1.15, 0.6, 1);
        tPart(tTail, k * 2 + q, sx, sh.lampY, -sh.L - 0.012, 0, Math.PI, 1.15, 0.65, 1);
      } else {
        tPart(tHead, k * 2 + q, sx, ty.bike ? 0.92 : b[3] + 0.06, ty.bike ? 0.99 : b[2] / 2 + 0.012, 0, 0, ty.bike ? 0.42 : 1, ty.bike ? 0.55 : 1, 1);   // (bike: in the nose fairing and
        tPart(tTail, k * 2 + q, sx, ty.bike ? 0.88 : b[3] + 0.08, ty.bike ? -1.11 : -b[2] / 2 - 0.012, 0, Math.PI, ty.bike ? 0.42 : 1, ty.bike ? 0.55 : 1, 1);   //  under the tail, stage 12)
      }
      tTail.setColorAt(k * 2 + q, t.brake ? TAIL_ON : TAIL_OFF);
    }
  }
  tWheel.count = tRim.count = nearCount;
  farWheels.count = farCount;
  farWheels.instanceMatrix.needsUpdate = farCount > 0;
  for (const im of [tBody, tUp, tWheel, tRim, tHead, tTail, tSign, tCab, tBeam, tGlass, tHelm, tWin, tRoof, tDrv, tDHd]) im.instanceMatrix.needsUpdate = true;
  for (const key in TSHAPE) {
    const S = TSHAPE[key], cnt = SHAPE_N[key];
    for (const part of TPARTS) if (S[part]) { S[part].count = cnt; S[part].visible = cnt > 0; S[part].instanceMatrix.needsUpdate = true; }
    for (const part of ["body", "roof", "tail"]) if (S[part] && S[part].instanceColor) S[part].instanceColor.needsUpdate = true;
  }
  for (const key in HEAVY) {
    const H = HEAVY[key], cnt = HEAVY_N[key];
    for (const part of HEAVY_PARTS) if (H[part]) { H[part].count = cnt; H[part].visible = cnt > 0; H[part].instanceMatrix.needsUpdate = true; }
    if (H.paint.instanceColor) H.paint.instanceColor.needsUpdate = true;
    if (H.on && H.tail.instanceColor) H.tail.instanceColor.needsUpdate = true;
  }
  if (tTail.instanceColor) tTail.instanceColor.needsUpdate = true;
  glassEnd();
  tHead.material.color.setScalar(1 + 2.2 * lightsOn);   // headlights flare at night
  lampGlowMat.color.setScalar(0.75 + 0.7 * lightsOn);   // tail-lamp lenses and light bars glow brighter after dark
  tBeam.material.opacity = 0.09 * lightsOn;
  tBeam.visible = lightsOn > 0.02;
}

// Settings > Graphics > Car model: the Blender-made traffic bodies ("new") or the code-built ones ("classic")
export function syncTrafficModels(mode) {
  if (!TSHAPE || mode === syncTrafficModels.last) return;
  syncTrafficModels.last = mode;
  const on = mode !== "classic";
  for (const key in TSHAPE) {
    const S = TSHAPE[key];
    if (!S.neu) continue;
    S.on = on;
    for (const part in S.classic) if (S[part]) S[part].geometry = (on ? S.neu[part] : S.classic[part]) || EMPTY_GEO;
  }
  for (const key in HEAVY) {
    const H = HEAVY[key];
    if (!H.neu) continue;
    H.on = on;
    for (const part in H.classic) if (H[part]) H[part].geometry = (on ? H.neu[part] : H.classic[part]) || EMPTY_GEO;
  }
}
// where a traffic car's driver sits (head centre height hy); scripts/check-seat-fit.mjs checks it stays inside
export function driverSpot(ty) {
  // The packed four-door cabins taper inward above the belt line.
  if (ty.name === "luxury") return { dx: .36, dz: .08, hy: 1.19 };
  if (ty.name === "trail") return { dx: .38, dz: .04, hy: 1.41 };
  const b = ty.body, u = ty.up, sy = b[3] + b[1] / 2;
  return { dx: u[0] * 0.24, dz: u[4] + u[2] * 0.08, hy: Math.min(sy + 0.56, u[3] + u[1] / 2 - (ty.name === "super" ? 0.27 : 0.19)) };   // head clear of the roof
}
export function init() {
  /* =====================================================================
     TRAFFIC — instanced cars on the road grid, lanes + bezier turns,
     obeying signals, braking for obstacles, crashing into free physics.
     Population is recycled around the player (GTA-style ambient spawn).
     ===================================================================== */
  DIRV = [[0, 1], [1, 0], [0, -1], [-1, 0]];
  DIRH = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
  LANE = 2.6, STOPD = ROAD / 2 + 3.4;
  inGrid = (i) => i >= 0 && i <= N;
  laneX = (d) => -Math.cos(DIRH[d]) * LANE;
 // driver's right side
  laneZ = (d) => Math.sin(DIRH[d]) * LANE;
  TCOLS = [0xe6e6e3, 0xe6e6e3, 0x16171b, 0x16171b, 0xa7abb2, 0x5a5f68,
    0x9e1c22, 0x1f3d7a, 0x234c3a, 0xbfae92, 0x6a2a4a, 0x2c6f8a];
  // body [w,h,l,y], up [w,h,l,y,z]; glass = extra dark-glass boxes; wx/wz override axle placement
  TTYPES = [
    { name: "sedan", body: [1.84, 0.55, 4.2, 0.56], up: [1.58, 0.5, 2.0, 1.07, -0.2], wr: 0.36, half: 1.2, mass: 1.0, weight: 0.24 },
    { name: "suv", body: [1.96, 0.78, 4.6, 0.68], up: [1.82, 0.66, 2.7, 1.38, -0.45], wr: 0.42, half: 1.35, mass: 1.35, weight: 0.13 },
    { name: "truck", body: [2.1, 0.72, 5.6, 0.62], up: [2.14, 1.9, 3.6, 1.95, -0.95], wr: 0.44, half: 1.8, mass: 2.3, weight: 0.07, box: true,
      glass: [[2.04, 0.5, 0.9, 1.9, 1.85], [1.8, 0.55, 0.05, 1.9, 2.56]] },
    { name: "taxi", body: [1.84, 0.55, 4.2, 0.56], up: [1.58, 0.5, 2.0, 1.07, -0.2], wr: 0.36, half: 1.2, mass: 1.0, weight: 0.09, taxi: true },
    { name: "super", body: [1.98, 0.42, 4.45, 0.5], up: [1.5, 0.36, 1.75, 0.89, -0.4], wr: 0.36, half: 1.25, mass: 0.95, weight: 0.05,
      cols: [0xd81b1b, 0xffc400, 0xff6a00, 0x7cff3a, 0xf4f4f4, 0x1a1a1a, 0x00b4ff, 0xff3fd2] },
    { name: "van", body: [1.96, 0.85, 4.9, 0.72], up: [1.92, 0.95, 3.7, 1.62, -0.55], upPaint: true, wr: 0.4, half: 1.45, mass: 1.6, weight: 0.1,
      glass: [[1.97, 0.42, 2.85, 1.74, -0.72]] },
    { name: "bus", body: [2.5, 0.95, 11, 0.78], up: [2.5, 1.75, 11, 2.13, 0], upPaint: true, wr: 0.5, half: 4.6, mass: 4.5, weight: 0.05,
      glass: [[2.53, 0.75, 9.4, 2.25, -0.4], [2.3, 0.95, 0.05, 2.1, 5.51]], cols: [0xf2b531, 0xd9452b, 0x2a7bd4, 0xeaeaea], lampX: 0.95, wz: 3.6 },
    { name: "bike", body: [0.34, 0.42, 1.95, 0.62], up: [0.44, 0.62, 0.32, 1.3, -0.12], wr: 0.34, half: 0.7, mass: 0.35, weight: 0.13,
      bike: true, wx: 0, wz: 0.68, lampX: 0, glass: [[0.42, 0.42, 0.62, 0.92, -0.02]] },
    // stage 15.4: the muscle car and the pickup (CC0 models, car-model.js); sizes and axles from the models;
    // twoDoor: [front edge z, length] of the model's one door a side, and the z the front seat sits at; seatX: how far
    // off the middle the front seats are (the pickup's cab is narrow)
    { name: "muscle", body: [1.9, 0.6, 4.7, 0.62], up: [1.6, 0.43, 2.1, 1.16, -0.45], wr: 0.336, half: 1.3, mass: 1.15, weight: 0.04, wz: 1.355, twoDoor: [0.627, 1.21, -0.38],
      cols: [0xd2461a, 0x16171b, 0x9e1c22, 0x1f3d7a, 0xf2c200, 0x234c3a, 0xe6e6e3, 0x5a5f68] },
    { name: "pickup", body: [1.82, 0.72, 5.5, 0.7], up: [1.7, 0.48, 1.5, 1.28, 0.15], wr: 0.334, half: 1.6, mass: 1.4, weight: 0.04, wz: 1.537, twoDoor: [0.817, 1.146, -0.02], seatX: 0.36,
      cols: [0x1c2a52, 0xe6e6e3, 0x8a1c1c, 0x16171b, 0x5a5f68, 0x3e5a3a, 0xbfae92, 0xa7abb2] },
    // Append so existing traffic model indices stay stable for network peers.
    { name: "luxury", body: [1.99, .68, 5.06, .64], up: [1.64,.57,2.48,1.23,-.2], wr: .357, half: 1.49, mass: 1.24, weight: .03, wz: 1.495,
      hinges: [.874, -.107], cols: [0x142139,0x15161a,0x544e4b,0xd9d4cb,0x481f2b] },
    { name: "trail", body: [2.09,.84,4.81,.75], up: [1.84,.65,2.76,1.47,-.33], wr: .375, half: 1.44, mass: 1.48, weight: .03, wz: 1.389,
      hinges: [.762, -.096], cols: [0x344734,0x944723,0xbca17a,0x27272a,0x3d5267] },
  ];
  for (const ty of TTYPES) ty.rad = ty.body[0] / 2 + 0.03;
  JACKETS = [0x1a1a1f, 0x3a2a20, 0x2a3550, 0x5a1a1a, 0x2a2a2a];
  HELMETS = [0xe8e8e8, 0xd81b1b, 0x1a1a1a, 0xffc400, 0x2a7bd4, 0x7cff3a];
  TRAFFIC = 24;
  traffic = [];
  tWinMatS = new THREE.MeshStandardMaterial({ color: 0x0f151d, metalness: 0.6, roughness: 0.04, transparent: true, opacity: 0.8, depthWrite: false, envMapIntensity: 1.5 });
  tGlassMatV = new THREE.MeshStandardMaterial({ color: 0x10151f, metalness: 0.85, roughness: 0.12, envMapIntensity: 1.1 });
  tBody = new THREE.InstancedMesh(unitBox, new THREE.MeshStandardMaterial({
    color: 0xffffff, metalness: 0.6, roughness: 0.3, envMapIntensity: 0.9,
  }), TRAFFIC);
  tUp = new THREE.InstancedMesh(unitBox, new THREE.MeshStandardMaterial({
    color: 0xffffff, metalness: 0.5, roughness: 0.22, envMapIntensity: 1.0,
  }), TRAFFIC);
  farWheels = new THREE.InstancedMesh(simpleWheel(),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8 }), TRAFFIC * 4);
  farWheels.count = 0;
  tWheelGeo = tyreLathe(0.5, 1);
  tWheel = new THREE.InstancedMesh(tWheelGeo,
    new THREE.MeshStandardMaterial({ color: 0x141518, roughness: 0.85 }), TRAFFIC * 4);
  tHead = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.36, 0.14),
    new THREE.MeshBasicMaterial({ color: 0xfff1c9 }), TRAFFIC * 2);
  tTail = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.4, 0.13),
    new THREE.MeshBasicMaterial({ color: 0xffffff }), TRAFFIC * 2);
  tSign = new THREE.InstancedMesh(unitBox,
    new THREE.MeshBasicMaterial({ color: 0xffe9a0 }), TRAFFIC);
 // taxi roof sign
  tCab = new THREE.InstancedMesh(unitBox, tBody.material, TRAFFIC);
 // truck cabs
  tBeam = new THREE.InstancedMesh(coneGeo, new THREE.MeshBasicMaterial({
    color: 0xffd9a0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide,
  }), TRAFFIC);
                                                          // night headlight beams
  SEE_THRU = { sedan: 1, suv: 1, taxi: 1, super: 1, muscle: 1, pickup: 1, luxury: 1, trail: 1 };
  // shaped bodies for the common types (one instanced set per shape; index = traffic slot)
  tPaintMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0.55, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.1 });
  tTrimMat = new THREE.MeshStandardMaterial({ color: 0x17191f, metalness: 0, roughness: 0.62 });
  TSHAPE = {};
  for (const key of ["sedan", "suv", "super", "van", "muscle", "pickup", "luxury", "trail"]) {
    const ty = TTYPES.find((t) => t.name === key);
    const shp = carShape(key, { ...ty, wz: ty.wz ?? ty.body[2] / 2 - 0.85, oneBox: key === "van", rails: key === "suv" || key === "trail", twinPipe: key === "super", rake: key === "super" ? 2.0 : key === "suv" ? 0.9 : key === "van" ? 0.5 : 1.25, rear: key === "suv" ? 0.25 : key === "super" ? 1.3 : 0.8 });
    ty.shape = shp;
    const mk = (geo, mat, colored) => { if (!geo) return null; const m = new THREE.InstancedMesh(geo, mat, TRAFFIC); m.frustumCulled = false; m.castShadow = true; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); if (colored) m.setColorAt(0, _wc.setHex(0xffffff)); scene.add(m); return m; };
    TSHAPE[key] = { body: mk(shp.body, tPaintMat, true), roof: mk(shp.roof, tPaintMat, true), glass: mk(shp.glass, key === "van" ? tGlassMatV : tWinMatS, false), trim: mk(shp.liner ? mergeGeos([shp.trim, shp.liner]) : shp.trim, tTrimMat, false),
      chrome: mk(shp.chrome, chromeMat2, false), plate: mk(shp.plate, plateMat, false), blob: mk(shp.blob, blobMat, false), glow: mk(shp.glow, lampGlowMat, false) };
    if (TSHAPE[key].glow) TSHAPE[key].glow.castShadow = false;
    TSHAPE[key].blob.castShadow = false; TSHAPE[key].plate.castShadow = false; TSHAPE[key].blob.renderOrder = 1;
    if (MODEL_OF[key]) {   // the Blender-made body (car-model.js): its parts swap in for the code-built ones (syncTrafficModels)
      const S = TSHAPE[key], N = trafficParts(MODEL_OF[key]);
      if (!S.glow) S.glow = mk(EMPTY_GEO, lampGlowMat, false);
      S.head = mk(EMPTY_GEO, tHead.material, false);
      S.tail = mk(EMPTY_GEO, tTail.material, true); S.tail.castShadow = false;
      S.glow.castShadow = false; S.glass.renderOrder = 2;
      S.classic = {}; for (const part of ["body", "roof", "glass", "trim", "chrome", "plate", "glow", "head", "tail"]) S.classic[part] = S[part] ? S[part].geometry : EMPTY_GEO;
      S.neu = { ...N, roof: EMPTY_GEO };
      // the taxi sign rides on the new roof (its classic height is on the code-built roof)
      const zt = ty.up[4];
      S.signLift = topAt([N.body], 0, zt) - topAt([shp.roof || shp.body], 0, zt);
      if (!Number.isFinite(S.signLift)) S.signLift = 0;
    }
  }
  TPARTS = ["body", "roof", "glass", "trim", "chrome", "plate", "blob", "glow", "head", "tail"];
  for (const key of ["truck", "bus", "bike"]) {   // rounded bodies and the detail kit from heavy-detail.js (stage 12)
    const ty = TTYPES.find((t) => t.name === key), G = heavyTrafficGeos(key, ty), H = (HEAVY[key] = {});
    for (const part of HEAVY_PARTS) {
      if (!G[part]) continue;
      const m = new THREE.InstancedMesh(G[part], part === "paint" ? tBody.material : G.mats[part], TRAFFIC);
      if (part === "paint") m.setColorAt(0, _wc.setHex(0xffffff));   // (before count = 0: the colour buffer is sized by count)
      m.frustumCulled = false; m.castShadow = part !== "glow" && part !== "glass"; if (part === "glass") m.renderOrder = 2; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.visible = false;
      scene.add(m); H[part] = m;
    }
    if (MODEL_OF[key]) {   // the Blender-made truck and bus (car-model.js), swapped in like the shaped cars' parts
      const N = trafficParts(MODEL_OF[key]);
      const mk = (part, mat, coloured) => {
        const m = new THREE.InstancedMesh(EMPTY_GEO, mat, TRAFFIC);
        if (coloured) m.setColorAt(0, _wc.setHex(0xffffff));
        m.frustumCulled = false; m.castShadow = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.visible = false;
        scene.add(m); H[part] = m;
      };
      for (const part of ["cargo", "trim", "chrome", "glow", "glass"]) if (!H[part]) mk(part, G.mats[part], false);
      mk("plate", plateMat, false); mk("head", tHead.material, false); mk("tail", tTail.material, true);
      for (const part of ["cargo", "trim", "chrome"]) H[part].castShadow = true;
      H.glass.renderOrder = 2;
      H.classic = {}; for (const part of HEAVY_PARTS) H.classic[part] = H[part] ? H[part].geometry : EMPTY_GEO;
      H.neu = { paint: N.body, cargo: N.cargo, trim: N.trim, chrome: N.chrome, light: EMPTY_GEO, glow: N.glow, glass: N.glass, plate: N.plate, head: N.head, tail: N.tail, wheelX: N.wheelX, tyreW: N.tyreW };
    }
  }
  shapeKey = (ty) => (ty.taxi ? "sedan" : TSHAPE[ty.name] ? ty.name : null);
  initTrafficGlass(TSHAPE, HEAVY);   // stage 15.5b: each glass mesh is cut into four breakable zones
  tRim = new THREE.InstancedMesh(rimGeo, new THREE.MeshStandardMaterial({ color: 0xc4c8d0, metalness: 0.9, roughness: 0.28, vertexColors: true }), TRAFFIC * 4);
  tRim.frustumCulled = false;
 tRim.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
 scene.add(tRim);
  tWin = new THREE.InstancedMesh(unitBox, new THREE.MeshStandardMaterial({
    color: 0x0d1a26, metalness: 0.6, roughness: 0.06, transparent: true, opacity: 0.34, depthWrite: false, envMapIntensity: 1.2,
  }), TRAFFIC);
  tRoof = new THREE.InstancedMesh(unitBox, new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.6, roughness: 0.3 }), TRAFFIC);
  tDrv = new THREE.InstancedMesh(unitBox, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }), TRAFFIC);
  tDHd = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 10, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }), TRAFFIC);
  tRoof.castShadow = true;
  for (const m of [tWin, tRoof, tDrv, tDHd]) { m.frustumCulled = false; scene.add(m); }
  tWin.renderOrder = 2;
  tGlass = new THREE.InstancedMesh(unitBox, new THREE.MeshStandardMaterial({
    color: 0x10151f, metalness: 0.85, roughness: 0.15, envMapIntensity: 1.1,
  }), TRAFFIC * 3);
                                                       // windows / bike rider legs
  tHelm = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 12, 9),
    new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.4, roughness: 0.25 }), TRAFFIC);
 // bike helmets
  tBody.castShadow = tUp.castShadow = tCab.castShadow = tHelm.castShadow = true;
  for (const im of [tBody, tUp, tWheel, farWheels, tHead, tTail, tSign, tCab, tBeam, tGlass, tHelm]) {
    im.frustumCulled = false;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(im);
  }
  focusPos = new THREE.Vector3();
  spawnAnchors = [focusPos];
  camFwd = new THREE.Vector3();
  rr2 = (a, b) => a + Math.random() * (b - a);
  for (let k = 0; k < TRAFFIC; k++)
    traffic.push({
      idx: k, pos: new THREE.Vector3(0, -50, 0), heading: 0, speed: 0, cruise: 13, mode: "off",
      p0: new THREE.Vector3(), p1: new THREE.Vector3(), p2: new THREE.Vector3(),
      vel: new THREE.Vector3(), seg: 0, s: 0, len: 1, d: 0, nd: 0, i: 0, j: 0, pi: 0, pj: 0,
      wheel: 0, brake: false, waitT: 0, freeT: 0, ang: 0, type: TTYPES[0], col: 0xffffff,
      czP1: null, czP2: null, czL1: 0, czL2: 0, czWaitT: 0,   // traffic-conflict.js (set up front: one object shape)
    });
  // two-circle car shapes: returns deepest overlap normal (from B to A)
  _hit = { nx: 0, nz: 0, pen: 0, cx: 0, cz: 0 };
  _tm = new THREE.Matrix4(), _tl = new THREE.Matrix4();
  _tq = new THREE.Quaternion(), _tq2 = new THREE.Quaternion();
  _te = new THREE.Euler(), _tp = new THREE.Vector3(), _ts = new THREE.Vector3();
  ONE = new THREE.Vector3(1, 1, 1);
  TAIL_ON = new THREE.Color(3.4, 0.18, 0.15), TAIL_OFF = new THREE.Color(0.85, 0.05, 0.07);
  if (NET.built) buildZones(trimAt, LANE);   // B39 conflict zones: the paths now (a few ms), each one's zones when first driven
}
