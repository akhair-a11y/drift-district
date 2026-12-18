// Stage 28.1: the bridges of the new map. A road or path that crosses water (world-plan.js bridge: true) is held
// over it by world-layout.js (bridgeProfile: a deck BRIDGE.CLEAR over the sea level, gentle approach grades) and the
// ground under its spans is left as water (world-net.js). This file builds what you see and stand on there:
//  - decks (decks.js) over every span piece, so cars, people and helicopters stand on the bridge while boats and
//    swimmers pass under it (the deck's solid is only BRIDGE.DECK thick);
//  - the deck slab, a parapet with a rail each side (with thin colliders that only reach the deck's height band),
//    the abutment walls at each end, and on the road bridges two steel tied arches with hangers (no piers in the
//    channel, so boats have the whole width); footbridges get timber decks, posts and slim piers.
// Fixed data only, so every player gets the same bridges. Gate: npm run check:water (bridge section).
import * as THREE from "three";
import { scene } from "./00-scene.js";
import { addCollider, lastCollider } from "./01-city-layout.js";
import { addDeck } from "./decks.js";
import { terrainAt } from "./terrain.js";
import { BRIDGE, SEA_Y } from "./world-plan.js";

export const BRIDGES = [];   // { x, z, top, kind: "road" | "walk", len, name } per span (for checks, the minimap, the GPS)

