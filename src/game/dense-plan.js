// Stage 29 (city density): the one city development plan every part of the stage builds from.
//  - PROFILES: how a kind of street frontage is developed (setback, lot sizes, heights, the building mix). 29.1 has
//    "core" (the outer frontage round Downtown: mid-rises and towers) and "commercial" (Midtown and Northgate: 2 to 4
//    storey shops in connected rows, cafes, corner stores, flats over shops, a few offices). Later parts add theirs
//    (residential, industrial, waterfront) and pick them by district in PROFILE_OF.
//  - ClearMap: a fine raster of what must stay open (every road with its sidewalks and a margin, junction mouths,
//    roundabouts, footpaths, water and the shore, every site with an apron on its door side, heliports, Downtown's
//    blocks, the stage 27 lots with their front yards, every collider already built and the parked cars). New
//    buildings only go where their whole footprint is free; each new building marks itself, so nothing overlaps.
//  - frontage(): walks a road's side and lays out lots along it (each turned to the road, front on the sidewalk),
//    leaving alleys between rows. The result is plain data (type, place, size, angle, seed): the builders draw it.
// Nothing here is random: lot sizes, types and gaps come from hashes of the position, so every player gets the same
// city whatever order things are built in.
import { NET, pointAt } from "./road-net.js";
import { colliders } from "./01-city-layout.js";
import { PARK_SPOTS } from "./parking-spots.js";
import { channelAt, districtAt, hash2 } from "./world-layout.js";
import { landmarkAt, site, siteIds } from "./world-sites.js";
import { LANDMARKS } from "./city-districts.js";

// stage 29 can be left out for a before/after measurement (headless only: DD_DENSE=0 or globalThis.DD_DENSE = false)
export const DENSE_ON = !(globalThis.DD_DENSE === false || (typeof process !== "undefined" && !!process.env && process.env.DD_DENSE === "0"));

// ---- how a frontage is developed ----
// w: lot frontage range, d: depth range, setback: from the sidewalk's outer edge to the lot front, gap: between
// attached units (walls never touch: no z-fighting), alley: [min, max] units between alleys and the alley width,
// mix: [share, type] by the lot's hash; per-type sizes are in TYPES
export const PROFILES = {
  core: { setback: 0.8, gap: 0.5, alley: [2, 3, 5], d: [15, 24], mix: [[0.32, "office"], [0.56, "flats"], [0.74, "shops"], [0.86, "glass"], [1, "corner"]] },
  commercial: { setback: 0.8, gap: 0.45, alley: [2, 4, 4.5], d: [12, 18], mix: [[0.4, "shop"], [0.56, "food"], [0.64, "mart"], [0.84, "flats"], [0.94, "office"], [1, "shop"]] },
  // 29.2: Sunset Heights' houses on their own fenced plots (front garden, driveway to the street, backyard), a
  // footpath between the plots now and then; townhouse rows and small walk-ups on its through streets
  suburb: { setback: 0.6, gap: 0.3, alley: [5, 8, 2.6], d: [18, 27], mix: [[0.78, "home"], [0.9, "homeL"], [1, "home"]] },
  // 29.2: Eastridge (and Sunset's through streets): townhouse rows and 3 to 5 storey walk-ups with front gardens
  apartments: { setback: 0.8, gap: 0.4, alley: [2, 3, 4], d: [15, 22], mix: [[0.5, "walkup"], [1, "townrow"]] },
  // 29.2: Vista Ridge: walled villa plots with a gated drive, on a terrace held up by a stone retaining wall where
  // the ground falls away from the road, a pool terrace on the view side
  luxury: { setback: 1.3, gap: 0.4, alley: [99, 99, 0], d: [20, 36], mix: [[1, "villa"]] },
};
// lot frontage (m) per building type, [min, max]; depth comes from the profile but some types need more
export const TYPES = {
  shop: { w: [9, 14], d: [11, 18], dMin: 7.5 }, food: { w: [10, 14], d: [12, 16], dMin: 9 }, mart: { w: [12, 16], d: [12, 16], dMin: 9 },
  flats: { w: [15, 22], d: [13, 18], dMin: 10 }, office: { w: [16, 22], d: [15, 22], dMin: 12 }, glass: { w: [18, 24], d: [18, 24], dMin: 15 },
  shops: { w: [12, 18], d: [14, 20], dMin: 10 }, corner: { w: [14, 20], d: [14, 20], dMin: 10 }, hotel: { w: [20, 28], d: [16, 22], dMin: 14 },
  garage: { w: [22, 28], d: [18, 24], dMin: 15 }, dealer: { w: [24, 32], d: [20, 28], dMin: 16 }, plaza: { w: [16, 22], d: [12, 18], dMin: 11 },
  // 29.2 (residential): a house on its plot, an L-shaped one, a neighbourhood play park, a narrow house, townhouse rows,
  // walk-ups, villas (wMin: the narrowest a type is drawn, where frontage() would shrink it further)
  home: { w: [13, 17], d: [19, 26], dMin: 17, wMin: 12.5 }, homeL: { w: [15, 19], d: [21, 27], dMin: 19, wMin: 14.5 }, play: { w: [12, 18], d: [12, 16], dMin: 11, wMin: 10 },
  cottage: { w: [11, 12.5], d: [17, 24], dMin: 16, wMin: 10.5 },
  townrow: { w: [18, 26], d: [15, 19], dMin: 14, wMin: 13 }, walkup: { w: [17, 23], d: [17, 22], dMin: 16, wMin: 15 }, villa: { w: [24, 34], d: [27, 36], dMin: 20, wMin: 20 },
};
// which profile a district's frontage gets (29.1 the first three; 29.2 the residential ones; 29.3+ industrial, waterfront ...)
export const PROFILE_OF = { downtown: "core", midtown: "commercial", northgate: "commercial", sunset: "suburb", eastridge: "apartments", vista: "luxury" };

