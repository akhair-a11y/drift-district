// Building designs for the city overhaul. Each design draws one lot through the city kit (city-kit.js).
// A lot is drawn in its own frame: origin at the lot centre, local +z = the street it faces, the lot spans
// x in [-w/2, w/2] and z in [-d/2, d/2]. Designs stay inside the lot (only awnings and canopies above head height
// reach up to 1 m past the front), so the sidewalk loop the pedestrians walk stays clear.
// Colliders: one box per solid volume (rooftops stay walkable: a setback roof is its own collider height).
import { addCollider, lastCollider } from "./01-city-layout.js";
import { box, cbox, flat, sign, gable, cyl, disc, slab, worldRect, worldSlices, kitY, toWorld, SIGN_ID } from "./city-kit.js";
import { addDeck } from "./decks.js";
import { addParkSpot } from "./parking-spots.js";
import * as RT from "./rooftops.js";
import { addHazard, addProp } from "./street-props.js";
const wpt = (x, z) => toWorld(x, z);
export { SIGN_ID };
export const SIGN_ID_OF = (name) => SIGN_ID[name];

let R = Math.random, ZONE = "", BL = [];
export function designCtx(rng, zone, buildings) { R = rng; ZONE = zone; BL = buildings; }
const rr = (a, b) => a + R() * (b - a);
const pick = (a) => a[Math.floor(R() * a.length)];
// a solid volume (local rect, height): collider + minimap footprint
export function solid(x0, z0, x1, z1, h, map = true) {
  const [X0, Z0, X1, Z1] = worldRect(x0, z0, x1, z1);
  for (const [a, b, c, d] of worldSlices(x0, z0, x1, z1)) { addCollider(a, c, b, d, h + kitY()); lastCollider.city = true; }   // one box, or slices in a turned frame
  if (map) BL.push({ x: (X0 + X1) / 2, z: (Z0 + Z1) / 2, w: X1 - X0, d: Z1 - Z0, h, zone: ZONE, kit: true });
}

export const COL = {
  office: [0x8fa6bf, 0x9db4c4, 0x7d93ad, 0xa9b6c4, 0x8c98a6, 0xb4c2cc, 0x7b8a9a],
  officeWarm: [0xc4b8a6, 0xb8a894, 0xd0c4b0],
  stone: [0xc9c1b0, 0xbdb3a1, 0xd8d0c0, 0xa8a196, 0x9c958a],
  apt: [0xe0d6c4, 0xd4c0a8, 0xc9b49a, 0xb8c4c8, 0xd8c8b8, 0xc4a890, 0xe6dccc, 0xa8b4a0],
  brick: [0xb06a4f, 0x9c5a44, 0xc08060, 0xa87058, 0x8a5040, 0xc4987a],
  paint: [0x6a8caf, 0xc46a5a, 0x5aa07a, 0xd4a24a, 0x8a6ab0, 0x4aa0b0, 0xd06a90],
  house: [0xe8dcc4, 0xd8c8a8, 0xc8d4d0, 0xe4c8b0, 0xb8c8b0, 0xf0e8d8, 0xd0b8a0, 0xc0ccd8, 0xe8d0c0],
  roof: [0x7a3b2e, 0x4a4d55, 0x5e3a2a, 0x3b4048, 0x8a4a35, 0x5a5048, 0x6a4030],
  trim: 0xece8e0, dark: 0x2a2d33, frame: 0x3a3e46, concrete: 0xa9a59c, asphalt: 0x3e4048,
  grass: 0x4f7a3a, grass2: 0x5a8644, hedge: 0x3c6a30, wood: 0x8a6040, ind: [0x8a8f96, 0x6f7a84, 0xa09888, 0x7a6a5a, 0x5d6a72, 0x9a8a70],
};
const glassBox = (x0, y0, z0, x1, y1, z1, col = 0x2c3a4c) => box("glass", x0, y0, z0, x1, y1, z1, col, { top: false });

/* ---------------- pieces ---------------- */
// a shop front on the lot's front face: recessed glass with mullions, a door, pilasters, a sign band, an awning
function shopFront(x0, x1, z, h, o = {}) {
  const sc = o.signCol ?? 0x2a2d33;
  glassBox(x0 + 0.3, 0.3, z - 0.25, x1 - 0.3, h - 0.9, z - 0.1, o.glass ?? 0x34465a);
  const bays = Math.max(1, Math.round((x1 - x0) / 2.4));
  for (let k = 0; k <= bays; k++) { const x = x0 + 0.3 + (k / bays) * (x1 - x0 - 0.6); box("dtrim", x - 0.06, 0.3, z - 0.12, x + 0.06, h - 0.9, z, 0x2a2d33, { top: false }); }
  const dx = o.door ?? (x0 + x1) / 2;
  box("dtrim", dx - 0.65, 0, z - 0.2, dx + 0.65, 2.3, z - 0.02, 0x1d2026, { top: false });          // door
  box("trim", x0 + 0.03, 0, z - 0.3, x1 - 0.03, 0.3, z + 0.02, 0x77736c, { top: false });            // kick plate
  box("trim", x0 + 0.03, h - 0.9, z - 0.28, x1 - 0.03, h + 0.03, z + 0.1, sc);                          // sign band (2 cm behind the pilasters' face, 3 cm above the roof)
  if (o.sign != null) sign(o.signLayer || "dsign", o.sign, (x0 + x1) / 2, h - 0.82, z + 0.14, Math.min(x1 - x0 - 0.6, 7.5), 0.66);
  if (o.awning) {
    const ac = o.awning;
    awning(x0 + 0.2, x1 - 0.2, z, h - 1.0, 1.2, ac, o.stripes);
  }
}
function awning(x0, x1, z, y, depth, col, stripes) {
  const n = stripes ? Math.max(2, Math.round((x1 - x0) / 0.9)) : 1;
  for (let k = 0; k < n; k++) {
    const a = x0 + (k / n) * (x1 - x0), b = x0 + ((k + 1) / n) * (x1 - x0);
    const c = stripes && k % 2 ? 0xf2eee6 : col;
    slab("dtrim", (a + b) / 2, y, z, (a + b) / 2, y - 0.55, z + depth, b - a, 0.05, c);
  }
  box("dtrim", x0, y - 0.85, z + depth - 0.04, x1, y - 0.55, z + depth, col, { top: false });         // valance
}
function parapet(x0, z0, x1, z1, y, h = 0.9, col = COL.trim, t = 0.3) {
  box("trim", x0, y, z0, x1, y + h, z0 + t, col); box("trim", x0, y, z1 - t, x1, y + h, z1, col);
  box("trim", x0, y, z0 + t, x0 + t, y + h, z1 - t, col, { faces: "ew" }); box("trim", x1 - t, y, z0 + t, x1, y + h, z1 - t, col, { faces: "ew" });
}
// rooftop units; one that would touch the box in avoid ([x0, z0, x1, z1], e.g. a penthouse) is left out
// (its random numbers are still drawn, so the rest of the city comes out the same)
function roofStuff(x0, z0, x1, z1, y, n = 2, avoid = null) {
  for (let k = 0; k < n; k++) {
    const w = rr(1.6, 3.4), d = rr(1.4, 3), x = rr(x0 + w / 2 + 0.6, x1 - w / 2 - 0.6), z = rr(z0 + d / 2 + 0.6, z1 - d / 2 - 0.6);
    const tank = R() < 0.3, h = tank ? rr(1.5, 2.6) : rr(0.8, 2), col = tank ? 0 : pick([0x9aa0a8, 0x7a7f88, 0xb8bcc2]);
    if (avoid && x + w / 2 > avoid[0] - 0.1 && x - w / 2 < avoid[2] + 0.1 && z + d / 2 > avoid[1] - 0.1 && z - d / 2 < avoid[3] + 0.1) continue;
    if (tank) cyl("metal", x, y, z, Math.min(w, d) / 2.2, h, 0x8a8f96, 8);
    else cbox("trim", x, y, z, w, h, d, col);
  }
}
function door(x, z, col = 0x5a3a28, w = 1.1, h = 2.2) { box("dtrim", x - w / 2, 0, z - 0.05, x + w / 2, h, z + 0.05, col, { top: false }); }
function bench(x, z, alongX = true) {
  if (alongX) { box("dtrim", x - 0.9, 0.42, z - 0.22, x + 0.9, 0.5, z + 0.22, COL.wood); box("dtrim", x - 0.9, 0.5, z - 0.24, x + 0.9, 0.95, z - 0.16, COL.wood); for (const s of [-0.75, 0.75]) box("dmetal", x + s - 0.04, 0, z - 0.2, x + s + 0.04, 0.42, z + 0.2, 0x30333a); }
  else { box("dtrim", x - 0.22, 0.42, z - 0.9, x + 0.22, 0.5, z + 0.9, COL.wood); box("dtrim", x - 0.24, 0.5, z - 0.9, x - 0.16, 0.95, z + 0.9, COL.wood); for (const s of [-0.75, 0.75]) box("dmetal", x - 0.2, 0, z + s - 0.04, x + 0.2, 0.42, z + s + 0.04, 0x30333a); }
}
function shrub(x, z, s = 1) { cbox("dtrim", x, 0, z, 1.1 * s, 0.9 * s, 1.1 * s, pick([0x3c6a30, 0x46783a, 0x355e2c]), {}); }
function tableSet(x, z, umbrella) {
  cyl("dmetal", x, 0, z, 0.05, 0.72, 0x30333a, 4, false); disc("dtrim", x, 0.74, z, 0.42, 0xe8e4dc, 8);
  for (const [a, b] of [[0.6, 0], [-0.6, 0]]) { box("dtrim", x + a - 0.2, 0.42, z + b - 0.2, x + a + 0.2, 0.47, z + b + 0.2, 0x8a5a3a); box("dmetal", x + a - 0.03, 0, z + b - 0.03, x + a + 0.03, 0.42, z + b + 0.03, 0x30333a, { top: false }); }
  if (umbrella) { cyl("dmetal", x, 0.74, z, 0.03, 1.5, 0x30333a, 4, false); cyl("dtrim", x, 2.0, z, 1.3, 0.35, umbrella, 8, true, 0.05); }
}
// a parked car in a lot, a garage, on a deck or at the dealership: a real car (parking-spots.js, 24-parked.js),
// with a static collider on its own level until someone gets in or knocks it about
export function lotCar(x, z, alongX, col, layer = "dtrim", y = 0) {   // y: the deck it stands on (layer: unused now)
  const [wx, wz] = toWorld(x, z), [ax, az] = toWorld(x + (alongX ? 1 : 0), z + (alongX ? 0 : 1));
  const flip = (Math.floor(wx * 7.3 + wz * 3.1) & 1) ? Math.PI : 0;   // which way it faces, from its place (no draw from the city's random numbers)
  const [X0, Z0, X1, Z1] = worldRect(x - (alongX ? 2.15 : 0.93), z - (alongX ? 0.93 : 2.15), x + (alongX ? 2.15 : 0.93), z + (alongX ? 0.93 : 2.15));
  addCollider(X0, X1, Z0, Z1, y + 1.5, Math.max(0.001, y + 0.01));
  lastCollider.city = true;
  addParkSpot({ x: wx, z: wz, y, heading: Math.atan2(ax - wx, az - wz) + flip, col, kind: "lot", c: lastCollider });
}
// painted parking bays: n bays of width bw along x from x0, depth dd, front line at z (facing +z)
function parkingBays(x0, z, n, bw = 2.6, dd = 5.2, dir = 1) {
  for (let k = 0; k <= n; k++) flat("paint", x0 + k * bw - 0.06, Math.min(z, z - dir * dd), x0 + k * bw + 0.06, Math.max(z, z - dir * dd), 0.045, 0xf2efe6);
}

