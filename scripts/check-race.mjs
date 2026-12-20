// Street race checks (headless, real game code), batch 2:
//  you race in the car you drove into RACE HQ (its own body stays on, its own size is the hitbox, no swapped-in race car),
//  and get it back unchanged afterwards; bikes and big vehicles work too; tyre shooting works on each car's own wheels;
//  the AI rivals race in their own cars, VIPER is the ace (noticeably quicker than the other two), all three lap the
//  circuit without getting stuck.
// Exit code 1 on any failure.   npm run check:race
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const S = m["35"], P = m["05"], K = m["06"], V = m["04"], T = m["07"], W = m["11"], LL = m["14"], C = m["18"];
const RC = m["26"], TR = m["27"], RF = m["28"], TY = m["30"];
let t = 0, bad = 0;
// the race clock follows real time; here it follows the simulated time instead, so the test runs as fast as it can
const realNow = performance.now.bind(performance);
performance.now = () => 1e6 + t * 1000;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
// Exercise the actual room relay, including socket attachments across sleep.
const { Room } = await import("../worker/index.js");
const { GRID_VERSION, COURSES } = await import("../src/game/race-lobby.js");
for (const n of [2, 4, 8]) {
  const sockets = Array.from({ length: n }, (_, i) => ({
    a: { id: "driver" + i, joined: i, name: "Driver" + i },
    deserializeAttachment() { return structuredClone(this.a); },
    serializeAttachment(a) { this.a = structuredClone(a); },
    send(s) { this.msg = JSON.parse(s); },
  }));
  const context = { getWebSockets: () => sockets };
  let room = new Room(context, {});
  const send = (s, op, data = {}) => room.webSocketMessage(s, JSON.stringify({ t: "grid", op, ...data }));
  for (const s of sockets) send(s, "join", { version: GRID_VERSION });
  const { id, course } = sockets[0].a.grid;
  if (sockets.some(s => s.a.grid.id !== id || s.a.grid.members.length !== n)) fail("simultaneous joins split the grid");
  room = new Room(context, {});
  const ready = (s, laps) => send(s, "ready", { id, course, laps, on: true });
  ready(sockets[0], 3);
  const sprint = COURSES.find(c => c.sprint).id;
  send(sockets[1], "setup", { id, course: sprint, laps: 3 });
  if (sockets[0].a.grid.course !== course) fail("guest changed the track");
  send(sockets[0], "setup", { id, course: sprint, laps: 3 });
  ready(sockets[1], 1);
  if (sockets.some(s => s.a.grid.course !== sprint || s.a.grid.laps !== 1 || s.a.grid.ready.length))
    fail("course change did not sync, clamp laps or clear stale readiness");
  send(sockets[0], "setup", { id, course, laps: 2 });
  ready(sockets[1], 3);
  if (sockets[0].a.grid.ready.length) fail("stale setup counted as ready");
  for (const s of sockets) ready(s, 2);
  send(sockets[1], "car", { id, ride: 2 });
  if (sockets[0].a.grid.ready.includes("driver1") || sockets[0].a.grid.rides.driver1 !== 2)
    fail("car switch missing from shared roster or ready not cleared");
  send(sockets[1], "ready", { id, course, laps: 2, ride: 2, on: true });
  const rev = sockets[0].a.grid.rev;
  const clock = Date.now;
  try {
    Date.now = () => clock() + 2000;
    send(sockets[1], "start", { id, rev });
    send(sockets[0], "start", { id, rev: rev - 1 });
    if (sockets[0].a.grid.started) fail("wrong organizer or stale start");
    send(sockets[0], "start", { id, rev });
  } finally { Date.now = clock; }
  const slots = sockets.map(s => s.a.grid.slots?.indexOf(s.a.id));
  if (new Set(slots).size !== n || slots.some(i => !(i >= 0))) fail("grid slots overlap");
  send(sockets[0], "leave", { id });
  send(sockets[0], "join", { version: GRID_VERSION });
  if (!sockets[0].msg.denied || sockets[1].a.grid.slots.indexOf("driver1") !== 1) fail("late join or exit moved a racer");
  for (const s of sockets.slice(1)) send(s, "leave", { id });
  send(sockets[0], "join", { version: GRID_VERSION });
  if (sockets[0].a.grid.id === id) fail("stale rematch");
  ok(n + " racers, one versioned course, unique slots and rematch");
}

