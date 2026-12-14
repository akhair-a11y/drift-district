// Stage 23.1: ZOMBIE SURVIVAL and the shared enemy system (mg-npc.js), headless.
//  - the yard: two start zones on open ground, prompts; barricades / cars / masts solid and shown only while
//    playing, off and hidden when idle; the flow field reaches the start from every spawn point;
//  - solo: loadout (pistol, smg, shotgun, bat; nothing else), police and the cheat off; the prep, then zombies
//    come from the edges, path round the containers to you and claw you (health drops, knockback); never more than
//    the cap at once; kills count (bullets via hitPed), waves end, the breather gives health and ammo back;
//    runners from wave 2, brutes from wave 3; clearing wave 5 wins with the right score; leaving the yard puts
//    you out; wasted puts you out; quitting puts every ped back and your weapons back;
//  - ENDLESS keeps going past wave 5;
//  - with a friend (you host): their hits on your zombies count for them (cophit), your zombies' hits reach them
//    as a direct message, the host state is compact; you as a member: the host's zombies drawn as rigs and
//    shootable (remoteTargets), a claw from the host hurts you, the host leaving ends it;
//  - no zombie system running with nobody playing.
// Exit code 1 on any failure.   npm run check:zombies
import { bootGame } from "./headless.mjs";

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const m = await bootGame();
const { ui } = await import("../src/game/ctx.js");
const A = await import("../src/game/activity.js");
const AP = await import("../src/game/activity-places.js");
const ZM = await import("../src/game/mg-zombies.js");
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
const Z = AP.place("zombies"), ZE = AP.place("zombies-endless");
if (!Z || !ZE) { console.log("FAIL no zombie places"); process.exit(1); }
const [YX, YZ] = AP.toWorld(Z, 8, -14);   // the yard's middle
const yardCols = () => ZM.zombieYard() ? ZM.zombieYard().cols : [];
const sent = [];
const startSolo = (pz = Z) => { putAt(pz.x, pz.z); A.actKey("race"); run(0.6); for (let i = 0; i < 600 && phase() === "count"; i++) run(1 / 60); };
const leaveAll = () => { for (let i = 0; i < 3 && cur(); i++) { A.actKey("quit"); run(0.4); } };

// ---------------------------------------------------------------- the yard, idle
guard("idle", () => {
  for (const pz of [Z, ZE]) {
    putAt(pz.x, pz.z); run(0.4);
    if (Math.hypot(pl.pos.x - pz.x, pl.pos.z - pz.z) > 0.6) fail(`start ${pz.id} isn't open ground`);
    if (!/START ZOMBIE/.test(A.actHint())) fail(`no prompt at ${pz.id}: "${A.actHint()}"`);
  }
  if (!/ENDLESS/.test(A.actHint())) fail(`the right-hand start isn't ENDLESS: "${A.actHint()}"`);
  if (Math.hypot(Z.x - ZE.x, Z.z - ZE.z) < Z.r + ZE.r + 2) fail("the two start zones overlap");
  if (mgPeds().length || NP.activeSquads()) fail("zombies running with nobody playing");
  if (fails === gf) ok(`two starts on the yard's open south strip (${Z.x.toFixed(0)}, ${Z.z.toFixed(0)}) and (${ZE.x.toFixed(0)}, ${ZE.z.toFixed(0)}), prompts shown, nothing running`);
});

