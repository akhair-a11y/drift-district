// Stage 29.2 (city density): the residential districts and the luxury hills. Sunset Heights gets houses on their own
// plots along its curved lanes and round its cul-de-sacs (front garden, a driveway from the garage to the street,
// fences or hedges round the plot, a backyard with a patio and sometimes a pool or a shed), townhouse rows and small
// walk-ups on its through streets and a play park on each cul-de-sac; Eastridge gets townhouse rows and walk-ups;
// Vista Ridge gets walled villas with a gated drive, each on a level terrace held up by a stone retaining wall where
// the hill falls away from the road, with a pool terrace on the view side. The stage 27 houses get the same plots
// round them (lawns, the drive and the path on to the sidewalk, fences, a backyard). Every site, place, parking spot, stage 27
// lot (with its front yard) and the deathmatch ground in the west of the ridge stays clear (dense-plan.js
// makeClearMap), and nothing stands on a road, a sidewalk or a junction.
// Laid out by dense-plan.js (keep-clear raster, frontage walker, the suburb / apartments / luxury profiles), drawn
// with the city kit's shared materials (merged into the per-chunk meshes: no new meshes, no lights) and the city's
// apartment design. Called once from world-build.js (buildWorld), right after 29.1.
// Deterministic: sizes, types and looks come from hashes of positions and per-lot seeds (no Math.random), so every
// player gets the same streets. DD_DENSE=0 leaves it out with the rest of stage 29.
import { addCollider, addTree, buildings, colliders, lastCollider } from "./01-city-layout.js";
import { box, cbox, cyl, disc, flat, frameAt, gable, kitLift, kitY, noFrame, setChunkAt, slab, toWorld } from "./city-kit.js";
import * as D from "./city-designs.js";
import { NET, nearestRoad } from "./road-net.js";
import { DENSE } from "./dense-downtown.js";
import { DENSE_ON, KEEP, PROFILES, PROFILE_OF, TYPES, districtAt, frontage, groundAt, hash2, makeClearMap, markParcels, rectCorners, rectsNear } from "./dense-plan.js";
import { workMs } from "./work-clock.js";

// R27. Reserve the original parcels while the plot planner finds room
// for gardens. Only the selected houses change, including on a second boot.
const SUNSET_ROWS = new Set([
  "13,74", "10,95", "9,115",                    // Meridian Avenue
  "-61,72", "-63,96", "-78,118", "-96,135",     // Orchard Court
  "-91,213", "-71,173", "-52,171",              // Sunset Boulevard
]);
export function sunsetRow(p) {
  return DENSE_ON && p.district === "sunset" && p.kind === "house" &&
    SUNSET_ROWS.has(Math.round(p.x) + "," + Math.round(p.z));
}

// what 29.2 built (read by check:dense)
export const RES = { on: DENSE_ON, lots: [], alleys: [], wraps: [], maps: [], trees: 0, stats: null };
// the parts of the map 29.2 develops (one keep-clear raster each)
export const AREAS_292 = [
  { id: "sunset", x0: -350, z0: 50, x1: 40, z1: 272 },
  { id: "eastridge", x0: 222, z0: -212, x1: 386, z1: 42 },
  { id: "vista", x0: -306, z0: -446, x1: 216, z1: -230 },
];
// the deathmatch ground on the ridge's west side (another lane's): nothing of 29.2 within this
export const ARENA_KEEP = { x: -258, z: -264, r: 48 };
const MINE = ["suburb", "apartments", "luxury"];
const TREE_BUDGET = 170;   // the city plants at most 1100 trees (01-city-layout.js); later parts need theirs too
const keySeed = (k) => [...String(k)].reduce((a, c) => (a * 131 + c.charCodeAt(0)) % 2147483647, 7);
const seeded = (s) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
const profileAt = (x, z) => { const Dd = districtAt(x, z), p = Dd && PROFILE_OF[Dd.id]; return MINE.includes(p) ? p : null; };