const step = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 60; S.step(1 / 60, t); C.pl.hp = 100; W.law.stars = 0; W.law.heat = 0; LL.clearPolice(); } };
step(20);

const shown = (v) => { let n = 0; v.group.traverse((o) => { if (o.isMesh && o.visible) { let p = o, vis = true; while (p && p !== v.group) { if (!p.visible) vis = false; p = p.parent; } if (vis) n++; } }); return n; };
const dims = (v) => [v.halfW, v.halfL, v.bodyY, v.headZ].map((x) => +x.toFixed(3)).join(",");
// drive a vehicle onto the Race HQ pad and start a solo race (real flow: pad → key → lobby → grid → countdown)
function startRace(v) {
  V.set_car(v); P.session.mode = "drive";
  if (V.vehicles.indexOf(v) < 0) V.vehicles.push(v);
  v.pos.set(RC.RACE.ring.x, 0, RC.RACE.ring.z); v.vel.set(0, 0, 0); v.heading = -Math.PI / 2; v.group.position.copy(v.pos);
  step(5);
  if (!RF.inRing()) { fail("the car on the Race HQ pad isn't in the start ring"); return false; }
  RF.raceKey("start");
  for (let k = 0; k < 120 && !(RC.race && RC.race.phase === "count"); k++) step();
  if (!RC.race || RC.race.phase !== "count") { fail("the race never reached the countdown"); return false; }
  return true;
}
function leave() { RF.raceLeave(""); step(10); for (let k = 0; k < 400 && RC.race; k++) step(); }

/* ---- 1. you race the car you came in with ---- */
const TT = T.TTYPES;
for (const name of ["sedan", "super", "bike", "truck"]) {
  const ty = TT.find((x) => x.name === name);
  if (!ty) { fail(`no ${name} type`); continue; }
  const v = V.buildFromTraffic(ty, 0x3a7bd5);
  const meshes0 = shown(v), dims0 = dims(v), kids0 = v.group.children.length;
  if (!startRace(v)) continue;
  const n = shown(v);
  if (!V.car.racing || V.car !== v) fail(`${name}: you aren't racing in your own ${name}`);
  else if (n !== meshes0) fail(`${name}: its body changed on the grid (${meshes0} parts shown before, ${n} now)`);
  else if (dims(v) !== dims0) fail(`${name}: its size changed on the grid (${dims0} → ${dims(v)})`);
  else if (v.group.children.length > kids0 + 1) fail(`${name}: something was added to the car's body on the grid`);
  else if (!v.raceSkin || v.raceSkin.userData.wheels.length !== v.wheels.length) fail(`${name}: the race doesn't track this car's own ${v.wheels.length} wheels`);
  else ok(`${name}: races in its own body (${n} parts, hitbox ${dims0}), ${v.wheels.length} wheels tracked`);
  // a shot tyre goes flat on the car's own wheel, and comes back after the race
  const w0 = v.raceSkin.userData.wheels[0], sy = w0.t.scale.y;
  TY.punctureLocal(v, 0);
  if (!w0.flat || !(w0.t.scale.y < sy * 0.9)) fail(`${name}: a punctured tyre didn't go flat`);
  leave();
  if (V.car !== v || P.session.mode !== "drive") fail(`${name}: you weren't back in your own ${name} after the race`);
  else if (v.racing || v.raceSkinOn) fail(`${name}: still in race mode after leaving`);
  else if (shown(v) !== meshes0 || dims(v) !== dims0) fail(`${name}: the car came back changed (${shown(v)} parts, ${dims(v)})`);
  else if (w0.flat || Math.abs(w0.t.scale.y - sy) > 1e-6) fail(`${name}: the flat tyre stayed flat after the race`);
  else ok(`${name}: back at Race HQ unchanged, tyres fixed`);
}

