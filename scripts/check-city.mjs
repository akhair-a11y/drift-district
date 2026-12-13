// City build (headless, real game code):
//  every city face points outward (winding matches its normal), geometry attributes line up, city colliders stay
//  inside their block (off the roads, off the sidewalk loop the peds walk), nothing city-built sits on a special
//  block, buildings stay under the height cap, and the merged city stays inside its mesh/triangle budget.
// Exit code 1 on any failure.   npm run check:city
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const L = m["01"];
const K = await import("../src/game/city-kit.js");
let bad = 0;
const fail = (msg) => { bad++; if (bad < 40) console.log("FAIL " + msg); };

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
let nCity = 0, tallest = 0;
for (const c of L.colliders) {
  if (!c.city) continue;
  nCity++;
  const bi = blockIdx((c.x0 + c.x1) / 2), bj = blockIdx((c.z0 + c.z1) / 2);
  const X0 = bx0(bi), Z0 = bx0(bj), where = `block ${bi},${bj} box x ${c.x0.toFixed(1)}..${c.x1.toFixed(1)} z ${c.z0.toFixed(1)}..${c.z1.toFixed(1)}`;
  if (special[bi + "," + bj]) fail(`city collider on special block (${special[bi + "," + bj]}) ${where}`);
  // local inset from each block edge
  const lx0 = c.x0 - X0, lx1 = X0 + BLOCK - c.x1, lz0 = c.z0 - Z0, lz1 = Z0 + BLOCK - c.z1;
  if (Math.min(lx0, lx1, lz0, lz1) < -0.01) { fail(`collider pokes out of its block onto the road: ${where}`); continue; }
  // the ped loop runs INS inside every edge; a collider may not cross that band
  const crosses = (lo, hi, e0, e1) => {   // collider spans [lo,hi] along the axis perpendicular to edges e0/e1 insets
    return (lo < INS + BAND && hi > INS - BAND);
  };
  const inX = (v0, v1) => crosses(v0, v1);
  const bandHit =
    (lx0 < INS + BAND && c.z1 > Z0 + INS - BAND && c.z0 < Z0 + BLOCK - INS + BAND) ||
    (lx1 < INS + BAND && c.z1 > Z0 + INS - BAND && c.z0 < Z0 + BLOCK - INS + BAND) ||
    (lz0 < INS + BAND && c.x1 > X0 + INS - BAND && c.x0 < X0 + BLOCK - INS + BAND) ||
    (lz1 < INS + BAND && c.x1 > X0 + INS - BAND && c.x0 < X0 + BLOCK - INS + BAND);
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
for (let i = 0; i < L.N; i++) for (let j = 0; j < L.N; j++) {
  const z = zoneOf(i, j);
  if (["downtown", "midtown", "industrial"].includes(z) && !per.get(i + "," + j)) { empty++; fail(`${z} block ${i},${j} has no buildings`); }
}

console.log(bad ? `city: ${bad} problem(s)` : "city: all good");
process.exit(bad ? 1 : 0);
