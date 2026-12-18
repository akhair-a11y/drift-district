// Stage 20.1, pedestrian AI (ped-life.js). Headless, real game code, on the map that's built (DD_NEWMAP=0: old map):
//  1. a city afternoon round you (Downtown, the park): people stop outside shops, take calls, chat, cross at
//     junctions (new map) and walk the park (new map), but most keep walking; nobody stands about for ever, nobody
//     ends up inside a wall or in the lake, no seat is taken twice, and the people count stays the same;
//  2. a walker by a bus shelter (and a bench, new map) walks to it, sits, gets up and walks on from the same place
//     the same way;
//  3. a car knocked into a crash: people near stop and look; a blast: people out to 45 m run from it;
//  4. a scuffle: two people square up, trade swings, one goes down, the other walks off, people near watch;
//  5. a car parked across the sidewalk: the walker steps round it and doesn't get stuck on it;
//  6. a walker sent at a wall: unstuck within a few seconds;
//  7. walkers far away and out of sight are updated less often but still walk at the same pace;
//  8. it stays cheap: people's update time per frame is printed and kept under 0.6 ms.
// Exit code 1 on any failure.   npm run check:pedlife
import { bootGame } from "./headless.mjs";
const m = await bootGame();
await m["39"].warmupAll();
const { ui } = await import("../src/game/ctx.js");
ui.menuCtl.current = { isOpen: false, open: () => {}, close: () => {} };
const L = m["01"], V = m["04"], P = m["05"], T = m["07"], PD = m["08"], S = m["35"], W = m["11"], C = m["18"];
const PL = await import("../src/game/ped-life.js");
const EX = await import("../src/game/10-damage-explosions.js");
const RN = await import("../src/game/road-net.js");
const NEWM = (await import("../src/game/map-mode.js")).NEWMAP;
const { terrainAt } = await import("../src/game/terrain.js");
C.set_god(true);
let bad = 0;
const fail = (s) => { bad++; console.log("FAIL " + s); };
const ok = (s) => console.log("ok   " + s);
let simT = 0;
const step = (n, each) => { for (let i = 0; i < n; i++) { if (each) each(i); C.pl.hp = 100; W.law.stars = 0; W.law.heat = 0; simT += 1 / 60; S.step(1 / 60, simT); } };
P.session.mode = "foot"; V.set_car(V.ownCar);
const place = (x, z) => { P.player.pos.set(x, NEWM ? terrainAt(x, z) : 0, z); V.car.pos.set(x + 400, 0, z + 400); step(1); };
const peds = PD.peds;
const inSolid = (p) => { for (const c of L.nearColliders(p.pos.x, p.pos.z, 0.1)) { if (c.y0 > 1.7 || c.h < p.pos.y + 0.4) continue; if (p.pos.x > c.x0 + 0.06 && p.pos.x < c.x1 - 0.06 && p.pos.z > c.z0 + 0.06 && p.pos.z < c.z1 - 0.06) return true; } return false; };

