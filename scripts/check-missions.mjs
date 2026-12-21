// Online plan 37.1: the mission engine, server reservation, tokens and payouts (PLAN.md "Missions",
// "Playing missions with friends"). Headless: the real worker World in Node (worker-harness) and the real game.
//  - the data: the built-in test mission passes the format check; broken definitions are refused;
//  - the live world never starts a test mission (no money from it); the dev world does;
//  - a session is needed; a mission token is needed to finish; a second finish with the same token is refused;
//  - too fast, too much loot and bad numbers are refused and logged; nothing is paid for them;
//  - one payout per player through the wallets (reason "mission", one ledger row each); fail pays nothing;
//  - per-player cooldowns (fake clock), XP per account, cheats pay nothing and give no XP;
//  - crews: invites must be accepted, the crew bonus (+25% per extra player, max 4), the split sums to the total and
//    keeps 15% each, a member who leaves or never accepts gets nothing; crew-only refuses a solo start and a
//    finish when nobody joined;
//  - a reservation outlives its max time by the 2-minute hold, then expires with no pay;
//  - the test mission runs start to finish through engine.js in the game, signed in (paid) and as a guest (no
//    server call, no pay), and missionList() shows ready / active / cooldown for the 37.6 job menu.
// Exit code 1 on any failure.   npm run check:missions
import { bootGame } from "./headless.mjs";
import { makeWorld } from "./worker-harness.mjs";
import { MIGRATIONS } from "../worker/db.js";
import { MISSIONS_SCHEMA } from "../worker/missions.js";
import { TEST_MISSION, checkMission, registerMissions, missionById } from "../src/game/missions/catalogue.js";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);
const expect = (c, m, info) => (c ? ok(m) : fail(m + (info !== undefined ? ": " + JSON.stringify(info) : "")));

// ---------------------------------------------------------------- the data
expect(checkMission(TEST_MISSION).length === 0, "the built-in test mission passes the format check", checkMission(TEST_MISSION));
const broken = [
  { ...TEST_MISSION, id: "Bad Id" }, { ...TEST_MISSION, crew: { min: 1, max: 5 } }, { ...TEST_MISSION, cooldown: 2 },
  { ...TEST_MISSION, cooldown: 90 }, { ...TEST_MISSION, payout: { min: 500, max: 100 } }, { ...TEST_MISSION, risk: "Mild" },
  { ...TEST_MISSION, limits: { minTime: 30, maxTime: 20, maxLoot: 0 } }, { ...TEST_MISSION, steps: [] },
  { ...TEST_MISSION, crewOnly: true, crew: { min: 1, max: 4 } }, { ...TEST_MISSION, bonuses: { night: 3 } },
];
expect(broken.every((m) => checkMission(m).length > 0), "broken definitions are refused (id, crew, cooldown 5-60, payout, risk, times, steps, crew only, bonus)");
let threw = false;
try { registerMissions({ ...TEST_MISSION, id: "broken-one", cooldown: 0 }); } catch { threw = true; }
expect(threw && !missionById("broken-one"), "registerMissions throws on a broken mission (a bad data file fails its check)");
// a crew-only mission and a short one for the checks (registered here only)
registerMissions({ ...TEST_MISSION, id: "crew-test", name: "Crew Test", crewOnly: true, crew: { min: 2, max: 4 }, cooldown: 10, xp: 250 });
expect(MIGRATIONS.includes(MISSIONS_SCHEMA), "the missions tables are an appended migration");

