// Street objects that react when hit (stage 19.3), in the real game code:
//  1. the city registers cones, trash cans, sign posts, barriers and news boxes, all drawn by a few instanced meshes,
//     each standing upright on the ground at its spot;
//  2. your car at speed sends a cone, a sign, a bin and a news box flying (light ones tip over) and barely slows;
//     a barrier slides and slows the car more, but never stops it dead;
//  3. a traffic car moving through one knocks it too; walking into one nudges it;
//  4. no more than MAX_MOVING move at once, however many are hit;
//  5. one knocked into a wall stops at the wall, not inside the building;
//  6. a knocked one goes back home once it has lain still a while and you're away, not while you're near;
//  7. the update costs little (time per frame, nothing moving and the most moving).
// Exit code 1 on any failure.   npm run check:props
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const V = m["04"], P = m["05"], S = m["35"], I = m["06"];
const SP = await import("../src/game/street-props.js");
const { nearColliders } = await import("../src/game/01-city-layout.js");
const { landHeightAt } = await import("../src/game/02-city-build.js");
const { traffic } = await import("../src/game/07-traffic.js");
const { PROPS, KINDS, MAX_MOVING, knockProp, updateProps, movingProps, propStats, resetAllProps, moveProp } = SP;
let bad = 0;
const fail = (msg) => { bad++; if (bad < 40) console.log("FAIL " + msg); };
let t = 0;
const calm = () => { const W = m["11"].law; W.stars = 0; W.heat = 0; W.reports.length = 0; };
const step = () => { t += 1 / 60; calm(); S.step(1 / 60, t); };
for (let k = 0; k < 30; k++) step();
const f2 = (x) => x.toFixed(2);
const moved = (p) => Math.hypot(p.x - p.bx, p.z - p.bz);
const insideWall = (p) => nearColliders(p.x, p.z, 0.1).some((c) => c.h > p.y + 0.3 && !(c.y0 > p.y + 0.5) && p.x > c.x0 + 0.05 && p.x < c.x1 - 0.05 && p.z > c.z0 + 0.05 && p.z < c.z1 - 0.05);
const sendHome = () => resetAllProps();

/* 1. what's in the city */
const count = {};
for (const p of PROPS) count[p.kind] = (count[p.kind] || 0) + 1;
console.log("street objects: " + Object.entries(count).map(([k, n]) => `${n} ${k}`).join(", ") + ` (${PROPS.length})`);
for (const k of Object.keys(KINDS)) if (!count[k]) fail(`no ${k} in the city`);
const meshes = new Set(PROPS.map((p) => p.mesh));
if ([...meshes].some((im) => !im || !im.isInstancedMesh)) fail("some street objects have no instanced mesh");
if (meshes.size > 8) fail(`${meshes.size} meshes for street objects (want 8 or fewer draw calls)`);
let drawn = 0; for (const im of meshes) if (im) drawn += im.count;
if (drawn !== PROPS.length) fail(`${drawn} drawn of ${PROPS.length}`);
let off = 0, walled = 0;
for (const p of PROPS) {
  const g = landHeightAt(p.x, p.z, 0.3);
  if (Math.abs(g - p.y) > 0.25) off++;
  if (insideWall(p)) walled++;
}
if (off) fail(`${off} street objects don't stand on the ground at their spot`);
if (walled > PROPS.length * 0.02) fail(`${walled} street objects stand inside a wall`);

