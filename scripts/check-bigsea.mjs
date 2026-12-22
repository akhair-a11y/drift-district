// The bigger sea (online plan 41.1, sea-far.js), in the real game code:
//  1. the play area grew on the south and east only: PLAY reaches SEA_FAR past BOUNDS there, the west and north edges
//     are exactly where they were (BOUNDS - SEA_MARGIN);
//  2. a boat driven out (the real game step, you at the wheel) reaches ~650 m out south and ~650 m out east on the
//     water, afloat all the way, and only the new edge stops it; driven west and north it still stops at the old edge;
//  3. the sea floor is deeper far out (about 7.5 m near the city, 25 m+ from ~400 m out), and unchanged west and north;
//  4. swimming far out: you swim, dive (oxygen runs down as usual), come back up (it fills again), not stuck;
//  5. the Coast Guard (28.4) launches and chases a wanted boat far out, its launches staying on the open sea;
//  6. nothing new at sea: no traffic, people or parked cars out past the old margin; the far sea floor is drawn only
//     under water (no draw call on the mainland), the water grid near the city is the size it was;
//  7. the full map and the minimap draw the sea out to the new edge.
// The islands (41.2-41.5, isles/isle-world.js) raise the bed under them: the routes, depths and "the far sea is wet"
// samples here keep clear of their reach (ISLE_REACH); the islands are checked to be the only dry land out at sea
// (and, in full, by check:isleworld).
// Exit code 1 on any failure.   npm run check:bigsea
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const { NEWMAP } = await import("../src/game/map-mode.js");
if (!NEWMAP) { console.log("old map: no sea"); process.exit(0); }
const V = m["04"], P = m["05"], S = m["35"], K = m["06"].keys, LAW = m["11"].law;
const WPL = await import("../src/game/world-plan.js");
const { PLAY } = await import("../src/game/01-city-layout.js");
const W = await import("../src/game/water.js");
const B = await import("../src/game/boat.js");
const SW = await import("../src/game/swim.js");
const G = await import("../src/game/coast-guard.js");
const SF = await import("../src/game/sea-far.js");
const { terrainAt } = await import("../src/game/terrain.js");
const MAPS = await import("../src/game/32-maps.js");
const IW = await import("../src/game/isles/isle-world.js");
const { BOUNDS, SEA_MARGIN, SEA_FAR, SEA_Y } = WPL;
let bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
let t = 0;
const calm = () => { LAW.stars = 0; LAW.heat = 0; if (LAW.reports) LAW.reports.length = 0; m["18"].pl.hp = 100; };
const step = (n = 1, keepLaw = false) => { for (let i = 0; i < n; i++) { t += 1 / 60; S.step(1 / 60, t); if (!keepLaw) calm(); else m["18"].pl.hp = 100; } };
const keysOff = () => { for (const k in K) if (typeof K[k] === "boolean") K[k] = false; };
step(30);
m["07"].traffic.length = 0;

// 1. the play area
{
  const want = { x0: BOUNDS.x0 - SEA_MARGIN, z0: BOUNDS.z0 - SEA_MARGIN, x1: BOUNDS.x1 + SEA_FAR.e, z1: BOUNDS.z1 + SEA_FAR.s };
  const off = Object.keys(want).filter((k) => Math.abs(PLAY[k] - want[k]) > 1e-6);
  if (off.length) fail(`PLAY ${JSON.stringify(PLAY)}, want ${JSON.stringify(want)}`);
  else if (SEA_FAR.e < 650 || SEA_FAR.s < 650) fail(`the sea only reaches ${SEA_FAR.e} m east and ${SEA_FAR.s} m south`);
  else ok(`play area: west ${PLAY.x0}, north ${PLAY.z0} (old edge, ${SEA_MARGIN} m out), east ${PLAY.x1}, south ${PLAY.z1} (${SEA_FAR.e} / ${SEA_FAR.s} m out)`);
}

