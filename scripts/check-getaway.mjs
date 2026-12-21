// Exercise the public game input handlers and direct-message path without rendering.
import assert from "node:assert/strict";
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const { net } = m["00"], V = m["04"], { session, player } = m["05"];
const N = m["23"], PS = m["25"];
const { WP, setWaypoint } = await import("../src/game/waypoint.js");
const { navigatorKey, roadblockAlert } = await import("../src/game/getaway.js");
const { ui } = await import("../src/game/ctx.js");
const sent = [];
Object.assign(net, { id: "a", state: "on", host: "a", ws: {
  readyState: 1, send: data => sent.push(JSON.parse(data)), close() {},
} });
N.addPeer("b", "Bea");
N.addPeer("c", "Cam");
const b = net.peers.get("b"), c = net.peers.get("c");
N.crew.action("invite", "b");
N.netMsg({ t: "d", f: "b", k: "crew", op: "accept", token: sent.at(-1).token });
const msg = data => N.netMsg({ t: "d", f: "b", k: "getaway", ...data });
const last = op => sent.filter(x => (x.k === "getaway" || x.k === "swap") && x.op === op).at(-1);
const now = () => performance.now() / 1000;
V.set_car(V.ownCar);
session.mode = "drive";
PS.rideRequest(b);
const { s, ticket } = sent.at(-1);
assert.equal(s, 0);
assert.ok(ticket);
const route = { op: "route", ticket, x: -315, z: 245, label: "<Meet here>" };
setWaypoint(120, 150);
b.rt = c.rt = now();
msg(route); navigatorKey();
assert.equal(WP.x, 120, "seat reservation alone is insufficient");
b.st = c.st = { m: "f", rd: ["a", s, PS.myVehKey(V.car)] };
for (const patch of [{ f: "c" }, { ticket: 0 }, { x: Infinity }]) {
  msg({ ...route, ...patch }); navigatorKey();
  assert.equal(WP.x, 120);
}
msg(route);
assert.equal(WP.x, 120, "passenger cannot replace the driver's waypoint");
navigatorKey();
assert.deepEqual([WP.x, WP.z, WP.name], [-315, 245, "Meet here"]);
assert.ok(WP.route.length > 2 && !WP.direct);
assert.equal(last("accepted").to, "b");
b.rt = now();
roadblockAlert(V.car.pos.x + 150, V.car.pos.z);
assert.deepEqual(sent.filter(x => x.op === "block").map(x => [x.to,x.d]), [["b",150]]);
b.routeAt = -Infinity;
msg({ ...route, x: 27 });
b.st = null;
navigatorKey();
assert.equal(WP.x, -315, "a departed passenger's request expires");
console.log("ok   GPS consent, passenger checks, road route and private roadblock alert");

session.mode = "foot";
for (const k of ["own", "boat", "heli"]) {
  b.veh = m["31"].buildRemoteVehicle({ k, c: 0x445566 });
  b.vehKey = PS.myVehKey(b.veh);
  b.st = { m: "d" };
  player.pos.copy(b.veh.pos);
  PS.startRide(b, 0, ticket);
  assert.ok(PS.riding, k);
  const before = sent.length;
  navigatorKey();
  assert.equal(sent.length, before + 1);
  assert.deepEqual([last("route").to, last("route").ticket, last("route").x], ["b", ticket, -315]);
  if (k === "own") {
    msg({ op: "block", ticket, d: 132 });
    assert.match(ui.msgRef.current.textContent, /ROADBLOCK.*132/);
  }
  PS.endRide(false);
  player.air = null;
  console.log("ok   passenger navigator in " + k);
}

// Simulate the receipt arriving before the new driver's first vehicle packet.
const { swapKey } = await import("../src/game/driver-swap.js");
const { seatNow, dismountNow } = await import("../src/game/activity.js");
const swap = data => N.netMsg({ t: "d", f: "b", k: "swap", ...data });
PS.pendingSeats.length = 0;
c.st = null;
seatNow(V.ownCar);
V.car.health = 73;
V.car.mods.engine = 2;
PS.rideRequest(b);
const first = sent.at(-1).ticket;
const make = () => ({ m: "f", rd: ["a", 0, PS.myVehKey(V.car)] });
b.st = make(); b.rt = now();
swap({ op: "ask", ticket: first });
V.car.vel.x = 10;
swapKey();
assert.equal(last("grant"), undefined, "moving vehicle cannot switch drivers");
V.car.vel.set(0,0,0);
swapKey();
const grant = last("grant");
assert.equal(grant.ticket, first);
assert.equal(grant.engine, 2);
const packet = sent.filter(x => x.t === "s").at(-1);
swap({ op: "taken", ticket: first, tickets: [["a", 34]] });
assert.equal(session.mode, "drive");
N.peerState({ ...packet, f: "b" });
assert.equal(session.mode, "foot");
assert.equal(PS.riding.ticket, 34);
assert.equal(PS.riding.id, "b");
assert.ok(!player.attached);
swapKey();
swap({ op: "grant", ticket: 34, seats: [["a", 0]], engine: 2 });
assert.equal(V.car === V.ownCar, true, "handing back the wheel must reuse my saved car");
assert.equal(V.car.health, 73);
assert.equal(V.car.mods.engine, 2);
dismountNow(V.car.pos.x, V.car.pos.z, V.car.heading);
console.log("ok   stationary consent, delayed vehicle snapshot and hand-back");

for (const k of ["own", "jacked", "boat", "heli"]) {
  PS.leaveSeat();
  const v = m["31"].buildRemoteVehicle({ k, ty: 0, c: 0x445566 });
  b.veh = v; b.vehKey = PS.myVehKey(v); b.rt = now();
  b.st = { m: "d", v: { ...PS.vehData(v), hp: 73, vx: 0, vz: 0 } };
  PS.transferSeat(b, 0, 44);
  const yes = { op: "grant", ticket: 44, seats: [["a", 0]], engine: 2, brakes: 1, nitro: true, fuel: 0.4 };
  swap(yes);
  assert.equal(session.mode, "foot", "unsolicited switch");
  swapKey();
  swap({ ...yes, ticket: 45 });
  swap({ ...yes, seats: [["a", 1]] });
  b.st.v.inAir = 1;
  swap(yes);
  assert.equal(session.mode, "foot", "wrong ticket, seat or airborne");
  b.st.v.inAir = 0;
  swap(yes);
  assert.equal(session.mode, "drive");
  assert.ok(player.attached && !PS.riding && !v.remote);
  assert.equal(V.car, v);
  assert.equal(V.car.health, 73);
  if (!v.isBoat && !v.isHeli) assert.deepEqual([v.mods.engine, v.mods.brakes, v.nitroFuel], [2,1,0.4]);
  assert.equal(V.vehicles.filter(car => car === v).length, 1);
  assert.equal(last("taken").tickets[0][0], "b");
  dismountNow(v.pos.x, v.pos.z, v.heading);
  V.set_car(V.ownCar);
  console.log("ok   exchanged seats in " + k);
}
process.exit(0);
