// Online plan 37.2: contacts, reputation and the job board (PLAN.md "Missions": contacts, reputation 1-5, calls;
// stage-37.md 37.2 checks: reputation gates a level-3 job; the board lists only jobs you can take).
// Headless: the real worker World in Node (worker-harness), the real game modules (headless bootGame) and the board
// rendered to markup through Vite.
//  - the data: six original contacts; reputation levels from XP; minRep and contact checked in the mission format;
//  - the server refuses a level-3 job at level 1 and 2, then allows it once finished jobs raise the reputation;
//  - reputation goes to every crew member who was in the job (not to one who never accepted or left), never for a
//    cheated job, and stays what it was when earned (rebalancing the data later doesn't change it);
//  - a level-up produces a call (in the server's finish answer and, on the client, from the engine's next refresh),
//    naming the jobs that just unlocked; a fresh browser doesn't replay old level-ups;
//  - the board lists only jobs you can take: ready / cooldown / in progress, locked jobs one level up ("Rep 3 with
//    Nadia Voss"), nothing further up, no test jobs on the live world; grouped by contact;
//  - guests: the board works with no API call at all (level-1 jobs for fun, a sign-in note, higher jobs locked);
//  - the board mounts (O opens it, Esc and O close it), keeps every key from the game and the radio while open,
//    never opens over the pause menu or while typing, follows a rebound key, and the game's own keys work after.
// Exit code 1 on any failure.   npm run check:contacts
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import { bootGame } from "./headless.mjs";
import { makeWorld } from "./worker-harness.mjs";
import { CONTACT_IDS, TEST_MISSION, checkMission, registerMissions } from "../src/game/missions/catalogue.js";
import { CONTACTS, REP_XP, callsFor, levelsOf, repLevel, repProgress, boardSections } from "../src/game/missions/contacts.js";
import { EXISTING_MISSIONS } from "../src/game/missions/data/existing.js";
import { ROBBERY_MISSIONS } from "../src/game/missions/data/houses-1.js";
import { PACK1_MISSIONS } from "../src/game/missions/data/pack1.js";
import { ROBBERIES2_MISSIONS } from "../src/game/missions/data/robberies-2.js";
import { JOBS_MISSIONS } from "../src/game/missions/data/jobs.js";
import { DELIVERY_MISSIONS } from "../src/game/missions/data/delivery.js";
import { GANG_MISSIONS } from "../src/game/missions/data/gangs.js";
import { RESCUES_MISSIONS } from "../src/game/missions/data/rescues.js";
import { HEISTS_MISSIONS } from "../src/game/missions/data/heists.js";
import { HOUSES2_MISSIONS } from "../src/game/missions/data/houses-2.js";
// 37.5: the real jobs (the minigames) are on every board; the lists below compare this check's own jobs
// 37.3: so are the robbery houses (the fixer's, Rep 1-3): their names are in the fixer's level-up calls too
const MINI = new Set(EXISTING_MISSIONS.map((m) => m.id));
const REAL = new Set([...MINI, ...ROBBERY_MISSIONS.map((m) => m.id), ...PACK1_MISSIONS.map((m) => m.id), ...ROBBERIES2_MISSIONS.map((m) => m.id), ...JOBS_MISSIONS.map((m) => m.id), ...DELIVERY_MISSIONS.map((m) => m.id), ...GANG_MISSIONS.map((m) => m.id), ...RESCUES_MISSIONS.map((m) => m.id), ...HEISTS_MISSIONS.map((m) => m.id), ...HOUSES2_MISSIONS.map((m) => m.id)]);   // (37.3 houses, 37.4 pack 1, 38.1 robberies 2, 38.5 getaways, 38.2 delivery: real jobs)
const houseNames = (lv) => [...ROBBERY_MISSIONS, ...ROBBERIES2_MISSIONS, ...JOBS_MISSIONS, ...HEISTS_MISSIONS, ...HOUSES2_MISSIONS].filter((m) => m.contact === "fixer" && m.minRep === lv).map((m) => m.name);   // (the fixer's real jobs at that level)
const sameSet = (a, b) => a.length === b.length && [...a].sort().join() === [...b].sort().join();

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);
const expect = (c, m, info) => (c ? ok(m) : fail(m + (info !== undefined ? ": " + JSON.stringify(info) : "")));