/* ---------------- 1. office tower: podium + shaft + setbacks + crown ---------------- */
export function officeTower(lot, o = {}) {
  const { w, d } = lot, H = o.h ?? rr(38, 100);
  const tint = o.tint ?? pick(R() < 0.25 ? COL.officeWarm : COL.office), stone = pick(COL.stone);
  const px = w / 2 - 0.3, pz = d / 2 - 0.3, pod = rr(6.5, 8.5), uo = rr(0, 40);
  // podium: stone, glass lobby across the front, entrance canopy
  box("shop", -px, 4.6, -pz, px, pod, pz, stone, { vo: 4.6, uo });
  box("trim", -px, 0, -pz, px, 4.6, pz - 0.6, stone, { top: false });
  glassBox(-px + 0.6, 0.2, pz - 0.6, px - 0.6, 4.4, pz - 0.45, 0x2c3c50);
  for (let k = 0; k <= 6; k++) { const x = -px + 0.6 + (k / 6) * (2 * px - 1.2); box("dtrim", x - 0.08, 0.2, pz - 0.58, x + 0.08, 4.4, pz - 0.35, 0x3a3e46, { top: false }); }
  box("trim", -px, 4.4, pz - 0.6, px, 4.6, pz, stone, { top: false, faces: "nsew" });
  box("trim", -2.6, 3.2, pz - 0.2, 2.6, 3.5, pz + 1.0, 0x3a3e46);                                    // canopy
  if (o.sign != null) sign("sign", o.sign, 0, 5.1, pz + 0.02, Math.min(2 * px - 2, 9), 1.1);
  solid(-px, -pz, px, pz, pod);
  // shaft (sometimes notched corners), one or two setbacks
  let sx = px - rr(1.0, 2.2), sz = pz - rr(1.0, 2.2), y = pod;
  const tiers = H > 55 ? (R() < 0.6 ? 2 : 1) : R() < 0.35 ? 1 : 0;
  const notch = R() < 0.4 ? rr(1.0, 1.8) : 0;
  const tops = [];
  for (let t = 0; t <= tiers; t++) {
    const top = t === tiers ? H : y + (H - y) * (t === 0 ? rr(0.5, 0.7) : rr(0.55, 0.75));
    if (notch && t === 0) {   // notched corners: a cross of two boxes (the overlap is hidden inside)
      box("office", -sx, y, -sz + notch, sx, top, sz - notch, tint, { vo: pod, uo });
      box("office", -sx + notch, y, -sz, sx - notch, top, sz, tint, { vo: pod, uo, top: false });   // one roof: no doubled faces
      for (const s of [-1, 1]) flat("trim", -sx + notch, s > 0 ? sz - notch : -sz, sx - notch, s > 0 ? sz : -sz + notch, top, tint);
      solid(-sx, -sz + notch, sx, sz - notch, top); solid(-sx + notch, -sz, sx - notch, sz, top);
    } else {
      box("office", -sx, y, -sz, sx, top, sz, tint, { vo: pod, uo });
      solid(-sx, -sz, sx, sz, top);
    }
    box("trim", -sx - 0.15, top - 0.5, -sz - 0.15, sx + 0.15, top, sz + 0.15, 0xd0d4d8, { top: false });   // cornice band
    tops.push([sx, sz, top]);
    y = top;
    sx -= rr(1.2, 2.4); sz -= rr(1.2, 2.4);
    if (sx < 3 || sz < 3) break;
  }
  const [cx, cz, ct] = tops[tops.length - 1];
  parapet(-cx, -cz, cx, cz, ct, 1.0, 0xc8ccd2);
  // crown: mechanical penthouse, maybe an antenna or a lit top band
  const mw = Math.min(cx - 0.6, 5), md = Math.min(cz - 0.6, 4);   // kept inside the parapet (its wall would overlap)
  box("trim", -mw, ct, -md, mw, ct + rr(3, 5), md, 0x9aa0a8);
  if (R() < 0.45 && H > 60) cyl("metal", 0, ct + 4, 0, 0.25, rr(8, 16), 0xa8aeb6, 6, true, 0.08);
  if (R() < 0.5) box("glow", -cx + 0.2, ct - 0.4, cz - 0.05, cx - 0.2, ct - 0.25, cz + 0.2, 0x9fd8ff, { top: false, faces: "n" });
  roofStuff(-cx, -cz, cx, cz, ct, 1, [-mw, -md, mw, md]);
}

/* ---------------- 2. glass tower: slender, chamfered, lit crown ---------------- */
export function glassTower(lot, o = {}) {
  const { w, d } = lot, H = o.h ?? rr(60, 115);
  const tint = o.tint ?? pick([0x7fa8c8, 0x6a98b8, 0x8ab4cc, 0x7890a8, 0x9ab0c0, 0x6c8aa8]);
  const px = w / 2 - 0.3, pz = d / 2 - 0.3, uo = rr(0, 40);
  // base: a two-storey glass lobby set back under the tower, dark frame
  const bx = px - 0.8, bz = pz - 0.8;
  glassBox(-bx, 0, -bz, bx, 7.2, bz, 0x2a3a4e);
  box("trim", -px, 7.2, -pz, px, 8.2, pz, 0x2e3238);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box("trim", sx * px - 0.5, 0, sz * pz - 0.5, sx * px + 0.5, 7.2, sz * pz + 0.5, 0x2e3238, { top: false });
  solid(-px, -pz, px, pz, 8.2);
  const c = Math.min(px, pz) * rr(0.2, 0.3);    // chamfer (as a cross of two boxes)
  const top1 = H * rr(0.7, 0.82);
  box("office", -px, 8.2, -pz + c, px, top1, pz - c, tint, { vo: 8.2, uo, topCol: 0x5a6470 });
  box("office", -px + c, 8.2, -pz, px - c, top1, pz, tint, { vo: 8.2, uo, top: false });   // one roof: no doubled faces
  for (const s of [-1, 1]) flat("trim", -px + c, s > 0 ? pz - c : -pz, px - c, s > 0 ? pz : -pz + c, top1, 0x5a6470);
  solid(-px, -pz + c, px, pz - c, top1); solid(-px + c, -pz, px - c, pz, top1);
  // upper tier
  const ux = px * 0.72, uz = pz * 0.72;
  box("office", -ux, top1, -uz, ux, H, uz, tint, { vo: 8.2, uo });
  solid(-ux, -uz, ux, uz, H);
  // lit crown fins
  box("glow", -ux - 0.05, H - 2.2, uz - 0.02, ux + 0.05, H - 1.9, uz + 0.08, 0x9fd8ff, { top: false });
  box("glow", -ux - 0.05, H - 2.2, -uz - 0.08, ux + 0.05, H - 1.9, -uz + 0.02, 0x9fd8ff, { top: false });
  box("trim", -ux, H, -uz, ux, H + 3, uz, 0xb8c4cc);
  const roof = o.roof ?? lot.roof;   // stage 19.2: a roof you can reach ("helipad" or "mech")
  const ant = R() < 0.6, antH = ant ? rr(10, 20) : 0;   // (drawn either way, so the rest of the city comes out the same)
  if (ant && roof !== "helipad") cyl("metal", 0, H + 3, 0, 0.3, antH, 0xc0c6cc, 6, true, 0.06);
  if (o.sign != null) sign("sign", o.sign, 0, top1 - 3.5, pz + 0.05, Math.min(2 * (px - c) - 1, 12), 1.5);
  if (roof) glassRoof(roof, ux, uz, H + 3, pz, ant && roof !== "helipad");
}
// a glass tower's roof you can reach: floor, rail, lift booth tied to a call point at the front door, and either a
// helipad (with a beacon mast) or rooftop units, dishes and a seating corner (round the antenna, if it has one)
function glassRoof(kind, ux, uz, y, pz, ant) {
  RT.roofFloor(-ux, -uz, ux, uz, y, 3.2);
  const lc = kind === "mech" ? 0.6 : 0;   // a jump ledge off the front edge, through a gap in the rail
  RT.roofRail(-ux + 0.15, -uz + 0.15, ux - 0.15, uz - 0.15, y, false, { side: "n", c: lc, w: 1.6 });
  RT.jumpLedge("n", lc, uz, y, pz - uz + 1.2);   // long enough to clear the tier below
  const bs = ux < 6 ? 1.8 : 2.2, by = kind === "mech" ? -bs / 2 : -uz + 0.45;
  const door = RT.liftBooth(-ux + 0.45, by, -ux + 0.45 + bs, by + bs, y, "e");
  RT.liftPost(2.2, pz + 0.45);
  RT.linkLift({ x: 0, z: pz + 0.75, h: 0 }, door, y, kind + " tower");
  if (ant) RT.roofCol(-0.35, -0.35, 0.35, 0.35, y, y + 12);
  if (kind === "helipad") {
    RT.helipad(0.3, 0.3, y, Math.min(4.8, Math.min(ux, uz) - 1.8));
    RT.mast(ux - 0.9, uz - 0.9, y, ux < 6 ? 3.5 : 6);
  } else {
    for (const x of [3.2, 6.2]) for (const z of [-uz + 2.1, uz - 2.1]) if (x + 1.2 < ux - 0.6) RT.roofUnit(x, z, y, 2, 1.6, 1.3);
    for (const z of [-uz + 1.3, uz - 1.3]) if (ux > 8.4) RT.dish(ux - 1.1, z, y);
    RT.roofBench(-4.2, -uz + 1.2, y, 1); RT.roofBench(-4.2, uz - 1.2, y, -1);
    RT.roofPlanter(-1.8, -uz + 1.2, y, 0.8, 0.8); RT.roofPlanter(-1.8, uz - 1.2, y, 0.8, 0.8);
  }
}

/* ---------------- 3. apartment block with balconies ---------------- */
export function apartment(lot, o = {}) {
  const { w, d } = lot, floors = o.floors ?? Math.round(rr(4, 9)), fh = 3.0;
  const col = pick(COL.apt), accent = pick(COL.paint);
  const px = w / 2 - 0.4, pz = d / 2 - 1.4, uo = rr(0, 30);
  const H = 3.6 + floors * fh;
  // ground floor: lobby + shop or plain
  box("trim", -px, 0, -pz, px, 3.6, o.shop != null ? pz - 0.3 : pz, pick(COL.stone), { top: false });
  if (o.shop != null) shopFront(-px + 0.4, px - 0.4, pz, 3.6, { sign: o.shop, awning: pick(COL.paint), stripes: R() < 0.5 });
  else { door(0, pz + 0.02, 0x2a2d33, 1.6, 2.6); box("dtrim", -1.4, 2.7, pz, 1.4, 2.9, pz + 1.1, 0x3a3e46); }
  box("apt", -px, 3.6, -pz, px, H, pz, col, { vo: 3.6, uo });
  solid(-px, -pz, px, pz, H);
  parapet(-px, -pz, px, pz, H, 0.9, COL.trim, 0.25);
  box("trim", -px - 0.12, 3.4, -pz - 0.12, px + 0.12, 3.6, pz + 0.12, COL.trim, { top: false, bottom: true });
  // balconies on the front and back faces: slab + glass rail, in pairs of bays
  const bays = Math.max(1, Math.floor((2 * px) / 6));
  for (let f = 1; f < floors; f++) {
    const y = 3.6 + f * fh;
    for (let b = 0; b < bays; b++) {
      if ((b + f) % 3 === 2) continue;
      const x = -px + (b + 0.5) * ((2 * px) / bays);
      for (const s of [1, -1]) {
        const z0 = s > 0 ? pz : -pz - 1.2, z1 = s > 0 ? pz + 1.2 : -pz;
        box("trim", x - 1.6, y - 0.15, z0, x + 1.6, y + 0.05, z1, COL.trim);
        const rz0 = s > 0 ? pz + 1.12 : -pz - 1.2, rz1 = s > 0 ? pz + 1.2 : -pz - 1.12;
        box("dglass", x - 1.6, y + 0.05, rz0, x + 1.6, y + 1.05, rz1, 0x3a4a5a, { top: false });
        box("dmetal", x - 1.6, y + 1.0, rz0 - 0.02, x + 1.6, y + 1.08, rz1 + 0.02, accent, { faces: "nsew" });
      }
    }
  }
  // rooftop: stair hut and a water tank or a roof garden
  box("trim", px - 4, H, -pz + 1, px - 1, H + 2.6, -pz + 3.8, 0xd0ccc4);
  if (R() < 0.5) { for (const sx of [-0.8, 0.8]) for (const sz of [-0.8, 0.8]) box("dmetal", -px + 3 + sx - 0.08, H, sz - 0.08, -px + 3 + sx + 0.08, H + 2, sz + 0.08, 0x4a4d55); cyl("trim", -px + 3, H + 2, 0, 1.3, 2.4, 0x8a6a4a, 10, true, 1.1); }
  else flat("trim", -px + 1, -pz + 1, px - 5, pz - 1, H + 0.02, 0x5a7a44);
}

