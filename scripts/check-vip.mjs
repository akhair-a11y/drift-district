// Stage 23.2: PROTECT THE VIP, headless.
//  - the start (The Courts) is open ground with a prompt; nothing runs with nobody playing;
//  - solo: the VIP in the middle with a health bar, cover solid, every spawn can reach the VIP, your stray shots
//    don't hurt the VIP; enemies (brawlers and gunmen) go for you and for the VIP and hurt it; holding every wave
//    wins with the right score; the VIP going down loses; everything cleared after;
//  - member: the host's VIP and enemies drawn, only the enemies shootable, the bar and HUD follow the host, the
//    VIP going down on the host loses it for you too.
// Exit code 1 on any failure.   npm run check:vip
import { bootGame } from "./headless.mjs";

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const m = await bootGame();
const { ui } = await import("../src/game/ctx.js");
const A = await import("../src/game/activity.js");
const AP = await import("../src/game/activity-places.js");
const VM = await import("../src/game/mg-vip.js");
const NP = await import("../src/game/mg-npc.js");
const SC = await import("../src/game/00-scene.js");
const ON = await import("../src/game/23-online.js");
const PD = await import("../src/game/08-peds.js");
const FOG = await import("../src/game/act-fog.js");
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
const killAll = () => { for (const p of mgPeds()) if (!p.mgDead && p.mgHostile) CB.hitPed(p, 9999, 0, 1, true); };
const godHp = () => { PL.hp = 100; PL.armor = 0; };
CB.set_camDist(3);

run(1);
const V = AP.place("vip");
if (!V) { console.log("FAIL no vip place"); process.exit(1); }
const [CXw, CZw] = AP.toWorld(V, 0, -12);
const yardCols = () => VM.vipYard() ? VM.vipYard().cols : [];
const sent = [];
const startSolo = () => { putAt(V.x, V.z); A.actKey("race"); run(0.6); for (let i = 0; i < 600 && phase() === "count"; i++) run(1 / 60); };
const leaveAll = () => { for (let i = 0; i < 3 && cur(); i++) { A.actKey("quit"); run(0.4); } };
const hostiles = () => mgPeds().filter((p) => p.mgHostile && !p.mgDead);

guard("idle", () => {
  putAt(V.x, V.z); run(0.4);
  if (Math.hypot(pl.pos.x - V.x, pl.pos.z - V.z) > 0.6) fail("the start isn't open ground");
  if (!/START PROTECT THE VIP/.test(A.actHint())) fail(`no prompt: "${A.actHint()}"`);
  if (mgPeds().length || NP.activeSquads()) fail("enemies running with nobody playing");
  if (fails === gf) ok(`start at THE COURTS (${V.x.toFixed(0)}, ${V.z.toFixed(0)}): open ground, prompt shown, nothing running`);
});

guard("solo", () => {
  startSolo();
  if (phase() !== "run") { fail(`didn't start (${phase()})`); return; }
  const vp = D().vipPed;
  if (!vp || vp.mgKind !== "vip" || vp.mgHostile) { fail("no VIP"); return; }
  if (Math.hypot(vp.pos.x - CXw, vp.pos.z - CZw) > 1) fail("the VIP isn't in the middle");
  run(0.5);
  if (!VM.vipYard().bar.visible) fail("no health bar over the VIP");
  if (yardCols().some((c) => c.off) || !VM.vipYard().group.visible) fail("cover not on while playing");
  const Ar = D().arena, F = Ar.fields.get("vip");
  if (!F) fail("no flow field to the VIP");
  else {
    const bad = VM.vipSpawns().filter(([x, z]) => { const i = Math.floor((x - Ar.x0) / Ar.cell), j = Math.floor((z - Ar.z0) / Ar.cell); return F.d[j * Ar.n + i] === 65535; });
    if (bad.length) fail(`${bad.length} spawn points can't reach the VIP`);
  }
  // your stray shots don't hurt the VIP
  for (let i = 0; i < 5; i++) CB.hitPed(vp, 60, 0, 1, true);
  run(0.2);
  if (D().vipHp !== VM.VP.vipHp) fail(`your shots hurt the VIP (${D().vipHp})`);
  if (fails === gf) ok("VIP in the middle with a health bar, cover on, every spawn reaches the VIP, your stray shots don't hurt them");
  run(VM.VP.prep);
  let vipHit = false, goals = new Set(), kinds = new Set();
  for (let i = 0; i < 160 && !vipHit; i++) { godHp(); run(0.25); for (const p of hostiles()) { goals.add(p.mgGoal); kinds.add(p.mgKind); } vipHit = D().vipHp < VM.VP.vipHp; }
  if (!vipHit) fail("no enemy hurt the VIP in 40 s");
  if (!goals.has("vip") || !goals.has("players")) fail(`goals seen: ${[...goals]}`);
  if (fails === gf) ok(`enemies (${[...kinds].join(", ")}) go for both you and the VIP, and hurt the VIP (${D().vipHp})`);
  const before = D().vipHp;
  for (let w = 1; w <= VM.VP.waves.length && phase() === "run"; w++) {
    for (let i = 0; i < 600 && phase() === "run" && D().st === "wave"; i++) { killAll(); godHp(); D().vipHp = Math.max(D().vipHp, 200); run(0.25); }
    if (phase() !== "run" || cur().done) break;
    godHp(); run(VM.VP.rest);
  }
  const c = cur();
  if (!c || c.done !== 1) fail(`holding every wave didn't win (done ${c && c.done})`);
  else {
    const exp = VM.VP.waves.length * VM.VP.waveScore + D().myK * VM.VP.killScore + Math.round(D().vipHp);
    if (c.score !== exp) fail(`score ${c.score}, expected ${exp}`);
    else ok(`${VM.VP.waves.length} waves held: win, score ${c.score} (${D().myK} kills, VIP ${Math.round(D().vipHp)} health)`);
  }
  void before;
  run(0.5);
  if (mgPeds().length) fail("enemies left after the end");
  leaveAll();
  if (yardCols().some((c2) => !c2.off) || VM.vipYard().bar.visible) fail("cover or bar still on after");
});