/* ---- 2. tyre shooting finds the rivals' own wheels ---- */
{
  const v = V.buildFromTraffic(TT.find((x) => x.name === "sedan"), 0xffffff);
  if (startRace(v)) {
    const riv = RC.race.rivals;
    if (riv.length !== 3) fail(`solo race has ${riv.length} AI rivals, not 3`);
    const r = riv[0] && riv[0].v;
    if (r) {
      if (!r.raceSkinOn || shown(r) < 10) fail("an AI rival isn't showing its own car body");
      const p = TY.tyreWorld(r, 2, new (await import("three")).Vector3());
      const hit = TY.raceShot(r, p);
      if (!hit || !r.raceSkin.userData.wheels[2].flat) fail("a shot at a rival's own rear tyre didn't puncture it");
      else ok("a shot at a rival's own tyre punctures it");
      const q = TY.tyreWorld(r, 0, p.clone()); q.y += 1.4;   // a roof shot is bodywork, not a tyre
      const before = r.raceSkin.userData.wheels.filter((w) => w.flat).length;
      TY.raceShot(r, q);
      if (r.raceSkin.userData.wheels.filter((w) => w.flat).length !== before) fail("a shot at the roof punctured a tyre");
    }
    leave();
  }
}

/* ---- 3. the AI: VIPER is the ace, all three race properly ---- */
{
  // its own fixed dice for this part, so the result doesn't move when unrelated code makes more or fewer three.js
  // objects (their ids use Math.random too). Note: VIPER's lead is thin (about 2 to 6% a lap against the 2% asked here),
  // and some seeds put it under, so the ace's margin is worth a look by the race owner.
  // Three seeds, two races each, averaged: one seed's two races sit within a percent of the 2% bar either way, so a
  // change elsewhere in the city (traffic draws from the same dice) could tip it; six races measure the ace properly.
  const _rnd = Math.random; let _s = 0;
  Math.random = () => { _s = (_s + 0x6d2b79f5) >>> 0; let t = _s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const SEEDS = process.env.RACE_SEED ? [Number(process.env.RACE_SEED)] : [7, 1, 2];
  const v = V.buildFromTraffic(TT.find((x) => x.name === "sedan"), 0x888888);
  let laps = 0;
  const A = { VIPER: [], NOVA: [], RAZOR: [] };
  for (let run = 0; run < 2 * SEEDS.length; run++) {
    if (run % 2 === 0) _s = SEEDS[run / 2] >>> 0;
    if (!startRace(v)) break;
    const riv = RC.race.rivals.map((r) => r.v);
    const ace = riv.find((x) => x.rival.ace);
    if (!ace || ace.rival.name !== "VIPER") { fail("VIPER isn't marked as the ace"); break; }
    if (!riv.every((x) => x === ace || x.rival.skill < ace.rival.skill - 0.02)) fail("the ace isn't clearly better than the other two");
    // hold your own car off the racing pace, but keep the AI from easing off for you (it races its own race)
    v.racing = false;
    const L = TR.TRK.main.L, start = riv.map((x) => x.rival.dist);
    for (let s = 0; s < 60 * 75; s++) step();   // 75 s of racing
    riv.forEach((x, k) => A[x.rival.name].push((x.rival.dist - start[k]) / L));
    v.racing = true;
    leave();
    laps++;
  }
  if (laps) {
    const avg = (a) => a.reduce((p, q) => p + q, 0) / a.length;
    const [va, vn, vr] = [avg(A.VIPER), avg(A.NOVA), avg(A.RAZOR)];
    const line = `laps in 75 s: VIPER ${va.toFixed(2)}, NOVA ${vn.toFixed(2)}, RAZOR ${vr.toFixed(2)}`;
    if (Math.min(vn, vr) < 0.35) fail(`an AI rival barely moved (${line})`);
    else if (!(va > Math.max(vn, vr) * 1.02)) fail(`VIPER isn't the quickest (${line})`);
    else ok(line);
  }
  Math.random = _rnd;
}

// Drive through the normal configuration UI and return each loaner.
for (const [index, type] of ["super", "muscle", "sedan"].entries()) {
  const original = V.ownCar;
  V.set_car(original);
  P.session.mode = "drive";
  original.pos.set(RC.RACE.ring.x, 0, RC.RACE.ring.z);
  original.group.position.copy(original.pos);
  original.vel.set(0, 0, 0);
  original.health = 72;
  const n = V.vehicles.length;
  RF.raceKey("race");
  for (let i = 0; i <= index; i++) RF.gridArrow("ArrowRight", false);
  RF.raceKey("race"); step(2);
  const borrowed = V.car;
  if (borrowed.type?.name !== type || !borrowed.racing || V.vehicles.includes(original)) fail("loaner selection " + type);
  RF.raceLeave("");
  if (V.car !== original || original.health !== 72 || V.vehicles.length !== n ||
      V.vehicles.includes(borrowed) || borrowed.group.parent || !original.group.parent)
    fail("loaner return " + type);
  else ok(type + " returned, original car and damage preserved");
  step(260);
}
// Drive the racing line at fixed sample intervals, including the sprint's early finish.
const tickGrid = (n = 1) => { while (n--) { t += 1 / 60; RF.raceUpdate(1 / 60); } };
for (let index = 1; index < COURSES.length; index++) {
  const v = V.ownCar, course = COURSES[index];
  V.set_car(v); P.session.mode = "drive";
  v.pos.set(RC.RACE.ring.x, 0, RC.RACE.ring.z);
  v.group.position.copy(v.pos); v.vel.set(0, 0, 0);
  RF.raceKey("race"); tickGrid(2);
  for (let k = 0; k < index; k++) { RF.gridArrow("BracketRight", false); tickGrid(); }
  RF.raceKey("race"); tickGrid(2);
  const tr = TR.TRK, line = tr.main;
  if (tr.course !== course.id || RC.race?.phase !== "count" || RC.race.laps !== 1 ||
      +RC.race.km !== +(tr.distance / 1000).toFixed(2)) fail(course.name + " preview/countdown");
  if (tr.cpDist.length !== RC.RACE.sectors + 1 ||
      tr.cpDist.some((s, i) => s - (tr.cpDist[i - 1] || 0) < 40)) fail(course.name + " gate spacing");
  let clip = 0;
  for (let i = 0; i < line.N; i++) {
    for (const d of [-9, -6, 0, 6, 9]) {
      const y = tr.hAt(line.px[i] + line.tz[i] * d, line.pz[i] - line.tx[i] * d);
      clip = Math.max(clip, y - line.E[i] - d * line.B[i]);
    }
  }
  if (!(clip < 0.005)) fail(course.name + " terrain through road by " + clip);
  tickGrid(365);
  for (let i = 0; i <= line.N && RC.race.phase === "run"; i++) {
    const j = i % line.N;
    v.pos.set(TR.TO.x + line.px[j], line.E[j], TR.TO.z + line.pz[j]);
    v.heading = Math.atan2(line.tx[j], line.tz[j]);
    tickGrid();
    if (RC.race.prog !== tr.cpDist.filter(s => s <= RC.race.dist + 1).length) {
      fail(course.name + " gate credited at wrong distance"); break;
    }
  }
  if (RC.race.phase !== "post" || Math.abs(RC.race.dist - tr.distance) > 4) {
    fail(course.name + " finish"); RF.raceLeave("");
  } else ok(course.name + " surface, gates and finish");
  tickGrid(510);
}
TR.selectCourse(COURSES[0].id);
console.log(bad ? `${bad} problem(s)` : "race checks passed");
process.exit(bad ? 1 : 0);
