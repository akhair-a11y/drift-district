// Online plan 37.3: house robbery and the fence (src/game/missions/robbery.js, data/houses-1.js, src/game/fence.js),
// headless with the real worker World in Node (worker-harness) and the real game:
//  - the data: six real jobs from the fixer, two per tier, Rep 1/2/3, pay inside $3,000-$25,000 by tier with both
//    bonuses (scouted +10%, night +20%), each house's loot adds up to exactly its cap, in whole $50s;
//  - the map: six houses on built plots no buyable home uses, doors and windows on open ground, an interior per
//    house (floor, ceiling, walls) where every searchable, the panel and the way out can be walked to from the door;
//    the fence on open ground by a building;
//  - the server: payout by tier; too fast, too much loot, loot that isn't whole $50s refused; scouted and night pay;
//    the night flag counts once per 12 minutes per leader; one crew per house at a time ("taken" for the others);
//    a robbed house's loot is back after an hour (for everyone); crew of two: +25%, even split;
//  - the game: a stealth robbery (scout, pick the lock, cut the panel, search, the safe by its code, carry valuables
//    out, sell them at the fence) by two players together pays once through the server with the scouted bonus;
//    a loud one (kick the door in at night, guards fight, drill the safe, the police come 60-90 s later with 2 stars,
//    lose them, cash out at the fence without the valuables) pays cash only with the night bonus; a guard who sees
//    you sets it off; leaving mid-job pays nothing; guests play a whole house with zero API calls and no pay.
// Exit code 1 on any failure.   npm run check:robbery
import { bootGame } from "./headless.mjs";
import { makeWorld } from "./worker-harness.mjs";
import { checkMission, missionById, missionByMinigame } from "../src/game/missions/catalogue.js";
import { CARRY_KG, HOUSES, HOUSE_RESPAWN, LOOT_STEP, NIGHT_EVERY, ROBBERY_BONUS, ROBBERY_MISSIONS, ROBBERY_PAY_RANGE, ROBBERY_TIERS, houseLoot } from "../src/game/missions/data/houses-1.js";
import { scaleForCrew } from "../src/game/missions/crew-rules.js";
import { HOUSES_2 } from "../src/game/missions/data/houses-2.js";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);
const expect = (c, m, info) => (c ? ok(m) : fail(m + (info !== undefined ? ": " + JSON.stringify(info) : "")));
const guard = async (name, fn) => { try { await fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };
const bonusMax = 1 + Object.values(ROBBERY_BONUS).reduce((a, b) => a + b, 0);

// ---------------------------------------------------------------- the data
expect(HOUSES.length === 6 && ROBBERY_MISSIONS.length === 6, "six target houses, one job each");
for (const tier of ["low", "mid", "high"]) {
  const hs = HOUSES.filter((h) => h.tier === tier), T = ROBBERY_TIERS[tier];
  expect(hs.length === 2, `${tier}: two houses`);
  const loot = houseLoot(tier), sum = loot.reduce((s, i) => s + i.value, 0);
  expect(sum === T.payout.max - T.payout.min && loot.every((i) => i.value > 0 && i.value % LOOT_STEP === 0), `${tier}: the loot adds up to its cap ($${sum}) in whole $${LOOT_STEP}s`, loot);
  expect(loot.filter((i) => i.kind === "safe").length === 1 && loot.some((i) => i.code) && loot.filter((i) => i.kind === "valuable").every((i) => i.kg > 0 && i.kg <= CARRY_KG), `${tier}: a safe, its code in a drawer, valuables that can be carried`);
  expect(T.payout.min >= ROBBERY_PAY_RANGE[0] && Math.round(T.payout.max * bonusMax) <= ROBBERY_PAY_RANGE[1], `${tier}: pays $${T.payout.min}-$${Math.round(T.payout.max * bonusMax)} with both bonuses (plan: $3,000-$25,000)`);
  for (const h of hs) {
    const d = missionById(h.id), raw = ROBBERY_MISSIONS.find((m) => m.id === h.id);
    expect(d && !d.test && checkMission(raw).length === 0 && missionByMinigame(h.id) === d, `${h.id}: a real job run by the activity "${h.id}", passes the format check`, raw && checkMission(raw));
    expect(d && d.contact === "fixer" && d.minRep === T.minRep && d.group === "Robberies" && d.respawn === HOUSE_RESPAWN && d.flagEvery.night === NIGHT_EVERY &&
      d.bonuses.scouted === 0.1 && d.bonuses.night === 0.2 && d.lootStep === LOOT_STEP && d.limits.maxLoot === T.payout.max - T.payout.min,
    `${h.id}: the fixer's, Rep ${T.minRep}, Robberies, +10% scouted, +20% night (once per ${NIGHT_EVERY} min), loot back after ${HOUSE_RESPAWN} min`);
  }
}
expect(ROBBERY_TIERS.low.minRep === 1 && ROBBERY_TIERS.mid.minRep === 2 && ROBBERY_TIERS.high.minRep === 3 && ROBBERY_TIERS.low.guards === 0 && ROBBERY_TIERS.high.guards > ROBBERY_TIERS.mid.guards,
  "tiers: Rep 1/2/3; no guards in a cheap house, more in the high tier");

// ---------------------------------------------------------------- the server
const m = await bootGame();
const W = await makeWorld();
const { call, raw, clock, db, world } = W;
const S_ = (sec) => { clock.t += sec * 1000; };
async function account(n) {
  const r = await call("/api/signup", { name: n, password: "long enough 5" });
  const u = { name: n, token: r.token, id: db.prepare("SELECT id FROM users WHERE name = ?").get(n).id };
  world.wallet.balance(u.id);
  return u;
}
// reputation with the fixer: a finished fixer job in the past that earned `xp` (how worker/missions.js sums it)
let fakeN = 0;
function giveRep(u, xp) {
  const ref = "fake" + String(++fakeN).padStart(8, "0");
  db.prepare("INSERT INTO missions (ref, token_hash, mission_id, leader_id, split, started, expires, state, ended, total, result) VALUES (?, ?, 'meridian-job', ?, NULL, ?, ?, 'done', ?, 0, ?)")
    .run(ref, "h" + ref, u.id, clock.t - 9e7, clock.t - 8e7, clock.t - 8e7, JSON.stringify({ loot: 0, flags: [], cheats: false, contact: "fixer", rep: xp }));
  db.prepare("INSERT INTO mission_members (ref, user_id, name, status) VALUES (?, ?, ?, 'leader')").run(ref, u.id, u.name);
}
const cash = (u) => db.prepare("SELECT cash + bank AS t FROM wallets WHERE user_id = ?").get(u.id).t;
const logs = (kind) => db.prepare("SELECT COUNT(*) AS n FROM mission_log WHERE kind = ?").get(kind).n;
const pay = (tier, loot, rate = 0, crew = 1) => scaleForCrew(Math.round(Math.min(ROBBERY_TIERS[tier].payout.max, ROBBERY_TIERS[tier].payout.min + loot) * (1 + rate)), 0, crew).payout;

await guard("server", async () => {
  const X = await account("Rob_X"), Y = await account("Rob_Y"), Z = await account("Rob_Z");
  let st = await call("/api/mission/status", { token: X.token });
  const row = (id) => st.missions.find((q) => q.id === id) || {};
  expect(row("rob-linden").status === "ready" && row("rob-harlow").status === "locked" && row("rob-sable").need === 3, "a new player: the cottages are ready, the mid and high houses need Rep 2 and 3", st.missions.filter((q) => q.id.startsWith("rob-")));
  giveRep(X, 3600);
  // X takes Linden Way; Y can't while X is on it
  const s1 = await call("/api/mission/start", { token: X.token, id: "rob-linden" });
  expect(s1.ok, "X starts the Linden Way cottage", s1);
  const y1 = await call("/api/mission/start", { token: Y.token, id: "rob-linden" });
  st = await call("/api/mission/status", { token: Y.token });
  expect(!y1.ok && y1.taken && row("rob-linden").status === "taken", "the house is X's crew's while it runs: Y is refused and sees it taken", { y1, row: row("rob-linden") });
  S_(30);
  let r = await call("/api/mission/finish", { token: X.token, mtoken: s1.mtoken, result: { loot: 3000 } });
  expect(!r.ok && r.retryIn > 0, "too fast (30 s of a 60 s minimum) is refused", r);
  S_(40);
  r = await call("/api/mission/finish", { token: X.token, mtoken: s1.mtoken, result: { loot: 3050 } });
  expect(!r.ok && /more loot/.test(r.error), "more loot than the house holds is refused", r);
  r = await call("/api/mission/finish", { token: X.token, mtoken: s1.mtoken, result: { loot: 2020 } });
  expect(!r.ok && /add up/.test(r.error), "loot that isn't whole $50s is refused", r);
  const x0 = cash(X);
  r = await call("/api/mission/finish", { token: X.token, mtoken: s1.mtoken, result: { loot: 3000, flags: ["scouted", "night", "made-up"] } });
  expect(r.ok && r.total === pay("low", 3000, 0.3) && r.total === 11050 && cash(X) === x0 + 11050, "everything taken, scouted, at night: ($5,500 + $3,000) x 1.3 = $11,050, paid once (40.5: low tier $5,500-$8,500)", r);
  // the loot is gone for an hour, for everyone
  const y2 = await call("/api/mission/start", { token: Y.token, id: "rob-linden" });
  st = await call("/api/mission/status", { token: Y.token });
  expect(!y2.ok && /Back in/.test(y2.error) && row("rob-linden").status === "cooldown" && row("rob-linden").until > clock.t + 59 * 60000, "robbed: nobody can take it again for an hour (Y sees it cooling down)", { y2, row: row("rob-linden") });
  // the night flag: once per 12 minutes per leader (the server can't see the game clock)
  S_(120);
  const s2 = await call("/api/mission/start", { token: X.token, id: "rob-birch" });
  S_(70);
  const c0 = logs("flag_capped");
  r = await call("/api/mission/finish", { token: X.token, mtoken: s2.mtoken, result: { loot: 1000, flags: ["night", "scouted"] } });
  expect(r.ok && r.total === pay("low", 1000, 0.1) && logs("flag_capped") === c0 + 1, "a second night job within 12 minutes: the night bonus is dropped (and logged), scouted still pays", r);
  // high tier: the plan's top
  S_(NIGHT_EVERY * 60);
  const s3 = await call("/api/mission/start", { token: X.token, id: "rob-sable" });
  S_(130);
  r = await call("/api/mission/finish", { token: X.token, mtoken: s3.mtoken, result: { loot: 7000, flags: ["night", "scouted"] } });
  expect(r.ok && r.total === 24700 && r.total <= ROBBERY_PAY_RANGE[1], "the high tier, everything, scouted, at night: $24,700 (inside the plan's $25,000)", r);
  // crew of two on a mid house: +25%, even split; the member needs no reputation
  giveRep(Z, 600);
  const s4 = await call("/api/mission/start", { token: Z.token, id: "rob-harlow", crew: ["Rob_Y"] });
  const ac = await call("/api/mission/accept", { token: Y.token, ref: s4.ref, accept: true });
  S_(95);
  const z0 = cash(Z), yy0 = cash(Y);
  r = await call("/api/mission/finish", { token: Z.token, mtoken: s4.mtoken, result: { loot: 2000 } });
  const want = pay("mid", 2000, 0, 2);
  expect(s4.ok && ac.ok && r.ok && r.total === want && cash(Z) - z0 + cash(Y) - yy0 === want && Math.abs(cash(Z) - z0 - (cash(Y) - yy0)) <= 1, `a crew of two: ($6,000 + $2,000) x 1.25 = $${want}, split evenly`, { r, s4, ac });
  // an hour on: the house is back
  S_(HOUSE_RESPAWN * 60);
  const y3 = await call("/api/mission/start", { token: Y.token, id: "rob-linden" });
  expect(y3.ok, "an hour later Linden Way has loot again: Y can take it", y3);
  await call("/api/mission/fail", { token: Y.token, mtoken: y3.mtoken });
});

// ---------------------------------------------------------------- the game
const { ui } = await import("../src/game/ctx.js");
const ACC = await import("../src/game/account.js");
const ECO = await import("../src/game/economy.js");
const A = await import("../src/game/activity.js");
const SC = await import("../src/game/00-scene.js");
const ON = await import("../src/game/23-online.js");
const TW = await import("../src/game/03-time-weather.js");
const R = await import("../src/game/missions/robbery.js");
const F = await import("../src/game/fence.js");
const PD = await import("../src/game/property-data.js");
const RS = await import("../src/game/dense-residential.js");
const CL = await import("../src/game/01-city-layout.js");
const DK = await import("../src/game/decks.js");
const EN = await import("../src/game/missions/engine.js");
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
const C = () => A.actCur().ctx;
const D = () => A.actCur().ctx.data;
const HS = () => D().S;
const putAt = (x, z) => { A.dismountNow(x, z, 0); run(0.05); };
// stand at (x, z) for sec seconds (the player held still there, as if walking up and waiting)
const stand = (x, z, sec) => { for (let i = 0; i < Math.max(1, Math.round(sec * 60)); i++) { P.player.pos.x = x; P.player.pos.z = z; P.player.vel.set(0, 0, 0); t += 1 / 60; clock.t += 1000 / 60; S.step(1 / 60, t); } };
const use = () => A.actKey("use");
// use the thing at (x, z) and wait while the timed job runs (sec), then a moment unpinned (the job may move you)
const hold = (x, z, sec) => { stand(x, z, 0.05); use(); stand(x, z, Math.max(0.05, sec - 0.1)); run(0.4); };
const skip = async (sec) => { for (let i = 0; i < sec; i++) { clock.t += 1000; eng.tick(1); await eng.waitSend(); } await settle(); };
const apiCalls = (p) => calls.filter((c) => c === p).length;
const AP = await import("../src/game/activity-places.js");
const atStart = (H) => { const p = AP.place(H.def.id); putAt(p.x, p.z); };
const toRun = () => { A.actKey("race"); run(0.6); for (let i = 0; i < 600 && phase() === "count"; i++) run(1 / 60); };
const endRun = () => { for (let i = 0; i < 15 * 60 && A.actCur(); i++) run(1 / 60); calm(); run(0.2); };
const heal = () => { CB.pl.hp = 100; CB.pl.armor = 100; };
run(1); await settle(); run(0.2);   // (minigames.js loads the robbery houses on their own, a moment after start-up)

if (!NEWMAP) { console.log("the robbery houses are on the redeveloped map only: nothing more to check here"); process.exit(fails ? 1 : 0); }

// where to stand to use an item: 0.9 m from it toward the middle of the house
const by = (H, it) => { const dx = H.origin.x - it.x, dz = H.origin.z - it.z, d = Math.hypot(dx, dz) || 1; return [it.x + (dx / d) * 0.9, it.z + (dz / d) * 0.9]; };
const T_ = R.__test;

// ---------------------------------------------------------------- the map
await guard("map", async () => {
  const hs = R.robberyHouses();
  const homes = new Set([...PD.resolveDoors(PD.plotsFrom(RS.RES)).values()].map((d) => d.plot));
  const NH = HOUSES.length + HOUSES_2.length;   // (38.6: houses-2.js adds its houses after these six; check:daily checks those)
  expect(hs.length === NH && new Set(hs.map((h) => h.plot)).size === NH && hs.every((h) => !homes.has(h.plot)) && hs.slice(0, 6).every((h, i) => h.def === HOUSES[i]),
    `every house (these six first, ${NH} in all) on its own built plot, none of them a buyable home's`, hs.map((h) => [h.def.id, h.plot.type, Math.round(h.plot.x), Math.round(h.plot.z)]));
  const clear = (x, z) => !CL.nearColliders(x, z, 1.5).some((c) => !c.off && c.h > 0.5 && !(c.y0 > 1.7) && x > c.x0 - 0.3 && x < c.x1 + 0.3 && z > c.z0 - 0.3 && z < c.z1 + 0.3);
  expect(hs.every((h) => clear(h.door.x, h.door.z) && clear(h.win.x, h.win.z) && clear(h.start.x, h.start.z)), "every door, window and start spot is on open ground",
    hs.filter((h) => !(clear(h.door.x, h.door.z) && clear(h.win.x, h.win.z) && clear(h.start.x, h.start.z))).map((h) => [h.def.id, clear(h.door.x, h.door.z), clear(h.win.x, h.win.z), clear(h.start.x, h.start.z)]));
  expect(R.ROB_DEFS.length === NH && hs.every((h) => { const p = A.actDef(h.def.id); return p && p.needs === "foot"; }), "each house is an activity (start on foot at its door)");
  const fs = F.fenceSpot();
  expect(fs.wall && clear(fs.x, fs.z) && Math.hypot(fs.x - F.FENCE.near[0], fs.z - F.FENCE.near[1]) < 61, "the fence: open ground by a building near the Neon Mile", fs);
  F.stepFence(fs.x, fs.z);
  expect(F.fenceBuilt() && F.fenceBuilt().group, "the fence's back door and sign are built when someone comes near");
  // the interiors, walked on the guards' grid from the door: everything can be reached
  for (const H of hs) {
    const room = R.__build(H);
    const N = H.nav, items = T_.itemsOf(H), di = T_.doorIn(H), pa = T_.panelAt(H), wi = T_.winIn(H);
    const d = N.flow("check", [T_.local(H, di.x, di.z)]);
    const reach = (x, z, r = 1.2) => { const [lx, lz] = T_.local(H, x, z); for (let a = 0; a < 16; a++) for (const rr of [0.5, 0.8, r]) { const k = N.cellOf(lx + Math.sin(a / 16 * Math.PI * 2) * rr, lz + Math.cos(a / 16 * Math.PI * 2) * rr); if (k >= 0 && d[k] < 65535) return true; } return false; };
    const bad = items.filter((it) => !reach(it.x, it.z)).map((it) => it.what);
    const pts = H.tpl.patrol.filter(([x, z]) => d[N.cellOf(x, z)] === 65535);
    expect(room && room.meshes.length > 0 && H.cols.length >= 6 && DK.DECKS.includes(H.floor) && DK.DECKS.includes(H.ceil) && !bad.length && reach(pa.x, pa.z) && reach(wi.x, wi.z) && !pts.length,
      `${H.def.id}: interior built (${room && room.meshes.length} meshes, ${H.cols.length} solids, floor and ceiling); every searchable, the panel, the window and the patrol reachable from the door`, { bad, pts });
    expect(H.cols.every((c) => c.off) && !room.group.visible, `${H.def.id}: hidden and not solid while nobody robs it`);
  }
});

// ---------------------------------------------------------------- guests: a whole house for fun, no API call, no pay
await guard("guest", async () => {
  ACC.playAsGuest(); ECO.startEconomy(); await settle();
  calls.length = 0;
  const w0 = WR.wallet || 0, H = R.houseOf("rob-linden");
  calm(); atStart(H); toRun();
  if (phase() !== "run") { fail(`guest: the robbery didn't start (${phase()})`); return; }
  expect(H.cols.every((c) => !c.off) && H.room.group.visible, "the run switches its house's inside on");
  hold(H.door.x, H.door.z, H.T.lockSec);
  expect(D().in === 1 && Math.abs(P.player.pos.y - H.origin.y) < 0.1 && HS().al === 1, "guest: pick the lock: inside, the alarm counts", { in: D().in, y: P.player.pos.y, al: HS().al });
  run(1);
  expect(Math.abs(P.player.pos.y - H.origin.y) < 0.1, "standing on the floor inside (it holds you)", P.player.pos.y);
  for (const it of T_.itemsOf(H)) { const [x, z] = by(H, it); hold(x, z, it.kind === "safe" ? H.T.drillSec : it.kind === "valuable" ? 0.6 : 1.5); }
  run(30);
  expect(HS().al === 3, "guest: the alarm panel left alone: it goes off after 30 s", HS().al);
  const di = T_.doorIn(H); hold(di.x, di.z, 0);
  expect(D().in === 0 && HS().st === "fence", "out with valuables: off to the fence", HS().st);
  const fs = F.fenceSpot(); stand(fs.x, fs.z, 0.4); run(0.4);
  expect(phase() === "results" && A.actCur().res.won && (WR.wallet || 0) === w0, "guest: sold at the fence, the robbery is won, nothing paid (no local prize)", { phase: phase(), wallet: (WR.wallet || 0) - w0 });
  endRun();
  expect(calls.length === 0, "guests: zero API calls through all of it", calls);
  expect(H.cols.every((c) => c.off) && !H.room.group.visible, "after the run the inside is off again");
});

// ---------------------------------------------------------------- signed in
let LEAD = null, MATE = null;
await guard("sign in", async () => {
  const su = await ACC.signUp("Lead_R", "long enough 6");
  if (!su.ok) throw new Error("sign up failed: " + JSON.stringify(su));
  await settle();
  LEAD = { name: "Lead_R", token: ACC.sessionToken(), id: db.prepare("SELECT id FROM users WHERE name = 'Lead_R'").get().id };
  world.wallet.balance(LEAD.id);
  giveRep(LEAD, 3600);
  MATE = await account("Mate_R");
  eng.reset(); bridge.reset();
  await eng.refresh();
  expect(ECO.econ.on && !!LEAD.token && eng.missionList().some((j) => j.id === "rob-sable" && j.status === "ready"), "signed in as Lead_R (Rep 3 with the fixer): Sable Court is on the board");
});

// two players: me (the leader, this game) and Mate_R (a friend's game: their engine and bridge accept the invite,
// their actions reach my game as the "mg" messages a friend's game sends)
const net = SC.net;
function online2(H) {
  net.state = "on"; net.id = "me1"; net.host = "me1"; net.name = "Lead_R"; net.ws = { readyState: 1, send() {} };
  ON.addPeer("p2", "Mate_R");
  const p = net.peers.get("p2");
  p.st = { m: "f", p: [H.door.x + 1, 0, H.door.z], h: 0, sp: 0 }; p.x = H.door.x + 1; p.z = H.door.z; p.y = 0;
  return p;
}
function offline2() { ON.removePeer("p2"); net.state = "off"; net.ws = null; run(0.3); }
async function startCrew(H, peer) {
  calm(); atStart(H);
  A.actKey("race"); run(0.3);
  const sid = A.actCur().sid;
  peer.st.ac = [sid, 0, 0, 0, 0]; run(0.3);
  A.actKey("race"); run(0.2);
  peer.st.ac = [sid, 1, 0, 0, 0];
  for (let i = 0; i < 600 && phase() === "count"; i++) run(1 / 60);
  peer.st.ac = [sid, 2, 0, 0, [0, 0]];
  await settle(); run(0.1); await settle();
  const e = EN.createMissionEngine({ post: (p, b) => call(p, b), token: () => MATE.token, wall: () => clock.t });
  const g = EN.createMinigameBridge({ engine: e, signedIn: () => true, sleep: () => settle(4), pollTries: 5 });
  const mctx = { sid: "crew-mate", owner: false, me: "Mate_R", members: ["me1", "p2"], host: () => ({ p: { name: "Lead_R" } }) };
  g.go(A.actDef(H.def.id), mctx);
  await g.run().pending;
  return { sid, e, g, mctx };
}
const fromMate = (a, i) => A.actCur().def.onDirect({ k: "mg", rob: 1, a, i }, C(), "p2");
const mateIn = (peer, sid, H, on, stars = 0) => { const at = on ? T_.doorIn(H) : H.door; peer.x = at.x + 0.5; peer.z = at.z; peer.y = on ? H.origin.y : 0; peer.st.ac = [sid, 2, 0, 0, [on ? 1 : 0, stars]]; };

await guard("stealth crew", async () => {
  const H = R.houseOf("rob-birch"), peer = online2(H);
  TW.set_tod(13);
  const l0 = cash(LEAD), b0 = cash(MATE);
  const cr = await startCrew(H, peer);
  let st = await call("/api/mission/status", { token: LEAD.token });
  expect(phase() === "run" && st.active && st.active.id === "rob-birch" && st.active.crew.map((c) => c.name + ":" + c.status).join(" ") === "Lead_R:leader Mate_R:accepted",
    "the run at Birch Row's door reserves the job for the crew; the friend's game accepts the invite", st.active);
  const y2 = await call("/api/mission/start", { token: (await account("Rob_W")).token, id: "rob-birch" });
  expect(!y2.ok && y2.taken, "nobody else can take Birch Row while the crew is on it", y2);
  // scout at the window, then pick the lock
  hold(H.win.x, H.win.z, 3);
  expect(HS().sc === 1, "scouted through the window (+10%)");
  hold(H.door.x, H.door.z, H.T.lockSec);
  mateIn(peer, cr.sid, H, true);
  expect(D().in && HS().al === 1 && HS().door === 1, "the lock picked: the leader is in, the alarm counts 30 s");
  const pa = T_.panelAt(H); hold(pa.x, pa.z - 0.7, 2);
  expect(HS().al === 2, "the alarm panel cut in time: still quiet", HS().al);
  // search: the friend takes a drawer (the one with the code) and the TV; the leader the rest
  const items = T_.itemsOf(H), codeK = items.findIndex((it) => it.code), tvK = items.findIndex((it) => it.what === "tv");
  fromMate("take", codeK); fromMate("take", tvK);
  expect(HS().code === 1 && HS().cy.p2 && HS().cy.p2.includes(tvK), "the friend's searches count on the leader's game (the code found, the TV carried)", HS());
  fromMate("take", tvK);
  expect(HS().cy.p2.length === 1, "an item can only be taken once");
  for (let i = 0; i < items.length; i++) {
    if (HS().tk[i] === "1") continue;
    const it = items[i], [x, z] = by(H, it);
    hold(x, z, it.kind === "safe" ? 3 : it.kind === "valuable" ? 0.6 : 1.5);
  }
  const sum = items.reduce((s, it) => s + it.value, 0), vals = items.filter((it) => it.kind === "valuable").reduce((s, it) => s + it.value, 0);
  expect(HS().tk === "1".repeat(items.length) && HS().c === sum - vals, `the safe opened by its code (3 s), every drawer searched: $${sum - vals} cash`, HS());
  // out (both), to the fence
  const di = T_.doorIn(H); hold(di.x, di.z, 0);
  mateIn(peer, cr.sid, H, false); run(0.3);
  expect(!D().in && HS().st === "fence" && phase() === "run", "everyone out with valuables: the fence", HS().st);
  const fs = F.fenceSpot(); stand(fs.x, fs.z, 0.3);
  expect(HS().s > 0 && HS().cy.me1.length === 0 && HS().st === "fence", "the leader sells theirs at the fence; the friend still carries the TV");
  fromMate("sell"); run(0.1);
  peer.st.ac = [cr.sid, 2, HS().loot, 1, [0, 0]];   // (the friend's game sees the win and finishes too)
  run(0.3);
  expect(HS().s === vals && phase() === "results" && A.actCur().res.won, "the friend sells too: the robbery is won with everything fenced", { s: HS().s, vals, phase: phase() });
  await settle(); await cr.g.end(A.actDef(H.def.id), cr.mctx, true);
  await skip(Math.max(5, H.T.minTime + 5));
  const cur = eng.current();
  const want = pay("low", sum, 0.1, 2);
  expect(cur && cur.phase === "done" && cur.result.total === want && cash(LEAD) - l0 + cash(MATE) - b0 === want && Math.abs((cash(LEAD) - l0) - (cash(MATE) - b0)) <= 1,
    `the server pays once: ($3,000 + $${sum}) x 1.1 scouted x 1.25 crew = $${want}, half each`, { cur: cur && cur.result, lead: cash(LEAD) - l0, mate: cash(MATE) - b0 });
  const again = await call("/api/mission/finish", { token: LEAD.token, mtoken: cur.mtoken, result: { loot: sum } });
  expect(!again.ok, "a second finish with the run's token is refused", again);
  endRun(); eng.clear();
  offline2();
});

await guard("spotted", async () => {
  S_(16 * 60);
  const H = R.houseOf("rob-harlow");
  TW.set_tod(13);
  calm(); atStart(H); toRun();
  await settle(); run(0.1); await settle();
  const guards = D().sq ? D().sq.peds : [];
  expect(phase() === "run" && guards.length === ROBBERY_TIERS.mid.guards && guards.every((p) => Math.abs(p.pos.y - H.origin.y) < 0.1), `Harlow Street: ${guards.length} guards on the floor inside`, guards.length);
  hold(H.door.x, H.door.z, H.T.lockSec);
  // step in front of a guard
  const g = guards[0], fx = g.pos.x + Math.sin(g.heading) * 2.5, fz = g.pos.z + Math.cos(g.heading) * 2.5;
  let spotted = false;
  for (let i = 0; i < 8 * 60 && !spotted; i++) { const p = guards[0]; stand(p.pos.x + Math.sin(p.heading) * 2.2, p.pos.z + Math.cos(p.heading) * 2.2, 1 / 60); heal(); spotted = HS().al === 3; }
  expect(spotted && HS().pt >= 60 && HS().pt <= 90 && guards.every((p) => p.mgAlert), "a guard who sees you fills the meter: it goes loud, the police are 60-90 s out, the guards turn on you", { al: HS().al, pt: HS().pt, fx, fz });
  // walk out of the job: no pay, no cooldown
  A.actKey("quit"); run(0.5); await settle(); await settle();
  const st = await call("/api/mission/status", { token: LEAD.token });
  expect(!A.actCur() && P.player.pos.y < H.origin.y - 50 && !st.active && !(st.cooldowns || {})["rob-harlow"], "leaving mid-job puts you back on the street: the job fails (no pay, no cooldown)", { y: P.player.pos.y, active: st.active });
  eng.clear();
});

await guard("loud at night", async () => {
  const H = R.houseOf("rob-sable");
  TW.set_tod(23);
  const l0 = cash(LEAD);
  calm(); atStart(H); toRun();
  await settle(); run(0.1); await settle();
  expect(phase() === "run" && eng.current() && eng.current().id === "rob-sable" && HS().n === 1, "Sable Court at 23:00: reserved, a night job");
  const guards = D().sq.peds;
  expect(guards.length === ROBBERY_TIERS.high.guards - 1, `fewer people home at night: ${guards.length} guards`, guards.length);
  heal();
  stand(H.door.x, H.door.z, 0.05); A.actKey("race"); run(0.2);
  expect(D().in && HS().door === 2 && HS().al === 3 && HS().pt >= 60 && HS().pt <= 90, "ENTER kicks the door in: loud at once, the police 60-90 s out", { al: HS().al, pt: HS().pt });
  const hp0 = CB.pl.hp;
  let fired = 0;
  for (let i = 0; i < 6 * 60; i++) { run(1 / 60); fired = guards.reduce((s, p) => s + (p.mgFired || 0), 0); if (fired && CB.pl.hp < hp0) break; }
  expect(fired > 0, "the guards fight back (they shoot)", { fired, hp: CB.pl.hp });
  for (const p of guards) p.hp = 0;   // (the crew deals with them)
  heal(); run(0.5);
  const items = T_.itemsOf(H), safeK = items.findIndex((it) => it.kind === "safe");
  // straight to the safe: no code, so the drill
  const [sx, sz] = by(H, items[safeK]); stand(sx, sz, 0.05); use();
  stand(sx, sz, H.T.drillSec - 1);
  expect(HS().tk[safeK] === "0", `the drill takes ${H.T.drillSec} s`);
  stand(sx, sz, 1.5); heal();
  const gold = items.findIndex((it) => it.what === "gold"), [gx, gz] = by(H, items[gold]); hold(gx, gz, 0.6);
  expect(HS().tk[safeK] === "1" && HS().c === items[safeK].value && HS().cy.me1 === undefined && HS().cy.me && HS().cy.me.includes(gold), "the safe drilled open; the gold carried", HS());
  const pt = HS().pt;
  const di = T_.doorIn(H); hold(di.x, di.z, 0);
  expect(!D().in && LW.law.stars === 0 && !HS().pol, "out before the police: no stars yet");
  run(pt + 1.5);
  expect(HS().pol === 1 && LW.law.stars === ROB2(), "the police arrive: 2 stars", { pol: HS().pol, stars: LW.law.stars });
  expect(HS().st === "escape", "lose the cops before the fence");
  calm(); run(0.5);
  expect(HS().st === "fence", "the stars lost: off to the fence with the gold", HS().st);
  A.actKey("race"); run(0.4);
  expect(phase() === "results" && A.actCur().res.won && HS().loot === items[safeK].value, "the leader cashes out early (ENTER): cash only, the gold left unsold", { loot: HS().loot });
  await settle(); await skip(H.T.minTime + 5);
  const cur = eng.current();
  const want = pay("high", items[safeK].value, 0.2);
  expect(cur && cur.phase === "done" && cur.result.total === want && cash(LEAD) === l0 + want, `paid with the night bonus: ($12,000 + $${items[safeK].value}) x 1.2 = $${want}`, { cur: cur && cur.result, paid: cash(LEAD) - l0 });
  endRun(); eng.clear();
  TW.set_tod(13);
  const again = await call("/api/mission/start", { token: LEAD.token, id: "rob-sable" });
  expect(!again.ok && /Back in|again in/.test(again.error), "Sable Court can't be robbed again straight away", again);
  expect(apiCalls("/api/prize") === 0, "no prize asked for (robberies pay as missions)");
});
function ROB2() { return R.ROB.stars; }

console.log(fails ? `\n${fails} check(s) failed` : "\ncheck:robbery passed");
process.exit(fails ? 1 : 0);
