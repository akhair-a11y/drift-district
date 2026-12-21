// Online plan 38.6 (co-op R76): the rest of the target houses, daily challenges and random street events, headless with
// the real worker World in Node (worker-harness) and the real game:
//  - houses: 20-30 in all (37.3's six + data/houses-2.js), each a real job from the fixer or the broker (both sell every
//    tier), Rep 1/2/3 by tier, pay inside $3,000-$25,000 with both bonuses; on the built map each new house stands on
//    its own free residential plot (no buyable home's, no other house's), its door, window and start on open ground and
//    its start circle clear of every other activity place; a few paid through the server (max loot, both bonuses), and
//    a broker's cottage robbed in the game, paid through the 37.5 bridge with the broker's reputation;
//  - dailies: three a day, $2,000-$5,000, one per family, only what the player's reputation (at the day's start) opens;
//    the same set all day, a new set after midnight Arizona time (UTC-7, fake clock); progress only from the server's
//    own records (finished, not cheated jobs; prizes; nothing the browser sends), paid once (reason "mission",
//    source daily:<day>:<id>); the job board's "Today" list; guests: none, and no API call;
//  - street events: each kind starts near you, E in its circle steps in, it plays out and pays once ($200-$3,000)
//    through the server; the prize pace (one shared group) and a repeat refused; a friend's open event shows at their
//    spot and walking in joins it (paid in your own game); nothing starts during a job or an activity; events fade;
//    guests play one with no API call and no pay.
// Exit code 1 on any failure.   npm run check:daily
import { bootGame } from "./headless.mjs";
import { makeWorld } from "./worker-harness.mjs";
import { checkMission, missionById, missionByMinigame } from "../src/game/missions/catalogue.js";
import { HOUSES, ROBBERY_BONUS, ROBBERY_PAY_RANGE, ROBBERY_TIERS } from "../src/game/missions/data/houses-1.js";
import { HOUSES_2, HOUSES2_MISSIONS } from "../src/game/missions/data/houses-2.js";
import { DAILY, DAILY_COUNT, DAILY_PAY, EVENT_KINDS, EVENT_PAY, EVENT_PRIZES, STREET_EVENTS, dailyById, dailyDay, dailyHave, dailyOpen, dayStartMs, eventKind, nextResetMs, pickDaily } from "../src/game/missions/daily.js";
import { scaleForCrew } from "../src/game/missions/crew-rules.js";
import { PRIZES } from "../worker/prizes.js";
import { createServer } from "vite";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);
const expect = (c, m, info) => (c ? ok(m) : fail(m + (info !== undefined ? ": " + JSON.stringify(info) : "")));
const guard = async (name, fn) => { try { await fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };
const bonusMax = 1 + Object.values(ROBBERY_BONUS).reduce((a, b) => a + b, 0);

// ---------------------------------------------------------------- the data: houses
const ALL = [...HOUSES, ...HOUSES_2];
expect(ALL.length >= 20 && ALL.length <= 30 && HOUSES_2.length >= 14 && HOUSES_2.length <= 24, `${ALL.length} target houses in all (37.3's ${HOUSES.length} + ${HOUSES_2.length} new; plan: 20-30)`);
expect(new Set(ALL.map((h) => h.id)).size === ALL.length && HOUSES2_MISSIONS.length === HOUSES_2.length, "every house has its own id and one job");
for (const tier of ["low", "mid", "high"]) {
  const hs = HOUSES_2.filter((h) => h.tier === tier), T = ROBBERY_TIERS[tier];
  expect(hs.some((h) => h.contact === "fixer") && hs.some((h) => h.contact === "broker"), `${tier}: houses from both the fixer and the broker (${hs.length})`);
  expect(T.payout.min >= ROBBERY_PAY_RANGE[0] && Math.round(T.payout.max * bonusMax) <= ROBBERY_PAY_RANGE[1], `${tier}: pays $${T.payout.min}-$${Math.round(T.payout.max * bonusMax)} with both bonuses (plan: $3,000-$25,000)`);
}
for (const h of HOUSES_2) {
  const d = missionById(h.id), raw = HOUSES2_MISSIONS.find((m) => m.id === h.id), T = ROBBERY_TIERS[h.tier];
  if (!(d && !d.test && checkMission(raw).length === 0 && missionByMinigame(h.id) === d && d.contact === h.contact && d.minRep === T.minRep &&
    d.group === "Robberies" && d.limits.maxLoot === T.payout.max - T.payout.min && d.bonuses.scouted === 0.1 && d.bonuses.night === 0.2 && d.respawn && d.flagEvery.night))
    fail(`${h.id}: a real ${h.contact} job, Rep ${T.minRep}, run by its activity, robbery rules`);
}
ok("each new house is a real job run by the activity of its id, Rep by tier, the robbery tiers' pay, bonuses and respawn");

// ---------------------------------------------------------------- the data: dailies and events
expect(DAILY.length >= 8 && new Set(DAILY.map((c) => c.id)).size === DAILY.length && DAILY.every((c) => c.reward >= DAILY_PAY[0] && c.reward <= DAILY_PAY[1] && c.need >= 1 && (c.jobs || c.prize) && c.family),
  `${DAILY.length} daily challenges, each $2,000-$5,000 with a family and what counts`);
expect(DAILY.filter((c) => c.jobs).every((c) => dailyOpen(c, { fixer: 5, broker: 5, exporter: 5, boss: 5, smuggler: 5, bondsman: 5 })), "every job challenge counts at least one real job");
expect(EVENT_KINDS.length === 6 && EVENT_KINDS.every((k) => STREET_EVENTS[k].pay >= EVENT_PAY[0] && STREET_EVENTS[k].pay <= EVENT_PAY[1] && PRIZES[eventKind(k)] && PRIZES[eventKind(k)].amount === STREET_EVENTS[k].pay && PRIZES[eventKind(k)].group === "street"),
  "six street events (mugging, shootout, crashed van, car thief, police chase, rare car), each a server prize of $200-$3,000 in one group", EVENT_PRIZES);
const T0 = 1_800_000_000_000;   // 2027-01-15 08:00 UTC = 01:00 in Arizona
expect(dailyDay(T0) === "2027-01-15" && dailyDay(dayStartMs(T0) - 1) === "2027-01-14" && new Date(dayStartMs(T0)).toISOString() === "2027-01-15T07:00:00.000Z" && nextResetMs(T0) - dayStartMs(T0) === 86400000,
  "the Arizona day: midnight is 07:00 UTC all year (no daylight saving)");
const L1 = {};   // a new player: level 1 with everyone
const p1 = pickDaily(7, "2027-01-15", L1), p1b = pickDaily(7, "2027-01-15", L1);
const fams = (ids) => ids.map((id) => dailyById(id).family);
expect(p1.length === DAILY_COUNT && p1.join() === p1b.join() && new Set(fams(p1)).size === 3, "three a day, the same three every time for the same account and day, one per family", p1);
let diffUsers = 0, diffDays = 0, gated = 0;
for (let u = 1; u <= 60; u++) {
  const a = pickDaily(u, "2027-01-15", L1);
  if (a.join() !== p1.join()) diffUsers++;
  if (a.join() !== pickDaily(u, "2027-01-16", L1).join()) diffDays++;
  if (a.some((id) => ["house-mid-night", "house-high", "contract"].includes(id))) gated++;
}
expect(diffUsers > 30 && diffDays > 40 && gated === 0, "different players get different sets, a new day a new set; a new player never gets a challenge their reputation can't do (mid / high houses, contracts)", { diffUsers, diffDays, gated });
expect(pickDaily(3, "2027-01-15", { fixer: 3, broker: 3 }).length === 3 && DAILY.filter((c) => dailyOpen(c, { fixer: 3 })).some((c) => c.id === "house-high"), "with Rep 3 the high-tier houses can come up");
const recs = { runs: [{ id: "hold-pike", loot: 100, flags: [], crew: 1 }, { id: "hold-arcade", loot: 0, flags: [], crew: 2 }, { id: "rob-harlow", loot: 10, flags: ["night"], crew: 1 },
  { id: "rob-fenwick", loot: 10, flags: [], crew: 1 }, { id: "export-sedan", loot: missionById("export-sedan").limits.maxLoot, flags: [], crew: 1 }, { id: "export-suv", loot: 50, flags: [], crew: 1 }, { id: "courier-test", loot: 0, flags: [], crew: 3 }],
prizes: [{ kind: "race-ai-3", reason: "prize" }, { kind: "", reason: "racepot" }, { kind: "sj-taxi-1", reason: "prize" }, { kind: "ev-van", reason: "prize" }, { kind: "drag", reason: "prize" }] };
const H_ = (id) => dailyHave(dailyById(id), recs);
expect(H_("holdups") === 2 && H_("house-mid-night") === 1 && H_("house-any") === 2 && H_("export-clean") === 1 && H_("race-win") === 2 && H_("side-jobs") === 1 &&
  H_("street-events") === 1 && H_("crew-job") === 1 && H_("any-3") === 6 && H_("courier") === 0,
  "progress counts the right records: holdups, a mid house at night, a scratch-free export (not a damaged one), race wins and pots, side jobs, events, crews; never a test job", DAILY.map((c) => c.id + ":" + H_(c.id)).join(" "));

// ---------------------------------------------------------------- the server
const m = await bootGame();
const W = await makeWorld({ t: T0 });
const { call, raw, clock, db, world } = W;
world.missions.allowTest = true;
const S_ = (sec) => { clock.t += sec * 1000; };
async function account(n) {
  const r = await call("/api/signup", { name: n, password: "long enough 5" });
  const u = { name: n, token: r.token, id: db.prepare("SELECT id FROM users WHERE name = ?").get(n).id };
  world.wallet.balance(u.id);
  return u;
}
let fakeN = 0;
function giveRep(u, contact, xp, at = clock.t - 9e7) {   // reputation from an old finished job (as worker/missions.js sums it)
  const ref = "fake" + String(++fakeN).padStart(8, "0");
  db.prepare("INSERT INTO missions (ref, token_hash, mission_id, leader_id, split, started, expires, state, ended, total, result) VALUES (?, ?, 'meridian-job', ?, NULL, ?, ?, 'done', ?, 0, ?)")
    .run(ref, "h" + ref, u.id, at - 1000, at, at, JSON.stringify({ loot: 0, flags: [], cheats: false, contact, rep: xp }));
  db.prepare("INSERT INTO mission_members (ref, user_id, name, status) VALUES (?, ?, ?, 'leader')").run(ref, u.id, u.name);
}
const cash = (u) => db.prepare("SELECT cash + bank AS t FROM wallets WHERE user_id = ?").get(u.id).t;
const dailyRows = (u) => db.prepare("SELECT source, amount FROM ledger WHERE user_id = ? AND reason = 'mission' AND source LIKE 'daily:%'").all(u.id).map((r) => ({ ...r }));
async function job(u, id, result, crew = [], wait = 0) {   // start, (accept), wait out the minimum, finish
  const s = await call("/api/mission/start", { token: u.token, id, crew: crew.map((c) => c.name) });
  if (!s.ok) return s;
  for (const c of crew) await call("/api/mission/accept", { token: c.token, ref: s.ref, accept: true });
  S_(Math.max(wait, missionById(id).limits.minTime + 1));
  return call("/api/mission/finish", { token: u.token, mtoken: s.mtoken, result });
}
// an account whose set today includes `want` (accounts are numbered in order, so make them until one fits)
let accN = 0;
async function accountWith(want, levels = {}) {
  for (let i = 0; i < 80; i++) {
    const next = db.prepare("SELECT COALESCE(MAX(id), 0) + 1 AS n FROM users").get().n;
    if (pickDaily(next, dailyDay(clock.t), levels).includes(want)) return account("Day_" + want.slice(0, 6).replace(/-/g, "") + "_" + ++accN);
    await account("Filler_" + ++accN);
  }
  throw new Error("no account gets " + want);
}

await guard("houses on the server", async () => {
  const X = await account("Hs_X");
  giveRep(X, "fixer", 3600); giveRep(X, "broker", 3600);
  for (const [id, tier] of [["rob-ashgrove", "low"], ["rob-quarry", "mid"], ["rob-thornbury", "high"]]) {
    S_(13 * 60);
    const T = ROBBERY_TIERS[tier], x0 = cash(X), d = missionById(id);
    const r = await job(X, id, { loot: T.payout.max - T.payout.min, flags: ["scouted", "night"] });
    const want = Math.round(T.payout.max * bonusMax);
    expect(r.ok && r.total === want && cash(X) - x0 === want && want <= ROBBERY_PAY_RANGE[1] && r.rep.contact === d.contact,
      `${id} (${tier}, ${d.contact}): everything, scouted, at night pays $${want}, once, with ${d.contact} reputation`, { r: r.total, want });
    const again = await call("/api/mission/start", { token: X.token, id });
    expect(!again.ok, `${id}: robbed, so it can't be taken again straight away`, again);
  }
  const N = await account("Hs_New");
  const st = await call("/api/mission/status", { token: N.token });
  const row = (id) => st.missions.find((q) => q.id === id) || {};
  expect(row("rob-dunmore").status === "ready" && row("rob-pell").status === "ready" && row("rob-halcyon").status === "locked" && row("rob-glenmere").need === 3,
    "a new player: the new cottages are ready; the mid and high houses need Rep 2 and 3 with their contact");
});

let DS = null;   // an account doing the street-events daily (for the game part)
await guard("dailies", async () => {
  // three a day, the same set all day
  const A = await account("Daily_A");
  let st = await call("/api/mission/status", { token: A.token });
  const set0 = st.daily && st.daily.list.map((c) => c.id).join();
  expect(st.daily && st.daily.day === "2027-01-15" && st.daily.list.length === 3 && st.daily.list.every((c) => c.have === 0 && !c.done && !c.paid && c.reward >= 2000 && c.reward <= 5000) &&
    st.daily.resetAt === dayStartMs(clock.t) + 86400000 && set0 === pickDaily(A.id, "2027-01-15", L1).join(), "status: today's three challenges, nothing done, the reset at Arizona midnight", st.daily);
  S_(20 * 3600);   // 21:00 in Arizona, same day
  st = await call("/api/mission/status", { token: A.token });
  expect(st.daily.day === "2027-01-15" && st.daily.list.map((c) => c.id).join() === set0, "twenty hours later (still the same Arizona day): the same three", st.daily.list.map((c) => c.id));
  S_(3 * 3600);    // 00:00 the next day in Arizona (07:00 UTC)
  st = await call("/api/mission/status", { token: A.token });
  expect(st.daily.day === "2027-01-16" && st.daily.list.map((c) => c.id).join() === pickDaily(A.id, "2027-01-16", L1).join(), "past Arizona midnight: a new day's set", st.daily.list.map((c) => c.id));

  // a prize challenge: two street events (the server's own prize ledger), paid once
  const E = DS = await accountWith("street-events");
  const e0 = cash(E);
  st = await call("/api/mission/status", { token: E.token, daily: { list: [{ id: "street-events", have: 2 }] }, have: 99 });
  const ev = () => st.daily.list.find((c) => c.id === "street-events");
  expect(ev() && ev().have === 0 && cash(E) === e0, "what the browser sends doesn't count (no progress from the client)", ev());
  let p = await call("/api/prize", { token: E.token, kind: "ev-mugging", id: "dly-test-1" });
  S_(10);
  const tooSoon = await call("/api/prize", { token: E.token, kind: "ev-shootout", id: "dly-test-2" });
  S_(200);
  const p2 = await call("/api/prize", { token: E.token, kind: "ev-shootout", id: "dly-test-3" });
  const rep = await call("/api/prize", { token: E.token, kind: "ev-shootout", id: "dly-test-3" });
  expect(p.ok && p.amount === 300 && !tooSoon.ok && tooSoon.wait > 0 && p2.ok && p2.amount === 2000 && !rep.ok, "event prizes: the server's amounts, a second event within the group's gap is too soon, a repeat id is refused", { p, tooSoon, p2, rep });
  const before = cash(E);
  st = await call("/api/mission/status", { token: E.token });
  const reward = dailyById("street-events").reward;
  expect(ev().have === 2 && ev().done && !ev().paid && cash(E) === before, "two street events: the status shows the daily done (a status pays nothing)", st.daily);
  const cl = await call("/api/mission/daily", { token: E.token });
  const others = cl.paidNow.filter((x) => x.id !== "street-events").reduce((s, x) => s + x.reward, 0);
  expect(cl.ok && cl.paidNow.some((x) => x.id === "street-events" && x.reward === reward) && cl.list.find((c) => c.id === "street-events").paid && cash(E) === before + reward + others,
    `the game asks: the server pays the done daily, $${reward}`, cl);
  const c1 = cash(E);
  const cl2 = await call("/api/mission/daily", { token: E.token });
  st = await call("/api/mission/status", { token: E.token });
  expect(cl2.ok && !cl2.paidNow.length && cash(E) === c1 && ev().paid && dailyRows(E).filter((r) => r.source.endsWith(":street-events")).length === 1, "paid once: asking again pays nothing more", dailyRows(E));
  const gone = await call("/api/mission/daily", {});
  expect(gone && !gone.ok, "signed out: no dailies", gone);

  // a job challenge: robbing a house (a real job), counted from the finished job, paid with the finish
  const H = await accountWith("house-any");
  const r0 = await job(H, "courier-test", { loot: 0 });
  st = await call("/api/mission/status", { token: H.token });
  expect(r0.ok && st.daily.list.find((c) => c.id === "house-any").have === 0, "a test job counts for nothing");
  const cheat = await job(H, "rob-pell", { loot: 1000, cheats: true });
  st = await call("/api/mission/status", { token: H.token });
  expect(cheat.ok && cheat.total === 0 && st.daily.list.find((c) => c.id === "house-any").have === 0, "a cheated robbery counts for nothing");
  S_(25 * 60);
  const h0 = cash(H);
  const r = await job(H, "rob-orchard", { loot: 2000 });
  st = await call("/api/mission/status", { token: H.token });
  const hc = await call("/api/mission/daily", { token: H.token });
  const got = hc.paidNow.find((x) => x.id === "house-any");
  expect(r.ok && st.daily.list.find((c) => c.id === "house-any").done && got && got.reward === dailyById("house-any").reward && cash(H) - h0 === r.total + hc.paidNow.reduce((s, x) => s + x.reward, 0),
    "a robbery finished: the house daily is done (from the finished job), and paid when asked", hc);
  st = await call("/api/mission/status", { token: H.token });
  expect(st.daily.list.find((c) => c.id === "house-any").paid && dailyRows(H).filter((x) => x.source.endsWith(":house-any")).length === 1, "and only once");

  // crew: a crew member's daily is counted from the same job (they were in it)
  const C = await accountWith("crew-job");
  const mate = await account("Crew_Mate_" + accN);
  const c0 = cash(C);
  const rc = await job(C, "rob-kestrel", { loot: 500 }, [mate]);
  const cc = await call("/api/mission/daily", { token: C.token });
  expect(rc.ok && cc.list.find((c) => c.id === "crew-job").paid && cash(C) - c0 === rc.shares[C.name] + cc.paidNow.reduce((s, x) => s + x.reward, 0),
    "a job with a crew of two: the leader's crew daily is done and paid", cc);

  // reputation gates use the day's start: Rep 2 earned today doesn't open the mid-house daily until tomorrow
  const R = await account("Daily_R");
  giveRep(R, "fixer", 600, clock.t - 1000); giveRep(R, "broker", 600, clock.t - 1000);
  st = await call("/api/mission/status", { token: R.token });
  const today = st.daily.list.map((c) => c.id);
  expect(today.join() === pickDaily(R.id, st.daily.day, L1).join(), "reputation earned today doesn't change today's set", today);

  // the night house: the server's flag on the finished job
  let N = null;
  for (let i = 0; i < 80 && !N; i++) {
    const next = db.prepare("SELECT COALESCE(MAX(id), 0) + 1 AS n FROM users").get().n;
    const u = await account("Night_" + i);
    giveRep(u, "fixer", 600); giveRep(u, "broker", 600);
    if (pickDaily(next, dailyDay(clock.t), { fixer: 2, broker: 2 }).includes("house-mid-night")) N = u;
  }
  if (!N) { fail("no account gets the mid-house-at-night daily"); return; }
  st = await call("/api/mission/status", { token: N.token });
  expect(st.daily.list.some((c) => c.id === "house-mid-night"), "with Rep 2 since before today: a mid-tier house at night can be a daily");
  const day1 = await job(N, "rob-halcyon", { loot: 1000 });
  st = await call("/api/mission/status", { token: N.token });
  expect(day1.ok && st.daily.list.find((c) => c.id === "house-mid-night").have === 0, "a mid house robbed by day doesn't count");
  const night = await job(N, "rob-fenwick", { loot: 1000, flags: ["night"] });
  const nc = await call("/api/mission/daily", { token: N.token });
  expect(night.ok && nc.list.find((c) => c.id === "house-mid-night").paid, "robbed at night (the night flag the server took): done and paid", nc);
});

// ---------------------------------------------------------------- the game
const { ui } = await import("../src/game/ctx.js");
const ACC = await import("../src/game/account.js");
const ECO = await import("../src/game/economy.js");
const A = await import("../src/game/activity.js");
const AP = await import("../src/game/activity-places.js");
const SC = await import("../src/game/00-scene.js");
const ON = await import("../src/game/23-online.js");
const EN = await import("../src/game/missions/engine.js");
const SJm = await import("../src/game/missions/side-jobs.js");
const R = await import("../src/game/missions/robbery.js");
const PD = await import("../src/game/property-data.js");
const RS = await import("../src/game/dense-residential.js");
const CL = await import("../src/game/01-city-layout.js");
const eng = EN.missions;
const P = m["05"], V = m["04"], LW = m["11"], LL = m["14"], CB = m["18"], S = m["35"];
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
SJm.configureSideJobs({ sleep: async (ms) => { clock.t += ms; } });   // "too soon" waits on the server's clock
const settle = async (n = 40) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
let t = 0;
const run = (sec) => { for (let i = 0; i < Math.round(sec * 60); i++) { t += 1 / 60; clock.t += 1000 / 60; S.step(1 / 60, t); } };
const calm = () => { LW.law.stars = 0; LW.law.heat = 0; LW.law.reports.length = 0; LL.clearPolice(); };
const phase = () => (A.actCur() ? A.actCur().phase : "none");
const D = () => A.actCur().ctx.data;
const putAt = (x, z) => { A.dismountNow(x, z, 0); run(0.05); };
const stand = (x, z, sec) => { for (let i = 0; i < Math.max(1, Math.round(sec * 60)); i++) { P.player.pos.x = x; P.player.pos.z = z; P.player.vel.set(0, 0, 0); t += 1 / 60; clock.t += 1000 / 60; S.step(1 / 60, t); } };
const heal = () => { CB.pl.hp = 100; CB.pl.armor = 100; };
const endRun = () => { for (let i = 0; i < 15 * 60 && A.actCur(); i++) run(1 / 60); calm(); run(0.2); };
const skip = async (sec) => { for (let i = 0; i < sec; i++) { clock.t += 1000; eng.tick(1); await eng.waitSend(); } await settle(); };
run(1); await settle(); run(0.2); await settle(); run(0.2); await settle();
if (!NEWMAP) { console.log("the houses and street events are on the redeveloped map only: nothing more to check here"); process.exit(fails ? 1 : 0); }
const SE = await import("../src/game/missions/street-events.js");

await guard("houses on the map", async () => {
  const hs = R.robberyHouses(), plots = PD.plotsFrom(RS.RES);
  const homes = new Set([...PD.resolveDoors(plots).values()].map((d) => d.plot));
  const mine = hs.filter((h) => HOUSES_2.includes(h.def));
  const clear = (x, z) => !CL.nearColliders(x, z, 1.5).some((c) => !c.off && c.h > 0.5 && !(c.y0 > 1.7) && x > c.x0 - 0.3 && x < c.x1 + 0.3 && z > c.z0 - 0.3 && z < c.z1 + 0.3);
  expect(hs.length === ALL.length && mine.length === HOUSES_2.length && new Set(hs.map((h) => h.plot)).size === hs.length && mine.every((h) => !homes.has(h.plot)),
    `all ${hs.length} houses on the built map, the ${mine.length} new ones each on a plot of its own that no buyable home uses`);
  const far = mine.filter((h) => Math.hypot(h.plot.x - h.def.near[0], h.plot.z - h.def.near[1]) > 4).map((h) => h.def.id);
  expect(!far.length, "each new house took the plot it names (within 4 m)", far);
  const bad = mine.filter((h) => !(clear(h.door.x, h.door.z) && clear(h.win.x, h.win.z) && clear(h.start.x, h.start.z))).map((h) => h.def.id);
  expect(!bad.length, "their doors, windows and start circles are on open ground", bad);
  const places = AP.allPlaces();
  const clash = [];
  for (const h of mine) for (const q of places) if (q.id !== h.def.id && !q.id.startsWith("sev-") && Math.hypot(q.x - h.start.x, q.z - h.start.z) < R.ROB.startR + (q.r || 6) + 1) clash.push(h.def.id + "~" + q.id);
  expect(!clash.length, "no new house's start circle overlaps another activity's place", clash);
  expect(mine.every((h) => { const d = A.actDef(h.def.id); return d && d.needs === "foot" && d.missionLoot; }), "each is an activity (on foot at its door) that reports its loot to the 37.5 bridge");
  expect(new Set(hs.map((h) => h.origin.y)).size === hs.length, "each interior at its own height over its plot");
});

let LEAD = null;
await guard("sign in", async () => {
  const su = await ACC.signUp("Lead_D", "long enough 6");
  if (!su.ok) throw new Error("sign up failed: " + JSON.stringify(su));
  await settle(); ECO.startEconomy(); await settle();
  LEAD = { name: "Lead_D", token: ACC.sessionToken(), id: db.prepare("SELECT id FROM users WHERE name = 'Lead_D'").get().id };
  world.wallet.balance(LEAD.id);
  eng.reset();
  await eng.refresh();
  expect(ECO.econ.on && eng.status() && eng.status().daily && eng.status().daily.list.length === 3, "signed in as Lead_D: the engine's status carries today's three challenges");
});

await guard("a broker's cottage, robbed in the game", async () => {
  const H = R.houseOf("rob-ashgrove");
  const l0 = cash(LEAD);
  calm(); const p = AP.place(H.def.id); putAt(p.x, p.z);
  A.actKey("race"); run(0.6); for (let i = 0; i < 600 && phase() === "count"; i++) run(1 / 60);
  await settle(); run(0.1); await settle();
  expect(phase() === "run" && eng.current() && eng.current().id === "rob-ashgrove", "Ashgrove Lane (the broker's, Rep 1): the run reserves the job", { phase: phase(), cur: eng.current() && eng.current().id });
  stand(H.door.x, H.door.z, 0.05); A.actKey("race"); run(0.2);   // kick the door in
  const T_ = R.__test, items = T_.itemsOf(H), safeK = items.findIndex((it) => it.kind === "safe");
  const by = (it) => { const dx = H.origin.x - it.x, dz = H.origin.z - it.z, d = Math.hypot(dx, dz) || 1; return [it.x + (dx / d) * 0.9, it.z + (dz / d) * 0.9]; };
  const [sx, sz] = by(items[safeK]); stand(sx, sz, 0.05); A.actKey("use"); stand(sx, sz, H.T.drillSec + 1); heal();
  const di = T_.doorIn(H); stand(di.x, di.z, 0.05); A.actKey("use"); run(0.4);
  calm(); run(0.5);
  expect(phase() === "results" && A.actCur().res.won, "drilled the safe, out with the cash (nothing to fence): won", { phase: phase(), st: A.actCur() && A.actCur().ctx && A.actCur().ctx.data.S && A.actCur().ctx.data.S.st });
  await settle(); await skip(H.T.minTime + 5);
  const cur = eng.current(), want = ROBBERY_TIERS.low.payout.min + items[safeK].value;
  const st = eng.status() || {};
  expect(cur && cur.phase === "done" && cur.result.total === want && cash(LEAD) - l0 === want && st.rep && st.rep.broker.xp > 0,
    `paid once through the bridge ($3,000 + the safe = $${want}) and the broker's reputation went up`, { cur: cur && cur.result, got: cash(LEAD) - l0 });
  endRun(); eng.clear();
});

// ---------------------------------------------------------------- the street events
const ev = (k) => SE.liveEvent(k);
const prizeRows = (u, kind) => db.prepare("SELECT amount FROM ledger WHERE user_id = ? AND reason = 'prize' AND source LIKE ?").all(u.id, kind + ":%").length;
// start one near me, walk (or drive) into its circle and press E
function stepIn(kind) {
  calm(); heal();
  const f = P.player.pos, e = SE.spawnEvent(kind, [f.x, f.z]);
  if (!e) return null;
  const d = Math.hypot(e.x - f.x, e.z - f.z);
  if (V.car !== V.ownCar || P.session.mode === "drive") { /* (driving: move the car) */ }
  if (P.session.mode === "drive") { V.car.pos.set(e.x, V.car.pos.y, e.z); V.car.vel.set(0, 0, 0); run(0.1); }
  else putAt(e.x, e.z);
  const zone = A.zoneHere();
  A.actKey("use"); run(0.6);
  for (let i = 0; i < 600 && phase() === "count"; i++) run(1 / 60);
  return { e, d, zone };
}
function nextEvent() { S_(200); endRun(); calm(); heal(); }
const OUT = { won: 0 };

await guard("street events (signed in)", async () => {
  SE.configureStreetEvents({ auto: false });
  const startCash = cash(LEAD);
  // the mugging: E in the circle, the mugger down, $300 once
  let s = stepIn("mugging");
  expect(s && s.d >= 50 && s.d <= 140 && s.zone && s.zone.id === "sev-mugging" && AP.place("sev-mugging"), "a mugging starts 50-140 m away, on a curb; its circle is a zone", s && { d: s.d, zone: s.zone && s.zone.id });
  expect(phase() === "run" && D().S && D().S.peds.length === 1 && D().S.peds[0].mgKind === "thug", "E steps in: the run starts, a mugger (fists) is there", { phase: phase() });
  let c0 = cash(LEAD);
  for (const p of D().S.peds) p.hp = 0;
  run(0.5); await settle(); run(0.3); await settle();
  expect(phase() === "results" && A.actCur().res.won, "the mugger down: won");
  await settle(); await settle();
  expect(prizeRows(LEAD, "ev-mugging") === 1 && cash(LEAD) - c0 >= 300, "paid $300 once by the server (ev-mugging)", cash(LEAD) - c0);
  A.actKey("race"); run(0.3);
  expect(!A.actCur() || A.actCur().phase === "results" || A.actCur().ctx.data.used, "ENTER at the results can't play the same event again");
  nextEvent();
  expect(!ev("mugging") && !A.zoneHere(), "the event is gone afterwards (no circle, no marker)");

  // the gang shootout
  s = stepIn("shootout");
  expect(phase() === "run" && D().S.peds.length === 4 && D().S.peds.some((p) => p.mgKind === "gunman"), "a gang shootout: four of them, guns", D().S && D().S.peds.length);
  run(1);
  expect(phase() === "run" && !D().won, "not won while they're standing");
  c0 = cash(LEAD);
  for (const p of D().S.peds) p.hp = 0;
  run(0.5); await settle(); await settle();
  expect(phase() === "results" && A.actCur().res.won && prizeRows(LEAD, "ev-shootout") === 1 && cash(LEAD) - c0 >= 2000, "all of them down: won, $2,000 once", cash(LEAD) - c0);
  nextEvent();

  // the crashed armored van: guards, then the cash at the back doors
  s = stepIn("van");
  const van = D().van;
  expect(phase() === "run" && van && V.vehicles.includes(van) && van.noEnter && D().S.peds.length === 2, "a crashed armored van (solid, can't be driven) and two guards", D().S && D().S.peds.length);
  for (const p of D().S.peds) p.hp = 0;
  run(0.3);
  expect(D().st === "grab" && !D().won, "guards down: now the cash");
  const sn = Math.sin(van.heading), cs = Math.cos(van.heading), rr = van.halfL + 0.9;
  c0 = cash(LEAD);
  stand(van.pos.x - sn * rr, van.pos.z - cs * rr, 3.4); run(0.3); await settle(); await settle();
  expect(phase() === "results" && A.actCur().res.won && prizeRows(LEAD, "ev-van") === 1 && cash(LEAD) - c0 >= 3000, "3 s at the back doors: the cash taken, $3,000 once", cash(LEAD) - c0);
  endRun();
  expect(!V.vehicles.includes(van), "the van is gone afterwards");
  nextEvent();

  // the car thief (in a car)
  const oc = V.ownCar;
  oc.wreck = false; oc.health = 100; oc.pos.set(P.player.pos.x, oc.pos.y, P.player.pos.z);
  A.seatNow(oc); run(0.2);
  s = stepIn("carjack");
  run(0.1);
  const sus = D().sus;
  expect(phase() === "run" && sus && V.vehicles.includes(sus) && sus.motorInput, "a car being stolen: E (in your car) and the thief pulls away", { phase: phase() });
  run(2);
  const moved = Math.hypot(sus.pos.x - s.e.rx, sus.pos.z - s.e.rz);
  sus.health = 10;
  c0 = cash(LEAD);
  run(0.3); await settle(); await settle();
  expect(moved > 1 && phase() === "results" && A.actCur().res.won && prizeRows(LEAD, "ev-carjack") === 1 && cash(LEAD) - c0 >= 800, "it drives off; disabled: won, $800 once", { moved, got: cash(LEAD) - c0 });
  endRun();
  expect(!V.vehicles.includes(sus), "the thief's car is gone afterwards");
  nextEvent();

  // the police chase
  s = stepIn("chase");
  const sus2 = D().sus, cop = D().cop;
  expect(phase() === "run" && sus2 && cop && cop.kind === "evcop" && cop.noEnter, "a police chase: the suspect and a cruiser on its tail (not a real police unit)");
  run(1);
  sus2.wreck = true;
  c0 = cash(LEAD);
  run(0.3); await settle(); await settle();
  expect(phase() === "results" && A.actCur().res.won && prizeRows(LEAD, "ev-chase") === 1 && cash(LEAD) - c0 >= 1500 && LW.law.stars === 0, "the suspect wrecked: won, $1,500 once, no stars", cash(LEAD) - c0);
  endRun();
  expect(!V.vehicles.includes(sus2) && !V.vehicles.includes(cop), "both cars gone afterwards");
  nextEvent();

  // the rare car (on foot): get in, deliver it
  A.dismountNow(P.player.pos.x + 3, P.player.pos.z, 0); run(0.2);
  s = stepIn("rare");
  const rc = D().rare, Q = D().drop;
  const qd = Q ? Math.hypot(Q.x - s.e.x, Q.z - s.e.z) : 0;
  expect(phase() === "run" && rc && Q && qd >= 300 && qd <= 650, "a rare car at the curb and a drop-off 350-600 m away", { qd });
  A.seatNow(rc); rc.pos.set(Q.rx, rc.pos.y, Q.rz); rc.vel.set(0, 0, 0); rc.group.position.copy(rc.pos);
  c0 = cash(LEAD);
  run(0.5); await settle(); await settle();
  expect(phase() === "results" && A.actCur().res.won && prizeRows(LEAD, "ev-rare") === 1 && cash(LEAD) - c0 >= 2500, "driven there and stopped: delivered, $2,500 once", cash(LEAD) - c0);
  endRun();
  expect(!V.vehicles.includes(rc) && P.session.mode === "foot", "the buyer takes the car (you're out on the street)");
  nextEvent();

  // the dailies: the game asks the server to pay a done one as soon as a status shows it (SE.claim)
  SE.configureStreetEvents({ claim: true });
  const c2 = cash(LEAD), n0 = calls.filter((c) => c === "/api/mission/daily").length;
  await eng.refresh(); await settle(); await settle();
  const dl = eng.status().daily, paidL = dl.list.filter((c) => c.paid);
  expect(cash(LEAD) > startCash && dl.list.every((c) => !c.done || c.paid) && cash(LEAD) - c2 === paidL.reduce((s, c) => s + c.reward, 0) && calls.filter((c) => c === "/api/mission/daily").length - n0 <= 1,
    "events paid into the wallet; any daily they finished paid by the server when the game asked", { list: dl.list, got: cash(LEAD) - c2 });
  SE.configureStreetEvents({ claim: false });
  OUT.won = 6;

  // the server's pace: a second event pay right after one is too soon (the game waits it out and asks again)
  s = stepIn("mugging");
  for (const p of D().S.peds) p.hp = 0;
  run(0.5); await settle(); await settle();
  const n1 = prizeRows(LEAD, "ev-mugging");
  expect(n1 === 2, "another mugging later: paid again (its own run)", n1);
  endRun(); calm();
  const quick = await call("/api/prize", { token: LEAD.token, kind: "ev-shootout", id: "quick-one-1" });
  expect(!quick.ok && quick.wait > 0, "a shootout claimed seconds after: too soon (one event pay per gap)", quick);
});

await guard("never during a job or an activity", async () => {
  SE.configureStreetEvents({ auto: true, every: [1, 1], life: 3 });
  S_(200);
  const r = await eng.start("rob-wicker");
  run(0.5); await settle();
  const n0 = SE.SE_STATE.spawned;
  expect(r.ok && SE.whyNot() === "job", "on a job taken on the board: no events", { r, why: SE.whyNot(), cur: A.actCur() && [A.actCur().def.id, phase()] });
  run(4);
  expect(SE.SE_STATE.spawned === n0, "none started in 4 s on the job", SE.SE_STATE.spawned - n0);
  expect(A.actDef("sev-mugging").canStart() === "THE EVENT IS OVER" || /JOB/.test(A.actDef("sev-mugging").canStart()), "and an event can't be stepped into");
  await eng.fail(); eng.clear(); run(0.3); await settle();
  // an activity running: none either
  const hp = AP.place("rob-birch"); putAt(hp.x, hp.z);
  A.actKey("race"); run(0.6); for (let i = 0; i < 600 && phase() === "count"; i++) run(1 / 60);
  await settle();
  expect(phase() === "run" && SE.whyNot() === "activity", "a robbery running: no events");
  run(3);
  expect(SE.SE_STATE.spawned === n0, "none started during it");
  A.actKey("quit"); run(0.5); await settle(); eng.clear(); calm(); run(0.3);
  // free roam: one comes along, near you; nobody steps in: it fades
  putAt(hp.x + 40, hp.z); SE.SE_STATE.wait = 0.5;
  run(1.5);
  const k = SE.SE_STATE.last, e = k && ev(k);
  const d = e ? Math.hypot(e.x - P.player.pos.x, e.z - P.player.pos.z) : -1;
  expect(SE.SE_STATE.spawned === n0 + 1 && e && d > 40 && d < 160, "free roam: an event comes along on its own, near you", { k, d });
  const f0 = SE.SE_STATE.faded;
  SE.configureStreetEvents({ every: [600, 600] });
  run(4);
  expect(SE.SE_STATE.faded === f0 + 1 && !ev(k), "nobody stepped in: it fades");
  SE.configureStreetEvents({ auto: false, life: 120, every: [180, 360] });
});

await guard("a friend's event: walk in and join", async () => {
  const net = SC.net;
  net.state = "on"; net.id = "me1"; net.name = "Lead_D"; net.ws = { readyState: 1, send() {} };
  ON.addPeer("p3", "Host_F");
  const peer = net.peers.get("p3");
  const f = P.player.pos, spot = SE.curbSpot(() => 0.37, f.x, f.z, 60, 120);
  const params = { x: spot.x, z: spot.z, h: spot.h, rx: spot.rx, rz: spot.rz, rh: spot.rh, seed: 4242 };
  peer.st = { m: "f", p: [spot.x + 1, 0, spot.z], h: 0, sp: 0 }; peer.x = spot.x + 1; peer.z = spot.z; peer.y = 0;
  peer.st.ao = ["frsid1", "sev-shootout", 0, 10, ["p3"], 77, params];
  run(0.3);
  const e = ev("shootout");
  expect(e && e.remote === "frsid1" && Math.hypot(e.x - spot.x, e.z - spot.z) < 0.1, "a friend opened a shootout: it shows at their spot in my game", e);
  const c0 = cash(LEAD);
  putAt(spot.x, spot.z); run(0.3);
  expect(A.actCur() && A.actCur().owner === "p3", "walking into the circle joins their crew", A.actCur() && A.actCur().owner);
  peer.st.ao = ["frsid1", "sev-shootout", 1, 2, ["p3", "me1"], 77, params, { st: "fight", l: 5, g: 0, v: 0, x: 0, e: [] }];
  run(0.3);
  peer.st.ao = ["frsid1", "sev-shootout", 2, 150, ["p3", "me1"], 77, params, { st: "fight", l: 5, g: 0, v: 0, x: 0, e: [] }];
  for (let i = 0; i < 300 && phase() !== "run"; i++) run(1 / 60);
  expect(phase() === "run" && !A.actCur().ctx.owner, "the friend starts it: I'm in their run");
  peer.st.ao = ["frsid1", "sev-shootout", 2, 140, ["p3", "me1"], 77, params, { st: "won", l: 0, g: 0, v: 1, x: 0, e: [] }];
  run(0.3);
  peer.st.ao = ["frsid1", "sev-shootout", 3, 9, ["p3", "me1"], 77, params, { st: "won", l: 0, g: 0, v: 1, x: 0, e: [] }];
  run(0.3); await settle(); await settle();
  expect(phase() === "results" && A.actCur().res.won && cash(LEAD) - c0 >= 2000 && prizeRows(LEAD, "ev-shootout") === 2, "their crew wins: my game asks for my own pay, $2,000 once", { got: cash(LEAD) - c0 });
  ON.removePeer("p3"); net.state = "off"; net.ws = null;
  endRun();
  expect(!ev("shootout"), "their event is gone from my game once it's over");
});

// ---------------------------------------------------------------- the job board's "Today" list
await guard("board", async () => {
  const vite = await createServer({ configFile: false, logLevel: "silent", appType: "custom", server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, include: [] } });
  try {
    const JB = await vite.ssrLoadModule("/src/ui/job-board.jsx");
    await eng.refresh();
    const d = JB.boardData(eng, { state: "signed" });
    const out = renderToStaticMarkup(React.createElement(JB.JobBoardPanel, { engine: eng, account: { state: "signed" } }));
    expect(d.daily && d.daily.list.length === 3 && /data-daily/.test(out) && />Today</.test(out) && (out.match(/data-daily-row=/g) || []).length === 3 && /new challenges in \d+ h/.test(out),
      "the job board shows Today: the three challenges, progress or Paid, the reward, when they reset");
    // guests: no dailies, no API call
    ACC.playAsGuest(); await settle();
    eng.reset();
    calls.length = 0;
    const g = JB.boardData(eng, { state: "guest" });
    const gout = renderToStaticMarkup(React.createElement(JB.JobBoardPanel, { engine: eng, account: { state: "guest" } }));
    expect(!g.daily && !/data-daily/.test(gout) && calls.length === 0, "guests: no Today list, no API call");
  } finally { await vite.close(); }
});

await guard("guests play an event for fun", async () => {
  ECO.startEconomy(); await settle();
  calls.length = 0;
  const w0 = m["38"].wallet || 0;
  const s = stepIn("shootout");
  expect(s && phase() === "run", "a guest steps into a shootout");
  for (const p of D().S.peds) p.hp = 0;
  run(0.5); await settle(); await settle();
  expect(phase() === "results" && A.actCur().res.won && (m["38"].wallet || 0) === w0 && calls.length === 0, "won for fun: nothing paid, zero API calls", { calls, w: (m["38"].wallet || 0) - w0 });
  endRun();
});

console.log(fails ? `\n${fails} check(s) failed` : "\ncheck:daily passed");
process.exit(fails ? 1 : 0);
