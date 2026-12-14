// Stage 27.3: the natural side of the map, drawn once at load from fixed numbers (road-draw.js calls it).
//  - hills (terrain.js): the ground mesh of each hill, villas with pools on its flat top, a lookout over Downtown
//    with a railing, benches and viewers, trees on the slopes
//  - parks with a lake: a shallow decorative lake (no swimming or waves: it's a few centimetres deep, so anyone in
//    it just walks or drives out), a sandy beach, a ring of boulders, a path round it, a pier, benches and trees
// Everything solid gets a collider (the city kit draws, addCollider blocks); every flat on the ground uses the
// depth order of ground-order.js, so nothing flickers from the air.
import * as THREE from "three";
import { BLOCK, N, ROAD, SLAB_COL, addCollider, addTree, bcen, buildings, lastCollider, sideMesh } from "./01-city-layout.js";
import { box, cyl, frame, kitLift, noFrame, setChunkAt, worldRect } from "./city-kit.js";
import { addDeck } from "./decks.js";
import { groundDecal } from "./ground-order.js";
import { curveDist, sectionRect } from "./road-net.js";
import { HILLS, terrainAt, terrainCell } from "./terrain.js";

export const NATURE_STATS = { villas: 0, hillTrees: 0, parkTrees: 0, rocks: 0, benches: 0 };
let s = 27030;
const rnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
const rr = (a, b) => a + rnd() * (b - a);

// the city block slabs (01-city-layout.js sideMesh, one per block, index bi * N + bj) under a section
function slab(bi, bj) { return bi * N + bj; }
export function hideSlabs(S) {
  const z = new THREE.Matrix4().makeScale(0, 0, 0);
  for (const [bi, bj] of S.blocks) sideMesh.setMatrixAt(slab(bi, bj), z);
  sideMesh.instanceMatrix.needsUpdate = true;
}
export function tintSlabs(S, hex) {
  const c = new THREE.Color(hex);
  for (const [bi, bj] of S.blocks) sideMesh.setColorAt(slab(bi, bj), c);
  if (sideMesh.instanceColor) sideMesh.instanceColor.needsUpdate = true;
}

// a solid box in world metres from y0 to y1, blocking (collider) and on the minimap when big
function solidW(x0, z0, x1, z1, y0, y1, map = false) {
  addCollider(x0, x1, z0, z1, y1, y0);
  lastCollider.city = true;
  if (map) buildings.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, h: y1, zone: "suburb", kit: true });
}
// the same from local lot coordinates (frame set), lifted by y
function solidL(x0, z0, x1, z1, y, top, bot = 0, map = false) {
  const [X0, Z0, X1, Z1] = worldRect(x0, z0, x1, z1);
  solidW(X0, Z0, X1, Z1, y + bot, y + top, map);
}

