// iamgod weapons + chain explosions (priority edit P3), headless, real game code:
//  1. turning iamgod on hands you every weapon, loaded; they stay yours after you turn it off;
//  2. a blast sets off the cars, barrels and pumps within the chain radius one after another, with a short delay
//     between links, and nothing further away;
//  3. a big pile-up stays inside the caps (links waiting, links per window) and the frame cost stays low;
//  4. bullets set off barrels and gas pumps; a blown pump burns and can't blow again for a while; a barrel comes back
//     once you're away;
//  5. online: my explosions are queued to send (with the barrel or pump they were), a friend's explosion is shown,
//     blows the barrel it names, hurts me on foot next to it, and starts no chain in my game.
// Exit code 1 on any failure.   npm run check:chain
import { bootGame } from "./headless.mjs";
import * as THREE from "three";
import { readFileSync } from "node:fs";
import { cpuMs } from "./cpu-time.mjs";

const m = await bootGame();
const C = m["18"], P = m["05"], V = m["04"], D = m["10"], B = m["01"], T = m["07"], N = m["08"];
const CB = await import("../src/game/chain-boom.js");
const SP = await import("../src/game/street-props.js");
const { camera, net } = await import("../src/game/00-scene.js");
let bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const { pl, WEAPONS } = C;
const dt = 1 / 60;

/* 1. iamgod unlocks every weapon */
C.set_god(false);
for (const w of WEAPONS) { pl.inv[w.id].owned = w.id === "fists"; pl.inv[w.id].mag = 0; pl.inv[w.id].res = 0; }
C.set_god(true);
const missing = WEAPONS.filter((w) => !pl.inv[w.id].owned).map((w) => w.id);
const empty = WEAPONS.filter((w) => !w.melee && w.mag && !(pl.inv[w.id].mag > 0 && pl.inv[w.id].res > 0)).map((w) => w.id);
if (missing.length) fail("iamgod didn't unlock: " + missing.join(", "));
if (empty.length) fail("iamgod unlocked these with no ammo: " + empty.join(", "));
C.set_god(false);
if (WEAPONS.some((w) => !pl.inv[w.id].owned)) fail("turning iamgod off took weapons away");
if (!bad) console.log(`iamgod: all ${WEAPONS.length} weapons unlocked and loaded, kept after turning it off`);

/* a quiet road, everything else far away */
for (const t of T.traffic) t.mode = "off";
for (const p of N.peds) p.pos.set(5000, 0, 5000);
V.vehicles.forEach((v, i) => { v.pos.set(-6000 - i * 30, 0, -6000); v.group.position.copy(v.pos); });
for (const h of m["13"].helis) m["13"].hideHeli(h);
P.session.mode = "foot";
const x0 = B.roadPos[6], z0 = B.roadPos[3] + 4;
P.player.pos.set(x0 + 300, 0, z0 - 300);
camera.position.set(x0, 30, z0 - 40);
const park = (x, z) => { const v = V.buildFromTraffic(T.TTYPES[0], 0x3a6ea5); v.pos.set(x, 0, z); v.group.position.copy(v.pos); v.group.visible = true; v.vel.set(0, 0, 0); return v; };
const barrels = SP.PROPS.filter((p) => p.kind === "barrel");
if (barrels.length < 6) fail(`only ${barrels.length} explosive barrels in the city`);
if (SP.HAZARDS.filter((h) => h.kind === "pump").length !== 4) fail(`${SP.HAZARDS.length} gas pumps (want the station's 4)`);
console.log(`city: ${barrels.length} barrels, ${SP.HAZARDS.length} gas pumps`);
let t = 0;
// a frame's cost in the game thread's CPU time (cpu-time.mjs): beside other checks the wall clock also counted other
// processes' turns mid-frame
const run = (sec, watch) => { for (let i = 0; i < Math.round(sec * 60); i++) { t += dt; const a = cpuMs(); D.updateRockets(dt); watch && watch(cpuMs() - a); for (const v of V.vehicles) if (v.wreck) { v.vy = 0; v.pos.y = 0; v.airborne = false; } } };
const quiet = () => { CB.resetChain(); run(0.5); CB.resetChain(); };

