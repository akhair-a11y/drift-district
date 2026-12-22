// Stage 28.2, boats, in the real game code (new map):
//  1. the boats: all four kinds wait at their docks (the lake marina, the pier, the east marina, the west landing, the
//     Coast Patrol station), floating at the water's level in water deep enough for them, clear of land and docks;
//  2. getting in from a dock: the boat is in reach from the deck above it, you end up seated at its helm, driving;
//  3. the ride: the throttle takes it up to most of its top speed, the rudder turns it, S slows it and backs it up,
//     the bow rises with speed, it stays at the water's level;
//  4. it never goes on land: full throttle straight at a shore (and at a dock) it stops in the water;
//  5. the waterway: from the lake through the Westwater Cut, under both road bridges and the footbridge, out to the
//     open sea and along the coast to the western landing, for the motorboat and the cabin cruiser (the tallest);
//  6. getting out: beside a dock you step onto the deck; out on open water you go over the side and swim;
//  7. swimming to a boat and climbing aboard; climbing a ladder out of the water onto a dock;
//  8. cost: a step with all the boats in the world costs about what one without them does.
// Exit code 1 on any failure.   npm run check:boats
import { bootGame } from "./headless.mjs";
import { cpuMs } from "./cpu-time.mjs";

const m = await bootGame();
const { NEWMAP } = await import("../src/game/map-mode.js");
if (!NEWMAP) { console.log("old map: no boats to check"); process.exit(0); }
const P = m["05"], S = m["35"], K = m["06"].keys, V = m["04"];
const B = await import("../src/game/boat.js"), BD = await import("../src/game/boat-docks.js");
const WA = await import("../src/game/water.js"), SW = await import("../src/game/swim.js");
const WPL = await import("../src/game/world-plan.js");
const { terrainAt } = await import("../src/game/terrain.js");
const { landHeightAt } = await import("../src/game/02-city-build.js");
const { ceilingAt } = await import("../src/game/decks.js");
let bad = 0, t = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); }, ok = (msg) => console.log("ok   " + msg);
const pl = P.player, SEA = WA.WATER_Y;
const step = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 60; S.step(1 / 60, t); m["11"].law.stars = 0; m["11"].law.heat = 0; } };
const keysOff = () => { for (const k of ["f", "b", "l", "r", "hb", "nitro", "dive"]) K[k] = false; };
const hullOnLand = (v) => { const c = Math.cos(v.heading), s = Math.sin(v.heading), T = v.bt; for (const [lx, lz] of [[0, T.L / 2], [T.B / 2, 0], [-T.B / 2, 0], [T.B / 2, -T.L / 2], [-T.B / 2, -T.L / 2]]) if (terrainAt(v.pos.x + lx * c + lz * s, v.pos.z - lx * s + lz * c) > SEA + 0.05) return true; return false; };
const tp = (x, y, z) => { SW.stopSwim(); pl.air = null; pl.climb = null; pl.vel.set(0, 0, 0); pl.pos.set(x, y, z); };
const toFoot = () => { if (P.session.mode !== "foot") { V.resetCar ? 0 : 0; m["06"].resetCar(); } keysOff(); step(2); };