/* ---------------- hills ---------------- */
// the ground of a hill: one mesh over the section's rectangle, the same triangles terrainAt() reads (2 m grid),
// grass with darker, earthier slopes and paving on its flat pads; at street level it lies like a sidewalk (0.02)
export function terrainMesh(T, scene) {
  const P = [], C = [], I = [], c = new THREE.Color(), grass = new THREE.Color(0x56803c), dry = new THREE.Color(0x8a8458), pave = new THREE.Color(0xb4aea2);
  const H = T.hill, at = (ix, iz) => T.g[Math.min(T.nz - 1, Math.max(0, iz)) * T.nx + Math.min(T.nx - 1, Math.max(0, ix))];
  for (let iz = 0; iz < T.nz; iz++) for (let ix = 0; ix < T.nx; ix++) {
    const x = T.x0 + ix * terrainCell, z = T.z0 + iz * terrainCell, h = at(ix, iz);
    P.push(x, h + 0.02, z);
    const sl = Math.hypot(at(ix + 1, iz) - at(ix - 1, iz), at(ix, iz + 1) - at(ix, iz - 1)) / (2 * terrainCell);
    const n = Math.sin(x * 0.21 + z * 0.17) * 0.5 + Math.sin(x * 0.07 - z * 0.13) * 0.5;   // soft patches, no randomness
    c.copy(grass).lerp(dry, Math.min(1, sl * 1.4) * 0.8).offsetHSL(0, 0, n * 0.03);
    for (const p of H.pads || []) if (x >= p.x0 - 0.5 && x <= p.x1 + 0.5 && z >= p.z0 - 0.5 && z <= p.z1 + 0.5) c.copy(pave);
    C.push(c.r, c.g, c.b);
  }
  for (let iz = 0; iz < T.nz - 1; iz++) for (let ix = 0; ix < T.nx - 1; ix++) {
    const i = iz * T.nx + ix;
    I.push(i, i + T.nx, i + 1, i + 1, i + T.nx, i + T.nx + 1);   // the split terrainAt() uses (faces up)
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3));
  g.setIndex(I); g.computeVertexNormals();
  // sidewalk depth order (01-city-layout.js sideMat): under the roads' asphalt and paint of the section
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
  m.receiveShadow = true;
  m.userData.groundLayer = "sidewalk";
  m.userData.terrain = T.id;
  scene.add(m);
  return m;
}

// can a villa's terrace stand here: the ground no higher than the hill's top and not far below it, clear of roads
function onTop(T, x, z, hw, hd) {
  for (const fx of [-1, -0.5, 0, 0.5, 1]) for (const fz of [-1, -0.5, 0, 0.5, 1]) {
    const px = x + fx * hw, pz = z + fz * hd;
    const h = terrainAt(px, pz);
    if (h > T.top + 0.05 || h < T.top - 2.2) return false;   // the terrace hides up to 2.2 m of fall (its sides are a retaining wall)
    if (curveDist(px, pz, ROAD) < ROAD / 2 + 2.5) return false;
  }
  return true;
}

