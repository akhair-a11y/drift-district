// Stage 22.1: the shared activity manager (activity.js + activity-places.js), headless, with a test activity
// registered only here (players don't see it):
//  - a start zone from the central places list: the prompt shows inside it, not outside; the map, minimap and GPS list it;
//  - can't start while wanted; solo: ENTER opens, a short lobby, the countdown with the rules, 3-2-1-GO, the timer,
//    a finish, results, then everything put back (health, ammo, weapon, the cheat, where you were);
//  - police, the cheat and weapons stay off while it runs (as the activity asks), and come back after;
//  - started in your car: the activity moves you on foot, at the end your car is back where it was with you in it;
//  - BACKSPACE quits and puts everything back; wasted mid-way: out, no teleport (the respawn takes over);
//  - online (fake friend): host lobby (friend joins, ENTER starts now, members and the countdown sent), joining a
//    friend's by walking into the zone, following the host's countdown, the host's end, the host leaving cancels,
//    one shared activity at a time, a lost connection carries on solo;
//  - relocating a place moves its zone, its pieces and its GPS entry;
//  - cost per frame with nothing running.
// Exit code 1 on any failure.   npm run check:activity
import { readFileSync } from "node:fs";
import { bootGame } from "./headless.mjs";
import { cpuMs } from "./cpu-time.mjs";