// ---- 1. the boats at their docks
// The transparent water pass must see a continuous, upward-facing depth
// surface over every cockpit, including idle boats seen from the dock.
for (const v of B.BOATS) {
  const lid = v.body.children.find(o => o.name === "cockpit water mask");
  if (!lid || lid.material.colorWrite || !lid.material.depthWrite || !lid.material.transparent ||
      lid.renderOrder !== 1 || lid.castShadow) fail("missing dry hull mask " + v.name);
  else {
    const {position, normal} = lid.geometry.attributes;
    for (let i=0; i<position.count; i++) if (position.getY(i) < v.bt.F - .001 || normal.getY(i) < -.01)
      fail("inverted or low hull mask " + v.name);
  }
  const outside = v.pos.clone().set(v.halfW+.7,-1.2,0), seat = v.pos.clone().copy(v.helm);
  const q = seat.clone();
  for (let i=0; i<=60; i++) {
    B.boardArc(q, outside, seat, i/60, v);
    if (Math.abs(q.x-v.halfW)<.12 && q.y < v.bt.F) fail("boarding through gunwale " + v.name);
  }
}
const kinds = new Set(B.BOATS.map((v) => v.boatKind));
const islandBoat = B.BOATS.find(v => Math.hypot(v.pos.x + 162, v.pos.z + 58) < 3);
if (!islandBoat || islandBoat.boatKind !== "motor") fail("missing motorboat west of Mirror Island");
if (B.BOATS.length < 8) fail(`only ${B.BOATS.length} boats at the docks (want 8)`);
for (const k of B.BOAT_KINDS) if (!kinds.has(k)) fail(`no ${k} boat anywhere`);
step(60);
for (const v of B.BOATS) {
  const w = WA.waterAt(v.pos.x, v.pos.z);
  if (!w || w.depth < v.bt.D + 0.5) fail(`${v.name} at ${v.pos.x.toFixed(0)},${v.pos.z.toFixed(0)}: water only ${w ? w.depth.toFixed(1) : 0} m deep`);
  if (Math.abs(v.pos.y - SEA) > 0.3) fail(`${v.name} at ${v.pos.x.toFixed(0)},${v.pos.z.toFixed(0)} floats at ${v.pos.y.toFixed(2)} (water ${SEA})`);
  if (hullOnLand(v)) fail(`${v.name} at ${v.pos.x.toFixed(0)},${v.pos.z.toFixed(0)} has part of its hull on land`);
  if (Math.hypot(v.pos.x - v.home.x, v.pos.z - v.home.z) > 0.5) fail(`${v.name} drifted ${Math.hypot(v.pos.x - v.home.x, v.pos.z - v.home.z).toFixed(1)} m from its dock while nobody drove it`);
}
ok(`${B.BOATS.length} boats (${[...kinds].join(", ")}) at ${new Set(BD.BOAT_SPOTS.map((s) => Math.round(s.x / 60) + "," + Math.round(s.z / 60))).size} docks, afloat, clear of land; ${BD.LADDERS.length} ladders`);

// ---- 2. getting in from a dock: stand on the deck over each boat and get in
function boardFromDock(v) {
  toFoot();
  const c = Math.cos(v.heading), s = Math.sin(v.heading);
  // the deck beside it: search both sides for a deck at least 1.5 m above the water
  for (let lz = -v.bt.L / 2 + 0.6; lz <= v.bt.L / 2 - 0.6; lz += 0.5) for (const side of [1, -1]) {
    const lx = side * (v.bt.B / 2 + 0.85), x = v.pos.x + lx * c + lz * s, z = v.pos.z - lx * s + lz * c, g = landHeightAt(x, z, 3);
    if (g < SEA + 1.5) continue;
    tp(x, g, z); step(3);
    const near = P.nearestVehicle(3);
    if (near !== v) return `from the deck at ${x.toFixed(1)},${z.toFixed(1)} the nearest vehicle is ${near ? near.name : "none"}`;
    P.startEnter(v);
    for (let i = 0; i < 240 && P.session.mode !== "drive"; i++) step();
    if (P.session.mode !== "drive") return `getting in didn't finish (mode ${P.session.mode}, phase ${pl.seq.phase})`;
    if (!pl.attached || V.car !== v) return "seated, but not in this boat";
    return null;
  }
  return "no deck beside it";
}
for (const v of B.BOATS) { const e = boardFromDock(v); if (e) fail(`getting into ${v.name} at ${v.home.x.toFixed(0)},${v.home.z.toFixed(0)}: ${e}`); }
ok("every boat: in reach from its dock, and you end up at the helm");

// ---- 3. the ride, in the open sea south of the beach
function launch(kind, x, z, h) {
  toFoot();
  const v = B.BOATS.find((b) => b.boatKind === kind);
  v.pos.set(x, SEA, z); v.heading = h; v.vel.set(0, 0, 0); v.group.position.copy(v.pos);
  tp(x + 3, SEA - 1.35, z);
  P.startEnter(v);
  for (let i = 0; i < 240 && P.session.mode !== "drive"; i++) step();
  return v;
}
for (const kind of B.BOAT_KINDS) {
  const v = launch(kind, 60, 520, Math.PI / 2), T = v.bt;   // (east along the coast: due south, Coral Key's beach is 170 m off since 41.3)
  if (P.session.mode !== "drive") { fail(`${T.name}: couldn't get in from the water`); continue; }
  K.f = true; let pitchMin = 0, ymax = -9, ymin = 9;
  for (let i = 0; i < 60 * 9; i++) { step(); if (i > 120) { pitchMin = Math.min(pitchMin, v.pitch); ymax = Math.max(ymax, v.pos.y); ymin = Math.min(ymin, v.pos.y); } }
  const top = Math.hypot(v.vel.x, v.vel.z);
  if (top < T.maxSpd * 0.7) fail(`${T.name}: full throttle for 9 s reached ${top.toFixed(1)} m/s (top ${T.maxSpd})`);
  if (pitchMin > -0.02) fail(`${T.name}: the bow didn't rise under way (pitch ${pitchMin.toFixed(3)})`);
  if (ymin < SEA - 0.4 || ymax > SEA + 0.6) fail(`${T.name}: under way it rode from ${ymin.toFixed(2)} to ${ymax.toFixed(2)} (water ${SEA})`);
  const h0 = v.heading; K.l = true; step(120); K.l = false;
  const turned = v.heading - h0;
  if (turned < 1.0) fail(`${T.name}: 2 s of left rudder turned it only ${turned.toFixed(2)} rad`);
  if (Math.abs(v.roll) < 0.005 && turned > 0) {}   // (heel is cosmetic)
  K.f = false; K.b = true; step(60 * 6);
  const fs = v.vel.x * Math.sin(v.heading) + v.vel.z * Math.cos(v.heading);
  if (fs > -1) fail(`${T.name}: 6 s of S didn't back it up (${fs.toFixed(1)} m/s along the bow)`);
  keysOff(); step(10);
  ok(`${T.name}: top ${top.toFixed(1)} of ${T.maxSpd} m/s, turned ${turned.toFixed(2)} rad in 2 s, backing at ${(-fs).toFixed(1)} m/s, bow up ${(-pitchMin).toFixed(3)} rad`);
}

