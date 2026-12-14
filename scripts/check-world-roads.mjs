// check:roads on the new map (stage 27 redevelopment; run by check-roads.mjs when DD_NEWMAP=1), headless, real
// game code:
//  1. network: every junction reachable from every other (following one-way rings and loops), no bend tighter than
//     15 m on a street (10 m on a hill lane or dirt track's hairpins; a cul-de-sac's turning circle and a roundabout's
//     ring aside), no road steeper than 14%;
//  2. nothing solid on any road: the full width of every road (tunnels included) is free of colliders other than the
//     cars parked along its edges, and parked cars stay in the outer metres of the road (no invisible walls,
//     no buildings poking out of their lots);
//  3. driving: the player car drives every move at every junction (each road in to each other road out, the right
//     lane) without stopping, leaving the road or going under the ground;
//  4. traffic: every AI car drives for 120 s on the road surface and none stands still for more than 30 s.
// Exit code 1 on any failure.
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const V = m["04"], P = m["05"], S = m["35"], I = m["06"], L = m["01"], T = m["07"], N8 = m["08"];
const RN = await import("../src/game/road-net.js");
const TR = await import("../src/game/terrain.js");
const { PROPS } = await import("../src/game/street-props.js");
const { NET } = RN;
let bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
let t = 0;
const DT = 1 / 30;
const step = () => { t += DT; S.step(DT, t); };
for (let k = 0; k < 20; k++) step();
const car = V.ownCar; V.set_car(car); P.session.mode = "drive";
const keys = I.keys;
const calm = () => {
  const W = m["11"].law; W.stars = 0; W.heat = 0; W.reports.length = 0; m["18"].pl.hp = 100;
  for (const q of T.traffic) q.mode = "off";
  if (N8.peds) for (const p of N8.peds) p.pos.x = 5000;
  car.health = 100; car.wreck = false;
};

/* ---- 1. network ---- */
{
  const reach = (from, ways) => {
    const seen = new Set([from]), q = [from];
    while (q.length) { const n = q.pop(); for (const w of ways(NET.nodes[n])) { const E = NET.edges[w.e], o = w.dir > 0 ? E.b : E.a; if (!seen.has(o)) { seen.add(o); q.push(o); } } }
    return seen;
  };
  const fw = reach(0, RN.waysOut);
  const back = new Set([0]), q = [0];   // every junction can get back to junction 0 too
  while (q.length) { const n = q.pop(); for (const w of RN.waysIn(NET.nodes[n])) { const E = NET.edges[w.e], o = w.dir > 0 ? E.a : E.b; if (!back.has(o)) { back.add(o); q.push(o); } } }
  const lost = NET.nodes.filter((n, i) => n.arms.length && (!fw.has(i) || !back.has(i)));
  if (lost.length) fail(`${lost.length} junctions can't be reached and left by road, e.g. (${lost[0].x.toFixed(0)}, ${lost[0].z.toFixed(0)})`);
  let tight = Infinity, steep = 0, where = "";
  for (const e of NET.edges) {
    if (!e.loop && e.cls !== "ring" && e.minR !== undefined) { if (e.minR < (e.cls === "ln" || e.cls === "dirt" ? 10 : 15)) fail(`road ${e.name || e.cls} ${e.id}: a ${e.minR.toFixed(0)} m bend`); tight = Math.min(tight, e.minR); }
    if (e.ys) for (let i = 1; i < e.ys.length; i++) {
      const d = e.cum[i] - e.cum[i - 1];
      if (d < 0.5) continue;
      const g = Math.abs(e.ys[i] - e.ys[i - 1]) / d;
      if (g > steep) { steep = g; where = `${e.name || e.cls} at (${e.pts[i][0].toFixed(0)}, ${e.pts[i][1].toFixed(0)})`; }
    }
  }
  if (steep > 0.14) fail(`a road is ${(steep * 100).toFixed(0)}% steep (${where}), 14% at most`);
  if (!bad) ok(`network: ${NET.nodes.length} junctions, ${NET.edges.length} roads, all reachable both ways; tightest bend ${tight.toFixed(0)} m, steepest ${(steep * 100).toFixed(1)}%`);
}