// ---------------------------------------------------------------- solo: the run
guard("solo", () => {
  LW.law.stars = 2;
  startSolo();
  if (phase() !== "run") { fail(`didn't start (${phase()})`); return; }
  const own = Object.entries(PL.inv).filter(([, v]) => v.owned).map(([k]) => k).sort().join(",");
  if (own !== "bat,fists,pistol,shotgun,smg") fail(`loadout ${own}`);
  if (!A.actBlocks("Police") || !A.actBlocks("Cheats") || A.actBlocks("Weapons")) fail("police / cheat not off, or weapons off");
  const Y = ZM.zombieYard();
  if (!Y.group.visible || yardCols().some((c) => c.off)) fail("yard dressing not on while playing");
  // every spawn point can reach the players through the containers and barricades
  const Ar = D().arena;
  run(0.5);
  const F = Ar.fields.get("players");
  if (!F) fail("no flow field");
  else {
    const bad = ZM.zombieSpawns().filter(([x, z]) => { const i = Math.floor((x - Ar.x0) / Ar.cell), j = Math.floor((z - Ar.z0) / Ar.cell); return F.d[j * Ar.n + i] === 65535; });
    if (bad.length) fail(`${bad.length} spawn points can't reach the player`);
    else ok(`${ZM.zombieSpawns().length} spawn points all reach the player round the containers; loadout ${own}; police and cheat off; yard dressing on`);
  }
  run(ZM.ZB.prep);
  if (D().w !== 1 || D().st !== "wave") fail(`no wave 1 after the prep (${D().w} ${D().st})`);
  // they come for you and claw you
  let maxN = 0, hurt = false, closest = 99;
  for (let i = 0; i < 40 * 4; i++) {
    run(0.25); maxN = Math.max(maxN, mgPeds().length);
    for (const p of mgPeds()) closest = Math.min(closest, Math.hypot(p.pos.x - pl.pos.x, p.pos.z - pl.pos.z));
    if (PL.hp < 100) { hurt = true; break; }
  }
  if (!hurt) fail(`no zombie reached and hurt you in 40 s (closest ${closest.toFixed(1)} m)`);
  else ok(`wave 1: zombies walked in from the edges and clawed you (health ${PL.hp.toFixed(0)})`);
  if (A.actCur().done) fail("out early");
  // clear the waves
  const kinds = new Set(); let w2run = false, w3brute = false, breatherOk = true;
  for (let w = 1; w <= 5 && phase() === "run"; w++) {
    for (let i = 0; i < 600 && phase() === "run" && D().st === "wave"; i++) {
      for (const p of mgPeds()) { kinds.add(p.mgKind); if (p.mgKind === "runner" && D().w === 2) w2run = true; if (p.mgKind === "brute" && D().w === 3) w3brute = true; }
      maxN = Math.max(maxN, mgPeds().filter((p) => !p.mgDead).length);
      const last = D().toSpawn === 0;
      killAll(); godHp(); if (last) { PL.hp = 50; PL.inv.pistol.res = 0; }
      run(0.25);
    }
    if (phase() !== "run" || cur().done) break;
    if (D().st !== "rest") { fail(`wave ${w} didn't end (${D().st})`); break; }
    run(0.1);
    if (PL.hp < 70 || PL.inv.pistol.res <= 0) breatherOk = false;
    godHp(); run(ZM.ZB.rest);
  }
  const c = cur();
  if (!c || c.done !== 1) fail(`clearing wave 5 didn't win (done ${c && c.done}, wave ${c && D().w})`);
  else {
    const exp = 5 * ZM.ZB.waveScore + D().myK * ZM.ZB.killScore;
    if (c.score !== exp) fail(`score ${c.score}, expected ${exp}`);
    ok(`5 waves cleared: win, score ${c.score} (${D().myK} kills); kinds seen ${[...kinds].join(", ")}; at most ${maxN} at once`);
  }
  if (!w2run) fail("no runners in wave 2");
  if (!w3brute) fail("no brute in wave 3");
  if (maxN > NP.NPC.maxActive) fail(`${maxN} zombies at once (cap ${NP.NPC.maxActive})`);
  if (!breatherOk) fail("the breather didn't give health and ammo back");
  run(0.5);
  if (phase() !== "results" || !c.res.won) fail(`results: ${phase()} won=${c.res && c.res.won}`);
  if (mgPeds().length) fail(`${mgPeds().length} zombies left after the end`);
  leaveAll();
  const own2 = Object.entries(PL.inv).filter(([, v]) => v.owned).length;
  if (own2 < 6 && CB.WEAPONS.every((w) => PL.inv[w.id])) fail(`weapons not given back (${own2} owned)`);
  if (yardCols().some((c2) => !c2.off) || Y.group.visible) fail("yard dressing still on after");
  run(5);
  if (FOG.ACT_FOG.k > 0.05) fail(`fog still on after (${FOG.ACT_FOG.k.toFixed(2)})`);
  if (fails === gf) ok("after: zombies gone, weapons back, yard dressing and fog off");
});

guard("out", () => {
  startSolo(); run(1);
  putAt(YX + 60, YZ + 60); run(ZM.ZB.outT + 1);
  if (cur().done !== 2 || cur().msg !== "LEFT THE YARD") fail(`leaving the yard: done ${cur().done} ${cur().msg}`);
  else ok(`leaving the yard for ${ZM.ZB.outT} s puts you out`);
  leaveAll();
  startSolo(); run(1);
  CB.playerHurt(500, pl.pos.x + 1, pl.pos.z); run(0.5);
  if (!cur() || cur().done !== 2) fail(`wasted didn't put you out (${cur() && cur().done})`);
  else ok(`wasted: out (${cur().msg})`);
  for (let i = 0; i < 60 * 15 && cur(); i++) tick();
  leaveAll(); run(12);
  if (mgPeds().length || NP.activeSquads()) fail("zombies left after being wasted");
  PL.hp = 100;
});