// a modern villa on a stone terrace: glass ground floor, cantilevered upper floor, wood-clad garage, a raised pool
// with its glass edge toward the view, a glass balustrade at the front. Local +z faces the road (and Downtown).
function villa(T, x, z, rot, k) {
  const y = T.top, W = 15, D = 15, w2 = W / 2, d2 = D / 2;
  const wall = [0xf2f0ea, 0xe8e6e0, 0xdcd8cf, 0x3a3c40][k % 4], wood = [0x8a6040, 0x6a4a30, 0xa07850][k % 3], stone = [0xb8ad98, 0xa89f8e, 0xc4bba8][k % 3];
  setChunkAt(x, z); frame(x, z, rot); kitLift(y);
  // the terrace: a stone plinth sunk into the ground (its sides read as a retaining wall), walkable on top
  box("trim", -w2, -2.5, -d2, w2, 0.35, d2, stone);
  const [X0, Z0, X1, Z1] = worldRect(-w2, -d2, w2, d2);
  addDeck(X0, Z0, X1, Z1, y + 0.35);
  solidW(X0, Z0, X1, Z1, 0, y + 0.35);   // cars meet its edge as a wall; people step up onto it
  // a garden wall along the back
  box("trim", -w2, 0.35, -d2, w2, 1.5, -d2 + 0.3, stone, { faces: "nsew" });
  solidL(-w2, -d2, w2, -d2 + 0.3, y, 1.5, 0.35);
  // ground floor: solid back and sides, glass to the front
  box("house", -6, 0.35, -6, 2.5, 3.7, 0.5, wall, { top: "trim", topCol: 0x4a4c50, faces: "sew" });
  box("glass", -5.8, 0.4, 0.35, 2.3, 3.55, 0.5, 0x2c3a4a, { top: false });
  box("trim", -6, 3.45, 0.4, 2.5, 3.7, 0.6, wall, { top: false, faces: "n" });
  solidL(-6, -6, 2.5, 0.5, y, 3.7, 0.35, true);
  // upper floor, cantilevered the other way, a wood band and a long window toward the view
  box("house", -3.5, 3.7, -6.5, 6.5, 6.9, 1.8, wall, { vo: 3.4, top: "trim", topCol: 0x4a4c50, bottom: true });
  box("trim", -3.55, 3.7, 1.78, 6.55, 4.1, 1.86, wood, { top: false });
  box("glass", -2.5, 4.3, 1.8, 5.5, 6.5, 1.9, 0x26323e, { top: false });
  solidL(-3.5, -6.5, 6.5, 1.8, y, 6.9, 3.7);
  // the garage block under it, clad in wood, its door to the front
  box("trim", 2.5, 0.35, -6, 6.5, 3.4, -0.6, wood);
  box("dtrim", 3.0, 0.35, -0.62, 6.0, 2.7, -0.55, 0x2a2d33, { top: false });
  solidL(2.5, -6, 6.5, -0.6, y, 3.4, 0.35);
  // the pool: raised in a stone coping, water a hand below the rim
  const px0 = -6.6, px1 = 0.4, pz0 = 2.2, pz1 = 6.4;
  box("trim", px0, 0.35, pz0, px1, 0.95, pz0 + 0.35, stone); box("trim", px0, 0.35, pz1 - 0.35, px1, 0.95, pz1, stone);
  box("trim", px0, 0.35, pz0 + 0.35, px0 + 0.35, 0.95, pz1 - 0.35, stone); box("trim", px1 - 0.35, 0.35, pz0 + 0.35, px1, 0.95, pz1 - 0.35, stone);
  box("glass", px0 + 0.35, 0.35, pz0 + 0.35, px1 - 0.35, 0.82, pz1 - 0.35, 0x3aa6c8, { faces: "" });
  solidL(px0, pz0, px1, pz1, y, 0.95, 0.35);
  // loungers by the pool
  for (const lx of [1.4, 3.2]) { box("dtrim", lx, 0.35, 3.0, lx + 0.8, 0.7, 5.0, 0xf0ece2); box("dtrim", lx, 0.7, 3.0, lx + 0.8, 1.1, 3.5, 0xf0ece2); }
  // the glass balustrade along the front, with a gap for the path to the door
  for (const [a, b] of [[-w2 + 0.2, -1.6], [1.6, w2 - 0.2]]) {
    box("glass", a, 0.35, d2 - 0.3, b, 1.35, d2 - 0.2, 0x9fc4d4, { top: false });
    box("dtrim", a, 1.32, d2 - 0.32, b, 1.4, d2 - 0.18, 0x3a3e46);
    solidL(a, d2 - 0.32, b, d2 - 0.18, y, 1.4, 0.35);
  }
  // steps down from the gap to the ground in front (a short ramp the player and the car can take)
  const [sX0, sZ0, sX1, sZ1] = worldRect(-1.6, d2, 1.6, d2 + 1.4);
  box("trim", -1.6, -2.5, d2, 1.6, 0.18, d2 + 1.4, stone);   // sunk like the terrace, so it never stands on air
  addDeck(sX0, sZ0, sX1, sZ1, y + 0.18);
  noFrame();
  NATURE_STATS.villas++;
}