export function buildResidential292(W) {
  if (!DENSE_ON) return RES;
  const t0 = workMs();
  const lots = [];
  oldGrid();
  for (const A of AREAS_292) {
    const M = makeClearMap(W, A, 0.5, { parcels: false });
    M.disc(ARENA_KEEP.x, ARENA_KEEP.z, ARENA_KEEP.r, KEEP.SITE);
    for (const L of DENSE.lots) M.rect(L, 0.5, KEEP.NEW);   // 29.1's buildings (their colliders are in already)
    const bare = M.a.slice();   // the same without the stage 27 lots: where their plots can grow (wraps below)
    markParcels(M, W);
    RES.maps.push({ area: A, map: M });
    const streets = NET.edges.filter((e) => (e.cls === "st" || e.cls === "av" || e.cls === "ln") && !e.tunnel && e.name !== "BADGE LANE" && (!e.oneway || e.loop) &&
      e.pts.some(([x, z]) => x > A.x0 && x < A.x1 && z > A.z0 && z < A.z1));
    const profAt = (e, side, s) => {   // from a point 18 m off the road on this side
      const i = Math.min(e.pts.length - 2, Math.max(0, Math.round((s / e.len) * (e.pts.length - 1))));
      const p = e.pts[i], q = e.pts[i + 1] || p, tx = q[0] - p[0], tz = q[1] - p[1], l = Math.hypot(tx, tz) || 1;
      return profileAt(p[0] - (tz / l) * side * 18, p[1] + (tx / l) * side * 18);
    };
    const accept = (R, want) => accept0(R, want) === true;
    const accept0 = (R, want) => {   // true, or why not
      const P = rectCorners(R), ys = P.map(([x, z]) => groundAt(W, x, z)), lo = Math.min(...ys), hi = Math.max(...ys);
      if (lo < -0.2) return "wet";
      if (P.some(([x, z]) => x < A.x0 || x > A.x1 || z < A.z0 || z > A.z1)) return "area";
      if ([[R.x, R.z], P[2], P[3]].some(([x, z]) => profileAt(x, z) !== want.prof) || P.some(([x, z]) => !profileAt(x, z) && districtAt(x, z))) return "prof";   // its middle and front in the district, the back at most into open country
      if (Math.hypot(R.x - ARENA_KEEP.x, R.z - ARENA_KEEP.z) < ARENA_KEEP.r + Math.hypot(R.w, R.d) / 2) return "arena";
      if (want.prof !== "luxury") return hi - lo <= (want.prof === "apartments" ? 1.4 : 0.9) || "slope";
      if (Math.abs(ys[2] - ys[3]) > 2.4) return "hill";   // (where the road climbs: a terrace wall at the downhill end of the front)
      if (hi - lo <= 1.2) return true;
      // where the ground falls away from the road: one terrace held up by a retaining wall behind
      // (its terrace is as high as the highest of nine points over it: that must be level with the street at its front)
      const c = Math.cos(R.ang), s = Math.sin(R.ang); let hi9 = hi;
      for (const a of [-0.5, 0, 0.5]) for (const b of [-0.5, 0, 0.5]) { const u = a * R.w, v = b * R.d; hi9 = Math.max(hi9, groundAt(W, R.x + u * c - v * s, R.z + u * s + v * c)); }
      return (hi9 - Math.max(ys[2], ys[3]) <= 0.4 && hi9 - lo <= 10) || "hill";
    };
    const loopEnds = new Set(); for (const e of NET.edges) if (e.loop) { loopEnds.add(e.a); loopEnds.add(e.b); }
    for (const e of streets) for (const side of [1, -1]) {
      const cul = e.loop ? "e" + e.id : e.cls === "ln" && (loopEnds.has(e.a) || loopEnds.has(e.b)) ? "n" + (loopEnds.has(e.a) ? e.a : e.b) : null;   // a cul-de-sac's bulb or its stem
      const played = () => lots.some((q) => q.type === "play" && q.cul && (q.cul === cul || (cul && NET.edges.some((f) => f.loop && "e" + f.id === q.cul && "n" + f.a === cul) || NET.edges.some((f) => f.loop && "e" + f.id === cul && "n" + f.a === q.cul))));
      const pick = (k, s) => {
        const prof = profAt(e, side, s);
        if (!prof) return null;
        const h = (q) => hash2(e.id * 31 + side * 7 + q, Math.round(s), 29);
        let mix = PROFILES[prof].mix;
        if (prof === "suburb" && e.cls === "st") mix = [[0.3, "townrow"], [0.42, "walkup"], [0.85, "home"], [1, "homeL"]];   // the through streets
        let type = mix[mix.length - 1][1];
        for (const [p, t] of mix) if (h(2) < p) { type = t; break; }
        const T = TYPES[type], P = PROFILES[prof];
        const want = { type, prof, w: T.w[0] + (T.w[1] - T.w[0]) * h(3), d: Math.min(P.d[1], T.d[1]), cul };
        const out = [want];
        if (cul && prof === "suburb" && !played()) out.unshift({ ...want, type: "play", w: TYPES.play.w[0] + (TYPES.play.w[1] - TYPES.play.w[0]) * h(6), d: TYPES.play.d[1] });   // a play park on each cul-de-sac
        if (type !== "home" && prof !== "luxury") out.push({ ...want, type: prof === "apartments" ? "townrow" : "home", w: (prof === "apartments" ? 18 : 13) + 3 * h(5), d: prof === "apartments" ? 18 : 24 });
        if (prof === "suburb") out.push({ ...want, type: "cottage", w: TYPES.cottage.w[0] + (TYPES.cottage.w[1] - TYPES.cottage.w[0]) * h(7), d: TYPES.cottage.d[1] });   // a narrow house for a narrow gap
        return out;
      };
      const before = lots.length;
      frontage(M, e, side, PROFILES[profAt(e, side, e.len / 2) || "suburb"], pick, accept, lots);
      for (let i = before; i < lots.length; i++) lots[i].area = A.id;
    }
    // a second row in the suburbs: a house behind the street's own, its drive out to the street between the houses
    // in front (only where that strip is free and the ground level all the way)
    if (A.id === "sunset") for (const back of [30]) for (const e of streets) for (const side of [1, -1]) {
      if (profAt(e, side, e.len / 2) !== "suburb") continue;
      const pickBack = (k, s) => {
        if (profAt(e, side, s) !== "suburb") return null;
        const h = (q) => hash2(e.id * 37 + side * 11 + q, Math.round(s), 41);
        const out = [];
        for (const type of h(2) < 0.55 ? ["home", "cottage"] : ["cottage", "home"]) out.push({ type, prof: "suburb", back: true, w: TYPES[type].w[0] + (TYPES[type].w[1] - TYPES[type].w[0]) * h(3), d: TYPES[type].d[1] - 2 });
        return out;
      };
      const acceptBack = (R, want) => accept(R, want) && !!backDrive(W, M, R, want.w);
      const before = lots.length;
      frontage(M, e, side, { ...PROFILES.suburb, setback: back, gap: 0.6 }, pickBack, acceptBack, lots);
      for (let i = before; i < lots.length; i++) {
        const L = lots[i]; L.area = A.id;
        L.drive = backDrive(W, M, L, L.w);
        if (!L.drive) { lots.splice(i--, 1); continue; }   // (cannot happen: the same front as the lot that passed)
        M.cells(L.drive.rect, 0, (k) => { M.a[k] = M.a[k] || KEEP.NEW; return false; });
      }
    }
    // the stage 27 houses here become plots too: fences, hedges or walls round a garden grown into the free ground
    // beside and behind them, the drive and the path out to the sidewalk
    for (const L of lots) if (L.area === A.id) for (const Q of L.drive ? [L, L.drive.rect] : [L]) M.cells(Q, 0.2, (k) => { bare[k] = bare[k] || KEEP.NEW; return false; });
    planWraps(W, A, M, bare);
  }
  // shared boundaries: where two plots stand side by side, only one of them draws the fence between them
  const rows = new Map();
  for (const L of lots) if (!L.alley) { const k = L.e + ":" + L.side + (L.back ? ":b" : ""); if (!rows.has(k)) rows.set(k, []); rows.get(k).push(L); }
  for (const row of rows.values()) {
    row.sort((a, b) => a.s - b.s);
    for (let i = 1; i < row.length; i++) {
      const a = row[i - 1], b = row[i];
      if (b.s - (a.s + a.w) > 1) continue;
      const dirA = Math.sign((b.x - a.x) * Math.cos(a.ang) + (b.z - a.z) * Math.sin(a.ang));   // b is on a's +x (1) or -x (-1) side
      a.skip = { ...(a.skip || {}), [dirA]: true };
    }
  }
  // draw them
  for (const Q of RES.wraps) {
    if (sunsetRow(Q.p)) {
      Q.type = "townrow";
      Q.entries = [];
      buildLot(W, Q, 0);
    } else drawWrap(W, Q);
  }
  let n = 0;
  for (const L of lots) {
    if (L.alley) { RES.alleys.push(L); continue; }
    buildLot(W, L, n++);
    RES.lots.push(L);
  }
  noFrame();
  // no stage 27 tree stands inside a new plot (they are planted after this, from W.trees)
  for (let i = W.trees.length - 1; i >= 0; i--) {
    const t = W.trees[i];
    if (RES.lots.some((L) => Math.abs(L.x - t.x) < 60 && Math.abs(L.z - t.z) < 60 && (insideRect(L, t.x, t.z, 1.2) || (L.drive && insideRect(L.drive.rect, t.x, t.z, 1.0)))) ||
      RES.wraps.some((Q) => Math.abs(Q.x - t.x) < 40 && Math.abs(Q.z - t.z) < 40 && insideRect(Q, t.x, t.z, 1.0))) W.trees.splice(i, 1);
  }
  RES.stats = { ms: Math.round(workMs() - t0), lots: RES.lots.length, alleys: RES.alleys.length, wraps: RES.wraps.length, trees: RES.trees, byType: RES.lots.reduce((m, L) => ((m[L.type] = (m[L.type] || 0) + 1), m), {}) };
  return RES;
}
// a second-row house's drive: a strip from its garage (single, at one side) straight out to the sidewalk, free of
// everything (other lots, stage 27 lots and their yards, sites) and on ground level with the house; null where none
function backDrive(W, M, R, w) {
  const c = Math.cos(R.ang), s = Math.sin(R.ang), hd = R.d / 2, gu = w / 2 - 0.9 - 1.8;
  const at = (u, v) => [R.x + u * c - v * s, R.z + u * s + v * c];
  const base = rectCorners(R).map(([x, z]) => groundAt(W, x, z));
  for (const u of hash2(R.x, R.z, 43) < 0.5 ? [gu, -gu] : [-gu, gu]) {
    const [fx, fz] = at(u, hd), q = nearestRoad(fx, fz, 60);
    if (!q) continue;
    const e = NET.edges[q.e], len = q.d - e.w / 2 - (e.walk || 0);
    if (len < 4 || len > 40) continue;
    // straight on to the street: the strip's far end must be at the sidewalk
    const [ex, ez] = at(u, hd + len), q2 = nearestRoad(ex, ez, 10);
    if (!q2 || Math.abs(q2.d - NET.edges[q2.e].w / 2 - (NET.edges[q2.e].walk || 0)) > 1.5) continue;
    const [mx, mz] = at(u, hd + 1 + (len - 1.6) / 2), rect = { x: mx, z: mz, w: 3.8, d: len - 1.6, ang: R.ang };   // (from just past the lot's own margin to just short of the sidewalk)
    if (M.cells(rect, 0, (k) => M.a[k] !== KEEP.FREE)) continue;
    const ys = base.slice();
    for (let v = hd; v <= hd + len; v += 2) for (const du of [-1.6, 1.6]) ys.push(groundAt(W, ...at(u + du, v)));
    if (Math.max(...ys) - Math.min(...ys) > 0.3) continue;
    const [cx, cz] = at(u, hd + len / 2);
    return { u, len, rect: { x: cx, z: cz, w: 3.8, d: len, ang: R.ang } };
  }
  return null;
}
function insideRect(R, x, z, m = 0) {
  const c = Math.cos(R.ang), s = Math.sin(R.ang), dx = x - R.x, dz = z - R.z;
  return Math.abs(dx * c + dz * s) <= R.w / 2 + m && Math.abs(-dx * s + dz * c) <= R.d / 2 + m;
}

// ---- one plot: its frame (turned to its street), a terrace on a slope, its design ----
let R = () => 0.5;   // the plot's own seeded numbers while it is drawn (set per plot)
const rr = (a, b) => a + R() * (b - a);
const pick = (a) => a[Math.floor(R() * a.length)];
function buildLot(W, L, n) {
  let ang = L.ang;
  const q4 = Math.round(ang / (Math.PI / 2)) * (Math.PI / 2);
  if (Math.abs(ang - q4) < 0.06 && !L.back) ang = q4;   // nearly square to the axes: built square (no near-flush faces, few colliders; a second-row house keeps the angle its drive was found at)
  L.ang = ang;
  const P = rectCorners(L), ys = P.map(([x, z]) => groundAt(W, x, z));
  const c = Math.cos(ang), s = Math.sin(ang);
  const hgt = (v0, v1) => { const out = []; for (const a of [-0.5, 0, 0.5]) for (const b of [0, 0.5, 1]) { const u = a * L.w, v = v0 + (v1 - v0) * b; out.push(groundAt(W, L.x + u * c - v * s, L.z + u * s + v * c)); } return out; };
  const all = hgt(-L.d / 2, L.d / 2), low = Math.min(...all), y = Math.max(0, low), top = Math.max(...all);
  setChunkAt(L.x, L.z);
  frameAt(L.x, L.z, ang);
  kitLift(y);
  TAN = tanOf(ang); PADW = L.w;
  R = seeded(keySeed("r29:" + L.x.toFixed(1) + "," + L.z.toFixed(1)));
  D.designCtx(R, L.prof === "suburb" || L.prof === "luxury" ? "suburb" : "midtown", buildings);
  const c0 = colliders.length, b0 = buildings.length, t0 = RES.trees;
  const lot = { w: L.w, d: L.d }, o = { skip: L.skip || {}, ext: L.drive ? L.drive.len + 0.05 : PROFILES[L.prof].setback + 0.05, n, drop: 0, cul: L.cul, gs: L.drive && Math.sign(L.drive.u) };
  o.gate = ys[2] > ys[3] + 0.3 ? 1 : ys[3] > ys[2] + 0.3 ? -1 : 0;   // (a villa's gate at the high end of its front)
  {
    // on a slope the plot is a level terrace up to its high side: a stone retaining wall round it, solid
    L.lift = top - y > 0.3 ? top - y : 0;
    PADREACH = top - Math.max(ys[2], ys[3]) <= 0.45;   // (its front at the street's height)
    if (L.lift) { pad(-L.d / 2, L.d / 2, L.lift, L.prof); kitLift(top); }
    L.y = y + L.lift;
    o.drop = L.y - Math.min(ys[0], ys[1]);
  }
  switch (L.type) {
    case "home": case "homeL": case "cottage": home(lot, { ...o, L: L.type === "homeL" }); break;
    case "townrow": o.entries = L.entries; townrow(lot, o); break;
    case "walkup": walkup(lot, o); break;
    case "villa": villa(lot, o); break;
    case "play": play(lot, o); break;
  }
  L.h = o.h || 0;
  L.cols = [c0, colliders.length];
  L.boxes = buildings.length - b0;
  L.nTrees = RES.trees - t0;
  for (let k = c0; k < colliders.length; k++) { colliders[k].dense = true; colliders[k].d292 = true; }
  kitLift(0);
  noFrame();
}

