// Online plan 38.7 (co-op R63): the reworked heists with prep jobs and crew payouts (src/game/missions/data/heists.js,
// heist-prep.js, mg-heist.js registerHeistFinale, the prep gate in worker/missions.js), headless with the real worker
// World in Node (worker-harness) and the real game:
//  - the data: two heists (the Meridian Vault, the Dockside Consignment), each a crew-only finale (2-4, $50,000-$150,000
//    in all, whole bags) and its 2-3 prep jobs (crew 1-4, a flat fee); prepStatus's window and "a finale uses them up";
//    the plain Meridian Job unchanged (solo-able, $2,000-$5,000);
//  - the server: the finale is refused before the preps (and while some are missing, or were cheated), allowed after;
//    preps expire after the window and after a finale; crew only refuses a solo start; the leader's split (15% at least
//    each) and the crew bonus, shares summing to the total; too fast, off-step and too much loot refused; a repeat
//    finish refused; the board lists the preps and finales under their contacts with the prep count;
//  - the map: every prep and finale has its start circle on open ground clear of every other activity's circle; the
//    container is built hidden and not solid until its finale;
//  - the game: guests run the three kinds of prep (steal, grab, scout) and both finales with zero API calls and no pay
//    (the vault's time lock with one player: both readers within 15 s, the drill slower); signed in, a finale is
//    refused at its circle until the preps are done; the three vault preps go through the 37.5 bridge and pay their fee;
//    then the vault with a crew of two (taken on the board, a 60/40 split) pays exactly what the server works out, and
//    uses the preps up; no /api/prize call; the host's state for friends stays small.
// Exit code 1 on any failure.   npm run check:heists
import { bootGame } from "./headless.mjs";
import { makeWorld } from "./worker-harness.mjs";
import { checkMission, missionById, missionByMinigame } from "../src/game/missions/catalogue.js";
import { boardSections, levelsOf } from "../src/game/missions/contacts.js";
import { HEISTS, HEISTS_MISSIONS, HEIST_RULES, PREPS, finaleLoot, heistById, prepStatus } from "../src/game/missions/data/heists.js";
import { scaleForCrew } from "../src/game/missions/crew-rules.js";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);
const expect = (c, m, info) => (c ? ok(m) : fail(m + (info !== undefined ? ": " + JSON.stringify(info) : "")));
const guard = async (name, fn) => { try { await fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };

// ---------------------------------------------------------------- the data
const VAULT = heistById("vault-meridian"), DOCK = heistById("dock-consignment");
const FIN_IDS = HEISTS.map((h) => h.id), PREP_IDS = PREPS.map((p) => p.id);
expect(HEISTS.length === 2 && VAULT && DOCK && VAULT.preps.length === 3 && DOCK.preps.length === 2 && HEISTS_MISSIONS.length === 7,
  "two heists: the Meridian Vault (3 preps) and the Dockside Consignment (2 preps)", HEISTS_MISSIONS.map((m) => m.id));
for (const raw of HEISTS_MISSIONS) {
  const d = missionById(raw.id);
  expect(d && !d.test && checkMission(raw).length === 0 && missionByMinigame(raw.id) === d && d.group === "Heists",
    `${raw.id}: a real job run by the activity "${raw.id}", passes the format check, in the Heists group`, checkMission(raw));
}
for (const H of HEISTS) {
  const f = missionById(H.id);
  expect(f.crewOnly && f.heist && f.crew.min === 2 && f.crew.max === 4 && f.payout.min >= 50000 && f.payout.max <= 150000 && f.payout.max === f.payout.min + f.limits.maxLoot &&
    f.lootStep === H.bag && f.limits.maxLoot === H.bags * H.bag && f.respawn > 0 && f.minRep >= 3,
  `${H.id}: crew only (2-4), $${f.payout.min.toLocaleString("en-US")}-$${f.payout.max.toLocaleString("en-US")} in whole $${H.bag.toLocaleString("en-US")} bags, Rep ${f.minRep}`);
  expect(f.requires && f.requires.within === HEIST_RULES.prepWindow && f.requires.jobs.join() === H.preps.map((p) => p.id).join(),
    `${H.id}: needs its ${H.preps.length} preps inside ${HEIST_RULES.prepWindow} minutes`, f.requires);
  for (const p of H.preps) {
    const d = missionById(p.id);
    expect(!d.crewOnly && d.crew.min === 1 && d.crew.max === 4 && d.payout.min === HEIST_RULES.prepPay && d.payout.max === HEIST_RULES.prepPay && d.limits.maxLoot === 0 && d.contact === f.contact && d.minRep === f.minRep && d.cooldown === HEIST_RULES.prepCooldown,
      `${p.id} (${p.kind}): crew 1-4, a flat $${HEIST_RULES.prepPay.toLocaleString("en-US")}, the heist's contact and Rep`);
  }
}
expect(Math.min(...HEISTS.map((h) => missionById(h.id).payout.min)) === 50000 && Math.max(...HEISTS.map((h) => missionById(h.id).payout.max)) === 150000,
  "the finales span exactly $50,000-$150,000 (plan: heists)");
expect(finaleLoot(VAULT, 5) === 40000 && finaleLoot(VAULT, 99) === 64000 && finaleLoot(VAULT, -2) === 0 && finaleLoot(DOCK, 8) === 90000, "finale loot: whole bags, never more than there are");
const mj = missionById("meridian-job");
expect(mj && mj.minigame === "heist" && mj.crew.min === 1 && !mj.crewOnly && mj.payout.min === 2000 && mj.payout.max === 5000 && missionByMinigame("heist") === mj, "the plain Meridian Job is as it was (solo-able, $2,000-$5,000, the heist minigame)");
expect(HEISTS_MISSIONS.every((m) => !/gta|rockstar|los santos|pacific standard|fleeca|maze bank|lester|claude|anthropic|openai|codex|gemini/i.test(m.name + m.description)), "original names (no heists, banks or people from other games, no AI names)");
{
  const f = missionById(VAULT.id), W = HEIST_RULES.prepWindow * 60000, now = 1e12;
  const all = Object.fromEntries(f.requires.jobs.map((id, i) => [id, now - (10 + i) * 60000]));
  const a = prepStatus(f, all, 0, now), b = prepStatus(f, { ...all, [f.requires.jobs[0]]: now - W - 1 }, 0, now), c = prepStatus(f, all, now - 5 * 60000, now);
  expect(a.missing.length === 0 && a.done.length === 3 && a.until === now - 12 * 60000 + W && b.missing.join() === f.requires.jobs[0] && c.missing.length === 3 && prepStatus(missionById("meridian-job"), {}, 0, now) === null,
    "prepStatus: all three inside the window; one older than the window is missing; a finale since uses them all up; no preps, no status", { a, b, c });
}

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
  const ref = "fakh" + String(++fakeN).padStart(8, "0");
  db.prepare("INSERT INTO missions (ref, token_hash, mission_id, leader_id, split, started, expires, state, ended, total, result) VALUES (?, ?, 'meridian-job', ?, NULL, ?, ?, 'done', ?, 0, ?)")
    .run(ref, "h" + ref, u.id, clock.t - 9e7, clock.t - 8e7, clock.t - 8e7, JSON.stringify({ loot: 0, flags: [], cheats: false, contact, rep: xp }));
  db.prepare("INSERT INTO mission_members (ref, user_id, name, status) VALUES (?, ?, ?, 'leader')").run(ref, u.id, u.name);
}
const repAll = (u) => { giveRep(u, "fixer", 3600); giveRep(u, "broker", 3600); };
const cash = (u) => db.prepare("SELECT cash + bank AS t FROM wallets WHERE user_id = ?").get(u.id).t;
// a prep finished on the server: the leader alone, or with crew members who accept; cheats: the run had the cheat on
async function doPrep(u, id, crew = [], cheats = false) {
  const s = await call("/api/mission/start", { token: u.token, id, crew: crew.map((c) => c.name) });
  for (const c of crew) await call("/api/mission/accept", { token: c.token, ref: s.ref, accept: true });
  S_(missionById(id).limits.minTime + 2);
  const r = await call("/api/mission/finish", { token: u.token, mtoken: s.mtoken, result: { loot: 0, cheats } });
  return { s, r };
}
const statusRow = async (u, id) => ((await call("/api/mission/status", { token: u.token })).missions || []).find((q) => q.id === id) || {};