// ---------------------------------------------------------------- the server
await bootGame();
const W = await makeWorld();
const { call, raw, clock, db, world } = W;
const S = (sec) => { clock.t += sec * 1000; };
const users = {};
for (const n of ["Lead_A", "Mate_B", "Mate_C", "Mate_D", "Mate_E"]) {
  const r = await call("/api/signup", { name: n, password: "long enough 1" });
  users[n] = { token: r.token, id: db.prepare("SELECT id FROM users WHERE name = ?").get(n).id };
}
const A = users.Lead_A, B = users.Mate_B, C = users.Mate_C, D = users.Mate_D, E = users.Mate_E;
const cash = (u) => { world.wallet.balance(u.id); return db.prepare("SELECT cash + bank AS t FROM wallets WHERE user_id = ?").get(u.id).t; };
const ledger = (u) => db.prepare("SELECT reason, source, amount FROM ledger WHERE user_id = ? AND reason = 'mission' ORDER BY id").all(u.id);
const logs = (kind) => db.prepare("SELECT COUNT(*) AS n FROM mission_log WHERE kind = ?").get(kind).n;
const xp = (u) => db.prepare("SELECT xp, jobs FROM mission_xp WHERE user_id = ?").get(u.id) || { xp: 0, jobs: 0 };
for (const u of [A, B, C, D, E]) cash(u);   // open the wallets ($1,000 each)

let r = await call("/api/mission/start", { token: A.token, id: "courier-test" });
expect(!r.ok && /No such job/.test(r.error), "the live world never starts a test mission (no money from it)", r);
r = await call("/api/mission/status", { token: A.token });
expect(r.ok && !r.missions.some((m) => m.id === "courier-test"), "the live world doesn't list test missions", r.missions);
world.missions.allowTest = true;   // the dev world (env DEV_MISSIONS = "1")

let x = await raw("/api/mission/start", { id: "courier-test" });
expect(x.status === 401, "no session: mission routes refuse (401)", x.status);
r = await call("/api/mission/start", { token: A.token, id: "no-such-job" });
expect(!r.ok, "an unknown mission is refused");
r = await call("/api/mission/finish", { token: A.token, result: { loot: 0 } });
expect(!r.ok && /token required/i.test(r.error), "finish without a mission token is refused", r);
r = await call("/api/mission/finish", { token: A.token, mtoken: "ab".repeat(32), result: { loot: 0 } });
expect(!r.ok && /token required/i.test(r.error), "finish with a made-up mission token is refused", r);

const st = await call("/api/mission/start", { token: A.token, id: "courier-test" });
expect(st.ok && /^[0-9a-f]{64}$/.test(st.mtoken) && /^[0-9a-f]{12}$/.test(st.ref), "start reserves the job and returns a random mission token and ref", st);
expect(!db.prepare("SELECT COUNT(*) AS n FROM missions WHERE token_hash = ?").get(st.mtoken).n && !JSON.stringify(db.prepare("SELECT * FROM missions").all()).includes(st.mtoken), "only the token's hash is stored");
r = await call("/api/mission/start", { token: A.token, id: "courier-test" });
expect(!r.ok && /already on a job/.test(r.error), "a second start while on a job is refused", r);
r = await call("/api/mission/status", { token: A.token });
expect(r.active && r.active.ref === st.ref && r.active.leader && !r.active.held && r.missions.find((m) => m.id === "courier-test").status === "active", "status shows the running job", r.active);

const before = cash(A);
r = await call("/api/mission/finish", { token: A.token, mtoken: st.mtoken, result: { loot: 0 } });
expect(!r.ok && /fast/.test(r.error) && logs("too_fast") === 1 && cash(A) === before, "an impossibly fast finish is refused and logged, nothing paid", r);
S(20);
r = await call("/api/mission/finish", { token: A.token, mtoken: st.mtoken, result: { loot: 999999 } });
expect(!r.ok && /loot/.test(r.error) && logs("too_much_loot") === 1 && cash(A) === before, "more loot than the job holds is refused and logged, nothing paid", r);
for (const bad of [-5, 1.5, "100", NaN, 1e300]) {
  r = await call("/api/mission/finish", { token: A.token, mtoken: st.mtoken, result: { loot: bad } });
  if (r.ok) fail("loot " + bad + " was accepted");
}
expect(logs("bad_result") >= 4 && cash(A) === before, "negative, fractional, text and huge loot are refused and logged");
r = await call("/api/mission/finish", { token: B.token, mtoken: st.mtoken, result: { loot: 0 } });
expect(!r.ok && logs("not_leader") === 1, "another player can't finish with the leader's token", r);
r = await call("/api/mission/finish", { token: A.token, mtoken: st.mtoken, result: { loot: 500, flags: ["onTime", "bogus", "onTime"] } });
// 1000 + 500 loot = 1500, +10% onTime = 1650; solo, no crew bonus
expect(r.ok && r.total === 1650 && r.shares.Lead_A === 1650 && cash(A) === before + 1650, "finish pays once: base + loot, listed bonus flags only ($1,650)", r);
expect(ledger(A).length === 1 && ledger(A)[0].source === `mission:${st.ref}:${A.id}`, "one ledger row, reason mission, source mission:<ref>:<uid> (no token in the ledger)", ledger(A));
const firstUntil = r.cooldownUntil;
r = await call("/api/mission/finish", { token: A.token, mtoken: st.mtoken, result: { loot: 500 } });
expect(!r.ok && cash(A) === before + 1650 && ledger(A).length === 1 && logs("replay") === 1, "a second finish with the same token is refused (no double payout), logged", r);
expect(xp(A).xp === 100 && xp(A).jobs === 1, "XP recorded for the account", xp(A));