// a level terrace from local z0 to z1, h over the plot's base: stone retaining walls, a capstone band, solid
function pad(z0, z1, h, prof) {
  const hw = PADW / 2;
  box("trim", -hw, -0.25, z0, hw, h, z1, prof === "luxury" ? 0xa99d88 : 0x9a9286);
  box("trim", -hw - 0.08, h - 0.18, z0 - 0.08, hw + 0.08, h, z1 + 0.08, 0xc4b8a2, { top: false, bottom: true });
  const c0 = colliders.length;
  solid(-hw, z0, hw, z1, h, false);
  if (PADREACH) for (let k = c0; k < colliders.length; k++) colliders[k].terrace = true;   // level with the street: walked onto from it
}
let PADW = 0, PADREACH = false;

// ---- pieces (local frame of the plot: x across, z toward the street at +z) ----
const HOUSE = [0xe8dcc4, 0xd8c8a8, 0xc8d4d0, 0xe4c8b0, 0xb8c8b0, 0xf0e8d8, 0xd0b8a0, 0xc0ccd8, 0xe8d0c0, 0xd6c2a0, 0xa8b8c4, 0xe0d0b8];
const ROOF = [0x7a3b2e, 0x4a4d55, 0x5e3a2a, 0x3b4048, 0x8a4a35, 0x5a5048, 0x6a4030, 0x2f3540];
const LAWN = [0x4f7a3a, 0x5a8644, 0x58803c, 0x52803e];
const HEDGE = [0x3c6a30, 0x46783a, 0x355e2c];
const WOOD = [0x8a6a4a, 0x7a5a3e, 0x9a7a58, 0x6e5440];
const FLOWERS = [0x9a3a4a, 0x7a4a8a, 0xc89a2a, 0xb84a2a, 0xd8d0e0];
// a solid strip (fence, hedge, wall): in a turned frame cut into ~1 m pieces so each piece's box hugs what is drawn
// Colliders are world boxes: a turned rectangle is covered by a staircase of boxes, one per band across its longer
// world extent, each as wide as the rectangle is in its band; the bands are as deep as keeps every box within 0.3 m of
// what is drawn (one box when the frame is square to the axes, a few long ones when it is nearly so)
let TAN = 0;   // |tan| of the frame's angle off the nearest axis, set per plot
const tanOf = (ang) => Math.abs(Math.tan(ang - Math.round(ang / (Math.PI / 2)) * (Math.PI / 2)));
function solid(x0, z0, x1, z1, h, map = true) {
  if (x1 - x0 < 0.05 || z1 - z0 < 0.05) return;
  const top = h + kitY();
  if (map) {
    const P = [toWorld(x0, z0), toWorld(x1, z0), toWorld(x1, z1), toWorld(x0, z1)], xs = P.map((q) => q[0]), zs = P.map((q) => q[1]);
    buildings.push({ x: (Math.min(...xs) + Math.max(...xs)) / 2, z: (Math.min(...zs) + Math.max(...zs)) / 2, w: Math.max(...xs) - Math.min(...xs), d: Math.max(...zs) - Math.min(...zs), h: top, zone: "suburb", kit: true });
  }
  for (const [lo, hi, za, zb] of boxesOf(x0, z0, x1, z1)) { addCollider(lo, hi, za, zb, top); lastCollider.city = true; }
}
// the world boxes that cover a local rectangle: sliced across its longer world extent, each slice poking out at most
// about 0.3 m past what is drawn
function boxesOf(x0, z0, x1, z1) {
  let P = [toWorld(x0, z0), toWorld(x1, z0), toWorld(x1, z1), toWorld(x0, z1)];
  const xs = P.map((q) => q[0]), zs0 = P.map((q) => q[1]);
  const flip = Math.max(...xs) - Math.min(...xs) > Math.max(...zs0) - Math.min(...zs0);   // longer in x: slice along x
  if (flip) P = P.map(([x, z]) => [z, x]);
  const zs = P.map((q) => q[1]), zlo = Math.min(...zs), zhi = Math.max(...zs), out = [];
  const n = TAN < 1e-3 ? 1 : Math.max(1, Math.ceil((zhi - zlo) / Math.max(0.4, 0.3 / TAN)));
  for (let k = 0; k < n; k++) {
    const za = zlo + ((zhi - zlo) * k) / n, zb = zlo + ((zhi - zlo) * (k + 1)) / n;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < 4; i++) {
      const [ax, az] = P[i], [bx, bz] = P[(i + 1) % 4];
      if (az >= za - 1e-9 && az <= zb + 1e-9) { lo = Math.min(lo, ax); hi = Math.max(hi, ax); }
      for (const zc of [za, zb]) if ((az - zc) * (bz - zc) < 0) { const x = ax + ((bx - ax) * (zc - az)) / (bz - az); lo = Math.min(lo, x); hi = Math.max(hi, x); }
    }
    if (hi - lo >= 1e-3) out.push(flip ? [za, zb, lo, hi] : [lo, hi, za, zb]);
  }
  return out;
}
// what stood before 29.2 (the stage 27 houses and their fences, street furniture): a piece of fence or a tree whose
// collider would reach into one of those, or onto a road or a sidewalk, is left out (drawn and solid alike)
let OLD = null;
const OG = 8;
function oldGrid() {
  OLD = new Map();
  for (const c of colliders) {
    if (c.dense || c.off || (c.y0 || 0) >= 3 || c.h <= 0.2) continue;
    for (let gx = Math.floor(c.x0 / OG); gx <= Math.floor(c.x1 / OG); gx++) for (let gz = Math.floor(c.z0 / OG); gz <= Math.floor(c.z1 / OG); gz++) { const k = gx * 4099 + gz; let a = OLD.get(k); if (!a) OLD.set(k, (a = [])); a.push(c); }
  }
}
function clash(lo, hi, za, zb) {
  for (let gx = Math.floor(lo / OG); gx <= Math.floor(hi / OG); gx++) for (let gz = Math.floor(za / OG); gz <= Math.floor(zb / OG); gz++) for (const o of OLD.get(gx * 4099 + gz) || []) {
    if (Math.min(hi, o.x1) - Math.max(lo, o.x0) > -0.05 && Math.min(zb, o.z1) - Math.max(za, o.z0) > -0.05) return true;
  }
  for (let x = lo; x <= hi + 1e-6; x += Math.max(0.5, (hi - lo) / 6)) for (let z = za; z <= zb + 1e-6; z += Math.max(0.5, (zb - za) / 6)) {
    const r = nearestRoad(x, z, 30);
    if (r && r.d < NET.edges[r.e].w / 2 + (NET.edges[r.e].walk || 0) + 0.3) return true;
  }
  return false;
}
const clashLocal = (x0, z0, x1, z1) => boxesOf(x0, z0, x1, z1).some((b) => clash(...b));
const strip = (x0, z0, x1, z1, h) => solid(x0, z0, x1, z1, h, false);
// a boundary along local x (at z0..z1) or along local z, of a style, with gaps ([a, b] along its length)
const STYLE = {
  picket: { h: 0.95, t: 0.07, col: 0xf2efe8 }, hedge: { h: 0.9, t: 0.7 }, wall: { h: 0.7, t: 0.32, col: 0xc8bca8 },
  wood: { h: 1.8, t: 0.08 }, tallhedge: { h: 1.7, t: 0.8 }, stucco: { h: 1.75, t: 0.3 }, rail: { h: 1.05, t: 0.06 },
};
function boundary(style, alongX, at, a0, a1, gaps = [], o = {}) {
  const S = STYLE[style], h = o.h ?? S.h, t = S.t, col = o.col ?? S.col ?? (style.includes("hedge") ? pick(HEDGE) : pick(WOOD));
  const cut = [[a0, a1]];
  for (const [g0, g1] of gaps) for (let i = cut.length - 1; i >= 0; i--) {
    const [c0, c1] = cut[i];
    if (g1 <= c0 || g0 >= c1) continue;
    cut.splice(i, 1, ...[[c0, g0], [g1, c1]].filter(([p, q]) => q - p > 0.3));
  }
  // in pieces of about 2.4 m: a piece that would clash with what was there (clashLocal) is left out
  const runs = [];
  for (const [p, q] of cut) {
    const n = Math.max(1, Math.ceil((q - p) / 2.4));
    let r0 = null, ps = [];
    for (let i = 0; i <= n; i++) {
      const a = p + ((q - p) * i) / n, b = p + ((q - p) * (i + 1)) / n;
      const ok = i < n && !clashLocal(...(alongX ? [a, at - t / 2, b, at + t / 2] : [at - t / 2, a, at + t / 2, b]));
      if (ok) { if (r0 === null) r0 = a; ps.push([a, b]); }
      else if (r0 !== null) { if (a - r0 > 0.3) runs.push([r0, a, ps]); r0 = null; ps = []; }
    }
  }
  for (const [p, q, ps0] of runs) {
    const whole = alongX ? [p, at - t / 2, q, at + t / 2] : [at - t / 2, p, at + t / 2, q];
    const ps = clashLocal(...whole) ? ps0 : [[p, q]];   // one run solid as a whole where that is clear too
    const [x0, z0, x1, z1] = alongX ? [p, at - t / 2, q, at + t / 2] : [at - t / 2, p, at + t / 2, q];
    if (style === "rail") {   // a glass balustrade with a metal top rail
      box("dglass", x0, 0.05, z0, x1, h - 0.06, z1, 0x5a7a8a, { top: false });
      box("dmetal", x0 - 0.02, h - 0.06, z0 - 0.02, x1 + 0.02, h, z1 + 0.02, 0x2a2d33);
    } else if (style === "picket" || style === "wood") {   // boards and a top rail
      box("dtrim", x0, 0, z0, x1, h - 0.08, z1, col);
      box("dtrim", x0 - (alongX ? 0 : 0.02), h - 0.08, z0 - (alongX ? 0.02 : 0), x1 + (alongX ? 0 : 0.02), h, z1 + (alongX ? 0.02 : 0), style === "picket" ? 0xffffff : 0x5a4430);
    } else if (style === "wall" || style === "stucco") {   // a wall with a capstone
      box("trim", x0, 0, z0, x1, h - 0.07, z1, col, { top: false });
      box("trim", x0 - (alongX ? 0 : 0.04), h - 0.07, z0 - (alongX ? 0.04 : 0), x1 + (alongX ? 0 : 0.04), h, z1 + (alongX ? 0.04 : 0), style === "wall" ? 0xd8d0c0 : 0xe8e0d0);
    } else box("dtrim", x0, 0, z0, x1, h, z1, col);   // a hedge
    for (const [a, b] of ps) strip(...(alongX ? [a, at - t / 2, b, at + t / 2] : [at - t / 2, a, at + t / 2, b]), h);   // solid piece by piece, as tested
  }
}
function door(x, z, col, w = 1.05, h = 2.2) { box("dtrim", x - w / 2, 0, z - 0.04, x + w / 2, h, z + 0.05, col, { top: false }); }
function shrub(x, z, s = 1) { cbox("dtrim", x, 0, z, 1.0 * s, 0.85 * s, 1.0 * s, pick(HEDGE)); }
function tree(x, z, s = 1) {   // a tree (the city's instanced trees: its own small collider)
  if (RES.trees >= TREE_BUDGET) return;
  const [wx, wz] = toWorld(x, z);
  if (clash(wx - 0.45, wx + 0.45, wz - 0.45, wz + 0.45)) return;
  addTree(wx, wz, s, kitY());
  lastCollider.dense = lastCollider.d292 = true;
  RES.trees++;
}
function tableSet(x, z, umb) {
  cyl("dmetal", x, 0, z, 0.05, 0.72, 0x30333a, 4, false); disc("dtrim", x, 0.74, z, 0.45, 0xe8e4dc, 8);
  for (const s of [-0.65, 0.65]) box("dtrim", x + s - 0.2, 0.42, z - 0.2, x + s + 0.2, 0.47, z + 0.2, 0x8a5a3a);
  if (umb) { cyl("dmetal", x, 0.74, z, 0.03, 1.5, 0x30333a, 4, false); cyl("dtrim", x, 2.0, z, 1.3, 0.35, umb, 8, true, 0.05); }
}
function lounger(x, z) { box("dtrim", x - 0.35, 0.25, z - 0.95, x + 0.35, 0.36, z + 0.95, 0xf2efe8); box("dtrim", x - 0.35, 0.36, z + 0.45, x + 0.35, 0.75, z + 0.95, 0xf2efe8, { faces: "nsew" }); }
function pool(x0, z0, x1, z1, y = 0) {   // coping and water (decorative: you walk over it)
  flat("dground", x0 - 0.5, z0 - 0.5, x1 + 0.5, z1 + 0.5, y + 0.055, 0xe4ddd0);
  flat("dground", x0, z0, x1, z1, y + 0.065, pick([0x3aa6c8, 0x2f9cc4, 0x46b0d0]));
}
const X = (gs, u0, u1) => (gs > 0 ? [u0, u1] : [-u1, -u0]);   // a range across the plot, mirrored to the garage side

