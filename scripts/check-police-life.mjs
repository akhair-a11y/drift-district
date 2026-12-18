// Stage 20.3 police pursuits (headless, real game code). Exit code 1 on any failure.   npm run check:policelife
//  1. Arrival: wanted at 3 stars in a stopped car, units from the station reach you, slowing for the bends on the
//     way (they used to take every corner flat out) and without getting stuck on walls over and over.
//  2. Gentler at 1 star: units chasing at 1 star stay well under the 3-star top speed.
//  3. Search: once you're out of sight they head for where you were last seen, not for where you really are,
//     and you evade (the stars go) when they don't find you.
//  4. Wall trouble: a unit that has been stuck 3 times gives up and is cleared once it's out of sight.
//  5. Roadblock: at 4 stars, driving fast, a cruiser is parked across the road ahead, out of your sight when it
//     appears, and the number of police cars stays within the usual limit.
// Runs on the map the game is on (DD_NEWMAP=0 for the old one); package.json runs both.
import { bootGame } from "./headless.mjs";
const m = await bootGame();
const { ui } = await import("../src/game/ctx.js");
ui.menuCtl.current = { isOpen: false, open: () => {}, close: () => {} };
const V = m["04"], P = m["05"], S = m["35"], W = m["11"], C = m["18"], L = m["14"];
const RN = await import("../src/game/road-net.js");
const PL = await import("../src/game/police-life.js");
const { roadY, wetStep } = await import("../src/game/road-surface.js");
const NEWM = (await import("../src/game/map-mode.js")).NEWMAP;
const { terrainAt } = await import("../src/game/terrain.js");
const DMG = await import("../src/game/10-damage-explosions.js");
let bad = 0;
const fail = (s) => { bad++; console.log("FAIL " + s); };
const ok = (s) => console.log("ok   " + s);
const ground = (x, z) => (NEWM ? terrainAt(x, z) : 0);
let simT = 0;
const step = (n, each) => { for (let i = 0; i < n; i++) { C.pl.hp = 100; C.pl.armor = 100; simT += 1 / 60; S.step(1 / 60, simT); if (each && each(i) === false) return i; } return n; };
const cops = () => V.vehicles.filter((v) => v.kind === "police" && v !== V.car && !v.playerCar && !v.wreck);
V.set_car(V.ownCar);
const car = V.ownCar;
function reset() {
  for (let i = 0; i < 60 * 5 && (L.overlayT || 0) > 0; i++) step(1);
  L.respawnPlayer(); L.clearPolice();
  W.law.stars = 0; W.law.heat = 0;
  step(20);
}
function parkAt(x, z, h = 0) {
  P.session.mode = "drive"; V.set_car(V.ownCar);
  car.pos.set(x, ground(x, z) + 0.5, z); car.vel.set(0, 0, 0); car.heading = h;
  if (car.group) { car.group.position.copy(car.pos); car.group.rotation.y = h; }
  P.player.pos.set(x, car.pos.y, z);
}
function wanted(stars) { W.law.stars = stars; W.law.heat = W.STAR_HEAT[stars]; W.law.lastSeen = DMG.simNow; W.law.spawnT = 0; W.law.contact = false; W.law.wantedT = DMG.simNow; }
const road = (x, z) => RN.nearestRoad(x, z, 80);
const spots = NEWM ? [[120, -60], [-60, 90]] : [[0, 0], [-120, -80]];
// for the arrival test: the road points among a coarse grid that are farthest from every police station
const { STATIONS } = m["13"];
const far = [];
for (let x = -600; x <= 600; x += 60) for (let z = -600; z <= 600; z += 60) {
  const q = RN.nearestRoad(x, z, 20);
  if (!q) continue;
  const e = RN.NET.edges[q.e];
  if (e.cls === "walk" || e.noTraffic) continue;
  const d = Math.min(...STATIONS.map((S) => Math.hypot(S.x - q.x, S.z - q.z)));
  if (d < 450) far.push([d, q.x, q.z]);
}
far.sort((a, b) => b[0] - a[0]);
const farSpots = [far[0], far.find((f) => Math.hypot(f[1] - far[0][1], f[2] - far[0][2]) > 200) || far[1]].map((f) => [f[1], f[2], f[0]]);

