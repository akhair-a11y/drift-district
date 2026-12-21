// Online plan 38.1 (stage 38 gate): armored trucks, the jewelry shop and the bank branch (src/game/missions/data/
// robberies-2.js, armored-truck.js, jewelry-bank.js), headless with the real worker World in Node (worker-harness) and
// the real game:
//  - the data: two truck jobs (the gang boss's Rep 2 and the broker's Rep 3, crew 2-4, $10,000-$30,000), the jewelry
//    shop ($5,000-$15,000) and the bank branch ($15,000-$40,000) from the fixer (Rep 2 / 3, crew 1-4); every job passes
//    the format check, is run by the activity of its own id and pays inside its range;
//  - the server: each pays inside its range; too fast, too much loot, loot off its step refused; a repeat finish
//    refused; a truck needs a crew of 2 (solo refused, a crew of two paid +25% and split evenly); one crew per job at a
//    time and nothing to take for a while after; Rep gating; the board lists every job under its contact;
//  - the map: each truck loop follows the roads with no U-turn, its meeting spot on open ground off the road; the shop
//    and the bank stand on their lots with the door and the start circle on open ground, the getaway spots on open
//    ground by a road, the insides built hidden and not solid;
//  - the game: guests rob the truck, the shop and the bank (drill) with zero API calls and no pay; signed in, the
//    jewelry shop, the bank (keycard, vault bags, the weight limit) and a truck with a crew of two (boxed in, the
//    charge) go through the 37.5 bridge and pay exactly what the server works out; a truck run alone pays nothing; a
//    truck that makes its drop, and walking out of the bank, fail (no pay, no cooldown); no /api/prize call.
// Exit code 1 on any failure.   npm run check:missions2
import { bootGame } from "./headless.mjs";
import { makeWorld } from "./worker-harness.mjs";
import { checkMission, missionById, missionByMinigame } from "../src/game/missions/catalogue.js";
import { boardSections, levelsOf } from "../src/game/missions/contacts.js";
import { BANK, CARRY_KG, JEWEL, ROBBERIES2_MISSIONS, SHOPS, TRUCK, TRUCKS, shopLoot } from "../src/game/missions/data/robberies-2.js";
import { scaleForCrew } from "../src/game/missions/crew-rules.js";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);
const expect = (c, m, info) => (c ? ok(m) : fail(m + (info !== undefined ? ": " + JSON.stringify(info) : "")));
const guard = async (name, fn) => { try { await fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };

// ---------------------------------------------------------------- the data
expect(ROBBERIES2_MISSIONS.length === 4 && TRUCKS.length === 2 && SHOPS.length === 2, "four jobs: two armored trucks, the jewelry shop, the bank branch");
for (const raw of ROBBERIES2_MISSIONS) {
  const d = missionById(raw.id);
  expect(d && !d.test && checkMission(raw).length === 0 && missionByMinigame(raw.id) === d && d.respawn > 0 && d.lootStep > 0 && d.limits.maxLoot % d.lootStep === 0,
    `${raw.id}: a real job run by the activity "${raw.id}", passes the format check, loot in whole $${d && d.lootStep}s`, checkMission(raw));
}
for (const t of TRUCKS) {
  const d = missionById(t.id);
  expect(["boss", "broker"].includes(d.contact) && d.minRep >= 2 && d.minRep <= 3 && d.crew.min === 2 && d.crew.max === 4 && d.crewOnly && d.payout.min >= 10000 && d.payout.max <= 30000 &&
    d.limits.maxLoot === t.bags * t.bag && d.lootStep === t.bag && d.payout.max === d.payout.min + d.limits.maxLoot,
  `${t.id}: ${d.contact}, Rep ${d.minRep}, crew 2-4, $${d.payout.min}-$${d.payout.max} (plan: $10,000-$30,000), ${t.bags} bags of $${t.bag}`);
}
expect(Math.max(...TRUCKS.map((t) => missionById(t.id).payout.max)) === 30000 && Math.min(...TRUCKS.map((t) => missionById(t.id).payout.min)) === 10000, "the trucks span exactly $10,000-$30,000");
const jd = missionById(JEWEL.id), bd = missionById(BANK.id);
expect(jd.contact === "fixer" && jd.minRep === 2 && jd.crew.min === 1 && jd.crew.max === 4 && jd.payout.min === 5000 && jd.payout.max === 15000 && shopLoot(JEWEL) === 10000 && JEWEL.cases.every((c) => c.value % JEWEL.step === 0),
  "the jewelry shop: the fixer's, Rep 2, crew 1-4, $5,000-$15,000 (ten cases, $10,000 in all, whole $250s)");
expect(bd.contact === "fixer" && bd.minRep === 3 && bd.crew.min === 1 && bd.crew.max === 4 && bd.payout.min === 15000 && bd.payout.max === 40000 && shopLoot(BANK) === 25000 &&
  [...BANK.tellers, ...BANK.vault].every((c) => c.value % BANK.step === 0) && BANK.vault.every((b) => b.kg * 2 <= CARRY_KG && b.kg * 3 > CARRY_KG),
"the bank branch: the fixer's, Rep 3, crew 1-4, $15,000-$40,000 (tellers $3,000, vault four bags of $5,500, two a player)");
expect(ROBBERIES2_MISSIONS.every((m) => !/gta|rockstar|los santos|fleeca|pacific standard|vangelico|gruppe|claude|anthropic|openai|codex/i.test(m.name + m.description)), "original names (no banks, shops or companies from other games, no AI names)");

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
  const ref = "fakq" + String(++fakeN).padStart(8, "0");
  db.prepare("INSERT INTO missions (ref, token_hash, mission_id, leader_id, split, started, expires, state, ended, total, result) VALUES (?, ?, 'meridian-job', ?, NULL, ?, ?, 'done', ?, 0, ?)")
    .run(ref, "h" + ref, u.id, clock.t - 9e7, clock.t - 8e7, clock.t - 8e7, JSON.stringify({ loot: 0, flags: [], cheats: false, contact, rep: xp }));
  db.prepare("INSERT INTO mission_members (ref, user_id, name, status) VALUES (?, ?, ?, 'leader')").run(ref, u.id, u.name);
}
const cash = (u) => db.prepare("SELECT cash + bank AS t FROM wallets WHERE user_id = ?").get(u.id).t;
const pay = (id, loot, crew = 1) => { const d = missionById(id); return scaleForCrew(Math.round(Math.min(d.payout.max, d.payout.min + loot)), 0, crew).payout; };

