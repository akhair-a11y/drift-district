// Online plan 40.6 follow-up (A-objpolish): the objective tracker for crews, the insides high above the city, the
// friend's DD Arena match, and the job guides (headless, real game code, as a guest):
//  - sky rooms: a job's inside is built high above its lot; the light column and the markers over a step inside it
//    stand on the room's floor while you're in there (not at street level under it), and back on the ground once
//    you're out; the maps keep x and z;
//  - crews: six kinds of run (a house robbery, a store holdup, the armored truck, a turf war, a heist finale, Last
//    Stand) are played as the leader (scripted), and the leader's shared state (what the leader's game sends, hostNet)
//    at each checkpoint is played back on a friend's game in the same crew: the friend's tracker shows the same step,
//    the same progress and the same target as the leader's;
//  - the friend's side of a DD Arena match (the challenger's game runs it): the friend's own tracker, from their side
//    ("Wear your opponent down", the pin and its count, YOU WIN / Pinned);
//  - no mission or minigame file sets the player's own purple waypoint (the way to a job is the yellow route); a run
//    leaves a waypoint the player set where it was;
//  - a server payout that arrives after the end card went (or after the next tracker began) still lands on that
//    run's card.
// Exit code 1 on any failure.   npm run check:objectivescrew
import { readFileSync, readdirSync } from "node:fs";
import { bootGame } from "./headless.mjs";

