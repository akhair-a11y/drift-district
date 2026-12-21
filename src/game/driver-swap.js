// A passenger asks, the driver approves. Keep the original driver in control
// until the new driver's vehicle snapshot arrives, followed by its receipt.
import { net } from "./00-scene.js";
import { attachHeadlights, car, disposeVehicle, HELIPADS, ownCar, set_car, vehicles } from "./04-vehicles.js";
import { session } from "./05-player.js";
import { flash } from "./14-law-loop.js";
import { GARAGE } from "./17-garage-style.js";
import { crew, netDirect, sendState } from "./23-online.js";
import { leaveSeat, myRiders, myVehKey, pendingSeats, riding, sendHome, transferSeat } from "./25-passengers.js";
import { dismountNow, seatNow } from "./activity.js";
import { applyLook, applyStyleMods } from "./car-style.js";
import { boatHome } from "./boat.js";
import { driver, free, issueSeat, passenger, seatTicket } from "./getaway.js";

let request, offer, approval;
const now = () => performance.now();
const tip = text => flash(text, "#b7edff", 3);
const live = (r, p) => r && r.peer === p && r.until > now();
const sameRide = (p, ticket) => free() && crew.includes(p.id) && driver(p, ticket) &&
  !riding.board && !riding.deck && now() - p.rt * 1000 < 1500;
const supported = v => v && !v.isBike && !v.isTank && !v.floatOn && !v.wreck &&
  (v.isBoat || v.isHeli || v.kind === "own" || v.kind === "jacked");
const stopped = v => supported(v) && !v.airborne && v.vel.length() < 1.2 && Math.abs(v.vy || 0) < 0.5;
function occupants() {
  const seats = myRiders();
  if (seats.some(p => !crew.includes(p.id) || !passenger(p, seatTicket(p)) ||
      p.st.rd[5] || p.st.rd[3] != null)) return null;
  return seats.map(p => [p.id, p.st.rd[1]]);
}

export function swapKey() {
  if (!free()) return;
  if (riding) {
    const p = net.peers.get(riding.id);
    if (!p || !sameRide(p, riding.ticket)) return tip("SIT IN A CREW VEHICLE FIRST");
    if (!supported(p.veh)) return tip("SWAP IN A CAR, BOAT OR HELICOPTER");
    if (live(request, p) && request.ride === riding) return tip("WAITING FOR DRIVER");
    request = { peer: p, ride: riding, until: now() + 12000 };
    netDirect(p.id, { k: "swap", op: "ask", ticket: riding.ticket });
    return tip("DRIVER SWAP REQUESTED");
  }
  if (session.mode !== "drive") return;
  if (approval?.until > now()) return tip("SWAPPING DRIVERS…");
  const p = offer?.peer;
  if (!p || net.peers.get(p.id) !== p || !live(offer, p) || !crew.includes(p.id) ||
      !passenger(p, offer.ticket)) return tip("A CREW PASSENGER CAN PRESS I TO DRIVE");
  if (!stopped(car)) return tip("STOP OR LAND FIRST · I TO SWAP");
  const seats = occupants();
  if (!seats) return tip("ALL PASSENGERS MUST BE SEATED CREW");
  approval = { ...offer, vehicle: car, seats, until: now() + 4000 };
  offer = null;
  sendState();
  const { engine, brakes, handling, nitro } = car.mods;
  netDirect(p.id, { k: "swap", op: "grant", ticket: approval.ticket, seats,
    engine, brakes, handling, nitro, fuel: car.nitroFuel });
}