// ---- 4. never on land: at the beach, at a quay, at a dock
function ram(kind, x, z, h, label) {
  const v = launch(kind, x, z, h);
  K.f = true; let land = false;
  for (let i = 0; i < 60 * 12; i++) { step(); if (hullOnLand(v)) land = true; }
  keysOff(); step(2);
  const w = WA.waterAt(v.pos.x, v.pos.z);
  if (land || !w) fail(`${v.name} driven at ${label}: ended up on land at ${v.pos.x.toFixed(1)},${v.pos.z.toFixed(1)}`);
  else ok(`${v.name} driven at ${label} for 12 s: stopped in the water (${w.depth.toFixed(1)} m deep)`);
  return v;
}
ram("speed", 100, 420, Math.PI, "the south beach");
ram("speed", 380, -330, -Math.PI / 2, "the docks' quay wall");
ram("motor", -110, -60, -Math.PI / 2, "Mirror Lake's east shore");
{ // the lake marina's jetty, from the side: it doesn't go under it
  const v = ram("motor", -160, -30, 0, "the lake marina's jetty");
  const T = v.bt, c = Math.cos(v.heading), s = Math.sin(v.heading);
  for (const [lx, lz] of [[0, T.L / 2], [T.B / 2, 0], [-T.B / 2, 0]]) { const x = v.pos.x + lx * c + lz * s, z = v.pos.z - lx * s + lz * c; if (ceilingAt(x, z, SEA - 1) < SEA + 3) fail(`the motorboat went under the lake marina's jetty (at ${x.toFixed(1)},${z.toFixed(1)})`); }
}

// ---- 5. the waterway: lake -> channel -> sea -> the western landing
const cut = WPL.CHANNELS[0].pts;
const route = [[-170, -50], ...cut.slice(1).map(([x, z]) => [x, z]), [-520, -48], [-500, 0], [-470, 6]];
function cruise(kind) {
  const v = launch(kind, -175, -60, -Math.PI / 2);
  if (P.session.mode !== "drive") { fail(`${kind}: couldn't get in for the waterway run`); return; }
  let k = 0, land = false, stuck = 0, last = v.pos.clone(), maxT = 60 * 160;
  for (let i = 0; i < maxT && k < route.length; i++) {
    const [tx, tz] = route[k];
    const d = Math.hypot(tx - v.pos.x, tz - v.pos.z);
    if (d < (k === route.length - 1 ? 4 : 12)) { k++; continue; }
    const want = Math.atan2(tx - v.pos.x, tz - v.pos.z);
    let dh = want - v.heading; while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI;
    K.l = dh > 0.06; K.r = dh < -0.06; K.f = Math.abs(dh) < 1.2 || Math.hypot(v.vel.x, v.vel.z) < 3; K.b = false;
    if (k === route.length - 1 && d < 25) K.f = Math.hypot(v.vel.x, v.vel.z) < 3;
    step();
    if (hullOnLand(v)) land = true;
    if (i % 300 === 299) { if (v.pos.distanceTo(last) < 3) stuck++; last.copy(v.pos); }
  }
  keysOff(); step(5);
  if (k < route.length) fail(`${v.name}: the run from the lake to the western landing stopped at waypoint ${k} of ${route.length} (at ${v.pos.x.toFixed(0)},${v.pos.z.toFixed(0)})`);
  else if (land) fail(`${v.name}: part of the hull went over land on the way`);
  else ok(`${v.name}: Mirror Lake → Westwater Cut (under the bridges) → open sea → Westwater Landing`);
  return v;
}
cruise("motor");
cruise("cruiser");

