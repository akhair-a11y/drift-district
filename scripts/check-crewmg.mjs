// crew-mg (docs/handoff/crew-mg.md): the crew rules inside the jobs' own runs, headless with the real game and the real
// worker World in Node (worker-harness):
//  - the pure pieces (missions/crew-run.js): the crew line, who takes a run over, one player left, the whole crew down;
//  - the server (worker/missions.js): a leader who leaves a launched job the crew plays on hands the lead over (no
//    share, the job runs on); a member still in takes the lead (a new mission token; the old leader's token can't
//    finish, launch or invite); the new leader's finish pays the players still in, once (a repeat and the old token
//    refused); a quiet leader loses the lead only after CREW_MISSION_RULES.leadHandoverMs; no hand-over while the crew
//    still gathers; a leader alone who leaves still fails the job;
//  - the game: the tracker's crew line during a crew job's run (who leads, who's in, down, out, gone); a crew job fails
//    only when every member is down (the leader out for good alone doesn't end it; the crew's win counts for a member
//    who went down); the leader's game leaving mid-run hands the run to the next member (a house robbery, the Meridian
//    Job, a heist finale, a sea job, the prison break, Last Stand: the new host's state is the old host's last one, its
//    enemies where they stood) and the rest can finish it (the robbery to the end); a heist finale's partner dropping:
//    the one left turns both keycards at the solo pace; a sea job's partner dropping: the one left gets both roles'
//    steps; signed in, the member who takes the run over takes the lead on the server and its finish pays once; a
//    player picked from nearby (not in the crew) revives and is revived like crew.
// Exit code 1 on any failure.   npm run check:crewmg
import { bootGame } from "./headless.mjs";
import { makeWorld } from "./worker-harness.mjs";
import { missionById } from "../src/game/missions/catalogue.js";
import { CREW_MISSION_RULES, scaleForCrew } from "../src/game/missions/crew-rules.js";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);
const expect = (c, m, info) => (c ? ok(m) : fail(m + (info !== undefined ? ": " + JSON.stringify(info).slice(0, 600) : "")));
const guard = async (name, fn) => { try { await fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };

const m = await bootGame();
const W = await makeWorld();
const { call, raw, clock, db, world } = W;
const S_ = (sec) => { clock.t += sec * 1000; };
async function account(n) {
  const r = await call("/api/signup", { name: n, password: "long enough 7" });
  const u = { name: n, token: r.token, id: db.prepare("SELECT id FROM users WHERE name = ?").get(n).id };
  world.wallet.balance(u.id);
  return u;
}
const cash = (u) => db.prepare("SELECT cash + bank AS t FROM wallets WHERE user_id = ?").get(u.id).t;
const statusOf = (ref, u) => (db.prepare("SELECT status FROM mission_members WHERE ref = ? AND user_id = ?").get(ref, u.id) || {}).status;
const pay = (def, loot, n) => scaleForCrew(Math.round(Math.min(def.payout.max, def.payout.min + loot)), 0, n).payout;
const CR = await import("../src/game/missions/crew-run.js");

// ---------------------------------------------------------------- the pure pieces
await guard("pure", async () => {
  expect(CR.crewLineOf([{ name: "YOU", me: true, lead: true, state: "in" }, { name: "Sam", state: "in" }]) === "CREW 2/2 · YOU LEAD · SAM IN", "the crew line: two in, I lead",
    CR.crewLineOf([{ name: "YOU", me: true, lead: true, state: "in" }, { name: "Sam", state: "in" }]));
  const l2 = CR.crewLineOf([{ name: "YOU", me: true, state: "down", left: 21.2 }, { name: "Sam", lead: true, state: "in" }, { name: "Kai", state: "out" }, { name: "Jo", state: "gone" }]);
  expect(l2 === "CREW 2/4 · SAM LEADS · YOU DOWN 22s · SAM IN · KAI OUT · JO GONE", "the crew line: who leads, me down (the clock), out, gone", l2);
  expect(CR.crewLineOf([{ name: "YOU", me: true, state: "in" }]) === "", "no crew line alone");
  const con = (ids) => (id) => ids.includes(id), out = (ids) => (id) => ids.includes(id);
  expect(CR.successorOf(["h", "a", "b"], "h", con(["a", "b"]), out([])) === "a" && CR.successorOf(["h", "a", "b"], "h", con(["a", "b"]), out(["a"])) === "b" &&
    CR.successorOf(["h", "a", "b"], "h", con(["b"]), out(["b"])) === "b" && CR.successorOf(["h", "a"], "h", con([]), out([])) === null,
  "who takes a run over: the first still connected in the run's order, one not out for good first");
  expect(CR.soloNow({ crewIn: ["a"], members: ["a", "b"] }) && !CR.soloNow({ crewIn: ["a", "b"], members: ["a", "b"] }) && CR.soloNow({ members: ["a"] }),
    "one player left in (or alone): they do both halves");
  expect(CR.crewDown({ done: 2, crewOut: () => false }) === false && CR.crewDown({ done: 0, crewOut: () => true }) === true && CR.crewDown({ done: 2 }) === true,
    "the whole crew down: crewOut on a crew run (the leader out alone isn't it); just me off one");
  expect(CREW_MISSION_RULES.leadHandoverMs === 45000 && CR.CREW_RUN.handoverS > 0 && CR.CREW_RUN.handoverS < 3.5, "the lead hands over after 45 s of silence; a run's host after a few seconds", CR.CREW_RUN);
});

// ---------------------------------------------------------------- the server
let L = null, MM = null, NN = null;
await guard("server: leader leaves", async () => {
  L = await account("Crew_L"); MM = await account("Crew_M"); NN = await account("Crew_N");
  const D1 = missionById("rob-linden");
  const s = await call("/api/mission/start", { token: L.token, id: D1.id, crew: [MM.name, NN.name] });
  const a1 = await call("/api/mission/accept", { token: MM.token, ref: s.ref, accept: true }), a2 = await call("/api/mission/accept", { token: NN.token, ref: s.ref, accept: true });
  expect(s.ok && a1.ok && a2.ok, "Crew_L leads Linden Way with Crew_M and Crew_N in", { s, a1, a2 });
  let r = await call("/api/mission/lead", { token: MM.token });
  let st = await call("/api/mission/status", { token: MM.token });
  expect(!r.ok && r.leader === L.name && st.active && st.active.leadOpen === false, "the leader is here: nobody can take the lead", { r, open: st.active && st.active.leadOpen });
  r = await call("/api/mission/fail", { token: L.token, mtoken: s.mtoken, handover: true });
  st = await call("/api/mission/status", { token: MM.token });
  const ls = await call("/api/mission/status", { token: L.token });
  expect(r.ok && r.handover && r.left && statusOf(s.ref, L) === "left" && st.active && st.active.id === D1.id && st.active.leadOpen === true && !ls.active,
    "the leader leaves while the crew plays on: the leader is out (left), the job runs on with the lead open", { r, open: st.active && st.active.leadOpen, l: ls.active });
  S_(D1.limits.minTime + 2);
  r = await call("/api/mission/finish", { token: L.token, mtoken: s.mtoken, result: { loot: 1000 } });
  expect(!r.ok && /only the leader/i.test(r.error), "the old leader can't finish with their token after leaving", r);
  const c = await call("/api/mission/lead", { token: MM.token });
  expect(c.ok && /^[0-9a-f]{64}$/.test(c.mtoken) && c.mtoken !== s.mtoken && c.ref === s.ref && c.id === D1.id &&
    c.crew.map((k) => k.name + ":" + k.status).join(" ") === "Crew_L:left Crew_M:leader Crew_N:accepted", "Crew_M takes the lead: a new mission token, the same job and roster", c);
  r = await call("/api/mission/lead", { token: NN.token });
  const r2 = await call("/api/mission/lead", { token: MM.token });
  expect(!r.ok && r.leader === MM.name && !r2.ok && r2.leading, "nobody else can take it now (Crew_M leads); Crew_M already does", { r, r2 });
  r = await call("/api/mission/launch", { token: L.token, mtoken: s.mtoken });
  expect(!r.ok, "the old token can't do a leader's call either", r);
  const m0 = cash(MM), n0 = cash(NN), l0 = cash(L), want = pay(D1, 1000, 2);
  r = await call("/api/mission/finish", { token: MM.token, mtoken: c.mtoken, result: { loot: 1000 } });
  expect(r.ok && r.total === want && !(L.name in r.shares) && cash(MM) - m0 + cash(NN) - n0 === want && cash(L) === l0 && Math.abs((cash(MM) - m0) - (cash(NN) - n0)) <= 1,
    `the new leader's finish pays the two still in: $${want} (+25% for the second), split; the one who left gets nothing`, { r, m: cash(MM) - m0, n: cash(NN) - n0, l: cash(L) - l0 });
  const a = await call("/api/mission/finish", { token: MM.token, mtoken: c.mtoken, result: { loot: 1000 } });
  const b = await call("/api/mission/finish", { token: L.token, mtoken: s.mtoken, result: { loot: 1000 } });
  const paid = db.prepare("SELECT COUNT(*) AS n FROM ledger WHERE source LIKE ?").get(`mission:${s.ref}:%`).n;
  expect(!a.ok && !b.ok && paid === 2, "paid once: a repeat with the new token and the old token are refused (two ledger rows)", { a, b, paid });
  expect(db.prepare("SELECT COUNT(*) AS n FROM mission_log WHERE ref = ? AND kind IN ('lead_left', 'lead_handover')").get(s.ref).n === 2, "the hand-over is logged (no token in the log)");
  expect(!JSON.stringify(db.prepare("SELECT detail FROM mission_log WHERE ref = ?").all(s.ref)).includes(c.mtoken.slice(0, 16)), "no mission token in the log");
});

await guard("server: quiet leader", async () => {
  const D2 = missionById("rob-birch");
  const s = await call("/api/mission/start", { token: L.token, id: D2.id, crew: [MM.name] });
  await call("/api/mission/accept", { token: MM.token, ref: s.ref, accept: true });
  S_(10); await call("/api/mission/ping", { token: L.token });
  S_(CREW_MISSION_RULES.leadHandoverMs / 1000 - 5); await call("/api/mission/ping", { token: MM.token });
  let r = await call("/api/mission/lead", { token: MM.token });
  expect(!r.ok && r.leader === L.name, `the leader's game heard ${CREW_MISSION_RULES.leadHandoverMs / 1000 - 5} s ago: the lead stays`, r);
  S_(10); await call("/api/mission/ping", { token: MM.token });
  const st = await call("/api/mission/status", { token: MM.token });
  r = await call("/api/mission/lead", { token: MM.token });
  expect(st.active.leadOpen && r.ok && r.dropped === L.name && statusOf(s.ref, L) === "dropped" && statusOf(s.ref, MM) === "leader",
    "quiet past the hand-over time: the lead opens; Crew_M takes it; the old leader is dropped (no share)", { open: st.active.leadOpen, r });
  const back = await call("/api/mission/ping", { token: L.token });
  const f = await call("/api/mission/finish", { token: L.token, mtoken: s.mtoken, result: { loot: 0 } });
  expect(!back.active && !f.ok, "the old leader's game coming back doesn't get the lead (or the job) back", { a: back.active, f });
  r = await call("/api/mission/fail", { token: MM.token, mtoken: r.mtoken, handover: true });
  expect(r.ok && r.failed, "the new leader alone (nobody else in) who leaves fails the job as before", r);
});

await guard("server: gathering, alone", async () => {
  const s = await call("/api/mission/start", { token: L.token, id: "meridian-job", crew: [NN.name], gather: true });
  await call("/api/mission/accept", { token: NN.token, ref: s.ref, accept: true });
  let r = await call("/api/mission/lead", { token: NN.token });
  expect(s.ok && !r.ok && r.gathering, "no lead hand-over while the crew still gathers", { s, r });
  r = await call("/api/mission/fail", { token: L.token, mtoken: s.mtoken, handover: true });
  expect(r.ok && r.failed, "a leader who leaves before setting off calls the job off (as before)", r);
  const s3 = await call("/api/mission/start", { token: L.token, id: "meridian-job", crew: [NN.name] });
  await call("/api/mission/accept", { token: NN.token, ref: s3.ref, accept: true });
  const h3 = await call("/api/mission/fail", { token: L.token, mtoken: s3.mtoken, handover: true });
  r = await call("/api/mission/fail", { token: NN.token });
  const row3 = db.prepare("SELECT state FROM missions WHERE ref = ?").get(s3.ref);
  expect(h3.handover && r.ok && r.failed && row3.state === "failed", "the leader left, then the last one in leaves too: nobody is on the job, it fails (not held till it runs out)", { h3, r, row3 });
  const s2 = await call("/api/mission/start", { token: L.token, id: "last-stand" });
  r = await call("/api/mission/fail", { token: L.token, mtoken: s2.mtoken, handover: true });
  expect(s2.ok && r.ok && r.failed, "a leader with nobody else in who leaves fails the job", r);
});

// ---------------------------------------------------------------- the game
const { ui } = await import("../src/game/ctx.js");
const ACC = await import("../src/game/account.js");
const ECO = await import("../src/game/economy.js");
const A = await import("../src/game/activity.js");
const AP = await import("../src/game/activity-places.js");
const O = await import("../src/game/objectives.js");
const SC = await import("../src/game/00-scene.js");
const ON = await import("../src/game/23-online.js");
const RB = await import("../src/game/missions/robbery.js");
const F = await import("../src/game/fence.js");
const EN = await import("../src/game/missions/engine.js");
const RS = await import("../src/game/crew-rescue.js");
const { NEWMAP } = await import("../src/game/map-mode.js");
const eng = EN.missions, bridge = EN.minigameJobs;
const P = m["05"], LW = m["11"], LL = m["14"], CB = m["18"], S = m["35"], KEYS = m["06"];

const el = () => { let h = ""; return { style: {}, dataset: {}, textContent: "", get innerHTML() { return h; }, set innerHTML(v) { h = v; } }; };
ui.objRef = { current: el() }; ui.objCardRef = { current: el() }; ui.objEndRef = { current: el() };
ui.actHudRef = { current: el() }; ui.actBigRef = { current: el() }; ui.actResRef = { current: el() }; ui.msgRef = { current: el() };
const calls = [];
const fetchFake = async (url, o) => {
  const path = String(url).replace(/^https?:\/\/[^/]+/, "");
  calls.push(path);
  const res = await raw(path, o && o.body ? JSON.parse(o.body) : undefined);
  return { status: res.status, text: async () => res.text, json: async () => res.json };
};
globalThis.fetch = fetchFake;
const store = new Map();
ACC.configure({ fetch: fetchFake, storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) } });
ECO.configureEconomy({ fetch: fetchFake });
eng.configure({ wall: () => clock.t, storage: null });
bridge.configure({ sleep: () => settle(4), pollTries: 6, leadMs: 1 });
const settle = async (n = 40) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
let t = 0;
const calm = () => { LW.law.stars = 0; LW.law.heat = 0; LW.law.reports.length = 0; LL.clearPolice(); if (LL.overlayT > 0) LL.set_overlayT(0); if (CB.pl.hp < 50) CB.pl.hp = 100; };
const run = (sec) => { for (let i = 0; i < Math.max(1, Math.round(sec * 60)); i++) { t += 1 / 60; clock.t += 1000 / 60; S.step(1 / 60, t); } };
const stand = (x, z, sec) => { for (let i = 0; i < Math.max(1, Math.round(sec * 60)); i++) { P.player.pos.x = x; P.player.pos.z = z; P.player.vel.set(0, 0, 0); t += 1 / 60; clock.t += 1000 / 60; S.step(1 / 60, t); } };
const hold = (x, z, sec) => { stand(x, z, 0.05); A.actKey("use"); if (sec > 0) stand(x, z, Math.max(0.05, sec - 0.1)); run(0.4); };
const putAt = (x, z) => { A.dismountNow(x, z, 0); run(0.05); };
const skip = async (sec) => { for (let i = 0; i < sec; i++) { clock.t += 1000; eng.tick(1); await eng.waitSend(); } await settle(); };
const phase = () => (A.actCur() ? A.actCur().phase : "none");
const C = () => A.actCur().ctx;
const D = () => A.actCur().ctx.data;
const st = () => O.objState();
const flashText = () => String(ui.msgRef.current.textContent || "");
const clone = (o) => JSON.parse(JSON.stringify(o));
A.ACT_CFG.count = 0.4;

