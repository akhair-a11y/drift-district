// check:map — stage 27.4, the whole-map check after the makeover (headless, real game code):
//  1. same map everywhere: two separate boots build the identical road network, ground (hills), colliders, decks and
//     scenery, so every player online stands on the same ground (the generation is seeded, nothing random per boot);
//  2. every minigame place (activity-places.js) and named GPS place sits on flat street-level ground, outside every
//     building, and has a road route to and from the new areas (the hill lookout and the lake beach);
//  3. police find you on the hill lookout and at the lake beach (1 star, standing still) in time, and no police car
//     ever ends up under the ground or stuck on its side there;
//  4. people on foot: 60 s of the city with nobody under the ground, in the lake or wandering onto the hill's lots;
//  5. the map is the same size, traffic and people counts are the same as before the makeover.
// Usage: node scripts/check-map.mjs   (--hash prints the map's fingerprint only; used by part 1)
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const B = m["01"], G = m["02"];
const RN = await import("../src/game/road-net.js");
const TR = await import("../src/game/terrain.js");
const NA = await import("../src/game/nature.js");
const DK = await import("../src/game/decks.js");
// stage 27 R3: the new map (DD_NEWMAP=1) has its own lookout (Dry Creek), lake shore (Mirror Lake) and bounds
const MM = await import("../src/game/map-mode.js"), NEW = MM.NEWMAP;
const WPL = NEW ? await import("../src/game/world-plan.js") : null, WG = NEW ? await import("../src/game/world-gps.js") : null;
const WL = NEW ? await import("../src/game/world-layout.js") : null, WN = NEW ? await import("../src/game/world-net.js") : null;
const MIRROR = NEW ? WPL.LAKES.find((L) => L.id === "mirror") : null;
const inMap = (x, z) => (NEW ? x > WPL.BOUNDS.x0 && x < WPL.BOUNDS.x1 && z > WPL.BOUNDS.z0 && z < WPL.BOUNDS.z1 : Math.abs(x) <= B.HALF && Math.abs(z) <= B.HALF);
const inLakeAt = (L, x, z, pad = 0) => (NEW ? WL.inPoly(x, z, L.poly) || (pad > 0 && WL.polyEdgeDist(x, z, L.poly) < pad) : NA.inLake(L, x, z, pad));

/* ---- the map's fingerprint ---- */
function fingerprint() {
  let h = 2166136261 >>> 0;
  const mix = (v) => { const s = String(v); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } };
  const r = (v) => Math.round(v * 100);
  for (const n of RN.NET.nodes) mix(`${r(n.x)},${r(n.z)},${r(n.y || 0)}`);
  for (const e of RN.NET.edges) mix(`${e.a},${e.b},${r(e.len || 0)},${e.noTraffic ? 1 : 0}`);
  for (let x = -B.HALF; x <= B.HALF; x += 4) for (let z = -B.HALF; z <= B.HALF; z += 4) mix(r(TR.terrainAt(x, z)));
  for (const c of B.colliders) mix(`${r(c.x0)},${r(c.x1)},${r(c.z0)},${r(c.z1)},${r(c.h)},${r(c.y0 || 0)}`);
  mix(DK.DECKS ? DK.DECKS.length : "-");
  mix(JSON.stringify(NA.NATURE_STATS));
  return { hash: h.toString(16), nodes: RN.NET.nodes.length, edges: RN.NET.edges.length, colliders: B.colliders.length };
}
if (process.argv.includes("--hash")) { console.log("FP " + JSON.stringify(fingerprint())); process.exit(0); }

let bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);

