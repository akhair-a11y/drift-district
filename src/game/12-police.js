// police cars: spawn at HQ, driving AI, officers on foot
import * as THREE from "three";
import { CELL, N, ROAD, _wc, roadPos } from "./01-city-layout.js";
import { routeBetween } from "./road-net.js";
import { HANDLING, buildFromTraffic, car, darkTrim, vBox, vehicles } from "./04-vehicles.js";
import { cV, player, session, vLocalToWorld } from "./05-player.js";
import { TTYPES, focusPos, inView, rr2 } from "./07-traffic.js";
import { pdArm, pdHair, pdLeg, pdPelvis, pdTorso, peds, rejoinWalk, turnToward } from "./08-peds.js";
import { STAR_COPS, hasLOS, law } from "./11-wanted.js";
import { PATROL, interceptRoad, patrolStart } from "./police-dispatch.js";
import { STATIONS } from "./13-police-heli-hq.js";
import { liftWithRoof } from "./car-model.js";
import { roadY, wetStep } from "./road-surface.js";
import { NEWMAP } from "./map-mode.js";
import { busted } from "./14-law-loop.js";
import { copShoot } from "./19-melee-npc.js";
import { swimmingTarget, COPTEAM, copBustRemote, remoteTarget } from "./cop-targets.js";
import { simNow } from "./10-damage-explosions.js";
import { PLIFE, cornerSpeed, noteStuck, searching, searchTarget, topSpeed } from "./police-life.js";   // stage 20.3

// state owned by this file
export let whiteDoorMat, clampI, _pin, COP_LOOK;

