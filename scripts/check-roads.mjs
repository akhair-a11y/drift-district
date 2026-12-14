// The road network and the stage 27 map sections (natural map makeover, phase 27.1 on), headless, real game code:
//  1. network: every junction reachable from every other, the grid roads outside sections intact, each section has
//     its curves and a junction of its own (T, angled crossing, cul-de-sac mouth), no bend tighter than 18 m (a
//     cul-de-sac's turning circle 7.5 m), roads that don't meet 14 m or more apart (centre lines);
//  2. nothing solid on a curved road: every curved road's full width is free of colliders (houses, fences, trees,
//     lamps, parked cars), and no parked car or street prop sits on it;
//  3. driving: the player car drives every way through each section (each road into each other at every junction,
//     both directions, in the right-hand lane) without stopping and without leaving the road;
//  4. traffic: AI cars follow the curved roads on the road surface (never more than ROAD/2 - 1 off it, no sudden heading
//     jumps), take the junction moves, and come out the other side; no signals at section junctions;
//  5. police and ambulances route through the sections along the roads; the GPS route through a section follows
//     the curved road; people don't spawn on or walk the section's old block loops;
//  6. online: a guest copies a host's car on a curved road exactly (same road, direction, position).
// Exit code 1 on any failure.   npm run check:roads
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const V = m["04"], P = m["05"], S = m["35"], I = m["06"], L = m["01"], T = m["07"], N8 = m["08"];
const RN = await import("../src/game/road-net.js");
const WPm = await import("../src/game/waypoint.js");
const POL = await import("../src/game/12-police.js");
const { PROPS } = await import("../src/game/street-props.js");
const { NET } = RN;
let bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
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
const curves = NET.edges.filter((e) => e.kind === "curve");

/* ---- 1. network ---- */
{
  const seen = new Set([0]), q = [0];
  while (q.length) { const n = q.pop(); for (const a of NET.nodes[n].arms) { const o = RN.otherEnd(NET.edges[a.e], n); if (!seen.has(o)) { seen.add(o); q.push(o); } } }
  if (seen.size !== NET.nodes.length) fail(`${NET.nodes.length - seen.size} junctions can't be reached by road`);
  let gridE = 0;
  for (let i = 0; i <= L.N; i++) for (let j = 0; j <= L.N; j++) {
    for (const [i2, j2] of [[i + 1, j], [i, j + 1]]) {
      if (i2 > L.N || j2 > L.N) continue;
      const open = RN.gridOpen(i, j, i2, j2), mx = (L.roadPos[i] + L.roadPos[i2]) / 2, mz = (L.roadPos[j] + L.roadPos[j2]) / 2;
      if (open) gridE++;
      else if (!RN.inSection(mx, mz, 1)) fail(`grid road ${i},${j}-${i2},${j2} is missing outside any map section`);
    }
  }
  for (const Sx of NET.sections) {
    const es = Sx.edges.map((id) => NET.edges[id]);
    if (!es.length) fail(`section ${Sx.name} has no roads`);
    // a junction of its own off the grid (a T, an angled crossing, a cul-de-sac's mouth)
    const ts = NET.nodes.filter((n) => n.gi < 0 && n.arms.length >= 3 && n.arms.some((a) => Sx.edges.includes(a.e)));
    if (!ts.length) fail(`section ${Sx.name} has no junction of its own (a T or an angled crossing)`);
    // residential streets may wind (18 m bends); a cul-de-sac's turning circle is its own thing (8 m at least)
    for (const e of es) if (e.minR < (e.loop ? 7.5 : 18)) fail(`section ${Sx.name}: a bend of ${e.minR.toFixed(0)} m radius (min ${e.loop ? 7.5 : 18})`);
  }
  // roads that don't meet keep apart: centre lines 14 m or more apart (two 6 m half-widths and their curbs)
  let tight = Infinity;
  for (const e of curves) for (const f of NET.edges) {
    if (f === e || f.a === e.a || f.a === e.b || f.b === e.a || f.b === e.b) continue;
    const ends = [NET.nodes[f.a], NET.nodes[f.b]];
    for (let s = 0; s <= e.len; s += 1) {
      const p = RN.pointAt(e, s);
      // a curve coming into a junction near another road's end is that junction's business, not a squeeze
      if (ends.some((n) => Math.hypot(n.x - p.x, n.z - p.z) < 20) || [NET.nodes[e.a], NET.nodes[e.b]].some((n) => Math.hypot(n.x - p.x, n.z - p.z) < 14)) continue;
      const d = RN.closestOnEdge(f, p.x, p.z).d;
      tight = Math.min(tight, d);
      if (d < 14) { fail(`curved road ${e.id} passes ${d.toFixed(1)} m from road ${f.id} at (${p.x.toFixed(0)}, ${p.z.toFixed(0)})`); break; }
    }
  }
  console.log(`network: ${NET.nodes.length} junctions, ${NET.edges.length} roads (${gridE} grid, ${curves.length} curved), all connected; tightest bend ${Math.min(...curves.filter((e) => !e.loop).map((e) => e.minR)).toFixed(0)} m (cul-de-sac circles aside), roads that don't meet at least ${tight.toFixed(1)} m apart`);
}