run(1); await settle(); run(0.2); await settle(); run(0.2);   // (the mission packs load a moment after start-up)
for (let i = 0, n = -1; i < 60; i++) { run(0.02); await new Promise((r) => setTimeout(r, 30)); if (A.ACT_DEFS.length === n && i > 10) break; n = A.ACT_DEFS.length; }
if (!NEWMAP) { console.log("the jobs are on the redeveloped map only: nothing more to check here"); process.exit(fails ? 1 : 0); }

const net = SC.net;
net.state = "on"; net.host = "h1"; net.name = "Lead"; net.ws = { readyState: 1, send() {} };
const asLeader = () => { net.id = "h1"; for (const id of [...net.peers.keys()]) ON.removePeer(id); };
const asFriend = () => { net.id = "me1"; for (const id of [...net.peers.keys()]) ON.removePeer(id); };
let mate = null;
const mateAt = (x, z, y = 0) => { mate.st = { ...(mate.st || {}), m: "f", p: [x, y, z], h: 0, sp: 0 }; mate.x = x; mate.z = z; mate.y = y; mate.rt = performance.now() / 1000; };
// the leader's game (me, "h1") opens a job's run with the friend "me1" (their "ac") in it
async function leaderStart(id, mateName = "Mate") {
  calm(); asLeader();
  if (A.actCur()) { A.leave(""); run(0.2); }
  if (P.session.mode !== "foot") A.dismountNow(P.player.pos.x, P.player.pos.z, 0);
  O.objClear();
  const p = AP.place(id);
  ON.addPeer("me1", mateName); mate = net.peers.get("me1"); mateAt(p.x + 1.5, p.z);
  putAt(p.x, p.z);
  A.actKey("race"); run(0.3);
  if (!A.actCur()) { fail(`${id}: the leader couldn't open it (${flashText()})`); return null; }
  const sid = A.actCur().sid;
  mate.st.ac = [sid, 0, 0, 0, 0]; run(0.3);
  A.actKey("race"); run(0.2);
  mate.st.ac = [sid, 1, 0, 0, 0];
  for (let k = 0; k < 400 && A.actCur() && A.actCur().phase !== "run"; k++) run(0.05);
  mate.st.ac = [sid, 2, 0, 0, 0];
  await settle(); run(0.1);
  if (phase() !== "run") { fail(`${id}: the leader's run didn't start (${phase()}: ${flashText()})`); return null; }
  return sid;
}
const leaderEnd = () => { if (A.actCur()) { A.leave(""); run(0.2); } ON.removePeer("me1"); mate = null; calm(); run(0.2); };
const snapAo = () => { run(0.05); const n = A.actNet(); return n && n.ao && n.ao[7] != null ? clone(n.ao) : null; };
// my game as the friend ("me1") in the leader's ("h1", called hostName) run of `id`: the lobby, the countdown, the run
// with the leader's shared state `ao` (one of snapAo's)
async function friendJoin(id, ao, hostName = "Lead") {
  if (A.actCur()) { A.leave(""); run(0.2); }
  O.objClear(); calm(); asFriend();
  ON.addPeer("h1", hostName);
  const h = net.peers.get("h1"), p = AP.place(id), sid = "h1-" + id + "-" + Math.round(t * 10);
  h.st = { m: "f", p: [p.x + 1.5, 0, p.z], h: 0 }; h.x = p.x + 1.5; h.z = p.z; h.y = 0; h.rt = performance.now() / 1000;
  const crew = ["h1", "me1"];
  h.st.ao = [sid, id, A.PH.lobby, 20, ["h1"], ao[5], ao[6]]; h.st.ac = [sid, 0, 0, 0, 0];
  putAt(p.x, p.z); run(0.5);
  if (!A.actCur() || A.actCur().def.id !== id) { fail(`${id}: the friend didn't join (${A.actCur() ? A.actCur().def.id + " " + phase() : "nothing"})`); return null; }
  h.st.ao = [sid, id, A.PH.count, 0.3, crew, ao[5], ao[6], clone(ao[7])]; h.st.ac = [sid, 1, 0, 0, 0]; run(0.2);
  h.st.ao = [sid, id, A.PH.run, ao[3], crew, ao[5], ao[6], clone(ao[7])]; h.st.ac = [sid, 2, 0, 0, 0];
  for (let k = 0; k < 60 && phase() !== "run"; k++) run(0.05);
  await settle(); run(0.2);
  if (phase() !== "run") { fail(`${id}: the friend's run didn't start (${phase()})`); return null; }
  return { h, sid };
}
// the leader's game leaves the run (their state for it stops): my game takes it over after CREW_RUN.handoverS
function hostLeaves(h) { h.st.ao = undefined; h.st.ac = undefined; run(CR.CREW_RUN.handoverS + 0.6); }
const by = (H, it) => { const dx = H.origin.x - it.x, dz = H.origin.z - it.z, d = Math.hypot(dx, dz) || 1; return [it.x + (dx / d) * 0.9, it.z + (dz / d) * 0.9]; };
// play a robbery from where it stands to the end, as the host: in, the panel, every drawer and valuable, out, the fence
function robToEnd(H) {
  const T_ = RB.__test;
  if (!D().S.entered || !D().in) hold(H.door.x, H.door.z, D().S.door ? 0 : H.T.lockSec);
  if (D().S.al === 1) { const pa = T_.panelAt(H); hold(pa.x, pa.z - 0.7, 2); }
  for (let i = 0; i < T_.itemsOf(H).length; i++) {
    if (D().S.tk[i] === "1") continue;
    const it = T_.itemsOf(H)[i], [x, z] = by(H, it);
    hold(x, z, it.kind === "safe" ? H.T.drillSec : it.kind === "valuable" ? 0.6 : 1.5);
  }
  const di = T_.doorIn(H); hold(di.x, di.z, 0);
  calm(); run(0.3);
  const fs = F.fenceSpot(); stand(fs.x, fs.z, 0.4); run(0.6);
}
let snapLinden0 = null;