guard("vip down", () => {
  startSolo(); run(VM.VP.prep + 2);
  D().vipHp = 0; run(0.5);
  if (!cur() || cur().done !== 2 || cur().msg !== "VIP DOWN") fail(`VIP down: done ${cur() && cur().done} ${cur() && cur().msg}`);
  else ok("the VIP going down loses it");
  for (let i = 0; i < 60 * 12 && cur(); i++) tick();
  leaveAll();
  if (mgPeds().length || NP.activeSquads()) fail("enemies left after a loss");
});

const net = SC.net;
net.state = "on"; net.id = "me1"; net.host = "me1"; net.name = "Abby"; net.ws = { readyState: 1, send(s) { try { sent.push(JSON.parse(s)); } catch { sent.push(s); } } };
guard("member", () => {
  ON.addPeer("h1", "Kai");
  const h = net.peers.get("h1");
  putAt(V.x, V.z); run(0.2);
  const sid = "h1-vv";
  h.st = { m: "f", p: [V.x + 2, 0, V.z], h: 0, sp: 0, ao: [sid, "vip", A.PH.lobby, 10, ["h1"], 7, {}] }; h.x = V.x + 2; h.z = V.z; h.y = 0;
  run(0.5);
  if (!cur() || cur().def.id !== "vip") { fail("didn't join the friend's game"); return; }
  h.st.ao = [sid, "vip", A.PH.count, 1, ["h1", "me1"], 7, {}]; run(1.3);
  const e = [[3, CXw, CZw, 0, 0, 5, 128], [4, CXw + 8, CZw, 0, 3, 4, 8], [5, CXw - 8, CZw, 0, 3, 3, 0]];
  h.st.ao = [sid, "vip", A.PH.run, 0, ["h1", "me1"], 7, {}, { w: 1, st: "wave", t: 0, l: 2, v: 0, hp: 250, k: [["me1", 2]], e }];
  run(0.5);
  if (phase() !== "run") { fail(`member not running (${phase()})`); return; }
  if (NP.hostRigCount() !== 3) fail(`${NP.hostRigCount()} rigs drawn (want 3)`);
  const tg = SC.remoteTargets.filter((p) => p.state === "mg" && p.remote);
  if (tg.length !== 2) fail(`${tg.length} shootable (want the 2 hostiles, not the VIP)`);
  if (!VM.vipYard().bar.visible || Math.abs(VM.vipYard().fill.scale.x - 250 / VM.VP.vipHp) > 0.01) fail("the member's VIP bar doesn't follow the host");
  if (!/VIP 250/.test(card())) fail(`HUD: ${card()}`);
  if (fails === gf) ok("member: the host's VIP and enemies drawn, only the enemies shootable, the VIP's health bar and HUD follow the host");
  h.st.ao = [sid, "vip", A.PH.run, 0, ["h1", "me1"], 7, {}, { w: 1, st: "wave", t: 0, l: 2, v: -1, hp: 0, k: [], e }]; run(0.3);
  if (cur().done !== 2 || cur().msg !== "VIP DOWN") fail(`member: VIP down (${cur().done} ${cur().msg})`);
  else ok("member: the VIP going down on the host loses it");
  leaveAll(); ON.removePeer("h1"); run(5);
  if (NP.hostRigCount()) fail("rigs still drawn after");
});

net.state = "off"; net.peers.clear();
console.log(fails ? `\n${fails} FAILED` : "\nall VIP checks passed");
process.exit(fails ? 1 : 0);