/* ---------------- 4. storefront building (2 to 4 floors) ---------------- */
export function storefront(lot, o = {}) {
  const { w, d } = lot, floors = o.floors ?? Math.round(rr(1, 3)), gh = 4.2, fh = 3.4;
  const col = pick(R() < 0.6 ? COL.brick : COL.apt);
  const px = w / 2 - 0.3, pz = d / 2 - 0.6, H = gh + floors * fh, uo = rr(0, 30);
  box("trim", -px, 0, -pz, px, gh, pz - 0.3, 0x8a857c, { top: false });
  shopFront(-px, px, pz, gh, { sign: o.sign, awning: o.awning ?? (R() < 0.7 ? pick(COL.paint) : 0), stripes: R() < 0.4, signCol: o.signCol });
  box("shop", -px, gh, -pz, px, H, pz, col, { vo: gh, uo });
  solid(-px, -pz, px, pz, H);
  // cornice + parapet, pilasters at the corners
  box("trim", -px - 0.2, H - 0.6, -pz - 0.2, px + 0.2, H - 0.2, pz + 0.2, 0xd8d0c0, { top: false });
  parapet(-px, -pz, px, pz, H, 0.7, col, 0.3);
  for (const sx of [-1, 1]) box("trim", sx * px - 0.4, 0, pz - 0.35, sx * px + 0.4, H - 0.6, pz + 0.12, 0xd0c8b8, { top: false });
  if (R() < 0.35 && o.billboard !== false) billboard(0, H + 0.7, -pz + 1, Math.min(2 * px - 1, 9));
  else roofStuff(-px, -pz, px, pz, H, 1);
}
// a rooftop billboard facing the lot's front
export function billboard(x, y, z, w) {
  const h = w * 0.375;
  for (const sx of [-0.35, 0.35]) box("dmetal", x + sx * w - 0.1, y, z - 0.1, x + sx * w + 0.1, y + 2.2, z + 0.1, 0x3a3e46, { top: false });
  box("dmetal", x - w / 2 - 0.15, y + 2.2, z - 0.25, x + w / 2 + 0.15, y + 2.2 + h + 0.3, z, 0x30333a);
  sign("dsign", 100 + Math.floor(R() * 4), x, y + 2.35, z + 0.02, w, h);
}

/* ---------------- 5. cafe / restaurant with tables out front ---------------- */
export function cafe(lot, o = {}) {
  const { w, d } = lot, two = R() < 0.5;
  const col = pick(R() < 0.5 ? COL.paint : COL.brick), gh = 4.0, H = two ? gh + 3.2 : gh + 0.6;
  const px = w / 2 - 0.3, front = d / 2 - 3.2, back = -d / 2 + 0.5;
  box(two ? "shop" : "trim", -px, 0, back, px, H, front - 0.3, col, { vo: gh, top: "trim" });
  shopFront(-px, px, front, gh, { sign: o.sign ?? pick([SIGN_ID["CAFE NINE"], SIGN_ID["NOODLE BAR"], SIGN_ID["SLICE PIZZA"], SIGN_ID["TACO STOP"], SIGN_ID["DINER"]]), awning: pick([0x2f6a4a, 0x8a2a2a, 0x1f3a6a, 0xc47a2a]), stripes: true, signCol: 0x1d1f24 });
  if (two) { box("trim", -px - 0.15, H - 0.4, back - 0.15, px + 0.15, H, front + 0.15 - 0.3, 0xe6e0d4, { top: false }); }
  solid(-px, back, px, front, H);
  // terrace: low planter rail and tables with umbrellas
  const uc = pick([0xc43a2a, 0x2a6a4a, 0xe6e0d4, 0x2a4a8a]);
  for (let k = 0; k < Math.floor((2 * px - 2) / 2.6); k++) tableSet(-px + 1.6 + k * 2.6, front + 1.5, k % 2 ? uc : 0xe6e0d4);
  box("dtrim", -px, 0, d / 2 - 0.5, px, 0.55, d / 2 - 0.2, 0x6a5040); box("dtrim", -px + 0.05, 0.55, d / 2 - 0.45, px - 0.05, 0.85, d / 2 - 0.25, COL.hedge);
}

/* ---------------- 6. convenience store ---------------- */
export function convenience(lot, o = {}) {
  const { w, d } = lot, px = w / 2 - 0.3, front = d / 2 - 2.5, back = -d / 2 + 0.4, H = 4.6;
  box("trim", -px, 0, back, px, H, front - 0.3, pick([0xe8e4dc, 0xd8d4cc, 0xc8ccd0]));
  shopFront(-px, px, front, H, { sign: o.sign ?? SIGN_ID["24/7 MART"], signCol: 0x0e5a2c, signLayer: "sign" });
  box("trim", -px - 0.02, H - 0.25, front - 0.3, px + 0.02, H + 0.06, front + 1.8, 0x0e5a2c);   // canopy
  box("glow", -px + 0.4, H - 0.3, front + 0.2, px - 0.4, H - 0.25, front + 1.5, 0xf6f2e4, { top: false, faces: "", bottom: true });
  solid(-px, back, px, front, H);
  // ice chest, bins, posters
  cbox("dtrim", px - 1.2, 0, front + 0.6, 1.4, 1.0, 0.7, 0xdde8f0);
  cyl("dtrim", -px + 0.8, 0, front + 0.6, 0.32, 0.9, 0x2a4a3a, 8);
  roofStuff(-px, back, px, front - 0.3, H, 2);
}

/* ---------------- 7. suburban house: gable roof, porch, garage, driveway, lawn, fence ---------------- */
export function house(lot, o = {}) {
  const { w, d } = lot;
  const two = R() < 0.4, wall = pick(COL.house), roof = pick(COL.roof), trimC = 0xf6f2ea;
  const hw = rr(3.4, 4.2), hd = rr(3.6, 4.4), hz = rr(-1.4, -0.4);       // house half sizes, centre z
  const gx = R() < 0.5 ? -1 : 1;                                           // garage side
  const hx = -gx * Math.max(rr(0.6, 1.4), hw + 3.95 - w / 2), H = two ? 5.8 : 3.1;   // shifted so garage and mailbox stay on the lot
  // lawn over the whole lot, driveway, path
  flat("dground", -w / 2 + 0.2, -d / 2 + 0.2, w / 2 - 0.2, d / 2 - 0.2, 0.035, pick([COL.grass, COL.grass2, 0x58803c]));
  const garX = hx + gx * (hw + 1.7);
  const gw = 1.6, gz0 = hz - hd + 1.2, gz1 = Math.min(hz + hd - 0.2, d / 2 - 5.0);   // garage front set back so a car fits in front
  flat("dground", garX - 1.6, gz1, garX + 1.6, d / 2, 0.045, 0x8a8780);
  flat("dground", hx - 0.6, hz + hd + 1.6, hx + 0.6, d / 2, 0.045, 0xa8a49a);
  // house body
  box("house", hx - hw, 0, hz - hd, hx + hw, H, hz + hd, wall, { vo: 0.2, uo: rr(0, 20), top: false });
  gable("trim", hx - hw, hz - hd, hx + hw, hz + hd, H, rr(1.6, 2.4), roof, true, 0.45, "house", wall);
  solid(hx - hw, hz - hd, hx + hw, hz + hd, H);
  box("trim", hx - hw - 0.05, 0, hz - hd - 0.05, hx + hw + 0.05, 0.4, hz + hd + 0.05, 0x8a8278, { top: false });   // foundation
  door(hx, hz + hd + 0.02, pick([0x5a3a28, 0x2a3a5a, 0x7a2a2a, 0x2a4a3a]));
  // porch: deck, posts, little roof
  if (R() < 0.7) {
    box("trim", hx - 2, 0, hz + hd, hx + 2, 0.35, hz + hd + 1.6, 0x9a8a78);
    for (const sx of [-1.8, 1.8]) box("dtrim", hx + sx - 0.1, 0.35, hz + hd + 1.4, hx + sx + 0.1, 2.6, hz + hd + 1.6, trimC, { top: false });
    slab("trim", hx, 2.95, hz + hd, hx, 2.6, hz + hd + 1.8, 4.4, 0.08, roof);
  }
  // attached garage with a door
  box("house", garX - gw - 0.1, 0, gz0, garX + gw + 0.1, 2.9, gz1, wall, { vo: 0.2, top: "trim", topCol: 0x6a6a68 });
  box("trim", garX - 1.35, 0, gz1, garX + 1.35, 2.3, gz1 + 0.06, 0xe8e6e0, { top: false });
  for (let k = 1; k < 4; k++) box("dtrim", garX - 1.35, k * 0.57, gz1 + 0.06, garX + 1.35, k * 0.57 + 0.04, gz1 + 0.08, 0xc8c6c0, { top: false });
  solid(garX - gw - 0.1, gz0, garX + gw + 0.1, gz1, 2.9);
  // chimney
  if (R() < 0.5) { box("trim", hx + hw * 0.5 - 0.4, H, hz - 0.4, hx + hw * 0.5 + 0.4, H + 2.6, hz + 0.4, 0x8a5a4a); }
  // fence or hedge along the back and the far side, mailbox and a shrub or two out front
  const back = -d / 2 + 0.3;
  if (R() < 0.5) {
    box("dtrim", -w / 2 + 0.2, 0, back, w / 2 - 0.2, 1.2, back + 0.08, 0xe8e4dc);
    box("dtrim", -gx * (w / 2 - 0.28), 0, back + 0.08, -gx * (w / 2 - 0.2), 1.2, d / 2 - 2.5, 0xe8e4dc);
    solid(-w / 2 + 0.2, back, w / 2 - 0.2, back + 0.08, 1.2, false);
  } else {
    box("dtrim", -w / 2 + 0.2, 0, back, w / 2 - 0.2, 1.4, back + 0.8, COL.hedge);
    solid(-w / 2 + 0.2, back, w / 2 - 0.2, back + 0.8, 1.4, false);
  }
  box("dmetal", garX + gx * 2.1 - 0.04, 0, d / 2 - 0.6, garX + gx * 2.1 + 0.04, 1.0, d / 2 - 0.52, 0x30333a, { top: false });
  box("dtrim", garX + gx * 2.1 - 0.15, 1.0, d / 2 - 0.8, garX + gx * 2.1 + 0.15, 1.3, d / 2 - 0.32, pick([0x2a2d33, 0x8a2a2a, 0x2a4a6a]));
  for (let k = 0; k < 3; k++) if (R() < 0.7) shrub(hx - hw + 0.8 + k * (hw - 0.8), hz + hd + 0.9 + (R() < 0.3 ? 2.2 : 0), rr(0.7, 1.1));
  // a car in the driveway sometimes
  if (R() < 0.35) {   // parked in front of the garage door, never through it
    lotCar(garX, Math.max(d / 2 - 2.6, gz1 + 2.4), false, pick([0x7c8896, 0x8c2a2a, 0x2a3a5a, 0xd8d8d4, 0x1c1d22]));
  }
}

