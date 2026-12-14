// Drawing the road sections of stage 27 (road-net.js): the curved road surfaces with their lane and edge lines and
// curbs, ground over the grid roads a section dropped, and the section's own houses, trees and lamps, placed around
// the roads (houses face their nearest road). Called once from 02-city-build.js while the city is built.
import * as THREE from "three";
import { BLOCK, ROAD, addTree, buildings, bx0, sideMat, SLAB_COL } from "./01-city-layout.js";
import { frame, noFrame, setChunkAt } from "./city-kit.js";
import * as D from "./city-designs.js";
import { groundDecal } from "./ground-order.js";
import { PARK_SPOTS } from "./parking-spots.js";
import { NET, curveDist, nearestRoad, pointAt, sectionRect } from "./road-net.js";
import { terrainAt } from "./terrain.js";
import { dressHill, dressPark } from "./nature.js";

export const ROAD_Y = 0.025, PAINT_Y = 0.035, CURB_Y = 0.04;
// depth order (ground-order.js): the curved asphalt sits over the filler sidewalk (2 steps) and the grid asphalt (0)
// but under every paint layer (the grid's paint at 0.031 is 6.8 steps): 4 steps, like the kit ground
const roadMat = (mat) => { mat.polygonOffset = true; mat.polygonOffsetFactor = -2; mat.polygonOffsetUnits = -4; return mat; };
export const SECTION_STATS = { houses: 0, trees: 0, lamps: 0, lots: 0 };
export const SECTION_LAMPS = [];   // [x, z] street lamps along the section roads (02-city-build.js adds them to its lamps)
// the section's own random numbers (never the city's, so the rest of the city stays as it was)
let s = 27010;
const srnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;

