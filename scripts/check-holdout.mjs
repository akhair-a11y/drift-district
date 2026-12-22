// R71: LAST STAND (survival against armed waves, mg-holdout.js), headless.
//  - the place: two start zones on open, dry, level ground; nothing solid within 26 m of the compound's middle while
//    idle, not on the water, well clear of the other minigames (the Cinder Yard ground stays clear); prompts shown;
//    walls / crates / lights / mast solid and shown only while playing, off and hidden when idle;
//  - solo: loadout (pistol, smg, shotgun, rifle; nothing else), police and the cheat off; the prep, then armed
//    enemies come from the edges and shoot you (health drops); never more than the cap at once; kills count; waves
//    end, the breather gives health and ammo back; a higher share of guns later, armoured ones from wave 4;
//    clearing wave 8 wins with the right score; leaving the area puts you out; wasted puts you out;
//  - the hold: with you out of the ring and enemies in it the capture bar fills and the position is lost; you in
//    the ring drain it;
//  - ENDLESS keeps going past wave 8;
//  - with a friend (you host): the host state is compact, their kill counts for them, enemies' hits reach them;
//    you as a member: the host's enemies drawn and shootable, the breather, the host's loss reaches you, the host
//    leaving ends it;
//  - quitting puts peds and weapons back; nothing runs with nobody playing.
// Exit code 1 on any failure.   npm run check:holdout
import { bootGame } from "./headless.mjs";

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const m = await bootGame();
if (!(await import("../src/game/map-mode.js")).NEWMAP) { console.log("Last Stand is on the redeveloped map only (DD_NEWMAP=0): nothing to check"); process.exit(0); }
const { ui } = await import("../src/game/ctx.js");
const A = await import("../src/game/activity.js");
const AP = await import("../src/game/activity-places.js");
const HM = await import("../src/game/mg-holdout.js");
const NP = await import("../src/game/mg-npc.js");
const SC = await import("../src/game/00-scene.js");
const ON = await import("../src/game/23-online.js");
const PD = await import("../src/game/08-peds.js");
const CL = await import("../src/game/01-city-layout.js");
const RS = await import("../src/game/road-surface.js");
const GPS = await import("../src/game/gps.js");
const P = m["05"], LW = m["11"], CB = m["18"];
const S = m["35"];
const pl = P.player, PL = CB.pl, HD = HM.HD;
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
const live = () => mgPeds().filter((p) => !p.mgDead && p.mgHostile);
const killAll = () => { for (const p of live()) CB.hitPed(p, 9999, 0, 1, true); };
const godHp = () => { PL.hp = 100; PL.armor = 0; };
CB.set_camDist(3);

run(1);
A.actGpsPlaces();
const Z = AP.place("holdout"), ZE = AP.place("holdout-endless");
if (!Z || !ZE) { console.log("FAIL no Last Stand places"); process.exit(1); }
const [CX, CZ] = HM.holdoutCenter();
const yardCols = () => (HM.holdoutYard() ? HM.holdoutYard().cols : []);
const sent = [];
const startSolo = (pz = Z) => { putAt(pz.x, pz.z); A.actKey("race"); run(0.6); for (let i = 0; i < 600 && phase() === "count"; i++) run(1 / 60); };
const leaveAll = () => { for (let i = 0; i < 3 && cur(); i++) { A.actKey("quit"); run(0.4); } };