/* ---------------- 8. modern luxury house: stacked boxes, glass, pool ---------------- */
export function modernHouse(lot, o = {}) {
  const { w, d } = lot, wall = pick([0xf2f0ea, 0xe8e6e0, 0xd8d6d0, 0x3a3c40]), wood = pick([0x8a6040, 0x6a4a30, 0xa07850]);
  flat("dground", -w / 2 + 0.2, -d / 2 + 0.2, w / 2 - 0.2, d / 2 - 0.2, 0.035, pick([COL.grass, COL.grass2]));
  const ax0 = -w / 2 + 1, ax1 = w / 2 - 1, z0 = -d / 2 + 1.2, z1 = d / 2 - 4.6;
  // ground box: glass walls front, solid back
  box("house", ax0, 0, z0, ax0 + (ax1 - ax0) * 0.62, 3.2, z1, wall, { top: "trim", topCol: 0x4a4c50, faces: "sew" });
  glassBox(ax0 + 0.2, 0.1, z1 - 0.12, ax0 + (ax1 - ax0) * 0.62 - 0.2, 3.0, z1, 0x2c3a4a);
  box("trim", ax0, 3.0, z0, ax0 + (ax1 - ax0) * 0.62, 3.2, z1, wall, { top: false, faces: "n" });
  // upper box cantilevered the other way, wood band
  const ux0 = ax0 + (ax1 - ax0) * 0.3;
  box("house", ux0, 3.2, z0 + 0.6, ax1, 6.2, z1 + 1.0, wall, { vo: 3.4, top: "trim", topCol: 0x4a4c50, bottom: true });
  box("trim", ux0 - 0.05, 3.2, z1 + 0.98, ax1 + 0.05, 3.6, z1 + 1.06, wood, { top: false });
  glassBox(ux0 + 1, 3.8, z1 + 1.0, ax1 - 1, 5.8, z1 + 1.1, 0x26323e);
  box("trim", ax0 + (ax1 - ax0) * 0.62, 0, z0 + 0.6, ax1, 3.2, z1 - 3, wood);                    // wood-clad garage block
  solid(ax0, z0, ax1, z1, 3.2); solid(ux0, z0 + 0.6, ax1, z1 + 1.0, 6.2);
  // pool and deck in front of the glass
  const pw = Math.min(5.2, (ax1 - ax0) * 0.45);
  flat("dground", ax0 + 0.4, z1 + 0.3, ax0 + 0.4 + pw + 1.2, d / 2 - 0.4, 0.045, 0xd8d2c4);
  flat("dground", ax0 + 1, z1 + 0.9, ax0 + 1 + pw, d / 2 - 1.0, 0.055, 0x3aa6c8);
  flat("dground", ax1 - 3.4, z1 - 3, ax1 - 0.4, d / 2, 0.045, 0x5a5c60);                        // driveway
  // low wall along the street
  box("dtrim", -w / 2 + 0.2, 0, d / 2 - 0.5, ax1 - 3.6, 0.9, d / 2 - 0.25, wall);
}

/* ---------------- 9. warehouse ---------------- */
export function warehouse(lot, o = {}) {
  const { w, d } = lot, col = pick(COL.ind), H = o.h ?? rr(8, 13);
  const px = w / 2 - 0.4, z0 = -d / 2 + 0.4, z1 = d / 2 - (o.yard ?? rr(5, 9));
  box("ind", -px, 0, z0, px, H, z1, col, { vo: H - 4.5 * 4 + 0.2, uo: rr(0, 20), top: false });
  gable("metal", -px, z0, px, z1, H, Math.min(o.maxRise ?? Infinity, rr(1.2, 2.2)), 0x8a9098, true, 0.3, "ind", col);
  solid(-px, z0, px, z1, H);
  // loading docks: dark roll-up doors, bumpers, a dock apron
  const n = Math.max(2, Math.floor((2 * px) / 5));
  const ax = R() < 0.5 ? -1 : 1;   // the office annex's end (no loading door behind it)
  const ax0 = ax > 0 ? px - 6 : -px, ax1 = ax > 0 ? px : -px + 6;
  for (let k = 0; k < n; k++) {
    const x = -px + (k + 0.5) * ((2 * px) / n);
    if (x + 1.6 > ax0 && x - 1.6 < ax1) continue;
    box("trim", x - 1.6, 1.1, z1, x + 1.6, 4.4, z1 + 0.06, k % 3 === 2 ? 0x8a4a2a : 0x5a6068, { top: false });
    for (let s = 1; s < 6; s++) box("dtrim", x - 1.6, 1.1 + s * 0.55, z1 + 0.06, x + 1.6, 1.13 + s * 0.55, z1 + 0.09, 0x3a3e44, { top: false });
    box("dtrim", x - 1.5, 0.9, z1 + 0.06, x - 1.2, 1.3, z1 + 0.3, 0x1a1a1a); box("dtrim", x + 1.2, 0.9, z1 + 0.06, x + 1.5, 1.3, z1 + 0.3, 0x1a1a1a);
    box("glow", x - 0.3, 4.6, z1 + 0.06, x + 0.3, 4.8, z1 + 0.3, 0xffe0a0);
  }
  box("trim", -px, 0, z1, px, 1.1, z1 + 2.2, 0x8a8a84);
  solid(-px, z1, px, z1 + 2.2, 1.1, false);
  flat("dground", -px, z1 + 2.2, px, d / 2 - 0.3, 0.04, 0x4a4c50);
  // office annex on one end, 3 cm proud of the warehouse wall (any closer flickers from far away)
  box("apt", ax0, 0, z1 - 0.01, ax1, 6.2, z1 + 0.03, 0xd8d4cc, { top: false, faces: "n", vo: 0.2 });
  // trailers parked along the yard, clear of the apron (only when the yard is deep enough to hold them)
  const nt = Math.min(o.trailers ?? Math.floor(rr(0, 3)), Math.floor((2 * px) / 13));
  if (o.trailers !== false && d / 2 - 0.3 - (z1 + 2.4) >= 2.6) for (let k = 0; k < nt; k++) trailer(-px + 6.3 + k * 13, z1 + 2.4 + 1.3, true);
}
export function trailer(x, z, alongX, col = pick([0xe8e8e4, 0xb5442f, 0x2f6fb5, 0x8a8f96])) {
  const L = 12, W = 2.5;
  if (alongX) { box("trim", x - L / 2, 1.1, z - W / 2, x + L / 2, 4.0, z + W / 2, col); for (const s of [-1, 1]) box("dtrim", x + s * (L / 2 - 1.5) - 0.6, 0, z - W / 2 + 0.1, x + s * (L / 2 - 1.5) + 0.6, 1.1, z + W / 2 - 0.1, 0x1a1a1a, { top: false }); solid(x - L / 2, z - W / 2, x + L / 2, z + W / 2, 4.0, false); }
  else { box("trim", x - W / 2, 1.1, z - L / 2, x + W / 2, 4.0, z + L / 2, col); for (const s of [-1, 1]) box("dtrim", x - W / 2 + 0.1, 0, z + s * (L / 2 - 1.5) - 0.6, x + W / 2 - 0.1, 1.1, z + s * (L / 2 - 1.5) + 0.6, 0x1a1a1a, { top: false }); solid(x - W / 2, z - L / 2, x + W / 2, z + L / 2, 4.0, false); }
}
export function container(x, y, z, alongX, col) {
  const L = 6, W = 2.44, H = 2.6;
  const [x0, z0, x1, z1] = alongX ? [x - L / 2, z - W / 2, x + L / 2, z + W / 2] : [x - W / 2, z - L / 2, x + W / 2, z + L / 2];
  box("trim", x0, y, z0, x1, y + H, z1, col);
  // corrugation ribs on the long sides
  for (let k = 1; k < 8; k++) { const t = -L / 2 + (k * L) / 8; if (alongX) box("dtrim", x + t - 0.05, y + 0.1, z0 - 0.04, x + t + 0.05, y + H - 0.1, z1 + 0.04, col, { top: false, faces: "ns" }); else box("dtrim", x0 - 0.04, y + 0.1, z + t - 0.05, x1 + 0.04, y + H - 0.1, z + t + 0.05, col, { top: false, faces: "ew" }); }
  return [x0, z0, x1, z1, y + H];
}

/* ---------------- 10. hotel ---------------- */
export function hotel(lot, o = {}) {
  const { w, d } = lot, H = o.h ?? rr(45, 80), col = o.col ?? pick([0xd8c8b0, 0xc8b8a0, 0xe0d8cc, 0xb8a890]);
  const px = w / 2 - 0.3, pz = d / 2 - 0.3, pod = 9;
  // podium with tall lobby glass and a porte-cochere
  box("shop", -px, 5, -pz, px, pod, pz - 1.5, pick(COL.stone), { vo: 5 });
  box("trim", -px, 0, -pz, px, 5, pz - 2.5, pick(COL.stone), { top: false });
  glassBox(-px + 1, 0.2, pz - 2.6, px - 1, 4.8, pz - 2.45, 0x3a3020);
  box("trim", -px, 4.8, pz - 2.5, px, 5, pz - 1.5, 0xc8c0b0, { top: false, bottom: true });
  box("trim", -5, 4.2, pz - 2.5, 5, 4.7, pz + 0.6, 0x2a2420);
  box("glow", -4.6, 4.15, pz - 2.2, 4.6, 4.2, pz + 0.3, 0xffe2b0, { top: false, faces: "", bottom: true });
  for (const sx of [-4.4, 4.4]) cyl("trim", sx, 0, pz - 0.1, 0.3, 4.2, 0xe8e0d0, 10, false);
  solid(-px, -pz, px, pz - 1.5, pod);
  // tower slab with vertical accent strips
  const tx0 = -px + 1.5, tx1 = px - 1.5, tz0 = -pz + 2, tz1 = pz - 4;
  box("apt", tx0, pod, tz0, tx1, H, tz1, col, { vo: pod });
  solid(tx0, tz0, tx1, tz1, H);
  for (const x of [tx0 + 0.4, 0, tx1 - 0.4]) box("trim", x - 0.35, pod, tz1, x + 0.35, H + 1.25, tz1 + 0.4, 0xf0ece4);
  box("trim", tx0 - 0.2, H, tz0 - 0.2, tx1 + 0.2, H + 1.2, tz1 + 0.2, 0xf0ece4);
  // rooftop name, lit at night, on the front and back
  const sid = o.sign ?? SIGN_ID["HOTEL ALTAIR"];
  box("metal", -6, H + 1.2, tz1 - 1.3, 6, H + 4.2, tz1 - 1.1, 0x2a2d33);
  sign("sign", sid, 0, H + 1.4, tz1 - 1.05, 11.4, 2.6);
  sign("sign", sid, 0, H + 1.4, tz1 - 1.35, 11.4, 2.6, -1);
  if (o.lobbySign !== false) sign("sign", sid, 0, 5.4, pz - 1.45, 8, 1.0);
  if (o.roof === "terrace") hotelTerrace(tx0 - 0.2, tz0 - 0.2, tx1 + 0.2, tz1 + 0.2, H + 1.2, pz, tz1);
}
// stage 19.2: a roof terrace on a hotel (Hotel Altair): decking, benches, umbrella tables, planters, string
// lights and a glass rail, with a lift booth tied to a call point at the lobby doors
function hotelTerrace(x0, z0, x1, z1, y, pz, tz1) {
  RT.roofFloor(x0, z0, x1, z1, y, 1.5);
  const lz = (z0 + tz1 - 1.6) / 2;   // a jump ledge off the east end, through a gap in the rail
  RT.roofRail(x0 + 0.15, z0 + 0.15, x1 - 0.15, z1 - 0.15, y, true, { side: "e", c: lz, w: 1.6 });
  RT.jumpLedge("e", lz, x1, y);
  RT.roofCol(-6, tz1 - 1.3, 6, tz1 - 1.1, y, y + 3);   // the rooftop name's frame
  const door = RT.liftBooth(x0 + 0.45, z0 + 0.45, x0 + 2.65, z0 + 2.65, y, "e");
  RT.liftPost(5.8, pz - 1.15);
  RT.linkLift({ x: 0, z: pz - 0.8, h: 0 }, door, y, "hotel");
  const dz1 = tz1 - 1.6;
  RT.decking(x0 + 4.4, z0 + 0.45, x1 - 0.5, dz1, y);
  for (const x of [-6, -1, 4, 8.5]) RT.roofBench(x, z0 + 0.8, y, 1);
  const cols = [0xd8341e, 0xf2efe6, 0x2a6ab0];
  [-5, 0, 5].forEach((x, k) => RT.umbrellaTable(x, (z0 + dz1) / 2 + 0.4, y, cols[k]));
  RT.roofPlanter(x1 - 1.6, z0 + 1.0, y, 0.8, 0.8); RT.roofPlanter(x1 - 1.6, dz1 - 0.5, y, 0.8, 0.8);
  RT.roofPlanter(x0 + 4.0, dz1 - 0.5, y, 0.8, 0.8);
  RT.stringLights(x0 + 4.8, x1 - 0.7, dz1 - 0.15, y);
}

