// Cars don't drive into each other on hills (his report, Dec 15: on a hillside road at night his car and a traffic
// SUV sat half inside each other). Your-car-vs-traffic collision was skipped for any car more than 2.5 m above sea
// level (a test meant for helicopters), so on the new map's hills every traffic car was a ghost; and a traffic car
// knocked loose (free mode) kept its old height while it slid, floating over or sinking into a slope.
// Headless, real game code, on the map that's built (default: the new map; DD_NEWMAP=0 for the old one):
//  1. on a road high on a hill (flat ground on the old map), your car drives and reverses into a stopped traffic
//     car and into one driving along the road, at 3 to 15 m/s, at 60/30/20 fps: the two bodies never sink more
//     than 0.35 m into each other, and the traffic car gets shoved;
//  2. a traffic car knocked loose and sliding down a hill stays on the ground (within 0.3 m) the whole way;
//  3. your car and a parked car of yours on the hill bump the same way.
// Exit code 1 on any failure.   npm run check:carhit
import { bootGame } from "./headless.mjs";
const m = await bootGame();
await m["39"].warmupAll();
const { ui } = await import("../src/game/ctx.js");
ui.menuCtl.current = { isOpen: false, open: () => {}, close: () => {} };
const L = m["01"], CB = m["02"], V = m["04"], P = m["05"], K = m["06"].keys, T = m["07"], S = m["35"], W = m["11"], C = m["18"];
const RN = await import("../src/game/road-net.js");
const TR = await import("../src/game/terrain.js");
const NEWM = (await import("../src/game/map-mode.js")).NEWMAP;
C.set_god(true);
let bad = 0;
const fail = (s) => { bad++; console.log("FAIL " + s); };
const ok = (s) => console.log("ok   " + s);
const ground = (x, z) => (NEWM ? TR.terrainAt(x, z) : 0);

// a straight stretch of road, high up on the new map (the higher the better), with nothing solid near it
function hillRoad() {
  let best = null;
  for (const e of RN.NET.edges) {
    if (e.noTraffic || !e.len || e.len < 40) continue;
    for (let s = 12; s < e.len - 12; s += 6) {
      const p = RN.pointAt(e, s), q = RN.pointAt(e, s + 10), r = RN.pointAt(e, s - 10);
      const turn = Math.abs(Math.atan2(q.x - p.x, q.z - p.z) - Math.atan2(p.x - r.x, p.z - r.z));
      if (turn > 0.08) continue;
      if (L.nearColliders(p.x, p.z, 14).some((c) => !c.off && !(c.y0 > 2) && c.x1 > p.x - 12 && c.x0 < p.x + 12 && c.z1 > p.z - 12 && c.z0 < p.z + 12)) continue;
      if (V.vehicles.some((v) => v !== V.ownCar && Math.hypot(v.pos.x - p.x, v.pos.z - p.z) < 25)) continue;
      const y = ground(p.x, p.z), slope = Math.abs(ground(q.x, q.z) - y) / 10;
      if (slope > 0.12) continue;
      if (!best || y > best.y) best = { e, s, x: p.x, z: p.z, y, h: Math.atan2(q.x - p.x, q.z - p.z) };
    }
  }
  return best;
}
const R = hillRoad();
if (!R) { console.log("FAIL no clear straight road found"); process.exit(1); }
console.log(`road at ${R.x.toFixed(0)},${R.z.toFixed(0)}, ground ${R.y.toFixed(1)} m up`);
if (NEWM && R.y < 4) fail(`the highest clear road found is only ${R.y.toFixed(1)} m up: the hill test doesn't test a hill`);