// ---------------------------------------------------------------- the place, idle
guard("idle", () => {
  // open, dry, level ground: nothing solid within 26 m, no water, heights within 1.6 m
  const R = 26, solid = CL.nearColliders(CX, CZ, R + 2).filter((c) => !c.off && (c.h ?? 60) > 0.2 && Math.hypot(Math.max(c.x0 - CX, 0, CX - c.x1), Math.max(c.z0 - CZ, 0, CZ - c.z1)) < R);
  if (solid.length) fail(`${solid.length} solid things within ${R} m of the compound's middle while idle`);
  let wet = 0, lo = 1e9, hi = -1e9;
  for (let dx = -R; dx <= R; dx += 2) for (let dz = -R; dz <= R; dz += 2) {
    if (dx * dx + dz * dz > R * R) continue;
    if (RS.wetStep(CX + dx, CZ + dz)) wet++;
    const y = RS.roadY(CX + dx, CZ + dz); lo = Math.min(lo, y); hi = Math.max(hi, y);
  }
  if (wet) fail(`${wet} wet spots in the ring`);
  if (hi - lo > 1.6) fail(`ground not level enough (${(hi - lo).toFixed(2)} m)`);
  // clear of the other minigames, and of the Cinder Yard deathmatch ground (x -297..-219, z -292..-230)
  const others = AP.allPlaces().filter((p) => p && !p.id.startsWith("holdout") && Math.hypot(p.x - CX, p.z - CZ) < 60);
  if (others.length) fail(`too close to ${others.map((p) => p.id).join(", ")}`);
  const dCinder = Math.hypot(Math.max(-297 - CX, 0, CX + 219), Math.max(-292 - CZ, 0, CZ + 230));
  if (dCinder < HD.outR + 10) fail(`too close to the Cinder Yard (${dCinder.toFixed(0)} m)`);
  for (const pz of [Z, ZE]) {
    putAt(pz.x, pz.z); run(0.4);
    if (Math.hypot(pl.pos.x - pz.x, pl.pos.z - pz.z) > 0.6) fail(`start ${pz.id} isn't open ground`);
    if (!/START LAST STAND/.test(A.actHint())) fail(`no prompt at ${pz.id}: "${A.actHint()}"`);
  }
  if (!/ENDLESS/.test(A.actHint())) fail(`the right-hand start isn't ENDLESS: "${A.actHint()}"`);
  if (Math.hypot(Z.x - ZE.x, Z.z - ZE.z) < Z.r + ZE.r + 2) fail("the two start zones overlap");
  if (mgPeds().length || NP.activeSquads()) fail("enemies running with nobody playing");
  if (HM.holdoutYard() && (HM.holdoutYard().group.visible || yardCols().some((c) => !c.off))) fail("compound on while idle");
  // on the map with a use (R82)
  const mp = GPS.mapPlaces().filter((p) => p.id === "act:holdout" || p.id === "act:holdout-endless");
  if (mp.length !== 2) fail(`map pins for Last Stand: ${mp.map((p) => p.id).join(",") || "none"}`);
  if (fails === gf) ok(`FORT HALCYON at (${CX}, ${CZ}): open, dry, level (${(hi - lo).toFixed(2)} m), nothing solid in ${R} m, ${dCinder.toFixed(0)} m from the Cinder Yard; two starts with prompts, on the map; nothing running`);
});

