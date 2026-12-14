// Map waypoints (headless, real game code):
//  routes follow the roads (every middle stretch runs along a road centre line, free of buildings), start at you and end
//  at the spot, and aren't much longer than the grid distance; planning is cheap; following the route by car or on the
//  sidewalk doesn't re-plan, leaving it does; arriving clears it; the full map's click sets / removes it; a helicopter
//  gets a straight line; the minimap and full map draw it; nothing about the waypoint goes online.
// Exit code 1 on any failure.   npm run check:waypoint
import { readFileSync } from "node:fs";
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const WPm = await import("../src/game/waypoint.js");
const RN = await import("../src/game/road-net.js");
const S = m["35"], L = m["01"], V = m["04"], P = m["05"], W = m["11"], LL = m["14"], C = m["18"], MP = m["32"];
const { WP, planRoute, setWaypoint, clearWaypoint, routeLength } = WPm;
const { roadPos, N, CELL, HALF } = L;
let t = 0, bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const step = () => { t += 1 / 60; S.step(1 / 60, t); C.pl.hp = 100; W.law.stars = 0; W.law.heat = 0; LL.clearPolice(); };
for (let i = 0; i < 30; i++) step();

/* ---- 1. routes follow the roads ---- */
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
let worst = 0, n = 0, blocked = 0, ms = 0;
for (let k = 0; k < 400; k++) {
  const px = (rnd() * 2 - 1) * (HALF - 8), pz = (rnd() * 2 - 1) * (HALF - 8), tx = (rnd() * 2 - 1) * (HALF - 8), tz = (rnd() * 2 - 1) * (HALF - 8);
  const t0 = performance.now(), r = planRoute(px, pz, tx, tz, k % 2 ? 0 : null, k % 2 ? 1 : null); ms += performance.now() - t0;
  const p = r.pts;
  if (Math.hypot(p[0][0] - px, p[0][1] - pz) > 0.01 || Math.hypot(p.at(-1)[0] - tx, p.at(-1)[1] - tz) > 0.01) { fail(`route ${k} doesn't run from you to the spot`); continue; }
  if (r.direct) continue;
  n++;
  for (let s = 1; s + 2 < p.length; s++) {   // every stretch between joining the road and leaving it
    const [ax, az] = p[s], [bx, bz] = p[s + 1];
    // grid roads or curved roads (road-net.js, stage 27): every point of the stretch on a road's centre line
    const len = Math.hypot(bx - ax, bz - az);
    let off = false;
    for (let f = 0; f <= len; f += 2) {
      const x = ax + (bx - ax) * f / len, z = az + (bz - az) * f / len;
      const q = RN.nearestRoad(x, z, 20);
      if (!q || q.d > 0.6) { fail(`route ${k} stretch ${s} leaves the road (${ax.toFixed(1)},${az.toFixed(1)} -> ${bx.toFixed(1)},${bz.toFixed(1)})`); off = true; break; }
      for (const c of L.nearColliders(x, z, 0.5)) if (x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1 && c.h > 0.6) blocked++;
    }
    if (off) break;
  }
  const grid = Math.abs(tx - px) + Math.abs(tz - pz);
  worst = Math.max(worst, routeLength(p) / Math.max(grid, 1));
  // a map section (stage 27) drops grid roads, so a route that starts, ends or runs beside one may go round it
  const nearSec = p.some(([x, z]) => RN.inSection(x, z, 30));
  if (routeLength(p) > grid + 2 * CELL + 40 + (nearSec ? 3 * CELL : 0)) fail(`route ${k} is too long: ${routeLength(p).toFixed(0)} m for a ${grid.toFixed(0)} m grid distance`);
}
console.log(`${n} road routes: longest ${worst.toFixed(2)}x the grid distance, ${blocked} blocked points, ${(ms / 400).toFixed(3)} ms per plan`);
if (blocked) fail(`${blocked} route points run through buildings`);
if (ms / 400 > 2) fail(`planning a route takes ${(ms / 400).toFixed(2)} ms (budget 2 ms)`);
// same road: straight along it
{ const r = planRoute(roadPos[3] + 5, roadPos[5], roadPos[3] + 40, roadPos[5]);
  if (r.pts.length > 3 || routeLength(r.pts) > 36) fail(`a spot further along the same road gets a ${r.pts.length}-point ${routeLength(r.pts).toFixed(0)} m route`); }