/* ---- 1. same map on every boot ---- */
{
  const mine = fingerprint();
  const other = spawnSync(process.execPath, [fileURLToPath(import.meta.url), "--hash"], { encoding: "utf8", timeout: 240000 });
  const line = (other.stdout || "").split("\n").find((l) => l.startsWith("FP "));
  if (!line) fail(`a second boot gave no fingerprint (${(other.stderr || "").slice(-200)})`);
  else {
    const fp = JSON.parse(line.slice(3));
    if (fp.hash !== mine.hash) fail(`a second boot built a different map (${mine.hash} vs ${fp.hash})`);
    else ok(`two boots build the same map: ${mine.nodes} road nodes, ${mine.edges} roads, ${mine.colliders} solids, the same ground and scenery (${mine.hash})`);
  }
}

/* ---- 2. places: flat, outside buildings, routes to and from the new areas ---- */
const GPS = await import("../src/game/gps.js");
const AP = await import("../src/game/activity-places.js");
const SEC = Object.fromEntries(RN.NET.sections.map((S) => [S.id, S]));
const LK2 = NEW ? WN.WORLD.sites.find((S) => S.id === "lookout2") : null;
const spots = NEW ? [["the Dry Creek lookout", [LK2.x, LK2.z]], ["the Mirror Lake shore", WG.lakeShore(MIRROR)]]
  : [["the Vista Ridge lookout", SEC["vista-ridge"]?.gps], ["the Mirror Lake beach", SEC["mirror-lake"]?.gps]];
// flat start: the old map's starts are on level ground; the new map levels each place's pad (it may sit up a hill)
const flatAt = (x, z) => { if (!NEW) return TR.terrainAt(x, z) === 0; const h = [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]].map(([a, b]) => TR.terrainAt(x + a, z + b)); return Math.max(...h) - Math.min(...h) < 0.4; };
for (const [nm, p] of spots) if (!p) fail(`${nm} has no named spot`);
const inSolid = (x, z) => B.colliders.find((c) => x > c.x0 + 0.05 && x < c.x1 - 0.05 && z > c.z0 + 0.05 && z < c.z1 - 0.05 && (c.y0 || 0) < G.groundHeightAt(x, z) + 1.5 && c.h > G.groundHeightAt(x, z) + 0.3);
{
  const all = GPS.mapPlaces();   // R82: the map and its search show only places with something to do (check:mapuses)
  for (const [query, type, id] of [["ammo", "Weapons", "guns"], ["paint", "Auto services", "respray"], [NEW ? "boat" : "minigame", NEW ? "Waterfront" : "Activities", NEW ? "dock:lakemarina" : "act:range"], ["helicopter", "Aviation", "helipads"]]) {
    const matches = GPS.filterPlaces(all, query, type);
    if (!matches.some(p => p.id === id) || matches.some(p => p.type !== type)) fail("search " + query);
  }
  const { layoutPins } = await import("../src/game/32-maps.js");
  const count = [0.4, 2].map(s => {
    const pins = layoutPins(all, x => 2400+x*s, z => 2400+z*s, 4800,4800,s*2.5);
    for (const a of pins) if (!a.p.icon || pins.some(b => a !== b && Math.hypot(a.x-b.x,a.y-b.y) < 22)) fail("GPS icon collision");
    return pins.length;
  });
  if (!count[0] || count[1] <= count[0]) fail("zoom reveals no new places");
  ok("GPS search and icons " + count.join(" to "));
  GPS.gpsPlaces();   // registers every minigame (and so its place) first
  const places = [];
  for (const pl of AP.allPlaces()) places.push({ name: pl.name, x: pl.x, z: pl.z, act: true });
  for (const p of GPS.gpsPlaces()) { const xz = p.at(); if (xz && p.id !== "mycar") places.push({ name: p.name, x: xz[0], z: xz[1], gps: p.id }); }
  let flat = 0, routes = 0;
  for (const p of places) {
    if (!inMap(p.x, p.z)) { fail(`${p.name} is outside the map`); continue; }
    if (p.act) {
      if (!flatAt(p.x, p.z)) fail(`activity ${p.name} sits on a slope`);
      else flat++;
      const c = inSolid(p.x, p.z);
      if (c) fail(`activity ${p.name} starts inside a solid (${c.x0.toFixed(1)}..${c.x1.toFixed(1)} x ${c.z0.toFixed(1)}..${c.z1.toFixed(1)})`);
    }
    // R82: a boat dock on Mirror Lake's island is reached on foot over the footbridge (no road goes there)
    if (NEW && p.gps && p.gps.startsWith("dock:") && WPL.LAKES.some((L) => L.island && WL.inPoly(p.x, p.z, L.island))) continue;
    for (const [nm, s] of spots) {
      if (!s) continue;
      const there = RN.routeBetween(s[0], s[1], p.x, p.z), back = RN.routeBetween(p.x, p.z, s[0], s[1]);
      if (!there || !back) fail(`no road route between ${nm} and ${p.name}`);
      else routes += 2;
    }
  }
  if (flat < 5) fail(`only ${flat} minigame places checked`);
  if (!bad) ok(`${places.length} places (${flat} minigame starts flat and clear of buildings), ${routes} road routes to and from the lookout and the beach`);
  // the new areas are in the GPS list and on the full map
  for (const id of NEW ? ["site:lookout2", "lake:mirror"] : ["sec:vista-ridge", "sec:mirror-lake"]) if (!GPS.gpsPlaces().some((p) => p.id === id)) fail(`${id} isn't in the GPS list`);
  // the lookout spot is on the hill's top pad, the beach next to the water and both outside every solid
  for (const [nm, s] of spots) {
    if (!s) continue;
    const c = inSolid(s[0], s[1]);
    if (c) fail(`${nm} spot is inside a solid`);
  }
  const lk = spots[0][1];
  if (lk && TR.terrainAt(lk[0], lk[1]) < 5) fail(`the lookout spot isn't on the hill top (ground ${TR.terrainAt(lk[0], lk[1]).toFixed(2)} m)`);
  const L = NEW ? MIRROR : SEC["mirror-lake"]?.lake, bc = spots[1][1];
  if (L && bc && (inLakeAt(L, bc[0], bc[1]) || !inLakeAt(L, bc[0], bc[1], 8))) fail("the beach spot isn't on the shore");
}