/* ---- 2. nothing solid on any road ---- */
{
  const b0 = bad;
  let hits = 0, parkedIn = 0, props = 0;
  const seen = new Set();
  for (const e of NET.edges) {
    const o = {};
    for (let s = 0; s <= e.len; s += 1) {
      RN.pointAt(e, s, o);
      const y = e.ys ? e.ys[Math.min(e.ys.length - 1, e.cum.findIndex((c) => c >= s))] : 0;
      for (let lat = -(e.w / 2 - 0.3); lat <= e.w / 2 - 0.29; lat += 1) {
        const x = o.x - o.tz * lat, z = o.z + o.tx * lat;
        for (const c of L.nearColliders(x, z, 0.3)) {
          if (!(x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1) || c.h < y + 0.3 || (c.y0 || 0) > y + 2.2) continue;   // under it, or a deck/ceiling over it
          const key = c.x0 + "," + c.z0;
          if (seen.has(key)) continue;
          seen.add(key);
          // a parked car: judged by its middle, how far it stands from this road's centre line
          if ("off" in c) { const q = RN.nearestRoad((c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2, 30); if (q && q.d < NET.edges[q.e].w / 2 - 2.6) { parkedIn++; if (parkedIn < 4) fail(`a parked car stands in the driving lanes of ${e.name || e.cls} at (${x.toFixed(1)}, ${z.toFixed(1)})`); } continue; }
          hits++;
          if (hits < 6) fail(`something solid (h ${(c.h - y).toFixed(1)} m) on ${e.name || e.cls} at (${x.toFixed(1)}, ${z.toFixed(1)})`);
        }
      }
    }
  }
  for (const pr of PROPS) if (!pr.gone && pr.x !== undefined && pr.kind !== "cone" && pr.kind !== "barrier") {
    const q = RN.nearestRoad(pr.x, pr.z, 20);
    if (q && q.d < NET.edges[q.e].w / 2 - 2.5) { props++; if (props < 4) fail(`a ${pr.kind} stands in the lanes of a road at (${pr.x.toFixed(1)}, ${pr.z.toFixed(1)})`); }
  }
  if (hits > 5) fail(`${hits} solid things on roads in all`);
  if (bad === b0) ok(`every road clear across its full width: no solids, parked cars only at the edges, no props in the lanes`);
}

/* ---- 3. drive every junction move ---- */
function lanePath(legs) {
  const pts = [];
  for (const [e, d] of legs) { const E = NET.edges[e]; for (let s = 0; s <= E.len; s += 1) { const p = RN.lanePoint(E, d, s, E.oneway ? 0 : T.LANE); pts.push([p.x, p.z]); } }
  return pts;
}
function nearestK(pts, x, z, from) {
  let best = from, bd = Infinity;
  for (let k = Math.max(0, from - 5); k < Math.min(pts.length, from + 40); k++) { const d = (pts[k][0] - x) ** 2 + (pts[k][1] - z) ** 2; if (d < bd) { bd = d; best = k; } }
  return [best, Math.sqrt(bd)];
}
function drive(legs, speed) {
  const pts = lanePath(legs);
  const L0 = Math.round(NET.edges[legs[0][0]].len), k0 = Math.max(0, Math.min(pts.length - 2, L0 - Math.min(14, L0 - 2)));
  const [x0, z0] = pts[k0], [x1, z1] = pts[k0 + 1];
  const y0 = TR.terrainAt(x0, z0);
  car.pos.set(x0, y0 + 0.05, z0); car.vel.set(0, 0, 0); car.vy = 0; car.heading = Math.atan2(x1 - x0, z1 - z0); car.steer = 0; car.airborne = false;
  let k = k0, f = 0, slowT = 0, maxOff = 0, stop = null, under = 0;
  const lastLen = Math.round(NET.edges[legs[legs.length - 1][0]].len);
  const end = pts.length - 1 - lastLen + Math.min(20, lastLen - 3);
  while (f++ < 900 && k < end) {
    calm();
    const [kk] = nearestK(pts, car.pos.x, car.pos.z, k); k = kk;
    const q = RN.nearestRoad(car.pos.x, car.pos.z, 20);
    if (f > 30 && q) maxOff = Math.max(maxOff, q.d - NET.edges[q.e].w / 2);   // how far past the road's edge
    const [tx, tz] = pts[Math.min(pts.length - 1, k + 8)];
    const [ax, az] = pts[Math.min(pts.length - 1, k + 1)], [bx, bz] = pts[Math.min(pts.length - 1, k + 15)];
    let turn = Math.atan2(bx - ax, bz - az) - Math.atan2(ax - pts[k][0], az - pts[k][1]); turn = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
    const lim = turn > 0.9 ? 6 : turn > 0.5 ? 8 : turn > 0.25 ? 11 : speed;
    let want = Math.atan2(tx - car.pos.x, tz - car.pos.z) - car.heading; want = Math.atan2(Math.sin(want), Math.cos(want));
    const vf = car.vel.x * Math.sin(car.heading) + car.vel.z * Math.cos(car.heading);
    keys.f = vf < Math.min(speed, lim); keys.b = vf > Math.min(speed, lim) + 2; keys.l = want > 0.02; keys.r = want < -0.02;
    step();
    under = Math.min(under, car.pos.y - TR.terrainAt(car.pos.x, car.pos.z));
    if (f > 50 && vf < 2.5) { slowT += DT; if (slowT > 0.6 && !stop) stop = `(${car.pos.x.toFixed(1)}, ${car.pos.z.toFixed(1)})`; } else slowT = 0;
  }
  keys.f = keys.b = keys.l = keys.r = false;
  return { stop, maxOff, done: k >= end, under };
}
{
  const b0 = bad;
  let runs = 0, worst = 0, deepest = 0, stops = 0;
  const only = process.env.DD_ROADS_SAMPLE ? +process.env.DD_ROADS_SAMPLE : 0;   // a quicker partial run while working
  NET.nodes.forEach((n, ni) => {
    if (only && ni % only) return;
    for (const a of RN.waysIn(n)) for (const b of RN.waysOut(n)) {
      if (a.e === b.e && !NET.edges[a.e].loop) continue;   // no U-turns (a cul-de-sac's loop is its way back)
      if (NET.edges[a.e].len < 6 || NET.edges[b.e].len < 6) continue;   // the short joins round a roundabout: driven as part of the ring
      const r = drive([[a.e, a.dir], [b.e, b.dir]], 13);
      runs++; worst = Math.max(worst, r.maxOff); deepest = Math.min(deepest, r.under);
      const nm = (id) => NET.edges[id].name || NET.edges[id].cls;
      const what = `at (${n.x.toFixed(0)}, ${n.z.toFixed(0)}), ${nm(a.e)} into ${nm(b.e)}`;
      if (r.stop) { stops++; if (stops < 8) fail(`${what}: the car stopped at ${r.stop}`); }
      else if (!r.done) fail(`${what}: the car never got through`);
      // a hairpin move (over 100 degrees) or a turning circle: the test driver may cut over the corner's curb a little
      const [ix, iz] = RN.arriveDir(NET.edges[a.e], a.dir), [ox, oz] = RN.leaveDir(NET.edges[b.e], b.dir);
      const sharp = NET.edges[a.e].loop || NET.edges[b.e].loop || ix * ox + iz * oz < -0.17;
      if (r.maxOff > (sharp ? 2.6 : 1.5)) fail(`${what}: the car left the road (${r.maxOff.toFixed(1)} m past its edge)`);
      if (r.under < -0.15) fail(`${what}: the car went ${(-r.under).toFixed(2)} m under the ground`);
    }
  });
  if (stops >= 8) fail(`${stops} junction moves stopped the car in all`);
  if (bad === b0) ok(`drives: ${runs} junction moves, no stops, at most ${worst.toFixed(1)} m past a road's edge, never under the ground (lowest ${deepest.toFixed(2)} m)`);
  else console.log(`drives: ${runs} junction moves`);
}

/* ---- 4. traffic ---- */
{
  const b0 = bad;
  calm();
  car.pos.set(4000, 0, 4000); car.vel.set(0, 0, 0);
  for (const q of T.traffic) { T.spawnTraffic(q, 0, 1e9, false); q.mode = "ai"; q.cruise = 14; q.speed = 8; q._still = 0; q._worst = 0; q._px = q.pos.x; q._pz = q.pos.z; }
  let off = 0, worstOff = 0;
  for (let f = 0; f < 120 / DT; f++) {
    for (const q of T.traffic) {
      if (q.mode !== "ai") continue;
      T.updateTrafficAI(q, DT, t);
      const r = RN.nearestRoad(q.pos.x, q.pos.z, 30);
      const o = r ? r.d - NET.edges[r.e].w / 2 : 99;
      worstOff = Math.max(worstOff, o);
      if (o > 0.8) off++;   // a wheel over the curb at a tight junction turn is fine
      if (Math.hypot(q.pos.x - q._px, q.pos.z - q._pz) < 0.05) { q._still += DT; q._worst = Math.max(q._worst, q._still); } else q._still = 0;
      q._px = q.pos.x; q._pz = q.pos.z;
    }
    t += DT;
  }
  const stuck = T.traffic.filter((q) => q._worst > 30);
  if (off) fail(`traffic left the road (${off} car-frames, up to ${worstOff.toFixed(1)} m past the edge)`);
  if (stuck.length) fail(`${stuck.length} traffic cars stood still for over 30 s, e.g. at (${stuck[0].pos.x.toFixed(0)}, ${stuck[0].pos.z.toFixed(0)})`);
  for (const q of T.traffic) q.mode = "off";
  if (bad === b0) ok(`traffic: ${T.traffic.length} cars for 120 s, all on the road, none stuck (longest wait ${Math.max(...T.traffic.map((q) => q._worst)).toFixed(0)} s)`);
}

console.log(bad ? `${bad} new-map road check(s) failed` : "new map roads: all good");
process.exit(bad ? 1 : 0);
