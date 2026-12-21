// Online plan 38.3 (co-op R71, R75): the gang boss's lab raids and turf wars (src/game/missions/data/gangs.js,
// lab-raid.js, turf.js), headless with the real worker World in Node (worker-harness) and the real game:
//  - the data: two lab raids (Rep 2 / 3, $8,000-$20,000) and three turf wars (Rep 1-2, $4,000-$12,000), all Dez
//    Holloway's (the gang boss), crew 1-4; every job passes the format check, is run by the activity of its own id and
//    pays inside its range; original names (no real drug names, no gangs or places from other games, no AI names);
//  - the server: each pays inside its range; too fast, too much loot, loot off its step refused; a repeat finish
//    refused; a crew of two paid +25% and split; one crew at a time and the restock; Rep gating; the board lists every
//    job under the gang boss;
//  - the map: each lab on its lot with the door and the start circle on open ground, the inside built hidden and not
//    solid, the crates, their use spots and the gunmen's posts clear of the furniture; each corner's ring and start
//    circle on open ground, enough spawn spots the flow grid can walk to the ring from, away from other places;
//    LAST STAND's hold-the-point helpers (mg-holdout.js) behave as before;
//  - the game: guests raid a lab and hold a corner with zero API calls and no pay; signed in, a lab raid (two trips)
//    and a take corner go through the 37.5 bridge and pay exactly what the server works out; a crew of two on a corner
//    taken on the board is paid and split; a lost corner and walking out of a lab fail (no pay, no cooldown); no
//    /api/prize call.
// Exit code 1 on any failure.   npm run check:gangs
import { bootGame } from "./headless.mjs";
import { makeWorld } from "./worker-harness.mjs";
import { checkMission, missionById, missionByMinigame } from "../src/game/missions/catalogue.js";
import { boardSections, levelsOf } from "../src/game/missions/contacts.js";
import { CARRY_KG, CORNERS, GANG_MISSIONS, LAB, LABS, TURF, labLoot, turfLoot, turfUnits } from "../src/game/missions/data/gangs.js";
import { scaleForCrew } from "../src/game/missions/crew-rules.js";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);
const expect = (c, m, info) => (c ? ok(m) : fail(m + (info !== undefined ? ": " + JSON.stringify(info) : "")));
const guard = async (name, fn) => { try { await fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };

// ---------------------------------------------------------------- the data
expect(GANG_MISSIONS.length === 5 && LABS.length === 2 && CORNERS.length === 3, "five jobs: two lab raids, three turf corners");
for (const raw of GANG_MISSIONS) {
  const d = missionById(raw.id);
  expect(d && !d.test && checkMission(raw).length === 0 && missionByMinigame(raw.id) === d && d.contact === "boss" && d.group === "Turf" && d.crew.min === 1 && d.crew.max === 4 &&
    d.respawn > 0 && d.lootStep > 0 && d.limits.maxLoot % d.lootStep === 0 && d.payout.max === d.payout.min + d.limits.maxLoot,
  `${raw.id}: the gang boss's real job, run by the activity "${raw.id}", crew 1-4, $${d && d.payout.min}-$${d && d.payout.max} in whole $${d && d.lootStep}s`, checkMission(raw));
}
const labJobs = LABS.map((l) => missionById(l.id)), turfJobs = CORNERS.map((c) => missionById(c.id));
expect(Math.min(...labJobs.map((d) => d.payout.min)) === 8000 && Math.max(...labJobs.map((d) => d.payout.max)) === 20000 && labJobs.every((d) => d.minRep >= 2 && d.minRep <= 3),
  "the lab raids span exactly $8,000-$20,000, Rep 2-3", labJobs.map((d) => [d.id, d.minRep, d.payout.min, d.payout.max]));
expect(Math.min(...turfJobs.map((d) => d.payout.min)) === 4000 && Math.max(...turfJobs.map((d) => d.payout.max)) === 12000 && turfJobs.every((d) => d.minRep >= 1 && d.minRep <= 2),
  "the turf wars span exactly $4,000-$12,000, Rep 1-2", turfJobs.map((d) => [d.id, d.minRep, d.payout.min, d.payout.max]));
expect(LABS.every((l) => labLoot(l) === l.crates * l.crate && LAB.kg * 4 === CARRY_KG) && CORNERS.every((c) => turfLoot(c) === turfUnits(c) * c.perWave) &&
  CORNERS.some((c) => c.mode === "defend") && CORNERS.some((c) => c.mode === "take"), "crates of 6 kg (four a player); a corner pays per wave held (the take counts as one); defend and take corners");
expect(GANG_MISSIONS.every((m) => !/gta|rockstar|los santos|grove|ballas|vagos|families|meth|cocaine|heroin|crack|fentanyl|claude|anthropic|openai|codex/i.test(m.name + m.description)),
  "original names (no real drug names, no gangs or places from other games, no AI names)");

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
  const ref = "fakg" + String(++fakeN).padStart(8, "0");
  db.prepare("INSERT INTO missions (ref, token_hash, mission_id, leader_id, split, started, expires, state, ended, total, result) VALUES (?, ?, 'meridian-job', ?, NULL, ?, ?, 'done', ?, 0, ?)")
    .run(ref, "h" + ref, u.id, clock.t - 9e7, clock.t - 8e7, clock.t - 8e7, JSON.stringify({ loot: 0, flags: [], cheats: false, contact, rep: xp }));
  db.prepare("INSERT INTO mission_members (ref, user_id, name, status) VALUES (?, ?, ?, 'leader')").run(ref, u.id, u.name);
}
const cash = (u) => db.prepare("SELECT cash + bank AS t FROM wallets WHERE user_id = ?").get(u.id).t;
const pay = (id, loot, crew = 1) => { const d = missionById(id); return scaleForCrew(Math.round(Math.min(d.payout.max, d.payout.min + loot)), 0, crew).payout; };

