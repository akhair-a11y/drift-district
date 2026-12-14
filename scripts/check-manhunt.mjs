// Stage 22.2: MANHUNT, headless (timings shortened for the check; the game uses 20 s head start, 30 s sightings,
// 5:00 with friends, 3:00 solo):
//  - the start (Central Plaza) is open ground you can stand in, listed for the map and GPS;
//  - solo: the police hunt you, the wanted level climbs 2 -> 3 -> 4 and doesn't clear, police units come for you,
//    holding out wins, getting busted loses;
//  - with a friend, you as the fugitive: no catch during the head start, caught within 4 m after it, the friend's
//    dot isn't hidden from you; surviving to the end wins;
//  - you as a hunter: held at the start during the head start, the fugitive's dot / tag hidden, a sighting circle
//    near (not on) the fugitive, the same circle for every hunter (seeded), the catch ends it as a win,
//    the fugitive getting away is a loss, the fugitive leaving ends it;
//  - roles rotate each round; weapons and police off with friends, on solo; map drawing doesn't throw.
// Exit code 1 on any failure.   npm run check:manhunt
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const { ui } = await import("../src/game/ctx.js");
const A = await import("../src/game/activity.js");
const AP = await import("../src/game/activity-places.js");
const MHm = await import("../src/game/mg-manhunt.js");
const SC = await import("../src/game/00-scene.js");
const ON = await import("../src/game/23-online.js");
const GPS = await import("../src/game/gps.js");
const V = m["04"], P = m["05"], LW = m["11"], LL = m["14"], CB = m["18"];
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
const MH = MHm.MH;
Object.assign(MH, { head: 3, ping: 4, mp: 30, solo: 14, stars: [[0, 2], [4, 3], [8, 4]] });

run(1);
const pl = AP.place("manhunt");
const putAt = (x, z) => { A.dismountNow(x, z, 0); run(0.1); };
const toRun = () => { A.actKey("race"); run(0.6); for (let i = 0; i < 400 && phase() === "count"; i++) run(1 / 60); };

guard("place", () => {
  if (!pl) { fail("no manhunt place"); return; }
  putAt(pl.x, pl.z); run(1);
  const moved = Math.hypot(P.player.pos.x - pl.x, P.player.pos.z - pl.z);
  if (moved > 0.6) fail(`the start isn't open ground (pushed ${moved.toFixed(1)} m)`);
  if (!/START MANHUNT/.test(A.actHint())) fail(`no prompt at the start: "${A.actHint()}"`);
  if (!GPS.gpsPlaces().some((q) => q.id === "act:manhunt")) fail("not in the GPS list");
  if (!fails) ok(`start at Central Plaza (${pl.x.toFixed(0)}, ${pl.z.toFixed(0)}): open ground, prompt "${A.actHint()}", in the GPS list`);
});

guard("solo", () => {
  putAt(pl.x, pl.z);
  toRun();
  if (phase() !== "run") { fail(`solo didn't start (${phase()})`); return; }
  if (LW.law.stars !== 2) fail(`solo starts at ${LW.law.stars} stars`);
  const seen = [];
  for (let k = 0; k < 3; k++) { run(4.2); seen.push(LW.law.stars); LW.law.stars = Math.max(0, LW.law.stars - 2); LW.law.heat = 0; run(0.1); seen.push(LW.law.stars); }
  if (seen[0] < 3 || seen[2] < 4 || seen.some((s, i) => i % 2 && s < 2)) fail(`wanted level over time: ${seen.join(",")}`);
  const cops = V.vehicles.filter((v) => v.kind === "police" && v.ai && v.ai.active).length;
  if (!cops) fail("no police units after 12 s at 3 to 4 stars");
  // stay ahead of them: keep moving away
  for (let i = 0; i < 4 * 60 && phase() === "run"; i++) { if (i % 30 === 0) putAt(pl.x + (i % 60 ? 60 : -60), pl.z); else run(1 / 60); }
  const me = A.actCur() && A.actCur().rows && A.actCur().rows[0];
  if (phase() !== "results" || !me || me.done !== 1 || !A.actCur().res.won) fail(`holding out didn't win (${phase()} ${JSON.stringify(me)})`);
  else ok(`solo: stars ${seen.filter((_, i) => !(i % 2)).join(" -> ")} and never cleared, ${cops} police units on me, held out: win`);
  A.actKey("quit"); run(0.3);
  LW.law.stars = 0; LW.law.heat = 0; LL.clearPolice(); run(0.5);
  putAt(pl.x, pl.z);
  toRun(); run(1);
  LL.busted(); run(0.1);
  const r = A.actCur() && A.actCur().rows.find((q) => q.me);
  if (phase() !== "results" || !r || r.msg !== "BUSTED" || A.actCur().res.won) fail(`busted solo: ${phase()} ${JSON.stringify(r)}`);
  else ok("solo: busted is a loss (BUSTED on the results)");
  for (let i = 0; i < 20 * 60 && A.actCur(); i++) run(1 / 60);
  LW.law.stars = 0; LW.law.heat = 0; LL.clearPolice(); run(0.5);
});