// 2. boats out to sea
const boat = B.BOATS.find((b) => b.boatKind === "speed") || B.BOATS[0];
if (!boat) { fail("no boat in the game"); process.exit(1); }
function sail(name, x, z, h, sec, until) {
  keysOff();
  V.set_car(boat); P.session.mode = "drive";
  boat.wreck = false; boat.health = 100; boat.burnT = 0;
  boat.pos.set(x, W.WATER_Y, z); boat.vel.set(0, 0, 0); boat.heading = h; boat.yawV = 0; boat.spool = 1;
  boat.group.position.copy(boat.pos); boat.group.rotation.y = h;
  let dry = 0, sunk = 0, far = 0, stall = 0, lastD = 0, maxSp = 0;
  const dx = Math.sin(h), dz = Math.cos(h);
  for (let i = 0; i < sec * 60; i++) {
    K.f = true;
    boat.heading = h;   // hold the course (the test is the edge, not the steering)
    step();
    const w = W.waterAt(boat.pos.x, boat.pos.z);
    if (!w || w.kind !== "sea") dry++;
    if (Math.abs(boat.pos.y - W.WATER_Y) > 1.6) sunk++;
    const d = (boat.pos.x - x) * dx + (boat.pos.z - z) * dz;
    far = Math.max(far, d);
    const sp = Math.hypot(boat.vel.x, boat.vel.z); maxSp = Math.max(maxSp, sp);
    if (i % 60 === 59) { if (d - lastD < 1 && !until(boat)) stall++; lastD = d; }
    if (until(boat) && i > 60 && sp < 1) break;
  }
  keysOff();
  return { dry, sunk, stall, far, maxSp, x: boat.pos.x, z: boat.pos.z };
}
for (const [side, x, z, h, reach] of [
  ["south", 220, BOUNDS.z1 + 170, 0, (b) => b.pos.z >= PLAY.z1 - 4.5],   // (x 220: between Coral Key and Kingfisher Island)
  ["east", BOUNDS.x1 + 170, -40, Math.PI / 2, (b) => b.pos.x >= PLAY.x1 - 4.5],
  // (to the far south-east corner, south of Kingfisher Island: the plain diagonal crosses the island)
  ["south-east", BOUNDS.x1 + 140, BOUNDS.z1 + 580, Math.atan2(PLAY.x1 - BOUNDS.x1 - 140, PLAY.z1 - BOUNDS.z1 - 580), (b) => b.pos.x >= PLAY.x1 - 4.5 || b.pos.z >= PLAY.z1 - 4.5],
]) {
  const r = sail(side, x, z, h, 70, reach);
  const out = side === "south" ? r.z - BOUNDS.z1 : side === "east" ? r.x - BOUNDS.x1 : Math.min(r.x - BOUNDS.x1, r.z - BOUNDS.z1);
  if (r.dry) fail(`${side}: the boat was off the water for ${r.dry} frames on the way out`);
  if (r.sunk) fail(`${side}: the boat left the surface for ${r.sunk} frames (sank or flew)`);
  if (r.stall) fail(`${side}: the boat stalled ${r.stall} times before the edge (at ${r.x.toFixed(0)}, ${r.z.toFixed(0)})`);
  if (out < 650) fail(`${side}: the boat only got ${out.toFixed(0)} m out (want 650+) at ${r.x.toFixed(0)}, ${r.z.toFixed(0)}`);
  else if (!reach(boat)) fail(`${side}: ${out.toFixed(0)} m out but not at the edge`);
  else if (boat.pos.x > PLAY.x1 || boat.pos.z > PLAY.z1) fail(`${side}: the boat got past the edge (${boat.pos.x.toFixed(0)}, ${boat.pos.z.toFixed(0)})`);
  else ok(`${side}: the boat sailed ${r.far.toFixed(0)} m to ${out.toFixed(0)} m out (top speed ${r.maxSp.toFixed(0)} m/s), afloat all the way, stopped only by the new edge`);
}
for (const [side, x, z, h, edge] of [
  ["west", BOUNDS.x0 - 60, 0, -Math.PI / 2, () => boat.pos.x - PLAY.x0],
  ["north", 0, BOUNDS.z0 - 60, Math.PI, () => boat.pos.z - PLAY.z0],
]) {
  if (!W.waterAt(x, z)) { fail(`${side}: no water at the start spot ${x}, ${z}`); continue; }
  sail(side, x, z, h, 25, () => edge() < 4.5);
  const e = edge();
  if (e < 3.9) fail(`${side}: the boat got past the old edge (${e.toFixed(1)} m from it)`);
  else if (e > 6) fail(`${side}: the boat stopped ${e.toFixed(1)} m short of the old edge`);
  else ok(`${side}: the edge still stops the boat at the old distance (${SEA_MARGIN} m past the land's box, ${e.toFixed(1)} m in)`);
}