await guard("server", async () => {
  const X = await account("Gg_X"), Y = await account("Gg_Y"), Z = await account("Gg_Z");
  let st = await call("/api/mission/status", { token: X.token });
  const row = (id) => st.missions.find((q) => q.id === id) || {};
  expect(row("lab-drycreek").status === "locked" && row("lab-drycreek").need === 2 && row("lab-docks").need === 3 && row("turf-neon").need === 2 && row("turf-eastridge").status === "ready" && row("turf-midtown").status === "ready",
    "a new player: the Rep 1 corners are ready; the labs need Rep 2-3, the Neon corner Rep 2", GANG_MISSIONS.map((q) => [q.id, row(q.id).status, row(q.id).need]));
  for (const u of [X, Y, Z]) giveRep(u, "boss", 1600);
  // a lab raid
  const l1 = await call("/api/mission/start", { token: X.token, id: "lab-drycreek" });
  const l2 = await call("/api/mission/start", { token: Z.token, id: "lab-drycreek" });
  expect(l1.ok && !l2.ok, "X takes the Dry Creek cook house; nobody else can while X is on it", l2);
  S_(60);
  let r = await call("/api/mission/finish", { token: X.token, mtoken: l1.mtoken, result: { loot: 4000 } });
  expect(!r.ok && r.retryIn > 0, "too fast (60 s of a 90 s minimum) is refused", r);
  S_(40);
  r = await call("/api/mission/finish", { token: X.token, mtoken: l1.mtoken, result: { loot: 7000 } });
  expect(!r.ok && /more loot/.test(r.error), "more crates than the lab holds is refused", r);
  r = await call("/api/mission/finish", { token: X.token, mtoken: l1.mtoken, result: { loot: 4500 } });
  expect(!r.ok && /add up/.test(r.error), "half a crate is refused (whole $1,000 crates)", r);
  const x0 = cash(X);
  r = await call("/api/mission/finish", { token: X.token, mtoken: l1.mtoken, result: { loot: 6000 } });
  expect(r.ok && r.total === 14000 && cash(X) - x0 === 14000, "the cook house cleaned out: $8,000 + six crates = $14,000", r);
  const again = await call("/api/mission/finish", { token: X.token, mtoken: l1.mtoken, result: { loot: 6000 } });
  expect(!again.ok, "a second finish with the same token is refused", again);
  const l3 = await call("/api/mission/start", { token: Y.token, id: "lab-drycreek" });
  expect(!l3.ok && /Back in/.test(l3.error), "a raided lab has nothing in it for a while (for everyone)", l3);
  // the docks lab, a crew of two: the top of its range, +25%, split
  const d1 = await call("/api/mission/start", { token: Y.token, id: "lab-docks", crew: ["Gg_Z"] });
  const ac = await call("/api/mission/accept", { token: Z.token, ref: d1.ref, accept: true });
  S_(LAB.minTime + 5);
  const y0 = cash(Y), z0 = cash(Z);
  r = await call("/api/mission/finish", { token: Y.token, mtoken: d1.mtoken, result: { loot: 10000 } });
  const want = pay("lab-docks", 10000, 2);
  expect(d1.ok && ac.ok && r.ok && r.total === want && want === 25000 && cash(Y) - y0 + cash(Z) - z0 === want && Math.abs(cash(Y) - y0 - (cash(Z) - z0)) <= 1,
    `the dockside lab, all ten crates, a crew of two: $20,000 x 1.25 = $${want}, half each`, r);
  // a corner: whole waves only, its top
  const t1 = await call("/api/mission/start", { token: Z.token, id: "turf-midtown" });
  S_(TURF.minTime + 2);
  r = await call("/api/mission/finish", { token: Z.token, mtoken: t1.mtoken, result: { loot: 6250 } });
  expect(!r.ok && /more loot/.test(r.error), "a corner: more waves than it has is refused", r);
  r = await call("/api/mission/finish", { token: Z.token, mtoken: t1.mtoken, result: { loot: 1000 } });
  expect(!r.ok && /add up/.test(r.error), "a corner: loot off its $1,250 waves is refused", r);
  r = await call("/api/mission/finish", { token: Z.token, mtoken: t1.mtoken, result: { loot: 5000 } });
  expect(t1.ok && r.ok && r.total === 10000, "the Midtown corner taken and held: $5,000 + 4 x $1,250 = $10,000", r);
  const t2 = await call("/api/mission/start", { token: X.token, id: "turf-eastridge" });
  S_(TURF.minTime + 2);
  r = await call("/api/mission/finish", { token: X.token, mtoken: t2.mtoken, result: { loot: 4000 } });
  expect(t2.ok && r.ok && r.total === 8000, "the Eastridge corner held: $4,000 + 4 x $1,000 = $8,000", r);
  // the board
  st = await call("/api/mission/status", { token: Z.token });
  const levels = levelsOf(Object.fromEntries(Object.entries(st.rep).map(([k, v]) => [k, v.xp])));
  const rows = st.missions.map((q) => ({ ...missionById(q.id), status: q.status }));
  const sec = Object.fromEntries(boardSections(rows, levels).map((s) => [s.contact.id, s.jobs.map((j) => j.id)]));
  expect(GANG_MISSIONS.every((q) => (sec.boss || []).includes(q.id)), "the job board lists both labs and all three corners under the gang boss", sec.boss);
});