// ---- 1. arrival at 3 stars, stopped in a car
{
  let arrived = 0, tries = 0, bumps = 0, turnFast = 0, turnN = 0, giveUps = 0;
  const times = [];
  for (const [sx, sz] of farSpots) {
    reset();
    const q = road(sx, sz);
    parkAt(q.x, q.z);
    wanted(3);
    tries++;
    const hd = new Map();
    let at = -1;
    step(60 * 80, (i) => {
      car.vel.set(0, 0, 0); W.law.stars = 3; W.law.heat = Math.max(W.law.heat, W.STAR_HEAT[3]);
      for (const v of cops()) {
        const p = hd.get(v);
        const sp = Math.hypot(v.vel.x, v.vel.z);
        if (p !== undefined && !v.ai.deployed && sp > 3 && Math.hypot(v.pos.x - car.pos.x, v.pos.z - car.pos.z) > 45) {
          let dh = v.heading - p; while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI;
          if (Math.abs(dh) * 60 > 0.6) { turnN++; if (sp > 20) turnFast++; }   // turning hard at over 72 km/h
        }
        hd.set(v, v.heading);
        if (at < 0 && Math.hypot(v.pos.x - car.pos.x, v.pos.z - car.pos.z) < 45) at = i / 60;
      }
      return at >= 0 ? false : undefined;
    });
    for (const v of cops()) { bumps += (v.ai.bumps || []).length; if (v.ai.giveUp) giveUps++; }
    if (at >= 0) { arrived++; times.push(at.toFixed(0)); }
  }
  console.log(`  arrival from ${farSpots.map((f) => f[2].toFixed(0)).join(" and ")} m out: ${arrived}/${tries} spots reached (${times.join(", ")} s), hard turns ${turnN} samples, ${turnFast} of them over 20 m/s, wall-stuck events ${bumps}, gave up ${giveUps}`);
  if (arrived < tries) fail(`police never reached you at ${tries - arrived} of ${tries} spots in 80 s`);
  if (turnN > 30 && turnFast / turnN > 0.25) fail(`police take hard turns too fast (${turnFast} of ${turnN} turning samples over 20 m/s)`);
  if (bumps > 4) fail(`police got stuck on walls ${bumps} times on the way`);
  if (!bad) ok("units reach a stopped wanted car and slow for the corners on the way");
}

// ---- 2. gentler at 1 star
{
  const b0 = bad;
  reset();
  const q = road(spots[0][0], spots[0][1]);
  parkAt(q.x, q.z);
  wanted(1);
  let top = 0;
  step(60 * 50, () => {
    car.vel.set(0, 0, 0); W.law.stars = 1; W.law.heat = Math.max(W.law.heat, W.STAR_HEAT[1]); W.law.lastSeen = DMG.simNow;
    for (const v of cops()) top = Math.max(top, Math.hypot(v.vel.x, v.vel.z));
  });
  console.log(`  1 star: fastest unit ${top.toFixed(1)} m/s (3-star top speed is 34)`);
  if (top === 0) fail("no unit came at 1 star");
  else if (top > 27) fail(`at 1 star a unit drove ${top.toFixed(1)} m/s`);
  if (bad === b0) ok("1 star: units drive more gently");
}

