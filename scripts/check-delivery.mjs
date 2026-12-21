// Online plan 38.2: the courier run, boat smuggling and the helicopter cargo drop (src/game/missions/data/delivery.js,
// courier.js, smuggle.js, cargo-drop.js), headless with the real worker World in Node (worker-harness) and the real game:
//  - the data: two courier jobs ($1,000-$4,000, Rep 1, the fixer's and the smuggler's, solo), two smuggling runs
//    ($10,000-$25,000, the smuggler's, Rep 2 / 3, crew 1-4), two cargo drops ($6,000-$15,000, the smuggler's and the
//    broker's, Rep 2, crew 1-4); every job passes the format check, is run by the activity of its own id and pays
//    inside its range;
//  - the server: each pays its fee + loot once; too fast, too much loot, loot off its step refused; a repeat refused;
//    Rep gating; the board lists every job under its contact;
//  - the map: start circles on open ground, clear of every other activity; the courier's drop by a road; the job boat's
//    spot in the water; the sea pickups in open water, clear of the islands and the sea heists; the coves reachable;
//    the patrol rings at sea; the roofs flat and open; the job helicopter's spot under open sky;
//  - the game: guests run all three with zero API calls and no pay (the rivals chase, the patrol spots and boards, a
//    knock drops a crate); signed in, each job goes through the 37.5 bridge and the server pays exactly the job's fee
//    + what the run measured, once; a lost run pays nothing and sets no cooldown; no /api/prize call.
// Exit code 1 on any failure.   npm run check:delivery
import { bootGame } from "./headless.mjs";
import { makeWorld } from "./worker-harness.mjs";
import { checkMission, missionById, missionByMinigame } from "../src/game/missions/catalogue.js";
import { boardSections, levelsOf } from "../src/game/missions/contacts.js";
import { CARGO, CARGOS, COURIER, COURIERS, DELIVERY_MISSIONS, SMUGGLE, SMUGGLES, courierLoot, courierTimer, courierTop, cratesLeft, packageCondition } from "../src/game/missions/data/delivery.js";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);
const expect = (c, m, info) => (c ? ok(m) : fail(m + (info !== undefined ? ": " + JSON.stringify(info) : "")));
const guard = async (name, fn) => { try { await fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };
const usd = (n) => "$" + n.toLocaleString("en-US");

// ---------------------------------------------------------------- the data
expect(DELIVERY_MISSIONS.length === 6 && COURIERS.length === 2 && SMUGGLES.length === 2 && CARGOS.length === 2, "six jobs: two courier runs, two smuggling runs, two cargo drops");
for (const raw of DELIVERY_MISSIONS) {
  const d = missionById(raw.id);
  expect(d && !d.test && checkMission(raw).length === 0 && missionByMinigame(raw.id) === d && d.lootStep > 0 && d.limits.maxLoot % d.lootStep === 0 && d.payout.max === d.payout.min + d.limits.maxLoot,
    `${raw.id}: a real job run by the activity "${raw.id}", passes the format check, loot in whole $${d && d.lootStep}s`, checkMission(raw));
}
const span = (list) => [Math.min(...list.map((x) => missionById(x.id).payout.min)), Math.max(...list.map((x) => missionById(x.id).payout.max))];
for (const c of COURIERS) {
  const d = missionById(c.id);
  expect(["fixer", "smuggler"].includes(d.contact) && d.minRep === 1 && d.crew.max === 1 && d.limits.maxLoot === courierTop(c) && d.lootStep === 50 && d.tags.includes("Driving"),
    `${c.id}: ${d.contact}, Rep 1, solo, ${usd(d.payout.min)}-${usd(d.payout.max)}, ${c.rivals} rivals`);
}
expect(span(COURIERS).join() === "1000,4000", "courier runs span exactly $1,000-$4,000 (plan)", span(COURIERS));
for (const s of SMUGGLES) {
  const d = missionById(s.id);
  expect(d.contact === "smuggler" && d.minRep >= 2 && d.minRep <= 3 && d.crew.min === 1 && d.crew.max === 4 && d.lootStep === s.crate && d.limits.maxLoot === s.crates * s.crate && d.tags.includes("Boat"),
    `${s.id}: the smuggler's (Iko Brandt), Rep ${d.minRep}, crew 1-4, ${s.crates} crates of ${usd(s.crate)}: ${usd(d.payout.min)}-${usd(d.payout.max)}`);
}
expect(span(SMUGGLES).join() === "10000,25000", "smuggling runs span exactly $10,000-$25,000 (plan)", span(SMUGGLES));
for (const c of CARGOS) {
  const d = missionById(c.id);
  expect(["smuggler", "broker"].includes(d.contact) && d.minRep === 2 && d.crew.max === 4 && d.lootStep === c.crate && d.limits.maxLoot === c.drops.length * c.crate && d.tags.includes("Air"),
    `${c.id}: the ${d.contact}'s, Rep 2, ${c.drops.length} crates of ${usd(c.crate)}: ${usd(d.payout.min)}-${usd(d.payout.max)}`);
}
expect(span(CARGOS).join() === "6000,15000", "cargo drops span exactly $6,000-$15,000 (plan)", span(CARGOS));
const c0 = COURIERS[0];
expect(courierLoot(c0, 0.5, 0) === courierTop(c0) && courierLoot(c0, 0, 0) === Math.floor(courierTop(c0) * 0.5 / 50) * 50 && courierLoot(c0, 0.5, 100) === Math.floor(courierTop(c0) * 0.5 / 50) * 50 &&
  courierLoot(c0, 0, 100) <= 50 * 4 && packageCondition(4) === 1 && courierLoot(c0, 0.2, 30) % 50 === 0 && courierTimer(1000) === 140,
"courier top-up: half for the timer left (full with 40% left), half for the package (5 points free, then 1.2% a point); whole $50s; the timer 1,000 m / 10 m/s + 40 s");
expect(cratesLeft(SMUGGLES[0], 0) === 4 && cratesLeft(SMUGGLES[0], 14) === 4 && cratesLeft(SMUGGLES[0], 31) === 2 && cratesLeft(SMUGGLES[0], 500) === 0, "every 15 points of damage with the cargo aboard washes a crate overboard");
expect(DELIVERY_MISSIONS.every((m) => !/gta|rockstar|los santos|merryweather|claude|anthropic|openai|codex/i.test(m.name + m.description)), "original names");

// ---------------------------------------------------------------- the server
const m = await bootGame();
const Wd = await makeWorld();
const { call, clock, db, world } = Wd;
const S_ = (sec) => { clock.t += sec * 1000; };
async function account(n) {
  const r = await call("/api/signup", { name: n, password: "long enough 9" });
  const u = { name: n, token: r.token, id: db.prepare("SELECT id FROM users WHERE name = ?").get(n).id };
  world.wallet.balance(u.id);
  return u;
}
let fakeN = 0;
function giveRep(u, contact, xp) {   // a finished job for `contact` in the past that earned `xp` (how worker/missions.js sums it)
  const ref = "fdl" + String(++fakeN).padStart(9, "0");
  db.prepare("INSERT INTO missions (ref, token_hash, mission_id, leader_id, split, started, expires, state, ended, total, result) VALUES (?, ?, 'meridian-job', ?, NULL, ?, ?, 'done', ?, 0, ?)")
    .run(ref, "h" + ref, u.id, clock.t - 9e7, clock.t - 8e7, clock.t - 8e7, JSON.stringify({ loot: 0, flags: [], cheats: false, contact, rep: xp }));
  db.prepare("INSERT INTO mission_members (ref, user_id, name, status) VALUES (?, ?, ?, 'leader')").run(ref, u.id, u.name);
}
const cash = (u) => db.prepare("SELECT cash + bank AS t FROM wallets WHERE user_id = ?").get(u.id).t;

await guard("server", async () => {
  const X = await account("Dl_X"), Y = await account("Dl_Y");
  let st = await call("/api/mission/status", { token: X.token });
  const row = (id) => st.missions.find((q) => q.id === id) || {};
  expect(COURIERS.every((c) => row(c.id).status === "ready") && row("smuggle-east").need === 2 && row("smuggle-south").need === 3 && CARGOS.every((c) => row(c.id).need === 2),
    "a new player: the courier runs are ready (Rep 1); smuggling needs Rep 2 / 3, the cargo drops Rep 2", DELIVERY_MISSIONS.map((q) => [q.id, row(q.id).status, row(q.id).need]));
  const lock = await call("/api/mission/start", { token: X.token, id: "smuggle-east" });
  expect(!lock.ok && lock.need === 2, "smuggling without the smuggler's Rep 2 is refused", lock);
  for (const u of [X, Y]) { giveRep(u, "smuggler", 1600); giveRep(u, "broker", 600); }
  for (const raw of DELIVERY_MISSIONS) {
    const d = missionById(raw.id), u = raw.id.startsWith("cargo-harbour") ? Y : X;
    const s = await call("/api/mission/start", { token: u.token, id: d.id });
    let r = await call("/api/mission/finish", { token: u.token, mtoken: s.mtoken, result: { loot: d.lootStep } });
    expect(s.ok && !r.ok && /impossibly fast/.test(r.error), `${d.id}: a finish before ${d.limits.minTime} s is refused`, { s, r });
    S_(d.limits.minTime + 2);
    r = await call("/api/mission/finish", { token: u.token, mtoken: s.mtoken, result: { loot: d.limits.maxLoot + d.lootStep } });
    expect(!r.ok && /more loot/.test(r.error), `${d.id}: more loot than the job holds is refused`, r);
    if (d.lootStep > 1) {
      r = await call("/api/mission/finish", { token: u.token, mtoken: s.mtoken, result: { loot: d.lootStep + 1 } });
      expect(!r.ok && /add up/.test(r.error), `${d.id}: loot off its $${d.lootStep} steps is refused`, r);
    }
    const loot = d.limits.maxLoot - d.lootStep, u0 = cash(u);
    r = await call("/api/mission/finish", { token: u.token, mtoken: s.mtoken, result: { loot } });
    expect(r.ok && r.total === d.payout.min + loot && cash(u) === u0 + r.total && r.total <= d.payout.max, `${d.id}: pays ${usd(d.payout.min)} + ${usd(loot)}`, r);
    const again = await call("/api/mission/finish", { token: u.token, mtoken: s.mtoken, result: { loot } });
    expect(!again.ok && cash(u) === u0 + r.total, `${d.id}: once`, again);
    S_(5);
  }
  st = await call("/api/mission/status", { token: X.token });
  const levels = levelsOf(Object.fromEntries(Object.entries(st.rep).map(([k, v]) => [k, v.xp])));
  const sec = Object.fromEntries(boardSections(st.missions.map((q) => ({ ...missionById(q.id), status: q.status })), levels).map((s) => [s.contact.id, s.jobs.map((j) => j.id)]));
  expect(sec.fixer.includes("courier-uptown") && ["courier-docks", "smuggle-east", "smuggle-south", "cargo-towers"].every((id) => sec.smuggler.includes(id)) && sec.broker.includes("cargo-harbour"),
    "the job board lists the Uptown courier under the fixer, the dockside courier, both smuggling runs and the tower cargo drop under the smuggler, the harbour cargo drop under the broker", sec);
});

// ---------------------------------------------------------------- the game
const { ui } = await import("../src/game/ctx.js");
const ACC = await import("../src/game/account.js");
const ECO = await import("../src/game/economy.js");
const A = await import("../src/game/activity.js");
const AP = await import("../src/game/activity-places.js");
const EN = await import("../src/game/missions/engine.js");
const V = await import("../src/game/04-vehicles.js");
const { openDry } = await import("../src/game/mg-bounty.js");
const { waterAt } = await import("../src/game/water.js");
const { landHeightAt } = await import("../src/game/02-city-build.js");
const eng = EN.missions, bridge = EN.minigameJobs;
const P = m["05"], LW = m["11"], LL = m["14"], S = m["35"];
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
const settle = async (n = 40) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
let t = 0;
const run = (sec, each) => { for (let i = 0; i < Math.round(sec * 60); i++) { if (each) each(); t += 1 / 60; clock.t += 1000 / 60; S.step(1 / 60, t); } };
const calm = () => { LW.law.stars = 0; LW.law.heat = 0; LW.law.reports.length = 0; LL.clearPolice(); };
const phase = () => (A.actCur() ? A.actCur().phase : "none");
const D = () => A.actCur().ctx.data;
const putAt = (x, z) => { A.dismountNow(x, z, 0); run(0.05); };
const skip = async (sec) => { for (let i = 0; i < sec; i++) { clock.t += 1000; eng.tick(1); await eng.waitSend(); } await settle(); };
const toRun = () => { A.actKey("race"); run(0.6); for (let i = 0; i < 600 && phase() === "count"; i++) run(1 / 60); };
const endRun = () => { for (let i = 0; i < 15 * 60 && A.actCur(); i++) run(1 / 60); if (A.actCur()) { A.actKey("quit"); run(0.2); } calm(); run(0.2); };
const apiCalls = (p) => calls.filter((c) => c === p).length;
const atStart = (id) => { const p = AP.place(id); calm(); putAt(p.x, p.z); };
run(1); await settle(); run(0.2); await settle(); run(0.2); await settle(); run(0.2); await settle(); run(0.2);   // (minigames.js loads these on their own, after the side jobs)

if (!NEWMAP) { console.log("the delivery jobs are on the redeveloped map only: nothing more to check here"); process.exit(fails ? 1 : 0); }
const CRm = await import("../src/game/missions/courier.js");
const SMm = await import("../src/game/missions/smuggle.js");
const CDm = await import("../src/game/missions/cargo-drop.js");

// a vehicle held at a spot (stopped) while the game runs
const hold = (v, x, y, z, sec) => run(sec, () => { v.pos.set(x, y ?? v.pos.y, z); v.vel.set(0, 0, 0); v.vy = 0; v.group.position.copy(v.pos); });
const park = (x, z) => { const v = V.car; v.pos.set(x, v.pos.y, z); v.vel.set(0, 0, 0); v.group.position.copy(v.pos); };
// the heliport of a job, the islands and the sea heists (docs/handoff/sea.md): pickups stay well clear of all of them
const SEA_SPOTS = [["Gull Rock", -400, 590, 60], ["the wreck", -180, 690, 30], ["Coral Key", 40, 780, 110], ["the Anchorage", 550, 500, 120], ["the Saltpan Rig", 830, -60, 80], ["Kingfisher Island", 780, 740, 200]];

await guard("map", async () => {
  const ids = DELIVERY_MISSIONS.map((q) => q.id);
  expect(ids.every((id) => A.actDef(id) && AP.place(id)), "all six jobs are activities with their own places");
  const all = A.ACT_DEFS.map((d) => ({ id: d.id, p: AP.place(d.place || d.id) })).filter((q) => q.p);
  for (const id of ids) {
    const p = AP.place(id), clash = all.find((q) => q.id !== id && Math.hypot(q.p.x - p.x, q.p.z - p.z) < p.r + (q.p.r || 6) + 4);
    expect(openDry(p.x, p.z, 2) && !clash, `${id}: its start circle is on open ground, clear of every other activity (${Math.round(p.x)}, ${Math.round(p.z)})`, clash && clash.id);
  }
  for (const c of COURIERS) {
    const sp = CRm.courierSpots(c), L = CRm.routeLength(c), straight = sp && Math.hypot(sp.to.x - sp.from.x, sp.to.z - sp.from.z);
    expect(sp && sp.from.road.gap >= 3 && sp.to.road.gap <= 14 && straight > 400 && L >= straight * 0.95 && courierTimer(L) > 60,
      `${c.id}: across the map (${Math.round(straight)} m, ${Math.round(L)} m by road), the drop by a road, ${courierTimer(L)} s on the timer`);
  }
  for (const s of SMUGGLES) {
    const st = SMm.smuggleStart(s);
    expect(st && SMm.boatFits("speed", st.boat.x, st.boat.z, st.boat.h) && Math.hypot(st.boat.x - st.x, st.boat.z - st.z) < 30, `${s.id}: the job boat waits in the water beside the quay`, st);
    for (const [x, z] of s.pickups) {
      const w = waterAt(x, z), near = SEA_SPOTS.find(([, sx, sz, r]) => Math.hypot(x - sx, z - sz) < r + 150);
      expect(w && w.kind === "sea" && w.depth > 3 && SMm.boatFits("speed", x, z, 0) && !near, `${s.id}: the pickup at (${x}, ${z}) floats in open sea (${w && w.depth.toFixed(1)} m deep), clear of the islands and the sea heists`, near && near[0]);
    }
    const cw = waterAt(s.cove[0], s.cove[1]), shore = [0, 1, 2, 3, 4, 5, 6, 7].some((k) => { const a = (k * Math.PI) / 4, w = waterAt(s.cove[0] + Math.cos(a) * 35, s.cove[1] + Math.sin(a) * 35); return !w || w.depth < 1; });
    expect(cw && cw.depth > 1.2 && cw.depth < 8 && [0, 1, 2, 3, 4, 5].some((k) => SMm.boatFits("speed", s.cove[0], s.cove[1], k)) && shore, `${s.id}: the cove (${s.cove.join(", ")}) is water a boat can reach, by the shore`, cw && cw.depth);
    const ringGap = (x, z) => Math.min(...s.patrols.map(([px, pz, r]) => Math.abs(Math.hypot(x - px, z - pz) - r)));
    expect([...s.pickups, s.cove].every(([x, z]) => ringGap(x, z) >= SMUGGLE.spotR + 20), `${s.id}: the pickups and the cove are out of the patrols' sight (${SMUGGLE.spotR + 20}+ m from every ring)`, [...s.pickups, s.cove].map(([x, z]) => Math.round(ringGap(x, z))));
    for (const [x, z, r] of s.patrols) expect([0, 1, 2, 3, 4, 5, 6, 7].filter((k) => SMm.openSea(x + Math.cos(k) * r, z + Math.sin(k) * r, 1.2)).length >= 6, `${s.id}: the patrol ring at (${x}, ${z}) is open sea`);
  }
  for (const c of CARGOS) {
    const st = CDm.cargoStart(c), R = CDm.cargoRoofs(c), roofs = [R.pick, ...R.drops];
    expect(st && roofs.every((q) => q && CDm.__test.roofAt(q.x, q.z) === q.y && q.y - landHeightAt(q.x, q.z, 0.5) >= CARGO.roofMin), `${c.id}: the pickup roof and ${c.drops.length} drop roofs are flat, open and at least ${CARGO.roofMin} m up`, roofs);
    const hops = roofs.slice(1).map((q) => Math.round(Math.hypot(q.x - R.pick.x, q.z - R.pick.z)));
    expect(hops.every((d) => d > 60), `${c.id}: each drop roof is a real flight from the pickup (${hops.join(", ")} m)`);
  }
});

// ---------------------------------------------------------------- runs (shared by guest and signed-in)
async function courierRun(c, o = {}) {
  atStart(c.id); toRun(); await settle(); run(0.05); await settle();
  if (phase() !== "run") { fail(`${c.id}: didn't start (${phase()})`); return null; }
  const d = D();
  expect(d.van && V.car === d.van && P.session.mode === "drive", `${c.id}: on foot at the pickup: a courier van, you at the wheel`);
  run(COURIER.rivalAfter + 2);
  const near = () => Math.min(...d.rivals.map((R) => Math.hypot(R.v.pos.x - V.car.pos.x, R.v.pos.z - V.car.pos.z)));
  const d0 = near();
  run(6);
  const d1 = near();
  expect(d.rivals.length === c.rivals && d1 < d0 - 10 && d.rivals.every((R) => R.v.motorInput === R.inp && R.v.kind === "rival"), `${c.id}: ${c.rivals} rivals turn up and close in (nearest ${Math.round(d0)} m -> ${Math.round(d1)} m)`, { n: d.rivals.length });
  if (o.late) { run(d.timer - A.actCur().ctx.t + 0.5); return d; }
  V.car.health -= o.dent || 0;
  park(d.sp.to.road.x, d.sp.to.road.z); run(0.4);
  return d;
}
async function smuggleRun(s, o = {}) {
  atStart(s.id); toRun(); await settle(); run(0.05); await settle();
  if (phase() !== "run") { fail(`${s.id}: didn't start (${phase()})`); return null; }
  const d = D(), v = d.boat, St = d.S;
  expect(v && V.car === v && v.isBoat && P.session.mode === "drive" && d.patrols.length === s.patrols.length, `${s.id}: the job boat, you at the helm; ${d.patrols.length} patrol boats out`);
  const pv = d.patrols[0] && d.patrols[0].v, p0 = pv && pv.pos.clone();
  hold(v, d.pick[0] + 6, null, d.pick[1], 1);
  expect(St.ph === "pick" && d.hold > 0, `${s.id}: stopped beside the crates: loading`);
  hold(v, d.pick[0] + 6, null, d.pick[1], SMUGGLE.pickSec);
  expect(St.ph === "run" && St.c === s.crates, `${s.id}: ${s.crates} crates aboard`, St);
  expect(pv && pv.pos.distanceTo(p0) > 5, `${s.id}: the patrol boats drive their rounds`, pv && pv.pos.distanceTo(p0));
  if (o.board) {
    const q = d.patrols[0].v;
    hold(v, q.pos.x + 7, null, q.pos.z, 0.5);
    expect(LW.law.stars >= SMUGGLE.stars && St.spot, `${s.id}: a patrol boat sees the cargo: ${SMUGGLE.stars} stars`, { stars: LW.law.stars });
    const at = [q.pos.x, q.pos.z];
    run(SMUGGLE.boardSec + 0.5, () => { q.pos.set(at[0], q.pos.y, at[1]); q.vel.set(0, 0, 0); v.pos.set(at[0] + 6, v.pos.y, at[1]); v.vel.set(0, 0, 0); });
    return d;
  }
  if (o.spot) {
    const q = d.patrols[0].v;
    hold(v, q.pos.x + 40, null, q.pos.z, 0.3);
    expect(LW.law.stars >= SMUGGLE.stars && St.spot, `${s.id}: spotted by a patrol: ${SMUGGLE.stars} stars`, { stars: LW.law.stars });
  }
  v.health -= o.dent || 0; run(0.1);
  if (o.dent) expect(St.c === cratesLeft(s, o.dent), `${s.id}: ${o.dent} damage washed ${s.crates - St.c} crates overboard`, St.c);
  hold(v, s.cove[0], null, s.cove[1], 0.5);   // (far from any patrol: they give up)
  if (o.spot) {
    expect(St.ph === "run" && d.hold === 0, `${s.id}: at the cove with stars: not yet`);
    calm(); for (const Pt of d.patrols) Pt.chase = 0;
  }
  hold(v, s.cove[0], null, s.cove[1], SMUGGLE.dropSec + 0.4);
  return d;
}
async function cargoRun(c, o = {}) {
  atStart(c.id); toRun(); await settle(); run(0.05); await settle();
  if (phase() !== "run") { fail(`${c.id}: didn't start (${phase()})`); return null; }
  const d = D(), v = d.heli, R = d.R;
  expect(v && V.car === v && v.isHeli && P.session.mode === "drive" && v.pos.y > landHeightAt(v.pos.x, v.pos.z, 0.5) + 8, `${c.id}: the job helicopter, hovering, you at the controls`);
  for (let k = 0; k < c.drops.length; k++) {
    hold(v, R.pick.x + 1, R.pick.y + 6, R.pick.z, CARGO.hookSec + 0.3);
    if (k === 0) expect(d.S.carry === 1 && d.hook && d.hook.visible, `${c.id}: low and slow over the pickup roof: crate hooked`, d.S);
    if (o.knock && k === 0) { v.health -= CARGO.knock + 5; run(0.1); expect(d.S.carry === 0 && d.S.lostN === 1 && d.S.k === 1, `${c.id}: a hard knock: the crate came off the hook`, d.S); continue; }
    const T = R.drops[k];
    hold(v, T.x + 40, T.y + 6, T.z, 0.4);
    const done0 = d.S.done;
    expect(d.S.carry === 1, `${c.id}: crate ${k + 1}: too far from its roof to set it down`);
    hold(v, T.x - 1, T.y + 4, T.z, CARGO.hookSec + 0.3);
    expect(d.S.done === done0 + 1 && d.S.k === k + 1, `${c.id}: crate ${k + 1} set down on its roof: delivered`, d.S);
    if (o.crash && k === 0) { v.wreck = true; v.health = 0; run(0.3); return d; }
  }
  run(0.3);
  return d;
}
const won = () => phase() === "results" && A.actCur().res.won;
const lost = () => phase() === "results" && !A.actCur().res.won;

await guard("guest", async () => {
  ACC.playAsGuest(); ECO.startEconomy(); await settle();
  calls.length = 0;
  for (const c of COURIERS) {
    const d = await courierRun(c, { dent: 20 });
    expect(d && won() && d.loot > 0 && d.loot < courierTop(c) && d.loot % 50 === 0, `guest ${c.id}: delivered (a dented package): top-up $${d && d.loot}`, d && { loot: d.loot, dmg: d.dmg });
    endRun();
  }
  expect(!V.vehicles.some((v) => v.courierRival || v.sideJob === "courier"), "the rivals and the van are gone after the run");
  const s = SMUGGLES[0];
  let d = await smuggleRun(s, { spot: true, dent: 16 });
  expect(d && won() && d.S.loot === (s.crates - 1) * s.crate, `guest ${s.id}: spotted, lost the stars, landed ${s.crates - 1} crates`, d && d.S);
  endRun();
  expect(!V.vehicles.some((v) => v.smugglePatrol || v.sideJob === "smuggle"), "the patrol boats and the job boat are gone after the run");
  d = await smuggleRun(s, { board: true });
  expect(d && lost() && d.S.why === "BOARDED · CARGO SEIZED", `guest ${s.id}: a patrol boat alongside while you sit still: boarded (lost)`, d && d.S);
  endRun();
  const c = CARGOS[0];
  d = await cargoRun(c, { knock: true });
  expect(d && won() && d.S.done === c.drops.length - 1 && d.S.loot === (c.drops.length - 1) * c.crate, `guest ${c.id}: ${c.drops.length - 1} of ${c.drops.length} crates delivered`, d && d.S);
  endRun();
  expect(!V.vehicles.some((v) => v.sideJob === "cargo"), "the job helicopter is gone after the run");
  d = await cargoRun(CARGOS[1], { crash: true });
  expect(d && lost() && d.S.why === "CRASHED", "guest: a crashed helicopter: lost", d && d.S);
  endRun();
  expect(calls.length === 0, "guests: zero API calls through every run", calls);
});

let LEAD = null;
await guard("sign in", async () => {
  const su = await ACC.signUp("Lead_D", "long enough 8");
  if (!su.ok) throw new Error("sign up failed: " + JSON.stringify(su));
  await settle();
  LEAD = { name: "Lead_D", token: ACC.sessionToken(), id: db.prepare("SELECT id FROM users WHERE name = 'Lead_D'").get().id };
  world.wallet.balance(LEAD.id);
  giveRep(LEAD, "smuggler", 1600); giveRep(LEAD, "broker", 600);
  eng.reset(); bridge.reset();
  await eng.refresh();
  const list = eng.missionList();
  expect(ECO.econ.on && DELIVERY_MISSIONS.every((q) => list.some((j) => j.id === q.id && j.status === "ready")), "signed in (smuggler Rep 3, broker Rep 2): all six jobs are on the board, ready", list.filter((j) => DELIVERY_MISSIONS.some((q) => q.id === j.id)).map((j) => [j.id, j.status]));
});

async function paid(id, runIt, loot) {
  const d0 = missionById(id), l0 = cash(LEAD), n0 = apiCalls("/api/prize");
  const d = await runIt();
  await settle(); run(0.1); await settle();
  const L = loot(d);
  expect(d && won() && L > 0, `${id}: won, the run measured $${L}`, d && (d.S || { loot: d.loot }));
  await skip(d0.limits.minTime + 5);
  const cur = eng.current();
  expect(cur && cur.id === id && cur.phase === "done" && cur.result.total === d0.payout.min + L && cash(LEAD) === l0 + d0.payout.min + L && apiCalls("/api/prize") === n0,
    `${id}: the server pays ${usd(d0.payout.min)} + ${usd(L)}, once (no prize call)`, cur && cur.result);
  endRun(); eng.clear();
}
await guard("signed in: courier", async () => {
  for (const c of COURIERS) await paid(c.id, () => courierRun(c), (d) => d.loot);
  // late: no pay, no cooldown
  const c = COURIERS[0], l0 = cash(LEAD);
  S_(COURIER.cooldown * 60 + 5);
  const d = await courierRun(c, { late: true });
  await settle(); run(0.1); await settle();
  expect(d && lost(), `${c.id}: past the timer: too late (lost)`, phase());
  const st = await call("/api/mission/status", { token: LEAD.token });
  expect(!st.active && !(st.cooldowns || {})[c.id] && cash(LEAD) === l0, "lost: no pay, no cooldown", { active: st.active, cd: st.cooldowns, paid: cash(LEAD) - l0, cur: eng.current() && [eng.current().id, eng.current().phase], role: bridge.run() && bridge.run().role, calls: calls.slice(-8) });
  endRun(); eng.clear();
});
await guard("signed in: smuggling", async () => {
  for (const s of SMUGGLES) await paid(s.id, () => smuggleRun(s, { dent: s.crates > 4 ? 32 : 0 }), (d) => d.S.loot);
});
await guard("signed in: cargo drop", async () => {
  for (const c of CARGOS) await paid(c.id, () => cargoRun(c), (d) => d.S.loot);
});

console.log(fails ? `\n${fails} check(s) failed` : "\nall delivery checks passed");
process.exit(fails ? 1 : 0);