await guard("tracker crew line, the whole crew down", async () => {
  const sid = await leaderStart("rob-linden");
  if (!sid) return;
  snapLinden0 = snapAo();
  run(0.6);
  let s = st();
  expect(C().crewJob && C().crewIn.length === 2 && s.crew === "CREW 2/2 · YOU LEAD · MATE IN" && O.objPanelHtml(s).includes("ddobj-crew") && O.objPanelHtml(s).includes("YOU LEAD"),
    "a crew job's run: the tracker shows the crew line under the job's own steps (I lead, the mate is in)", { crew: s.crew, steps: s.steps.length });
  expect(s.steps.length >= 6 && s.id.startsWith("a:rob-linden:"), "the job's own steps stay on the tracker", s.steps.map((q) => q.text));
  mate.rescue = { down: 3, left: 25, progress: 0 }; mate.crewHp = 0; run(0.7);
  expect(/MATE DOWN 25s/.test(st().crew), "the mate downed (waiting for a revive): DOWN with their clock", st().crew);
  mate.rescue = null; mate.crewHp = 100;
  C().lose("WASTED"); run(0.6);
  expect(phase() === "run" && D().S.lost === 0 && C().crewIn.join() === "me1" && /YOU OUT/.test(st().crew),
    "the leader out for good alone: the job runs on for the mate (not lost)", { phase: phase(), lost: D().S && D().S.lost, crew: st().crew });
  mate.st.ac = [sid, 2, 0, 2, 0]; run(0.5);
  expect(phase() === "results" && D().S.lost === 1 && !A.actCur().res.won, "then the mate out too: the whole crew is down, the job is lost", { phase: phase(), lost: D().S.lost, res: A.actCur() && A.actCur().res });
  leaderEnd();
});