/* ---- 3. police on the hill and at the lake ---- */
{
  const S = m["35"], W = m["11"], P = m["05"], Lw = m["14"], C = m["18"], V = m["04"];
  let t = 0;
  const step = () => { t += 1 / 60; S.step(1 / 60, t); };
  for (let i = 0; i < 30; i++) step();
  const pl = C.pl, player = P.player;
  const cars = () => V.vehicles.filter((v) => v.kind === "police" && v !== V.car && !v.wreck);
  for (const [nm, s] of spots) {
    if (!s) continue;
    for (let i = 0; i < 60 * 5 && (Lw.overlayT || 0) > 0; i++) step();
    C.set_god(false); Lw.respawnPlayer(); Lw.clearPolice();
    for (let i = 0; i < 30; i++) step();
    P.session.mode = "foot"; pl.down = 0; pl.tumble = null;
    const gy = G.groundHeightAt(s[0], s[1]);
    const hold = () => { player.pos.set(s[0], gy, s[1]); player.vel.set(0, 0, 0); };
    hold(); W.addStars(1);
    const t0 = t;
    let seen = -1, under = 0, worstUnder = 0, onSide = 0, maxCars = 0;
    for (let i = 0; i < 60 * 70 && seen < 0; i++) {
      hold(); step(); pl.hp = 100;
      if (W.law.seen) seen = t - t0;
      const cs = cars(); maxCars = Math.max(maxCars, cs.length);
      for (const v of cs) {
        const g = TR.terrainAt(v.pos.x, v.pos.z), d = v.pos.y - g;
        if (d < -0.3) { under++; worstUnder = Math.min(worstUnder, d); }
        if (Math.abs(v.roll || 0) > 1.2) onSide++;
      }
      if (process.env.DD_MAP_DEBUG && i % 300 === 0) console.log("t", (t - t0).toFixed(0), cs.map((v) => `${v.pos.x.toFixed(0)},${v.pos.z.toFixed(0)} v${(v.speed || 0).toFixed(1)} ${v.ai?.mode || v.mode || ""}`).join(" | "));
    }
    console.log(`police, 1 star at ${nm}: found you after ${seen.toFixed(1)} s (${maxCars} cars out)`);
    if (seen < 0) fail(`police never reached you at ${nm}`);
    else if (seen > 45) fail(`police took ${seen.toFixed(0)} s to reach you at ${nm}`);
    if (under) fail(`a police car went ${(-worstUnder).toFixed(2)} m under the ground on the way to ${nm} (${under} frames)`);
    if (onSide > 30) fail(`a police car rolled onto its side on the way to ${nm}`);
    W.law.stars = 0; W.law.heat = 0; Lw.clearPolice();
  }

  /* ---- 4. people on foot ---- */
  const peds = m["08"].peds;
  // (the new map has lots up its hills, so only the old map's hill is kept clear of people)
  const hill = NEW ? null : SEC["vista-ridge"], hr = hill && RN.sectionRect(hill), L = NEW ? MIRROR : SEC["mirror-lake"]?.lake;
  if (NEW) player.pos.set(m["06"].SPAWN.x, 0, m["06"].SPAWN.z);
  else player.pos.set(B.roadPos[7], 0, B.roadPos[7]);
  let pUnder = 0, pLake = 0, pHill = 0, samples = 0;
  for (let i = 0; i < 60 * 60; i++) {
    step(); pl.hp = 100;
    if (i % 10) continue;
    for (const p of peds) {
      if (!p.pos || p.dead || p.state === "off") continue;
      samples++;
      const g = TR.terrainAt(p.pos.x, p.pos.z);
      if (p.pos.y < g - 0.3) pUnder++;
      if (L && inLakeAt(L, p.pos.x, p.pos.z)) pLake++;
      if (hr && p.pos.x > hr.x0 && p.pos.x < hr.x1 && p.pos.z > hr.z0 && p.pos.z < hr.z1 && g > 0.5 && !p.cop) pHill++;
    }
  }
  console.log(`people: ${samples} looks over 60 s, ${pUnder} under the ground, ${pLake} in the lake, ${pHill} up on the hill's lots`);
  if (pUnder) fail(`${pUnder} looks at people under the ground`);
  if (pLake) fail(`${pLake} looks at people walking in the lake`);
  if (pHill) fail(`${pHill} looks at people wandering on the hill's lots`);
}