/* ---- 2. nothing solid on a curved road ---- */
{
  let hits = 0, props = 0;
  for (const e of curves) {
    for (let s = 0; s <= e.len; s += 1) for (let lat = -L.ROAD / 2; lat <= L.ROAD / 2 + 0.01; lat += 1) {
      const p = RN.lanePoint(e, 1, s, lat);
      for (const c of L.nearColliders(p.x, p.z, 0.3)) if (c.h > 0.3 && p.x > c.x0 && p.x < c.x1 && p.z > c.z0 && p.z < c.z1) {
        if (hits++ < 5) fail(`a collider (h ${(+c.h).toFixed(1)}) sits on a curved road at (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`);
      }
    }
  }
  for (const pr of PROPS) if (!pr.gone && pr.x !== undefined && RN.curveDist(pr.x, pr.z, 12) < L.ROAD / 2 - 0.5) { props++; if (props < 4) fail(`a ${pr.kind} stands on a curved road at (${pr.x.toFixed(1)}, ${pr.z.toFixed(1)})`); }
  if (hits > 5) fail(`${hits} collider points on curved roads in all`);
  console.log(`curved roads clear: ${hits} collider points, ${props} props on them`);
}

/* ---- 3. drive every way through each section ---- */
// path: the right-hand lane of edge e1 (dir d1) into edge e2 (dir d2), 3 m back from each far end
function lanePath(legs) {
  const pts = [];
  for (const [e, d] of legs) { const E = NET.edges[e]; for (let s = 0; s <= E.len; s += 1) { const p = RN.lanePoint(E, d, s, T.LANE); pts.push([p.x, p.z]); } }
  return pts;
}
function nearestK(pts, x, z, from) {
  let best = from, bd = Infinity;
  for (let k = Math.max(0, from - 5); k < Math.min(pts.length, from + 40); k++) { const d = (pts[k][0] - x) ** 2 + (pts[k][1] - z) ** 2; if (d < bd) { bd = d; best = k; } }
  return [best, Math.sqrt(bd)];
}
function drive(legs, speed) {
  const pts = lanePath(legs);
  // start 12 m back along the first road, facing along it
  const k0 = Math.max(0, Math.min(pts.length - 2, Math.round(NET.edges[legs[0][0]].len) - 12));
  const [x0, z0] = pts[k0], [x1, z1] = pts[k0 + 1];
  car.pos.set(x0, 0, z0); car.vel.set(0, 0, 0); car.vy = 0; car.heading = Math.atan2(x1 - x0, z1 - z0); car.steer = 0; car.airborne = false;
  let k = k0, f = 0, slowT = 0, maxOff = 0, stop = null;
  const lastLen = Math.round(NET.edges[legs[legs.length - 1][0]].len);
  const end = pts.length - 1 - lastLen + Math.min(25, lastLen - 3);   // 25 m into the last road (less on a short one)
  while (f++ < 900 && k < end) {
    calm();
    const [kk] = nearestK(pts, car.pos.x, car.pos.z, k); k = kk;
    const q = RN.nearestRoad(car.pos.x, car.pos.z, 20);
    if (f > 30) maxOff = Math.max(maxOff, q ? q.d : 99);   // car centre from the nearest road's centre line
    const [tx, tz] = pts[Math.min(pts.length - 1, k + 9)];
    // slow for the corner ahead like a driver would: the path's turn over the next 14 m
    const [ax, az] = pts[Math.min(pts.length - 1, k + 1)], [bx, bz] = pts[Math.min(pts.length - 1, k + 15)];
    let turn = Math.atan2(bx - ax, bz - az) - Math.atan2(ax - pts[k][0], az - pts[k][1]); turn = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
    const lim = turn > 0.6 ? 7 : turn > 0.3 ? 11 : speed;
    let want = Math.atan2(tx - car.pos.x, tz - car.pos.z) - car.heading; want = Math.atan2(Math.sin(want), Math.cos(want));
    const vf = car.vel.x * Math.sin(car.heading) + car.vel.z * Math.cos(car.heading);
    keys.f = vf < Math.min(speed, lim); keys.b = vf > Math.min(speed, lim) + 2; keys.l = want > 0.02; keys.r = want < -0.02;
    step();
    if (f > 50 && vf < 3) { slowT += DT; if (slowT > 0.5 && !stop) stop = `(${car.pos.x.toFixed(1)}, ${car.pos.z.toFixed(1)})`; } else slowT = 0;
  }
  keys.f = keys.l = keys.r = false;
  return { stop, maxOff, done: k >= end };
}
{
  let runs = 0, worst = 0;
  for (const Sx of NET.sections) {
    const nodes = new Set(); for (const id of Sx.edges) { nodes.add(NET.edges[id].a); nodes.add(NET.edges[id].b); }
    for (const nid of nodes) {
      const n = NET.nodes[nid], ins = RN.waysIn(n), outs = RN.waysOut(n);
      for (const a of ins) for (const b of outs) {
        if (a.e === b.e) continue;
        if (!Sx.edges.includes(a.e) && !Sx.edges.includes(b.e)) continue;   // grid to grid: check:laps drives those
        for (const sp of [12, 20]) {
          const r = drive([[a.e, a.dir], [b.e, b.dir]], sp);
          runs++; worst = Math.max(worst, r.maxOff);
          const what = `junction ${n.gi >= 0 ? `${n.gi},${n.gj}` : "on the bend"}, road ${a.e} into ${b.e} at ${sp} m/s`;
          if (r.stop) fail(`${what}: the car stopped at ${r.stop}`);
          else if (!r.done) fail(`${what}: the car never got through`);
          if (r.maxOff > L.ROAD / 2 - 0.5) fail(`${what}: the car left the road (centre ${r.maxOff.toFixed(1)} m from the road's centre line)`);
        }
      }
    }
  }
  console.log(`section drives: ${runs} runs through every junction move, car centre at most ${worst.toFixed(1)} m from a road's centre line, no stops`);
}