guard("endless", () => {
  startSolo(ZE);
  if (phase() !== "run" || !D().endless) { fail(`endless didn't start (${phase()})`); return; }
  run(ZM.ZB.prep + 0.2); D().w = 5; D().toSpawn = 0; killAll(); godHp();
  for (let i = 0; i < 60 && D().st === "wave"; i++) { killAll(); godHp(); run(0.25); }
  run(ZM.ZB.rest + 0.5); godHp();
  if (cur().done || D().w !== 6 || D().st !== "wave") fail(`endless stopped at 5 (w ${D().w} ${D().st} done ${cur().done})`);
  else ok("ENDLESS carries on past wave 5");
  leaveAll();
});

// ---------------------------------------------------------------- with a friend: you host
const net = SC.net;
net.state = "on"; net.id = "me1"; net.host = "me1"; net.name = "Abby"; net.ws = { readyState: 1, send(s) { try { sent.push(JSON.parse(s)); } catch { sent.push(s); } } };
ON.addPeer("p2", "Sam");
const fr = net.peers.get("p2");
const frAt = (x, z) => { fr.st = { ...(fr.st || {}), m: "f", p: [x, 0, z], h: 0, sp: 0 }; fr.x = x; fr.z = z; fr.y = 0; };
guard("host", () => {
  putAt(Z.x, Z.z); frAt(Z.x + 2, Z.z);
  A.actKey("race"); run(0.3);
  fr.st.ac = [cur().sid, 0, 0, 0, 0]; run(0.2);
  A.actKey("race"); run(0.2);
  fr.st.ac = [cur().sid, 1, 0, 0, 0];
  for (let i = 0; i < 400 && phase() === "count"; i++) run(1 / 60);
  fr.st.ac = [cur().sid, 2, 0, 0, 0];
  if (phase() !== "run" || cur().members.length !== 2) { fail(`not running with the friend (${phase()})`); return; }
  // move away so the zombies go for the friend, standing in the yard
  putAt(YX - 12, YZ + 14); frAt(YX + 12, YZ + 14);
  run(ZM.ZB.prep + 0.5);
  sent.length = 0;
  let hitFr = null;
  for (let i = 0; i < 160 && !hitFr; i++) { godHp(); frAt(YX + 12, YZ + 14); run(0.25); hitFr = sent.find((o) => o.t === "d" && o.to === "p2" && o.k === "mg"); }
  if (!hitFr) fail("no zombie hit reached the friend");
  else ok(`a zombie clawed the friend: direct message ${JSON.stringify(hitFr)}`);
  const z = mgPeds().find((p) => !p.mgDead);
  if (z) {
    ON.directMsg({ k: "cophit", f: "p2", i: z.idx, d: 9999, dx: 0, dz: 1 }); run(0.2);
    if ((D().S.byKills.p2 || 0) < 1) fail("the friend's kill didn't count for them");
    const hn = A.actNet().ao[7];
    if (!hn || !hn.k.some(([id, n]) => id === "p2" && n >= 1)) fail(`host state has no kills for the friend: ${JSON.stringify(hn && hn.k)}`);
    const sz = JSON.stringify(A.actNet().ao).length;
    if (sz > 1400) fail(`host state ${sz} bytes`);
    if (fails === gf) ok(`the friend's shot on your zombie counts for them; host state ${sz} bytes with ${hn.e.length} zombies`);
  } else fail("no zombie to test the friend's hit");
  // a friend's stray bullet doesn't hurt you in co-op
  // (one frame only and a 30-point bar: a zombie's bite on a slow CI machine in the same 0.1 s made this flaky)
  const hp0 = PL.hp;
  ON.directMsg({ k: "pvp", f: "p2", d: 30, dx: 0, dz: 1 }); run(1 / 60);
  if (PL.hp <= hp0 - 29) fail("a teammate's bullet hurt you in co-op");
  // the friend out, me still in: it carries on; me out too: it ends
  fr.st.ac = [cur().sid, 2, 100, 2, "WASTED"]; run(1);
  if (phase() !== "run") fail("ended with me still in");
  leaveAll();
  if (mgPeds().length) fail("zombies left after quitting");
});