export function buildPolice() {
  const type = TTYPES[0];
  const v = buildFromTraffic(type, 0x15171c);
  v.kind = "police";
  v.spec = v.baseSpec = HANDLING.police;
  v.name = "Police Cruiser";
  for (const d of v.doors) {
    d.pivot.children[0].material = whiteDoorMat;
    if (d.skin) d.skin.material = [whiteDoorMat, d.skin.material[1]];   // the Blender body's door skin (car-model.js)
  }
  const u = type.up, y = u[3] + u[1] / 2 + 0.07;
  const bar = [vBox(v, 1.25, 0.1, 0.32, darkTrim, 0, y - 0.02, u[4])];
  v.lbR = new THREE.MeshBasicMaterial({ color: 0xff2030 });
  v.lbB = new THREE.MeshBasicMaterial({ color: 0x2060ff });
  for (const [mat, x] of [[v.lbR, -0.34], [v.lbB, 0.34]]) {
    const g = new THREE.BoxGeometry(0.5, 0.12, 0.28);
    v.geoms.push(g);
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, y + 0.06, u[4]);
    v.body.add(m);
    bar.push(m);
  }
  liftWithRoof(v, bar, u[4]);   // on the Blender roof when that body is showing
  v.ai = { active: true, wp: null, prev: null, stuckT: 0, revT: 0, revSteer: 1, los: false, losT: 0, deployed: false, phase: Math.random() * 6 };
  return v;
}
export function spawnPolice(units = []) {
  // First response still comes from a bay. Send subsequent calls from a different direction.
  const ex = [];
  if (units.length && law.stars >= 2 && !searching(simNow)) {
    const spot = interceptRoad(focusPos, session.mode === "drive" ? car.vel : player.vel, units);
    if (spot) ex.push(spot);
  }
  const bays = [];
  for (const S of STATIONS.slice().sort((a, b) => Math.hypot(a.x - focusPos.x, a.z - focusPos.z) - Math.hypot(b.x - focusPos.x, b.z - focusPos.z))) {
    // For cross-city calls prefer the east bay with a straighter departure.
    // If blocked the other bay is still available.
    bays.push(...S.exits.slice().sort(Math.hypot(S.x - focusPos.x, S.z - focusPos.z) > 450
      ? (a, b) => b.x - a.x : () => Math.random() - .5));
  }
  // a remote call's first unit: one already out on patrol along the long drive from the bay (police-dispatch.js)
  if (!units.length && !law.contact && STATIONS.every((S) => Math.hypot(S.x - focusPos.x, S.z - focusPos.z) > 450)) {
    const spot = patrolStart(focusPos, bays[0]);
    if (spot) ex.push(spot);
  }
  ex.push(...bays);
  for (const e of ex) {
    if (vehicles.some((o) => Math.hypot(o.pos.x - e.x, o.pos.z - e.z) < 6)) continue;
    if (session.mode === "foot" && Math.hypot(player.pos.x - e.x, player.pos.z - e.z) < 4) continue;
    const v = buildPolice();
    v.pos.set(e.x, NEWMAP ? roadY(e.x, e.z) : 0, e.z); v.lastGH = v.pos.y;
    v.heading = e.h ?? Math.PI;
    const v0 = e.patrol ? PATROL.speed : 8;   // a patrol car is already rolling
    v.vel.set(v0 * Math.sin(v.heading), 0, v0 * Math.cos(v.heading));
    v.group.position.copy(v.pos); v.group.rotation.y = v.heading;
    if (e.patrol) { v.ai.patrol = true; PATROL.stats.patrol++; }
    return v;
  }
  return null;
}
// next waypoint toward tgt along the road network (road-net.js, stage 27.1): grid roads and curved roads alike.
// The route is planned once and followed; it's re-planned every few waypoints, when the target has moved on or
// when the car has been pushed off it (never every frame). ahead: how far up the route the waypoint sits.
export function planNext(v, tgt, ahead = 12) {
  const ai = v.ai;
  let P = ai.route, near = P ? nearOnRoute(P, v.pos.x, v.pos.z) : null;
  if (!P || --ai.rp <= 0 || Math.hypot(ai.rtx - tgt.x, ai.rtz - tgt.z) > 20 || near.d > 15) {
    const r = routeBetween(v.pos.x, v.pos.z, tgt.x, tgt.z, Math.sin(v.heading), Math.cos(v.heading));
    P = ai.route = r ? r.pts : [[v.pos.x, v.pos.z], [tgt.x, tgt.z]];
    ai.rp = 4; ai.rtx = tgt.x; ai.rtz = tgt.z; ai.plans = (ai.plans || 0) + 1;
    near = nearOnRoute(P, v.pos.x, v.pos.z);
  }
  // the first route point past the car that's at least `ahead` away (junctions on straight roads, every 2 m on bends)
  let wp = P[P.length - 1];
  for (let k = near.k + 1; k < P.length; k++)
    if (Math.hypot(P[k][0] - v.pos.x, P[k][1] - v.pos.z) >= ahead) { wp = P[k]; break; }
  ai.wp = { x: wp[0], z: wp[1] };
}
function nearOnRoute(P, x, z) {
  let best = { d: Infinity, k: 0 };
  for (let k = 0; k + 1 < P.length; k++) {
    const ax = P[k][0], az = P[k][1], vx = P[k + 1][0] - ax, vz = P[k + 1][1] - az, L2 = vx * vx + vz * vz || 1;
    const f = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / L2)), d = Math.hypot(x - ax - vx * f, z - az - vz * f);
    if (d < best.d) best = { d, k };
  }
  return best;
}
// Reject shortcuts across water, but allow road decks reached from their ramps.
function crossesWater(x, z, dx, dz, distance) {
  if (!NEWMAP || distance < 0.01) return false;
  const n = Math.ceil(distance / 1.5);
  for (let i = 1; i <= n; i++) if (wetStep(x + dx * i / n, z + dz * i / n)) return true;
  return false;
}
function patrolGround(pos) {
  return !NEWMAP || (!wetStep(pos.x, pos.z) && !swimmingTarget(pos, 0.05) && roadY(pos.x, pos.z) <= pos.y + 0.65);
}
// Also cover sideways impacts after steering, without restricting player-owned cruisers.
export function guardShore(v) {
  if (!NEWMAP || (!v.army && v.kind !== "police") || !v.ai?.active || v.playerCar || v === car || v.wreck) return;
  const ai = v.ai;
  if (patrolGround(v.pos)) {
    (ai.bank ||= new THREE.Vector3()).copy(v.pos);
  } else if (ai.bank) {
    v.pos.copy(ai.bank); v.lastGH = v.pos.y; v.vy = 0; v.vel.set(0, 0, 0);
    ai.wp = ai.route = null;
  }
}
export function policeInput(v, dt) {
  const ai = v.ai;
  // P6: online, a unit goes after the most wanted player near it (cop-targets.js) and sticks with them
  const rt = remoteTarget(ai, v.pos.x, v.pos.z, dt);
  const onFoot = rt ? rt.foot : session.mode === "foot";
  const real = rt ? rt.pos : onFoot ? player.pos : car.pos;
  // stage 20.3: out of sight, they search near where you were last seen instead of homing in on you
  const look = !rt && searching(simNow) ? searchTarget(ai, simNow, v.pos.x, v.pos.z) : null;
  const tgt = look || real;
  const tv = rt ? rt.vel : onFoot ? player.vel : car.vel;
  const stars = rt ? rt.stars : law.stars;
  if (ai.lastTg !== (rt || null)) { ai.lastTg = rt || null; ai.wp = null; }   // new target: re-plan the route
  const dx = tgt.x - v.pos.x, dz = tgt.z - v.pos.z, dist = Math.hypot(dx, dz);
  ai.losT -= dt;
  if (ai.losT <= 0) {
    ai.losT = 0.25; ai.los = dist < 80 && hasLOS(v.pos, tgt);
    // can it still see me while it chases a friend? (evading, 14-law-loop.js)
    ai.seeMe = rt || look ? v.pos.distanceTo(focusPos) < COPTEAM.seeCar && hasLOS(v.pos, focusPos) : ai.los;
    ai.cs = ai.route ? cornerSpeed(ai.route, nearOnRoute(ai.route, v.pos.x, v.pos.z).k, v.pos.x, v.pos.z) : Infinity;   // stage 20.3
  }
  _pin.f = false; _pin.b = false; _pin.hb = false; _pin.steer = 0;
  if (NEWMAP && !ai.bank) guardShore(v);
  if (ai.block) {
    if (Math.hypot(real.x - v.pos.x, real.z - v.pos.z) < 40) ai.blockNear = true;
    v.vel.set(0, 0, 0); _pin.hb = true;
    return _pin;
  }
  if (ai.deployed) { v.vel.set(0, 0, 0); _pin.hb = true; return _pin; }          // officers are out: parked
  const speed = Math.hypot(v.vel.x, v.vel.z);
  const reach = 3 + speed * speed / 20;
  const reverse = ai.revT > 0 ? -1 : 1;
  const ax = speed > 0.5 ? v.vel.x / speed : reverse * Math.sin(v.heading);
  const az = speed > 0.5 ? v.vel.z / speed : reverse * Math.cos(v.heading);
  if (crossesWater(v.pos.x, v.pos.z, ax * reach, az * reach, reach)) {
    v.vel.multiplyScalar(Math.max(0, 1 - 13 * dt / Math.max(speed, 0.1)));
    _pin.hb = true;
    ai.wp = ai.route = null;
    if (speed < 0.5 && !wetStep(tgt.x, tgt.z) && !swimmingTarget(tgt)) {
      ai.revT = 1; ai.revSteer = 1;
    }
    return _pin;
  }
  if (ai.revT > 0) {                                          // backing out of a jam
    ai.revT -= dt;
    _pin.b = true; _pin.steer = -ai.revSteer;
    return _pin;
  }
  let tx, tz;
  const direct = !look && dist < 45 && ai.los && !crossesWater(v.pos.x, v.pos.z, dx, dz, dist);
  if (direct) {
    const lead = Math.min(1.2, dist / 18);
    tx = tgt.x + tv.x * lead; tz = tgt.z + tv.z * lead;
  } else {
    if (!ai.wp || Math.hypot(ai.wp.x - v.pos.x, ai.wp.z - v.pos.z) < 9) planNext(v, tgt);
    tx = ai.wp.x; tz = ai.wp.z;
  }
  // stage 20.3: pulling up to stop by you, aim a little to one side so the car ends up angled beside your line, not nose-on
  if (direct && !(stars >= 4 && !onFoot) && (onFoot || tv.length() < 3) && dist < POLICE_GAP.carStop[Math.min(stars, 2)] + 14) {
    const sd = ai.phase > 3 ? 1 : -1;
    tx += (dz / Math.max(dist, 1)) * sd * 4; tz -= (dx / Math.max(dist, 1)) * sd * 4;
  }
  let e = Math.atan2(tx - v.pos.x, tz - v.pos.z) - v.heading;
  while (e > Math.PI) e -= Math.PI * 2;
  while (e < -Math.PI) e += Math.PI * 2;
  const vF = v.vel.x * Math.sin(v.heading) + v.vel.z * Math.cos(v.heading);
  const spd = Math.abs(vF);
  // stuck (nose in a wall, wedged on a car): reverse out with opposite lock
  if (spd < 1.0) ai.stuckT += dt; else ai.stuckT = Math.max(0, ai.stuckT - dt * 2);
  if (ai.stuckT > 1.6) { ai.revT = 1.2; ai.revSteer = Math.sign(e) || 1; ai.stuckT = 0; ai.wp = null; ai.route = null; noteStuck(ai, simNow); }
  _pin.steer = THREE.MathUtils.clamp(e * 2.4, -1, 1);
  // close up in a chase: only 4 and 5 stars ram you; below that they tail you at a distance so you can shoot back
  const ts = tv.length(), ram = stars >= 4;
  const tail = stars >= 3 ? 8 : 12;
  let tgtSpd = direct ? (dist < 14 ? (ram ? Math.max(ts + 3, 7) : dist < tail ? Math.max(0, ts - 2) : ts + 2) : topSpeed(stars, true)) : topSpeed(stars, false, dist > 120);   // flat out across town (stage 20.3: gentler at 1-2 stars)
  // Distant dispatch can use open straights at response speed. Slow down
  // well outside visual range and keep the lower chase speed after contact.
  if (!rt && !law.contact && !direct && dist > 180) tgtSpd = 34;
  if (!direct && ai.cs < tgtSpd) { tgtSpd = ai.cs; PLIFE.stats.cornerSlow++; }   // stage 20.3: slow for the bends ahead
  tgtSpd *= 1 - Math.min(0.75, Math.abs(e) / 1.6);
  // you're on foot or stopped: pull up well short of you (POLICE_GAP) and send the officers out from there
  const stopD = POLICE_GAP.carStop[Math.min(stars, 2)];
  if (!look && (onFoot || ts < 3) && !(ram && !onFoot) && dist < stopD + 12) tgtSpd = Math.min(tgtSpd, Math.max(0, dist - stopD) * 0.9);
  if (stars === 0) tgtSpd = Math.min(tgtSpd, 12);
  _pin.f = vF < tgtSpd;
  _pin.b = vF > tgtSpd + (ai.cs < 23 ? 1 : 3);
  _pin.hb = Math.abs(e) > 0.9 && spd > 13;
  return _pin;
}
// B1: officers on foot are capped by stars (5 stars: 10). At the cap a car's officers come from the farthest officer
// out of sight (sent back to the car), never from the last civilians; with none to spare, the car keeps them inside.
export const footCap = (stars) => (STAR_COPS[Math.min(5, Math.max(1, stars))] || 1) * 2 + 2;
const FREE_D2 = 60 * 60;
function spareOfficer() {
  let best = null, bd = FREE_D2;
  for (const p of peds) {
    if (!p.cop || p.seat > 0 || p.mg || p.remote) continue;
    const d = p.pos.distanceToSquared(focusPos);
    if (d > bd && !inView(p.pos.x, p.pos.z, 200)) { bd = d; best = p; }
  }
  return best;
}
// B1: a cleared police car takes its officers with it when they're far away and out of sight
export function sendOfficersHome(v) {
  for (const p of v.ai.crew || []) {
    if (!p.cop || p.seat > 0 || p.mg || p.remote) continue;
    if (p.pos.distanceToSquared(focusPos) > FREE_D2 && !inView(p.pos.x, p.pos.z, 200)) { p.cop = false; p.state = "init"; }
  }
  v.ai.crew = null;
}
export function deployOfficers(v, ft) {
  if (!patrolGround(v.pos)) return;
  for (const di of [0, Math.min(2, v.doors.length - 1)]) {
    let best = null, bd = -1, cops = 0;
    for (const p of peds) if (p.cop && p.seat === 0) cops++;
    if (cops >= footCap(law.stars)) best = spareOfficer();
    else for (const p of peds) {
      if (p.seat > 0 || p.cop || p.mg || p.state === "down" || p.state === "getup") continue;
      const d = p.pos.distanceToSquared(focusPos);
      if (d > bd) { bd = d; best = p; }
    }
    if (!best) { v.ai.deployed = true; return; }
    const d = v.doors[di];
    vLocalToWorld(v, d.side * (v.halfW + 0.9), d.hingeZ - 0.45, cV);
    if (!patrolGround(cV) || (NEWMAP && Math.abs(roadY(cV.x, cV.z) - v.pos.y) > 0.8)) continue;
    v.ai.deployed = true;
    (v.ai.crew ||= []).push(best);
    d.target = 1;
    setTimeout(() => { d.target = 0; }, 1600);
    best.pos.copy(cV);
    best.pos.y = NEWMAP ? roadY(best.pos.x, best.pos.z) : 0;   // on the ground where it rises (new map hills)
    best.cop = true; best.state = "cop"; best.bustT = 0; best.tilt = 0; best.lift = 0;
    best.hp = 110; best.armed = true; best.ko = false; best.cool = rr2(1.2, 2.2); best.copT = 0; best.angry = false;
    best.tg = ft || null; best.tgHold = ft ? COPTEAM.hold : 0;   // P6: they get out after the same player as their car
    best.heading = v.heading;
    best.walkSpd = 1.4;
    const col = (m, i, hex) => m.setColorAt(i, _wc.setHex(hex));
    col(pdTorso, best.idx, COP_LOOK.top); col(pdPelvis, best.idx, COP_LOOK.bot);
    col(pdArm, best.idx * 2, COP_LOOK.top); col(pdArm, best.idx * 2 + 1, COP_LOOK.top);
    col(pdLeg, best.idx * 2, COP_LOOK.bot); col(pdLeg, best.idx * 2 + 1, COP_LOOK.bot);
    col(pdHair, best.idx, 0x111522);
    for (const m of [pdTorso, pdPelvis, pdArm, pdLeg, pdHair]) if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }
}
// how far police keep from you (metres). Wider gaps give you room to fight back.
export const POLICE_GAP = {
  carStop: [18, 18, 28],      // a car pulls up this far from you on foot / stopped (by stars, 2+ share the last)
  order: 7,                   // officers without guns out stop here and order you to stop
  shootMin: 24, shootMax: 34, // officers with guns out pick a firing distance in this range
  backOff: 8,                 // push this much closer than their distance and they back away
};
const canCuffNow = (onFoot) => onFoot ? player.vel.length() < 4.5 && !player.air : car.vel.length() < 1.2 && session.mode === "drive" && !(car.isHeli && car.airborne);
// an officer on foot: run up, order you to stop, cuff you; with guns out, hold a firing distance
export function updateCop(p, dt) {
  if (law.stars === 0) { p.cop = false; rejoinWalk(p); return 0; }
  // P6: online, an officer goes after the most wanted player near them (cop-targets.js) and sticks with them
  const rt = remoteTarget(p, p.pos.x, p.pos.z, dt);
  const onFoot = rt ? rt.foot : session.mode === "foot";
  if (rt) cV.copy(rt.pos);
  else if (onFoot) cV.copy(player.pos);
  else vLocalToWorld(car, car.doors[0].side * (car.halfW + 0.7), car.doors[0].hingeZ - 0.45, cV);
  const dx = cV.x - p.pos.x, dz = cV.z - p.pos.z, d = Math.hypot(dx, dz);
  // Watch swimmers from the bank. Never shoot or cuff through the surface,
  // including directly below a bridge, or fire from a displaced underwater unit.
  if (!patrolGround(p.pos) || (onFoot && swimmingTarget(cV))) {
    p.bustT = p.copT = 0;
    if (d > 0.1) turnToward(p, dx, dz, 6, dt);
    return 0;
  }
  // two stars and up: close to firing range and open fire (cuff you if you're on the floor)
  p.copT = (p.copT || 0) + dt;
  // they shout and close in first; guns come out at 3 stars (theirs, for a friend), or once you've attacked an officer
  const shooting = ((rt ? rt.stars : law.stars) >= 3 || p.angry) && p.copT > 3.5 && !(!rt && onFoot && player.down > 0 && d < 4);
  const canCuff = rt ? rt.vel.length() < (rt.foot ? 4.5 : 1.2) : canCuffNow(onFoot);
  let spd, step = 0, side = 0;
  if (shooting) {
    // they keep a real gunfight distance: close in if you're far, hold their ground in a band, back off if you push in,
    // and sidestep now and then so they don't all stand in one line
    if (!p.standoff) { p.standoff = rr2(POLICE_GAP.shootMin, POLICE_GAP.shootMax); p.strafe = Math.random() < 0.5 ? -1 : 1; p.strafeT = rr2(1, 3); }
    p.strafeT -= dt;
    if (p.strafeT <= 0) { p.strafeT = rr2(1.5, 3.5); p.strafe = Math.random() < 0.35 ? 0 : -p.strafe || 1; }
    if (d > p.standoff + 4) step = 4.6;
    else if (d < p.standoff - POLICE_GAP.backOff) step = -2.8;
    else side = p.strafe * 1.3;
    // no clear shot (something in the way): sidestep briskly and edge in until there is one
    if (p.blockedT > 0) {
      p.blockedT -= dt;
      if (p.peek) {
        // walk to the clear spot copShoot found
        p.peekT -= dt;
        let px = p.peek.x - p.pos.x, pz = p.peek.z - p.pos.z;
        // backing off from you: sidestep to the clear spot but don't step in toward you to reach it
        if (step < 0 && d > 0.01) { const ux = dx / d, uz = dz / d, inw = px * ux + pz * uz; if (inw > 0) { px -= ux * inw; pz -= uz * inw; } }
        const pd = Math.hypot(px, pz);
        if (pd > 0.3) { const k = Math.min(3.4 * dt, pd); p.pos.x += (px / pd) * k; p.pos.z += (pz / pd) * k; }
        side = 0;   // keep step: they still close in or back off as usual
      } else {
        side = (p.strafe || 1) * 2.6;
        if (step === 0 && d > POLICE_GAP.shootMin - POLICE_GAP.backOff + 2) step = 1.6;
      }
    }
    copShoot(p, d, dt, rt);
  } else if (d > POLICE_GAP.order) step = 5.1;                      // run up to shouting distance
  else if (canCuff) step = d < 1.2 ? 0 : 2.4;                         // you've stopped: walk in to cuff you
  else step = 0;                                                     // you're moving: they hold back and order you to stop
  // walking in but not getting closer (a parked car or a bollard in the way): step round it for a moment
  if (!shooting && step > 0 && !side) {
    if (p.detourT > 0) { p.detourT -= dt; side = p.detour * 2.6; }
    else {
      p.stallT = (p.stallD !== undefined && d > p.stallD - 0.25 * dt) ? (p.stallT || 0) + dt : 0;
      p.stallD = d;
      if (p.stallT > 0.8) { p.stallT = 0; p.detour = Math.random() < 0.5 ? -1 : 1; p.detourT = 1.2; }
    }
  }
  spd = Math.abs(step) + Math.abs(side);
  if (shooting && p.peek && p.blockedT > 0) spd = 3.4;
  if (d > 0.01) {
    if (step) {
      const k = step > 0 ? Math.min(step * dt, d) : step * dt;
      p.pos.x += (dx / d) * k; p.pos.z += (dz / d) * k;
    }
    if (side) { p.pos.x += (-dz / d) * side * dt; p.pos.z += (dx / d) * side * dt; }
    turnToward(p, dx, dz, 12, dt);
  }
  if (!shooting && d < 1.4 && canCuff) {
    p.bustT += dt;
    if (p.bustT > 1.1) { if (rt) { p.bustT = -3; copBustRemote(rt); } else busted(); }   // a friend: their game busts them
  } else p.bustT = Math.max(0, p.bustT - dt);
  return spd;
}

export function init() {
  /* =====================================================================
     POLICE — black-and-whites using the same car physics as you, driving
     the road grid until they have eyes on you, then pursuing and ramming.
     Officers bail out to chase on foot and bust you.
     ===================================================================== */
  whiteDoorMat = new THREE.MeshStandardMaterial({ color: 0xeceff2, metalness: 0.5, roughness: 0.3 });
  clampI = (i) => THREE.MathUtils.clamp(i, 0, N);
  _pin = { f: false, b: false, hb: false, steer: 0 };
  COP_LOOK = { top: 0x1c2a4a, bot: 0x1a2236 };
}