// a lookout on the hill's flat pad: a railing along the drop toward Downtown, benches and coin viewers, a stone
// marker. P is the pad (terrain.js pads), facing +z (the edge with the view)
function lookout(T, P) {
  const y = P.h, z1 = P.z1;
  setChunkAt((P.x0 + P.x1) / 2, (P.z0 + P.z1) / 2); frame(0, 0, 0); kitLift(y);
  const x0 = P.x0 + 1, x1 = P.x1 - 1, rz = z1 - 0.3;
  // railing: posts every 2 m, a top rail and a mid rail
  for (let x = x0; x <= x1 + 0.01; x += 2) box("dmetal", x - 0.05, 0, rz - 0.05, x + 0.05, 1.1, rz + 0.05, 0x3a3e46);
  box("dmetal", x0, 1.02, rz - 0.06, x1, 1.1, rz + 0.06, 0x4a4e56); box("dmetal", x0, 0.55, rz - 0.03, x1, 0.6, rz + 0.03, 0x4a4e56);
  solidW(x0, rz - 0.15, x1, rz + 0.15, y, y + 1.1);
  // returns at both ends, so the railing reads as an edge and you can't slip round its ends by accident
  for (const x of [x0, x1]) {
    box("dmetal", x - 0.05, 1.02, rz - 4, x + 0.05, 1.1, rz, 0x4a4e56);
    for (let zz = rz - 4; zz < rz; zz += 2) box("dmetal", x - 0.05, 0, zz - 0.05, x + 0.05, 1.1, zz + 0.05, 0x3a3e46);
    solidW(x - 0.15, rz - 4, x + 0.15, rz, y, y + 1.1);
  }
  // benches facing the view
  for (const bx of [x0 + 5, (x0 + x1) / 2, x1 - 5]) {
    box("dtrim", bx - 1.0, 0.42, rz - 3.0, bx + 1.0, 0.5, rz - 2.6, 0x8a6040);
    box("dtrim", bx - 1.0, 0.5, rz - 3.05, bx + 1.0, 0.95, rz - 2.95, 0x8a6040);
    for (const lx of [-0.85, 0.85]) box("dmetal", bx + lx - 0.04, 0, rz - 3.0, bx + lx + 0.04, 0.42, rz - 2.6, 0x2a2d33);
    solidW(bx - 1, rz - 3.05, bx + 1, rz - 2.6, y, y + 0.5);
    NATURE_STATS.benches++;
  }
  // coin viewers between the benches
  for (const vx of [(x0 + 5 + (x0 + x1) / 2) / 2, ((x0 + x1) / 2 + x1 - 5) / 2]) {
    cyl("dmetal", vx, 0, rz - 0.9, 0.08, 1.05, 0x2a2d33, 8);
    box("dmetal", vx - 0.22, 1.05, rz - 1.05, vx + 0.22, 1.3, rz - 0.6, 0x2f6f8a);
    solidW(vx - 0.15, rz - 1.0, vx + 0.15, rz - 0.8, y, y + 1.3);
  }
  // a stone marker at the west end, and planters
  box("trim", x0 + 0.5, 0, rz - 6.2, x0 + 2.0, 1.6, rz - 5.4, 0xb8ad98);
  solidW(x0 + 0.5, rz - 6.2, x0 + 2.0, rz - 5.4, y, y + 1.6);
  for (const px of [x0 + 9, x1 - 9]) { box("trim", px - 0.8, 0, rz - 6.2, px + 0.8, 0.5, rz - 5.2, 0x9a9488); box("dtrim", px - 0.65, 0.5, rz - 6.05, px + 0.65, 0.75, rz - 5.35, 0x3c6a30); solidW(px - 0.8, rz - 6.2, px + 0.8, rz - 5.2, y, y + 0.75); }
  noFrame();
}

export function dressHill(S, scene) {
  s = 27030;
  const T = HILLS.find((h) => h.id === S.id);
  if (!T) return;
  hideSlabs(S);
  terrainMesh(T, scene);
  // villas along the ridge road's south side, on the flat top, facing the road and the view
  const taken = [];
  let k = 0;
  for (let x = T.hill.cx - T.hill.rx; x <= T.hill.cx + T.hill.rx; x += 1) {
    const z = -286;
    if (taken.some((t) => Math.abs(t[0] - x) < 17)) continue;
    if (!onTop(T, x, z, 7.5, 7.5)) continue;
    villa(T, x, z, 0, k++);
    taken.push([x, z]);
  }
  for (const P of T.hill.pads || []) lookout(T, P);
  // trees on the slopes and round the top: clear of the roads, the villas and the lookout
  const r = sectionRect(S), want = Math.round(((r.x1 - r.x0) * (r.z1 - r.z0)) / 230);
  for (let n = 0, got = 0; n < want * 4 && got < want; n++) {
    const x = r.x0 + 3 + rnd() * (r.x1 - r.x0 - 6), z = r.z0 + 3 + rnd() * (r.z1 - r.z0 - 6);
    if (curveDist(x, z, ROAD + 6) < ROAD / 2 + 3.5) continue;
    if (taken.some(([tx, tz]) => Math.abs(tx - x) < 9.5 && Math.abs(tz - z) < 9.5)) continue;
    if ((T.hill.pads || []).some((p) => x > p.x0 - 3 && x < p.x1 + 3 && z > p.z0 - 3 && z < p.z1 + 3)) continue;
    addTree(x, z, rr(0.8, 1.3), terrainAt(x, z));
    NATURE_STATS.hillTrees++; got++;
  }
}