// ---- geometry helpers: triangles into flat arrays, one mesh per material ----
const P = { deck: [], parapet: [], steel: [], wood: [], rail: [], pier: [] };
function tri(arr, a, b, c) { arr.push(...a, ...b, ...c); }
function quad(arr, a, b, c, d) { tri(arr, a, b, c); tri(arr, a, c, d); }
// a box between two points along a line (a beam): from p to q (centre line of its top), width w, height h
function beam(arr, p, q, w, h) {
  const dx = q[0] - p[0], dz = q[2] - p[2], L = Math.hypot(dx, dz) || 1, nx = (-dz / L) * (w / 2), nz = (dx / L) * (w / 2);
  const c = (o, s, dy) => [o[0] + nx * s, o[1] + dy, o[2] + nz * s];
  const pt = [c(p, -1, 0), c(p, 1, 0), c(q, 1, 0), c(q, -1, 0)], pb = [c(p, -1, -h), c(p, 1, -h), c(q, 1, -h), c(q, -1, -h)];
  quad(arr, pt[0], pt[1], pt[2], pt[3]); quad(arr, pb[3], pb[2], pb[1], pb[0]);
  quad(arr, pt[1], pb[1], pb[2], pt[2]); quad(arr, pt[3], pb[3], pb[0], pt[0]);
}
// an upright post (square), centre (x, z), from y0 to y1
function post(arr, x, z, y0, y1, s) {
  const a = [x - s, y1, z - s], b = [x + s, y1, z - s], c = [x + s, y1, z + s], d = [x - s, y1, z + s];
  const A = [x - s, y0, z - s], B = [x + s, y0, z - s], C = [x + s, y0, z + s], D = [x - s, y0, z + s];
  quad(arr, a, b, c, d); quad(arr, A, B, b, a); quad(arr, B, C, c, b); quad(arr, C, D, d, c); quad(arr, D, A, a, d);
}
function mesh(arr, mat, name) {
  if (!arr.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(arr, 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.castShadow = name !== "bridge rail"; m.receiveShadow = true; m.name = name;
  scene.add(m);
  return m;
}

const LOW_ROOM = 2.1;   // m of headroom under a deck that a car needs (a body is about 1.6 m tall)

// one span: samples [i0 - 1, i1 + 1] of edge e (pts, ys), half width W, kind road | walk
function span(e, i0, i1, kind) {
  const pts = e.pts, ys = e.ys, n = pts.length;
  const a = Math.max(0, i0 - 1), b = Math.min(n - 1, i1 + 1);
  const W = e.w / 2 + (e.walk || 0) + (kind === "walk" ? 0.3 : 0.4), D = BRIDGE.DECK;
  // left/right edge of the deck at sample k (the normal is the mean of its two segments)
  const side = (k, s, dy = 0, off = W) => {
    const p = pts[Math.max(0, k - 1)], q = pts[Math.min(n - 1, k + 1)], tx = q[0] - p[0], tz = q[1] - p[1], L = Math.hypot(tx, tz) || 1;
    return [pts[k][0] - (tz / L) * off * s, ys[k] + dy, pts[k][1] + (tx / L) * off * s];
  };
  const deckArr = kind === "walk" ? P.wood : P.deck;
  for (let k = a + 1; k <= b; k++) {
    const p = pts[k - 1], q = pts[k], ya = ys[k - 1], yb = ys[k];
    // the deck you stand on: an axis-aligned piece over this segment (the axis it runs along climbs)
    const alongX = Math.abs(q[0] - p[0]) > Math.abs(q[1] - p[1]);
    let r;
    if (alongX) {
      const x0 = Math.min(p[0], q[0]), x1 = Math.max(p[0], q[0]), z0 = Math.min(p[1], q[1]) - W, z1 = Math.max(p[1], q[1]) + W;
      addDeck(x0, z0, x1, z1, p[0] < q[0] ? ya : yb, p[0] < q[0] ? yb : ya, true, x0, D).bridge = true;
      r = [x0, x1, z0, z1];
    } else {
      const z0 = Math.min(p[1], q[1]), z1 = Math.max(p[1], q[1]), x0 = Math.min(p[0], q[0]) - W, x1 = Math.max(p[0], q[0]) + W;
      addDeck(x0, z0, x1, z1, p[1] < q[1] ? ya : yb, p[1] < q[1] ? yb : ya, false, z0, D).bridge = true;
      r = [x0, x1, z0, z1];
    }
    // near the banks the ground under the deck rises: where there's no room for a car under it (LOW_ROOM), the side
    // colliders below reach down to the ground, so nothing drives in under the deck's edge and up into it (QA wall
    // hunt: a car pushed in under a parapet ended 1.5 m inside it); a car on the deck is over them, as before
    const under = Math.min(ya, yb) - D;
    let gHi = -1e9, gLo = 1e9;
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 2; j++) {
      const g = terrainAt(r[0] + ((r[1] - r[0]) * i) / 4, r[2] + ((r[3] - r[2]) * j) / 2);
      gHi = Math.max(gHi, g); gLo = Math.min(gLo, g);
    }
    const low = under - Math.max(gHi, SEA_Y) < LOW_ROOM;
    // the slab under the road surface: its sides and underside (the top is the road's own ribbon)
    const offset = kind === "walk" ? 0 : -0.12;
    const L0 = side(k - 1, -1, offset), R0 = side(k - 1, 1, offset), L1 = side(k, -1, offset), R1 = side(k, 1, offset);
    const Lb0 = side(k - 1, -1, -D), Rb0 = side(k - 1, 1, -D), Lb1 = side(k, -1, -D), Rb1 = side(k, 1, -D);
    if (kind === "walk") quad(deckArr, L0, R0, R1, L1);   // a path has no ribbon of its own over the water: the boards
    quad(deckArr, Lb1, Rb1, Rb0, Lb0); quad(deckArr, L0, L1, Lb1, Lb0); quad(deckArr, R1, R0, Rb0, Rb1);
    // the parapets (road) or rails (walk) each side, with a collider in the deck's height band only (down to the ground where it's low)
    for (const s of [-1, 1]) {
      const A = side(k - 1, s, 0, W - 0.15), B = side(k, s, 0, W - 0.15);
      if (kind === "road") {
        beam(P.parapet, [A[0], A[1] + 0.75, A[2]], [B[0], B[1] + 0.75, B[2]], 0.32, 0.87);
        beam(P.rail, [A[0], A[1] + 1.12, A[2]], [B[0], B[1] + 1.12, B[2]], 0.08, 0.08);
      } else {
        beam(P.rail, [A[0], A[1] + 1.05, A[2]], [B[0], B[1] + 1.05, B[2]], 0.07, 0.07);
        beam(P.rail, [A[0], A[1] + 0.55, A[2]], [B[0], B[1] + 0.55, B[2]], 0.05, 0.05);
        post(P.rail, A[0], A[2], A[1] - 0.05, A[1] + 1.05, 0.04);
      }
      const x0 = Math.min(A[0], B[0]) - 0.16, x1 = Math.max(A[0], B[0]) + 0.16, z0 = Math.min(A[2], B[2]) - 0.16, z1 = Math.max(A[2], B[2]) + 0.16;
      addCollider(x0, x1, z0, z1, Math.max(A[1], B[1]) + 1.15, low ? Math.min(gLo, under) - 1 : Math.min(A[1], B[1]) - D);
      lastCollider.city = true; lastCollider.bridge = true;
    }
  }
  // abutments: a wall across each end, from the bed up to the deck
  for (const [k, dir] of [[a, 1], [b, -1]]) {
    const L = side(k, -1, -D), R = side(k, 1, -D), bed = SEA_Y - 5.5;
    const p = pts[Math.max(0, k - 1)], q = pts[Math.min(n - 1, k + 1)], tx = q[0] - p[0], tz = q[1] - p[1], tl = Math.hypot(tx, tz) || 1;
    const fx = (tx / tl) * 1.2 * dir, fz = (tz / tl) * 1.2 * dir;   // 1.2 m thick, toward the span
    const c = (o, y, f) => [o[0] + fx * f, y, o[2] + fz * f];
    const Lt = c(L, L[1], 0), Rt = c(R, R[1], 0), Lf = c(L, L[1], 1), Rf = c(R, R[1], 1);
    if (kind === "walk") quad(deckArr, L, R, side(k, 1), side(k, -1));
    quad(P.pier, c(L, bed, 1), c(R, bed, 1), Rf, Lf);           // the face toward the water
    quad(P.pier, Lf, Rf, Rt, Lt);                                // its top, under the deck
    quad(P.pier, c(L, bed, 0), c(L, bed, 1), Lf, Lt); quad(P.pier, c(R, bed, 1), c(R, bed, 0), Rt, Rf);
  }
  // road bridges: a tied steel arch each side over the span, with hangers; walks: slim piers every ~9 m
  const s0 = e.s ? e.s[a] : 0;
  const len = Math.hypot(pts[b][0] - pts[a][0], pts[b][1] - pts[a][1]);
  if (kind === "road") {
    const rise = Math.min(8, 2.5 + len * 0.12);
    for (const s of [-1, 1]) {
      let prev = null;
      for (let k = a; k <= b; k++) {
        const t = (k - a) / Math.max(1, b - a), E = side(k, s, 0, W + 0.35), y = ys[k] + 1.2 + rise * 4 * t * (1 - t);
        const top = [E[0], y, E[2]];
        if (prev) beam(P.steel, prev, top, 0.5, 0.6);
        if (k > a && k < b && (k - a) % 2 === 0) post(P.steel, E[0], E[2], ys[k] + 0.2, y - 0.4, 0.07);   // a hanger
        prev = top;
      }
      // the tie beam along the deck edge (outside the parapet)
      for (let k = a + 1; k <= b; k++) {
        const A = side(k - 1, s, 0, W + 0.35), B = side(k, s, 0, W + 0.35);
        beam(P.steel, [A[0], A[1] + 0.4, A[2]], [B[0], B[1] + 0.4, B[2]], 0.5, 0.9);
      }
    }
    // cross bracing over the deck at the arch's crown (above every vehicle: 5 m clear)
    const m = Math.round((a + b) / 2), Lc = side(m, -1, 0, W + 0.35), Rc = side(m, 1, 0, W + 0.35), yc = ys[m] + 1.2 + rise - 0.3;
    if (rise > 6) beam(P.steel, [Lc[0], yc, Lc[2]], [Rc[0], yc, Rc[2]], 0.4, 0.4);
  } else {
    for (let k = a + 2; k < b - 1; k += 3) for (const s of [-1, 1]) {
      const E = side(k, s, 0, W - 0.4);
      post(P.pier, E[0], E[2], SEA_Y - 5, ys[k] - D, 0.16);
    }
  }
  const m = Math.round((a + b) / 2);
  BRIDGES.push({ x: pts[m][0], z: pts[m][1], top: ys[m], kind, len: Math.round(len), name: e.name || "", s0 });
}

// every bridge of the new map: NET edges (roads) with bridgeK, and the walks (paths aren't in NET) with bridge spans
export function buildBridges(netEdges, walkEdges) {
  BRIDGES.length = 0;
  for (const k of Object.keys(P)) P[k].length = 0;
  for (const e of netEdges) {
    if (!e.bridgeK) continue;
    for (let i = 0; i < e.bridgeK.length; i++) {
      if (!e.bridgeK[i]) continue;
      let j = i; while (j + 1 < e.bridgeK.length && e.bridgeK[j + 1]) j++;
      span(e, i, j, "road");
      i = j;
    }
  }
  for (const e of walkEdges) for (const [i0, i1] of e.bridge || []) {
    // The island path has no adjoining road ribbon or levelled embankment.
    // Continue the solid deck to dry land, easing both ends into the shore.
    const last = e.pts.length - 1;
    if (e.s[i0] < 10 && e.s[last] - e.s[i1] < 10) {
      const land = k => terrainAt(...e.pts[k]) + 0.025;
      const h0 = land(0), h1 = land(last);
      const ys = e.s.map(s => Math.min(e.deckTop, h0 + 0.115 * s, h1 + 0.115 * (e.s[last] - s)));
      span({ ...e, ys, walk: 0 }, 0, last, "walk");
    } else span({ ...e, ys: e.y, walk: 0 }, i0, i1, "walk");
  }
  mesh(P.deck, new THREE.MeshStandardMaterial({ color: 0x9a968e, roughness: 0.9 }), "bridge deck");
  mesh(P.parapet, new THREE.MeshStandardMaterial({ color: 0xc9c4b8, roughness: 0.85 }), "bridge parapet");
  mesh(P.rail, new THREE.MeshStandardMaterial({ color: 0x5c6670, roughness: 0.5, metalness: 0.6 }), "bridge rail");
  mesh(P.steel, new THREE.MeshStandardMaterial({ color: 0x2f6f8f, roughness: 0.55, metalness: 0.5 }), "bridge arch");
  mesh(P.wood, new THREE.MeshStandardMaterial({ color: 0x8a6a4a, roughness: 0.9 }), "footbridge deck");
  mesh(P.pier, new THREE.MeshStandardMaterial({ color: 0x8e8a80, roughness: 0.95 }), "bridge pier");
}