// Promote the visible vehicle, preserving its finish and current transform.
// Late pre-swap snapshots must not spawn a second car beside the new driver.
function takeWheel(p, m) {
  if (!live(request, p) || request.ride !== riding || !sameRide(p, m.ticket)) return;
  const d = p.st.v;
  let v = p.veh;
  if (!d || !supported(v) || d.wr || d.rs || d.fw || d.inAir || !(d.hp > 0) ||
      ![d.x,d.y,d.z,d.h,d.hp,d.vx,d.vz].every(Number.isFinite) ||
      Math.hypot(d.vx, d.vz) >= 1.25 || !Array.isArray(m.seats) || m.seats.length > 3) return;
  const seats = new Map();
  for (const row of m.seats) {
    if (!Array.isArray(row)) return;
    const [id, seat] = row;
    if (!crew.includes(id) || !Number.isInteger(seat) || seat < 0 || seat > 2 || seats.has(id)) return;
    seats.set(id, seat);
  }
  if (seats.get(net.id) !== riding.seat || seats.has(p.id) || new Set(seats.values()).size !== seats.size) return;
  request = null;
  const { seat, original } = riding;
  leaveSeat();
  // If a crew member hands the wheel back, use my original saved vehicle.
  // Otherwise the home car would stay parked while I drove a second copy.
  if (original && vehicles.includes(original) && myVehKey(original) === p.vehKey) {
    disposeVehicle(v);
    v = original;
    v.sharedBerth = false;
    v.group.visible = true;
    if (d.lk != null) applyLook(v, d.lk);
  }
  p.veh = null; p.vehKey = ""; p.swapGrace = now() + 1500;
  v.remote = false; v.peerCar = false; v.peerId = null; v.taken = true;
  if (v.ai) v.ai.active = false;
  v.pos.set(d.x, d.y, d.z); v.heading = d.h; v.health = Math.min(100, d.hp);
  v.vel.set(0, 0, 0); v.vy = 0; v.lastGH = d.y;
  v.group.position.copy(v.pos); v.group.rotation.y = d.h;
  if (v.isBoat) v.berth = d.berth;
  else if (!v.isHeli) {
    for (const part of ["engine", "brakes", "handling"]) {
      if (Number.isInteger(m[part]) && m[part] >= 0 && m[part] <= 3) v.mods[part] = m[part];
    }
    v.mods.nitro = m.nitro === true;
    if (Number.isFinite(m.fuel)) v.nitroFuel = Math.max(0, Math.min(1, m.fuel));
    applyStyleMods(v);
  }
  if (!vehicles.includes(v)) vehicles.push(v);
  seatNow(v);
  seats.delete(net.id);
  seats.set(p.id, seat);
  pendingSeats.length = 0;
  const tickets = [];
  for (const [id, s] of seats) {
    const peer = net.peers.get(id);
    if (!peer) continue;
    pendingSeats.push({ s, t: now() / 1000 });
    tickets.push([id, issueSeat(peer, s)]);
  }
  sendState();
  netDirect(p.id, { k: "swap", op: "taken", tickets, ticket: m.ticket });
  tip("YOU’RE DRIVING");
}

function retire(v) {
  dismountNow(v.pos.x, v.pos.z, v.heading);
  set_car(ownCar); attachHeadlights(ownCar);
  if (v.isBoat && v.home) boatHome(v);
  else if (v.isBoat || (v.isHeli && !HELIPADS.some(p => p.v === v))) disposeVehicle(v);
  else if (v.stored && GARAGE.slots[v.slot]) {
    const [x,z] = GARAGE.slots[v.slot];
    v.pos.set(x, 0, z); v.vel.set(0, 0, 0); v.heading = 0;
    v.group.position.copy(v.pos); v.group.rotation.y = 0;
  } else sendHome(v);
}

export function swapMessage(p, m) {
  if (!p || !crew.includes(p.id) || !Number.isSafeInteger(m.ticket) || m.ticket <= 0) return;
  if (m.op === "ask") {
    if (!free() || !passenger(p, m.ticket) || !supported(car) || approval?.until > now()) return;
    if (offer?.until > now() && offer.peer !== p) return;
    offer = { peer: p, ticket: m.ticket, until: now() + 10000 };
    tip(p.name + " WANTS TO DRIVE · STOP THEN PRESS I");
  } else if (m.op === "grant") takeWheel(p, m);
  else if (m.op === "taken") {
    if (!live(approval, p) || approval.ticket !== m.ticket || session.mode !== "drive" ||
        approval.vehicle !== car ||
        !Array.isArray(m.tickets) || !m.tickets.every(row => Array.isArray(row) && Number.isSafeInteger(row[1]))) return;
    if (!p.veh || p.st?.m !== "d" || p.vehKey !== myVehKey(car)) {
      p.waitingSwap = { sender: p, msg: m, until: approval.until };
      return;
    }
    const tickets = new Map(m.tickets);
    const seat = approval.seats.find(([id]) => id === p.id)?.[1];
    if (!tickets.has(net.id) || seat == null) return;
    for (const [id] of approval.seats) {
      const other = net.peers.get(id);
      if (id !== p.id && other && tickets.has(id))
        netDirect(id, { k: "swap", op: "follow", next: p.id, ticket: tickets.get(id), previous: seatTicket(other) });
    }
    approval = null;
    const original = car;
    retire(car);
    transferSeat(p, seat, tickets.get(net.id));
    if (vehicles.includes(original)) riding.original = original;
    sendState();
  } else if (m.op === "follow") {
    const next = net.peers.get(m.next);
    if (!next || !crew.includes(next.id) || riding?.id !== p.id ||
        riding.ticket !== m.previous || !m.previous) return;
    if (!next.veh || next.st?.m !== "d" || next.vehKey !== riding.key) {
      next.waitingSwap = { sender: p, msg: m, until: now() + 750 };
      return;
    }
    const original = riding.original;
    transferSeat(next, riding.seat, m.ticket);
    riding.original = original;
  }
}

// The receipt and the vehicle may arrive on adjacent updates under jitter.
export function confirmSwap(p) {
  const pending = p.waitingSwap;
  if (!pending || p.st.m !== "d" || !p.veh) return;
  p.waitingSwap = null;
  if (now() < pending.until && net.peers.get(pending.sender.id) === pending.sender)
    swapMessage(pending.sender, pending.msg);
}