// ---- 3. search where you were last seen
{
  const b0 = bad;
  reset();
  const A = road(spots[0][0], spots[0][1]);
  parkAt(A.x, A.z);
  wanted(2);
  let near = false;   // let units come close, then vanish: on foot, far away, out of sight
  step(60 * 70, () => {
    car.vel.set(0, 0, 0); W.law.stars = 2; W.law.lastSeen = DMG.simNow;
    for (const v of cops()) if (Math.hypot(v.pos.x - A.x, v.pos.z - A.z) < 110) near = true;
    return near ? false : undefined;
  });
  const n0 = cops().length;
  let B = null;   // a road point 220-310 m from A, far from every unit
  for (let k = 0; k < 40 && !B; k++) {
    const a = k * 0.9, r = 220 + (k % 4) * 30;
    const q = RN.nearestRoad(A.x + Math.sin(a) * r, A.z + Math.cos(a) * r, 30);
    if (q && Math.hypot(q.x - A.x, q.z - A.z) > 200 && cops().every((v) => Math.hypot(v.pos.x - q.x, v.pos.z - q.z) > 150)) B = q;
  }
  if (!B) fail("no hiding spot found for the search test");
  else {
    P.session.mode = "foot";
    P.player.pos.set(B.x, ground(B.x, B.z), B.z); P.player.vel.set(0, 0, 0);
    W.law.contact = true; W.law.contactT = DMG.simNow - 999;   // the chase minimum is over
    W.law.lastSeen = DMG.simNow - 0.2;   // last seen just now, at A (a fresh sighting would record B)
    const PLa = PL.PLIFE.last; PLa.x = A.x; PLa.z = A.z; PLa.vx = 0; PLa.vz = 0; PLa.t = DMG.simNow;
    let closestB = 1e9, sumA = 0, sumB = 0, n = 0, evaded = -1, seen = 0;
    const s0 = PL.PLIFE.stats.search;
    // 25 s held at 2 stars (so the evade can't end it): where do the units go?
    step(60 * 25, (i) => {
      P.player.pos.set(B.x, ground(B.x, B.z), B.z); P.player.vel.set(0, 0, 0);
      W.law.stars = 2; W.law.heat = Math.max(W.law.heat, W.STAR_HEAT[2]);
      if (W.law.seen) seen++;
      for (const v of cops()) {
        if (v.ai.deployed) continue;
        const dB = Math.hypot(v.pos.x - B.x, v.pos.z - B.z), dA = Math.hypot(v.pos.x - A.x, v.pos.z - A.z);
        closestB = Math.min(closestB, dB);
        if (process.env.DIAG && i % 60 === 0) console.log(`DIAG t${i / 60} unit ${v.ai.phase.toFixed(2)} dA ${dA.toFixed(0)} dB ${dB.toFixed(0)} sp ${Math.hypot(v.vel.x, v.vel.z).toFixed(1)} s(${(v.ai.sx || 0).toFixed(0)},${(v.ai.sz || 0).toFixed(0)}) seen ${W.law.seen} lastSeenAgo ${(DMG.simNow - W.law.lastSeen).toFixed(1)} block ${!!v.ai.block} wp(${v.ai.wp ? v.ai.wp.x.toFixed(0) + "," + v.ai.wp.z.toFixed(0) : "-"}) rt(${(v.ai.rtx || 0).toFixed(0)},${(v.ai.rtz || 0).toFixed(0)}) A(${A.x.toFixed(0)},${A.z.toFixed(0)}) B(${B.x.toFixed(0)},${B.z.toFixed(0)}) los ${v.ai.los} pos(${v.pos.x.toFixed(0)},${v.pos.z.toFixed(0)})`);
        if (i > 60 * 10) { sumA += dA; sumB += dB; n++; }
      }
    });
    // then let go: still hidden, the stars should clear
    W.law.lastSeen = Math.min(W.law.lastSeen, DMG.simNow);
    step(60 * 25, (i) => {
      P.player.pos.set(B.x, ground(B.x, B.z), B.z); P.player.vel.set(0, 0, 0);
      if (W.law.seen) seen++;
      if (evaded < 0 && W.law.stars === 0) { evaded = i / 60; return false; }
    });
    console.log(`  search: ${n0} units, A to B ${Math.hypot(A.x - B.x, A.z - B.z).toFixed(0)} m; after 10 s units average ${(sumA / Math.max(1, n)).toFixed(0)} m from the last sighting and ${(sumB / Math.max(1, n)).toFixed(0)} m from you, closest to you ${closestB.toFixed(0)} m, searches ${PL.PLIFE.stats.search - s0}, seen ${seen} frames, evaded ${evaded >= 0 ? "after " + evaded.toFixed(1) + " s" : "no"}`);
    if (PL.PLIFE.stats.search - s0 < 1) fail("units never started searching");
    if (n && sumA / n > sumB / n) fail("out of sight, units head for you rather than where you were last seen");
    if (closestB < 60 && !seen) fail(`a unit came within ${closestB.toFixed(0)} m of you without ever seeing you`);
    if (evaded < 0 && !seen) fail("hidden far away, you never evaded");
    if (bad === b0) ok("out of sight, units search near the last sighting and you can slip away");
  }
}

// ---- 4. wall trouble: give up and clear out of sight
{
  const b0 = bad;
  reset();
  const q = road(spots[0][0], spots[0][1]);
  parkAt(q.x, q.z);
  wanted(3);
  step(60 * 20, () => { car.vel.set(0, 0, 0); W.law.stars = 3; return cops().length ? false : undefined; });
  const v = cops()[0];
  if (!v) fail("no unit to test giving up");
  else {
    for (let k = 0; k < 3; k++) PL.noteStuck(v.ai, DMG.simNow + k);
    const cs = m["06"].camState || null;
    const fx = cs ? cs.look.x - cs.pos.x : Math.sin(car.heading), fz = cs ? cs.look.z - cs.pos.z : Math.cos(car.heading), fl = Math.hypot(fx, fz) || 1;
    const back = RN.nearestRoad(car.pos.x - (fx / fl) * 120, car.pos.z - (fz / fl) * 120, 60);   // 120 m behind the camera
    v.pos.set(back.x, ground(back.x, back.z), back.z); v.vel.set(0, 0, 0);
    let gone = false;
    step(60 * 3, () => { car.vel.set(0, 0, 0); W.law.stars = 3; if (!V.vehicles.includes(v)) { gone = true; return false; } });
    if (!v.ai.giveUp) fail("3 wall-stuck events didn't make a unit give up");
    else if (!gone) fail("a unit that gave up wasn't cleared out of sight");
    if (bad === b0) ok("a unit stuck on walls 3 times gives up and is replaced out of sight");
  }
}

