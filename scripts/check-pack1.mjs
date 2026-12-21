// Online plan 37.4: mission pack 1 (src/game/missions/data/pack1.js, holdup.js, assassination.js, export.js),
// headless with the real worker World in Node (worker-harness) and the real game:
//  - the data: three store holdups from the gang boss ($500-$2,500), three contracts from the broker (Rep 2,
//    $5,000-$15,000 with the +25% method bonus), three export orders from Rosa (10-25% of the 35.1 catalogue value,
//    damage scaling); every job passes the format check and is run by the activity of its own id;
//  - the server: each pays inside its range; too fast, too much loot, loot off its step refused; a repeat finish
//    refused; a store is one crew's at a time and its till is empty for 15 minutes after a holdup (per store), with a
//    cooldown per player; the contract's method flag pays +25% and only its own; the export pays exactly the server's
//    value share for a clean car; a crew of two: +25%, even split; the board lists every job under its contact;
//  - the map: the stores' doors and start circles on open ground with an inside to walk in; the contracts' targets
//    and contacts on open sidewalks; the three export bays side by side on open ground by a road at the docks;
//  - the game: a guest holds up a store, takes a contract and delivers an export car with zero API calls and no pay;
//    signed in, a holdup (the bag taken part-way), a clerk who fights back (the till emptied), a quiet contract with
//    the briefcase, a melee contract, a target that gets away (failed), a clean and a damaged export, a wrecked
//    export car (failed) and leaving mid-job (failed, no cooldown) all go through the 37.5 bridge and pay (or not)
//    exactly as the server works it out; no /api/prize call.
// Exit code 1 on any failure.   npm run check:pack1
import { bootGame } from "./headless.mjs";
import { makeWorld } from "./worker-harness.mjs";
import { checkMission, missionById, missionByMinigame } from "../src/game/missions/catalogue.js";
import { boardSections, levelsOf } from "../src/game/missions/contacts.js";
import { CONTRACT, CONTRACTS, EXPORT, EXPORT_ORDERS, HOLDUP, PACK1_MISSIONS, PACK1_STEP, STORES, exportCondition, exportLoot, exportPay } from "../src/game/missions/data/pack1.js";
import { streetValue } from "../src/game/vehicle-values.js";
import { scaleForCrew } from "../src/game/missions/crew-rules.js";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);
const expect = (c, m, info) => (c ? ok(m) : fail(m + (info !== undefined ? ": " + JSON.stringify(info) : "")));
const guard = async (name, fn) => { try { await fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };

// ---------------------------------------------------------------- the data
expect(PACK1_MISSIONS.length === 9 && STORES.length === 3 && CONTRACTS.length === 3 && EXPORT_ORDERS.length === 3, "nine jobs: three stores, three contracts, three export orders");
for (const raw of PACK1_MISSIONS) {
  const d = missionById(raw.id);
  expect(d && !d.test && checkMission(raw).length === 0 && missionByMinigame(raw.id) === d, `${raw.id}: a real job run by the activity "${raw.id}", passes the format check`, checkMission(raw));
}
for (const s of STORES) {
  const d = missionById(s.id);
  expect(d.contact === "boss" && d.minRep === 1 && d.payout.min === 500 && d.payout.max <= 2500 && d.limits.maxLoot === s.till && d.lootStep === PACK1_STEP &&
    d.respawn === HOLDUP.respawn && d.crew.max === 2 && d.group === "Robberies" && s.fight > 0 && s.fight < 1 && s.stars >= 1 && s.stars <= 2,
  `${s.id}: the gang boss's, Rep 1, $500-$${d.payout.max} (plan: $500-$2,500), till $${s.till}, clerk fights back ${Math.round(s.fight * 100)}%, ${s.stars} star(s), restocks after ${HOLDUP.respawn} min`);
}
expect(Math.max(...STORES.map((s) => missionById(s.id).payout.max)) === 2500, "the biggest till makes the top of the holdup range ($2,500)");
for (const c of CONTRACTS) {
  const d = missionById(c.id), top = Math.round(d.payout.max * (1 + CONTRACT.bonus));
  expect(d.contact === "broker" && d.minRep === 2 && d.payout.min >= CONTRACT.payRange[0] && top <= CONTRACT.payRange[1] && Object.keys(d.bonuses).join() === c.method && d.bonuses[c.method] === 0.25 && d.lootStep === c.briefcase && d.tab === "Contracts",
    `${c.id}: the broker's, Rep 2, $${d.payout.min}-$${top} with the ${c.method} bonus (+25%) (plan: $5,000-$15,000)`);
}
expect(Math.min(...CONTRACTS.map((c) => c.fee)) === 5000 && Math.max(...CONTRACTS.map((c) => Math.round((c.fee + c.briefcase) * 1.25))) === 15000, "contracts span exactly $5,000-$15,000");
for (const o of EXPORT_ORDERS) {
  const d = missionById(o.id), v = streetValue(o.model).value, pay = exportPay(o.model, o.share);
  expect(d.contact === "exporter" && d.minRep >= 1 && d.minRep <= 2 && o.share >= 0.1 && o.share <= 0.25 && d.payout.min === 0 && d.payout.max === pay && d.limits.maxLoot === pay &&
    pay === Math.floor((v * o.share) / 50) * 50 && pay > 0, `${o.id}: Rosa's, Rep ${o.minRep}, ${Math.round(o.share * 100)}% of the ${o.model}'s $${v.toLocaleString("en-US")} = $${pay} from the 35.1 catalogue`);
}
expect(exportCondition(100) === 1 && exportCondition(96) === 1 && Math.abs(exportCondition(80) - 0.775) < 1e-9 && exportCondition(10) === 0.25 && exportCondition(50, true) === 0 && exportCondition(0) === 0,
  "damage: the first 5 points free, then 1.5% a point, never under a quarter; a wreck pays nothing");
expect(exportLoot(EXPORT_ORDERS[0], 70) === Math.floor((4000 * (1 - 25 * 0.015)) / 50) * 50 && exportLoot(EXPORT_ORDERS[0], 70) % 50 === 0, "a damaged sedan's loot is whole $50s");
expect(PACK1_MISSIONS.every((m) => !/gta|rockstar|los santos|ammu|claude|anthropic|openai|codex/i.test(m.name + m.description)), "original names");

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
function giveRep(u, contact, xp) {   // a finished job for `contact` in the past that earned `xp` (how worker/missions.js sums it)
  const ref = "fakp" + String(++fakeN).padStart(8, "0");
  db.prepare("INSERT INTO missions (ref, token_hash, mission_id, leader_id, split, started, expires, state, ended, total, result) VALUES (?, ?, 'meridian-job', ?, NULL, ?, ?, 'done', ?, 0, ?)")
    .run(ref, "h" + ref, u.id, clock.t - 9e7, clock.t - 8e7, clock.t - 8e7, JSON.stringify({ loot: 0, flags: [], cheats: false, contact, rep: xp }));
  db.prepare("INSERT INTO mission_members (ref, user_id, name, status) VALUES (?, ?, ?, 'leader')").run(ref, u.id, u.name);
}
const cash = (u) => db.prepare("SELECT cash + bank AS t FROM wallets WHERE user_id = ?").get(u.id).t;
const pay = (id, loot, rate = 0, crew = 1) => { const d = missionById(id); return scaleForCrew(Math.round(Math.min(d.payout.max, d.payout.min + loot) * (1 + rate)), 0, crew).payout; };

await guard("server", async () => {
  const X = await account("Pk_X"), Y = await account("Pk_Y"), Z = await account("Pk_Z");
  let st = await call("/api/mission/status", { token: X.token });
  const row = (id) => st.missions.find((q) => q.id === id) || {};
  expect(row("hold-pike").status === "ready" && row("export-sedan").status === "ready" && row("export-muscle").status === "locked" && row("hit-ledger").status === "locked" && row("hit-ledger").need === 2,
    "a new player: holdups and the first two export orders are ready; contracts and the muscle car need Rep 2", PACK1_MISSIONS.map((q) => [q.id, row(q.id).status]));
  // a holdup: one crew per store, the checks, the pay, the restock
  const s1 = await call("/api/mission/start", { token: X.token, id: "hold-eastgate" });
  const y1 = await call("/api/mission/start", { token: Y.token, id: "hold-eastgate" });
  expect(s1.ok && !y1.ok && y1.taken, "X holds up Eastgate; Y can't take the same store while X is on it", { s1: s1.ok, y1 });
  S_(10);
  let r = await call("/api/mission/finish", { token: X.token, mtoken: s1.mtoken, result: { loot: 1000 } });
  expect(!r.ok && r.retryIn > 0, "too fast (10 s of a 30 s minimum) is refused", r);
  S_(25);
  r = await call("/api/mission/finish", { token: X.token, mtoken: s1.mtoken, result: { loot: 2050 } });
  expect(!r.ok && /more loot/.test(r.error), "more than the till holds is refused", r);
  r = await call("/api/mission/finish", { token: X.token, mtoken: s1.mtoken, result: { loot: 1020 } });
  expect(!r.ok && /add up/.test(r.error), "loot that isn't whole $50s is refused", r);
  const x0 = cash(X);
  r = await call("/api/mission/finish", { token: X.token, mtoken: s1.mtoken, result: { loot: 2000, flags: ["night", "scouted"] } });
  expect(r.ok && r.total === 2500 && cash(X) === x0 + 2500, "the whole till: $500 + $2,000 = $2,500 (flags it doesn't list don't count), paid once", r);
  const again = await call("/api/mission/finish", { token: X.token, mtoken: s1.mtoken, result: { loot: 2000 } });
  expect(!again.ok, "a second finish with the same token is refused", again);
  const y2 = await call("/api/mission/start", { token: Y.token, id: "hold-eastgate" });
  const y3 = await call("/api/mission/start", { token: Y.token, id: "hold-pike" });
  st = await call("/api/mission/status", { token: X.token });
  expect(!y2.ok && /Back in/.test(y2.error) && y3.ok && row("hold-eastgate").status === "cooldown" && row("hold-pike").status === "taken",
    "Eastgate's till is empty for 15 minutes (for everyone); another store is open", { y2, y3: y3.ok });
  S_(35);
  r = await call("/api/mission/finish", { token: Y.token, mtoken: y3.mtoken, result: { loot: 650 } });
  expect(r.ok && r.total === pay("hold-pike", 650) && r.total === 1150, "Y takes part of Pike Row's till: $500 + $650", r);
  S_(HOLDUP.respawn * 60);
  const x2 = await call("/api/mission/start", { token: X.token, id: "hold-eastgate" });
  expect(x2.ok, "15 minutes on, Eastgate's till is back (X's own 10-minute cooldown is over too)", x2);
  await call("/api/mission/fail", { token: X.token, mtoken: x2.mtoken });
  const y4 = await call("/api/mission/start", { token: Y.token, id: "hold-pike" });
  expect(y4.ok, "a failed holdup sets no restock and no cooldown", y4);
  await call("/api/mission/fail", { token: Y.token, mtoken: y4.mtoken });
  // a contract: Rep 2 with the broker, the method flag, the briefcase step
  const nope = await call("/api/mission/start", { token: Z.token, id: "hit-harbour" });
  expect(!nope.ok && nope.need === 2, "contracts need Rep 2 with the broker", nope);
  giveRep(Z, "broker", 600);
  const c1 = await call("/api/mission/start", { token: Z.token, id: "hit-harbour" });
  S_(95);
  r = await call("/api/mission/finish", { token: Z.token, mtoken: c1.mtoken, result: { loot: 500 } });
  expect(!r.ok && /add up/.test(r.error), "the briefcase is all or nothing (loot in whole $1,000s)", r);
  const z0 = cash(Z);
  r = await call("/api/mission/finish", { token: Z.token, mtoken: c1.mtoken, result: { loot: 1000, flags: ["quiet", "melee", "car"] } });
  expect(c1.ok && r.ok && r.total === 15000 && cash(Z) === z0 + 15000, "the harbour broker, quietly, with the briefcase: ($11,000 + $1,000) x 1.25 = $15,000; only its own method counts", r);
  S_(CONTRACT.cooldown * 60 + 5);
  const c2 = await call("/api/mission/start", { token: Z.token, id: "hit-ledger" });
  S_(95);
  r = await call("/api/mission/finish", { token: Z.token, mtoken: c2.mtoken, result: { loot: 0, flags: ["car"] } });
  expect(r.ok && r.total === 5000, "the ledger man with the wrong method and no briefcase: the fee, $5,000", r);
  // an export: the server's value share
  const e1 = await call("/api/mission/start", { token: Y.token, id: "export-suv" });
  S_(65);
  r = await call("/api/mission/finish", { token: Y.token, mtoken: e1.mtoken, result: { loot: exportPay("suv", 0.2) + 50 } });
  expect(!r.ok && /more loot/.test(r.error), "more than the order's share of the car's value is refused", r);
  const yy = cash(Y);
  r = await call("/api/mission/finish", { token: Y.token, mtoken: e1.mtoken, result: { loot: exportPay("suv", 0.2) } });
  expect(r.ok && r.total === 5600 && r.total === Math.round(streetValue("suv").value * 0.2) && cash(Y) === yy + 5600, "a clean SUV pays the server's share: 20% of $28,000 = $5,600", r);
  // a crew of two on an export: +25%, split evenly
  const e2 = await call("/api/mission/start", { token: X.token, id: "export-sedan", crew: ["Pk_Z"] });
  const ac = await call("/api/mission/accept", { token: Z.token, ref: e2.ref, accept: true });
  S_(65);
  const xa = cash(X), za = cash(Z), loot = exportLoot(EXPORT_ORDERS[0], 80);
  r = await call("/api/mission/finish", { token: X.token, mtoken: e2.mtoken, result: { loot } });
  const want = pay("export-sedan", loot, 0, 2);
  expect(e2.ok && ac.ok && r.ok && r.total === want && cash(X) - xa + cash(Z) - za === want && Math.abs(cash(X) - xa - (cash(Z) - za)) <= 1, `a crew of two with a scratched sedan: $${loot} x 1.25 = $${want}, half each`, r);
  // the board: every job under its contact, only the ones you can take (or one level up)
  st = await call("/api/mission/status", { token: Z.token });
  const levels = levelsOf(Object.fromEntries(Object.entries(st.rep).map(([k, v]) => [k, v.xp])));
  const rows = st.missions.map((q) => ({ ...missionById(q.id), status: q.status }));
  const sec = Object.fromEntries(boardSections(rows, levels).map((s) => [s.contact.id, s.jobs.map((j) => j.id)]));
  expect(STORES.every((s) => sec.boss.includes(s.id)) && CONTRACTS.every((c) => sec.broker.includes(c.id)) && EXPORT_ORDERS.every((o) => sec.exporter.includes(o.id)),
    "the job board lists the holdups under the gang boss, the contracts under the broker, the export orders under Rosa", sec);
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
const CL = await import("../src/game/01-city-layout.js");
const RN = await import("../src/game/road-net.js");
const { openDry } = await import("../src/game/mg-bounty.js");
const eng = EN.missions, bridge = EN.minigameJobs;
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
const hold = (x, z, sec) => { stand(x, z, 0.05); use(); if (sec > 0) stand(x, z, Math.max(0.05, sec - 0.1)); run(0.4); };   // (a 0 s use may move you: not pinned after)
const skip = async (sec) => { for (let i = 0; i < sec; i++) { clock.t += 1000; eng.tick(1); await eng.waitSend(); } await settle(); };
const apiCalls = (p) => calls.filter((c) => c === p).length;
const atStart = (id) => { const p = AP.place(id); putAt(p.x, p.z); };
const toRun = () => { A.actKey("race"); run(0.6); for (let i = 0; i < 600 && phase() === "count"; i++) run(1 / 60); };
const endRun = () => { for (let i = 0; i < 15 * 60 && A.actCur(); i++) run(1 / 60); calm(); run(0.2); };
const heal = () => { CB.pl.hp = 100; CB.pl.armor = 100; };
// (signed in, you only hold guns you own: 36.1 gunshop.js; the checks hand over a bought pistol)
const pistol = () => { if (CB.pl.inv.pistol) CB.pl.inv.pistol.owned = true; CB.pl.wi = CB.WI.pistol; };
const fists = () => { CB.pl.wi = CB.WI.fists; };
run(1); await settle(); run(0.2); await settle(); run(0.2);   // (minigames.js loads pack 1 on its own, a moment after start-up)

if (!NEWMAP) { console.log("pack 1's stores, contracts and bays are on the redeveloped map only: nothing more to check here"); process.exit(fails ? 1 : 0); }
const HU = await import("../src/game/missions/holdup.js");
const AS = await import("../src/game/missions/assassination.js");
const EX = await import("../src/game/missions/export.js");
const HT = HU.__test;
const face = (x, z) => Math.atan2(x - P.player.pos.x, z - P.player.pos.z);

// ---------------------------------------------------------------- the map
await guard("map", async () => {
  const hs = HU.holdupStores();
  expect(hs.length === 3 && new Set(hs.map((H) => H.lot)).size === 3, "three stores on three of the built map's 24/7 lots", hs.map((H) => [H.def.id, Math.round(H.lot.x), Math.round(H.lot.z)]));
  const solidAt = (x, z, pad) => CL.nearColliders(x, z, pad + 1).some((c) => !c.off && c.h > 0.5 && !(c.y0 > 1.7) && x > c.x0 - pad && x < c.x1 + pad && z > c.z0 - pad && z < c.z1 + pad);
  const shop = (H) => CL.nearColliders(H.lot.x, H.lot.z, 2).some((c) => !c.off && c.h > 3 && H.lot.x > c.x0 && H.lot.x < c.x1 && H.lot.z > c.z0 && H.lot.z < c.z1);
  expect(hs.every((H) => shop(H) && !solidAt(H.door.x, H.door.z, 0.3) && openDry(H.start.x, H.start.z, 0.6)), "each store's building stands there; its door and start circle are on open ground");
  for (const H of hs) {
    const room = HT.buildInside(H);
    expect(room && room.meshes.length > 0 && H.cols.length === HT.solids().length && H.cols.every((c) => c.off) && !room.group.visible, `${H.def.id}: the inside is built (${room.meshes.length} meshes, ${H.cols.length} solids), hidden and not solid while nobody's there`);
  }
  for (const c of CONTRACTS) {
    const s = AS.contractSpots(c.id);
    expect(s && s.route.length === (c.route ? s.route.length : 1) && s.route.every(([x, z]) => openDry(x, z, 0.8)) && openDry(s.start[0], s.start[1], 1) && Math.hypot(s.start[0] - s.route[0][0], s.start[1] - s.route[0][1]) > 50,
      `${c.id}: the target's ${c.route ? "route" : "spot"} and the broker's contact are on open sidewalks, the contact well away from the target`, s);
  }
  const bays = EX.exportBays();
  const q = bays.length && RN.nearestRoad(bays[1].x, bays[1].z, 40);
  expect(bays.length === 3 && bays.every((b) => openDry(b.x, b.z, EXPORT.bayR - 0.5)) && Math.hypot(bays[0].x - bays[2].x, bays[0].z - bays[2].z) === EXPORT.gap * 2 && q && q.d - RN.NET.edges[q.e].w / 2 < 15 &&
    bays.every((b) => b.x > 200 && b.x < 360 && b.z > -440 && b.z < -200), "three export bays side by side on open ground by a road, in the docks", bays);
  expect([...STORES, ...CONTRACTS, ...EXPORT_ORDERS].every((d) => A.actDef(d.id) && AP.place(d.id)), "each job is an activity with its own place");
});

// ---------------------------------------------------------------- guests: all three for fun, no API call, no pay
await guard("guest", async () => {
  ACC.playAsGuest(); ECO.startEconomy(); await settle();
  calls.length = 0;
  const w0 = WR.wallet || 0, H = HU.storeOf("hold-arcade");
  calm(); atStart("hold-arcade"); toRun();
  if (phase() !== "run") { fail(`guest: the holdup didn't start (${phase()})`); return; }
  HS().fightAt = 0;   // (this clerk doesn't fight)
  hold(H.door.x, H.door.z, 0);
  expect(D().in === 1 && Math.abs(P.player.pos.y - H.origin.y) < 0.1, "guest: E at the door: inside the store", { y: P.player.pos.y });
  const c = HT.clerkAt(H); pistol();
  const sp = HT.counterUse(H);
  stand(sp.x, sp.z, H.def.fillSec + 1, Math.atan2(c.x - sp.x, c.z - sp.z));
  expect(HS().got === H.def.till && HS().ck === 2 && HS().al === 1, `guest: covered for ${H.def.fillSec} s, the clerk hands over the whole till ($${H.def.till}); the silent alarm went`, HS());
  const di = HT.doorIn(H); hold(di.x, di.z, 0);
  expect(!D().in && LW.law.stars === H.def.stars && HS().st === "escape", `out: ${H.def.stars} star from the alarm; lose the cops`, { stars: LW.law.stars, st: HS().st });
  calm(); run(0.4);
  expect(phase() === "results" && A.actCur().res.won && (WR.wallet || 0) === w0, "guest: cops lost, the holdup is won, nothing paid", { phase: phase(), w: (WR.wallet || 0) - w0 });
  endRun();
  // an export, for fun
  const o = EXPORT_ORDERS[0], B = EX.bayOf(o);
  calm(); atStart(o.id); toRun(); run(0.2);
  // 40.6: the way is the objective tracker's (its yellow route and marker), never the player's own purple waypoint
  const WPm = await import("../src/game/waypoint.js"), OB = await import("../src/game/objectives.js"), pk = EX.__test.parkedOf(o, P.player.pos.x, P.player.pos.z), ot = OB.objState();
  expect((pk ? ot.target && Math.hypot(ot.target[0] - pk.x, ot.target[1] - pk.z) < 1 && ot.markers.some((q) => q.kind === "pickup") : !ot.target) && ot.steps[0].current && /sedan/.test(ot.steps[0].text) && !WPm.WP.on,
    "the tracker shows the way to the nearest parked sedan (if there is one); the purple waypoint is left alone", { pk: pk && [pk.x, pk.z], target: ot.target, wp: [WPm.WP.on, WPm.WP.name] });
  const v = V.buildFromTraffic(T7.TTYPES.find((x) => x.name === o.model), 0x2244aa); v.origin = "street";
  v.pos.set(B.x + 40, 0, B.z); v.vel.set(0, 0, 0); V.set_car(v); P.session.mode = "drive";
  run(0.3);
  expect(D().v === v && HS().got === 1, "guest: in a street sedan: that's the order's car", HS());
  v.pos.set(B.x, 0, B.z); v.vel.set(0, 0, 0); run(0.5);
  expect(HS().won && HS().loot === exportPay(o.model, o.share) && P.session.mode === "foot" && !V.vehicles.includes(v) && V.car === V.ownCar, "guest: stopped in the bay: delivered, the car is gone, you're on foot", { S: HS(), mode: P.session.mode });
  run(0.4);
  expect(phase() === "results" && A.actCur().res.won && (WR.wallet || 0) === w0, "guest: the export is won, nothing paid");
  endRun();
  expect(calls.length === 0, "guests: zero API calls through all of it", calls);
});

// ---------------------------------------------------------------- signed in
let LEAD = null;
await guard("sign in", async () => {
  const su = await ACC.signUp("Lead_P", "long enough 6");
  if (!su.ok) throw new Error("sign up failed: " + JSON.stringify(su));
  await settle();
  LEAD = { name: "Lead_P", token: ACC.sessionToken(), id: db.prepare("SELECT id FROM users WHERE name = 'Lead_P'").get().id };
  world.wallet.balance(LEAD.id);
  giveRep(LEAD, "broker", 600);
  giveRep(LEAD, "exporter", 600);
  eng.reset(); bridge.reset();
  await eng.refresh();
  const list = eng.missionList();
  expect(ECO.econ.on && PACK1_MISSIONS.every((q) => list.some((j) => j.id === q.id && j.status === "ready")), "signed in as Lead_P (Rep 2 with the broker and Rosa): all nine jobs are on the board, ready", list.filter((j) => /^(hold|hit|export)/.test(j.id)).map((j) => [j.id, j.status]));
});

await guard("holdup", async () => {
  const H = HU.storeOf("hold-pike"), l0 = cash(LEAD);
  calm(); atStart(H.def.id); toRun();
  await settle(); run(0.1); await settle();
  expect(phase() === "run" && eng.current() && eng.current().id === "hold-pike", "the run at Pike Row's door reserves the job");
  HS().fightAt = 0;
  hold(H.door.x, H.door.z, 0);
  const c = HT.clerkAt(H), sp = HT.counterUse(H);
  fists();
  stand(sp.x, sp.z, 2, Math.atan2(c.x - sp.x, c.z - sp.z));
  expect(HS().ck === 0 && HS().bag === 0, "fists don't scare the clerk: nothing happens", HS());
  pistol();
  stand(sp.x, sp.z, H.def.fillSec * 0.5, Math.atan2(c.x - sp.x, c.z - sp.z));
  const half = HS().bag;
  stand(sp.x, sp.z, 0.8, Math.atan2(c.x - sp.x, c.z - sp.z) + Math.PI);
  const now = HS().bag;
  stand(sp.x, sp.z, 2, Math.atan2(c.x - sp.x, c.z - sp.z) + Math.PI);
  expect(half > 300 && now - half <= (H.def.till / H.def.fillSec) * (HOLDUP.aimHold + 0.15) && HS().bag === now, "covered, the bag fills; look away and the clerk stops (after a moment)", { half, now, later: HS().bag });
  hold(sp.x, sp.z, 0.9);
  const got = HS().got;
  expect(got > 0 && got % 50 === 0 && got <= H.def.till && got === Math.floor(now / 50) * 50 && HS().ck === 2, `E at the counter takes the bag as it is: $${got} (whole $50s)`, HS());
  const di = HT.doorIn(H); hold(di.x, di.z, 0);
  expect(LW.law.stars === H.def.stars && HS().st === "escape", "out: the alarm's star");
  calm(); run(0.4);
  expect(phase() === "results" && A.actCur().res.won, "cops lost: won");
  await settle(); await skip(HOLDUP.minTime + 5);
  const cur = eng.current();
  expect(cur && cur.phase === "done" && cur.result.total === 500 + got && cash(LEAD) === l0 + 500 + got, `the server pays $500 + $${got}, once`, { cur: cur && cur.result, paid: cash(LEAD) - l0 });
  const again = await call("/api/mission/finish", { token: LEAD.token, mtoken: cur.mtoken, result: { loot: got } });
  expect(!again.ok, "a second finish with the run's token is refused", again);
  endRun(); eng.clear();
});

await guard("clerk fights back", async () => {
  const H = HU.storeOf("hold-eastgate"), l0 = cash(LEAD);
  S_(HOLDUP.respawn * 60 + 5);
  calm(); atStart(H.def.id); toRun();
  await settle(); run(0.1); await settle();
  HS().fightAt = 0.3;
  hold(H.door.x, H.door.z, 0);
  const c = HT.clerkAt(H), sp = HT.counterUse(H); pistol();
  let fired = 0;
  for (let i = 0; i < 12 * 60 && !fired; i++) { stand(sp.x, sp.z, 1 / 60, Math.atan2(c.x - sp.x, c.z - sp.z)); heal(); const p = D().sq.peds[0]; fired = p ? p.mgFired || 0 : 0; }
  expect(HS().ck === 3 && fired > 0 && HS().bag >= H.def.till * 0.3 - 1, "part-way through, this clerk comes up with a shotgun and shoots", { ck: HS().ck, bag: HS().bag, fired });
  const bag = HS().bag;
  D().sq.peds[0].hp = 0; run(0.3);
  expect(HS().ck === 4, "the clerk is down", HS().ck);
  hold(sp.x, sp.z, 3.2);
  const want = Math.min(H.def.till, Math.floor((bag + (H.def.till - bag) * 0.5) / 50) * 50);
  expect(HS().got === want, `E at the till: the bag and half the drawer, $${want}`, HS());
  const di = HT.doorIn(H); hold(di.x, di.z, 0); calm(); run(0.4);
  await settle(); await skip(HOLDUP.minTime + 5);
  const cur = eng.current();
  expect(cur && cur.phase === "done" && cur.result.total === 500 + want && cash(LEAD) === l0 + 500 + want, `paid $500 + $${want}`, cur && cur.result);
  endRun(); eng.clear();
  // walking out of a holdup: no pay, no cooldown
  S_(60);
  const H2 = HU.storeOf("hold-arcade");
  calm(); atStart(H2.def.id); toRun(); await settle(); run(0.1); await settle();
  hold(H2.door.x, H2.door.z, 0);
  A.actKey("quit"); run(0.5); await settle(); await settle();
  const st = await call("/api/mission/status", { token: LEAD.token });
  expect(!A.actCur() && P.player.pos.y < H2.origin.y - 50 && !st.active && !(st.cooldowns || {})["hold-arcade"], "leaving mid-holdup puts you back on the street: no pay, no cooldown", { active: st.active });
  eng.clear();
});

const tg = () => D().tg;
await guard("quiet contract", async () => {
  const c = CONTRACTS.find((q) => q.method === "quiet"), l0 = cash(LEAD);
  calm(); atStart(c.id); toRun();
  await settle(); run(0.1); await settle();
  expect(phase() === "run" && eng.current() && eng.current().id === c.id && tg() && D().sq.peds.length === 1 + c.guards, `${c.name}: reserved; the target and ${c.guards} guards are out there`, { n: D().sq && D().sq.peds.length });
  const p0 = { x: tg().pos.x, z: tg().pos.z };
  run(8);
  expect(Math.hypot(tg().pos.x - p0.x, tg().pos.z - p0.z) > 3 && !HS().al && D().sq.peds.slice(1).every((g) => Math.hypot(g.pos.x - tg().pos.x, g.pos.z - tg().pos.z) < 6), "the target walks its route with the guards at its side, nobody alarmed", { moved: Math.hypot(tg().pos.x - p0.x, tg().pos.z - p0.z) });
  // one clean shot from a distance: nobody saw it coming
  putAt(tg().pos.x + 30, tg().pos.z); pistol();
  tg().hp = 0; run(0.2);
  expect(HS().dead && HS().mf === 1 && !HS().loud && LW.law.stars === 1, "the target down in one hit before any alarm: the quiet bonus; one star", { mf: HS().mf, stars: LW.law.stars });
  expect(D().sq.peds.some((g) => !g.mgDead) && HS().al === 1, "now the guards are on to you");
  putAt(HS().kx, HS().kz); heal(); use(); run(0.2);
  expect(HS().cs === 1, "E by the body: the briefcase", HS().cs);
  putAt(HS().kx + 70, HS().kz); calm(); heal(); run(0.4);
  expect(phase() === "results" && A.actCur().res.won && HS().loot === c.briefcase, "70 m clear with no stars: the contract is done", { phase: phase(), S: HS() });
  await settle(); await skip(CONTRACT.minTime + 5);
  const cur = eng.current(), want = Math.round((c.fee + c.briefcase) * 1.25);
  expect(cur && cur.phase === "done" && cur.result.total === want && cash(LEAD) === l0 + want, `paid ($${c.fee} + $${c.briefcase}) x 1.25 = $${want}`, cur && cur.result);
  endRun(); eng.clear();
});

await guard("melee contract", async () => {
  const c = CONTRACTS.find((q) => q.method === "melee"), l0 = cash(LEAD);
  calm(); atStart(c.id); toRun();
  await settle(); run(0.1); await settle();
  const p = tg();
  // walk up behind with fists
  fists();
  putAt(p.pos.x - Math.sin(p.heading) * 1.2, p.pos.z - Math.cos(p.heading) * 1.2);
  p.hp = 0; run(0.2);
  expect(HS().dead && HS().mf === 1, "taken down up close with fists: the melee bonus", { mf: HS().mf, al: HS().al });
  putAt(HS().kx + 70, HS().kz); calm(); heal(); run(0.4);
  expect(phase() === "results" && A.actCur().res.won && HS().loot === 0, "won without the briefcase");
  await settle(); await skip(CONTRACT.minTime + 5);
  const cur = eng.current(), want = Math.round(c.fee * 1.25);
  expect(cur && cur.phase === "done" && cur.result.total === want && cash(LEAD) === l0 + want, `paid $${c.fee} x 1.25 = $${want}`, cur && cur.result);
  endRun(); eng.clear();
});

await guard("target gets away", async () => {
  S_(CONTRACT.cooldown * 60 + 5);
  const c = CONTRACTS.find((q) => q.method === "car"), l0 = cash(LEAD);
  calm(); atStart(c.id); toRun();
  await settle(); run(0.1); await settle();
  const p = tg();
  putAt(p.pos.x + 25, p.pos.z); pistol();
  p.hp = p.mgHp0 * 0.5; run(0.3);
  expect(HS().al === 1, "the target hurt but up: the alarm, it runs", HS().al);
  run(1);
  const fl = D().flee;
  expect(fl && Math.hypot(fl[0] - p.pos.x, fl[1] - p.pos.z) > 40, "it runs for a street spot well away", fl);
  p.pos.x = fl[0]; p.pos.z = fl[1]; run(0.3);
  expect(phase() === "results" && !A.actCur().res.won, "it got there: the contract fails", phase());
  await settle(); await settle();
  const st = await call("/api/mission/status", { token: LEAD.token });
  expect(!st.active && !(st.cooldowns || {})[c.id] && cash(LEAD) === l0, "failed: no pay, no cooldown", { active: st.active });
  endRun(); eng.clear();
  // the same contract again, from a car this time: the car bonus
  calm(); atStart(c.id); toRun();
  await settle(); run(0.1); await settle();
  const q = tg(), v = V.buildFromTraffic(T7.TTYPES.find((x) => x.name === "sedan"), 0); v.origin = "street";
  v.pos.set(q.pos.x + 8, 0, q.pos.z); v.vel.set(0, 0, 0); V.set_car(v); P.session.mode = "drive";
  q.hp = 0; run(0.2);
  expect(HS().dead && HS().mf === 1, "taken down with the leader at the wheel close by: the car bonus", { mf: HS().mf });
  v.pos.set(HS().kx + 80, 0, HS().kz); calm(); heal(); run(0.4);
  expect(phase() === "results" && A.actCur().res.won, "driven clear, no stars: won");
  A.dismountNow(v.pos.x + 4, v.pos.z, 0); V.set_car(V.ownCar); V.disposeVehicle(v);
  await settle(); await skip(CONTRACT.minTime + 5);
  const cur = eng.current(), want = Math.round(c.fee * 1.25);
  expect(cur && cur.phase === "done" && cur.result.total === want && cash(LEAD) === l0 + want, `paid $${c.fee} x 1.25 = $${want}`, cur && cur.result);
  endRun(); eng.clear();
});

await guard("export", async () => {
  const o = EXPORT_ORDERS.find((q) => q.model === "muscle"), B = EX.bayOf(o), l0 = cash(LEAD);
  calm(); atStart(o.id); toRun();
  await settle(); run(0.1); await settle();
  expect(phase() === "run" && eng.current() && eng.current().id === o.id, "the muscle car order (Rep 2) is reserved");
  // the wrong car doesn't count; your own (ownCar) doesn't either
  const w = V.buildFromTraffic(T7.TTYPES.find((x) => x.name === "sedan"), 0); w.origin = "street";
  w.pos.set(B.x, 0, B.z); w.vel.set(0, 0, 0); V.set_car(w); P.session.mode = "drive"; run(0.5);
  expect(!HS().got && !HS().del && V.vehicles.includes(w), "a sedan in the muscle car's bay: not the order", HS());
  A.dismountNow(B.x + 10, B.z, 0); V.set_car(V.ownCar); V.disposeVehicle(w);
  const v = V.buildFromTraffic(T7.TTYPES.find((x) => x.name === "muscle"), 0x111111); v.origin = "street";
  v.pos.set(B.x + 60, 0, B.z + 30); v.vel.set(0, 0, 0); V.set_car(v); P.session.mode = "drive"; run(0.3);
  v.health = 80;
  v.pos.set(B.x, 0, B.z); v.vel.set(0, 0, 0); run(0.5);
  const loot = exportLoot(o, 80);
  expect(HS().won && HS().loot === loot && !V.vehicles.includes(v) && P.session.mode === "foot", `a scratched muscle car (80%) delivered: $${loot} of $${exportPay(o.model, o.share)}`, HS());
  run(0.4); await settle(); await skip(EXPORT.minTime + 5);
  const cur = eng.current();
  expect(cur && cur.phase === "done" && cur.result.total === loot && cash(LEAD) === l0 + loot, "the server pays it", cur && cur.result);
  endRun(); eng.clear();
  // a clean sedan: exactly the server's value share
  const o1 = EXPORT_ORDERS[0], B1 = EX.bayOf(o1), l1 = cash(LEAD);
  calm(); atStart(o1.id); toRun(); await settle(); run(0.1); await settle();
  const s = V.buildFromTraffic(T7.TTYPES.find((x) => x.name === "sedan"), 0x2244aa); s.origin = "street";
  s.pos.set(B1.x + 30, 0, B1.z); s.vel.set(0, 0, 0); V.set_car(s); P.session.mode = "drive"; run(0.3);
  s.pos.set(B1.x, 0, B1.z); s.vel.set(0, 0, 0); run(0.5); run(0.4);
  await settle(); await skip(EXPORT.minTime + 5);
  const c1 = eng.current(), share = Math.round(streetValue("sedan").value * o1.share);
  expect(c1 && c1.phase === "done" && c1.result.total === share && cash(LEAD) === l1 + share, `a clean sedan: 25% of $16,000 = $${share}, the server's share`, c1 && c1.result);
  endRun(); eng.clear();
  // a wrecked order car: failed
  const o2 = EXPORT_ORDERS[1], B2 = EX.bayOf(o2), l2 = cash(LEAD);
  calm(); atStart(o2.id); toRun(); await settle(); run(0.1); await settle();
  const u = V.buildFromTraffic(T7.TTYPES.find((x) => x.name === "suv"), 0); u.origin = "street";
  u.pos.set(B2.x + 50, 0, B2.z); u.vel.set(0, 0, 0); V.set_car(u); P.session.mode = "drive"; run(0.3);
  expect(HS().got === 1, "the SUV for the order");
  u.wreck = true; u.health = 0; run(0.5);
  expect(phase() === "results" && !A.actCur().res.won, "wrecked: the order fails", phase());
  A.dismountNow(B2.x + 50, B2.z + 5, 0); V.set_car(V.ownCar);
  await settle(); await settle();
  const st = await call("/api/mission/status", { token: LEAD.token });
  expect(!st.active && cash(LEAD) === l2, "no pay for a wreck", st.active);
  endRun(); eng.clear();
  expect(apiCalls("/api/prize") === 0, "no prize asked for (pack 1 pays as missions)");
});

console.log(fails ? `\n${fails} check(s) failed` : "\ncheck:pack1 passed");
process.exit(fails ? 1 : 0);
