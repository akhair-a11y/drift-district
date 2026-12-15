// Map audit for the new map (diagnostic, not a game check; lane B-map, R17): boots the game headless and lists
// problems a player would see or hit on the streets, each with its place so it can be looked at and fixed:
//   walkover   a sidewalk drawn over another road's asphalt (two paint layers fight, a grey band across a lane)
//   bldwalk    a building or wall standing on a sidewalk
//   tree       a tree trunk on a road or a sidewalk
//   lamp       a street lamp on a road or inside something solid
//   overlap    two roads' asphalt overlapping away from any junction patch (a seam, flicker on slopes)
//   lip        the road edge more than 0.3 m above or below the ground beside it (a step or a cliff along the road)
//   fold       a bend tighter than the road's half width plus its sidewalk (the inner edge folds over itself)
//   corner     a junction where the sidewalks stop short of the patch (bare grass wedges at the corners)
//   prop       a street prop or parked car on a lane
//   node       a road's end not at its junction's height (a step where roads meet)
// Usage: node scripts/map-audit.mjs [--json out.json] [--max 12]   (prints counts and the worst places per kind)
import { bootGame } from "./headless.mjs";
import { writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const MAX = +opt("--max", 12), JSON_OUT = opt("--json", null);

const m = await bootGame();
const L = m["01"], CB = m["02"];
const RN = await import("../src/game/road-net.js");
const WB = await import("../src/game/world-build.js");
const { PROPS } = await import("../src/game/street-props.js");
const { NET, nearestRoad } = RN;
const found = {};
const add = (kind, x, z, what, score = 1) => (found[kind] ||= []).push({ x: Math.round(x), z: Math.round(z), what, score });

const edgeAt = (e, s) => {   // point, tangent and height at arc length s along an edge
  const P = e.pts, C = e.cum, Y = e.ys || P.map(() => 0);
  let i = 1; while (i < P.length - 1 && C[i] < s) i++;
  const t = Math.max(0, Math.min(1, (s - C[i - 1]) / ((C[i] - C[i - 1]) || 1)));
  const x = P[i - 1][0] + (P[i][0] - P[i - 1][0]) * t, z = P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t;
  const l = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]) || 1;
  return { x, z, y: Y[i - 1] + (Y[i] - Y[i - 1]) * t, tx: (P[i][0] - P[i - 1][0]) / l, tz: (P[i][1] - P[i - 1][1]) / l };
};
// the same "stop short of a junction" distance world-build.js uses for sidewalks
const clear = (n) => (n.arms.length > 2 || n.ring ? Math.max(...n.arms.map((a) => NET.edges[a.e].w / 2 + (NET.edges[a.e].walk || 0))) + 1 : 0);
const patchR = (n) => (n.arms.length >= 3 ? Math.max(...n.arms.map((a) => NET.edges[a.e].w)) / 2 + 1.5 : 0);
const inPatch = (x, z) => NET.nodes.some((n) => n.arms.length >= 3 && Math.hypot(x - n.x, z - n.z) < patchR(n));
const onAsphalt = (x, z, skip) => { const q = nearestRoad(x, z, 30, skip); return q && q.d < NET.edges[q.e].w / 2 - 0.2 ? q : null; };
const onWalk = (x, z) => { const q = nearestRoad(x, z, 30); if (!q) return null; const e = NET.edges[q.e]; return e.walk && q.d > e.w / 2 && q.d < e.w / 2 + e.walk ? q : null; };
const solidAt = (x, z, y = 0.5) => L.nearColliders(x, z, 1).find((c) => x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1 && y < c.h && y >= (c.y0 || 0) - 0.01);