// ---------------------------------------------------------------- the data
expect(CONTACTS.length === 6 && CONTACTS.map((c) => c.id).join() === CONTACT_IDS.join(), "six contacts, one per kind of work (fixer, broker, exporter, boss, smuggler, bondsman)", CONTACTS.map((c) => c.id));
expect(CONTACTS.every((c) => c.name && c.role && c.area && c.blurb && [2, 3, 4, 5].every((l) => typeof c.calls[l] === "string" && c.calls[l].length > 10)), "each contact has a name, role, area, blurb and a call for levels 2-5");
// original characters: no names from other games, no brands
const BANNED = /lester|simeon|madrazo|maude|gerald|agatha|lamar|trevor|franklin|michael|martin|ron\b|wade|brucie|packie|dimitri|roman|niko|cj\b|sweet|tenpenny|tommy|lance|rockstar|\bgta\b|claude|anthropic|openai|codex/i;
expect(!CONTACTS.some((c) => BANNED.test(JSON.stringify(c))), "contacts are original (no names from other games, no brands)");
expect(REP_XP.length === 5 && REP_XP[0] === 0 && REP_XP.every((x, i) => !i || x > REP_XP[i - 1]), "reputation XP thresholds rise for levels 1-5", REP_XP);
expect(repLevel(0) === 1 && repLevel(499) === 1 && repLevel(500) === 2 && repLevel(1500) === 3 && repLevel(3500) === 4 && repLevel(1e9) === 5, "levels from XP: 0 -> 1, 500 -> 2, 1,500 -> 3, 3,500 -> 4, 7,000+ -> 5");
expect(JSON.stringify(repProgress(800)) === JSON.stringify({ level: 2, xp: 800, floor: 500, next: 1500 }) && repProgress(9000).next === null, "progress: level, xp, where the level starts, the next threshold (none at 5)");
expect([0, 6, 1.5, "3"].every((v) => checkMission({ ...TEST_MISSION, minRep: v }).length > 0) && checkMission({ ...TEST_MISSION, minRep: 3 }).length === 0, "the mission format checks minRep (1-5)");
expect(checkMission({ ...TEST_MISSION, contact: "nobody" }).length > 0, "the mission format checks the contact id");

// jobs for this check only (registered in this process; nothing ships). test: true jobs never start on the live world.
const job = (id, contact, minRep, xp, extra = {}) => ({ ...TEST_MISSION, id, name: id.replace(/-/g, " "), contact, minRep, xp, cooldown: 5,
  limits: { minTime: 10, maxTime: 600, maxLoot: 3000 }, tab: "Jobs", group: "Robberies", ...extra });
registerMissions([
  job("fixer-run-test", "fixer", 1, 800), job("fixer-l2-test", "fixer", 2, 100), job("fixer-l3-test", "fixer", 3, 200),
  job("fixer-l5-test", "fixer", 5, 300), job("broker-l2-test", "broker", 2, 100), job("broker-run-test", "broker", 1, 100),
]);

// ---------------------------------------------------------------- the server
const mods = await bootGame();
const W = await makeWorld();
const { call, clock, db, world } = W;
const S = (sec) => { clock.t += sec * 1000; };
const users = {};
for (const n of ["Rep_A", "Rep_B", "Rep_C", "Rep_D"]) {
  const r = await call("/api/signup", { name: n, password: "long enough 1" });
  users[n] = { token: r.token, id: db.prepare("SELECT id FROM users WHERE name = ?").get(n).id, name: n };
}
const A = users.Rep_A, B = users.Rep_B, C = users.Rep_C, D = users.Rep_D;
const run = async (u, id, extra = {}, accept = []) => {
  const st = await call("/api/mission/start", { token: u.token, id, ...extra });
  if (!st.ok) return st;
  for (const m of accept) await call("/api/mission/accept", { token: m.token, ref: st.ref, accept: true });
  S(15);
  const r = await call("/api/mission/finish", { token: u.token, mtoken: st.mtoken, result: { loot: 0, cheats: !!extra.cheats } });
  S(5 * 60 + 1);
  return r;
};

