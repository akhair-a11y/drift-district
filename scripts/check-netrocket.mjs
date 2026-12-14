// Rockets and their blasts online (headless, real game code):
//  1. a rocket I fire (launcher on foot or missiles from a helicopter or car, all through fireRocket) goes out with my
//     player state while it flies, and once it blows up its id stops and the explosion goes out instead;
//  2. a friend's rocket shows up here, flies on between their updates, eases onto each new position, hits nothing in
//     my game (theirs decides the hit), and is gone when they stop sending it or drop out;
//  3. a friend's blast is drawn and heard here (the explosion message), so launches and blasts are seen both ways.
// Exit code 1 on any failure.   npm run check:netrocket
import { bootGame } from "./headless.mjs";
import { readFileSync } from "node:fs";

const m = await bootGame();
const THREE = await import("three");
const D = m["10"], V = m["04"], T = m["07"], ON = m["23"], P = m["05"], N = m["08"];
const net = m["00"].net;
const NR = await import("../src/game/net-rockets.js");
const CB = await import("../src/game/chain-boom.js");
let bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const dt = 1 / 60;
const run = (sec) => { for (let i = 0; i < Math.round(sec * 60); i++) D.updateRockets(dt); };
for (const t of T.traffic) t.mode = "off";
for (const p of N.peds) p.pos.set(5000, 0, 5000);
V.vehicles.forEach((v, i) => { v.pos.set(-6000 - i * 30, 0, -6000); v.group.position.copy(v.pos); });
const B = m["01"], x0 = B.roadPos[6], z0 = B.roadPos[3] + 4;
P.session.mode = "foot"; P.player.pos.set(x0 + 300, 0, z0 - 300);

const sent = [];
net.state = "on"; net.id = net.host = "me"; net.name = "Me";
net.ws = { readyState: 1, send: (x) => sent.push(JSON.parse(x)), close() {} };
const lastState = () => { sent.length = 0; ON.sendState(); return sent.find((o) => o.t === "s") || {}; };

/* 1. my rocket goes out while it flies, then the blast */
CB.takeBooms();
D.fireRocket(new THREE.Vector3(x0, 3, z0), new THREE.Vector3(0, 0, 1), null, null, 62, 4);
run(0.2);
let s = lastState();
if (!Array.isArray(s.rq) || s.rq.length !== 1) fail(`a rocket in the air went out as ${JSON.stringify(s.rq)}`);
const id = s.rq && s.rq[0] && s.rq[0][0];
if (s.rq && s.rq[0] && !(Math.abs(s.rq[0][3] - (z0 + 62 * 0.2)) < 3 && s.rq[0][6] > 50)) fail(`my rocket's position or speed went out wrong: ${JSON.stringify(s.rq[0])}`);
run(6);
s = lastState();
if (s.rq && s.rq.some((a) => a[0] === id)) fail("my rocket is still sent after it blew up");
if (!(Array.isArray(s.bm) && s.bm.length >= 5)) fail("my rocket's explosion didn't go out");
if (!bad) console.log(`mine: the rocket went out while flying (id ${id}), then its explosion instead`);

/* 2. a friend's rocket */
ON.addPeer("fr", "Sam");
const st = (rq) => ON.peerState({ t: "s", f: "fr", m: "f", p: [x0 + 50, 0, z0 + 50], h: 0, sp: 0, rq });
const car = V.buildFromTraffic(T.TTYPES[0], 0x3a6ea5); car.pos.set(x0, 0, z0 + 20); car.group.position.copy(car.pos); car.group.visible = true;
st([[7, x0, 1, z0, 0, 0, 62]]);
let sh = NR.netRocketsShown();
if (sh.length !== 1) fail(`a friend's rocket: ${sh.length} shown here`);
run(0.1);
sh = NR.netRocketsShown();
if (sh[0] && !(sh[0].pos.z > z0 + 4 && sh[0].pos.z < z0 + 9)) fail(`a friend's rocket didn't fly on between updates (z +${(sh[0].pos.z - z0).toFixed(1)} after 0.1 s)`);
st([[7, x0 + 0.5, 1, z0 + 6.5, 0, 0, 62]]);
run(0.25);
st([[7, x0 + 0.5, 1, z0 + 22, 0, 0, 62]]);   // right through the parked car in their game
run(0.1);
if (car.wreck) fail("a friend's rocket hit a car in my game (their game decides hits)");
sh = NR.netRocketsShown();
if (sh[0] && Math.abs(sh[0].pos.x - (x0 + 0.5)) > 0.4) fail(`a friend's rocket didn't ease onto their position (x off by ${(sh[0].pos.x - x0 - 0.5).toFixed(2)})`);
st([]);
if (NR.netRocketsShown().length) fail("a friend's rocket stayed after they stopped sending it");
st([[8, x0, 1, z0, 0, 0, 62]]);
run(NR.NETROCKET.stale + 0.3);
if (NR.netRocketsShown().length) fail("a friend's rocket stayed after they dropped out");
if (!bad) console.log("theirs: shown, flies between updates, eases onto their position, hits nothing here, gone when they stop or drop out");

/* 3. a friend's blast is drawn here */
const fx0 = D.boomT || 0;
CB.peerBooms([x0, 1, z0 + 22, 1.1, -1]);
run(dt);
if (!((D.boomT || 0) > fx0)) fail("a friend's explosion wasn't drawn here");
else console.log("their blast: drawn and heard here");

/* wiring */
const on = readFileSync(new URL("../src/game/23-online.js", import.meta.url), "utf8");
if (!/m\.rq\s*=\s*rq/.test(on) || !/peerRockets\(m\.f/.test(on)) fail("rockets aren't sent or received with player state (23-online.js)");
for (const f of ["19-melee-npc.js", "20-weapons.js"]) if (!/fireRocket\(/.test(readFileSync(new URL("../src/game/" + f, import.meta.url), "utf8"))) fail(`${f} fires rockets some other way, they won't go online`);
net.state = "off"; net.ws = null;
console.log(bad ? `${bad} problem(s)` : "online rocket checks passed");
process.exit(bad ? 1 : 0);
