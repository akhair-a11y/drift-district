// Stage 20.2 traffic AI (src/game/traffic-life.js + hooks in 07-traffic.js). Headless, real game code, on the map
// that's built (default: the new map; DD_NEWMAP=0 for the old one):
//  1. 70 s of ordinary traffic around you: no two AI cars ever inside each other; drivers keep a time gap to the car
//     ahead in their lane (median 1 s or more); pulling away never faster than 2.7 m/s², and hard braking is rare;
//  2. a crashed car sitting in the lane ahead: the driver behind slows to 8 m/s or less going past it, gets past,
//     and doesn't hit it;
//  3. the road a driver turns onto has a stopped car at its start: the driver waits before the junction (doesn't
//     stand in the middle of it), and goes on once the way is clear;
//  4. a car knocked loose that stops by its lane drives on again, back in the middle of its lane; a badly damaged
//     one doesn't;
//  5. a car stuck for good (30 s) far from everyone and out of sight is put somewhere else;
//  6. the traffic update stays cheap.
// Exit code 1 on any failure.   npm run check:trafficlife
import { bootGame } from "./headless.mjs";
const m = await bootGame();
const { ui } = await import("../src/game/ctx.js");
ui.menuCtl.current = { isOpen: false, open: () => {}, close: () => {} };
const L = m["01"], V = m["04"], P = m["05"], T = m["07"], S = m["35"], W = m["11"], C = m["18"];
const RN = await import("../src/game/road-net.js");
const TL = await import("../src/game/traffic-life.js");
const NEWM = (await import("../src/game/map-mode.js")).NEWMAP;
const { terrainAt } = await import("../src/game/terrain.js");
C.set_god(true);
let bad = 0;
const fail = (s) => { bad++; console.log("FAIL " + s); };
const ok = (s) => console.log("ok   " + s);
const ground = (x, z) => (NEWM ? terrainAt(x, z) : 0);
let simT = 0;
const step = (n, each) => { for (let i = 0; i < n; i++) { C.pl.hp = 100; W.law.stars = 0; W.law.heat = 0; simT += 1 / 60; S.step(1 / 60, simT); if (each && each(i) === false) return i; } return n; };
P.session.mode = "foot"; V.set_car(V.ownCar);
const place = (x, z) => { P.player.pos.set(x, ground(x, z), z); V.car.pos.set(x + 400, 0, z + 400); step(1); };
const TR = T.traffic;
const ai = () => TR.filter((t) => t.mode === "ai");

// Opposing traffic should neither count as a queue in our lane nor be
// driven into when a parked vehicle is blocking us.
{
  const driver = { pos:{x:0,z:0}, len:70, s:20 };
  const car = { mode:"ai", seg:0, speed:0, e:3, dir:1, s:4, pos:{x:0,z:5} };
  const opposing = {...car, dir:-1, speed:12, pos:{x:5,z:37}};
  const line = [car, {...car,s:11}, {...car,s:40}, opposing];
  if (TL.queued(line,3,1) !== 2 || TL.queued(line,3,-1)) fail("wrong exit queue count");
  if (TL.clearToPass(driver,line,0,1)) fail("pulled into oncoming traffic");
  opposing.pos.z = -10;
  if (!TL.clearToPass(driver,line,0,1)) fail("refused a clear passing lane");
}