// ---------------------------------------------------------------- the game
const { ui } = await import("../src/game/ctx.js");
const ACC = await import("../src/game/account.js");
const ECO = await import("../src/game/economy.js");
const A = await import("../src/game/activity.js");
const AP = await import("../src/game/activity-places.js");
const EN = await import("../src/game/missions/engine.js");
const CL = await import("../src/game/01-city-layout.js");
const NP = await import("../src/game/mg-npc.js");
const HO = await import("../src/game/mg-holdout.js");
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
const toRun = () => { A.actKey("race"); run(0.6); for (let i = 0; i < 600 && phase() === "count"; i++) run(1 / 60); };
const endRun = () => { for (let i = 0; i < 15 * 60 && A.actCur(); i++) run(1 / 60); calm(); run(0.2); };
const heal = () => { CB.pl.hp = 100; CB.pl.armor = 100; };
const killAll = () => { const sq = D().sq || D().S; for (const p of (sq && sq.peds) || []) if (!p.mgDead) p.hp = 0; };
for (let i = 0; i < 6; i++) { run(0.3); await settle(); }   // (minigames.js loads these on their own, a moment after start-up)

// LAST STAND's helpers, as the turf wars use them
await guard("hold helpers", async () => {
  const fake = { peds: [{ mgHostile: true, mgDead: false, pos: { x: 1, z: 0 }, mgKind: "thug" }, { mgHostile: true, mgDead: false, pos: { x: 30, z: 0 }, mgKind: "rival", mgGoal: "players" }],
    T: [{ alive: true, x: 2, z: 1 }, { alive: true, x: 40, z: 0 }] };
  const rc = HO.ringCount(fake, 0, 0, 5);
  HO.steerToHold(fake, 0, 0, 5, 8);
  expect(rc.foes === 1 && rc.mates === 1 && fake.peds[0].mgGoal === "players" && fake.peds[1].mgGoal === "vip", "ringCount and steerToHold: a brawler near a player fights; a rival out of the ring pushes it", { rc, g: fake.peds.map((p) => p.mgGoal) });
  expect(HO.holdBar(0.5, 2, 0, 1.2, 12, 24) === 0.6 && HO.holdBar(0.5, 2, 1, 2.4, 12, 24) === 0.4 && HO.holdBar(0.5, 0, 0, 1, 12, 24) === 0.5 && HO.holdBar(0.99, 1, 0, 1, 12, 24) === 1,
    "holdBar: foes alone fill it, a player drains it, nobody leaves it");
  expect(HO.waveSizeOf([6, 8], 1, 1, 0.3) === 6 && HO.waveSizeOf([6, 8], 3, 1, 0.3) === 11 && HO.waveSizeOf([6, 8], 2, 3, 0.3) === 13, "waveSizeOf: the list, +3 a wave past it, +30% a player");
});

