// Stage 29.1 (city density): Downtown and the commercial streets. Fills the frontage that is still open round
// Downtown's grid (its outer street sides), in Midtown and Northgate with buildings that line the streets close to the
// sidewalk: 2 to 4 storey shops with awnings and named shop fronts, cafes, corner stores, flats over shops, mid-rises
// and offices on the streets facing Downtown. Special buildings (a car showroom with its forecourt, two multi-storey
// car parks, a hotel with a roof terrace, two pedestrian plazas) go first, each where it fits; and pocket plazas with
// a kiosk fill the triangles Harbor Boulevard cuts out of Downtown's blocks. Every site, lot, place and parking spot
// stays clear (dense-plan.js makeClearMap), so what gets built is what the stage 27 layout left open.
// Everything is laid out by dense-plan.js (keep-clear raster, frontage walker, profiles) and drawn with dense-kit.js
// (the city's building designs), merged into the city kit's meshes. Called once from world-build.js (buildWorld).
// Deterministic: sizes, types and names come from hashes of positions, the designs from per-lot seeds.
import { buildings, colliders, lastCollider } from "./01-city-layout.js";
import { box, frameAt, kitLift, noFrame, setChunkAt } from "./city-kit.js";
import * as D from "./city-designs.js";
import { NET } from "./road-net.js";
import * as K from "./dense-kit.js";
import { DENSE_ON, KEEP, PROFILES, PROFILE_OF, TYPES, districtAt, frontage, groundAt, hash2, makeClearMap, pickFromMix, rectCorners } from "./dense-plan.js";
import { workMs } from "./work-clock.js";

// what 29.1 built (read by check:dense and the later parts of stage 29)
export const DENSE = { on: DENSE_ON, lots: [], alleys: [], pockets: [], map: null, area: null };

// the part of the map 29.1 develops: Downtown's frontage, Midtown, Northgate and the gaps between their outlines
export const AREA_291 = { x0: -110, z0: -270, x1: 300, z1: 110 };
const GAP_BOX = { x0: -60, x1: 240, z0: -240, z1: 60 };   // ground between the district outlines here counts as commercial
const DT = /^D\d\d$/;   // Downtown's grid junctions (world-plan.js NODES)
const nodeName = (id) => NET.nodes[id].name || "";
// special buildings, in this order: each on its own street if it fits there, else on the first commercial street
// that has room (none is built if nowhere fits)
const SPECIAL = [
  { type: "dealer", on: (e) => e.name === "MERIDIAN AVENUE" && Math.min(e.pts[0][1], e.pts[e.pts.length - 1][1]) < -200 },
  { type: "garage", on: (e) => e.name === "OLD MILL ROAD" },
  { type: "garage", on: (e) => [nodeName(e.a), nodeName(e.b)].sort().join() === "D30,R9N" },
  { type: "hotel", on: (e) => e.name === "PARK AVENUE" },
  { type: "plaza", on: (e) => e.name === "GARDEN STREET" },
  { type: "plaza", on: (e) => e.name === "PARK AVENUE" },
];
const keySeed = (k) => [...String(k)].reduce((a, c) => (a * 131 + c.charCodeAt(0)) % 2147483647, 7);
const seeded = (s) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;

// which profile a lot at (x, z) facing edge e gets (null: not developed by 29.1)
function profileAt(e, x, z) {
  const Dd = districtAt(x, z);
  const grid = DT.test(nodeName(e.a)) && DT.test(nodeName(e.b));
  if (grid && (!Dd || Dd.id !== "downtown")) return "core";   // the outer side of Downtown's streets
  if (Dd) return ["core", "commercial"].includes(PROFILE_OF[Dd.id]) ? PROFILE_OF[Dd.id] : null;   // (the residential districts are 29.2's)
  return x > GAP_BOX.x0 && x < GAP_BOX.x1 && z > GAP_BOX.z0 && z < GAP_BOX.z1 ? "commercial" : null;
}