for (const e of NET.edges) {
  if (!e.pts || e.pts.length < 2) continue;
  const id = NET.edges.indexOf(e), na = NET.nodes[e.a], nb = NET.nodes[e.b], ca = clear(na), cb = clear(nb), h = e.w / 2;
  for (let s = 1; s < e.len - 1; s += 2) {
    const p = edgeAt(e, s), nx = -p.tz, nz = p.tx;
    // sidewalk over another road
    if (e.walk > 0 && s > ca && s < e.len - cb) for (const sd of [-1, 1]) {
      const o = h + e.walk / 2, x = p.x + nx * o * sd, z = p.z + nz * o * sd;
      const q = onAsphalt(x, z, (k) => k === id);
      if (q) add("walkover", x, z, `${e.name || e.cls} sidewalk over ${NET.edges[q.e].name || NET.edges[q.e].cls}`);
      const c = solidAt(x, z);
      if (c && c.h > 2 && !c.y0) add("bldwalk", x, z, `${e.name || e.cls}: something ${c.h.toFixed(1)} m tall on the sidewalk`);
    }
    // asphalt overlapping another road away from a junction patch
    for (const sd of [-1, 1]) {
      const x = p.x + nx * (h - 0.5) * sd, z = p.z + nz * (h - 0.5) * sd;
      if (inPatch(x, z) || s < ca + 1 || s > e.len - cb - 1) continue;
      const q = onAsphalt(x, z, (k) => k === id || NET.edges[k].a === e.a || NET.edges[k].b === e.b || NET.edges[k].a === e.b || NET.edges[k].b === e.a);
      if (q) { const o = NET.edges[q.e], dy = Math.abs(edgeAt(o, q.s ?? 0).y - p.y); add("overlap", x, z, `${e.name || e.cls} over ${o.name || o.cls} (heights ${dy.toFixed(2)} m apart)`, dy); }
    }
    // the ground beside the road edge (just past the sidewalk)
    if (!e.tunnel && s > ca + 2 && s < e.len - cb - 2) for (const sd of [-1, 1]) {
      const o = h + (e.walk || 0) + 0.6, x = p.x + nx * o * sd, z = p.z + nz * o * sd;
      if (onAsphalt(x, z) || inPatch(x, z) || solidAt(x, z, p.y + 0.1)) continue;
      const g = CB.landHeightAt(x, z, p.y + 0.5), dy = g - p.y;   // (just above the road: a deck or roof overhead is not the ground)
      if (Math.abs(dy) > 0.3) add("lip", x, z, `${e.name || e.cls}: ground ${dy > 0 ? "above" : "below"} the road by ${Math.abs(dy).toFixed(2)} m`, Math.abs(dy));
    }
  }
  // bends tighter than the road's half width + sidewalk (inner edge folds)
  for (let i = 1; i < e.pts.length - 1; i++) {
    const [a, b, c] = [e.pts[i - 1], e.pts[i], e.pts[i + 1]];
    const ab = Math.hypot(b[0] - a[0], b[1] - a[1]), bc = Math.hypot(c[0] - b[0], c[1] - b[1]), ac = Math.hypot(c[0] - a[0], c[1] - a[1]);
    const cr = ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
    if (Math.abs(cr) < 1e-6) continue;
    const R = (ab * bc * ac) / (4 * Math.abs(cr));
    if (R < h + (e.walk || 0) - 0.2) add("fold", b[0], b[1], `${e.name || e.cls}: bend radius ${R.toFixed(1)} m < ${(h + (e.walk || 0)).toFixed(1)} m`, h + (e.walk || 0) - R);
  }
  // road ends at the junction's height
  for (const [n, y] of [[na, (e.ys || [0])[0]], [nb, (e.ys || [0]).at(-1)]]) if (Math.abs((n.y || 0) - y) > 0.05) add("node", n.x, n.z, `${e.name || e.cls} ends ${(y - (n.y || 0)).toFixed(2)} m off its junction`, Math.abs((n.y || 0) - y));
}
// junction corners: the sidewalks stop at clear(n), the asphalt patch reaches patchR(n)
for (const n of NET.nodes) if (n.arms.length >= 3 && !n.ring) {
  const walks = n.arms.filter((a) => NET.edges[a.e].walk > 0).length;
  if (walks >= 2) add("corner", n.x, n.z, `${n.arms.length}-way junction: ${(clear(n) - patchR(n)).toFixed(1)} m of bare corner past the patch`, clear(n) - patchR(n));
}
// trees, lamps, props
const trunks = [];
if (L.trunkMesh) { const M = new (await import("three")).Matrix4(); for (let i = 0; i < L.trunkMesh.count; i++) { L.trunkMesh.getMatrixAt(i, M); trunks.push([M.elements[12], M.elements[14]]); } }
for (const [x, z] of trunks) { if (onAsphalt(x, z)) add("tree", x, z, "tree trunk on a road"); else if (onWalk(x, z)) add("tree", x, z, "tree trunk on a sidewalk", 0.5); }
for (const [x, z] of WB.worldLamps()) { if (onAsphalt(x, z)) add("lamp", x, z, "lamp on a road"); else { const c = solidAt(x, z, 1); if (c && c.h > 1.5) add("lamp", x, z, `lamp inside something ${c.h.toFixed(1)} m tall`); } }
for (const p of PROPS) { const q = onAsphalt(p.bx ?? p.x, p.bz ?? p.z); if (q && q.d < NET.edges[q.e].w / 2 - 2.5) add("prop", p.x, p.z, `${p.kind} on a lane of ${NET.edges[q.e].name || NET.edges[q.e].cls}`); }

// merge nearby finds of a kind into one place (within 8 m), keep the worst, print
const out = {};
for (const [kind, list] of Object.entries(found)) {
  const groups = [];
  for (const f of list.sort((a, b) => b.score - a.score)) { const g = groups.find((q) => Math.hypot(q.x - f.x, q.z - f.z) < 8); if (g) g.n++; else groups.push({ ...f, n: 1 }); }
  out[kind] = groups;
  console.log(`${kind.padEnd(9)} ${String(groups.length).padStart(4)} places (${list.length} samples)`);
  for (const g of groups.slice(0, MAX)) console.log(`   ${String(g.x).padStart(5)},${String(g.z).padStart(5)}  ${g.what}${g.n > 1 ? ` (x${g.n})` : ""}`);
}
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify(out, null, 1));
process.exit(0);
