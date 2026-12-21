import { issueSeat } from "./getaway.js";
// riding in a friend's car/heli
import { boardCrew, crewCapacity, crewSeat, hullWorld, stepCrew } from "./boat-deck.js";
import { boatExitLocal, boatExitDone } from "./boat.js";
import * as THREE from "three";
import { DEFAULT_BINDS, keyLabel } from "../config.js";
import { ui } from "./ctx.js";
import { net, online } from "./00-scene.js";
import { landHeightAt } from "./02-city-build.js";
import { attachHeadlights, car, disposeVehicle, ownCar, set_car, vehicles } from "./04-vehicles.js";
import { boxDist, nearestVehicle, player, session, startEnter, vLocalToWorld } from "./05-player.js";
import { SPAWN } from "./06-skids-input.js";
import { TTYPES } from "./07-traffic.js";
import { crime } from "./11-wanted.js";
import { flash } from "./14-law-loop.js";
import { heliToPad, jumpOut } from "./16-onfoot-falls.js";
import { buildRemoteVehicle } from "./31-online-sync.js";
import { aimPoint, curW, pl } from "./18-combat-core.js";
import { clampRidePoint, rideAimStep } from "./ride-aim.js";
import { netDirect } from "./23-online.js";

import { doorSeat, seatFit } from "./seat-fit.js";
import { ownedRefuse } from "./owned-cars.js";   // 35.3: cars locked to their owner

// state owned by this file
export let riding, rideAsk, carSwap, rideSeats, _seat, pendingSeats;
// setters for other files
export function set_carSwap(v) { return (carSwap = v); }

