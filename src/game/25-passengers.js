// riding in a friend's car/heli
import * as THREE from "three";
import { DEFAULT_BINDS, keyLabel } from "../config.js";
import { ui } from "./ctx.js";
import { net, online } from "./00-scene.js";
import { landHeightAt } from "./02-city-build.js";
import { car, set_car } from "./04-vehicles.js";
import { boxDist, nearestVehicle, player, session, vLocalToWorld } from "./05-player.js";
import { flash } from "./14-law-loop.js";
import { pl } from "./18-combat-core.js";
import { netDirect } from "./23-online.js";

import { doorSeat, seatFit } from "./seat-fit.js";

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
  if (v.isBike) return out.set(0, (v.spec.seatY || 0.42) + 0.05, -0.45);
  const [x, y, z, maxZ] = seatArgs(v, k, raw);
  if (raw) return out.set(x, y, z);
  const f = seatFit(v, x, y, z, maxZ);
  out.rec = f.rec; out.leg = f.leg ?? 1.5; out.legsOut = f.legsOut || 0;
  return out.set(f.x, f.y, f.z);
}
export function seatWorld(v, k, out) {
  seatLocal(v, k, _seat);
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
    if (!p.veh || !p.st || p.st.m !== "d" || p.st.v && p.st.v.rs) continue;
    const v = p.veh;
    if (Math.abs(v.pos.y - player.pos.y) > 2) continue;
    const d = boxDist(player.pos.x, player.pos.z, v.pos.x, v.pos.z, v.heading, v.halfW, v.halfL);
    if (d < bd) { bd = d; best = p; }
  }
  if (best) {   // only if their car is closer than anything of yours you could get into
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
  for (const p of net.peers.values()) if (p.st && p.st.rd && p.st.rd[0] === net.id) out.push(p);
  return out;
}
export function rideRequest(from) {
  if (session.mode !== "drive" || car.racing || car.wreck) { netDirect(from.id, { k: "seat", s: -1 }); return; }
  const taken = new Set(myRiders().map((p) => p.st.rd[1]));
  for (const q of pendingSeats) if (performance.now() / 1000 - q.t < 3) taken.add(q.s);
  let s = -1;
  for (let k = 0; k < rideSeats(car); k++) if (!taken.has(k)) { s = k; break; }
  if (s >= 0) pendingSeats.push({ s, t: performance.now() / 1000 });
  netDirect(from.id, { k: "seat", s });
  if (s >= 0) flash(`${from.name.toUpperCase()} HOPPED IN`, "#9fe870", 1.6);
}
export function startRide(p, s) {
  if (s < 0) { flash(`NO SPACE IN ${p.name.toUpperCase()}'S ${p.veh && p.veh.isHeli ? "HELICOPTER" : "RIDE"}`, "#ffd38a", 1.6); return; }
  if (!p.veh || session.mode !== "foot") return;
  riding = { id: p.id, seat: s, lost: 0 };
  player.seat = 1; player.vel.set(0, 0, 0); player.animSpeed = 0;
  pl.atk = null; pl.block = false;
  flash(`RIDING WITH ${p.name.toUpperCase()} · ${keyLabel((ui.cfgRef.current.binds || DEFAULT_BINDS).enter)} TO GET OUT`, "#9fe870", 2);
}
export function endRide(jump) {
  if (!riding) return;
  const p = net.peers.get(riding.id), v = p && p.veh;
  riding = null; player.seat = 0;
  if (carSwap) { set_car(carSwap); carSwap = null; }
  if (v) {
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
  const p = net.peers.get(riding.id), v = p && p.veh;
  const ok = p && v && p.st && p.st.m === "d" && !(p.st.v && p.st.v.rs);
  riding.lost = ok ? 0 : riding.lost + dt;
  if (riding.lost > 0.8 || !online()) { endRide(false); return; }
  if (!ok) return;
  seatWorld(v, riding.seat, player.pos);
  player.seatRec = _seat.rec || 0; player.seatLeg = _seat.leg ?? 1.5;
  player.heading = v.heading; player.vel.copy(v.vel); player.animSpeed = 0; player.seat = 1;
}

export function init() {
  /* =====================================================================
     PASSENGERS — online, hop into a friend's car (3 seats) or helicopter
     (2 seats; bikes take 1 on the back). E next to their vehicle asks for a
     seat; E again gets out (in the air you jump and pull the cord).
     ===================================================================== */
  riding = null, rideAsk = 0, carSwap = null;
  rideSeats = (v) => {   // passenger seats on offer: a supercar has no back seat, and a seat nobody fits in isn't offered
    if (v._rideSeats != null) return v._rideSeats;
    let n = v.isHeli ? 2 : v.isBike ? 1 : v.twoSeater ? 1 : 3;
    while (n > 1 && !v.isBike && !seatFit(v, ...seatArgs(v, n - 1)).ok) n--;
    return (v._rideSeats = n);
  };
  _seat = new THREE.Vector3();
  pendingSeats = [];
}
