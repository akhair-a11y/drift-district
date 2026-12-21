// Online plan 40.6: the jobs' own objective steps (A-objectives, the job files), headless, real game code, as a guest:
//  - objAudit() lists none of the job files' activities (robbery, holdup, assassination, export, armored truck, jewelry
//    and bank, courier, smuggling, cargo drop, lab raid, turf, prison break, convoy, hostage, base raid): each has its
//    own `objectives`, every step has a text (40 characters at most), and the list reads before a run too;
//  - every house shows the same eight robbery steps with its own targets (the window, the door, the alarm panel);
//  - one run per job file: the tracker shows the job's first step and its target, ticks to the next steps as the job
//    moves on (scripted, or the job's state fast-forwarded), and the end card shows (a full run to the pass card for
//    the robbery, the holdup, the contract, the export and the courier; leaving for the rest: "FAILED · You left");
//  - the job files never touch the player's own purple waypoint; a minigame job taken on the board shows the way to
//    its start as the yellow objective target, and leaves the purple waypoint alone.
// Exit code 1 on any failure.   npm run check:objectivesjobs
import { readFileSync } from "node:fs";
import { bootGame } from "./headless.mjs";

const T0 = Date.now();
const m = await bootGame();
const { ui } = await import("../src/game/ctx.js");
const O = await import("../src/game/objectives.js");
const A = await import("../src/game/activity.js");
const AP = await import("../src/game/activity-places.js");
const WPm = await import("../src/game/waypoint.js");
const MC = await import("../src/game/missions/catalogue.js");
const { NEWMAP } = await import("../src/game/map-mode.js");
const { EXPORT_ORDERS } = await import("../src/game/missions/data/pack1.js");
const P = m["05"], V = m["04"], T7 = m["07"], LW = m["11"], LL = m["14"], CB = m["18"], S = m["35"];
let fails = 0;
const fail = (msg) => { fails++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
const expect = (c, msg, info) => { if (c) ok(msg); else fail(msg + (info !== undefined ? "  " + JSON.stringify(info).slice(0, 400) : "")); };
const guard = async (name, fn) => { try { await fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };

const el = () => { let h = ""; return { style: {}, dataset: {}, textContent: "", get innerHTML() { return h; }, set innerHTML(v) { h = v; } }; };
ui.objRef = { current: el() }; ui.objCardRef = { current: el() }; ui.objEndRef = { current: el() };
ui.actHudRef = { current: el() }; ui.actBigRef = { current: el() }; ui.actResRef = { current: el() };
const shown = (r) => (r.current.style.display === "block" ? r.current.innerHTML.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() : "");
let t = 0;
const calm = () => { CB.pl.hp = 100; LW.law.stars = 0; LW.law.heat = 0; LW.law.reports.length = 0; LL.clearPolice(); };
const run = (sec, calmToo = true) => { for (let i = 0; i < Math.max(1, Math.round(sec * 60)); i++) { t += 1 / 60; S.step(1 / 60, t); CB.pl.hp = 100; if (calmToo) calm(); } };
const settle = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
const putAt = (x, z) => { A.dismountNow(x, z, 0); run(0.05); };
const stand = (x, z, sec, h, calmToo = true) => { for (let i = 0; i < Math.max(1, Math.round(sec * 60)); i++) { P.player.pos.x = x; P.player.pos.z = z; P.player.vel.set(0, 0, 0); if (h != null) P.player.heading = h; t += 1 / 60; S.step(1 / 60, t); CB.pl.hp = 100; if (calmToo) calm(); } };
const hold = (x, z, sec) => { stand(x, z, 0.05); A.actKey("use"); if (sec > 0) stand(x, z, Math.max(0.05, sec - 0.1)); run(0.4); };   // (a 0 s use may move you: not pinned after)
const near = (a, b, d = 1.5) => !!(a && b && Math.hypot(a[0] - (b.x ?? b[0]), a[1] - (b.z ?? b[1])) <= d);
const phase = () => (A.actCur() ? A.actCur().phase : "none");
const ctxOf = () => A.actCur().ctx;
const D = () => ctxOf().data;
const st = () => O.objState();
const pistol = () => { if (CB.pl.inv.pistol) CB.pl.inv.pistol.owned = true; CB.pl.wi = CB.WI.pistol; };
// start the activity at its place (as a guest); true once it runs
async function start(id) {
  calm();
  if (A.actCur()) { A.leave(""); run(0.2); }
  if (P.session.mode !== "foot") { A.dismountNow(P.player.pos.x, P.player.pos.z, 0); }
  const p = AP.place(id);
  if (!p) { fail(`${id}: no place`); return false; }
  putAt(p.x, p.z);
  A.actKey("race");
  for (let k = 0; k < 300 && A.actCur() && A.actCur().phase !== "run"; k++) run(0.05);
  await settle(); run(0.1);
  if (phase() !== "run") { fail(`${id}: didn't start (${phase()})`); return false; }
  return true;
}
// the tracker shows this run's steps: the first step current with its target
function first(id, text, target, d = 2) {
  const s = st();
  const okIt = s.on && s.id.startsWith("a:" + id + ":") && s.src === "activity" && s.cur === 0 && s.steps[0].text === text && !s.defaults && (target === undefined || near(s.target, target, d));
  expect(okIt, `${id}: the tracker shows "${s.title}" with its first step "${text}"${target !== undefined ? " and its target" : ""}`, { on: s.on, id: s.id, cur: s.cur, step: s.steps[0] && s.steps[0].text, target: s.target, want: target && [target.x ?? target[0], target.z ?? target[1]] });
  return okIt;
}
// leave mid-run: the fail card
function quit(id) {
  A.actKey("quit"); run(0.2);
  const e = st().end;
  expect(e && !e.pass && /FAILED · You left/.test(shown(ui.objEndRef)), `${id}: leaving shows the fail card ("FAILED · You left")`, shown(ui.objEndRef));
  if (A.actCur()) { A.leave(""); run(0.1); }
  calm(); run(0.2);
}
// a won run: the pass card
function won(id) {
  run(0.3);
  const e = st().end;
  expect(phase() === "results" && e && e.pass && /JOB DONE|COMPLETE|GETAWAY|DELIVERED|DONE/.test(shown(ui.objEndRef)) && st().steps.every((s) => s.done), `${id}: won: every step ticked, the pass card ("${shown(ui.objEndRef)}")`, { phase: phase(), end: shown(ui.objEndRef) });
  for (let i = 0; i < 15 * 60 && A.actCur(); i++) run(1 / 60);
  if (A.actCur()) { A.leave(""); run(0.1); }
  calm(); run(0.2);
}
const seen = (arr) => { const c = st().cur; if (arr[arr.length - 1] !== c) arr.push(c); return c; };

run(1); await settle(); run(0.2); await settle(); run(0.2);   // (the mission packs load a moment after start-up)
for (let i = 0, n = -1; i < 60; i++) { run(0.02); await new Promise((r) => setTimeout(r, 30)); if (A.ACT_DEFS.length === n && i > 10) break; n = A.ACT_DEFS.length; }
if (!NEWMAP) { console.log("the jobs are on the redeveloped map only: nothing more to check here"); process.exit(0); }

const FILES = ["robbery", "holdup", "assassination", "export", "armored-truck", "jewelry-bank", "courier", "smuggle", "cargo-drop", "lab-raid", "turf", "rescue", "convoy", "hostage", "base-raid"];
// my own purple waypoint, set before the runs: no job file may move or clear it
const home = [P.player.pos.x, P.player.pos.z];
WPm.setWaypoint(home[0] + 333, home[1] - 222);
const wp0 = { x: WPm.WP.x, z: WPm.WP.z };

/* ---- 1. the audit and the lists ---- */
await guard("audit", () => {
  const a = O.objAudit(), mineLeft = Object.keys(a.byFile).filter((f) => FILES.some((n) => f === "missions/" + n + ".js"));
  expect(!mineLeft.length, `objAudit(): none of the ${FILES.length} job files lists an activity with only a made-up step (${a.defaults} of ${a.total} left elsewhere)`, mineLeft.map((f) => [f, a.byFile[f]]));
  const defs = A.ACT_DEFS.filter((d) => FILES.some((n) => d.srcFile === "missions/" + n + ".js"));
  const bad = [];
  for (const d of defs) {
    const o = A.actObjectives(d, null);
    if (o.defaults || !o.steps.length || o.steps.some((s) => !s.text || s.text.length > 40)) bad.push([d.id, o.steps.map((s) => s.text)]);
  }
  expect(defs.length >= 50 && !bad.length, `${defs.length} job activities: their own steps (read before a run too), every text 40 characters at most`, bad);
  const src = FILES.map((n) => readFileSync(`src/game/missions/${n}.js`, "utf8"));
  const uses = FILES.filter((n, i) => /setWaypoint\(|clearWaypoint\(|gps\(D, |gpsTo\(D, /.test(src[i].replace(/export function gps(To)?\([^]*?\n}\n/g, "")));
  expect(!uses.length, "the job files no longer use the purple waypoint as the job's guide (the steps' targets are the yellow route)", uses);
});

/* ---- 2. robbery: the same eight steps at every house, a full run (low tier, nobody home) ---- */
const RB = await import("../src/game/missions/robbery.js");
await guard("robbery", async () => {
  const defs = RB.ROB_DEFS;
  const lists = defs.map((d) => ({ id: d.id, o: A.actObjectives(d, null), H: RB.houseOf(d.id) }));
  const same = lists.every(({ o }) => o.steps.map((s) => s.id).join() === RB.ROB_STEPS.join());
  const tg = lists.every(({ o, H }) => H && near(o.steps[0].at, H.win, 0.01) && near(o.steps[1].at, H.door, 0.01) && near(o.steps[2].at, RB.__test.panelAt(H), 0.01));
  expect(defs.length === 24 && same && tg, `all ${defs.length} houses: the same eight steps (${RB.ROB_STEPS.join(" > ")}), each with its own window, door and alarm panel`);
  const id = "rob-linden", H = RB.houseOf(id), order = [];
  if (!(await start(id))) return;
  first(id, "Look in the side window (optional)", H.win);
  hold(H.door.x, H.door.z, H.T.lockSec);
  seen(order);
  expect(D().in && st().cur === 2 && near(st().target, RB.__test.panelAt(H)) && st().markers.some((q) => q.label === "Alarm panel"), `${id}: picked the lock and in: "Cut the alarm panel" (its target and marker); the window and the door ticked`, { cur: st().cur, in: D().in });
  const pa = RB.__test.panelAt(H); hold(pa.x, pa.z, 2);
  seen(order);
  const s3 = st();
  expect(s3.cur === 3 && s3.steps[3].count > 0 && s3.steps[3].have === 0 && s3.target && s3.markers.some((q) => q.kind === "pickup") && s3.markers.some((q) => q.label === "Safe"), `${id}: the panel cut: "Search the house" ${s3.steps[3].have}/${s3.steps[3].count}, the nearest drawer its target, markers over what's left and the safe`, s3.steps[3]);
  const ctx = ctxOf(), items = RB.__test.itemsOf(H);
  items.forEach((it, i) => { if (it.kind !== "safe") RB.__test.apply(ctx, H, "take", i, ctx.me); });
  run(0.1); seen(order);
  expect(st().cur === 4 && st().steps[3].done && near(st().target, items.find((it) => it.kind === "safe")), `${id}: searched: "Open the safe" (its target)`, st().cur);
  RB.__test.apply(ctx, H, "take", items.findIndex((it) => it.kind === "safe"), ctx.me); run(0.1); seen(order);
  expect(st().cur === 5 && near(st().target, RB.__test.doorIn(H)), `${id}: the safe open: "Get out of the house" (the door inside)`, st().cur);
  const di = RB.__test.doorIn(H); hold(di.x, di.z, 0); run(0.3); seen(order);
  const fs = (await import("../src/game/fence.js")).fenceSpot();
  expect(st().cur === 7 && near(st().target, fs) && st().route.length >= 2 && st().markers.some((q) => q.label === "Fence"), `${id}: out with the valuables, no stars: "Sell the valuables at the fence" with the yellow route there`, { cur: st().cur, st: D().S.st });
  putAt(fs.x, fs.z); run(0.5); seen(order);
  expect(order.join() === "2,3,4,5,7", `${id}: the steps in order (${order.join(" > ")})`);
  won(id);
});

/* ---- 3. holdup: a full run ---- */
const HU = await import("../src/game/missions/holdup.js");
await guard("holdup", async () => {
  const id = "hold-arcade", H = HU.storeOf(id);
  if (!(await start(id))) return;
  first(id, "Go into the store", H.door);
  D().S.fightAt = 0;
  hold(H.door.x, H.door.z, 0);
  const c = HU.__test.clerkAt(H), sp = HU.__test.counterUse(H);
  expect(D().in && st().cur === 1 && near(st().target, c, 2) && st().markers.some((q) => q.label === "Clerk"), `${id}: inside: "Hold up the clerk" (the clerk its target and marker)`, st().cur);
  pistol();
  stand(sp.x, sp.z, 3, Math.atan2(c.x - sp.x, c.z - sp.z), false);
  expect(st().cur === 1 && st().steps[1].have > 0 && st().steps[1].count === H.def.till, `${id}: covering the clerk: the bag fills on the step (${st().steps[1].have}/${st().steps[1].count})`);
  stand(sp.x, sp.z, H.def.fillSec, Math.atan2(c.x - sp.x, c.z - sp.z), false);
  expect(st().cur === 3 && near(st().target, HU.__test.doorIn(H)), `${id}: the bag handed over: "Get out of the store"`, st().cur);
  const di = HU.__test.doorIn(H); stand(di.x, di.z, 0.05, null, false); A.actKey("use"); stand(di.x, di.z, 0.3, null, false);
  expect(st().cur === 4 && LW.law.stars > 0, `${id}: out with the silent alarm's stars: "Lose the cops"`, { cur: st().cur, stars: LW.law.stars });
  calm(); run(0.4);
  won(id);
});

/* ---- 4. assassination: a full run (the kill fast-forwarded) ---- */
const AS = await import("../src/game/missions/assassination.js");
await guard("assassination", async () => {
  const id = "hit-ledger", c = (await import("../src/game/missions/data/pack1.js")).CONTRACTS.find((q) => q.id === id);
  if (!(await start(id))) return;
  run(0.2);
  const tg = D().tg;
  first(id, `Take out the target (${c.method} bonus)`, tg ? [tg.pos.x, tg.pos.z] : undefined);
  expect(st().markers.some((q) => q.kind === "kill" && near(q.at, [tg.pos.x, tg.pos.z])) && WPm.WP.x === wp0.x, `${id}: the target marked (a moving marker); the purple waypoint untouched`);
  tg.pos.x += 7; run(0.05);
  expect(near(st().target, [tg.pos.x, tg.pos.z]), `${id}: the target walks: the step's target follows`);
  putAt(tg.pos.x + 3, tg.pos.z); AS.__test.onKill(ctxOf(), c, tg, "me"); tg.mgDead = true; run(0.1);
  const sh = D().S;
  expect(st().cur === 1 && near(st().target, [sh.kx, sh.kz]) && st().markers.some((q) => q.label === "Briefcase"), `${id}: the target down: "Grab the briefcase" at the body`, st().cur);
  AS.__test.takeCase(ctxOf()); run(0.1);
  expect(st().cur === 2, `${id}: the briefcase taken: "Get 60 m clear of the body"`, st().cur);
  LW.law.stars = 1; stand(sh.kx + 90, sh.kz, 0.1, null, false);
  expect(st().cur === 3, `${id}: clear with a star: "Lose the cops"`, st().cur);
  calm(); run(0.3);
  won(id);
});

/* ---- 5. export: a full run ---- */
const EX = await import("../src/game/missions/export.js");
await guard("export", async () => {
  const id = "export-sedan", o = EXPORT_ORDERS.find((q) => q.id === id), B = EX.bayOf(o);
  if (!(await start(id))) return;
  run(0.2);
  const pk = EX.__test.parkedOf(o, P.player.pos.x, P.player.pos.z);
  first(id, "Find a sedan (parked or in traffic)", pk ? pk : undefined);
  expect(pk ? st().markers.some((q) => q.kind === "pickup" && near(q.at, pk)) : !st().target, `${id}: the nearest parked sedan is the step's target and marked (if there is one)`, { pk: pk && [pk.x, pk.z] });
  const v = V.buildFromTraffic(T7.TTYPES.find((x) => x.name === o.model), 0x2244aa); v.origin = "street";
  v.pos.set(B.x + 60, 0, B.z); v.vel.set(0, 0, 0); V.set_car(v); P.session.mode = "drive";
  run(0.3);
  expect(st().cur === 1 && near(st().target, B) && st().markers.some((q) => q.kind === "dropoff"), `${id}: in a sedan: "Drive it to export bay ${o.bay}" (the bay its target and marker)`, st().cur);
  v.pos.set(B.x + 10, 0, B.z); v.vel.set(0, 0, 0); run(0.1);
  expect(st().cur === 2, `${id}: by the bay: "Stop in bay ${o.bay}"`, st().cur);
  v.pos.set(B.x, 0, B.z); v.vel.set(0, 0, 0); run(0.5);
  won(id);
});

/* ---- 6. the armored truck (stopped and the doors fast-forwarded) ---- */
const TK = await import("../src/game/missions/armored-truck.js");
await guard("armored truck", async () => {
  const id = "truck-midtown";
  if (!(await start(id))) return;
  run(0.3);
  const v = D().v;
  first(id, "Stop the armored truck", v ? [v.pos.x, v.pos.z] : undefined, 3);
  const x0 = v.pos.x, z0 = v.pos.z; run(1);
  expect(Math.hypot(v.pos.x - x0, v.pos.z - z0) > 1 && near(st().target, [v.pos.x, v.pos.z], 3), `${id}: the truck drives its rounds: the target follows it`);
  const S0 = D().S; S0.stop = 1; S0.sx = v.pos.x; S0.sz = v.pos.z; run(0.1);
  const b = TK.backOf(v);
  expect(st().cur === 1 && near(st().target, b, 2), `${id}: stopped: "Blow the back doors" (the back of the truck)`, st().cur);
  S0.doors = 1; run(0.1);
  expect(st().cur === 2 && st().steps[2].have === 0 && st().steps[2].count === D().def.bags && st().markers.some((q) => q.label === "Bags"), `${id}: the doors blown: "Grab the cash bags" 0/${D().def.bags}`, st().steps[2]);
  quit(id);
});

/* ---- 7. the jewelry shop and the bank ---- */
const JB = await import("../src/game/missions/jewelry-bank.js");
await guard("jewelry and bank", async () => {
  for (const id of ["jewel-marina", "bank-branch"]) {
    const H = JB.shopOf(id), bank = id === "bank-branch";
    if (!(await start(id))) continue;
    first(id, bank ? "Go into the bank" : "Go into the shop", H.door);
    hold(H.door.x, H.door.z, 0);
    const items = JB.itemsOf(H), kind = bank ? "teller" : "case", n = items.filter((it) => it.kind === kind).length;
    expect(D().in && st().cur === 1 && st().steps[1].count === n && st().target && st().markers.filter((q) => q.kind === "pickup").length >= n, `${id}: inside: "${st().steps[1].text}" 0/${n} (the nearest its target, each marked)`, st().cur);
    if (bank) {
      const ctx = ctxOf();
      items.forEach((it, i) => { if (it.kind === "teller") JB.__test.apply(ctx, H, { a: "take", i }, ctx.me); });
      run(0.1);
      expect(st().cur === 2 && st().markers.some((q) => q.label === "Keycard") && st().markers.some((q) => q.label === "Vault door"), `${id}: the drawers emptied: "Open the vault: keycard or drill" (the desk and the vault door marked)`, st().cur);
      JB.__test.apply(ctx, H, { a: "vault", i: 2 }, ctx.me); run(0.1);
      expect(st().cur === 3 && st().steps[3].count === items.filter((it) => it.kind === "bag").length, `${id}: the vault open: "Take the vault's cash bags"`, st().cur);
    }
    quit(id);
  }
});

/* ---- 8. courier: a full run (its own timer on the tracker) ---- */
const CR = await import("../src/game/missions/courier.js");
await guard("courier", async () => {
  const id = "courier-uptown";
  if (!(await start(id))) return;
  const d = D(), P0 = d.sp.to.road;
  first(id, "Drive the package to the drop", P0);
  const tl = st().timer;
  expect(Math.abs(tl - (d.timer - ctxOf().t)) < 1.5 && tl < A.actCur().def.duration - 5, `${id}: the job's own timer on the tracker (${Math.round(tl)} s, not the run's limit)`, { tl, timer: d.timer });
  const vc = V.car; vc.pos.set(P0.x + 25, vc.pos.y, P0.z); vc.vel.set(0, 0, 0); vc.group.position.copy(vc.pos); run(0.1);
  expect(st().cur === 1, `${id}: near the drop: "Stop at the drop"`, st().cur);
  vc.pos.set(P0.x, vc.pos.y, P0.z); vc.vel.set(0, 0, 0); vc.group.position.copy(vc.pos); run(0.3);
  won(id);
  if (P.session.mode !== "foot") A.dismountNow(P.player.pos.x, P.player.pos.z, 0);
});

/* ---- 9. smuggling (the load fast-forwarded) ---- */
const SMm = await import("../src/game/missions/smuggle.js");
await guard("smuggle", async () => {
  const id = "smuggle-east", s = (await import("../src/game/missions/data/delivery.js")).SMUGGLES.find((q) => q.id === id);
  if (!(await start(id))) return;
  run(0.2);
  first(id, "Head out to the cargo at sea", D().pick);
  D().S.ph = "run"; run(0.2);
  expect(st().cur === 2 && near(st().target, s.cove) && st().steps[2].have === s.crates && st().markers.some((q) => q.label === "Cove"), `${id}: loaded: "Run the cargo to the cove" (${s.crates}/${s.crates} crates, the cove its target)`, st().cur);
  quit(id);
  if (P.session.mode !== "foot") A.dismountNow(P.player.pos.x, P.player.pos.z, 0);
  run(0.2);
});

/* ---- 10. cargo drop (the hook fast-forwarded) ---- */
const CDm = await import("../src/game/missions/cargo-drop.js");
await guard("cargo drop", async () => {
  const id = "cargo-towers", c = (await import("../src/game/missions/data/delivery.js")).CARGOS.find((q) => q.id === id), R = CDm.cargoRoofs(c);
  if (!(await start(id))) return;
  first(id, "Hook crate 1 on the pickup roof", R.pick);
  expect(st().steps.length === c.drops.length * 2, `${id}: two steps a crate (${st().steps.length})`);
  D().S.carry = 1; run(0.1);
  expect(st().cur === 1 && near(st().target, R.drops[0]) && st().markers.some((q) => q.kind === "dropoff"), `${id}: hooked: "Set crate 1 down on its roof"`, st().cur);
  quit(id);
  if (P.session.mode !== "foot") A.dismountNow(P.player.pos.x, P.player.pos.z, 0);
  run(0.2);
});

/* ---- 11. lab raid (the gunmen fast-forwarded) ---- */
const LBm = await import("../src/game/missions/lab-raid.js");
await guard("lab raid", async () => {
  const id = "lab-drycreek", H = LBm.labOf(id);
  if (!(await start(id))) return;
  first(id, "Go into the lab", H.door);
  hold(H.door.x, H.door.z, 0);
  const n = D().sq ? D().sq.peds.length : 0;
  expect(D().in && st().cur === 1 && st().steps[1].count === n && n > 0, `${id}: inside: "Take out the gunmen" 0/${n}`, st().steps[1]);
  for (const p of D().sq.peds) { p.hp = 0; p.mgDead = true; }
  run(0.2);
  expect(st().cur === 2 && st().steps[1].done && st().steps[2].count === LBm.itemsOf(H).length && st().markers.filter((q) => q.label === "Crate").length === LBm.itemsOf(H).length, `${id}: the gunmen down: "Take the crates off the tables" (each crate marked)`, st().cur);
  quit(id);
});

/* ---- 12. turf (the take fast-forwarded) ---- */
const TF = await import("../src/game/missions/turf.js");
await guard("turf", async () => {
  const C = (await import("../src/game/missions/data/gangs.js")).CORNERS.find((q) => q.mode === "take"), id = C.id, s = TF.cornerSite(id);
  if (!(await start(id))) return;
  first(id, "Take the corner: stand in the ring", [s.cx, s.cz]);
  expect(st().steps.length === 1 + C.waves.length, `${id}: the take and one step a wave (${st().steps.length})`);
  D().tk = 2; run(0.2);   // (the take bar full: it drains a little each frame with nobody in the ring)
  expect(st().cur === 1 && st().steps[1].text === `Hold the corner: wave 1 of ${C.waves.length}` && near(st().target, [s.cx, s.cz]), `${id}: taken: "Hold the corner: wave 1 of ${C.waves.length}"`, st().cur);
  quit(id);
});

/* ---- 13. prison break ---- */
const RS = await import("../src/game/missions/rescue.js");
await guard("prison break", async () => {
  const id = "prison-break", Pp = RS.prisonPlace();
  if (!(await start(id))) return;
  first(id, "Go in by the precinct's back door", Pp.start);
  hold(Pp.start.x, Pp.start.z, 0);
  expect(D().in && st().cur === 1 && st().markers.some((q) => q.label === "Keys"), `${id}: inside: "Take the keys, or cut the lock" (the keys marked)`, st().cur);
  const ctx = ctxOf();
  RS.__test.pbApply(ctx, { a: "keys" }, ctx.me); run(0.1);
  expect(st().cur === 2, `${id}: the keys: "Unlock the cell"`, st().cur);
  RS.__test.pbApply(ctx, { a: "open", i: 1 }, ctx.me); run(0.1);
  expect(st().cur === 3 && st().markers.some((q) => q.label === "Client"), `${id}: the cell open: "Get the client out" (the client marked)`, st().cur);
  quit(id);
});

/* ---- 14. convoy (the stop fast-forwarded) ---- */
const CV = await import("../src/game/missions/convoy.js");
await guard("convoy", async () => {
  const id = "convoy-ambush";
  if (!(await start(id))) return;
  run(0.3);
  const v = D().v;
  first(id, "Stop the prisoner convoy", v ? [v.pos.x, v.pos.z] : undefined, 3);
  expect(st().markers.filter((q) => q.label === "Escort").length === 2, `${id}: the van and its two escorts marked`);
  CV.__test.halt(ctxOf(), "test"); run(0.2);
  expect(st().cur === 1 && near(st().target, TK.backOf(v), 2), `${id}: stopped: "Break open the van's back doors"`, st().cur);
  quit(id);
});

/* ---- 15. hostage rescue ---- */
const HS = await import("../src/game/missions/hostage.js");
await guard("hostage", async () => {
  const id = "hostage-walkup", H = HS.hostageOf(id);
  if (!(await start(id))) return;
  first(id, "Go into the building", H.door);
  hold(H.door.x, H.door.z, 0);
  const n = D().S.fl.length;
  expect(D().in && st().cur === 1 && st().steps[1].count === n && st().target && st().markers.filter((q) => q.label === "Hostage").length === n, `${id}: inside: "Cut the hostages loose" 0/${n} (the nearest its target, each marked)`, st().steps[1]);
  quit(id);
});

/* ---- 16. base raid ---- */
const BRm = await import("../src/game/missions/base-raid.js");
await guard("base raid", async () => {
  const id = "base-raid", B = BRm.baseSpots();
  if (!(await start(id))) return;
  first(id, "Get into the tank yard", B.yard);
  putAt(B.yard.x + 4, B.yard.z + 4); run(0.2);
  expect(st().cur === 1 && st().target && st().markers.some((q) => q.label === "Tank"), `${id}: in the yard: "Take a tank" (the nearest tank its target, the tanks marked)`, { cur: st().cur, m: st().markers.length });
  quit(id);
});

expect(WPm.WP.on && WPm.WP.x === wp0.x && WPm.WP.z === wp0.z, "after all those runs the player's own purple waypoint is where they put it", { wp: [WPm.WP.on, WPm.WP.x, WPm.WP.z], wp0 });

/* ---- 17. the board: a minigame job's way to its start is the yellow target; the purple waypoint is the player's ---- */
const EN = await import("../src/game/missions/engine.js");
await guard("board guide", async () => {
  const eng = EN.missions;
  eng.clear(); O.objClear(); calm(); putAt(home[0], home[1]);
  WPm.setWaypoint(home[0] + 333, home[1] - 222); run(0.1);
  const plans0 = WPm.WP.plans, wx = WPm.WP.x, wz = WPm.WP.z;
  const r = await eng.start("hold-pike"); run(0.2);
  const hp = AP.place("hold-pike");
  expect(r.ok && st().on && st().src === "mission" && near(st().target, hp) && st().route.length >= 2 && WPm.WP.on && WPm.WP.x === wx && WPm.WP.z === wz && WPm.WP.plans === plans0,
    "a minigame job taken on the board: the yellow objective target and route to its start; the purple waypoint stays where the player put it", { r, target: st().target, wp: [WPm.WP.x, WPm.WP.z] });
  await eng.fail("quit"); eng.clear(); run(0.1);
  WPm.clearWaypoint();
  eng.clear(); O.objClear();
  const r2 = await eng.start("hold-eastgate"); run(0.2);
  expect(r2.ok && !WPm.WP.on && near(st().target, AP.place("hold-eastgate")), "with no waypoint of the player's own: none is set (the tracker shows the way)", { on: WPm.WP.on });
  await eng.fail("quit"); eng.clear(); run(0.1);
  // a job whose own `objectives` step has no target: pointed at the minigame's start
  MC.registerMissions({ ...MC.TEST_MISSION, id: "obj-guide-test", test: true, minigame: "hold-eastgate", start: "hold-eastgate",
    steps: [{ kind: "minigame", name: "hold-eastgate", place: "hold-eastgate", text: "Hold up the store" }], objectives: { title: "Guide test", steps: [{ text: "Meet at the store" }, { text: "Rob it" }] } });
  eng.clear(); O.objClear();
  const r3 = await eng.start("obj-guide-test"); run(0.2);
  expect(r3.ok && st().title === "Guide test" && near(st().target, AP.place("hold-eastgate")) && !WPm.WP.on, "a job's own step with no target of its own points at the minigame's start (yellow), not the purple waypoint", { r3, t: st().target, title: st().title });
  O.objBegin({ id: "table", title: "Table", steps: ["Play a hand"], card: false }); run(0.1); O.objClear(); run(0.1);
  expect(st().on && st().title === "Guide test" && near(st().target, AP.place("hold-eastgate")), "after a table used the tracker, the job's steps come back still pointing at the start", { t: st().target, title: st().title });
  await eng.fail("quit"); eng.clear(); O.objClear(); run(0.1);
  const src = readFileSync("src/game/missions/engine.js", "utf8");
  expect(!/setWaypoint|from "\.\.\/waypoint\.js"/.test(src), "missions/engine.js never sets the purple waypoint");
});

const sec = (Date.now() - T0) / 1000;
expect(sec < 120, `the whole check took ${sec.toFixed(1)} s (under 120)`);
console.log(fails ? `\n${fails} job objective check(s) failed` : "\nall job objective checks passed");
process.exit(fails ? 1 : 0);
