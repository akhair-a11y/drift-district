// Stage 29 (city density): the building templates every part of the stage builds with. They are the stage 11 / 27
// designs (city-designs.js) chosen and sized per lot, plus a few new ones: a car showroom with its forecourt, a
// pedestrian plaza, a pocket plaza with a kiosk, and the shop names. Everything goes through the city kit, so it is
// merged into the existing per-chunk meshes (no new materials, no new lights): lit windows at night come from the
// facade material's emissive map, signs and glass glow as the rest of the city's do.
// A template draws one lot in its own frame (city-kit frameAt: origin at the lot centre, local +z = its street).
import { addTree } from "./01-city-layout.js";
import { SIGN_ID, SIGN_LIST, box, cbox, cyl, disc, flat, sign, toWorld } from "./city-kit.js";
import * as D from "./city-designs.js";

// ---- shop names (all original). New names go on the end of the shared sign atlas (city-kit.js SIGN_LIST, which
// holds 50: 20 in the top half, 30 under the billboards); if the atlas is full they fall back to names already there.
const NEW_SIGNS = [
  ["PERCH COFFEE", "#3b2a1f", "#f4dcb4"], ["FLIPSIDE BURGERS", "#c8321a", "#ffe066"], ["GREENCART GROCER", "#1f6b34", "#f2fbe8"],
  ["THREADLINE", "#f2eee8", "#2a2a33"], ["VOLTBOX", "#14213d", "#4fd1ff"], ["CLIP & FADE", "#f4f4f4", "#b3261e"],
  ["CORNER CURE", "#e9f6ee", "#14804a"], ["OPEN LATE MART", "#20123a", "#ffd23f"], ["DRIFTLINE MOTORS", "#0e1a2a", "#ff8a3d"],
  ["HOTEL VESPERA", "#2a1a10", "#f2c98a"], ["SALT & EMBER", "#2b2b2b", "#ff9a52"], ["RISE & CRUST", "#f6e7c8", "#7a3b16"],
];
const ATLAS_MAX = 50;
for (const s of NEW_SIGNS) if (!SIGN_LIST.some((q) => q[0] === s[0]) && SIGN_LIST.length < ATLAS_MAX) SIGN_LIST.push(s);
const ID = (name, alt) => { const i = SIGN_LIST.findIndex((q) => q[0] === name); return i >= 0 ? i : SIGN_ID[alt]; };
// businesses by kind: [sign name, fallback if the atlas had no room]
export const BUSINESS = {
  shop: [["THREADLINE", "LAUNDRY"], ["VOLTBOX", "ARCADE"], ["CLIP & FADE", "IRON GYM"], ["CORNER CURE", "PHARMACY"], ["GREENCART GROCER", "24/7 MART"],
    ["LAUNDRY"], ["PHARMACY"], ["IRON GYM"], ["ARCADE"], ["RISE & CRUST", "CAFE NINE"]],
  food: [["PERCH COFFEE", "CAFE NINE"], ["FLIPSIDE BURGERS", "DINER"], ["SALT & EMBER", "NOODLE BAR"], ["CAFE NINE"], ["NOODLE BAR"], ["SLICE PIZZA"], ["TACO STOP"], ["DINER"], ["RISE & CRUST", "CAFE NINE"]],
  mart: [["OPEN LATE MART", "24/7 MART"], ["24/7 MART"]],
  hotel: [["HOTEL VESPERA", "HOTEL ALTAIR"]],
  dealer: [["DRIFTLINE MOTORS", "AUTO MALL"]],
  office: [["MERIDIAN OFFICES"]],
};
// the sign for the n-th business of a kind (n from a hash: the same name never twice in a row on a street)
export function bizSign(kind, n, avoid = -1) {
  const L = BUSINESS[kind] || BUSINESS.shop;
  let id = ID(...L[n % L.length]);
  if (id === avoid) id = ID(...L[(n + 1) % L.length]);
  return id;
}
export const signName = (id) => (SIGN_LIST[id] ? SIGN_LIST[id][0] : "");

// ---- templates (lot = { w, d }, local frame, front +z) ----
// a shop building, 2 to 4 storeys, shop front with awning and sign
export const shop = (lot, o) => D.storefront(lot, { floors: o.floors, sign: o.sign, awning: o.awning });
export const food = (lot, o) => (lot.d >= 12 ? D.cafe(lot, { sign: o.sign }) : D.storefront(lot, { floors: o.floors || 1, sign: o.sign, awning: 0x8a2a2a }));
export const mart = (lot, o) => D.convenience(lot, { sign: o.sign });
// flats over shops (stage 29: varied heights; the ground floor is always a shop facing the street)
export const flats = (lot, o) => D.apartment(lot, { floors: o.floors, shop: o.sign });
export const office = (lot, o) => D.officeTower(lot, { h: o.h, sign: o.sign, tint: o.tint });
export const glass = (lot, o) => D.glassTower(lot, { h: o.h, sign: o.sign });
export const hotel = (lot, o) => D.hotel(lot, { h: o.h, sign: o.sign, roof: lot.w >= 28 && lot.d >= 18 ? "terrace" : undefined });
export const garage = (lot, o) => D.parkingGarage(lot, { levels: o.levels });