// cooldown
r = await call("/api/mission/start", { token: A.token, id: "courier-test" });
expect(!r.ok && /again in 5:00/.test(r.error), "the cooldown is honoured (5 real minutes from the data)", r);
r = await call("/api/mission/status", { token: A.token });
const row = r.missions.find((m) => m.id === "courier-test");
expect(row.status === "cooldown" && row.until === firstUntil && r.cooldowns["courier-test"] === firstUntil && r.xp === 100, "status shows the cooldown and XP", row);
S(5 * 60 - 1);
r = await call("/api/mission/start", { token: A.token, id: "courier-test" });
expect(!r.ok, "still on cooldown a second before it ends");
S(2);
const st2 = await call("/api/mission/start", { token: A.token, id: "courier-test" });
expect(st2.ok, "the job opens again after its cooldown", st2);
S(30);
const mid = cash(A);
r = await call("/api/mission/fail", { token: A.token, mtoken: st2.mtoken });
expect(r.ok && r.failed && cash(A) === mid, "fail ends the job and pays nothing");
r = await call("/api/mission/finish", { token: A.token, mtoken: st2.mtoken, result: { loot: 0 } });
expect(!r.ok && cash(A) === mid, "a failed job can't be finished afterwards");
r = await call("/api/mission/status", { token: A.token });
expect(!r.active && !r.cooldowns["courier-test"], "a failed job sets no cooldown (no extra penalty)", r);

// cheats on: no pay, no XP
const st3 = await call("/api/mission/start", { token: A.token, id: "courier-test" });
S(15);
r = await call("/api/mission/finish", { token: A.token, mtoken: st3.mtoken, result: { loot: 1000, cheats: true } });
expect(r.ok && r.total === 0 && r.cheats && cash(A) === mid && xp(A).xp === 100, "cheats on: the job ends with no pay and no XP", r);
S(5 * 60 + 1);

// ---------------------------------------------------------------- crews
r = await call("/api/mission/start", { token: A.token, id: "crew-test" });
expect(!r.ok && /2 players|crew/i.test(r.error), "crew only refuses a solo start", r);
r = await call("/api/mission/start", { token: A.token, id: "crew-test", crew: ["Mate_B", "Mate_C", "Mate_D", "Mate_E"] });
expect(!r.ok && /4/.test(r.error), "more than 4 players is refused", r);
r = await call("/api/mission/start", { token: A.token, id: "crew-test", crew: ["Nobody_Here"] });
expect(!r.ok, "an unknown crew name is refused");
r = await call("/api/mission/start", { token: A.token, id: "crew-test", crew: ["Mate_B", "Mate_C"], split: { Lead_A: 75, Mate_B: 15, Mate_C: 10 } });
expect(!r.ok && /15%/.test(r.error), "a split under 15% for anyone is refused", r);
r = await call("/api/mission/start", { token: A.token, id: "crew-test", crew: ["Mate_B", "Mate_C"], split: { Lead_A: 50, Mate_B: 20, Mate_C: 20 } });
expect(!r.ok && /100/.test(r.error), "a split that doesn't sum to 100% is refused", r);
r = await call("/api/mission/start", { token: A.token, id: "crew-test", crew: ["Mate_B", "Mate_C"], split: { Lead_A: 50, Mate_B: 35, Mate_X: 15 } });
expect(!r.ok, "a split naming someone outside the crew is refused");

