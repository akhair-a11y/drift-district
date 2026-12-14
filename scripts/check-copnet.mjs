// Shared-world police (priority edit P6), headless, real game code:
//  1. offline nothing changes: police only ever go after you;
//  2. online, a unit picks the most wanted player near it by one fixed rule (distance minus 12 m per star, minus 15 m
//     for the player it was sent for), never a friend with no stars or one more than 90 m away;
//  3. it sticks with its pick: small back-and-forth doesn't make it switch, a clearly better target does, once, after
//     the hold time; a friend who loses their stars is dropped at once;
//  4. in a real chase with a 5-star friend next to you, officers go after them too, shoot at them (the hits go to their
//     game) and no officer flips between the two of you;
//  5. a friend's officer hitting me hurts me (on foot or in a car), a friend's officer cuffing me busts me only if I'm
//     wanted, and a friend's police in sight of me count as watching me (no evading under their noses);
//  6. my stars go out with my player state, and cop messages from friends are handled.
// Exit code 1 on any failure.   npm run check:copnet
import { bootGame } from "./headless.mjs";
import { readFileSync } from "node:fs";

const m = await bootGame();
const THREE = await import("three");
const S = m["35"], W = m["11"], P = m["05"], L = m["14"], C = m["18"], V = m["04"], PD = m["08"], ON = m["23"];
const net = m["00"].net;
const CT = await import("../src/game/cop-targets.js");
const { COPTEAM } = CT;
let t = 0, bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const player = P.player, pl = C.pl;
const step = () => { t += 1 / 60; S.step(1 / 60, t); };
// (stage 27 redeveloped map) the respawn point stands by buildings: the chase and watching tests need open ground to the east
const NEWM = (await import("../src/game/map-mode.js")).NEWMAP, ORG = NEWM ? (await import("./test-spots.mjs")).openSpot(40, Math.PI / 2) : null;
const respawn = () => { L.respawnPlayer(); if (ORG) { player.pos.set(ORG.x, ORG.y, ORG.z); player.vel.set(0, 0, 0); } };
for (let i = 0; i < 30; i++) step();
const me = player.pos.clone();

/* 1. offline */
W.law.stars = 2;
CT.refreshTargets(1 / 60);
const u0 = {};
if (CT.wantedList.length !== 1 || !CT.wantedList[0].me) fail(`offline the wanted list should be just me (${CT.wantedList.length})`);
if (CT.remoteTarget(u0, me.x + 10, me.z, 1 / 60)) fail("offline a unit picked someone other than me");
else console.log("offline: police only go after you, as before");

/* online with two friends */
const sent = [];
net.state = "on"; net.id = "me"; net.host = "me"; net.name = "Me";
net.ws = { readyState: 1, send: (x) => sent.push(JSON.parse(x)), close() {} };
ON.addPeer("a", "Sam"); ON.addPeer("z", "Kai");
const A = net.peers.get("a"), Z = net.peers.get("z");
// a friend's snapshot, straight into place (no easing) for the rule checks
const put = (p, x, z, ws) => { p.st = { t: "s", f: p.id, m: "f", p: [x, 0, z], h: 0, sp: 0 }; if (ws) p.st.ws = ws; p.x = x; p.y = 0; p.z = z; };
const U = { x: me.x + 40, z: me.z };   // a unit 40 m east of me
const pick = (u, dt = 1 / 60) => { CT.refreshTargets(dt); const r = CT.pickTarget(u, U.x, U.z, dt); return r ? (r.me ? "me" : r.id) : "none"; };

/* 2. the rule */
W.law.stars = 2; player.pos.copy(me);
put(A, U.x - 20, U.z, 2); put(Z, U.x - 2, U.z, 0);
let r = pick({});
if (r !== "a") fail(`2-star friend 20 m away vs 2-star me 40 m away: picked ${r}, should be the friend`);
put(A, U.x - 100, U.z, 5);
r = pick({});
if (r !== "me") fail(`a 5-star friend 100 m away was picked over me (${r}); friends that far are left alone`);
put(A, U.x - 30, U.z, 1);
r = pick({});
if (r !== "me") fail(`1-star friend 30 m vs 2-star me 40 m: picked ${r}, should be me (stars and own player count)`);
if ([...CT.wantedList].some((x) => x.id === "z")) fail("a friend with no stars is on the wanted list");
if (!bad) console.log("rule: nearest and most wanted wins, friends with no stars or over 90 m away are never picked");