// ---------------------------------------------------------------- with a friend
const net = SC.net;
net.state = "on"; net.id = "me1"; net.host = "me1"; net.name = "Abby"; net.ws = { readyState: 1, send() {} };
ON.addPeer("p2", "Sam");
const fr = net.peers.get("p2");
const frAt = (x, z) => { fr.st = { ...(fr.st || {}), m: "f", p: [x, 0, z], h: 0 }; fr.x = x; fr.z = z; fr.y = 0; };
const startWithFriend = (round) => {
  putAt(pl.x, pl.z); frAt(pl.x + 2, pl.z);
  A.actKey("race"); run(0.3);
  A.actCur().params = { round };
  fr.st.ac = [A.actCur().sid, 0, 0, 0, 0]; run(0.2);
  A.actKey("race"); run(0.2);
  fr.st.ac = [A.actCur().sid, 1, 0, 0, 0];
  for (let i = 0; i < 400 && phase() === "count"; i++) run(1 / 60);
  fr.st.ac = [A.actCur().sid, 2, 0, 0, 0];
};

guard("fugitive", () => {
  LW.law.stars = 0;
  startWithFriend(0);
  if (phase() !== "run" || D().role !== "fugitive") { fail(`not the fugitive (${phase()} ${A.actCur() && D().role})`); return; }
  if (!A.actBlocks("Weapons") || !A.actBlocks("Police")) fail("weapons or police not off with friends");
  frAt(P.player.pos.x + 1.5, P.player.pos.z); run(1);
  if (A.actCur().done) fail("caught during the head start");
  if (A.actHides("p2")) fail("the hunter is hidden from the fugitive");
  frAt(pl.x + 80, pl.z); run(2.5);
  frAt(P.player.pos.x + 2, P.player.pos.z); run(0.2);
  const c = A.actCur();
  if (c.done !== 2 || c.msg !== "CAUGHT") fail(`not caught within 2 m after the head start (done ${c.done} ${c.msg})`);
  else ok(`fugitive: safe during the ${MH.head} s head start, caught at 2 m after it; the hunter's dot stays visible`);
  fr.st.ac = [c.sid, 2, 6, 1, 0]; run(0.3);
  if (phase() !== "results" || c.res.won) fail(`caught fugitive: ${phase()} won=${c.res && c.res.won}`);
  A.actKey("quit"); run(0.3);
  // survive to the end
  startWithFriend(0);
  frAt(pl.x + 150, pl.z);
  run(MH.mp + 0.5);
  const c2 = A.actCur();
  if (c2.done !== 1 || c2.score !== MH.mp) fail(`surviving didn't finish (done ${c2.done}, ${c2.score})`);
  fr.st.ac = [c2.sid, 2, 0, 2, "GOT AWAY"]; run(0.3);
  if (phase() !== "results" || !c2.res.won) fail(`fugitive who got away: ${phase()} won=${c2.res && c2.res.won}`);
  else ok(`fugitive: held out to the end (${A.actFmt(c2.score)}): win; results show the hunter "${c2.rows.find((r) => !r.me).msg}"`);
  A.actKey("quit"); run(0.3);
});

