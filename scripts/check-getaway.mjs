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
const last = op => sent.filter(x => x.k === "getaway" && x.op === op).at(-1);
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
process.exit(0);