// ---- 1. an afternoon
const N0 = peds.length;
const seen = { browse: 0, phone: 0, chat: 0, look: 0, gawk: 0, sit: 0, cross: 0, park: 0 };
const firstOf = new Map();   // ped -> sim time they entered a life state (this stretch)
const wetBy = {}; let wetAt = null;
let lifeFrames = 0, allFrames = 0, longest = 0, solidT = new Map(), worstSolid = 0, wet = 0, nan = 0, dbl = 0;
const watch = () => {
  for (const p of peds) {
    if (process.env.DIAG) {
      const key = p.state + '/' + p.bi + '/' + (p.target ? p.target.x.toFixed(0) + ',' + p.target.z.toFixed(0) : '');
      if (p._lk !== key) { (p._hist = p._hist || []).push([simT.toFixed(1), +p.pos.x.toFixed(1), +p.pos.z.toFixed(1), key, p.lpose || '', p.lret ? 'lret' : '']); if (p._hist.length > 10) p._hist.shift(); p._lk = key; }
      if (p.state === 'walk' && p.target && Math.hypot(p.target.x - p.pos.x, p.target.z - p.pos.z) > 60 && !p._far) { p._far = 1; console.log('FARTGT', JSON.stringify(p._hist)); }
    }
    if (!isFinite(p.pos.x) || !isFinite(p.pos.z)) nan++;
    const life = PL.LIFE_STATES.has(p.state);
    allFrames++; if (life && p.state !== "xwait" && p.state !== "xcross") lifeFrames++;
    if (life) { if (!firstOf.has(p)) firstOf.set(p, simT); longest = Math.max(longest, simT - firstOf.get(p)); } else firstOf.delete(p);
    if (p.state === "lstand" && p.lpose && !p._seen) { seen[p.lpose]++; p._seen = true; }
    if (p.state !== "lstand") p._seen = false;
    if (p.state === "lsit" && !p._sat) { seen.sit++; p._sat = true; } else if (p.state !== "lsit") p._sat = false;
    if (p.state === "xcross" && !p._x) { seen.cross++; p._x = true; } else if (p.state !== "xcross") p._x = false;
    if (p.lpath && !p._pk) { seen.park++; p._pk = true; } else if (!p.lpath) p._pk = false;
    if (p.state !== "down" && p.seat === 0 && inSolid(p)) { const t = (solidT.get(p) || 0) + 1 / 60; solidT.set(p, t); worstSolid = Math.max(worstSolid, t); } else solidT.delete(p);
    if (NEWM && p.state !== "down" && terrainAt(p.pos.x, p.pos.z) < -0.6) { wet++; wetBy[p.state + (p.lpose ? "/" + p.lpose : "") + (p.lpath ? "/park" : "")] = (wetBy[p.state + (p.lpose ? "/" + p.lpose : "") + (p.lpath ? "/park" : "")] || 0) + 1; if (!wetAt) { wetAt = [p.pos.x.toFixed(0), p.pos.z.toFixed(0), terrainAt(p.pos.x, p.pos.z).toFixed(2)].join(","); if (process.env.DIAG) console.log('WET', JSON.stringify({ st: p.state, bi: p.bi, bj: p.bj, k: p.k, cw: p.cw, tg: p.target && [p.target.x.toFixed(1), p.target.z.toFixed(1)], ldet: p.ldet, lstuck: p.lstuck, hist: p._hist })); } }
  }
  const by = new Set();
  for (const s of PL.SPOTS) if (s.by) { if (by.has(s.by) || s.by.lspot !== s) dbl++; by.add(s.by); }
};
const spots = NEWM ? [[120, -60], [-200, -150], [150, -120], [-240, 0]] : [[0, 0], [-120, -80]];
for (const [x, z] of spots) { place(x, z); step(60 * 75, (i) => { if (i % 6 === 0) watch(); }); }
const share = lifeFrames / allFrames;
console.log("     seen:", JSON.stringify(seen), "share standing/sitting", (share * 100).toFixed(1) + "%", "longest", longest.toFixed(0) + " s");
if (peds.length !== N0) fail(`people count changed ${N0} -> ${peds.length}`); else ok(`people count the same (${N0})`);
const need = ["browse", "phone", "chat"].concat(NEWM ? ["cross", "park"] : []);
const miss = need.filter((k) => !seen[k]);
if (miss.length) fail("never seen: " + miss.join(", ")); else ok("seen: " + need.join(", "));
if (share < 0.03 || share > 0.3) fail(`share of people stopped ${(share * 100).toFixed(1)}% (want 3-30%)`); else ok(`most people keep walking (${(share * 100).toFixed(1)}% stopped at a time)`);
if (longest > 120) fail(`someone stayed stopped ${longest.toFixed(0)} s`); else ok(`nobody stopped for ever (longest ${longest.toFixed(0)} s)`);
if (worstSolid > 1) fail(`someone stood inside a wall for ${worstSolid.toFixed(1)} s`); else ok("nobody inside a wall");
if (wet) fail(`people in deep water ${wet} times ${JSON.stringify(wetBy)} first at ${wetAt}`); else ok("nobody in the lake or the sea");
if (nan) fail(`NaN positions ${nan}`);
if (dbl) fail(`seats taken twice ${dbl} times`); else ok("no seat taken twice");