// driving: don't set off backwards when the spot is right behind a junction ahead
{ const r = planRoute(roadPos[4], roadPos[7] + 10, roadPos[4] + CELL * 3, roadPos[7] + CELL * 3, 0, 1);
  const d0 = [r.pts[1][0] - r.pts[0][0], r.pts[1][1] - r.pts[0][1]];
  if (d0[1] < -0.5) fail("driving north, the route set off south"); }

/* ---- 2. driving along the route: no re-plans, distance falls, arrival clears it ---- */
const car = V.car;
P.session.mode = "drive";
const start = [roadPos[2] + 0.5, roadPos[2] + 20];
car.pos.set(start[0], 0, start[1]); car.vel.set(0, 0, 0); car.heading = 0;
setWaypoint(roadPos[11] + 15, roadPos[12] - 8);
step();
if (!WP.on || !WP.route.length) fail("setting a waypoint gave no route");
const path = WP.route.map((p) => p.slice()), plans0 = WP.plans, left0 = WP.left;
const follow = (pts, speed, side, maxSec) => {   // move along a polyline (side = metres to the right of it)
  let seg = 0, f = 0, frames = 0;
  while (seg + 1 < pts.length && frames < maxSec * 60 && WP.on) {
    const [ax, az] = pts[seg], [bx, bz] = pts[seg + 1], len = Math.hypot(bx - ax, bz - az) || 1e-6;
    f += speed / 60;
    if (f > len) { f -= len; seg++; continue; }
    const ux = (bx - ax) / len, uz = (bz - az) / len, x = ax + ux * f - uz * side, z = az + uz * f + ux * side;
    if (P.session.mode === "drive") { car.pos.set(x, 0, z); car.vel.set(0, 0, 0); car.heading = Math.atan2(ux, uz); car.group.position.copy(car.pos); }
    else { P.player.pos.set(x, 0, z); P.player.vel && P.player.vel.set(0, 0, 0); }
    step(); frames++;
  }
  return frames;
};
let midLeft = 0;
const fr = follow(path, 16, 0, 120);
midLeft = WP.left;
console.log(`car: route ${left0.toFixed(0)} m, ${WP.plans - plans0} re-plans while following it, ${WP.on ? "still on" : "arrived"} after ${(fr / 60).toFixed(1)} s`);
if (WP.plans - plans0 > 0) fail(`following the route by car re-planned it ${WP.plans - plans0} times`);
if (WP.on) fail(`driving to the spot didn't clear the waypoint (${midLeft.toFixed(0)} m left)`);
if (WP.reached < 1) fail("arrival wasn't counted");
if (WP.beacon && WP.beacon.visible) fail("the light column stayed up after arriving");

/* ---- 3. leaving the route re-plans from where you are; the distance falls as you go ---- */
car.pos.set(start[0], 0, start[1]); car.heading = 0;
setWaypoint(roadPos[11] + 15, roadPos[12] - 8); step();
const p1 = WP.plans, l1 = WP.left;
for (let i = 0; i < 60; i++) { car.pos.z += 12 / 60; car.vel.set(0, 0, 0); step(); }   // drive 12 m along it
if (!(WP.left < l1 - 8)) fail(`distance left didn't fall as you drove (${l1.toFixed(0)} -> ${WP.left.toFixed(0)} m)`);
car.pos.set(roadPos[8], 0, roadPos[1] + 20); car.vel.set(0, 0, 0);   // somewhere else entirely
for (let i = 0; i < 30; i++) step();
const r0 = WP.route[0];
console.log(`left the route: ${WP.plans - p1} re-plan(s), new route starts ${Math.hypot(r0[0] - car.pos.x, r0[1] - car.pos.z).toFixed(1)} m from you`);
if (WP.plans - p1 < 1) fail("leaving the route didn't re-plan it");
if (Math.hypot(r0[0] - car.pos.x, r0[1] - car.pos.z) > 1) fail("the new route doesn't start where you are");

