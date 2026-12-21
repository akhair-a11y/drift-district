// Online plan 40.6 (A-objectives, the minigames): every minigame, side job, street event, heist prep, the heist
// finales, the street race and the DD Arena match show their own objective steps (headless, real game code):
//  - objAudit() lists none of their ids (no made-up step left);
//  - each one, started for real (solo: its place, the countdown, the run), shows its title and its first step, and
//    its target where that step has one; moving its own state on (the host's state, as the game would) ticks the
//    tracker to step 2 or further; then the pass card (a win) or the fail card (quitting) shows;
//  - the side jobs, the bounty board and the heist preps no longer use the player's own purple waypoint as their
//    guide (the tracker's target is it): a waypoint the player set stays where it was.
// Exit code 1 on any failure.   npm run check:objectivesmg
import { bootGame } from "./headless.mjs";

const T0 = performance.now();
const m = await bootGame();
const { ui } = await import("../src/game/ctx.js");
const O = await import("../src/game/objectives.js");
const A = await import("../src/game/activity.js");
const AP = await import("../src/game/activity-places.js");
const WPm = await import("../src/game/waypoint.js");
const V = m["04"], P = m["05"], LW = m["11"], LL = m["14"], CB = m["18"], S = m["35"], WR = m["38"];
let fails = 0;
const fail = (msg) => { fails++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
const expect = (c, msg, info) => { if (c) ok(msg); else fail(msg + (info !== undefined ? "  " + JSON.stringify(info).slice(0, 400) : "")); };
const guard = async (name, fn) => { try { await fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };

// DOM stand-ins for the tracker's panel and cards
const el = () => { let h = ""; return { style: {}, dataset: {}, textContent: "", get innerHTML() { return h; }, set innerHTML(v) { h = v; } }; };
ui.objRef = { current: el() }; ui.objCardRef = { current: el() }; ui.objEndRef = { current: el() };
ui.actHudRef = { current: el() }; ui.msgRef = { current: el() }; ui.actBigRef = { current: el() }; ui.actResRef = { current: el() };
const shown = (r) => (r.current.style.display === "block" ? r.current.innerHTML.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() : "");
let t = 0;
const calm = () => { CB.pl.hp = 100; LW.law.stars = 0; LW.law.heat = 0; LL.clearPolice(); };
const run = (sec, keepStars = false) => { for (let i = 0; i < Math.max(1, Math.round(sec * 60)); i++) { t += 1 / 60; S.step(1 / 60, t); if (!keepStars) calm(); else CB.pl.hp = 100; } };
const st = () => O.objState();
A.ACT_CFG.count = 0.4;   // a short countdown (the checks only)
run(0.5);

// the minigames and the mission packs register a moment after start-up
for (let i = 0, n = -1; i < 60; i++) { run(0.02); await new Promise((r) => setTimeout(r, 50)); if (A.ACT_DEFS.length === n && i > 10) break; n = A.ACT_DEFS.length; }
const MINE = ["bounty", "casino", "deathmatch", "heist", "vault-meridian", "dock-consignment", "heli-skyline", "heli-hop", "heli-ringroad", "holdout", "holdout-endless",
  "manhunt", "sumo", "drag", "obstacle", "pvr", "range", "royale", "tankbattle", "vip", "zombies", "zombies-endless",
  "sj-taxi", "sj-ambulance", "sj-fire", "sj-vigilante", "getaway-casino", "getaway-bank",
  "sev-mugging", "sev-shootout", "sev-van", "sev-carjack", "sev-chase", "sev-rare",
  "prep-vault-van", "prep-vault-card", "prep-vault-scout", "prep-dock-truck", "prep-dock-manifest"];

/* ---- 1. the audit: none of these is left with a made-up step ---- */
await guard("audit", () => {
  const a = O.objAudit(), left = MINE.filter((id) => a.ids.includes(id)), missing = MINE.filter((id) => !A.actDef(id));
  expect(!left.length && !missing.length, `objAudit(): none of the ${MINE.length} minigames, side jobs, street events, preps and finales shows a made-up step`, { left, missing });
  const bad = [];
  for (const id of MINE) {
    const d = A.actDef(id), o = d && A.actObjectives(d, null);
    if (!o || o.defaults || !o.steps.length || o.steps.some((s) => !s.text || s.text.length > 44)) bad.push(id);
  }
  expect(!bad.length, "each has real steps with short texts (44 characters at most), even before a run's numbers are known", bad);
});

// ---------------------------------------------------------------- starting one for real
const putAt = (x, z) => { A.dismountNow(x, z, 0); run(0.05); };
function inCar(x, z) {
  const v = V.ownCar;
  if (!V.vehicles.includes(v)) V.vehicles.push(v);
  v.wreck = false; v.health = 100; v.pos.set(x, 0, z); v.vel.set(0, 0, 0); v.group.position.copy(v.pos);
  A.seatNow(v); run(0.1);
}
// start activity id at its place (solo), through the countdown into the run; returns its run or null
function start(id, how = "foot") {
  const d = A.actDef(id);
  if (!d) { fail(`${id}: not registered`); return null; }
  if (A.actCur()) { A.leave(""); run(0.2); }
  O.objClear();
  const p = AP.place(d.place || d.id) || null;
  if (how === "event") { /* already at the live event's spot */ } else if (!p) { fail(`${id}: no place`); return null; }
  else if (how === "car") inCar(p.x, p.z); else putAt(p.x, p.z);
  if (how === "event") A.open(d); else {
    if (A.zoneHere() !== d) { fail(`${id}: standing at its place didn't put me in its start zone`); return null; }
    A.actKey("race");
  }
  for (let k = 0; k < 120 && A.actCur() && A.actCur().phase === "lobby"; k++) run(0.05);
  const c = A.actCur();
  if (!c || c.def !== d) { fail(`${id}: didn't start (${A.cantStart(d) || "?"}; ${c ? c.def.id + " " + c.phase : "nothing running"}; ${ui.msgRef.current.textContent})`); return null; }
  return c;
}
// the first step at the countdown, then into the run
function firstStep(c, id) {
  const s = st(), o = A.actObjectives(c.def, c.ctx);
  const good = s.on && s.src === "activity" && s.title === o.title && s.cur === 0 && s.steps[0].text === o.steps[0].text && !s.defaults;
  for (let k = 0; k < 80 && c.phase === "count"; k++) run(0.05);
  run(0.15);
  return { good, text: o.steps[0].text, title: o.title, hasAt: o.steps[0].at != null };
}
const quitCard = (id) => {
  A.actKey("quit"); run(0.2);
  const e = shown(ui.objEndRef);
  if (A.actCur()) { A.leave(""); run(0.1); }
  return /FAILED/.test(e) ? e : "";
};
const passCard = () => {
  for (let k = 0; k < 40 && A.actCur() && A.actCur().phase === "run"; k++) run(0.05);
  const e = shown(ui.objEndRef);
  if (A.actCur()) { A.leave(""); run(0.1); }
  return e;
};
// a generic minigame run: first step (and its target), advance(c) moves the game's own state on, then the end
const rows = [];
async function scripted(id, { how = "foot", advance, want = 1, end = "quit", needTarget = true, extra } = {}) {
  await guard(id, () => {
    const c = start(id, how);
    if (!c) return;
    const f = firstStep(c, id);
    if (!f.good) fail(`${id}: the countdown didn't show its own title and first step (${JSON.stringify({ title: st().title, s: st().steps.map((s) => s.text) })})`);
    const s0 = st();
    if (needTarget && f.hasAt && s0.cur === 0 && !s0.target) fail(`${id}: its first step has no target on the map ("${f.text}")`);
    advance(c, c.ctx, c.ctx.data);
    run(0.25);
    const s1 = st();
    if (!(s1.on && s1.cur >= want)) fail(`${id}: the tracker didn't move on to step ${want + 1} (at ${s1.cur + 1}: "${s1.steps[s1.cur] && s1.steps[s1.cur].text}")`);
    if (extra) extra(c, s1);
    const step2 = s1.steps[s1.cur] ? s1.steps[s1.cur].text : "";
    let card = "";
    if (end === "quit") card = quitCard(id);
    else { end(c, c.ctx, c.ctx.data); card = passCard(); }
    if (!card) fail(`${id}: no pass or fail card at the end`);
    rows.push({ id, first: f.text, at: s1.cur + 1, step: step2, target: !!s0.target, card });
  });
}

/* ---- 2. the minigames ---- */
const BT = await import("../src/game/mg-bounty.js");
await scripted("bounty", {
  advance: (c, ctx, D) => { D.st = BT.ST.chase; run(0.1); D.st = BT.ST.down; },
  want: 2,
  extra: (c, s) => { if (!s.markers.some((q) => q.kind === "target")) fail("bounty: the mark isn't marked once spotted"); },
  end: (c, ctx, D) => { D.paid = [[0, 2000, 1]]; D.st = BT.ST.over; },
});
await scripted("deathmatch", {
  advance: (c, ctx, D) => { D.r = 2; },
  extra: (c, s) => { if (!s.markers.some((q) => q.kind === "pickup")) fail("deathmatch: the pickups aren't marked"); },
});
await scripted("heist", {
  advance: (c, ctx, D) => { D.S.stage = 1; D.S.drill = 0.5; run(0.1); if (st().steps[1].have !== 50) fail("heist: the drill's progress isn't on its step"); D.S.stage = 2; },
  want: 2,
  extra: (c, s) => { if (s.markers.filter((q) => q.kind === "pickup").length !== 6 || !s.markers.some((q) => q.kind === "dropoff")) fail("heist: the bags and the safe spot aren't marked"); },
  end: (c, ctx, D) => { D.S.bags = D.S.bags.map(() => 100); },
});
const HE = await import("../src/game/mg-heist.js");
await scripted("vault-meridian", {
  advance: (c, ctx, D) => { D.S.st = HE.__finTest.FS.drill; run(0.1); D.S.drill = 1; },
  want: 2,
  extra: (c, s) => { if (!s.markers.some((q) => q.kind === "target")) fail("vault-meridian: the guards aren't marked once the vault opens"); },
});
await scripted("dock-consignment", { advance: (c, ctx, D) => { D.S.st = HE.__finTest.FS.drill; } });
await scripted("heli-skyline", { how: "car", advance: (c, ctx, D) => { D.k = D.rings.length - 1; } });
await scripted("holdout", { advance: (c, ctx, D) => { D.st = "wave"; D.w = 1; D.t = 0; D.toSpawn = 4; }, extra: (c, s) => { if (!(s.steps[1].count > 0)) fail("holdout: the wave's size isn't its progress"); } });
await scripted("holdout-endless", { advance: (c, ctx, D) => { D.st = "wave"; D.w = 1; D.t = 0; } });
await scripted("manhunt", { advance: (c) => { c.startT -= 61; } });
await scripted("drag", {
  advance: (c, ctx, D) => { D.mine.pos.x += 40; },
  extra: (c, s) => { if (!s.target) fail("drag: the line isn't the target"); },
  end: (c, ctx, D) => { D.mine.pos.x = 205; D.mine.motorHold = false; D.mine.vel.set(30, 0, 0); if (D.bot) D.bot.time = 99; },
});
await scripted("obstacle", { advance: (c, ctx, D) => { D.R.cp = 1; } });
await scripted("pvr", {
  how: "car",
  advance: (c, ctx, D) => { D.got = true; },
  extra: (c, s) => { const D = c.ctx.data; if (!s.target || Math.hypot(s.target[0] - D.escP.x, s.target[1] - D.escP.z) > 1) fail("pvr: the escape point isn't the target once you have the goods"); },
  end: (c, ctx, D) => { if (D.marked) A.seatNow(D.marked); V.car.pos.set(D.escP.x, V.car.pos.y, D.escP.z); V.car.vel.set(0, 0, 0); },
});
await scripted("range", {
  advance: (c, ctx, D) => { D.hits = 1; D.shots = 1; D.points = 10; },
  extra: (c, s) => { if (!s.markers.some((q) => q.kind === "target")) fail("range: the lit board isn't marked"); },
  end: (c, ctx, D) => { D.points = D.goal; c.startT -= 60; },
});
await scripted("royale", {
  advance: (c, ctx, D) => { c.startT -= 70; },
  extra: (c, s) => { if (!s.markers.length) fail("royale: the crates aren't marked"); },
});
await scripted("tankbattle", { how: "car", advance: (c, ctx, D) => { D.kills = 1; }, end: (c, ctx, D) => { D.kills = 3; } });
await scripted("vip", { advance: (c, ctx, D) => { D.st = "wave"; D.w = 1; D.t = 0; }, extra: (c, s) => { if (!s.markers.some((q) => q.kind === "defend")) fail("vip: the VIP isn't marked"); } });
await scripted("zombies", { advance: (c, ctx, D) => { D.st = "wave"; D.w = 1; D.t = 0; } });
await scripted("zombies-endless", { advance: (c, ctx, D) => { D.st = "rest"; D.w = 1; D.t = 5; }, want: 2 });
// car sumo needs two players: its steps on a stand-in run (the real step code)
await guard("sumo", () => {
  const d = A.actDef("sumo");
  let peers = [{ gone: false, done: 0 }];
  const ctx = { sid: "chk", data: { mine: { out: false, wreck: false, vel: { set() {} } } }, members: ["me", "p2"], t: 1, peers: () => peers, setScore() {}, hud() {}, finish() {}, lose() {} };
  O.objBegin({ id: "a:sumo:chk", title: d.name, steps: A.actObjectives(d, ctx).steps });
  d.step(1 / 60, ctx); run(0.05);
  const a = st().cur;
  peers = []; d.step(1 / 60, ctx); run(0.05);
  const s1 = st();
  expect(a === 0 && s1.cur === 1 && s1.steps[0].done, "sumo: push them off, then last car on (the stand-in run ticks the steps)", s1.steps);
  O.objEnd({ pass: true }); run(0.05);
  rows.push({ id: "sumo", first: s1.steps[0].text, at: s1.cur + 1, step: s1.steps[1].text, target: false, card: shown(ui.objEndRef) + " (stand-in)" });
  O.objClear();
});
// the casino: a table's steps (no title or end card: private play)
await guard("casino", () => {
  const d = A.actDef("casino");
  if (!d) { ok("casino: not on this map"); return; }
  const p = AP.place("casino");
  putAt(p.x + 5, p.z + 2);
  A.actKey("race"); run(0.3);
  const s0 = st();
  A.actKey("race"); run(0.3);
  const D = A.actCur() && A.actCur().data;
  if (D && !D.playing) { Object.assign(D, { playing: true, hand: [0, 4], dealer: [12, 6], deck: [2, 3, 4] }); run(0.1); }
  const s1 = st();
  A.actKey("quit"); run(0.3);
  expect(s0.on && s0.title === "AURORA CASINO" && /Deal a hand/.test(s0.steps[0].text) && s1.cur === 1 && /hit/.test(s1.steps[1].text) && !st().on && !shown(ui.objEndRef),
    "casino: deal, then hit or stand at the table; leaving clears it (no card at a table)", { s0: s0.steps.map((s) => s.text), cur: s1.cur });
  rows.push({ id: "casino", first: s0.steps[0].text, at: s1.cur + 1, step: s1.steps[s1.cur] && s1.steps[s1.cur].text, target: false, card: "(none: a table)" });
});

/* ---- 3. side jobs ---- */
const SJm = await import("../src/game/missions/side-jobs.js");
// the player's own waypoint stays theirs while a job runs
const myWp = () => [WPm.WP.on, Math.round(WPm.WP.x), Math.round(WPm.WP.z)].join(",");
await guard("waypoint", () => {
  const p = AP.place("sj-taxi");
  if (!p) return;
  WPm.setWaypoint(p.x + 300, p.z - 200);
});
const wp0 = myWp();
await scripted("sj-taxi", { how: "car", advance: (c, ctx, D) => { D.ph = "ride"; }, extra: (c, s) => { const P2 = c.ctx.data.P2; if (!s.target || Math.hypot(s.target[0] - P2.x, s.target[1] - P2.z) > 1) fail("sj-taxi: the fare's stop isn't the target"); } });
await scripted("sj-ambulance", { how: "car", advance: (c, ctx, D) => { D.ph = "back"; }, want: 2 });
await scripted("sj-fire", {
  how: "car",
  advance: (c, ctx, D) => { const f = D.fires[0]; V.car.pos.set(f.x + 6, V.car.pos.y, f.z); V.car.vel.set(0, 0, 0); },
  extra: (c, s) => { if (!s.markers.some((q) => q.label === "FIRE")) fail("sj-fire: the fires aren't marked"); },
  end: (c, ctx, D) => { for (const f of D.fires) f.hp = 0; },
});
await scripted("sj-vigilante", { how: "car", advance: (c, ctx, D) => { D.seen = 1; }, end: (c, ctx, D) => { D.sus.health = 0; } });
await scripted("getaway-casino", { how: "car", advance: (c, ctx, D) => { D.outAt = 0; }, extra: (c, s) => { if (!(s.timer > 0 && s.timer <= 25.5)) fail("getaway: the crew's window isn't the timer while they wait"); } });
await scripted("getaway-bank", { how: "car", advance: (c, ctx, D) => { D.cv = V.car; D.aboard = 3; D.ph = "drop"; }, want: 3 });
expect(myWp() === wp0, "the side jobs leave the player's own waypoint where they set it (the tracker shows the job's way)", { before: wp0, after: myWp() });

/* ---- 4. street events ---- */
const SEm = await import("../src/game/missions/street-events.js");
for (const [k, how, advance, want] of [
  ["mugging", "foot", null, 1], ["shootout", "foot", null, 1], ["van", "foot", (c, ctx, D) => { D.st = "grab"; D.grab = 1; }, 2],
  ["carjack", "car", (c, ctx, D) => { D.seen = 1; }, 1], ["chase", "car", (c, ctx, D) => { D.seen = 1; }, 1],
  ["rare", "foot", (c, ctx, D) => { A.seatNow(D.rare); }, 1],
]) {
  await guard("sev-" + k, async () => {
    if (A.actCur()) { A.leave(""); run(0.2); }
    const f = P.player.pos;
    let seed = 7919 * (1 + ["mugging", "shootout", "van", "carjack", "chase", "rare"].indexOf(k));
    const ev = SEm.spawnEvent(k, [f.x, f.z], () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; });
    if (!ev) { fail(`sev-${k}: no event spot`); return; }
    if (how === "car") inCar(ev.x, ev.z); else putAt(ev.x, ev.z);
    await scripted("sev-" + k, { how: "event", advance: advance || (() => {}), want });
  });
}

/* ---- 5. heist preps ---- */
for (const [id, advance, want] of [
  ["prep-vault-van", (c, ctx, D) => { D.S.took = 1; }, 1],
  ["prep-vault-card", (c, ctx, D) => { D.S.holder = 0; D.S.took = 1; }, 1],
  ["prep-vault-scout", (c, ctx, D) => { D.S.h[0] = 999; }, 1],
  ["prep-dock-truck", (c, ctx, D) => { D.S.took = 1; }, 1],
  ["prep-dock-manifest", (c, ctx, D) => { D.S.holder = 0; D.S.took = 1; }, 1],
]) await scripted(id, { advance, want });
expect(myWp() === wp0, "the preps leave the player's own waypoint alone too", { before: wp0, after: myWp() });

/* ---- 6. the street race (not an activity: begun by the race itself) ---- */
await guard("race", () => {
  if (A.actCur()) { A.leave(""); run(0.2); }
  const RC = m["26"], RF = m["28"];
  const v = V.ownCar;
  V.set_car(v); P.session.mode = "drive";
  if (!V.vehicles.includes(v)) V.vehicles.push(v);
  v.pos.set(RC.RACE.ring.x, 0, RC.RACE.ring.z); v.vel.set(0, 0, 0); v.heading = -Math.PI / 2; v.group.position.copy(v.pos);
  run(0.1);
  RF.raceKey("start");
  for (let k = 0; k < 900 && !(RC.race && RC.race.phase === "count"); k++) { run(1 / 60); if (k === 150 && RC.race && RC.race.phase === "lobby") RF.raceKey("race"); }
  run(0.1);
  const s0 = st(), laps = RC.race ? RC.race.laps : 0;
  const TR = m["27"], nCp = TR.TRK.cpIdx.length;
  if (RC.race) RC.race.prog = nCp + 2;
  if (RC.race) RC.race.goAt = RC.rtNow();   // (the race's countdown runs on the real clock: skip it)
  for (let k = 0; k < 120 && RC.race && RC.race.phase === "count"; k++) run(1 / 60);
  if (RC.race) RC.race.prog = Math.max(RC.race.prog, nCp + 2);
  run(1 / 60);
  const s1 = st();
  RF.raceLeave(""); run(0.1);
  const e = shown(ui.objEndRef);
  expect(s0.on && s0.subtitle === "STREET RACE" && /Lap 1 of/.test(s0.steps[0].text) && s0.steps.length === laps && s0.target && s0.steps[0].count === nCp,
    `street race: one step a lap ("${s0.steps[0] && s0.steps[0].text}", ${nCp} checkpoints each), the next checkpoint is the target`, { s: s0.steps.map((s) => s.text), target: s0.target });
  expect(s1.cur === 1 && s1.steps[1].have >= 1 && /FAILED/.test(e), `street race: into lap 2 the step ticks ("${s1.steps[1] && s1.steps[1].text}" ${s1.steps[1] && s1.steps[1].have}/${nCp}); leaving shows the fail card`, { cur: s1.cur, e });
  rows.push({ id: "street race", first: s0.steps[0] && s0.steps[0].text, at: s1.cur + 1, step: s1.steps[s1.cur] && s1.steps[s1.cur].text, target: !!s0.target, card: e });
  for (let k = 0; k < 600 && RC.race; k++) run(1 / 60);
});

/* ---- 7. the DD Arena match (not an activity either) ---- */
await guard("wrestling", () => {
  if (!WR.wrestlers || !WR.wrestlers.length) { ok("wrestling: no arena on this map"); return; }
  if (P.session.mode !== "foot") { A.dismountNow(P.player.pos.x, P.player.pos.z, 0); run(0.1); }
  const w = WR.wrestlers[0], keys = m["06"].keys;
  P.player.pos.set(w.x + 1.1, 0, w.z); P.player.vel.set(0, 0, 0); P.player.heading = -Math.PI / 2;
  run(0.05);
  if (!WR.arenaKey("KeyE", keys)) { fail("wrestling: E next to a wrestler didn't start a match"); return; }
  run(0.05);
  const s0 = st();
  WR.pickStyle("viper");
  for (let k = 0; k < 200 && WR.match && WR.match.phase !== "fight"; k++) run(1 / 60);
  run(0.05);
  const s1 = st();
  WR.match.b.st = "down"; WR.match.b.down = 5; run(0.05);
  const s2 = st();
  WR.match.phase = "end"; WR.match.t = 0; WR.match.winner = "a"; run(0.1);
  const e = shown(ui.objEndRef);
  for (let k = 0; k < 400 && WR.match; k++) run(1 / 60);
  expect(s0.on && s0.title === "DD ARENA" && /Pick your style/.test(s0.steps[0].text) && s1.cur === 1 && s2.cur === 2 && /YOU WIN/.test(e),
    "wrestling: pick a style, wear them down, the pin; the win card", { s0: s0.steps.map((s) => s.text), c1: s1.cur, c2: s2.cur, e });
  rows.push({ id: "dd arena", first: s0.steps[0] && s0.steps[0].text, at: s2.cur + 1, step: s2.steps[s2.cur] && s2.steps[s2.cur].text, target: false, card: e });
});

/* ---- summary ---- */
const okRows = rows.filter((r) => r.card);
expect(okRows.length >= 39, `${okRows.length} runs: first step shown, ticked on, then a pass or fail card`);
for (const r of rows) console.log(`       ${r.id}: "${r.first}" → step ${r.at} "${r.step}"${r.target ? " (target)" : ""} · ${String(r.card).slice(0, 40)}`);
console.log(`(${((performance.now() - T0) / 1000).toFixed(1)} s)`);
console.log(fails ? `\n${fails} minigame objective check(s) failed` : "\nall minigame objective checks passed");
process.exit(fails ? 1 : 0);