/* 2. a chain along a row */
const R = CB.CHAIN.r;
const c1 = park(x0, z0 + 20), c2 = park(x0, z0 + 26), c3 = park(x0, z0 + 32), c4 = park(x0, z0 + 50);
const br = barrels[0]; SP.moveProp(br, x0 + 1.5, z0 + 36);
const far = barrels[1]; SP.moveProp(far, x0 + 1.5, z0 + 36 + R + 2);
quiet();
const when = new Map(), mark = () => { for (const [o, k] of [[c1, "c1"], [c2, "c2"], [c3, "c3"], [c4, "c4"]]) if (o.wreck && !when.has(k)) when.set(k, t); if (br.gone && !when.has("barrel")) when.set("barrel", t); };
const t0 = t;
D.explodeAt(x0, z0 + 17, 1, null, false);
for (let i = 0; i < 6 * 60; i++) { run(dt); mark(); }
const order = ["c1", "c2", "c3", "barrel"];
const times = order.map((k) => when.get(k));
if (times.some((x) => x === undefined)) fail("the chain stopped early: " + order.map((k, i) => `${k} ${times[i] === undefined ? "never" : (times[i] - t0).toFixed(2) + " s"}`).join(", "));
else {
  const gaps = times.map((x, i) => x - (i ? times[i - 1] : t0));
  if (gaps.some((g) => g < 0.15)) fail("links went off together, no delay between them: " + gaps.map((g) => g.toFixed(2)).join(", "));
  if (gaps.some((g) => g > 0.6)) fail("a link took too long: " + gaps.map((g) => g.toFixed(2)).join(", "));
  console.log("chain along the row: " + order.map((k, i) => `${k} +${gaps[i].toFixed(2)} s`).join(", "));
}
if (c4.wreck) fail(`a car ${50 - 36} m from the last barrel went off (chain radius ${R} m)`);
if (far.gone) fail(`a barrel ${R + 2} m away went off`);

/* 3. a big pile-up stays inside the caps */
quiet();
const pile = [];
for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) pile.push(park(x0 + 80 + i * 3, z0 + j * 5.5));
let maxPend = 0, worst = 0;
const boomT = [];
const seen = new Set();
D.explodeAt(x0 + 80, z0 - 3, 1, null, false);
for (let i = 0; i < 25 * 60; i++) {
  run(dt, (ms) => { worst = Math.max(worst, ms); });
  maxPend = Math.max(maxPend, CB.chainPending());
  for (const v of pile) if (v.wreck && !seen.has(v)) { seen.add(v); boomT.push(t); }
}
let maxWin = 0;
for (const a of boomT) maxWin = Math.max(maxWin, boomT.filter((b) => b >= a && b < a + CB.CHAIN.window).length);
if (maxPend > CB.CHAIN.pending) fail(`${maxPend} links waiting at once (cap ${CB.CHAIN.pending})`);
if (maxWin > CB.CHAIN.perWindow) fail(`${maxWin} cars went off within ${CB.CHAIN.window} s (cap ${CB.CHAIN.perWindow})`);
if (seen.size < 15) fail(`only ${seen.size} of ${pile.length} packed cars went off`);
if (worst > 40) fail(`a frame of the pile-up took ${worst.toFixed(1)} ms (explosions + chain update)`);
console.log(`pile-up of ${pile.length} cars: ${seen.size} went off over ${(boomT[boomT.length - 1] - boomT[0]).toFixed(1)} s, at most ${maxPend} waiting, ${maxWin} per ${CB.CHAIN.window} s, worst frame ${worst.toFixed(1)} ms`);
for (const v of pile) { v.pos.set(-7000, 0, -7000); v.group.position.copy(v.pos); }

/* 4. bullets: barrels and pumps */
quiet();
const b2 = barrels[2]; SP.moveProp(b2, x0 + 4, z0 + 60);
P.player.pos.set(x0 + 4, 0, z0 + 50);
const from = new THREE.Vector3(x0 + 4, 1.4, z0 + 50.5);
const shoot = (x, y, z) => C.addTracer(from, new THREE.Vector3(x, y, z));
shoot(b2.x, 0.5, b2.z); run(0.5);
if (b2.gone) fail("one bullet blew a barrel (takes " + CB.CHAIN.barrelHits + ")");
shoot(b2.x, 0.5, b2.z); run(0.6);
if (!b2.gone) fail("shooting a barrel twice didn't blow it");
shoot(x0 + 4, 0.5, z0 + 70); run(0.3);
const pump = SP.HAZARDS[0];
P.player.pos.set(pump.x + 12, 0, pump.z); from.set(pump.x + 12, 1.4, pump.z);
for (let k = 0; k < CB.CHAIN.pumpHits - 1; k++) shoot(pump.x, 1, pump.z);
run(0.5);
if (pump.off > 0) fail("a gas pump blew before " + CB.CHAIN.pumpHits + " hits");
shoot(pump.x, 1, pump.z); run(0.6);
if (!(pump.burn > 0)) fail("shooting a gas pump didn't blow it");
else {
  run(3);
  shoot(pump.x, 1, pump.z); shoot(pump.x, 1, pump.z); shoot(pump.x, 1, pump.z); shoot(pump.x, 1, pump.z);
  const n = CB.chainStats.links; run(1);
  if (CB.chainStats.links !== n) fail("a blown gas pump blew again straight away");
  else console.log("bullets: barrel blows on hit 2, gas pump on hit 4, then burns and can't blow again for a while");
}
camera.position.set(b2.bx + 200, 30, b2.bz);
run(CB.CHAIN.barrelBack + 1);
if (b2.gone) fail(`a blown barrel never came back (${CB.CHAIN.barrelBack} s, you away)`);