if (!NEWMAP) { console.log("the labs and the corners are on the redeveloped map only: nothing more to check here"); process.exit(fails ? 1 : 0); }
const LR = await import("../src/game/missions/lab-raid.js");
const TF = await import("../src/game/missions/turf.js");
const LT = LR.__test;

// ---------------------------------------------------------------- the map
await guard("map", async () => {
  const hs = LR.labPlaces();
  expect(hs.length === 2 && hs[0].lot !== hs[1].lot && hs.every((H) => A.actDef(H.def.id) && AP.place(H.def.id)), "both labs on two of the built map's lots, each an activity at its door", hs.map((H) => [H.def.id, H.lot.kind, Math.round(H.lot.x), Math.round(H.lot.z)]));
  const solidAt = (x, z, pad) => CL.nearColliders(x, z, pad + 1).some((c) => !c.off && c.h > 0.5 && !(c.y0 > 1.7) && x > c.x0 - pad && x < c.x1 + pad && z > c.z0 - pad && z < c.z1 + pad);
  const building = (H) => CL.nearColliders(H.lot.x, H.lot.z, 4).some((c) => !c.off && c.h > 3 && Math.abs(H.lot.x - (c.x0 + c.x1) / 2) < H.lot.w && Math.abs(H.lot.z - (c.z0 + c.z1) / 2) < H.lot.w);
  for (const H of hs) {
    expect(building(H) && !solidAt(H.door.x, H.door.z, 0.3) && openDry(H.start.x, H.start.z, 0.6) && Math.hypot(H.start.x - H.door.x, H.start.z - H.door.z) < 20,
      `${H.def.id}: its building stands there; the door and the start circle on open ground`, { door: H.door, start: H.start });
    const room = LT.buildInside(H);
    expect(room && room.meshes.length > 0 && H.cols.length === LT.solids(H.def).length && H.cols.every((c) => c.off) && !room.group.visible && H.origin.y >= 500,
      `${H.def.id}: the inside is built (${room.meshes.length} meshes, ${H.cols.length} solids) high above its lot, hidden and not solid while nobody's there`);
    const L = LR.LR[H.def.room], items = LT.itemsOf(H);
    const loc = (p) => [p.x - H.origin.x, p.z - H.origin.z];
    expect(items.length === H.def.crates && items.every((it) => !LT.inSolid(H, ...loc(it.use), 0.3)) && L.posts.length >= H.def.maxGunmen && L.posts.every(([x, z]) => !LT.inSolid(H, x, z, 0.3) && Math.abs(x) < L.W / 2 - 0.5 && Math.abs(z) < L.D / 2 - 0.5),
      `${H.def.id}: ${items.length} crates on the tables, where you stand to take each and the gunmen's ${L.posts.length} posts clear of the furniture`);
  }
  const others = AP.allPlaces().filter((p) => p && !CORNERS.some((c) => c.id === p.id));
  for (const C of CORNERS) {
    const s = TF.cornerSite(C.id), Ar = NP.makeArena(s.cx, s.cz, TURF.half), sp = TF.spawnsFor(s, Ar);
    const near = Math.min(...others.map((p) => Math.hypot(p.x - s.cx, p.z - s.cz)));
    expect(openDry(s.cx, s.cz, TURF.holdR - 1) && openDry(s.start[0], s.start[1], 1.2) && sp.length >= TF.TW.minSpawns && near > 40 && A.actDef(C.id) && AP.place(C.id),
      `${C.id}: the ring and the start circle on open ground, ${sp.length} spawn spots they can walk to it from, ${Math.round(near)} m from any other place`, { at: C.at, start: s.start, n: sp.length, near });
  }
});