// nominal spot of passenger seat k (vehicle body frame) and how far forward it may slide
export function seatArgs(v, k, raw) {
  if (v.isHeli) return [k === 0 ? -0.42 : 0.42, v.spec.seatY || 0.6, k === 0 ? 0.55 : -0.7, Infinity];
  const sx = Math.abs(v.seatX ?? 0.42) || 0.42, hz = (v.doors && v.doors[0] ? v.doors[0].hingeZ : 0.6) - 0.52;
  return [k === 0 ? -sx : k === 1 ? sx : -sx, v.spec.seatY || 0.05, k === 0 ? hz : hz - 0.95,
    k > 0 && !raw ? doorSeat(v, 0).z - 0.5 : Infinity];   // the back row stays behind the front row
}
// passenger seat k (0 = front, 1-2 = back), fitted so nobody pokes out (raw = the unfitted spot); out.rec = recline, out.leg = leg angle
export function seatLocal(v, k, out, raw) {
  out.rec = 0; out.leg = 1.5;
  if (v.isBoat) return crewSeat(v, k, out);
  if (v.isBike) return out.set(0, (v.spec.seatY || 0.42) + 0.05, -0.45);
  const [x, y, z, maxZ] = seatArgs(v, k, raw);
  if (raw) return out.set(x, y, z);
  const f = seatFit(v, x, y, z, maxZ);
  out.rec = f.rec; out.leg = f.leg ?? 1.5; out.legsOut = f.legsOut || 0;
  return out.set(f.x, f.y, f.z);
}
export function seatWorld(v, k, out) {
  seatLocal(v, k, _seat);
  if (v.isBoat) { out.rec = 0; out.leg = 1.45; return hullWorld(v, _seat, out); }
  vLocalToWorld(v, _seat.x, _seat.z, out);
  out.y = v.pos.y + _seat.y;
  out.rec = _seat.rec; out.leg = _seat.leg;
  return out;
}
// a friend's vehicle you could ride in (they're driving it)
export function friendRideNear() {
  if (!online() || session.mode !== "foot" || riding || player.air) return null;
  let best = null, bd = 3.2;
  for (const p of net.peers.values()) {
    if (!p.veh || !p.st || p.st.m !== "d" || p.st.v && (p.st.v.rs || p.st.v.wr)) continue;
    const v = p.veh;
    if (Math.abs(v.pos.y - player.pos.y) > (v.isBoat ? 3.4 : 2)) continue;
    const d = boxDist(player.pos.x, player.pos.z, v.pos.x, v.pos.z, v.heading, v.halfW, v.halfL);
    if (d < bd) { bd = d; best = p; }
  }
  if (best && !best.veh.isBoat) {   // only if their car is closer than anything of yours you could get into
    const mine = nearestVehicle(2.8);
    if (mine && boxDist(player.pos.x, player.pos.z, mine.pos.x, mine.pos.z, mine.heading, mine.halfW, mine.halfL) < bd) return null;
  }
  return best;
}
export function askRide(p) {
  if (performance.now() / 1000 - rideAsk < 1) return;
  rideAsk = performance.now() / 1000;
  netDirect(p.id, { k: "ride" });
  flash(`ASKING ${p.name.toUpperCase()} FOR A SEAT…`, "#9fe8ff", 1.2);
}
// driver side: who's riding with me
export function myRiders() {
  const out = [];
  for (const p of net.peers.values()) if (p.st && p.st.rd && p.st.rd[0] === net.id && (p.st.rd[2] == null || p.st.rd[2] === myVehKey(car))) out.push(p);
  return out;
}
export function rideRequest(from) {
  if (session.mode !== "drive" || car.racing || car.wreck) { netDirect(from.id, { k: "seat", s: -1 }); return; }
  const taken = new Set(myRiders().map((p) => p.st.rd[1]));
  for (const q of pendingSeats) if (performance.now() / 1000 - q.t < 3) taken.add(q.s);
  let s = -1;
  for (let k = 0; k < rideSeats(car); k++) if (!taken.has(k)) { s = k; break; }
  if (s >= 0) pendingSeats.push({ s, t: performance.now() / 1000 });
  netDirect(from.id, { k: "seat", s, ticket: s >= 0 ? issueSeat(from, s) : undefined });
  if (s >= 0) flash(`${from.name.toUpperCase()} HOPPED IN`, "#9fe870", 1.6);
}
export function startRide(p, s, ticket) {
  if (s < 0) { flash(`NO SPACE IN ${p.name.toUpperCase()}'S ${p.veh && p.veh.isHeli ? "HELICOPTER" : "RIDE"}`, "#ffd38a", 1.6); return; }
  if (!p.veh || session.mode !== "foot" || riding) return;
  if (p.veh.isBoat && (s >= crewCapacity(p.veh) || friendRideNear() !== p)) return;
  // the vehicle I got into: if they get out and into another one, I don't go with them (Dec 15, his report: riding in
  // his car, his friend was put into his helicopter as his passenger the moment he took one, without doing anything)
  riding = { id: p.id, seat: s, ticket, lost: 0, veh: p.veh, key: p.vehKey };
  if (p.veh.isBoat) boardCrew(riding, p.veh);
  player.seat = 1; player.vel.set(0, 0, 0); player.animSpeed = 0;
  pl.atk = null; pl.block = false;
  flash(`RIDING WITH ${p.name.toUpperCase()} · ${keyLabel((ui.cfgRef.current.binds || DEFAULT_BINDS).enter)} TO GET OUT${ticket ? " · U GPS · I DRIVE" : ""}`, "#9fe870", 2);
}
export function leaveSeat() {
  riding = null; player.seat = 0;
  if (carSwap) { set_car(carSwap); carSwap = null; }
}
export function transferSeat(p, seat, ticket) {
  leaveSeat();
  riding = { id: p.id, seat, ticket, lost: 0, veh: p.veh, key: p.vehKey };
  player.seat = 1; player.animSpeed = 0;
  pl.atk = null; pl.block = false;
  const d = p.st.v;
  p.veh.pos.set(d.x, d.y, d.z);
  p.veh.heading = d.h;
  seatWorld(p.veh, seat, player.pos);
  flash(p.name + " IS DRIVING · U GPS · I DRIVE", "#9fe870", 2);
}
export function endRide(jump) {
  if (!riding) return;
  const p = net.peers.get(riding.id), v = riding.veh || (p && p.veh);   // out of the one I was in, where it was
  leaveSeat();
  if (v?.isBoat) {
    boatExitLocal(v, player, _seat);
    vLocalToWorld(v, _seat.x, _seat.z, player.pos);
    boatExitDone(v, player);
    player.vel.copy(v.vel); player.animSpeed = 0;
  } else if (v) {
    // step out on the side of the seat
    vLocalToWorld(v, (v.halfW + 0.9) * (Math.sign(_seat.x) || -1), 0, player.pos);
    const g = landHeightAt(player.pos.x, player.pos.z, v.pos.y + 1);
    if (v.pos.y - g > 3) {   // out of a helicopter: you're skydiving
      player.pos.y = v.pos.y - 0.5;
      player.air = { vx: v.vel.x, vz: v.vel.z, vy: 0, chute: false, t: 0, hbPrev: true, openT: 0, noChute: false };
    } else player.pos.y = g;
  }
  player.heading = v ? v.heading : player.heading;
  if (!jump) flash("OUT", "#9fe8ff", 0.8);
}
export function updateRide(dt) {
  const p = net.peers.get(riding.id);
  if (p && p.veh !== riding.veh) { endRide(false); return; }   // they're in a different vehicle now: I'm out of the old one
  const v = p && p.veh;
  const ok = p && v && p.st && p.st.m === "d" && !(p.st.v && (p.st.v.rs || p.st.v.wr));
  riding.lost = ok ? 0 : riding.lost + dt;
  if (riding.lost > 0.8 || !online()) { endRide(false); return; }
  if (!ok) return;
  if (v.isBoat && stepCrew(riding, dt)) return;
  seatWorld(v, riding.seat, player.pos);
  player.seatRec = _seat.rec || 0; player.seatLeg = _seat.leg ?? 1.5;
  player.heading = v.heading; player.vel.copy(v.vel); player.animSpeed = 0; player.seat = 1;
  // P5: aiming, you turn in the seat toward the aim, out of your own side (ride-aim.js)
  const aiming = pl.aimT > 0 && !curW().melee;
  if (aiming) { aimPoint(_aimR); clampRideAt(_aimR); (pl.aimAt ||= new THREE.Vector3()).copy(_aimR); }   // only out of your own window
  const ra = rideAimStep(player.pos, v.heading, aiming ? _aimR : null, dt);
  pl.aimYaw = ra.yaw; pl.aimPitch = ra.pitch;
}
const _aimR = new THREE.Vector3();