// a flat strip along a polyline: from lateral offset l0 to l1 (metres right of the a->b direction), at height y
function stripGeo(pts, l0, l1, y, dash = 0, gap = 0) {
  const P = [], I = [];
  const n = pts.length;
  const nrm = (k) => {
    const a = pts[Math.max(0, k - 1)], b = pts[Math.min(n - 1, k + 1)];
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
    return [-dz / l, dx / l];   // right of travel a->b: (-tz, tx)
  };
  if (!dash) {
    for (let k = 0; k < n; k++) {
      const [rx, rz] = nrm(k);
      const ax = pts[k][0] + rx * l0, az = pts[k][1] + rz * l0, bx = pts[k][0] + rx * l1, bz = pts[k][1] + rz * l1;
      P.push(ax, y + terrainAt(ax, az), az, bx, y + terrainAt(bx, bz), bz);   // on a hill (stage 27.3), on its ground
      if (k) { const b = (k - 1) * 2; I.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
    }
  } else {
    // dashes: walk the polyline, a dash every dash+gap metres
    const cum = [0];
    for (let k = 1; k < n; k++) cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
    const e = { pts, cum, len: cum[n - 1] };
    for (let t = gap; t + dash < e.len - gap; t += dash + gap) {
      const a = pointAt(e, t), b = pointAt(e, t + dash), base = P.length / 3;
      for (const q of [a, b]) {
        const rx = -q.tz, rz = q.tx, ax = q.x + rx * l0, az = q.z + rz * l0, bx = q.x + rx * l1, bz = q.z + rz * l1;
        P.push(ax, y + terrainAt(ax, az), az, bx, y + terrainAt(bx, bz), bz);
      }
      I.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  g.setIndex(I);
  // faces must point up: fix the winding by the first triangle's normal
  g.computeVertexNormals();
  const nrmA = g.getAttribute("normal");
  if (nrmA.count && nrmA.getY(0) < 0) { for (let k = 0; k < I.length; k += 3) { const t = I[k + 1]; I[k + 1] = I[k + 2]; I[k + 2] = t; } g.setIndex(I); g.computeVertexNormals(); }
  return g;
}
function merge(geos) {
  const P = [], I = [];
  for (const g of geos) {
    const base = P.length / 3, p = g.getAttribute("position").array, idx = g.getIndex().array;
    for (const v of p) P.push(v);
    for (const i of idx) I.push(i + base);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  g.setIndex(I); g.computeVertexNormals();
  return g;
}
function disc(x, z, r, y) {
  const P = [x, y + terrainAt(x, z), z], I = [], n = 28;
  for (let k = 0; k <= n; k++) {
    const a = (k / n) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z - Math.sin(a) * r;
    P.push(px, y + terrainAt(px, pz), pz);
    if (k) I.push(0, k, k + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
  return g;
}

// call from 02-city-build.js: road surfaces, filler ground, houses, trees, lamp spots (SECTION_LAMPS)
export function drawSections(scene) {
  if (!NET.sections.length) return;
  s = 27010; SECTION_LAMPS.length = 0;
  for (const k in SECTION_STATS) SECTION_STATS[k] = 0;
  const curves = NET.edges.filter((e) => e.kind === "curve");
  // 1. ground over the dropped grid strips (the section's blocks keep their own slabs)
  const fill = [], fillPark = [];
  for (const S of NET.sections) {
    if (S.hill) continue;   // a hill's own ground mesh covers its whole rectangle (nature.js)
    const bi0 = Math.min(...S.blocks.map((b) => b[0])), bi1 = Math.max(...S.blocks.map((b) => b[0]));
    const bj0 = Math.min(...S.blocks.map((b) => b[1])), bj1 = Math.max(...S.blocks.map((b) => b[1]));
    // cells of the section rectangle: blocks (skipped), strips between blocks, and the squares where strips cross
    const xs = [], zs = [];
    for (let bi = bi0; bi <= bi1; bi++) { xs.push([bx0(bi), bx0(bi) + BLOCK, "b"]); if (bi < bi1) xs.push([bx0(bi) + BLOCK, bx0(bi + 1), "s"]); }
    for (let bj = bj0; bj <= bj1; bj++) { zs.push([bx0(bj), bx0(bj) + BLOCK, "b"]); if (bj < bj1) zs.push([bx0(bj) + BLOCK, bx0(bj + 1), "s"]); }
    for (const [x0, x1, kx] of xs) for (const [z0, z1, kz] of zs) {
      if (kx === "b" && kz === "b") continue;
      const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0.02, (z0 + z1) / 2);
      (S.park ? fillPark : fill).push(g);
    }
  }
  if (fillPark.length) {
    const m = new THREE.Mesh(merge(fillPark), sideMat.clone());
    m.material.color.setHex(SLAB_COL.park);
    m.receiveShadow = true;
    m.userData.groundLayer = "sidewalk";
    scene.add(m);
  }
  if (fill.length) {
    const g = merge(fill);
    const m = new THREE.Mesh(g, sideMat.clone());
    m.material.color.setHex(SLAB_COL.suburb);
    m.receiveShadow = true;
    m.userData.groundLayer = "sidewalk";
    scene.add(m);
  }
  // 2. road surfaces: a ribbon per curved road, a round patch at each new junction
  const asph = roadMat(new THREE.MeshStandardMaterial({ color: 0x3b3e50, roughness: 1 }));
  const roadG = curves.map((e) => stripGeo(e.pts, -ROAD / 2, ROAD / 2, ROAD_Y));
  for (const n of NET.nodes) if (n.gi < 0) roadG.push(disc(n.x, n.z, ROAD / 2 + 0.6, ROAD_Y));
  const road = new THREE.Mesh(merge(roadG), asph);
  road.receiveShadow = true;
  road.userData.groundLayer = "road surface";
  scene.add(road);
  // 3. paint: centre dashes, edge lines; curbs just outside the edges
  const paint = groundDecal(new THREE.MeshBasicMaterial({ color: 0xe9e2cf, transparent: true, opacity: 0.75 }), PAINT_Y);
  const pg = [];
  for (const e of curves) {
    const trim = (k) => e.pts.filter((p, i) => { const c = e.cum[i]; return c > k && c < e.len - k; });
    const mid = trim(ROAD / 2 + 2);
    if (mid.length > 1) {
      if (!e.loop) pg.push(stripGeo(mid, -0.17, 0.17, PAINT_Y, 2.6, 3.9));   // a turning circle has no centre line
      pg.push(stripGeo(mid, ROAD / 2 - 0.55, ROAD / 2 - 0.35, PAINT_Y), stripGeo(mid, -ROAD / 2 + 0.35, -ROAD / 2 + 0.55, PAINT_Y));
    }
  }
  if (pg.length) { const m = new THREE.Mesh(merge(pg), paint); m.userData.groundLayer = "road paint"; scene.add(m); }
  const curbMat = groundDecal(new THREE.MeshStandardMaterial({ color: 0xa9a59c, roughness: 0.9 }), CURB_Y);
  const cg = [];
  for (const e of curves) {
    const out = e.pts.filter((p, i) => e.cum[i] > ROAD / 2 + 1 && e.cum[i] < e.len - ROAD / 2 - 1);
    if (out.length > 1) cg.push(stripGeo(out, ROAD / 2, ROAD / 2 + 0.45, CURB_Y), stripGeo(out, -ROAD / 2 - 0.45, -ROAD / 2, CURB_Y));
  }
  // a cul-de-sac's turning circle: a round island in the middle with a curb ring and a tree
  const isl = [];
  for (const e of curves) if (e.loop && e.loop.r - ROAD / 2 > 0.8) {
    isl.push(disc(e.loop.x, e.loop.z, e.loop.r - ROAD / 2, CURB_Y));
    addTree(e.loop.x, e.loop.z, 0.8);
    SECTION_STATS.trees++;
  }
  if (isl.length) { const m = new THREE.Mesh(merge(isl), curbMat); m.userData.groundLayer = "curb"; m.receiveShadow = true; scene.add(m); }
  if (cg.length) { const m = new THREE.Mesh(merge(cg), curbMat); m.userData.groundLayer = "curb"; m.receiveShadow = true; scene.add(m); }
  // 4. houses on lots around the roads, facing their nearest road
  for (const S of NET.sections) {
    // stage 27.3: a hill gets its ground, villas, lookout and trees; a park its lake and trees (nature.js)
    if (S.hill) { dressHill(S, scene); continue; }
    if (S.park) { dressPark(S, scene); continue; }
    const r = sectionRect(S);
    const LOT = 13.5, inset = 3;
    const taken = [];
    const lotClear = (x, z) => {
      if (x - LOT / 2 < r.x0 + inset - 0.01 || x + LOT / 2 > r.x1 - inset + 0.01 || z - LOT / 2 < r.z0 + inset - 0.01 || z + LOT / 2 > r.z1 - inset + 0.01) return false;
      if (taken.some(([lx, lz]) => Math.abs(lx - x) < LOT + 1.2 && Math.abs(lz - z) < LOT + 1.2)) return false;
      // the whole lot (a 5 x 5 sample of it) must stay 2 m clear of the curved roads' edges: room for the sidewalk
      for (const fx of [-0.5, -0.25, 0, 0.25, 0.5]) for (const fz of [-0.5, -0.25, 0, 0.25, 0.5])
        if (curveDist(x + fx * LOT, z + fz * LOT, ROAD) < ROAD / 2 + 2) return false;
      return true;
    };
    const build = (x, z) => {
      SECTION_STATS.lots++;
      if (srnd() < 0.12) { taken.push([x, z, false]); return; }   // left open: a garden gap between houses
      // face the nearest road (a curve or the section's outer grid roads)
      const q = nearestRoad(x, z, 60);
      const dx = q ? q.x - x : 0, dz = q ? q.z - z : 1;
      const rq = Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 1 : 3) : (dz > 0 ? 0 : 2);
      D.designCtx(srnd, "suburb", buildings);
      setChunkAt(x, z);
      frame(x, z, rq);
      const ps0 = PARK_SPOTS.length;
      if (srnd() < 0.78) D.house({ w: LOT, d: LOT }); else D.modernHouse({ w: LOT, d: LOT });
      noFrame();
      dropSpotsOnRoads(ps0);
      SECTION_STATS.houses++;
      taken.push([x, z, true]);
    };
    // first along the section's own streets, both sides, at varied distances back from the curb, so the houses line
    // the curves; then the rest of the ground on a loose grid, with open gaps
    for (const id of S.edges) {
      const e = NET.edges[id];
      for (const side of [1, -1]) for (let t = 8; t < e.len - 4; t += 4 + srnd() * 3) {
        // how far a square lot reaches toward a road at this angle (further on a diagonal: its corner)
        const p = pointAt(e, t), reach = (LOT / 2) * (Math.abs(p.tx) + Math.abs(p.tz)), back = ROAD / 2 + 2.3 + reach + srnd() * 3;
        const x = p.x - p.tz * side * back, z = p.z + p.tx * side * back;
        if (lotClear(x, z)) build(x, z);
      }
    }
    for (let x = r.x0 + inset + LOT / 2; x <= r.x1 - inset - LOT / 2 + 0.01; x += LOT + 1.2)
      for (let z = r.z0 + inset + LOT / 2; z <= r.z1 - inset - LOT / 2 + 0.01; z += LOT + 1.2)
        if (lotClear(x, z)) { if (srnd() < 0.15) taken.push([x, z, false]); else build(x, z); }
    // 5. trees: loose groups in the open ground (not on roads, lots or too near the outer roads)
    // about one tree per 250 m2 of the section, the same density as the first section's 26
    const want = Math.round(((r.x1 - r.x0) * (r.z1 - r.z0)) / 250);
    for (let k = 0, got = 0; k < want * 3 && got < want; k++) {
      const x = r.x0 + 2 + srnd() * (r.x1 - r.x0 - 4), z = r.z0 + 2 + srnd() * (r.z1 - r.z0 - 4);
      if (curveDist(x, z, ROAD) < ROAD / 2 + 2) continue;
      if (taken.some(([lx, lz, h]) => h && Math.abs(lx - x) < LOT / 2 + 1 && Math.abs(lz - z) < LOT / 2 + 1)) continue;
      addTree(x, z, 0.85 + srnd() * 0.5);
      SECTION_STATS.trees++; got++;
    }
    // 6. lamps along the curved roads, alternating sides
    let side = 1;
    for (const id of S.edges) {
      const e = NET.edges[id];
      for (let t = 12; t < e.len - 10; t += 24) {
        const p = pointAt(e, t), lx = p.x - p.tz * side * (ROAD / 2 + 0.9), lz = p.z + p.tx * side * (ROAD / 2 + 0.9);
        if (curveDist(lx, lz, ROAD) < ROAD / 2 + 0.5) continue;
        if (taken.some(([x, z, h]) => h && Math.abs(x - lx) < LOT / 2 + 0.3 && Math.abs(z - lz) < LOT / 2 + 0.3)) continue;
        SECTION_LAMPS.push([lx, lz]);
        SECTION_STATS.lamps++;
        side = -side;
      }
    }
  }
}

// a house's driveway car (city-designs.js lotCar: a parked-car spot with a collider) can poke out of its lot; one
// that reaches a curved road or its curb is left out (collider off, spot removed, ids kept in list order)
function dropSpotsOnRoads(from) {
  for (let k = PARK_SPOTS.length - 1; k >= from; k--) {
    const sp = PARK_SPOTS[k], c = sp.c;
    const hit = c ? [[c.x0, c.z0], [c.x1, c.z0], [c.x0, c.z1], [c.x1, c.z1], [sp.x, sp.z]].some(([x, z]) => curveDist(x, z, ROAD) < ROAD / 2 + 0.6)
      : curveDist(sp.x, sp.z, ROAD) < ROAD / 2 + 3;
    if (!hit) continue;
    if (c) c.off = true;
    PARK_SPOTS.splice(k, 1);
  }
  for (let k = from; k < PARK_SPOTS.length; k++) PARK_SPOTS[k].id = k;
}
