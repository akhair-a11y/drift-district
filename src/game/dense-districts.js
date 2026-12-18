// Stage 29.3. Share the street plan, sign atlas and chunk meshes with Downtown.
// Short storefronts face Neon Mile. Wider freight plots leave truck access and
// some narrow sites are open container passages instead of another building.
import { buildings, colliders } from "./01-city-layout.js";
import { NET } from "./road-net.js";
import { frameAt, kitLift, noFrame, setChunkAt, SIGN_ID, cbox, flat } from "./city-kit.js";
import { designCtx, storefront, warehouse, container, solid } from "./city-designs.js";
import { DENSE_ON, KEEP, districtAt, frontage, groundAt, hash2, makeClearMap, rectCorners } from "./dense-plan.js";

export const AREAS_293 = [
  { id: "neon", x0: 30, z0: 24, x1: 234, z1: 262, w: 13, d: 12, setback: 1.4, gap: 1.2, alley: [2, 3, 5] },
  { id: "docks", x0: 200, z0: -440, x1: 360, z1: -200, w: 19, d: 17, setback: 1.6, gap: 2, alley: [1, 2, 6] },
];
const signs = ["ARCADE", "NOODLE BAR", "IRON GYM", "STARLIGHT CINEMA", "SLICE PIZZA", "DINER", "TACO STOP"];
export const districtLots = [];

function buildLot(q, i) {
  const { w, d, x, z, ang } = q;
  const first = colliders.length, neon = q.district === "neon";
  let k = 0;
  const random = () => hash2(x, z, ++k);
  setChunkAt(x, z);
  frameAt(x, z, ang);
  kitLift(q.y);
  designCtx(random, neon ? "entertainment" : "industrial", buildings);
  if (neon) {
    q.name = signs[i % signs.length];
    const accent = [0x4be0f4, 0xff8c56, 0xff6edd, 0xffcf57][i % 4];
    storefront(q, { sign: SIGN_ID[q.name], floors: i % 3 === 0 ? 2 : 1, awning: 0, billboard: false });
    // Projecting marquee with two light bands, above the shop sign.
    cbox("metal", 0, 4.35, d / 2 - 0.09, w - 1.1, 0.46, 1.24, 0x242535);
    for (const y of [4.42, 4.65]) cbox("glow", 0, y, d / 2 + 0.57, w - 1.3, 0.08, 0.06, accent);
  } else if (d >= 12 && w >= 14) {
    q.type = "warehouse";
    warehouse(q, { maxRise: 0.55, yard: 5.6, h: 7 + random() * 4, trailers: false });
  } else {
    q.type = "freight";
    // Keep the central aisle clear through the yard. The doors face the street.
    flat("dground", -w/2, -d/2, w/2, d/2, 0.045, 0x484952);
    for (const side of [-1, 1]) {
      const u = side * (w/2 - 2.1);
      const stack = side < 0 && i % 2 === 0;
      const [a,b,c,e] = container(u, 0, 0, false, side < 0 ? 0x306577 : 0x994633);
      if (stack) container(u, 2.63, 0, false, 0xb78639);
      solid(a,b,c,e, stack ? 5.23 : 2.6);
      const stripe = u - side * 1.7;
      flat("dground", stripe - 0.05, -d/2 + 0.4, stripe + 0.05, d/2 - 0.4, 0.08, 0xe3ba58);
    }
  }
  for (let n = first; n < colliders.length; n++) colliders[n].dense = colliders[n].d293 = true;
  noFrame();
}

export function buildDistricts293(W) {
  districtLots.length = 0;
  if (!DENSE_ON) return;
  for (const area of AREAS_293) {
    const M = makeClearMap(W, area), plots = [];
    // The tree pass runs later. Reserve its trunks before fitting wall slices.
    for (const t of W.trees) M.disc(t.x, t.z, 1.6, KEEP.BUILT);
    const accept = R => {
      const points = rectCorners(R);
      if (!points.every(([x,z]) => districtAt(x,z)?.id === area.id)) return false;
      const heights = points.map(([x,z]) => groundAt(W,x,z));
      return Math.min(...heights) >= -0.02 && Math.max(...heights) - Math.min(...heights) < 0.22;
    };
    for (const e of NET.edges) {
      if (!["st","av","ln"].includes(e.cls) || e.loop || e.oneway || e.tunnel) continue;
      if (!e.pts.some(([x,z]) => x > area.x0-20 && x < area.x1+20 && z > area.z0-20 && z < area.z1+20)) continue;
      for (const side of [1,-1]) frontage(M, e, side, area, () => ({
        district: area.id, type: "shop", w: area.w, d: area.d,
      }), accept, plots);
    }
    let i = 0;
    for (const q of plots) {
      if (q.alley) continue;
      const square = Math.round(q.ang / (Math.PI/2)) * (Math.PI/2);
      if (Math.abs(q.ang - square) < 0.06) {
        q.ang = square; q.face = [-Math.sin(square), Math.cos(square)];
      }
      q.y = Math.max(0, groundAt(W,q.x,q.z));
      buildLot(q, i++);
      districtLots.push(q);
    }
  }
}