/* ---------------- parks with a lake ---------------- */
// a flat ring or disc as an ellipse, at height y (a groundDecal material per height)
function ellipseGeo(cx, cz, rx0, rz0, rx1, rz1, y, n = 64) {
  const P = [], I = [];
  for (let k = 0; k <= n; k++) {
    const a = (k / n) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
    P.push(cx + ca * rx0, y, cz + sa * rz0, cx + ca * rx1, y, cz + sa * rz1);
    if (k) { const b = (k - 1) * 2; I.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
  if (g.getAttribute("normal").getY(0) < 0) { for (let k = 0; k < I.length; k += 3) { const t = I[k + 1]; I[k + 1] = I[k + 2]; I[k + 2] = t; } g.setIndex(I); g.computeVertexNormals(); }
  return g;
}
function flatMesh(scene, g, col, y, layer, o = {}) {
  const m = new THREE.Mesh(g, groundDecal(new THREE.MeshStandardMaterial({ color: col, roughness: o.rough ?? 0.95, metalness: o.metal ?? 0, transparent: !!o.opacity, opacity: o.opacity ?? 1 }), y));
  m.receiveShadow = true;
  m.userData.groundLayer = layer;
  scene.add(m);
  return m;
}
// inside the lake's ellipse, grown by pad metres
export function inLake(L, x, z, pad = 0) { return ((x - L.x) / (L.rx + pad)) ** 2 + ((z - L.z) / (L.rz + pad)) ** 2 < 1; }

export function dressPark(S, scene) {
  s = 27050;
  tintSlabs(S, SLAB_COL.park);
  const L = S.lake, r = sectionRect(S);
  if (L) {
    // path ring, beach, water: three flats in rising depth order
    flatMesh(scene, ellipseGeo(L.x, L.z, L.rx + 7, L.rz + 7, L.rx + 9.2, L.rz + 9.2, 0.04), 0xb9a98a, 0.04, "park path");
    flatMesh(scene, ellipseGeo(L.x, L.z, 0, 0, L.rx + 3.2, L.rz + 3.2, 0.045), 0xd8c89a, 0.045, "beach");
    flatMesh(scene, ellipseGeo(L.x, L.z, 0, 0, L.rx, L.rz, 0.055), 0x2f7fa6, 0.055, "lake", { rough: 0.15, metal: 0.3, opacity: 0.88 });
    flatMesh(scene, ellipseGeo(L.x, L.z, 0, 0, L.rx * 0.6, L.rz * 0.6, 0.06), 0x245f82, 0.06, "lake deep", { rough: 0.15, metal: 0.3, opacity: 0.7 });
    // boulders round the shore, with the beach side (toward the city, north-east) left open to walk or drive out
    setChunkAt(L.x, L.z); frame(0, 0, 0);
    const n = Math.round((Math.PI * (L.rx + L.rz)) / 1.7);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      if (a > 0.15 * Math.PI && a < 0.6 * Math.PI) continue;   // the beach: +x, +z quarter
      const rx = L.rx + 1.2, rz = L.rz + 1.2, x = L.x + Math.cos(a) * rx, z = L.z + Math.sin(a) * rz;
      const w = rr(0.7, 1.15), h = rr(0.35, 0.55), d = rr(0.7, 1.15), g = 0x7a7670 + Math.floor(rr(0, 3)) * 0x080808;
      box("dtrim", x - w / 2, 0, z - d / 2, x + w / 2, h, z + d / 2, g);
      solidW(x - w / 2, z - d / 2, x + w / 2, z + d / 2, 0, h);
      NATURE_STATS.rocks++;
    }
    // a wooden pier out from the west shore: a ramp up, the deck, rails along both sides and the end
    const pz0 = L.z - 1.75, pz1 = L.z + 1.75, pxA = L.x - L.rx - 6, pxB = L.x - L.rx + 13;
    addDeck(pxA - 3, pz0, pxA, pz1, 0.05, 0.5, true, pxA - 3);
    addDeck(pxA, pz0, pxB, pz1, 0.5);
    box("dtrim", pxA - 3, 0, pz0, pxA, 0.25, pz1, 0x8a6a48, { faces: "ns" });
    box("dtrim", pxA, 0.3, pz0, pxB, 0.5, pz1, 0x9a7650);
    for (let x = pxA + 1; x <= pxB - 0.5; x += 3) for (const z of [pz0 + 0.2, pz1 - 0.2]) cyl("dtrim", x, 0, z, 0.12, 0.35, 0x5a4430, 6);
    // rails 3 cm in from the deck's edges (no face of theirs in the deck's own planes)
    for (const z of [pz0 + 0.03, pz1 - 0.15]) { box("dtrim", pxA + 2, 0.5, z, pxB - 0.15, 1.45, z + 0.12, 0x7a5a3c); solidW(pxA + 2, z, pxB - 0.15, z + 0.12, 0, 1.45); }
    box("dtrim", pxB - 0.15, 0.5, pz0 + 0.03, pxB - 0.03, 1.45, pz1 - 0.03, 0x7a5a3c); solidW(pxB - 0.15, pz0 + 0.03, pxB - 0.03, pz1 - 0.03, 0, 1.45);
    noFrame();
  }
  // benches on the path, facing the water
  setChunkAt((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2);
  if (L) for (let k = 0; k < 6; k++) {
    const a = ((k + 0.5) / 6) * Math.PI * 2, x = L.x + Math.cos(a) * (L.rx + 10.6), z = L.z + Math.sin(a) * (L.rz + 10.6);
    frame(x, z, 0);
    // face the lake: turn the frame so local -z points to the centre (rot 0..3, the nearest quarter)
    const rot = Math.abs(Math.cos(a)) > Math.abs(Math.sin(a)) ? (Math.cos(a) > 0 ? 1 : 3) : (Math.sin(a) > 0 ? 0 : 2);
    frame(x, z, rot);
    box("dtrim", -1, 0.42, -0.2, 1, 0.5, 0.2, 0x8a6040);
    box("dtrim", -1, 0.5, 0.15, 1, 0.95, 0.25, 0x8a6040);
    for (const lx of [-0.85, 0.85]) box("dmetal", lx - 0.04, 0, -0.2, lx + 0.04, 0.42, 0.2, 0x2a2d33);
    solidL(-1, -0.2, 1, 0.25, 0, 0.5);
    NATURE_STATS.benches++;
  }
  noFrame();
  // trees: a park's worth, clear of the lake, beach, path, pier and the outer roads
  const want = Math.round(((r.x1 - r.x0) * (r.z1 - r.z0)) / 120);
  for (let n = 0, got = 0; n < want * 4 && got < want; n++) {
    const x = r.x0 + 2.5 + rnd() * (r.x1 - r.x0 - 5), z = r.z0 + 2.5 + rnd() * (r.z1 - r.z0 - 5);
    if (L && inLake(L, x, z, 11.5)) continue;
    if (L && x < L.x - L.rx + 14 && x > L.x - L.rx - 12 && Math.abs(z - L.z) < 4) continue;
    addTree(x, z, rr(0.85, 1.35));
    NATURE_STATS.parkTrees++; got++;
  }
}