// 3. the sea floor
{
  const depth = (x, z) => SEA_Y - terrainAt(x, z);
  const near = [[0, BOUNDS.z1 + 100], [BOUNDS.x1 + 100, -100], [-560, 0], [0, -560], [-560, 300]].map(([x, z]) => depth(x, z));
  // (450 m out, clear of the islands' reach: Coral Key sits at x 40, Kingfisher Island at x 780)
  const sx = [-300, -100, 200, 400].filter((x) => !IW.isleReachAt(x, BOUNDS.z1 + 450)), ez = [-300, 0, 300].filter((z) => !IW.isleReachAt(BOUNDS.x1 + 450, z));
  if (sx.length < 3 || ez.length < 3) fail(`the depth samples ran into the islands (${sx.length} south, ${ez.length} east left)`);
  const farS = sx.map((x) => depth(x, BOUNDS.z1 + 450)), farE = ez.map((z) => depth(BOUNDS.x1 + 450, z));
  const ramp = [160, 250, 350, 450, 650].map((o) => depth(220, BOUNDS.z1 + o));
  if (near.some((d) => Math.abs(d - 7.5) > 0.05)) fail(`near the city (and west / north) the open sea's bed moved: depths ${near.map((d) => d.toFixed(1)).join(", ")} (want 7.5)`);
  else ok(`the bed near the city and on the west and north is as it was (7.5 m)`);
  if ([...farS, ...farE].some((d) => d < 25 || d > 45)) fail(`far out the sea is ${[...farS, ...farE].map((d) => d.toFixed(1)).join(", ")} m deep (want 25-45)`);
  else ok(`450 m out south and east the sea is ${Math.min(...farS, ...farE).toFixed(0)}-${Math.max(...farS, ...farE).toFixed(0)} m deep`);
  // (the far bed rolls a little)
  if (ramp.some((d, i) => i && d < ramp[i - 1] - 2 * SF.FAR.roll - 0.1)) fail(`the bed doesn't deepen going out: ${ramp.map((d) => d.toFixed(1)).join(", ")}`);
  else ok(`going out south it deepens: ${ramp.map((d) => d.toFixed(1)).join(" > ")} m at 160 / 250 / 350 / 450 / 650 m`);
  let dry = 0, isle = 0, isleDry = 0;
  for (let x = PLAY.x0 + 5; x < PLAY.x1; x += 37) for (let z = PLAY.z0 + 5; z < PLAY.z1; z += 37) {
    if (SF.farOut(x, z) <= 60) continue;
    const q = IW.isleReachAt(x, z), wet = !!W.waterAt(x, z);
    if (q) { isle++; if (!wet) isleDry++; } else if (!wet) dry++;
  }
  if (dry) fail(`${dry} points of the far sea (off the islands) are dry`);
  else if (!isleDry) fail("no island stands out of the far sea");
  else ok(`the whole far sea is water but the islands (${isleDry} of the ${isle} samples in their reach are dry land)`);
}