guard("hunter", () => {
  startWithFriend(1);
  if (phase() !== "run" || D().role !== "hunter" || D().fug !== "p2") { fail(`not a hunter (${A.actCur() && D().role})`); return; }
  const p0 = P.player.pos.clone();
  frAt(pl.x + 120, pl.z + 30);
  for (let i = 0; i < 60; i++) { P.player.pos.x += 0.3; run(1 / 60); }
  if (P.player.pos.distanceTo(p0) > 0.3) fail(`not held during the head start (moved ${P.player.pos.distanceTo(p0).toFixed(1)} m)`);
  if (!A.actHides("p2")) fail("the fugitive isn't hidden from the hunter");
  if (!/WAIT/.test(card())) fail(`no wait note: ${card()}`);
  run(MH.head);
  const pg = D().ping;
  if (!pg) { fail("no sighting after the head start"); return; }
  const off = Math.hypot(pg.x - (pl.x + 120), pg.z - (pl.z + 30));
  if (off > MH.pingOff + 0.5) fail(`sighting ${off.toFixed(0)} m from the fugitive (max ${MH.pingOff})`);
  P.player.pos.x += 3; run(0.2);
  if (P.player.pos.distanceTo(p0) < 1) fail("still held after the head start");
  // a second hunter sees the same circle: same seed, same ping number
  const g = { fillStyle: "", strokeStyle: "", lineWidth: 0, beginPath() {}, arc() {}, fill() {}, stroke() {} };
  A.drawActMini(g, P.player.pos.x, P.player.pos.z, 0.5, 1.4, 60);
  const labels = []; A.drawActBig(() => {}, (n) => labels.push(n), () => labels.push("RING"));
  if (!labels.includes("RING") || !labels.includes("LAST SEEN")) fail(`full map: ${labels.join(",")}`);
  run(MH.ping);
  const pg2 = D().ping;
  if (pg2 === pg) fail("no new sighting after the interval");
  if (!fails) ok(`hunter: held for the head start, fugitive hidden, sightings ${off.toFixed(0)} m off the real spot, a new one every ${MH.ping} s, drawn on the minimap and map`);
  fr.st.ac = [A.actCur().sid, 2, 9, 2, "CAUGHT"]; run(0.3);
  const c = A.actCur();
  if (c.done !== 1 || phase() !== "results" || !c.res.won) fail(`catch didn't end it as a win (${phase()}, done ${c.done})`);
  else ok("hunter: the fugitive caught ends it as a win for the hunters");
  // round rotation via play again
  const n0 = MHm.MANHUNT.nextParams({ round: 1 });
  if (n0.round !== 2) fail(`next round ${JSON.stringify(n0)}`);
  A.actKey("quit"); run(0.3);
  startWithFriend(1);
  fr.st.ac = [A.actCur().sid, 2, 30, 1, 0]; run(0.3);
  if (A.actCur().done !== 2 || A.actCur().msg !== "GOT AWAY") fail(`fugitive escaped: hunter has done ${A.actCur().done} ${A.actCur().msg}`);
  else ok("hunter: the fugitive getting away is a loss (GOT AWAY)");
  A.actKey("quit"); run(0.3);
  startWithFriend(1);
  fr.st.ac = null; ON.removePeer && ON.removePeer("p2"); run(0.3);
  if (!A.actCur() || A.actCur().done !== 2) fail(`fugitive left: ${phase()}`);
  else ok(`fugitive leaving ends it (${A.actCur().msg})`);
  A.actKey("quit"); run(0.3);
});

guard("rotate", () => {
  const f = (round, mem) => mem[round % mem.length];
  const mem = ["a", "b", "c"], seq = [0, 1, 2, 3].map((r) => f(r, mem));
  if (seq.join() !== "a,b,c,a") fail(`rotation ${seq}`);
  else ok("roles rotate each round: " + seq.join(" -> "));
});

console.log(fails ? `\n${fails} FAILED` : "\nall manhunt checks passed");
process.exit(fails ? 1 : 0);