// ---- a house on its plot ----
// garage on one side with its driveway to the street, the house beside it (one or two storeys, gable roof; an L with
// a front wing), porch and path to the door, flower beds; boundary: an open lawn or a picket fence, hedge or low wall
// at the front, tall fences or hedges along the sides and the back; backyard: patio, sometimes a pool, a shed, a tree
function home(lot, o) {
  const { w, d } = lot, hw = w / 2, hd = d / 2;
  const wallC = pick(HOUSE), roofC = pick(ROOF);
  const gs0 = R() < 0.5 ? -1 : 1, gs = o.gs || gs0, dbl = w >= 15.5 && R() < 0.55 && !o.gs, garW = dbl ? 6.0 : 3.6, two = R() < 0.45;
  const fg = rr(4.6, 6.4), zf = hd - fg, hdp = Math.min(rr(8, 10.5), zf + hd - 4.2), zb = zf - hdp;
  const m = 0.9, ug1 = hw - m, ug0 = ug1 - garW, bw = Math.min(12, ug0 - (-hw + m)), uh1 = ug0, uh0 = uh1 - bw;
  const H = two ? 5.7 : 3.0, rh = rr(1.6, 2.4), uo = rr(0, 20);
  flat("dground", -hw + 0.05, -hd + 0.05, hw - 0.05, hd - 0.05, 0.035, pick(LAWN));
  // the house
  const [hx0, hx1] = X(gs, uh0, uh1);
  box("house", hx0, 0, zb, hx1, H, zf, wallC, { vo: 0.2, uo, top: "trim", topCol: 0x4a4644 });   // (a ceiling under the roof: the ridge stands over the collider's top)
  gable("trim", hx0, zb, hx1, zf, H, rh, roofC, true, 0.45, "house", wallC);
  box("trim", hx0 - 0.05, 0, zb - 0.05, hx1 + 0.05, 0.4, zf + 0.05, 0x8a8278, { top: false });   // foundation
  solid(hx0, zb, hx1, zf, H);
  let doorX = (hx0 + hx1) / 2, doorZ = zf;
  if (o.L) {   // a front wing with its gable to the street, the door in the corner beside it
    const ww = Math.min(rr(4, 5), bw * 0.45), wd = Math.min(rr(2.6, 3.4), fg - 2.6);
    const [wx0, wx1] = X(gs, uh0, uh0 + ww);
    box("house", wx0, 0, zf, wx1, H, zf + wd, wallC, { vo: 0.2, uo, top: "trim", topCol: 0x4a4644, faces: "new" });
    gable("trim", wx0, zf - 1.2, wx1, zf + wd, H, rh * 0.9, roofC, false, 0.4, "house", wallC);
    solid(wx0, zf, wx1, zf + wd, H);
    doorX = gs * (uh0 + ww + 1.2); doorZ = zf;
  } else if (R() < 0.7) {   // a porch: deck, two posts, a little roof
    box("trim", doorX - 2, 0, zf, doorX + 2, 0.32, zf + 1.6, 0x9a8a78);
    for (const sx of [-1.8, 1.8]) box("dtrim", doorX + sx - 0.09, 0.32, zf + 1.42, doorX + sx + 0.09, 2.6, zf + 1.6, 0xf6f2ea, { top: false });
    slab("trim", doorX, 2.95, zf, doorX, 2.6, zf + 1.8, 4.4, 0.08, roofC);
  }
  door(doorX, doorZ + 0.02, pick([0x5a3a28, 0x2a3a5a, 0x7a2a2a, 0x2a4a3a, 0xe8e4dc]));
  if (R() < 0.4) { const cx = (hx0 + hx1) / 2 + gs * bw * 0.25; box("trim", cx - 0.4, H, (zb + zf) / 2 - 0.4, cx + 0.4, H + rh + 0.9, (zb + zf) / 2 + 0.4, 0x8a5a4a); }
  // the garage and its driveway out to the sidewalk
  const zgf = zf - rr(0, 1.2), zgb = Math.max(zb, zgf - 6.4), [gx0, gx1] = X(gs, ug0, ug1);
  box("house", gx0, 0, zgb, gx1, 2.9, zgf, wallC, { vo: 0.2, uo, top: "trim", topCol: 0x6a6a68 });
  box("trim", gx0 + 0.4, 0, zgf, gx1 - 0.4, 2.3, zgf + 0.06, 0xe8e6e0, { top: false });
  for (let k = 1; k < 4; k++) box("dtrim", gx0 + 0.4, k * 0.57, zgf + 0.06, gx1 - 0.4, k * 0.57 + 0.04, zgf + 0.08, 0xc8c6c0, { top: false });
  solid(gx0, zgb, gx1, zgf, 2.9);
  flat("dground", gx0 + 0.15, zgf, gx1 - 0.15, hd + o.ext, 0.045, 0x8a8780);
  // path and beds
  flat("dground", doorX - 0.6, doorZ + (o.L ? 0 : 1.6), doorX + 0.6, hd, 0.045, 0xa8a49a);
  const bedC = pick(FLOWERS);
  for (const [b0, b1] of [[hx0 + 0.3, doorX - 0.9], [doorX + 0.9, hx1 - 0.3]]) if (b1 - b0 > 1.2 && !(o.L && ((b0 + b1) / 2 - doorX) * gs < 0)) {
    flat("dground", b0, zf + 0.1, b1, zf + 0.9, 0.04, bedC);
    if (R() < 0.6) shrub((b0 + b1) / 2, zf + 0.5, rr(0.6, 0.85));
  }
  // the boundary
  const fs = pick(["none", "none", "picket", "hedge", "hedge", "wall", "picket"]);
  const gaps = [[Math.min(gx0, gx1) - 0.2, Math.max(gx0, gx1) + 0.2], [doorX - 1.0, doorX + 1.0]];   // (the path's gap wide enough to walk through)
  if (fs !== "none") boundary(fs, true, hd - 0.2 - STYLE[fs].t / 2, -hw + 0.1, hw - 0.1, gaps);
  const backStyle = R() < 0.7 ? "wood" : "tallhedge", woodC = pick(WOOD), hedgeC = pick(HEDGE);
  const bc = backStyle === "wood" ? woodC : hedgeC;
  const bt = STYLE[backStyle].t;
  boundary(backStyle, true, -hd + 0.06 + bt / 2, -hw + 0.06, hw - 0.06, [], { col: bc });
  for (const sx of [-1, 1]) {
    if (o.skip[sx]) continue;
    const at = sx * (hw - 0.06 - bt / 2), zs = Math.min(zf, zgf) - 0.4;
    boundary(backStyle, false, at, -hd + 0.06 + bt, zs, [], { col: bc });
    if (fs !== "none") boundary(fs, false, sx * (hw - 0.06 - STYLE[fs].t / 2), zs, hd - 0.26 - STYLE[fs].t, []);
  }
  // the backyard
  const by = zb - (-hd + 0.2 + bt);
  if (by >= 4.5) {
    const px0 = Math.min(hx0, hx1) + 0.3, px1 = Math.max(hx0, hx1) - 0.3, pz0 = zb - Math.min(3, by - 1.2);
    flat("dground", px0, pz0, px1, zb, 0.05, pick([0xb8ae9c, 0xa89e8c, 0xc4bcae, 0x9a8a78]));
    tableSet((px0 + px1) / 2 + gs * 1.4, (pz0 + zb) / 2, R() < 0.5 ? pick([0xc43a2a, 0x2a6a4a, 0xe6e0d4, 0x2a4a8a]) : 0);
    const room = pz0 - (-hd + 0.2 + bt);
    if (room >= 5.2 && R() < 0.4) {
      const pw = Math.min(7.5, w - 5), pd = Math.min(3.6, room - 2.2), pc = -gs * (hw - 1.4 - pw / 2) * 0.3, pz = -hd + 0.2 + bt + 1.2 + pd / 2;
      pool(pc - pw / 2, pz - pd / 2, pc + pw / 2, pz + pd / 2);
    } else if (room >= 3.2 && R() < 0.45) {   // a garden shed in the back corner away from the garage
      const sx = -gs * (hw - 0.4 - bt - 1.2), sz = -hd + 0.4 + bt + 1.0;
      box("trim", sx - 1.2, 0, sz - 1.0, sx + 1.2, 2.1, sz + 1.0, pick(WOOD));
      slab("trim", sx, 2.5, sz - 1.25, sx, 2.05, sz + 1.25, 2.7, 0.06, roofC);
      door(sx, sz + 1.02, 0x4a3a2a, 0.9, 1.8);
      solid(sx - 1.2, sz - 1.0, sx + 1.2, sz + 1.0, 2.1, false);
    }
    if (R() < 0.55) tree(gs * (hw - 2.2), -hd + 2.4, rr(0.8, 1.05));
  }
  if (!o.L && R() < 0.35) tree(-gs * (hw - 2.0), hd - 2.0, rr(0.7, 0.95));   // a front-yard tree on the house's side
  // a mailbox by the drive, a car on it sometimes
  const mx = gs > 0 ? Math.min(gx0, gx1) - 0.45 : Math.max(gx0, gx1) + 0.45;
  box("dmetal", mx - 0.04, 0, hd - 0.75, mx + 0.04, 1.0, hd - 0.67, 0x30333a, { top: false });
  box("dtrim", mx - 0.15, 1.0, hd - 0.95, mx + 0.15, 1.3, hd - 0.47, pick([0x2a2d33, 0x8a2a2a, 0x2a4a6a]));
  if (hd - zgf >= 6 && kitY() < 0.05 && !dbl && R() < 0.3) D.lotCar((gx0 + gx1) / 2, zgf + 3.1, false, pick([0x7c8896, 0x8c2a2a, 0x2a3a5a, 0xd8d8d4, 0x1c1d22, 0x5a6a3a]));
  o.h = H + rh;
}