/* 2. hit by your car */
const car = V.ownCar;
V.set_car(car);
P.session.mode = "car";
// a straight stretch of road between two crossings, in a lane: the test object is set there, so only it is in the
// car's way
const L = m["01"];
let lane = { x: (L.roadPos[6] + L.roadPos[7]) / 2, z: L.roadPos[7] + 2.5 };
const { NEWMAP } = await import("../src/game/map-mode.js");
if (NEWMAP) {   // stage 27 new map: an east-west street lane, flat and clear for 50 m
  const R = await import("../src/game/road-net.js"), o = { x: 0, z: 0, h: 0 };
  const clear = (x, z) => landHeightAt(x, z, 0.3) === 0 && !nearColliders(x, z, 3).some((c) => Math.hypot(Math.max(c.x0 - x, 0, x - c.x1), Math.max(c.z0 - z, 0, z - c.z1)) < 1.6);
  lane = null;
  for (const e of R.NET.edges) {
    if (e.cls !== "st" || e.tunnel || e.len < 44) continue;
    for (const dir of [1, -1]) {
      R.lanePoint(e, dir, e.len / 2, 2.6, o);
      if (Math.abs(Math.sin(o.h)) < 0.9995) continue;
      let ok = true;
      for (let d = -16; d <= 20 && ok; d += 2) ok = clear(o.x + d, o.z);
      if (ok) { lane = { x: o.x, z: o.z }; break; }
    }
    if (lane) break;
  }
  if (!lane) { fail("no clear east-west street lane on the new map"); lane = { x: 0, z: 0 }; }
  else console.log(`  test lane: ${lane.x.toFixed(0)}, ${lane.z.toFixed(0)}`);
}
if (nearColliders(lane.x, lane.z, 3).some((c) => Math.hypot(Math.max(c.x0 - lane.x, 0, lane.x - c.x1), Math.max(c.z0 - lane.z, 0, lane.z - c.z1)) < 3) || landHeightAt(lane.x, lane.z, 0.3) !== 0) fail("the test lane isn't clear road");
function ram(p, speed = 15) {
  const keep = { x: p.bx, z: p.bz };
  moveProp(p, lane.x, lane.z);
  for (const q of traffic) if (Math.hypot(q.pos.x - lane.x, q.pos.z - lane.z) < 40) q.pos.x += 3000;   // the lane to itself: no traffic car in the way
  car.pos.set(lane.x - 12, 0, lane.z); car.heading = Math.PI / 2; car.vel.set(speed, 0, 0); car.vy = 0;
  let hitAt = -1, vBefore = speed, vAfter = speed;
  const h0 = propStats.hits;   // the hit is this object's own (a passing traffic car can knock another one)
  for (let k = 0; k < 60; k++) {
    const sp = Math.hypot(car.vel.x, car.vel.z);
    if (hitAt < 0) { car.vel.set(speed, 0, 0); car.heading = Math.PI / 2; car.pos.z = lane.z; }   // hold the line and speed till the hit
    step();
    if (hitAt < 0 && propStats.hits > h0 && p.state !== 0) { hitAt = k; vBefore = sp; vAfter = Math.hypot(car.vel.x, car.vel.z); }
  }
  // it may be knocked again later by traffic passing on that road, so look for the first time it came to rest
  let rest = null;
  for (let k = 0; k < 600; k++) { car.vel.set(0, 0, 0); step(); if (!rest && p.state === 2) rest = { y: p.y, g: landHeightAt(p.x, p.z, p.y + 0.3) }; }
  const r = { hit: hitAt >= 0, drop: vBefore > 0 ? 1 - vAfter / vBefore : 0, d: Math.hypot(p.x - lane.x, p.z - lane.z), tilt: p.tilt, rested: !!rest, y: rest ? rest.y : p.y, g: rest ? rest.g : 0 };
  resetAllProps(); moveProp(p, keep.x, keep.z);
  return r;
}
const pickOne = (kind, n = 0) => PROPS.filter((p) => p.kind === kind && p.state === 0)[n];
for (const kind of ["cone", "sign", "bin", "news", "barrier"]) {
  if (!lane) break;
  sendHome();
  const p = pickOne(kind, 0), r = ram(p);
  if (!r.hit) { fail(`${kind}: driving through it at 15 m/s never hit it`); continue; }
  console.log(`  ${kind}: thrown ${f2(r.d)} m, ${r.tilt > 1 ? "tipped over" : "upright"}, car slowed ${(r.drop * 100).toFixed(1)}% on the hit`);
  if (r.d < (kind === "barrier" ? 1 : 3)) fail(`${kind}: hit at 15 m/s it only moved ${f2(r.d)} m`);
  if (kind !== "barrier" && r.tilt < 1) fail(`${kind}: hit at 15 m/s it stayed upright`);
  if (r.drop > (kind === "barrier" ? 0.1 : 0.03)) fail(`${kind}: the car lost ${(r.drop * 100).toFixed(1)}% of its speed on it`);
  if (!r.rested) fail(`${kind}: never came to rest in 10 s after the hit`);
  if (Math.abs(r.y - r.g) > 0.05) fail(`${kind}: came to rest at y ${f2(r.y)}, off the ground (${f2(r.g)})`);
}