/* ---------------- 11. parking garage ---------------- */
export function parkingGarage(lot, o = {}) {
  const { w, d } = lot, levels = o.levels ?? Math.round(rr(3, 5)), lh = 3.1;
  const px = w / 2 - 0.4, pz = d / 2 - 0.4, H = levels * lh;
  const conc = 0xb8b4ac;
  flat("dground", -px, -pz, px, pz, 0.04, 0x55575c);
  for (let l = 1; l <= levels; l++) {
    const y = l * lh;
    box("trim", -px, y - 0.35, -pz, px, y, pz, conc, { bottom: true });   // deck (its floor shows through the open sides)
    // parapet band with a painted stripe (side bands fit between the front and back ones: no doubled corners)
    for (const [a, b, c, e] of [[-px, pz - 0.25, px, pz], [-px, -pz, px, -pz + 0.25], [-px, -pz + 0.25, -px + 0.25, pz - 0.25], [px - 0.25, -pz + 0.25, px, pz - 0.25]]) box("trim", a, y, b, c, y + 1.0, e, conc, { top: true });
    box("dtrim", -px - 0.02, y + 0.55, pz, px + 0.02, y + 0.75, pz + 0.02, pick([0xe0b030, 0x2a6ab0, 0xc04030]), { top: false, faces: "n" });
    // cars on the deck
    for (let k = 0; k < 6; k++) if (R() < 0.45) lotCar(-px + 2.5 + k * ((2 * px - 5) / 5), R() < 0.5 ? pz - 3.2 : -pz + 3.2, false, pick([0x7c8896, 0x54606e, 0x8c6a5a, 0xd8d8d4, 0x1c1d22, 0x8a2a2a]), "dtrim", y);
  }
  // columns
  for (let i = 0; i <= 4; i++) for (const zz of [-pz + 0.35, 0, pz - 0.35]) { const x = -px + 0.35 + (i / 4) * (2 * px - 0.7); box("trim", x - 0.25, 0, zz - 0.25, x + 0.25, H, zz + 0.25, conc, { top: false }); }
  // stair core with the sign
  box("trim", px - 3.2, 0, -pz - 0.05, px + 0.05, H + 2.4, -pz + 3.2, 0x8a8f96);   // 5 cm proud of the deck edges
  sign("sign", SIGN_ID.PARKING, 0, H + 0.2, pz + 0.04, Math.min(2 * px - 2, 7), 0.9);
  // the whole volume is solid (you can't drive in), the roof deck is walkable
  solid(-px, -pz, px, pz, H);
  solid(px - 3.2, -pz, px, -pz + 3.2, H + 2.4);
}

/* ---------------- 12. bank with columns ---------------- */
export function bank(lot, o = {}) {
  const { w, d } = lot, stone = 0xe2dccd, px = w / 2 - 0.5, front = d / 2 - 2.2, back = -d / 2 + 0.4, H = 12;
  // steps + plinth
  for (let s = 0; s < 3; s++) box("trim", -px + s * 0.1, s * 0.35, front - 0.2, px - s * 0.1, (s + 1) * 0.35, front + 1.6 - s * 0.5, stone);
  box("shop", -px, 1.05, back, px, H - 0.2, front - 2.6, stone, { vo: 1.2, top: false });   // the roof box caps it
  // portico: columns, entablature, pediment
  for (let k = 0; k < 6; k++) cyl("trim", -px + 1.2 + (k / 5) * (2 * px - 2.4), 1.05, front - 0.9, 0.45, H - 2.6, 0xf2ece0, 12, false, 0.38);
  box("trim", -px - 0.05, H - 1.55, front - 2.7, px + 0.05, H, front + 0.1, stone);
  gable("trim", -px, front - 2.7, px, front + 0.1, H, 2.2, 0xd8d0c0, true, 0.2);
  box("trim", -px, H - 0.2, back, px, H + 0.6, front - 2.6, 0xd2cbbb);
  door(0, front - 2.58, 0x3a2a1a, 2.4, 4.2);
  sign("sign", o.sign ?? SIGN_ID["DISTRICT TRUST"], 0, H - 1.3, front + 0.12, Math.min(2 * px - 2, 12), 1.0);
  solid(-px, back, px, front - 0.4, H);
}

/* ---------------- landmarks (whole block, frame at the block centre, front = +z) ---------------- */
const B = 34, LS = B / 2 - 2.4;   // landmark structures stay 2.4 m inside the block (sidewalk loop outside)
// central plaza: paving, a two-tier fountain, planters with trees, benches, a kiosk
export function plaza(addTree) {
  const S = B / 2 - 0.2;
  flat("ground", -S, -S, S, S, 0.035, 0xb8ada0);
  for (let i = -6; i <= 6; i++) { flat("dground", i * 2.6 - 0.08, -S, i * 2.6 + 0.08, S, 0.04, 0x9a9084); flat("dground", -S, i * 2.6 - 0.08, S, i * 2.6 + 0.08, 0.04, 0x9a9084); }
  disc("ground", 0, 0.048, 0, 10.5, 0xc8bcae, 32);
  // fountain
  cyl("trim", 0, 0, 0, 5.6, 0.7, 0xd8d0c4, 24, false); disc("dground", 0, 0.62, 0, 5.3, 0x3a8aa8, 24);
  cyl("trim", 0, 0, 0, 1.0, 1.6, 0xd8d0c4, 12); cyl("trim", 0, 1.6, 0, 2.4, 0.3, 0xd8d0c4, 16);
  disc("dground", 0, 1.88, 0, 2.2, 0x4a9ab8, 16);
  cyl("trim", 0, 1.9, 0, 0.35, 1.4, 0xd8d0c4, 8); cyl("dglass", 0, 3.3, 0, 0.12, 1.6, 0xbfe6ff, 6, true, 0.02);
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; cyl("dglass", Math.cos(a) * 3.6, 0.6, Math.sin(a) * 3.6, 0.05, 0.9, 0xbfe6ff, 4, true, 0.01); }
  solid(-5.6, -5.6, 5.6, 5.6, 0.7, false);
  // planters with trees around, benches facing the fountain
  for (const [x, z] of [[-11, -11], [11, -11], [-11, 11], [11, 11], [0, -13.5], [0, 13.5], [-13.5, 0], [13.5, 0]]) {
    box("trim", x - 1.3, 0, z - 1.3, x + 1.3, 0.6, z + 1.3, 0x8a8278); flat("dground", x - 1.15, z - 1.15, x + 1.15, z + 1.15, 0.58, 0x4a3a2a);
    solid(x - 1.3, z - 1.3, x + 1.3, z + 1.3, 0.6, false); addTree(...wpt(x, z), 1.1);
  }
  for (const [x, z, ax] of [[-7.5, 0, false], [7.5, 0, false], [0, -7.5, true], [0, 7.5, true], [-7, -7, true], [7, 7, true]]) bench(x, z, ax);
  // kiosk
  box("trim", 9, 0, -3, 12, 2.6, 0, 0x2a5a4a); box("trim", 8.6, 2.6, -3.4, 12.4, 2.9, 0.4, 0xe8e0d0); solid(9, -3, 12, 0, 2.6, false);
  // a sculpture: stacked rings
  cyl("metal", -10, 0, 4, 0.6, 0.8, 0x3a3e46, 8); cyl("metal", -10, 0.8, 4, 0.2, 3.2, 0xb8862a, 6, true, 0.08);
}