// ---------------------------------------------------------------- guests: for fun, no API call, no pay
await guard("guest", async () => {
  ACC.playAsGuest(); ECO.startEconomy(); await settle();
  calls.length = 0;
  const w0 = WR.wallet || 0;
  // the cook house
  const def = LABS[0], H = LR.labOf(def.id);
  calm(); atStart(def.id); toRun();
  if (phase() !== "run") { fail(`guest: the lab raid didn't start (${phase()})`); return; }
  expect(D().sq && D().sq.peds.length === def.gunmen && HS().left === def.gunmen && D().sq.peds.every((p) => Math.abs(p.pos.y - H.origin.y) < 0.1), `guest: ${def.gunmen} gunmen at their posts inside`, D().sq && D().sq.peds.length);
  hold(H.door.x, H.door.z, 0);
  expect(D().in === 1 && Math.abs(P.player.pos.y - H.origin.y) < 0.1, "guest: E at the door: inside the cook house", { y: P.player.pos.y });
  for (let i = 0; i < 120; i++) { run(1 / 60); heal(); }
  const fired = D().sq.peds.reduce((s, p) => s + (p.mgShots || 0), 0);
  expect(HS().al === 1 && HS().loud === 1 && fired > 0, "walking into their sight wakes them: they shoot", { al: HS().al, fired });
  const items = LT.itemsOf(H);
  hold(items[0].use.x, items[0].use.z, LAB.grabSec + 0.15); heal();
  expect(!HS().tk[0], "the product stays put while any gunman is up", HS().tk);
  killAll(); run(0.3); heal();
  expect(HS().left === 0, "the gunmen down: the lab is clear", HS().left);
  for (let i = 0; i < 5; i++) { hold(items[i].use.x, items[i].use.z, LAB.grabSec + 0.15); heal(); }
  const me = A.actCur().ctx.me;
  expect(HS().cy[me].kg === CARRY_KG && HS().cy[me].v === 4 * def.crate && !HS().tk[4], `four crates (${CARRY_KG} kg): a fifth is too heavy`, HS().cy[me]);
  const di = LT.doorIn(H); hold(di.x, di.z, 0);
  expect(!D().in && LW.law.stars >= LAB.stars && HS().st === "away", "out the door after the shooting: 2 stars; get away", { stars: LW.law.stars, st: HS().st });
  putAt(H.door.x + LAB.clearR + 5, H.door.z); run(0.4);
  expect(!HS().dl, "far enough but still wanted: nothing banked yet", HS().dl);
  calm(); run(0.4);
  expect(HS().dl === 4 * def.crate && !HS().cy[me].v, `${LAB.clearR} m away with no stars: four crates banked`, { dl: HS().dl });
  A.actKey("race"); run(0.5);
  expect(phase() === "results" && A.actCur().res.won && HS().loot === 4 * def.crate && (WR.wallet || 0) === w0, "guest: the leader calls it: won, nothing paid", { phase: phase(), loot: HS() && HS().loot });
  endRun();
  expect(!H.room.group.visible && H.cols.every((c) => c.off), "the inside is hidden and not solid again once the run is over");
  // a defend corner
  Object.assign(TF.TW, { prep: 1, rest: 1, spawnGap: 0.15 });
  const C = CORNERS[0], s = TF.cornerSite(C.id);
  calm(); atStart(C.id); toRun();
  expect(phase() === "run" && D().st === "prep" && D().spawns.length >= TF.TW.minSpawns, "guest: the Eastridge corner starts (defend: get ready)", { phase: phase(), st: D() && D().st });
  const seen = new Set();
  for (let i = 0; i < 4000 && phase() === "run"; i++) {
    stand(s.cx, s.cz, 1 / 60); heal();
    if (D().st === "wave") seen.add(D().w);
    if (i % 20 === 0) killAll();
  }
  expect(phase() === "results" && A.actCur().res.won && seen.size === C.waves.length && (WR.wallet || 0) === w0, `guest: all ${C.waves.length} waves held in the ring: won, nothing paid`, { phase: phase(), seen: [...seen] });
  endRun();
  expect(calls.length === 0, "guests: zero API calls through all of it", calls);
});