/* 3. traffic and on foot */
sendHome();
{
  // (new map: a cone standing alone, so the first one the car hits is this one and not a neighbour in a row of cones)
  const p = (NEWMAP && PROPS.find((q) => q.kind === "cone" && q.state === 0 && !PROPS.some((o) => o !== q && Math.hypot(o.x - q.x, o.z - q.z) < 4))) || pickOne("cone", 5), tc = traffic.find((x) => x.mode !== "off") || traffic[0];
  const save = { mode: tc.mode, x: tc.pos.x, y: tc.pos.y, z: tc.pos.z, h: tc.heading, vx: tc.vel.x, vz: tc.vel.z };
  const h = p.byaw + Math.PI / 2;
  tc.mode = "free"; tc.pos.set(p.x - Math.sin(h) * 1.5, p.y, p.z - Math.cos(h) * 1.5); tc.heading = h; tc.vel.set(Math.sin(h) * 12, 0, Math.cos(h) * 12);
  updateProps(1 / 60);
  Object.assign(tc, { mode: save.mode, heading: save.h }); tc.pos.set(save.x, save.y, save.z); tc.vel.set(save.vx, 0, save.vz);
  for (let k = 0; k < 240; k++) updateProps(1 / 60);
  if (moved(p) < 2) fail(`a traffic car at 12 m/s moved a cone only ${f2(moved(p))} m`);
  else console.log(`  traffic car: cone thrown ${f2(moved(p))} m`);
}
sendHome();
{
  P.session.mode = "foot";
  const pl = P.player, p = pickOne("bin", 4), h = p.byaw + Math.PI / 2;
  pl.pos.set(p.x - Math.sin(h) * 0.6, p.y, p.z - Math.cos(h) * 0.6); pl.vel.set(Math.sin(h) * 3, 0, Math.cos(h) * 3); pl.air = null;
  updateProps(1 / 60);
  for (let k = 0; k < 240; k++) updateProps(1 / 60);
  if (moved(p) < 0.2) fail(`walking into a bin didn't move it (${f2(moved(p))} m)`);
  else console.log(`  on foot: bin nudged ${f2(moved(p))} m, ${p.tilt > 1 ? "tipped" : "upright"}`);
  if (p.tilt > 1) fail("walking into a bin tipped it over");
  P.session.mode = "car";
}

/* 4. the cap */
sendHome();
{
  let most = 0;
  const some = PROPS.filter((p, i) => i % 7 === 0).slice(0, 40);
  for (const p of some) { knockProp(p, 14, 3, p.x - 2, p.z, false); most = Math.max(most, movingProps()); }
  for (let k = 0; k < 120; k++) { updateProps(1 / 60); most = Math.max(most, movingProps()); }
  console.log(`  cap: ${some.length} hit at once, at most ${most} moving, ${propStats.frozen} stopped early`);
  if (most > MAX_MOVING) fail(`${most} street objects moving at once (cap ${MAX_MOVING})`);
  if (!propStats.frozen) fail("hitting 40 at once never stopped an older one early");
}

/* 5. walls */
sendHome();
{
  let tried = 0, inside = 0;
  for (const p of PROPS.filter((q, i) => i % 5 === 0).slice(0, 60)) {
    // throw it away from the street, towards the lot (local +z), hard
    const vx = Math.sin(p.byaw) * 18, vz = Math.cos(p.byaw) * 18;
    p.cool = 0; knockProp(p, vx, vz, p.x - vx * 0.1, p.z - vz * 0.1, false);
    tried++;
  }
  for (let k = 0; k < 360; k++) updateProps(1 / 60);
  for (const p of PROPS) if (p.state && insideWall(p)) inside++;
  console.log(`  walls: ${tried} thrown at the buildings, ${inside} ended inside one`);
  if (inside) fail(`${inside} of ${tried} street objects thrown at buildings ended up inside a wall`);
}

/* 6. reset */
sendHome();
{
  const p = pickOne("cone", 9);
  knockProp(p, 10, 0, p.x - 1, p.z, false);
  for (let k = 0; k < 300; k++) updateProps(1 / 60);
  const cam = I.camState.pos, keep = cam.clone();
  cam.set(p.x + 5, cam.y, p.z);
  for (let k = 0; k < 30 * 60; k++) updateProps(1 / 60);
  if (p.state === 0) fail("a knocked cone went home with you standing 5 m from it");
  cam.set(p.x + 200, cam.y, p.z + 200);
  for (let k = 0; k < 30 * 60; k++) updateProps(1 / 60);
  if (p.state !== 0 || moved(p) > 0.01 || p.tilt) fail(`a knocked cone didn't go home with you 200 m away (state ${p.state}, ${f2(moved(p))} m from home)`);
  else console.log("  reset: home after lying still with you away, not while you're near");
  cam.copy(keep);
}

/* 7. cost */
sendHome();
{
  const time = (n) => { const a = performance.now(); for (let k = 0; k < n; k++) updateProps(1 / 60); return (performance.now() - a) / n; };
  time(60);
  const idle = time(600);
  for (const p of PROPS.slice(0, 40)) { p.cool = 0; knockProp(p, 6, 0, p.x - 1, p.z, false); }
  const busy = time(30);
  console.log(`  cost per frame: ${idle.toFixed(3)} ms with none moving, ${busy.toFixed(3)} ms with ${movingProps()} moving`);
  if (idle > 0.5) fail(`street objects cost ${idle.toFixed(3)} ms a frame with none moving`);
  if (busy > 1.5) fail(`street objects cost ${busy.toFixed(3)} ms a frame with the most moving`);
}

console.log(bad ? `\n${bad} problem(s)` : "\nstreet objects: all good");
process.exit(bad ? 1 : 0);