// ---- a row of townhouses: 3 to 5 attached homes, each its own colour, door, stoop and front garden ----
function townrow(lot, o) {
  const { w, d } = lot, hw = w / 2, hd = d / 2;
  const n = o.entries ? Math.max(2, Math.floor((w - 1) / 4.4)) : Math.max(3, Math.min(5, Math.round((w - 1) / rr(5.4, 6.4))));
  const uw = (w - 1) / n;
  const zf = hd - rr(3.2, 4.2), zb = zf - Math.min(rr(9.5, 11.5), zf + hd - 2.6), floors = R() < 0.55 ? 2 : 3, H = 0.4 + floors * 3.0;
  const brick = R() < 0.5, roofC = pick(ROOF), gables = R() < 0.55, uo = rr(0, 20);
  flat("dground", -hw + 0.05, -hd + 0.05, hw - 0.05, hd - 0.05, 0.035, pick(LAWN));
  solid(-hw + 0.5, zb, hw - 0.5, zf, H);
  const fst = R() < 0.5 ? "picket" : "hedge";   // the front fence
  for (let k = 0; k < n; k++) {
    const x0 = -hw + 0.5 + k * uw, x1 = x0 + uw, xc = (x0 + x1) / 2;
    const col = brick ? pick(D.COL.brick) : pick(D.COL.apt);
    box(floors > 2 ? "apt" : "house", x0, 0, zb, x1, H, zf, col, { vo: 0.2, uo: uo + k * 3, top: "trim", topCol: gables ? 0x4a4644 : 0x55585e, faces: "ns" + (k === 0 ? "w" : "") + (k === n - 1 ? "e" : "") });
    if (gables) gable("trim", x0 + 0.02, zb, x1 - 0.02, zf, H, rr(1.8, 2.3), roofC, false, 0.25, floors > 2 ? "apt" : "house", col);
    else box("trim", x0, H, zf - 0.3, x1, H + 0.6, zf, 0xe8e2d6, { faces: "n" });   // a parapet along the front
    box("trim", x0 + 0.05, 0, zf, x1 - 0.05, 0.36, zf + 1.1, 0xb0a898);   // stoop
    if (o.entries) {
      o.entries.push([xc, zf + 1.4]);
      // A brass letter slot and a light above each private stoop.
      cbox("dmetal", xc, 0.88, zf + 0.11, 0.35, 0.07, 0.04, 0xcba369);
      cbox("glow", xc + 0.85, 1.7, zf + 0.09, 0.12, 0.29, 0.16, 0xffdc98);
    }
    door(xc, zf + 0.02, pick([0x5a3a28, 0x2a3a5a, 0x7a2a2a, 0x2a4a3a, 0x1c1d22]));
    box("dtrim", xc - 0.9, 2.5, zf, xc + 0.9, 2.62, zf + 0.9, 0x3a3e46);   // canopy
    flat("dground", xc - 0.55, zf + 1.1, xc + 0.55, hd, 0.045, 0xa8a49a);
    if (R() < 0.7) shrub(xc + (R() < 0.5 ? -1 : 1) * Math.min(1.7, uw / 2 - 0.8), zf + 2.0, rr(0.6, 0.85));
    // The compact rows share an open front garden. Narrow fence gates
    // on curved streets can pinch off the walk from the stoop.
    if (!o.entries && k > 0) boundary("picket", false, x0, zf + 1.2, hd - 0.15 - STYLE[fst].t, [], { h: 0.8 });   // between the front gardens (stopping short of the front fence)
    if (k > 0) boundary("wood", false, x0, -hd + 0.2, zb - 0.05, [], {});   // between the back yards
  }
  if (!o.entries) boundary(fst, true, hd - 0.1 - STYLE[fst].t / 2, -hw + 0.1, hw - 0.1, Array.from({ length: n }, (_, k) => { const xc = -hw + 0.5 + (k + 0.5) * uw; return [xc - 1.0, xc + 1.0]; }), { h: 0.8 });
  boundary("wood", true, -hd + 0.1, -hw + 0.06, hw - 0.06, []);
  for (const sx of [-1, 1]) if (!o.skip[sx]) boundary("wood", false, sx * (hw - 0.1), -hd + 0.14, zb - 0.05, []);
  o.h = H + (gables ? 2 : 0.6);
}

// ---- a walk-up: the city's apartment block (3 to 5 storeys) set back behind a front garden ----
function walkup(lot, o) {
  const { w, d } = lot, hw = w / 2, hd = d / 2, fy = rr(4, 5.2);
  flat("dground", -hw + 0.05, -hd + 0.05, hw - 0.05, hd - 0.05, 0.035, pick(LAWN));
  const sd = d - fy - 0.4, cz = -hd + 0.4 + sd / 2, floors = 3 + Math.floor(R() * 3);
  // the block in its own frame, moved back on the plot
  const [wx, wz] = toWorld(0, cz), [ax, az] = toWorld(1, cz);
  const L0 = toWorld(0, 0), y0 = kitY();
  frameAt(wx, wz, Math.atan2(az - wz, ax - wx));
  kitLift(y0);
  D.apartment({ w: w - 0.8, d: sd }, { floors });
  frameAt(L0[0], L0[1], Math.atan2(az - wz, ax - wx));
  kitLift(y0);
  const zf = cz + sd / 2 - 1.4;   // the block's front (D.apartment: 1.4 m in from its lot front)
  flat("dground", -1.0, zf + 1.1, 1.0, hd, 0.045, 0xa8a49a);
  boundary("hedge", true, hd - 0.55, -hw + 0.2, hw - 0.2, [[-1.4, 1.4]], { h: 0.8 });
  // a bin store and a bike stand by the path, two trees in the garden
  box("trim", hw - 3.6, 0, zf + 1.6, hw - 1.2, 1.4, zf + 2.8, 0x8a8f96);
  solid(hw - 3.6, zf + 1.6, hw - 1.2, zf + 2.8, 1.4, false);
  for (let k = 0; k < 3; k++) box("dmetal", -hw + 1.6 + k * 0.7, 0, zf + 2.2, -hw + 1.66 + k * 0.7, 0.8, zf + 2.9, 0x3a3e46, { top: false });
  if (fy > 4.4) { tree(-hw + 3.6, hd - 2.2, rr(0.75, 0.95)); if (w > 19) tree(hw - 4.6, hd - 2.2, rr(0.75, 0.95)); }
  o.h = 3.6 + floors * 3.0;
}