await guard("server", async () => {
  const X = await account("Hx_X"), Y = await account("Hx_Y"), Z = await account("Hx_Z");
  for (const u of [X, Y, Z]) repAll(u);
  let row = await statusRow(X, VAULT.id);
  expect(row.status === "ready" && row.prep && row.prep.of === 3 && row.prep.done.length === 0 && row.prep.missing.length === 3, "the board: the vault is listed with its preps, 0/3 done", row);
  let r = await call("/api/mission/start", { token: X.token, id: VAULT.id, crew: ["Hx_Y"] });
  expect(!r.ok && /prep jobs first/.test(r.error) && r.preps && r.preps.missing.length === 3, "the finale before any prep: refused (\"Do the prep jobs first\")", r);
  // prep 1 alone: the flat fee
  const x0 = cash(X);
  const p1 = await doPrep(X, VAULT.preps[0].id);
  expect(p1.s.ok && p1.r.ok && p1.r.total === HEIST_RULES.prepPay && cash(X) - x0 === HEIST_RULES.prepPay, `a prep alone pays its flat $${HEIST_RULES.prepPay.toLocaleString("en-US")}`, p1.r);
  // prep 2 with Y in the crew (the crew bonus)
  const y0 = cash(Y), x1 = cash(X);
  const p2 = await doPrep(X, VAULT.preps[1].id, [Y]);
  expect(p2.r.ok && p2.r.total === scaleForCrew(HEIST_RULES.prepPay, 0, 2).payout && cash(X) - x1 + cash(Y) - y0 === p2.r.total, "a prep with a crew of two: the fee +25%, split", p2.r);
  // prep 3 with the cheat on: done, no pay, and it doesn't count
  const p3c = await doPrep(X, VAULT.preps[2].id, [], true);
  row = await statusRow(X, VAULT.id);
  expect(p3c.r.ok && p3c.r.total === 0 && row.prep.done.length === 2 && row.prep.missing.join() === VAULT.preps[2].id, "a prep done with the cheat on pays nothing and doesn't count: 2/3", { r: p3c.r, prep: row.prep });
  r = await call("/api/mission/start", { token: X.token, id: VAULT.id, crew: ["Hx_Y"] });
  expect(!r.ok && r.error.includes(missionById(VAULT.preps[2].id).name), "two of three: still refused, naming the one left", r);
  S_(HEIST_RULES.prepCooldown * 60 + 5);
  await doPrep(X, VAULT.preps[2].id);
  row = await statusRow(X, VAULT.id);
  expect(row.prep.missing.length === 0 && row.prep.done.length === 3 && row.prep.until > clock.t, "all three preps done: 3/3, with when the first runs out", row.prep);
  // crew only
  r = await call("/api/mission/start", { token: X.token, id: VAULT.id });
  expect(!r.ok && /crew only|at least 2/i.test(r.error), "preps done, but alone: refused (heists are crew only)", r);
  r = await call("/api/mission/start", { token: X.token, id: VAULT.id, crew: ["Hx_Y"], split: { Hx_X: 90, Hx_Y: 10 } });
  expect(!r.ok && /15/.test(r.error), "a split under 15% for anyone: refused", r);
  // Y hasn't done the preps: Y can't lead it
  r = await call("/api/mission/start", { token: Y.token, id: VAULT.id, crew: ["Hx_X"] });
  expect(!r.ok && /prep jobs first/.test(r.error), "only the leader's preps count: Y (crew on one) can't lead it", r);
  const f1 = await call("/api/mission/start", { token: X.token, id: VAULT.id, crew: ["Hx_Y"], split: { hx_x: 70, HX_Y: 30 } });
  const ac = await call("/api/mission/accept", { token: Y.token, ref: f1.ref, accept: true });
  expect(f1.ok && ac.ok, "with the preps done and a crew of two (a 70/30 split): the finale starts", f1);
  const z1 = await call("/api/mission/start", { token: Z.token, id: VAULT.id, crew: ["Hx_X"] });
  expect(!z1.ok, "nobody else can start it meanwhile", z1);
  S_(60);
  r = await call("/api/mission/finish", { token: X.token, mtoken: f1.mtoken, result: { loot: 40000 } });
  expect(!r.ok && r.retryIn > 0, "too fast (60 s of a 240 s minimum) is refused", r);
  S_(VAULT.minTime);
  r = await call("/api/mission/finish", { token: X.token, mtoken: f1.mtoken, result: { loot: 41000 } });
  expect(!r.ok && /add up/.test(r.error), "loot off its $8,000 bags is refused", r);
  r = await call("/api/mission/finish", { token: X.token, mtoken: f1.mtoken, result: { loot: 72000 } });
  expect(!r.ok && /more loot/.test(r.error), "more bags than the vault holds is refused", r);
  const xa = cash(X), ya = cash(Y);
  r = await call("/api/mission/finish", { token: X.token, mtoken: f1.mtoken, result: { loot: 40000 } });
  const want = scaleForCrew(90000, 0, 2).payout;
  expect(r.ok && r.total === want && want === 112500 && r.shares.Hx_X + r.shares.Hx_Y === want && r.shares.Hx_X === Math.round(want * 0.7) && cash(X) - xa === r.shares.Hx_X && cash(Y) - ya === r.shares.Hx_Y,
    "five bags, a crew of two: ($50,000 + $40,000) x 1.25 = $112,500, 70/30 to each wallet, summing to the total", r);
  const again = await call("/api/mission/finish", { token: X.token, mtoken: f1.mtoken, result: { loot: 40000 } });
  expect(!again.ok, "a second finish with the same token is refused", again);
  row = await statusRow(X, VAULT.id);
  expect(row.prep && row.prep.done.length === 0 && row.prep.missing.length === 3 && row.status === "cooldown", "after the finale its preps are used up (0/3), and it's on cooldown", row);
  // expiry: Z does the dock's two preps, one goes stale
  const d1 = await doPrep(Z, DOCK.preps[0].id);
  S_(70 * 60);
  const d2 = await doPrep(Z, DOCK.preps[1].id);
  row = await statusRow(Z, DOCK.id);
  expect(d1.r.ok && d2.r.ok && row.prep.missing.length === 0, "Z does the dock's two preps (an hour apart): 2/2", row.prep);
  S_(55 * 60);
  row = await statusRow(Z, DOCK.id);
  r = await call("/api/mission/start", { token: Z.token, id: DOCK.id, crew: ["Hx_X", "Hx_Y"] });
  expect(row.prep.missing.join() === DOCK.preps[0].id && !r.ok && /prep jobs first/.test(r.error), "two hours after the first prep it's gone stale: missing again, the finale refused", { prep: row.prep, r });
  S_(HEIST_RULES.prepCooldown * 60);
  await doPrep(Z, DOCK.preps[0].id);
  const g1 = await call("/api/mission/start", { token: Z.token, id: DOCK.id, crew: ["Hx_X", "Hx_Y"] });
  for (const u of [X, Y]) await call("/api/mission/accept", { token: u.token, ref: g1.ref, accept: true });
  S_(DOCK.minTime + 5);
  const before = [X, Y, Z].map(cash);
  r = await call("/api/mission/finish", { token: Z.token, mtoken: g1.mtoken, result: { loot: 90000 } });
  const w2 = scaleForCrew(150000, 0, 3).payout;
  const got = [X, Y, Z].map((u, i) => cash(u) - before[i]);
  expect(g1.ok && r.ok && r.total === w2 && got.reduce((s, v) => s + v, 0) === w2 && Math.max(...got) - Math.min(...got) <= 1,
    `the consignment, every crate, a crew of three: $150,000 x 1.5 = $${w2.toLocaleString("en-US")}, split evenly`, { r, got });
  // the board
  const st = await call("/api/mission/status", { token: Z.token });
  const levels = levelsOf(Object.fromEntries(Object.entries(st.rep).map(([k, v]) => [k, v.xp])));
  const rows = st.missions.map((q) => ({ ...missionById(q.id), status: q.status }));
  const sec = Object.fromEntries(boardSections(rows, levels).map((s) => [s.contact.id, s.jobs.map((j) => j.id)]));
  expect([VAULT.id, ...VAULT.preps.map((p) => p.id)].every((id) => sec.fixer.includes(id)) && [DOCK.id, ...DOCK.preps.map((p) => p.id)].every((id) => sec.broker.includes(id)),
    "the job board lists the vault and its preps under the fixer, the consignment and its preps under the broker", sec);
});

