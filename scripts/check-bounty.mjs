// R69: BOUNTY BOARD (bounty hunting, mg-bounty.js on the shared enemy system mg-npc.js), headless.
//  - the start (BAIL BONDS OFFICE) is open dry ground with a prompt, clear of every other minigame place; nothing
//    runs with nobody playing;
//  - solo: police off; the target spawns far off on a walkable, dry street spot away from the other places, with its
//    guards; the search circle holds it and shrinks as you close in; getting near spots it: it runs from you and the
//    guards fight; wounding it makes it give up (kneel) instead of dying; holding the use key next to it cuffs it;
//    reaching the drop-off pays the bounty once; killing the next one pays half; three bounties, then a win;
//  - host with a friend: the host state is compact, carries the target and guards; a friend's cuff next to the
//    target counts, a friend's cuff from far off doesn't; the pay is split between the two;
//  - member: the host's target and guards drawn (the target on its knees when it gave up), my cuff goes to the host,
//    the host's payouts add to my money once each; the host leaving ends it;
//  - quitting puts every ped back.
// Exit code 1 on any failure.   npm run check:bounty
import { bootGame } from "./headless.mjs";

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const m = await bootGame();
const { ui } = await import("../src/game/ctx.js");
const A = await import("../src/game/activity.js");
const AP = await import("../src/game/activity-places.js");
const BM = await import("../src/game/mg-bounty.js");
const NP = await import("../src/game/mg-npc.js");
const SC = await import("../src/game/00-scene.js");
const ON = await import("../src/game/23-online.js");
const PD = await import("../src/game/08-peds.js");
const WR = await import("../src/game/38-wrestling.js");
const RS = await import("../src/game/road-surface.js");
const P = m["05"], LW = m["11"], CB = m["18"];
const S = m["35"];
const pl = P.player, PL = CB.pl;
let fails = 0;
const fail = (msg) => { fails++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
let gf = 0;
const guard = (name, fn) => { gf = fails; try { fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };
const el = () => ({ style: {}, dataset: {}, innerHTML: "", textContent: "" });
ui.actHudRef = { current: el() }; ui.actBigRef = { current: el() }; ui.actResRef = { current: el() };
const card = () => (ui.actHudRef.current.style.display === "block" ? ui.actHudRef.current.innerHTML.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ") : "");
let t = 0;
const tick = () => { t += 1 / 60; LW.law.stars = 0; S.step(1 / 60, t); };
const run = (sec) => { for (let i = 0; i < Math.round(sec * 60); i++) tick(); };
const phase = () => (A.actCur() ? A.actCur().phase : "none");
const cur = () => A.actCur();
const D = () => cur().ctx.data;
const putAt = (x, z, h = 0) => { A.dismountNow(x, z, h); run(0.1); };
const mgPeds = () => PD.peds.filter((p) => p.mg);
const godHp = () => { PL.hp = 100; PL.armor = 100; };
const money = () => WR.wallet || 0;
const ST = BM.ST, BB = BM.BB;
CB.set_camDist(3);

run(1);
const B0 = AP.place("bounty");
if (!B0) { console.log("FAIL no bounty place"); process.exit(1); }
const sent = [];
const startSolo = () => { putAt(B0.x, B0.z); A.actKey("race"); run(0.6); for (let i = 0; i < 600 && phase() === "count"; i++) run(1 / 60); };
const leaveAll = () => { for (let i = 0; i < 3 && cur(); i++) { A.actKey("quit"); run(0.4); } };
// a spot about d m from the target, back toward the drop-off
const near = (mk, d) => { const dx = B0.x - mk.pos.x, dz = B0.z - mk.pos.z, L = Math.hypot(dx, dz) || 1; return [mk.pos.x + (dx / L) * d, mk.pos.z + (dz / L) * d]; };
// wound the target to giving up, stand next to it and hold the use key for the cuff time
const woundAndCuff = () => {
  const mk = D().mark;
  CB.hitPed(mk, mk.hp + 50, 0, 1, true); run(0.3);
  if (!mk.mgSurr || mk.mgDead || D().st !== ST.down) return `didn't give up (surr ${mk.mgSurr}, dead ${mk.mgDead}, hp ${mk.hp.toFixed(0)}, st ${D().st})`;
  run(1.5);   // (a knocked-down target gets back up on its knees)
  putAt(mk.pos.x + 1.2, mk.pos.z);
  if (!A.actKey("use")) return "the use key next to it didn't start cuffing";
  run(0.05); BM.useReleased();   // a quick tap (the phone's Use button) still cuffs if you stay next to it
  run(BB.cuffT + 0.3);
  if (D().st !== ST.deliver || !mk.mgCuffed) return `not cuffed after ${BB.cuffT + 0.3} s (st ${D().st})`;
  return "";
};

guard("idle", () => {
  putAt(B0.x, B0.z); run(0.4);
  if (Math.hypot(pl.pos.x - B0.x, pl.pos.z - B0.z) > 0.6) fail("the start isn't open ground (couldn't stand there)");
  if (!BM.openDry(B0.x, B0.z, 2) || RS.wetStep(B0.x, B0.z)) fail("the start isn't open dry ground");
  for (const p of AP.allPlaces()) if (p && p.id !== "bounty" && Math.hypot(p.x - B0.x, p.z - B0.z) < p.r + B0.r + 6) fail(`the start is too close to ${p.id}`);
  if (!/START BOUNTY BOARD/.test(A.actHint())) fail(`no prompt: "${A.actHint()}"`);
  if (mgPeds().length || NP.activeSquads()) fail("enemies running with nobody playing");
  if (fails === gf) ok(`start at the ${B0.name} (${B0.x.toFixed(0)}, ${B0.z.toFixed(0)}): open dry ground clear of other places, prompt shown, nothing running`);
});

let paid1 = 0;
guard("solo", () => {
  startSolo();
  if (phase() !== "run") { fail(`didn't start (${phase()})`); return; }
  if (!A.actBlocks("Police")) fail("police not switched off");
  const mk = D().mark, B = BB.bounties[0];
  if (!mk || mk.mgKind !== "mark" || !mk.mgHostile) { fail("no target"); return; }
  const dd = Math.hypot(mk.pos.x - B0.x, mk.pos.z - B0.z);
  if (dd < B.near * 0.8) fail(`target only ${dd.toFixed(0)} m from the start`);
  if (!BM.openDry(mk.pos.x, mk.pos.z, 0.5)) fail("target not on open dry ground");
  for (const p of AP.allPlaces()) if (p && Math.hypot(p.x - mk.pos.x, p.z - mk.pos.z) < p.r + 20) fail(`target inside ${p.id}`);
  const guards = D().S.peds.filter((p) => p !== mk);
  if (guards.length !== B.guards) fail(`${guards.length} guards (want ${B.guards})`);
  if (mk.hp < NP.KINDS.mark.hp * B.hpMul - 1) fail(`target health ${mk.hp}`);
  if (fails === gf) ok(`police off; ${D().name} hides ${dd.toFixed(0)} m away on a dry street spot clear of other places, with ${guards.length} guards (${guards.map((p) => p.mgKind).join(", ")})`);
  // the circle: holds it, shrinks as you close in
  godHp(); run(0.5);
  const c0 = { ...D().circle };
  if (Math.hypot(c0.x - mk.pos.x, c0.z - mk.pos.z) > c0.r) fail("the target isn't inside the search circle");
  if (D().st !== ST.track) fail(`spotted from the start (st ${D().st})`);
  const [nx, nz] = near(mk, 55); putAt(nx, nz);
  run(BB.seenEvery + 0.5);
  const c1 = D().circle;
  if (!(c1.r < c0.r - 20)) fail(`circle didn't shrink when closer (${c0.r.toFixed(0)} -> ${c1.r.toFixed(0)})`);
  if (Math.hypot(c1.x - mk.pos.x, c1.z - mk.pos.z) > c1.r) fail("the target isn't inside the smaller circle");
  if (!/search the circle/.test(card())) fail(`HUD: ${card()}`);
  if (fails === gf) ok(`search circle holds the target and shrinks as you close in (${c0.r.toFixed(0)} m -> ${c1.r.toFixed(0)} m at 55 m away); HUD "${card().slice(0, 90)}..."`);
  // spotting: it runs, the guards fight
  const [sx, sz] = near(mk, 12); putAt(sx, sz);
  run(0.3);
  if (D().st !== ST.chase || D().S.frozen) { fail(`not spotted at 12 m (st ${D().st})`); return; }
  const d0 = Math.hypot(mk.pos.x - sx, mk.pos.z - sz);
  let minHp = 100, guardAct = false;
  for (let i = 0; i < 24; i++) {
    PL.armor = 0; PL.hp = 100; pl.pos.x = sx; pl.pos.z = sz;
    run(0.25); minHp = Math.min(minHp, PL.hp);
    if (guards.some((p) => !p.mgDead && (p.mgAim || p.fs !== "approach" || Math.hypot(p.pos.x - sx, p.pos.z - sz) < 6))) guardAct = true;
  }
  const d1 = Math.hypot(mk.pos.x - sx, mk.pos.z - sz);
  if (!(d1 > d0 + 6)) fail(`target didn't run (${d0.toFixed(1)} -> ${d1.toFixed(1)} m)`);
  if (!guardAct && minHp >= 100) fail("the guards didn't fight");
  if (fails === gf) ok(`spotted at 12 m: the target ran (${d0.toFixed(0)} -> ${d1.toFixed(0)} m), the guards fought (lowest health ${minHp.toFixed(0)})`);
  // surrender, cuff
  godHp();
  const why = woundAndCuff();
  if (why) { fail(why); return; }
  if (!/DELIVER/.test(card()) && !/CUFFED/.test(card())) { run(0.1); }
  ok(`wounded to under ${BB.surrender * 100}%: it gave up on its knees instead of dying; holding ${"E"} next to it for ${BB.cuffT} s cuffed it`);
  // deliver
  const m0 = money();
  run(BB.takenT + 0.3);
  if (D().mark) fail("the cuffed target wasn't taken");
  for (let i = 0; i < 10; i++) { godHp(); run(0.2); }
  if (D().st !== ST.deliver) fail(`not delivering (st ${D().st})`);
  putAt(B0.x, B0.z); run(0.5);
  const m1 = money();
  run(1);
  paid1 = m1 - m0;
  if (paid1 !== B.pay) fail(`delivering paid $${paid1} (want $${B.pay})`);
  if (money() !== m1) fail("paid twice");
  if (D().earned !== B.pay) fail(`earned ${D().earned}`);
  if (fails === gf) ok(`delivered at the drop-off: +$${paid1} once (money ${m0} -> ${m1})`);
  // bounty 2: a kill pays half
  run(BB.gapT + 0.5);
  if (D().b !== 1 || D().st !== ST.track) { fail(`bounty 2 didn't start (b ${D().b}, st ${D().st})`); return; }
  const mk2 = D().mark, n2 = D().S.peds.length - 1, m2 = money();
  if (n2 !== BB.bounties[1].guards) fail(`bounty 2 has ${n2} guards`);
  if (!(mk2.mgHp0 > mk.mgHp0)) fail("bounty 2's target isn't tougher");
  CB.hitPed(mk2, 1000, 0, 1, true); run(0.4);
  const half = money() - m2;
  if (half !== BB.bounties[1].pay / 2) fail(`a kill paid $${half} (want $${BB.bounties[1].pay / 2})`);
  run(1);
  if (money() - m2 !== half) fail("a kill paid twice");
  if (fails === gf) ok(`bounty 2 (${n2} guards, tougher): a kill pays half, $${half}, once`);
  // bounty 3: shooting it after it gave up is a kill too (half); then the board is cleared: a win
  run(BB.gapT + 0.5);
  if (D().b !== 2) { fail(`bounty 3 didn't start (b ${D().b})`); return; }
  const mk3 = D().mark, m3 = money();
  if (BM.BB.bounties[2].r <= BM.BB.bounties[0].r) fail("bounty 3's search isn't wider");
  CB.hitPed(mk3, mk3.hp + 50, 0, 1, true); run(BB.graceT + 0.3);
  if (!mk3.mgSurr || mk3.mgDead) fail("bounty 3 didn't give up");
  CB.hitPed(mk3, 40, 0, 1, true); run(0.4);
  if (money() - m3 !== BB.bounties[2].pay / 2) fail(`shooting it after it gave up paid $${money() - m3}`);
  run(BB.gapT + 0.5);
  const c = cur();
  if (!c || c.done !== 1) fail(`three bounties didn't finish it (done ${c && c.done}, st ${D().st})`);
  else if (c.score !== D().earned || D().earned !== BB.bounties[0].pay + BB.bounties[1].pay / 2 + BB.bounties[2].pay / 2) fail(`score ${c.score}, earned ${D().earned}`);
  run(1);
  if (!c.res || !c.res.won) fail(`not a win (${JSON.stringify(c.res)})`);
  if (fails === gf) ok(`three bounties: board cleared, a win with $${c.score} (shooting a target that gave up counts as a kill)`);
  if (mgPeds().length || NP.activeSquads()) fail("enemies left after the end");
  leaveAll();
});

guard("quit", () => {
  startSolo();
  run(1);
  if (!mgPeds().length) fail("nothing spawned");
  A.actKey("quit"); run(0.5);
  if (cur()) leaveAll();
  if (mgPeds().length || NP.activeSquads()) fail(`quitting left ${mgPeds().length} peds, ${NP.activeSquads()} squads`);
  else ok("quitting puts every ped back");
});

// ---------------------------------------------------------------- with a friend: you host
const net = SC.net;
net.state = "on"; net.id = "me1"; net.host = "me1"; net.name = "Abby"; net.ws = { readyState: 1, send(s) { try { sent.push(JSON.parse(s)); } catch { sent.push(s); } } };
ON.addPeer("p2", "Sam");
const fr = net.peers.get("p2");
const frAt = (x, z) => { fr.st = { ...(fr.st || {}), m: "f", p: [x, 0, z], h: 0, sp: 0 }; fr.x = x; fr.z = z; fr.y = 0; };
guard("host", () => {
  putAt(B0.x, B0.z); frAt(B0.x + 2, B0.z);
  A.actKey("race"); run(0.3);
  fr.st.ac = [cur().sid, 0, 0, 0, 0]; run(0.2);
  A.actKey("race"); run(0.2);
  fr.st.ac = [cur().sid, 1, 0, 0, 0];
  for (let i = 0; i < 400 && phase() === "count"; i++) run(1 / 60);
  fr.st.ac = [cur().sid, 2, 0, 0, 0];
  if (phase() !== "run" || cur().members.length !== 2) { fail(`not running with the friend (${phase()})`); return; }
  run(0.5);
  const hn = A.actNet().ao[7], sz = JSON.stringify(A.actNet().ao).length;
  if (!hn || hn.b !== 0 || hn.st !== ST.track || !hn.c || !hn.e || hn.e.length !== 1 + BB.bounties[0].guards) fail(`host state ${JSON.stringify(hn)}`);
  if (!hn.e.some((a) => a[5] === NP.KINDS.mark.id)) fail("host state has no target row");
  if (sz > 1400) fail(`host state ${sz} bytes`);
  if (fails === gf) ok(`host state compact (${sz} bytes): bounty, stage, circle, ${hn.e.length} enemies`);
  const mk = D().mark;
  CB.hitPed(mk, mk.hp + 50, 0, 1, true); run(1.6);
  if (D().st !== ST.down) { fail(`no surrender (st ${D().st})`); return; }
  putAt(B0.x + 2, B0.z + 1); run(0.2);   // waiting at the drop-off: only the one who cuffs it can bring it in
  // a cuff from far off doesn't count; next to it, it does
  frAt(mk.pos.x + 30, mk.pos.z); run(0.1);
  ON.directMsg({ k: "mg", f: "p2", bc: 0 }); run(0.1);
  if (D().st !== ST.down) fail("a friend's cuff from 30 m away counted");
  frAt(mk.pos.x + 1.5, mk.pos.z); run(0.1);
  ON.directMsg({ k: "mg", f: "p2", bc: 0 }); run(0.1);
  if (D().st !== ST.deliver || D().cuffBy !== "p2") fail(`a friend's cuff next to it didn't count (st ${D().st})`);
  for (let i = 0; i < 4; i++) { godHp(); run(0.25); }
  if (D().st !== ST.deliver) fail("delivered by me waiting at the drop-off, not by the friend who has it");
  const m0 = money();
  frAt(B0.x + 1, B0.z); for (let i = 0; i < 6; i++) { godHp(); run(0.25); }
  const per = money() - m0, want = BB.bounties[0].pay / 2;
  if (per !== want) fail(`split pay $${per} (want $${want})`);
  const pd = A.actNet().ao[7].pd;
  if (!pd || !pd.some(([b, p, k]) => b === 0 && p === want && k === 1)) fail(`payout not in the host state: ${JSON.stringify(pd)}`);
  if (fails === gf) ok(`a friend's cuff counts only next to the target; delivered by the friend, the pay is split ($${per} each, in the host state)`);
  leaveAll();
  if (mgPeds().length || NP.activeSquads()) fail("enemies left after the host quit");
});

// ---------------------------------------------------------------- with a friend: they host
guard("member", () => {
  net.peers.delete("p2"); ON.addPeer("h1", "Kai");
  const h = net.peers.get("h1");
  putAt(B0.x, B0.z); run(0.2);
  const sid = "h1-bb";
  h.st = { m: "f", p: [B0.x + 2, 0, B0.z], h: 0, ao: [sid, "bounty", A.PH.lobby, 10, ["h1"], 7, {}] }; h.x = B0.x + 2; h.z = B0.z; h.y = 0;
  run(0.5);
  if (!cur() || cur().def.id !== "bounty") { fail(`didn't join the friend's game (${cur() && cur().def.id})`); return; }
  h.st.ao = [sid, "bounty", A.PH.count, 1, ["h1", "me1"], 7, {}]; run(1.3);
  const ex = B0.x + 30, ez = B0.z;
  const e = [[3, ex, ez, 0, 0, NP.KINDS.mark.id, 256], [4, ex + 4, ez, 0, 3, 4, 8], [5, ex - 4, ez, 0, 3, 3, 0]];
  h.st.ao = [sid, "bounty", A.PH.run, 0, ["h1", "me1"], 7, {}, { b: 0, st: ST.down, c: [ex, ez, 6], tl: 150, pd: [], n: "TEST MARK", e }];
  run(0.5);
  if (phase() !== "run") { fail(`member not running (${phase()})`); return; }
  if (NP.hostRigCount() !== 3) fail(`${NP.hostRigCount()} rigs drawn (want 3)`);
  if (mgPeds().length) fail("a member borrowed its own peds");
  const tg = SC.remoteTargets.filter((p) => p.state === "mg" && p.remote);
  if (tg.length !== 3) fail(`${tg.length} shootable (want 3)`);
  if (!/GAVE UP/.test(card())) fail(`HUD: ${card()}`);
  if (fails === gf) ok("member: the host's target (on its knees) and guards drawn and shootable, the HUD follows the host");
  // holding the key and letting go half way stops it
  putAt(ex + 1.2, ez); sent.length = 0;
  if (!A.actKey("use")) fail("the use key next to the host's target didn't start cuffing");
  run(0.8); BM.useReleased(); run(2);
  if (sent.some((o) => o.k === "mg" && o.bc === 0)) fail("letting go of the key half way still cuffed");
  else ok("member: letting go of the use key half way stops the cuffing");
  sent.length = 0;
  if (!A.actKey("use")) fail("the use key next to the host's target didn't start cuffing");
  for (let i = 0; i < 10; i++) { h.st.ao = [...h.st.ao]; run(0.25); }
  if (!sent.some((o) => o.t === "d" && o.to === "h1" && o.k === "mg" && o.bc === 0)) fail("my cuff didn't go to the host");
  else ok("member: holding the use key next to the host's target sends the cuff to the host");
  const m0 = money();
  h.st.ao = [sid, "bounty", A.PH.run, 0, ["h1", "me1"], 7, {}, { b: 0, st: ST.gap, c: null, tl: 0, pd: [[0, 1000, 1]], n: "TEST MARK", e: [] }];
  run(0.5); h.st.ao = [...h.st.ao]; run(0.5);
  if (money() - m0 !== 1000) fail(`member pay $${money() - m0} (want $1000 once)`);
  else ok("member: the host's payout adds to my money once");
  // the host goes quiet: it ends
  run(BB.hostStale + 1);
  if (!cur() || cur().done !== 2 || cur().msg !== "HOST LEFT") fail(`host leaving: done ${cur() && cur().done} ${cur() && cur().msg}`);
  else ok("member: the host leaving ends it");
  leaveAll(); ON.removePeer("h1"); run(5);
  if (NP.hostRigCount()) fail("rigs still drawn after");
});

net.state = "off"; net.peers.clear();
run(0.5);
if (mgPeds().length || NP.activeSquads()) fail("enemies running after everything");
console.log(fails ? `\n${fails} FAILED` : "\nall bounty checks passed");
process.exit(fails ? 1 : 0);