// ---------------------------------------------------------------- with a friend: they host
guard("member", () => {
  leaveAll();
  net.peers.delete("p2"); ON.addPeer("h1", "Kai");
  const h = net.peers.get("h1");
  putAt(Z.x, Z.z); run(0.2);
  const sid = "h1-zz";
  h.st = { m: "f", p: [Z.x + 2, 0, Z.z], h: 0, ao: [sid, "zombies", A.PH.lobby, 10, ["h1"], 7, {}] }; h.x = Z.x + 2; h.z = Z.z; h.y = 0;
  run(0.5);
  if (!cur() || cur().def.id !== "zombies") { fail(`didn't join the friend's game (${cur() && cur().def.id})`); return; }
  h.st.ao = [sid, "zombies", A.PH.count, 2, ["h1", "me1"], 7, {}]; run(0.3);
  if (phase() !== "count") fail(`member not counting (${phase()})`);
  run(2.2);
  const ex = YX, ez = YZ + 6;
  h.st.ao = [sid, "zombies", A.PH.run, 0, ["h1", "me1"], 7, {}, { w: 1, st: "wave", t: 0, l: 2, v: 0, k: [["me1", 3]], e: [[3, ex, ez, 0, 1.2, 0, 0], [4, ex + 2, ez, 0, 4, 1, 8 | 16]] }];
  run(0.5);
  if (phase() !== "run") { fail(`member not running (${phase()})`); return; }
  if (NP.hostRigCount() !== 2) fail(`${NP.hostRigCount()} host zombies drawn (want 2)`);
  if (mgPeds().length) fail("a member borrowed its own peds");
  const tg = SC.remoteTargets.filter((p) => p.state === "mg" && p.mgHostile && p.remote);
  if (tg.length !== 2) fail(`${tg.length} host zombies shootable`);
  sent.length = 0;
  if (tg[0]) CB.hitPed(tg[0], 40, 0, 1, true);
  if (!sent.some((o) => o.k === "cophit" && o.to === "h1")) fail("my hit on the host's zombie didn't go to the host");
  const hp0 = PL.hp;
  A.actDirect({ k: "mg", a: 1, d: 12, x: pl.pos.x + 1, z: pl.pos.z }, h); run(0.1);
  if (!(PL.hp < hp0)) fail("a claw from the host's zombie didn't hurt");
  if (cur().score !== 3 * ZM.ZB.killScore) fail(`member score ${cur().score} (3 kills, wave 1)`);
  if (fails === gf) ok(`member: the host's zombies drawn and shootable (my hit goes to the host), their claw hurts, my kills score (${cur().score})`);
  h.st.ao = [sid, "zombies", A.PH.run, 0, ["h1", "me1"], 7, {}, { w: 1, st: "rest", t: 9, l: 0, v: 0, k: [["me1", 3]], e: [] }];
  PL.hp = 40; run(0.3);
  if (PL.hp < 60) fail("member didn't get the breather");
  h.st.ao = [sid, "zombies", A.PH.run, 0, ["h1", "me1"], 7, {}, { w: 5, st: "wave", t: 0, l: 0, v: 1, k: [["me1", 9]], e: [] }]; run(0.3);
  if (cur().done !== 1) fail("member didn't win with the host");
  leaveAll();
  // the host vanishing mid-run
  h.st.ao = [sid + "2", "zombies", A.PH.lobby, 10, ["h1"], 7, {}]; putAt(Z.x, Z.z); run(0.5);
  h.st.ao = [sid + "2", "zombies", A.PH.run, 0, ["h1", "me1"], 7, {}, { w: 1, st: "wave", t: 0, l: 1, v: 0, k: [], e: [[3, ex, ez, 0, 1, 0, 0]] }]; run(5);
  ON.removePeer("h1"); run(ZM.ZB.hostStale + 1);
  if (cur() && !(cur().done === 2 || phase() === "results")) fail(`host left: ${phase()} done ${cur().done}`);
  leaveAll(); run(5);
  if (NP.hostRigCount()) fail("host zombies still drawn after");
  if (fails === gf) ok("member: breather, a win with the host, the host leaving ends it and the drawn zombies go");
});

net.state = "off"; net.peers.clear();
console.log(fails ? `\n${fails} FAILED` : "\nall zombie checks passed");
process.exit(fails ? 1 : 0);