// ---------------------------------------------------------------- the game
const { ui } = await import("../src/game/ctx.js");
const ACC = await import("../src/game/account.js");
const ECO = await import("../src/game/economy.js");
const A = await import("../src/game/activity.js");
const AP = await import("../src/game/activity-places.js");
const EN = await import("../src/game/missions/engine.js");
const V = await import("../src/game/04-vehicles.js");
const CL = await import("../src/game/01-city-layout.js");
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
const heal = () => { CB.pl.hp = 100; CB.pl.armor = 100; };
const phase = () => (A.actCur() ? A.actCur().phase : "none");
const D = () => A.actCur().ctx.data;
const HS = () => D().S;
const putAt = (x, z) => { A.dismountNow(x, z, 0); run(0.05); };
const { landHeightAt: LH } = await import("../src/game/02-city-build.js");
// a jump of more than 4 m puts the player on the ground there (a safe spot on a hill otherwise drops them into the vault)
const stand = (x, z, sec) => { if (Math.hypot(P.player.pos.x - x, P.player.pos.z - z) > 4) { P.player.pos.y = LH(x, z); P.player.vel.y = 0; } for (let i = 0; i < Math.max(1, Math.round(sec * 60)); i++) { P.player.pos.x = x; P.player.pos.z = z; P.player.vel.set(0, 0, 0); t += 1 / 60; clock.t += 1000 / 60; S.step(1 / 60, t); if (i % 30 === 0) heal(); } };
const skip = async (sec) => { for (let i = 0; i < sec; i++) { clock.t += 1000; eng.tick(1); await eng.waitSend(); } await settle(); };
const apiCalls = (p) => calls.filter((c) => c === p).length;
const atStart = (id) => { const p = AP.place(id); putAt(p.x, p.z); };
const toRun = () => { A.actKey("race"); run(0.6); for (let i = 0; i < 600 && phase() === "count"; i++) run(1 / 60); };
const endRun = () => { for (let i = 0; i < 15 * 60 && A.actCur(); i++) run(1 / 60); calm(); run(0.2); };
const killGuards = () => { for (const p of (D().sq && D().sq.peds) || []) p.hp = 0; run(0.2); };
const carTo = (c, x, z, sec = 0.6) => { for (let i = 0; i < Math.round(sec * 60); i++) { c.pos.set(x, c.pos.y, z); c.vel.set(0, 0, 0); run(1 / 60); } };
const netSize = () => JSON.stringify(A.actCur().def.hostNet(A.actCur().ctx)).length;
run(1); await settle(); run(0.2); await settle(); run(0.2); await settle(); run(0.2); await settle(); run(0.2); await settle(); run(0.2);

