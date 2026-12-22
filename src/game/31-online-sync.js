import { peerBoxHit, constrainPeerPush, clearFootGap } from "./peer-contact.js";
import { roadY } from "./road-surface.js";
// world snapshots host->guests, guest events, peer interpolation, remote cars
import { actCur, actHides, actNetTick } from "./activity.js";
import { gnAnnounce } from "./guards-net.js";
import * as THREE from "three";
import { ui } from "./ctx.js";
import { camera, fastNow, hostFastReq, isGuest, net, netClockOff, online, remoteTargets, remoteVehs, set_guestFast, set_netClockOff } from "./00-scene.js";
import { bumpTodEpoch, rainOn, set_envBakeT, set_rainOn, set_tod, tod, todEpoch, todRate } from "./03-time-weather.js";
import { buildEmergency, buildFromTraffic, buildHeli, buildOwnCar, car, disposeVehicle, vehicles } from "./04-vehicles.js";
import { gaitAdvance, poseGait } from "./gait.js";
import { aimGunHand, gripPoint, protract, supportHand, oneHandAim } from "./gun-hold.js";
const _pAim = new THREE.Vector3(), _pGrip = new THREE.Vector3();
import { pushWorld, pushFromVehicles, bendKnees, boxDist, makeHuman, player, session, vLocalToWorld, vehTop } from "./05-player.js";
import { inMatch, wrestlePeer } from "./38-wrestling.js";
import { TTYPES, evalT, focusPos, pairHit, setNext, startRoad, startTurn, toFree, traffic } from "./07-traffic.js";
import { NET } from "./road-net.js";
import { ATK, BLOCK_L, BLOCK_R, GUARD_L, GUARD_R, attackPose, attackTwist, pedGround, vehicleVsPeds } from "./08-peds.js";
import { applyAttackBody, applySway, attackBody, newSway, stepSway, swayHit } from "./melee-feel.js";
import { batArms } from "./bat-hold.js";
const _pAb = { lean: 0, drop: 0, lunge: 0, roll: 0 };
import { paintTraffic } from "./09-carjack.js";
import { heliRotorFx, heliSwingPose } from "./heli-model.js";
import { crashDmg, damageTraffic, damageVehicle, killRider, massRatio, simNow, tintTraffic, trafficFx, vehicleFx } from "./10-damage-explosions.js";
import { crime } from "./11-wanted.js";
import { BIKE_HIT_MASS, KNOCK_KILL, KNOCK_OFF, ploughShares } from "./bike-fall.js";
import { COP_LOOK, buildPolice } from "./12-police.js";
import { passiveBlocks } from "./passive-pvp.js";   // 40.2: a passive player isn't run over by a friend's car
import { airLimbs, hipPivot, hitByVehicle, makeChute, tumbleLift, tumbleQuat } from "./16-onfoot-falls.js";
import { paintChute } from "./chute-model.js";
import { applyLook as applyCarLook } from "./car-style.js";
import { poseClimbPeer } from "./climb.js";
import { WEAPONS, WI, buildWeapon, gunMat, woodMat } from "./18-combat-core.js";
import { carryFromNet, updateCarry } from "./holsters.js";
import { posePeerNades } from "./grenades.js";
import { crew, disposeGroup, netEvent, netSend, r2, sendState } from "./23-online.js";
import { hullWorld, peerDeck } from "./boat-deck.js";
import { myVehKey, riding, seatLocal, seatWorld } from "./25-passengers.js";
import { doorSeat } from "./seat-fit.js";
import { latAccel, leanOut, leanStep, leanTarget, resetLean, driverTwist, clampDriver } from "./driveby.js";
import { RACE, race, raceSkinTick, setFlats, setRaceSkin } from "./26-race-core.js";
import { onTrackPos } from "./27-race-track.js";
import { markParkTaken, parkTakenList } from "./24-parked.js";
import { _seatW } from "./28-race-flow.js";
import { clock } from "./36-main-loop.js";
import { groundTilt, heliRest } from "./ground-tilt.js";
import { groundHeightAt, landHeightAt } from "./02-city-build.js";
import { poseStance } from "./stance.js";
import { poseAxe } from "./axe.js";
import { boatFoam } from "./water-fx.js";
import { waterAt } from "./water.js";
import { poseSwimRemote } from "./swim.js";
const _pPos = new THREE.Vector3();
const _dsL = new THREE.Vector3(), _dsW = new THREE.Vector3(), _rsL = new THREE.Vector3();
// the gun in a friend's hand follows what they hold
function syncPeerGun(p, s) {
  if (p.gunIdx === s.w) return;
  const w = WEAPONS[s.w] || WEAPONS[0];
  p.gunIdx = s.w;
  for (const c of [...p.gun.children]) { p.gun.remove(c); c.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
  if (w.id !== "fists") p.gun.add(buildWeapon(w, gunMat, woodMat));
}
// the lean spring for a friend (their aim comes in at 10 Hz; the spring runs here every frame)
function peerLean(p, aiming, yaw, seat, bike, v, dt) {
  const db = p.db || (p.db = { l: 0, v: 0, w: 0 });
  return leanStep(db, leanTarget(aiming, yaw, seat, bike), latAccel(db, v.vel, v.heading, dt), dt);
}
// P4: a friend driving a car or riding a bike: drawn in the driver's seat; aiming, they lean out of the window
// (one-handed: the other hand stays on the wheel) like you do (driveby.js)
function drawDriver(p, s, dt) {
  const v = p.veh, r = p.rig, wq = WEAPONS[s.w] || WEAPONS[0];
  syncPeerGun(p, s);
  const st = v.isBike ? seatLocal(v, 0, _dsL) : doorSeat(v, 0);
  if (v.isBoat) hullWorld(v, _dsL.set(st.x,st.y,st.z), _dsW);
  else vLocalToWorld(v, st.x, st.z, _dsW);
  r.g.visible = true; p.leaned = true;
  r.g.position.set(_dsW.x, v.isBoat ? _dsW.y : v.pos.y + st.y, _dsW.z); r.g.rotation.set(0, v.heading, 0);
  p.x = r.g.position.x; p.y = r.g.position.y; p.z = r.g.position.z; p.h = v.heading;
  const pose = v.isBike && v.pose, rec = pose ? 0 : st.rec || 0;
  bendKnees(r, 0, 0, true);
  const lg = (pose ? pose.leg : st.leg ?? 1.5) - rec, pa = (pose ? pose.arm : 0.7) - rec;
  r.legL.rotation.set(-lg, 0, 0); r.legR.rotation.set(-lg, 0, 0);
  r.hips.position.y = pose ? pose.hipY : 0.42; r.hips.position.z = 0; r.hips.rotation.set(pose ? pose.lean : -rec, 0, 0);
  r.armL.rotation.set(-pa, 0, 0.05); r.armR.rotation.set(-pa, 0, -0.05);
  r.foreL.rotation.set(-0.72, 0, 0); r.foreR.rotation.set(-0.72, 0, 0);
  r.headG.rotation.set(rec * 0.7, 0, 0);
  protract(r, 0);
  const seat = v.isBike ? 0 : v.doors && v.doors[0] ? v.doors[0].side : 1;
  const aiming = !!s.a && s.ay != null && !!p.gun.children[0] && !wq.melee;
  const yaw = aiming ? (v.isBike ? s.ay : clampDriver(s.ay, seat)) : (p.db ? p.db.yaw || 0 : 0);
  const db = p.db || (p.db = { l: 0, v: 0, w: 0 });
  db.yaw = yaw; db.w += ((aiming ? 1 : 0) - db.w) * Math.min(1, dt * 14);
  peerLean(p, aiming, yaw, seat, !!v.isBike, v, dt);
  if (!v.isBike) driverTwist(r, yaw, db.w);
  leanOut(r, db.l, !!v.isBike);
  p.gun.visible = db.w > 0.05;
  if (db.w > 0.01 && p.gun.children[0]) {
    const h = v.heading + yaw, cp = Math.cos(s.ap || 0), y0 = v.pos.y + (v.bodyY || 0) + 1.0;
    _pAim.set(r.g.position.x + Math.sin(h) * 30 * cp, y0 + Math.sin(s.ap || 0) * 30, r.g.position.z + Math.cos(h) * 30 * cp);
    oneHandAim(r, p.gun, wq, _pAim, 0, db.w);
  } else p.gun.quaternion.identity();
}
import { setPack } from "./chute-pack.js";
import { clearTankPeer } from "./23-online.js";
import { buildTank, stepTank } from "./tank.js";
import { canopyTurn, clampArc } from "./handed.js";
import { peerDrops, peerPickupPose } from "./weapon-drop.js";
import { clampRidePitch, clampRideYaw, twistFor, twistSeated } from "./ride-aim.js";
import { foldWheels, wheelWake } from "./float-wheels.js";
import { fitGuard, BOAT_TYPES, BOATS, boatKindOfCol, buildBoat } from "./boat.js";
const _hrR = { p: 0, r: 0, l: 0 };   // a friend's helicopter resting on the ground (heliRest)

// state owned by this file
export let _shA, _shB, _peerA, _seen;

export function buildRemoteVehicle(d) {
  let v;
  if (d.k === "own") v = buildOwnCar();
  else if (d.k === "heli") v = buildHeli(d.c);
  else if (d.k === "tank") v = buildTank(d.c);   // stage 25 (tank.js)
  else if (d.k === "boat") v = buildBoat(boatKindOfCol(d.c), d.c);   // stage 28.2 (boat.js): the kind goes by its colour
  else if (d.k === "police") v = buildPolice();
  else if (d.k === "ems" || d.k === "fire") v = buildEmergency(d.k);
  else v = buildFromTraffic(TTYPES[d.ty] || TTYPES[0], d.c);
  const i = vehicles.indexOf(v);
  if (i >= 0) vehicles.splice(i, 1);   // drawn only: their own game simulates it
  v.remote = true;
  if (d.c != null && d.k !== "police" && d.k !== "ems" && d.k !== "fire") { v.col = d.c; v.baseCol.setHex(d.c); v.paint.color.setHex(d.c); }
  if (d.lk != null) applyCarLook(v, d.lk);   // stage 15.3: their finish, rims, neon, tint and spoiler
  if (v.ai) v.ai.active = false;
  return v;
}
// ---- host: world snapshot -> guests
export function sendWorld(now) {
  const tr = [];
  for (const t of traffic) {
    if (t.mode === "off") continue;
    tr.push([t.idx, t.mode === "ai" ? 1 : 2, TTYPES.indexOf(t.type), t.col, r2(t.pos.x), r2(t.pos.z), r2(t.heading),
      r2(t.vel.x), r2(t.vel.z), r2(t.speed), t.brake ? 1 : 0, t.e, t.dir, t.ne, t.ndir, t.seg, r2(t.s),   // road-net edge + direction (stage 27.1)
      Math.round(t.dmg || 0), t.wreck ? 1 : 0, t.col2 || 0, t.col3 || 0, r2(t.burnT || 0), (t.driverDead ? 1 : 0) | (t.riderGone ? 2 : 0)]);
  }
  netSend({ t: "w", ck: r2(now), tod: Math.round(tod * 1000) / 1000, r: rainOn ? 1 : 0, ff: fastNow() ? 1 : 0,   // (not "f": the server stamps f with the sender id)
    fl: ui.cfgRef.current.timeFlow, rt: Math.round(todRate * 1e6) / 1e6, te: todEpoch, tr, pk: parkTakenList() || undefined });   // pk: parked cars someone drove off in (24-parked.js)
}
// ---- guest: apply the host's world
export function applyWorld(m) {
  const myNow = performance.now() / 1000;
  net.worldRx = myNow; net.hostFlow = m.fl ?? 1;
  // the host's clock is the only one: keep its latest sample; 03-time-weather.js follows it smoothly, never backwards
  const off = m.ck - simClockBase(myNow);
  if (net.clockTarget == null) { net.clockTarget = off; set_netClockOff(off); }   // just joined: take the host's clock once
  else net.clockTarget += (off - net.clockTarget) * 0.2;                           // then followFrameClock() eases toward it
  const ep = m.te ?? 0, rate = m.rt ?? (m.ff === 1 ? 0.75 : (m.fl ?? 1) / 40);
  const mine = net.todHold > myNow && net.tw && ep === net.tw.ep;    // my own time change is on its way to the host
  if (!mine) {
    if (!net.tw || (ep !== net.tw.ep && !net.tw.adopt)) { set_tod(((m.tod % 24) + 24) % 24); net.todHold = 0; }   // first sample, or the host set the time on purpose
    net.tw = { tod: m.tod, rate, rx: myNow, ep };
  }
  if (!!m.r !== rainOn) set_rainOn(!!m.r);
  if (m.pk) markParkTaken(m.pk);   // parked cars someone drove off in stay gone here too
  set_guestFast(m.ff === 1);   // was m.f, which the server overwrites with the host's id: guests ran 30x fast
  const seen = new Set();
  for (const e of m.tr) {
    const [i, mode, ty, col, x, z, h, vx, vz, spd, br, re, rdir, ne, ndir, seg, s, dmg, wr, c2, c3, burn, occ] = e;
    const t = traffic[i];
    if (!t) continue;
    seen.add(i);
    if ((net.ignore.get(i) || 0) > myNow) continue;   // we just stole / parked this one
    const type = TTYPES[ty] || TTYPES[0];
    const fresh = t.mode === "off";
    if (t.type !== type || t.col !== col || t.col2 !== c2 || t.col3 !== c3 || fresh) {
      t.type = type; t.col = col; t.col2 = c2; t.col3 = c3;
      paintTraffic(t);
    }
    const held = !wr && t.wreck && t.predT && myNow - t.predT < 2;   // our rocket got there before the host heard
    if (!held && ((dmg || 0) !== (t.dmg || 0) || !!wr !== !!t.wreck)) {
      t.dmg = dmg; t.wreck = !!wr;
      tintTraffic(t);
    }
    t.burnT = burn; t.brake = !!br; t.speed = spd;
    t.driverDead = !!((occ || 0) & 1); t.riderGone = !!((occ || 0) & 2);
    if (mode === 1) {
      if (!NET.edges[re] || !NET.edges[ne]) continue;   // a host on another map version
      if (t.mode !== "ai" || t.e !== re || t.dir !== rdir || t.seg !== seg) {
        startRoad(t, re, rdir);
        setNext(t, ne, ndir);
        if (seg === 1) startTurn(t);
        t.s = s; t.sCorr = 0;
      } else {
        if (t.ne !== ne || t.ndir !== ndir) setNext(t, ne, ndir);
        const ds = s - t.s;
        if (Math.abs(ds) > 5) { t.s = s; t.sCorr = 0; } else t.sCorr = ds;
      }
      t.mode = "ai";
      evalT(t);
    } else {
      if (t.mode !== "free" || fresh) { t.pos.set(x, roadY(x, z), z); t.heading = h; }
      t.mode = "free";
      t.nx = x; t.nz = z; t.nh = h; t.vel.set(vx, 0, vz); t.nt = myNow;
    }
  }
  for (const t of traffic) if (!seen.has(t.idx) && !((net.ignore.get(t.idx) || 0) > myNow)) t.mode = "off";
}
export function simClockBase(myNow) { return clock.elapsedTime; }
// guest: the shared sim clock (traffic lights, timers) eases toward the host's, running between half and double
// speed, so it never runs backwards; only a big gap (host changed) jumps, and then only forward
export function followFrameClock(dt) {
  const tg = net.clockTarget;
  if (tg == null || !isGuest()) return netClockOff;
  const d = tg - netClockOff;
  if (d > 3) return set_netClockOff(tg);
  return set_netClockOff(netClockOff + THREE.MathUtils.clamp(d * 2 * dt, -0.5 * dt, dt));
}
// guest: move the host's traffic smoothly between snapshots
export function guestTraffic(dt) {
  const myNow = performance.now() / 1000;
  for (const t of traffic) {
    if (t.mode === "off") continue;
    if (t.mode === "ai") {
      const c = (t.sCorr || 0) * Math.min(1, 6 * dt);
      t.sCorr = (t.sCorr || 0) - c;
      t.s = Math.min(t.len, Math.max(0, t.s + t.speed * dt + c));
      evalT(t);
      t.vel.set(Math.sin(t.heading) * t.speed, 0, Math.cos(t.heading) * t.speed);
    } else {
      const age = Math.min(0.4, myNow - (t.nt || myNow));
      const tx = t.nx + t.vel.x * age, tz = t.nz + t.vel.z * age;
      const k = Math.min(1, 10 * dt);
      t.pos.x += (tx - t.pos.x) * k; t.pos.z += (tz - t.pos.z) * k;
      t.pos.y = roadY(t.pos.x, t.pos.z);
      let dh = t.nh - t.heading;
      while (dh > Math.PI) dh -= Math.PI * 2;
      while (dh < -Math.PI) dh += Math.PI * 2;
      t.heading += dh * k;
    }
    trafficFx(t, dt);
  }
  // your car vs their traffic: you bounce off, they get told about it
  for (const v of vehicles)
    for (const t of traffic) {
      if (t.mode === "off" || Math.abs(v.pos.y - t.pos.y) > 2.5 || Math.abs(t.pos.x - v.pos.x) > 8 || Math.abs(t.pos.z - v.pos.z) > 8) continue;
      const h = pairHit(v.pos.x, v.pos.z, v.heading, v.half, t.pos.x, t.pos.z, t.heading, t.type.half, v.rad, t.type.rad);
      if (!h) continue;
      const relN = (v.vel.x - t.vel.x) * h.nx + (v.vel.z - t.vel.z) * h.nz;
      if (t.type.bike && !v.isBike) {   // a car ploughs through the host's bike: only a little speed lost here, the host shoves the bike and knocks the rider off
        const S = ploughShares(v.spec.mass);
        v.pos.x += h.nx * h.pen * S.pos; v.pos.z += h.nz * h.pen * S.pos;
        if (relN < 0 && performance.now() - (t.lastPlough || 0) > 250) {
          t.lastPlough = performance.now();
          v.vel.x -= relN * S.car * h.nx; v.vel.z -= relN * S.car * h.nz;
          const hs = -relN;
          if (hs > 2) {
            damageVehicle(v, crashDmg(hs, massRatio(BIKE_HIT_MASS, v.spec.mass)), h.cx, h.cz);
            damageTraffic(t, crashDmg(hs, massRatio(v.spec.mass, t.type.mass)));
            netEvent("tp", { i: t.idx, vx: r2(relN * S.bike * h.nx), vz: r2(relN * S.bike * h.nz), kn: hs > KNOCK_KILL ? 2 : hs > KNOCK_OFF ? 1 : 0 });
            if (hs > 6 && v === car && session.mode === "drive") crime("crash");
          }
        }
        continue;
      }
      v.pos.x += h.nx * h.pen; v.pos.z += h.nz * h.pen;
      if (relN < 0) {
        v.vel.x -= relN * h.nx * 1.25; v.vel.z -= relN * h.nz * 1.25;
        if (-relN > 2) {
          damageVehicle(v, crashDmg(-relN, massRatio(t.type.mass, v.spec.mass)), h.cx, h.cz);
          damageTraffic(t, crashDmg(-relN, massRatio(v.spec.mass, t.type.mass)));   // forwarded to the host
          const m = v.spec.mass, tm = t.type.mass, k = (1.3 * m) / (m + tm);
          netEvent("tp", { i: t.idx, vx: r2(-relN * -h.nx * k), vz: r2(-relN * -h.nz * k) });
          if (-relN > 6 && v === car && session.mode === "drive") crime("crash");
        }
      }
    }
}
// ---- host: things guests did to the shared world
export function hostEvent(m) {
  const t = m.i != null ? traffic[m.i] : null;
  switch (m.k) {
    case "tj": if (t) t.mode = "off"; break;                                     // they stole it
    case "pk": markParkTaken(+m.s); break;                                        // they drove off in a parked car (24-parked.js)
    case "td": if (t && t.mode !== "off") damageTraffic(t, Math.min(400, +m.a || 0)); break;
    case "tk": if (t && t.mode !== "off") { if (t.type.bike) { if (!t.riderGone) killRider(t, { x: 0, z: 0 }); } else { t.driverDead = true; toFree(t); } } break;
    case "stun": if (t && t.mode === "ai") t.stunT = 3.5; break;
    case "tp": if (t && t.mode !== "off") {
      toFree(t); const px = +m.vx || 0, pz = +m.vz || 0; t.vel.x += px; t.vel.z += pz; t.ang += (Math.random() - 0.5) * 1.5;
      if (t.type.bike && m.kn && !t.riderGone) { const s = Math.hypot(px, pz) || 1; killRider(t, { x: px / s, z: pz / s }, m.kn === 2, { x: px, z: pz }); }   // a guest's car knocked the rider off
    } break;
    case "park": {                                                                // they left a stolen car somewhere
      const slot = traffic.find((o) => o.mode === "off");
      if (!slot) break;
      slot.type = TTYPES[m.ty] || TTYPES[0]; slot.col = m.c; slot.col2 = 0x1a1a1f; slot.col3 = 0xe8e8e8;
      slot.pos.set(m.x, roadY(m.x, m.z), m.z); slot.heading = m.h; slot.vel.set(0, 0, 0); slot.speed = 0;
      slot.mode = "free"; slot.freeT = 0; slot.ang = 0; slot.tilt = 0; slot.brake = true;
      slot.dmg = 0; slot.wreck = false; slot.burnT = 0;
      paintTraffic(slot);
      break;
    }
    case "rain": set_rainOn(!!m.v); break;
    case "tod": set_tod(((+m.v % 24) + 24) % 24); bumpTodEpoch(); set_envBakeT(0); break;
    case "fast": hostFastReq.set(m.f, !!m.v); break;
    default: break;
  }
}
// where traffic should be: around every player, not just the host
export function netAnchors(out) {
  out.length = 0;
  out.push(focusPos);
  if (online()) for (const p of net.peers.values()) if (p.st) {
    const a = p.st.v && p.st.m === "d" ? { x: p.st.v.x, z: p.st.v.z } : { x: p.st.p[0], z: p.st.p[2] };
    out.push(onTrackPos(a.x, a.z) ? { x: RACE.ring.x - 20, z: RACE.ring.z } : a);
  }
  return out;
}
// bumping into a friend's (or their police) car: you bounce, people get knocked
export function remoteVehContact(v, moving) {
  let boxContact = false;
  if (session.mode === "drive" && !car.wreck && Math.abs(car.pos.x - v.pos.x) < 9 && Math.abs(car.pos.z - v.pos.z) < 9 && Math.abs(car.pos.y - v.pos.y) < 2) {
    const box = v.peerCar && !v.isBike && !car.isBike && !v.isHeli && !car.isHeli && !v.isBoat && !car.isBoat;
    const h = box ? peerBoxHit(car, v, net.id < v.peerId ? -1 : 1) : pairHit(car.pos.x, car.pos.z, car.heading, car.half, v.pos.x, v.pos.z, v.heading, v.half, car.rad, v.rad);
    if (h) {
      const px = car.pos.x, pz = car.pos.z;
      const relN = (car.vel.x - v.vel.x) * h.nx + (car.vel.z - v.vel.z) * h.nz;
      if (!!v.isBike !== !!car.isBike && !v.isHeli && !car.isHeli) {   // car vs bike: the car ploughs on, the bike is shoved and its rider comes off (each game does its own side)
        const S = ploughShares(v.isBike ? car.spec.mass : (v.spec ? v.spec.mass : 1));
        const mine = car.isBike ? 1 - S.pos : S.pos;
        car.pos.x += h.nx * h.pen * mine; car.pos.z += h.nz * h.pen * mine;
        if (v.isBike) { v.pos.x -= h.nx * h.pen * (1 - mine); v.pos.z -= h.nz * h.pen * (1 - mine); }   // their bike moves aside here too until their next update
        if (relN < 0 && performance.now() - (v.lastPlough || 0) > 400) {   // one shove per hit (their bike only moves when their game says so)
          v.lastPlough = performance.now();
          const k = car.isBike ? S.bike : S.car;
          car.vel.x -= relN * k * h.nx; car.vel.z -= relN * k * h.nz;
          if (car.isBike && -relN > KNOCK_OFF) car.bail = true;   // you come off your bike
          if (-relN > 3 && performance.now() - (v.lastRam || 0) > 500) { v.lastRam = performance.now(); damageVehicle(car, crashDmg(-relN) * (car.isBike ? 0.6 : 0.2), h.cx, h.cz); }
        }
      } else {
      car.pos.x += h.nx * h.pen; car.pos.z += h.nz * h.pen;
      if (relN < 0) {
        car.vel.x -= relN * h.nx * 1.2; car.vel.z -= relN * h.nz * 1.2;
        if (-relN > 3) damageVehicle(car, crashDmg(-relN) * 0.6, h.cx, h.cz);
        if (-relN > 4 && performance.now() - (v.lastRam || 0) > 500) { v.lastRam = performance.now(); damageVehicle(v, crashDmg(-relN) * 0.6, h.cx, h.cz); }
      }
      }
      if (box) { constrainPeerPush(car, px, pz); boxContact = true; }
      // stepDrive has already posed the car this frame.
      car.group.position.x += car.pos.x - px;
      car.group.position.z += car.pos.z - pz;
      v.group.position.x = v.pos.x; v.group.position.z = v.pos.z;
    }
  }
  if (moving && v.vel.lengthSq() > 1 && v.pos.y - pedGround(v.pos.x, v.pos.z) < 1.5) vehicleVsPeds(v.pos.x, v.pos.z, v.heading, v.halfW, v.halfL, v.vel, v);
  if (moving && session.mode === "foot" && !riding && player.down <= 0 && v.vel.length() > 5 && Math.abs(v.pos.y - player.pos.y) < 1.5 &&
    player.pos.y < v.pos.y + vehTop(v) - 0.45 &&
    boxDist(player.pos.x, player.pos.z, v.pos.x, v.pos.z, v.heading, v.halfW, v.halfL) < 0.35 && !passiveBlocks(v.peerId)) hitByVehicle(v.vel.x, v.vel.z, v.vel.length());
  return boxContact;
}
export function updateRemoteCops(p, s, dt, age, k) {
  // police cars
  _seen.clear();
  const convoy = s.cg ? (s.cc || []).concat(s.cg) : s.cc || [];
  for (const c of s.army ? convoy.concat([s.army]) : convoy) {
    const [id, x, z, h, vx, vz, on, wr] = c;
    _seen.add(id);
    let e = p.copCars.get(id);
    if (!e) {
      const v = buildRemoteVehicle(c === s.army ? {k:"tank",c:0x556345} : c.length >= 11 ? { k: "boat", c: BOAT_TYPES.patrol.col } : { k: "police" });
      if (v.isBoat) fitGuard(v);
      v.netId = id; v.peerId = p.id;
      e = { v, x, z, h }; p.copCars.set(id, e);
    }
    const v = e.v, tx = x + vx * age, tz = z + vz * age;
    if (Math.hypot(tx - e.x, tz - e.z) > 15) { e.x = tx; e.z = tz; e.h = h; }
    e.x += (tx - e.x) * k; e.z += (tz - e.z) * k;
    let dh = h - e.h;
    while (dh > Math.PI) dh -= Math.PI * 2;
    while (dh < -Math.PI) dh += Math.PI * 2;
    e.h += dh * k;
    v.pos.set(e.x, v.isBoat || v.isTank ? c[8] : 0, e.z); v.heading = e.h; v.vel.set(vx, 0, vz); v.wreck = !!wr;
    v.group.position.copy(v.pos); v.group.rotation.y = v.heading;
    const ph = Math.sin(simNow * 13 + id) > 0;
    if (v.isTank) {
      v.turret.want = c[9]; v.turret.wantE = c[10];
      if (c[11]) v.turret.kick = 1;
      stepTank(v,dt);
    }
    if (v.isBoat) {
      v.body.rotation.set(c[9], 0, c[10]);
      v.waterMask.visible = !wr;
      boatFoam(v, waterAt(v.pos.x, v.pos.z)?.y);
      v.lbR.emissiveIntensity = on && ph && !wr ? 2.2 : 0.15;
      v.lbB.emissiveIntensity = on && !ph && !wr ? 2.2 : 0.15;
    }
    if (!v.isBoat && v.lbR) v.lbR.color.setHex(0xff2030).multiplyScalar(on && ph ? 3.2 : 0.35);
    if (!v.isBoat && v.lbB) v.lbB.color.setHex(0x2060ff).multiplyScalar(on && !ph ? 3.2 : 0.35);
    for (const w of v.wheels) if (w.t) w.t.rotation.x += (Math.hypot(vx, vz) / (v.wr || 0.38)) * dt;
    remoteVehs.push(v);
    remoteVehContact(v, true);
  }
  for (const [id, e] of p.copCars) if (!_seen.has(id)) { if (e.v.isTank) clearTankPeer(e.v); else disposeVehicle(e.v); p.copCars.delete(id); }
  // officers on foot
  _seen.clear();
  for (const c of s.cp || []) {
    const [i, x, z, h, sp, aim, down] = c;
    _seen.add(i);
    let e = p.copPeds.get(i);
    if (!e) {
      const rig = makeHuman({ skin: [0xd9a878, 0x8d5a3b, 0xe8bc96, 0x5c3a24][i % 4], hair: 0x111522, top: COP_LOOK.top, bottom: COP_LOOK.bot, shoe: 0x111111 });
      const gun = buildWeapon(WEAPONS[WI.pistol], gunMat, woodMat); gun.position.y = -0.25; rig.foreL.add(gun);
      e = { rig, gun, x, z, h, walkT: 0, tilt: 0, proxy: { pos: new THREE.Vector3(x, 0, z), seat: 0, state: "cop", cop: true, remote: true, peer: p, idx: i, ko: false, heading: h, mad: 0 } };
      p.copPeds.set(i, e);
    }
    if (Math.hypot(x - e.x, z - e.z) > 6) { e.x = x; e.z = z; }
    const vx = Math.sin(h) * sp, vz = Math.cos(h) * sp;
    e.x += (x + vx * age - e.x) * k; e.z += (z + vz * age - e.z) * k;
    let dh = h - e.h;
    while (dh > Math.PI) dh -= Math.PI * 2;
    while (dh < -Math.PI) dh += Math.PI * 2;
    e.h += dh * k;
    e.tilt += ((down ? -Math.PI / 2 : 0) - e.tilt) * Math.min(1, 8 * dt);
    const r = e.rig;
    r.g.position.set(e.x, down ? 0.13 : 0, e.z); r.g.rotation.set(e.tilt, e.h, 0, "YXZ");
    e.walkT += sp * 3.1 * dt;
    const amp = Math.min(sp / 4.6, 1) * 0.62, sw = Math.sin(e.walkT);
    r.legL.rotation.x = sw * amp; r.legR.rotation.x = -sw * amp; bendKnees(r, e.walkT, amp, down);
    r.hips.position.y = 0.94 + Math.abs(Math.cos(e.walkT)) * 0.05 * amp;
    if (aim && !down) { r.armL.rotation.set(-1.52, 0, 0.25); r.foreL.rotation.set(0, 0, 0); r.armR.rotation.set(-1.4, 0, -0.42); r.foreR.rotation.set(-0.12, 0, 0); }
    else { r.armL.rotation.set(-sw * amp * 0.75 - (down ? 2.4 : 0), 0, 0.05); r.armR.rotation.set(sw * amp * 0.75 - (down ? 2.4 : 0), 0, -0.05); r.foreL.rotation.set(-0.25, 0, 0); r.foreR.rotation.set(-0.25, 0, 0); }
    e.gun.visible = !!aim && !down;
    e.proxy.pos.set(e.x, 0, e.z); e.proxy.heading = e.h; e.proxy.state = down ? "down" : "cop";
    remoteTargets.push(e.proxy);
  }
  for (const [i, e] of p.copPeds) if (!_seen.has(i)) { disposeGroup(e.rig.g); p.copPeds.delete(i); }
}
// Hide only the parked copy while a peer occupies its berth. Restore on departure or disconnect.
const occupied = new Set();
export function syncBerths() {
  if (!online() && !occupied.size) return;
  occupied.clear();
  if (online()) for (const p of net.peers.values()) {
    const s = p.st?.v, local = s?.k === "boat" && BOATS[s.berth];
    if (!local || !local.home || (local === car && session.mode !== "foot")) continue;
    if (Math.hypot(local.pos.x-local.home.x,local.pos.z-local.home.z) < 1 &&
        Math.hypot(local.pos.x-s.x,local.pos.z-s.z) < local.bt.L) occupied.add(local);
  }
  for (const v of BOATS) {
    const claimed = occupied.has(v);
    if (claimed !== !!v.sharedBerth) {
      v.sharedBerth = claimed;
      v.group.visible = !claimed;
    }
  }
}
// In a squeeze, the last collision can undo a previous correction. Resolve
// residual penetration against the displayed remote body only, preserving
// its packet and interpolation anchor. No second impact, damage or impulse.
function clearCarGaps() {
  for (const p of net.peers.values()) {
    const v = p.veh;
    if (!p.st?.v || !v?.group.visible || v.isBoat || v.isHeli || v.isBike ||
        Math.abs(car.pos.y - v.pos.y) >= 2 || Math.abs(car.pos.x - v.pos.x) >= 9 ||
        Math.abs(car.pos.z - v.pos.z) >= 9) continue;
    const hit = peerBoxHit(car, v, net.id < p.id ? -1 : 1);
    if (!hit || hit.pen < .001) continue;
    const x = v.pos.x, z = v.pos.z;
    v.pos.x -= hit.nx * hit.pen;
    v.pos.z -= hit.nz * hit.pen;
    constrainPeerPush(v, x, z, null);
    const dx = v.pos.x - x, dz = v.pos.z - z;
    v.group.position.x += dx; v.group.position.z += dz;
    for (const occupant of net.peers.values()) {
      const seat = occupant.st?.rd;
      const driver = occupant === p && p.st.m === "d";
      const passenger = seat && seat[0] === p.id && (seat[2] == null || seat[2] === p.vehKey);
      if (!driver && !passenger) continue;
      occupant.x += dx; occupant.z += dz;
      occupant.rig.g.position.x += dx; occupant.rig.g.position.z += dz;
      occupant.tag.position.x += dx; occupant.tag.position.z += dz;
    }
  }
}
// ---- 32.4 message diet (docs/handoff/online.md): my state ("s") goes out at 10 Hz (was 12), and not at all while
// nothing moves and nothing changed since the last one sent, apart from a keep-alive. Nothing else is touched:
// events ("e"), direct messages ("d"), the race grid and the host's world ("w", 8 Hz) go out as before.
//   hz     sends a second while anything changes
//   keep   s between keep-alives while idle (parked, standing, a menu open, an interior), so friends' interpolation
//          and anything that asks "is their state fresh" keep working; leaving is the server's "leave", not a timeout
//   close  keep-alive while state freshness is checked: a crew (crew-rescue.js wants < 1.2 s, driver-swap.js and
//          getaway.js < 1.5 s), riding with someone, a race, a minigame or a wrestling match
// on = false (tests only) sends every tick at hz, as before 32.4.
export const DIET = { hz: 10, keep: 1, close: 0.5, on: true, predict: 0.2 };
export const dietStats = { sent: 0, skipped: 0 };
// predict: how long a friend's last state is extrapolated, and moved along, after it arrives (unchanged by 32.4:
// 0.2 s is two packets at 10 Hz; check:netdiet measured 0.25 s no smoother at 40-140 ms delay, and check:peercar
// holds a lost connection to 0.2 s of coasting). An idle friend's last state has no speed, so the gaps between
// keep-alives hold them still.
const ONE_SHOT = ["sh", "bm", "rq", "gq", "lk"];   // shots, booms, rockets and grenades in the air, my look: always sent
const SLOW = 0.05;                                   // m/s: below this, "not moving"
let dietLast = null, dietAt = -1e9, dietWho = "";
export function resetDiet() { dietLast = null; dietAt = -1e9; dietWho = ""; }
// the same state as the last one sent (to the 2 cm / 0.015 rad the packet carries; the top-level look is left out)
function sameState(a, b, top) {
  if (a === b) return true;
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) < 0.015;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  let na = 0, nb = 0;
  for (const k of ka) if (!(top && k === "lk") && a[k] !== undefined) { na++; if (!sameState(a[k], b[k], false)) return false; }
  for (const k of kb) if (!(top && k === "lk") && b[k] !== undefined) nb++;
  return na === nb;
}
const slow = (x) => !x || Math.abs(x) < SLOW;
function stillState(m) {
  if (!slow(m.sp) || m.ai || m.tb || m.at) return false;
  if (m.mv && !(slow(m.mv[0]) && slow(m.mv[1]))) return false;
  if (m.v && !(slow(m.v.vx) && slow(m.v.vz) && slow(m.v.vy))) return false;
  return true;
}
function closeWatch() {
  if (riding || race || inMatch() || actCur()) return true;
  if (crew.active()) return true;
  for (const p of net.peers.values()) if (p.st?.rd && p.st.rd[0] === net.id) return true;   // someone riding with me
  return false;
}
// the 10 Hz send's gate: the guard groups I'm near go into my state first (guards-net.js gd: a few bytes, only while
// near one), then the diet decides
const guardGate = (m) => { gnAnnounce(m); return DIET.on ? dietGate(m) : true; };
// sendState's gate: true = send this one
export function dietGate(m) {
  const now = performance.now() / 1000;
  let who = net.id || "";
  for (const id of net.peers.keys()) who += "," + id;   // someone new joined (or I rejoined): they get me at once
  const send = () => { dietLast = m; dietAt = now; dietWho = who; dietStats.sent++; return true; };
  if (!DIET.on || !dietLast || who !== dietWho || !(net.ws && net.ws.readyState === 1)) return send();
  for (const k of ONE_SHOT) if (m[k]) return send();
  if (now - dietAt >= (closeWatch() ? DIET.close : DIET.keep) - 1e-6) return send();
  if (!stillState(m) || !stillState(dietLast) || !sameState(m, dietLast, true)) return send();
  dietStats.skipped++;
  return false;
}
// Predict only between recent packets. Small changes in arrival time should
// not cause repeated acceleration on a straight road. Apply slower correction
// only along the direction of travel, keeping turns and stops responsive.
function motionAdjustment(dx, dz, vx, vz, step, k, smooth) {
  const speed2 = vx * vx + vz * vz;
  if (!step || speed2 < .25) return 0;
  const error = (dx * vx + dz * vz) / speed2 - step;
  if (Math.abs(error) >= .2) return 0;
  const weight = Math.min(1, (.2 - Math.abs(error)) / .1);
  return (smooth - k) * error * weight;
}
const nearbyFeet = [];
export function netTick(dt, now) {
  nearbyFeet.length = 0;
  syncBerths();
  remoteTargets.length = 0; remoteVehs.length = 0;
  actNetTick(dt);   // stage 23: a minigame host's enemies, drawn and shootable on members' screens (activity.js)
  if (!online()) return;
  const myNow = performance.now() / 1000;
  const k = 1 - Math.exp(-14 * dt);
  const smooth = 1 - Math.exp(-4 * dt);
  const startX = player.pos.x, startZ = player.pos.z;
  let carContact = false;
  for (const p of net.peers.values()) {
    const s = p.st;
    if (!s) continue;
    const elapsed = Math.max(0, myNow - p.rt), age = Math.min(DIET.predict, elapsed);
    // Advance between packets, smoothing only the error. Stop predicting
    // after a missed pair of packets instead of coasting through junctions.
    const step = elapsed < DIET.predict ? dt : 0;
    const advance = step * (1 - k);
    const driving = s.m === "d" && s.v;
    // their car: extrapolate a little along its velocity, ease toward it
    if (p.veh?.group.visible && s.v) {
      const v = p.veh, sv = s.v;
      const tx = sv.x + sv.vx * age, tz = sv.z + sv.vz * age;
      if (Math.hypot(tx - p.vx, tz - p.vz) > 12) { p.vx = tx; p.vz = tz; p.vh = sv.h; }
      else {
        const dx = tx - p.vx, dz = tz - p.vz;
        const travel = advance + motionAdjustment(dx, dz, sv.vx, sv.vz, step, k, smooth);
        p.vx += dx * k + sv.vx * travel;
        p.vz += dz * k + sv.vz * travel;
      }
      const climb = v.isHeli ? THREE.MathUtils.clamp(sv.vy || 0, -12, 12) : 0;
      const dy = sv.y + climb * age - p.vy;
      p.vy += dy * k + climb * (advance + motionAdjustment(dy, 0, climb, 0, step, k, smooth));
      if (climb < 0) p.vy = Math.max(p.vy, Math.min(sv.y, landHeightAt(p.vx, p.vz, sv.y)));
      let dh = sv.h - p.vh;
      while (dh > Math.PI) dh -= Math.PI * 2;
      while (dh < -Math.PI) dh += Math.PI * 2;
      p.vh += dh * k;
      v.pos.set(p.vx, p.vy, p.vz); v.heading = p.vh; v.vel.set(sv.vx, 0, sv.vz);
      v.group.position.copy(v.pos);
      if (v.isBoat) {
        v.group.rotation.y = v.heading;
        v.body.rotation.set(sv.pt || 0, 0, sv.rl || 0);
        v.spool = sv.wr ? 0 : 1; v.waterMask.visible = !sv.wr;
        boatFoam(v, waterAt(v.pos.x, v.pos.z)?.y);
      } else if (v.isHeli) v.group.rotation.y = v.heading;
      else groundTilt(v, dt, v.pos.y > groundHeightAt(v.pos.x, v.pos.z, v.pos.y) + 0.3);   // tilts on ramps like your own (ground-tilt.js)
      if (!!sv.rs !== !!v.raceSkinOn) setRaceSkin(v, !!sv.rs);
      if (v.raceSkinOn) {
        setFlats(v, sv.tp || 0);
        v.group.rotation.set(sv.pt || 0, v.heading, sv.rl || 0, "YXZ");
        raceSkinTick(v, dt, Math.hypot(sv.vx, sv.vz), 0);
        v.boosting = sv.bo ? 1 : 0;
      }
      v.tailMat.emissiveIntensity = sv.wr ? 0 : sv.b ? 3.2 : 0.8;
      v.health = sv.hp; v.wreck = !!sv.wr;
      const spin = (sv.vx * Math.sin(v.heading) + sv.vz * Math.cos(v.heading)) * step / (v.wr || .38);
      const steer = THREE.MathUtils.clamp(sv.steer || 0, -1.4, 1.4);
      for (const w of v.wheels) {
        if (w.t) w.t.rotation.x += spin;
        if (w.h && w.t) w.h.rotation.x = w.t.rotation.x;
        if (w.front && w.g) w.g.rotation.y += (steer - w.g.rotation.y) * k;
      }
      if (sv.fw || v.fold || v.floatOn) {
        foldWheels(v, dt, !!sv.fw && !sv.rs && !v.wreck && v.wheels.length === 4 && !v.isTank);
        wheelWake(v, dt);
      }
      if (v.turret) { v.turret.want = sv.tu || 0; v.turret.wantE = sv.ge || 0; if (sv.fk) v.turret.kick = 1; stepTank(v, dt); }   // stage 25: a friend's tank turret
      if (v.isHeli) {   // rotors turn while they're flying (and wind down once parked)
        v.spool = THREE.MathUtils.clamp((v.spool || 0) + (driving ? 0.5 : -0.25) * dt, 0, 1);
        v.rotor.rotation.y += v.spool * 30 * dt; v.tailRotor.rotation.x += v.spool * 42 * dt;
        if (v.heliParts) heliRotorFx(v.heliParts, v.spool, simNow);
        // tail swing (Shift + A / D): bank into it, nose down a touch, tail kicking out, eased so 10 Hz updates look smooth
        const sw = sv.sw || 0;
        v.swingK = (v.swingK || 0) + (sw - (v.swingK || 0)) * Math.min(1, 8 * dt);
        heliSwingPose(v, v.swingK, dt);
        // standing on the ground: skids on the slope, like my own (ground-tilt.js heliRest, Dec 15)
        const rest = v.pos.y - landHeightAt(v.pos.x, v.pos.z, v.pos.y) < 0.3 ? heliRest(v, _hrR, landHeightAt) : null, kT = rest ? 8 : 3;
        v.roll = (v.roll || 0) + ((rest ? rest.r : -v.swingK * 0.16) - (v.roll || 0)) * Math.min(1, kT * dt);
        v.pitch = (v.pitch || 0) + ((rest ? rest.p : Math.abs(v.swingK) * 0.06) - (v.pitch || 0)) * Math.min(1, kT * dt);
        v.restL = (v.restL || 0) + ((rest ? rest.l : 0) - (v.restL || 0)) * Math.min(1, 8 * dt);
        if (v.restL > 0.002) v.group.position.y += v.restL;
        v.body.rotation.set(v.pitch, v.tailKick, v.roll);
        v.tailRotor.rotation.x += v.spool * 70 * Math.abs(v.swingK) * dt;
      }
      remoteVehs.push(v);
      if (remoteVehContact(v, driving)) carContact = true;
      vehicleFx(v, dt);
    }
    // them on foot
    const r = p.rig;
    if (p.leaned) { resetLean(r); p.leaned = false; }   // P4: back from a lean out of a window
    p.gun.visible = true;
    r.g.visible = !driving && s.m !== "x";
    if (r.g.visible) {
      if (Math.hypot(s.p[0] - p.x, s.p[2] - p.z) > 6) { p.x = s.p[0]; p.z = s.p[2]; }
      const vx = s.mv?.[0] ?? Math.sin(s.h) * s.sp, vz = s.mv?.[1] ?? Math.cos(s.h) * s.sp;
      const dx = s.p[0] + vx * age - p.x, dz = s.p[2] + vz * age - p.z;
      const travel = advance + motionAdjustment(dx, dz, vx, vz, step, k, smooth);
      p.x += dx * k + vx * travel;
      p.y += (s.p[1] - p.y) * k;
      p.z += dz * k + vz * travel;
      let dh = s.h - p.h;
      while (dh > Math.PI) dh -= Math.PI * 2;
      while (dh < -Math.PI) dh += Math.PI * 2;
      p.h += dh * k;
      if (!wrestlePeer(p, s, dt, now)) posePeer(p, s, dt, age);   // wrestling: their match pose (38-wrestling.js)
      if (s.rd) {   // a passenger: sit them in the vehicle they're riding in
        // only in the vehicle they got into: a friend who rode in my car isn't drawn in my helicopter (Dec 15)
        const rk = s.rd[2], hp = s.rd[0] === net.id ? null : net.peers.get(s.rd[0]);
        const hv = s.rd[0] === net.id ? (session.mode === "drive" && (rk == null || rk === myVehKey(car)) ? car : null)
          : hp && hp.veh && (rk == null || rk === hp.vehKey) ? hp.veh : null;
        if (hv?.isBoat && s.rd[5]) {
          // Boarding uses the transmitted climbing pose until the passenger reaches the seat.
          p.deck = null;
        } else if (hv && peerDeck(p, hv, s.rd, k)) {
          r.g.position.set(p.x, p.y, p.z);
        } else if (hv) {
          seatWorld(hv, s.rd[1], _seatW);
          p.x = _seatW.x; p.y = _seatW.y; p.z = _seatW.z; p.h = hv.heading;
          r.g.position.set(p.x, p.y, p.z); r.g.rotation.set(0, p.h, 0);
          const rec = _seatW.rec || 0;   // reclined seat (seat-fit.js)
          bendKnees(r, 0, 0, true);
          const lg = _seatW.leg ?? 1.5; r.legL.rotation.x = -lg + rec; r.legR.rotation.x = -lg + rec; r.hips.position.y = 0.42; r.hips.rotation.x = -rec;
          r.armL.rotation.x = -0.5 + rec; r.armR.rotation.x = -0.5 + rec; r.headG.rotation.x = rec * 0.7;
          // P5: a passenger aiming turns in the seat toward it and points the gun, any direction (Dec 15; ride-aim.js)
          r.hips.rotation.y = 0; r.headG.rotation.y = 0; r.legL.rotation.y = r.legL.rotation.z = 0; r.legR.rotation.y = r.legR.rotation.z = 0;
          const wq = WEAPONS[s.w] || WEAPONS[0];
          seatLocal(hv, s.rd[1], _rsL);
          const rSide = hv.isBike ? 0 : Math.sign(_rsL.x) || 1;
          const ay = s.ay != null ? clampRideYaw(s.ay, rSide) : null, ap = clampRidePitch(s.ap || 0);
          if (s.a && ay != null && p.gun.children[0] && !wq.melee) {
            twistSeated(r, twistFor(ay), ay, 1);
            const h = p.h + ay, cp = Math.cos(ap);
            _pAim.set(p.x + Math.sin(h) * 30 * cp, p.y + 1.0 + Math.sin(ap) * 30, p.z + Math.cos(h) * 30 * cp);
          }
          // P4: and leans out of their window to shoot out of their own side
          const rAim = !!s.a && ay != null && !wq.melee;
          peerLean(p, rAim, ay || 0, rSide || 1, false, hv, dt);
          leanOut(r, p.db.l, false); p.leaned = true;
          if (s.a && s.ay != null && p.gun.children[0] && !wq.melee) aimGunHand(r, p.gun, wq, _pAim, 0, 1);   // (the arm again, after the lean)
        }
      }
      if (!p.proxy) p.proxy = { pos: new THREE.Vector3(), seat: 0, state: "pvp", remote: true, pvp: true, peer: p, idx: -1, ko: false, heading: 0, mad: 0 };
      if (!s.ai || s.ai === 3) {   // (14.8: a friend mid-jump can be hit too)
        const hostile = (p.hitMeT || -99) > myNow - 15;
        const pr = p.proxy;
        pr.pos.set(p.x, p.y, p.z); pr.heading = p.h; pr.mad = hostile ? 1 : 0;
        pr.state = Math.abs(s.tl || 0) > 0.5 ? "down" : hostile ? "fight" : "pvp";
        pr.stc = s.stc || null;   // P2: crouched / prone friends are a lower or a flat target
        remoteTargets.push(pr);
      }
      if (s.ai && s.ai !== 3) {   // skydiving / parachuting (3, a hop, is drawn standing below)
        if (s.ai === 1) {   // freefall: their body angle (belly, tracking or head-down) turned about the hips
          const tl = s.tl || 1.35, dv = s.dv || [0, 0, 0];
          r.g.position.set(p.x, p.y, p.z); r.g.rotation.set(tl, p.h, 0, "YXZ"); hipPivot(r, tl, p.h);
          airLimbs(r, dv[0], dv[1], dv[2]);
          // stage 14.8: shooting in freefall: the gun arm reaches out to the aim, the rest keeps flying
          const wq = WEAPONS[s.w] || WEAPONS[0];
          if (s.a && s.ay != null && p.gun.children[0] && !wq.melee) {
            const yaw = clampArc(s.ay), h = p.h + yaw, cp = Math.cos(s.ap || 0);
            _pAim.set(p.x + Math.sin(h) * 30 * cp, p.y + 1.42 + Math.sin(s.ap || 0) * 30, p.z + Math.cos(h) * 30 * cp);
            oneHandAim(r, p.gun, wq, _pAim, 0, 1);
          }
        }
        else {
          r.armL.rotation.set(-2.6, 0, -0.35); r.armR.rotation.set(-2.6, 0, 0.35); r.foreL.rotation.set(-0.7, 0, 0); r.foreR.rotation.set(-0.7, 0, 0);
          // stage 14.6: shooting under the canopy: one hand stays on its toggle, the gun arm swings round to the aim
          const wq = WEAPONS[s.w] || WEAPONS[0];
          if (s.a && s.ay != null && p.gun.children[0] && !wq.melee) {
            const yaw = clampArc(s.ay), turn = canopyTurn(yaw);
            r.hips.rotation.y = turn; r.headG.rotation.y = Math.max(-0.6, Math.min(0.6, (yaw - turn) * 0.5));
            const h = p.h + yaw, cp = Math.cos(s.ap || 0);
            _pAim.set(p.x + Math.sin(h) * 30 * cp, p.y + 1.42 + Math.sin(s.ap || 0) * 30, p.z + Math.cos(h) * 30 * cp);
            oneHandAim(r, p.gun, wq, _pAim, 0, 1);
          }
        }
      }
      // Never shove somebody on a different floor, in a seat or grappling.
      if (session.mode === "foot" && !riding && !s.rd && !s.wr && !inMatch() &&
          !player.air && !player.climb && !player.down && !s.ai && !s.cl && Math.abs(s.tl || 0) < .5 &&
          Math.abs(player.pos.y - p.y) < 1.45) {
        const dx = player.pos.x - p.x, dz = player.pos.z - p.z, d = Math.hypot(dx, dz);
        if (d < 2) nearbyFeet.push(p);
        if (d < .74) {
          const nx = d > 1e-5 ? dx / d : net.id < p.id ? -1 : 1, nz = d > 1e-5 ? dz / d : 0;
          player.pos.x = p.x + nx * .74; player.pos.z = p.z + nz * .74;
          const inward = player.vel.x * nx + player.vel.z * nz;
          if (inward < 0) { player.vel.x -= inward * nx; player.vel.z -= inward * nz; }
        }
      }
    }
    if (driving && p.veh?.group.visible && !p.veh.isHeli && s.m !== "x") drawDriver(p, s, dt);   // P4: at the wheel
    else if (p.db && !s.rd) { p.db.l = 0; p.db.v = 0; p.db.w = 0; p.db.vx = p.db.vz = null; }
    setPack(r, r.g.visible ? s.pk || 0 : 0, dt);   // stage 14.6: their parachute pack
    if (s.ai === 2 && r.g.visible) {
      if (!p.chute) p.chute = makeChute(s.cs ?? 3);
      paintChute(p.chute, s.cs ?? 3);
      p.chute.visible = true; p.chute.position.set(p.x, p.y, p.z); p.chute.rotation.set(0, p.h, 0);
    } else if (p.chute) p.chute.visible = false;
    updateRemoteCops(p, s, dt, age, k);
    // name tag over their head (or their car)
    if (driving && p.veh) p.tag.position.set(p.veh.pos.x, p.veh.pos.y + p.veh.bodyY + 1.9, p.veh.pos.z);
    else p.tag.position.set(p.x, p.y + 2.35, p.z);
    p.tag.visible = (s.m !== "x" || !!p.veh) && !actHides(p.id);   // (no name tag over a hidden fugitive)
    const dc = p.tag.position.distanceTo(camera.position);
    const ts = THREE.MathUtils.clamp(dc * 0.085, 0.55, 4.5);   // roughly constant size on screen
    p.tag.scale.set(1.9 * ts, 0.48 * ts, 1);
  }
  if (carContact && net.peers.size > 1) clearCarGaps();
  if (player.pos.x !== startX || player.pos.z !== startZ) {
    if (nearbyFeet.length > 1) clearFootGap(player.pos, nearbyFeet, startX, startZ);
    pushFromVehicles(player);
    pushWorld(player, .35);
    player.rig.g.position.x += player.pos.x - startX;
    player.rig.g.position.z += player.pos.z - startZ;
  }
  // send mine
  net.sendT -= dt;
  if (net.sendT <= 0) { net.sendT = Math.max(0, net.sendT + 1 / DIET.hz); sendState(guardGate); }   // 32.4: 10 Hz, idle skipped
  if (!isGuest() && net.peers.size) {
    net.worldT -= dt;
    if (net.worldT <= 0) {
      net.worldT = Math.max(0, net.worldT + 1 / 8);
      // These snapshots are replaceable. Never queue stale traffic ahead of actions.
      if (!(net.ws?.bufferedAmount > 32768)) sendWorld(now);
    }
  }
}
export function posePeer(p, s, dt, age) {
  const r = p.rig;
  r.g.position.set(p.x, p.y, p.z);
  r.g.rotation.set(s.tl || 0, p.h, 0, "YXZ");
  p.walkT += s.sp * 3.1 * dt;
  const amp = Math.min(s.sp / 4.6, 1) * 0.62, sw = Math.sin(p.walkT);
  r.legL.rotation.x = sw * amp; r.legR.rotation.x = -sw * amp; bendKnees(r, p.walkT, amp, !!s.tl);
  r.hips.position.y = 0.94 + Math.abs(Math.cos(p.walkT)) * 0.05 * amp;
  r.hips.rotation.set(0, 0, 0); r.headG.rotation.set(0, 0, 0);
  const eb = -0.22 - (s.sp > 4.5 ? 0.75 : 0);
  const setA = (arm, fore, a) => { arm.rotation.set(a[0], a[1], a[2]); fore.rotation.set(a[3], 0, 0); };
  setA(r.armL, r.foreL, [-sw * amp * 0.75, 0, 0.05, eb]);
  setA(r.armR, r.foreR, [sw * amp * 0.75, 0, -0.05, eb]);
  // stage 14.1: friends walk and run with planted feet too (gait.js); lying down / tumbling keeps the old swing
  r.legL.rotation.z = r.legR.rotation.z = 0;
  // P2: their crouch / prone, eased so a 10 Hz state still looks smooth
  const kS = Math.min(1, 8 * dt), stc = !s.tl && !s.tb && !s.ai ? s.stc : null;
  p.stcC = (p.stcC || 0) + ((stc ? stc[0] : 0) - (p.stcC || 0)) * kS;
  { const dp = (stc ? stc[1] : 0) - (p.stcP || 0); p.stcP = (p.stcP || 0) + Math.max(-2.4 * dt, Math.min(2.4 * dt, dp)); }   // getting down / up at your pace
  if (p.stcC < 0.003) p.stcC = 0; if (p.stcP < 0.003) p.stcP = 0;
  if (!s.tl) {
    if (!p.gait) p.gait = { p: 0, k: 0, walkT: p.walkT, ve: 0 };
    const g = gaitAdvance(p.gait, s.sp, dt);
    p.walkT = p.gait.walkT;
    r.hips.position.y = poseGait(r, p.gait, g, 0, s.sp, s.sp, 0.34 * p.stcC * (1 - p.stcP), s.a ? 1 : 0);
    r.legL.rotation.x -= r.gaitPitch; r.legR.rotation.x -= r.gaitPitch;   // the captured lean mustn't drag the planted feet
  }
  const w = WEAPONS[s.w] || WEAPONS[0];
  if (s.a) {
    setA(r.armL, r.foreL, [-1.52, 0, 0.25, 0]);
    if (w.long) setA(r.armR, r.foreR, [-1.15, 0, -0.55, -0.7]); else setA(r.armR, r.foreR, [-1.4, 0, -0.42, -0.12]);
  } else if (s.g || s.ak) {
    r.hips.position.y -= 0.06; r.hips.rotation.x = 0.1;
    const GL = s.bl ? BLOCK_L : GUARD_L, GR = s.bl ? BLOCK_R : GUARD_R;
    setA(r.armL, r.foreL, GL); setA(r.armR, r.foreR, GR);
    const a = s.ak && ATK[s.ak];
    if (a) {
      const o = attackPose(_peerA, a, Math.min(a.dur, s.at + age), a.side ? GR : GL);
      if (a.side) setA(r.armR, r.foreR, o); else setA(r.armL, r.foreL, o);
      r.hips.rotation.y = attackTwist(a, Math.min(a.dur, s.at + age));
      applyAttackBody(r, a, Math.min(a.dur, s.at + age));   // P1 melee: the same coil, lean and follow-through as yours
    }
  }
  if (w.id === "axe" && !s.tl && !s.tb && p.gun.children[0]) poseAxe(r, p.gun.children[0], s.ak === "axe" && ATK.axe ? Math.min(ATK.axe.dur, s.at + age) : -1, performance.now() / 1000);   // R22: the battle axe (axe.js)
  if (s.rn != null) {   // P1 melee: they got hit: their body rocks and wobbles back (one kick per hit)
    const fresh = s.rn !== p.rnWas || (s.rk && !p.rkWas);
    if (fresh && p.rnWas != null) {
      if (p.predN > 0 && performance.now() - (p.predT || 0) < 700) p.predN--;   // already shown when you landed it
      else swayHit(p.sw ||= newSway(), s.rk || "head", s.rs || 1, s.ra || 1);
    }
    p.rnWas = s.rn; p.rkWas = !!s.rk;
    if (p.predN && performance.now() - (p.predT || 0) > 700) p.predN = 0;
  } else if (s.rk) {   // an older game: the plain hit pose
    if (s.rk === "hook") r.headG.rotation.y = 0.6; else if (s.rk === "body") r.hips.rotation.x += 0.4; else { r.headG.rotation.x = -0.6; r.hips.rotation.x -= 0.25; }
  }
  if (p.sw && p.sw.on) { stepSway(p.sw, dt); if (!s.tl && !s.tb) applySway(r, p.sw); }
  if (s.tb) {   // rolling along the road after bailing out of something fast
    const phi = s.tb[0] + s.tb[1] * Math.min(age, 0.25);
    tumbleQuat(r.g.quaternion, phi, s.tb[2], s.tb[3]);
    r.g.position.y += tumbleLift(phi);
    setA(r.armL, r.foreL, [-2.15, 0, -0.55, -1.9]); setA(r.armR, r.foreR, [-2.15, 0, 0.55, -1.9]);
    r.legL.rotation.x = -0.75; r.legR.rotation.x = -0.55; r.hips.rotation.x = 0.25; r.headG.rotation.x = 0.45;
    r.shinL.rotation.x = 1.1; r.shinR.rotation.x = 0.9;   // tucked
  }
  {   // (always called: with no stance it only puts the shoes back)
    if (p.stcP) p.crawl = (p.crawl || 0) + Math.min(s.sp, 2) * 5.2 * dt;
    poseStance(r, _pPos.set(p.x, p.y, p.z), p.h, p.stcC, p.stcP, p.crawl, Math.min(1, s.sp / 1.2), !!s.a, null, !s.tl);
  }
  // the weapon in their hand
  syncPeerGun(p, s);
  // R15: the guns they carry, on their thighs and back (no swap motion: the gun goes from its place to the hand)
  if (s.cr) updateCarry(r, carryFromNet(s.cr, p.carry || (p.carry = {})), (WEAPONS[s.w] || WEAPONS[0]).id, s.ai === 2 || !!s.pk, dt, { level: p.stcP || 0 });
  // R15.7: what they dropped, lying where it fell, and them reaching down to pick something up
  peerDrops(p, s.dr);
  if (s.pu) peerPickupPose(r, s.pu, p.h);
  // stage 14.3: a friend aiming holds the gun the way you do (barrel on the line they face, other hand on the grip)
  const gm = p.gun.children[0], hw = s.a && gm && !s.tl && !s.tb && !s.rl ? 1 : 0;
  p.holdW = (p.holdW || 0) + (hw - (p.holdW || 0)) * Math.min(1, dt * 14);
  if (p.holdW > 0.01 && gm) {
    _pAim.set(p.x + Math.sin(p.h) * 30, p.y + 1.3 - 0.42 * (p.stcC || 0) * (1 - (p.stcP || 0)) - (p.stcP || 0) + (s.ai === 3 ? Math.sin(s.ap || 0) * 30 : 0), p.z + Math.cos(p.h) * 30);   // 14.8: aiming up or down mid-jump
    aimGunHand(r, p.gun, w, _pAim, 0, p.holdW);
    protract(r, w.long ? p.holdW : 0);
    supportHand(r, gripPoint(gm, w.id, _pGrip), p.holdW);
  } else { p.gun.quaternion.identity(); protract(r, 0); }
  // R15.7 a friend with the bat holds it in both hands, carried, in the guard and through the swing, as you do
  if (w.id === "bat" && gm && !s.a && !s.tl && !s.tb && !s.rl && !s.pu && !s.cl) {
    const ak = s.ak === "bat" ? Math.min(ATK.bat.dur, s.at + age) : null;
    p.batG = (p.batG || 0) + (((s.g || s.ak) ? 1 : 0) - (p.batG || 0)) * Math.min(1, dt * 9);
    if (ak != null) r.hips.rotation.x -= attackBody(ATK.bat, ak, _pAb).lean * 0.65;   // round, not pitched forward
    batArms(r, p.gun, ak, p.batG, 1, ATK.bat.at, ATK.bat.dur);
    p.batOn = true;
  } else if (p.batOn) { p.batOn = false; p.gun.position.set(0, -0.25, 0); p.gun.quaternion.identity(); }
  // stage 14.5: a friend climbing (their position comes over the network; the body replays the climb locally)
  if (s.cl && !s.tl && !s.tb) poseClimbPeer(p, r, s.cl, dt, age || 0); else p.climb = null;
  posePeerNades(p, r, s, dt);   // R20: their tactical belt, and their arms taking, arming and throwing a grenade (grenades.js)
  if (!s.tl && !s.tb && !s.cl) poseSwimRemote(p, r, dt, s.sp);   // stage 28: a friend in deep water swims (swim.js)
}

export function init() {
  _shA = new THREE.Vector3(), _shB = new THREE.Vector3();
  // ---- per frame: draw the other players, send mine
  _peerA = [0, 0, 0, 0];
  _seen = new Set();
}