export function buildDowntown291(W) {
  if (!DENSE_ON) return DENSE;
  const t0 = workMs();
  const M = makeClearMap(W, AREA_291);
  DENSE.map = M; DENSE.area = AREA_291;
  const lots = [];
  const streets = NET.edges.filter((e) => (e.cls === "st" || e.cls === "av" || e.cls === "ln") && !e.loop && !e.oneway && !e.tunnel && e.name !== "BADGE LANE" &&
    e.pts.some(([x, z]) => x > AREA_291.x0 && x < AREA_291.x1 && z > AREA_291.z0 && z < AREA_291.z1));
  // the profile a unit starting at arc length s on this side gets: from a point 18 m off the road
  const profAt = (e, side, s) => {
    const i = Math.min(e.pts.length - 2, Math.max(0, Math.round((s / e.len) * (e.pts.length - 1))));
    const p = e.pts[i], q = e.pts[i + 1] || p, tx = q[0] - p[0], tz = q[1] - p[1], l = Math.hypot(tx, tz) || 1;
    return profileAt(e, p[0] - (tz / l) * side * 18, p[1] + (tx / l) * side * 18);
  };
  const acceptFor = (e) => (R, want) => {
    // the whole lot on near-level ground (a plinth takes up to 2.5 m) and in the same profile
    const P = rectCorners(R), ys = P.map(([x, z]) => groundAt(W, x, z));
    if (Math.max(...ys) - Math.min(...ys) > 2.5 || Math.min(...ys) < -0.2) return false;
    return !P.some(([x, z]) => profileAt(e, x, z) !== want.prof);
  };
  // 1a. the special buildings first (they need the biggest free spots): each on its own street if it fits there,
  //     else on the first commercial street that has room, in the road network's order
  SPECIAL.forEach((S, si) => {
    const T = TYPES[S.type];
    for (const pass of [0, 1]) for (const e of streets) {
      if (lots.some((L) => L.special === si) || (pass === 0) !== S.on(e)) continue;
      for (const side of [1, -1]) {
        if (lots.some((L) => L.special === si)) break;
        const pick = (k, s) => {
          const prof = profAt(e, side, s);
          if (lots.some((L) => L.special === si) || prof !== (S.type === "hotel" ? prof || "commercial" : "commercial") || !prof) return null;
          const h = hash2(e.id * 31 + side * 7 + si, Math.round(s), 17);
          return { type: S.type, w: T.w[0] + (T.w[1] - T.w[0]) * h, d: T.d[1], special: si, prof };
        };
        frontage(M, e, side, PROFILES.commercial, pick, acceptFor(e), lots);
      }
    }
  });
  // 1b. the frontage of every street in the area, both sides
  for (const e of streets) {
    for (const side of [1, -1]) {
      let last = -1;
      const pick = (k, s) => {
        const h = (q) => hash2(e.id * 31 + side * 7 + q, Math.round(s), 17);
        const prof = profAt(e, side, s);
        if (!prof) return null;
        const want = pickFromMix(PROFILES[prof], h(2), h(3), h(4));
        if (want.type === last && want.type === "glass") want.type = "office";   // no two glass towers side by side
        want.prof = prof;
        // and a narrower shop if that doesn't fit (a short gap between two drives)
        return want.type === "shop" ? [want] : [want, { ...want, w: 9 + 3 * h(5), d: 14, type: "shop" }];
      };
      const before = lots.length;
      frontage(M, e, side, PROFILES[profileAt(e, e.pts[0][0], e.pts[0][1]) || "commercial"], pick, acceptFor(e), lots);
      for (let i = before; i < lots.length; i++) last = lots[i].type;
    }
  }
  // 2. draw them
  let n = 0, prevSign = -1;
  for (const L of lots) {
    if (L.alley) { DENSE.alleys.push(L); continue; }
    buildLot(W, L, n++, prevSign);
    prevSign = L.sign ?? -1;
    DENSE.lots.push(L);
  }
  // 3. Downtown's triangles (Harbor Boulevard): pocket plazas, half of them with a coffee kiosk
  for (const B of W.blocks) if (B.kind === "flatiron") {
    const [[ax, az], [bx], [, cz]] = B.poly, ux = Math.sign(bx - ax), uz = Math.sign(cz - az), L = Math.abs(bx - ax);
    setChunkAt(ax + ux * L / 3, az + uz * L / 3);
    noFrame();
    D.designCtx(seeded(keySeed("pocket" + ax + "," + az)), "downtown", buildings);
    const kiosk = DENSE.pockets.length % 2 === 0, c0 = colliders.length;
    K.pocketPlaza(ax, az, ux, uz, L, 3.6, { kiosk, sign: K.bizSign("food", DENSE.pockets.length) });
    for (let k = c0; k < colliders.length; k++) colliders[k].dense = true;
    DENSE.pockets.push({ x: ax + ux * 6, z: az + uz * 6, ax, az, ux, uz, L, kiosk, cols: [c0, colliders.length] });
  }
  noFrame();
  // 4. no stage 27 tree stands inside a new building (the layout planted them on what was open ground)
  for (let i = W.trees.length - 1; i >= 0; i--) {
    const t = W.trees[i];
    if (t.x < AREA_291.x0 || t.x > AREA_291.x1 || t.z < AREA_291.z0 || t.z > AREA_291.z1) continue;
    const k = M.idx(t.x, t.z);
    if (k >= 0 && (M.a[k] === KEEP.NEW || DENSE.lots.some((L) => insideRect(L, t.x, t.z, 1.2)))) W.trees.splice(i, 1);
  }
  DENSE.stats = { ms: Math.round(workMs() - t0), lots: DENSE.lots.length, alleys: DENSE.alleys.length, pockets: DENSE.pockets.length, byType: DENSE.lots.reduce((m, L) => ((m[L.type] = (m[L.type] || 0) + 1), m), {}) };
  return DENSE;
}
function insideRect(R, x, z, m = 0) {
  const c = Math.cos(R.ang), s = Math.sin(R.ang), dx = x - R.x, dz = z - R.z;
  return Math.abs(dx * c + dz * s) <= R.w / 2 + m && Math.abs(-dx * s + dz * c) <= R.d / 2 + m;
}