if (!NEWMAP) { console.log("the 38.7 heists are on the redeveloped map only: nothing more to check here"); process.exit(fails ? 1 : 0); }
const HP = await import("../src/game/missions/heist-prep.js");
const MH = await import("../src/game/mg-heist.js");

// ---------------------------------------------------------------- the map
await guard("map", async () => {
  const mine = [...PREP_IDS, ...FIN_IDS];
  for (const id of mine) {
    const p = AP.place(id), d = A.actDef(id);
    expect(d && p && openDry(p.x, p.z, 1) && !d.canStart(), `${id}: an activity with its start circle on open ground`, p && { x: p.x, z: p.z, why: d && d.canStart() });
  }
  // no start circle overlaps another activity's (the zone you stand in picks the activity)
  let worst = null;
  const ids = AP.allPlaces().map((q) => q.id);
  for (const id of mine) {
    const p = AP.place(id);
    for (const oid of ids) {
      if (oid === id || !A.actDef(oid)) continue;
      const q = AP.place(oid), gap = Math.hypot(p.x - q.x, p.z - q.z) - (p.r || 5) - (q.r || 5);
      if (!worst || gap < worst.gap) worst = { id, oid, gap };
    }
  }
  expect(worst && worst.gap > 1, `no start circle overlaps another activity's (closest: ${worst && worst.id} to ${worst && worst.oid}, ${worst && Math.round(worst.gap)} m apart)`, worst);
  for (const pr of PREPS) {
    const sp = HP.prepSpots(pr);
    const far = sp.to ? Math.hypot(sp.to.x - sp.from.x, sp.to.z - sp.from.z) : 0;
    expect(sp && (pr.kind === "scout" ? sp.points.length === pr.points && sp.points.every((q) => openDry(q.x, q.z, 1)) : far > 80) && (pr.kind !== "grab" || openDry(sp.item.x, sp.item.z, 1.5)),
      `${pr.id}: ${pr.kind === "scout" ? `${pr.points} lookout points on open ground` : `the lockup ${Math.round(far)} m from the start`}${pr.kind === "grab" ? ", the case on open ground" : ""}`);
  }
  const cs = HP.containerSpot();
  HP.DOCK_SITE.prepare(false);
  const c = HP.containerOf();
  expect(cs && c && !c.g.visible && c.cols.length === 3 && c.cols.every((k) => k.off) && c.door.off, "the container stands in the yard, built hidden and not solid until its finale", cs);
});