// ---------------------------------------------------------------- signed in
let LEAD = null, MATE = null;
await guard("sign in", async () => {
  const su = await ACC.signUp("Lead_G", "long enough 6");
  if (!su.ok) throw new Error("sign up failed: " + JSON.stringify(su));
  await settle();
  LEAD = { name: "Lead_G", token: ACC.sessionToken(), id: db.prepare("SELECT id FROM users WHERE name = 'Lead_G'").get().id };
  world.wallet.balance(LEAD.id);
  MATE = await account("Mate_G");
  for (const u of [LEAD, MATE]) giveRep(u, "boss", 1600);
  EN.missions.reset(); EN.minigameJobs.reset();
  S_(60 * 60);   // (the server checks raided the labs and settled the corners an hour ago: everything's back)
  await eng.refresh();
  const list = eng.missionList();
  expect(ECO.econ.on && GANG_MISSIONS.every((q) => list.some((j) => j.id === q.id && j.status === "ready")), "signed in as Lead_G (Rep 3 with Dez): all five jobs are on the board, ready", list.filter((j) => /^(lab|turf)-/.test(j.id)).map((j) => [j.id, j.status]));
});

await guard("lab raid, two trips", async () => {
  const def = LABS[0], H = LR.labOf(def.id), l0 = cash(LEAD);
  calm(); atStart(def.id); toRun();
  await settle(); run(0.1); await settle();
  expect(phase() === "run" && eng.current() && eng.current().id === def.id, "the run at the cook house's door reserves the job");
  hold(H.door.x, H.door.z, 0); heal();
  killAll(); run(0.3); heal();
  const items = LT.itemsOf(H), me = A.actCur().ctx.me;
  for (let i = 0; i < 4; i++) { hold(items[i].use.x, items[i].use.z, LAB.grabSec + 0.15); heal(); }
  const di = LT.doorIn(H); hold(di.x, di.z, 0);
  putAt(H.door.x + LAB.clearR + 5, H.door.z); calm(); run(0.4); calm(); run(0.4);
  expect(HS().dl === 4 * def.crate && HS().st === "banked", "the first trip: four crates banked", { dl: HS().dl, st: HS().st });
  putAt(H.door.x, H.door.z); hold(H.door.x, H.door.z, 0);
  for (let i = 4; i < def.crates; i++) { hold(items[i].use.x, items[i].use.z, LAB.grabSec + 0.15); heal(); }
  hold(di.x, di.z, 0);
  putAt(H.door.x - LAB.clearR - 5, H.door.z); calm(); run(0.4); calm(); run(0.4);
  expect(phase() === "results" && A.actCur().res.won && HS().loot === labLoot(def), `the second trip: the tables are empty, the raid is done ($${labLoot(def)})`, { phase: phase(), S: HS() && { st: HS().st, dl: HS().dl, loot: HS().loot } });
  await settle(); await skip(LAB.minTime + 5);
  const cur = eng.current();
  expect(cur && cur.phase === "done" && cur.result.total === def.fee + labLoot(def) && cash(LEAD) === l0 + def.fee + labLoot(def), `the server pays $${def.fee} + $${labLoot(def)}, once`, { cur: cur && cur.result, paid: cash(LEAD) - l0 });
  const again = await call("/api/mission/finish", { token: LEAD.token, mtoken: cur.mtoken, result: { loot: labLoot(def) } });
  expect(!again.ok, "a second finish with the run's token is refused", again);
  endRun(); eng.clear();
});