const m = await bootGame();
const { ui } = await import("../src/game/ctx.js");
const A = await import("../src/game/activity.js");
const AP = await import("../src/game/activity-places.js");
const SC = await import("../src/game/00-scene.js");
const ON = await import("../src/game/23-online.js");
const GPS = await import("../src/game/gps.js");
const V = m["04"], P = m["05"], LW = m["11"], LL = m["14"], CB = m["18"], KI = m["06"];
const S = m["35"];
let fails = 0;
const fail = (msg) => { fails++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
const guard = (name, fn) => { try { fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };

const el = () => ({ style: {}, dataset: {}, innerHTML: "", textContent: "" });
ui.actHudRef = { current: el() }; ui.actBigRef = { current: el() }; ui.actResRef = { current: el() };
const big = () => (ui.actBigRef.current.style.opacity === "1" ? ui.actBigRef.current.textContent : "");
const card = () => (ui.actHudRef.current.style.display === "block" ? ui.actHudRef.current.innerHTML.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ") : "");
let t = 0;
const run = (sec) => { for (let i = 0; i < Math.round(sec * 60); i++) { t += 1 / 60; S.step(1 / 60, t); } };
const phase = () => (A.actCur() ? A.actCur().phase : "none");

// a test place (a quiet street corner) and a test activity
const X0 = 46, Z0 = 60;   // on a north-south road
AP.definePlace({ id: "t1", name: "TEST GROUNDS", at: () => [X0, Z0], h: 0, r: 6, col: "#7ad7ff", exit: [0, -4], pieces: { cps: [[0, 20], [10, 40, 3]] } });
let setupN = 0, stepN = 0, cleanN = 0, finishAt = 2, lastCtx = null, moveFoot = true;
A.registerActivity({
  id: "t1", name: "TEST RUN", col: "#7ad7ff", rules: ["Reach the end.", "Fastest time wins."], noWeapons: true, duration: 30,
  setup(ctx) { setupN++; lastCtx = ctx; if (moveFoot) A.dismountNow(ctx.place.x + 3 * ctx.slot, ctx.place.z + 15, 0); },
  step(dt, ctx) { stepN++; if (ctx.t >= finishAt) ctx.finish(); },
  cleanup() { cleanN++; },
});
const place = AP.place("t1");
const putAt = (x, z) => { A.dismountNow(x, z, 0); run(0.1); };

run(1);
guard("zone", () => {
  putAt(X0 + 20, Z0);
  if (A.actHint()) fail(`a prompt shows outside the zone: "${A.actHint()}"`);
  putAt(X0 + 2, Z0);
  if (!/START TEST RUN/.test(A.actHint())) fail(`no start prompt in the zone (got "${A.actHint()}")`);
  else ok(`prompt in the zone: "${A.actHint()}", none 20 m away`);
  if (!GPS.gpsPlaces().some((q) => q.id === "act:t1" && q.group === "Activities")) fail("the GPS list doesn't have it");
  const src = readFileSync("src/game/35e-step-hud.js", "utf8") + readFileSync("src/game/32-maps.js", "utf8");
  if (!/drawActMini\(/.test(src) || !/drawActBig\(/.test(src)) fail("the minimap or the full map doesn't draw activity starts");
  else ok("on the minimap, the full map and the GPS list (Activities)");
});

guard("wanted", () => {
  LW.law.stars = 2;
  A.actKey("race"); run(0.2);
  if (A.actCur()) fail("started while wanted");
  else ok("won't start while wanted (lose the cops first)");
  LW.law.stars = 0; LW.law.heat = 0;
});

guard("solo", () => {
  putAt(X0 + 1, Z0 + 1);
  const pos0 = P.player.pos.clone();
  CB.set_god(true);
  CB.pl.hp = 87;
  const inv = CB.pl.inv.pistol; inv.owned = true; inv.mag = 7; inv.res = 30;
  CB.pl.wi = CB.WI.pistol;
  const resOf = () => JSON.stringify(Object.values(CB.pl.inv).map((q) => [q.owned, q.res]));
  const godInv = resOf();
  setupN = stepN = cleanN = 0;
  if (!A.actKey("race")) fail("ENTER in the zone wasn't taken by the activity");
  run(0.6);
  if (phase() !== "count") fail(`after the solo lobby the phase is ${phase()}`);
  if (setupN !== 1) fail(`setup ran ${setupN} times`);
  if (CB.god) fail("the cheat stays on during the activity");
  if (!/Reach the end/.test(card())) fail(`the countdown card has no rules: "${card()}"`);
  if (Math.hypot(P.player.pos.x - (X0), P.player.pos.z - (Z0 + 15)) > 0.5) fail(`the activity's setup didn't move me to its start (at ${P.player.pos.x.toFixed(1)}, ${P.player.pos.z.toFixed(1)})`);
  LW.law.stars = 3; CB.mouse.l = true; CB.set_god(true);
  run(0.1);
  if (LW.law.stars !== 0) fail("police not off during the countdown");
  if (CB.mouse.l) fail("firing not blocked (weapons off)");
  if (CB.curW().id !== "fists") fail(`weapon not put away (holding ${CB.curW().id})`);
  if (CB.god) fail("the cheat can be turned back on mid-activity");
  const seen = new Set();
  for (let i = 0; i < 6 * 60 && phase() === "count"; i++) { run(1 / 60); if (big()) seen.add(big()); }
  if (!["3", "2", "1"].every((n) => seen.has(n))) fail(`countdown showed ${[...seen].join(",")}`);
  if (phase() !== "run" || big() !== "GO!") fail(`after the countdown: ${phase()} / "${big()}"`);
  else ok(`lobby, countdown with the rules (${[...seen].join(" ")}), GO!`);
  CB.pl.hp = 40; inv.mag = 1; inv.res = 0;
  run(1);
  if (A.actHint()) fail(`a prompt covers the usual ones while it runs: "${A.actHint()}"`);
  if (!/TEST RUN.*0:0?1\.\d/.test(card())) fail(`no running timer: "${card()}"`);
  run(1.3);
  if (phase() !== "results") fail(`after finishing: ${phase()}`);
  const r = A.actCur() && A.actCur().rows;
  if (!r || r.length !== 1 || r[0].done !== 1 || Math.abs(r[0].score - 2) > 0.1) fail(`results rows ${JSON.stringify(r)}`);
  if (!/RESULTS/.test(ui.actResRef.current.innerHTML) || ui.actResRef.current.style.display !== "block") fail("no results card");
  else ok(`finished in ${r[0].score.toFixed(2)} s, results card up: "${ui.actResRef.current.innerHTML.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()}"`);
  run(10.2);
  if (A.actCur()) fail(`results never closed (${phase()})`);
  if (cleanN !== 1) fail(`cleanup ran ${cleanN} times`);
  if (CB.pl.hp !== 87) fail(`health back to ${CB.pl.hp}, expected 87`);
  if (inv.mag !== 12 || inv.res !== 30) fail(`pistol ammo back to ${inv.mag}/${inv.res}, expected 12 (the cheat keeps the mag full) / 30`);
  if (CB.curW().id !== "pistol") fail(`weapon back to ${CB.curW().id}`);
  if (!CB.god) fail("the cheat isn't back on");
  if (resOf() !== godInv) fail("the inventory changed");
  if (P.player.pos.distanceTo(pos0) > 0.6) fail(`not put back where I was (${P.player.pos.distanceTo(pos0).toFixed(1)} m off)`);
  if (ui.actHudRef.current.style.display !== "none" || ui.actResRef.current.style.display !== "none") fail("HUD left up");
  if (!fails) ok("results close by themselves; health 87, pistol reserve 30, the cheat and my spot all put back; police off and weapons off while it ran");
  CB.set_god(false);
});

guard("again", () => {
  A.actKey("race"); run(0.6 + 5.1 + 2.2);
  if (phase() !== "results") fail(`second run: ${phase()}`);
  const n0 = setupN;
  A.actKey("race"); run(0.6);
  if (phase() !== "count" || setupN !== n0 + 1) fail(`ENTER at the results didn't start again (${phase()})`);
  else ok("ENTER at the results plays again");
  A.actKey("quit"); run(0.1);
  if (A.actCur()) fail("BACKSPACE didn't leave");
  else ok("BACKSPACE leaves");
});

guard("car", () => {
  const v = V.ownCar;
  A.dismountNow(X0 + 1, Z0 + 1, 0);
  v.pos.set(X0 + 1, 0, Z0 - 2); v.heading = 1.2; v.vel.set(0, 0, 0); v.group.position.copy(v.pos); v.group.rotation.set(0, 1.2, 0);
  A.seatNow(v); run(0.3);
  if (P.session.mode !== "drive" || V.car !== v) { fail(`couldn't get into my car (${P.session.mode})`); return; }
  const at = v.pos.clone();
  A.actKey("race"); run(0.6);
  if (P.session.mode !== "foot") fail("the activity didn't move me out of the car");
  v.pos.set(X0 + 40, 0, Z0 + 40); v.group.position.copy(v.pos);   // pushed away meanwhile
  run(5.2); A.actKey("quit"); run(0.3);
  if (P.session.mode !== "drive" || V.car !== v) fail(`not back in my car (${P.session.mode})`);
  else if (v.pos.distanceTo(at) > 0.5 || Math.abs(v.heading - 1.2) > 0.05) fail(`my car isn't back where it was (${v.pos.distanceTo(at).toFixed(1)} m)`);
  else ok("started in my car: on foot for the activity, then back at the wheel with the car where I left it");
  const seat = P.player.rig.g.parent === v.body;
  if (!seat) fail("my character isn't in the car's seat");
  A.dismountNow(X0 + 1, Z0 + 1, 0); run(0.2);
});

guard("wasted", () => {
  A.actKey("race"); run(0.6 + 5.1 + 0.5);
  if (phase() !== "run") { fail(`not running (${phase()})`); return; }
  const n0 = cleanN;
  LL.wasted(); run(0.1);
  const me = A.actCur() && A.actCur().rows.find((r) => r.me);
  if (phase() !== "results" || !me || me.done !== 2 || me.msg !== "WASTED") fail(`wasted mid-way: ${phase()} ${JSON.stringify(me)}`);
  run(6);   // the respawn moves me (the WASTED screen runs in slow motion)
  const at = P.player.pos.clone();
  for (let i = 0; i < 15 * 60 && A.actCur(); i++) run(1 / 60);
  if (A.actCur()) fail("results never closed after being wasted");
  else if (cleanN !== n0 + 1) fail("no cleanup after being wasted");
  else if (P.player.pos.distanceTo(at) > 2) fail("teleported back after being wasted (the respawn should keep me)");
  else ok("wasted mid-way: a loss (WASTED) on the results, cleaned up, no teleport back (the respawn keeps me)");
});

// ---------------------------------------------------------------- online, with a fake friend
const net = SC.net;
const goOnline = () => { net.state = "on"; net.id = "me1"; net.host = "me1"; net.name = "Abby"; net.ws = { readyState: 1, send() {} }; };
const goOffline = () => { net.state = "off"; net.id = null; net.host = null; net.ws = null; };
let friend;
guard("host", () => {
  goOnline(); ON.addPeer("p2", "Sam"); friend = net.peers.get("p2");
  friend.st = { m: "f", p: [X0 + 2, 0, Z0], h: 0 }; friend.x = X0 + 2; friend.z = Z0;
  putAt(X0 + 1, Z0 + 1);
  A.actKey("race"); run(0.5);
  let o = A.actNet();
  if (phase() !== "lobby" || !o.ao || o.ao[2] !== 0 || o.ao[3] < 13) fail(`host lobby: ${phase()} ${JSON.stringify(o && o.ao)}`);
  friend.st.ac = [o.ao[0], 0, 0, 0, 0];
  run(0.2);
  if (A.actCur().members.join() !== "me1,p2") fail(`members ${A.actCur().members}`);
  A.actKey("race"); run(0.1);
  o = A.actNet();
  if (phase() !== "count" || o.ao[2] !== 1 || o.ao[4].join() !== "me1,p2" || Math.abs(o.ao[3] - 4.9) > 0.15) fail(`host start now: ${phase()} ${JSON.stringify(o.ao)}`);
  else ok(`host: friend joined the lobby, ENTER starts now, sends members and ${o.ao[3]} s to go: ${JSON.stringify(o.ao)}`);
  friend.st.ac = [o.ao[0], 1, 0, 0, 0];
  run(5); friend.st.ac = [o.ao[0], 2, 0, 0, 0];
  run(2.5);
  if (phase() !== "run") fail(`host finished alone but went to ${phase()} while the friend still plays`);
  else if (!/waiting for the others/.test(card())) fail(`no waiting note: ${card()}`);
  friend.st.ac = [o.ao[0], 2, 3.4, 1, 0];
  run(0.2);
  const r = A.actCur().rows;
  if (phase() !== "results" || A.actNet().ao[2] !== 3) fail(`friend done but no results (${phase()})`);
  else if (r.map((q) => q.name).join() !== "ABBY,SAM") fail(`results order ${r.map((q) => q.name + ":" + q.score)}`);
  else ok(`waits for the friend, then results for both: ${r.map((q) => q.name + " " + A.actFmt(q.score)).join(", ")}`);
  A.actKey("quit"); run(0.2);
});

guard("member", () => {
  putAt(X0 + 25, Z0);
  friend.st = { m: "f", p: [X0, 0, Z0], h: 0, ao: ["zz9", "t1", 0, 12, ["p2"], 77, {}] };
  run(0.3);
  if (A.actCur()) fail("joined from outside the zone");
  putAt(X0 + 1, Z0);
  run(0.2);
  if (!A.actCur() || A.actCur().sid !== "zz9" || A.actNet().ac[0] !== "zz9" || A.actNet().ao) fail(`didn't join by walking in (${JSON.stringify(A.actNet())})`);
  else ok("joined a friend's open activity by walking into its zone");
  friend.st.ao = ["zz9", "t1", 1, 3, ["p2", "me1"], 77, {}];
  run(0.1);
  if (phase() !== "count" || lastCtx.slot !== 1 || lastCtx.seed !== 77) fail(`member countdown: ${phase()} slot ${lastCtx && lastCtx.slot}`);
  const g0 = A.actCur().goAt - A.actNow();
  friend.st.ao[3] = 1.2; run(0.1);
  const g1 = A.actCur().goAt - A.actNow();
  if (Math.abs(g1 - 1.1) > 0.1) fail(`didn't follow the host's countdown (${g0.toFixed(2)} -> ${g1.toFixed(2)})`);
  else ok(`follows the host's countdown (slot 2, ${g0.toFixed(1)} s, then resynced to ${g1.toFixed(1)} s)`);
  friend.st.ao = ["zz9", "t1", 2, 25, ["p2", "me1"], 77, {}];
  finishAt = 99;
  run(1.5);
  if (phase() !== "run") fail(`member not running (${phase()})`);
  friend.st.ao[2] = 3; run(0.2);
  if (phase() !== "results") fail(`the host's end didn't end it here (${phase()})`);
  else ok("the host's end brings up results here too");
  A.actKey("quit"); run(0.2); finishAt = 2;
  // host leaves during the countdown: cancelled and put back
  friend.st.ao = ["zz8", "t1", 0, 5, ["p2"], 1, {}]; run(0.2);
  friend.st.ao = ["zz8", "t1", 1, 3, ["p2", "me1"], 1, {}]; run(0.2);
  const n0 = cleanN;
  friend.st.ao = null; run(0.2);
  if (A.actCur() || cleanN !== n0 + 1) fail(`host leaving mid-countdown: ${phase()}`);
  else ok("the host leaving during the countdown cancels it and puts things back");
});

guard("crew retry", () => {
  ON.crew.receive({ f: "p2", op: "invite", token: 1 });
  ON.crew.action("accept", "p2");
  ON.crew.receive({ f: "p2", op: "roster", members: ["p2", "me1"] });
  friend.st = { m: "f", p: [X0, 0, Z0], h: 0 };
  putAt(X0 + 1, Z0);
  A.actKey("race"); run(.2);
  const sid = A.actNet().ao[0];
  friend.st.ac = [sid, 0, 0, 0, 0];
  run(1.8);
  if (phase() !== "count") fail("confirmed crew didn't start together");
  friend.st.ac = [sid, 2, 3, 1, 0];
  run(7.5);
  if (phase() !== "results") fail("crew did not finish");
  A.actKey("race");
  friend.st.ac = ["old", 3, 3, 1, 0, "retry"];
  run(.2);
  if (phase() !== "results" || A.actNet().ac[5] !== "retry") fail("stale vote counted or local vote lost");
  friend.st.ac[0] = sid;
  run(.1);
  const rematch = A.actNet().ao;
  if (phase() !== "count" || rematch[0] === sid || rematch[6].retryOf !== sid || rematch[4].join() !== "me1,p2")
    fail("unanimous retry did not create one fresh crew countdown");
  A.actKey("quit"); run(.2);
  putAt(X0, Z0);
  friend.st = { m: "f", p: [X0, 0, Z0], ao: ["again", "t1", 0, 9, ["p2"], 2, {}] };
  run(.2);
  friend.st.ao = ["again", "t1", 1, .3, ["p2", "me1"], 2, {}];
  run(.2); friend.st.ao[2] = 2; run(.4);
  friend.st.ao[2] = 3; run(.2);
  A.actKey("race");
  friend.st.ao = ["next", "t1", 1, 4, ["p2", "me1"], 3, { retryOf: "again" }];
  run(.1);
  if (phase() !== "count" || A.actCur().sid !== "next" || lastCtx.slot !== 1) fail("member missed voted countdown");
  else ok("crew auto-start, vote isolation, unanimous retry and member slot");
  ON.crew.reset(); A.actKey("quit"); friend.st.ao = null; run(.2);
});

guard("one", () => {
  AP.definePlace({ id: "t2", name: "OTHER GROUNDS", at: () => [X0 - 60, Z0], r: 6 });
  A.registerActivity({ id: "t2", name: "OTHER GAME", setup() {}, step() {} });
  friend.st.ao = ["yy1", "t2", 2, 20, ["p2"], 1, {}];
  putAt(X0 + 1, Z0); run(0.1);
  A.actKey("race"); run(0.2);
  if (A.actCur()) fail("started a second activity while a friend's runs");
  else if (!/ONE ACTIVITY AT A TIME/.test(A.actHint())) fail(`hint: ${A.actHint()}`);
  else ok(`one shared activity at a time: "${A.actHint()}"`);
  friend.st.ao = null; run(0.1);
});

guard("drop", () => {
  A.actKey("race"); run(0.5); A.actKey("race"); run(5.2);
  if (phase() !== "run") { fail(`not running (${phase()})`); return; }
  goOffline(); finishAt = 3; run(0.3);
  if (phase() !== "run" || A.actCur().owner !== "me") fail(`lost connection: ${phase()}`);
  run(3);
  if (phase() !== "results") fail(`solo after dropping didn't finish (${phase()})`);
  else ok("connection lost mid-run: carries on solo and finishes");
  A.actKey("quit"); run(0.2);
});

guard("move", () => {
  AP.movePlace("t1", X0 + 100, Z0 - 30, Math.PI / 2);
  putAt(X0 + 1, Z0); run(0.1);
  if (A.actHint()) fail("the old spot still starts it after the move");
  putAt(X0 + 101, Z0 - 30); run(0.1);
  if (!/START TEST RUN/.test(A.actHint())) fail("the new spot doesn't start it");
  const cp = AP.piece("t1", "cps");
  if (Math.abs(cp[0].x - (X0 + 120)) > 0.01 || Math.abs(cp[0].z - (Z0 - 30)) > 0.01 || cp[1].y !== 3) fail(`pieces didn't follow: ${JSON.stringify(cp.map((q) => [q.x, q.z, q.y]))}`);
  const gp = GPS.gpsPlaces().find((q) => q.id === "act:t1").at();
  if (gp[0] !== X0 + 100 || gp[1] !== Z0 - 30) fail(`GPS still points at ${gp}`);
  if (!fails) ok("moving the place moves its zone, its pieces (turned with it) and its GPS entry");
});

guard("cost", () => {
  for (let k = 0; k < 6; k++) { AP.definePlace({ id: "c" + k, name: "C" + k, at: () => [-200 + k * 30, -200], r: 6 }); A.registerActivity({ id: "c" + k, name: "C" + k }); }
  putAt(0, 0);
  // the game thread's CPU time (cpu-time.mjs): beside other checks the wall clock also counted other processes' turns
  const n = 20000, t0 = cpuMs();
  for (let i = 0; i < n; i++) A.stepActivity(1 / 60);
  const us = (cpuMs() - t0) * 1000 / n;
  if (us > 5) fail(`idle cost ${us.toFixed(2)} µs per frame`);
  else ok(`idle cost ${us.toFixed(2)} µs per frame with 8 activities`);
});

guard("wiring", () => {
  const f = (p) => readFileSync(p, "utf8");
  const need = [["src/game/35c-step-world.js", /stepActivity\(dt(, now)?\)/], ["src/game/33-input-handlers.js", /actKey\("race"\)/], ["src/game/33-input-handlers.js", /actKey\("quit"\)/],
    ["src/game/35b-step-people.js", /actHint\(\)/], ["src/game/23-online.js", /actNet\(\)/], ["src/DriftDistrict.jsx", /ref=\{actHudRef\}/], ["src/DriftDistrict.jsx", /ref=\{actResRef\}/], ["src/DriftDistrict.jsx", /ref=\{actBigRef\}/]];
  const miss = need.filter(([p, re]) => !re.test(f(p))).map(([p]) => p);
  if (miss.length) fail("not wired in: " + miss.join(", "));
  else ok("wired into the frame step, ENTER / BACKSPACE, the prompt, online state and the HUD");
});

console.log(fails ? `\n${fails} FAILED` : "\nall activity manager checks passed");
process.exit(fails ? 1 : 0);