const cs = await call("/api/mission/start", { token: A.token, id: "crew-test", crew: ["mate_b", "Mate_C"], split: { Lead_A: 50, mate_b: 35, Mate_C: 15 } });
expect(cs.ok && cs.crew.map((c) => c.name).join() === "Lead_A,Mate_B,Mate_C", "a crew job starts with invited names (not case-sensitive)", cs);
r = await call("/api/mission/status", { token: B.token });
expect(!r.active && r.invites.length === 1 && r.invites[0].ref === cs.ref && r.invites[0].leader === "Lead_A" && r.invites[0].sharePct === 35 && r.invites[0].players === 3, "an invited player sees the invite (leader, players, their share)", r.invites);
const cBusy = await call("/api/mission/start", { token: C.token, id: "courier-test" });
expect(cBusy.ok, "an invite alone doesn't lock a player into the job (no griefing by naming someone)", cBusy);
await call("/api/mission/fail", { token: C.token, mtoken: cBusy.mtoken });
r = await call("/api/mission/accept", { token: D.token, ref: cs.ref, accept: true });
expect(!r.ok, "a player who wasn't invited can't accept");
r = await call("/api/mission/accept", { token: B.token, ref: cs.ref, accept: true });
expect(r.ok && r.ref === cs.ref, "the invited player accepts", r);
r = await call("/api/mission/start", { token: B.token, id: "courier-test" });
expect(!r.ok && /already on a job/.test(r.error), "an accepted member is on the job (can't start another)", r);
r = await call("/api/mission/status", { token: B.token });
expect(r.active && r.active.ref === cs.ref && !r.active.leader, "the member's status shows the crew job", r.active);
r = await call("/api/mission/finish", { token: B.token, mtoken: cs.mtoken, result: { loot: 0 } });
expect(!r.ok, "a member can't finish (leader only)");
S(15);
const [a0, b0, c0] = [cash(A), cash(B), cash(C)];
r = await call("/api/mission/finish", { token: A.token, mtoken: cs.mtoken, result: { loot: 1000 } });
// base 1000 + 1000 loot = 2000; 2 accepted players: +25% = 2500; the 50/35 split renormalised: 1471 + 1029
const sum = Object.values(r.shares || {}).reduce((s, v) => s + v, 0);
expect(r.ok && r.total === 2500 && sum === 2500 && r.shares.Lead_A === 1471 && r.shares.Mate_B === 1029 && !("Mate_C" in r.shares), "crew bonus for accepted players only; the leader's split sums to the total", r);
expect(cash(A) === a0 + 1471 && cash(B) === b0 + 1029 && cash(C) === c0, "each share is paid to its own account; the one who never accepted gets nothing");
r = await call("/api/mission/status", { token: C.token });
expect(!r.cooldowns["crew-test"] && r.invites.length === 0, "no cooldown for the one who never accepted; the invite is gone", r);
r = await call("/api/mission/status", { token: B.token });
expect(r.cooldowns["crew-test"] && r.xp === 250, "the member gets the cooldown and the XP", r);

S(11 * 60);
const lone = await call("/api/mission/start", { token: A.token, id: "crew-test", crew: ["Mate_E"] });
S(15);
r = await call("/api/mission/finish", { token: A.token, mtoken: lone.mtoken, result: { loot: 0 } });
expect(!r.ok && logs("crew_short") === 1, "a crew-only job nobody joined can't be finished solo (logged)", r);
await call("/api/mission/fail", { token: A.token, mtoken: lone.mtoken });
const c4 = await call("/api/mission/start", { token: A.token, id: "crew-test", crew: ["Mate_B", "Mate_C", "Mate_D"] });
for (const u of [B, C, D]) await call("/api/mission/accept", { token: u.token, ref: c4.ref, accept: true });
S(15);
const four = [A, B, C, D].map(cash);
r = await call("/api/mission/finish", { token: A.token, mtoken: c4.mtoken, result: { loot: 0 } });
const shares4 = ["Lead_A", "Mate_B", "Mate_C", "Mate_D"].map((n) => r.shares[n]);
expect(r.ok && r.total === 1750 && shares4.join() === "438,438,437,437" && [A, B, C, D].every((u, i) => cash(u) === four[i] + shares4[i]), "4 players: +75% ($1,750), even split sums to the total", r);

