// Private navigation between a driver and actual crew passengers.
// Only the driver can install a proposed destination on their GPS.
import { net, online } from "./00-scene.js";
import { car } from "./04-vehicles.js";
import { session } from "./05-player.js";
import { flash, overlayT } from "./14-law-loop.js";
import { crew, netDirect } from "./23-online.js";
import { myRiders, myVehKey, riding } from "./25-passengers.js";
import { race } from "./26-race-core.js";
import { actCur } from "./activity.js";
import { WP, setWaypoint } from "./waypoint.js";

let offer = null;
let nextSeat = 0;
const tickets = new WeakMap();
export function issueSeat(peer, seat) {
  const ticket = ++nextSeat;
  tickets.set(peer, { ticket, seat, vehicle: car });
  return ticket;
}

export const seatTicket = p => tickets.get(p)?.ticket;
export function free() {
  return online() && !race && !actCur() && overlayT <= 0;
}
export function passenger(p, ticket) {
  const grant = tickets.get(p), rd = p.st?.rd;
  return session.mode === "drive" && !car.racing && !car.wreck && grant?.vehicle === car &&
    grant.ticket === ticket && rd?.[0] === net.id && rd[1] === grant.seat && rd[2] === myVehKey(car) &&
    performance.now() - p.rt * 1000 < 1500;
}
export function driver(p, ticket) {
  return riding && riding.id === p.id && riding.veh === p.veh && p.st?.m === "d" &&
    riding.ticket && riding.ticket === ticket && riding.key === p.vehKey && !riding.lost;
}
export function navigatorKey() {
  if (!free()) return;
  if (riding) {
    const p = net.peers.get(riding.id);
    if (!p || !crew.includes(p.id) || !driver(p, riding.ticket)) {
      flash("JOIN YOUR DRIVER’S CREW TO NAVIGATE", "#ffd38a", 2);
      return;
    }
    if (!WP.on) { flash("MARK A DESTINATION ON THE MAP FIRST", "#ffd38a", 2); return; }
    netDirect(p.id, { k: "getaway", op: "route", ticket: riding.ticket, x: WP.x, z: WP.z, label: WP.name });
    flash("ROUTE SENT TO " + p.name.toUpperCase(), "#b7edff", 2);
    return;
  }
  if (session.mode !== "drive" || !offer) return;
  const o = offer;
  offer = null;
  if (o.until < performance.now() || net.peers.get(o.peer.id) !== o.peer ||
      !crew.includes(o.peer.id) || !passenger(o.peer, o.ticket)) {
    flash("ROUTE OFFER EXPIRED", "#ffd38a", 2);
    return;
  }
  setWaypoint(o.x, o.z);
  WP.name = o.label;
  netDirect(o.peer.id, { k: "getaway", op: "accepted", ticket: o.ticket, x: o.x, z: o.z });
  flash("GPS · " + o.label, "#9fe870", 2);
}
function warning(d) {
  flash("POLICE ROADBLOCK · " + Math.round(d) + " M AHEAD", "#ffb557", 3);
}
export function roadblockAlert(x, z) {
  if (!crew.active() || !free() || session.mode !== "drive") return;
  const d = Math.hypot(x - car.pos.x, z - car.pos.z);
  let sent = false;
  for (const p of myRiders()) {
    const ticket = tickets.get(p)?.ticket;
    if (!crew.includes(p.id) || !passenger(p, ticket)) continue;
    netDirect(p.id, { k: "getaway", op: "block", ticket, d: Math.round(d) });
    sent = true;
  }
  if (sent) warning(d);
}
export function getawayMessage(p, m) {
  if (!p || !free() || !crew.includes(p.id)) return;
  if (m.op === "route") {
    if (!passenger(p, m.ticket) || ![m.x, m.z].every(n => Number.isFinite(n) && Math.abs(n) <= 20000)) return;
    const now = performance.now();
    if (now - p.routeAt < 1000) return;
    p.routeAt = now;
    const label = typeof m.label === "string" ? m.label.slice(0, 36).replace(/[\x00-\x1f<>&"\x27]/g, "").trim() : "";
    offer = { peer: p, ticket: m.ticket, x: m.x, z: m.z, label: label || "Map pin", until: now + 15000 };
    flash(p.name.toUpperCase() + " · " + offer.label + " · U TO ACCEPT GPS", "#b7edff", 5);
  } else if (driver(p, m.ticket)) {
    if (m.op === "block" && Number.isFinite(m.d) && m.d >= 0 && m.d <= 220) warning(m.d);
    if (m.op === "accepted" && WP.on && WP.x === m.x && WP.z === m.z)
      flash(p.name.toUpperCase() + " ACCEPTED YOUR ROUTE", "#9fe870", 2);
  }
}