// car dealership: glass showroom, display cars on a forecourt, pennant poles
export function dealership() {
  const S = LS;
  flat("ground", -S, -S, S, S, 0.035, 0x4a4c52);
  const z0 = -S + 0.5, z1 = -1;
  glassBox(-12, 0, z1 - 0.15, 12, 6.2, z1, 0x2a3c50);
  for (let k = 0; k <= 8; k++) box("dtrim", -12 + k * 3 - 0.08, 0, z1 - 0.1, -12 + k * 3 + 0.08, 6.2, z1 + 0.05, 0xd8dce2, { top: false });
  box("trim", -12, 0, z0, 12, 6.2, z1 - 0.15, 0xd8dce2, { faces: "sew", top: false });
  box("trim", -12.4, 6.2, z0 - 0.4, 12.4, 7.0, z1 + 1.6, 0xe8ecf0);
  box("glow", -11.6, 6.15, z1 + 0.2, 11.6, 6.2, z1 + 1.4, 0xf2f6ff, { top: false, faces: "", bottom: true });
  sign("sign", SIGN_ID["AUTO MALL"], 0, 6.25, z1 + 1.62, 12, 0.7);
  solid(-12, z0, 12, z1, 7);
  for (let k = 0; k < 4; k++) lotCar(-8.5 + k * 5.6, -6, false, pick([0xc8161c, 0xd8d8d4, 0x1c2a5a, 0xf2c12e, 0x2c8a5a, 0x1c1d22]), "trim");
  // forecourt: rows of cars under bunting
  const cols = [0xc8161c, 0xd8d8d4, 0x1c2a5a, 0xf2c12e, 0x2c8a5a, 0x1c1d22, 0x8a8f96, 0xd8641e];
  for (let r = 0; r < 2; r++) for (let k = 0; k < 5; k++) lotCar(-10 + k * 5, 5 + r * 6, false, cols[(k + r * 3) % cols.length]);
  for (let k = 0; k < 4; k++) { const x = -12 + k * 8; cyl("dmetal", x, 0, S - 0.6, 0.08, 6, 0xd8dce2, 6); box("dsign", x - 0.02, 3.8, S - 0.6, x + 0.02, 5.9, S + 0.3, pick([0xc8161c, 0x2a7bd4, 0xf2c12e]), { top: false }); }
  for (const s of [-1, 1]) { cyl("metal", s * 13.6, 0, 1.5, 0.35, 9, 0xb8bcc2, 8); box("metal", s * 13.6 - 1.8, 7, 1.1, s * 13.6 + 1.8, 9.6, 1.9, 0x0f2a3a); sign("sign", SIGN_ID["AUTO MALL"], s * 13.6, 7.6, 1.92, 3.4, 1.4); }
}
// shopping centre: two-storey box, glass atrium, big sign, parking lot with bays
export function mall() {
  const S = LS;
  flat("ground", -S, -S, S, S, 0.035, 0x46484e);
  const z0 = -S + 0.3, z1 = -1.5, H = 10;
  box("shop", -S + 0.3, 0, z0, S - 0.3, H, z1, 0xd8ccbc, { vo: 1, top: "trim", topCol: 0x8a8a88 });
  solid(-S + 0.3, z0, S - 0.3, z1, H);
  glassBox(-5, 0, z1, 5, H + 3, z1 + 2.5, 0x324660);
  box("trim", -5.3, H + 3, z1 - 0.2, 5.3, H + 3.5, z1 + 2.8, 0xe8e0d4);
  solid(-5, z1, 5, z1 + 2.5, H + 3);
  box("trim", -S + 0.33, 3.6, z1 - 0.02, S - 0.33, 4.2, z1 + 1.8, 0x3a1640);
  sign("sign", SIGN_ID["SUNDOWN MALL"], 0, H - 2.6, z1 + 2.52, 12, 1.6);
  sign("dsign", SIGN_ID["PHARMACY"], -11, 4.25, z1 + 0.02, 5.6, 0.7); sign("dsign", SIGN_ID["STARLIGHT CINEMA"], 11, 4.25, z1 + 0.02, 6.2, 0.7);
  glassBox(-S + 1, 0.2, z1 - 0.02, -6, 3.5, z1 + 0.02, 0x3a4a5a); glassBox(6, 0.2, z1 - 0.02, S - 1, 3.5, z1 + 0.02, 0x3a4a5a);
  roofStuff(-S + 0.5, z0, S - 0.5, z1, H, 4);
  // parking: two rows of bays, some cars, cart corral
  for (const z of [4, 10]) { parkingBays(-S + 1.5, z + 2.6, 10, 2.6, 5.2, 1); }
  for (let k = 0; k < 20; k++) if (R() < 0.5) lotCar(-S + 2.8 + (k % 10) * 2.6, k < 10 ? 4.3 : 10.3, false, pick([0x7c8896, 0x54606e, 0x8c6a5a, 0x9aa0a8, 0xd8d8d4, 0x1c1d22, 0x8a2a2a]));
  box("dmetal", S - 1.4, 0, 3, S - 1.2, 1.0, 7, 0x8a8f96);
}
// gas station: canopy over pumps, kiosk, tall price sign
export function gasStation() {
  const S = LS;
  flat("ground", -S, -S, S, S, 0.035, 0x55575c);
  // canopy
  box("trim", -9, 5.2, -1, 9, 6.2, 9, 0xe8e6e2);
  box("trim", -9, 5.8, 8.98, 9, 6.2, 9.1, 0xb3261e, { top: false, faces: "n" });
  box("glow", -8.4, 5.15, -0.4, 8.4, 5.2, 8.4, 0xf6f6ff, { top: false, faces: "", bottom: true });
  for (const x of [-5, 5]) for (const z of [1.5, 6.5]) { box("trim", x - 0.25, 0, z - 0.25, x + 0.25, 5.2, z + 0.25, 0xd8d6d0, { top: false }); solid(x - 0.25, z - 0.25, x + 0.25, z + 0.25, 5.2, false); }
  for (const x of [-5, 5]) { // pump islands
    box("trim", x - 0.7, 0, 0.8, x + 0.7, 0.25, 7.2, 0xc8c4bc); solid(x - 0.7, 0.8, x + 0.7, 7.2, 0.25, false);
    for (const z of [2.6, 5.4]) { box("trim", x - 0.4, 0.25, z - 0.3, x + 0.4, 2.1, z + 0.3, 0xe8e6e2); box("trim", x - 0.42, 1.6, z - 0.32, x + 0.42, 2.12, z + 0.32, 0xb3261e); box("dglass", x - 0.3, 1.0, z - 0.33, x + 0.3, 1.45, z - 0.3, 0x204060, { top: false }); solid(x - 0.4, z - 0.3, x + 0.4, z + 0.3, 2.1, false); hazardAt("pump", x, z, 0.25); }
  }
  solid(-9, -1, 9, 9, 6.2, false);
  // kiosk shop at the back
  box("trim", -8, 0, -S + 0.5, 8, 4.4, -6.3, 0xe8e4dc);   // the shop front sits in the last 0.3 m
  shopFront(-8, 8, -6, 4.4, { sign: SIGN_ID["FUEL  24H"], signCol: 0xb3261e, signLayer: "sign" });
  solid(-8, -S + 0.5, 8, -6, 4.4);
  // price pole by the street corner
  box("metal", 11.5, 0, 11.6, 12.1, 7.5, 12.2, 0x3a3e46); box("trim", 10.2, 5.2, 11.5, 13.4, 8.6, 12.3, 0xe8e6e2);
  sign("sign", SIGN_ID["FUEL  24H"], 11.8, 7.6, 12.32, 3, 0.8);
  box("glow", 10.5, 5.5, 12.31, 13.1, 7.3, 12.33, 0xffd34d, { top: false, faces: "n" });
  solid(11.5, 11.6, 12.1, 12.2, 7.5, false);
  // air pump, bins
  box("dtrim", -13, 0, 6, -12.2, 1.4, 6.6, 0x2a6ab0); cyl("dtrim", -11, 0, 10.5, 0.3, 0.9, 0x2a4a3a, 8);
}
// construction site: half-built tower frame, a tower crane, fence, site cabins, cones and barriers
export function construction() {
  const S = LS;
  flat("ground", -S, -S, S, S, 0.035, 0x7a6a56);
  const fx0 = -9, fx1 = 9, fz0 = -12, fz1 = 4, floors = 6;
  for (let f = 1; f <= floors; f++) {
    const y = f * 3.6;
    box("trim", fx0, y - 0.3, fz0, f === floors ? fx0 + 9 : fx1, y, fz1, 0xb8b4ac, { bottom: true });
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 3; j++) {
      const x = fx0 + (i / 4) * (fx1 - fx0), z = fz0 + (j / 3) * (fz1 - fz0);
      if (f === floors && x > fx0 + 9) continue;
      box("trim", x - 0.25, y - 3.6, z - 0.25, x + 0.25, y - 0.3, z + 0.25, 0xa8a49c, { top: false });
    }
  }
  for (let i = 0; i <= 4; i++) box("dmetal", fx0 + i * 2.25 - 0.04, floors * 3.6, fz0, fx0 + i * 2.25 + 0.04, floors * 3.6 + 2.5, fz0 + 0.08, 0x7a5a3a, { top: false });  // rebar starters
  solid(fx0, fz0, fx1, fz1, 3.6 * (floors - 1)); solid(fx0, fz0, fx0 + 9, fz1, 3.6 * floors);
  // tower crane: mast, cab, jib, counter-jib, counterweight, hook
  const mx = 10.5, mz = -6, mh = 42;
  box("metal", mx - 0.9, 0, mz - 0.9, mx + 0.9, mh, mz + 0.9, 0xf2c12e);
  for (let y = 2; y < mh; y += 3) { box("dmetal", mx - 0.95, y, mz - 0.95, mx + 0.95, y + 0.12, mz + 0.95, 0x3a3020, { top: false }); }
  box("metal", mx - 1.3, mh, mz - 1.3, mx + 1.3, mh + 2.2, mz + 1.3, 0xf2c12e);
  box("glass", mx + 1.3, mh, mz - 0.8, mx + 2.6, mh + 2, mz + 0.8, 0x304050);
  box("metal", mx - 30, mh + 2.2, mz - 0.5, mx + 1.3, mh + 3.2, mz + 0.5, 0xf2c12e);
  box("metal", mx + 1.3, mh + 2.2, mz - 0.5, mx + 9, mh + 3.0, mz + 0.5, 0xf2c12e);
  box("trim", mx + 6, mh + 0.8, mz - 1, mx + 9.05, mh + 3.05, mz + 1, 0x8a8f96);
  box("metal", mx - 0.3, mh + 3.2, mz - 0.3, mx + 0.3, mh + 9, mz + 0.3, 0xf2c12e);
  box("dmetal", mx - 22.04, mh - 12, mz - 0.04, mx - 21.96, mh + 2.2, mz + 0.04, 0x30333a, { top: false });
  box("dmetal", mx - 22.4, mh - 13, mz - 0.4, mx - 21.6, mh - 12, mz + 0.4, 0xf2c12e);
  solid(mx - 0.9, mz - 0.9, mx + 0.9, mz + 0.9, mh);
  // site cabins, material piles, cones, barriers, a hoarding fence with a gate gap
  for (let k = 0; k < 2; k++) { box("trim", -13.4, k * 2.6, 7.5, -7.4, (k + 1) * 2.6, 10, 0xe8e4dc); box("dglass", -12.4, k * 2.6 + 1.1, 10, -8.4, k * 2.6 + 2.0, 10.05, 0x304050, { top: false }); }
  solid(-13.4, 7.5, -7.4, 10, 5.2);
  for (let k = 0; k < 4; k++) box("trim", -4 + k * 1.2, 0, 9, -3.2 + k * 1.2, 0.6, 12, 0x8a6a4a);
  box("trim", 3, 0, 9, 7, 1.0, 11.5, 0x9a9890);
  const fenceH = 2.2;
  for (const [a, b, c, e] of [[-S + 0.2, -S + 0.2, S - 0.2, -S + 0.35], [-S + 0.2, -S + 0.35, -S + 0.35, S - 0.35], [S - 0.35, -S + 0.35, S - 0.2, S - 0.35], [-S + 0.2, S - 0.35, -4, S - 0.2], [4, S - 0.35, S - 0.2, S - 0.2]]) {
    box("trim", a, 0, b, c, fenceH, e, 0x2a5a8a); solid(a, b, c, e, fenceH, false);
  }
  for (let k = 0; k < 7; k++) cone(-3.2 + k * 1.05, S - 1.0);
  for (const x of [-6.5, 6.5]) barrier(x, S - 1.4, true);
  for (const [x, z] of [[10.8, 6], [11.6, 6.4], [11, 7.05], [-6.2, 8.4]]) propAt("barrel", x, z, x * 1.7);   // explosive barrels
}
// cones, barriers, bins, news boxes and sign posts are street objects that tip and slide when hit (street-props.js,
// stage 19.3): they're registered there (world spot and turn) and drawn as instanced meshes, not into the city mesh
function propAt(kind, x, z, turn, col) { const w = RT.worldPoint(x, z, 0, turn); addProp(kind, w.x, w.z, w.h, col); }
// gas pumps blow up in a blast or under fire (chain-boom.js, priority edit P3); registered by their spot only
function hazardAt(kind, x, z, y) { const w = RT.worldPoint(x, z, 0, 0); addHazard(kind, w.x, w.z, y); }
export function cone(x, z) { propAt("cone", x, z, 0); }
export function barrier(x, z, alongX) { propAt("barrier", x, z, alongX ? 0 : Math.PI / 2); }
// mansion: a big house with wings, columned porch, circular drive and fountain, pool, hedges, gate
export function mansion(addTree) {
  const S = LS;
  flat("ground", -S, -S, S, S, 0.035, 0x4f7f3a);
  const wall = 0xf0e8d8, roof = 0x4a4d55, H = 7;
  box("house", -7, 0, -11, 7, H, -2, wall, { vo: 0.3, top: false });
  gable("trim", -7, -11, 7, -2, H, 3.2, roof, true, 0.5, "house", wall);
  for (const s of [-1, 1]) { box("house", s > 0 ? 7 : -13, 0, -10, s > 0 ? 13 : -7, 4.4, -3, wall, { vo: 0.3, top: false }); gable("trim", s > 0 ? 7 : -13, -10, s > 0 ? 13 : -7, -3, 4.4, 2, roof, false, 0.4, "house", wall); }
  solid(-7, -11, 7, -2, H); solid(-13, -10, 13, -3, 4.4);
  for (let k = 0; k < 4; k++) cyl("trim", -3 + k * 2, 0.4, -0.6, 0.3, 5.6, 0xfaf6ee, 10, false);
  box("trim", -4, 0, -2, 4, 0.4, -0.2, 0xd8d0c0); box("trim", -4.2, 6, -2.2, 4.2, 6.6, 0, 0xfaf6ee);
  gable("trim", -4.2, -2.2, 4.2, 0.2, 6.6, 1.4, 0xfaf6ee, true, 0.1);
  door(0, -1.98, 0x4a2a1a, 1.8, 3.2);
  // circular drive with a fountain
  disc("dground", 0, 0.04, 7, 7, 0xa8a49a, 28); disc("dground", 0, 0.05, 7, 3.6, 0x4f7f3a, 20);
  cyl("trim", 0, 0, 7, 2.2, 0.6, 0xe0dace, 16, false); disc("dground", 0, 0.55, 7, 2.0, 0x3a8aa8, 16); cyl("trim", 0, 0, 7, 0.3, 1.8, 0xe0dace, 8);
  solid(-2.2, 4.8, 2.2, 9.2, 0.6, false);
  flat("dground", -2.2, 13, 2.2, S, 0.045, 0xa8a49a);
  // pool behind
  flat("dground", -6, -S + 0.3, 6, -11.6, 0.045, 0xe0d8c8); flat("dground", -4.5, -S + 0.9, 4.5, -12.2, 0.055, 0x3aa6c8);
  // hedges and gate along the street, trees
  for (const s of [-1, 1]) { box("dtrim", s > 0 ? 2.6 : -S + 0.3, 0, S - 1.2, s > 0 ? S - 0.3 : -2.6, 1.6, S - 0.3, COL.hedge); solid(s > 0 ? 2.6 : -S + 0.3, S - 1.2, s > 0 ? S - 0.3 : -2.6, S - 0.3, 1.6, false); box("trim", s * 2.6 - 0.4, 0, S - 1.3, s * 2.6 + 0.4, 2.4, S - 0.25, 0xd8d0c0); }
  for (const [x, z] of [[-12.5, 5], [12.5, 5], [-12.5, 10.5], [12.5, 10.5], [-12.5, -12.5], [12.5, -12.5]]) addTree(...wpt(x, z), 1.3);
}
// a park block with paths, a basketball court, a playground and benches
export function courtsPark(addTree) {
  const S = LS;
  flat("ground", -S, -S, S, S, 0.035, 0x4f7a3a);
  flat("dground", -B / 2 + 1, -1, B / 2 - 1, 1, 0.042, 0xc8bca8); for (const s of [-1, 1]) flat("dground", -1, s > 0 ? 1 : -B / 2 + 1, 1, s > 0 ? B / 2 - 1 : -1, 0.042, 0xc8bca8);
  // basketball court (north-west quarter)
  const cx0 = -S + 1.2, cx1 = -2, cz0 = 2.2, cz1 = S - 1.2;
  flat("ground", cx0, cz0, cx1, cz1, 0.045, 0x2a6a8a); flat("dground", cx0 + 0.8, cz0 + 0.8, cx1 - 0.8, cz1 - 0.8, 0.05, 0xc0603a);
  const lx = (cx0 + cx1) / 2;
  flat("paint", lx - 0.06, cz0 + 0.8, lx + 0.06, cz1 - 0.8, 0.055, 0xffffff); disc("paint", lx, 0.056, (cz0 + cz1) / 2, 1.8, 0xffffff, 16);
  for (const [x, s] of [[cx0 + 0.9, 1], [cx1 - 0.9, -1]]) {
    cyl("dmetal", x, 0, (cz0 + cz1) / 2, 0.1, 3.4, 0x3a3e46, 6); box("dtrim", x + s * 0.05, 2.9, (cz0 + cz1) / 2 - 0.9, x + s * 0.12, 3.95, (cz0 + cz1) / 2 + 0.9, 0xf2f2f2);
    cyl("dmetal", x + s * 0.45, 3.05, (cz0 + cz1) / 2, 0.24, 0.04, 0xd8641e, 10, false);
  }
  for (const [a, b, c, e] of [[cx0, cz0, cx1, cz0 + 0.05], [cx0, cz1 - 0.05, cx1, cz1], [cx0, cz0 + 0.05, cx0 + 0.05, cz1 - 0.05], [cx1 - 0.05, cz0 + 0.05, cx1, cz1 - 0.05]]) { box("dmetal", a, 0, b, c, 3, e, 0x3a5a3a, { top: false }); }
  // playground (south-east): slide, swings, sandbox
  flat("dground", 2.5, -S + 1.5, S - 1.5, -2.5, 0.045, 0xd8c08a);
  box("trim", 5, 0, -11, 7, 2.2, -9, 0xd8341e); slab("trim", 7, 2.2, -10, 11, 0.2, -10, 0.9, 0.1, 0xf2c12e);
  for (const x of [5, 9]) box("dmetal", x - 0.08, 0, -6.08, x + 0.08, 2.6, -5.92, 0x2a6ab0, { top: false });
  box("dmetal", 4.9, 2.6, -6.1, 9.1, 2.75, -5.9, 0x2a6ab0);
  for (const x of [6.2, 7.8]) { box("dmetal", x - 0.02, 0.5, -6.02, x + 0.02, 2.6, -5.98, 0x8a8f96, { top: false }); box("dtrim", x - 0.3, 0.45, -6.12, x + 0.3, 0.52, -5.88, 0x1a1a1a); }
  solid(5, -11, 7, -9, 2.2, false);
  // benches along the paths, trees in the other quarters
  for (const [x, z, ax] of [[-6, 2, true], [6, -2, true], [2, 8, false], [-2, -8, false]]) bench(x, z, ax);
  for (let k = 0; k < 9; k++) addTree(...wpt(rr(-S + 3, -3), rr(-S + 3, -3)), rr(0.9, 1.3));
  for (let k = 0; k < 5; k++) addTree(...wpt(rr(3, S - 3), rr(3, S - 3)), rr(0.9, 1.3));
}
// freight yard: gantry cranes over container rows, light masts
export function freightYard(cols) {
  const S = LS;
  flat("ground", -S, -S, S, S, 0.035, 0x4a4c50);
  for (let r = 0; r < 4; r++) {
    const z = -10.5 + r * 6;
    for (let k = 0; k < 4; k++) {
      if (R() < 0.15) continue;
      const x = -10.2 + k * 6.8, h = 1 + Math.floor(R() * 3);
      let top = 0, rect;
      for (let l = 0; l < h; l++) { rect = container(x, l * 2.6, z, true, pick(cols)); top = rect[4]; }
      solid(rect[0], rect[1], rect[2], rect[3], top, false);
    }
  }
  // two gantry cranes spanning the rows
  for (const x of [-13.8, 13.8]) {
    for (const z of [-13.8, 13.8]) { box("metal", x - 0.6, 0, z - 0.6, x + 0.6, 14, z + 0.6, 0xd8641e); solid(x - 0.6, z - 0.6, x + 0.6, z + 0.6, 14, false); }
    box("metal", x - 0.7, 14, -14.4, x + 0.7, 15.4, 14.4, 0xd8641e);
    box("trim", x - 1.6, 12.4, -2, x + 1.6, 14, 2, 0xe8e4dc);
    box("dmetal", x - 0.05, 8, -0.05, x + 0.05, 12.4, 0.05, 0x30333a, { top: false });
  }
  for (const [x, z] of [[-6.8, -1.5], [6.8, -1.5]]) { cyl("metal", x, 0, z, 0.25, 16, 0x8a8f96, 6); box("glow", x - 1, 16, z - 0.3, x + 1, 16.5, z + 0.3, 0xfff2d0); }
  for (const [x, z] of [[-4, 11.6], [-3.2, 11.9], [-3.7, 12.6], [5, 11.8], [5.7, 12.4]]) propAt("barrel", x, z, x * 1.7);   // explosive barrels
}
// an existing park block: a loop path with four ways in from the sidewalk, benches along it, lamp posts (no walls)
export function parkPaths() {
  const a = B / 2 - 4.6, b = B / 2 - 3.2, c = 0x9a8e7a;
  for (const s of [-1, 1]) { flat("dground", -b, s > 0 ? a : -b, b, s > 0 ? b : -a, 0.04, c); flat("dground", s > 0 ? a : -b, -a, s > 0 ? b : -a, a, 0.04, c); }
  flat("dground", -0.8, b, 0.8, B / 2 - 1, 0.04, c); flat("dground", -0.8, -B / 2 + 1, 0.8, -b, 0.04, c);
  flat("dground", b, -0.8, B / 2 - 1, 0.8, 0.04, c); flat("dground", -B / 2 + 1, -0.8, -b, 0.8, 0.04, c);
  const m = (a + b) / 2;
  for (const [x, z, ax] of [[-6, a - 0.5, true], [6, a - 0.5, true], [-6, -a + 0.5, true], [6, -a + 0.5, true], [a - 0.5, -6, false], [-a + 0.5, 6, false]]) bench(x, z, ax);
  for (const [x, z] of [[m, m], [-m, m], [m, -m], [-m, -m]]) { cyl("dmetal", x, 0, z, 0.07, 3.6, 0x2a2d33, 6); box("glow", x - 0.18, 3.6, z - 0.18, x + 0.18, 3.85, z + 0.18, 0xfff0c8); }
}

