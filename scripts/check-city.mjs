// City build (headless, real game code):
//  every city face points outward (winding matches its normal), geometry attributes line up, city colliders stay
//  inside their block (off the roads, off the sidewalk loop the peds walk), nothing city-built sits on a special
//  block, buildings stay under the height cap, the merged city stays inside its mesh/triangle budget, and no two
//  faces z-fight (same plane, same way, overlapping: the speckled walls), in the city and in every design turned 4 ways.
// Exit code 1 on any failure.   npm run check:city
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const L = m["01"];
const K = await import("../src/game/city-kit.js");
let bad = 0;
const fail = (msg) => { bad++; if (bad < 40 || process.env.DD_CITY_ALL) console.log("FAIL " + msg); };

/* ---- 1. geometry: attributes line up, faces point the way their normals say ---- */
let tris = 0, flipped = 0, degenerate = 0;
for (const mesh of K.cityMeshes) {
  const g = mesh.geometry, P = g.attributes.position, Nn = g.attributes.normal, n = P.count;
  for (const a of ["normal", "color", "uv", "surf"]) if (g.attributes[a] && g.attributes[a].count !== n) fail(`${mesh.userData.layer} chunk ${mesh.userData.chunk}: ${a} has ${g.attributes[a].count} entries for ${n} vertices`);
  const I = g.index.array;
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i], b = I[i + 1], c = I[i + 2];
    if (a >= n || b >= n || c >= n) { fail(`index out of range in ${mesh.userData.layer}`); break; }
    const ux = P.getX(b) - P.getX(a), uy = P.getY(b) - P.getY(a), uz = P.getZ(b) - P.getZ(a);
    const vx = P.getX(c) - P.getX(a), vy = P.getY(c) - P.getY(a), vz = P.getZ(c) - P.getZ(a);
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    const len = Math.hypot(cx, cy, cz);
    tris++;
    if (len < 1e-7) { degenerate++; continue; }
    const nx = Nn.getX(a) + Nn.getX(b) + Nn.getX(c), ny = Nn.getY(a) + Nn.getY(b) + Nn.getY(c), nz = Nn.getZ(a) + Nn.getZ(b) + Nn.getZ(c);
    if ((cx * nx + cy * ny + cz * nz) / len < 0) flipped++;
  }
  for (let i = 0; i < n * 3; i++) if (!Number.isFinite(P.array[i])) { fail(`${mesh.userData.layer}: position not a number`); break; }
}
if (flipped) fail(`${flipped} of ${tris} city triangles face the wrong way`);
if (degenerate > tris * 0.002) fail(`${degenerate} zero-area triangles`);
console.log(`geometry: ${K.cityMeshes.length} meshes, ${tris} triangles, ${flipped} flipped, ${degenerate} zero-area`);

/* ---- 2. budget ---- */
if (K.cityMeshes.length > 60) fail(`city has ${K.cityMeshes.length} meshes (budget 60)`);
if (tris > 260000) fail(`city has ${tris} triangles (budget 260k)`);