// ---------------------------------------------------------------- guests: for fun, no API call, no pay
await guard("guest preps", async () => {
  ACC.playAsGuest(); ECO.startEconomy(); await settle();
  calls.length = 0;
  const w0 = WR.wallet || 0;
  // steal
  const pv = PREPS.find((q) => q.id === "prep-vault-van");
  calm(); atStart(pv.id); toRun();
  const v = D().v;
  expect(phase() === "run" && v && V.vehicles.includes(v) && !HS().took, "guest: the getaway-van prep starts; the van waits at the curb", phase());
  A.seatNow(v); run(0.3);
  expect(HS().took && LW.law.stars >= pv.stars, "in the van: the owner calls it in (stars)", { took: HS().took, stars: LW.law.stars });
  const to = D().sp.to.road;
  LW.law.stars = 2; carTo(v, to.x, to.z, 0.5);
  expect(HS().at && !HS().won && phase() === "run", "at the lockup with stars: not yet");
  calm(); carTo(v, to.x, to.z, 0.5);
  expect(phase() === "results" && A.actCur().res.won, "no stars, stopped at the lockup: prep done", phase());
  endRun();
  expect(!V.vehicles.includes(v), "the van is gone once the run is over");
  // grab
  const pc = PREPS.find((q) => q.id === "prep-vault-card");
  calm(); atStart(pc.id); toRun();
  expect(phase() === "run" && D().sq && D().sq.peds.length === pc.guards, `guest: the keycard prep starts; ${pc.guards} minders round the case`, D().sq && D().sq.peds.length);
  killGuards();
  const it = D().sp.item;
  stand(it.x, it.z, 0.5);
  expect(HS().holder < 0, "a moment over the case isn't enough");
  stand(it.x, it.z, 1.4);
  expect(HS().holder === 0 && HS().took && LW.law.stars >= pc.stars, "stand over it 1.5 s: I carry the case; the alarm (stars)", { h: HS().holder, stars: LW.law.stars });
  const lk = D().sp.to.road;
  stand(lk.x, lk.z, 0.3);
  expect(phase() === "run" && !HS().won, "at the lockup with stars: not yet");
  calm(); stand(lk.x, lk.z, 0.3);
  expect(phase() === "results" && A.actCur().res.won, "no stars at the lockup: the keycard is in");
  expect(netSize() < 1500, `the host's state for friends stays small (${netSize()} bytes)`);
  endRun();
  // scout
  const ps = PREPS.find((q) => q.id === "prep-vault-scout");
  calm(); atStart(ps.id); toRun();
  const pts = D().sp.points;
  LW.law.stars = 1; stand(pts[0].x, pts[0].z, ps.hold + 0.5);
  expect(HS().h[0] === 0, "at a lookout point with stars: no photos");
  calm(); stand(pts[0].x, pts[0].z, ps.hold + 0.2);
  expect(HS().h[0] >= ps.hold && phase() === "run", `${ps.hold} s at the first point with no stars: its photos`);
  for (const q of pts.slice(1)) { calm(); stand(q.x, q.z, ps.hold + 0.2); }
  expect(phase() === "results" && A.actCur().res.won, "all three lookout points: the bank is cased", phase());
  endRun();
  expect(calls.length === 0 && (WR.wallet || 0) === w0, "guests: zero API calls and nothing paid through the preps", calls);
});