const car = V.ownCar;
const tr = T.traffic.find((t) => !t.type.bike && t.type.body[2] > 3.6) || T.traffic.find((t) => !t.type.bike);
// everything else in the traffic pool stays away
const others = () => { for (const t of T.traffic) if (t !== tr && t.mode !== "off") { t.mode = "off"; if (t.group) t.group.visible = false; } };
function overlap(v, t) {   // how deep two car boxes sink into each other (separating axis), 0 if apart
  const hwA = v.halfW, hlA = v.halfL, hwB = t.type.body[0] / 2, hlB = t.type.body[2] / 2;
  const ax = [[Math.sin(v.heading), Math.cos(v.heading)], [Math.cos(v.heading), -Math.sin(v.heading)], [Math.sin(t.heading), Math.cos(t.heading)], [Math.cos(t.heading), -Math.sin(t.heading)]];
  const dx = t.pos.x - v.pos.x, dz = t.pos.z - v.pos.z;
  let best = 1e9;
  for (const [x, z] of ax) {
    const ra = hlA * Math.abs(ax[0][0] * x + ax[0][1] * z) + hwA * Math.abs(ax[1][0] * x + ax[1][1] * z);
    const rb = hlB * Math.abs(ax[2][0] * x + ax[2][1] * z) + hwB * Math.abs(ax[3][0] * x + ax[3][1] * z);
    const o = ra + rb - Math.abs(dx * x + dz * z);
    if (o <= 0) return 0;
    best = Math.min(best, o);
  }
  return best;
}
let simT = 0;
const step = (dt) => { others(); C.pl.hp = 100; W.law.stars = 0; W.law.heat = 0; simT += dt; S.step(dt, simT); };
function putCar(x, z, h, spd) {
  V.set_car(car); P.session.mode = "drive";
  const y = CB.groundHeightAt(x, z);
  car.pos.set(x, y, z); car.heading = h; car.vel.set(Math.sin(h) * spd, 0, Math.cos(h) * spd); car.vy = 0; car.steer = 0;
  car.airborne = false; car.lastGH = y; car.health = 1e9; car.wreck = false; car.burnT = 0; car.roll = 0; car.pitch = 0;
  car.group.position.copy(car.pos);
}
function putTraffic(mode, along) {
  RN.NET.edges[R.e.id] === R.e || console.log("(edge id mismatch)");
  T.startRoad(tr, R.e.id, 1); tr.s = Math.max(0, R.s - tr.s0 + along); T.evalT(tr);
  tr.health = 1e9; tr.dmg = 0; tr.wreck = false; tr.burnT = 0; tr.driverDead = false;
  if (tr.group) tr.group.visible = true;
  tr.mode = "ai"; tr.speed = 0; tr.vel.set(0, 0, 0);
  if (mode === "free") { T.toFree(tr); tr.vel.set(0, 0, 0); tr.speed = 0; tr.ang = 0; }
}

// 1. driving / reversing into a traffic car on the hill
for (const mode of ["free", "ai"]) {
  let worst = 0, worstD = "", shoved = 0, n = 0;
  for (const fps of [60, 30, 20]) for (const spd of [3, 8, 15]) for (const back of [false, true]) {
    putTraffic(mode, 0);
    if (mode === "ai") { tr.speed = 4; }
    const tx = tr.pos.x, tz = tr.pos.z, th = tr.heading;
    // start 9 m behind it (or in front, reversing into it), on the same lane
    const sgn = back ? 1 : -1, sx = tx + Math.sin(th) * 9 * sgn, sz = tz + Math.cos(th) * 9 * sgn;
    const hd = back ? th : th;   // same heading: forwards from behind, or reversing from in front
    putCar(sx, sz, hd, back ? -spd : spd);
    for (const k in K) K[k] = false;
    if (back) K.b = true; else K.f = true;
    const x0 = tr.pos.x, z0 = tr.pos.z;
    let my = 0;
    for (let f = 0; f < 2.5 * fps; f++) {
      step(1 / fps);
      if (P.session.mode !== "drive") break;
      if (Math.abs(car.pos.y - tr.pos.y) > 2) continue;
      const o = overlap(car, tr);
      if (o > my) my = o;
    }
    n++;
    if (Math.hypot(tr.pos.x - x0, tr.pos.z - z0) > 0.3 || mode === "ai") shoved++;
    if (my > worst) { worst = my; worstD = `${fps} fps, ${spd} m/s ${back ? "reversing" : "forwards"}`; }
  }
  for (const k in K) K[k] = false;
  const what = mode === "free" ? "a stopped traffic car" : "a traffic car driving along";
  if (worst > 0.35) fail(`your car sank ${worst.toFixed(2)} m into ${what} on the hill road (${worstD})`);
  else ok(`your car bumps ${what} on the hill road (${n} runs, deepest ${worst.toFixed(2)} m)`);
  if (mode === "free" && shoved < n * 0.8) fail(`the stopped traffic car was shoved in only ${shoved} of ${n} runs`);
}