// 4. swimming far out
{
  V.set_car(V.ownCar); P.session.mode = "foot"; keysOff();
  const pl = P.player, x = 200, z = BOUNDS.z1 + 600;
  SW.stopSwim(); pl.air = null; pl.climb = null; pl.down = 0; pl.vel.set(0, 0, 0);
  pl.pos.set(x, SEA_Y - 1.6, z); pl.heading = Math.PI / 2;
  const cam = () => m["06"].camState.pos.set(pl.pos.x - 6, pl.pos.y + 3, pl.pos.z);
  for (let i = 0; i < 60; i++) { cam(); step(); }
  K.f = true;
  for (let i = 0; i < 60 * 8; i++) { cam(); step(); }
  K.f = false;
  const moved = Math.hypot(pl.pos.x - x, pl.pos.z - z);
  if (!pl.swim) fail(`650 m out you aren't swimming (y ${pl.pos.y.toFixed(1)}, mode ${P.session.mode})`);
  else if (moved < 15) fail(`650 m out you swam only ${moved.toFixed(1)} m in 8 s`);
  else ok(`650 m out you swim (${moved.toFixed(0)} m in 8 s)`);
  K.dive = true;
  let low = pl.pos.y;
  for (let i = 0; i < 60 * 6; i++) { cam(); step(); low = Math.min(low, pl.pos.y); }
  K.dive = false;
  const o2 = SW.SWIM.o2, bed = terrainAt(pl.pos.x, pl.pos.z);
  if (SEA_Y - low < 8) fail(`diving 6 s far out only got ${(SEA_Y - low).toFixed(1)} m down`);
  else if (o2 > 0.9) fail(`under water the oxygen didn't run down (${o2.toFixed(2)})`);
  else ok(`diving far out: ${(SEA_Y - low).toFixed(0)} m down over a ${(SEA_Y - bed).toFixed(0)} m deep bed, oxygen ${Math.round(o2 * 100)}%`);
  K.hb = true;   // SPACE swims up
  for (let i = 0; i < 60 * 12 && pl.pos.y < SEA_Y - 1.2; i++) { cam(); step(); }
  K.hb = false;
  for (let i = 0; i < 60 * 5; i++) { cam(); step(); }
  if (!pl.swim || pl.pos.y < SEA_Y - 2) fail(`after diving you didn't come back up (y ${pl.pos.y.toFixed(1)})`);
  else if (SW.SWIM.o2 < 0.99) fail(`back at the surface the oxygen didn't fill (${SW.SWIM.o2.toFixed(2)})`);
  else ok("you come back up and breathe again");
  SW.stopSwim(); pl.pos.set(0, 1, 0);
}

// 5. the Coast Guard far out
{
  const patrol = () => V.vehicles.filter((v) => v.guard);
  G.clearGuard();
  P.session.mode = "drive"; V.set_car(boat);
  // (560 m out east: well clear of Kingfisher Island, which stands where this used to be)
  boat.wreck = false; boat.health = 100; boat.pos.set(BOUNDS.x1 + 560, W.WATER_Y, BOUNDS.z1 + 20); boat.vel.set(0, 0, 0);
  LAW.stars = 4;
  let closest = 1e9, offSea = 0, launched = 0;
  const dt = 1 / 30;
  for (let i = 0; i < 600; i++) {
    LAW.stars = 4;
    G.updateGuard(dt);
    for (const v of patrol()) {
      B.simBoat(v, dt, v.guard.input);
      if (W.waterAt(v.pos.x, v.pos.z)?.kind !== "sea") offSea++;
      closest = Math.min(closest, v.pos.distanceTo(boat.pos));
    }
    launched = Math.max(launched, patrol().length);
  }
  if (!launched) fail("far out a wanted boat gets no Coast Guard");
  else if (offSea) fail(`the Coast Guard left the open sea ${offSea} times`);
  else if (closest > 40) fail(`the Coast Guard never got within 40 m (closest ${closest.toFixed(0)} m)`);
  else ok(`far out the Coast Guard launches ${launched} boat(s) and closes to ${closest.toFixed(0)} m, staying on the sea`);
  m["14"].clearPolice(); G.clearGuard(); calm();
  if (boat.wreck || boat.health < 100) B.boatHome(boat);
  V.set_car(V.ownCar); P.session.mode = "foot";
}