/* ---- 4. traffic on the curved roads ---- */
{
  car.pos.set(4000, 0, 4000); car.vel.set(0, 0, 0);
  const tc = T.traffic[0];
  let runs = 0, worstOff = 0, worstJump = 0, lights = 0;
  for (const e of curves) for (const dir of [1, -1]) for (let rep = 0; rep < 3; rep++) {
    if (e.oneway && dir !== e.oneway) continue;
    calm();
    T.spawnTraffic(tc, 0, 1e9, false);
    tc.type = T.TTYPES[0]; tc.cruise = 14; tc.speed = 8; tc.mode = "ai";
    T.startRoad(tc, e.id, dir); T.evalT(tc);
    let lastH = tc.heading, n = 0, went = 0, startE = tc.e, f = 0;
    while (f++ < 3600 && went < 2) {
      for (const q of T.traffic) if (q !== tc) q.mode = "off";
      const prevE = tc.e;
      T.updateTrafficAI(tc, DT, t); t += DT;
      if (tc.e !== prevE) went++;
      const q = RN.nearestRoad(tc.pos.x, tc.pos.z, 20);   // on the road surface, junction moves included
      worstOff = Math.max(worstOff, q ? q.d : 99);
      let dh = tc.heading - lastH; dh = Math.abs(Math.atan2(Math.sin(dh), Math.cos(dh))); worstJump = Math.max(worstJump, dh); lastH = tc.heading;
      if (!Number.isFinite(tc.pos.x) || !Number.isFinite(tc.pos.z)) { fail(`traffic on road ${e.id}: position not a number`); break; }
      if (tc.gi < 0 && tc.seg === 0 && tc.s >= tc.len - 0.01 && tc.speed < 0.1) lights++;
      n++;
    }
    runs++;
    if (went < 2) fail(`traffic starting on curved road ${e.id} (${dir > 0 ? "a to b" : "b to a"}) didn't drive on through two junctions in 120 s`);
  }
  if (worstOff > L.ROAD / 2 - 1) fail(`traffic left the road (centre ${worstOff.toFixed(2)} m from a road's centre line)`);
  if (worstJump > 0.25) fail(`traffic heading jumped ${worstJump.toFixed(2)} rad in one step`);
  if (lights) fail(`traffic stopped dead at a section junction with no signal (${lights} frames)`);
  tc.mode = "off";
  console.log(`traffic: ${runs} runs from every curved road, centre at most ${worstOff.toFixed(2)} m from a road's centre line, biggest heading step ${worstJump.toFixed(3)} rad`);
}