await guard("a member out shares the crew's win", async () => {
  const sid = await leaderStart("rob-linden");
  if (!sid) return;
  C().lose("WASTED"); run(0.3);
  Object.assign(D().S, { won: 1, loot: 500, st: "won" });
  mate.st.ac = [sid, 2, 500, 1, 0]; run(0.5);
  expect(phase() === "results" && A.actCur().res.won && A.actCur().crewWin, "the crew finished it while I was out for good: the run counts as won for me too (the job pays the crew)", { phase: phase(), res: A.actCur() && A.actCur().res });
  leaderEnd();
});

await guard("hand-over: a house robbery", async () => {
  // the leader's state with the lock picked and the alarm counting, played to a friend; then the leader's game leaves
  const H = RB.houseOf("rob-birch");
  if (!(await leaderStart("rob-birch"))) return;
  hold(H.door.x, H.door.z, H.T.lockSec);
  const T_ = RB.__test, items = T_.itemsOf(H);
  hold(...by(H, items[0]), 1.5);
  const ao = snapAo();
  leaderEnd();
  const j = await friendJoin("rob-birch", ao);
  if (!j) return;
  expect(!C().owner && A.actCur().owner === "h1", "the friend follows the leader's run");
  hold(H.door.x, H.door.z, 0);   // (in through the picked door, with the leader)
  expect(D().in === 1, "the friend goes in through the door the leader picked");
  hostLeaves(j.h);
  const S0 = ao[7];
  expect(C().owner && A.actCur().owner === "me1" && D().S && D().S.door === S0.door && D().S.tk === S0.tk && D().S.c === S0.c && D().S.al === S0.al && !("e" in D().S),
    "the leader's game left: my game hosts the run from the last state it sent (the lock picked, what's taken, the cash, the alarm)", { owner: A.actCur().owner, S: D().S, S0 });
  expect(/LEAD THE JOB NOW/.test(flashText()) && /YOU LEAD/.test(st().crew) && /LEAD GONE/.test(st().crew), "told: I lead the job now; the crew line shows the old leader gone", { f: flashText(), crew: st().crew });
  robToEnd(H);
  expect(phase() === "results" && A.actCur().res.won && D().S.won === 1, "the one left finishes the robbery: won", { phase: phase(), S: D().S && { st: D().S.st, won: D().S.won } });
  if (A.actCur()) { A.leave(""); run(0.2); }
  ON.removePeer("h1");
});