// 6. nothing new at sea, and the cost
{
  const far = (o) => o && o.pos && SF.farOut(o.pos.x, o.pos.z) > SEA_MARGIN + 5;
  step(60 * 5);
  const traffic = m["07"].traffic.filter(far).length, peds = m["08"].peds.filter(far).length;
  const cars = V.vehicles.filter((v) => far(v) && !v.isBoat).length, boats = V.vehicles.filter((v) => far(v) && v.isBoat && v !== boat).length;
  if (traffic + peds + cars + boats) fail(`at sea: ${traffic} traffic, ${peds} people, ${cars} cars, ${boats} other boats`);
  else ok("nothing spawned out at sea (no traffic, people, cars or boats)");
  const Wt = SF.SEAFAR.water;
  // (the floor is built the first time the camera goes under: the diving above may have built it already)
  SF.floorFor({ position: { x: 100, y: 30, z: 100 } }); const onLand = !!SF.SEAFAR.floor?.visible;
  SF.floorFor({ position: { x: 100, y: SEA_Y + 2, z: BOUNDS.z1 + 500 } }); const onTop = !!SF.SEAFAR.floor?.visible;
  SF.floorFor({ position: { x: 100, y: SEA_Y - 6, z: BOUNDS.z1 + 500 } }); const under = !!SF.SEAFAR.floor?.visible;
  const F = SF.SEAFAR.floor;
  SF.floorFor({ position: { x: 100, y: 30, z: 100 } });
  if (!F) fail("no far sea floor under the water");
  else {
    const tris = F.geometry.index.count / 3;
    if (onLand || onTop) fail(`the far sea floor is drawn above the water (on land ${onLand}, on the surface ${onTop})`);
    else if (!under) fail("under the far sea the floor isn't drawn");
    else if (tris > 20000) fail(`the far floor is ${tris} triangles (want under 20k)`);
    else ok(`the far floor (${tris} triangles, one mesh) is drawn only under the water`);
  }
  if (Wt) {
    const tris = Wt.near.geometry.index.count / 3, nb = SF.seaNearBox();
    const bb = Wt.near.geometry.boundingBox || (Wt.near.geometry.computeBoundingBox(), Wt.near.geometry.boundingBox);
    if (bb.max.x > nb.x1 + 8 || bb.max.z > nb.z1 + 8) fail(`the water grid grew with the sea (to ${bb.max.x.toFixed(0)}, ${bb.max.z.toFixed(0)})`);
    else ok(`the water grid near the city stays ${tris} triangles (to ${nb.x1}, ${nb.z1}); the deep-sea ring carries the far sea`);
  }
}

// 7. the maps
{
  const rects = [];
  const g = { fillRect: (x, y, w, h) => rects.push([x, y, w, h]), strokeRect() {}, save() {}, restore() {}, setLineDash() {} };
  MAPS.drawSeaBack(g, (x) => 500 - x * 0.2, (z) => 400 - z * 0.2);
  const r = rects[0];
  if (!r || Math.abs(r[2] - (PLAY.x1 - PLAY.x0) * 0.2) > 0.5 || Math.abs(r[3] - (PLAY.z1 - PLAY.z0) * 0.2) > 0.5) fail(`the map's sea box is ${JSON.stringify(r)}`);
  else ok("the full map and the minimap draw the sea out to the new edge");
  const fs = await import("node:fs");
  const hud = fs.readFileSync(new URL("../src/game/35e-step-hud.js", import.meta.url), "utf8"), mp = fs.readFileSync(new URL("../src/game/32-maps.js", import.meta.url), "utf8");
  if (!/drawSeaBack\(g, \(x\) => \(fpos\.x - x\)/.test(hud)) fail("the minimap doesn't draw the far sea");
  if (!/drawSeaBack\(g, X, Y\)/.test(mp)) fail("the full map doesn't draw the far sea");
}

console.log(bad ? `\n${bad} bigger-sea check(s) failed` : "\nthe bigger sea: all good");
process.exit(bad ? 1 : 0);