// a car showroom: glass box at the back, a forecourt of display cars (real parked cars: walk up and take one), flags
// and a pylon sign at the kerb. The forecourt is open to the street (drive in, drive out).
export function dealer(lot, o) {
  const { w, d } = lot, px = w / 2 - 0.4, back = -d / 2 + 0.4, sh = back + Math.min(11, d * 0.42), H = 6.4;
  flat("dground", -px, back, px, d / 2 - 0.3, 0.04, 0x55585e);
  // showroom: glass front and sides, solid back, a white fascia with the name, a canopy
  box("trim", -px, 0, back, px, H, back + 0.6, 0xd8dce2, { top: true });
  box("glass", -px + 0.3, 0.1, sh - 0.2, px - 0.3, H - 0.5, sh, 0x2a3c50, { top: false });
  for (const sx of [-1, 1]) box("glass", sx > 0 ? px - 0.2 : -px, 0.1, back + 0.6, sx > 0 ? px : -px + 0.2, H - 0.5, sh - 0.2, 0x2a3c50, { top: false });
  const bays = Math.max(2, Math.round((2 * px) / 3));
  for (let k = 0; k <= bays; k++) { const x = -px + 0.3 + (k / bays) * (2 * px - 0.6); box("dtrim", x - 0.08, 0.1, sh - 0.12, x + 0.08, H - 0.5, sh + 0.05, 0xd8dce2, { top: false }); }
  box("trim", -px - 0.1, H - 0.5, back - 0.05, px + 0.1, H + 0.4, sh + 1.4, 0xeef0f2);
  box("glow", -px + 0.4, H - 0.55, sh + 0.1, px - 0.4, H - 0.5, sh + 1.2, 0xf2f6ff, { top: false, faces: "", bottom: true });
  sign("sign", o.sign, 0, H - 0.4, sh + 1.42, Math.min(2 * px - 2, 11), 0.75);
  D.solid(-px, back, px, sh, H + 0.4);
  // display cars inside the showroom and on the forecourt (their own colliders; walk up and they're real cars)
  const cols = [0xc8161c, 0xd8d8d4, 0x1c2a5a, 0xf2c12e, 0x2c8a5a, 0x1c1d22, 0x8a8f96, 0xd8641e];
  const n = Math.max(2, Math.floor((2 * px - 4) / 5));
  for (let k = 0; k < n; k++) D.lotCar(-px + 2.6 + k * ((2 * px - 5.2) / Math.max(1, n - 1)), (back + 0.6 + sh) / 2, false, cols[(k + o.seed) % cols.length]);
  const fz0 = sh + 4.2, fz1 = d / 2 - 3.4;
  for (let r = 0; fz0 + r * 6 <= fz1; r++) for (let k = 0; k < n; k++) {
    if (k === Math.floor(n / 2)) continue;   // a drive lane down the middle, open to the street
    D.lotCar(-px + 2.6 + k * ((2 * px - 5.2) / Math.max(1, n - 1)), fz0 + r * 6, false, cols[(k + r * 3 + o.seed + 2) % cols.length]);
  }
  // bunting poles and a pylon sign by the kerb (thin: no collider, the pylon has its own)
  for (const sx of [-1, 1]) { cyl("dmetal", sx * (px - 0.5), 0, d / 2 - 0.9, 0.08, 6, 0xd8dce2, 6); box("dsign", sx * (px - 0.5) - 0.02, 3.8, d / 2 - 0.9, sx * (px - 0.5) + 0.02, 5.8, d / 2 - 0.1, sx > 0 ? 0xf2c12e : 0x2a7bd4, { top: false }); }
  cyl("metal", px - 2.2, 0, d / 2 - 1.6, 0.3, 7.5, 0xb8bcc2, 8);
  box("metal", px - 3.9, 5.6, d / 2 - 2.0, px - 0.5, 8.0, d / 2 - 1.2, 0x0e1a2a);
  sign("sign", o.sign, px - 2.2, 6.0, d / 2 - 1.18, 3.2, 1.6);
  D.solid(px - 2.6, d / 2 - 2.0, px - 1.8, d / 2 - 1.2, 8, false);
}