await guard("hand-over: the Meridian Job, a heist finale, the prison break, Last Stand, a sea job", async () => {
  const cases = [
    { id: "heist", check: (S0) => Array.isArray(S0) && D().S && D().S.stage === S0[0] && D().S.bags.join() === S0[3].join() },
    { id: "vault-meridian", check: (S0) => Array.isArray(S0) && D().S && D().S.st === S0[0] && D().S.bags.length === S0[3].length && D().kc && !D().kc.completed },
    { id: "prison-break", check: (S0) => D().S && D().S.st === S0.st && D().sq && D().sq.peds.length === S0.e.filter((r) => !(r[6] & 1)).length && D().sq.peds.length > 0 },
    { id: "holdout", check: (S0) => D().S && D().w === S0.w && D().st === S0.st },
    { id: "gull-rock-cache", check: (S0) => D().S && D().S.b === S0.b && D().S.main === S0.main && D().pair && !D().pair.completed },
  ];
  for (const k of cases) {
    if (!AP.place(k.id) || !A.actDef(k.id)) { fail(`${k.id}: not registered`); continue; }
    if (!(await leaderStart(k.id))) continue;
    run(0.5);
    const ao = snapAo();
    leaderEnd();
    if (!ao) { fail(`${k.id}: the leader sends no shared state`); continue; }
    const j = await friendJoin(k.id, ao);
    if (!j) continue;
    hostLeaves(j.h);
    expect(C().owner && A.actCur().owner === "me1" && k.check(ao[7]), `${k.id}: the leader's game left mid-run: my game hosts it from the last state (and its enemies where they stood)`, { owner: A.actCur() && A.actCur().owner });
    run(k.id === "holdout" ? 9 : 1);
    if (k.id === "holdout") expect(D().w >= 1 && D().S && D().S.peds.length > 0, "Last Stand: the fort keeps going on the new host (the first wave comes)", { w: D().w });
    expect(phase() === "run", `${k.id}: the run goes on`, phase());
    if (A.actCur()) { A.leave(""); run(0.2); }
    ON.removePeer("h1");
  }
});