// a walker next to a spot (the sidewalk point nearest it)
function walkerBy(x, z, skip) {
  place(x + 3, z + 3);
  const p = peds.find((q) => q.state === "walk" && !q.cop && !q.worker && !skip.includes(q));
  p.pos.set(x, 0, z); PD.rejoinWalk(p);
  p.pos.copy(p.target); p.pos.y = NEWM ? terrainAt(p.pos.x, p.pos.z) : 0; PD.nextCorner(p);
  for (const q of peds) if (q !== p && Math.hypot(q.pos.x - x, q.pos.z - z) < 30) { PL.endLife(q); q.state = "init"; }
  return p;
}
// ---- 2. a seat
for (const kind of ["bus", "bench"]) {
  let done = false, why = "no spot near a sidewalk";
  if (!PL.SPOTS.some((s) => s.kind === kind)) { console.log(`     no ${kind} on this map`); continue; }
  for (const s of PL.SPOTS.filter((s) => s.kind === kind)) {
    if (s.by) continue;
    const p = walkerBy(s.x, s.z, []);
    if (kind === "bench") {   // benches stand in the park and the places, off the sidewalks: a walker in the park nearby
      let spot = null;
      for (let a = 0; a < 6.3 && !spot; a += 0.5) { const x = s.x + Math.cos(a) * 9, z = s.z + Math.sin(a) * 9; if (L.nearColliders(x, z, 1).every((c) => c.y0 > 1.7 || x < c.x0 - 1 || x > c.x1 + 1 || z < c.z0 - 1 || z > c.z1 + 1) && !(NEWM && terrainAt(x, z) < -0.2)) spot = [x, z]; }
      if (!spot) continue;
      p.pos.set(spot[0], NEWM ? terrainAt(spot[0], spot[1]) : 0, spot[1]);
    }
    if (Math.hypot(p.pos.x - s.x, p.pos.z - s.z) > 12) continue;
    p.lnext = 1e9;
    if (!PL._try.spot(p, true, 13)) { why = `no clear walk to it (walker ${Math.hypot(p.pos.x - s.x, p.pos.z - s.z).toFixed(1)} m away)`; continue; }
    const ret = { ...p.lret };
    let sat = false, maxSit = 0, back = false;
    for (let i = 0; i < 60 * 45 && !back; i++) {
      step(1);
      if (p.state === "lsit") { sat = true; maxSit = Math.max(maxSit, p.sitB); }
      if (sat && p.state === "walk") back = true;
      if (p.state === "down" || p.state === "flee") break;
    }
    const d = Math.hypot(p.pos.x - ret.x, p.pos.z - ret.z);
    if (!sat) { why = `never sat (state ${p.state})`; continue; }
    if (maxSit < 0.9) fail(`${kind}: body only got ${maxSit.toFixed(2)} of the way down`);
    if (!back) { why = `sat but didn't walk on (state ${p.state})`; continue; }
    if (p.bi !== ret.bi || p.cw !== ret.cw || d > 0.6) fail(`${kind}: walked on from somewhere else (${d.toFixed(2)} m, same way: ${p.bi === ret.bi && p.cw === ret.cw})`);
    else ok(`${kind}: walked to it, sat down, got up and walked on the same way`);
    done = true; break;
  }
  if (!done) fail(`${kind}: ${why}`);
}