await guard("take a corner", async () => {
  const C = CORNERS[1], s = TF.cornerSite(C.id), l0 = cash(LEAD);
  calm(); atStart(C.id); toRun();
  await settle(); run(0.1); await settle();
  const n0 = D().S.peds.length;
  expect(phase() === "run" && eng.current() && eng.current().id === C.id && D().st === "take" && n0 === C.garrison, `the run at the corner reserves the job; ${C.garrison} Kestrels hold it`, { n0, st: D().st });
  stand(s.cx, s.cz, 3); heal();
  expect(D().st === "take", "standing in the ring with them on it: it's still theirs", { tk: D().tk, foes: D().foesIn });
  killAll(); run(0.2);
  for (let i = 0; i < (TF.TW.takeT + 1) * 60 && D().st === "take"; i++) { stand(s.cx, s.cz, 1 / 60); heal(); }
  expect(D().st !== "take" && D().held === 1, `${TF.TW.takeT} s in the ring with none of them in it: the corner is ours (the take counts)`, { st: D().st, held: D().held });
  for (let i = 0; i < 5000 && phase() === "run"; i++) { stand(s.cx, s.cz, 1 / 60); heal(); if (i % 20 === 0) killAll(); }
  expect(phase() === "results" && A.actCur().res.won, "held through every wave: won", phase());
  await settle(); await skip(TURF.minTime + 5);
  const cur = eng.current(), want = C.fee + turfLoot(C);
  expect(cur && cur.phase === "done" && cur.result.total === want && cash(LEAD) === l0 + want, `the server pays $${C.fee} + ${turfUnits(C)} x $${C.perWave} = $${want}`, { cur: cur && cur.result, paid: cash(LEAD) - l0 });
  endRun(); eng.clear();
});