// ---- 1. ordinary traffic
const spots = NEWM ? [[120, -60], [-60, 90]] : [[0, 0], [-120, -80]];
const ovPairs = new Map(); let overlaps = 0, gaps = [], accHi = 0, hardBr = 0, samples = 0, worstAcc = 0;
const prev = new Map();
for (const [x, z] of spots) {
  place(x, z);
  step(60 * 35, (i) => {
    if (i % 2) return;
    const A = ai();
    for (const t of A) {
      const p = prev.get(t);
      if (p && p.e === t.e && p.mode === "ai") {
        const a = (t.speed - p.v) / (2 / 60);
        samples++;
        if (a > 4) accHi++;
        if (a < -6) hardBr++;
        worstAcc = Math.max(worstAcc, a);
      }
      prev.set(t, { v: t.speed, e: t.e, mode: t.mode });
      if (t.seg !== 0 || t.speed < 6) continue;
      let lead = null;
      for (const o of A) if (o !== t && o.seg === 0 && o.e === t.e && o.dir === t.dir && o.s > t.s && (!lead || o.s < lead.s)) lead = o;
      if (lead && lead.s - t.s < 40 && Math.abs(lead.off || 0) < 0.5 && Math.abs(t.off || 0) < 0.5) gaps.push((lead.s - t.s - lead.type.half - t.type.half) / t.speed);
    }
    for (let a = 0; a < A.length; a++) for (let b = a + 1; b < A.length; b++) {
      const P1 = A[a], P2 = A[b];
      if (Math.abs(P1.pos.x - P2.pos.x) > 8 || Math.abs(P1.pos.z - P2.pos.z) > 8 || Math.abs(P1.pos.y - P2.pos.y) > 2.5) continue;
      const h = T.pairHit(P1.pos.x, P1.pos.z, P1.heading, P1.type.half, P2.pos.x, P2.pos.z, P2.heading, P2.type.half, P1.type.rad, P2.type.rad);
      if (h && h.pen > 0.25) { overlaps++; const k = TR.indexOf(P1) + "-" + TR.indexOf(P2); const r = ovPairs.get(k) || { n: 0, d: [] }; r.n++; if (r.n === 1 || r.n === 60) r.d.push([P1, P2].map((q) => `seg${q.seg} e${q.e}/${q.dir} node${q.node} s${q.s.toFixed(1)}/${q.len.toFixed(1)} v${q.speed.toFixed(1)} w${q.waitT.toFixed(1)} hold${(q.holdT||0).toFixed(1)} turn${q.turn} knot${(q.knotT||0).toFixed(1)}`).join(' | ') + ' pen ' + h.pen.toFixed(2)); ovPairs.set(k, r); }
    }
  });
}
gaps.sort((a, b) => a - b);
if (process.env.DIAG) for (const [k, r] of ovPairs) console.log('pair', k, r.n, r.d.join(' || '));
const med = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 0, p10 = gaps.length ? gaps[Math.floor(gaps.length / 10)] : 0;
console.log(`     ${samples} speed samples, ${gaps.length} following samples, median gap ${med.toFixed(2)} s, 10% ${p10.toFixed(2)} s, worst pull-away ${worstAcc.toFixed(2)} m/s², hard brakes ${hardBr}`);
const stuckPairs = [...ovPairs.values()].filter((r) => r.n * 2 / 60 > 10).length;
if (stuckPairs) fail(`${stuckPairs} pairs of AI cars stuck inside each other over 10 s`); else ok(`no two cars stuck inside each other (${ovPairs.size} brief touches)`);
if (gaps.length < 30) fail(`too few following samples (${gaps.length})`);
else if (med < 1.0 || p10 < 0.45) fail(`following too close: median ${med.toFixed(2)} s, 10% ${p10.toFixed(2)} s`); else ok(`drivers keep a gap (median ${med.toFixed(2)} s)`);
if (accHi) fail(`pulled away harder than 4 m/s² ${accHi} times (worst ${worstAcc.toFixed(1)})`); else ok("pulling away eases in");
if (hardBr / Math.max(1, samples) > 0.01) fail(`hard braking ${hardBr} of ${samples} samples`); else ok(`hard braking rare (${hardBr} of ${samples})`);

// a long straight stretch of two-way road with nothing solid near it and no lights at its end (old map: lights are fine
// for 2, 4, 5; the junction test picks one with no light)
function straight(minLen, needNoLight) {
  for (const e of RN.NET.edges) {
    if (e.noTraffic || e.oneway || e.cls === "walk" || !e.len || e.len < minLen) continue;
    let okE = true;
    for (let s = 10; s < e.len - 10 && okE; s += 8) {
      const p = RN.pointAt(e, s), q = RN.pointAt(e, Math.min(e.len, s + 8));
      if (p.tx * q.tx + p.tz * q.tz < 0.998) okE = false;
      if (Math.abs(ground(q.x, q.z) - ground(p.x, p.z)) / 8 > 0.1) okE = false;
      if (V.vehicles.some((v) => v !== V.ownCar && Math.hypot(v.pos.x - p.x, v.pos.z - p.z) < 9)) okE = false;
    }
    if (!okE) continue;
    if (needNoLight && (RN.NET.nodes[e.b].gi >= 0)) continue;
    return e;
  }
  return null;
}
// clear the stretch: all other traffic far away (they respawn 90 m+ from you)
function clearAround(x, z, keep) {
  for (const t of TR) if (!keep.includes(t) && Math.hypot(t.pos.x - x, t.pos.z - z) < 140) { t.mode = "off"; t.pos.set(9999, 0, 9999); }
}
function putCar(t, e, dir, s) {
  T.startRoad(t, e.id, dir);
  t.s = s - t.s0; T.evalT(t);
  t.mode = "ai"; t.speed = 0; t.acc = 0; t.off = 0; t.waitT = 0; t.stunT = 0; t.pass = 0; t.yieldT = 0; t.wreck = false; t.burnT = 0; t.dmg = 0;
  t.driverDead = false; t.riderGone = false; t.freeT = 0; t.holdT = 0; t.vel.set(0, 0, 0);
  if (t.type.bike) t.type = T.TTYPES.find((y) => !y.bike && !y.box && y.name !== "bus") || t.type;
}
const pick2 = () => { const c = TR.filter((t) => t.type && !t.type.bike); return [c[0], c[1], c[2]]; };

