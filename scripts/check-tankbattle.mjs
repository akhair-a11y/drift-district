// Stage 25.3: TANK BATTLE in the docks, headless:
//  - the start by the tank yard, the zone round the tank yard and the freight yard, 8 spawn spots in the zone and clear;
//  - solo: a tank each (me and the AI), the wall up, police off; the AI tank drives and aims; knocking it out scores
//    and a new one comes; 3 wins it; leaving the zone hurts; losing 3 tanks loses it; everything is put back;
//  - with a friend: no AI, a "kill" message is my point, my tank knocked out tells whoever hit me last, I get a new
//    tank; a friend reaching the goal ends it (they win), me reaching it wins.
// Exit code 1 on any failure.   npm run check:tankbattle
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const { ui } = await import("../src/game/ctx.js");
const A = await import("../src/game/activity.js");
const AP = await import("../src/game/activity-places.js");
const TB = await import("../src/game/mg-tank.js");
const TK = await import("../src/game/tank.js");
const L = await import("../src/game/01-city-layout.js");
const { NEWMAP } = await import("../src/game/map-mode.js");
const CB = await import("../src/game/02-city-build.js");
// the freight yard: block 12,1 on the old map, its own site on the redeveloped one (world-plan.js)
const FY = NEWMAP ? (await import("../src/game/world-plan.js")).SITES.find((s) => s.id === "freight") : null;
const SC = await import("../src/game/00-scene.js");
const ON = await import("../src/game/23-online.js");
const V = m["04"], P = m["05"], LW = m["11"];
const S = m["35"];
let fails = 0;
const fail = (msg) => { fails++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
const guard = (name, fn) => { try { fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };
const el = () => ({ style: {}, dataset: {}, innerHTML: "", textContent: "" });
ui.actHudRef = { current: el() }; ui.actBigRef = { current: el() }; ui.actResRef = { current: el() };
let t = 0;
const run = (sec) => { for (let i = 0; i < Math.round(sec * 60); i++) { t += 1 / 60; S.step(1 / 60, t); } };
const phase = () => (A.actCur() ? A.actCur().phase : "none");
const D = () => A.actCur().ctx.data;
const putAt = (x, z) => { A.dismountNow(x, z, 0); run(0.1); };
const toRun = () => { A.actKey("race"); run(0.6); for (let i = 0; i < 400 && phase() === "count"; i++) run(1 / 60); };
const battleTanks = () => V.vehicles.filter((v) => v.battle).length;
const blocked = (x, z) => L.colliders.some((c) => !c.off && c.h > 1.2 && x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1);
const wallOn = () => { let on = false; SC.scene.traverse((o) => { if (o.isMesh && o.geometry.type === "CylinderGeometry" && o.geometry.parameters.radiusTop === TB.TB.R && o.visible) on = true; }); return on; };
const cleanCheck = (what) => {
  if (A.actCur()) { A.actKey("quit"); run(0.3); }
  for (let i = 0; i < 20 * 60 && A.actCur(); i++) run(1 / 60);
  const bad = [];
  if (battleTanks()) bad.push(`${battleTanks()} battle tanks`);
  if (V.car !== V.ownCar) bad.push("not back in my own car");
  if (P.session.mode !== "foot") bad.push(`mode ${P.session.mode}`);
  if (wallOn()) bad.push("the wall is still up");
  if (bad.length) fail(`${what}: not put back: ${bad.join(", ")}`);
};
Object.assign(TB.TB, { respawn: 1 });
run(1);
const st = AP.place("tankbattle");

guard("place", () => {
  const y = AP.place("tankyard");
  if (!st || Math.hypot(st.x - y.x, st.z - y.z) > 30) fail("the start isn't by the tank yard");
  const spots = TB.spawnSpots(st, 7);
  const [zx, zz] = AP.toWorld(st, 23, -20);
  const far = spots.filter((s) => Math.hypot(s.x - zx, s.z - zz) > TB.TB.R - 4), bad = spots.filter((s) => blocked(s.x, s.z));
  const fy = FY ? Math.hypot(FY.x - zx, FY.z - zz) : Math.hypot(L.bcen(12) - zx, L.bcen(1) - zz), ty = Math.hypot(y.x - zx, y.z - zz);
  if (spots.length !== 8 || far.length || bad.length) fail(`spots: ${spots.length}, ${far.length} outside the zone, ${bad.length} blocked`);
  if (fy > TB.TB.R - 15 || ty > TB.TB.R - 15) fail(`the zone misses a yard (freight ${fy.toFixed(0)} m, tank ${ty.toFixed(0)} m from the middle)`);
  else ok(`the start by the tank yard; the zone (r ${TB.TB.R} m) covers both yards; 8 clear spawn spots in it`);
});

guard("solo", () => {
  putAt(st.x, st.z); toRun();
  if (phase() !== "run") { fail(`solo didn't start (${phase()})`); return; }
  const d = D();
  if (!V.car.isTank || P.session.mode !== "drive" || !d.npc || !d.npc.tankAI || !wallOn() || !A.actBlocks("Police")) fail(`solo: in a tank ${V.car.isTank}, ${P.session.mode}, AI ${!!d.npc}, wall ${wallOn()}, police off ${A.actBlocks("Police")}`);
  const n0 = d.npc, p0 = n0.pos.clone(), f0 = TK.tankStats.fired;
  run(8);
  const moved = n0.pos.distanceTo(p0), fired = TK.tankStats.fired - f0;
  if (moved < 3) fail(`the AI tank didn't drive (${moved.toFixed(1)} m)`);
  // knock it out until three kills (a shell can set off a car next to the AI tank and blow it up first: that one
  // counts too, so start from the kills already scored)
  for (let k = D().kills; k < 3; k++) {
    if (!D().npc || D().npc.wreck) run(1.5);
    D().npc.health = 0; run(0.2);
    if (D().kills !== k + 1) { fail(`kill ${k + 1}: kills ${D().kills}`); break; }
    if (k < 2) { run(1.3); if (!D().npc || D().npc.wreck || D().npc === n0) fail(`no new AI tank after kill ${k + 1}`); }
  }
  run(0.3);
  const c = A.actCur();
  if (phase() !== "results" || !c.res || !c.res.won) fail(`3 kills didn't win: ${phase()} ${c && JSON.stringify(c.res)}`);
  else ok(`solo: me and an AI tank, the wall up, police off; the AI drove ${moved.toFixed(0)} m and fired ${fired} in 8 s; 3 knock-outs (a new AI tank each time) win`);
  if (m["14"].overlayT > 0 || Math.hypot(P.player.pos.x - st.x, P.player.pos.z - st.z) > 5)
    fail("winner left in the blast zone during results");
  cleanCheck("solo win");
});

guard("solo zone and loss", () => {
  putAt(st.x, st.z); toRun();
  const me = V.car, Z = D().Z;
  // just outside the wall, on dry ground (on the redeveloped map east of the docks is the sea)
  let ox = Z.x + TB.TB.R + 20, oz = Z.z;
  if (NEWMAP) for (let a = 0; a < Math.PI * 2; a += Math.PI / 16) {
    const x = Z.x + Math.cos(a) * (TB.TB.R + 20), z = Z.z + Math.sin(a) * (TB.TB.R + 20);
    if (CB.landHeightAt(x, z, 60) > -1.6 && !blocked(x, z)) { ox = x; oz = z; break; }
  }
  me.pos.set(ox, NEWMAP ? CB.landHeightAt(ox, oz, 60) : 0, oz); me.group.position.copy(me.pos);
  const h0 = me.health; run(TB.TB.outGrace + 2);
  if (me.health > h0 - 8) fail(`outside the zone: health ${h0} -> ${me.health.toFixed(0)}`);
  for (let k = 0; k < 3 && phase() === "run"; k++) { V.car.health = 0; run(0.3); run(1.2); }
  const r = A.actCur() && A.actCur().rows.find((q) => q.me);
  if (phase() !== "results" || A.actCur().res.won || !r || r.msg !== "OUT OF TANKS") fail(`3 tanks lost: ${phase()} ${JSON.stringify(r)}`);
  else ok(`solo: outside the zone hurts (${h0} -> ${me.health.toFixed(0)}), losing 3 tanks loses it`);
  cleanCheck("solo loss");
});

// ---------------------------------------------------------------- with a friend
const net = SC.net;
const sent = [];
net.state = "on"; net.id = "me1"; net.host = "me1"; net.name = "Abby"; net.ws = { readyState: 1, send(s) { sent.push(s); } };
ON.addPeer("p2", "Sam");
const fr = net.peers.get("p2");
const frAt = (x, z) => { fr.st = { ...(fr.st || {}), m: "f", p: [x, 0, z], h: 0, sp: 0 }; fr.x = x; fr.z = z; fr.y = 0; };
const startWithFriend = () => {
  putAt(st.x, st.z); frAt(st.x + 2, st.z);
  A.actKey("race"); run(0.3);
  fr.st.ac = [A.actCur().sid, 0, 0, 0, 0]; run(0.2);
  A.actKey("race"); run(0.2);
  fr.st.ac = [A.actCur().sid, 1, 0, 0, 0];
  for (let i = 0; i < 400 && phase() === "count"; i++) run(1 / 60);
  fr.st.ac = [A.actCur().sid, 2, 0, 0, 0];
};
guard("friends", () => {
  startWithFriend();
  if (phase() !== "run") { fail(`didn't start with a friend (${phase()})`); return; }
  if (D().npc || !V.car.isTank) fail("with a friend: an AI tank, or I'm not in a tank");
  A.actDirect({ k: "kill" }, fr); run(0.1);
  if (D().kills !== 1 || A.actCur().score !== 1) fail(`a kill message didn't score (${D().kills})`);
  // knocked out by the friend
  const old = V.car;
  V.car.hitBy = "p2"; V.car.hitT = performance.now() / 1000; sent.length = 0;
  V.car.health = 0; run(0.3);
  const told = sent.some((s) => s.includes('"kill"') && s.includes("p2"));
  run(1.2);
  if (!told) fail("the friend wasn't told they knocked me out");
  if (V.car === old || !V.car.isTank || V.car.wreck || P.session.mode !== "drive") fail("no new tank after mine went");
  // the friend reaches the goal: it ends, they win
  fr.st.ac = [A.actCur().sid, 2, TB.TB.goal, 1, `${TB.TB.goal}K`]; run(0.4);
  if (phase() !== "results" || A.actCur().res.won) fail(`friend got ${TB.TB.goal}: ${phase()} won ${A.actCur() && A.actCur().res && A.actCur().res.won}`);
  else ok(`friends: no AI, a kill message is my point, the friend is told when they knock me out, a new tank comes, the friend reaching ${TB.TB.goal} ends it (their win)`);
  cleanCheck("friends 1");
  startWithFriend();
  for (let k = 0; k < TB.TB.goal; k++) A.actDirect({ k: "kill" }, fr);
  run(0.3);
  fr.st.ac = [A.actCur().sid, 2, 2, 1, "2K"]; run(0.4);   // the friend's game sees my finish and ends theirs too
  if (phase() !== "results" || !A.actCur().res.won) fail(`me reaching ${TB.TB.goal}: ${phase()}`);
  else ok(`friends: me reaching ${TB.TB.goal} wins`);
  fr.st.ac = null;
  cleanCheck("friends 2");
});

console.log(fails ? `\n${fails} FAILED` : "\nall tank battle checks passed");
process.exit(fails ? 1 : 0);