// one lot: its frame (turned to its street, lifted onto a plinth on a slope), its design and its name
const NEAR_DT = [132, -78];   // Downtown's middle: buildings step up toward it
function buildLot(W, L, n, prevSign) {
  let ang = L.ang;
  const q4 = Math.round(ang / (Math.PI / 2)) * (Math.PI / 2);
  if (Math.abs(ang - q4) < 0.06) ang = q4;   // nearly square to the axes: built square (no near-flush faces, one collider)
  L.ang = ang;
  const P = rectCorners(L), ys = P.map(([x, z]) => groundAt(W, x, z));
  const low = Math.min(...ys), y = Math.max(0, low), top = Math.max(...ys);
  setChunkAt(L.x, L.z);
  frameAt(L.x, L.z, ang);
  kitLift(y);
  const rng = seeded(keySeed("d29:" + L.x.toFixed(1) + "," + L.z.toFixed(1)));
  D.designCtx(rng, L.prof === "core" ? "downtown" : "midtown", buildings);
  if (top - y > 0.3) { box("trim", -L.w / 2, -0.2, -L.d / 2, L.w / 2, top - y, L.d / 2, 0x8a8478); kitLift(top); }
  L.y = top - y > 0.3 ? top : y;
  const c0 = colliders.length, b0 = buildings.length;
  const h = (k) => hash2(L.x, L.z, 40 + k);
  const near = Math.max(0, 1 - Math.hypot(L.x - NEAR_DT[0], L.z - NEAR_DT[1]) / 220);   // 1 at Downtown's middle
  const lot = { w: L.w, d: L.d };
  const o = { seed: n };
  switch (L.type) {
    case "shop": case "shops": case "corner":
      o.floors = L.type === "shop" ? (L.prof === "core" ? 3 : 2) + Math.floor(h(1) * 3) : 3 + Math.floor(h(1) * (2 + near * 2));
      o.sign = K.bizSign("shop", Math.floor(h(2) * 97), prevSign);
      o.awning = [0x2f6a4a, 0x8a2a2a, 0x1f3a6a, 0xc47a2a, 0x5a3a6a, 0x2a6a7a][Math.floor(h(3) * 6)];
      K.shop(lot, o); break;
    case "food": o.sign = K.bizSign("food", Math.floor(h(2) * 97), prevSign); o.floors = 1; K.food(lot, o); break;
    case "mart": o.sign = K.bizSign("mart", Math.floor(h(2) * 7), prevSign); K.mart(lot, o); break;
    case "flats":
      o.floors = L.prof === "core" ? 6 + Math.floor(h(1) * (4 + near * 4)) : 3 + Math.floor(h(1) * 3);
      o.sign = K.bizSign(h(3) < 0.5 ? "food" : "shop", Math.floor(h(2) * 97), prevSign);
      K.flats(lot, o); break;
    case "office":
      o.h = L.prof === "core" ? 28 + h(1) * (25 + near * 30) : 13 + h(1) * 12;
      o.sign = L.prof === "core" && h(2) < 0.3 ? K.bizSign("office", 0) : null;
      K.office(lot, o); break;
    case "glass": o.h = 45 + h(1) * (20 + near * 20); K.glass(lot, o); break;
    case "hotel": o.h = 32 + h(1) * 14; o.sign = K.bizSign("hotel", 0); K.hotel(lot, o); break;
    case "garage": o.levels = 3 + Math.floor(h(1) * 2); K.garage(lot, o); break;
    case "dealer": o.sign = K.bizSign("dealer", 0); K.dealer(lot, o); break;
    case "plaza": K.plaza(lot, { y: L.y }); break;
  }
  L.sign = o.sign ?? null;
  L.name = o.sign != null ? K.signName(o.sign) : "";
  L.h = o.h || (o.floors ? 4.2 + o.floors * 3.4 : 0) || (o.levels ? o.levels * 3.1 : 0);
  L.cols = [c0, colliders.length];
  L.boxes = buildings.length - b0;
  for (let k = c0; k < colliders.length; k++) colliders[k].dense = true;
  if (lastCollider) lastCollider.dense = true;
  kitLift(0);
  noFrame();
}