/* ---- P5: E next to a friend's car. A tap takes it (they're pulled out through the driver's door),
   holding E for E_HOLD seconds gets in as a passenger. ---- */
export const E_HOLD = 0.35, TAKE_MAX = 6;   // seconds to count as a hold; you can't pull anyone out above ~22 km/h
export let eHold = null, takeAsk = 0;
// E went down next to friend p: wait and see whether it's a tap or a hold
export function ePress(p) { if (p.veh?.isBoat) { askRide(p); return; } eHold = { p, held: 0 }; }
// E came up: a tap (if it wasn't already a hold)
export function eRelease() {
  if (!eHold) return false;
  const p = eHold.p; eHold = null;
  takeFromPeer(p);
  return true;
}
// every frame: held long enough = ride along; walked away = forget it
export function stepEHold(dt) {
  if (!eHold) return;
  if (session.mode !== "foot" || riding || friendRideNear() !== eHold.p) { eHold = null; return; }
  eHold.held += dt;
  if (eHold.held >= E_HOLD) { const p = eHold.p; eHold = null; askRide(p); }
}
const peerSpeed = (p) => (p.st && p.st.v ? Math.hypot(p.st.v.vx || 0, p.st.v.vz || 0) : 0);
// tap E: ask their game to pull them out; ours builds the same car and gets in once they say it's done
export function takeFromPeer(p) {
  if (!p || !p.veh || session.mode !== "foot") return;
  if (peerSpeed(p) > TAKE_MAX) { flash("TOO FAST TO PULL THEM OUT", "#ffd38a", 1.2); return; }
  const t = performance.now() / 1000;
  if (t - takeAsk < 1) return;
  takeAsk = t;
  netDirect(p.id, { k: "yank" });
  flash(`PULLING ${p.name.toUpperCase()} OUT…`, "#ffd38a", 1.2);
}
// what a vehicle is, for the friend who takes it (the same fields as my state's m.v)
export function vehData(v) {
  const r2 = (x) => Math.round(x * 100) / 100;
  return { k: v.kind, ty: v.type ? TTYPES.indexOf(v.type) : -1, c: v.col, x: r2(v.pos.x), y: r2(v.pos.y), z: r2(v.pos.z), h: r2(v.heading),
    vx: r2(v.vel.x), vz: r2(v.vel.z), hp: Math.round(v.health) };
}
// my car leaves my world when a friend takes it: my own car goes home, a stored one back to its bay, a helicopter to its pad
export function sendHome(v) {
  if (v === ownCar) {
    v.pos.set(SPAWN.x, 0, SPAWN.z); v.heading = SPAWN.h; v.vel.set(0, 0, 0); v.vy = 0; v.steer = 0; v.airborne = false;
    v.group.position.copy(v.pos); v.group.rotation.y = v.heading;
    for (const d of v.doors || []) { d.target = 0; d.open = 0; }
    return;
  }
  if (v.isHeli) { heliToPad(v); return; }
  if (v.stored) { v.vel.set(0, 0, 0); return; }   // (resetCar puts stored cars back in their bays)
  if (v.victim) { v.victim.state = "init"; v.victim = null; }
  disposeVehicle(v);
  if (car === v) { set_car(ownCar); attachHeadlights(ownCar); }
}
// driver side: a friend tapped E at my door
export function yankRequest(from) {
  const v = car;
  if (session.mode !== "drive" || v.isBoat || v.racing || v.vel.length() > TAKE_MAX + 2 || (v.isHeli && v.airborne)) { netDirect(from.id, { k: "yanked", ok: 0 }); return; }
  if (ownedRefuse(v, from)) { netDirect(from.id, { k: "yanked", ok: 0 }); return; }   // 35.3: your car is locked to you and friends you allow
  const d = vehData(v);
  jumpOut();   // out through the driver's door: a stumble and a roll on the road
  if (v.stored) { set_car(ownCar); attachHeadlights(ownCar); }
  sendHome(v);
  if (v === ownCar) { set_car(ownCar); }
  netDirect(from.id, { k: "yanked", ok: 1, v: d });
  flash(`${from.name.toUpperCase()} PULLED YOU OUT AND TOOK YOUR ${v.isHeli ? "HELICOPTER" : v.isBike ? "BIKE" : "CAR"}`, "#ff8a7a", 2.6);
}
// my side: they're out, so their car is mine now
export function yankDone(from, m) {
  if (!m.ok || !m.v) { flash(`${from.name.toUpperCase()} CAN'T BE PULLED OUT RIGHT NOW`, "#ffd38a", 1.4); return; }
  if (session.mode !== "foot" || riding) return;
  const d = m.v, v = buildRemoteVehicle(d);
  v.remote = false; v.taken = true;
  if (v.kind === "own") v.kind = "jacked";   // a friend's own car: yours to drive, cleared away like any stolen car
  if (v.ai) v.ai.active = false;
  v.pos.set(d.x, d.y || 0, d.z); v.heading = d.h; v.vel.set(d.vx || 0, 0, d.vz || 0);
  if (d.hp != null) v.health = d.hp;
  v.group.position.copy(v.pos); v.group.rotation.y = v.heading;
  if (!vehicles.includes(v)) vehicles.push(v);
  if (from.veh) from.veh.group.visible = false;   // their copy disappears now, not when their next update comes
  startEnter(v);
  crime("jack");
}

