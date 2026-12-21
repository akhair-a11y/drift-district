// Online plan 37.5: BOUNTY BOARD, LAST STAND and the Meridian Job as real missions (src/game/missions/data/existing.js),
// headless with the real worker World in Node (worker-harness) and the real game:
//  - the data: three real jobs (not test jobs) under the bail bondsman, the gang boss and the fixer, rep 1, payouts
//    inside the plan's ranges, a minimum time, a loot cap that matches what each minigame can measure;
//  - they aren't prizes any more: /api/prize refuses them; a signed-in win asks no prize;
//  - the server: each pays once (a second finish is refused), too fast / too much loot / loot that isn't a whole
//    number of marks, waves or bags is refused, the pay scales with the loot, cheats pay $0;
//  - in the game, signed in: starting the minigame at its start point reserves the job; a win pays once through
//    /api/mission/finish with the loot the game measured (marks, waves, bags); a loss fails it (no pay, no
//    cooldown); on cooldown the minigame still plays, for no pay; a job taken on the job board is picked up when the
//    minigame starts there (one reservation); the cheat on when it started pays $0;
//  - crew: the other players in the run are invited (a name the server doesn't know is dropped), a member's game
//    accepts the invite and gets their share with the crew bonus; a member whose run is lost leaves with no share;
//  - guests: the minigames play as before (local pay) with zero API calls, also a job taken on the board;
//  - the job board lists the three under their contacts.
// Exit code 1 on any failure.   npm run check:mghook
import { bootGame } from "./headless.mjs";
import { makeWorld } from "./worker-harness.mjs";
import { checkMission, missionById, missionByMinigame } from "../src/game/missions/catalogue.js";
import { EXISTING_MISSIONS, JOB_LOOT, bountyLoot } from "../src/game/missions/data/existing.js";
import { boardSections, levelsOf } from "../src/game/missions/contacts.js";
import { scaleForCrew } from "../src/game/missions/crew-rules.js";
import { PRIZES } from "../worker/prizes.js";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);
const expect = (c, m, info) => (c ? ok(m) : fail(m + (info !== undefined ? ": " + JSON.stringify(info) : "")));
const guard = async (name, fn) => { try { await fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };

// ---------------------------------------------------------------- the data
const JOBS = { bounty: "bounty-board", holdout: "last-stand", heist: "meridian-job" };
const CONTACT = { "bounty-board": "bondsman", "last-stand": "boss", "meridian-job": "fixer" };
const RANGE = { "bounty-board": [3000, 10000], "last-stand": [1000, 5000], "meridian-job": [1000, 5000] };   // PLAN.md: bounty hunting; minigame win
for (const [act, id] of Object.entries(JOBS)) {
  const d = missionById(id), raw = EXISTING_MISSIONS.find((m) => m.id === id);
  expect(d && !d.test && checkMission(raw).length === 0 && missionByMinigame(act) === d, `${id}: a real job (not a test job) for the minigame "${act}", passes the format check`, raw && checkMission(raw));
  expect(d && d.contact === CONTACT[id] && d.minRep === 1 && d.cooldown >= 10 && d.cooldown <= 30, `${id}: from ${CONTACT[id]}, Rep 1, cooldown ${d && d.cooldown} min`);
  expect(d && d.payout.min >= RANGE[id][0] && d.payout.max <= RANGE[id][1] && d.limits.maxLoot === d.payout.max - d.payout.min, `${id}: pays $${d && d.payout.min}-$${d && d.payout.max} (plan range $${RANGE[id][0]}-$${RANGE[id][1]})`);
  expect(d && d.limits.minTime >= 60 && d.limits.maxLoot % d.lootStep === 0 && d.steps.length === 1 && d.steps[0].kind === "minigame" && d.steps[0].name === act, `${id}: at least ${d && d.limits.minTime} s, loot in steps of $${d && d.lootStep}, one "minigame" step`);
  expect(!Object.hasOwn(PRIZES, act) && !Object.hasOwn(PRIZES, act + "-endless"), `${act}: no longer in the prize table`);
}
const L = JOB_LOOT;
expect(missionById("bounty-board").limits.maxLoot === L.bounty.alive.reduce((a, b) => a + b, 0) && missionById("last-stand").limits.maxLoot === 8 * L.holdout.perWave &&
  missionById("meridian-job").limits.maxLoot === 6 * L.heist.perBag, "each loot cap is exactly the most its minigame can measure (3 marks alive, 8 waves, 6 bags)");
expect(bountyLoot([[0, 2000, 1], [1, 1750, 2], [2, 0, 0]]) === 2250 && bountyLoot([[0, 1, 1], [0, 1, 1]]) === 1000 && bountyLoot([[5, 1, 1], "x"]) === 0,
  "bounty loot: alive full, dead half, got away nothing, each mark once");

// ---------------------------------------------------------------- the server
const m = await bootGame();
const W = await makeWorld();
const { call, raw, clock, db, world } = W;
const S_ = (sec) => { clock.t += sec * 1000; };
const users = {};
async function account(n) {
  const r = await call("/api/signup", { name: n, password: "long enough 5" });
  users[n] = { name: n, token: r.token, id: db.prepare("SELECT id FROM users WHERE name = ?").get(n).id };
  world.wallet.balance(users[n].id);
  return users[n];
}
const cash = (u) => db.prepare("SELECT cash + bank AS t FROM wallets WHERE user_id = ?").get(u.id).t;
const missionRows = (u) => db.prepare("SELECT source, amount FROM ledger WHERE user_id = ? AND reason = 'mission' ORDER BY id").all(u.id);
const prizeRows = (u) => db.prepare("SELECT COUNT(*) AS n FROM ledger WHERE user_id = ? AND reason = 'prize'").get(u.id).n;
const logs = (kind) => db.prepare("SELECT COUNT(*) AS n FROM mission_log WHERE kind = ?").get(kind).n;
expect(!world.missions.allowTest, "this is the live world (no test jobs): the three are real jobs");

await guard("server", async () => {
  const X = await account("Srv_X"), Y = await account("Srv_Y");
  for (const kind of ["bounty", "holdout", "heist", "holdout-endless"]) {
    const r = await call("/api/prize", { token: X.token, kind, id: "old" + kind.replace(/\W/g, "") + "01" });
    if (r.ok) fail(`the old ${kind} prize still pays`);
  }
  ok("the old bounty, holdout and heist prizes are refused (unknown prize)");
  let st = await call("/api/mission/status", { token: X.token });
  expect(["bounty-board", "last-stand", "meridian-job"].every((id) => st.missions.some((q) => q.id === id && q.status === "ready")), "status lists the three as ready on the live world", st.missions);
  const s1 = await call("/api/mission/start", { token: X.token, id: "meridian-job" });
  expect(s1.ok, "the live world starts the Meridian Job (a real job)", s1);
  S_(30);
  let r = await call("/api/mission/finish", { token: X.token, mtoken: s1.mtoken, result: { loot: 1000 } });
  expect(!r.ok && r.retryIn > 0 && logs("too_fast") === 1, "too fast (30 s of a 90 s minimum) is refused and logged", r);
  S_(70);
  r = await call("/api/mission/finish", { token: X.token, mtoken: s1.mtoken, result: { loot: 3500 } });
  expect(!r.ok && /more loot/.test(r.error), "more than six bags is refused", r);
  r = await call("/api/mission/finish", { token: X.token, mtoken: s1.mtoken, result: { loot: 750 } });
  expect(!r.ok && /add up/.test(r.error), "loot that isn't a whole number of bags ($750) is refused", r);
  const x0 = cash(X);
  r = await call("/api/mission/finish", { token: X.token, mtoken: s1.mtoken, result: { loot: 1500 } });
  expect(r.ok && r.total === 3500 && cash(X) === x0 + 3500, "three bags: $2,000 + 3 x $500 = $3,500, paid once", r);
  r = await call("/api/mission/finish", { token: X.token, mtoken: s1.mtoken, result: { loot: 1500 } });
  expect(!r.ok && cash(X) === x0 + 3500, "a second finish with the same token is refused", r);
  // bounty: scaled by the marks (all three alive: $10,000); cheats: $0
  const s2 = await call("/api/mission/start", { token: Y.token, id: "bounty-board" });
  S_(130);
  const y0 = cash(Y);
  r = await call("/api/mission/finish", { token: Y.token, mtoken: s2.mtoken, result: { loot: 7000 } });
  expect(r.ok && r.total === 10000 && cash(Y) === y0 + 10000, "three marks alive: the plan's top bounty pay ($10,000)", r);
  const s3 = await call("/api/mission/start", { token: X.token, id: "last-stand" });
  S_(200);
  r = await call("/api/mission/finish", { token: X.token, mtoken: s3.mtoken, result: { loot: 2000, cheats: true } });
  expect(r.ok && r.total === 0 && r.cheats && cash(X) === x0 + 3500, "cheats on: the job pays $0", r);
});

// ---------------------------------------------------------------- the game
const { ui } = await import("../src/game/ctx.js");
const ACC = await import("../src/game/account.js");
const ECO = await import("../src/game/economy.js");
const A = await import("../src/game/activity.js");
const AP = await import("../src/game/activity-places.js");
const SC = await import("../src/game/00-scene.js");
const ON = await import("../src/game/23-online.js");
const BK = await import("../src/game/bank.js");
const BH = await import("../src/game/mg-bounty.js");
const HZ = await import("../src/game/mg-heist.js");
const WPm = await import("../src/game/waypoint.js");
const OB = await import("../src/game/objectives.js");
const NEWMAP = (await import("../src/game/map-mode.js")).NEWMAP;
const EN = await import("../src/game/missions/engine.js");
const eng = EN.missions, bridge = EN.minigameJobs;
const P = m["05"], LW = m["11"], LL = m["14"], CB = m["18"], WR = m["38"], S = m["35"];

const el = () => ({ style: {}, dataset: {}, innerHTML: "", textContent: "" });
ui.actHudRef = { current: el() }; ui.actBigRef = { current: el() }; ui.actResRef = { current: el() };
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
const settle = async (n = 40) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
let t = 0;
const run = (sec) => { for (let i = 0; i < Math.round(sec * 60); i++) { t += 1 / 60; clock.t += 1000 / 60; S.step(1 / 60, t); } };
const calm = () => { LW.law.stars = 0; LW.law.heat = 0; LL.clearPolice(); };
const phase = () => (A.actCur() ? A.actCur().phase : "none");
const D = () => A.actCur().ctx.data;
const putAt = (x, z) => { A.dismountNow(x, z, 0); run(0.1); };
const stand = (x, z, sec) => { for (let i = 0; i < Math.round(sec * 60); i++) { P.player.pos.x = x; P.player.pos.z = z; P.player.vel.set(0, 0, 0); run(1 / 60); } };
const toRun = () => { A.actKey("race"); run(0.6); for (let i = 0; i < 400 && phase() === "count"; i++) run(1 / 60); };
const endRun = () => { for (let i = 0; i < 20 * 60 && A.actCur(); i++) run(1 / 60); calm(); run(0.3); };
// time passes (the engine's minimum-time wait and the server's clock together), replies land
const skip = async (sec) => { for (let i = 0; i < sec; i++) { clock.t += 1000; eng.tick(1); await eng.waitSend(); } await settle(); };
const apiCalls = (p) => calls.filter((c) => c === p).length;
Object.assign(HZ.HEIST, { drill: 2, wrapT: 1 });
run(1);

// a bounty run won with marks 1 alive, 2 dead, 3 got away (the host's settled marks), as the run's owner
const BOUNTY_LOOT = 1000 + 1250;
function winBounty() {
  const d = D();
  d.paid = [[0, 2000, 1], [1, 1750, 2], [2, 0, 0]]; d.st = BH.ST.over;
  run(0.3);
}
const startBounty = () => { calm(); const bp = AP.place("bounty"); putAt(bp.x, bp.z); toRun(); };

// ---------------------------------------------------------------- guests: as before, no API call
await guard("guest", async () => {
  ACC.playAsGuest(); ECO.startEconomy(); await settle();
  calls.length = 0;
  const w0 = WR.wallet || 0;
  startBounty();
  if (phase() !== "run") { fail(`guest: the bounty didn't start (${phase()})`); return; }
  winBounty();
  const c = A.actCur();
  expect(phase() === "results" && c.res.won && (WR.wallet || 0) - w0 === 3750, "guest: BOUNTY BOARD plays as built, the marks pay into the local wallet ($2,000 + $1,750)", { phase: phase(), wallet: (WR.wallet || 0) - w0 });
  endRun();
  // the Meridian Job played for real (two bags)
  const hp = AP.place("heist"), b = BK.BANK, w1 = WR.wallet || 0;
  putAt(hp.x, hp.z); run(0.5); toRun();
  stand(b.vault.x, b.vault.z + 1.3, 3); run(2.5);
  stand(b.loot[0].x, b.loot[0].z, 0.2); stand(b.loot[1].x, b.loot[1].z, 0.2);
  const sf = D().safe; stand(sf.x, sf.z, 0.3); stand(sf.x, sf.z, 1.5);
  expect(phase() === "results" && A.actCur().res.won && (WR.wallet || 0) - w1 === 2 * HZ.HEIST.pay, "guest: the Meridian Job plays as built ($750 a bag into the local wallet)", { phase: phase(), pay: (WR.wallet || 0) - w1 });
  endRun();
  // a job taken on the board, as a guest: local only
  const r = await eng.start("bounty-board");
  const bp = AP.place("bounty"), ot = OB.objState();   // 40.6: the way to the start is the tracker's yellow route, not the purple waypoint
  expect(r.ok && r.guest && eng.current().phase === "run" && ot.on && ot.src === "mission" && ot.target && Math.hypot(ot.target[0] - bp.x, ot.target[1] - bp.z) < 1 && !WPm.WP.on, "guest: the board's Bounty Board runs for fun, the tracker shows the way to the start", { r, t: ot.target, wp: WPm.WP.on });
  startBounty(); winBounty(); await settle();
  await skip(130);
  const cur = eng.current();
  expect(cur && cur.phase === "done" && cur.result.guest && cur.result.total === 0, "guest: winning the bounty finishes the board job (no pay as a guest)", cur);
  endRun(); eng.clear();
  expect(calls.length === 0, "guests: zero API calls through all of it", calls);
});

// ---------------------------------------------------------------- signed in
let LEAD = null;
await guard("sign in", async () => {
  const su = await ACC.signUp("Lead_M", "long enough 6");
  if (!su.ok) throw new Error("sign up failed: " + JSON.stringify(su));
  await settle();
  LEAD = { name: "Lead_M", token: ACC.sessionToken(), id: db.prepare("SELECT id FROM users WHERE name = 'Lead_M'").get().id };
  world.wallet.balance(LEAD.id);
  eng.reset(); bridge.reset();
  await eng.refresh();
  expect(ECO.econ.on && !!LEAD.token, "signed in as Lead_M");
});

await guard("bounty solo", async () => {
  const c0 = cash(LEAD), starts = apiCalls("/api/mission/start");
  startBounty();
  if (phase() !== "run") { fail(`the bounty didn't start (${phase()})`); return; }
  await settle(); run(0.1); await settle();
  let cur = eng.current();
  expect(cur && cur.id === "bounty-board" && cur.phase === "run" && !cur.guest && apiCalls("/api/mission/start") === starts + 1, "signed in: starting BOUNTY BOARD at its start point reserves the job", cur);
  winBounty(); await settle(); run(0.1);
  cur = eng.current();
  expect(cur.phase === "finishing" && cur.loot === BOUNTY_LOOT && cash(LEAD) === c0, "the win reports the marks as loot and waits out the minimum time (nothing paid yet)", cur);
  await skip(125);
  cur = eng.current();
  const want = missionById("bounty-board").payout.min + BOUNTY_LOOT;
  expect(cur.phase === "done" && cur.result.total === want && cash(LEAD) === c0 + want && missionRows(LEAD).length === 1, `the server pays once: $3,000 + $${BOUNTY_LOOT} = $${want}`, { cur, cash: cash(LEAD) - c0 });
  expect(prizeRows(LEAD) === 0 && apiCalls("/api/prize") === 0, "no prize was asked for or paid");
  const again = await call("/api/mission/finish", { token: LEAD.token, mtoken: cur.mtoken, result: { loot: BOUNTY_LOOT } });
  expect(!again.ok && cash(LEAD) === c0 + want, "a second finish with the run's token is refused", again);
  endRun();
  // on cooldown: the minigame still plays, no pay
  const c1 = cash(LEAD);
  startBounty(); await settle(); run(0.1); await settle();
  expect(phase() === "run" && (!eng.current() || eng.current().phase !== "run") && apiCalls("/api/mission/start") === starts + 2, "on cooldown the minigame still starts (the server refuses the job)", eng.current());
  winBounty(); await settle(); await skip(125);
  expect(cash(LEAD) === c1 && missionRows(LEAD).length === 1 && apiCalls("/api/prize") === 0, "on cooldown a win pays nothing (no job, no prize)");
  endRun(); eng.clear();
});

await guard("bounty crew", async () => {
  S_(16 * 60);
  const MB = await account("Mate_B"), MC = await account("Mate_C");
  const net = SC.net;
  net.state = "on"; net.id = "me1"; net.host = "me1"; net.name = "Lead_M"; net.ws = { readyState: 1, send() {} };
  const peers = [["p2", "Mate_B"], ["p3", "Mate_C"], ["p4", "Ghost_Q"]];
  for (const [id, n] of peers) ON.addPeer(id, n);
  const bp = AP.place("bounty");
  calm(); putAt(bp.x, bp.z);
  for (const [id] of peers) { const p = net.peers.get(id); p.st = { m: "f", p: [bp.x + 1, 0, bp.z], h: 0, sp: 0 }; p.x = bp.x + 1; p.z = bp.z; p.y = 0; }
  A.actKey("race"); run(0.3);
  const sid = A.actCur().sid;
  for (const [id] of peers) net.peers.get(id).st.ac = [sid, 0, 0, 0, 0];
  run(0.3);
  A.actKey("race"); run(0.2);
  for (const [id] of peers) net.peers.get(id).st.ac = [sid, 1, 0, 0, 0];
  for (let i = 0; i < 400 && phase() === "count"; i++) run(1 / 60);
  for (const [id] of peers) net.peers.get(id).st.ac = [sid, 2, 0, 0, 0];
  if (phase() !== "run" || A.actCur().members.length !== 4) { fail(`the crew run didn't start (${phase()}, ${A.actCur() && A.actCur().members.length})`); return; }
  await settle(); run(0.1); await settle();
  let st = await call("/api/mission/status", { token: LEAD.token });
  const names = st.active ? st.active.crew.map((c) => c.name + ":" + c.status).join(" ") : "";
  expect(names === "Lead_M:leader Mate_B:invited Mate_C:invited", "the leader's job invites the signed-in players in the run (a name the server doesn't know is dropped)", st.active);
  // the members' games (their own engine and bridge): joining the run accepts the invite
  const member = (u) => {
    const e = EN.createMissionEngine({ post: (p, b) => call(p, b), token: () => u.token, wall: () => clock.t });
    const g = EN.createMinigameBridge({ engine: e, signedIn: () => true, sleep: () => settle(4), pollTries: 5 });
    const ctx = { sid: "crew-" + u.name, owner: false, me: u.name, members: ["me1", u.name], host: () => ({ p: { name: "Lead_M" } }) };
    return { e, g, ctx };
  };
  const b = member(MB), c = member(MC);
  const def = A.actDef("bounty");
  b.g.go(def, b.ctx); c.g.go(def, c.ctx);
  await b.g.run().pending; await c.g.run().pending;
  st = await call("/api/mission/status", { token: LEAD.token });
  expect(b.g.run().role === "member" && c.g.run().role === "member" && st.active.crew.every((q) => q.status !== "invited"), "each member's game accepts the leader's invite", st.active.crew);
  // Mate_C's run is lost (down and out): they leave the job with no share
  await c.g.end(def, c.ctx, false);
  st = await call("/api/mission/status", { token: LEAD.token });
  expect(st.active.crew.find((q) => q.name === "Mate_C").status === "left", "a member whose run is lost leaves the job", st.active.crew);
  const l0 = cash(LEAD), b0 = cash(MB), cc0 = cash(MC);
  winBounty();
  for (const [id] of peers) net.peers.get(id).st.ac = [sid, 2, 1875, id === "p3" ? 2 : 1, 0];   // the friends' games finish too (Mate_C was out)
  run(0.5); await settle(); run(0.1);
  expect(phase() === "results" && A.actCur().res.won, "the crew's bounty run is won");
  await b.g.end(def, b.ctx, true);
  await skip(125);
  const cur = eng.current();
  const total = scaleForCrew(missionById("bounty-board").payout.min + BOUNTY_LOOT, 0, 2).payout;
  expect(cur.phase === "done" && cur.result.total === total && cash(LEAD) - l0 + cash(MB) - b0 === total && Math.abs(2 * (cash(MB) - b0) - total) <= 1,
    `crew of 2: +25% ($${total}), split evenly, each share to its own account`, { cur: cur.result, lead: cash(LEAD) - l0, b: cash(MB) - b0 });
  expect(cash(MC) === cc0, "the member who left gets nothing");
  endRun(); eng.clear();
  for (const [id] of peers) ON.removePeer(id);
  net.state = "off"; net.ws = null;
  run(0.5);
});

await guard("board job", async () => {
  const c0 = cash(LEAD), starts = apiCalls("/api/mission/start");
  const r = await eng.start("meridian-job");
  const hp = AP.place("heist");
  const ot = OB.objState();   // 40.6: the tracker's yellow route, not the purple waypoint
  expect(r.ok && eng.current().phase === "run" && ot.on && ot.target && Math.hypot(ot.target[0] - hp.x, ot.target[1] - hp.z) < 1 && !WPm.WP.on, "the board's Start reserves the Meridian Job and the tracker shows the way to the Meridian Trust lot", { r, t: ot.target, wp: WPm.WP.on });
  const ref = eng.current().ref;
  const b = BK.BANK;
  calm(); putAt(hp.x, hp.z); run(0.5); toRun();
  await settle(); run(0.1); await settle();
  expect(phase() === "run" && eng.current().ref === ref && apiCalls("/api/mission/start") === starts + 1, "starting the heist at the lot picks up the board's job (no second reservation)");
  stand(b.vault.x, b.vault.z + 1.3, 3); run(2.5);
  stand(b.loot[0].x, b.loot[0].z, 0.2); stand(b.loot[1].x, b.loot[1].z, 0.2);
  const sf = D().safe; stand(sf.x, sf.z, 0.3); stand(sf.x, sf.z, 1.5);
  expect(phase() === "results" && A.actCur().res.won, "the heist is won (two bags)");
  await settle(); await skip(95);
  const cur = eng.current();
  expect(cur.phase === "done" && cur.result.total === 3000 && cash(LEAD) === c0 + 3000, "two bags: $2,000 + 2 x $500 = $3,000 through the server", { cur, paid: cash(LEAD) - c0 });
  expect(apiCalls("/api/prize") === 0 && prizeRows(LEAD) === 0, "still no prize asked for");
  endRun(); eng.clear();
});

await guard("holdout", async () => {
  if (!NEWMAP || !AP.place("holdout")) { ok("Last Stand is on the redeveloped map only: skipped here"); return; }
  const zp = AP.place("holdout");
  // a loss: the job fails (no pay, no cooldown)
  calm(); putAt(zp.x, zp.z); toRun();
  await settle(); run(0.1); await settle();
  expect(eng.current() && eng.current().id === "last-stand" && eng.current().phase === "run", "LAST STAND reserves the gang boss's job");
  D().lost = true; D().over = true; run(0.3); await settle(); await settle();
  let st = await call("/api/mission/status", { token: LEAD.token });
  expect(eng.current().phase === "failed" && !st.active && !st.cooldowns["last-stand"], "position lost: the job fails on the server (no pay, no cooldown)", { cur: eng.current(), st: st.active });
  endRun(); eng.clear();
  // a win: all 8 waves
  const c0 = cash(LEAD);
  calm(); putAt(zp.x, zp.z); toRun();
  await settle(); run(0.1); await settle();
  D().won = true; D().over = true; run(0.3); await settle();
  await skip(185);
  const cur = eng.current();
  expect(cur.phase === "done" && cur.result.total === 4000 && cash(LEAD) === c0 + 4000, "all 8 waves held: $2,000 + 8 x $250 = $4,000 through the server", { cur, paid: cash(LEAD) - c0 });
  endRun(); eng.clear();
});

await guard("cheats", async () => {
  S_(16 * 60);
  const c0 = cash(LEAD);
  CB.set_god(true);
  startBounty(); await settle(); run(0.1); await settle();
  expect(phase() === "run" && !CB.god && eng.current() && eng.current().cheated, "the cheat on when the bounty started (the activity switches it off): the job is marked");
  winBounty(); await settle(); await skip(125);
  const cur = eng.current();
  expect(cur.phase === "done" && cur.result.cheats && cur.result.total === 0 && cash(LEAD) === c0, "cheats: the job pays $0", cur && cur.result);
  endRun(); eng.clear();
});

await guard("job board", async () => {
  await eng.refresh();
  const rows = eng.missionList();
  const secs = boardSections(rows, levelsOf({}));
  const at = (c, id) => secs.find((s) => s.contact.id === c).jobs.some((j) => j.id === id);
  expect(at("bondsman", "bounty-board") && at("boss", "last-stand") && at("fixer", "meridian-job"), "the job board lists them under the bail bondsman, the gang boss and the fixer", secs.map((s) => [s.contact.id, s.jobs.map((j) => j.id + ":" + j.status)]));
  const b = rows.find((j) => j.id === "bounty-board");
  expect(b && b.status === "cooldown" && b.group === "Bounties" && b.payout === 10000 && b.payoutMin === 3000, "the bounty card shows its cooldown, section and pay", b);
});

console.log(fails ? `\n${fails} check(s) failed` : "\ncheck:mghook passed");
process.exit(fails ? 1 : 0);