S(11 * 60);
const c3 = await call("/api/mission/start", { token: A.token, id: "crew-test", crew: ["Mate_B", "Mate_C"] });
await call("/api/mission/accept", { token: B.token, ref: c3.ref, accept: true });
r = await call("/api/mission/accept", { token: C.token, ref: c3.ref, accept: false });
expect(r.ok && r.declined, "declining an invite is fine");
r = await call("/api/mission/fail", { token: B.token });
expect(r.ok && r.left, "a member who leaves is out of the job");
S(15);
const b3 = cash(B);
r = await call("/api/mission/finish", { token: A.token, mtoken: c3.mtoken, result: { loot: 0 } });
expect(r.ok && r.total === 1000 && r.shares.Lead_A === 1000 && cash(B) === b3, "a member who left gets no share and no crew bonus", r);

// ---------------------------------------------------------------- the 2-minute hold and expiry
S(11 * 60);
const h1 = await call("/api/mission/start", { token: A.token, id: "courier-test" });
S(600 + 60);   // past the max time (600 s), inside the hold
r = await call("/api/mission/status", { token: A.token });
expect(r.active && r.active.held, "past its max time the job is held for 2 minutes (status says held)", r.active);
const h0 = cash(A);
r = await call("/api/mission/finish", { token: A.token, mtoken: h1.mtoken, result: { loot: 0 } });
expect(r.ok && cash(A) === h0 + 1000, "a leader back inside the hold can still finish", r);
S(6 * 60);
const h2 = await call("/api/mission/start", { token: A.token, id: "courier-test" });
S(600 + 120 + 1);
r = await call("/api/mission/status", { token: A.token });
expect(!r.active, "after max time + 2 minutes the reservation expires");
const h3 = cash(A);
r = await call("/api/mission/finish", { token: A.token, mtoken: h2.mtoken, result: { loot: 0 } });
expect(!r.ok && /ran out of time/.test(r.error) && cash(A) === h3 && logs("expired") === 1, "an expired job pays nothing (logged)", r);
r = await call("/api/mission/start", { token: A.token, id: "courier-test" });
expect(r.ok, "an expired job sets no cooldown; a new one can start");
await call("/api/mission/fail", { token: A.token });

// ---------------------------------------------------------------- the engine in the game
const E_ = await import("../src/game/missions/engine.js");
const ACT = await import("../src/game/activity.js");
const AP = await import("../src/game/activity-places.js");
const P = await import("../src/game/05-player.js");
const CB = await import("../src/game/18-combat-core.js");
const eng = E_.missions;
let token = E.token, calls = 0;
eng.configure({ post: async (p, b) => { calls++; return call(p, b); }, token: () => token, wall: () => clock.t, storage: null });
ACT.stepActivity(1 / 60, 0);   // registers the minigames (their places: the bank, the plaza)
const bank = AP.place("bank"), plaza = AP.place("manhunt");
expect(bank && plaza, "the test mission's places exist (bank, Central Plaza)");
P.session.mode = "foot";
const goTo = (p) => { P.player.pos.x = p.x; P.player.pos.z = p.z; };
const frames = (sec) => { for (let i = 0; i < Math.round(sec * 30); i++) { clock.t += 1000 / 30; ACT.stepActivity(1 / 30, clock.t / 1000); } };