await guard("server", async () => {
  const X = await account("Rb_X"), Y = await account("Rb_Y"), Z = await account("Rb_Z");
  let st = await call("/api/mission/status", { token: X.token });
  const row = (id) => st.missions.find((q) => q.id === id) || {};
  expect(ROBBERIES2_MISSIONS.every((q) => row(q.id).status === "locked") && row("truck-harbour").need === 3 && row("bank-branch").need === 3 && row("jewel-marina").need === 2,
    "a new player: every one of these needs Rep 2-3", ROBBERIES2_MISSIONS.map((q) => [q.id, row(q.id).status, row(q.id).need]));
  for (const u of [X, Y, Z]) { giveRep(u, "boss", 600); giveRep(u, "broker", 1600); giveRep(u, "fixer", 1600); }
  // the truck: a crew of 2 at least
  const solo = await call("/api/mission/start", { token: X.token, id: "truck-midtown" });
  expect(!solo.ok && /at least 2/.test(solo.error), "a truck alone is refused (crew of 2-4)", solo);
  const t1 = await call("/api/mission/start", { token: X.token, id: "truck-midtown", crew: ["Rb_Y"] });
  const z1 = await call("/api/mission/start", { token: Z.token, id: "truck-midtown", crew: ["Rb_X"] });
  const ac = await call("/api/mission/accept", { token: Y.token, ref: t1.ref, accept: true });
  expect(t1.ok && ac.ok && !z1.ok, "X and Y take the Midtown truck; nobody else can while they're on it", { t1: t1.ok, z1 });
  S_(60);
  let r = await call("/api/mission/finish", { token: X.token, mtoken: t1.mtoken, result: { loot: 6000 } });
  expect(!r.ok && r.retryIn > 0, "too fast (60 s of a 120 s minimum) is refused", r);
  S_(70);
  r = await call("/api/mission/finish", { token: X.token, mtoken: t1.mtoken, result: { loot: 18000 } });
  expect(!r.ok && /more loot/.test(r.error), "more bags than the truck holds is refused", r);
  r = await call("/api/mission/finish", { token: X.token, mtoken: t1.mtoken, result: { loot: 5000 } });
  expect(!r.ok && /add up/.test(r.error), "half a bag is refused (whole $2,000 bags)", r);
  const x0 = cash(X), y0 = cash(Y);
  r = await call("/api/mission/finish", { token: X.token, mtoken: t1.mtoken, result: { loot: 12000, flags: ["night"] } });
  const want = pay("truck-midtown", 12000, 2);
  expect(r.ok && r.total === want && want === Math.round(22000 * 1.25) && cash(X) - x0 + cash(Y) - y0 === want && Math.abs(cash(X) - x0 - (cash(Y) - y0)) <= 1,
    `six bags, a crew of two: ($10,000 + $12,000) x 1.25 = $${want}, half each`, r);
  const again = await call("/api/mission/finish", { token: X.token, mtoken: t1.mtoken, result: { loot: 12000 } });
  expect(!again.ok, "a second finish with the same token is refused", again);
  const z2 = await call("/api/mission/start", { token: Z.token, id: "truck-midtown", crew: ["Rb_Y"] });
  expect(!z2.ok, "the Midtown truck has nothing on it for a while after", z2);
  // the harbour truck: the top of its range
  const t2 = await call("/api/mission/start", { token: Z.token, id: "truck-harbour", crew: ["Rb_Y"] });
  await call("/api/mission/accept", { token: Y.token, ref: t2.ref, accept: true });
  S_(TRUCK.minTime + 5);
  r = await call("/api/mission/finish", { token: Z.token, mtoken: t2.mtoken, result: { loot: 20000 } });
  expect(t2.ok && r.ok && r.total === Math.round(30000 * 1.25), "the harbour truck, all ten bags, a crew of two: $30,000 x 1.25", r);
  // the jewelry shop and the bank
  const j1 = await call("/api/mission/start", { token: X.token, id: "jewel-marina" });
  S_(JEWEL.minTime + 2);
  r = await call("/api/mission/finish", { token: X.token, mtoken: j1.mtoken, result: { loot: 10250 } });
  expect(!r.ok && /more loot/.test(r.error), "the shop: more than the cases hold is refused", r);
  r = await call("/api/mission/finish", { token: X.token, mtoken: j1.mtoken, result: { loot: 10000 } });
  expect(j1.ok && r.ok && r.total === 15000, "the shop cleaned out: $5,000 + $10,000 = $15,000", r);
  const b1 = await call("/api/mission/start", { token: Z.token, id: "bank-branch" });
  S_(BANK.minTime + 2);
  r = await call("/api/mission/finish", { token: Z.token, mtoken: b1.mtoken, result: { loot: 14250 } });
  expect(!r.ok && /add up/.test(r.error), "the bank: loot off its $500 steps is refused", r);
  r = await call("/api/mission/finish", { token: Z.token, mtoken: b1.mtoken, result: { loot: 25000 } });
  expect(b1.ok && r.ok && r.total === 40000, "the bank cleaned out: $15,000 + $25,000 = $40,000", r);
  const b2 = await call("/api/mission/start", { token: Y.token, id: "bank-branch" });
  expect(!b2.ok && /Back in/.test(b2.error), "a robbed bank has nothing in it for 45 minutes (for everyone)", b2);
  // the board
  st = await call("/api/mission/status", { token: Z.token });
  const levels = levelsOf(Object.fromEntries(Object.entries(st.rep).map(([k, v]) => [k, v.xp])));
  const rows = st.missions.map((q) => ({ ...missionById(q.id), status: q.status }));
  const sec = Object.fromEntries(boardSections(rows, levels).map((s) => [s.contact.id, s.jobs.map((j) => j.id)]));
  expect(sec.boss.includes("truck-midtown") && sec.broker.includes("truck-harbour") && sec.fixer.includes("jewel-marina") && sec.fixer.includes("bank-branch"),
    "the job board lists the Midtown truck under the gang boss, the Harbour truck under the broker, the shop and the bank under the fixer", sec);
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
// (the truck's loop comes from the run's seed: pick it)
const toRun = (seed = null) => {
  const R = Math.random;
  if (seed != null) Math.random = () => (seed + 0.5) / 1e6;
  try { A.actKey("race"); } finally { Math.random = R; }
  run(0.6); for (let i = 0; i < 600 && phase() === "count"; i++) run(1 / 60);
};
const endRun = () => { for (let i = 0; i < 15 * 60 && A.actCur(); i++) run(1 / 60); calm(); run(0.2); };
const heal = () => { CB.pl.hp = 100; CB.pl.armor = 100; };
const pistol = () => { if (CB.pl.inv.pistol) CB.pl.inv.pistol.owned = true; CB.pl.wi = CB.WI.pistol; };
const killGuards = () => { for (const p of (D().sq && D().sq.peds) || []) p.hp = 0; run(0.2); };
run(1); await settle(); run(0.2); await settle(); run(0.2); await settle(); run(0.2);   // (minigames.js loads these on their own, a moment after start-up)

if (!NEWMAP) { console.log("the trucks, the shop and the bank are on the redeveloped map only: nothing more to check here"); process.exit(fails ? 1 : 0); }
const TR = await import("../src/game/missions/armored-truck.js");
const JB = await import("../src/game/missions/jewelry-bank.js");
const JT = JB.__test;

// ---------------------------------------------------------------- the map
await guard("map", async () => {
  for (const def of TRUCKS) {
    def.loops.forEach((_, li) => {
      const lp = TR.loopPath(def, li);
      let worst = 0, off = 0;
      if (lp) for (let i = 1; i < lp.path.length - 1; i++) {
        const P0 = lp.path[i - 1], P1 = lp.path[i], P2 = lp.path[i + 1];
        let d = Math.abs(Math.atan2(P2[0] - P1[0], P2[1] - P1[1]) - Math.atan2(P1[0] - P0[0], P1[1] - P0[1]));
        if (d > Math.PI) d = Math.PI * 2 - d;
        worst = Math.max(worst, d);
        const q = RN.nearestRoad(P1[0], P1[1], 30);
        if (!q || q.d > RN.NET.edges[q.e].w / 2 + 1) off++;
      }
      expect(lp && lp.len > 300 && lp.len < 1200 && worst < 2.5 && off === 0, `${def.id} loop ${li}: ${lp ? Math.round(lp.len) : 0} m on the roads, in its lane, no U-turn (sharpest ${worst.toFixed(2)} rad)`, { off });
    });
    const mp = TR.meetSpot(def), q = RN.nearestRoad(mp.x, mp.z, 40);
    expect(openDry(mp.x, mp.z, TR.TK.startR) && (!q || q.d > 6) && A.actDef(def.id) && AP.place(def.id), `${def.id}: the contact meets you on open ground off the road`, mp);
  }
  const hs = JB.shopPlaces();
  expect(hs.length === 2 && hs[0].lot !== hs[1].lot, "the shop and the bank on two of the built map's lots", hs.map((H) => [H.def.id, Math.round(H.lot.x), Math.round(H.lot.z)]));
  const solidAt = (x, z, pad) => CL.nearColliders(x, z, pad + 1).some((c) => !c.off && c.h > 0.5 && !(c.y0 > 1.7) && x > c.x0 - pad && x < c.x1 + pad && z > c.z0 - pad && z < c.z1 + pad);
  const building = (H) => CL.nearColliders(H.lot.x, H.lot.z, 4).some((c) => !c.off && c.h > 3 && Math.abs(H.lot.x - (c.x0 + c.x1) / 2) < H.lot.w && Math.abs(H.lot.z - (c.z0 + c.z1) / 2) < H.lot.w);
  for (const H of hs) {
    const q = RN.nearestRoad(H.escape.x, H.escape.z, 30), far = Math.hypot(H.escape.x - H.start.x, H.escape.z - H.start.z);
    expect(building(H) && !solidAt(H.door.x, H.door.z, 0.3) && openDry(H.start.x, H.start.z, 0.6) && openDry(H.escape.x, H.escape.z, 2.5) && q && q.d < 14 && far > 120,
      `${H.def.id}: its building stands there; the door and start circle on open ground; the getaway spot ${Math.round(far)} m off on open ground by a road`, { door: H.door, start: H.start, esc: H.escape });
    const room = JT.buildInside(H);
    expect(room && room.meshes.length > 0 && H.cols.length === JT.solids(H.def).length && H.cols.every((c) => c.off) && !room.group.visible && H.origin.y >= 440,
      `${H.def.id}: the inside is built (${room.meshes.length} meshes, ${H.cols.length} solids) high above its lot, hidden and not solid while nobody's there`);
  }
});

// ---------------------------------------------------------------- guests: for fun, no API call, no pay
const truckStopShot = (n = 14) => { const v = D().v; for (let i = 0; i < n && !HS().stop; i++) { DX.damageVehicle(v, 34 * 0.04, v.pos.x + 1, v.pos.z, true); run(0.1); } };
await guard("guest", async () => {
  ACC.playAsGuest(); ECO.startEconomy(); await settle();
  calls.length = 0;
  const w0 = WR.wallet || 0;
  // the truck
  calm(); atStart("truck-midtown"); toRun(0);
  if (phase() !== "run") { fail(`guest: the truck job didn't start (${phase()})`); return; }
  const v = D().v, p0 = v.pos.clone();
  let far = 0;
  for (let i = 0; i < 40 && far < 25; i++) { run(0.5); far = Math.max(far, v.pos.distanceTo(p0)); }
  expect(V.vehicles.includes(v) && v.kind === "armored" && v.noEnter && far >= 25 && !HS().stop, "guest: the cash truck drives its loop (on its own, nobody can get in)", { moved: far });
  expect(P.nearestVehicle && (() => { putAt(v.pos.x + v.halfW + 1, v.pos.z); return P.nearestVehicle(4) !== v; })(), "you can't get in the truck (it's not offered)");
  putAt(v.pos.x + 40, v.pos.z); heal();
  truckStopShot();
  expect(HS().stop && /SHOT/.test(HS().why) && D().sq && D().sq.peds.length === TRUCKS[0].guards && LW.law.stars >= TRUCK.stars, `guest: shot up (bullets count x${TRUCK.shotMul}), it stops; ${TRUCKS[0].guards} guards get out; it radios in (2 stars)`, { stop: HS().stop, eng: HS().eng, why: HS().why, g: D().sq && D().sq.peds.length, stars: LW.law.stars });
  killGuards(); heal(); run(3); heal();
  const sx = v.pos.x, sz = v.pos.z;
  run(2);
  expect(Math.hypot(v.pos.x - sx, v.pos.z - sz) < 0.5 && v.health >= TRUCK.floor && !v.wreck, "stopped, it stays put and never burns");
  // a blast at the back: the doors
  const b = TR.backOf(v);
  DX.explodeAt(b.x - Math.sin(v.heading) * 1.5, b.z - Math.cos(v.heading) * 1.5, 1, null, true); run(0.1); heal();
  expect(HS().doors === 1 && !v.wreck && V.vehicles.includes(v), "a grenade at the stopped truck's back: the doors blow (the truck stays)", { doors: HS().doors, wreck: v.wreck });
  const B2 = TR.backOf(v);
  for (let i = 0; i < 4; i++) hold(B2.x, B2.z, TRUCK.grabSec + 0.15);
  expect(HS().cy[A.actCur().ctx.me] === TR.__test.PER && HS().left === TRUCKS[0].bags - TR.__test.PER, `E at the back: a bag each time, ${TR.__test.PER} at most (${CARRY_KG} kg)`, HS().cy);
  putAt(sx + 170, sz); calm(); run(0.4); calm(); run(0.4);
  expect(phase() === "results" && A.actCur().res.won && HS().loot === TR.__test.PER * TRUCKS[0].bag && (WR.wallet || 0) === w0, `guest: ${TRUCK.clearR} m clear with no stars: won (${TR.__test.PER} bags), nothing paid`, { phase: phase(), S: HS() && { st: HS().st, loot: HS().loot } });
  endRun();
  expect(!V.vehicles.includes(v), "the truck is gone once the run is over");
  // the bank by the drill
  const H = JB.shopOf(BANK.id);
  calm(); atStart(BANK.id); toRun();
  expect(phase() === "run", "guest: the bank job starts", phase());
  hold(H.door.x, H.door.z, 0);
  expect(D().in === 1 && Math.abs(P.player.pos.y - H.origin.y) < 0.1, "guest: E at the door: inside the bank", { y: P.player.pos.y });
  const dr = JT.W(H, JB.JB.bank.drill[0], JB.JB.bank.drill[1]);
  hold(dr.x, dr.z, 1);
  expect(HS().al === 1 && D().task && D().task.kind === "vault", "the drill is loud from its first second: the alarm", { al: HS().al });
  for (let i = 0; i < BANK.drillSec * 60 && !HS().vault; i++) { stand(dr.x, dr.z, 1 / 60); heal(); }
  run(0.2);
  expect(HS().vault === 1, `${BANK.drillSec} s on the drill: the vault is open`, HS().vault);
  killGuards();
  const bag = JT.itemsOf(H).find((i) => i.kind === "bag");
  hold(bag.use.x, bag.use.z, BANK.grabSec + 0.15);
  const di = JT.doorIn(H); hold(di.x, di.z, 0);
  expect(!D().in && LW.law.stars >= 2, "out with a bag: the alarm's stars", LW.law.stars);
  putAt(H.escape.x, H.escape.z); run(0.5);
  expect(HS().dl === bag.value && LW.law.stars === 0, "guest: the getaway spot banks the bag and loses the cops", { dl: HS().dl, stars: LW.law.stars });
  A.actKey("race"); run(0.5);
  expect(phase() === "results" && A.actCur().res.won && (WR.wallet || 0) === w0, "guest: the leader calls it: won, nothing paid");
  endRun();
  expect(calls.length === 0, "guests: zero API calls through all of it", calls);
});

// ---------------------------------------------------------------- signed in
let LEAD = null, MATE = null;
await guard("sign in", async () => {
  const su = await ACC.signUp("Lead_R", "long enough 6");
  if (!su.ok) throw new Error("sign up failed: " + JSON.stringify(su));
  await settle();
  LEAD = { name: "Lead_R", token: ACC.sessionToken(), id: db.prepare("SELECT id FROM users WHERE name = 'Lead_R'").get().id };
  world.wallet.balance(LEAD.id);
  MATE = await account("Mate_R");
  for (const u of [LEAD, MATE]) { giveRep(u, "boss", 600); giveRep(u, "broker", 1600); giveRep(u, "fixer", 1600); }
  EN.missions.reset(); EN.minigameJobs.reset();
  await eng.refresh();
  S_(60 * 60);   // (the server checks robbed the shop, the bank and the trucks an hour ago: everything's back)
  await eng.refresh();
  const list = eng.missionList();
  expect(ECO.econ.on && ROBBERIES2_MISSIONS.every((q) => list.some((j) => j.id === q.id && j.status === "ready")), "signed in as Lead_R (Rep 2-3): all four jobs are on the board, ready", list.filter((j) => /^(truck|jewel|bank)/.test(j.id)).map((j) => [j.id, j.status]));
});

await guard("jewelry shop", async () => {
  const H = JB.shopOf(JEWEL.id), l0 = cash(LEAD);
  calm(); atStart(JEWEL.id); toRun();
  await settle(); run(0.1); await settle();
  expect(phase() === "run" && eng.current() && eng.current().id === JEWEL.id, "the run at the shop's door reserves the job");
  hold(H.door.x, H.door.z, 0);
  const items = JT.itemsOf(H);
  hold(items[0].use.x, items[0].use.z, 0.5);
  expect(!HS().tk[0], "let go too soon: the case holds", HS().tk[0]);
  let got = 0;
  for (const i of [0, 1, 4, 5]) { hold(items[i].use.x, items[i].use.z, JEWEL.smashSec + 0.15); got += items[i].value; }
  const me = A.actCur().ctx.me;
  expect(HS().tk.filter(Boolean).length === 4 && HS().cy[me].v === got && HS().al === 1 && HS().pt > 0, `four cases smashed: $${got} on you; the first set the alarm off (police in ${JEWEL.police} s)`, { cy: HS().cy, pt: HS().pt });
  const di = JT.doorIn(H); hold(di.x, di.z, 0);
  expect(LW.law.stars === 2 && HS().st === "escape", "out before the police: 2 stars; to the getaway spot", { stars: LW.law.stars, st: HS().st });
  A.actKey("race"); run(0.3);
  expect(!HS().won, "nothing banked yet: the leader can't call it", HS().st);
  putAt(H.escape.x, H.escape.z); run(0.5);
  expect(HS().dl === got && LW.law.stars === 0 && !HS().cy[me].v, `the getaway spot banks $${got} and the driver loses the cops`, { dl: HS().dl, stars: LW.law.stars });
  // back in for more, until the police get there: the shutters
  putAt(H.door.x, H.door.z); hold(H.door.x, H.door.z, 0);
  hold(items[2].use.x, items[2].use.z, JEWEL.smashSec + 0.15); got += items[2].value;
  for (let i = 0; i < (JEWEL.police + 1) * 60 && !HS().here; i++) run(1 / 60);
  hold(items[3].use.x, items[3].use.z, JEWEL.smashSec + 0.15);
  expect(HS().here && !HS().tk[3], "the police are there: the shutters are down, nothing more to take", { here: HS().here, tk3: HS().tk[3] });
  hold(di.x, di.z, 0);
  expect(LW.law.stars === 3, "out after the police got there: 3 stars", LW.law.stars);
  heal(); putAt(H.escape.x, H.escape.z); run(0.5); heal();
  expect(phase() === "results" && A.actCur().res.won && HS().loot === got, `everything banked and the police there: the job is done ($${got})`, { phase: phase(), S: HS() && { st: HS().st, loot: HS().loot, dl: HS().dl } });
  await settle(); await skip(JEWEL.minTime + 5);
  const cur = eng.current();
  expect(cur && cur.phase === "done" && cur.result.total === 5000 + got && cash(LEAD) === l0 + 5000 + got, `the server pays $5,000 + $${got}, once`, { cur: cur && cur.result, paid: cash(LEAD) - l0 });
  const again = await call("/api/mission/finish", { token: LEAD.token, mtoken: cur.mtoken, result: { loot: got } });
  expect(!again.ok, "a second finish with the run's token is refused", again);
  endRun(); eng.clear();
});

await guard("bank", async () => {
  const H = JB.shopOf(BANK.id), l0 = cash(LEAD), B = JB.JB.bank;
  calm(); atStart(BANK.id); toRun();
  await settle(); run(0.1); await settle();
  expect(phase() === "run" && eng.current() && eng.current().id === BANK.id && D().sq && D().sq.peds.length === BANK.guards, `the run at the bank's door reserves the job; ${BANK.guards} guards inside`, { n: D().sq && D().sq.peds.length });
  hold(H.door.x, H.door.z, 0);
  const rd = JT.W(H, B.reader[0], B.reader[1]), dk = JT.W(H, B.drawer[0], B.drawer[1]);
  hold(rd.x, rd.z, BANK.cardSec + 0.2);
  expect(!HS().vault, "no keycard: the reader does nothing", HS().vault);
  hold(dk.x, dk.z, BANK.keySec + 0.2);
  hold(rd.x, rd.z, BANK.cardSec + 0.2);
  const fired0 = D().sq.peds.reduce((s, p) => s + (p.mgFired || 0), 0);
  expect(HS().card && HS().vault && !HS().al && fired0 === 0, "the manager's keycard, then the reader: the vault opens quietly (no alarm, the guards stand by)", { card: HS().card, vault: HS().vault, al: HS().al });
  const items = JT.itemsOf(H), bags = items.filter((i) => i.kind === "bag"), tellers = items.filter((i) => i.kind === "teller");
  hold(bags[0].use.x, bags[0].use.z, BANK.grabSec + 0.15); heal();
  hold(bags[1].use.x, bags[1].use.z, BANK.grabSec + 0.15); heal();
  hold(bags[2].use.x, bags[2].use.z, BANK.grabSec + 0.15); heal();
  const me = A.actCur().ctx.me;
  expect(HS().cy[me].kg === 2 * bags[0].kg && HS().cy[me].v === 2 * bags[0].value && HS().al === 1, `two vault bags (${2 * bags[0].kg} kg): a third is too heavy; the vault sensor set the alarm off`, HS().cy[me]);
  for (let i = 0; i < 90; i++) { run(1 / 60); heal(); }
  const fired = D().sq.peds.reduce((s, p) => s + (p.mgFired || 0), 0);
  expect(fired > 0, "with the alarm on, the guards shoot", fired);
  killGuards();
  for (const tl of tellers) { hold(tl.use.x, tl.use.z, BANK.tellerSec + 0.15); heal(); }
  const got = 2 * bags[0].value + tellers.reduce((s, i) => s + i.value, 0);
  expect(HS().cy[me].v === got, `the three drawers too (no weight): $${got} on you`, HS().cy[me]);
  const di = JT.doorIn(H); hold(di.x, di.z, 0);
  putAt(H.escape.x, H.escape.z); run(0.5);
  A.actKey("race"); run(0.5);
  expect(phase() === "results" && A.actCur().res.won && HS().loot === got, `banked; the leader calls it: won ($${got})`, { phase: phase(), loot: HS() && HS().loot });
  await settle(); await skip(BANK.minTime + 5);
  const cur = eng.current();
  expect(cur && cur.phase === "done" && cur.result.total === 15000 + got && cash(LEAD) === l0 + 15000 + got, `the server pays $15,000 + $${got}`, cur && cur.result);
  endRun(); eng.clear();
});

await guard("truck crew of two", async () => {
  const def = TRUCKS[1], l0 = cash(LEAD), m0 = cash(MATE);
  // taken on the board with Mate_R as the crew (accepted), then played at the meeting spot: the board job carries on
  const s = await eng.start(def.id, { crew: ["Mate_R"] });
  const inv = ((await call("/api/mission/status", { token: MATE.token })).invites || []).find((q) => q.id === def.id);
  const ac = inv && (await call("/api/mission/accept", { token: MATE.token, ref: inv.ref, accept: true }));
  expect(s && s.ok && ac && ac.ok, "the Harbour truck taken on the board with a crew of two (Mate_R accepts)", { s, ac });
  calm(); atStart(def.id); toRun(1);
  await settle(); run(0.1); await settle();
  expect(phase() === "run" && eng.current() && eng.current().id === def.id && EN.minigameJobs.run() && EN.minigameJobs.run().role === "leader", "the run carries the crew job", { role: EN.minigameJobs.run() && EN.minigameJobs.run().role });
  const v = D().v;
  run(3);
  // box it in: my car right in front of it
  const c = V.buildFromTraffic(T7.TTYPES.find((x) => x.name === "suv"), 0x333333); c.origin = "street";
  const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
  c.pos.set(v.pos.x + fx * (v.halfL + 3.2), 0, v.pos.z + fz * (v.halfL + 3.2)); c.heading = v.heading + Math.PI / 2; c.vel.set(0, 0, 0);
  V.set_car(c); P.session.mode = "drive";
  for (let i = 0; i < 8 * 60 && !HS().stop; i++) { c.vel.set(0, 0, 0); run(1 / 60); heal(); }
  expect(HS().stop && /BOXED/.test(HS().why), "a car parked across its nose: boxed in, it stops", { stop: HS().stop, why: HS().why, eng: HS().eng });
  A.dismountNow(c.pos.x + 6, c.pos.z + 6, 0); V.set_car(V.ownCar); V.disposeVehicle(c); run(0.1);
  killGuards(); heal();
  const b = TR.backOf(v);
  hold(b.x, b.z, TRUCK.chargeSec + 0.2);
  expect(HS().charge > 0 && !HS().doors, `the charge planted at the back (E, ${TRUCK.chargeSec} s); it counts down`, { ch: HS().charge });
  putAt(b.x + 30, b.z); for (let i = 0; i < (TRUCK.fuse + 0.5) * 60; i++) { run(1 / 60); heal(); }
  expect(HS().doors === 1 && LW.law.stars >= TRUCK.blownStars && !v.wreck, `${TRUCK.fuse} s later it blows the doors (3 stars), the truck stays`, { doors: HS().doors, stars: LW.law.stars });
  killGuards();
  const B2 = TR.backOf(v);
  for (let i = 0; i < 2; i++) { hold(B2.x, B2.z, TRUCK.grabSec + 0.15); heal(); }
  putAt(B2.x + 170, B2.z); calm(); run(0.4); calm(); run(0.4);
  expect(phase() === "results" && A.actCur().res.won && HS().loot === 2 * def.bag, "two bags, clear, no stars: won", { phase: phase(), loot: HS() && HS().loot });
  await settle(); await skip(TRUCK.minTime + 5);
  const cur = eng.current(), want = Math.round((def.fee + 2 * def.bag) * 1.25);
  expect(cur && cur.phase === "done" && cur.result.total === want && cash(LEAD) - l0 + cash(MATE) - m0 === want && cash(MATE) > m0, `the server pays ($${def.fee} + 2 bags) x 1.25 = $${want}, split with Mate_R`, { r: cur && cur.result, lead: cash(LEAD) - l0, mate: cash(MATE) - m0 });
  endRun(); eng.clear();
});

await guard("truck alone, the drop, walking out", async () => {
  const def = TRUCKS[0], l0 = cash(LEAD), n0 = apiCalls("/api/mission/start");
  calm(); atStart(def.id); toRun(2);
  await settle(); run(0.1); await settle();
  expect(phase() === "run" && apiCalls("/api/mission/start") === n0 + 1 && !(eng.current() && eng.current().phase === "run"), "a truck run alone: the server refuses the job (crew of 2), the run is just for fun");
  HS().ht = TR.TK.dropSec - 0.5; run(1);
  expect(phase() === "results" && !A.actCur().res.won, "six minutes on its rounds and it makes its drop: the job fails", phase());
  endRun(); eng.clear();
  // walking out of the bank: no pay, no cooldown
  S_(BANK.respawn * 60 + 5);
  const H = JB.shopOf(BANK.id);
  calm(); atStart(BANK.id); toRun(); await settle(); run(0.1); await settle();
  hold(H.door.x, H.door.z, 0);
  A.actKey("quit"); run(0.5); await settle(); await settle();
  const st = await call("/api/mission/status", { token: LEAD.token });
  expect(!A.actCur() && P.player.pos.y < H.origin.y - 50 && !st.active && !(st.cooldowns || {})[BANK.id] && cash(LEAD) === l0, "leaving mid-job puts you back on the street: no pay, no cooldown", { active: st.active });
  eng.clear();
  expect(apiCalls("/api/prize") === 0, "no prize asked for (these pay as missions)");
});

console.log(fails ? `\n${fails} check(s) failed` : "\ncheck:missions2 passed");
process.exit(fails ? 1 : 0);
