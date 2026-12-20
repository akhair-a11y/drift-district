import assert from "node:assert/strict";
import { createCrew } from "../src/game/crew.js";
import { bootGame } from "./headless.mjs";

const queue = [], clients = new Map();
for (const id of ["a", "b", "c", "d"]) {
  clients.set(id, createCrew(() => id, x => clients.has(x),
    (to, packet) => queue.push([to, { ...packet, f: id }]), () => {}, () => {}));
}
function drain() {
  while (queue.length) {
    const [to, msg] = queue.shift();
    clients.get(to)?.receive(msg);
  }
}
function act(id, op, target) { clients.get(id).action(op, target); drain(); }
const view = id => clients.get(id).snapshot();
act("a", "invite", "b");
act("b", "decline", "a");
assert.deepEqual(view("a").outgoing, []);
act("a", "invite", "b");
act("a", "cancel", "b");
assert.deepEqual(view("b").incoming, []);
clients.get("a").action("invite", "b");
clients.get("b").action("invite", "a");
drain();
assert.deepEqual(view("b").incoming, ["a"]);
assert.deepEqual(view("a").members, []);
act("b", "accept", "a");
act("a", "invite", "c");
act("c", "accept", "a");
clients.get("b").receive({ f: "d", op: "roster", members: ["d", "b"] });
clients.get("a").receive({ f: "d", op: "accept", token: 1 });
for (const id of "abc") assert.deepEqual(view(id).members, ["a", "b", "c"]);
act("b", "invite", "d");
assert.deepEqual(view("d").incoming, []);
clients.delete("a");
for (const c of clients.values()) c.departed("a");
drain();
for (const id of "bc") assert.deepEqual(view(id).members, ["b", "c"]);
act("b", "invite", "d");
act("d", "accept", "b");
act("b", "leave");
for (const id of "cd") assert.deepEqual(view(id).members, ["c", "d"]);
act("c", "leave");
assert.deepEqual(view("d").members, []);

const m = await bootGame();
const { net } = m["00"], N = await import("../src/game/23-online.js");
const sent = [];
Object.assign(net, { id: "alpha", state: "on", host: "alpha", ws: {
  readyState: 1, send: s => sent.push(JSON.parse(s)), close() {},
} });
N.addPeer("beta", "Beta");
N.addPeer("gamma", "Gamma");
N.crew.action("invite", "beta");
const { token } = sent.at(-1);
N.netMsg({ t: "d", k: "crew", f: "beta", op: "accept", token });
N.sendState();
N.sendState();
assert.deepEqual(sent.filter(x => x.k === "crewHp").map(x => x.to), ["beta"]);
for (const f of ["beta", "gamma"]) N.netMsg({ t: "d", k: "crewHp", f, hp: 73 });
assert.equal(net.peers.get("beta").crewHp, 73);
assert.equal(net.peers.get("gamma").crewHp, undefined);
const { ACT_DEFS } = await import("../src/game/activity.js");
(await import("../src/game/minigames.js")).registerMinigames();
const goal = ACT_DEFS.find(d => !d.privatePlay);
N.netMsg({ t: "d", k: "crewHp", f: "beta", hp: 73, goal: goal.id });
assert.equal(net.peers.get("beta").crewGoal, goal.blurb || goal.name);
N.netMsg({ t: "d", k: "crewHp", f: "beta", hp: 73, goal: "unknown-activity" });
assert.equal(net.peers.get("beta").crewGoal, null);
const { WP, setWaypoint } = await import("../src/game/waypoint.js");
const { crewRoute } = await import("../src/game/22-game-api.js");
setWaypoint(120, 150);
N.sendState();
assert.equal(sent.filter(x => x.k === "crewPin").length, 0);
assert.ok(!sent.filter(x => x.t === "s").some(x => "pin" in x || "waypoint" in x));
crewRoute("share");
assert.deepEqual(sent.filter(x => x.k === "crewPin").map(x => x.to), ["beta"]);
const pin = { t: "d", k: "crewPin", x: -315, z: 245, label: "<Meet here>" };
N.netMsg({ ...pin, f: "gamma" });
assert.ok(!net.peers.get("gamma").pin);
N.netMsg({ ...pin, f: "beta", z: Infinity });
assert.ok(!net.peers.get("beta").pin);
N.netMsg({ ...pin, f: "beta" });
assert.equal(WP.x, 120);
crewRoute("follow", "beta");
assert.equal(WP.x, -315);
assert.equal(WP.name, "Meet here");
assert.ok(!WP.direct && WP.route.length > 2);
assert.ok(!net.peers.get("beta").pin);
N.netLeave(true);
assert.deepEqual(N.crew.snapshot().members, []);
console.log("crew invitations, consent, leader handover, private health, shared route consent and labels, room cleanup passed");
process.exit(0);