// ---- a villa on the ridge ----
// walled plot: stucco walls round the sides, a glass balustrade along the back where the terrace stands over the
// slope, a gate in the front wall (slid open behind it), a drive to a forecourt; the villa modern (white boxes, glass,
// flat roofs, a wood-clad garage) or Mediterranean (warm stucco, tiled roofs, a balcony); a pool terrace at the back
function villa(lot, o) {
  const { w, d } = lot, hw = w / 2, hd = d / 2;
  const med = R() < 0.45;
  const wallC = med ? pick([0xeadcc0, 0xf0e4cc, 0xe4cfb0, 0xf2ece0, 0xe8d4b4]) : pick([0xf2f0ea, 0xe6e4de, 0xd8d6d0, 0x3a3c40, 0xece6da]);
  const roofC = pick([0xb5562f, 0xa8502c, 0xc0663a, 0x9a4a2a]);
  flat("dground", -hw + 0.05, -hd + 0.05, hw - 0.05, hd - 0.05, 0.035, pick(LAWN));
  // the house's place: front garden and forecourt, the house, the back terrace (at least 6 m)
  const zf = hd - Math.max(5.5, Math.min(11, d * 0.3 + rr(-0.5, 0.5))), hdp = Math.min(rr(10, 12.5), zf + hd - Math.max(4.6, Math.min(6.5, d * 0.2))), zb = zf - hdp;
  const bw = Math.min(24, w - 6), bx0 = -bw / 2 + rr(-1, 1) * (hw - 3 - bw / 2), bx1 = bx0 + bw;
  const gs = o.gate || (R() < 0.5 ? -1 : 1);   // the garage end, the gate in front of it
  const gsW = Math.min(7.5, bw * 0.32), [g0, g1] = gs > 0 ? [bx1 - gsW, bx1] : [bx0, bx0 + gsW];
  const [m0, m1] = gs > 0 ? [bx0, bx1 - gsW] : [bx0 + gsW, bx1];
  const gW = 4.6, gx = Math.max(-hw + gW / 2 + 1.2, Math.min(hw - gW / 2 - 1.2, (g0 + g1) / 2));
  // walls and the gate: two pillars with caps, the gate leaf slid open behind the wall
  const wallCol = med ? wallC : 0xe8e4dc, fz = hd - 0.25;
  if (o.upper) boundary("rail", true, hd - 0.1, -hw + 0.1, hw - 0.1, [], {});   // along the top of the retaining wall
  else boundary("stucco", true, fz, -hw + 0.1, hw - 0.1, [[gx - gW / 2 - 0.4, gx + gW / 2 + 0.4]], { col: wallCol });
  if (!o.upper) for (const sx of [-1, 1]) {
    const px = gx + sx * (gW / 2 + 0.05);
    box("trim", px - 0.35, 0, fz - 0.35, px + 0.35, 2.2, fz + 0.35, wallCol);
    box("trim", px - 0.45, 2.2, fz - 0.45, px + 0.45, 2.4, fz + 0.45, 0xd8d0c0);
    solid(px - 0.35, fz - 0.35, px + 0.35, fz + 0.35, 2.4, false);
  }
  const slide = gx - gs * (gW + 0.5) > -hw + 1 && gx - gs * (gW + 0.5) < hw - 1 ? -gs : gs;   // the leaf slides along the wall, away from the end it would hit
  const lx0 = gx + slide * (gW / 2 + 0.45), lx1 = lx0 + slide * gW, lz = fz - 0.45;
  if (!o.upper && Math.max(lx0, lx1) < hw - 0.6 && Math.min(lx0, lx1) > -hw + 0.6) {
    box("dmetal", Math.min(lx0, lx1), 0.05, lz - 0.04, Math.max(lx0, lx1), 1.9, lz + 0.04, 0x2a2d33);
    strip(Math.min(lx0, lx1), lz - 0.04, Math.max(lx0, lx1), lz + 0.04, 1.9);
  }
  const backRail = o.drop > 1.4;
  boundary(backRail ? "rail" : "stucco", true, -hd + 0.2, -hw + 0.1, hw - 0.1, [], { col: wallCol });
  for (const sx of [-1, 1]) if (!o.skip[sx]) boundary("stucco", false, sx * (hw - 0.25), -hd + 0.35, fz - 0.15, [], { col: wallCol, h: backRail ? 1.4 : 1.75 });
  // the drive and the forecourt (a fountain in the middle on the bigger plots)
  const pave = med ? 0xc8b090 : 0x9a968c;
  if (!o.upper) flat("dground", gx - gW / 2 + 0.1, fz - 0.1, gx + gW / 2 - 0.1, hd + o.ext, 0.045, pave);
  const fcz0 = zf + 0.2, fcz1 = Math.min(fz - 0.6, zf + 8);
  const fcx0 = Math.max(-hw + 0.6, Math.min(bx0, gx - gW / 2)), fcx1 = Math.min(hw - 0.6, Math.max(bx1, gx + gW / 2));
  flat("dground", fcx0, fcz0, fcx1, fcz1, 0.05, pave);
  if (!o.upper && (gx - gW / 2 > fcx0 || gx + gW / 2 < fcx1)) flat("dground", gx - gW / 2 + 0.1, fcz1, gx + gW / 2 - 0.1, fz - 0.1, 0.05, pave);
  const fcx = (fcx0 + fcx1) / 2, fczc = (fcz0 + fcz1) / 2;
  if (fcx1 - fcx0 > 16 && fcz1 - fcz0 > 6.5 && Math.abs(fcx - gx) > 4) {
    cyl("trim", fcx, 0, fczc, 1.8, 0.55, 0xd8d0c0, 14, true);
    disc("dglass", fcx, 0.57, fczc, 1.5, 0x3d7f9f, 14);
    cyl("trim", fcx, 0.55, fczc, 0.25, 1.3, 0xd8d0c0, 8, true);
    solid(fcx - 1.8, fczc - 1.8, fcx + 1.8, fczc + 1.8, 0.55, false);
  }
  // the villa
  if (med) {
    const H = 6.4, H2 = 3.4;
    box("house", m0, 0, zb, m1, H, zf, wallC, { vo: 0.2, uo: rr(0, 20), top: false });
    gable("trim", m0, zb, m1, zf, H, rr(2.2, 2.8), roofC, true, 0.6, "house", wallC);
    solid(m0, zb, m1, zf, H);
    box("house", g0, 0, zb + 1.2, g1, H2, zf, wallC, { vo: 0.2, top: false, faces: gs > 0 ? "nse" : "nsw" });
    gable("trim", g0 - (gs > 0 ? 0.3 : 0), zb + 1.2, g1 + (gs > 0 ? 0 : 0.3), zf, H2, 1.6, roofC, true, 0.45, "house", wallC);
    solid(g0, zb + 1.2, g1, zf, H2);
    if (!o.upper) for (let k = 0; k < 2; k++) { const dx = g0 + 0.6 + k * (gsW - 1.2) / 2; box("trim", dx, 0, zf, dx + (gsW - 1.2) / 2 - 0.3, 2.4, zf + 0.06, 0x7a5a3e, { top: false }); }
    // an entrance porch with columns, a balcony over it
    const ex = (m0 + m1) / 2;
    for (const sx of [-1.6, 1.6]) cyl("trim", ex + sx, 0, zf + 1.9, 0.2, 3.0, 0xf2ece0, 8, false);
    box("trim", ex - 2.2, 3.0, zf, ex + 2.2, 3.3, zf + 2.3, 0xf2ece0);
    box("dmetal", ex - 2.2, 3.3, zf + 2.2, ex + 2.2, 4.3, zf + 2.3, 0x2a2d33, { top: false });
    door(ex, zf + 0.02, 0x5a3a28, 1.8, 2.6);
    o.h = H + 2.6;
  } else {
    const H = 3.4, H2 = 6.6, up0 = m0 + (m1 - m0) * 0.25;
    box("house", m0, 0, zb, m1, H, zf, wallC, { vo: 0.2, top: "trim", topCol: 0x4a4c50, faces: "sew".replace(gs > 0 ? "e" : "w", "") });
    box("glass", m0 + 0.02, 0.1, zf - 0.12, m1 - 0.02, H - 0.25, zf + 0.02, 0x2c3a4a, { top: false });
    box("trim", m0 + 0.02, H - 0.25, zf - 0.12, m1 - 0.02, H, zf + 0.02, wallC, { top: false });
    const [u0, u1] = gs > 0 ? [up0, bx1] : [bx0, m1 - (m1 - m0) * 0.25];
    box("house", u0, H, zb + 0.8, u1, H2, zf, wallC, { vo: 3.4, top: "trim", topCol: 0x4a4c50 });
    box("glass", u0 + 0.8, H + 0.4, zf, u1 - 0.8, H2 - 0.5, zf + 0.1, 0x26323e, { top: false });
    box("trim", u0 - 0.05, H, zf - 0.02, u1 + 0.05, H + 0.35, zf + 0.12, pick([0x8a6040, 0x6a4a30, 0xa07850]), { top: false });
    box("trim", g0, 0, zb + 0.8, g1, H, zf, pick([0x8a6040, 0x6a4a30, 0xa07850]), { top: false });   // the wood-clad garage under the upper floor
    if (!o.upper) box("trim", g0 + 0.5, 0, zf, g1 - 0.5, 2.5, zf + 0.06, 0x3a3c40, { top: false });
    solid(m0, zb, m1, zf, H); solid(g0, zb + 0.8, g1, zf, H); solid(u0, zb + 0.8, u1, zf, H2);
    door((m0 + m1) / 2 - gs * 2, zf + 0.04, 0x2a2d33, 1.4, 2.6);
    o.h = H2;
  }
  // the back terrace: paving, a pool, loungers, a parasol, planters; trees in the garden
  const tz0 = -hd + 0.6, tz1 = zb - 0.2;
  flat("dground", -hw + 0.7, tz0, hw - 0.7, tz1, 0.045, med ? 0xd0bc9c : 0xd8d2c4);
  const pw = Math.min(12, bw * 0.55), pd = Math.min(4.2, tz1 - tz0 - 1.6), pcx = -gs * (bw / 2 - pw / 2 - 1) * 0.5 + (bx0 + bx1) / 2, pcz = (tz0 + tz1) / 2 - 0.2;
  if (pd > 2.4) {
    pool(pcx - pw / 2, pcz - pd / 2, pcx + pw / 2, pcz + pd / 2);
    const lx = pcx + gs * (pw / 2 + 1.5);
    if (Math.abs(lx) + 1.4 < hw - 0.8) { lounger(lx, pcz); lounger(lx + gs * 0.95, pcz); }
    const tx = pcx - gs * (pw / 2 + 1.9);
    if (Math.abs(tx) + 1.0 < hw - 0.8) tableSet(tx, pcz, pick([0xe6e0d4, 0x2a4a6a, 0xc43a2a]));
  }
  for (const sx of [-1, 1]) if (R() < 0.8) tree(sx * (hw - 2.4), hd - 3.2, rr(0.9, 1.2));
  if (R() < 0.6) tree(-gs * (hw - 2.2), (zb + tz0) / 2, rr(0.8, 1.05));
  if (!o.upper) for (const sx of [-1, 1]) shrub(gx + sx * (gW / 2 + 1.4), fz - 1.0, 0.8);
}

