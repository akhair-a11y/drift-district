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
// Crew revives use current private signals, the victim's clock and fresh positions.
const rescue = await import("../src/game/crew-rescue.js");
const { player, session } = m["05"], { pl, playerHurt } = m["18"];
const buddy = net.peers.get("beta");
session.mode = "foot";
const drops = await import("../src/game/weapon-drop.js");
pl.wi = m["18"].WI.pistol;
Object.assign(pl.inv.pistol, { owned: true, mag: 7, res: 31 });
for (let i = 0; i < 5; i++) m["35"].step(1 / 60, i / 60);
const position = player.pos.toArray();
buddy.st = { m: "f", p: [...position] };
const pulse = (aid, f = "beta") => {
  net.peers.get(f).rt = performance.now() / 1000;
  N.netMsg({ t: "d", k: "crewHp", f, hp: 80, rescueVersion: 1, rescue: { aid } });
};
const help = (id, count, f) => {
  for (let i = 0; i < count; i++) { pulse(id, f); rescue.stepRescue(0.05); }
};
pulse(null);
pl.hp = 10;
playerHurt(300, 0, 0);
assert.ok(rescue.isDowned());
assert.equal(drops.DROPS.at(-1)?.id, "pistol");
assert.equal(pl.inv.pistol.owned, false);
const injury = rescue.rescueSignal("beta").down;
N.sendState();
assert.equal(sent.filter(x => x.k === "crewHp").at(-1).rescue.down, injury);
assert.ok(!sent.some(x => x.rescue && (x.t !== "d" || x.to !== "beta")));
help(injury, 55, "gamma");
help(injury + 1, 55);
buddy.st.p[1] += 4;
help(injury, 55);
assert.equal(rescue.rescueSignal("beta").progress, 0);
buddy.st.p[1] -= 4;
help(injury, 32);
help(null, 1);
help(injury, 30);
assert.ok(rescue.isDowned(), "release breaks hold");
help(injury, 23);
assert.equal(pl.hp, 40);
assert.equal(m["14"].overlayT, 0);
assert.equal(rescue.rescueSignal("beta"), null);
for (let i = 0; i < 100; i++) m["35"].step(1 / 60, 1 + i / 60);
const weapon = drops.DROPS.at(-1);
assert.ok(weapon.rest && player.pos.distanceTo(weapon.pos) < 3, "weapon within walking distance");
player.pos.copy(weapon.pos);
assert.ok(drops.pickupKey());
for (let i = 0; i < 90; i++) drops.stepDrops(1 / 60);
assert.deepEqual([pl.inv.pistol.owned, pl.inv.pistol.mag, pl.inv.pistol.res], [true, 7, 31]);
assert.ok(!drops.DROPS.includes(weapon));
// The 190 frames above take real time; a friend only counts while their pose is under
// 1.2 s old, as in a live room where poses keep arriving. Send a fresh one first.
pulse(null);
playerHurt(300, 0, 0);
assert.ok(rescue.isDowned());
help(injury, 55);
assert.equal(rescue.rescueSignal("beta").progress, 0);
// A replacement medic must start their own hold, without ending the rescue.
N.crew.action("invite", "gamma");
N.netMsg({ t: "d", k: "crew", f: "gamma", op: "accept", token: sent.at(-1).token });
net.peers.get("gamma").st = buddy.st = { m: "f", p: player.pos.toArray() };
const current = rescue.rescueSignal("beta").down;
help(current, 26);
N.removePeer("beta");
help(current, 28, "gamma");
assert.ok(rescue.isDowned());
help(current, 25, "gamma");
assert.equal(pl.hp, 40);
player.down = 0;
pulse(null, "gamma");
playerHurt(300, 0, 0);
assert.ok(rescue.isDowned());
assert.equal(rescue.rescueSignal("gamma").left, 20, "free roam: 20 s to revive");
// 37.8: on a crew job (mission-invites.js sets the rules each frame) the window is 30 s: still down after 22 s, revivable
help(rescue.rescueSignal("gamma").down, 55, "gamma");
assert.equal(pl.hp, 40);
player.down = 0;
rescue.setRescueRules({ windowSec: 30, jobRun: true });
pulse(null, "gamma");
playerHurt(300, 0, 0);
assert.ok(rescue.isDowned());
const jobInjury = rescue.rescueSignal("gamma").down;
assert.equal(rescue.rescueSignal("gamma").left, 30, "crew job: 30 s to revive");
for (let i = 0; i < 440; i++) { pulse(null, "gamma"); rescue.stepRescue(0.05); }
assert.ok(rescue.isDowned() && rescue.rescueSignal("gamma").left <= 9, "still down after 22 s on a crew job");
help(jobInjury, 55, "gamma");
assert.equal(pl.hp, 40, "revived by a crew mate inside the 30 s");
rescue.setRescueRules({});
assert.equal(rescue.rescueWindow(), 20);
player.down = 0;
pulse(null, "gamma");
playerHurt(300, 0, 0);
assert.ok(rescue.isDowned());
N.netLeave(true);
rescue.stepRescue(0.05);
assert.ok(!rescue.isDowned() && m["14"].overlayT > 0, "disconnect returns to normal respawn");
assert.deepEqual(N.crew.snapshot().members, []);
console.log("crew invitations, consent, leader handover, private health, shared route consent and labels, revive handover, weapon recovery and room cleanup passed");
process.exit(0);