/* 3. sticky */
{
  const u = {}; let flips = 0, prev = null;
  W.law.stars = 2;
  for (let i = 0; i < 600; i++) {   // 10 s: the friend paces 10 to 30 m from the unit
    put(A, U.x - (Math.floor(i / 30) % 2 ? 30 : 10), U.z, 2);
    const r = pick(u); if (prev && r !== prev) flips++; prev = r;
  }
  if (flips) fail(`a unit switched target ${flips} times while a friend paced back and forth`);
  const u2 = {};
  put(A, U.x - 100, U.z, 2); pick(u2);
  put(A, U.x - 5, U.z, 5);
  let at = -1;
  for (let i = 0; i < 60 * 8; i++) if (pick(u2) === "a" && at < 0) at = i / 60;
  if (at < 0) fail("a unit never switched to a 5-star friend 5 m away");
  else if (at < COPTEAM.hold - 0.5) fail(`a unit switched after ${at.toFixed(1)} s, before its ${COPTEAM.hold} s hold`);
  put(A, U.x - 5, U.z, 0);
  const r3 = pick(u2);
  if (r3 !== "me") fail(`a friend who lost their stars is still chased (${r3})`);
  if (!bad) console.log(`sticky: no switching while a friend paced 10-30 m, switched to a 5-star friend after ${at.toFixed(1)} s, dropped them at once when their stars went`);
}

/* 4. a real chase: me 3 stars, a 5-star friend 14 m away, both standing */
respawn(); L.clearPolice();
for (let i = 0; i < 30; i++) step();
P.session.mode = "foot";
const at = player.pos.clone();
put(Z, at.x + 500, at.z + 500, 0);
const fx = at.x + 14, fz = at.z + 3;
ON.peerState({ t: "s", f: "a", m: "f", p: [fx, 0, fz], h: 0, sp: 0, ws: 5 });
W.law.stars = 3; W.law.heat = W.STAR_HEAT[3]; W.law.lastSeen = t; W.law.spawnT = 0;
sent.length = 0;
const flipN = new Map(), lastTg = new Map();
let onFriend = 0, onMe = 0;
for (let i = 0; i < 60 * 60; i++) {
  player.pos.copy(at); player.vel.set(0, 0, 0);
  if (i % 5 === 0) ON.peerState({ t: "s", f: "a", m: "f", p: [fx, 0, fz], h: 0, sp: 0, ws: 5 });
  step();
  pl.hp = 100; pl.armor = 100; W.law.stars = 3; W.law.heat = Math.max(W.law.heat, W.STAR_HEAT[3]);
  const units = [...PD.peds.filter((p) => p.cop && p.state === "cop"), ...V.vehicles.filter((v) => v.kind === "police" && v.ai && !v.wreck && v !== V.car).map((v) => v.ai)];
  for (const u of units) {
    const tg = u.tg ? (u.tg.me ? "me" : u.tg.id) : null;
    if (!tg) continue;
    if (lastTg.has(u) && lastTg.get(u) !== tg) flipN.set(u, (flipN.get(u) || 0) + 1);
    lastTg.set(u, tg);
    if (tg === "a") onFriend++; else onMe++;
  }
}
const shots = sent.filter((o) => o.t === "d" && o.to === "a" && o.k === "copfire").length;
const worst = Math.max(0, ...flipN.values());
console.log(`chase: ${lastTg.size} units, ${(100 * onFriend / Math.max(1, onFriend + onMe)).toFixed(0)}% of unit time on the 5-star friend, ${shots} hits sent to them, most target changes by one unit ${worst}`);
if (!onFriend) fail("no unit went after the 5-star friend standing next to you");
if (!onMe) fail("no unit stayed on you");
if (!shots) fail("officers never hit the friend they were after");
if (worst > 2) fail(`a unit changed target ${worst} times with both players standing still`);