// ---------------------------------------------------------------- solo: the run
guard("solo", () => {
  LW.law.stars = 2;
  startSolo();
  if (phase() !== "run") { fail(`didn't start (${phase()})`); return; }
  const own = Object.entries(PL.inv).filter(([, v]) => v.owned).map(([k]) => k).sort().join(",");
  if (own !== "fists,pistol,rifle,shotgun,smg") fail(`loadout ${own}`);
  if (!A.actBlocks("Police") || !A.actBlocks("Cheats") || A.actBlocks("Weapons")) fail("police / cheat not off, or weapons off");
  const Y = HM.holdoutYard();
  if (!Y.group.visible || yardCols().some((c) => c.off)) fail("compound not on while playing");
  const Ar = D().arena;
  run(0.5);
  const F = Ar.fields.get("players");
  if (!F) fail("no flow field");
  else {
    const bad = HM.holdoutSpawns().filter(([x, z]) => { const i = Math.floor((x - Ar.x0) / Ar.cell), j = Math.floor((z - Ar.z0) / Ar.cell); return F.d[j * Ar.n + i] === 65535; });
    if (bad.length) fail(`${bad.length} spawn points can't reach the player`);
    else ok(`${HM.holdoutSpawns().length} spawn points all reach the player through the gaps; loadout ${own}; police and cheat off; compound on`);
  }
  // stand at the mast (so the hold stays secure) and wait for them
  putAt(CX + 1.2, CZ + 1.2);
  run(HD.prep);
  if (D().w !== 1 || D().st !== "wave") fail(`no wave 1 after the prep (${D().w} ${D().st})`);
  let maxN = 0, hurt = false, closest = 99, spawnD = 99, shots = 0;
  const seen = new Set();
  for (let i = 0; i < 40 * 4; i++) {
    for (const p of live()) if (!p.mgK.gun) CB.hitPed(p, 9999, 0, 1, true);   // only the armed ones get to you
    PL.hp = Math.max(PL.hp, 100 - 0.001);
    run(0.25);
    for (const p of live()) {
      if (!seen.has(p)) { seen.add(p); spawnD = Math.min(spawnD, Math.hypot(p.pos.x - CX, p.pos.z - CZ)); }
      closest = Math.min(closest, Math.hypot(p.pos.x - pl.pos.x, p.pos.z - pl.pos.z));
      shots += p.mgFired ? 1 : 0;
    }
    maxN = Math.max(maxN, mgPeds().length);
    if (PL.hp < 99.99) { hurt = true; break; }
  }
  if (!shots) fail("no enemy fired");
  if (!hurt) fail(`no armed enemy shot you in 40 s (closest ${closest.toFixed(1)} m)`);
  else ok(`wave 1: armed enemies came from the edges (first seen ${spawnD.toFixed(1)} m out) and shot you (health ${PL.hp.toFixed(0)})`);
  if (spawnD < 18) fail(`an enemy spawned ${spawnD.toFixed(1)} m from the middle (inside the compound)`);
  if (![...seen].some((p) => p.mgKind === "gunman")) fail("no gunman in wave 1");
  if (cur().done) fail("out early");
  // clear the waves (standing at the mast)
  let breatherOk = true, armorBad = false;
  for (let w = 1; w <= 8 && phase() === "run"; w++) {
    for (let i = 0; i < 900 && phase() === "run" && D().st === "wave"; i++) {
      for (const p of live()) if (p.mgArmor && !(p.mgHp0 > p.mgK.hp * 1.5)) armorBad = true;
      maxN = Math.max(maxN, mgPeds().filter((p) => !p.mgDead).length);
      const last = D().toSpawn === 0;
      killAll(); godHp(); if (last) { PL.hp = 50; PL.inv.pistol.res = 0; }
      if (pl.pos.distanceTo({ x: CX + 1.2, y: pl.pos.y, z: CZ + 1.2 }) > 1.5) putAt(CX + 1.2, CZ + 1.2);
      run(0.25);
    }
    if (phase() !== "run" || cur().done) break;
    if (D().st !== "rest") { fail(`wave ${w} didn't end (${D().st})`); break; }
    run(0.1);
    if (PL.hp < 75 || PL.inv.pistol.res <= 0) breatherOk = false;
    godHp(); run(HD.rest);
  }
  const c = cur();
  if (!c || c.done !== 1) fail(`clearing wave 8 didn't win (done ${c && c.done} ${c && c.msg}, wave ${c && D().w})`);
  else {
    const exp = 8 * HD.waveScore + D().myK * HD.killScore;
    if (c.score !== exp) fail(`score ${c.score}, expected ${exp}`);
    ok(`8 waves held: win, score ${c.score} (${D().myK} kills); at most ${maxN} at once`);
  }
  const mix = D().mix, sum = (ws) => ws.reduce((a, w) => { const q = mix[w] || { n: 0, gun: 0, rival: 0 }; a.n += q.n; a.gun += q.gun; a.rival += q.rival; return a; }, { n: 0, gun: 0, rival: 0 });
  const early = sum([1, 2]), late = sum([6, 7, 8]), sizes = [1, 2, 3, 4, 5, 6, 7, 8].map((w) => (mix[w] ? mix[w].n : 0));
  if (sizes.some((n, k) => k && n <= sizes[k - 1])) fail(`waves don't grow: ${sizes.join(", ")}`);
  if (!(late.gun / late.n > early.gun / early.n)) fail(`no higher share of guns later (${early.gun}/${early.n} early, ${late.gun}/${late.n} late)`);
  else ok(`waves of ${sizes.join(", ")}; armed: ${early.gun}/${early.n} in waves 1-2, ${late.gun}/${late.n} in waves 6-8 (${late.rival} rivals); ${D().armored} armoured`);
  if (sum([1, 2]).rival) fail("rivals before wave 3");
  if (!late.rival) fail("no rivals in the late waves");
  if (!D().armored || armorBad) fail(`armoured enemies: ${D().armored}${armorBad ? " (one without extra health)" : ""}`);
  if (maxN > NP.NPC.maxActive) fail(`${maxN} enemies at once (cap ${NP.NPC.maxActive})`);
  if (!breatherOk) fail("the breather didn't give health and ammo back");
  run(0.5);
  if (phase() !== "results" || !c.res.won) fail(`results: ${phase()} won=${c.res && c.res.won}`);
  if (mgPeds().length) fail(`${mgPeds().length} enemies left after the end`);
  leaveAll();
  const own2 = Object.entries(PL.inv).filter(([, v]) => v.owned).length;
  if (own2 < 6 && CB.WEAPONS.every((w) => PL.inv[w.id])) fail(`weapons not given back (${own2} owned)`);
  if (yardCols().some((c2) => !c2.off) || Y.group.visible) fail("compound still on after");
  if (fails === gf) ok("after: enemies gone, weapons back, compound off");
});

