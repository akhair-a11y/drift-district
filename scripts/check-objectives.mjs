// Online plan 40.6: the mission objective tracker (src/game/objectives.js), headless, real game code:
//  - the API: begin / step / progress / target / markers / timer / end / paid / clear behave; a list with no title or
//    no step text is refused (objBegin, registerActivity, the mission catalogue);
//  - the panel (DOM, as the game writes it): title, the current step highlighted with its progress and distance, the
//    next steps dimmed, done steps ticked (old ones counted), the timer line; written only when something changes;
//  - the title card on begin (~3 s) and the pass / fail card (~4 s) with the payout or the reason;
//  - the minimap and the full map draw the objective route and marker to the current step's target, in yellow;
//  - the world beacon and markers are built lazily (nothing at import), sit over the target and follow a moving one;
//  - the player's own waypoint is untouched (its own target, route and plan count);
//  - every registered activity and mission gets a title and a step automatically when it starts (a sample of each
//    kind), steps tick in order on a scripted run (a goto job and a scripted activity), pass and fail cards show;
//  - objAudit() lists the ids that still show only a made-up step, grouped by file;
//  - the React pieces render and sit in the top-right stack (phones: narrow, current step only); frame cost.
// Exit code 1 on any failure.   npm run check:objectives
import { readFileSync } from "node:fs";
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const { ui } = await import("../src/game/ctx.js");
const O = await import("../src/game/objectives.js");
const A = await import("../src/game/activity.js");
const AP = await import("../src/game/activity-places.js");
const WPm = await import("../src/game/waypoint.js");
const MC = await import("../src/game/missions/catalogue.js");
const SC = await import("../src/game/00-scene.js");
const P = m["05"], LW = m["11"], LL = m["14"], CB = m["18"], S = m["35"], MP = m["32"];
let fails = 0;
const fail = (msg) => { fails++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
const expect = (c, msg, info) => { if (c) ok(msg); else fail(msg + (info !== undefined ? "  " + JSON.stringify(info).slice(0, 300) : "")); };
const guard = async (name, fn) => { try { await fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };

// DOM stand-ins that count writes
let writes = 0;
const el = () => { let h = ""; return { style: {}, dataset: {}, textContent: "", get innerHTML() { return h; }, set innerHTML(v) { writes++; h = v; } }; };
ui.objRef = { current: el() }; ui.objCardRef = { current: el() }; ui.objEndRef = { current: el() };
ui.actHudRef = { current: el() }; ui.actBigRef = { current: el() }; ui.actResRef = { current: el() };
const shown = (r) => (r.current.style.display === "block" ? r.current.innerHTML.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() : "");
let t = 0;
const calm = () => { CB.pl.hp = 100; LW.law.stars = 0; LW.law.heat = 0; LL.clearPolice(); };
const run = (sec) => { for (let i = 0; i < Math.max(1, Math.round(sec * 60)); i++) { t += 1 / 60; S.step(1 / 60, t); calm(); } };
const putAt = (x, z) => { A.dismountNow(x, z, 0); run(0.05); };
const near = (a, b, d = 1) => !!(a && b && Math.hypot(a[0] - b[0], a[1] - b[1]) <= d);

/* ---- 0. nothing built at import ---- */
expect(!SC.scene.getObjectByName("objective-beacon") && !SC.scene.getObjectByName("objective-markers"), "no world marker meshes before a tracker needs them (built lazily)");
run(0.5);
const home = [P.player.pos.x, P.player.pos.z];

/* ---- 1. the API ---- */
await guard("api", () => {
  let threw = 0;
  for (const bad of [{ steps: [{ text: "x" }] }, { title: "T", steps: [] }, { title: "T", steps: [{ text: "  " }] }]) { try { O.objBegin(bad); } catch { threw++; } }
  expect(threw === 3, "objBegin refuses a list with no title, no steps or no step text");
  const tgt = [home[0] + 60, home[1] + 40];
  O.objBegin({ id: "api", title: "Api Job", subtitle: "Test", steps: [{ id: "a", text: "Go to the yard", at: tgt }, { id: "b", text: "Take the crates", kind: "collect", count: 4 },
    { id: "c", text: "Load the van" }, { id: "d", text: "Drive it to the docks", kind: "deliver", at: () => [home[0] - 80, home[1]] }], timer: 90, payout: 12500 });
  run(0.1);
  let st = O.objState();
  expect(st.on && st.title === "Api Job" && st.cur === 0 && st.steps.length === 4 && near(st.target, tgt) && st.route.length >= 2 && st.timer > 85 && st.timer <= 90,
    "begin: title, 4 steps, the first current, its target routed, a 90 s timer", { cur: st.cur, target: st.target, r: st.route.length, timer: st.timer });
  O.objStep("b"); O.objProgress(null, 2, 4); run(0.05);
  st = O.objState();
  expect(st.cur === 1 && st.steps[0].done && !st.steps[1].done && st.steps[1].have === 2 && st.steps[1].count === 4 && st.target === null && !st.route.length,
    "step by id ticks the first; progress 2/4 on the current; a step with no target has no route", { cur: st.cur, s: st.steps[1] });
  const panel = ui.objRef.current.innerHTML;
  expect(/Api Job/.test(panel) && /Take the crates/.test(panel) && />2\/4</.test(panel) && /✓/.test(panel) && /○/.test(panel) && /Load the van/.test(panel) && /Drive it to the docks/.test(panel) && /TIME/.test(panel),
    "panel: title, current step with 2/4, last step ticked, next two dimmed, the timer line", shown(ui.objRef));
  const over = [home[0] + 30, home[1] - 30];
  O.objTarget(over); run(0.05);
  expect(near(O.objState().target, over) && O.objState().route.length >= 2, "objTarget points the current step somewhere (route follows)");
  O.objStep(); run(0.05);
  expect(O.objState().cur === 2 && O.objState().target === null, "objStep() moves to the next step and drops the override");
  O.objStep(3); run(0.05);
  st = O.objState();
  expect(st.cur === 3 && st.steps.slice(0, 3).every((s) => s.done) && near(st.target, [home[0] - 80, home[1]]), "a function target is read for its step", st.target);
  expect(/2 done/.test(ui.objRef.current.innerHTML) && (ui.objRef.current.innerHTML.match(/✓/g) || []).length === 1, "older done steps collapse into a count");
  O.objMarkers([{ at: [home[0] + 10, home[1]], kind: "pickup", label: "Crate" }, { at: () => [home[0] - 10, home[1]], kind: "kill", label: "Guard" }]);
  O.objTimer(5); run(0.05);
  st = O.objState();
  expect(st.markers.length === 2 && st.markers[1].kind === "kill" && near(st.markers[1].at, [home[0] - 10, home[1]]) && st.timer <= 5, "markers (a moving one too) and a new timer", st.markers);
  O.objEnd({ pass: true }); run(0.05);
  st = O.objState();
  expect(!st.on && st.end && st.end.pass && /JOB DONE|COMPLETE/.test(shown(ui.objEndRef)) && /\$12,500/.test(shown(ui.objEndRef)) && ui.objRef.current.style.display === "none",
    "objEnd pass: the panel goes, the card shows the payout given at begin", shown(ui.objEndRef));
  run(4.5);
  expect(!O.objState().end && ui.objEndRef.current.style.display === "none", "the pass card goes after ~4 s");
  O.objBegin({ id: "f", title: "Chase", steps: ["Catch the target"] }); O.objEnd({ pass: false, reason: "the target got away" }); run(0.05);
  expect(/FAILED · the target got away/.test(shown(ui.objEndRef)), "fail card: FAILED · the reason", shown(ui.objEndRef));
  O.objBegin({ id: "p", title: "Prize", steps: ["Win"] }); O.objEnd({ pass: true, headline: "COMPLETE" }); O.objPaid("p", 3000); run(0.05);
  expect(/COMPLETE · \$3,000/.test(shown(ui.objEndRef)), "objPaid puts the server's amount on the end card", shown(ui.objEndRef));
  O.objClear(); run(0.05);
  expect(!O.objState().on && !O.objState().end && ui.objEndRef.current.style.display === "none" && ui.objRef.current.style.display === "none", "objClear: nothing shown");
});

/* ---- 2. title card ---- */
await guard("card", () => {
  O.objBegin({ id: "c", title: "Night Run", subtitle: "Job", steps: ["Meet the driver", "Lose the cops"] }); run(0.1);
  expect(/NIGHT RUN/.test(shown(ui.objCardRef)) && /Meet the driver/.test(shown(ui.objCardRef)), "title card on begin: the title and the first step", shown(ui.objCardRef));
  run(3.5);
  expect(ui.objCardRef.current.style.display === "none" && ui.objRef.current.style.display === "block", "the title card goes after ~3 s; the panel stays");
  O.objClear(); run(0.05);
});

/* ---- 3. maps: minimap and full map draw the route and marker to the current target ---- */
const spy = () => {
  const calls = []; let stroke = "", fill = "";
  const g = new Proxy({}, { get(_, k) {
    if (k === "calls") return calls;
    if (k === "measureText") return () => ({ width: 10 });
    if (k === "strokeStyle") return stroke; if (k === "fillStyle") return fill;
    return (...a) => { calls.push([k, ...a, stroke, fill]); };
  }, set(_, k, v) { if (k === "strokeStyle") stroke = v; else if (k === "fillStyle") fill = v; return true; } });
  return g;
};
await guard("maps", () => {
  const tgt = [home[0] + 140, home[1] + 90];
  putAt(home[0], home[1]);
  O.objBegin({ id: "map", title: "Map", steps: [{ text: "Go there", at: tgt }], card: false }); run(0.1);
  const st = O.objState();
  const g = spy(), MS = MP.MS || 1;
  O.drawObjMini(g, P.player.pos.x, P.player.pos.z, MS, 1, 10000);
  const yl = g.calls.filter((c) => c[0] === "lineTo" && c[3] === O.OBJ_COL), lastL = yl[yl.length - 1];
  const endPx = [(P.player.pos.x - tgt[0]) * MS, (P.player.pos.z - tgt[1]) * MS];
  const dot = g.calls.find((c) => c[0] === "arc" && c[c.length - 1] === O.OBJ_COL);
  expect(yl.length >= 1 && lastL && Math.hypot(lastL[1] - endPx[0], lastL[2] - endPx[1]) < 1 && dot && Math.hypot(dot[1] - endPx[0], dot[2] - endPx[1]) < 1,
    "minimap: yellow route ending at the current target and its marker", { n: yl.length, lastL, endPx });
  // through the real HUD frame too
  const hg = spy(); const keep = ui.minimapRef;
  ui.minimapRef = { current: { width: 336, height: 336, getContext: () => hg } };
  run(0.02); ui.minimapRef = keep;
  expect(hg.calls.some((c) => c[0] === "stroke" && c[1] === O.OBJ_COL), "the HUD frame's minimap draws it (35e-step-hud.js)");
  const bg = spy(), X = (x) => 400 + (0 - x) * 0.5, Y = (z) => 300 + (0 - z) * 0.5;
  O.drawObjBig(bg, X, Y, P.player.pos.x, P.player.pos.z);
  const bl = bg.calls.filter((c) => c[0] === "lineTo" && c[3] === O.OBJ_COL), pin = bg.calls.find((c) => c[0] === "moveTo" && c[4] === O.OBJ_COL && Math.abs(c[1] - X(tgt[0])) < 0.5);
  expect(bl.length && Math.abs(bl[bl.length - 1][1] - X(tgt[0])) < 0.5 && Math.abs(bl[bl.length - 1][2] - Y(tgt[1])) < 0.5 && pin && bg.calls.some((c) => c[0] === "fillText" && /GO THERE/.test(c[1])),
    "full map: yellow route to the target, a pin and the step's name", bl.length);
  const src = readFileSync("src/game/32-maps.js", "utf8");
  expect(/drawObjBig\(g, X, Y/.test(src), "the full map (32-maps.js) draws the objective");
  // world beacon: built now, over the target; follows a moving target
  const b = SC.scene.getObjectByName("objective-beacon");
  expect(b && b.visible && Math.hypot(b.position.x - tgt[0], b.position.z - tgt[1]) < 0.5, "world beacon over the target (built on first use)");
  let mx = home[0] + 50;
  O.objTarget(() => [mx, home[1] + 50]); run(0.1); mx += 30; run(0.1);
  const b2 = SC.scene.getObjectByName("objective-beacon");
  expect(Math.abs(b2.position.x - mx) < 0.5 && O.objState().route.length >= 2, "a moving target: the beacon and route follow it");
  O.objMarkers([{ at: [home[0] + 5, home[1]], kind: "pickup" }, { at: [home[0] - 5, home[1]], kind: "dropoff" }, { at: [home[0], home[1] + 5], kind: "target" }]); run(0.05);
  const im = SC.scene.getObjectByName("objective-markers");
  expect(im && im.count === 3 && im.visible && SC.scene.children.filter((c) => c.name === "objective-markers").length === 1, "markers: one instanced mesh, one instance each");
  O.objEnd({ pass: false }); run(0.05);
  expect(!b2.visible && !im.visible, "beacon and markers hide when the tracker ends");
  O.objClear();
});

/* ---- 4. the player's own waypoint is unaffected ---- */
await guard("waypoint", () => {
  putAt(home[0], home[1]);
  WPm.setWaypoint(home[0] - 120, home[1] + 60);
  run(0.1);
  const w0 = { x: WPm.WP.x, z: WPm.WP.z, plans: WPm.WP.plans, n: WPm.WP.route.length };
  O.objBegin({ id: "w", title: "W", steps: [{ text: "Here", at: [home[0] + 100, home[1] - 70] }], card: false });
  for (let i = 0; i < 6; i++) { O.objTarget([home[0] + 100 + i * 20, home[1] - 70]); run(0.1); }
  const st = O.objState();
  expect(WPm.WP.on && WPm.WP.x === w0.x && WPm.WP.z === w0.z && WPm.WP.plans === w0.plans && st.plans >= 6,
    "objective re-routes (6) leave the purple waypoint's target, route and plan count alone", { w0, plans: WPm.WP.plans, op: st.plans });
  O.objClear(); WPm.clearWaypoint();
  const src = readFileSync("src/game/objectives.js", "utf8");
  expect(!/netSend|netDirect|from "\.\/(23|31)-/.test(src), "the tracker never talks to the online code (each player's own)");
});

/* ---- 5. activities: every one gets a title and a step automatically ---- */
A.registerActivity;   // (registers the minigames on the first frame; the mission packs load a moment later)
for (let i = 0, n = -1; i < 60; i++) { run(0.02); await new Promise((r) => setTimeout(r, 50)); if (A.ACT_DEFS.length === n && i > 10) break; n = A.ACT_DEFS.length; }
await guard("activity registry", () => {
  let threw = 0;
  for (const bad of [{ id: "bad-a", name: "", blurb: "x" }, { id: "bad-b", name: "B", objectives: [] }, { id: "bad-c", name: "C", objectives: [{ text: "" }] }, { id: "bad-d", name: "D", objectives: "go" }]) {
    try { A.registerActivity(bad); } catch { threw++; }
  }
  expect(threw === 4 && !A.ACT_DEFS.some((d) => /^bad-/.test(d.id)), "registerActivity refuses no name, an empty or text-less objectives list, or a wrong type");
  const all = A.ACT_DEFS.map((d) => ({ id: d.id, o: A.actObjectives(d, null) }));
  const badO = all.filter(({ o }) => !o.title || !o.steps.length || !o.steps.some((s) => s.text));
  expect(A.ACT_DEFS.length >= 40 && !badO.length, `all ${A.ACT_DEFS.length} registered activities have a title and a step text for the tracker`, badO.map((x) => x.id));
});
// start a sample of real activities (one per registering file where we can), read the tracker, then quit
await guard("activity sample", async () => {
  const byFile = new Map();
  for (const d of A.ACT_DEFS) if (!byFile.has(d.srcFile)) byFile.set(d.srcFile, []);
  for (const d of A.ACT_DEFS) byFile.get(d.srcFile).push(d);
  const started = [];
  for (const [file, defs] of byFile) {
    for (const d of defs.slice(0, 3)) {
      if (d.needs === "car" || d.min > 1 || !d.solo || started.length >= 16) continue;
      const p = AP.place(d.place || d.id);
      if (!p || A.cantStart(d)) continue;
      putAt(p.x, p.z);
      if (A.zoneHere() !== d) continue;
      A.actKey("race");
      for (let k = 0; k < 60 && A.actCur() && A.actCur().phase === "lobby"; k++) run(0.05);
      const c = A.actCur();
      if (!c || c.def !== d || c.phase === "lobby") { if (c) A.actKey("quit"); run(0.1); continue; }
      run(0.1);
      const st = O.objState();
      const good = st.on && st.title === O.objState().title && st.title === (A.actObjectives(d, c.ctx).title) && st.steps.length >= 1 && st.steps[0].text && st.src === "activity";
      started.push({ id: d.id, file, good, title: st.title, step: st.steps[0] && st.steps[0].text, card: /./.test(shown(ui.objCardRef)) || !!d.privatePlay });
      A.actKey("quit"); run(0.2);
      const e = O.objState().end;
      if (!d.privatePlay && !(e && !e.pass && /You left/.test(shown(ui.objEndRef)))) fail(`${d.id}: quitting didn't show the fail card (${shown(ui.objEndRef)})`);
      if (A.actCur()) { A.leave(""); run(0.1); }
      break;
    }
  }
  const files = new Set(started.map((s) => s.file));
  expect(started.length >= 5 && files.size >= 5 && started.every((s) => s.good && s.card), `${started.length} activities from ${files.size} files started: each showed its title card, title and a step; quitting showed "FAILED · You left"`,
    started.map((s) => `${s.id}: ${s.title} / ${s.step}`));
  for (const s of started) console.log(`       ${s.id} (${s.file}): "${s.step}"`);
  O.objClear();
});
// a scripted activity with its own objectives: steps tick in order, then the pass card
await guard("scripted activity", () => {
  const X0 = home[0] + 6, Z0 = home[1] + 6;
  AP.definePlace({ id: "objt", name: "OBJ TEST", at: () => [X0, Z0], h: 0, r: 6, col: "#7ad7ff", exit: [0, -4] });
  const pts = [[X0 + 40, Z0], [X0 + 40, Z0 + 40], [X0, Z0 + 40]];
  A.registerActivity({ id: "objt", name: "OBJ TEST", col: "#7ad7ff", rules: ["Test."], duration: 60, lowWins: true,
    objectives: (ctx) => ({ steps: pts.map((p, i) => ({ id: "p" + i, text: "Checkpoint " + (i + 1), at: p })), markers: [{ at: pts[2], kind: "dropoff", label: "End" }] }),
    step(dt, ctx) { const i = ctx.data.i || 0, f = P.player.pos; if (Math.hypot(f.x - pts[i][0], f.z - pts[i][1]) < 4) { ctx.data.i = i + 1; if (ctx.data.i >= 3) ctx.finish(); else O.objStep(ctx.data.i); } },
  });
  putAt(X0, Z0); A.actKey("race");
  for (let k = 0; k < 160 && A.actCur() && A.actCur().phase !== "run"; k++) run(0.05);
  const order = [];
  for (let i = 0; i < 3; i++) {
    const st = O.objState();
    order.push(st.cur);
    if (!near(st.target, pts[i])) fail(`step ${i}: the target isn't checkpoint ${i + 1} (${st.target})`);
    putAt(pts[i][0], pts[i][1]); run(0.1);
  }
  run(0.3);
  const e = O.objState().end;
  expect(order.join() === "0,1,2" && e && e.pass && /COMPLETE/.test(shown(ui.objEndRef)) && O.objState().steps.every((s) => s.done), "scripted activity: steps 1-2-3 tick in order with their targets; the win shows the pass card", { order, end: shown(ui.objEndRef) });
  run(11); if (A.actCur()) A.leave(""); run(0.1);
  // the timer line shows while it runs (duration)
  putAt(X0, Z0); A.actKey("race");
  for (let k = 0; k < 160 && A.actCur() && A.actCur().phase !== "run"; k++) run(0.05);
  run(0.2);
  const tl = O.objState().timer;
  expect(tl > 50 && tl <= 60 && /TIME/.test(ui.objRef.current.innerHTML), "a timed activity shows its time left", tl);
  A.actKey("quit"); run(0.2);
  O.objClear();
});

/* ---- 6. missions: every one gets a title, steps and a target; a goto job ticks in order ---- */
const EN = await import("../src/game/missions/engine.js");
const eng = EN.missions;
await guard("missions", async () => {
  const all = MC.allMissions();
  const badM = all.filter((d) => { const o = MC.missionObjectives(d); return !o.title || !o.steps.length || !o.steps.every((s) => s.text); });
  expect(!badM.length, `all ${all.length} missions have a title and a text for every tracker step`, badM.map((d) => d.id));
  expect(MC.checkMission({ ...MC.TEST_MISSION, steps: [{ kind: "goto", place: "bank" }] }).length > 0 && MC.checkMission({ ...MC.TEST_MISSION, objectives: { steps: [{ text: "" }] } }).length > 0 &&
    MC.checkMission({ ...MC.TEST_MISSION, objectives: { title: "Run", steps: [{ text: "Grab it", place: "bank" }] } }).length === 0, "checkMission requires step text (or an objectives list) and checks the objectives field");
  MC.registerMissions({ ...MC.TEST_MISSION, id: "obj-default-test", test: false, steps: [{ kind: "goto", place: "bank" }] });   // (this process only)
  expect(MC.missionDefaulted().includes("obj-default-test") && MC.missionById("obj-default-test").steps[0].text === "Go to bank", "a job with no step texts gets made-up ones and is listed as default-only", MC.missionById("obj-default-test").steps[0]);
  // a sample of real jobs from the board (as a guest: for fun, no server)
  const sample = all.filter((d) => !d.test && !MC.crewOnlyOf(d) && (d.minRep || 1) <= 1).filter((d, i, a) => a.findIndex((x) => x.group === d.group && x.contact === d.contact) === i).slice(0, 6);
  const res = [];
  for (const d of sample) {
    eng.clear();
    const r = await eng.start(d.id);
    run(0.1);
    const st = O.objState(), want = d.steps[0].place ? AP.place(d.steps[0].place) : null;
    res.push({ id: d.id, ok: r.ok && st.on && st.title === d.name && st.steps[0].text && st.target && (!want || near(st.target, [want.x, want.z])) && st.route.length >= 2 && st.timer > 0 && st.src === "mission" });
    await eng.fail("quit"); run(0.05);
    if (!/FAILED · You quit the job/.test(shown(ui.objEndRef))) fail(`${d.id}: failing the job didn't show its fail card (${shown(ui.objEndRef)})`);
    eng.clear();
  }
  expect(res.length >= 5 && res.every((x) => x.ok), `${res.length} board jobs: title, step, a target at the start and a yellow route, the timer; quitting shows "FAILED · You quit the job"`, res);
  // scripted goto job (the test courier): ticks in order, then the pass card
  eng.clear();
  const r = await eng.start("courier-test");
  run(0.1);
  const bank = AP.place("bank"), plaza = AP.place("manhunt"), seen = [];
  seen.push([O.objState().cur, near(O.objState().target, [bank.x, bank.z])]);
  putAt(bank.x, bank.z); run(0.2);
  seen.push([O.objState().cur, near(O.objState().target, [plaza.x, plaza.z]), O.objState().steps[0].done]);
  // a table or minigame takes the tracker over for a while: the running job's steps come back after, at its step
  O.objBegin({ id: "table", title: "Table", steps: ["Play a hand"], card: false }); run(0.1); O.objClear(); run(0.1);
  const back = O.objState();
  expect(back.on && back.id === "m:courier-test" && back.cur === 1 && back.steps[0].done && !back.card && near(back.target, [plaza.x, plaza.z]),
    "after something else used the tracker, the running job's steps come back (step 2, no title card)", { id: back.id, cur: back.cur });
  putAt(plaza.x, plaza.z); run(0.2);
  seen.push([O.objState().steps.every((s) => s.done)]);
  for (let i = 0; i < 40 && eng.current() && eng.current().phase !== "done"; i++) { run(0.5); await eng.waitSend(); }
  run(0.05);
  expect(r.ok && JSON.stringify(seen) === JSON.stringify([[0, true], [1, true, true], [true]]) && /JOB DONE/.test(shown(ui.objEndRef)) && /No pay as a guest/.test(shown(ui.objEndRef)),
    "the courier job: bank (step 1) then the plaza (step 2), ticked in order; the pass card at the end", { seen, end: shown(ui.objEndRef) });
  eng.clear(); O.objClear();
});

/* ---- 7. the audit ---- */
await guard("audit", () => {
  const a = O.objAudit();
  const files = Object.keys(a.byFile);
  // (bounty has its own steps since the minigame wiring: the audit's deliberate example is the test job with no texts)
  expect(a.total >= 100 && a.defaults > 0 && !a.ids.includes("bounty") && !a.ids.includes("objt") && a.ids.includes("obj-default-test") && files.length >= 1,
    `objAudit(): ${a.defaults} of ${a.total} activities and jobs still show only a made-up step, in ${files.length} files`, a.byFile);
  for (const f of files.sort()) console.log(`       ${f}: ${a.byFile[f].length} (${a.byFile[f].slice(0, 6).join(", ")}${a.byFile[f].length > 6 ? ", ..." : ""})`);
});

/* ---- 8. the React pieces and the layout ---- */
await guard("react", async () => {
  const { createServer } = await import("vite");
  const vite = await createServer({ configFile: false, logLevel: "silent", appType: "custom", server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, include: [] } });
  try {
    const React = await import("react");
    const { renderToString } = await import("react-dom/server");
    const OP = await vite.ssrLoadModule("/src/ui/ObjectivePanel.jsx");
    const h = renderToString(React.createElement(React.Fragment, null, React.createElement(OP.ObjectivePanel, { panelRef: { current: null } }), React.createElement(OP.ObjectiveCards, { cardRef: { current: null }, endRef: { current: null } })));
    expect(/ddobj/.test(h) && /ddobj-card/.test(h) && /ddobj-end/.test(h), "ObjectivePanel and ObjectiveCards render");
  } finally { await vite.close(); }
  const dd = readFileSync("src/DriftDistrict.jsx", "utf8");
  const stack = dd.slice(dd.indexOf("{/* top right:"), dd.indexOf("{/* online 33.2: the top bar"));
  expect(/<ObjectivePanel panelRef=\{objRef\}/.test(stack) && /objRef, objCardRef, objEndRef/.test(dd) && /<ObjectiveCards/.test(dd), "the panel is the last piece of the top-right stack (no overlap); the cards are mounted");
  const th = await import("../src/ui/hudTheme.js");
  expect(/body:has\(#touch-controls\) \.ddobj \{ width: min\(200px/.test(th.HUD_CSS) && /\.ddobj-next/.test(th.HUD_CSS), "phones: a narrow panel showing the current step only");
});

/* ---- 9. frame cost: the panel writes only on changes ---- */
await guard("cost", () => {
  O.objBegin({ id: "cost", title: "Cost", steps: [{ text: "Go", at: [home[0] + 300, home[1] + 200] }, "Then this"], timer: 600, card: false,
    markers: Array.from({ length: 10 }, (_, i) => ({ at: [home[0] + i * 4, home[1]], kind: "pickup" })) });
  putAt(home[0], home[1]); run(0.1);
  const w0 = writes, t0 = performance.now();
  for (let i = 0; i < 600; i++) O.stepObjectives(1 / 60, P.player.pos);
  const ms = (performance.now() - t0) / 600, w = writes - w0;
  expect(ms < 0.25 && w <= 12, `per frame with a tracker, a route and 10 markers: ${ms.toFixed(3)} ms, ${w} panel writes in 10 s (timer ticks only)`, { ms, w });
  O.objClear();
});

console.log(fails ? `\n${fails} objective check(s) failed` : "\nall objective checks passed");
process.exit(fails ? 1 : 0);