await guard("partner drops: a heist finale's keycards, a sea job's roles", async () => {
  const HP = await import("../src/game/missions/heist-prep.js");
  if (await leaderStart("vault-meridian")) {
    const R = HP.BANK_SITE.readers();
    ON.removePeer("me1"); run(0.3);
    expect(C().soloNow && C().crewIn.join() === "h1", "the partner's connection gone: one player left in the run");
    stand(R[0].x, R[0].z, 0.5); stand((R[0].x + R[1].x) / 2, R[0].z, 2); stand(R[1].x, R[1].z, 0.3);
    expect(D().S.st === 2 && D().kc.completed && D().kc.usedFallback && D().S.speed < 1, "the one left turns both keycards within 15 s: the time lock opens, the drill at the solo pace", { st: D().S.st, speed: D().S.speed });
    if (A.actCur()) { A.leave(""); run(0.2); }
    mate = null;
  }
  const SJ = await import("../src/game/missions/sea-jobs.js"), SD = await import("../src/game/missions/data/sea-jobs.js");
  const J = SD.seaJobById("gull-rock-cache");
  if (await leaderStart(J.id)) {
    run(0.6);
    const n0 = st().steps.length, both = SJ.__test.myBlocks(J, "A", true).length;
    ON.removePeer("me1"); run(0.8);
    expect(n0 === SJ.__test.myBlocks(J, "A", false).length && st().steps.length === both && both > n0 && st().id.startsWith("a:" + J.id) && /BOTH JOBS/.test(flashText()),
      `${J.id}: the partner gone: my tracker turns from my role's ${n0} steps to both roles' ${both} (one player does both halves, slower)`, { n0, now: st().steps.length, both, f: flashText() });
    if (A.actCur()) { A.leave(""); run(0.2); }
    mate = null;
  }
});