// ---- 3. a crash and a blast
{
  place(spots[0][0], spots[0][1]); step(60 * 5);
  const t = T.traffic.filter((t) => t.mode !== "off").sort((a, b) => Math.hypot(a.pos.x - P.player.pos.x, a.pos.z - P.player.pos.z) - Math.hypot(b.pos.x - P.player.pos.x, b.pos.z - P.player.pos.z))[0];
  // walkers round the crash
  const near = peds.filter((p) => p.state === "walk").slice(0, 6);
  near.forEach((p, k) => { p.pos.set(t.pos.x + 9 + k, 0, t.pos.z + 9 - k * 0.7); PD.rejoinWalk(p); p.pos.set(t.pos.x + Math.cos(k) * 12, 0, t.pos.z + Math.sin(k) * 12); });
  T.toFree(t); step(30);
  const look = peds.filter((p) => (p.state === "lstand" && p.lpose === "gawk") || p.state === "flee").length;
  if (look < 2) fail(`crash: only ${look} people looked`); else ok(`crash: ${look} people stopped to look or ran`);
  step(60 * 3);
  const x = P.player.pos.x + 20, z = P.player.pos.z;
  const ring = peds.filter((p) => p.seat === 0 && !p.cop && p.state !== "down"); ring.forEach((p, k) => { p.state = "walk"; PL.endLife(p); const a = k * 0.7, r = 14 + (k % 6) * 5; p.pos.set(x + Math.cos(a) * r, NEWM ? terrainAt(x + Math.cos(a) * r, z + Math.sin(a) * r) : 0, z + Math.sin(a) * r); });
  EX.explodeAt(x, z, 1, null, false); step(2);
  const out = ring.filter((p) => { const d = Math.hypot(p.pos.x - x, p.pos.z - z); return d > 12 && d < 42; });
  const ran = out.filter((p) => p.state === "flee").length;
  if (!out.length || ran < out.length * 0.8) fail(`blast: ${ran} of ${out.length} people 12-42 m away ran`); else ok(`blast: ${ran} of ${out.length} people 12-42 m away ran`);
  step(60 * 10);
}
// ---- 4. a scuffle
{
  place(spots[0][0] + 5, spots[0][1]); step(60);
  const pool = peds.filter((p) => p.state === "walk" && !p.armed && !p.cop && !p.worker).slice(0, 2);
  // on a's own sidewalk (off the road, out of the traffic), b a step along it, two people a few metres further on
  const [a, b] = pool;
  const wx = a.target.x - a.pos.x, wz = a.target.z - a.pos.z, wd = Math.hypot(wx, wz) || 1, ux = wx / wd, uz = wz / wd;
  b.pos.set(a.pos.x + ux * 1.5, a.pos.y, a.pos.z + uz * 1.5);
  const others = peds.filter((p) => p !== a && p !== b && p.state === "walk").slice(0, 2);
  others.forEach((p, k) => { p.pos.set(a.pos.x + ux * (5 + k), a.pos.y, a.pos.z + uz * (5 + k)); });
  P.player.pos.set(a.pos.x - ux * 6, a.pos.y, a.pos.z - uz * 6);
  for (const p of peds) if (p !== a && p !== b && p.state === "walk" && Math.hypot(p.pos.x - a.pos.x, p.pos.z - a.pos.z) < 5 && !others.includes(p)) p.pos.x += 30;
  if (PL.LIFE.spar) PL.endLife(PL.LIFE.spar.a);   // one already going on by chance: stop it, start ours
  PL._try.spar();
  const Sp = PL.LIFE.spar;
  if (!Sp) fail("scuffle didn't start");
  else {
    const watchers = peds.filter((p) => p.lpose === "gawk").length;
    let swings = 0, last = "";
    let tr = [];
    for (let i = 0; i < 60 * 25 && PL.LIFE.spar; i++) { step(1); const f = Sp.a.fs + Sp.b.fs; if (f !== last && /strike/.test(f)) swings++; last = f; const k2 = Sp.a.state + '/' + Sp.b.state + ' ' + f + ' t' + Sp.t.toFixed(1) + ' turn' + Sp.turn + ' hits' + Sp.hits + ' end' + Sp.end.toFixed(1) + (Sp.a.spar === Sp ? '' : ' A!') + (Sp.b.spar === Sp ? '' : ' B!'); if (tr[tr.length - 1] !== k2) tr.push(k2); }
    if (process.env.DIAG) console.log('SPAR', Sp.t.toFixed(2), tr.slice(0, 12).join(' > '));
    const down = [Sp.a, Sp.b].filter((p) => p.state === "down" || p.state === "getup").length;
    const walking = [Sp.a, Sp.b].filter((p) => p.state === "walk").length;
    if (PL.LIFE.spar) fail("scuffle never ended");
    else if (down !== 1 || walking !== 1) fail(`scuffle ended with ${down} down and ${walking} walking (want 1 and 1)`);
    else if (swings < 2) fail(`only ${swings} swings`);
    else ok(`scuffle: ${swings} swings, one down, one walked off, ${watchers} watched`);
  }
  step(60 * 6);
}
// ---- 5. a car parked across the sidewalk
{
  let tried = 0, passed = 0, stuckUsed = 0, stuckOn = 0, turned = 0;
  for (const [x, z] of spots.slice(0, 2)) for (const dx of [0, 25, 50]) {
    const p = walkerBy(x + dx, z, []);
    for (let i = 0; i < 40 && Math.hypot(p.target.x - p.pos.x, p.target.z - p.pos.z) < 7; i++) PD.nextCorner(p);
    const ux = p.target.x - p.pos.x, uz = p.target.z - p.pos.z, d0 = Math.hypot(ux, uz);
    if (d0 < 7 || d0 > 45) continue;
    const cx = p.pos.x + (ux / d0) * 4, cz = p.pos.z + (uz / d0) * 4;
    V.car.pos.set(cx, NEWM ? terrainAt(cx, cz) : 0, cz); V.car.heading = Math.atan2(ux, uz) + Math.PI / 2; V.car.vel.set(0, 0, 0);
    // the car mustn't be sitting in a wall (then the sidewalk is shut anyway)
    let wall = false; for (const c of L.nearColliders(cx, cz, 2.5)) if (!(c.y0 > 1.7) && cx > c.x0 - 2.5 && cx < c.x1 + 2.5 && cz > c.z0 - 2.5 && cz < c.z1 + 2.5) wall = true;
    if (wall) continue;
    tried++;
    const st0 = PL.LIFE.stats.unstuck || 0, tgt = p.target.clone();
    p.lnext = 1e9;
    let past = false, pinned = 0, lx = p.pos.x, lz = p.pos.z;
    for (let i = 0; i < 60 * 12 && !past; i++) {
      step(1, () => { V.car.vel.set(0, 0, 0); }); p.lnext = 1e9;
      if (p.state !== "walk") break;
      if (((p.pos.x - cx) * ux + (p.pos.z - cz) * uz) / d0 > 2.5) past = true;
      // pinned: next to the car and not moving
      if (i % 60 === 59) { const mv = Math.hypot(p.pos.x - lx, p.pos.z - lz); lx = p.pos.x; lz = p.pos.z; const nearCar = Math.hypot(p.pos.x - cx, p.pos.z - cz) < 3.5; pinned = mv < 0.3 && nearCar ? pinned + 1 : 0; if (pinned >= 4) break; }
    }
    if (p.state === "xwait" || p.state === "xcross") { tried--; continue; }   // went to cross the road instead: no test
    if (past) passed++;
    else if (pinned >= 4) { stuckOn++; console.log(`     pinned by the car at ${cx.toFixed(1)},${cz.toFixed(1)}`); }
    else turned++;
    stuckUsed += (PL.LIFE.stats.unstuck || 0) - st0;
  }
  if (tried < 2) fail(`car on the sidewalk: only ${tried} clear places to try`);
  else if (stuckOn || passed < tried - 1) fail(`car on the sidewalk: walked round it ${passed} of ${tried} times, pinned ${stuckOn}`);
  else ok(`car on the sidewalk: walked round it ${passed} of ${tried} times, turned back ${turned} (no room round it), never pinned`);
  V.car.pos.set(P.player.pos.x + 400, 0, P.player.pos.z + 400);
}
// ---- 6. sent at a wall
{
  place(spots[0][0], spots[0][1]);
  const big = L.colliders.filter((c) => !(c.y0 > 1.7) && c.x1 - c.x0 > 8 && c.z1 - c.z0 > 8 && Math.hypot((c.x0 + c.x1) / 2 - P.player.pos.x, (c.z0 + c.z1) / 2 - P.player.pos.z) < 80)[0];
  const p = peds.find((q) => q.state === "walk" && !q.cop);
  const mx = (big.x0 + big.x1) / 2, mz = (big.z0 + big.z1) / 2;
  p.pos.set(big.x0 - 1.2, 0, mz); p.target.set(big.x1 + 3, 0, mz); p.lnext = 1e9;
  const s0 = PL.LIFE.stats.unstuck || 0; let freed = -1;
  for (let i = 0; i < 60 * 12; i++) { step(1); p.lnext = 1e9;
    // A passing walker can invite this one to chat for 14s, longer than
    // the test. Keep the assigned wall target and the original 12s limit.
    if (p.state === "lstand" && p.lpose === "chat") {
      PL.endLife(p); p.lret = null; p.state = "walk";
    }
    if ((PL.LIFE.stats.unstuck || 0) > s0 || Math.hypot(p.target.x - (big.x1 + 3), p.target.z - mz) > 0.5) { freed = i / 60; break; } }
  if (freed < 0) fail("walker sent at a wall: still walking into it after 12 s"); else ok(`walker sent at a wall: on another way after ${freed.toFixed(1)} s`);
  void mx;
}
// ---- 7. far away
{
  place(spots[0][0], spots[0][1]);
  const p = peds.find((q) => q.state === "walk" && !q.cop);
  // out behind the camera, 120 m away
  const cf = T.camFwd, bx = P.player.pos.x - cf.x * 120, bz = P.player.pos.z - cf.z * 120;
  p.pos.set(bx, 0, bz); PD.rejoinWalk(p); p.pos.copy(p.target); PD.nextCorner(p); p.lnext = 1e9;
  let moves = 0, frames = 0, dist = 0, lx = p.pos.x, lz = p.pos.z, sp = p.walkSpd;
  for (let i = 0; i < 60 * 4; i++) { step(1); p.lnext = 1e9; frames++; const d = Math.hypot(p.pos.x - lx, p.pos.z - lz); if (d > 1e-6) { moves++; dist += d; } lx = p.pos.x; lz = p.pos.z; if (p.state !== "walk") break; }
  const pace = dist / (frames / 60);
  if (moves > frames * 0.4) fail(`far walker updated ${moves} of ${frames} frames`);
  else if (pace < sp * 0.7) fail(`far walker slowed to ${pace.toFixed(2)} m/s (walks ${sp.toFixed(2)})`);
  else ok(`far walker: updated ${moves} of ${frames} frames, still ${pace.toFixed(2)} m/s (walks ${sp.toFixed(2)})`);
}
// ---- 8. cost
{
  place(spots[0][0], spots[0][1]); step(60 * 10);
  const t0 = performance.now(); let n = 0;
  for (let i = 0; i < 600; i++) { simT += 1 / 60; PD.updatePeds(1 / 60, simT); n++; }
  const ms = (performance.now() - t0) / n;
  if (ms > 0.6) fail(`people update ${ms.toFixed(3)} ms a frame`); else ok(`people update ${ms.toFixed(3)} ms a frame`);
}
console.log(bad ? `\n${bad} FAIL` : "\nall ok");
process.exit(bad ? 1 : 0);