// ---- a play park on a cul-de-sac: soft surface, swings, a slide tower, benches, a low fence and two trees ----
function play(lot, o) {
  const { w, d } = lot, hw = w / 2, hd = d / 2;
  flat("dground", -hw + 0.05, -hd + 0.05, hw - 0.05, hd - 0.05, 0.035, pick(LAWN));
  flat("dground", -hw + 2.5, -hd + 2.5, hw - 2.5, hd - 3.5, 0.045, 0x8a4a3a);
  // swings: an A-frame and two seats (thin: no collider)
  const sx = -hw + 5.5, sz = -hd + 5;
  for (const s of [-2, 2]) { box("dmetal", sx + s - 0.06, 0, sz - 0.9, sx + s + 0.06, 2.4, sz - 0.78, 0x2a5a8a, { top: false }); box("dmetal", sx + s - 0.06, 0, sz + 0.78, sx + s + 0.06, 2.4, sz + 0.9, 0x2a5a8a, { top: false }); }
  box("dmetal", sx - 2.1, 2.4, sz - 0.08, sx + 2.1, 2.52, sz + 0.08, 0x2a5a8a);
  for (const s of [-0.9, 0.9]) { box("dmetal", sx + s - 0.02, 0.5, sz - 0.02, sx + s + 0.02, 2.4, sz + 0.02, 0x30333a, { top: false }); box("dtrim", sx + s - 0.3, 0.45, sz - 0.12, sx + s + 0.3, 0.5, sz + 0.12, 0x1c1d22); }
  // a slide tower (solid) and its slide
  const tx = hw - 5.5, tz = -hd + 5;
  box("trim", tx - 0.9, 0, tz - 0.9, tx + 0.9, 1.6, tz + 0.9, 0xd8a43a);
  box("dtrim", tx - 1.0, 2.6, tz - 1.0, tx + 1.0, 2.75, tz + 1.0, 0xc43a2a);
  for (const [a, b] of [[-0.9, -0.9], [0.84, -0.9], [-0.9, 0.84], [0.84, 0.84]]) box("dmetal", tx + a, 1.6, tz + b, tx + a + 0.06, 2.6, tz + b + 0.06, 0x30333a, { top: false });
  slab("dtrim", tx - 0.9, 1.6, tz, tx - 4.0, 0.25, tz, 0.8, 0.06, 0x2a8a5a);
  solid(tx - 0.9, tz - 0.9, tx + 0.9, tz + 0.9, 1.6, false);
  // benches facing the play area, two trees, a low fence with a gate toward the street
  for (const bx of [-2.5, 2.5]) { box("dtrim", bx - 0.9, 0.42, hd - 3.0, bx + 0.9, 0.5, hd - 2.6, 0x8a6040); box("dtrim", bx - 0.9, 0.5, hd - 2.62, bx + 0.9, 0.95, hd - 2.54, 0x8a6040); }
  tree(-hw + 2.0, hd - 2.0, 1.0); tree(hw - 2.0, hd - 2.0, 1.0);
  boundary("picket", true, hd - 0.3, -hw + 0.1, hw - 0.1, [[-1.3, 1.3]], { h: 0.9, col: 0x2a5a3a });
  boundary("picket", true, -hd + 0.15, -hw + 0.1, hw - 0.1, [], { h: 0.9, col: 0x2a5a3a });
  for (const s of [-1, 1]) if (!o.skip[s]) boundary("picket", false, s * (hw - 0.1), -hd + 0.2, hd - 0.35, [], { h: 0.9, col: 0x2a5a3a });
  o.h = 2.75;
}