await guard("revive: a player picked from nearby (not in the crew)", async () => {
  const sid = await leaderStart("rob-linden", "Near");
  if (!sid) return;
  const sent = [];
  net.ws = { readyState: 1, send: (x) => sent.push(JSON.parse(x)) };
  expect(!ON.crew.includes("me1") && RS.jobMates().join() === "me1", "the player picked from nearby is a job mate (not in my crew)");
  P.session.mode = "foot";
  const at = P.player.pos.toArray();
  mateAt(at[0] + 1, at[2], at[1]);
  // their game: downed (30 s on a crew job)
  ON.netMsg({ t: "d", k: "jobHp", f: "me1", hp: 0, rescueVersion: 1, rescue: { down: 7, left: 28, progress: 0 } });
  expect(mate.rescue && mate.rescue.down === 7 && mate.crewHp === 0, "their health and downed signal reach my game (28 s left: inside the 30 s window)", mate.rescue);
  ON.netMsg({ t: "d", k: "crewHp", f: "me1", hp: 0, rescueVersion: 1, rescue: { down: 9, left: 28, progress: 0 } });
  expect(mate.rescue.down === 7, "(their crew signal is still only for crew)");
  KEYS.keys.rescue = true;
  for (let i = 0; i < 6; i++) { mate.rt = performance.now() / 1000; RS.stepRescue(0.05); }
  const sig = RS.rescueSignal("me1");
  KEYS.keys.rescue = false;
  expect(sig && sig.aid === 7, "I hold J by them: my game signals that I'm reviving them", sig);
  RS.stepRescue(0.05); for (let i = 0; i < 20; i++) run(1 / 60);
  expect(sent.some((x) => x.t === "d" && x.to === "me1" && x.k === "jobHp" && x.rescue && x.rescue.aid === 7), "the revive signal goes to them on a job mate message", sent.filter((x) => x.k === "jobHp").slice(-2));
  // me downed: they can revive me
  mate.rescue = null; mate.crewHp = 90;
  ON.netMsg({ t: "d", k: "jobHp", f: "me1", hp: 90, rescueVersion: 1, rescue: null });
  CB.pl.hp = 5; CB.playerHurt(300, 0, 0);
  expect(RS.isDowned() && phase() === "run", "downed in the crew job's run with only a job mate near: DOWNED (not out of the run)", { downed: RS.isDowned(), phase: phase() });
  const injury = RS.rescueSignal("me1") && RS.rescueSignal("me1").down;
  for (let i = 0; i < 70; i++) { mateAt(P.player.pos.x + 1, P.player.pos.z, P.player.pos.y); ON.netMsg({ t: "d", k: "jobHp", f: "me1", hp: 90, rescueVersion: 1, rescue: { aid: injury } }); RS.stepRescue(0.05); }
  expect(!RS.isDowned() && CB.pl.hp > 0 && /REVIVED/.test(flashText()), "the job mate holds J by me: REVIVED", { downed: RS.isDowned(), hp: CB.pl.hp, f: flashText() });
  net.ws = { readyState: 1, send() {} };
  leaderEnd();
});