// grab every bag the finale's host state still has in the place, carry them to the safe spot, as many trips as it takes
async function lootRun(H, nBags) {
  const L = D().loot;
  let trips = 0;
  while (HS().delivered < nBags && trips < 6) {
    trips++;
    for (let k = 0; k < L.length && HS().bags.filter((b) => b === 0).length < H.carry && HS().delivered + HS().bags.filter((b) => b === 0).length < nBags; k++) {
      if (HS().bags[k] !== -1) continue;
      stand(L[k].x, L[k].z, 0.2);
    }
    calm(); stand(D().safe.x, D().safe.z, 0.3);
  }
}

await guard("guest vault (solo)", async () => {
  calls.length = 0;
  const w0 = WR.wallet || 0;
  calm(); atStart(VAULT.id); toRun();
  expect(phase() === "run" && HS() && HS().st === 0 && HS().bags.length === VAULT.bags && D().vehs.length === 1 && D().vehs[0].type.name === "van", "guest: the Meridian Vault starts alone (for fun); 8 bags; my getaway van in its bay", { phase: phase(), type: D().vehs && D().vehs[0] && D().vehs[0].type.name });
  const R = HP.BANK_SITE.readers(), door = HP.BANK_SITE.door();
  stand(door.x, door.z, 3);
  expect(HS().drill === 0, "the time lock is on: the drill won't start before the keycards");
  stand(R[0].x, R[0].z, 0.5);
  expect(HS().ka && !HS().kb && HS().st === 1, "one keycard turned (the left reader)");
  stand((R[0].x + R[1].x) / 2, R[0].z, 2); stand(R[1].x, R[1].z, 0.3);
  expect(HS().st === 2 && HS().speed < 1, "alone, the right one within 15 s: the time lock is off (one holder: the drill goes at 55%)", { st: HS().st, speed: HS().speed });
  stand(door.x, door.z, VAULT.drill);
  expect(HS().st === 2 && HS().drill > 0.4 && HS().drill < 0.7, "the drill at 55%: about half done after its usual time", HS().drill);
  stand(door.x, door.z, VAULT.drill);
  run(0.2);
  expect(HS().st === 3 && D().alarmOn && LW.law.stars >= VAULT.stars && D().sq && D().sq.peds.length === VAULT.guards, `drilled: the vault opens, the alarm (${VAULT.stars} stars), ${VAULT.guards} guards come in`, { st: HS().st, stars: LW.law.stars, g: D().sq && D().sq.peds.length });
  killGuards(); calm();
  const L = D().loot;
  for (const k of [0, 1, 2, 3]) stand(L[k].x, L[k].z, 0.2);
  expect(HS().bags.filter((b) => b === 0).length === VAULT.carry, `${VAULT.carry} bags at most each`, HS().bags);
  await lootRun(VAULT, VAULT.bags);
  run(0.3);
  expect(phase() === "results" && A.actCur().res.won && HS().delivered === 8 && (WR.wallet || 0) === w0, "guest: every bag at the safe spot: done, nothing paid", { phase: phase(), d: HS() && HS().delivered });
  expect(netSize() < 2500, `the host's state for friends stays small (${netSize()} bytes)`);
  endRun();
  expect(calls.length === 0, "guest: zero API calls", calls);
});