// ---- ground under a point (the world's height grid, as world-build.js reads it) ----
export function groundAt(W, x, z) {
  const T = W.groundGrid, fx = (x - T.x0) / 2, fz = (z - T.z0) / 2, ix = Math.max(0, Math.min(T.nx - 2, Math.floor(fx))), iz = Math.max(0, Math.min(T.nz - 2, Math.floor(fz)));
  const u = fx - ix, v = fz - iz, g = T.g, i = iz * T.nx + ix;
  return (g[i] * (1 - u) + g[i + 1] * u) * (1 - v) + (g[i + T.nx] * (1 - u) + g[i + T.nx + 1] * u) * v;
}

// ---- turned rectangles ----
// a rectangle: centre (x, z), w along (cos a, sin a), d along (-sin a, cos a)
export function rectCorners(R, m = 0) {
  const c = Math.cos(R.ang), s = Math.sin(R.ang), hw = R.w / 2 + m, hd = R.d / 2 + m;
  return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([u, v]) => [R.x + u * c - v * s, R.z + u * s + v * c]);
}
// two turned rectangles closer than m (separating axes)
export function rectsNear(A, B, m) {
  for (const R of [A, B]) for (const a of [R.ang, R.ang + Math.PI / 2]) {
    const ux = Math.cos(a), uz = Math.sin(a);
    const ext = (Q) => (Math.abs(Math.cos(Q.ang) * ux + Math.sin(Q.ang) * uz) * Q.w + Math.abs(-Math.sin(Q.ang) * ux + Math.cos(Q.ang) * uz) * Q.d) / 2;
    if (Math.abs((B.x - A.x) * ux + (B.z - A.z) * uz) > ext(A) + ext(B) + m) return false;
  }
  return true;
}