let r = await call("/api/mission/status", { token: A.token });
expect(r.ok && !r.missions.some((m) => /-test$/.test(m.id)), "the live world lists no test jobs (none can start there)", r.missions);
r = await call("/api/mission/start", { token: A.token, id: "fixer-run-test" });
expect(!r.ok && /No such job/.test(r.error), "the live world refuses a test job");
world.missions.allowTest = true;   // the dev world (env DEV_MISSIONS = "1")

r = await call("/api/mission/status", { token: A.token });
expect(r.ok && CONTACT_IDS.every((id) => r.rep[id] && r.rep[id].level === 1 && r.rep[id].xp === 0 && r.rep[id].next === 500), "status returns reputation per contact (all level 1 at first)", r.rep);
const lockedRow = r.missions.find((m) => m.id === "fixer-l3-test");
expect(lockedRow && lockedRow.status === "locked" && lockedRow.need === 3, "status lists a level-3 job as locked (need 3)", lockedRow);
r = await call("/api/mission/start", { token: A.token, id: "fixer-l3-test" });
expect(!r.ok && /Rep 3 with Nadia Voss/.test(r.error) && r.need === 3, "level 1: the server refuses the level-3 job", r);

r = await run(A, "fixer-run-test");
expect(r.ok && r.rep && r.rep.contact === "fixer" && r.rep.gained === 800 && r.rep.level === 2 && r.rep.xp === 800, "a finished job earns reputation with its contact (800 -> level 2)", r.rep);
expect(r.calls.length === 1 && r.calls[0].contact === "fixer" && r.calls[0].level === 2 && sameSet(r.calls[0].unlocks, [...houseNames(2), "fixer l2 test"]) && /fixer l2 test/.test(r.calls[0].text), "level 2: the fixer calls, naming the jobs that just unlocked (this check's and the level-2 houses)", r.calls);
r = await call("/api/mission/start", { token: A.token, id: "fixer-l3-test" });
expect(!r.ok && /Rep 3/.test(r.error), "level 2: still refused", r);
r = await call("/api/mission/status", { token: A.token });
expect(r.rep.fixer.level === 2 && r.rep.broker.level === 1 && r.missions.find((m) => m.id === "fixer-l2-test").status === "ready", "the level-2 job is open; other contacts are unchanged", r.rep);

r = await run(A, "fixer-run-test");
expect(r.ok && r.rep.level === 3 && r.rep.xp === 1600 && r.calls.length === 1 && r.calls[0].level === 3 && sameSet(r.calls[0].unlocks, [...houseNames(3), "fixer l3 test"]), "a second job: level 3, the call names the level-3 jobs", r);
r = await run(A, "fixer-l3-test");
expect(r.ok && r.total > 0 && r.rep.xp === 1800 && !r.calls.length, "level 3: the server allows the level-3 job (and pays it); no call without a level-up", r);
r = await call("/api/mission/start", { token: A.token, id: "fixer-l5-test" });
expect(!r.ok && /Rep 5/.test(r.error), "a level-5 job stays refused at level 3");