export function init() {
  /* =====================================================================
     PASSENGERS — online, hop into a friend's car (3 seats) or helicopter
     (2 seats; bikes take 1 on the back). E next to their vehicle asks for a
     seat; E again gets out (in the air you jump and pull the cord).
     ===================================================================== */
  riding = null, rideAsk = 0, carSwap = null;
  rideSeats = (v) => {   // passenger seats on offer: a supercar has no back seat, and a seat nobody fits in isn't offered
    if (v.isBoat) return crewCapacity(v);
    if (v._rideSeats != null) return v._rideSeats;
    // P5: two-seaters (Ayan GT, supercar, box truck, van, ambulance) take one passenger, other cars three, a helicopter two
    let n = v.isHeli ? 2 : v.isBike ? 1 : v.twoSeater ? 1 : 3;
    while (n > 1 && !v.isBike && !seatFit(v, ...seatArgs(v, n - 1)).ok) n--;
    return (v._rideSeats = n);
  };
  _seat = new THREE.Vector3();
  pendingSeats = [];
}
// P4: the vehicle you're riding in (null when you aren't)
// which side of the vehicle my seat is on: +1 left (local +x), -1 right, 0 a bike's pillion (ride-aim.js)
export function rideSide(v, seat) {
  if (!v || v.isBike) return 0;
  seatLocal(v, seat, _sideV);
  return Math.sign(_sideV.x) || 1;
}
const _sideV = new THREE.Vector3();
// riding: pull an aim point into my seat's arc (the shot, the body turn and what friends see all use it)
export function clampRideAt(pt) {
  const v = rideVehicle();
  if (!riding || riding.deck || !v) return false;
  return clampRidePoint(pt, player.pos, v.heading, rideSide(v, riding.seat));
}
export const rideVehicle = () => (riding ? (net.peers.get(riding.id) || {}).veh || null : null);
// the key of the vehicle I drive, as friends know it (23-online.js builds their copy from the same three fields): a
// friend riding with me sends the key of the one they got into, and is only drawn in mine while it matches
export const myVehKey = (v) => `${v.kind}:${v.type ? TTYPES.indexOf(v.type) : -1}:${v.col}`;