/* ---------------- street details: the curb strip between the road and the sidewalk loop ----------------
   drawn in an edge frame: origin at the middle of a block edge, +z out to the road, x along the edge.
   Everything sits between z -1.05 and -0.1 (the pedestrians walk 1.5 m in) and within 11 m of the middle,
   clear of the corner lamps and traffic signals. Only shelters, planters and barriers get (low) walls. */
function curbLamp(x) {
  cyl("dmetal", x, 0, -0.35, 0.08, 5.6, 0x2c2f3a, 4, false);
  box("dmetal", x - 0.05, 5.45, -0.35, x + 0.05, 5.55, 0.9, 0x2c2f3a);
  box("glow", x - 0.22, 5.3, 0.55, x + 0.22, 5.45, 1.05, 0xffe2b0, { bottom: true });
}
function shelter(x) {
  const x0 = x - 1.7, x1 = x + 1.7;
  box("dglass", x0 + 0.05, 0.15, -1.02, x1 - 0.05, 2.3, -0.96, 0x9ab8c8);
  for (const px of [x0, x1]) box("dmetal", px - 0.05, 0, -1.05, px + 0.05, 2.45, -0.95, 0x3a3e46);
  box("dmetal", x0 - 0.1, 2.45, -1.1, x1 + 0.1, 2.6, -0.1, 0x3a3e46);
  box("dglass", x1 - 0.04, 0.3, -0.95, x1, 2.2, -0.25, 0x9ab8c8, { top: false });
  box("dtrim", x - 1.2, 0.42, -0.95, x + 1.2, 0.5, -0.6, COL.wood);
  sign("dsign", 100 + Math.floor(R() * 4), x + 0.2, 1.05, -0.93, 2.6, 0.92);   // poster on the back glass
  solid(x0, -1.05, x1, -0.94, 2.45, false);
}
function bin(x) { propAt("bin", x, -0.55, 0); }
function hydrant(x) {
  cyl("dtrim", x, 0, -0.5, 0.14, 0.55, 0xc8281e, 6, false); cyl("dtrim", x, 0.55, -0.5, 0.17, 0.08, 0xc8281e, 6, false); cyl("dtrim", x, 0.63, -0.5, 0.1, 0.1, 0xc8281e, 6, true, 0.03);
  box("dtrim", x - 0.24, 0.3, -0.56, x + 0.24, 0.42, -0.44, 0xc8281e);
}
function planter(x) {
  box("trim", x - 0.85, 0, -0.95, x + 0.85, 0.55, -0.25, 0x8a8278); flat("dground", x - 0.75, -0.85, x + 0.75, -0.35, 0.54, 0x4a3a2a);
  for (const s of [-0.45, 0.05, 0.5]) cbox("dtrim", x + s, 0.54, -0.6, 0.45, 0.4, 0.45, pick([0x3c6a30, 0x46783a, 0x5a8a3a]), {});
  solid(x - 0.85, -0.95, x + 0.85, -0.25, 0.55, false);
}
function mailbox(x) { box("dtrim", x - 0.25, 0.25, -0.72, x + 0.25, 1.05, -0.28, 0x2a4a8a);  for (const s of [-0.2, 0.2]) box("dmetal", x + s - 0.03, 0, -0.65, x + s + 0.03, 0.25, -0.35, 0x30333a); }
function newsBox(x) { propAt("news", x, -0.525, 0, pick([0xd8341e, 0x2a7bd4, 0xf2c12e])); }
function signPost(x, col) { propAt("sign", x, -0.3, 0, col ?? pick([0xd8341e, 0x2a7bd4, 0xf2f2f2])); }
function bikeRack(x) { for (const s of [-0.6, 0, 0.6]) { box("dmetal", x + s - 0.03, 0, -0.85, x + s + 0.03, 0.8, -0.8, 0x8a8f96); box("dmetal", x + s - 0.03, 0, -0.35, x + s + 0.03, 0.8, -0.3, 0x8a8f96); box("dmetal", x + s - 0.03, 0.8, -0.85, x + s + 0.03, 0.86, -0.3, 0x8a8f96); } }
export function curbEdge(kind) {
  const busy = kind === "downtown" || kind === "midtown";
  if (kind !== "suburb" && kind !== "park") curbLamp(0);
  const slots = [-9.5, -6.5, -3.5, 3.5, 6.5, 9.5];
  const used = new Set();
  if (busy && R() < 0.22) { const s = R() < 0.5 ? -5 : 5; shelter(s); used.add(s < 0 ? -6.5 : 6.5); used.add(s < 0 ? -3.5 : 3.5); }
  for (const x of slots) {
    if (used.has(x)) continue;
    const u = R();
    if (kind === "construction") { if (u < 0.5) cone(x, -0.55); else if (u < 0.8) barrier(x, -0.6, true); continue; }
    if (kind === "industrial") { if (u < 0.12) hydrant(x); else if (u < 0.3) cone(x, -0.55); else if (u < 0.4) signPost(x); continue; }
    if (kind === "suburb") { if (u < 0.1) hydrant(x); else if (u < 0.2) signPost(x); continue; }
    if (kind === "landmark") { if (u < 0.25) bin(x); else if (u < 0.35) hydrant(x); continue; }
    if (kind === "park") { if (u < 0.3) bin(x); continue; }
    if (u < 0.16) bin(x); else if (u < 0.28) hydrant(x); else if (u < 0.42) planter(x); else if (u < 0.52) bench(x, -0.6, true);
    else if (u < 0.6) mailbox(x); else if (u < 0.67) newsBox(x); else if (u < 0.75) signPost(x); else if (u < 0.8) bikeRack(x);
  }
}