// crews: rep for everyone in the job; not for one who never accepted or left; cheats earn none
r = await run(B, "broker-run-test", { crew: ["Rep_C", "Rep_D"] }, [C]);
let sB = await call("/api/mission/status", { token: B.token }), sC = await call("/api/mission/status", { token: C.token }), sD = await call("/api/mission/status", { token: D.token });
expect(r.ok && sB.rep.broker.xp === 100 && sC.rep.broker.xp === 100 && sD.rep.broker.xp === 0, "every crew member in the job earns the reputation; one who never accepted gets none", [sB.rep.broker, sC.rep.broker, sD.rep.broker]);
const lv = await call("/api/mission/start", { token: B.token, id: "broker-run-test", crew: ["Rep_C"] });
await call("/api/mission/accept", { token: C.token, ref: lv.ref, accept: true });
await call("/api/mission/fail", { token: C.token });
S(15);
await call("/api/mission/finish", { token: B.token, mtoken: lv.mtoken, result: { loot: 0 } });
S(5 * 60 + 1);
sB = await call("/api/mission/status", { token: B.token }); sC = await call("/api/mission/status", { token: C.token });
expect(sB.rep.broker.xp === 200 && sC.rep.broker.xp === 100, "a member who left earns no reputation from that job", [sB.rep.broker, sC.rep.broker]);
r = await run(D, "broker-run-test", { cheats: true });
sD = await call("/api/mission/status", { token: D.token });
expect(r.ok && r.cheats && r.total === 0 && r.rep.gained === 0 && sD.rep.broker.xp === 0, "a cheated job earns no reputation", r.rep);
// earned reputation is frozen: rebalancing the job's XP later doesn't change what was earned
registerMissions(job("fixer-run-test", "fixer", 1, 5));
r = await call("/api/mission/status", { token: A.token });
expect(r.rep.fixer.xp === 1800 && r.rep.fixer.level === 3, "rebalancing a job later doesn't change reputation already earned", r.rep.fixer);
registerMissions(job("fixer-run-test", "fixer", 1, 800));

// calls (pure): one per contact that went up, only jobs this world offers
const cl = callsFor({ fixer: 1, broker: 2 }, { fixer: 3, broker: 2, boss: 1 }, (d) => d.test);
expect(cl.length === 1 && cl[0].contact === "fixer" && cl[0].unlocks.join() === "fixer l2 test,fixer l3 test", "callsFor: two levels at once lists every job unlocked in between", cl);
const live = callsFor({ fixer: 1 }, { fixer: 3 });
expect(live.every((c) => c.unlocks.every((n) => !/ test$/.test(n))) && sameSet(live[0].unlocks, [...houseNames(2), ...houseNames(3)]), "callsFor: test jobs aren't announced on the live world (the real robbery houses are)", live);

