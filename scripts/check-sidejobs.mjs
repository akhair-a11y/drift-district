// Online plan 38.5: getaway driver, street races for cash, side jobs (src/game/missions/data/jobs.js, side-jobs.js,
// race-pot.js, 28-race-flow.js hooks; worker/race-pots.js, worker/prizes.js), headless with the real worker World in
// Node (worker-harness) and the real game:
//  - the data: two getaway jobs from the fixer inside $2,000-$6,000; the four side jobs' prizes inside $200-$1,000 a run
//    in one paced group; the AI-race prizes; buy-ins up to a $10,000 pot;
//  - the server: a getaway pays inside its range once (too much loot, a repeat refused); each side-job prize pays its
//    tier's amount once per run id, not sooner than its gap; the AI-race prize once; a buy-in pot: buy-ins from Cash,
//    the winner every racer names takes the pot (once), a faked winner voids it (everyone refunded, nobody gains),
//    refunds when cancelled / only one racer / nobody reports by the deadline, too-soon reports refused, a forfeit,
//    an impossible time, the winner's cheat flag, short of Cash, guests refused;
//  - the game: guests run the getaway and every side job with zero API calls; signed in, the getaway goes through the
//    37.5 bridge and pays base + loot, each side job's run pays its tier once (a run quicker than its gap waits and
//    asks again), the client's buy-in / start / report pays the agreed winner and refunds a faked one, a solo race
//    won against the AI pays its prize once.
// Exit code 1 on any failure.   npm run check:sidejobs
import { bootGame } from "./headless.mjs";
import { makeWorld } from "./worker-harness.mjs";
import { checkMission, missionById, missionByMinigame } from "../src/game/missions/catalogue.js";
import { GETAWAY, GETAWAYS, JOBS_MISSIONS, RACE_AI_PRIZES, RACE_POT, SIDE_IDS, SIDE_JOBS, SIDE_PRIZES, getawayCondition, getawayLoot, getawayTop, potKey, raceAiKind, sideKind, sidePay, sideTier } from "../src/game/missions/data/jobs.js";
import { PRIZES } from "../worker/prizes.js";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);
const expect = (c, m, info) => (c ? ok(m) : fail(m + (info !== undefined ? ": " + JSON.stringify(info) : "")));
const guard = async (name, fn) => { try { await fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };

// ---------------------------------------------------------------- the data
expect(JOBS_MISSIONS.length === 2 && GETAWAYS.length === 2, "two getaway jobs");
for (const g of GETAWAYS) {
  const d = missionById(g.id);
  expect(d && !d.test && checkMission(d).length === 0 && missionByMinigame(g.id) === d && d.contact === "fixer" && d.crew.max === 1 && d.payout.min >= 2000 && d.payout.max <= 6000 &&
    d.limits.maxLoot === getawayTop(g) && d.lootStep === 50 && d.tags.includes("Driving"), `${g.id}: the fixer's, Rep ${g.minRep}, $${d.payout.min}-$${d.payout.max} (plan: $2,000-$6,000), solo, run by the activity "${g.id}"`);
}
expect(Math.min(...GETAWAYS.map((g) => g.payout.min)) === 2000 && Math.max(...GETAWAYS.map((g) => g.payout.max)) === 6000, "getaways span exactly $2,000-$6,000");
const g0 = GETAWAYS[0];
expect(getawayLoot(g0, 60, 100) === getawayTop(g0) && getawayLoot(g0, GETAWAY.par + GETAWAY.slow + 1, 100) === Math.floor(getawayTop(g0) * 0.5 / 50) * 50 &&
  getawayLoot(g0, 60, 0, true) === Math.floor(getawayTop(g0) * 0.5 / 50) * 50 && getawayLoot(g0, 9999, 1, true) === 0 && getawayCondition(96) === 1 && getawayLoot(g0, 150, 80) % 50 === 0,
  "getaway loot: half for time (full inside 90 s of the pickup), half for the car's condition; whole $50s");
expect(SIDE_IDS.join() === "taxi,ambulance,fire,vigilante" && Object.keys(SIDE_PRIZES).length === 12 &&
  Object.entries(SIDE_PRIZES).every(([k, p]) => PRIZES[k] === p && p.amount >= 200 && p.amount <= 1000 && p.group === "sidejob" && p.gap >= 20),
  "twelve side-job prizes (4 services x 3 tiers) in the server's table, $200-$1,000 a run, one shared group, paced");
expect(sideTier("taxi", 300) === 1 && sideTier("taxi", 500) === 2 && sideTier("taxi", 900) === 3 && sideTier("fire", 2) === 2 && sidePay("ambulance", 3) === 1000 && sideKind("fire", 2) === "sj-fire-2",
  "tiers from what the run asks (distance, fires, suspect)");
expect(Object.keys(RACE_AI_PRIZES).every((k) => PRIZES[k] && PRIZES[k].amount >= 1000 && PRIZES[k].amount <= 10000) && raceAiKind(1) === "race-ai-1" && raceAiKind(3) === "race-ai-3" && raceAiKind(5) === "race-ai-5",
  "AI-race prizes by length, $1,000-$10,000");
expect(Math.max(...RACE_POT.buyIns) * RACE_POT.maxRacers <= 10000 && RACE_POT.buyIns[0] === 0, "buy-ins: none, or up to $1,250 (a full grid's pot is $10,000 at most)");
expect([...JOBS_MISSIONS].every((m) => !/gta|rockstar|los santos|claude|anthropic|openai|codex/i.test(m.name + m.description)), "original names");

// ---------------------------------------------------------------- the server
const m = await bootGame();
const Wd = await makeWorld();
const { call, clock, db, world } = Wd;
const S_ = (sec) => { clock.t += sec * 1000; };
async function account(n) {
  const r = await call("/api/signup", { name: n, password: "long enough 7" });
  const u = { name: n, token: r.token, id: db.prepare("SELECT id FROM users WHERE name = ?").get(n).id };
  world.wallet.balance(u.id);
  return u;
}
const cash = (u) => db.prepare("SELECT cash + bank AS t FROM wallets WHERE user_id = ?").get(u.id).t;
const onlyCash = (u) => db.prepare("SELECT cash FROM wallets WHERE user_id = ?").get(u.id).cash;
const give = (u, n) => world.wallet.change(u.id, n, "gift", "test-gift:" + u.id + ":" + n + ":" + clock.t);
let fakeN = 0;
function giveRep(u, contact, xp) {
  const ref = "fsj" + String(++fakeN).padStart(9, "0");
  db.prepare("INSERT INTO missions (ref, token_hash, mission_id, leader_id, split, started, expires, state, ended, total, result) VALUES (?, ?, 'meridian-job', ?, NULL, ?, ?, 'done', ?, 0, ?)")
    .run(ref, "h" + ref, u.id, clock.t - 9e7, clock.t - 8e7, clock.t - 8e7, JSON.stringify({ loot: 0, flags: [], cheats: false, contact, rep: xp }));
  db.prepare("INSERT INTO mission_members (ref, user_id, name, status) VALUES (?, ?, ?, 'leader')").run(ref, u.id, u.name);
}
let rid = 0;
const raceId = () => "grid-" + String(++rid).padStart(6, "0") + "-abcd";

await guard("server: getaway", async () => {
  const X = await account("Sj_X");
  const g = GETAWAYS[0];
  const s1 = await call("/api/mission/start", { token: X.token, id: g.id });
  S_(GETAWAY.minTime + 5);
  let r = await call("/api/mission/finish", { token: X.token, mtoken: s1.mtoken, result: { loot: getawayTop(g) + 50 } });
  expect(s1.ok && !r.ok && /more loot/.test(r.error), "more top-up than the job's range is refused", r);
  const x0 = cash(X), loot = getawayLoot(g, 120, 85);
  r = await call("/api/mission/finish", { token: X.token, mtoken: s1.mtoken, result: { loot } });
  expect(r.ok && r.total === g.payout.min + loot && cash(X) === x0 + g.payout.min + loot && r.total >= 2000 && r.total <= 6000, `a getaway pays $${g.payout.min} + $${loot}, inside its range`, r);
  const again = await call("/api/mission/finish", { token: X.token, mtoken: s1.mtoken, result: { loot } });
  expect(!again.ok && cash(X) === x0 + g.payout.min + loot, "once", again);
  const b = await call("/api/mission/start", { token: X.token, id: "getaway-bank" });
  expect(!b.ok && b.need === 2, "the bank getaway needs Rep 2 with the fixer", b);
});

await guard("server: side-job and AI-race prizes", async () => {
  const Y = await account("Sj_Y");
  for (const svc of SIDE_IDS) for (let tier = 1; tier <= 3; tier++) {
    S_(200);
    const y0 = cash(Y), r = await call("/api/prize", { token: Y.token, kind: sideKind(svc, tier), id: `run-${svc}-${tier}` });
    expect(r.ok && r.amount === sidePay(svc, tier) && cash(Y) === y0 + r.amount, `${sideKind(svc, tier)}: $${sidePay(svc, tier)}`, r);
  }
  const again = await call("/api/prize", { token: Y.token, kind: "sj-taxi-1", id: "run-taxi-1" });
  expect(!again.ok, "the same run id pays once", again);
  S_(200);
  await call("/api/prize", { token: Y.token, kind: "sj-taxi-3", id: "fast-1" });
  const soon = await call("/api/prize", { token: Y.token, kind: "sj-fire-3", id: "fast-2" });
  expect(!soon.ok && soon.wait > 0 && soon.wait <= SIDE_PRIZES["sj-fire-3"].gap, "another side job right after: too soon (the shared group waits the run's gap)", soon);
  S_(soon.wait || 60);
  const later = await call("/api/prize", { token: Y.token, kind: "sj-fire-3", id: "fast-3" });
  expect(later.ok, "after the gap it pays", later);
  S_(300);
  const y1 = cash(Y), a = await call("/api/prize", { token: Y.token, kind: "race-ai-5", id: "solo-race-1" });
  const b = await call("/api/prize", { token: Y.token, kind: "race-ai-5", id: "solo-race-1" });
  expect(a.ok && a.amount === 4000 && !b.ok && cash(Y) === y1 + 4000, "a 5-lap race won against the AI: $4,000, once", { a, b });
});

await guard("server: race pots", async () => {
  const A1 = await account("Pot_A"), B1 = await account("Pot_B"), C1 = await account("Pot_C"), N = await account("Pot_N");
  for (const u of [A1, B1, C1]) give(u, 5000);
  const potOf = (k) => db.prepare("SELECT * FROM race_pots WHERE pot = ?").get(k);
  // three racers, $500 each; everybody agrees B won
  let key = potKey(raceId(), 500);
  const a0 = cash(A1), b0 = cash(B1), c0 = cash(C1), ca = onlyCash(A1);
  const buys = [];
  for (const u of [A1, B1, C1]) buys.push(await call("/api/race/buyin", { token: u.token, pot: key, laps: 3 }));
  expect(buys.every((r) => r.ok) && buys[2].total === 1500 && buys[2].racers.length === 3 && onlyCash(A1) === ca - 500, "three racers buy in $500 each from Cash: a $1,500 pot", buys.map((r) => r.total));
  const dup = await call("/api/race/buyin", { token: A1.token, pot: key, laps: 3 });
  expect(dup.ok && dup.already && cash(A1) === a0 - 500, "buying in twice charges once", dup);
  let r = await call("/api/race/start", { token: B1.token, pot: key });
  expect(r.ok && r.state === "started", "a paid racer starts it with the grid", r);
  const late = await call("/api/race/buyin", { token: N.token, pot: key, laps: 3 });
  expect(!late.ok, "no buy-ins once it started", late);
  S_(20);
  r = await call("/api/race/finish", { token: A1.token, pot: key, winner: "pot_b", time: 80 });
  expect(!r.ok && r.retryIn > 0, "a report sooner than 20 s a lap after the start: too soon", r);
  S_(60);
  await call("/api/race/finish", { token: A1.token, pot: key, winner: "pot_b", time: 0 });
  await call("/api/race/finish", { token: C1.token, pot: key, winner: "POT_B", time: 75 });
  expect(potOf(key).state === "started", "two of three reports in: it waits for the third");
  r = await call("/api/race/finish", { token: B1.token, pot: key, winner: "pot_b", time: 71.2 });
  expect(r.ok && r.state === "paid" && r.winner === "Pot_B" && cash(B1) === b0 + 1000 && cash(A1) === a0 - 500 && cash(C1) === c0 - 500, "every report names Pot_B: the $1,500 pot is theirs (+$1,000 net), the others lose their buy-in", r);
  r = await call("/api/race/finish", { token: B1.token, pot: key, winner: "pot_b", time: 71.2 });
  expect(cash(B1) === b0 + 1000 && db.prepare("SELECT COUNT(*) AS n FROM ledger WHERE reason = 'racepot' AND source = ?").get("racepot:" + key).n === 1, "paid once (one racepot row)", r);
  // a faked winner: A names themselves, B and C saw C win
  key = potKey(raceId(), 1000);
  const a1 = cash(A1), b1 = cash(B1), c1 = cash(C1);
  for (const u of [A1, B1, C1]) await call("/api/race/buyin", { token: u.token, pot: key, laps: 1 });
  await call("/api/race/start", { token: A1.token, pot: key });
  S_(40);
  await call("/api/race/finish", { token: A1.token, pot: key, winner: "pot_a", time: 30 });
  await call("/api/race/finish", { token: B1.token, pot: key, winner: "pot_c", time: 0 });
  r = await call("/api/race/finish", { token: C1.token, pot: key, winner: "pot_c", time: 29 });
  expect(r.state === "refunded" && /disagree/.test(r.why) && cash(A1) === a1 && cash(B1) === b1 && cash(C1) === c1, "a faked winner: the reports disagree, everyone gets their $1,000 back, nobody gains", r);
  // a non-racer's name, or a winner who didn't confirm it themselves
  key = potKey(raceId(), 250);
  for (const u of [A1, B1]) await call("/api/race/buyin", { token: u.token, pot: key, laps: 1 });
  await call("/api/race/start", { token: A1.token, pot: key }); S_(30);
  await call("/api/race/finish", { token: A1.token, pot: key, winner: "pot_n", time: 30 });
  r = await call("/api/race/finish", { token: B1.token, pot: key, winner: "pot_n", time: 30 });
  expect(r.state === "refunded" && /confirm/.test(r.why), "a winner who isn't in the pot can't be paid: refunded", r);
  // an impossible winning time
  key = potKey(raceId(), 250);
  for (const u of [A1, B1]) await call("/api/race/buyin", { token: u.token, pot: key, laps: 5 });
  await call("/api/race/start", { token: A1.token, pot: key }); S_(120);
  await call("/api/race/finish", { token: A1.token, pot: key, winner: "pot_a", time: 12 });
  r = await call("/api/race/finish", { token: B1.token, pot: key, winner: "pot_a", time: 0 });
  expect(r.state === "refunded" && /impossible/.test(r.why), "a 5-lap win in 12 s: refunded", r);
  // cancelled before the start: buy-ins back
  key = potKey(raceId(), 500);
  const a2 = cash(A1), b2 = cash(B1);
  for (const u of [A1, B1]) await call("/api/race/buyin", { token: u.token, pot: key, laps: 3 });
  r = await call("/api/race/leave", { token: A1.token, pot: key });
  const r2 = await call("/api/race/leave", { token: B1.token, pot: key });
  expect(r.ok && r.refunded === 500 && r2.ok && cash(A1) === a2 && cash(B1) === b2 && potOf(key).state === "refunded", "leaving the lobby before the start: the buy-in comes back (the empty pot closes)", { r, r2 });
  const back = await call("/api/race/buyin", { token: A1.token, pot: key, laps: 3 });
  expect(!back.ok, "a closed pot takes no more buy-ins", back);
  // only one racer paid: refunded at the start
  key = potKey(raceId(), 500);
  const a3 = cash(A1);
  await call("/api/race/buyin", { token: A1.token, pot: key, laps: 3 });
  r = await call("/api/race/start", { token: A1.token, pot: key });
  expect(r.ok && r.refunded && cash(A1) === a3, "one paid racer at the start: refunded, the race goes on for fun", r);
  // a pot that never starts: refunded after 10 minutes
  key = potKey(raceId(), 250);
  const b4 = cash(B1);
  await call("/api/race/buyin", { token: B1.token, pot: key, laps: 3 });
  S_(RACE_POT.openMin * 60 + 5);
  await call("/api/race/pot", { token: B1.token, pot: key });
  expect(potOf(key).state === "refunded" && cash(B1) === b4, "a pot that never started is refunded after 10 minutes");
  // the deadline: two of three report and agree (more than half): paid; one of three: refunded
  key = potKey(raceId(), 500);
  const c5 = cash(C1);
  for (const u of [A1, B1, C1]) await call("/api/race/buyin", { token: u.token, pot: key, laps: 3 });
  await call("/api/race/start", { token: A1.token, pot: key }); S_(100);
  await call("/api/race/finish", { token: C1.token, pot: key, winner: "pot_c", time: 95 });
  await call("/api/race/finish", { token: A1.token, pot: key, winner: "pot_c", time: 0 });
  expect(potOf(key).state === "started", "one racer never reports: it waits");
  S_(RACE_POT.raceMin * 60);
  await call("/api/race/pot", { token: A1.token, pot: key });
  expect(potOf(key).state === "paid" && cash(C1) === c5 + 1000, "at the deadline two of three agreeing (Pot_C reporting it too) is enough: paid");
  key = potKey(raceId(), 500);
  const a6 = cash(A1), b6 = cash(B1), c6 = cash(C1);
  for (const u of [A1, B1, C1]) await call("/api/race/buyin", { token: u.token, pot: key, laps: 3 });
  await call("/api/race/start", { token: A1.token, pot: key }); S_(100);
  await call("/api/race/finish", { token: A1.token, pot: key, winner: "pot_a", time: 90 });
  S_(RACE_POT.raceMin * 60);
  await call("/api/race/pot", { token: A1.token, pot: key });
  expect(potOf(key).state === "refunded" && cash(A1) === a6 && cash(B1) === b6 && cash(C1) === c6, "at the deadline with one report of three: refunded");
  // a forfeit: B quits mid-race (no refund); A and C agree on A
  key = potKey(raceId(), 500);
  const a7 = cash(A1), b7 = cash(B1);
  for (const u of [A1, B1, C1]) await call("/api/race/buyin", { token: u.token, pot: key, laps: 1 });
  await call("/api/race/start", { token: A1.token, pot: key });
  r = await call("/api/race/leave", { token: B1.token, pot: key });
  S_(40);
  await call("/api/race/finish", { token: A1.token, pot: key, winner: "pot_a", time: 35 });
  const fin = await call("/api/race/finish", { token: C1.token, pot: key, winner: "pot_a", time: 0 });
  expect(r.ok && r.out && fin.state === "paid" && cash(A1) === a7 + 1000 && cash(B1) === b7 - 500, "leaving after the start: out, the buy-in stays in the pot; the rest settle without them", { r, fin });
  // the winner's cheat flag: everyone refunded
  key = potKey(raceId(), 500);
  const a8 = cash(A1), b8 = cash(B1);
  for (const u of [A1, B1]) await call("/api/race/buyin", { token: u.token, pot: key, laps: 1 });
  await call("/api/race/start", { token: A1.token, pot: key }); S_(40);
  await call("/api/cheats", { token: A1.token, on: true });
  await call("/api/race/finish", { token: A1.token, pot: key, winner: "pot_a", time: 35 });
  r = await call("/api/race/finish", { token: B1.token, pot: key, winner: "pot_a", time: 0 });
  expect(r.state === "refunded" && /cheats/.test(r.why) && cash(A1) === a8 && cash(B1) === b8, "the winner had cheats on: no earnings, everyone refunded", r);
  await call("/api/cheats", { token: A1.token, on: false });
  // short of Cash, guests, junk keys, one race at a time
  const poor = await account("Pot_P");
  world.wallet.change(poor.id, 900, "death", "test-death:" + poor.id);
  r = await call("/api/race/buyin", { token: poor.token, pot: potKey(raceId(), 250), laps: 1 });
  expect(!r.ok && r.short && /Cash/.test(r.error), "$100 in Cash can't pay a $250 buy-in", r);
  const g = await call("/api/race/buyin", { pot: potKey(raceId(), 250), laps: 1 });
  const junk = await call("/api/race/buyin", { token: A1.token, pot: potKey(raceId(), 777), laps: 1 });
  const junk2 = await call("/api/race/buyin", { token: A1.token, pot: "x:500", laps: 1 });
  expect(g && !g.ok && !junk.ok && !junk2.ok, "guests, a buy-in that isn't on the list, a bad key: refused", { g, junk, junk2 });
  const k1 = potKey(raceId(), 250), k2 = potKey(raceId(), 250), a9 = cash(A1);
  await call("/api/race/buyin", { token: A1.token, pot: k1, laps: 1 });
  await call("/api/race/buyin", { token: A1.token, pot: k2, laps: 1 });
  expect(cash(A1) === a9 - 250 && db.prepare("SELECT status FROM race_pot_racers WHERE pot = ? AND user_id = ?").get(k1, A1.id).status === "left", "buying into a second race leaves the first (refunded): one race at a time");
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
const RP = await import("../src/game/race-pot.js");
const { openDry } = await import("../src/game/mg-bounty.js");
const eng = EN.missions, bridge = EN.minigameJobs;
const P = m["05"], LW = m["11"], LL = m["14"], WR = m["38"], S = m["35"];
const { NEWMAP } = await import("../src/game/map-mode.js");

const el = () => ({ style: {}, dataset: {}, innerHTML: "", textContent: "" });
ui.actHudRef = { current: el() }; ui.actBigRef = { current: el() }; ui.actResRef = { current: el() };
const calls = [];
const fetchFake = async (url, o) => {
  const path = String(url).replace(/^https?:\/\/[^/]+/, "");
  calls.push(path);
  const res = await Wd.raw(path, o && o.body ? JSON.parse(o.body) : undefined);
  return { status: res.status, text: async () => res.text, json: async () => res.json };
};
globalThis.fetch = fetchFake;
const store = new Map();
ACC.configure({ fetch: fetchFake, storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) } });
ECO.configureEconomy({ fetch: fetchFake, now: () => clock.t });
eng.configure({ wall: () => clock.t, storage: null });
RP.configureRacePot({ fetch: fetchFake, sleep: async (ms) => { clock.t += ms; }, pollMs: 1000, polls: 3 });
const settle = async (n = 40) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
let t = 0;
const run = (sec) => { for (let i = 0; i < Math.round(sec * 60); i++) { t += 1 / 60; clock.t += 1000 / 60; S.step(1 / 60, t); } };
const calm = () => { LW.law.stars = 0; LW.law.heat = 0; LW.law.reports.length = 0; LL.clearPolice(); };
const phase = () => (A.actCur() ? A.actCur().phase : "none");
const D = () => A.actCur().ctx.data;
const putAt = (x, z) => { A.dismountNow(x, z, 0); run(0.05); };
const skip = async (sec) => { for (let i = 0; i < sec; i++) { clock.t += 1000; eng.tick(1); await eng.waitSend(); } await settle(); };
const toRun = () => { A.actKey("race"); run(0.6); for (let i = 0; i < 600 && phase() === "count"; i++) run(1 / 60); };
const endRun = () => { for (let i = 0; i < 15 * 60 && A.actCur(); i++) run(1 / 60); if (A.actCur()) { A.actKey("quit"); run(0.2); } calm(); run(0.2); };
const apiCalls = (p) => calls.filter((c) => c === p).length;
run(1); await settle(); run(0.2); await settle(); run(0.2); await settle(); run(0.2);   // (minigames.js loads the side jobs on their own, after pack 1)

if (!NEWMAP) { console.log("the side jobs and getaways are on the redeveloped map only: nothing more to check here"); process.exit(fails ? 1 : 0); }
const SJm = await import("../src/game/missions/side-jobs.js");
const T = SJm.__test, SJ = SJm.SJ;
SJm.configureSideJobs({ sleep: async (ms) => { clock.t += ms; } });   // "too soon" waits on the server's clock

// put the job vehicle (the car you're in) at a spot, stopped
const park = (x, z) => { const v = V.car; v.pos.set(x, v.pos.y, z); v.vel.set(0, 0, 0); v.group.position.copy(v.pos); };

await guard("map", async () => {
  const ids = [...Object.values(T.IDS), ...GETAWAYS.map((g) => g.id)];
  expect(ids.every((id) => A.actDef(id) && AP.place(id)), "the four side jobs and both getaways are activities with their own places");
  const others = A.ACT_DEFS.filter((d) => !ids.includes(d.id)).map((d) => AP.place(d.place || d.id)).filter(Boolean);
  for (const id of ids) {
    const p = AP.place(id), clash = others.find((q) => Math.hypot(q.x - p.x, q.z - p.z) < p.r + (q.r || 6) + 4);
    expect(openDry(p.x, p.z, 2) && !clash, `${id}: its start circle is on open ground, clear of the other activities (${Math.round(p.x)}, ${Math.round(p.z)})`, clash && clash.id);
  }
  for (const svc of SIDE_IDS) { const s = SJm.startOf(svc); expect(s && s.road && s.road.gap >= 3 && s.road.gap <= 14, `${svc}: the job vehicle waits on the road beside it`); }
  for (const g of GETAWAYS) {
    const s = SJm.getawaySpots(g), d1 = s && Math.hypot(s.pick.x - s.meet.x, s.pick.z - s.meet.z), d2 = s && Math.hypot(s.safe.x - s.pick.x, s.safe.z - s.pick.z);
    expect(s && d1 > 60 && d2 > 250, `${g.id}: meet, the job (${Math.round(d1)} m on) and the safehouse (${Math.round(d2)} m from the job), each on a curb by a road`);
  }
  const rnd = T.rng(7), spots = Array.from({ length: 6 }, () => T.curbSpot(rnd, AP.place("sj-taxi").x, AP.place("sj-taxi").z, 200, 500));
  expect(spots.every((q) => q && openDry(q.x, q.z, 0.5)), "scene spots land on open curbs by a road", spots.map((q) => q && [Math.round(q.x), Math.round(q.z)]));
});

// one side-job run, driven by teleporting the job vehicle; returns the run's data
async function sideRun(svc) {
  const id = T.IDS[svc], p0 = AP.place(id);
  calm(); putAt(p0.x, p0.z); toRun();
  if (phase() !== "run") { fail(`${svc}: didn't start (${phase()})`); return null; }
  const d = D();
  expect(V.car === d.v && P.session.mode === "drive" && d.v.mission, `${svc}: you're at the wheel of the job's ${d.v.name}`);
  if (svc === "taxi") {
    park(d.P1.rx, d.P1.rz); run(SJ.hold + 0.3);
    expect(d.ph === "ride", "taxi: stopped at the curb: the fare gets in", d.ph);
    park(d.P2.rx, d.P2.rz); run(SJ.hold + 0.3);
  } else if (svc === "ambulance") {
    park(d.P1.rx, d.P1.rz); run(0.5);
    expect(d.ph === "pick" && d.hold > 0, "ambulance: loading takes a moment");
    run(SJ.load);
    expect(d.ph === "back", "ambulance: patient loaded", d.ph);
    const S0 = SJm.startOf("ambulance"); park(S0.road.x, S0.road.z); run(SJ.hold + 0.3);
  } else if (svc === "fire") {
    for (let k = 0; k < 6 && d.fires.some((f) => f.hp > 0); k++) { const f = d.fires.find((q) => q.hp > 0); park(f.x + 8, f.z); run(SJ.fireSec + 0.3); }
  } else {
    const v = d.sus, x0 = v.pos.x, z0 = v.pos.z;
    run(3);
    expect(Math.hypot(v.pos.x - x0, v.pos.z - z0) > 5 && v.motorInput === d.inp, "vigilante: the suspect drives off on its own", { moved: Math.hypot(v.pos.x - x0, v.pos.z - z0) });
    park(v.pos.x + 30, v.pos.z); run(0.2);
    v.health = SJ.downAt - 1; run(0.3);
  }
  run(0.3);
  const won = phase() === "results" && A.actCur().res.won;
  expect(won && d.won, `${svc}: the run is won (tier ${d.tier}, ${"$" + d.pay})`, { phase: phase(), ph: d.ph });
  await settle(); await (d.paying || Promise.resolve()); await settle();
  return d;
}

await guard("guest", async () => {
  ACC.playAsGuest(); ECO.startEconomy(); await settle();
  calls.length = 0;
  const w0 = WR.wallet || 0;
  for (const svc of SIDE_IDS) { await sideRun(svc); endRun(); }
  expect(!V.vehicles.some((v) => v.sideJob || v.sjSuspect) && V.car === V.ownCar, "after each run the job vehicles are gone and you're back in your own car or on foot");
  // a getaway for fun
  const g = GETAWAYS[0], sp = SJm.getawaySpots(g);
  const c = V.buildFromTraffic(T7.TTYPES.find((x) => x.name === "sedan"), 0x334455); c.origin = "street";
  c.pos.set(sp.meet.x, 0, sp.meet.z); c.vel.set(0, 0, 0); V.set_car(c); P.session.mode = "drive";
  calm(); toRun();
  expect(phase() === "run" && D().ph === "go", "guest: the getaway starts in a car");
  park(sp.pick.road.x, sp.pick.road.z); run(D().outAt + 0.5 - A.actCur().ctx.t); run(3);
  expect(D().aboard === GETAWAY.crew && LW.law.stars === g.stars && D().ph === "escape", `guest: the crew is in, ${g.stars} stars`, { aboard: D().aboard, stars: LW.law.stars });
  calm(); run(0.3);
  park(sp.safe.road.x, sp.safe.road.z); run(0.4);
  expect(phase() === "results" && A.actCur().res.won && (WR.wallet || 0) === w0, "guest: crew delivered, nothing paid", { phase: phase() });
  endRun();
  A.dismountNow(P.player.pos.x + 3, P.player.pos.z, 0); V.set_car(V.ownCar); V.disposeVehicle(c);
  expect(calls.length === 0, "guests: zero API calls through every side job and the getaway", calls);
  const ga = await RP.buyIn(raceId(), 500, 3), gr = await RP.npcRacePrize({ rivals: [{}], laps: 3, id: "gsolo" }, [{ me: true, fin: 80 }]);
  expect(ga.skipped && gr.skipped && calls.length === 0, "guests: no buy-in and no race prize asked");
});

let LEAD = null;
await guard("sign in", async () => {
  const su = await ACC.signUp("Lead_J", "long enough 8");
  if (!su.ok) throw new Error("sign up failed: " + JSON.stringify(su));
  await settle();
  LEAD = { name: "Lead_J", token: ACC.sessionToken(), id: db.prepare("SELECT id FROM users WHERE name = 'Lead_J'").get().id };
  world.wallet.balance(LEAD.id);
  give(LEAD, 5000);
  giveRep(LEAD, "fixer", 600);
  eng.reset(); bridge.reset();
  await eng.refresh();
  expect(ECO.econ.on && GETAWAYS.every((g) => eng.missionList().some((j) => j.id === g.id && j.status === "ready")), "signed in (Rep 2 with the fixer): both getaways are on the board, ready");
});

await guard("side jobs pay", async () => {
  for (const svc of SIDE_IDS) {
    S_(200);
    const l0 = cash(LEAD), n0 = apiCalls("/api/prize");
    const d = await sideRun(svc);
    if (!d) continue;
    expect(apiCalls("/api/prize") === n0 + 1 && cash(LEAD) === l0 + sidePay(svc, d.tier) && d.pay === sidePay(svc, d.tier), `${svc}: one prize asked, the server pays tier ${d.tier}: $${sidePay(svc, d.tier)}`, { paid: cash(LEAD) - l0, calls: apiCalls("/api/prize") - n0 });
    endRun();
  }
  // two runs back to back: the second is quicker than its gap; it waits the server's word and is paid once
  S_(200);
  const l1 = cash(LEAD);
  const d1 = await sideRun("fire"); endRun();
  const d2 = await sideRun("fire"); endRun();
  const rows = db.prepare("SELECT COUNT(*) AS n FROM ledger WHERE user_id = ? AND reason = 'prize' AND source LIKE 'sj-fire-%'").get(LEAD.id).n;
  expect(d1 && d2 && cash(LEAD) === l1 + d1.pay + d2.pay, "two fire calls back to back: the second waits its gap, then both are paid, once each", { paid: cash(LEAD) - l1, want: d1 && d2 && d1.pay + d2.pay, rows });
  // a lost run pays nothing
  S_(200);
  const l2 = cash(LEAD), n2 = apiCalls("/api/prize"), p0 = AP.place("sj-vigilante");
  calm(); putAt(p0.x, p0.z); toRun();
  const v = D().sus; run(1);
  park(v.pos.x + 100, v.pos.z); run(0.2); park(v.pos.x + SJ.escapeR + 40, v.pos.z); run(0.3);
  expect(phase() === "results" && !A.actCur().res.won, "vigilante: the suspect got away: lost", phase());
  await settle();
  expect(cash(LEAD) === l2 && apiCalls("/api/prize") === n2, "a lost run asks nothing and pays nothing");
  endRun();
  // a wrecked taxi
  const p1 = AP.place("sj-taxi");
  calm(); putAt(p1.x, p1.z); toRun();
  D().v.wreck = true; run(0.3);
  expect(phase() === "results" && !A.actCur().res.won, "taxi wrecked: lost");
  endRun();
});

await guard("getaway pays", async () => {
  for (const g of GETAWAYS) {
    const sp = SJm.getawaySpots(g), l0 = cash(LEAD);
    const c = V.buildFromTraffic(T7.TTYPES.find((x) => x.name === "muscle"), 0x441111); c.origin = "street";
    c.pos.set(sp.meet.x, 0, sp.meet.z); c.vel.set(0, 0, 0); V.set_car(c); P.session.mode = "drive";
    calm(); toRun(); await settle(); run(0.1); await settle();
    expect(phase() === "run" && eng.current() && eng.current().id === g.id, `${g.id}: the run reserves the job`);
    run(5);
    expect(D().ph === "go" && !D().aboard, "early: the crew is still inside");
    park(sp.pick.road.x, sp.pick.road.z); run(D().outAt + 0.3 - A.actCur().ctx.t);
    expect(D().ph === "out" && D().crew.length === GETAWAY.crew, "the timer's up: the crew comes out");
    run(3);
    expect(D().ph === "escape" && LW.law.stars === g.stars, `all three in: ${g.stars} stars`, { ph: D().ph, stars: LW.law.stars });
    park(sp.safe.road.x, sp.safe.road.z); run(0.5);
    expect(D().ph === "escape" && phase() === "run", "at the safehouse with the cops still on you: not yet");
    park(sp.safe.road.x + 60, sp.safe.road.z); calm(); run(0.3);
    expect(D().ph === "drop" && phase() === "run", "cops lost: to the safehouse", D().ph);
    c.health = 80; park(sp.safe.road.x, sp.safe.road.z); run(0.4);
    const loot = D().loot;
    expect(phase() === "results" && A.actCur().res.won && loot > 0 && loot <= getawayTop(g) && loot % 50 === 0, `crew delivered: top-up $${loot}`, { phase: phase(), loot });
    await settle(); await skip(GETAWAY.minTime + 5);
    const cur = eng.current();
    expect(cur && cur.phase === "done" && cur.result.total === g.payout.min + loot && cash(LEAD) === l0 + g.payout.min + loot, `the server pays $${g.payout.min} + $${loot}, once`, cur && cur.result);
    endRun(); eng.clear();
    A.dismountNow(P.player.pos.x + 3, P.player.pos.z, 0); V.set_car(V.ownCar); V.disposeVehicle(c);
  }
  // nobody outside: the cops get the crew
  S_(GETAWAY.cooldown * 60 + 5);
  const g = GETAWAYS[0], sp = SJm.getawaySpots(g), l0 = cash(LEAD);
  const c = V.buildFromTraffic(T7.TTYPES.find((x) => x.name === "sedan"), 0x111144); c.origin = "street";
  c.pos.set(sp.meet.x, 0, sp.meet.z); c.vel.set(0, 0, 0); V.set_car(c); P.session.mode = "drive";
  calm(); toRun(); await settle(); run(0.1); await settle();
  run(D().outAt + GETAWAY.window + 1);
  expect(phase() === "results" && !A.actCur().res.won, "nobody waiting outside: the cops got the crew (failed)", phase());
  await settle(); await settle();
  const st = await call("/api/mission/status", { token: LEAD.token });
  expect(!st.active && !(st.cooldowns || {})[g.id] && cash(LEAD) === l0, "failed: no pay, no cooldown");
  endRun(); eng.clear();
  A.dismountNow(P.player.pos.x + 3, P.player.pos.z, 0); V.set_car(V.ownCar); V.disposeVehicle(c);
});

await guard("races for cash (client)", async () => {
  const R2 = await account("Racer_2"), R3 = await account("Racer_3");
  give(R2, 3000); give(R3, 3000);
  // a pot through the client: Lead_J buys in when readying, R2 and R3 too; everyone saw Racer_2 win
  const id = raceId(), key = potKey(id, 1000), l0 = cash(LEAD), r20 = cash(R2);
  let r = await RP.buyIn(id, 1000, 3);
  expect(r.ok && RP.pot.key === key && RP.pot.me === "in" && cash(LEAD) === l0 - 1000, "readying for a $1,000 race pays the buy-in from Cash", r);
  for (const u of [R2, R3]) await call("/api/race/buyin", { token: u.token, pot: key, laps: 3 });
  r = await RP.startPot();
  expect(r.ok && r.state === "started" && RP.pot.total === 3000, "the grid starts: a $3,000 pot", r);
  S_(80);
  const rows = [{ name: "RACER_2", fin: 70.5 }, { name: "SOMEGUEST", fin: 65 }, { name: "LEAD_J", fin: 72 }, { name: "RACER_3", fin: 0, out: true }, { name: "VIPER", fin: 60, ai: true }];
  expect(RP.paidWinner(rows, RP.pot.racers) === "racer_2", "the first PAID racer across the line (a guest ahead of them doesn't count)");
  await call("/api/race/finish", { token: R2.token, pot: key, winner: "racer_2", time: 70.5 });
  await call("/api/race/finish", { token: R3.token, pot: key, winner: "racer_2", time: 0 });
  r = await RP.reportPot(rows, 72);
  expect(RP.pot.state === "paid" && RP.pot.winner === "Racer_2" && cash(R2) === r20 + 2000 && cash(LEAD) === l0 - 1000, "every report agrees: Racer_2 takes the $3,000 pot", { pot: RP.pot, r });
  // a faked winner through the client: refunded
  const id2 = raceId(), key2 = potKey(id2, 500), l1 = cash(LEAD), r21 = cash(R2);
  await RP.buyIn(id2, 500, 1);
  await call("/api/race/buyin", { token: R2.token, pot: key2, laps: 1 });
  await RP.startPot(); S_(25);
  await call("/api/race/finish", { token: R2.token, pot: key2, winner: "racer_2", time: 24 });
  await RP.reportPot([{ name: "LEAD_J", fin: 23 }], 23);
  expect(RP.pot.state === "refunded" && cash(LEAD) === l1 && cash(R2) === r21, "two games that disagree on the winner: both buy-ins back", RP.pot);
  // leaving the lobby before the start: refunded
  const id3 = raceId(), l2 = cash(LEAD);
  await RP.buyIn(id3, 250, 3);
  r = await RP.leavePot();
  expect(r.ok && r.refunded === 250 && cash(LEAD) === l2 && !RP.pot.key, "leaving the lobby: the buy-in comes back", r);
  // a report sent too soon waits and asks again (server clock)
  const id4 = raceId(), key4 = potKey(id4, 250), l3 = cash(LEAD), n0 = apiCalls("/api/race/finish");
  await RP.buyIn(id4, 250, 1);
  await call("/api/race/buyin", { token: R3.token, pot: key4, laps: 1 });
  await RP.startPot();
  r = await RP.reportPot([{ name: "LEAD_J", fin: 30 }], 30);
  await call("/api/race/finish", { token: R3.token, pot: key4, winner: "lead_j", time: 0 });
  await RP.potStatus();
  expect(r.ok && apiCalls("/api/race/finish") >= n0 + 2 && RP.pot.state === "paid" && cash(LEAD) === l3 + 250, "a report sent too soon waits the server's word and goes again; then paid", { pot: RP.pot, calls: apiCalls("/api/race/finish") - n0 });
  // a solo race against the AI: the set prize, once
  S_(300);
  const l4 = cash(LEAD), race = { rivals: [{}], laps: 3, id: "solo42" };
  const a = await RP.npcRacePrize(race, [{ me: true, fin: 95 }, { name: "VIPER", ai: true, fin: 96 }]);
  const b = await RP.npcRacePrize(race, [{ me: true, fin: 95 }]);
  const lost = await RP.npcRacePrize({ rivals: [{}], laps: 3, id: "solo43" }, [{ name: "VIPER", ai: true, fin: 90 }, { me: true, fin: 95 }]);
  expect(a.ok && a.amount === PRIZES["race-ai-3"].amount && b.skipped && lost.skipped && cash(LEAD) === l4 + PRIZES["race-ai-3"].amount, "a 3-lap race won against the AI: its prize, once; a lost one asks nothing", { a, b, lost });
});

console.log(fails ? `\n${fails} check(s) failed` : "\ncheck:sidejobs passed");
process.exit(fails ? 1 : 0);