await eng.refresh();
let list = E_.missionList();
expect(list.find((m) => m.id === "courier-test")?.status === "ready" && list.every((m) => m.name && m.risk && m.tab && m.group && Number.isFinite(m.xp)), "missionList(): rows for the job menu, the test job ready", list);
goTo({ x: bank.x + 200, z: bank.z + 200 });
r = await eng.start("courier-test");
expect(r.ok && eng.current().phase === "run" && eng.current().mtoken && eng.current().step === 0, "engine.start reserves on the server and keeps the token", r);
expect(E_.missionList().find((m) => m.id === "courier-test").status === "active", "missionList() shows the job in progress");
r = await eng.start("courier-test");
expect(!r.ok, "the engine refuses a second job while one runs");
frames(1);
expect(eng.current().step === 0 && !eng.current().firstObjectiveDone, "away from the pickup: the first step waits");
goTo(bank); frames(0.2);
expect(eng.current().step === 1 && eng.current().firstObjectiveDone, "at the bank: the first objective is done (37.7 late join closes)");
goTo(plaza); frames(0.2);
expect(eng.current().phase === "finishing", "at the plaza: every step done, waiting out the minimum time");
const e0 = cash(E);
frames(12);
await eng.waitSend();
let cur = eng.current();
expect(cur.phase === "done" && cur.result.total === 1000 && cash(E) === e0 + 1000, "the engine finishes through the server, which pays ($1,000)", cur);
await eng.refresh();
list = E_.missionList();
const cd = list.find((m) => m.id === "courier-test");
expect(cd.status === "cooldown" && cd.cooldownSec > 280 && cd.cooldownSec <= 300, "missionList() shows the cooldown in seconds", cd);
eng.clear();

// the server's clock says it's still too soon (or the server can't be reached): the engine sends again later
S(5 * 60 + 1);
let realPost = (p, b) => call(p, b), fake = 0;
eng.configure({ post: async (p, b) => { calls++; if (p === "/api/mission/finish" && fake-- > 0) return fake === 0 ? { ok: false, offline: true } : { ok: false, error: "That was impossibly fast.", retryIn: 2 }; return realPost(p, b); } });
await eng.refresh();
await eng.start("courier-test");
fake = 2;
const live = async (sec) => { for (let i = 0; i < sec * 2; i++) { frames(0.5); await eng.waitSend(); } };   // replies land between frames
goTo(bank); frames(0.2); goTo(plaza); await live(10.5);
expect(eng.current().phase === "finishing", "a too-soon answer doesn't fail the job: it waits and sends again", eng.current());
await live(8);
expect(eng.current().phase === "done" && eng.current().result.total === 1000 && fake <= 0, "after the retries the job pays", eng.current());
eng.configure({ post: async (p, b) => { calls++; return call(p, b); } });
eng.clear();

// time runs out
eng.reset(); token = D.token; await eng.refresh();
await eng.start("courier-test");
goTo({ x: bank.x + 300, z: bank.z + 300 });
frames(601);
await new Promise((res) => setTimeout(res, 20));
cur = eng.current();
r = await call("/api/mission/status", { token: D.token });
expect(cur.phase === "failed" && cur.error === "time" && !r.active, "time runs out: the engine fails the job on the server (no pay)", { cur, active: r.active });
eng.clear();

// cheats on during the job: no pay
eng.reset(); token = C.token; await eng.refresh();
const c0b = cash(C);
await eng.start("courier-test");
CB.set_god(true); frames(0.1); CB.set_god(false);
goTo(bank); frames(0.2); goTo(plaza); frames(12);
await eng.waitSend();
cur = eng.current();
expect(cur.phase === "done" && cur.result.cheats && cur.result.total === 0 && cash(C) === c0b, "the cheat on at any point: the job pays nothing", cur);
eng.clear();

// a guest: for fun, no server, no money
eng.reset(); token = null; calls = 0;
list = E_.missionList();
expect(!list.some((m) => m.id === "courier-test") && E_.missionList({ includeTest: true }).some((m) => m.id === "courier-test"), "guests see real jobs only (the test job on request)");
r = await eng.start("crew-test");
expect(!r.ok, "a guest can't start a crew-only job");
r = await eng.start("courier-test");
goTo(bank); frames(0.2); goTo(plaza); frames(12);
await eng.waitSend();
cur = eng.current();
expect(r.ok && r.guest && cur.phase === "done" && cur.result.guest && cur.result.total === 0 && calls === 0, "a guest plays the test job for fun: no server call, no pay", { r, cur, calls });
eng.clear();

console.log(fails ? `\n${fails} check(s) failed` : "\ncheck:missions passed");
process.exit(fails ? 1 : 0);