// ---- the stage 27 houses as plots ----
// Each house or villa lot stage 27 put down here (world-build.js lots(): the city's house and modern house designs)
// gets a plot round it: grown up to 4 m to each side and up to 14 m back where the ground is free and level, and
// forward to just short of the sidewalk. Its boundary keeps the house's drive and path open (the drive and the path
// are where the design drew them: its numbers are replayed from the same seed), and the drive runs on to the street.
function parcelFrame(p) {
  const [fx, fz] = p.face || [Math.cos(p.ang), Math.sin(p.ang)];
  let ang = Math.atan2(-fx, fz);
  const q4 = Math.round(ang / (Math.PI / 2)) * (Math.PI / 2);
  if (Math.abs(ang - q4) < 0.06) ang = q4;   // (as world-build.js turns its lots)
  return ang;
}
// where the design put the drive (and the path to the door, and how far forward the house reaches), in its frame
function parcelPlan(p) {
  const w = p.w, d = p.d;
  if (p.kind === "mansion" || hash2(p.x, p.z, 31) >= 0.75) {   // city-designs.js modernHouse: drive at the right, a low wall along the front
    const ax1 = w / 2 - 1;
    return { modern: true, drive: [ax1 - 3.4, ax1 - 0.4], path: null, front: d / 2 - 3.6 };
  }
  const Q = seeded(keySeed(p.x + ":" + p.z));   // city-designs.js house(): the same numbers in the same order
  Q(); Q(); Q();
  const hw = 3.4 + Q() * 0.8, hd = 3.6 + Q() * 0.8, hz = -1.4 + Q();
  const gx = Q() < 0.5 ? -1 : 1, hx = -gx * Math.max(0.6 + Q() * 0.8, hw + 3.95 - w / 2), garX = hx + gx * (hw + 1.7);
  return { modern: false, drive: [garX - 1.6, garX + 1.6], path: [hx - 0.6, hx + 0.6], front: hz + hd + 1.6, gx };
}
function planWraps(W, A, M, bare) {
  const mine = W.parcels.filter((p) => (p.kind === "house" || p.kind === "mansion") && p.x > A.x0 && p.x < A.x1 && p.z > A.z0 && p.z < A.z1 && ["suburb", "luxury"].includes(profileAt(p.x, p.z)));
  const yards = W.parcels.map((p) => [{ x: p.x, z: p.z, w: p.w, d: p.d, ang: p.ang }, p.face ? { x: p.x + p.face[0] * (p.d / 2 + 3), z: p.z + p.face[1] * (p.d / 2 + 3), w: p.w, d: 6, ang: p.ang } : null]);
  for (const p of mine) {
    const ang = parcelFrame(p), c = Math.cos(ang), s = Math.sin(ang), hw = p.w / 2, hd = p.d / 2;
    const at = (u, v) => [p.x + u * c - v * s, p.z + u * s + v * c];
    const rect = (u0, v0, u1, v1) => { const [x, z] = at((u0 + u1) / 2, (v0 + v1) / 2); return { x, z, w: u1 - u0, d: v1 - v0, ang }; };
    // no closer than 0.4 m to another lot or its front yard, or 0.3 m to another plot; free ground past 1 m out
    const clear = (u0, v0, u1, v1, own) => {
      const Rr = rect(u0, v0, u1, v1);
      if (yards.some(([P, F], i) => W.parcels[i] !== p && (rectsNear(P, Rr, 0.4) || (F && rectsNear(F, Rr, 0.2))))) return false;
      if (RES.wraps.some((Q) => rectsNear(Q, Rr, 0.3))) return false;
      const out = rect(Math.max(u0, -hw - 1 < u0 ? u0 : u0), v0, u1, v1);
      return own || !M.cells(out, 0, (k) => bare[k] !== 0);
    };
    // forward: to 0.6 m short of the sidewalk
    let eF = 9;
    for (const u of [-hw, 0, hw]) {
      const [x, z] = at(u, hd), q = nearestRoad(x, z, 40);
      if (q) { const e = NET.edges[q.e]; eF = Math.min(eF, q.d - e.w / 2 - (e.walk || 0) - 0.6); }
    }
    if (eF < 2) continue;   // (stage 27 keeps 6 m in front of every lot: this one is no house on a street)
    const pick1 = (cands, mk) => { for (const e of cands) if (mk(e)) return e; return 0; };
    // the sides (past 1 m out the ground must be free), then the back across the whole width
    const side = (sx) => pick1([4, 3, 2, 1.2, 0.7], (e) => {
      const [u0, u1] = sx > 0 ? [hw, hw + e] : [-hw - e, -hw];
      if (!clear(u0, -hd, u1, hd + eF, true)) return false;
      if (e <= 1) return true;
      const [o0, o1] = sx > 0 ? [hw + 1, hw + e] : [-hw - e, -hw - 1];
      return !M.cells(rect(o0, -hd, o1, hd + eF), 0, (k) => bare[k] !== 0);
    });
    let eL = side(-1), eR = side(1);
    // the front strip: clear of other lots' yards and anything built; narrowed, then shortened, where it is not
    const offRoad = (u0, v0, u1, v1) => {   // every point of it at least 0.4 m short of a sidewalk, and no junction within 8 m
      const nu = Math.ceil(u1 - u0), nv = Math.ceil(v1 - v0), pts = [];   // round its edge, a point a metre
      for (let i = 0; i <= nu; i++) pts.push([u0 + ((u1 - u0) * i) / nu, v0], [u0 + ((u1 - u0) * i) / nu, v1]);
      for (let j = 1; j < nv; j++) pts.push([u0, v0 + ((v1 - v0) * j) / nv], [u1, v0 + ((v1 - v0) * j) / nv]);
      for (const [u, v] of pts) {
        const [x, z] = at(u, v), q = nearestRoad(x, z, 30);
        if (q && q.d < NET.edges[q.e].w / 2 + (NET.edges[q.e].walk || 0) + 0.4) return false;
      }
      const R2 = rect(u0, v0, u1, v1);
      return !NET.nodes.some((n) => (n.arms.length > 2 || n.ring) && Math.abs(n.x - R2.x) < 60 && Math.abs(n.z - R2.z) < 60 && insideRect(R2, n.x, n.z, 8));
    };
    const frontOK = (a, b, f) => clear(-hw - a, hd, hw + b, hd + f, true) && !M.cells(rect(-hw - a, hd + 1, hw + b, hd + f), 0, (k) => bare[k] !== 0 && bare[k] !== KEEP.BUILT) && offRoad(-hw - a, -hd, hw + b, hd + f);
    let ok = false;
    for (const [a, b] of [[eL, eR], [Math.min(eL, 0.7), Math.min(eR, 0.7)]]) {
      for (let f = eF; f >= 2 && !ok; f -= 0.75) if (frontOK(a, b, f)) { eL = a; eR = b; eF = f; ok = true; }
      if (ok) break;
    }
    if (!ok) continue;
    // the back across the whole width, as deep as stays free and level (within 0.6 m: a fence has to stand on it)
    const level = (Q) => { const ys = rectCorners(Q).map(([x, z]) => groundAt(W, x, z)).concat(rectCorners({ ...Q, w: Q.w * 0.5, d: Q.d * 0.5 }).map(([x, z]) => groundAt(W, x, z))); return Math.max(...ys) - Math.min(...ys) <= 0.6 && Math.min(...ys) >= -0.1 ? ys : null; };
    const eB = pick1([14, 11, 8, 6, 4.5, 3, 1.5, 0.7], (e) => clear(-hw - eL, -hd - e, hw + eR, -hd, true) && (e <= 1 || !M.cells(rect(-hw - eL, -hd - e, hw + eR, -hd - 1), 0, (k) => bare[k] !== 0)) && level(rect(-hw - eL, -hd - e, hw + eR, hd + eF)) && offRoad(-hw - eL, -hd - e, hw + eR, -hd));
    const Q = rect(-hw - eL, -hd - eB, hw + eR, hd + eF);
    const ys = level(Q);
    if (!eB || !ys) continue;
    if (Math.hypot(Q.x - ARENA_KEEP.x, Q.z - ARENA_KEEP.z) < ARENA_KEEP.r + Math.hypot(Q.w, Q.d) / 2) continue;
    Object.assign(Q, { p, eL, eR, eB, eF, hw, hd, y: Math.max(0, Math.min(...ys)), prof: profileAt(p.x, p.z), area: A.id, plan: parcelPlan(p) });
    RES.wraps.push(Q);
    M.cells(Q, 0, (k) => { bare[k] = bare[k] || KEEP.NEW; M.a[k] = M.a[k] || KEEP.NEW; return false; });
  }
}
function drawWrap(W, Q) {
  const { p, eL, eR, eB, eF, hw, hd, plan } = Q, ang = parcelFrame(p);
  setChunkAt(p.x, p.z);
  frameAt(p.x, p.z, ang);
  kitLift(Q.y);
  TAN = tanOf(ang);
  R = seeded(keySeed("w29:" + p.x.toFixed(1) + "," + p.z.toFixed(1)));
  D.designCtx(R, "suburb", buildings);
  const c0 = colliders.length, t0 = RES.trees, lux = Q.prof === "luxury";
  const u0 = -hw - eL, u1 = hw + eR, v0 = -hd - eB, v1 = hd + eF;
  const lawn = pick(LAWN);
  // gardens round the lot (the lot's own lawn is the design's), the drive and the path on to the sidewalk
  flat("dground", u0 + 0.05, hd, u1 - 0.05, v1 - 0.05, 0.03, lawn);
  if (eL > 0.3) flat("dground", u0 + 0.05, v0 + 0.05, -hw, hd, 0.03, lawn);
  if (eR > 0.3) flat("dground", hw, v0 + 0.05, u1 - 0.05, hd, 0.03, lawn);
  if (eB > 0.3) flat("dground", -hw, v0 + 0.05, hw, -hd, 0.03, lawn);
  flat("dground", plan.drive[0] + 0.1, hd, plan.drive[1] - 0.1, v1 + 0.65, 0.045, lux ? 0xc8b090 : 0x8a8780);
  if (plan.path) flat("dground", plan.path[0], hd, plan.path[1], v1 + 0.65, 0.051, 0xa8a49a);   // (over the design's own path where they meet)
  const gaps = [[plan.drive[0] - 0.2, plan.drive[1] + 0.2]].concat(plan.path ? [[(plan.path[0] + plan.path[1]) / 2 - 1.0, (plan.path[0] + plan.path[1]) / 2 + 1.0]] : []);
  // the boundary: villas walled (a gate at the drive), houses fenced, hedged or open-fronted
  if (lux) {
    const wc = pick([0xe8e4dc, 0xeadcc0, 0xf0e4cc]), fz = v1 - 0.2;
    boundary("stucco", true, fz, u0 + 0.1, u1 - 0.1, [[plan.drive[0] - 0.45, plan.drive[1] + 0.45]], { col: wc });
    for (const px of [plan.drive[0] - 0.3, plan.drive[1] + 0.3]) {
      box("trim", px - 0.3, 0, fz - 0.3, px + 0.3, 2.1, fz + 0.3, wc); box("trim", px - 0.38, 2.1, fz - 0.38, px + 0.38, 2.28, fz + 0.38, 0xd8d0c0);
      solid(px - 0.3, fz - 0.3, px + 0.3, fz + 0.3, 2.28, false);
    }
    boundary("stucco", true, v0 + 0.25, u0 + 0.1, u1 - 0.1, [], { col: wc });
    if (eL > 0.3) boundary("stucco", false, u0 + 0.25, v0 + 0.4, fz - 0.15, [], { col: wc });
    if (eR > 0.3) boundary("stucco", false, u1 - 0.25, v0 + 0.4, fz - 0.15, [], { col: wc });
    for (const sx of [-1, 1]) if ((sx < 0 ? eL : eR) > 2) tree(sx * (hw + (sx < 0 ? eL : eR) / 2), hd + Math.min(eF - 1.5, 2.5), rr(0.9, 1.15));
  } else {
    const fs = pick(["none", "picket", "hedge", "hedge", "wall", "picket", "none"]);
    if (fs !== "none") boundary(fs, true, v1 - 0.15 - STYLE[fs].t / 2, u0 + 0.06, u1 - 0.06, gaps);
    const back = R() < 0.7 ? "wood" : "tallhedge", bc = back === "wood" ? pick(WOOD) : pick(HEDGE), bt = STYLE[back].t;
    if (eB > 0.3) boundary(back, true, v0 + 0.06 + bt / 2, u0 + 0.06, u1 - 0.06, [], { col: bc });
    const vb = eB > 0.3 ? v0 + 0.06 + bt : -hd, vf = Math.min(plan.front, hd) - 0.3;
    for (const [sx, e] of [[-1, eL], [1, eR]]) {
      if (e < 0.5) continue;
      const x = sx > 0 ? u1 - 0.06 - bt / 2 : u0 + 0.06 + bt / 2;
      boundary(back, false, x, vb, vf, [], { col: bc });
      if (fs !== "none") boundary(fs, false, sx > 0 ? u1 - 0.06 - STYLE[fs].t / 2 : u0 + 0.06 + STYLE[fs].t / 2, vf, v1 - 0.21 - STYLE[fs].t, []);
    }
    // the backyard
    if (eB >= 4.5) {
      const room = eB - 0.4 - bt;
      if (room >= 6 && R() < 0.4) { const pw = Math.min(7, p.w - 3), pd = Math.min(3.4, room - 2.4), pz = v0 + 0.2 + bt + 1.1 + pd / 2; pool(-pw / 2, pz - pd / 2, pw / 2, pz + pd / 2); }
      else if (R() < 0.6) { flat("dground", -hw + 1, -hd - Math.min(3, room - 1), hw - 1, -hd, 0.05, pick([0xb8ae9c, 0xa89e8c, 0xc4bcae])); tableSet(0, -hd - Math.min(1.5, room / 2), R() < 0.5 ? pick([0xc43a2a, 0x2a6a4a, 0xe6e0d4]) : 0); }
      if (R() < 0.6) tree((R() < 0.5 ? -1 : 1) * Math.max(0, Math.min(u1, -u0) - 2.2), v0 + 2.2, rr(0.8, 1.05));
    }
    const sx = plan.drive[0] + plan.drive[1] > 0 ? -1 : 1, fe = sx > 0 ? eR : eL;   // a front-yard tree away from the drive
    if (eF >= 4 && R() < 0.4 && (!plan.path || Math.abs(sx * (hw - 1.5) - (plan.path[0] + plan.path[1]) / 2) > 2)) tree(sx * (hw - 1.5 + Math.min(fe, 1)), hd + eF / 2, rr(0.7, 0.95));
  }
  Q.cols = [c0, colliders.length];
  Q.nTrees = RES.trees - t0;
  for (let k = c0; k < colliders.length; k++) { colliders[k].dense = true; colliders[k].d292 = true; colliders[k].wrap = true; }
  kitLift(0);
  noFrame();
}