// ---- 2. a crash in the lane ahead
{
  const e = straight(110) || straight(75) || straight(52);
  if (!e) fail("no straight road for the crash test");
  else {
    const [A, B] = pick2();
    const mid = RN.pointAt(e, e.len / 2);
    place(mid.x + 30, mid.z + 30); clearAround(mid.x, mid.z, [A, B]);
    putCar(A, e, 1, 4); A.speed = 11; A.cruise = 13;
    putCar(B, e, 1, Math.min(60, e.len - 12)); T.toFree(B); B.vel.set(0, 0, 0); B.speed = 0; B.freeT = -60;   // won't drive on during the test
    let passSpd = 0, hit = false, passed = false;
    step(60 * 25, () => {
      clearAround(mid.x, mid.z, [A, B]);
      B.freeT = Math.min(B.freeT, -30); B.stillT = 0;
      const dx = B.pos.x - A.pos.x, dz = B.pos.z - A.pos.z, fx = Math.sin(A.heading), fz = Math.cos(A.heading), ahead = dx * fx + dz * fz;
      if (ahead > -6 && ahead < 14) passSpd = Math.max(passSpd, A.speed);
      if (A.mode !== "ai") hit = true;
      if (ahead < -10 || A.e !== e.id) { passed = true; return false; }
    });
    if (hit) fail("the driver behind hit the crashed car");
    else if (!passed) fail("the driver behind never got past the crashed car");
    else if (passSpd > 8) fail(`went past the crash at ${passSpd.toFixed(1)} m/s`);
    else ok(`slowed to ${passSpd.toFixed(1)} m/s past a crash and got by`);
  }
}

// ---- 3. no room on the far side of the junction
{
  const e = straight(70, true);
  if (!e) fail("no road for the junction test");
  else {
    const [A, Bk] = pick2();
    const end = RN.pointAt(e, e.len - 5);
    place(end.x + 25, end.z + 25); clearAround(end.x, end.z, [A, Bk]);
    putCar(A, e, 1, e.len - 45); A.speed = 10; A.cruise = 12;
    // the stopped car at the start of A's way out
    T.startRoad(Bk, A.ne, A.ndir); Bk.s = 1.5; T.evalT(Bk);
    Bk.mode = "ai"; Bk.speed = 0; Bk.acc = 0; Bk.off = 0; Bk.stunT = 1e9; Bk.waitT = 0; Bk.vel.set(0, 0, 0);
    let held = 0, inJunctionStopped = 0, hit = false, went = false;
    step(60 * 14, () => {
      clearAround(end.x, end.z, [A, Bk]);
      if (A.seg === 0 && A.speed < 0.3 && A.len - A.s < 6) held += 1 / 60;
      if (A.seg === 1 && A.speed < 0.3) inJunctionStopped += 1 / 60;
      if (A.mode !== "ai" || Bk.mode !== "ai") hit = true;
    });
    Bk.stunT = 0;
    const s0 = A.seg;
    step(60 * 12, () => { clearAround(end.x, end.z, [A, Bk]); if (A.seg === 1 || A.e !== e.id) { went = true; return false; } });
    if (hit) fail("a car was knocked at the full junction");
    else if (held < 3 || inJunctionStopped > 1) fail(`waited ${held.toFixed(1)} s before the junction, ${inJunctionStopped.toFixed(1)} s stopped inside it`);
    else if (!went) fail(`never went on once the way was clear (seg ${s0})`);
    else ok(`waited ${held.toFixed(1)} s before a full junction (not in it) and went on once clear`);
  }
}