// 2. a traffic car knocked loose, sliding along a slope, stays on the ground
if (NEWM) {
  // Keep the original steepest terrain sample (the channel bank under
  // Dry Creek Road), plus the steepest surface on an unbridged road.
  let bank = null, hill = null;
  for (const e of RN.NET.edges) for (let s = 8; s < (e.len || 0) - 8; s += 8) {
    const p = RN.pointAt(e, s), q = RN.pointAt(e, s + 8), sl = Math.abs(ground(q.x, q.z) - ground(p.x, p.z)) / 8;
    if (!bank || sl > bank.sl) bank = { e, s, sl, p, q };
    if (!e.bridgeK?.some(Boolean) && (!hill || sl > hill.sl)) hill = { e, s, sl, p, q };
  }
  for (const st of [bank, hill]) {
    T.startRoad(tr, st.e.id, 1); tr.s = st.s - tr.s0; T.evalT(tr); tr.mode = "ai";
    T.toFree(tr);
    const hd = Math.atan2(st.q.x - st.p.x, st.q.z - st.p.z), dn = ground(st.q.x, st.q.z) < ground(st.p.x, st.p.z) ? 1 : -1;
    tr.vel.set(Math.sin(hd) * 12 * dn, 0, Math.cos(hd) * 12 * dn); tr.ang = 0;
    putCar(tr.pos.x + 60, tr.pos.z + 60, 0, 0);
    let worst = 0, aboveChannel = 0;
    for (let f = 0; f < 90; f++) {
      step(1 / 60);
      const { x, y, z } = tr.pos;
      // Independently query player collision geometry from above the deck.
      const floor = st === bank ? CB.groundHeightAt(x, z, 100) : ground(x, z);
      if (ground(x, z) < -2.2 && floor > 0) aboveChannel++;
      worst = Math.max(worst, Math.abs(y - floor));
    }
    if (st === bank && !aboveChannel) fail("the bank slide never tested a bridge over water");
    const label = st === bank ? "the channel bridge" : "a " + (st.sl * 100).toFixed(0) + "% hill";
    if (worst > 0.3) fail("loose car on " + label + " left its surface by " + worst.toFixed(2) + " m");
    else ok("loose car on " + label + " within " + worst.toFixed(2) + " m of the surface");
  }
}

// 3. your car into another car of yours parked on the hill (the vehicle-vs-vehicle bump)
{
  const other = V.vehicles.find((v) => v !== car && !v.isHeli && !v.isBike && !v.isBoat && !v.turret && v.kind !== "police") || V.vehicles.find((v) => v !== car && !v.isHeli);
  tr.mode = "off"; if (tr.group) tr.group.visible = false;
  let worst = 0;
  const keep = other.pos.clone(), keepH = other.heading;
  for (const fps of [60, 20]) for (const spd of [4, 12]) {
    other.pos.set(R.x, CB.groundHeightAt(R.x, R.z), R.z); other.heading = R.h; other.vel.set(0, 0, 0); other.group.position.copy(other.pos); other.health = 1e9; other.wreck = false;
    putCar(R.x - Math.sin(R.h) * 9, R.z - Math.cos(R.h) * 9, R.h, spd);
    for (const k in K) K[k] = false; K.f = true;
    for (let f = 0; f < 2 * fps; f++) {
      step(1 / fps);
      const o = overlap(car, { pos: other.pos, heading: other.heading, type: { body: [other.halfW * 2, 0, other.halfL * 2] } });
      if (Math.abs(car.pos.y - other.pos.y) < 2 && o > worst) worst = o;
    }
  }
  for (const k in K) K[k] = false;
  other.pos.copy(keep); other.heading = keepH; other.group.position.copy(keep);
  if (worst > 0.35) fail(`your car sank ${worst.toFixed(2)} m into a parked car of yours on the hill road`);
  else ok(`your car bumps a parked car of yours on the hill road (deepest ${worst.toFixed(2)} m)`);
}

console.log(bad ? `\n${bad} problem(s)` : "\nall car-vs-car checks passed");
process.exit(bad ? 1 : 0);