// ---------------------------------------------------------------- the hold
const hold = { drained: false, c0: 0, c1: 0 };
guard("hold", () => {
  startSolo(); run(0.5);
  // out of the ring from the start (still in the area, out by the south-east corner): the brawlers and rivals push the
  // point by themselves and the bar starts to fill
  putAt(CX + 18, CZ - 14); run(HD.prep + 0.5);
  if (D().w !== 1) fail(`no wave (${D().w})`);
  const S = D().S;
  let tFull = 0, maxCap = 0, hudBar = false, tPush = -1;
  for (let i = 0; i < 45 * 4 && tPush < 0 && cur() && !cur().done; i++) { godHp(); run(0.25); tFull += 0.25; if (D().cap > 0.05) tPush = tFull; }
  if (tPush < 0) fail(`no enemy pushed into the ring by itself in 45 s (bar ${D().cap.toFixed(2)})`);
  else ok(`with nobody in the ring, enemies pushed the point by themselves: the bar started filling after ${tPush.toFixed(1)} s`);
  // you in the ring with an enemy there: no fill (it drains)
  putAt(CX + 2, CZ);
  for (let i = 0; i < 40 && !live().length; i++) run(0.25);
  const e = live()[0];
  if (!e) { fail("no enemy for the hold test"); return; }
  e.pos.set(CX - 2, 0, CZ); const cIn = D().cap; run(1);
  if (D().cap > cIn + 0.001) fail(`the bar filled with you in the ring (${cIn.toFixed(2)} -> ${D().cap.toFixed(2)})`);
  // out again: it fills, and in about capT seconds the position is lost (stepping back in once drains it)
  putAt(CX + 18, CZ - 14); godHp();
  for (let i = 0; i < 25 * 4 && cur() && !cur().done; i++) {
    for (const p of live()) if (Math.hypot(p.pos.x - CX, p.pos.z - CZ) > HD.holdR - 1) p.pos.set(CX + (Math.random() - 0.5) * 2, 0, CZ - 2);   // keep someone in the ring
    godHp(); run(0.25); tFull += 0.25;
    if (D().cap > maxCap) maxCap = D().cap;
    if (/HOLD \d+%/.test(card())) hudBar = true;
    if (D().cap > 0.4 && !hold.drained) {   // step back in: it drains
      putAt(CX + 2, CZ + 1); const c0 = D().cap; run(2); hold.drained = D().cap < c0 - 0.03; hold.c0 = c0; hold.c1 = D().cap; putAt(CX + 18, CZ - 14);
    }
  }
  if (!hold.drained) fail(`standing in the ring didn't drain the bar (${hold.c0} -> ${hold.c1})`);
  if (!hudBar) fail(`no hold bar on the HUD: "${card()}"`);
  if (!cur() || cur().done !== 2 || cur().msg !== "POSITION LOST") fail(`the bar didn't lose it (done ${cur() && cur().done} ${cur() && cur().msg}, bar ${maxCap.toFixed(2)})`);
  else ok(`hold: no fill with you in the ring; out of it the bar filled and lost the position (${tFull.toFixed(1)} s in all) (with ${hold.c0.toFixed(2)} -> ${hold.c1.toFixed(2)} drained by stepping back in); HUD shows the bar`);
  for (let i = 0; i < 60 * 15 && cur(); i++) tick();
  leaveAll();
  if (mgPeds().length || S.alive) fail("enemies left after the position was lost");
});