// ---- what must stay open: a raster (0.5 m cells) over an area ----
export const KEEP = { FREE: 0, ROAD: 1, SITE: 2, BUILT: 3, WATER: 4, NEW: 5, OPEN: 6 };
export function markParcels(M, W) {
  for (const p of W.parcels) {
    const R = { x: p.x, z: p.z, w: p.w, d: p.d, ang: p.ang };
    M.rect(R, 1.2, KEEP.BUILT);
    if (p.face) { const fy = { x: p.x + p.face[0] * (p.d / 2 + 3), z: p.z + p.face[1] * (p.d / 2 + 3), w: p.w, d: 6, ang: p.ang }; M.rect(fy, 0, KEEP.BUILT); }
  }
}
// Each scanline shares its polygon crossings. Only segments within the
// eight-metre shore buffer need a distance test, using squared metres.
function shorelineRow(poly, z, outside) {
  const cuts = [], near = [];
  for (let i=0, j=poly.length-1; i<poly.length; j=i++) {
    const [x0,z0] = poly[i], [x1,z1] = poly[j];
    if (z < Math.min(z0,z1)-8 || z > Math.max(z0,z1)+8) continue;
    const dx=x1-x0, dz=z1-z0;
    if ((z0>z) !== (z1>z)) cuts.push(dx*(z-z0)/dz + x0);
    near.push({ x0, dx, dz, y:z-z0, min:Math.min(x0,x1)-8, max:Math.max(x0,x1)+8, len2:dx*dx + dz*dz });
  }
  return x => {
    let wet = outside;
    for (const cut of cuts) if (x < cut) wet = !wet;
    if (wet) return true;
    for (const e of near) {
      if (x < e.min || x > e.max) continue;
      const u = x-e.x0;
      const t = e.len2 ? Math.min(1, Math.max(0, (u*e.dx+e.y*e.dz)/e.len2)) : 0;
      if ((u-t*e.dx)**2 + (e.y-t*e.dz)**2 < 64) return true;
    }
    return false;
  };
}
export function makeClearMap(W, area, cell = 0.5, opt = {}) {
  const { x0, z0, x1, z1 } = area, nx = Math.ceil((x1 - x0) / cell), nz = Math.ceil((z1 - z0) / cell);
  const a = new Uint8Array(nx * nz);
  const M = {
    x0, z0, x1, z1, cell, nx, nz, a,
    idx(x, z) { const i = Math.floor((x - x0) / cell), j = Math.floor((z - z0) / cell); return i < 0 || j < 0 || i >= nx || j >= nz ? -1 : j * nx + i; },
    get(x, z) { const k = this.idx(x, z); return k < 0 ? KEEP.WATER : a[k]; },
    // mark a disc (only free cells are taken: the first reason wins, for the stats)
    disc(x, z, r, v) {
      const i0 = Math.max(0, Math.floor((x - r - x0) / cell)), i1 = Math.min(nx - 1, Math.floor((x + r - x0) / cell));
      const j0 = Math.max(0, Math.floor((z - r - z0) / cell)), j1 = Math.min(nz - 1, Math.floor((z + r - z0) / cell));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const cx = x0 + (i + 0.5) * cell - x, cz = z0 + (j + 0.5) * cell - z;
        if (cx * cx + cz * cz <= r * r && !a[j * nx + i]) a[j * nx + i] = v;
      }
    },
    // every cell a turned rectangle (grown by m) touches: fn(k) per cell; stops early when fn returns true
    cells(R, m, fn) {
      const P = rectCorners(R, m), c = Math.cos(R.ang), s = Math.sin(R.ang), hw = R.w / 2 + m + cell * 0.71, hd = R.d / 2 + m + cell * 0.71;
      const i0 = Math.max(0, Math.floor((Math.min(...P.map((p) => p[0])) - x0) / cell)), i1 = Math.min(nx - 1, Math.floor((Math.max(...P.map((p) => p[0])) - x0) / cell));
      const j0 = Math.max(0, Math.floor((Math.min(...P.map((p) => p[1])) - z0) / cell)), j1 = Math.min(nz - 1, Math.floor((Math.max(...P.map((p) => p[1])) - z0) / cell));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const dx = x0 + (i + 0.5) * cell - R.x, dz = z0 + (j + 0.5) * cell - R.z;
        if (Math.abs(dx * c + dz * s) <= hw && Math.abs(-dx * s + dz * c) <= hd && fn(j * nx + i)) return true;
      }
      return false;
    },
    rect(R, m, v) { this.cells(R, m, (k) => { if (!a[k] || v === KEEP.NEW) a[k] = a[k] || v; return false; }); },
    // a footprint is free when none of its cells is taken (and it lies wholly inside the raster)
    free(R, m = 0) {
      const P = rectCorners(R, m);
      if (P.some(([x, z]) => x < x0 || x > x1 || z < z0 || z > z1)) return false;
      return !this.cells(R, m, (k) => a[k] !== 0);
    },
    box(bx0, bz0, bx1, bz1, v) {
      const i0 = Math.max(0, Math.floor((bx0 - x0) / cell)), i1 = Math.min(nx - 1, Math.floor((bx1 - x0) / cell));
      const j0 = Math.max(0, Math.floor((bz0 - z0) / cell)), j1 = Math.min(nz - 1, Math.floor((bz1 - z0) / cell));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (!a[j * nx + i]) a[j * nx + i] = v;
    },
  };
  const P = W.plan;
  // the sea, the shore (8 m), the lake and the channel's banks
  for (let j = 0; j < nz; j += 4) {
    const z = z0 + (j + 2) * cell;
    const sea = shorelineRow(P.LAND, z, true);
    const lakes = P.LAKES.map(l => shorelineRow(l.poly, z, false));
    for (let i = 0; i < nx; i += 4) {
      const x = x0 + (i + 2) * cell;
      let wet = sea(x);
      for (let k = 0; !wet && k < lakes.length; k++) wet = lakes[k](x);
      const c = !wet && channelAt(x, z, P, 40);
      if (c && c.d < c.C.w / 2 + c.C.bank + 4) wet = true;
      if (wet) for (let b = 0; b < 4 && j + b < nz; b++) a.fill(KEEP.WATER, (j + b) * nx + i, (j + b) * nx + Math.min(nx, i + 4));
    }
  }
  // every road (its sidewalks and a margin), junction mouths, footpaths
  for (const e of NET.edges) {
    const r = e.w / 2 + (e.walk || 0) + (e.walk ? 0 : 3);   // (a lot front stands setback m past the sidewalk; roads with no sidewalk: a 3 m shoulder)
    for (let s = 0; s <= e.len; s += 1) { const p = pointAt(e, s); if (p.x > x0 - r && p.x < x1 + r && p.z > z0 - r && p.z < z1 + r) M.disc(p.x, p.z, r, KEEP.ROAD); }
  }
  for (const n of NET.nodes) {
    if (n.arms.length < 3 && !n.ring && !n.island) continue;
    const r = Math.max(...n.arms.map((m) => NET.edges[m.e].w / 2 + (NET.edges[m.e].walk || 0)), 6) + 3.5;
    M.disc(n.x, n.z, r, KEEP.ROAD);
    if (n.island) M.disc(n.island.x, n.island.z, n.island.r + 6, KEEP.ROAD);
  }
  for (const e of W.edges) if (e.noCars) for (let k = 1; k < e.pts.length; k++) {
    const [ax, az] = e.pts[k - 1], [bx, bz] = e.pts[k], L = Math.hypot(bx - ax, bz - az);
    for (let t = 0; t <= L; t += 1) M.disc(ax + ((bx - ax) * t) / L, az + ((bz - az) * t) / L, e.w / 2 + 1.5, KEEP.ROAD);
  }
  // sites (shops, police, minigames, heliports ...): the footprint, a margin, and an apron on the door side where
  // their cars come and go and their start zones are
  const FACE = { s: [0, 1], n: [0, -1], e: [1, 0], w: [-1, 0] };
  for (const S of W.sites) {
    const m = S.heli ? 8 : 1, ap = S.heli ? 0 : 6, [fx, fz] = FACE[S.face] || [0, 0];
    M.box(S.x - S.w / 2 - m + Math.min(0, fx * ap), S.z - S.d / 2 - m + Math.min(0, fz * ap), S.x + S.w / 2 + m + Math.max(0, fx * ap), S.z + S.d / 2 + m + Math.max(0, fz * ap), KEEP.SITE);
  }
  // R13. The yard, north stand and east ready pad are built after the city.
  // Reserve them now so later profiles using this same map cannot build there.
  M.box(-297, -292, -211, -229, KEEP.SITE);
  // where the game's places are anchored (world-sites.js): minigame starts and markers are set out from these, up to
  // ~17 m off (a landmark's corner spot, the plaza's start 9 m south of its anchor) with a start zone round them
  for (const id of siteIds()) { const p = site(id); M.disc(p.x, p.z, 18, KEEP.SITE); }
  for (const k of Object.keys(LANDMARKS)) { const p = landmarkAt(k); M.disc(p.x, p.z, 23, KEEP.SITE); }
  // the run out of Ayan Autos where every game starts: your car stands by its east side facing +z with open ground
  // ahead (check:vehsound floors it from there); kept open 80 m on
  const G = W.sites.find((S) => S.id === "garage");
  if (G) M.box(G.x + G.w / 2 - 2, G.z - 10, G.x + G.w / 2 + 8, G.z + 80, KEEP.SITE);
  // Downtown's blocks (whole designs, or the triangles Harbor Boulevard leaves: 29.1 dresses those itself)
  for (const B of W.blocks) {
    const xs = B.poly.map((p) => p[0]), zs = B.poly.map((p) => p[1]);
    M.box(Math.min(...xs) - 1, Math.min(...zs) - 1, Math.max(...xs) + 1, Math.max(...zs) + 1, KEEP.SITE);
  }
  // stage 27's lots: the building, 1.2 m round it and its front yard to the road (opt.parcels false: left out, for
  // 29.2, which plans the plots round them on the raster without them and marks them itself: markParcels)
  if (opt.parcels !== false) markParcels(M, W);
  // everything solid built so far (walls, posts, trees, parked cars, lamps ...) with a metre round it
  for (const c of colliders) {
    if (c.off || (c.y0 || 0) > 3 || c.h < 0.2) continue;
    if (c.x1 < x0 || c.x0 > x1 || c.z1 < z0 || c.z0 > z1) continue;
    M.box(c.x0 - 0.9, c.z0 - 0.9, c.x1 + 0.9, c.z1 + 0.9, KEEP.BUILT);
  }
  for (const s of PARK_SPOTS) M.disc(s.x, s.z, 4, KEEP.BUILT);
  return M;
}