/* ---------------- drivable parking garage (stage 19.1): whole block, front = +z ----------------
   Ground floor, levels 1 and 2, and a roof deck, 3.2 m apart. Three ramps climb in a zig-zag:
   west strip 0 -> 1 (going back), east strip 1 -> 2 (going forward), west strip 2 -> roof (going back,
   right above the first). Enter by the west opening in the front, leave by the east one (under the east ramp).
   Floors and ramps are decks (decks.js), so cars, people and helicopters stand on them; rails, walls,
   columns and parked cars are colliders that only span their own level (y0..h), so the floors above and
   below stay open. */
export const GARAGE = { LV: 3.2, levels: 3 };
export function driveGarage() {
  const S = LS, I = S - 0.3, LV = GARAGE.LV, TOP = 3 * LV, RZ = 8, WX = 8.1, W0 = WX - 0.15, W1 = WX + 0.15;
  const conc = 0xb4b0a8, deckC = 0x8e8c88, rail = 0xc8c4bc, lvlCol = [0x2a6ab0, 0x2c8a5a, 0xd07a1e, 0xb8342c];
  const toW = (x, z) => toWorld(x, z);
  // physics: a deck from a local rect; a ramp rises from ya at local z = za to yb at the other end
  const deckL = (x0, z0, x1, z1, ya, yb = ya, za = z0) => {
    const [X0, Z0, X1, Z1] = worldRect(x0, z0, x1, z1);
    if (ya === yb) return addDeck(X0, Z0, X1, Z1, ya);
    const [sx, sz] = toW((x0 + x1) / 2, za), [ex, ez] = toW((x0 + x1) / 2, za === z0 ? z1 : z0);
    const alongX = Math.abs(ex - sx) > Math.abs(ez - sz);
    addDeck(X0, Z0, X1, Z1, ya, yb, alongX, alongX ? sx : sz);
  };
  const col = (x0, z0, x1, z1, y0, h) => {
    for (const [X0, Z0, X1, Z1] of worldSlices(x0, z0, x1, z1)) { addCollider(X0, X1, Z0, Z1, h + kitY(), Math.max(0.001, y0 + kitY())); lastCollider.city = true; }
  };
  const wall = (x0, z0, x1, z1, y0, y1, c = conc, o = {}) => { box("trim", x0, y0, z0, x1, y1, z1, c, { bottom: y0 > 0.01, ...o }); col(x0, z0, x1, z1, y0, y1); };
  { const [X0, Z0, X1, Z1] = worldRect(-S, -S, S, S); BL.push({ x: (X0 + X1) / 2, z: (Z0 + Z1) / 2, w: X1 - X0, d: Z1 - Z0, h: TOP, zone: ZONE, kit: true }); }

  // ground: asphalt apron in front, floor inside
  flat("ground", -S, -S, S, S, 0.035, 0x4a4c52);
  // floors (deck slabs): front band, back band, middle; the roof also covers the east strip
  for (let L = 1; L <= 3; L++) {
    const y = L * LV, pieces = [[-I, RZ, I, I], [-I, -I, I, -RZ], [-W0, -RZ, W0, RZ]];
    if (L === 3) pieces.push([W1, -RZ, I, RZ]);
    for (const [a, b, c, d] of pieces) { box("trim", a, y - 0.3, b, c, y, d, deckC, { bottom: true, topCol: deckC }); deckL(a, b, c, d, y); }
  }
  // ramps: 8 sloped planks each, following the deck's smoothstep profile
  const ramp = (x0, x1, za, zb, ya, yb) => {
    deckL(x0, Math.min(za, zb), x1, Math.max(za, zb), ya, yb, za);
    const n = 8, sm = (t) => t * t * (3 - 2 * t);
    for (let k = 0; k < n; k++) {
      const t0 = k / n, t1 = (k + 1) / n;
      slab("trim", (x0 + x1) / 2, ya + (yb - ya) * sm(t0), za + (zb - za) * t0, (x0 + x1) / 2, ya + (yb - ya) * sm(t1), za + (zb - za) * t1, x1 - x0, 0.3, deckC);
    }
  };
  ramp(-I, -W1, RZ, -RZ, 0, LV);            // west: ground -> level 1
  ramp(W1, I, -RZ, RZ, LV, 2 * LV);         // east: level 1 -> level 2
  ramp(-I, -W1, RZ, -RZ, 2 * LV, TOP);      // west: level 2 -> roof (right over the first)

  // shear walls between the ramps and the middle (full height, a level stripe on each floor)
  for (const s of [-1, 1]) {
    const [a, b] = s < 0 ? [-W1, -W0] : [W0, W1];
    wall(a, -RZ, b, RZ, 0, TOP + 1.0, conc, { top: true });
    for (let L = 0; L <= 3; L++) for (const f of [a - 0.02, b]) box("dtrim", f, L * LV + 0.55, -RZ + 0.4, f + 0.02, L * LV + 0.85, RZ - 0.4, lvlCol[L], { top: false, faces: f < a ? "w" : "e" });
  }
  // outer walls: ground wall, then a parapet band per level that also hides the slab edge
  for (let L = 0; L <= 3; L++) {
    const y0 = L === 0 ? 0 : L * LV - 0.3, y1 = L * LV + 1.0;
    wall(-S, -S, S, -I, y0, y1);                          // back
    wall(-S, -I, -I, I, y0, y1); wall(I, -I, S, I, y0, y1);   // sides
    if (L === 0) wall(-W1, I, W1, S, 0, 1.0);             // front, between the openings
    else wall(-S, I, S, S, y0, y1);
  }
  // the open slots between the bands: nobody drives or walks off the side (inside the walls)
  for (let L = 0; L < 3; L++) {
    const y0 = L * LV + 1.0, y1 = (L + 1) * LV - 0.3;
    col(-S, -S, S, -I, y0, y1); col(-S, -I, -I, I, y0, y1); col(I, -I, S, I, y0, y1);
    col(L === 0 ? -W1 : -S, I, L === 0 ? W1 : S, S, y0, y1);
  }
  // corner and edge columns between the bands
  for (let L = 0; L < 3; L++) {
    const y0 = L * LV + 1.0, y1 = (L + 1) * LV - 0.3;
    for (const x of [-S + 0.25, -7.3, 0, 7.3, S - 0.25]) for (const z of [-S + 0.25, S - 0.25]) if (!(L === 0 && z > 0 && Math.abs(x) > W0)) box("trim", x - 0.25, y0, z - 0.25, x + 0.25, y1, z + 0.25, conc, { top: false, bottom: false });
    for (const z of [-7.3, 0, 7.3]) for (const x of [-S + 0.25, S - 0.25]) box("trim", x - 0.25, y0, z - 0.25, x + 0.25, y1, z + 0.25, conc, { top: false, bottom: false });
  }
  // inner columns at the aisle edges
  for (let L = 0; L < 3; L++) for (const x of [-2.9, 2.9]) for (const z of [-RZ, 0, RZ]) {
    const y0 = L * LV, y1 = (L + 1) * LV - 0.3;
    box("trim", x - 0.25, y0, z - 0.25, x + 0.25, y1, z + 0.25, conc, { top: false, bottom: false });
    col(x - 0.25, z - 0.25, x + 0.25, z + 0.25, y0, y1);
  }
  // rails where a floor ends over a ramp (on the floor's edge, one level each)
  const railAt = (x0, x1, zEdge, inward, y) => { const [z0, z1] = inward > 0 ? [zEdge, zEdge + 0.3] : [zEdge - 0.3, zEdge]; wall(x0, z0, x1, z1, y, y + 1.0, rail, { top: true }); box("dtrim", x0 + 0.05, y + 0.45, inward > 0 ? z0 - 0.02 : z1, x1 - 0.05, y + 0.6, inward > 0 ? z0 : z1 + 0.02, 0xe0b030, { top: false, faces: inward > 0 ? "s" : "n" }); };
  railAt(-I, -W1, -RZ, -1, 0.01);           // ground, west: don't drive under the high end of the first ramp
  railAt(-I, -W1, RZ, 1, LV);               // level 1 front, west and east
  railAt(W1, I, RZ, 1, LV);
  railAt(W1, I, -RZ, -1, 2 * LV);           // level 2 back, east and west
  railAt(-I, -W1, -RZ, -1, 2 * LV);
  railAt(-I, -W1, RZ, 1, TOP);              // roof front, west
  // painted bays (two rows across the middle on every floor), aisle line, lights under every deck
  for (let L = 0; L <= 3; L++) {
    const y = L * LV + (L === 0 ? 0.045 : 0.012);
    for (const s of [-1, 1]) {
      for (let k = 0; k <= 6; k++) { const z = -7.8 + k * 2.6; flat("paint", s > 0 ? 3.2 : -W0 + 0.1, z - 0.06, s > 0 ? W0 - 0.1 : -3.2, z + 0.06, y, 0xf2efe6); }
      flat("paint", s > 0 ? 3.1 : -3.3, -7.8, s > 0 ? 3.3 : -3.1, 7.8, y, 0xf2efe6);
    }
    for (let k = -3; k <= 3; k++) flat("paint", -0.07, k * 2.4 - 0.7, 0.07, k * 2.4 + 0.7, y, 0xe0b030);
    if (L < 3) {
      const yc = (L + 1) * LV - 0.32;
      for (const x of [-5.4, 0, 5.4]) for (const z of [-11, -5.2, 0, 5.2, 11]) box("glow", x - 0.6, yc - 0.04, z - 0.15, x + 0.6, yc, z + 0.15, 0xfff4dc, { top: false, faces: "", bottom: true });
      for (const z of [-5.2, 0, 5.2]) for (const x of [-11.2, 11.2]) if (!(x < 0 && L !== 0) && !(x > 0 && L === 2)) box("glow", x - 0.6, yc - 0.04, z - 0.15, x + 0.6, yc, z + 0.15, 0xfff4dc, { top: false, faces: "", bottom: true });
    }
  }
  // parked cars in some bays (solid, on their own level)
  const cols = [0x7c8896, 0x54606e, 0x8c6a5a, 0xd8d8d4, 0x1c1d22, 0x8a2a2a, 0x2a4a7a, 0xd0b030];
  for (let L = 0; L <= 3; L++) for (const s of [-1, 1]) for (let k = 0; k < 6; k++) {
    if (R() > (L === 3 ? 0.3 : 0.4)) continue;
    const x = s * 5.45, z = -6.5 + k * 2.6, y = L * LV;
    lotCar(x, z, true, pick(cols), "dtrim", y);   // (with its collider on this level)
  }
  // entrance (green, arrow pointing in) and exit (red, no-entry bar) panels over the openings, PARKING sign
  const panel = (x, c) => { box("dtrim", x - 2.4, LV - 0.25, S, x + 2.4, LV + 0.85, S + 0.04, c, { faces: "n", top: false }); };
  panel(-11.2, 0x1f8a3a); panel(11.2, 0xb8261e);
  for (const [w, y] of [[0.3, 0.15], [1.2, -0.05], [0.8, -0.15], [0.4, -0.25]]) box("dtrim", -11.2 - w / 2, LV + 0.3 + y, S + 0.04, -11.2 + w / 2, LV + 0.3 + y + (w === 0.3 ? 0.45 : 0.1), S + 0.065, 0xffffff, { faces: "n", top: false });
  box("dtrim", 11.2 - 1.3, LV + 0.2, S + 0.04, 11.2 + 1.3, LV + 0.45, S + 0.065, 0xffffff, { faces: "n", top: false });
  sign("sign", SIGN_ID.PARKING, 0, 2 * LV + 0.05, S + 0.03, 7, 0.9);
  // stage 19.2: a lift from the street to the roof deck (booth in the roof's back-east corner)
  const door = RT.liftBooth(11.9, -14.1, 14.1, -11.9, TOP, "w");
  RT.liftPost(1.6, S + 0.45);
  RT.linkLift({ x: 0, z: S + 0.9, h: 0 }, door, TOP, "garage");
}