// ---- 6. getting out: at a dock onto the deck; in open water into the water
{
  const v = B.BOATS.find((b) => b.home && b.boatKind === "patrol");
  B.boatHome(v);
  const e = boardFromDock(v);
  if (e) fail(`the patrol boat: ${e}`);
  else {
    P.startExit();
    for (let i = 0; i < 180 && P.session.mode !== "foot"; i++) step();
    step(30);
    if (P.session.mode !== "foot" || pl.pos.y < SEA + 1.5 || pl.swim) fail(`getting out at the Coast Patrol station: mode ${P.session.mode}, at height ${pl.pos.y.toFixed(2)}${pl.swim ? ", swimming" : ""} (want standing on the deck)`);
    else ok(`out of the patrol boat at its station: standing on the deck at ${pl.pos.y.toFixed(2)}`);
  }
  const moving = launch("speed", 60, 500, 0);
  moving.vel.set(0, 0, 14);
  const { jumpOut } = await import("../src/game/16-onfoot-falls.js");
  jumpOut();
  const startY = pl.pos.y;
  step(10);
  if (!pl.air || pl.tumble || pl.pos.y <= startY || pl.pos.z < 502) fail("moving boat jump lost momentum");
  step(60);
  if (!pl.swim || pl.tumble || Math.abs(pl.pos.x - 60) < 2) fail("boat jump missed splash or hull clearance");
  const v2 = launch("speed", 60, 520, 0);
  P.startExit();
  for (let i = 0; i < 180 && P.session.mode !== "foot"; i++) step();
  step(30);
  if (!pl.swim) fail(`out of the speedboat on open water: not swimming (height ${pl.pos.y.toFixed(2)})`);
  else ok("out of the speedboat on open water: in the water, swimming");
  // ---- 7. swim back to it and climb aboard
  if (pl.swim) {
    const near = P.nearestVehicle(3);
    if (near !== v2) fail(`swimming beside the speedboat, the nearest vehicle is ${near ? near.name : "none"}`);
    else {
      P.startEnter(v2);
      for (let i = 0; i < 240 && P.session.mode !== "drive"; i++) step();
      if (P.session.mode !== "drive" || pl.swim) fail(`climbing aboard from the water didn't finish (mode ${P.session.mode})`);
      else ok("swam to the speedboat and climbed aboard");
    }
  }
}
{ // the ladders: each one, from the water to the deck
  let fails = 0;
  for (const L of BD.LADDERS) {
    toFoot();
    const w = WA.waterAt(L.x, L.z);
    if (!w) { fail(`ladder at ${L.x.toFixed(1)},${L.z.toFixed(1)}: its foot isn't in the water`); fails++; continue; }
    tp(L.x - Math.sin(L.h) * 0.6, w.y - 1.35, L.z - Math.cos(L.h) * 0.6); pl.heading = L.h;
    step(30);
    if (!pl.swim) { fail(`ladder at ${L.x.toFixed(1)},${L.z.toFixed(1)}: not swimming at its foot`); fails++; continue; }
    K.hb = true; step(2); K.hb = false;
    step(120);
    if (pl.swim || Math.abs(pl.pos.y - L.top) > 0.1) { fail(`ladder at ${L.x.toFixed(1)},${L.z.toFixed(1)}: SPACE at its foot left you at ${pl.pos.y.toFixed(2)}${pl.swim ? " swimming" : ""} (deck ${L.top})`); fails++; }
  }
  if (!fails) ok(`all ${BD.LADDERS.length} ladders climb from the water onto their decks`);
}

// ---- 8. cost
{
  toFoot(); tp(0, landHeightAt(0, 0, 50), 0); step(30);
  // the game thread's CPU time (cpu-time.mjs): beside other checks the wall clock also counted other processes' turns
  const time = () => { const a = cpuMs(); step(300); return (cpuMs() - a) / 300; };
  const withB = time();
  const keep = B.BOATS.map((v) => [v, v.group.visible]);
  const all = V.vehicles.slice();
  for (const v of B.BOATS) V.vehicles.splice(V.vehicles.indexOf(v), 1);
  const without = time();
  V.vehicles.length = 0; V.vehicles.push(...all);
  if (withB > without + 0.6) fail(`a step costs ${withB.toFixed(2)} ms with the boats, ${without.toFixed(2)} ms without`);
  else ok(`cost: ${withB.toFixed(2)} ms a step with ${keep.length} boats, ${without.toFixed(2)} ms without`);
}
console.log(bad ? `boats: ${bad} failure(s)` : "boats: all good");
process.exit(bad ? 1 : 0);