// ---------------------------------------------------------------- signed in: the run's take-over takes the lead and pays once
await guard("signed in: hand-over pays once", async () => {
  if (!snapLinden0) { fail("no shared state for rob-linden"); return; }
  S_(61 * 60);   // (Linden Way's loot is back an hour after the paid run above)
  const su = await ACC.signUp("Crew_G", "long enough 8");
  if (!su.ok) throw new Error("sign up failed: " + JSON.stringify(su));
  await settle();
  ECO.startEconomy(); await settle();
  const G = { name: "Crew_G", token: ACC.sessionToken(), id: db.prepare("SELECT id FROM users WHERE name = 'Crew_G'").get().id };
  world.wallet.balance(G.id);
  eng.reset(); bridge.reset(); await eng.refresh();
  const D1 = missionById("rob-linden"), H = RB.houseOf("rob-linden");
  const sL = await call("/api/mission/start", { token: L.token, id: D1.id, crew: [G.name] });
  expect(sL.ok, "Crew_L reserves Linden Way with Crew_G (this game) invited", sL);
  const j = await friendJoin("rob-linden", snapLinden0, L.name);
  if (!j) return;
  for (let i = 0; i < 20 && !(bridge.run() && bridge.run().role === "member"); i++) { await settle(); run(0.05); }
  await (bridge.run() && bridge.run().pending);
  const st0 = await call("/api/mission/status", { token: G.token });
  expect(bridge.run() && bridge.run().role === "member" && st0.active && st0.active.crew.some((k) => k.name === G.name && k.status === "accepted"), "my game joins the leader's job (accepts the invite) as the run starts", { role: bridge.run() && bridge.run().role, a: st0.active && st0.active.crew });
  // the leader's game leaves the run: its bridge hands the lead over; its state stops
  const lf = await call("/api/mission/fail", { token: L.token, mtoken: sL.mtoken, handover: true });
  hostLeaves(j.h);
  for (let i = 0; i < 30 && bridge.run().role !== "leader"; i++) { await settle(); run(0.05); }
  const cur = eng.current();
  expect(lf.handover && C().owner && bridge.run().role === "leader" && cur && cur.phase === "run" && cur.mtoken && cur.mtoken !== sL.mtoken && cur.ref === sL.ref,
    "the leader left: my game hosts the run and takes the lead on the server (a new mission token, the same job)", { lf, role: bridge.run().role, cur: cur && { phase: cur.phase, ref: cur.ref } });
  const g0 = cash(G), l0 = cash(L);
  robToEnd(H);
  expect(phase() === "results" && A.actCur().res.won, "I finish the robbery alone: won", phase());
  const loot = D().S.loot;
  await settle(); run(0.1); await settle();
  await skip(D1.limits.minTime + 5);
  const done = eng.current(), want = pay(D1, loot, 1);
  expect(done && done.phase === "done" && done.result.total === want && cash(G) - g0 === want && cash(L) === l0,
    `the server pays my finish once: $${want} for the one still in (the old leader nothing)`, { r: done && done.result, g: cash(G) - g0, l: cash(L) - l0 });
  const again = await call("/api/mission/finish", { token: G.token, mtoken: done.mtoken, result: { loot } });
  const old = await call("/api/mission/finish", { token: L.token, mtoken: sL.mtoken, result: { loot } });
  expect(!again.ok && !old.ok, "a second finish (mine, or with the old leader's token) is refused", { again, old });
  if (A.actCur()) { A.leave(""); run(0.2); }
  eng.clear();
});

await guard("signed in: the leader quits, the crew plays on", async () => {
  if (!(await leaderStart("rob-birch", MM.name))) return;
  for (let i = 0; i < 20 && !(bridge.run() && bridge.run().role === "leader"); i++) { await settle(); run(0.05); }
  await (bridge.run() && bridge.run().pending);
  const cur = eng.current();
  const ac = cur && (await call("/api/mission/accept", { token: MM.token, ref: cur.ref, accept: true }));
  expect(bridge.run().role === "leader" && cur && cur.phase === "run" && ac && ac.ok, "signed in, my run reserves the job with the friend (Crew_M) in it; they accept", { role: bridge.run().role, ac });
  const ref = cur.ref;
  A.actKey("quit"); run(0.2);
  for (let i = 0; i < 20 && eng.current(); i++) { await settle(); run(0.05); }
  const sm = await call("/api/mission/status", { token: MM.token });
  const row = db.prepare("SELECT state FROM missions WHERE ref = ?").get(ref);
  expect(!eng.current() && row.state === "running" && statusOf(ref, { id: db.prepare("SELECT id FROM users WHERE name = 'Crew_G'").get().id }) === "left" && sm.active && sm.active.leadOpen,
    "I quit the run while the friend plays on: I leave the job (no share), it keeps running for them with the lead open (no fail)", { state: row.state, open: sm.active && sm.active.leadOpen, cur: eng.current() });
  const c = await call("/api/mission/lead", { token: MM.token });
  await call("/api/mission/fail", { token: MM.token, mtoken: c.mtoken });
  ON.removePeer("me1"); mate = null; calm(); run(0.2);
});

console.log(fails ? `\n${fails} check(s) FAILED` : "\nall crew-mg checks passed");
process.exit(fails ? 1 : 0);