/* ---- 3. colliders: inside the block, off the ped loop, not on special blocks, under the height cap ---- */
const { BLOCK, bx0, blockIdx, zoneOf, special } = L;
const INS = 1.5, BAND = 0.4;
let nCity = 0, tallest = 0, nSec = 0;
const RN = await import("../src/game/road-net.js");
const NEW = (await import("../src/game/map-mode.js")).NEWMAP;
// the redeveloped map (stage 27 R2+): no grid blocks outside Downtown, so the rule is the one sections use, for
// every road of the network: a city collider stays off every road and its sidewalk
const roadHit = (c) => {   // the old rule: nothing on the road, and no wall reaching into the ped band 1.1-1.9 m in from its edge
  let lo = Infinity, hi = -Infinity, le = null;
  for (let x = c.x0; x <= c.x1 + 0.01; x += Math.max(0.3, (c.x1 - c.x0) / 8))
    for (let z = c.z0; z <= c.z1 + 0.01; z += Math.max(0.3, (c.z1 - c.z0) / 8)) {
      const q = RN.nearestRoad(x, z, 20);
      if (!q) continue;
      const e = RN.NET.edges[q.e], d = q.d - e.w / 2;
      if (d < 0 || (d > 1.1 && d < 1.9)) return e;
      if (d < 4) { lo = Math.min(lo, d); hi = Math.max(hi, d); le = e; }
    }
  return lo < 1.1 && hi > 1.9 ? le : null;
};
for (const c of L.colliders) {
  if (!c.city || c.off) continue;   // off: switched off (a stage 27 section muted that block)
  nCity++;
  if (NEW) {
    const e = c.h > 0.3 && (c.y0 || 0) < 2.5 ? roadHit(c) : null;
    if (e) fail(`collider on ${e.name || e.cls} or its sidewalk: box x ${c.x0.toFixed(1)}..${c.x1.toFixed(1)} z ${c.z0.toFixed(1)}..${c.z1.toFixed(1)} (h ${c.h.toFixed(1)})`);
    tallest = Math.max(tallest, c.h);
    if (c.h > 125) fail(`building taller than 125 m at x ${c.x0.toFixed(0)} z ${c.z0.toFixed(0)} (${c.h.toFixed(0)} m)`);
    continue;
  }
  const bi = blockIdx((c.x0 + c.x1) / 2), bj = blockIdx((c.z0 + c.z1) / 2);
  const X0 = bx0(bi), Z0 = bx0(bj), where = `block ${bi},${bj} box x ${c.x0.toFixed(1)}..${c.x1.toFixed(1)} z ${c.z0.toFixed(1)}..${c.z1.toFixed(1)}`;
  // stage 27 sections lay out their own lots along curved roads: there the rule is "off the curved roads and their sidewalks"
  if (RN.inSection((c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2)) {
    nSec++;
    for (let x = c.x0; x <= c.x1 + 0.01; x += Math.max(0.5, (c.x1 - c.x0) / 6))
      for (let z = c.z0; z <= c.z1 + 0.01; z += Math.max(0.5, (c.z1 - c.z0) / 6))
        if (c.h > 0.3 && RN.curveDist(x, z, 20) < L.ROAD / 2 + 1.5) { fail(`collider on a curved road or its sidewalk: ${where}`); x = 1e9; break; }
    continue;
  }
  if (special[bi + "," + bj]) fail(`city collider on special block (${special[bi + "," + bj]}) ${where}`);
  // local inset from each block edge
  const lx0 = c.x0 - X0, lx1 = X0 + BLOCK - c.x1, lz0 = c.z0 - Z0, lz1 = Z0 + BLOCK - c.z1;
  if (Math.min(lx0, lx1, lz0, lz1) < -0.01) { fail(`collider pokes out of its block onto the road: ${where}`); continue; }
  // the ped loop runs INS inside every edge: no wall may reach into the band INS +- BAND along any edge
  // (low curb furniture between the road and the band is fine)
  const inX = c.z1 > Z0 + INS - BAND && c.z0 < Z0 + BLOCK - INS + BAND, inZ = c.x1 > X0 + INS - BAND && c.x0 < X0 + BLOCK - INS + BAND;
  const reach = (near, far) => near < INS + BAND && far > INS - BAND;   // insets of the collider's two faces from this edge
  const bandHit =
    (inX && reach(lx0, c.x1 - X0)) || (inX && reach(lx1, X0 + BLOCK - c.x0)) ||
    (inZ && reach(lz0, c.z1 - Z0)) || (inZ && reach(lz1, Z0 + BLOCK - c.z0));
  if (bandHit && c.h > 0.3) fail(`collider sits on the sidewalk the peds walk: ${where} (h ${c.h.toFixed(1)})`);
  tallest = Math.max(tallest, c.h);
  if (c.h > 125) fail(`building taller than 125 m: ${where} (${c.h.toFixed(0)} m)`);
}
if (nCity < 300) fail(`only ${nCity} city colliders (expected the districts to be built)`);
console.log(`colliders: ${nCity} city-built, tallest ${tallest.toFixed(0)} m, ${L.colliders.length} total`);

/* ---- 4. every district block got buildings ---- */
const per = new Map();
for (const c of L.colliders) if (c.city) { const k = blockIdx((c.x0 + c.x1) / 2) + "," + blockIdx((c.z0 + c.z1) / 2); per.set(k, (per.get(k) || 0) + 1); }
let empty = 0;
for (let i = 0; i < L.N && !NEW; i++) for (let j = 0; j < L.N; j++) {   // (the new map: its lots are checked by check:map)
  const z = zoneOf(i, j);
  if (["downtown", "midtown", "industrial"].includes(z) && !per.get(i + "," + j)) { empty++; fail(`${z} block ${i},${j} has no buildings`); }
}

// ---- faces that z-fight (the speckled, streaky walls): two faces facing the same way in the same plane ----
// Whole city: exactly coplanar (0.4 cm) anywhere, and walls closer than 1.2 cm (they flicker from a distance).
const { findOverlaps, describe } = await import("./city-overlaps.mjs");
for (const [what, opt] of [["coplanar faces", { tol: 0.004 }], ["walls under 1.2 cm apart", { tol: 0.012, only: (ax) => ax !== 1 }]]) {
  const hits = findOverlaps(K.cityMeshes, opt).sort((a, b) => b.area - a.area);
  for (const h of hits.slice(0, 5)) fail(`${what}: ${describe(h)}`);
  console.log(`z-fighting, ${what}: ${hits.length}`);
}
// Each building design on its own, turned all four ways (a lot can face any street), so a design that only
// breaks when turned is caught even if the city happens not to place it that way.
{
  const D = await import("../src/game/city-designs.js");
  const lot1 = { w: 27, d: 27 }, lot2 = { w: 27, d: 13.5 }, lot4 = { w: 13.5, d: 13.5 }, tree = () => {};
  const designs = [
    ["office tower", () => D.officeTower(lot1, { h: 90 })], ["short office", () => D.officeTower(lot2, { h: 16 })],
    ["glass tower", () => D.glassTower(lot1, { h: 100 })], ["apartment", () => D.apartment(lot2, { floors: 7, shop: 1 })],
    ["storefront", () => D.storefront(lot2, { floors: 3, sign: 1 })], ["cafe", () => D.cafe(lot4)], ["convenience", () => D.convenience(lot4)],
    ["house", () => D.house(lot4)], ["modern house", () => D.modernHouse(lot4)], ["warehouse", () => D.warehouse(lot2, { h: 10, trailers: 2 })],
    ["hotel", () => D.hotel(lot2, { h: 50 })], ["parking garage", () => D.parkingGarage(lot2)], ["drivable garage", () => D.driveGarage()],
    ["helipad roof", () => D.glassTower(lot1, { h: 100, roof: "helipad" })], ["rooftop units", () => D.glassTower(lot2, { h: 60, roof: "mech" })], ["hotel terrace", () => D.hotel(lot2, { h: 58, roof: "terrace" })], ["bank", () => D.bank(lot2)],
    ["plaza", () => D.plaza(tree)], ["dealership", () => D.dealership()], ["mall", () => D.mall()], ["gas station", () => D.gasStation()],
    ["construction", () => D.construction()], ["mansion", () => D.mansion(tree)], ["courts park", () => D.courtsPark(tree)],
    ["freight yard", () => D.freightYard([0xb5442f, 0x2f6fb5])], ["park paths", () => D.parkPaths()],
  ];
  let seed = 1; const rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  let checked = 0;
  for (const [name, build] of designs) for (let r = 0; r < 4; r++) for (const s0 of [1000, 1097]) {
    seed = s0; K.kitInit(400); K.frame(0, 0, r); D.designCtx(rng, "downtown", []);
    build(); K.kitFinish({ add() {} }); checked++;
    const hits = findOverlaps(K.cityMeshes, { tol: 0.004 }).concat(findOverlaps(K.cityMeshes, { tol: 0.012, only: (ax) => ax !== 1 }));
    if (hits.length) fail(`${name} turned ${r * 90} deg: ${hits.length} z-fighting face pairs, e.g. ${describe(hits.sort((a, b) => b.area - a.area)[0])}`);
  }
  console.log(`designs: ${checked} builds checked for z-fighting faces`);
}
console.log(bad ? `city: ${bad} problem(s)` : "city: all good");
process.exit(bad ? 1 : 0);