guard("out", () => {
  startSolo(); run(1);
  putAt(CX + 60, CZ + 60); run(HD.outT + 1);
  if (cur().done !== 2 || cur().msg !== "LEFT THE POSITION") fail(`leaving the area: done ${cur().done} ${cur().msg}`);
  else ok(`leaving the area for ${HD.outT} s puts you out`);
  leaveAll();
  startSolo(); run(1);
  CB.playerHurt(500, pl.pos.x + 1, pl.pos.z); run(0.5);
  if (!cur() || cur().done !== 2) fail(`wasted didn't put you out (${cur() && cur().done})`);
  else ok(`wasted: out (${cur().msg})`);
  for (let i = 0; i < 60 * 15 && cur(); i++) tick();
  leaveAll(); run(12);
  if (mgPeds().length || NP.activeSquads()) fail("enemies left after being wasted");
  PL.hp = 100;
});

guard("endless", () => {
  startSolo(ZE);
  if (phase() !== "run" || !D().endless) { fail(`endless didn't start (${phase()})`); return; }
  putAt(CX + 1.2, CZ + 1.2);
  run(HD.prep + 0.2); D().w = 8; D().toSpawn = 0; killAll(); godHp();
  for (let i = 0; i < 60 && D().st === "wave"; i++) { killAll(); godHp(); run(0.25); }
  run(HD.rest + 0.5); godHp();
  if (cur().done || D().w !== 9 || D().st !== "wave") fail(`endless stopped at 8 (w ${D().w} ${D().st} done ${cur().done})`);
  else ok("ENDLESS carries on past wave 8");
  // a big wave: never more than the cap at once
  D().toSpawn = 40; let most = 0;
  for (let i = 0; i < 30 * 4; i++) { godHp(); run(0.25); most = Math.max(most, mgPeds().length); }
  const capN = Math.min(NP.NPC.maxActive, HD.maxAlive);
  if (most > capN || most < capN - 1) fail(`a big wave had ${most} at once (cap ${capN})`);
  else ok(`a big wave: ${most} at once, never more than the cap (${capN})`);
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
  // me inside, the friend out past the east wall near the spawns, then out to meet a gunman: enemies go for them too.
  // (Each enemy goes for the nearest player. Gunmen hang back 10 to 30 m and shoot, so one that spawned on my side
  // locked on to me from 16 to 24 m out, past the 14 m where I drop them; it was the wave's last, so nothing new
  // spawned and the friend 30 m away was never anyone's nearest: no hit in 60 s for some rolls, e.g. HEADLESS_SEED=3.)
  // The friend walks up to the gunman (8 m out from it, on the side away from the middle, so no wall between them):
  // it picks them as the nearer target by itself and shoots them.
  putAt(CX - 3, CZ - 3); frAt(CX + 17, CZ + 3);
  run(HD.prep + 0.5);
  sent.length = 0;
  let hitFr = null, gm = null;
  const meet = () => {
    if (!gm || gm.mgDead || !live().includes(gm)) gm = live().find((p) => p.mgK.gun) || null;
    if (!gm) { frAt(CX + 17, CZ + 3); return; }
    const ox = gm.pos.x - CX, oz = gm.pos.z - CZ, L = Math.hypot(ox, oz) || 1;
    frAt(gm.pos.x + (ox / L) * 8, gm.pos.z + (oz / L) * 8);
  };
  for (let i = 0; i < 240 && !hitFr; i++) {
    for (const p of live()) if (p.mgTg && p.mgTg.me && Math.hypot(p.pos.x - pl.pos.x, p.pos.z - pl.pos.z) < 14) CB.hitPed(p, 9999, 0, 1, true);   // I drop the ones that come for me
    godHp(); meet(); putAt(CX - 3, CZ - 3); run(0.25); hitFr = sent.find((o) => o.t === "d" && o.to === "p2" && o.k === "mg"); }
  if (!hitFr) fail("no enemy hit reached the friend");
  else ok(`an enemy hit the friend: direct message ${JSON.stringify(hitFr)}`);
  const z = live()[0];
  if (z) {
    ON.directMsg({ k: "cophit", f: "p2", i: z.idx, d: 9999, dx: 0, dz: 1 }); run(0.2);
    if ((D().S.byKills.p2 || 0) < 1) fail("the friend's kill didn't count for them");
    const hn = A.actNet().ao[7];
    if (!hn || !hn.k.some(([id, n]) => id === "p2" && n >= 1)) fail(`host state has no kills for the friend: ${JSON.stringify(hn && hn.k)}`);
    if (!hn || typeof hn.c !== "number" || hn.x !== 0) fail(`host state has no hold bar: ${JSON.stringify(hn && { c: hn.c, x: hn.x })}`);
    const sz = JSON.stringify(A.actNet().ao).length;
    if (sz > 1500) fail(`host state ${sz} bytes`);
    if (fails === gf) ok(`the friend's shot on your enemy counts for them; host state ${sz} bytes with ${hn.e.length} enemies and the hold bar`);
  } else fail("no enemy to test the friend's hit");
  // a friend's stray bullet doesn't hurt you in co-op
  const hp0 = PL.hp;
  ON.directMsg({ k: "pvp", f: "p2", d: 30, dx: 0, dz: 1 }); run(1 / 60);
  if (PL.hp <= hp0 - 29) fail("a teammate's bullet hurt you in co-op");
  // the friend out, me still in: it carries on
  fr.st.ac = [cur().sid, 2, 100, 2, "WASTED"]; run(1);
  if (phase() !== "run") fail("ended with me still in");
  leaveAll();
  if (mgPeds().length) fail("enemies left after quitting");
});