// ---- frontage: lots along one side of a road ----
// side: +1 = the right of travel from end a to b, -1 the left. pick(k, s, x, z) -> { type, w, d } or null for the
// unit about to start at arc length s (k counts units placed on this side so far). Returns the placed lots.
const _p = { x: 0, z: 0, tx: 0, tz: 1 }, _q = { x: 0, z: 0, tx: 0, tz: 1 }, _m = { x: 0, z: 0, tx: 0, tz: 1 };
export function frontage(M, e, side, prof, pick, accept = () => true, out = []) {
  const off = e.w / 2 + (e.walk || 0) + prof.setback;
  const trim = (id) => { const n = NET.nodes[id]; return n.arms.length > 2 || n.ring ? Math.max(...n.arms.map((m) => NET.edges[m.e].w / 2 + (NET.edges[m.e].walk || 0))) + 4 : 2; };
  let s = trim(e.a) + 1 + hash2(e.id, side, 3) * 3, k = 0, run = 0, runMax = Math.round(prof.alley[0] + (prof.alley[1] - prof.alley[0]) * hash2(e.id, side, 4));
  const end = e.len - trim(e.b);
  while (s < end - 6) {
    // pick may offer several buildings for this spot (a special one first, then an ordinary one): the first that fits
    const wants = [].concat(pick(k, s) || []);
    if (!wants.length) { s += 2; continue; }
    let placed = null;
    const lotAt = (want, w, d) => {
      const a = pointAt(e, s, _p), b = pointAt(e, s + w, _q);
      let tx = b.x - a.x, tz = b.z - a.z; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      const nx = -tz * side, nz = tx * side;   // away from the road on this side
      const cx = (a.x + b.x) / 2, cz = (a.z + b.z) / 2, mid = pointAt(e, s + w / 2, _m);
      // the front sits off the road where the road is nearest the lot (the inside of a bend comes closer mid-lot)
      const fo = off + Math.max(0, (mid.x - cx) * nx + (mid.z - cz) * nz);
      return { x: cx + nx * (fo + d / 2), z: cz + nz * (fo + d / 2), w, d, ang: Math.atan2(nx, -nz), face: [-nx, -nz] };   // ang: local +z (the front) toward the road, as world-build.js turns its lots
    };
    const fits = (R, want) => M.free(R, 0.25) && !out.some((o) => Math.abs(o.x - R.x) < 60 && Math.abs(o.z - R.z) < 60 && rectsNear(o, R, prof.gap));
    for (const want of wants) for (const fw of [1, 0.8, 0.65]) {
      if (placed) break;
      const w = want.w * fw, dMin = TYPES[want.type]?.dMin || 8;
      if (w < (TYPES[want.type]?.wMin || 7) || s + w > end) continue;   // (wMin: a type that cannot be drawn narrower)
      // the shallowest lot first (it must fit and pass), then the deepest that still fits, up to the type's depth
      const R0 = lotAt(want, w, dMin);
      if (!accept(R0, want) || !fits(R0, want)) continue;
      let lo = dMin, hi = Math.max(dMin, want.d);
      if (fits(lotAt(want, w, hi), want)) lo = hi;
      else while (hi - lo > 0.75) { const m = (lo + hi) / 2; if (fits(lotAt(want, w, m), want)) lo = m; else hi = m; }
      let R = lotAt(want, w, Math.floor(lo * 2) / 2);
      if (R.d > dMin && !accept(R, want)) R = R0;
      placed = { ...want, ...R, e: e.id, side, s };
    }
    if (!placed) { s += 2; run = 0; continue; }
    M.rect(placed, 0.2, KEEP.NEW);
    out.push(placed);
    k++; run++;
    s += placed.w + prof.gap;
    // an alley after a row of attached units: a gap through to the back, kept open
    if (run >= runMax && s < end - 20) {
      const aw = prof.alley[2];
      pointAt(e, s, _p); pointAt(e, s + aw, _q);
      let tx = _q.x - _p.x, tz = _q.z - _p.z; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      const nx = -tz * side, nz = tx * side, depth = 26;
      const A = { x: _p.x + tx * (aw / 2) + nx * (off + depth / 2), z: _p.z + tz * (aw / 2) + nz * (off + depth / 2), w: aw, d: depth, ang: Math.atan2(nx, -nz), alley: true, e: e.id, side, s };
      M.rect(A, 0, KEEP.OPEN);
      out.push(A);
      s += aw; run = 0;
      runMax = Math.round(prof.alley[0] + (prof.alley[1] - prof.alley[0]) * hash2(e.id * 7 + side, s, 5));
    }
  }
  return out;
}
// a lot's type and size from the profile's mix, by the hash of where it starts
export function pickFromMix(prof, h1, h2, h3) {
  let type = prof.mix[prof.mix.length - 1][1];
  for (const [p, t] of prof.mix) if (h1 < p) { type = t; break; }
  const T = TYPES[type];
  return { type, w: T.w[0] + (T.w[1] - T.w[0]) * h2, d: Math.min(prof.d[1], Math.max(prof.d[0], T.d[0] + (T.d[1] - T.d[0]) * h3)), dMin: type === "flats" || type === "office" ? 12 : 9 };
}
export { districtAt, hash2 };