// ---------------------------------------------------------------- the engine, the board and the calls
const E_ = await import("../src/game/missions/engine.js");
const ACT = await import("../src/game/activity.js");
const AP = await import("../src/game/activity-places.js");
const P = await import("../src/game/05-player.js");
const ctx = await import("../src/game/ctx.js");
const acctMod = await import("../src/game/account.js");
const eng = E_.missions;
let token = null, apiCalls = 0;
const store = new Map();
const storage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
eng.configure({ post: async (p, b) => { apiCalls++; return call(p, b); }, token: () => token, wall: () => clock.t, storage });
ACT.stepActivity(1 / 60, 0);
const vite = await createServer({ configFile: false, logLevel: "silent", appType: "custom", server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, include: [] } });
try {
  const JB = await vite.ssrLoadModule("/src/ui/job-board.jsx");
  const { LaptopMenu } = await vite.ssrLoadModule("/src/ui/LaptopMenu.jsx");
  const html = (el) => renderToStaticMarkup(el);
  const ids = (jobs) => jobs.map((j) => j.id + ":" + j.status).sort().join(" ");

  // a new player (level 1 with everyone): only what they can take, and the next level as a teaser
  token = D.token;
  await eng.refresh();
  let d = JB.boardData(eng, { state: "signed" });
  const testIds = (jobs) => jobs.filter((j) => /-test$/.test(j.id) && j.id !== "courier-test");
  expect(ids(testIds(d.jobs)) === "broker-l2-test:locked broker-run-test:ready fixer-l2-test:locked fixer-run-test:ready", "level 1: the board lists the ready jobs and the level-2 jobs as locked; the level-3 and level-5 jobs are hidden", ids(testIds(d.jobs)));
  const l2 = d.jobs.find((j) => j.id === "fixer-l2-test");
  expect(l2.unlock === "Rep 2 with Nadia Voss" && d.contacts.length === 6 && d.contacts.every((c) => c.level === 1) && !d.note, "a locked job says what unlocks it (\"Rep 2 with Nadia Voss\")", l2);
  let out = html(React.createElement(JB.JobBoardPanel, { engine: eng, account: { state: "signed" } }));
  expect(/Rep 2 with Nadia Voss/.test(out) && /Nadia Voss/.test(out) && /Elliot Crane/.test(out) && /data-section="fixer"/.test(out) && /data-section="broker"/.test(out) && !/fixer l3 test/.test(out) && /Ready/.test(out), "the board renders grouped by contact, with reputation and the lock text");
  expect((out.match(/data-contact="/g) || []).length === 6 && /Rep 1 · 500 XP to 2/.test(out), "the board shows all six contacts with their reputation bar");

  // player A (level 3 with the fixer): the level-3 job is ready, level 5 still hidden (level 4 would show it locked)
  token = A.token; eng.reset();
  const a3 = await call("/api/mission/start", { token: A.token, id: "fixer-l3-test" });
  S(15);
  await call("/api/mission/finish", { token: A.token, mtoken: a3.mtoken, result: { loot: 0 } });
  await eng.refresh();
  d = JB.boardData(eng, { state: "signed" });
  const fx = ids(d.jobs.filter((j) => j.contact === "fixer" && j.id !== "courier-test" && !REAL.has(j.id)));
  const a3row = d.jobs.find((j) => j.id === "fixer-l3-test");
  expect(fx === "fixer-l2-test:ready fixer-l3-test:cooldown fixer-run-test:ready" && a3row.cooldownSec > 280, "level 3: the level-2 and level-3 jobs are on the board (one on cooldown); the level-5 job isn't", fx);
  out = html(React.createElement(JB.JobBoardPanel, { engine: eng, account: { state: "signed" } }));
  expect(/Opens in 5:00/.test(out) && /Rep 3 · 1,500 XP to 4/.test(out), "the board shows the cooldown timer and the reputation still to earn", out.match(/Rep 3[^<]*/));
  S(5 * 60 + 1);
  expect(boardSections([{ id: "x", contact: "fixer", minRep: 5 }], { fixer: 4 })[0].jobs.length === 1 && boardSections([{ id: "x", contact: "fixer", minRep: 5 }], { fixer: 3 })[0].jobs.length === 0, "a job shows (locked) one level early and stays hidden before that");

  // calls on the client: the first refresh on a browser only remembers; a level-up after that queues the call
  token = C.token; eng.reset(); store.clear();
  await eng.refresh();
  expect(eng.takeCalls().length === 0, "a fresh browser doesn't replay old level-ups as calls");
  for (let i = 0; i < 4; i++) await run(C, "broker-run-test");   // 100 + 400 = 500 -> broker level 2
  await eng.refresh();
  let calls = eng.takeCalls();
  expect(calls.length === 1 && calls[0].contact === "broker" && calls[0].level === 2 && calls[0].name === "Elliot Crane" && /broker l2 test/.test(calls[0].text), "after a level-up the next refresh brings the contact's call (with the unlocked job)", calls);
  await eng.refresh();
  expect(eng.takeCalls().length === 0, "a call comes once");
  const card = html(React.createElement(JB.CallCard, { call: calls[0], onOpen() {} }));
  expect(/Elliot Crane/.test(card) && /Rep 2/.test(card) && /See jobs/.test(card), "the call card shows who's calling, the level and a way to the board");
  // the engine's own finish refreshes, so the leader's call comes straight after the job pays
  token = B.token; eng.reset(); store.clear();
  await eng.refresh(); eng.takeCalls();
  P.session.mode = "foot";
  const bank = AP.place("bank"), plaza = AP.place("manhunt");
  const goTo = (p) => { P.player.pos.x = p.x; P.player.pos.z = p.z; };
  const frames = (sec) => { for (let i = 0; i < Math.round(sec * 30); i++) { clock.t += 1000 / 30; ACT.stepActivity(1 / 30, clock.t / 1000); } };
  for (let i = 0; i < 3; i++) {   // B: 200 + 3 x 100 = 500 -> broker level 2
    const s = await eng.start("broker-run-test");
    if (!s.ok) fail("engine start " + JSON.stringify(s));
    goTo(bank); frames(0.2); goTo(plaza); frames(12);
    await eng.waitSend();
    eng.clear(); S(5 * 60 + 1);
  }
  calls = eng.takeCalls();
  expect(calls.length === 1 && calls[0].contact === "broker" && calls[0].level === 2, "a job finished through the engine brings the call right away", calls);

  // guests: no API call, level-1 jobs for fun, a sign-in note
  registerMissions([job("guest-l1-check", "bondsman", 1, 100, { test: false }), job("guest-l2-check", "bondsman", 2, 100, { test: false })]);   // this check only
  token = null; eng.reset(); apiCalls = 0;
  await eng.refresh();
  d = JB.boardData(eng, { state: "guest" });
  const own = d.jobs.filter((j) => !REAL.has(j.id));
  expect(ids(own) === "guest-l1-check:ready guest-l2-check:locked" && own[1].unlock === "Sign in: Rep 2 with Walt Pruitt" && d.note === JB.GUEST_NOTE, "guest board: level-1 jobs ready, higher ones say sign in, the note says no money or reputation", d);
  expect(ids(d.jobs.filter((j) => MINI.has(j.id))) === "bounty-board:ready last-stand:ready meridian-job:ready", "guest board: the three minigame jobs (37.5) are ready to play for fun", ids(d.jobs));
  out = html(React.createElement(JB.JobBoardScreen, { engine: eng, account: { state: "guest" }, onClose() {} }));
  expect(/Playing as a guest/.test(out) && /guest l1 check/.test(out) && /O or Esc to close/.test(out), "the full-screen board renders for a guest");
  r = await eng.start("guest-l2-check");
  expect(!r.ok && /Sign in/.test(r.error), "a guest can't start a job that needs reputation", r);
  r = await eng.start("guest-l1-check");
  goTo(bank); frames(0.2); goTo(plaza); frames(12); await eng.waitSend();
  expect(r.ok && r.guest && eng.current().phase === "done" && eng.current().result.total === 0 && apiCalls === 0, "a guest plays a level-1 job for fun; the whole guest board made no API call", { r, apiCalls });
  eng.clear();

  // the laptop's Jobs tab can show the board (the placeholder stays when it isn't given)
  out = html(React.createElement(LaptopMenu, { home: { tier: "house", ownerId: "p1" }, playerId: "p1", initialTab: "jobs", jobBoard: React.createElement(JB.JobBoardPanel, { engine: eng, account: { state: "guest" } }) }));
  const plain = html(React.createElement(LaptopMenu, { home: { tier: "house", ownerId: "p1" }, playerId: "p1", initialTab: "jobs" }));
  expect(/data-laptop-jobboard/.test(out) && /guest l1 check/.test(out) && /Stage 37/.test(plain), "LaptopMenu's Jobs tab shows the board when given one");

  // ---------------------------------------------------------------- mounting: keys in and out
  const { ui } = ctx;
  const inp = mods["06"], maps = mods["32"], cc = mods["18"], input = mods["33"];
  const gs = await import("../src/game/gunshop.js"), gst = await import("../src/game/17-garage-style.js"), carry = await import("../src/game/carry-panel.js");
  let released = 0, unlocked = 0, drawn = null, draws = 0;
  ui.gameApi.current = { releaseInputs: () => { released++; input.clearHeldInputs(); }, unlockMouse: () => { unlocked++; } };
  ui.menuCtl.current = { isOpen: false, open() { this.isOpen = true; }, close() { this.isOpen = false; } };
  inp.set_startedFlag(true);
  acctMod.playAsGuest();
  const board = JB.createJobBoard({ mods: { ui, inp, maps, gs, gst, carry, pl: P, cc, acct: acctMod, engine: eng }, render: (s) => { drawn = s; draws++; }, inBoard: (t) => !!(t && t.board) });
  const key = (code, extra = {}) => ({ code, key: code.replace(/^Key/, "").toLowerCase(), repeat: false, target: null, stopped: false, prevented: false,
    stopImmediatePropagation() { this.stopped = true; }, preventDefault() { this.prevented = true; }, ...extra });
  apiCalls = 0;
  let e = key("KeyO");
  board.onKey(e);
  expect(board.isOpen() && drawn.open && e.stopped && e.prevented && released === 1 && unlocked === 1 && apiCalls === 0, "O opens the board: held inputs released, mouse freed, the key kept from the game (a guest makes no API call)", { open: board.isOpen(), released, unlocked, apiCalls });
  const ateAll = ["KeyW", "KeyN", "KeyF", "Space", "KeyM", "Digit1", "Tab"].map((c) => { const k = key(c); board.onKey(k); return k.stopped; });
  expect(ateAll.every(Boolean) && board.isOpen(), "while open no key reaches the game or the radio (W, N, F, Space, M, 1, Tab)", ateAll);
  const onBtn = key("Enter", { target: { tagName: "BUTTON", board: true } }), loose = key("Enter");
  const navAct = board.onKey(onBtn); board.onKey(loose);
  expect(navAct === "nav" && !onBtn.stopped && loose.stopped && JB.boardKeyAction(key("ArrowDown"), { open: true, inBoard: true }) === "nav",
    "Enter/Tab/arrows on a board button reach the button (the board's root stops them before the game); elsewhere they're kept", navAct);
  e = key("Escape"); board.onKey(e);
  expect(!board.isOpen() && !drawn.open && e.stopped && !ui.menuCtl.current.isOpen, "Esc closes the board and doesn't open the pause menu", { open: board.isOpen() });
  board.onKey(key("KeyO")); e = key("KeyO"); board.onKey(e);
  expect(!board.isOpen() && e.stopped, "O closes it too");
  e = key("KeyW"); board.onKey(e);
  expect(!e.stopped, "closed: W goes to the game again");
  input.onKeyDown(key("KeyW"));
  const moving = !!inp.keys.f;
  input.onKeyUp(key("KeyW"));
  expect(moving && !inp.keys.f, "the game's own input works after the board closes (W pressed and released)");
  ui.menuOpenRef.current = true; ui.menuCtl.current.isOpen = true;
  e = key("KeyO"); board.onKey(e);
  expect(!board.isOpen() && !e.stopped, "O does nothing over the pause menu");
  ui.menuOpenRef.current = false; ui.menuCtl.current.isOpen = false;
  e = key("KeyO", { target: { tagName: "INPUT" } }); board.onKey(e);
  expect(!board.isOpen() && !e.stopped, "O does nothing while typing in a box");
  e = key("KeyO", { repeat: true }); board.onKey(e);
  expect(!board.isOpen(), "a held O doesn't reopen it");
  ui.cfgRef.current = { ...ui.cfgRef.current, binds: { radio: "KeyO" } };
  e = key("KeyO"); board.onKey(e);
  expect(!board.isOpen() && !e.stopped, "a player who rebinds another action to O keeps that action (the board follows the remapping)");
  ui.cfgRef.current = { ...ui.cfgRef.current, binds: null };
  acctMod.showSignIn();
  e = key("KeyO"); board.onKey(e);
  expect(!board.isOpen(), "the board doesn't open over the sign-in screen");
  acctMod.playAsGuest();
  board.onKey(key("KeyO"));
  board.showCalls([{ contact: "fixer", name: "Nadia Voss", role: "Fixer", level: 2, text: "hi", unlocks: [] }]);
  expect(board.isOpen() && drawn.calls.length === 1, "calls are kept for the call card");
  board.close();
  expect(draws > 4 && !board.isOpen(), "the board draws on every change");
} finally {
  await vite.close();
}

console.log(fails ? `\n${fails} check(s) failed` : "\ncheck:contacts passed");
process.exit(fails ? 1 : 0);