// a pedestrian plaza off the street: paving, a fountain (its basin is solid), trees, benches, planters, bollards
// on the kerb side (thin, no collider: you can still drive in, but it reads as a square)
export function plaza(lot, o) {
  const { w, d } = lot, px = w / 2 - 0.3, pz = d / 2 - 0.3;
  flat("dground", -px, -pz, px, pz, 0.05, o.pave ?? 0xb9b1a2);
  for (let k = -2; k <= 2; k++) flat("dground", -px + 0.6, k * 2.6 - 0.15, px - 0.6, k * 2.6 + 0.15, 0.055, 0x9d9485);   // paving bands
  // fountain: basin ring, water, a column
  cyl("trim", 0, 0, 0, 2.6, 0.6, 0xd0c8b8, 16, true);
  disc("glass", 0, 0.62, 0, 2.2, 0x3d7f9f, 16);
  cyl("trim", 0, 0.6, 0, 0.35, 1.6, 0xd8d0c0, 8, true);
  cyl("trim", 0, 2.2, 0, 0.9, 0.25, 0xd8d0c0, 10, true);
  D.solid(-2.6, -2.6, 2.6, 2.6, 0.6, false);
  // trees in the four corners, benches facing the fountain, planters
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const x = sx * (px - 2.4), z = sz * (pz - 2.4);
    const [wx, wz] = toWorld(x, z);
    cyl("dtrim", x, 0, z, 1.1, 0.45, 0x8a8478, 10, true);
    addTree(wx, wz, 0.95, o.y || 0);
  }
  for (const sx of [-1, 1]) { benchAt(sx * 5, 0, false); benchAt(0, sx * Math.min(5, pz - 1.4), true); }
  for (let k = -2; k <= 2; k++) cyl("dmetal", k * (px / 2.6), 0, pz - 0.3, 0.12, 0.9, 0x3a3e46, 6, true);
}
function benchAt(x, z, alongX) {
  if (alongX) { box("dtrim", x - 0.9, 0.42, z - 0.22, x + 0.9, 0.5, z + 0.22, 0x8a6040); for (const s of [-0.75, 0.75]) box("dmetal", x + s - 0.04, 0, z - 0.2, x + s + 0.04, 0.42, z + 0.2, 0x30333a); }
  else { box("dtrim", x - 0.22, 0.42, z - 0.9, x + 0.22, 0.5, z + 0.9, 0x8a6040); for (const s of [-0.75, 0.75]) box("dmetal", x - 0.2, 0, z + s - 0.04, x + 0.2, 0.42, z + s + 0.04, 0x30333a); }
}

// a pocket plaza in one of Downtown's triangles (Harbor Boulevard): paving, two trees, benches and, in some, a
// coffee kiosk. Built in world space: (ax, az) the square corner, (ux, uz) the signs of its two legs, L the legs'
// usable length from the corner, IN the sidewalk kept along the legs.
export function pocketPlaza(ax, az, ux, uz, L, IN, o) {
  const P = (u, v) => [ax + ux * u, az + uz * v];
  const R = (u0, v0, u1, v1) => { const [x0, z0] = P(u0, v0), [x1, z1] = P(u1, v1); return [Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1)]; };
  // paving: a staircase of strips filling the triangle (each strip as wide as the triangle there)
  const n = 6, step = (L - 2 * IN) / n;
  for (let k = 0; k < n; k++) {
    const v0 = IN + k * step, v1 = v0 + step, u1 = L - v1 - 0.6;
    if (u1 - IN < 0.6) continue;
    const [x0, z0, x1, z1] = R(IN, v0, u1, v1);
    flat("dground", x0, z0, x1, z1, 0.05 + (k % 2) * 0.004, k % 2 ? 0xb9b1a2 : 0xc4bcad);
  }
  // two trees in planters, a bench, and in some a coffee kiosk on the corner
  const t1 = P(IN + 1.6, IN + 5.0), t2 = P(IN + 5.0, IN + 1.6);
  for (const [x, z] of [t1, t2]) { cyl("dtrim", x, 0, z, 1.0, 0.45, 0x8a8478, 10, true); addTree(x, z, 0.9, 0); }
  const b = P(IN + 6.4, IN + 1.0);
  benchAt(b[0], b[1], true);
  if (o.kiosk) {   // a small solid box with a counter, a roof lip and its sign, facing the street along the u leg
    const [x0, z0, x1, z1] = R(IN + 0.8, IN + 0.6, IN + 3.8, IN + 3.0);
    box("trim", x0, 0, z0, x1, 2.8, z1, 0x2f6a4a);
    box("trim", x0 - 0.15, 2.8, z0 - 0.15, x1 + 0.15, 3.05, z1 + 0.15, 0xe8e4dc);
    D.solid(x0, z0, x1, z1, 3.05, false);
    const out = uz > 0 ? -1 : 1, fz = uz > 0 ? z0 : z1, fx = (x0 + x1) / 2;   // the street is on the leg's outer side
    box("dtrim", x0 + 0.3, 1.0, Math.min(fz + out * 0.02, fz + out * 0.32), x1 - 0.3, 1.08, Math.max(fz + out * 0.02, fz + out * 0.32), 0xd8d0c0);
    sign("sign", o.sign, fx, 1.9, fz + out * 0.025, Math.min(2.8, x1 - x0 - 0.2), 0.5, out);
  }
}
export { cbox };
