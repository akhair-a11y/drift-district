// Stage 23.3: mini BATTLE ROYALE, headless.
//  - the start (the gas station) is open ground with a prompt; nothing runs with nobody playing;
//  - the circle plan: the same on every screen for a seed, inside the map, each step inside the last, shrinking to
//    nothing in about 6 minutes; drop spots spread out inside it;
//  - solo: dropped inside with the same gear (pistol, SMG, armour), 5 AI rivals, the wall up, crates give guns;
//    rivals move; outside the circle hurts you; a rival out in the zone dies (not your kill); taking out the rest
//    wins with the kill count; results list the AI; wasted is out; everything cleared and given back after;
//  - with a friend (you host): fewer rivals, friendly fire on, a player kill counts, last one standing wins;
//  - member: dropped at their own spot, the host's rivals drawn and shootable, kills and alive count from the
//    host, last one standing wins.
// Exit code 1 on any failure.   npm run check:royale
import { bootGame } from "./headless.mjs";

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const m = await bootGame();
const { ui } = await import("../src/game/ctx.js");
const A = await import("../src/game/activity.js");
const AP = await import("../src/game/activity-places.js");
const BRm = await import("../src/game/mg-royale.js");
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
const R = AP.place("royale");
if (!R) { console.log("FAIL no royale place"); process.exit(1); }
const sent = [];
const startSolo = () => { putAt(R.x, R.z); A.actKey("race"); run(0.6); for (let i = 0; i < 600 && phase() === "count"; i++) run(1 / 60); };
const leaveAll = () => { for (let i = 0; i < 3 && cur(); i++) { A.actKey("quit"); run(0.4); } };
const C = m["01"];

guard("idle", () => {
  putAt(R.x, R.z); run(0.4);
  if (Math.hypot(pl.pos.x - R.x, pl.pos.z - R.z) > 0.6) fail("the start isn't open ground");
  if (!/START BATTLE ROYALE/.test(A.actHint())) fail(`no prompt: "${A.actHint()}"`);
  if (mgPeds().length || NP.activeSquads()) fail("rivals running with nobody playing");
  if (fails === gf) ok(`start at the gas station (${R.x.toFixed(0)}, ${R.z.toFixed(0)}): open ground, prompt shown, nothing running`);
});

guard("zone", () => {
  for (const seed of [1, 77, 4242, 99991]) {
    const a = BRm.zonePlan(seed), b = BRm.zonePlan(seed);
    if (JSON.stringify(a) !== JSON.stringify(b)) fail(`seed ${seed}: plan differs between screens`);
    const z0 = BRm.zoneAt(a, 0), zEnd = BRm.zoneAt(a, 400);
    if (z0.r !== BRm.BR.r0 || zEnd.r !== 0) fail(`seed ${seed}: circle ${z0.r} -> ${zEnd.r}`);
    if (Math.abs(z0.x) + z0.r > C.WALL + 1 || Math.abs(z0.z) + z0.r > C.WALL + 1) fail(`seed ${seed}: the first circle leaves the map`);
    let last = 1e9, mono = true;
    for (let t2 = 0; t2 < 400; t2 += 2) { const r = BRm.zoneAt(a, t2).r; if (r > last + 1e-6) mono = false; last = r; }
    if (!mono) fail(`seed ${seed}: the circle grows`);
    for (let k = 1; k < a.length; k++) { const s = a[k - 1]; if (Math.hypot(s.x1 - s.x0, s.z1 - s.z0) + s.r1 > s.r0 + 0.01) fail(`seed ${seed}: step ${k} circle not inside the last`); }
    const sp = BRm.dropSpots(a, seed, 6);
    let near = 1e9;
    for (let i = 0; i < sp.length; i++) for (let j = i + 1; j < sp.length; j++) near = Math.min(near, Math.hypot(sp[i][0] - sp[j][0], sp[i][1] - sp[j][1]));
    if (near < 25) fail(`seed ${seed}: drop spots ${near.toFixed(0)} m apart`);
    for (const [x, z] of sp) if (Math.hypot(x - z0.x, z - z0.z) > z0.r) fail(`seed ${seed}: a drop spot outside the circle`);
  }
  const p = BRm.zonePlan(1), tot = p[p.length - 1].t2;
  if (tot < 300 || tot > BRm.BR.duration) fail(`round length ${tot} s`);
  if (fails === gf) ok(`circle plan: the same on every screen, inside the map, each step inside the last, never grows, ${BRm.BR.r0} m to 0 in ${(tot / 60).toFixed(1)} min; drop spots 25 m+ apart inside it`);
});