// ---- 5. roadblock at 4 stars while you drive fast
{
  const b0 = bad;
  let made = 0, seenAtSpawn = 0, across = 0, over = 0, maxCars = 0;
  for (const [sx, sz] of spots) {
    reset();
    const q = road(sx, sz);
    let route = null;   // a long drive along the roads at 22 m/s
    for (let k = 0; k < 8 && !route; k++) {
      const a = k * 0.8, e = RN.nearestRoad(q.x + Math.sin(a) * 600, q.z + Math.cos(a) * 600, 200);
      const r = e && RN.routeBetween(q.x, q.z, e.x, e.z);
      if (r && r.pts.length > 3 && r.pts.reduce((d, p, i) => d + (i ? Math.hypot(p[0] - r.pts[i - 1][0], p[1] - r.pts[i - 1][1]) : 0), 0) < 500) continue;
      if (r && r.pts.length > 3) route = r.pts;
    }
    if (!route) { fail("no route to drive for the roadblock test"); continue; }
    const cum = [0];
    for (let k = 1; k < route.length; k++) cum.push(cum[k - 1] + Math.hypot(route[k][0] - route[k - 1][0], route[k][1] - route[k - 1][1]));
    const at = (s) => {
      s = Math.min(s, cum[cum.length - 1] - 0.01);
      let k = 0; while (k + 2 < cum.length && cum[k + 1] < s) k++;
      const f = (s - cum[k]) / Math.max(1e-6, cum[k + 1] - cum[k]);
      const x = route[k][0] + (route[k + 1][0] - route[k][0]) * f, z = route[k][1] + (route[k + 1][1] - route[k][1]) * f;
      return { x, z, h: Math.atan2(route[k + 1][0] - route[k][0], route[k + 1][1] - route[k][1]) };
    };
    parkAt(q.x, q.z);
    wanted(4); W.law.contact = true; W.law.contactT = DMG.simNow;
    PL.PLIFE.blockT = 0;
    const r0 = PL.PLIFE.stats.roadblock;
    let s = 0;
    const known = new Set(cops());
    step(60 * 40, () => {
      s += 22 / 60;
      const p = at(s);
      car.pos.set(p.x, ground(p.x, p.z) + 0.5, p.z); car.heading = p.h; car.vel.set(Math.sin(p.h) * 22, 0, Math.cos(p.h) * 22);
      if (car.group) { car.group.position.copy(car.pos); car.group.rotation.y = p.h; }
      W.law.stars = 4; W.law.heat = Math.max(W.law.heat, W.STAR_HEAT[4]); W.law.lastSeen = DMG.simNow; W.law.contact = true;
      const all = cops();
      maxCars = Math.max(maxCars, all.length);
      if (all.length > W.STAR_COPS[4] + 1) over++;
      for (const v of all) if (!known.has(v)) {
        known.add(v);
        if (v.ai.block) {
          if (NEWM && (wetStep(v.pos.x, v.pos.z) || Math.abs(v.pos.y - roadY(v.pos.x, v.pos.z)) > .3)) fail("a roadblock was placed off the dry road surface");
          if (W.hasLOS(car.pos, v.pos)) seenAtSpawn++;
          const e = RN.nearestRoad(v.pos.x, v.pos.z, 8), pa = e && RN.pointAt(RN.NET.edges[e.e], e.s);
          if (pa && Math.abs(Math.sin(v.heading) * pa.tx + Math.cos(v.heading) * pa.tz) < 0.3) across++;
        }
      }
    });
    made += PL.PLIFE.stats.roadblock - r0;
  }
  console.log(`  roadblocks: ${made} placed in 2 x 40 s at 4 stars (${across} across the road, ${seenAtSpawn} in your sight when placed), most police cars at once ${maxCars} (limit ${W.STAR_COPS[4] + 1})`);
  if (made < 1) fail("no roadblock at 4 stars in 80 s of fast driving");
  if (seenAtSpawn) fail(`${seenAtSpawn} roadblock(s) appeared where you could see them`);
  if (made && across < made) fail(`${made - across} roadblock(s) not parked across the road`);
  if (over) fail(`more police cars than the usual limit for ${over} frames`);
  if (bad === b0) ok("4 stars: roadblocks across the road ahead, out of sight when placed, within the usual number of units");
}

console.log(bad ? `police life checks FAILED (${bad})` : "police life checks passed");
process.exit(bad ? 1 : 0);