/* ---- 5. size and counts ---- */
{
  const T = m["07"];
  if (NEW) { const W = WPL.BOUNDS.x1 - WPL.BOUNDS.x0, D = WPL.BOUNDS.z1 - WPL.BOUNDS.z0; if (W !== 860 || D !== 820) fail(`the new map changed size (${W} x ${D} m, planned 860 x 820)`); }
  else if (B.HALF !== 328) fail(`the map changed size (HALF ${B.HALF}, was 328)`);
  const nTraffic = T.traffic.length, nPeds = m["08"].peds.length;
  console.log(`size: ${NEW ? `${WPL.BOUNDS.x1 - WPL.BOUNDS.x0} x ${WPL.BOUNDS.z1 - WPL.BOUNDS.z0}` : 2 * B.HALF} m across; ${nTraffic} traffic cars, ${nPeds} people (pools)`);
  // before the makeover (8a731e8): 24 traffic cars and 44 people; the makeover keeps both (the brief)
  if (nTraffic !== 24) fail(`${nTraffic} traffic cars (24 before the makeover)`);
  if (nPeds !== 44) fail(`${nPeds} people (44 before the makeover)`);
}

console.log(bad ? `${bad} map check(s) failed` : "map: all good");
process.exit(bad ? 1 : 0);