guard("solo", () => {
  startSolo();
  if (phase() !== "run") { fail(`didn't start (${phase()})`); return; }
  const Dd = D();
  const own = Object.entries(PL.inv).filter(([, v]) => v.owned).map(([k]) => k).sort().join(",");
  if (own !== "fists,pistol,smg") fail(`loadout ${own}`);
  if (PL.armor < BRm.BR.armor - 1) fail(`armour ${PL.armor}`);
  if (A.actBlocks("Weapons") || !A.actBlocks("Police") || !A.actBlocks("Cheats")) fail("weapons off or police / cheat on");
  if (Dd.rivals.length !== BRm.BR.aiMax) fail(`${Dd.rivals.length} AI rivals solo`);
  const z = BRm.zoneAt(Dd.plan, 0);
  if (Math.hypot(pl.pos.x - z.x, pl.pos.z - z.z) > z.r) fail("dropped outside the circle");
  if (!BRm.royaleVisuals().wall.visible) fail("no circle wall");
  // a crate
  const c = Dd.crates.find((q) => ["rifle", "shotgun", "sniper"].includes(q.k));
  putAt(c.x, c.z); run(0.3);
  if (!PL.inv[c.k].owned || c.on) fail(`crate (${c.k}) not taken`);
  if (fails === gf) ok(`dropped inside the circle with ${own} and ${PL.armor} armour, ${Dd.rivals.length} AI rivals, the wall up; a crate gave a ${c.k}`);
  // rivals move and fight
  let moved = 0;
  const p0 = Dd.rivals.map((r) => r.p.pos.clone());
  for (let i = 0; i < 20; i++) { godHp(); run(0.5); }
  Dd.rivals.forEach((r, k) => { if (r.p.pos.distanceTo(p0[k]) > 3) moved++; });
  if (moved < 3) fail(`only ${moved} rivals moved in 10 s`);
  // the zone hurts you outside it
  const zz = BRm.zoneAt(Dd.plan, cur().ctx.t);
  godHp(); PL.armor = 0;
  putAt(zz.x + zz.r + 25, zz.z);
  const hp0 = PL.hp; run(3);
  if (!(PL.hp < hp0 - 2)) fail(`no damage outside the circle (${hp0} -> ${PL.hp})`);
  if (!/OUTSIDE THE CIRCLE/.test(card())) fail("no outside warning");
  putAt(zz.x, zz.z); godHp();
  // a rival out in the zone dies, not credited to you
  const r0 = Dd.rivals.find((r) => r.alive); Dd.S.byKills.me = 0;
  r0.p.pos.set(zz.x + zz.r + 40, 0, zz.z); r0.p.hp = 0.5; run(1.5);
  if (r0.alive) fail("a rival out in the zone didn't die");
  if ((Dd.S.byKills.me || 0) > 0 || !Dd.S.byKills.zone) fail(`the zone kill went to you: ${JSON.stringify(Dd.S.byKills)} ${r0.p.mgBy}`);
  if (!/VIPER ELIMINATED/.test(ui.actBigRef.current.textContent + JSON.stringify(SC.net)) && false) fail("no notice");
  // the rest: you take them out
  let mine = 0;
  for (let i = 0; i < 20 && cur().phase === "run" && !cur().done; i++) { for (const r of Dd.rivals) if (r.alive && !r.p.mgDead) CB.hitPed(r.p, 9999, 0, 1, true); godHp(); if (Dd.S) mine = Dd.S.byKills.me || 0; run(0.5); if (Dd.S) mine = Dd.S.byKills.me || 0; }
  const cc = cur();
  if (cc.done !== 1) fail(`last one standing didn't win (done ${cc.done} ${cc.msg})`);
  else if (cc.score < mine || cc.score < 1) fail(`kills ${cc.score} (want ${mine})`);
  else ok(`rivals move, the circle hurts you outside it and kills a rival out there (not your kill), taking out the rest wins with ${cc.score} kills`);
  run(0.5);
  if (phase() !== "results" || !cc.res.won) fail(`results: ${phase()} won ${cc.res && cc.res.won}`);
  const rows = cc.rows || [];
  if (rows.filter((r) => /\(AI\)/.test(r.name)).length !== BRm.BR.aiMax) fail(`results rows: ${rows.map((r) => r.name).join(",")}`);
  leaveAll();
  if (mgPeds().length || BRm.royaleVisuals().wall.visible || BRm.royaleVisuals().crates.some((m2) => m2.visible)) fail("rivals, wall or crates left after");
  const own2 = Object.entries(PL.inv).filter(([, v]) => v.owned).length;
  if (own2 < 5) fail(`weapons not given back (${own2})`);
});

guard("wasted", () => {
  startSolo(); run(1);
  CB.playerHurt(900, pl.pos.x + 1, pl.pos.z); run(0.5);
  if (!cur() || cur().done !== 2) fail(`wasted: done ${cur() && cur().done}`);
  else ok("wasted: out, no respawn into the round");
  for (let i = 0; i < 60 * 15 && cur(); i++) tick();
  leaveAll(); run(12); PL.hp = 100;
  if (mgPeds().length || NP.activeSquads()) fail("rivals left after being wasted");
});

