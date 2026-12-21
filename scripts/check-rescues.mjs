// Online plan 38.4 (stage 38 gate, with check:missions2): the convoy ambush, the prison break, two hostage rescues and
// the military base raid (src/game/missions/data/rescues.js, convoy.js, rescue.js, hostage.js, base-raid.js), headless
// with the real worker World in Node (worker-harness) and the real game:
//  - the data: five real jobs, each run by the activity of its own id, passing the format check, paying inside its range
//    (convoy and prison break $15,000-$35,000, crew 2-4; hostages $10,000-$25,000, crew 1-4, Rep 2-3; the base raid
//    $25,000-$50,000, crew 2-4, Rep 4); the top-up for speed and the tank's condition in whole steps;
//  - the server: each pays inside its range; too fast, too much loot, loot off its step refused; a repeat finish refused;
//    crew-only jobs refuse a solo start and pay a crew of two +25% split evenly; one crew per job at a time; the board
//    lists every job under its contact;
//  - the map: the convoy's loops follow the roads, its meeting spot and safehouse on open ground; the precinct's back
//    door, the hostage buildings, the safe zones, the tank yard's posts and the drop-off placed; the insides built
//    hidden and not solid while nobody's there;
//  - the game: guests run the convoy (shot up, the lock), the prison break (the keys), a hostage rescue and the base
//    raid with zero API calls and no pay; signed in, the convoy (a crew of two, boxed in, a blast at the doors), the
//    prison break (a crew of two, the lock cut), a hostage rescue (solo) and the base raid (a crew of two) go through
//    the 37.5 bridge and pay exactly what the server works out; the convoy reaching the lockup, every hostage dead and
//    the base raid's tank lost fail with no pay; a crew-only job alone pays nothing; no /api/prize call; the host's state
//    for friends stays small.
// Exit code 1 on any failure.   npm run check:rescues
import { bootGame } from "./headless.mjs";
import { makeWorld } from "./worker-harness.mjs";
import { checkMission, missionById, missionByMinigame } from "../src/game/missions/catalogue.js";
import { boardSections, levelsOf } from "../src/game/missions/contacts.js";
import { BASE, CONVOY, HOSTAGE, HOSTAGES, PRISON, RESCUE, RESCUES_MISSIONS, hostageLoot, rescueLoot, tankLoot } from "../src/game/missions/data/rescues.js";
import { scaleForCrew } from "../src/game/missions/crew-rules.js";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);
const expect = (c, m, info) => (c ? ok(m) : fail(m + (info !== undefined ? ": " + JSON.stringify(info) : "")));
const guard = async (name, fn) => { try { await fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };

// ---------------------------------------------------------------- the data
const IDS = [CONVOY.id, PRISON.id, ...HOSTAGES.map((h) => h.id), BASE.id];
expect(RESCUES_MISSIONS.length === 5 && RESCUES_MISSIONS.map((m) => m.id).join() === IDS.join(), "five jobs: the convoy ambush, the prison break, two hostage rescues, the base raid", RESCUES_MISSIONS.map((m) => m.id));
for (const raw of RESCUES_MISSIONS) {
  const d = missionById(raw.id);
  expect(d && !d.test && checkMission(raw).length === 0 && missionByMinigame(raw.id) === d && d.respawn > 0 && d.lootStep > 0 && d.limits.maxLoot % d.lootStep === 0 && d.payout.max === d.payout.min + d.limits.maxLoot,
    `${raw.id}: a real job run by the activity "${raw.id}", passes the format check, loot in whole $${d && d.lootStep}s`, checkMission(raw));
}
const cv = missionById(CONVOY.id), pb = missionById(PRISON.id), br = missionById(BASE.id), hs = HOSTAGES.map((h) => missionById(h.id));
for (const d of [cv, pb]) expect(d.crewOnly && d.crew.min === 2 && d.crew.max === 4 && d.minRep === 3 && d.payout.min === 15000 && d.payout.max === 35000 && ["boss", "bondsman"].includes(d.contact),
  `${d.id}: ${d.contact}, Rep 3, a crew of 2-4, $15,000-$35,000 (plan: rescue / prison break)`);
expect(hs.every((d) => !d.crewOnly && d.crew.min === 1 && d.crew.max === 4 && d.minRep >= 2 && d.minRep <= 3) && Math.min(...hs.map((d) => d.payout.min)) === 10000 && Math.max(...hs.map((d) => d.payout.max)) === 25000,
  "hostage rescues: crew 1-4, Rep 2-3, spanning exactly $10,000-$25,000", hs.map((d) => [d.id, d.contact, d.minRep, d.payout.min, d.payout.max]));
expect(br.crewOnly && br.crew.min === 2 && br.minRep === 4 && br.contact === "boss" && br.payout.min === 25000 && br.payout.max === 50000, "the base raid: the gang boss, Rep 4, a crew of 2-4, $25,000-$50,000");
expect(rescueLoot(CONVOY, 30) === 20000 && rescueLoot(CONVOY, CONVOY.fast) === 20000 && rescueLoot(CONVOY, CONVOY.slow) === 0 && rescueLoot(CONVOY, 300) % CONVOY.step === 0 && rescueLoot(CONVOY, 300) > 0 && rescueLoot(CONVOY, 300) < 20000,
  "the speed top-up: full within 150 s of the release, nothing at 480 s, whole $2,500s between", [rescueLoot(CONVOY, 300)]);
expect(tankLoot(100) === 25000 && tankLoot(59) === 10000 && tankLoot(19) === 0 && hostageLoot(HOSTAGES[0], 3) === 6000 && hostageLoot(HOSTAGES[1], 9) === 12000,
  "the tank's condition pays every 20% one $5,000 step; hostages pay so much each, never more than there are");
expect(RESCUES_MISSIONS.every((m) => !/gta|rockstar|los santos|fort zancudo|bolingbroke|merryweather|claude|anthropic|openai|codex/i.test(m.name + m.description)), "original names (no places or companies from other games, no AI names)");

// ---------------------------------------------------------------- the server
const m = await bootGame();
const Wd = await makeWorld();
const { call, raw, clock, db, world } = Wd;
const S_ = (sec) => { clock.t += sec * 1000; };
async function account(n) {
  const r = await call("/api/signup", { name: n, password: "long enough 5" });
  const u = { name: n, token: r.token, id: db.prepare("SELECT id FROM users WHERE name = ?").get(n).id };
  world.wallet.balance(u.id);
  return u;
}
let fakeN = 0;
function giveRep(u, contact, xp) {
  const ref = "fakr" + String(++fakeN).padStart(8, "0");
  db.prepare("INSERT INTO missions (ref, token_hash, mission_id, leader_id, split, started, expires, state, ended, total, result) VALUES (?, ?, 'meridian-job', ?, NULL, ?, ?, 'done', ?, 0, ?)")
    .run(ref, "h" + ref, u.id, clock.t - 9e7, clock.t - 8e7, clock.t - 8e7, JSON.stringify({ loot: 0, flags: [], cheats: false, contact, rep: xp }));
  db.prepare("INSERT INTO mission_members (ref, user_id, name, status) VALUES (?, ?, ?, 'leader')").run(ref, u.id, u.name);
}
const repAll = (u) => { giveRep(u, "boss", 3600); giveRep(u, "bondsman", 1600); giveRep(u, "broker", 1600); };
const cash = (u) => db.prepare("SELECT cash + bank AS t FROM wallets WHERE user_id = ?").get(u.id).t;
const pay = (id, loot, crew = 1) => { const d = missionById(id); return scaleForCrew(Math.round(Math.min(d.payout.max, d.payout.min + loot)), 0, crew).payout; };

await guard("server", async () => {
  const X = await account("Rs_X"), Y = await account("Rs_Y"), Z = await account("Rs_Z");
  let st = await call("/api/mission/status", { token: X.token });
  const row = (id) => st.missions.find((q) => q.id === id) || {};
  expect(IDS.every((id) => row(id).status === "locked"), "a new player: every one of these needs reputation", IDS.map((id) => [id, row(id).status, row(id).need]));
  for (const u of [X, Y, Z]) repAll(u);
  // the convoy: a crew of 2 at least
  const solo = await call("/api/mission/start", { token: X.token, id: CONVOY.id });
  expect(!solo.ok && /at least 2/.test(solo.error), "the convoy alone is refused (crew of 2-4)", solo);
  const c1 = await call("/api/mission/start", { token: X.token, id: CONVOY.id, crew: ["Rs_Y"] });
  const z1 = await call("/api/mission/start", { token: Z.token, id: CONVOY.id, crew: ["Rs_X"] });
  const ac = await call("/api/mission/accept", { token: Y.token, ref: c1.ref, accept: true });
  expect(c1.ok && ac.ok && !z1.ok, "X and Y take the convoy; nobody else can while they're on it", { c1: c1.ok, z1 });
  S_(60);
  let r = await call("/api/mission/finish", { token: X.token, mtoken: c1.mtoken, result: { loot: 10000 } });
  expect(!r.ok && r.retryIn > 0, "too fast (60 s of a 150 s minimum) is refused", r);
  S_(100);
  r = await call("/api/mission/finish", { token: X.token, mtoken: c1.mtoken, result: { loot: 22500 } });
  expect(!r.ok && /more loot/.test(r.error), "a bigger top-up than the job has is refused", r);
  r = await call("/api/mission/finish", { token: X.token, mtoken: c1.mtoken, result: { loot: 11000 } });
  expect(!r.ok && /add up/.test(r.error), "a top-up off its $2,500 steps is refused", r);
  const x0 = cash(X), y0 = cash(Y);
  r = await call("/api/mission/finish", { token: X.token, mtoken: c1.mtoken, result: { loot: 12500 } });
  const want = pay(CONVOY.id, 12500, 2);
  expect(r.ok && r.total === want && want === Math.round(27500 * 1.25) && cash(X) - x0 + cash(Y) - y0 === want && Math.abs(cash(X) - x0 - (cash(Y) - y0)) <= 1,
    `the convoy, a crew of two: ($15,000 + $12,500) x 1.25 = $${want}, half each`, r);
  const again = await call("/api/mission/finish", { token: X.token, mtoken: c1.mtoken, result: { loot: 12500 } });
  expect(!again.ok, "a second finish with the same token is refused", again);
  const z2 = await call("/api/mission/start", { token: Z.token, id: CONVOY.id, crew: ["Rs_Y"] });
  expect(!z2.ok, "the convoy isn't on the road again for a while", z2);
  // the prison break: the top of its range
  const p1 = await call("/api/mission/start", { token: Z.token, id: PRISON.id, crew: ["Rs_Y"] });
  await call("/api/mission/accept", { token: Y.token, ref: p1.ref, accept: true });
  S_(PRISON.minTime + 5);
  r = await call("/api/mission/finish", { token: Z.token, mtoken: p1.mtoken, result: { loot: 20000 } });
  expect(p1.ok && r.ok && r.total === Math.round(35000 * 1.25), "the prison break, the full top-up, a crew of two: $35,000 x 1.25", r);
  // hostages: solo is fine
  const h1 = await call("/api/mission/start", { token: X.token, id: HOSTAGES[0].id });
  S_(HOSTAGE.minTime + 2);
  r = await call("/api/mission/finish", { token: X.token, mtoken: h1.mtoken, result: { loot: 2500 } });
  expect(!r.ok && /add up/.test(r.error), "a hostage rescue: loot off its $2,000 a hostage is refused", r);
  r = await call("/api/mission/finish", { token: X.token, mtoken: h1.mtoken, result: { loot: 6000 } });
  expect(h1.ok && r.ok && r.total === 16000, "the walk-up, three hostages saved alone: $10,000 + 3 x $2,000 = $16,000", r);
  const h2 = await call("/api/mission/start", { token: Z.token, id: HOSTAGES[1].id });
  S_(HOSTAGE.minTime + 2);
  r = await call("/api/mission/finish", { token: Z.token, mtoken: h2.mtoken, result: { loot: 15000 } });
  expect(!r.ok && /more loot/.test(r.error), "the offices: more hostages than there are is refused", r);
  r = await call("/api/mission/finish", { token: Z.token, mtoken: h2.mtoken, result: { loot: 12000 } });
  expect(h2.ok && r.ok && r.total === 25000, "the offices, all four saved: $13,000 + 4 x $3,000 = $25,000", r);
  // the base raid
  const b0 = await call("/api/mission/start", { token: Y.token, id: BASE.id });
  expect(!b0.ok && /at least 2/.test(b0.error), "the base raid alone is refused", b0);
  const b1 = await call("/api/mission/start", { token: Y.token, id: BASE.id, crew: ["Rs_X"] });
  await call("/api/mission/accept", { token: X.token, ref: b1.ref, accept: true });
  S_(BASE.minTime + 5);
  r = await call("/api/mission/finish", { token: Y.token, mtoken: b1.mtoken, result: { loot: 7000 } });
  expect(!r.ok && /add up/.test(r.error), "the base raid: a condition off its $5,000 steps is refused", r);
  r = await call("/api/mission/finish", { token: Y.token, mtoken: b1.mtoken, result: { loot: 25000 } });
  expect(b1.ok && r.ok && r.total === Math.round(50000 * 1.25), "the base raid, a tank in perfect shape, a crew of two: $50,000 x 1.25", r);
  // the board
  st = await call("/api/mission/status", { token: Z.token });
  const levels = levelsOf(Object.fromEntries(Object.entries(st.rep).map(([k, v]) => [k, v.xp])));
  const rows = st.missions.map((q) => ({ ...missionById(q.id), status: q.status }));
  const sec = Object.fromEntries(boardSections(rows, levels).map((s) => [s.contact.id, s.jobs.map((j) => j.id)]));
  expect(sec.boss.includes(CONVOY.id) && sec.boss.includes(BASE.id) && sec.bondsman.includes(PRISON.id) && sec.bondsman.includes(HOSTAGES[0].id) && sec.broker.includes(HOSTAGES[1].id),
    "the job board lists the convoy and the base raid under the gang boss, the prison break and the walk-up under the bondsman, the offices under the broker", sec);
});

// ---------------------------------------------------------------- the game
const { ui } = await import("../src/game/ctx.js");
const ACC = await import("../src/game/account.js");
const ECO = await import("../src/game/economy.js");
const A = await import("../src/game/activity.js");
const AP = await import("../src/game/activity-places.js");
const EN = await import("../src/game/missions/engine.js");
const V = await import("../src/game/04-vehicles.js");
const T7 = await import("../src/game/07-traffic.js");
const DX = await import("../src/game/10-damage-explosions.js");
const CL = await import("../src/game/01-city-layout.js");
const RN = await import("../src/game/road-net.js");
const { openDry } = await import("../src/game/mg-bounty.js");
const eng = EN.missions;
const P = m["05"], LW = m["11"], LL = m["14"], CB = m["18"], WR = m["38"], S = m["35"];
const { NEWMAP } = await import("../src/game/map-mode.js");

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
const calm = () => { LW.law.stars = 0; LW.law.heat = 0; LW.law.reports.length = 0; LL.clearPolice(); };
const phase = () => (A.actCur() ? A.actCur().phase : "none");
const D = () => A.actCur().ctx.data;
const HS = () => D().S;
const putAt = (x, z) => { A.dismountNow(x, z, 0); run(0.05); };
const stand = (x, z, sec, h) => { for (let i = 0; i < Math.max(1, Math.round(sec * 60)); i++) { P.player.pos.x = x; P.player.pos.z = z; P.player.vel.set(0, 0, 0); if (h != null) P.player.heading = h; t += 1 / 60; clock.t += 1000 / 60; S.step(1 / 60, t); } };
const use = () => A.actKey("use");
const hold = (x, z, sec) => { stand(x, z, 0.05); use(); if (sec > 0) stand(x, z, Math.max(0.05, sec - 0.1)); run(0.4); };
const skip = async (sec) => { for (let i = 0; i < sec; i++) { clock.t += 1000; eng.tick(1); await eng.waitSend(); } await settle(); };
const apiCalls = (p) => calls.filter((c) => c === p).length;
const atStart = (id) => { const p = AP.place(id); putAt(p.x, p.z); };
const toRun = (seed = null) => {
  const R = Math.random;
  if (seed != null) Math.random = () => (seed + 0.5) / 1e6;
  try { A.actKey("race"); } finally { Math.random = R; }
  run(0.6); for (let i = 0; i < 600 && phase() === "count"; i++) run(1 / 60);
};
const endRun = () => { for (let i = 0; i < 15 * 60 && A.actCur(); i++) run(1 / 60); calm(); run(0.2); };
const heal = () => { CB.pl.hp = 100; CB.pl.armor = 100; };
const killGuards = () => { for (const p of (D().sq && D().sq.peds) || []) p.hp = 0; run(0.2); };
const sedan = (x, z, h = 0) => { const c = V.buildFromTraffic(T7.TTYPES.find((q) => q.name === "sedan"), 0x335577); c.origin = "street"; c.pos.set(x, 0, z); c.heading = h; c.vel.set(0, 0, 0); if (!V.vehicles.includes(c)) V.vehicles.push(c); return c; };
const drive = (c) => { V.set_car(c); P.session.mode = "drive"; };
const outOf = (c) => { A.dismountNow(c.pos.x + 3, c.pos.z + 3, 0); V.set_car(V.ownCar); try { V.disposeVehicle(c); } catch { /* gone */ } run(0.05); };
const carTo = (c, x, z, sec = 0.6) => { for (let i = 0; i < Math.round(sec * 60); i++) { c.pos.set(x, c.pos.y, z); c.vel.set(0, 0, 0); run(1 / 60); } };
// walk toward (x, z) at a pace the followers keep up with
const walkTo = (x, z, pace = 3) => {
  const p0 = { x: P.player.pos.x, z: P.player.pos.z }, L = Math.hypot(x - p0.x, z - p0.z), n = Math.ceil(L / pace);
  for (let k = 1; k <= n; k++) { const f = k / n; stand(p0.x + (x - p0.x) * f, p0.z + (z - p0.z) * f, 1); heal(); }
};
run(1); await settle(); run(0.2); await settle(); run(0.2); await settle(); run(0.2); await settle(); run(0.2);

if (!NEWMAP) { console.log("the 38.4 jobs are on the redeveloped map only: nothing more to check here"); process.exit(fails ? 1 : 0); }
const RS = await import("../src/game/missions/rescue.js");
const CV = await import("../src/game/missions/convoy.js");
const HG = await import("../src/game/missions/hostage.js");
const BR = await import("../src/game/missions/base-raid.js");
const TY = await import("../src/game/tank-yard.js");

// ---------------------------------------------------------------- the map
const solidAt = (x, z, pad) => CL.nearColliders(x, z, pad + 1).some((c) => !c.off && c.h > 0.5 && !(c.y0 > 1.7) && x > c.x0 - pad && x < c.x1 + pad && z > c.z0 - pad && z < c.z1 + pad);
await guard("map", async () => {
  for (const id of IDS) expect(A.actDef(id) && AP.place(id) && !A.actDef(id).canStart(), `${id}: an activity with its start circle on the map`);
  CONVOY.loops.forEach((_, li) => {
    const lp = CV.convoyLoop(li);
    let worst = 0, off = 0;
    if (lp) for (let i = 1; i < lp.path.length - 1; i++) {
      const P0 = lp.path[i - 1], P1 = lp.path[i], P2 = lp.path[i + 1];
      let d = Math.abs(Math.atan2(P2[0] - P1[0], P2[1] - P1[1]) - Math.atan2(P1[0] - P0[0], P1[1] - P0[1]));
      if (d > Math.PI) d = Math.PI * 2 - d;
      worst = Math.max(worst, d);
      const q = RN.nearestRoad(P1[0], P1[1], 30);
      if (!q || q.d > RN.NET.edges[q.e].w / 2 + 1) off++;
    }
    expect(lp && lp.len > 300 && lp.len < 1200 && worst < 2.5 && off === 0, `the convoy's loop ${li}: ${lp ? Math.round(lp.len) : 0} m on the roads, in its lane, no U-turn`, { off, worst });
  });
  const cs = CV.convoySpots(), mq = RN.nearestRoad(cs.meet.x, cs.meet.z, 40), sq = RN.nearestRoad(cs.safe.x, cs.safe.z, 40);
  expect(openDry(cs.meet.x, cs.meet.z, 2.5) && (!mq || mq.d > 6) && openDry(cs.safe.x, cs.safe.z, 2.5) && sq && sq.d < 14 && Math.hypot(cs.safe.x - cs.meet.x, cs.safe.z - cs.meet.z) > 120,
    "the convoy: the meeting spot on open ground off the road; the safehouse on open ground by a road, well away", cs);
  const pp = RS.prisonPlace(), pq = RN.nearestRoad(pp.safe.x, pp.safe.z, 40);
  expect(openDry(pp.start.x, pp.start.z, 1.2) && Math.hypot(pp.start.x - RS.siteXZ("precinct")[0], pp.start.z - RS.siteXZ("precinct")[1]) < 60 && openDry(pp.safe.x, pp.safe.z, 2.5) && pq && pq.d < 14 && Math.hypot(pp.safe.x - pp.start.x, pp.safe.z - pp.start.z) > 120,
    "the prison break: the back door by the precinct on open ground; the safehouse well away by a road", { start: pp.start, safe: pp.safe });
  const room = RS.buildRoom(pp.R);
  expect(room && room.meshes.length > 0 && pp.R.cols.length === pp.R.solids.length && pp.R.cols.every((c) => c.off) && !room.group.visible && pp.R.origin.y >= RESCUE.skyY,
    `the cells are built (${room.meshes.length} meshes, ${pp.R.cols.length} solids) high above the precinct, hidden and not solid while nobody's there`);
  for (const H of HG.hostagePlaces()) {
    const q = RN.nearestRoad(H.safe.x, H.safe.z, 30), far = Math.hypot(H.safe.x - H.start.x, H.safe.z - H.start.z);
    const building = CL.nearColliders(H.lot.x, H.lot.z, 4).some((c) => !c.off && c.h > 3);
    expect(building && !solidAt(H.door.x, H.door.z, 0.3) && openDry(H.start.x, H.start.z, 0.6) && openDry(H.safe.x, H.safe.z, 2.5) && q && q.d < 14 && far > 60,
      `${H.def.id}: its building stands there; the door and start circle on open ground; the safe zone ${Math.round(far)} m off on open ground by a road`, { door: H.door, start: H.start, safe: H.safe });
    const hr = RS.buildRoom(H.R);
    expect(hr && H.R.cols.every((c) => c.off) && !hr.group.visible && H.R.origin.y >= RESCUE.skyY && H.R.origin.y !== pp.R.origin.y,
      `${H.def.id}: the inside is built high above its lot (its own height), hidden and not solid`);
  }
  const bs = BR.baseSpots(), dq = RN.nearestRoad(bs.drop.x, bs.drop.z, 40);
  expect(bs && TY.YARD && Math.hypot(bs.yard.x - TY.YARD.x, bs.yard.z - TY.YARD.z) < 1 && bs.posts.length === 6 && bs.posts.every((p) => Math.hypot(p.x - bs.yard.x, p.z - bs.yard.z) < BR.BR.zoneR) &&
    openDry(bs.meet.x, bs.meet.z, 2) && Math.hypot(bs.meet.x - bs.yard.x, bs.meet.z - bs.yard.z) > 60 && openDry(bs.drop.x, bs.drop.z, 4) && dq && dq.d < 16 && Math.hypot(bs.drop.x - bs.yard.x, bs.drop.z - bs.yard.z) > 200,
  "the base raid: the soldiers' posts round the tank yard; the meeting spot and the drop-off on open ground, the drop-off 200+ m off by a road", { meet: bs.meet, drop: bs.drop });
});

// ---------------------------------------------------------------- guests: for fun, no API call, no pay
const shootVan = (n = 30) => { const v = D().v; for (let i = 0; i < n && !HS().stop; i++) { DX.damageVehicle(v, 34 * 0.04, v.pos.x + 1, v.pos.z, true); run(0.1); } };
const netSize = () => JSON.stringify(A.actCur().def.hostNet(A.actCur().ctx)).length;
await guard("guest convoy", async () => {
  ACC.playAsGuest(); ECO.startEconomy(); await settle();
  calls.length = 0;
  const w0 = WR.wallet || 0;
  calm(); atStart(CONVOY.id); toRun(0);
  if (phase() !== "run") { fail(`guest: the convoy job didn't start (${phase()})`); return; }
  const v = D().v, e = D().e, p0 = v.pos.clone();
  let far = 0;
  for (let i = 0; i < 40 && far < 25; i++) { run(0.5); far = Math.max(far, v.pos.distanceTo(p0)); }
  const gapF = Math.hypot(e[0].pos.x - v.pos.x, e[0].pos.z - v.pos.z), gapB = Math.hypot(e[1].pos.x - v.pos.x, e[1].pos.z - v.pos.z);
  expect(V.vehicles.includes(v) && v.noEnter && far >= 25 && !HS().stop && e.length === 2 && e.every((q) => q.kind === "police" && q.noEnter) && Math.abs(gapF - CONVOY.gap) < 3 && Math.abs(gapB - CONVOY.gap) < 3,
    "guest: the prisoner van drives its loop with a cruiser in front and one behind (nobody can get in)", { moved: far, gapF, gapB });
  LL.clearPolice(); run(0.1);
  expect(V.vehicles.includes(e[0]) && V.vehicles.includes(e[1]), "the escorts aren't pursuit cars: clearing the police leaves them");
  expect(netSize() < 1500, `the host's state for friends stays small (${netSize()} bytes)`);
  putAt(v.pos.x + 40, v.pos.z); heal();
  shootVan();
  expect(HS().stop && /SHOT/.test(HS().why) && D().sq && D().sq.peds.length === 5 && LW.law.stars >= CONVOY.stars, `guest: shot up (bullets x${CONVOY.shotMul}), the convoy stops; 5 officers get out; 3 stars`, { stop: HS().stop, eng: HS().eng, n: D().sq && D().sq.peds.length, stars: LW.law.stars });
  killGuards(); heal(); run(1); heal();
  const sx = v.pos.x, sz = v.pos.z;
  run(1.5);
  expect(Math.hypot(v.pos.x - sx, v.pos.z - sz) < 0.5 && v.health >= CONVOY.floor && !v.wreck, "stopped, it stays put and never burns");
  const b = (await import("../src/game/missions/armored-truck.js")).backOf(v);
  hold(b.x, b.z, 0.8);
  expect(!HS().open, "let go of the lock too soon: the doors hold");
  hold(b.x, b.z, CONVOY.lockSec + 0.2);
  const f = HS().fl[0];
  expect(HS().open && f.st === "free" && f.f === A.actCur().ctx.me && D().fp[0] && D().fp[0].state === "mg", "E at the back 2 s: the lock breaks; the prisoner comes out and follows me (a borrowed street ped)", f);
  stand(b.x + 6, b.z, 3); heal();
  expect(Math.hypot(HS().fl[0].x - P.player.pos.x, HS().fl[0].z - P.player.pos.z) < 3, "he keeps up with me on foot", HS().fl[0]);
  calm(); const c = sedan(P.player.pos.x + 2.5, P.player.pos.z); drive(c); run(0.5);
  expect(HS().fl[0].st === "car" && !D().fp[0], "I drive up: he gets in the car", HS().fl[0]);
  LW.law.stars = 2; const sp = D().sp;
  carTo(c, sp.safe.x, sp.safe.z, 0.6);
  expect(!HS().won && HS().st === "cops", "at the safehouse with stars: not yet (lose the cops)", HS().st);
  calm(); carTo(c, sp.safe.x, sp.safe.z, 0.6);
  expect(phase() === "results" && A.actCur().res.won && HS().loot === 20000 && (WR.wallet || 0) === w0, "guest: no stars at the safehouse: broken out (the full top-up, quick), nothing paid", { phase: phase(), loot: HS() && HS().loot });
  outOf(c); endRun();
  expect(!V.vehicles.includes(v) && !V.vehicles.includes(e[0]) && !V.vehicles.includes(e[1]), "the convoy is gone once the run is over");
});

await guard("guest prison break", async () => {
  const PP = RS.prisonPlace(), R = PP.R;
  calm(); atStart(PRISON.id); toRun();
  expect(phase() === "run" && D().sq && D().sq.peds.length === PRISON.officers && R.room.group.visible && R.cols.every((c) => !c.off) && R.cdoorCol && !R.cdoorCol.off, `guest: the prison break starts; ${PRISON.officers} officers inside; the cells are up and solid`, phase());
  hold(PP.start.x, PP.start.z, 0);
  expect(D().in === 1 && Math.abs(P.player.pos.y - R.origin.y) < 0.1, "E at the back door: in the holding cells");
  const k = RS.roomW(R, RS.PB.keys[0], RS.PB.keys[1]), cu = RS.roomW(R, RS.PB.cellUse[0], RS.PB.cellUse[1]);
  hold(k.x, k.z, PRISON.keySec + 0.2); heal();
  expect(HS().keys === 1 && !HS().al && D().sq.peds.reduce((s, p) => s + (p.mgFired || 0), 0) === 0, "the keys from the front desk, quietly: the officers stand by");
  hold(cu.x, cu.z, RS.PB.unlockSec + 0.2); heal();
  expect(HS().open === 1 && !HS().al && R.cdoorCol.off && HS().fl[0].st === "free" && HS().fl[0].in === 1, "unlock the cell: it opens (no alarm), the client follows me", HS().fl[0]);
  const di = RS.roomDoorIn(R);
  walkTo(di.x, di.z, 2); hold(di.x, di.z, 0); run(0.3);
  expect(!D().in && HS().fl[0].in === 0 && Math.hypot(HS().fl[0].x - R.out.x, HS().fl[0].z - R.out.z) < 3 && LW.law.stars >= PRISON.stars, "out the door: the client comes out with me; the break is found out (3 stars)", { f: HS().fl[0], stars: LW.law.stars });
  calm(); const c = sedan(P.player.pos.x + 2.5, P.player.pos.z); drive(c); run(0.5);
  expect(HS().fl[0].st === "car", "they get in my car");
  calm(); carTo(c, PP.safe.x, PP.safe.z, 1);
  expect(phase() === "results" && A.actCur().res.won && HS().loot > 0, "guest: the client at the safehouse with no stars: broken out, nothing paid", { phase: phase(), loot: HS() && HS().loot });
  outOf(c); endRun();
  expect(!R.room.group.visible && R.cols.every((c2) => c2.off), "the cells are hidden and not solid again once it's over");
});

await guard("guest hostages", async () => {
  const H = HG.hostageOf(HOSTAGES[0].id), R = H.R;
  calm(); atStart(H.def.id); toRun();
  expect(phase() === "run" && D().sq && D().sq.peds.length === H.def.guards && HS().fl.length === 4 && HS().fl.every((f) => f.st === "held"), `guest: the walk-up starts; ${H.def.guards} kidnappers, 4 hostages tied`);
  hold(H.door.x, H.door.z, 0);
  expect(D().in === 1 && HS().entered === 1, "E at the door: inside");
  for (let i = 0; i < 90; i++) { run(1 / 60); heal(); }
  expect(D().sq.peds.reduce((s, p) => s + (p.mgFired || 0), 0) > 0, "the kidnappers shoot whoever comes in");
  for (let i = 0; i < (HOSTAGE.execFirst + 1) * 60 && HS().dead === 0; i++) { run(1 / 60); heal(); }
  expect(HS().dead === 1 && HS().fl.filter((f) => f.st === "dead").length === 1, `${HOSTAGE.execFirst} s in with the kidnappers standing: they shoot a hostage`, { dead: HS().dead });
  killGuards();
  const held = HS().fl.map((f, i) => [f, i]).filter(([f]) => f.st === "held");
  for (const [f] of held) { hold(f.x, f.z + 0.6, HOSTAGE.freeSec + 0.2); heal(); }
  expect(HS().fl.filter((f) => f.st === "free").length === 3, "the other three cut loose (E): they follow me", HS().fl.map((f) => f.st));
  for (let i = 0; i < (HOSTAGE.exec + 2) * 60; i++) run(1 / 60);
  expect(HS().dead === 1, "the kidnappers down: no more hostages shot");
  const di = RS.roomDoorIn(R);
  walkTo(di.x, di.z, 2); hold(di.x, di.z, 0); run(0.5);
  expect(!D().in && HS().fl.filter((f) => f.st === "free" && !f.in).length === 3, "out the door: the three come out with me", HS().fl);
  calm(); walkTo(H.safe.x, H.safe.z, 3); stand(H.safe.x, H.safe.z, 4); run(1);
  expect(phase() === "results" && A.actCur().res.won && HS().saved === 3 && HS().loot === 3 * H.def.per, "guest: walked to the safe zone, three saved (one dead): done, nothing paid", { phase: phase(), S: HS() && { saved: HS().saved, dead: HS().dead, fl: HS().fl.map((f) => f.st) } });
  endRun();
});

await guard("guest base raid", async () => {
  const B = BR.baseSpots();
  calm(); atStart(BASE.id); toRun();
  expect(phase() === "run" && D().sq && D().sq.peds.length === BASE.soldiers && !HS().al, `guest: the base raid starts; ${BASE.soldiers} soldiers hold the yard, no alarm yet`);
  putAt(B.yard.x - 30, B.yard.z + 40); run(1); heal();
  expect(!HS().al, "out past their sight: still quiet");
  putAt(B.yard.x, B.yard.z + 12); run(0.5); heal();
  expect(HS().al === 1 && LW.law.stars >= BASE.alarmStars, "in the yard, seen: the alarm, 3 stars", { al: HS().al, stars: LW.law.stars });
  killGuards(); heal(); run(2.5);
  const tank = TY.YARD.bays.map((b) => b.v).find((q) => q && !q.wreck);
  expect(!!tank, "a tank stands in the bays");
  A.seatNow(tank); run(0.5);
  expect(HS().took === 1 && LW.law.stars >= BASE.tankStars, "in a tank: taken, the army comes (5 stars)", { took: HS().took, stars: LW.law.stars });
  tank.health = 78;
  for (let i = 0; i < 60; i++) { tank.pos.set(B.drop.x, tank.pos.y, B.drop.z); tank.vel.set(0, 0, 0); tank.health = 78; run(1 / 60); }
  expect(phase() === "results" && A.actCur().res.won && HS().loot === 15000 && LW.law.stars === 0, "guest: the tank (78%) and the crew at the drop-off: delivered ($15,000 for its condition), the stars gone, nothing paid", { phase: phase(), loot: HS() && HS().loot, stars: LW.law.stars });
  A.dismountNow(B.drop.x + 6, B.drop.z, 0); V.set_car(V.ownCar); run(0.2);
  endRun();
  expect(calls.length === 0, "guests: zero API calls through all of it", calls);
});

// ---------------------------------------------------------------- signed in
let LEAD = null, MATE = null;
await guard("sign in", async () => {
  const su = await ACC.signUp("Lead_S", "long enough 6");
  if (!su.ok) throw new Error("sign up failed: " + JSON.stringify(su));
  await settle();
  LEAD = { name: "Lead_S", token: ACC.sessionToken(), id: db.prepare("SELECT id FROM users WHERE name = 'Lead_S'").get().id };
  world.wallet.balance(LEAD.id);
  MATE = await account("Mate_S");
  repAll(LEAD); repAll(MATE);
  EN.missions.reset(); EN.minigameJobs.reset();
  S_(60 * 60);
  await eng.refresh();
  const list = eng.missionList();
  expect(ECO.econ.on && IDS.every((id) => list.some((j) => j.id === id && j.status === "ready")), "signed in as Lead_S (Rep 3-4): all five jobs are on the board, ready", list.filter((j) => IDS.includes(j.id)).map((j) => [j.id, j.status]));
});
async function crewJob(id) {
  const s = await eng.start(id, { crew: ["Mate_S"] });
  const inv = ((await call("/api/mission/status", { token: MATE.token })).invites || []).find((q) => q.id === id);
  const ac = inv && (await call("/api/mission/accept", { token: MATE.token, ref: inv.ref, accept: true }));
  return !!(s && s.ok && ac && ac.ok);
}
const paid = async (min, want, l0, m0, label) => {
  await settle(); await skip(min + 5);
  const cur = eng.current();
  expect(cur && cur.phase === "done" && cur.result.total === want && cash(LEAD) - l0 + (m0 == null ? 0 : cash(MATE) - m0) === want && (m0 == null || cash(MATE) > m0),
    label, { r: cur && cur.result, lead: cash(LEAD) - l0, mate: m0 == null ? 0 : cash(MATE) - m0 });
};

await guard("convoy crew of two", async () => {
  const l0 = cash(LEAD), m0 = cash(MATE);
  expect(await crewJob(CONVOY.id), "the convoy taken on the board with a crew of two (Mate_S accepts)");
  calm(); atStart(CONVOY.id); toRun(1);
  await settle(); run(0.1); await settle();
  expect(phase() === "run" && eng.current() && eng.current().id === CONVOY.id && EN.minigameJobs.run() && EN.minigameJobs.run().role === "leader", "the run carries the crew job");
  const v = D().v, lead = D().e[0];
  run(3);
  // box it in: my car across the lead cruiser's nose
  const fx = Math.sin(lead.heading), fz = Math.cos(lead.heading);
  const c = sedan(lead.pos.x + fx * (lead.halfL + 3.5), lead.pos.z + fz * (lead.halfL + 3.5), lead.heading + Math.PI / 2); drive(c);
  for (let i = 0; i < 8 * 60 && !HS().stop; i++) { c.vel.set(0, 0, 0); run(1 / 60); heal(); }
  expect(HS().stop && /BOXED/.test(HS().why), "a car parked across the convoy's nose: boxed in, it stops", { stop: HS().stop, why: HS().why });
  outOf(c); killGuards(); heal();
  const b = (await import("../src/game/missions/armored-truck.js")).backOf(v);
  DX.explodeAt(b.x - Math.sin(v.heading) * 1.5, b.z - Math.cos(v.heading) * 1.5, 1, null, true); run(0.1); heal();
  expect(HS().open === 1 && !v.wreck && HS().fl[0].st === "free", "a grenade at the stopped van's back: the doors blow, the prisoner comes out (the van stays)", { open: HS().open });
  putAt(HS().fl[0].x + 2, HS().fl[0].z); run(0.3);
  if (HS().fl[0].f !== A.actCur().ctx.me) hold(HS().fl[0].x, HS().fl[0].z + 0.5, 0);
  expect(HS().fl[0].f === A.actCur().ctx.me, "he follows me");
  for (let i = 0; i < 200; i++) { run(1); calm(); heal(); }   // (a slow getaway: part of the top-up gone)
  calm(); const c2 = sedan(P.player.pos.x + 2.5, P.player.pos.z); drive(c2); run(0.5);
  calm(); carTo(c2, D().sp.safe.x, D().sp.safe.z, 1);
  const loot = HS() && HS().loot;
  expect(phase() === "results" && A.actCur().res.won && loot > 0 && loot < 20000 && loot % 2500 === 0, `delivered after ~200 s: part of the top-up ($${loot})`, { phase: phase(), loot });
  await paid(CONVOY.minTime, Math.round((CONVOY.fee + loot) * 1.25), l0, m0, `the server pays ($15,000 + $${loot}) x 1.25, split with Mate_S`);
  outOf(c2); endRun(); eng.clear();
});

await guard("prison break crew of two", async () => {
  const PP = RS.prisonPlace(), R = PP.R, l0 = cash(LEAD), m0 = cash(MATE);
  expect(await crewJob(PRISON.id), "the prison break taken with a crew of two");
  calm(); atStart(PRISON.id); toRun();
  await settle(); run(0.1); await settle();
  expect(phase() === "run" && eng.current() && eng.current().id === PRISON.id && D().sq.peds.length === PRISON.officers, `the run carries the job; ${PRISON.officers} officers (one more for each other player in the run)`);
  hold(PP.start.x, PP.start.z, 0);
  const cu = RS.roomW(R, RS.PB.cellUse[0], RS.PB.cellUse[1]);
  hold(cu.x, cu.z, 1); heal();
  expect(HS().al === 1, "cutting the lock is loud from its first second: the alarm");
  for (let i = 0; i < PRISON.cutSec * 60 && !HS().open; i++) { stand(cu.x, cu.z, 1 / 60); heal(); }
  run(0.2); heal();
  expect(HS().open === 1 && D().sq.peds.reduce((s, p) => s + (p.mgFired || 0), 0) > 0, `${PRISON.cutSec} s on the lock: the cell is open; the officers shoot`);
  killGuards();
  const di = RS.roomDoorIn(R);
  walkTo(di.x, di.z, 2); hold(di.x, di.z, 0); run(0.3);
  calm(); const c = sedan(P.player.pos.x + 2.5, P.player.pos.z); drive(c); run(0.5);
  calm(); carTo(c, PP.safe.x, PP.safe.z, 1);
  const loot = HS() && HS().loot;
  expect(phase() === "results" && A.actCur().res.won && loot === 20000, "the client at the safehouse quickly: the full top-up", { phase: phase(), loot });
  await paid(PRISON.minTime, Math.round(35000 * 1.25), l0, m0, "the server pays $35,000 x 1.25, split with Mate_S");
  outOf(c); endRun(); eng.clear();
});

await guard("hostages solo", async () => {
  const H = HG.hostageOf(HOSTAGES[1].id), R = H.R, l0 = cash(LEAD);
  calm(); atStart(H.def.id); toRun();
  await settle(); run(0.1); await settle();
  expect(phase() === "run" && eng.current() && eng.current().id === H.def.id, "the offices: the run at the door reserves the job (solo is fine)");
  hold(H.door.x, H.door.z, 0); heal();
  killGuards();
  for (const f of HS().fl.filter((q) => q.st === "held")) { hold(f.x, f.z + 0.6, HOSTAGE.freeSec + 0.2); heal(); }
  const di = RS.roomDoorIn(R);
  walkTo(di.x, di.z, 2); hold(di.x, di.z, 0); run(0.5);
  expect(HS().fl.every((f) => f.st === "free" && !f.in), "all four free and out with me", HS().fl.map((f) => f.st + f.in));
  calm(); const c = sedan(P.player.pos.x + 2, P.player.pos.z); drive(c); run(0.6);
  expect(HS().fl.filter((f) => f.st === "car").length === 3 && HS().fl.filter((f) => f.st === "free").length === 1, "three get in the car; the fourth waits (three a car)", HS().fl.map((f) => f.st));
  calm(); carTo(c, H.safe.x, H.safe.z, 1);
  expect(HS().saved === 3 && !HS().won, "three at the safe zone: saved; the job waits for the fourth", { saved: HS().saved });
  const last = HS().fl.find((f) => f.st === "free");
  carTo(c, last.x + 3, last.z, 0.8);
  carTo(c, H.safe.x, H.safe.z, 1);
  expect(phase() === "results" && A.actCur().res.won && HS().saved === 4 && HS().loot === 4 * H.def.per, "back for the fourth: all four saved", { phase: phase(), saved: HS() && HS().saved });
  await paid(HOSTAGE.minTime, H.def.fee + 4 * H.def.per, l0, null, `the server pays $${H.def.fee} + 4 x $${H.def.per} = $${H.def.fee + 4 * H.def.per}`);
  outOf(c); endRun(); eng.clear();
});

await guard("base raid crew of two", async () => {
  const B = BR.baseSpots(), l0 = cash(LEAD), m0 = cash(MATE);
  expect(await crewJob(BASE.id), "the base raid taken with a crew of two");
  S_(120);   // (the yard's bays refill)
  calm(); atStart(BASE.id); toRun();
  await settle(); run(0.1); await settle();
  expect(phase() === "run" && eng.current() && eng.current().id === BASE.id && D().sq.peds.length === BASE.soldiers, "the run carries the job; the soldiers hold the yard");
  for (let i = 0; i < 6 * 60 && !TY.YARD.bays.some((b) => b.v && !b.v.wreck); i++) run(1 / 60);
  putAt(B.yard.x, B.yard.z + 12); run(0.5); killGuards(); heal(); run(1);
  const tank = TY.YARD.bays.map((b) => b.v).find((q) => q && !q.wreck);
  A.seatNow(tank); run(0.5);
  for (let i = 0; i < 60; i++) { tank.pos.set(B.drop.x, tank.pos.y, B.drop.z); tank.vel.set(0, 0, 0); tank.health = 100; run(1 / 60); }
  expect(phase() === "results" && A.actCur().res.won && HS().loot === 25000, "the tank (untouched) at the drop-off with the crew: $25,000 for its condition", { phase: phase(), loot: HS() && HS().loot });
  await paid(BASE.minTime, Math.round(50000 * 1.25), l0, m0, "the server pays $50,000 x 1.25, split with Mate_S");
  A.dismountNow(B.drop.x + 6, B.drop.z, 0); V.set_car(V.ownCar); run(0.2);
  endRun(); eng.clear();
});

await guard("fails", async () => {
  const l0 = cash(LEAD), n0 = apiCalls("/api/mission/start");
  // the convoy alone: the server refuses the job, it's for fun; and it gets to the lockup
  S_(CONVOY.respawn * 60 + 5);
  calm(); atStart(CONVOY.id); toRun(2);
  await settle(); run(0.1); await settle();
  expect(phase() === "run" && apiCalls("/api/mission/start") === n0 + 1 && !(eng.current() && eng.current().phase === "run"), "the convoy alone: the server refuses the job (crew of 2), the run is just for fun");
  HS().ht = CONVOY.dropSec - 0.5; run(1);
  expect(phase() === "results" && !A.actCur().res.won, "seven minutes on its rounds: the convoy gets to the lockup, the job fails", phase());
  endRun(); eng.clear();
  // every hostage dead
  S_(HOSTAGE.respawn * 60 + 5);
  const H = HG.hostageOf(HOSTAGES[0].id);
  calm(); atStart(H.def.id); toRun(); await settle(); run(0.1); await settle();
  hold(H.door.x, H.door.z, 0);
  for (let i = 0; i < (HOSTAGE.execFirst + 3 * HOSTAGE.exec + 2) * 60 && phase() === "run"; i++) { run(1 / 60); heal(); }
  expect(phase() === "results" && !A.actCur().res.won && HS().dead === 4, "nobody cut loose and the kidnappers standing: every hostage shot, the job fails", { phase: phase(), dead: HS() && HS().dead });
  endRun(); await settle(); await settle();
  let st = await call("/api/mission/status", { token: LEAD.token });
  expect(!st.active && !(st.cooldowns || {})[H.def.id] && cash(LEAD) === l0, "a failed job: no pay, no cooldown", { active: st.active });
  eng.clear();
  // the base raid: the tank taken, then lost
  S_(BASE.respawn * 60 + 5);
  const B = BR.baseSpots();
  calm(); atStart(BASE.id); toRun(); await settle(); run(0.1); await settle();
  for (let i = 0; i < 6 * 60 && !TY.YARD.bays.some((b) => b.v && !b.v.wreck); i++) run(1 / 60);
  putAt(B.yard.x, B.yard.z + 12); run(0.3); killGuards(); heal();
  const tank = TY.YARD.bays.map((b) => b.v).find((q) => q && !q.wreck);
  A.seatNow(tank); run(0.5);
  A.dismountNow(tank.pos.x + 5, tank.pos.z + 5, 0); V.set_car(V.ownCar);
  for (let i = 0; i < (BR.BR.lostTank + 2) * 60 && phase() === "run"; i++) { run(1 / 60); heal(); calm(); }
  expect(phase() === "results" && !A.actCur().res.won, `the tank taken and left for ${BR.BR.lostTank} s: lost, the job fails`, phase());
  endRun(); eng.clear();
  expect(apiCalls("/api/prize") === 0, "no prize asked for (these pay as missions)");
});

console.log(fails ? `\n${fails} check(s) failed` : "\ncheck:rescues passed");
process.exit(fails ? 1 : 0);