/* 4b. every regular vehicle chains: a bike, the car you're driving, a friend's car online */
{
  quiet();
  const bk = park(x0 + 60, z0 + 20); V.buildBike(bk);
  const drv = V.car, keep = drv.pos.clone(), mode = P.session.mode;
  drv.pos.set(x0 + 60, 0, z0 + 25); drv.group.position.copy(drv.pos); drv.wreck = false; drv.health = 100; P.session.mode = "drive";
  m["14"].set_overlayT(0);
  D.explodeAt(x0 + 60, z0 + 16, 1, null, false);
  run(3);
  if (!bk.wreck) fail("a bike next to a blast didn't go off in the chain");
  if (drv.wreck) fail("the car you're driving went off in a chain (a car someone sits in only takes the blast damage)");
  P.session.mode = mode; drv.wreck = false; drv.health = 100; drv.pos.copy(keep); drv.group.position.copy(keep);
  for (let i = 0; i < 60 * 8 && (m["14"].overlayT || 0) > 0; i++) run(dt);
  m["14"].set_overlayT(0);
  quiet();
  const sent4 = [];
  net.state = "on"; net.id = net.host = "me"; net.ws = { readyState: 1, send: (x) => sent4.push(JSON.parse(x)), close() {} };
  const fc = park(x0 + 90, z0 + 20); fc.remote = true; fc.peerCar = true; fc.peerId = "fr";
  m["23"].addPeer("fr", "Sam"); net.peers.get("fr").st = { m: "f", p: [x0 + 120, 0, z0] };
  D.explodeAt(x0 + 90, z0 + 15, 1, null, false);
  run(2);
  if (!sent4.some((o) => o.t === "d" && o.to === "fr" && o.k === "carhit" && o.d >= 300)) fail("a friend's parked car next to a blast wasn't blown in their game");
  quiet(); sent4.length = 0;
  net.peers.get("fr").st = { m: "d", p: [x0 + 90, 0, z0 + 20] };
  D.explodeAt(x0 + 90, z0 + 15, 1, null, false);
  run(2);
  if (sent4.some((o) => o.t === "d" && o.to === "fr" && o.k === "carhit" && o.d >= 300)) fail("a friend's car they're driving went off in my chain");
  m["23"].removePeer("fr");
  net.state = "off"; net.ws = null; fc.pos.set(-9000, 0, -9000); fc.group.position.copy(fc.pos);
  CB.takeBooms();
  if (!bad) console.log("regular vehicles: a bike and a friend's parked car go off in a chain; a car someone is driving only takes the blast");
}

/* 5. online */
quiet();
net.state = "on"; net.id = net.host = "me";
SP.moveProp(b2, x0 + 4, z0 + 60);
const b3 = barrels[3]; SP.moveProp(b3, x0 + 40, z0 + 60);
D.explodeAt(x0 + 4, z0 + 58, 1, null, true);
run(1);
const sent = CB.takeBooms() || [];
const n5 = sent.length / 5, ids = [];
for (let i = 4; i < sent.length; i += 5) ids.push(sent[i]);
if (n5 < 2) fail(`only ${n5} explosion(s) queued to send for a blast that set off a barrel`);
else if (!ids.includes(barrels.indexOf(b2))) fail("the barrel's explosion went out without naming the barrel");
else console.log(`online: ${n5} explosions queued to send, the barrel's names it`);
// a friend's explosion: barrel b3 goes in my game too; a car next to it doesn't chain; I'm hurt next to it
const c5 = park(b3.x + 3, b3.z);
P.player.pos.set(b3.x - 3, 0, b3.z); pl.hp = 100; C.set_god(false);
m["14"].set_overlayT(0);   // (a WASTED screen from the blasts above ignores damage)
CB.peerBooms([b3.x, 0.6, b3.z, 1, barrels.indexOf(b3)]);
run(2);
if (!b3.gone) fail("a friend's barrel explosion didn't blow the barrel here");
if (c5.wreck) fail("a friend's explosion started a chain in my game");
if (!(pl.hp < 100)) fail("a friend's explosion right next to me on foot didn't hurt");
if (!bad) console.log(`friend's explosion: barrel gone here, no chain from it, you took ${(100 - pl.hp).toFixed(0)} damage 3 m away`);
const on = readFileSync(new URL("../src/game/23-online.js", import.meta.url), "utf8");
if (!/m\.bm\s*=/.test(on) || !/peerBooms\(m\.bm\)/.test(on)) fail("explosions aren't sent or received with player state (23-online.js)");
net.state = "off";

console.log(bad ? `${bad} problem(s)` : "chain explosion checks passed");
process.exit(bad ? 1 : 0);