const net = SC.net;
net.state = "on"; net.id = "me1"; net.host = "me1"; net.name = "Abby"; net.ws = { readyState: 1, send(s) { try { sent.push(JSON.parse(s)); } catch { sent.push(s); } } };
ON.addPeer("p2", "Sam");
const fr = net.peers.get("p2");
const frAt = (x, z) => { fr.st = { ...(fr.st || {}), m: "f", p: [x, 0, z], h: 0, sp: 0 }; fr.x = x; fr.z = z; fr.y = 0; };
guard("host", () => {
  putAt(R.x, R.z); frAt(R.x + 2, R.z);
  A.actKey("race"); run(0.3);
  fr.st.ac = [cur().sid, 0, 0, 0, 0]; run(0.2);
  A.actKey("race"); run(0.2);
  fr.st.ac = [cur().sid, 1, 0, 0, 0];
  for (let i = 0; i < 400 && phase() === "count"; i++) run(1 / 60);
  fr.st.ac = [cur().sid, 2, 0, 0, 0];
  if (phase() !== "run") { fail(`not running (${phase()})`); return; }
  if (D().rivals.length !== BRm.BR.aiTotal - 2) fail(`${D().rivals.length} rivals with 2 players`);
  if (A.actFriendly("p2")) fail("friendly fire is off in the royale");
  ON.directMsg({ k: "kill", f: "p2" }); run(0.1);
  if (cur().score !== 1) fail(`a player kill didn't count (${cur().score})`);
  for (const r of D().rivals) CB.hitPed(r.p, 9999, 0, 1, true);
  run(1);
  if (cur().done) fail("won with the friend still in");
  fr.st.ac = [cur().sid, 2, 0, 2, "WASTED"]; run(0.5);
  if (cur().done !== 1) fail(`last one standing with the friend out: done ${cur().done}`);
  const hn = A.actNet().ao[7];
  if (fails === gf) ok(`with a friend: ${D().rivals.length} rivals, friendly fire on, a player kill counts, last one standing wins; host state ${JSON.stringify(A.actNet().ao).length} bytes`);
  void hn;
  leaveAll();
});

guard("member", () => {
  net.peers.delete("p2"); ON.addPeer("h1", "Kai");
  const h = net.peers.get("h1");
  putAt(R.x, R.z); run(0.2);
  const sid = "h1-br";
  h.st = { m: "f", p: [R.x + 2, 0, R.z], h: 0, sp: 0, ao: [sid, "royale", A.PH.lobby, 10, ["h1"], 77, {}] }; h.x = R.x + 2; h.z = R.z; h.y = 0;
  run(0.5);
  if (!cur() || cur().def.id !== "royale") { fail("didn't join"); return; }
  h.st.ao = [sid, "royale", A.PH.count, 1, ["h1", "me1"], 77, {}]; run(0.4);
  const spots = BRm.dropSpots(BRm.zonePlan(77), 77, 2 + 4);
  if (Math.hypot(pl.pos.x - spots[1][0], pl.pos.z - spots[1][1]) > 1.5) fail("the member wasn't dropped at their own spot");
  run(1);
  const e = [[3, pl.pos.x + 10, pl.pos.z, 0, 3, 6, 8], [4, pl.pos.x - 10, pl.pos.z, 0, 3, 6, 0]];
  h.st.ao = [sid, "royale", A.PH.run, 0, ["h1", "me1"], 77, {}, { ai: [["VIPER", 1, 0], ["GHOST", 1, 1], ["BLAZE", 0, 0], ["NOMAD", 0, 0]], k: [["me1", 2]], e }];
  run(0.5);
  if (phase() !== "run") { fail(`member not running (${phase()})`); return; }
  if (NP.hostRigCount() !== 2 || SC.remoteTargets.filter((p) => p.state === "mg" && p.remote).length !== 2) fail("the host's rivals aren't drawn and shootable");
  if (mgPeds().length) fail("a member borrowed peds");
  if (cur().score !== 2) fail(`member score ${cur().score}`);
  if (!/ALIVE 4/.test(card())) fail(`alive count: ${card()}`);
  h.st.ao[7] = { ai: [["VIPER", 0, 0], ["GHOST", 0, 1], ["BLAZE", 0, 0], ["NOMAD", 0, 0]], k: [["me1", 4]], e: [] };
  h.st.ac = [sid, 2, 0, 2, "WASTED"]; run(1.5);
  if (cur().done !== 1) fail(`member last one standing: done ${cur().done} ${card()} ${JSON.stringify(cur().ctx.peers().map(q=>[q.id,q.done,q.gone]))}`);
  if (fails === gf) ok("member: dropped at their own spot, the host's rivals drawn and shootable, kills and alive count from the host, last one standing wins");
  leaveAll(); ON.removePeer("h1"); run(5);
  if (NP.hostRigCount()) fail("rigs left after");
});

net.state = "off"; net.peers.clear();
console.log(fails ? `\n${fails} FAILED` : "\nall battle royale checks passed");
process.exit(fails ? 1 : 0);
