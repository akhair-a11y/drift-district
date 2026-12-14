// Stage 24.1: POLICE VS ROBBERS, headless (head start and clocks shortened for the check):
//  - the start (by the precinct) is open ground with a prompt, on the GPS list; the role split from picks is fair
//    (1v1, 1v2, 1v3, 2v2) and honours cop picks;
//  - solo: you're the robber in your getaway car, the objective then the escape point; the police come once you
//    have the goods; escaping wins, busted loses; everything is put back after;
//  - with a friend: E picks a role in the lobby and the host's split reaches the game; as the cop: uniform on,
//    a player cruiser the police loop leaves alone, held for the head start, an arrest wins, an escape loses;
//    as the robber: a cop pinning you arrests you, E surrenders, escaping wins, time up loses, the cops leaving wins;
//  - map drawing doesn't throw; cleanup leaves no PvR cars, no outfit, no beacons.
// Exit code 1 on any failure.   npm run check:pvr
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const { ui } = await import("../src/game/ctx.js");
const A = await import("../src/game/activity.js");
const AP = await import("../src/game/activity-places.js");
const PV = await import("../src/game/mg-pvr.js");
const LO = await import("../src/game/look-override.js");
const SC = await import("../src/game/00-scene.js");
const ON = await import("../src/game/23-online.js");
const GPS = await import("../src/game/gps.js");
const V = m["04"], P = m["05"], LW = m["11"], LL = m["14"];
const S = m["35"];
let fails = 0;
const fail = (msg) => { fails++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
const guard = (name, fn) => { try { fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };
const el = () => ({ style: {}, dataset: {}, innerHTML: "", textContent: "" });
ui.actHudRef = { current: el() }; ui.actBigRef = { current: el() }; ui.actResRef = { current: el() };
const card = () => (ui.actHudRef.current.style.display === "block" ? ui.actHudRef.current.innerHTML.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ") : "");
let t = 0;
const run = (sec) => { for (let i = 0; i < Math.round(sec * 60); i++) { t += 1 / 60; S.step(1 / 60, t); } };
const phase = () => (A.actCur() ? A.actCur().phase : "none");
const D = () => A.actCur().ctx.data;
Object.assign(PV.PVR, { head: 2, mp: 40, solo: 40 });

run(1);
const pl = AP.place("pvr");
const putAt = (x, z) => { A.dismountNow(x, z, 0); run(0.1); };
const toRun = () => { A.actKey("race"); run(0.6); for (let i = 0; i < 400 && phase() === "count"; i++) run(1 / 60); };
const pvrCars = () => V.vehicles.filter((v) => v.pvrCar).length;
// put me (in my vehicle, or on foot) at x, z, stopped
const moveMe = (x, z) => {
  if (P.session.mode === "drive") { const c = V.car; c.pos.x = x; c.pos.z = z; c.vel.set(0, 0, 0); c.group.position.copy(c.pos); }
  else { P.player.pos.x = x; P.player.pos.z = z; P.player.vel.set(0, 0, 0); }
};
const grab = () => {   // do the objective, whichever it is
  const d = D();
  if (d.obj === 2) { A.seatNow(d.marked); run(0.2); }
  for (let i = 0; i < 30 && !d.got; i++) { moveMe(d.objP.x, d.objP.z); run(1 / 60); }
  return d.got;
};
const escape = () => { const d = D(); for (let i = 0; i < 40 && !A.actCur().done; i++) { moveMe(d.escP.x, d.escP.z); run(1 / 60); } };
const cleanCheck = (what) => {
  if (pvrCars()) fail(`${what}: ${pvrCars()} PvR cars left`);
  if (LO.lookOverride()) fail(`${what}: the uniform is still on`);
};

guard("place", () => {
  if (!pl) { fail("no pvr place"); return; }
  putAt(pl.x, pl.z); run(1);
  const moved = Math.hypot(P.player.pos.x - pl.x, P.player.pos.z - pl.z);
  if (moved > 0.6) fail(`the start isn't open ground (pushed ${moved.toFixed(1)} m)`);
  if (!/START POLICE VS ROBBERS/.test(A.actHint())) fail(`no prompt at the start: "${A.actHint()}"`);
  if (!GPS.gpsPlaces().some((q) => q.id === "act:pvr")) fail("not in the GPS list");
  if (!fails) ok(`start at ${pl.name} (${pl.x.toFixed(0)}, ${pl.z.toFixed(0)}): open ground, prompt, in the GPS list`);
});

guard("split", () => {
  const A2 = PV.assignRoles;
  const c = (picks, mem, r) => A2(picks, mem, { round: r || 0 }).cops.join(",");
  const tests = [
    [c({ a: 0, b: 0 }, ["a", "b"]), "a"], [c({ a: "r", b: "c" }, ["a", "b"]), "b"], [c({ a: 0, b: 0, x: 0 }, ["a", "b", "x"], 1), "b"],
    [c({ a: "r", b: "r", x: "c" }, ["a", "b", "x"]), "x"], [c({ a: 0, b: 0, x: 0, y: 0 }, ["a", "b", "x", "y"]), "a,b"],
    [c({ a: "c", b: "r", x: "r", y: "r" }, ["a", "b", "x", "y"]), "a"], [c({ a: "r", b: "c", x: "r", y: "c" }, ["a", "b", "x", "y"]), "b,y"],
  ];
  const bad = tests.filter(([g, w]) => g !== w);
  if (bad.length) fail(`role split: ${JSON.stringify(bad)}`);
  else ok("role split: 1v1, 1v2 (rotates by round), cop picks honoured, 2v2 by default with 4, 1v3 when three pick robber");
});

guard("solo", () => {
  LW.law.stars = 0;
  putAt(pl.x, pl.z);
  toRun();
  if (phase() !== "run") { fail(`solo didn't start (${phase()})`); return; }
  const d = D();
  if (d.role !== "robber" || P.session.mode !== "drive" || !V.car.pvrCar || V.car.kind === "police") fail(`solo: role ${d.role}, mode ${P.session.mode}, car ${V.car.kind}`);
  if (A.actBlocks("Police")) fail("solo blocks the police");
  const o2s = Math.hypot(d.objP.x - pl.x, d.objP.z - pl.z), o2e = Math.hypot(d.escP.x - d.objP.x, d.escP.z - d.objP.z);
  if (o2s < 100 || o2e < 120) fail(`spots too close: objective ${o2s.toFixed(0)} m from the start, escape ${o2e.toFixed(0)} m from it`);
  if (LW.law.stars) fail("wanted before the objective");
  if (!grab()) { fail("couldn't get the objective"); return; }
  run(0.2);
  if (LW.law.stars < 2) fail(`only ${LW.law.stars} stars after grabbing the goods`);
  escape(); run(0.3);
  const c = A.actCur();
  if (phase() !== "results" || c.done !== 1 || !c.res.won) fail(`solo escape: ${phase()} done ${c && c.done} won ${c && c.res && c.res.won}`);
  else ok(`solo: robber in a ${V.car.name || "getaway car"}, objective ${o2s.toFixed(0)} m out (${["package", "store loot", "marked car"][d.obj]}), escape ${o2e.toFixed(0)} m beyond, stars after the grab, escaped: win`);
  A.actKey("quit"); run(0.3);
  cleanCheck("solo");
  LW.law.stars = 0; LW.law.heat = 0; LL.clearPolice(); run(0.3);
  putAt(pl.x, pl.z); toRun(); run(0.5);
  LL.busted(); run(0.1);
  const r = A.actCur() && A.actCur().rows.find((q) => q.me);
  if (phase() !== "results" || !r || r.msg !== "BUSTED" || A.actCur().res.won) fail(`busted solo: ${phase()} ${JSON.stringify(r)}`);
  else ok("solo: busted is a loss");
  for (let i = 0; i < 20 * 60 && A.actCur(); i++) run(1 / 60);
  cleanCheck("solo busted");
  LW.law.stars = 0; LW.law.heat = 0; LL.clearPolice(); run(0.5);
});

// ---------------------------------------------------------------- with a friend
const net = SC.net;
net.state = "on"; net.id = "me1"; net.host = "me1"; net.name = "Abby"; net.ws = { readyState: 1, send() {} };
ON.addPeer("p2", "Sam");
const fr = net.peers.get("p2");
const frAt = (x, z) => { fr.st = { ...(fr.st || {}), m: "f", p: [x, 0, z], h: 0, sp: 0 }; fr.x = x; fr.z = z; fr.y = 0; };
const startWithFriend = (myPick, frPick) => {
  putAt(pl.x, pl.z); frAt(pl.x + 2, pl.z);
  A.actKey("race"); run(0.3);
  let n = 0; while (A.actCur().extra !== myPick && n++ < 3) A.actKey("use");
  fr.st.ac = [A.actCur().sid, 0, 0, 0, frPick]; run(0.2);
  A.actKey("race"); run(0.2);
  fr.st.ac = [A.actCur().sid, 1, 0, 0, 0];
  for (let i = 0; i < 400 && phase() === "count"; i++) run(1 / 60);
  fr.st.ac = [A.actCur().sid, 2, 0, 0, 0];
};

guard("cop", () => {
  startWithFriend("c", "r");
  if (phase() !== "run" || D().role !== "cop") { fail(`not the cop (${phase()} ${A.actCur() && D().role})`); return; }
  const d = D();
  if (!A.actBlocks("Police") || A.actBlocks("Weapons")) fail("police not off or weapons off with friends");
  const L = LO.effLook(ui.lookRef.current);
  if (!L || L.hat !== "cap" || L.top !== m["12"].COP_LOOK.top) fail(`no uniform: ${JSON.stringify(L && { hat: L.hat, top: L.top })}`);
  const cr = V.car;
  if (cr.kind !== "police" || !cr.playerCar || cr.ai.active) fail(`cop car: ${cr.kind} playerCar ${cr.playerCar} ai ${cr.ai && cr.ai.active}`);
  if (LW.law.stars) fail("taking the cruiser gave stars");
  const p0 = cr.pos.clone();
  for (let i = 0; i < 40; i++) { cr.pos.x += 0.3; run(1 / 60); }
  if (Math.hypot(cr.pos.x - p0.x, cr.pos.z - p0.z) > 0.5) fail("not held during the head start");
  if (!/WAIT/.test(card())) fail(`no wait note: ${card()}`);
  run(PV.PVR.head);
  // get out: the police loop must leave my cruiser alone
  A.dismountNow(cr.pos.x + 4, cr.pos.z, 0); run(1);
  if (!V.vehicles.includes(cr)) fail("the police loop removed my cruiser");
  if (cr.lbR.color.r < 0.3 && cr.lbB.color.b < 0.3) fail("the cruiser's lights are off");
  frAt(d.escP.x + 300, d.escP.z); run(0.3);
  const g = { fillStyle: "", strokeStyle: "", lineWidth: 0, beginPath() {}, arc() {}, fill() {}, stroke() {} };
  A.drawActMini(g, P.player.pos.x, P.player.pos.z, 0.5, 1.4, 60);
  const labels = []; A.drawActBig(() => {}, (n) => labels.push(n), () => labels.push("RING"));
  if (!labels.includes("ESCAPE POINT")) fail(`full map: ${labels.join(",")}`);
  fr.st.ac = [A.actCur().sid, 2, 9, 2, "ARRESTED"]; run(0.4);
  const c = A.actCur();
  if (c.done !== 1 || phase() !== "results" || !c.res.won) fail(`arrest didn't win for the cop (${phase()}, done ${c.done})`);
  else ok("cop: uniform on, own cruiser (no stars, lights on, kept by the police loop), held for the head start, arresting the robber wins");
  A.actKey("quit"); run(0.3);
  cleanCheck("cop");
  if (V.car !== V.ownCar && P.session.mode === "drive" && V.car.pvrCar) fail("still in the cruiser after leaving");
  startWithFriend("c", "r");
  fr.st.ac = [A.actCur().sid, 2, 30, 1, 0]; run(0.4);
  if (A.actCur().done !== 2 || A.actCur().msg !== "GOT AWAY" || A.actCur().res.won) fail(`robber escaped: cop has done ${A.actCur().done} ${A.actCur().msg}`);
  else ok("cop: the robber escaping is a loss (GOT AWAY)");
  A.actKey("quit"); run(0.3);
  cleanCheck("cop 2");
});

guard("robber", () => {
  startWithFriend("r", "c");
  if (phase() !== "run" || D().role !== "robber") { fail(`not the robber (${phase()} ${A.actCur() && D().role})`); return; }
  if (A.actCur().params.cops[0] !== "p2") fail(`host's split: ${JSON.stringify(A.actCur().params)}`);
  if (LO.lookOverride()) fail("robber got the uniform");
  // pinned by the cop, stopped: arrested after 2 s
  const me = () => (P.session.mode === "drive" ? V.car.pos : P.player.pos);
  frAt(me().x + 2, me().z); run(1);
  if (A.actCur().done) fail("arrested too soon");
  run(1.3);
  if (A.actCur().done !== 2 || A.actCur().msg !== "ARRESTED") fail(`not arrested (done ${A.actCur().done} ${A.actCur().msg})`);
  fr.st.ac = [A.actCur().sid, 2, 3, 1, 0]; run(0.4);
  if (phase() !== "results" || A.actCur().res.won) fail(`arrested robber: ${phase()} won ${A.actCur().res && A.actCur().res.won}`);
  else ok("robber: a cop within 2 m of you, stopped, for 2 s is an arrest (a loss)");
  A.actKey("quit"); run(0.3);
  // surrender
  startWithFriend("r", "c");
  frAt(me().x + 5, me().z); run(0.3);
  A.actKey("use"); run(0.1);
  if (A.actCur().done !== 2 || A.actCur().msg !== "SURRENDERED") fail(`E didn't surrender (${A.actCur().msg})`);
  else ok("robber: E with a cop close surrenders");
  A.actKey("quit"); run(0.3);
  // escape wins
  startWithFriend("r", "c");
  frAt(pl.x - 500, pl.z);
  if (!grab()) fail("robber couldn't get the objective");
  escape(); run(0.2);
  const c = A.actCur();
  if (c.done !== 1) fail(`robber didn't escape (done ${c.done} ${c.msg})`);
  fr.st.ac = [c.sid, 2, 0, 2, "GOT AWAY"]; run(0.4);
  if (phase() !== "results" || !c.res.won) fail(`escape: ${phase()} won ${c.res && c.res.won}`);
  else ok("robber: objective then the escape point wins for the robbers");
  A.actKey("quit"); run(0.3);
  // time up
  startWithFriend("r", "c");
  frAt(pl.x - 500, pl.z);
  run(PV.PVR.mp + 0.5);
  if (A.actCur().done !== 2 || A.actCur().msg !== "TIME UP") fail(`time up: ${A.actCur().done} ${A.actCur().msg}`);
  else ok("robber: time running out is a loss");
  A.actKey("quit"); run(0.3);
  // the cop leaves
  startWithFriend("r", "c");
  fr.st.ac = null; ON.removePeer && ON.removePeer("p2"); run(0.4);
  if (!A.actCur() || A.actCur().done !== 1) fail(`cop left: ${phase()} done ${A.actCur() && A.actCur().done}`);
  else ok("robber: the cop leaving ends it as a win");
  A.actKey("quit"); run(0.3);
  cleanCheck("robber");
});

console.log(fails ? `\n${fails} FAILED` : "\nall pvr checks passed");
process.exit(fails ? 1 : 0);