// ---------------------------------------------------------------- with a friend: they host
guard("member", () => {
  leaveAll();
  net.peers.delete("p2"); ON.addPeer("h1", "Kai");
  const h = net.peers.get("h1");
  putAt(Z.x, Z.z); run(0.2);
  const sid = "h1-ho";
  h.st = { m: "f", p: [Z.x + 2, 0, Z.z], h: 0, ao: [sid, "holdout", A.PH.lobby, 10, ["h1"], 7, {}] }; h.x = Z.x + 2; h.z = Z.z; h.y = 0;
  run(0.5);
  if (!cur() || cur().def.id !== "holdout") { fail(`didn't join the friend's game (${cur() && cur().def.id})`); return; }
  h.st.ao = [sid, "holdout", A.PH.count, 2, ["h1", "me1"], 7, {}]; run(0.3);
  if (phase() !== "count") fail(`member not counting (${phase()})`);
  run(2.2);
  putAt(CX + 1.2, CZ + 1.2);
  const ex = CX + 14, ez = CZ;
  h.st.ao = [sid, "holdout", A.PH.run, 0, ["h1", "me1"], 7, {}, { w: 1, st: "wave", t: 0, l: 2, v: 0, c: 0.3, x: 0, k: [["me1", 3]], e: [[3, ex, ez, 0, 1.2, 4, 8], [4, ex + 2, ez, 0, 4, 6, 8 | 16]] }];
  run(0.5);
  if (phase() !== "run") { fail(`member not running (${phase()})`); return; }
  if (NP.hostRigCount() !== 2) fail(`${NP.hostRigCount()} host enemies drawn (want 2)`);
  if (mgPeds().length) fail("a member borrowed its own peds");
  if (!HM.holdoutYard().group.visible || yardCols().some((c) => c.off)) fail("member's compound not on");
  const tg = SC.remoteTargets.filter((p) => p.state === "mg" && p.mgHostile && p.remote);
  if (tg.length !== 2) fail(`${tg.length} host enemies shootable`);
  sent.length = 0;
  if (tg[0]) CB.hitPed(tg[0], 40, 0, 1, true);
  if (!sent.some((o) => o.k === "cophit" && o.to === "h1")) fail("my hit on the host's enemy didn't go to the host");
  const hp0 = PL.hp;
  A.actDirect({ k: "mg", a: 2, d: 9, x: pl.pos.x + 8, z: pl.pos.z }, h); run(0.1);
  if (!(PL.hp < hp0)) fail("a shot from the host's gunman didn't hurt");
  if (cur().score !== 3 * HD.killScore) fail(`member score ${cur().score} (3 kills, wave 1)`);
  if (!/HOLD \d+%/.test(card())) fail(`member's HUD has no hold bar: "${card()}"`);
  if (fails === gf) ok(`member: the host's enemies drawn and shootable (my hit goes to the host), their shot hurts, my kills score (${cur().score}), the hold bar shows`);
  h.st.ao = [sid, "holdout", A.PH.run, 0, ["h1", "me1"], 7, {}, { w: 1, st: "rest", t: 9, l: 0, v: 0, c: 0, x: 0, k: [["me1", 3]], e: [] }];
  PL.hp = 40; run(0.3);
  if (PL.hp < 60) fail("member didn't get the breather");
  h.st.ao = [sid, "holdout", A.PH.run, 0, ["h1", "me1"], 7, {}, { w: 2, st: "wave", t: 0, l: 3, v: 0, c: 1, x: 1, k: [["me1", 3]], e: [] }]; run(0.3);
  if (cur().done !== 2 || cur().msg !== "POSITION LOST") fail(`member didn't lose with the host (${cur().done} ${cur().msg})`);
  leaveAll();
  // a win with the host
  h.st.ao = [sid + "w", "holdout", A.PH.lobby, 10, ["h1"], 7, {}]; putAt(Z.x, Z.z); run(0.5);
  h.st.ao = [sid + "w", "holdout", A.PH.run, 0, ["h1", "me1"], 7, {}, { w: 8, st: "wave", t: 0, l: 0, v: 1, c: 0, x: 0, k: [["me1", 9]], e: [] }]; run(0.5);
  if (!cur() || cur().done !== 1) fail(`member didn't win with the host (${cur() && cur().done})`);
  leaveAll();
  // the host vanishing mid-run
  h.st.ao = [sid + "2", "holdout", A.PH.lobby, 10, ["h1"], 7, {}]; putAt(Z.x, Z.z); run(0.5);
  h.st.ao = [sid + "2", "holdout", A.PH.run, 0, ["h1", "me1"], 7, {}, { w: 1, st: "wave", t: 0, l: 1, v: 0, c: 0, x: 0, k: [], e: [[3, ex, ez, 0, 1, 4, 0]] }]; run(5);
  ON.removePeer("h1"); run(HD.hostStale + 1);
  if (cur() && !(cur().done === 2 || phase() === "results")) fail(`host left: ${phase()} done ${cur().done}`);
  leaveAll(); run(5);
  if (NP.hostRigCount()) fail("host enemies still drawn after");
  if (fails === gf) ok("member: breather, the host's loss and win reach me, the host leaving ends it and the drawn enemies go");
});

net.state = "off"; net.peers.clear();
run(1);
if (mgPeds().length || NP.activeSquads()) fail("enemies running at the end with nobody playing");
console.log(fails ? `\n${fails} FAILED` : "\nall Last Stand checks passed");
process.exit(fails ? 1 : 0);