await guard("guest consignment (solo)", async () => {
  calls.length = 0;
  const c = HP.containerOf();
  calm(); atStart(DOCK.id); toRun();
  expect(phase() === "run" && c.g.visible && c.cols.every((k) => !k.off) && !c.door.off && D().vehs[0].type.name === "truck", "guest: the consignment starts; the container is up and solid (its doors shut); my box truck waits", phase());
  const door = HP.DOCK_SITE.door();
  stand(door.x, door.z, DOCK.drill + 0.5); run(0.5);
  expect(HS().st === 3 && c.door.off && LW.law.stars >= DOCK.stars && D().sq.peds.length === DOCK.guards, `the lock cut in ${DOCK.drill} s: the doors open, the alarm, ${DOCK.guards} yard guards`, { st: HS().st, stars: LW.law.stars });
  killGuards(); calm();
  await lootRun(DOCK, 2);
  stand(D().safe.x, D().safe.z, 5.5); run(0.3);
  expect(phase() === "results" && A.actCur().res.won && HS().delivered === 2 && A.actCur().def.missionLoot(A.actCur().ctx) === 2 * DOCK.bag, "two crates in, then waiting at the safe spot: done with what we got", { phase: phase(), d: HS() && HS().delivered });
  endRun();
  expect(!c.g.visible && c.cols.every((k) => k.off) && c.door.off, "the container is hidden and not solid again once it's over");
  expect(calls.length === 0, "guest: zero API calls", calls);
});

// ---------------------------------------------------------------- signed in
let LEAD = null, MATE = null;
await guard("sign in", async () => {
  const su = await ACC.signUp("Lead_H", "long enough 6");
  if (!su.ok) throw new Error("sign up failed: " + JSON.stringify(su));
  await settle();
  LEAD = { name: "Lead_H", token: ACC.sessionToken(), id: db.prepare("SELECT id FROM users WHERE name = 'Lead_H'").get().id };
  world.wallet.balance(LEAD.id);
  MATE = await account("Mate_H");
  repAll(LEAD); repAll(MATE);
  EN.missions.reset(); EN.minigameJobs.reset();
  await eng.refresh();
  const list = eng.missionList();
  expect(ECO.econ.on && [...PREP_IDS, ...FIN_IDS].every((id) => list.some((j) => j.id === id)), "signed in (Rep 4): the preps and both finales are on the board", list.filter((j) => j.group === "Heists").map((j) => [j.id, j.status]));
  expect(A.actDef(VAULT.id).canStart() === "PREP FIRST · 0/3 DONE (JOB BOARD)" && HP.prepRow(VAULT.id).missing.length === 3, "the vault's circle refuses a signed-in leader with no preps", A.actDef(VAULT.id).canStart());
  const vr = list.find((j) => j.id === VAULT.id), pr = list.find((j) => j.id === VAULT.preps[0].id);
  expect(vr.status === "locked" && vr.unlock === "Do the prep jobs first: 0/3 done" && vr.crewOnly && pr.status === "ready", "the job board: the vault locked (\"Do the prep jobs first: 0/3 done\"), its preps ready", { vr, pr: pr.status });
});

const paid = async (min, want, l0, m0, label) => {
  await settle(); await skip(min + 5);
  const cur = eng.current();
  expect(cur && cur.phase === "done" && cur.result.total === want && cash(LEAD) - l0 + (m0 == null ? 0 : cash(MATE) - m0) === want,
    label, { r: cur && cur.result, lead: cash(LEAD) - l0, mate: m0 == null ? 0 : cash(MATE) - m0 });
  return cur && cur.result;
};