await guard("corner crew of two", async () => {
  const C = CORNERS[2], s = TF.cornerSite(C.id), l0 = cash(LEAD), m0 = cash(MATE);
  const st = await eng.start(C.id, { crew: ["Mate_G"] });
  const inv = ((await call("/api/mission/status", { token: MATE.token })).invites || []).find((q) => q.id === C.id);
  const ac = inv && (await call("/api/mission/accept", { token: MATE.token, ref: inv.ref, accept: true }));
  expect(st && st.ok && ac && ac.ok, "the Neon Row corner taken on the board with a crew of two (Mate_G accepts)", { st, ac });
  calm(); atStart(C.id); toRun();
  await settle(); run(0.1); await settle();
  expect(phase() === "run" && eng.current() && eng.current().id === C.id && EN.minigameJobs.run() && EN.minigameJobs.run().role === "leader", "the run carries the crew job");
  killAll(); run(0.2);
  for (let i = 0; i < 6000 && phase() === "run"; i++) { stand(s.cx, s.cz, 1 / 60); heal(); if (i % 20 === 0) killAll(); }
  expect(phase() === "results" && A.actCur().res.won, "taken and held: won", phase());
  await settle(); await skip(TURF.minTime + 5);
  const cur = eng.current(), want = Math.round((C.fee + turfLoot(C)) * 1.25);
  expect(cur && cur.phase === "done" && cur.result.total === want && cash(LEAD) - l0 + cash(MATE) - m0 === want && cash(MATE) > m0, `the server pays ($${C.fee} + $${turfLoot(C)}) x 1.25 = $${want}, split with Mate_G`, { r: cur && cur.result, lead: cash(LEAD) - l0, mate: cash(MATE) - m0 });
  endRun(); eng.clear();
});

await guard("lost corner, walking out of a lab", async () => {
  const C = CORNERS[0], s = TF.cornerSite(C.id), l0 = cash(LEAD);
  S_(C.respawn * 60 + 5);
  calm(); atStart(C.id); toRun();
  await settle(); run(0.1); await settle();
  expect(phase() === "run" && eng.current() && eng.current().id === C.id, "the Eastridge corner again: the job is reserved");
  // nobody in the ring; their brawlers walk in and the bar fills
  let filled = 0;
  for (let i = 0; i < 90 * 60 && phase() === "run"; i++) {
    stand(s.cx + TURF.holdR + 6, s.cz, 1 / 60); heal();
    if (D().S) for (const p of D().S.peds) if (!p.mgDead && Math.hypot(p.pos.x - s.cx, p.pos.z - s.cz) > TURF.holdR - 1) { p.pos.x = s.cx; p.pos.z = s.cz - 1; }   // (they get there)
    if (D().cap > filled) filled = D().cap;
  }
  expect(phase() === "results" && !A.actCur().res.won && filled >= 0.99, "them in the ring with none of us there: the bar fills, the corner is lost", { phase: phase(), filled });
  endRun(); await settle(); await settle();
  let stt = await call("/api/mission/status", { token: LEAD.token });
  expect(!stt.active && !(stt.cooldowns || {})[C.id] && cash(LEAD) === l0, "a lost corner: no pay, no cooldown", { active: stt.active, cd: stt.cooldowns });
  eng.clear();
  // walking out of a lab
  const def = LABS[1], H = LR.labOf(def.id);
  calm(); atStart(def.id); toRun(); await settle(); run(0.1); await settle();
  expect(phase() === "run" && D().sq.peds.length === def.gunmen, `the dockside lab: ${def.gunmen} gunmen`, D().sq && D().sq.peds.length);
  hold(H.door.x, H.door.z, 0);
  A.actKey("quit"); run(0.5); await settle(); await settle();
  stt = await call("/api/mission/status", { token: LEAD.token });
  expect(!A.actCur() && P.player.pos.y < H.origin.y - 50 && !stt.active && !(stt.cooldowns || {})[def.id] && cash(LEAD) === l0, "leaving mid-raid puts you back on the street: no pay, no cooldown", { active: stt.active });
  eng.clear();
  expect(apiCalls("/api/prize") === 0, "no prize asked for (these pay as missions)");
});

console.log(fails ? `\n${fails} check(s) failed` : "\ncheck:gangs passed");
process.exit(fails ? 1 : 0);