const T0 = Date.now();
const m = await bootGame();
const { ui } = await import("../src/game/ctx.js");
const O = await import("../src/game/objectives.js");
const A = await import("../src/game/activity.js");
const AP = await import("../src/game/activity-places.js");
const WPm = await import("../src/game/waypoint.js");
const SC = await import("../src/game/00-scene.js");
const ON = await import("../src/game/23-online.js");
const { NEWMAP } = await import("../src/game/map-mode.js");
const P = m["05"], LW = m["11"], LL = m["14"], CB = m["18"], S = m["35"], WR = m["38"];
let fails = 0;
const fail = (msg) => { fails++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
const expect = (c, msg, info) => { if (c) ok(msg); else fail(msg + (info !== undefined ? "  " + JSON.stringify(info).slice(0, 500) : "")); };
const guard = async (name, fn) => { try { await fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };

const el = () => { let h = ""; return { style: {}, dataset: {}, textContent: "", get innerHTML() { return h; }, set innerHTML(v) { h = v; } }; };
ui.objRef = { current: el() }; ui.objCardRef = { current: el() }; ui.objEndRef = { current: el() };
ui.actHudRef = { current: el() }; ui.actBigRef = { current: el() }; ui.actResRef = { current: el() }; ui.msgRef = { current: el() };
const shown = (r) => (r.current.style.display === "block" ? r.current.innerHTML.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() : "");
let t = 0;
const calm = () => { CB.pl.hp = 100; LW.law.stars = 0; LW.law.heat = 0; LW.law.reports.length = 0; LL.clearPolice(); };
const run = (sec, calmToo = true) => { for (let i = 0; i < Math.max(1, Math.round(sec * 60)); i++) { t += 1 / 60; S.step(1 / 60, t); CB.pl.hp = 100; if (calmToo) calm(); } };
const settle = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
const putAt = (x, z) => { A.dismountNow(x, z, 0); run(0.05); };
const stand = (x, z, sec) => { for (let i = 0; i < Math.max(1, Math.round(sec * 60)); i++) { P.player.pos.x = x; P.player.pos.z = z; P.player.vel.set(0, 0, 0); t += 1 / 60; S.step(1 / 60, t); calm(); } };
const hold = (x, z, sec) => { stand(x, z, 0.05); A.actKey("use"); if (sec > 0) stand(x, z, Math.max(0.05, sec - 0.1)); run(0.4); };
const near = (a, b, d = 1.5) => !!(a && b && Math.hypot(a[0] - (b.x ?? b[0]), a[1] - (b.z ?? b[1])) <= d);
const phase = () => (A.actCur() ? A.actCur().phase : "none");
const D = () => A.actCur().ctx.data;
const st = () => O.objState();
const clone = (o) => JSON.parse(JSON.stringify(o));
A.ACT_CFG.count = 0.4;

run(1); await settle(); run(0.2); await settle(); run(0.2);   // (the mission packs load a moment after start-up)
for (let i = 0, n = -1; i < 60; i++) { run(0.02); await new Promise((r) => setTimeout(r, 30)); if (A.ACT_DEFS.length === n && i > 10) break; n = A.ACT_DEFS.length; }
if (!NEWMAP) { console.log("the jobs are on the redeveloped map only: nothing more to check here"); process.exit(0); }

// my own purple waypoint, set before everything: nothing below may move or clear it
WPm.setWaypoint(P.player.pos.x + 333, P.player.pos.z - 222);
const wp0 = { on: WPm.WP.on, x: WPm.WP.x, z: WPm.WP.z };

/* ---- 1. no mission or minigame file sets the purple waypoint ---- */
await guard("waypoint", () => {
  const files = [...readdirSync("src/game").filter((f) => /^(mg-.*|28-race-flow|38-wrestling|activity|heist.*|getaway-job.*)\.js$/.test(f)).map((f) => "src/game/" + f),
    ...readdirSync("src/game/missions").filter((f) => f.endsWith(".js")).map((f) => "src/game/missions/" + f)];
  const bad = files.filter((f) => /\bsetWaypoint\s*\(|\bclearWaypoint\s*\(/.test(readFileSync(f, "utf8")));
  expect(files.length > 40 && !bad.length, `none of the ${files.length} mission, job and minigame files sets or clears the player's own purple waypoint (the yellow route is the guide)`, bad);
});

/* ---- 2. a run as the leader (online, the friend "me1" in the crew): checkpoints of the leader's tracker and the
   shared state it sends ---- */
const net = SC.net;
const sent = [];
net.state = "on"; net.host = "h1"; net.name = "Lead"; net.ws = { readyState: 1, send(s) { sent.push(s); } };
const asLeader = () => { net.id = "h1"; for (const id of [...net.peers.keys()]) ON.removePeer(id); };
// the friend as a peer of the leader's game: joins the lobby, counts down and runs with the leader (their "ac")
let mate = null;
const mateAt = (x, z) => { mate.st = { ...(mate.st || {}), m: "f", p: [x, 0, z], h: 0, sp: 0 }; mate.x = x; mate.z = z; mate.y = 0; };
const asFriend = () => { net.id = "me1"; };
async function leaderStart(id) {
  calm();
  if (A.actCur()) { A.leave(""); run(0.2); }
  if (P.session.mode !== "foot") A.dismountNow(P.player.pos.x, P.player.pos.z, 0);
  O.objClear();
  const p = AP.place(id);
  if (!p) { fail(`${id}: no place`); return false; }
  ON.addPeer("me1", "Mate"); mate = net.peers.get("me1"); mateAt(p.x + 1.5, p.z);
  putAt(p.x, p.z);
  A.actKey("race"); run(0.3);
  if (!A.actCur()) { fail(`${id}: the leader couldn't open it (${ui.msgRef.current.textContent})`); return false; }
  const sid = A.actCur().sid;
  mate.st.ac = [sid, 0, 0, 0, 0]; run(0.3);
  A.actKey("race"); run(0.2);
  mate.st.ac = [sid, 1, 0, 0, 0];
  for (let k = 0; k < 300 && A.actCur() && A.actCur().phase !== "run"; k++) run(0.05);
  mate.st.ac = [sid, 2, 0, 0, 0];
  await settle(); run(0.1);
  if (phase() !== "run") { fail(`${id}: the leader's run didn't start (${phase()})`); return false; }
  expect(A.actCur().members.join() === "h1,me1", `${id}: the leader runs it with the friend in the crew`, A.actCur().members);
  return true;
}
// the leader's tracker now, and what the leader's game sends its crew (actNet: the run, the seed, the shared state)
function snap(label) {
  run(0.1);
  const s = st(), n = A.actNet(), c = s.steps[s.cur] || {};
  if (!n || !n.ao || n.ao[7] == null) { fail(`${label}: the leader sends no shared state`); return null; }
  return { label, ao: clone(n.ao), cur: s.cur, text: c.text, have: c.have, count: c.count, target: s.target, id: s.id };
}
function leaderEnd() { if (A.actCur()) { A.leave(""); run(0.2); } ON.removePeer("me1"); mate = null; calm(); run(0.2); }

/* ---- 3. the same run on a friend's game: the leader's shared state played back ---- */
// h: the leader as a peer of mine. The friend joins in the lobby (walking into the zone), then each checkpoint's
// shared state arrives; `place(snap)` puts the friend where the checkpoint needs them (inside a room, by the leader)
async function friendRun(id, snaps, { place, tol = 2, sameTarget = () => true } = {}) {
  if (A.actCur()) { A.leave(""); run(0.2); }
  O.objClear(); calm();
  asFriend();
  ON.addPeer("h1", "Lead");
  const h = net.peers.get("h1"), p = AP.place(id);
  const sid = "h1-crew-" + id, ao0 = snaps[0].ao;
  const at = (x, z) => { h.st = { ...(h.st || {}), m: "f", p: [x, 0, z], h: 0 }; h.x = x; h.z = z; h.y = 0; };
  at(p.x + 1.5, p.z);
  h.st.ao = [sid, id, A.PH.lobby, 20, ["h1"], ao0[5], ao0[6]];
  putAt(p.x, p.z); run(0.5);
  if (!A.actCur() || A.actCur().def.id !== id) { fail(`${id}: the friend didn't join the leader's run (${A.actCur() ? A.actCur().def.id + " " + phase() : "nothing"})`); return; }
  const crew = ao0[4];
  h.st.ao = [sid, id, A.PH.count, 0.3, crew, ao0[5], ao0[6], ao0[7]]; run(0.2);
  const rows = [];
  for (const s of snaps) {
    if (!s) continue;
    const ao = s.ao;
    h.st.ao = [sid, id, A.PH.run, ao[3], crew, ao[5], ao[6], clone(ao[7])];
    run(0.15);
    if (place) place(s, h, at);
    h.st.ao = [sid, id, A.PH.run, ao[3], crew, ao[5], ao[6], clone(ao[7])];   // (fresh: never stale)
    run(0.3);
    const f = st(), c = f.steps[f.cur] || {};
    const same = phase() === "run" && f.on && f.id === "a:" + id + ":" + sid && f.cur === s.cur && c.text === s.text && (c.count || 0) === (s.count || 0) && (c.have || 0) === (s.have || 0)
      && (!sameTarget(s) || (!s.target ? !f.target : near(f.target, s.target, tol)));
    rows.push(`${s.label}: "${s.text}"${s.count ? ` ${s.have}/${s.count}` : ""}`);
    expect(same, `${id} · ${s.label}: the friend's tracker shows the leader's step "${s.text}"${s.count ? ` (${s.have}/${s.count})` : ""}${sameTarget(s) && s.target ? " and target" : ""}`,
      { phase: phase(), on: f.on, id: f.id, friend: { cur: f.cur, text: c.text, have: c.have, count: c.count, target: f.target }, leader: { cur: s.cur, text: s.text, have: s.have, count: s.count, target: s.target } });
  }
  if (A.actCur()) { A.leave(""); run(0.2); }
  ON.removePeer("h1"); calm(); run(0.2);
  return rows;
}

const RB = await import("../src/game/missions/robbery.js");
const HU = await import("../src/game/missions/holdup.js");
const TK = await import("../src/game/missions/armored-truck.js");
const TF = await import("../src/game/missions/turf.js");
const HE = await import("../src/game/mg-heist.js");
const CORNERS = (await import("../src/game/missions/data/gangs.js")).CORNERS;

/* ---- 4. the house robbery: the sky room's markers on its floor; leader and friend see the same steps ---- */
await guard("robbery", async () => {
  asLeader();
  const id = "rob-linden", H = RB.houseOf(id), snaps = [];
  if (!(await leaderStart(id))) return;
  snaps.push(snap("at the house"));
  const outBeacon = st().beaconY;
  hold(H.door.x, H.door.z, H.T.lockSec);
  const pa = RB.__test.panelAt(H);
  run(0.2);
  const s = st();
  expect(D().in && s.cur === 2 && near(s.target, pa) && s.target[2] === H.origin.y && s.indoor && Math.abs(s.beaconY - H.origin.y) < 0.01,
    `${id}: inside (${H.origin.y} m up): "Cut the alarm panel"'s light column stands on the room's floor, not at street level (${outBeacon != null ? outBeacon.toFixed(1) : "-"} m outside)`, { in: D().in, cur: s.cur, target: s.target, beaconY: s.beaconY, indoor: s.indoor });
  const ys = s.markerYs;
  expect(ys.length > 0 && ys.every((y) => Math.abs(y - H.origin.y) < 0.01), `${id}: inside: the ${ys.length} marker(s) over the panel and what's in the house are on the room's floor too`, ys);
  snaps.push(snap("in, the panel counting"));
  hold(pa.x, pa.z, 2);
  snaps.push(snap("searching"));
  const ctx = A.actCur().ctx, items = RB.__test.itemsOf(H);
  items.forEach((it, i) => { if (it.kind === "cash") RB.__test.apply(ctx, H, "take", i, ctx.me); });
  snaps.push(snap("the cash taken"));
  // back outside: the column and markers are on the ground again
  const di = RB.__test.doorIn(H); stand(di.x, di.z, 0.05); A.actKey("use"); run(0.4);
  const s2 = st();
  expect(!D().in && (s2.beaconY == null || s2.beaconY < 60) && !s2.indoor, `${id}: back outside: nothing hangs in the sky (the column on the ground: ${s2.beaconY == null ? "none" : s2.beaconY.toFixed(1) + " m"})`, { in: D().in, cur: s2.cur, beaconY: s2.beaconY });
  leaderEnd();
  // the friend: outside for the first, inside the house for the rest (the search target is each one's nearest)
  await friendRun(id, snaps, {
    place: (sn) => { if (sn.label !== "at the house" && !D().in) { hold(H.door.x, H.door.z, 0); } },
    sameTarget: (sn) => sn.label === "at the house" || sn.label === "in, the panel counting",
  });
});

/* ---- 5. the store holdup ---- */
await guard("holdup", async () => {
  asLeader();
  const id = "hold-arcade", H = HU.storeOf(id), snaps = [];
  if (!(await leaderStart(id))) return;
  snaps.push(snap("at the store"));
  D().S.fightAt = 0;
  hold(H.door.x, H.door.z, 0);
  const sp = HU.__test.counterUse(H);
  expect(D().in && st().cur === 1 && st().target && st().target[2] === H.origin.y && st().indoor, `${id}: inside: "Hold up the clerk" (the clerk's column on the shop's floor, ${H.origin.y} m up)`, { cur: st().cur, target: st().target });
  snaps.push(snap("covering the clerk"));
  D().S.bag = Math.round(H.def.till / 2); run(0.1);
  snaps.push(snap("the bag half full"));
  leaderEnd();
  await friendRun(id, snaps, { place: (sn) => { if (sn.label !== "at the store" && !D().in) hold(H.door.x, H.door.z, 0); }, tol: 2.5 });
});

/* ---- 6. the armored truck ---- */
await guard("armored truck", async () => {
  asLeader();
  const id = "truck-midtown", snaps = [];
  if (!(await leaderStart(id))) return;
  run(0.3);
  snaps.push(snap("hunting the truck"));
  const v = D().v, S0 = D().S;
  S0.stop = 1; S0.sx = v.pos.x; S0.sz = v.pos.z; run(0.1);
  snaps.push(snap("the truck stopped"));
  S0.doors = 1; run(0.1);
  snaps.push(snap("the doors blown"));
  leaderEnd();
  // (the friend's copy of the truck follows the leader's word: the target within a few metres)
  await friendRun(id, snaps, { tol: 4 });
});

/* ---- 7. a turf war ---- */
await guard("turf", async () => {
  asLeader();
  const C = CORNERS.find((q) => q.mode === "take"), id = C.id, s = TF.cornerSite(id), snaps = [];
  if (!(await leaderStart(id))) return;
  snaps.push(snap("taking the corner"));
  D().tk = 2; run(0.2);
  snaps.push(snap("wave 1"));
  leaderEnd();
  await friendRun(id, snaps, { place: () => { P.player.pos.x = s.cx + 1; P.player.pos.z = s.cz; } });
});

/* ---- 8. a heist finale (the Meridian Job) ---- */
await guard("heist finale", async () => {
  asLeader();
  const id = "vault-meridian", snaps = [];
  if (!(await leaderStart(id))) return;
  run(0.2);
  snaps.push(snap("the keycards"));
  D().S.st = HE.__finTest.FS.drill; D().S.drill = 0.4; run(0.1);
  snaps.push(snap("drilling"));
  D().S.st = HE.__finTest.FS.open; D().S.drill = 1; run(0.2);
  snaps.push(snap("the vault open"));
  leaderEnd();
  await friendRun(id, snaps, { place: () => { const p = AP.place(id); P.player.pos.x = p.x; P.player.pos.z = p.z; }, sameTarget: (sn) => sn.label === "the keycards" });
});

/* ---- 9. Last Stand (holdout) ---- */
await guard("holdout", async () => {
  asLeader();
  const id = "holdout", snaps = [];
  if (!(await leaderStart(id))) return;
  snaps.push(snap("getting ready"));
  const Dd = D(); Dd.st = "wave"; Dd.w = 1; Dd.t = 0; Dd.toSpawn = 4; run(0.3);
  snaps.push(snap("wave 1"));
  leaderEnd();
  await friendRun(id, snaps, { sameTarget: (sn) => sn.label === "getting ready" });
});
asLeader();

/* ---- 10. the friend's side of a DD Arena match ---- */
// The challenger's game runs the match and sends snapshots ("ws"); the friend's game draws its copy (m.mirror), where
// "a" is the friend. Played here with the real messages: the challenger's start, then its snapshots.
await guard("dd arena mirror", async () => {
  if (A.actCur()) { A.leave(""); run(0.2); }
  O.objClear();
  asFriend();
  ON.addPeer("w1", "Champ");
  const w = net.peers.get("w1"), ver = +(/const WR_NET = (\d+)/.exec(readFileSync("src/game/38-wrestling.js", "utf8")) || [])[1];
  const { STYLE_KEYS } = await import("../src/game/wrestle-moves.js");
  const ar = WR.arena;
  w.st = { m: "f", p: [ar.cx, 0, ar.cz - 2], h: 0 }; w.x = ar.cx; w.z = ar.cz - 2; w.y = 0;
  const M = () => WR.debugMatch();
  // a fighter as the challenger's game packs it (38-wrestling.js packF)
  const pack = (f, st) => [f.x, f.z, f.h, st || f.st, 0, 0, 0, Math.round(f.hp), Math.round(f.stm), Math.round(f.mom), f.S.key, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  // the challenger's snapshot: their "a" is the challenger (my "b"), their "b" is me (my "a")
  const ws = (ph, o = {}) => ({ k: "ws", a: pack(M().b, o.theirSt), b: pack(M().a, o.mySt), ph, c: o.c || 0, kk: 0, ms: "", w: o.w || 0, fx: 0 });
  const begin = () => {
    putAt(ar.cx, ar.cz + 2);
    WR.wrestleNet({ k: "wr", a: "start", s: STYLE_KEYS[0], v: ver }, w);
    run(0.1);
    return !!(M() && M().mirror);
  };
  const started = begin();
  const s0 = st();
  expect(started && s0.on && s0.title === "DD ARENA" && /VS CHAMP/.test(s0.subtitle) && s0.cur === 1 && s0.steps[0].done && s0.steps[1].text === "Wear your opponent down",
    `the friend's side: their own tracker ("${s0.subtitle}"): the style ticked (picked before accepting), "Wear your opponent down"`, { started, on: s0.on, subtitle: s0.subtitle, cur: s0.cur });
  if (!started) { ON.removePeer("w1"); asLeader(); return; }
  WR.wrestleNet(ws("fight"), w); run(0.1);
  // the friend pins the challenger: the pin and its count
  WR.wrestleNet(ws("pin", { mySt: "pin", theirSt: "pinned", c: 2 }), w); run(0.05);
  const s1 = st();
  expect(s1.cur === 2 && s1.steps[2].have === 2 && s1.steps[2].count === 3, `the friend pinning: "Pin them (X) for the 3-count" ${s1.steps[2] && s1.steps[2].have}/3`, { cur: s1.cur, a: M().a.st, have: s1.steps[2] && s1.steps[2].have });
  WR.wrestleNet(ws("end", { w: "b" }), w); run(0.2);   // (the challenger's "b" is the friend: the friend won)
  const e = shown(ui.objEndRef);
  expect(/DD ARENA/.test(e) && /YOU WIN/.test(e), `the friend wins: their end card ("${e}")`);
  WR.endMatch(); run(0.3);
  // and a loss, from the friend's side
  O.objClear();
  begin();
  WR.wrestleNet(ws("fight"), w); run(0.1);
  WR.wrestleNet(ws("end", { w: "a" }), w); run(0.2);
  const e2 = shown(ui.objEndRef);
  expect(/FAILED/.test(e2) && /Pinned/.test(e2), `the friend pinned: their fail card ("${e2}")`);
  WR.endMatch(); run(0.3);
  ON.removePeer("w1");
  asLeader();
});

/* ---- 11. a late payout still lands on the card ---- */
await guard("late pay", () => {
  O.objClear();
  O.objBegin({ id: "a:test-late:1", title: "LATE PAY", steps: [{ text: "Do the thing" }], job: "job-late" });
  O.objEnd({ pass: true }); run(O.END_SEC + 1);
  const gone = !st().end;
  const paid = O.objPaid("job-late", 4321); run(0.1);
  expect(gone && paid && /JOB DONE · \$4,321/.test(shown(ui.objEndRef)), `the pay arrives after the end card went: the card comes back with it ("${shown(ui.objEndRef)}")`);
  run(O.END_SEC);
  O.objBegin({ id: "a:test-late:2", title: "NEXT ONE", steps: [{ text: "Next" }], card: false });
  O.objEnd({ pass: true }); run(O.END_SEC + 1);
  O.objBegin({ id: "m:next", title: "ANOTHER", steps: [{ text: "Go" }], card: false });
  const p2 = O.objPaid("a:test-late:2", 900); run(0.1);
  expect(p2 && /\$900/.test(shown(ui.objEndRef)) && st().on && st().title === "ANOTHER", "after another tracker began: the late pay still shows on its own run's card (the new checklist stays)");
  O.objClear();
  O.objBegin({ id: "a:test-late:3", title: "LOST", steps: [{ text: "Go" }], card: false });
  O.objEnd({ pass: false, reason: "Out" });
  expect(!O.objPaid("a:test-late:3", 500), "a failed run's card takes no pay");
  O.objClear();
});

/* ---- 12. the panel on phones, and beside the money bar ---- */
await guard("hud layout", async () => {
  const th = await import("../src/ui/hudTheme.js");
  const css = th.HUD_CSS.replace(/\s+/g, " ");
  expect(/body:has\(#touch-controls\) \.ddobj \{[^}]*width: min\(200px, 40vw\)[^}]*max-height: 34vh; overflow: hidden/.test(css) && /\.ddobj \.ddobj-next/.test(css),
    "phones: the panel stays narrow, shows the current step only and is never taller than a third of the screen (clear of the touch buttons)");
  // wide screens: the money bar sits top centre (at most TOP_BAR.maxWidth wide, 920 px and up), the panel in the
  // top-right stack (clamp(190px, 21vw, 260px) wide, 16 px in): never on top of each other
  const mm = readFileSync("src/ui/MainMenu.jsx", "utf8"), op = readFileSync("src/ui/ObjectivePanel.jsx", "utf8");
  const maxW = +(/TOP_BAR = \{[^}]*maxWidth: (\d+)/.exec(mm) || [])[1], minW = +(/width < (\d+) \? "stack" : "top"/.exec(mm) || [])[1];
  const cl = /width: "clamp\((\d+)px, (\d+)vw, (\d+)px\)"/.exec(op);
  const bad = [];
  if (!maxW || !minW || !cl) bad.push("layout numbers not found");
  else for (let w = minW; w <= 3840; w += 16) {
    const panel = Math.min(+cl[3], Math.max(+cl[1], (w * +cl[2]) / 100)), barRight = w / 2 + maxW / 2, panelLeft = w - 16 - panel;
    if (barRight + 8 > panelLeft) bad.push(w);
  }
  expect(!bad.length, `wide screens (${minW}-3840 px): the objective panel never meets the money bar at the top`, bad.slice(0, 6));
  // the minimap and the vitals stack bottom left, the panel top right: on opposite sides
  const dd = readFileSync("src/DriftDistrict.jsx", "utf8");
  expect(/top: 16, right: 16[^\n]*\n(?:[^\n]*\n){0,24}[^\n]*<ObjectivePanel/.test(dd) && /className="ddmmstack"[^>]*left: 20, bottom: 60/.test(dd), "the panel is in the top-right stack, the minimap bottom left");
});

/* ---- 13. my waypoint, after all that ---- */
expect(WPm.WP.on === wp0.on && WPm.WP.x === wp0.x && WPm.WP.z === wp0.z, "after every run: my own purple waypoint is where I put it", { now: { on: WPm.WP.on, x: WPm.WP.x, z: WPm.WP.z }, wp0 });

net.state = "off"; net.peers.clear();
const took = (Date.now() - T0) / 1000;
expect(took < 150, `the whole check took ${took.toFixed(1)} s (under 150)`);
console.log(fails ? `\n${fails} FAILED` : "\nall crew objective checks passed");
process.exit(fails ? 1 : 0);