/* 5. receiving a friend's police */
{
  respawn(); L.clearPolice(); for (let i = 0; i < 30; i++) step();
  for (let i = 0; i < 60 * 6 && (L.overlayT || 0) > 0; i++) step();
  P.session.mode = "foot"; W.law.stars = 2; pl.hp = 100; pl.armor = 0;
  CT.copNetMsg({ k: "copfire", d: 4, x: player.pos.x + 20, z: player.pos.z });
  if (!(pl.hp < 100)) fail("a friend's officer hit me on foot and I took no damage");
  const hpFoot = 100 - pl.hp;
  W.law.stars = 0; const o0 = L.overlayT || 0;
  CT.copNetMsg({ k: "bust" });
  if ((L.overlayT || 0) > o0 + 1) fail("a friend's officer busted me with no stars");
  W.law.stars = 2;
  CT.copNetMsg({ k: "bust" });
  if (!((L.overlayT || 0) > o0 + 1)) fail("a friend's officer cuffed me while wanted and I wasn't busted");
  else console.log(`friend's police: a hit took ${hpFoot.toFixed(1)} hp on foot, cuffing busts you only while wanted`);
  for (let i = 0; i < 60 * 8 && (L.overlayT || 0) > 0; i++) step();
  // watching
  L.clearPolice();
  W.law.stars = 2;
  if (ORG) player.pos.set(ORG.x, ORG.y, ORG.z);   // (the bust above sent me back to the respawn point)
  const pos = player.pos.clone();
  put(A, pos.x + 30, pos.z, 2);
  A.copCars.clear(); A.copPeds.clear();
  A.copCars.set(1, { v: { pos: new THREE.Vector3(pos.x + 25, pos.y + 0.5, pos.z + 1), wreck: false } });
  if (!CT.friendsCopsSee(pos, 1)) fail("a friend's police car 25 m away in plain sight doesn't count as watching me");
  A.copCars.clear();
  A.copPeds.set(1, { x: pos.x + 200, z: pos.z, proxy: { state: "cop" } });
  if (CT.friendsCopsSee(pos, 1)) fail("a friend's officer 200 m away counts as watching me");
  put(A, pos.x + 30, pos.z, 0); A.copPeds.set(1, { x: pos.x + 10, z: pos.z, proxy: { state: "cop" } });
  if (CT.friendsCopsSee(pos, 1)) fail("police of a friend who isn't wanted count as watching me");
  if (!bad) console.log("watching: a friend's police in sight keep your stars from clearing");
}

/* 6. wiring */
const on = readFileSync(new URL("../src/game/23-online.js", import.meta.url), "utf8");
if (!/m\.ws\s*=\s*law\.stars/.test(on)) fail("my stars aren't sent with my player state (23-online.js)");
if (!/copNetMsg\(m\)/.test(on)) fail("cop messages from friends aren't handled (23-online.js)");
const lw = readFileSync(new URL("../src/game/14-law-loop.js", import.meta.url), "utf8");
if (!/refreshTargets\(dt\)/.test(lw) || !/friendsCopsSee\(/.test(lw)) fail("the law loop doesn't use the shared wanted list (14-law-loop.js)");
{
  sent.length = 0; W.law.stars = 4;
  ON.sendState();
  const s = sent.find((o) => o.t === "s");
  if (!s || s.ws !== 4) fail(`my 4 stars went out as ${s && s.ws}`);
  W.law.stars = 0; sent.length = 0; ON.sendState();
  const s0 = sent.find((o) => o.t === "s");
  if (s0 && s0.ws) fail("with no stars my state still says I'm wanted");
}
net.state = "off"; net.ws = null;

console.log(bad ? `${bad} problem(s)` : "shared-world police checks passed");
process.exit(bad ? 1 : 0);