/* ---- 4. on foot along the sidewalk: no re-plans, arriving on foot clears it ---- */
P.session.mode = "foot";
P.player.pos.set(roadPos[6] + 9, 0, roadPos[3] + 20);
setWaypoint(roadPos[2] - 9, roadPos[9] + 14); step();
const pf = WP.plans, fpath = WP.route.map((p) => p.slice());
follow(fpath, 6, 0, 10);   // first few metres along it
const ff = follow(WP.route.map((p) => p.slice()), 6, 7.5, 200);   // then 7.5 m off the centre line, on the sidewalk
console.log(`on foot: ${WP.plans - pf} re-plan(s) walking the sidewalk, ${WP.on ? "still on" : "arrived"} after ${(ff / 60).toFixed(0)} s`);
if (WP.plans - pf > 2) fail(`walking the sidewalk re-planned the route ${WP.plans - pf} times`);
if (WP.on) { P.player.pos.set(WP.x + 3, 0, WP.z); step(); step(); if (WP.on) fail("standing next to the spot on foot didn't clear it"); }

/* ---- 5. the full map: click sets it, clicking the pin or right-clicking removes it ---- */
MP.toggleMap(true);
const cv = m["32"].mapCv || (await import("../src/game/ctx.js")).ui.mapRef.current;
const W2 = cv.clientWidth / 2, H2 = cv.clientHeight / 2;
MP.mapClick(W2 + 100, H2 - 60, 0);
const ex = MP.mapView.cx - 100 / MP.mapView.s, ez = MP.mapView.cz + 60 / MP.mapView.s;
if (!WP.on || Math.hypot(WP.x - ex, WP.z - ez) > 0.5) fail(`a map click put the waypoint at ${WP.x.toFixed(1)},${WP.z.toFixed(1)}, expected ${ex.toFixed(1)},${ez.toFixed(1)}`);
try { MP.drawBigMap(); step(); } catch (e) { fail("drawing the map with a waypoint threw: " + e.message); }
MP.mapClick(W2 + 100, H2 - 60 - 14, 0);
if (WP.on) fail("clicking the pin didn't remove the waypoint");
MP.mapClick(W2 - 50, H2 + 50, 0); MP.mapClick(W2 + 200, H2, 2);
if (WP.on) fail("right-clicking didn't remove the waypoint");
MP.mapClick(cv.clientWidth - 2, 2, 0);   // a click far outside the city wall comes back inside
if (Math.abs(WP.x) > HALF || Math.abs(WP.z) > HALF) fail(`a click outside the city put the waypoint outside it (${WP.x.toFixed(0)}, ${WP.z.toFixed(0)})`);
MP.toggleMap(false); clearWaypoint();

/* ---- 6. helicopter: straight line ---- */
const heli = V.vehicles.find((v) => v.isHeli);
if (heli) {
  const keep = V.car; V.set_car(heli); P.session.mode = "drive";
  heli.pos.set(0, 40, 0); setWaypoint(200, -150); step();
  if (!WP.direct || WP.route.length !== 2) fail(`in a helicopter the route isn't a straight line (${WP.route.length} points)`);
  clearWaypoint(); V.set_car(keep); P.session.mode = "foot";
}

/* ---- 7. per player: the waypoint never goes online ---- */
const src = readFileSync(new URL("../src/game/waypoint.js", import.meta.url), "utf8");
if (/from "\.\/(23|31)-/.test(src) || /netSend|netEvent|netDirect/.test(src)) fail("waypoint code talks to the online code");
for (const f of ["23-online.js", "31-online-sync.js"]) if (/waypoint|\bWP\b/.test(readFileSync(new URL("../src/game/" + f, import.meta.url), "utf8"))) fail(`${f} sends waypoint data`);

console.log(bad ? `${bad} problem(s)` : "waypoint checks passed");
process.exit(bad ? 1 : 0);