/* ---- 5. police, GPS and people ---- */
{
  for (const Sx of NET.sections) {
    // across the section by its probe: from 30 m outside one of its junctions to 20 m outside another
    const [pa, da, pb, db] = Sx.probe, a = RN.gridNodeAt(pa[0], pa[1]), b = RN.gridNodeAt(pb[0], pb[1]);
    const sx = a.x + da[0] * 30, sz = a.z + da[1] * 30, tx = b.x + db[0] * 20, tz = b.z + db[1] * 20;
    const r = WPm.planRoute(sx, sz, tx, tz, -da[0], -da[1]);
    let onCurve = 0, off = 0;
    for (let k = 1; k + 2 < r.pts.length; k++) {
      const [x0, z0] = r.pts[k], [x1, z1] = r.pts[k + 1], len = Math.hypot(x1 - x0, z1 - z0);
      for (let f = 0; f <= len; f += 1) { const x = x0 + (x1 - x0) * f / Math.max(len, 1e-6), z = z0 + (z1 - z0) * f / Math.max(len, 1e-6); const q = RN.nearestRoad(x, z, 20); if (!q || q.d > 0.6) off++; else if (NET.edges[q.e].kind === "curve") onCurve++; }
    }
    if (off) fail(`GPS route through ${Sx.name}: ${off} points off the roads`);
    if (onCurve < 20) fail(`GPS route through ${Sx.name} doesn't take the curved road (${onCurve} points on it)`);
    // police / ambulance waypoints: follow planNext from the same start to the same target
    const v = { pos: { x: sx, z: sz }, heading: Math.atan2(-da[0], -da[1]), ai: {} }, tgt = { x: tx, z: tz };
    let hops = 0, offP = 0, curveP = 0;
    while (hops++ < 60 && Math.hypot(v.pos.x - tx, v.pos.z - tz) > 14) {
      POL.planNext(v, tgt);
      const wp = v.ai.wp, len = Math.hypot(wp.x - v.pos.x, wp.z - v.pos.z);
      for (let f = 0; f <= len; f += 1) {
        const x = v.pos.x + (wp.x - v.pos.x) * f / Math.max(len, 1e-6), z = v.pos.z + (wp.z - v.pos.z) * f / Math.max(len, 1e-6);
        const q = RN.nearestRoad(x, z, 20);
        if (!q || q.d > L.ROAD / 2 - 0.5) offP++; else if (NET.edges[q.e].kind === "curve") curveP++;
      }
      v.heading = Math.atan2(wp.x - v.pos.x, wp.z - v.pos.z); v.pos.x = wp.x; v.pos.z = wp.z;
    }
    if (hops >= 60) fail(`police waypoints never reached the far side of ${Sx.name}`);
    if (offP) fail(`police cut ${offP} m across off-road ground in ${Sx.name}`);
    if (curveP < 20) fail(`police didn't take ${Sx.name}'s curved road (${curveP} m on it)`);
    console.log(`${Sx.name}: GPS ${onCurve} m on the curved road, police ${hops} waypoints, ${curveP} m on the curved road, 0 off-road`);
  }
  // people
  const p = N8.peds[0];
  let inSec = 0;
  T.focusPos.set(-46, 0, 230);
  for (let k = 0; k < 400; k++) { N8.respawnPed(p, 0, 200, false); if (RN.sectionOfBlock(p.bi, p.bj)) inSec++; }
  p.pos.set(-30, 0, 215); N8.rejoinWalk(p);
  if (inSec) fail(`${inSec} of 400 pedestrians spawned on a section block's old sidewalk loop`);
  if (RN.sectionOfBlock(p.bi, p.bj)) fail("a pedestrian knocked into a section walks its old block loop");
  console.log(`people: 0 of 400 spawned in sections, one knocked into a section walks back to block ${p.bi},${p.bj}`);
}

