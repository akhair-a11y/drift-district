// Stage 22.4: OBSTACLE COURSE, headless.
//  - layout: every platform clears the city's buildings, floats high enough for stunt cars underneath, and the
//    whole course is switched off (no collisions, hidden) when nobody plays it; the start is open ground;
//  - the run: you're put on the start platform, held through the countdown; weapons, police and the cheat off;
//  - an autopilot runs the whole course on the keyboard only (walk, sprint, jump, climb): stepping stones, the
//    narrow walkway, the ramp, both rotating barriers, the sliding platform, the wall, the lift, the finish;
//  - each piece on its own: the sliding platform and the lift carry you (no falling through, end to end, many
//    times), a barrier knocks you, a fall puts you back on your checkpoint before you land, unhurt;
//    checkpoints only count in order; a fall after finishing puts you back on the finish;
//  - solo best time kept; with a friend: your place follows their checkpoints, the first to finish wins; a
//    friend's run shows the course here without collisions; quitting puts you back where you started with the
//    course off; moving the place moves the course (stage 27); map drawing.
// Exit code 1 on any failure.   npm run check:obstacle
import { bootGame } from "./headless.mjs";

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const m = await bootGame();
const { ui } = await import("../src/game/ctx.js");
const A = await import("../src/game/activity.js");
const AP = await import("../src/game/activity-places.js");
const OBm = await import("../src/game/mg-obstacle.js");
const MT = await import("../src/game/moving-tops.js");
const SC = await import("../src/game/00-scene.js");
const ON = await import("../src/game/23-online.js");
const IN = await import("../src/game/06-skids-input.js");
const C = m["01"], CB2 = m["02"], P = m["05"], LW = m["11"], CB = m["18"];
const S = m["35"];
const keys = IN.keys, pl = P.player;
let fails = 0;
const fail = (msg) => { fails++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
const guard = (name, fn) => { try { fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };
const el = () => ({ style: {}, dataset: {}, innerHTML: "", textContent: "" });
ui.actHudRef = { current: el() }; ui.actBigRef = { current: el() }; ui.actResRef = { current: el() };
const card = () => (ui.actHudRef.current.style.display === "block" ? ui.actHudRef.current.innerHTML.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ") : "");
let t = 0;
const tick = () => { t += 1 / 60; LW.law.stars = 0; S.step(1 / 60, t); };
const run = (sec) => { for (let i = 0; i < Math.round(sec * 60); i++) tick(); };
const phase = () => (A.actCur() ? A.actCur().phase : "none");
const cur = () => A.actCur();
const keysOff = () => { keys.f = keys.b = keys.l = keys.r = keys.hb = keys.nitro = false; };
const putAt = (x, z) => { A.dismountNow(x, z, 0); run(0.1); };
CB.set_camDist(3);   // movement follows camYaw (first person): the autopilot steers with it

run(1);
const L = OBm.OB_LAYOUT;
const p0 = AP.place("obstacle");
if (!p0) { console.log("FAIL no obstacle place"); process.exit(1); }
const W = (lx, lz) => AP.toWorld(AP.place("obstacle"), lx, lz);
const courseCols = () => C.gridMap ? [...new Set([...C.gridMap.values()].flat())].filter((c) => c.course) : [];

// ---------------------------------------------------------------- layout
guard("layout", () => {
  const Cc = OBm.obstacleCourse();
  let worst = 99;
  for (const q of Cc.plats) {
    for (const c of C.nearColliders((q.r[0] + q.r[1]) / 2, (q.r[2] + q.r[3]) / 2, 20)) {
      if (c.course) continue;
      if (c.x1 > q.r[0] - 1.5 && c.x0 < q.r[1] + 1.5 && c.z1 > q.r[2] - 1.5 && c.z0 < q.r[3] + 1.5 && c.h > q.top - 4) fail(`platform ${q.k} overlaps a building (top ${c.h})`);
    }
    worst = Math.min(worst, q.top - (q.kind === 5 ? 2.3 : 0.6));
  }
  const low = Math.min(...courseCols().map((c) => c.y0));
  if (low < 8.4) fail(`the course's underside is ${low.toFixed(1)} m up: stunt cars jump to about 6 m`);
  if (courseCols().some((c) => !c.off)) fail("course collisions on with nobody playing");
  if (Cc.group.visible) fail("course shown with nobody playing");
  if (MT.MOVING_TOPS.some((o) => o.course && o.on)) fail("moving platforms standable with nobody playing");
  ok(`${Cc.plats.length} platforms, ${courseCols().length} collision boxes, underside ${low.toFixed(1)} m+ (stunt cars pass under), all off and hidden when idle`);
  putAt(p0.x, p0.z); run(0.5);
  if (Math.hypot(pl.pos.x - p0.x, pl.pos.z - p0.z) > 0.6 || pl.pos.y > 0.5) fail("the start isn't open ground");
  if (!/START OBSTACLE COURSE/.test(A.actHint())) fail(`no prompt at the start: "${A.actHint()}"`);
});

// ---------------------------------------------------------------- the autopilot (keys only)
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const yawTo = (x, z) => Math.atan2(x - pl.pos.x, z - pl.pos.z);
const D = () => cur().ctx.data.R;
const course = () => OBm.obstacleCourse();
let failedAt = "";
function steer(x, z, sprint) { CB.set_camYaw(yawTo(x, z)); keys.f = true; keys.nitro = !!sprint; }
// walk to a spot (on the same level), stop there
function walkTo(lx, lz, sprint = false, tol = 0.35, maxT = 12) {
  const [x, z] = W(lx, lz);
  for (let k = 0; k < maxT * 60; k++) {
    if (Math.hypot(x - pl.pos.x, z - pl.pos.z) < tol) { keysOff(); return true; }
    steer(x, z, sprint && Math.hypot(x - pl.pos.x, z - pl.pos.z) > 2.5);
    tick();
    if (respawned()) return false;
  }
  keysOff();
  failedAt = `walkTo ${lx},${lz} timed out at ${pl.pos.x.toFixed(1)},${pl.pos.y.toFixed(1)},${pl.pos.z.toFixed(1)}`;
  return false;
}
let falls0 = 0;
const respawned = () => { if (D().falls !== falls0) { failedAt ||= `fell near ${pl.pos.x.toFixed(1)},${pl.pos.z.toFixed(1)}`; return true; } return false; };
// jump from where you stand to a spot (with air control: hold forward only while you'd fall short)
function jumpTo(lx, lz, ly, fromL) {
  if (fromL && !walkTo(fromL[0], fromL[1], false, 0.25)) return false;
  const [x, z] = W(lx, lz);
  CB.set_camYaw(yawTo(x, z)); keys.f = true; keys.nitro = false;
  tick(); tick();
  keys.hb = true; tick(); keys.hb = false;
  for (let k = 0; k < 4 * 60; k++) {
    const a = pl.air;
    if (!a) break;
    // where would I land with no more input? (vertical: y + vy t - 6.5 t^2 = ly)
    const dy = pl.pos.y - ly, tl = (a.vy + Math.sqrt(Math.max(0, a.vy * a.vy + 26 * dy))) / 13;
    const d = Math.hypot(x - pl.pos.x, z - pl.pos.z), sp = Math.hypot(a.vx, a.vz);
    CB.set_camYaw(yawTo(x, z));
    keys.f = sp * tl < d - 0.2; keys.b = sp * tl > d + 0.8;
    tick();
    if (respawned()) { keysOff(); return false; }
  }
  keysOff(); run(0.2);
  if (respawned()) return false;
  if (Math.abs(pl.pos.y - ly) > 0.4) { failedAt = `jump to ${lx},${lz} landed at y ${pl.pos.y.toFixed(1)}`; return false; }
  return true;
}
// wait until a mover is (about) at one end and resting there
function waitMover(k, end) {
  const mv = course().movers[k];
  for (let i = 0; i < 30 * 60; i++) { if (Math.abs(mv.u - end) < 1e-3) { const u0 = mv.u; tick(); if (Math.abs(mv.u - u0) < 1e-6) return true; } else tick(); }
  failedAt = `mover ${k} never reached ${end}`; return false;
}
// ride a mover from end a to end b: step on, wait, check it carried me, step off
function ride(k, onL, offL) {
  const mv = course().movers[k];
  if (!waitMover(k, 0)) return false;
  // just arrived: give it a moment to settle, then hop on
  if (!walkTo(onL[0], onL[1], false, 0.3)) return false;
  for (let i = 0; i < 30 * 60 && !(Math.abs(mv.u - 1) < 1e-3); i++) { tick(); if (respawned()) return false; if (Math.abs(pl.pos.y - mv.top.pos.y) > 0.05 && !pl.air) { failedAt = `on mover ${k}: y ${pl.pos.y.toFixed(2)} vs top ${mv.top.pos.y.toFixed(2)}`; return false; } }
  const [mx, mz] = [mv.top.pos.x, mv.top.pos.z];
  if (Math.hypot(pl.pos.x - mx, pl.pos.z - mz) > 1.4) { failedAt = `mover ${k} didn't carry me (${pl.pos.x.toFixed(1)},${pl.pos.z.toFixed(1)} vs ${mx.toFixed(1)},${mz.toFixed(1)})`; return false; }
  return walkTo(offL[0], offL[1], false, 0.35);
}
// cross the barrier deck along a line, starting when the arms will stay clear of me all the way
function crossBars(fromL, toL, speed = 8.2) {
  if (!walkTo(fromL[0], fromL[1], false, 0.3)) return false;
  const bars = course().bars, len = Math.hypot(toL[0] - fromL[0], toL[1] - fromL[1]);
  const clearFor = (t0) => {
    for (let s = 0; s <= len / speed + 0.5; s += 0.05) {
      const u = Math.min(1, s * speed / len), x = fromL[0] + (toL[0] - fromL[0]) * u, z = fromL[1] + (toL[1] - fromL[1]) * u;
      for (const b of bars) {
        const a = b.w * (t0 + s + 0.1), ca = Math.cos(a), sa = -Math.sin(a), dx = x - b.px, dz = z - b.pz;
        const al = Math.max(-b.half, Math.min(b.half, dx * ca + dz * sa));
        if (Math.hypot(dx - al * ca, dz - al * sa) < 1.0) return false;
      }
    }
    return true;
  };
  for (let i = 0; i < 20 * 60 && !clearFor(t); i++) tick();
  const k0 = D().knocks;
  if (!walkTo(toL[0], toL[1], true, 0.4)) return false;
  if (D().knocks !== k0) { failedAt = "knocked crossing the barriers"; return false; }
  return true;
}
// walk into the wall and climb it (SPACE at the face)
function climbWall(faceL, topL, ly) {
  if (!walkTo(faceL[0], faceL[1], false, 0.3)) return false;
  const [x, z] = W(topL[0], topL[1]);
  for (let i = 0; i < 3 * 60 && Math.abs(pl.pos.y - ly) > 0.1; i++) {
    CB.set_camYaw(yawTo(x, z)); keys.f = true;
    keys.hb = i % 20 === 5;
    tick();
    if (respawned()) { keysOff(); return false; }
  }
  keysOff(); run(0.3);
  if (Math.abs(pl.pos.y - ly) > 0.15) { failedAt = `didn't get up the wall (y ${pl.pos.y.toFixed(2)})`; return false; }
  return walkTo(topL[0], topL[1]);
}

const flown = {};
function startRun() {
  putAt(p0.x, p0.z); run(0.3);
  A.actKey("race"); run(0.6);
}
guard("run", () => {
  LW.law.stars = 0;
  putAt(p0.x + 1, p0.z + 1); run(0.3);
  const startPos = pl.pos.clone();
  CB.set_god(true); run(0.1);
  A.actKey("race"); run(0.6);
  if (phase() !== "count") { fail(`didn't open (${phase()}) ${card()}`); return; }
  if (CB.god) fail("the cheat stayed on");
  const s = D().slot;
  if (Math.abs(pl.pos.y - 9) > 0.05 || Math.hypot(pl.pos.x - s.x, pl.pos.z - s.z) > 0.1) fail(`not on the start platform (${pl.pos.x.toFixed(1)}, ${pl.pos.y.toFixed(1)}, ${pl.pos.z.toFixed(1)})`);
  if (courseCols().some((c) => c.off) || !course().group.visible) fail("course not on for the run");
  keys.f = true; keys.nitro = true;
  for (let i = 0; i < 400 && phase() === "count"; i++) tick();
  keysOff();
  if (Math.hypot(pl.pos.x - s.x, pl.pos.z - s.z) > 0.4 || Math.abs(pl.pos.y - s.y) > 0.1) fail(`moved during the countdown (${pl.pos.x.toFixed(1)}, ${pl.pos.y.toFixed(1)})`);
  if (phase() !== "run") { fail(`no GO (${phase()})`); return; }
  CB.mouse.l = true; run(0.1);
  if (CB.mouse.l) fail("fire button not released (weapons on)");
  falls0 = D().falls;
  const hp0 = CB.pl.hp;
  // the way round
  const steps = [
    ["stone 1", () => jumpTo(-12, -5.5, 9.3, [-12, -9.4])],
    ["stone 2", () => jumpTo(-13.5, 0, 9.7, [-12.6, -3.9])],
    ["stone 3", () => jumpTo(-11.5, 5.5, 10.1, [-12.8, 1.6])],
    ["walkway", () => walkTo(-11, 7.0) && walkTo(-11, 10.3) && walkTo(-11, 12.5)],
    ["checkpoint 1", () => D().cp === 1 || ((failedAt = `cp ${D().cp}`), false)],
    ["ramp", () => walkTo(-9.5, 13) && walkTo(-0.5, 13, true, 0.3) && (Math.abs(pl.pos.y - 12.5) < 0.1 || ((failedAt = `top of the ramp at y ${pl.pos.y.toFixed(2)} x ${pl.pos.x.toFixed(2)}`), false))],
    ["barriers", () => walkTo(-0.6, 15.3) && crossBars([-0.6, 15.3], [12, 15.3])],
    ["to the sliding platform", () => walkTo(12, 11) && walkTo(11.5, 10.6)],
    ["sliding platform", () => ride(0, [11.5, 8.6], [11.5, -10.5])],
    ["checkpoint 2", () => D().cp === 2 || ((failedAt = `cp ${D().cp}`), false)],
    ["climb wall", () => climbWall([9.6, -11.5], [6, -11.5], 14.2)],
    ["checkpoint 3", () => D().cp === 3 || ((failedAt = `cp ${D().cp}`), false)],
    ["lift", () => walkTo(2.6, -12) && ride(1, [-0.4, -12], [-1.5, -12])],
    ["finish", () => jumpTo(-6.25, -12, 17.5, [-2.2, -12])],
  ];
  for (const [name, fn] of steps) {
    failedAt = "";
    if (!fn()) { fail(`autopilot: ${name}: ${failedAt}`); keysOff(); A.actKey("quit"); run(0.5); return; }
  }
  run(0.3);
  const c = cur();
  if (!c || c.done !== 1) { fail(`didn't finish (${c && c.done} ${c && c.msg}, cp ${D().cp})`); A.actKey("quit"); run(0.5); return; }
  flown.time = c.score;
  if (CB.pl.hp < hp0 - 1) fail(`took ${Math.round(hp0 - CB.pl.hp)} damage on the way`);
  if (!store.get("dd-obstacle-pb")) fail("best time not kept");
  ok(`run by an autopilot on the keyboard: stones, walkway, ramp, both barriers, sliding platform, wall climb, lift, finish in ${A.actFmt(c.score)}, ${D().falls} falls, no damage, best time kept`);
  // a fall after finishing (waiting on the others) puts you back on the finish
  pl.pos.set(pl.pos.x + 4, 12, pl.pos.z); pl.air = { vx: 0, vz: 0, vy: 0, chute: false, t: 0.4, hbPrev: true, openT: 0, noChute: true, jump: true };
  run(1.5);
  if (Math.abs(pl.pos.y - 17.5) > 0.1) fail(`fell after finishing: at y ${pl.pos.y.toFixed(1)}`);
  // results, then back where you started, course off
  run(12);
  if (cur()) { A.actKey("quit"); run(0.5); }
  if (P.session.mode !== "foot" || pl.pos.distanceTo(startPos) > 1.5) fail(`not put back where you started (${pl.pos.distanceTo(startPos).toFixed(1)} m away)`);
  if (!CB.god) fail("the cheat wasn't given back");
  CB.set_god(false);
  if (courseCols().some((c) => !c.off) || course().group.visible || MT.MOVING_TOPS.some((o) => o.course && o.on)) fail("course left on after the run");
  else ok("afterwards: back where you started, cheat back, course off and hidden");
});

// ---------------------------------------------------------------- the pieces, one at a time
function into() { for (let i = 0; i < 5 && cur(); i++) { A.actKey("quit"); run(0.6); } startRun(); for (let i = 0; i < 400 && phase() === "count"; i++) tick(); falls0 = D().falls; return phase() === "run"; }
const stand = (lx, lz, y) => { const [x, z] = W(lx, lz); pl.pos.set(x, y, z); pl.vel.set(0, 0, 0); pl.air = null; pl.down = 0; CB.pl.onObj = null; };
// ---------------------------------------------------------------- the jumps the way a person does them (Dec 14: his report)
// Hold W the whole way (walking or sprinting), press SPACE anywhere in the last 1.5 m before the edge, or a moment
// after stepping off it, let go of W a quarter second after landing. Every jump must land and stay, every time.
guard("human", () => {
  if (!into()) { fail("couldn't start for the human jumps"); return; }
  const P = L.PLATS;
  const inside = (k, lx, lz) => { const [cx, cz, , w, l] = P[k]; return Math.abs(lx - cx) <= w / 2 && Math.abs(lz - cz) <= l / 2; };
  // [name, from platform, to platform, run-up start (local), target (local), lift]
  const J = [
    ["start to stone 1", 0, 1, [-12, -12], [-12, -5.5]],
    ["stone 1 to stone 2", 1, 2, [-11.6, -7], [-13.5, 0]],
    ["stone 2 to stone 3", 2, 3, [-14, -1.5], [-11.5, 5.5]],
    ["lift to the finish", null, 9, [1.2, -12], [-6.25, -12], true],
  ];
  let tries = 0, bad = [];
  for (const [name, from, to, a, b, lift] of J) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len;
    let edge = 0;   // how far along the line the edge you jump from is
    for (let s = 0; s < len; s += 0.01) { const x = a[0] + ux * s, z = a[1] + uz * s; if (lift ? x < -2.4 : !inside(from, x, z)) { edge = s; break; } }
    for (const sprint of [false, true]) for (const before of [1.5, 1.0, 0.5, 0.1, -0.15]) {
      tries++;
      if (!cur() || cur().done || phase() !== "run") { const m0 = cur() && cur().msg; if (!into()) { fail("couldn't restart for the human jumps"); return; } if (m0 && !/TIME/i.test(m0)) fail(`a jump ended the run: ${m0}`); }
      CB.pl.hp = 100;
      if (lift) { waitMover(1, 1); stand(a[0], a[1], course().movers[1].top.pos.y); }
      else stand(a[0], a[1], P[from][2]);
      run(0.15); falls0 = D().falls;
      const [tx, tz] = W(b[0], b[1]), [ax, az] = W(a[0], a[1]);
      keys.f = true; keys.nitro = sprint;
      let jumped = false, landedT = -1, why = "";
      for (let i = 0; i < 6 * 60; i++) {
        CB.set_camYaw(yawTo(tx, tz));
        const along = (pl.pos.x - ax) * (tx - ax) / Math.hypot(tx - ax, tz - az) + (pl.pos.z - az) * (tz - az) / Math.hypot(tx - ax, tz - az);
        if (!jumped && along >= edge - before) { keys.hb = true; jumped = true; }
        tick(); keys.hb = false;
        if (D().falls !== falls0) { why = "fell"; break; }
        if (jumped && landedT < 0 && !pl.air && !pl.climb && i > 5) landedT = i;
        if (landedT >= 0 && i - landedT === 15) keysOff();
        if (landedT >= 0 && i - landedT > 75) break;
      }
      keysOff();
      const tp = P[to];
      if (!why && Math.abs(pl.pos.y - tp[2]) > 0.1) why = `ended at y ${pl.pos.y.toFixed(2)}`;
      if (why) bad.push(`${name} ${sprint ? "sprint" : "walk"} ${before >= 0 ? before + " m before the edge" : "a moment after stepping off"}: ${why}`);
    }
  }
  if (bad.length) fail(`${bad.length} of ${tries} jumps done the way a person does them didn't make it: ${bad.slice(0, 4).join("; ")}`);
  else ok(`${tries} jumps done the way a person does them (W held, walking or sprinting, SPACE from 1.5 m before the edge to just after stepping off) all land and stay`);
  for (let i = 0; i < 5 && cur(); i++) { A.actKey("quit"); run(0.6); }
});
guard("pieces", () => {
  if (!into()) { fail("couldn't start for the piece checks"); return; }
  // the sliding platform carries you end to end, many times over, never through
  const mv = course().movers[0];
  waitMover(0, 0);
  stand(11.5, 8.6, 12.5); run(0.1);
  let worst = 0, laps = 0, lastU = mv.u, off = false;
  for (let i = 0; i < 40 * 60; i++) {
    tick();
    if (pl.air || Math.abs(pl.pos.y - mv.top.pos.y) > 0.05) { off = true; break; }
    worst = Math.max(worst, Math.hypot(pl.pos.x - mv.top.pos.x, pl.pos.z - mv.top.pos.z));
    if (lastU < 0.999 && mv.u >= 0.999) laps++;
    lastU = mv.u;
  }
  if (off) fail(`fell off / through the sliding platform (y ${pl.pos.y.toFixed(2)}, top ${mv.top.pos.y.toFixed(2)})`);
  else if (laps < 2) fail(`sliding platform made ${laps} trips in 40 s`);
  else ok(`sliding platform: stood on it for 40 s, ${laps * 2} trips, carried along (drift ${worst.toFixed(2)} m), never fell through`);
  // the lift: up and down, carried
  const lf = course().movers[1];
  waitMover(1, 0);
  stand(-0.4, -12, 14.2); run(0.1);
  let lo = 99, hi = 0; off = false;
  for (let i = 0; i < 25 * 60; i++) {
    tick();
    if (pl.air || Math.abs(pl.pos.y - lf.top.pos.y) > 0.05) { off = true; break; }
    lo = Math.min(lo, pl.pos.y); hi = Math.max(hi, pl.pos.y);
  }
  if (off) fail(`fell off / through the lift (y ${pl.pos.y.toFixed(2)}, top ${lf.top.pos.y.toFixed(2)})`);
  else if (hi - lo < 3) fail(`lift only moved ${(hi - lo).toFixed(1)} m`);
  else ok(`lift: rode it up and down for 25 s (${lo.toFixed(1)} to ${hi.toFixed(1)} m), never fell through`);
  // a barrier knocks you
  const b = course().bars[0];
  const k0 = D().knocks;
  let hit = false;
  for (let i = 0; i < 10 * 60 && !hit; i++) {
    // stand 1.6 m out on the arm's path, a little ahead of it
    const a = b.w * (t + 0.15), r = 1.6;
    stand(b.px + r * Math.cos(a), b.pz - r * Math.sin(a), b.top); tick();
    hit = D().knocks > k0;
  }
  if (!hit || !pl.air || Math.hypot(pl.air.vx, pl.air.vz) < 3) fail(`barrier didn't knock (${D().knocks - k0} knocks)`);
  else ok(`a rotating barrier knocks you (${Math.hypot(pl.air.vx, pl.air.vz).toFixed(1)} m/s shove and a hop)`);
  run(1.5);
  // a fall: back on the checkpoint before you land, unhurt
  CB.pl.hp = 100;
  D().cp = 1; falls0 = D().falls;
  stand(0, 0, 10); pl.air = { vx: 0, vz: 0, vy: 0, chute: false, t: 0.4, hbPrev: true, openT: 0, noChute: true, jump: true };
  let minY = 99;
  for (let i = 0; i < 3 * 60; i++) { tick(); minY = Math.min(minY, pl.pos.y); }
  const cp1 = W(-12.5, 13);
  if (D().falls !== falls0 + 1 || Math.hypot(pl.pos.x - cp1[0], pl.pos.z - cp1[1]) > 0.5 || Math.abs(pl.pos.y - 10.1) > 0.05) fail(`fall didn't return you to checkpoint 1 (at ${pl.pos.x.toFixed(1)}, ${pl.pos.y.toFixed(1)}, ${pl.pos.z.toFixed(1)})`);
  else if (minY < 5) fail(`fell to ${minY.toFixed(1)} m before being caught`);
  else if (CB.pl.hp < 100) fail(`a fall hurt you (${CB.pl.hp})`);
  else ok(`a fall puts you back on checkpoint 1 before you land (caught at ${minY.toFixed(1)} m), unhurt`);
  // checkpoints only in order: standing on checkpoint 3 from checkpoint 1 doesn't count
  stand(5, -12, 14.2); run(0.3);
  if (D().cp !== 1) fail(`checkpoint 3 counted from checkpoint 1 (cp ${D().cp})`);
  stand(-6, -12, 17.5); run(0.3);
  if (cur().done) fail("finish counted without the checkpoints");
  else ok("checkpoints and the finish only count in order");
  A.actKey("quit"); run(0.5);
});

// ---------------------------------------------------------------- came by car: back in it after
guard("car", () => {
  for (let i = 0; i < 5 && cur(); i++) { A.actKey("quit"); run(0.6); }
  const V = m["04"], v = V.ownCar;
  putAt(p0.x + 2, p0.z); 
  v.pos.set(p0.x + 2, 0, p0.z); v.vel.set(0, 0, 0); v.heading = 0; V.set_car(v); A.seatNow(v); run(0.5);
  if (P.session.mode !== "drive") { fail("couldn't sit in the car for the car check"); return; }
  A.actKey("race"); run(0.6);
  if (phase() !== "count" || P.session.mode !== "foot" || Math.abs(pl.pos.y - 9) > 0.05) fail(`arriving by car: not on foot on the start platform (${phase()}, ${P.session.mode}, y ${pl.pos.y.toFixed(1)})`);
  for (let i = 0; i < 400 && phase() === "count"; i++) tick();
  A.actKey("quit"); run(0.6);
  if (P.session.mode !== "drive" || V.car !== v || v.pos.distanceTo(new (pl.pos.constructor)(p0.x + 2, v.pos.y, p0.z)) > 1) fail(`came by car: not back in it (${P.session.mode})`);
  else ok("came by car: quitting puts you back in it where you left it");
  A.dismountNow(p0.x, p0.z, 0); run(0.3);
});

// ---------------------------------------------------------------- with a friend
const net = SC.net;
net.state = "on"; net.id = "me1"; net.host = "me1"; net.name = "Abby"; net.ws = { readyState: 1, send() {} };
ON.addPeer("p2", "Sam");
const fr = net.peers.get("p2");
guard("friend", () => {
  putAt(p0.x, p0.z);
  fr.st = { m: "f", p: [p0.x + 2, 0, p0.z], h: 0 }; fr.x = p0.x + 2; fr.z = p0.z; fr.y = 0;
  A.actKey("race"); run(0.3);
  fr.st.ac = [cur().sid, 0, 0, 0, 0]; run(0.2);
  if (cur().members.length !== 2) fail(`friend didn't join (${cur().members})`);
  A.actKey("race"); run(0.2);
  fr.st.ac = [cur().sid, 1, 0, 0, 0];
  for (let i = 0; i < 400 && phase() === "count"; i++) tick();
  fr.st.ac = [cur().sid, 2, 0, 0, 2]; run(0.2);
  if (!/2nd of 2/.test(card())) fail(`place doesn't follow the friend's checkpoints: ${card()}`);
  fr.st.ac = [cur().sid, 2, 0, 0, 0]; run(0.2);
  if (!/1st of 2/.test(card())) fail(`place with the friend behind: ${card()}`);
  else ok("with a friend: your place follows their checkpoints (2nd of 2, then 1st of 2)");
  fr.st.ac = [cur().sid, 2, 48.2, 1, 4]; run(0.2);
  const c = cur();
  c.ctx.finish(61); run(0.4);
  if (phase() !== "results" || c.res.won || c.res.place !== 2) fail(`friend first: ${phase()} won=${c.res && c.res.won} place=${c.res && c.res.place}`);
  else ok("the first to the finish wins (friend 0:48.2 beats you 1:01.0)");
  A.actKey("quit"); run(0.5);
  fr.st.ac = null;
  // the friend runs it without me: I see the course, but it's not solid for me
  fr.st.ao = ["s9", "obstacle", 2, 100, ["p2"], 1, {}]; run(0.3);
  if (!course().group.visible) fail("a friend's run isn't shown here");
  if (courseCols().some((c) => !c.off)) fail("a friend's run switched collisions on for me");
  else ok("a friend's run shows the course here (moving in step) without collisions");
  fr.st.ao = null; run(0.3);
  if (course().group.visible) fail("course still shown after the friend's run");
});
net.state = "off"; net.peers.clear();

// ---------------------------------------------------------------- moved by the map work (stage 27)
guard("move", () => {
  const x0 = p0.x, z0 = p0.z;
  AP.movePlace("obstacle", x0 + 10, z0 - 6);
  const c = OBm.obstacleCourse();
  const q = c.plats[0], [ex, ez] = AP.toWorld(AP.place("obstacle"), -12, -12);
  if (Math.abs((q.r[0] + q.r[1]) / 2 - ex) > 0.01 || Math.abs((q.r[2] + q.r[3]) / 2 - ez) > 0.01) fail("course didn't follow movePlace");
  else ok("movePlace moves the whole course (platforms, movers, barriers, checkpoints)");
  AP.movePlace("obstacle", x0, z0);
  OBm.obstacleCourse();
  if (courseCols().some((c) => !c.off)) fail("old course left solid after the move");
});

// ---------------------------------------------------------------- map drawing
guard("map", () => {
  if (!into()) { fail("couldn't start for the map check"); return; }
  const calls = [];
  const g = new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => calls.push(k)), set: (o, k, v) => { o[k] = v; return true; } });
  A.drawActMini(g, pl.pos.x, pl.pos.z, 0.5, 1, 60);
  let rings = 0;
  A.drawActBig(() => {}, () => {}, () => rings++);
  if (!calls.includes("fillRect") || !calls.includes("arc") || rings < 4) fail(`map drawing: mini ${calls.length} calls, big ${rings} rings`);
  else ok(`minimap draws the course and the next checkpoint, the map marks ${rings} checkpoints and the finish`);
  A.actKey("quit"); run(0.5);
});

console.log(fails ? `\n${fails} FAILED` : "\nall obstacle course checks passed");
process.exit(fails ? 1 : 0);