await guard("signed-in preps", async () => {
  // the van
  let l0 = cash(LEAD);
  calm(); atStart("prep-vault-van"); toRun(); await settle(); run(0.1); await settle();
  expect(phase() === "run" && eng.current() && eng.current().id === "prep-vault-van" && EN.minigameJobs.run().role === "leader", "the van prep: the run reserves the job for me");
  const v = D().v; A.seatNow(v); run(0.3); calm();
  carTo(v, D().sp.to.road.x, D().sp.to.road.z, 0.5);
  expect(phase() === "results" && A.actCur().res.won, "the van at the lockup");
  await paid(missionById("prep-vault-van").limits.minTime, HEIST_RULES.prepPay, l0, null, `the server pays the prep's $${HEIST_RULES.prepPay.toLocaleString("en-US")}`);
  A.dismountNow(v.pos.x + 4, v.pos.z, 0); V.set_car(V.ownCar); endRun(); eng.clear();
  // the keycard
  l0 = cash(LEAD);
  calm(); atStart("prep-vault-card"); toRun(); await settle(); run(0.1); await settle();
  killGuards(); stand(D().sp.item.x, D().sp.item.z, 1.8); calm(); stand(D().sp.to.road.x, D().sp.to.road.z, 0.3);
  expect(phase() === "results" && A.actCur().res.won && eng.current() && eng.current().id === "prep-vault-card", "the keycard prep, signed in: done");
  await paid(missionById("prep-vault-card").limits.minTime, HEIST_RULES.prepPay, l0, null, "paid");
  endRun(); eng.clear();
  await eng.refresh();
  expect(A.actDef(VAULT.id).canStart() === "PREP FIRST · 2/3 DONE (JOB BOARD)", "two preps in: the vault still refuses (2/3)", A.actDef(VAULT.id).canStart());
  // the scouting
  l0 = cash(LEAD);
  calm(); atStart("prep-vault-scout"); toRun(); await settle(); run(0.1); await settle();
  for (const q of D().sp.points) { calm(); stand(q.x, q.z, 4.2); }
  expect(phase() === "results" && A.actCur().res.won, "the bank cased, signed in");
  await paid(missionById("prep-vault-scout").limits.minTime, HEIST_RULES.prepPay, l0, null, "paid");
  endRun(); eng.clear();
  await eng.refresh();
  expect(A.actDef(VAULT.id).canStart() === "" && HP.prepRow(VAULT.id).done.length === 3, "all three preps: the vault's circle lets me start", A.actDef(VAULT.id).canStart());
  expect(eng.missionList().find((j) => j.id === VAULT.id).status === "ready", "and the board shows it ready");
});

await guard("signed-in vault, crew of two", async () => {
  const l0 = cash(LEAD), m0 = cash(MATE), prizes = apiCalls("/api/prize");
  const s = await eng.start(VAULT.id, { crew: ["Mate_H"], split: { Lead_H: 60, Mate_H: 40 } });
  const inv = ((await call("/api/mission/status", { token: MATE.token })).invites || []).find((q) => q.id === VAULT.id);
  const ac = inv && (await call("/api/mission/accept", { token: MATE.token, ref: inv.ref, accept: true }));
  expect(s.ok && ac && ac.ok && inv.sharePct === 40, "the vault taken on the board with Mate_H (60/40; the invite shows 40%)", { s, inv });
  calm(); atStart(VAULT.id); toRun(); await settle(); run(0.1); await settle();
  expect(phase() === "run" && eng.current() && eng.current().id === VAULT.id && EN.minigameJobs.run().role === "leader", "the run carries the crew job");
  const R = HP.BANK_SITE.readers(), door = HP.BANK_SITE.door();
  stand(R[0].x, R[0].z, 0.3); stand(R[1].x, R[1].z, 0.3);
  stand(door.x, door.z, VAULT.drill / 0.55 + 1); run(0.3);
  killGuards(); calm();
  await lootRun(VAULT, 5);
  stand(D().safe.x, D().safe.z, 5.5); run(0.3);
  expect(phase() === "results" && A.actCur().res.won && HS().delivered === 5, "five bags delivered, then the crew waits at the safe spot: done", { d: HS() && HS().delivered });
  const r = await paid(VAULT.minTime, 112500, l0, m0, "the server pays ($50,000 + 5 x $8,000) x 1.25 = $112,500, split with Mate_H");
  expect(r && r.shares && r.shares.Lead_H === 67500 && r.shares.Mate_H === 45000 && cash(MATE) - m0 === 45000, "60/40: $67,500 and $45,000, each to their own wallet", r && r.shares);
  expect(apiCalls("/api/prize") === prizes, "no /api/prize call (the job pays, not a prize)");
  endRun(); eng.clear();
  await eng.refresh();
  expect(A.actDef(VAULT.id).canStart() === "PREP FIRST · 0/3 DONE (JOB BOARD)", "the finale used the preps up: the circle refuses again (0/3)", A.actDef(VAULT.id).canStart());
});

await guard("no preps, for fun", async () => {
  // a signed-in leader without the dock's preps: the circle refuses; the server would too
  expect(/^PREP FIRST · 0\/2/.test(A.actDef(DOCK.id).canStart()), "the consignment's circle refuses a signed-in leader with no preps (0/2)", A.actDef(DOCK.id).canStart());
  S_(DOCK.respawn * 60 + 5);   // (the server's own consignment above emptied it for a while)
  const n0 = apiCalls("/api/mission/start");
  const r = await eng.start(DOCK.id, { crew: ["Mate_H"] });
  expect(!r.ok && /prep jobs first/.test(r.error) && apiCalls("/api/mission/start") === n0 + 1, "taken on the board without preps: the server refuses it", r);
});

console.log(fails ? `\n${fails} FAILED` : "\nall heist checks passed");
process.exit(fails ? 1 : 0);