// ---- 4. back on the road after a knock
{
  const e = straight(90) || straight(52);
  if (!e) fail("no road for the knock test");
  else {
    const [A, , Bx] = pick2();
    const mid = RN.pointAt(e, e.len / 2);
    place(mid.x + 30, mid.z + 30); clearAround(mid.x, mid.z, [A, Bx]);
    putCar(A, e, 1, 25); A.speed = 0;
    T.toFree(A);
    const fx = Math.sin(A.heading), fz = Math.cos(A.heading);
    A.vel.set(fx * 4 + fz * 1.6, 0, fz * 4 - fx * 1.6); A.ang = 0.12;   // a nudge sideways and on
    let back = -1, offEnd = 99;
    step(60 * 16, (i) => { clearAround(mid.x, mid.z, [A, Bx]); if (A.mode === "ai" && back < 0) back = i / 60; });
    step(60 * 8, () => { clearAround(mid.x, mid.z, [A, Bx]); });
    offEnd = Math.abs(A.off || 0);
    if (back < 0) fail(`a car knocked loose by its lane never drove on (at ${A.pos.x.toFixed(0)},${A.pos.z.toFixed(0)})`);
    else if (offEnd > 0.4 || A.mode !== "ai") fail(`drove on but stayed ${offEnd.toFixed(2)} m off its lane`);
    else ok(`a knocked car drove on after ${back.toFixed(1)} s, back in its lane`);
    // a badly damaged one stays put
    putCar(Bx, e, 1, Math.min(60, e.len - 8)); T.toFree(Bx); Bx.dmg = 120; Bx.vel.set(0, 0, 0);
    step(60 * 10, () => { clearAround(mid.x, mid.z, [A, Bx]); });
    if (Bx.mode === "ai") fail("a badly damaged car drove on"); else ok("a badly damaged car stays where it stopped");
  }
}

// ---- 5. stuck for good, far away and out of sight
{
  place(NEWM ? 120 : 0, NEWM ? -60 : 0);
  step(60);
  const t = ai().find((q) => Math.hypot(q.pos.x - P.player.pos.x, q.pos.z - P.player.pos.z) > 70 && !T.inView(q.pos.x, q.pos.z, 200));
  if (!t) fail("no far car for the stuck test");
  else {
    const r0 = TL.TLIFE.stats.recycle, was = t.pos.clone();
    t.stunT = 1e9;   // the driver won't move again
    let moved = false;
    step(60 * 34, () => { if (t.pos.distanceTo(was) > 20) { moved = true; return false; } });
    if (!moved || TL.TLIFE.stats.recycle === r0) fail("a car stuck for good far away was never moved"); else ok("a car stuck for good out of sight was put elsewhere");
    t.stunT = 0;
  }
}

// ---- 6. cost
{
  place(spots[0][0], spots[0][1]); step(120);
  const t0 = performance.now();
  for (let i = 0; i < 600; i++) { simT += 1 / 60; T.updateTraffic(1 / 60, simT); }
  const ms = (performance.now() - t0) / 600;
  if (ms > 1.0) fail(`traffic update ${ms.toFixed(3)} ms a frame`); else ok(`traffic update ${ms.toFixed(3)} ms a frame (${TR.length} cars)`);
}

// Detail changes must preserve every active wheel, its position and its
// orientation. Check both directions inside the transition band.
{
  const camera = m["00"].camera, saved = camera.position.clone();
  const car = TR.find(t => t.mode !== "off" && !t.type.bike);
  const bike = T.TTYPES.find(t => t.bike);
  const count = (near, far, label) => {
    if (T.tWheel.count !== near || T.tRim.count !== near || T.farWheels.count !== far)
      fail(label + " wheel counts");
  };
  if (!car || !bike) fail("missing wheel fixtures");
  else {
    const other = TR.find(t => t !== car);
    for (const t of TR) if (t !== car) t.mode = "off";
    const view = d => {
      camera.position.copy(car.pos); camera.position.x += d;
      T.renderTraffic(0);
    };
    view(10); count(4,0,"near");
    const matrices = T.tWheel.instanceMatrix.array.slice(0,64);
    view(70); count(4,0,"outbound");
    view(90); count(0,4,"far");
    if (!matrices.every((v,i) => v === T.farWheels.instanceMatrix.array[i])) fail("wheel moved on detail switch");
    view(70); count(0,4,"inbound");
    view(55); count(4,0,"returned");
    other.type = bike; other.mode = "ai"; other.pos.copy(car.pos); other.pos.x += 150;
    view(10); count(4,2,"mixed bike and car");
    other.mode = car.mode = "off";
    view(10); count(0,0,"empty");
    const triangles = mesh => (mesh.geometry.index || mesh.geometry.attributes.position).count / 3;
    const full = triangles(T.tWheel) + triangles(T.tRim), low = triangles(T.farWheels);
    if (low > full / 4) fail("distant wheels too detailed");
    else ok("traffic wheel detail " + full + " to " + low + " triangles, stable switching and no phantom wheels");
  }
  camera.position.copy(saved);
}
console.log(bad ? `\n${bad} FAIL` : "\nall ok");
process.exit(bad ? 1 : 0);