/* ---- 6. online: a guest copies a host's car on a curved road ---- */
{
  const OS = await import("../src/game/31-online-sync.js");
  try { m["36"].init(); } catch (e) { /* drawing needs a screen; the shared clock is what's wanted */ }
  const tc = T.traffic[1];
  T.spawnTraffic(tc, 0, 1e9, false);
  const e = curves[0];
  T.startRoad(tc, e.id, -1); tc.s = 7.3; T.evalT(tc);
  const was = { e: tc.e, dir: tc.dir, ne: tc.ne, ndir: tc.ndir, x: tc.pos.x, z: tc.pos.z };
  // the host's line for this car, as sendWorld writes it (fields 11-16: edge, direction, next edge, next direction, seg, s)
  const line = [1, 1, T.TTYPES.indexOf(tc.type), tc.col, tc.pos.x, tc.pos.z, tc.heading, 0, 0, tc.speed, 0, tc.e, tc.dir, tc.ne, tc.ndir, tc.seg, tc.s, 0, 0, 0, 0, 0, 0];
  T.startRoad(tc, NET.edges.find((x) => x.kind === "grid").id, 1);   // the guest had it somewhere else
  tc.mode = "off";
  OS.applyWorld({ ck: 0, tod: 12, r: 0, ff: 0, fl: 1, rt: 0.025, te: 0, tr: [line] });
  if (tc.e !== was.e || tc.dir !== was.dir || tc.ne !== was.ne || tc.ndir !== was.ndir) fail(`online: the guest put the car on road ${tc.e}/${tc.dir} (host: ${was.e}/${was.dir})`);
  else if (Math.hypot(tc.pos.x - was.x, tc.pos.z - was.z) > 0.05) fail(`online: the guest's car is ${Math.hypot(tc.pos.x - was.x, tc.pos.z - was.z).toFixed(2)} m from the host's`);
  else console.log("online: a guest places a host's car on the same curved road, same spot");
  const src = (await import("node:fs")).readFileSync(new URL("../src/game/31-online-sync.js", import.meta.url), "utf8");
  if (!/t\.e, t\.dir, t\.ne, t\.ndir/.test(src)) fail("online: the host doesn't send traffic road and direction");
}
console.log(bad ? `roads: ${bad} problem(s)` : "roads: all good");
process.exit(bad ? 1 : 0);
