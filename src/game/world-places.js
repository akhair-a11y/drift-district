// Stage 27 R5: the new city's places. Each site in the master layout (world-plan.js SITES) that was only a paved pad
// is built here, inside its own rectangle and facing its road: the stadium, the amphitheater, Hotel Coraline, the pier,
// the beach courts and car parks, the marina, the lighthouse, the docks (container yard, storage tanks, freight
// terminal, the old warehouse) and the outskirts (skatepark, observatory, dirt track, hidden ramp, diner, lookout,
// farm). Drawn through the city kit (city-kit.js) in the site's frame: origin at its centre, local +z toward the road
// it faces (world-plan face), x across. Sites were placed clear of every road and sidewalk (scripts/check-world-roads),
// so nothing here reaches a street. Everything solid gets a collider (axis aligned: sites turn by quarter turns), ramps
// and decks are decks.js decks (cars, people and helicopters stand on them). Fixed data and per-site seeds only, so
// every player gets the same places.
import { addCollider, addTree, buildings, lastCollider } from "./01-city-layout.js";
import * as D from "./city-designs.js";
import { SIGN_ID, box, cbox, cyl, disc, flat, frame, gable, kitLift, noFrame, setChunkAt, sign, slab, toWorld, worldRect } from "./city-kit.js";
import { addDeck } from "./decks.js";
import * as RT from "./rooftops.js";
import { terrainAt } from "./terrain.js";
import { BOAT_SPOTS, LADDERS, clearBoatSpots } from "./boat-docks.js";
import { SEA_Y } from "./world-plan.js";

const FACE_R = { s: 0, e: 1, n: 2, w: 3 };
let Y = 0, R = Math.random;
const rr = (a, b) => a + R() * (b - a);
const pick = (a) => a[Math.floor(R() * a.length)];
function seeded(s) { return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646; }
const keySeed = (k) => [...String(k)].reduce((a, c) => (a * 131 + c.charCodeAt(0)) % 2147483647, 11);

/* ---------------- helpers (local coords, y above the site's level ground) ---------------- */
// a collider over a local rectangle from y0 to y1
function col(x0, z0, x1, z1, y0, y1) {
  const [X0, Z0, X1, Z1] = worldRect(x0, z0, x1, z1);
  const b = y0 + Y;   // a box down in the water (boats) keeps its real bottom; one on the ground starts just above it
  addCollider(X0, X1, Z0, Z1, y1 + Y, b < -0.05 ? b : Math.max(0.001, b));
  lastCollider.city = true;
}
// a solid box: drawn and collided
function blk(layer, x0, y0, z0, x1, y1, z1, c, o = {}) { box(layer, x0, y0, z0, x1, y1, z1, c, { bottom: y0 > 0.01, ...o }); col(x0, z0, x1, z1, y0, y1); }
const cblk = (layer, x, y0, z, w, h, d, c, o) => blk(layer, x - w / 2, y0, z - d / 2, x + w / 2, y0 + h, z + d / 2, c, o);
// a minimap footprint for a building (city-designs.js solid draws it from the lot frame)
const onMap = (x0, z0, x1, z1, h) => { const [X0, Z0, X1, Z1] = worldRect(x0, z0, x1, z1); buildings.push({ x: (X0 + X1) / 2, z: (Z0 + Z1) / 2, w: X1 - X0, d: Z1 - Z0, h: h + Y, zone: "new", kit: true }); };
// a deck (walk and drive on it) over a local rectangle; a ramp rises from ya at local z = za (or x = xa) to yb
function deck(x0, z0, x1, z1, ya, yb = ya, alongX = false, from = alongX ? x0 : z0) {
  const [X0, Z0, X1, Z1] = worldRect(x0, z0, x1, z1);
  if (ya === yb) return addDeck(X0, Z0, X1, Z1, ya + Y);
  const mid = alongX ? [from, (z0 + z1) / 2] : [(x0 + x1) / 2, from];
  const other = alongX ? [from === x0 ? x1 : x0, (z0 + z1) / 2] : [(x0 + x1) / 2, from === z0 ? z1 : z0];
  const [sx, sz] = toWorld(mid[0], mid[1]), [ex, ez] = toWorld(other[0], other[1]);
  const wAlongX = Math.abs(ex - sx) > Math.abs(ez - sz);
  addDeck(X0, Z0, X1, Z1, ya + Y, yb + Y, wAlongX, wAlongX ? sx : sz);
}
// a ramp: drawn (top slab and two side skirts) and a deck; rises from ya at za to yb at zb (along local z), width x0..x1
function rampZ(x0, x1, za, zb, ya, yb, c = 0x8a8478) {
  const xm = (x0 + x1) / 2, w = x1 - x0;
  slab("trim", xm, ya, za, xm, yb, zb, w, 0.25, c);
  const lo = Math.min(za, zb), hi = Math.max(za, zb);
  for (const x of [x0, x1]) for (let k = 0; k < 6; k++) {   // stepped side skirts, so the ramp reads solid
    const t0 = k / 6, t1 = (k + 1) / 6, z0 = za + (zb - za) * t0, z1 = za + (zb - za) * t1, h = Math.max(ya, ya + (yb - ya) * t1) - 0.05;
    if (h > 0.1) box("dtrim", x - 0.06, 0, Math.min(z0, z1), x + 0.06, h, Math.max(z0, z1), c, { top: false });
  }
  deck(x0, lo, x1, hi, ya, yb, false, za);
}
function rampX(z0, z1, xa, xb, ya, yb, c = 0x8a8478) {
  const zm = (z0 + z1) / 2, w = z1 - z0;
  slab("trim", xa, ya, zm, xb, yb, zm, w, 0.25, c);
  const lo = Math.min(xa, xb), hi = Math.max(xa, xb);
  for (const z of [z0, z1]) for (let k = 0; k < 6; k++) {
    const t1 = (k + 1) / 6, xA = xa + (xb - xa) * (k / 6), xB = xa + (xb - xa) * t1, h = Math.max(ya, ya + (yb - ya) * t1) - 0.05;
    if (h > 0.1) box("dtrim", Math.min(xA, xB), 0, z - 0.06, Math.max(xA, xB), h, z + 0.06, c, { top: false });
  }
  deck(lo, z0, hi, z1, ya, yb, true, xa);
}
// a sign board: the name on a dark backing, facing local +z (dir 1) or -z (dir -1)
function signBoard(name, x, y, z, w, h, dir = 1) {
  const id = SIGN_ID[name];
  if (id === undefined) return;
  box("dmetal", x - w / 2 - 0.12, y - 0.12, dir > 0 ? z - 0.12 : z, x + w / 2 + 0.12, y + h + 0.12, dir > 0 ? z : z + 0.12, 0x2a2d33);
  sign("sign", id, x, y, z + dir * 0.025, w, h, dir);   // 2.5 cm proud of its board (any closer flickers far away)
}
// a name sign on two posts at the site's front edge (facing the road): one board, the name on both faces
function postSign(name, x, z, w = 7, h = 1.3, y = 2.2) {
  for (const sx of [-w / 2 + 0.3, w / 2 - 0.3]) cblk("dmetal", x + sx, 0, z, 0.16, y + h - 0.3, 0.12, 0x3a3e44);
  twoSign(name, x, y, z, w, h);
}
// one board with the name on both faces
function twoSign(name, x, y, z, w, h) {
  const id = SIGN_ID[name];
  box("dmetal", x - w / 2 - 0.12, y - 0.12, z - 0.1, x + w / 2 + 0.12, y + h + 0.12, z + 0.1, 0x2a2d33, { bottom: true });
  col(x - w / 2 - 0.12, z - 0.1, x + w / 2 + 0.12, z + 0.1, y - 0.12, y + h + 0.12);
  if (id === undefined) return;
  sign("sign", id, x, y, z + 0.125, w, h, 1);
  sign("sign", id, x, y, z - 0.125, w, h, -1);
}
const tree = (x, z, s = 1) => { const [wx, wz] = toWorld(x, z); addTree(wx, wz, s, Y); };
function lamp(x, z, h = 6, c = 0xffe2a8) {
  cyl("dmetal", x, 0, z, 0.09, h, 0x2b2f33, 6);
  cbox("glow", x, h, z, 0.5, 0.18, 0.5, c);
  col(x - 0.12, z - 0.12, x + 0.12, z + 0.12, 0, h);
}
// a rail or fence along a straight local line (axis aligned): posts, top and mid rails, a thin collider
let POSTS = new Set();   // posts already standing (two rails meeting at a corner share one)
function rail(xa, za, xb, zb, y = 0, H = 1.1, c = 0xb8bcc2, step = 2.2) {
  const alongX = Math.abs(xb - xa) > Math.abs(zb - za), L = alongX ? Math.abs(xb - xa) : Math.abs(zb - za);
  const x0 = Math.min(xa, xb), x1 = Math.max(xa, xb), z0 = Math.min(za, zb), z1 = Math.max(za, zb);
  const n = Math.max(1, Math.ceil(L / step));
  for (let k = 0; k <= n; k++) {
    const t = k / n, px = alongX ? x0 + (x1 - x0) * t : xa, pz = alongX ? za : z0 + (z1 - z0) * t, [wx, wz] = toWorld(px, pz), key = `${Math.round(wx * 20)},${Math.round(wz * 20)},${Math.round(y * 20)}`;
    if (POSTS.has(key)) continue;
    POSTS.add(key);
    cbox("dmetal", px, y, pz, 0.09, H + 0.04, 0.09, c, { top: true });
  }
  for (const h of [H - 0.06, H * 0.5]) {
    if (alongX) box("dmetal", x0, y + h, za - 0.025, x1, y + h + 0.05, za + 0.025, c);
    else box("dmetal", xa - 0.025, y + h, z0, xa + 0.025, y + h + 0.05, z1, c);
  }
  if (alongX) col(x0, za - 0.08, x1, za + 0.08, y, y + H); else col(xa - 0.08, z0, xa + 0.08, z1, y, y + H);
}
// a chain-link fence: taller posts, three wires, a collider to 2 m
const fence = (xa, za, xb, zb) => rail(xa, za, xb, zb, 0, 2.0, 0x9aa0a6, 2.6);
const bench = (x, z, alongX = true) => {
  const [w, d] = alongX ? [1.8, 0.5] : [0.5, 1.8];
  cbox("dtrim", x, 0.42, z, w, 0.07, d, 0x8a6a4a);
  for (const s of [-0.7, 0.7]) cbox("dmetal", x + (alongX ? s : 0), 0, z + (alongX ? 0 : s), alongX ? 0.08 : d - 0.1, 0.42, alongX ? d - 0.1 : 0.08, 0x2b2f33, { top: false });
  col(x - w / 2, z - d / 2, x + w / 2, z + d / 2, 0, 0.5);
};
function umbrella(x, z, c) {
  cyl("dmetal", x, 0, z, 0.04, 2.3, 0xdedad2, 5);
  cyl("dtrim", x, 2.0, z, 1.4, 0.45, c, 8, false, 0.05);
}
const crate = (x, z, s = 1.2, y = 0, c = 0x8a6a3a) => cblk("trim", x, y, z, s, s, s, c);
function palm(x, z) { tree(x, z, 1.1); }

/* ---------------- 1. stadium: a pitch inside a running track, stands on four sides, light towers ---------------- */
function stadium(lw, ld) {
  const hw = lw / 2 - 0.5, hd = ld / 2 - 0.5, rows = 8, RH = 0.45, RD = 0.9, SD = rows * RD, gap = 3.2;
  flat("dground", -hw, -hd, hw, hd, 0.03, 0x8e8b84);
  const fx = hw - SD - 1.6, fz = hd - SD - 1.6;
  flat("dground", -fx, -fz, fx, fz, 0.05, 0xb0553c);                     // the running track
  const gx = fx - 3.2, gz = fz - 3.2;
  flat("dground", -gx, -gz, gx, gz, 0.07, 0x3f8f3a);                     // the pitch, mown in stripes
  for (let z = -gz, k = 0; z < gz; z += 4, k++) if (k % 2) flat("paint", -gx, z, gx, Math.min(gz, z + 4), 0.075, 0x4fa548);
  const L = (x0, z0, x1, z1) => flat("paint", x0, z0, x1, z1, 0.08, 0xf2f2ee);
  L(-gx + 0.6, -gz + 0.6, gx - 0.6, -gz + 0.75); L(-gx + 0.6, gz - 0.75, gx - 0.6, gz - 0.6);
  L(-gx + 0.6, -gz + 0.6, -gx + 0.75, gz - 0.6); L(gx - 0.75, -gz + 0.6, gx - 0.6, gz - 0.6);
  L(-gx + 0.6, -0.07, gx - 0.6, 0.07);
  for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2; L(Math.cos(a) * 4.5 - 0.1, Math.sin(a) * 4.5 - 0.1, Math.cos(a) * 4.5 + 0.1, Math.sin(a) * 4.5 + 0.1); }
  for (const s of [-1, 1]) {   // penalty boxes and goals at the two ends of the pitch (along z)
    const zg = s * (gz - 0.6), zb = s * (gz - 6.5);
    L(-7, Math.min(zb, zb + 0.15 * s), 7, Math.max(zb, zb + 0.15 * s)); L(-7.1, Math.min(zg, zb), -6.95, Math.max(zg, zb)); L(6.95, Math.min(zg, zb), 7.1, Math.max(zg, zb));
    for (const px of [-3.6, 3.6]) cblk("dtrim", px, 0, zg + s * 0.1, 0.14, 2.4, 0.14, 0xf4f4f0);
    box("dtrim", -3.67, 2.33, zg + s * 0.03, 3.67, 2.47, zg + s * 0.17, 0xf4f4f0);
    box("dmetal", -3.6, 0.1, Math.min(zg + s * 0.2, zg + s * 1.8), 3.6, 2.3, Math.max(zg + s * 0.2, zg + s * 1.8), 0xdfe3e6, { top: false, faces: s > 0 ? "n" : "s" });   // the net, at the back
  }
  // stands: terraces 0.45 m high, 0.9 m deep (walk up them), in team colours; the ends have an opening in the middle
  const seat = (k) => (k % 2 ? 0x2a6ab0 : 0xdfe3e6);
  for (const s of [-1, 1]) for (let k = 0; k < rows; k++) {
    const z0 = s * (hd - SD + k * RD), z1 = s * (hd - SD + (k + 1) * RD), h = (k + 1) * RH;
    for (const [x0, x1] of [[-hw, -gap], [gap, hw]]) blk("trim", x0, 0, Math.min(z0, z1), x1, h, Math.max(z0, z1), seat(k));
  }
  for (const s of [-1, 1]) for (let k = 0; k < rows; k++) {
    const x0 = s * (hw - SD + k * RD), x1 = s * (hw - SD + (k + 1) * RD), h = (k + 1) * RH;
    blk("trim", Math.min(x0, x1), 0, -(hd - SD), Math.max(x0, x1), h, hd - SD, seat(k + 1));
  }
  const top = rows * RH;
  // a parapet round the top, roofs over the long sides on columns, the entrance arch at the front
  for (const s of [-1, 1]) {
    for (const [x0, x1] of [[-hw, -gap], [gap, hw]]) rail(x0, s * (hd - 0.1), x1, s * (hd - 0.1), top, 1.1, 0xc8ccd2);
    rail(s * (hw - 0.1), -hd, s * (hw - 0.1), hd, top, 1.1, 0xc8ccd2);
    const rx0 = s > 0 ? hw - SD - 0.8 : -hw - 0.3, rx1 = s > 0 ? hw + 0.3 : -hw + SD + 0.8;
    blk("metal", rx0, 9.0, -hd + 2, rx1, 9.35, hd - 2, 0xd8dde2);
    for (let z = -hd + 4; z <= hd - 4; z += 10) cblk("metal", s * (hw - 0.4), top, z, 0.4, 9.0 - top, 0.4, 0x8a9098);
    box("glow", Math.min(rx0, rx1) + 0.6, 8.95, -hd + 3, Math.max(rx0, rx1) - 0.6, 9.0, hd - 3, 0xfff2d0, { top: false, bottom: true, faces: "" });
  }
  // light towers at the corners
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * (hw - 1.2), z = sz * (hd - 1.2);
    cyl("metal", x, top, z, 0.35, 20, 0x8a9098, 8);
    col(x - 0.4, z - 0.4, x + 0.4, z + 0.4, top, top + 20);
    box("metal", x - 1.8, top + 20, z - 0.5, x + 1.8, top + 22.4, z + 0.5, 0x3a3e44);
    box("glow", x - 1.7, top + 20.1, z - sz * 0.55, x + 1.7, top + 22.3, z - sz * 0.5, 0xfffbe8, { top: false });
  }
  // the scoreboard over the back stand, the name over the front opening
  for (const px of [-5, 5]) cblk("metal", px, top, -hd + 0.6, 0.4, 7.2, 0.4, 0x3a3e44);
  blk("trim", -6.5, top + 7.2, -hd + 0.3, 6.5, top + 11, -hd + 0.9, 0x1a1d22);
  signBoard("STADIUM", 0, top + 9.4, -hd + 0.95, 11, 1.4, 1);
  box("glow", -5.5, top + 7.5, -hd + 0.92, 5.5, top + 9.1, -hd + 0.95, 0xffb040, { top: false });
  for (const px of [-gap - 0.4, gap + 0.4]) cblk("trim", px, 0, hd - 0.55, 1.0, 6.2, 1.3, 0xdfe3e6);
  box("trim", -gap - 0.8, 6.2, hd - 1.2, gap + 0.8, 7.0, hd, 0xdfe3e6, { bottom: true });
  col(-gap - 0.8, hd - 1.2, gap + 0.8, hd, 6.2, 7.0);
  signBoard("STADIUM", 0, 6.25, hd + 0.15, 6, 0.7, 1);
  onMap(-hw, -hd, hw, hd, top);
}

/* ---------------- 2. amphitheater: a stage with a shell, terraces rising from it, a plaza at the road ---------------- */
function amphi(lw, ld) {
  const hw = lw / 2 - 0.5, hd = ld / 2 - 0.5;
  flat("dground", -hw, -hd, hw, hd, 0.03, 0xb7ad9c);
  // the stage at the back: a 1.2 m platform with steps at both ends, a back wall and a sloping shell roof
  const sz0 = -hd + 1, sz1 = -hd + 10, sw = hw - 4;
  blk("trim", -sw, 0, sz0, sw, 1.2, sz1, 0x5a4a3a, { topCol: 0x6e5236 });
  for (const s of [-1, 1]) { blk("trim", s * (sw + 0.6), 0, sz1 - 3, s * sw, 0.4, sz1, 0x8a8478); blk("trim", s * (sw + 1.2), 0, sz1 - 3, s * (sw + 0.6), 0.8, sz1, 0x8a8478); }
  blk("trim", -sw - 1, 0, sz0 - 0.6, sw + 1, 9.5, sz0, 0xe6e0d4);
  slab("metal", 0, 9.5, sz0 - 0.3, 0, 7.2, sz1 + 1.5, 2 * sw + 3, 0.3, 0xf0ece4);
  for (const s of [-1, 1]) cblk("metal", s * (sw + 0.6), 0, sz1 + 1.2, 0.35, 7.2, 0.35, 0x8a9098);
  box("glow", -sw + 1, 6.9, sz1 + 0.6, sw - 1, 7.0, sz1 + 1.2, 0xfff2d0, { top: false, bottom: true, faces: "" });
  for (const s of [-1, 1]) { cblk("trim", s * (sw - 1.2), 1.2, sz1 - 1.2, 1.4, 3.2, 1.2, 0x1a1a1a); box("dtrim", s * (sw - 1.2) - 0.45, 3.0, sz1 - 0.59, s * (sw - 1.2) + 0.45, 3.9, sz1 - 0.58, 0x3a3a3a, { top: false }); }   // speaker stacks
  box("dtrim", -sw + 0.5, 1.2, sz0 + 0.1, sw - 0.5, 8.5, sz0 + 0.2, 0x7a1a2a, { top: false });   // the backdrop curtain
  // the orchestra (flat), then terraces: 9 rows, 0.45 m each, 2 m deep with a bench strip on each
  const oz = sz1 + 4, rows = 9, RD = (hd - 5 - oz) / rows;
  for (let k = 0; k < rows; k++) {
    const z0 = oz + k * RD, z1 = oz + (k + 1) * RD, h = (k + 1) * 0.45, w = hw - 1 - Math.max(0, 3 - k) * 0.8;
    blk("trim", -w, 0, z0, w, h, z1, k % 2 ? 0xc9c1b0 : 0xbdb3a1);
    box("dtrim", -w + 0.3, h, z0 + 0.2, w - 0.3, h + 0.08, z0 + 0.7, 0x8a6a4a);
  }
  const tz = oz + rows * RD, th = rows * 0.45;
  rail(-hw + 1, tz - 0.1, hw - 1, tz - 0.1, th, 1.1, 0xc8ccd2);
  // the plaza at the road: a ticket booth, lamps, the name on a frame, trees
  blk("trim", hw - 5, 0, hd - 3.5, hw - 2, 2.6, hd - 1.5, 0x7a2a1e, { topCol: 0xe6e0d4 });
  box("glow", hw - 4.6, 1.2, hd - 1.49, hw - 2.4, 1.9, hd - 1.48, 0xffe2a8, { top: false });
  postSign("AMPHITHEATER", -4, hd - 1, 8, 1.3);
  for (const x of [-hw + 2, hw - 8]) lamp(x, hd - 2.5, 5);
  onMap(-sw - 1, sz0 - 0.6, sw + 1, sz1, 9.5);
}

/* ---------------- 3. Hotel Coraline: a hotel tower with a rooftop helipad and a lift up to it ---------------- */
function hotel2(lw, ld) {
  D.hotel({ w: lw, d: ld }, { h: 46, col: 0xe6c8b8, sign: SIGN_ID["HOTEL CORALINE"] });
  const px = lw / 2 - 0.3, pz = ld / 2 - 0.3, H = 46, tx0 = -px + 1.5, tx1 = px - 1.5, tz0 = -pz + 2, tz1 = pz - 4, y = H + 1.2;
  RT.roofFloor(tx0 - 0.2, tz0 - 0.2, tx1 + 0.2, tz1 + 0.2, y + Y, 1.5);
  const gc = (tz0 + tz1) / 2 + 2;   // the jump ledge on the west side, away from the lift booth
  RT.roofRail(tx0 - 0.05, tz0 - 0.05, tx1 + 0.05, tz1 + 0.05, y + Y, true, { side: "w", c: gc, w: 1.8 });
  RT.jumpLedge("w", gc, tx0 - 0.2, y + Y, 2.0);   // starts where the roof floor ends (no shared top face)
  RT.roofCol(-6, tz1 - 1.3, 6, tz1 - 1.1, y + Y, y + Y + 3);
  RT.helipad(0, (tz0 + tz1) / 2 - 2.2, y, 6);
  { const [hx, hz] = toWorld(0, (tz0 + tz1) / 2 - 2.2); ROOF_HELIS.push({ x: hx, z: hz, y: y + Y, h: 0, col: 0xb81d24, name: "HOTEL CORALINE" }); }   // a helicopter waits on it
  const door = RT.liftBooth(tx0 + 0.45, tz0 + 0.45, tx0 + 2.65, tz0 + 2.65, y, "e");
  RT.liftPost(5.8, pz - 1.15);
  RT.linkLift({ x: 0, z: pz - 0.8, h: 0 }, door, y + Y, "coraline");
  for (const x of [tx1 - 2.5]) RT.roofUnit(x, tz0 + 2.5, y, 2.4, 2.4, 1.6);
  // neon for the night: a coral line up the front of each white strip on the tower, and one along the podium's top edge
  for (const x of [tx0 + 0.4, 0, tx1 - 0.4]) box("glow", x - 0.09, 9.6, tz1 + 0.425, x + 0.09, H - 0.6, tz1 + 0.47, 0xff5f7e, { top: false, bottom: true });
  box("glow", -px + 0.6, 8.55, pz - 1.475, px - 0.6, 8.7, pz - 1.44, 0x5fe6ff, { top: false, bottom: true });
}

/* ---------------- 4. Palmera Pier: a deck out over the sea, lamps, a carousel, the surf shack, fishing benches ---------------- */
function pier(lw, ld, S) {
  // local +z is the shore (the road side); the deck runs out to -z. The land end meets the sand with a short ramp.
  const hw = 3.6, zl = ld / 2, ze = -ld / 2 + 1, DY = 1.0;
  const [lx, lz] = toWorld(0, zl), gl = Math.max(-1.6, terrainAt(lx, lz));
  const zs = gl < DY - 0.3 ? zl - 6 : zl;   // a 6 m ramp up from the sand at the shore end
  if (zs < zl) rampZ(-hw, hw, zl, zs, gl + 0.05, DY, 0x8a6a4a);
  const deckTo = Math.min(zl, zs + 0.01);
  box("trim", -hw, DY - 0.35, ze + 22, hw, DY, deckTo, 0x8a6a4a, { bottom: true });
  deck(-hw, ze + 22, hw, deckTo, DY);
  for (let z = ze + 23.2; z < deckTo; z += 1.2) box("dtrim", -hw + 0.05, DY, z, hw - 0.05, DY + 0.015, z + 0.06, 0x6e523a, { top: false });
  // the head: a wide platform at the end
  const HW = lw / 2 - 0.3;
  box("trim", -HW, DY - 0.35, ze, HW, DY, ze + 22, 0x8a6a4a, { bottom: true });
  deck(-HW, ze, HW, ze + 22, DY);
  // piles
  for (let z = ze + 2; z < deckTo; z += 6) for (const x of z < ze + 22 ? [-HW + 0.5, -2, 2, HW - 0.5] : [-hw + 0.4, hw - 0.4]) cyl("trim", x, -4.5, z, 0.26, DY - 0.35 + 4.5, 0x5b4a3a, 6, false);
  // rails: along the walkway and round the head (open where they meet)
  // stage 28.2: a ladder down each side of the walkway (a gap in the rail there), and a boat moored on one side
  const zL = Math.min(ze + 40, deckTo - 6);
  for (const s of [-1, 1]) {
    rail(s * (hw - 0.1), ze + 22, s * (hw - 0.1), zL - 0.6, DY, 1.1, 0xe8e4dc); rail(s * (hw - 0.1), zL + 0.6, s * (hw - 0.1), deckTo, DY, 1.1, 0xe8e4dc);
    rail(s * (HW - 0.1), ze, s * (HW - 0.1), ze + 22, DY, 1.1, 0xe8e4dc);
    ladder(s * hw, zL, s, DY, false);
  }
  boatSpot("motor", hw + 0.3 + BEAM.motor / 2, Math.min(zL + 10, deckTo - 8), Math.PI);
  rail(-HW, ze + 0.1, HW, ze + 0.1, DY, 1.1, 0xe8e4dc);
  for (const s of [-1, 1]) rail(s * hw, ze + 21.9, s * HW, ze + 21.9, DY, 1.1, 0xe8e4dc);
  for (let z = ze + 28; z < deckTo; z += 12) for (const s of [-1, 1]) {
    const x = s * (hw - 0.4);
    cyl("dmetal", x, DY, z, 0.07, 4, 0x2b2f33, 6); cbox("glow", x, DY + 4, z, 0.45, 0.2, 0.45, 0xffe2a8);
  }
  // a carousel on the head: a round base, poles, a striped canopy, lights round its edge
  const cx = -3, cz = ze + 9;
  cyl("trim", cx, DY, cz, 4.2, 0.4, 0xe8dcc0, 16); col(cx - 3, cz - 3, cx + 3, cz + 3, DY, DY + 0.4);
  cyl("metal", cx, DY + 0.4, cz, 0.35, 4.4, 0xd8b040, 8);
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; cyl("dmetal", cx + Math.cos(a) * 3.3, DY + 0.4, cz + Math.sin(a) * 3.3, 0.06, 3.0, 0xd8b040, 4); cbox("dtrim", cx + Math.cos(a) * 3.3, DY + 1.2, cz + Math.sin(a) * 3.3, 0.4, 0.8, 1.1, k % 2 ? 0xf2efe6 : 0x8a5a3a); }
  for (let k = 0; k < 12; k++) { const a0 = (k / 12) * Math.PI * 2, a1 = ((k + 1) / 12) * Math.PI * 2; slab("trim", cx, DY + 5.6, cz, cx + Math.cos((a0 + a1) / 2) * 4.6, DY + 4.0, cz + Math.sin((a0 + a1) / 2) * 4.6, 2.5, 0.05, k % 2 ? 0xd84a4a : 0xf6f2ea); }
  for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; cbox("glow", cx + Math.cos(a) * 4.5, DY + 3.85, cz + Math.sin(a) * 4.5, 0.2, 0.2, 0.2, k % 2 ? 0xff7ad0 : 0xffe08a); }
  // the surf shack (café) and the bait shop
  blk("trim", 2.5, DY, ze + 3, HW - 0.6, DY + 3, ze + 9, 0x3c7a8a, { topCol: 0xe8dcc0 });
  box("trim", 2.2, DY + 3, ze + 2.6, HW - 0.3, DY + 3.25, ze + 10.2, 0xf2c23c, { bottom: true });
  signBoard("SURF SHACK", (2.5 + HW - 0.6) / 2, DY + 3.3, ze + 9.05, 4.6, 0.8, 1);
  box("glow", 3.2, DY + 1.5, ze + 9.01, HW - 1.3, DY + 2.3, ze + 9.03, 0xffe2a8, { top: false });
  for (const [x, z] of [[4, ze + 12.5], [7, ze + 13.5], [4.5, ze + 16]]) { cyl("dtrim", x, DY, z, 0.5, 0.75, 0xf2f2ee, 8); umbrella(x, z, pick([0xd84a4a, 0x2f7fb8, 0xf2c23c])); }
  blk("trim", -HW + 0.6, DY, ze + 15, -HW + 4.6, DY + 2.6, ze + 19.5, 0x6e7a5a, { topCol: 0x8a8478 });
  signBoard("BAIT & TACKLE", -HW + 2.6, DY + 2.7, ze + 19.55, 3.8, 0.7, 1);
  for (let z = ze + 30; z < deckTo - 6; z += 14) bench(-hw + 0.8, z, false);
  // neon along the deck's edge, lit at night: pink on the west side, blue on the east, round the head too
  const NE = [0xff4fa8, 0x4fd8ff], ny0 = DY - 0.24, ny1 = DY - 0.14;
  for (const [k, s] of [[0, -1], [1, 1]]) {
    const xo = s * (hw + 0.025), xi = s * (HW + 0.025);
    box("glow", Math.min(xo, xo + s * 0.04), ny0, ze + 22.07, Math.max(xo, xo + s * 0.04), ny1, deckTo, NE[k], { top: false, bottom: true });
    box("glow", Math.min(xi, xi + s * 0.04), ny0, ze, Math.max(xi, xi + s * 0.04), ny1, ze + 22, NE[k], { top: false, bottom: true });
    box("glow", Math.min(s * hw, s * HW), ny0, ze + 22.025, Math.max(s * hw, s * HW), ny1, ze + 22.065, NE[k], { top: false, bottom: true });
  }
  box("glow", -HW, ny0, ze - 0.065, HW, ny1, ze - 0.025, 0xffe08a, { top: false, bottom: true });
  postSign("PALMERA PIER", 0, zl - 0.4, 8, 1.3, 2.8);
}

/* ---------------- 5. beach courts: two volleyball courts, a lifeguard tower, umbrellas and loungers ---------------- */
function beachcourts(lw, ld) {
  const hw = lw / 2 - 0.5, hd = ld / 2 - 0.5;
  for (const cx of [-hw / 2, hw / 2]) {
    const a = hw / 2 - 1.5, b = hd - 1.5;
    flat("dground", cx - a, -b, cx + a, b, 0.04, 0xe9d7a6);   // raked court sand, a shade lighter than the beach
    const L = (x0, z0, x1, z1) => flat("paint", cx + x0, z0, cx + x1, z1, 0.06, 0x2f6fb5);
    L(-a, -b, a, -b + 0.12); L(-a, b - 0.12, a, b); L(-a, -b, -a + 0.12, b); L(a - 0.12, -b, a, b);
    for (const s of [-1, 1]) { cblk("dmetal", cx + s * (a + 0.6), 0, 0, 0.12, 2.5, 0.12, 0xdedad2); }
    box("dtrim", cx - a - 0.6, 1.55, -0.02, cx + a + 0.6, 2.45, 0.02, 0xf4f4f0, { top: false });
    box("dtrim", cx - a - 0.6, 2.4, -0.04, cx + a + 0.6, 2.47, 0.04, 0x2a2a2a);
  }
  // lifeguard tower at the sea side, umbrellas and towels at the ends
  const tx = 0, tz = -hd + 1.6;
  for (const sx of [-0.8, 0.8]) for (const sz of [-0.8, 0.8]) cblk("dtrim", tx + sx, 0, tz + sz, 0.14, 2.4, 0.14, 0xe6e2da);
  blk("trim", tx - 1.1, 2.4, tz - 1.1, tx + 1.1, 2.55, tz + 1.1, 0xd9d3c8);
  box("trim", tx - 0.9, 2.55, tz - 0.9, tx + 0.9, 4.0, tz + 0.9, 0xf2c23c);
  box("trim", tx - 1.2, 4.0, tz - 1.2, tx + 1.2, 4.18, tz + 1.2, 0xd84a3a, { bottom: true });
  for (const [x, z] of [[-hw + 1.5, hd - 1.5], [hw - 1.5, hd - 1.5], [-hw + 1.5, -hd + 2], [hw - 1.5, -hd + 2]]) {
    umbrella(x, z, pick([0xd84a4a, 0x2f7fb8, 0xf2c23c, 0x3faa6a]));
    flat("paint", x + 0.6, z - 0.9, x + 1.5, z + 0.9, 0.07, pick([0xff8a5a, 0x5ad1c2, 0xffffff]));
  }
  // benches between the courts, palms at the sides, a beach shower by the path
  for (const z of [-3.2, 3.2]) bench(0, z, false);
  for (const sx of [-1, 1]) for (const z of [-5, 5]) palm(sx * (hw - 0.6), z);
  cblk("dmetal", -5, 0, hd - 1.2, 0.12, 2.4, 0.12, 0xc8ccd2);
  cbox("dmetal", -5, 2.4, hd - 1.45, 0.16, 0.08, 0.5, 0xc8ccd2);
  flat("paint", -5.6, hd - 1.9, -4.4, hd - 0.7, 0.05, 0xb8c4c8);
  postSign("BEACH COURTS", 0, hd - 0.2, 7, 1.2, 2.2);
}

/* ---------------- 6. beach car parks ---------------- */
function beachlot(lw, ld) {
  const hw = lw / 2 - 0.5, hd = ld / 2 - 0.5;
  flat("dground", -hw, -hd, hw, hd, 0.035, 0x46484c);
  const n = Math.floor((2 * hw) / 2.6);
  for (let k = 0; k <= n; k++) flat("paint", -hw + k * 2.6 - 0.06, -hd + 0.5, -hw + k * 2.6 + 0.06, -hd + 5.6, 0.045, 0xf2efe6);
  for (let k = 0; k < n; k++) if (R() < 0.55) D.lotCar(-hw + k * 2.6 + 1.3, -hd + 3.1, false, pick([0xc0392b, 0x2e86c1, 0xe8e8e4, 0x2a2a2a, 0xd68910, 0x7a8a96]), "dtrim", Y);
  box("trim", -hw, 0, -hd, hw, 0.15, -hd + 0.25, 0xb8b4ac);
  for (const x of [-hw + 1, 0, hw - 1]) lamp(x, -hd + 0.4, 6);
  cblk("dmetal", hw - 2, 0, hd - 1.2, 0.5, 1.5, 0.35, 0x2a5a8a);   // pay machine
  signBoard("PARKING", hw - 4.5, 2.4, hd - 0.9, 3, 0.7, 1);
  for (const sx of [hw - 5.8, hw - 3.2]) cblk("dmetal", sx, 0, hd - 0.9, 0.12, 2.4, 0.12, 0x3a3e44);
}

/* ---------------- 7. marina: a main dock along the shore, finger piers, moored boats, a harbour office ---------------- */
function marina(lw, ld) {
  // local +z: the shore (west). The main dock runs along x near the shore; fingers run out to -z.
  const hw = lw / 2 - 0.5, DY = 0.35, mz0 = ld / 2 - 6, mz1 = ld / 2 - 2.5, SEA = -2.2;
  box("trim", -hw, DY - 0.3, mz0, hw, DY, mz1, 0x8a6a4a, { bottom: true }); deck(-hw, mz0, hw, mz1, DY);
  box("trim", -2, DY - 0.3, mz1, 2, DY, ld / 2, 0x8a6a4a, { bottom: true }); deck(-2, mz1, 2, ld / 2, DY);   // to the shore
  for (let x = -hw + 1; x < hw; x += 4) cyl("trim", x, SEA - 2, (mz0 + mz1) / 2, 0.22, DY - 0.3 - SEA + 2, 0x5b4a3a, 6, false);
  rail(-hw, mz1, -2, mz1, DY, 1.0, 0xe8e4dc); rail(2, mz1, hw, mz1, DY, 1.0, 0xe8e4dc);
  const fingers = [];
  for (let x = -hw + 4; x <= hw - 2; x += 8.5) fingers.push(x);
  const FL = Math.min(18, ld - 10);
  for (const x of fingers) {
    box("trim", x - 0.9, DY - 0.3, mz0 - FL, x + 0.9, DY, mz0, 0x8a6a4a, { bottom: true }); deck(x - 0.9, mz0 - FL, x + 0.9, mz0, DY);
    for (let z = mz0 - FL + 1; z < mz0; z += 4) for (const s of [-0.75, 0.75]) cyl("trim", x + s, SEA - 2, z, 0.18, DY - 0.3 - SEA + 2, 0x5b4a3a, 5, false);
    for (let z = mz0 - FL + 2; z < mz0; z += 6) cyl("dmetal", x + 0.7, DY, z, 0.12, 0.45, 0x2b2f33, 6);
  }
  // boats: between the fingers, hull at the water, a cabin, some with a mast
  let k = 0;
  const BL = Math.min(8, FL - 4.5) / 2;
  for (let i = 0; i < fingers.length - 1; i++) {
    const zc = mz0 - FL / 2 - 0.5, x = (fingers[i] + fingers[i + 1]) / 2, sail = (k++ % 3) === 0, hc = pick([0xf4f4f0, 0xe8eef4, 0x1d3a5a, 0xf0e6d6]);
    if (R() < 0.12) continue;
    blk("trim", x - 1.4, SEA - 0.4, zc - BL, x + 1.4, SEA + 0.9, zc + BL, hc);
    box("trim", x - 1.43, SEA + 0.6, zc - BL - 0.03, x + 1.43, SEA + 0.75, zc + BL + 0.03, 0x2a6ab0, { top: false });
    cyl("trim", x, SEA - 0.4, zc - BL, 1.38, 1.28, hc, 8);   // a rounded bow
    blk("trim", x - 1.0, SEA + 0.9, zc - 0.5, x + 1.0, SEA + 2.1, zc + BL - 1, 0xf4f4f0);
    box("glass", x - 1.03, SEA + 1.4, zc - 0.53, x + 1.03, SEA + 1.9, zc + BL - 0.97, 0x2a3a4a, { top: false });
    if (sail) { cyl("dmetal", x, SEA + 2.1, zc - 1.2, 0.07, 10, 0xdedad2, 5); box("dmetal", x - 0.04, SEA + 2.4, zc - 1.2, x + 0.04, SEA + 2.5, zc + BL - 0.6, 0xdedad2); }
  }
  // stage 28.2: two drivable boats lie across the ends of the fingers (a cruiser and a speedboat), ladders on the tips
  if (fingers.length >= 5) {
    const tip = mz0 - FL;
    boatSpot("cruiser", (fingers[1] + fingers[2]) / 2, tip - 0.3 - BEAM.cruiser / 2, Math.PI / 2);
    boatSpot("speed", fingers[4], tip - 0.3 - BEAM.speed / 2, -Math.PI / 2);
    ladder(fingers[0], tip, -1, DY);
  }
  // the harbour office on the main dock
  blk("trim", hw - 7, DY, mz0 + 0.2, hw - 1, DY + 3, mz1 - 0.2, 0xf4f6f8, { topCol: 0x2a6ab0 });
  onMap(-hw, mz0 - FL, hw, mz1, 1);
  box("glass", hw - 6.8, DY + 1.1, mz0 + 0.15, hw - 1.2, DY + 2.4, mz0 + 0.2, 0x2a4a6a, { top: false });
  signBoard("MARINA", hw - 4, DY + 3.1, mz1 - 0.15, 4, 0.8, 1);
  for (const x of [-hw + 3, -6, 6]) lamp(x, mz1 - 0.5, 4.5);
}

/* ---------------- 8. Lantern Point lighthouse: a striped tower, a lantern room, the keeper's cottage ---------------- */
function lighthouse(lw, ld) {
  const hw = lw / 2 - 0.5, hd = ld / 2 - 0.5, cx = -2, cz = -2;
  flat("dground", -hw, -hd, hw, hd, 0.03, 0x9a958c);
  for (let k = 0; k < 6; k++) { const y0 = k * 3.4, r0 = 3.0 - k * 0.12, r1 = 3.0 - (k + 1) * 0.12; cyl("trim", cx, y0, cz, r0, 3.4, k % 2 ? 0xc8342a : 0xf4f2ec, 14, false, r1); }
  col(cx - 2.4, cz - 2.4, cx + 2.4, cz + 2.4, 0, 20.4);
  const yt = 20.4;
  cyl("trim", cx, yt, cz, 3.2, 0.3, 0x2b2f33, 16);
  for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; cyl("dmetal", cx + Math.cos(a) * 3.0, yt + 0.3, cz + Math.sin(a) * 3.0, 0.04, 1.0, 0x2b2f33, 4); }
  cyl("glass", cx, yt + 0.3, cz, 1.6, 2.4, 0x9ec4d8, 12, false);
  cyl("glow", cx, yt + 0.8, cz, 0.9, 1.4, 0xfff4c0, 10);
  cyl("trim", cx, yt + 2.7, cz, 1.9, 1.4, 0x2b2f33, 12, true, 0.2);
  // the door, the keeper's cottage, a bench and a coin telescope at the cliff edge, a low fence
  box("trim", cx - 0.6, 0, cz + 2.7, cx + 0.6, 2.2, cz + 2.95, 0x3a2a1e, { top: false });
  blk("house", hw - 7, 0, -hd + 1, hw - 1, 3, -hd + 6, 0xf0ece4);
  onMap(hw - 7, -hd + 1, hw - 1, -hd + 6, 3); onMap(cx - 3, cz - 3, cx + 3, cz + 3, 24);
  gable("trim", hw - 7, -hd + 1, hw - 1, -hd + 6, 3, 1.6, 0x4a5a6a, true, 0.4);
  bench(-hw + 2, hd - 2.5, true);
  cblk("dmetal", 2, 0, hd - 2, 0.2, 1.1, 0.2, 0x2b4f6e); cbox("dmetal", 2, 1.1, hd - 1.9, 0.3, 0.3, 0.6, 0x2b4f6e);
  postSign("LANTERN POINT", -hw + 4.5, hd - 0.3, 6.5, 1.2, 2.0);
  rail(-hw, -hd, hw, -hd, 0, 0.9, 0x8a6a4a); rail(-hw, -hd, -hw, hd - 3, 0, 0.9, 0x8a6a4a);
}

/* ---------------- 9. skatepark: quarter pipes, a fun box, a pyramid, rails, benches ---------------- */
function skatepark(lw, ld) {
  const hw = lw / 2 - 0.5, hd = ld / 2 - 0.5, C = 0xa8a49c;
  flat("dground", -hw, -hd, hw, hd, 0.04, 0xb4b0a8);
  // quarter pipes along both ends (along x): rise 1.8 m over 4 m, a deck on top
  for (const s of [-1, 1]) {
    const xa = s * (hw - 6), xb = s * (hw - 2);
    rampX(-hd + 2, hd - 4, xa, xb, 0, 1.8, C);
    blk("trim", s > 0 ? hw - 2 : -hw, 0, -hd + 2, s > 0 ? hw : -hw + 2, 1.8, hd - 4, 0x9a968e);
    // B19: a rebound from the street can drop a car directly astride a low rail.
    // A full-height backstop catches the body on approach, before the landing.
    const edge = s * (hw - .15), front = edge - s * .15;
    blk("trim", edge - .15, 1.8, -hd + 2, edge + .15, 4.5, hd - 4, 0x434d54);
    box("dmetal", edge - .18, 4.43, -hd + 1.97, edge + .18, 4.51, hd - 3.97, 0x7dff6a);
    for (let z = -hd + 2.5; z < hd - 5; z += 2) {
      const x = front - s * .01;
      box("dtrim", x - .01, 2.06, z, x + .01, 2.22, z + 1.1, 0xd4e2ca);
    }
  }
  // a fun box in the middle: up, a flat top 0.8 m high, down
  rampZ(-3, 3, -6, -2.5, 0, 0.8, C); blk("trim", -3, 0, -2.5, 3, 0.8, 2.5, 0x9a968e); rampZ(-3, 3, 6, 2.5, 0, 0.8, C);
  box("dmetal", -0.04, 0.8, -2.5, 0.04, 0.88, 2.5, 0xffd34d);
  // a grind rail and a ledge
  box("dmetal", -6.04, 0.45, -8, -5.96, 0.52, 2, 0xd8dde2);
  for (const z of [-7.5, -3, 1.5]) box("dmetal", -6.04, 0, z - 0.04, -5.96, 0.45, z + 0.04, 0x8a9098, { top: false });
  col(-6.08, -8, -5.92, 2, 0, 0.52);
  blk("trim", -7, 0, -hd + 0.5, 7, 0.5, -hd + 1.5, 0x8a8478);
  // graffiti panels on a low wall at the back, benches and lamps at the front
  const G = [0xff4fd8, 0x7dff6a, 0x3ac8ff, 0xffd34d, 0xff6a3a];
  for (let k = 0; k < 6; k++) box("dtrim", -hw + 3 + k * 3.6, 0.1, -hd + 0.42, -hw + 6 + k * 3.6, 0.45, -hd + 0.5, G[k % G.length], { top: false, faces: "s" });
  for (const x of [-6, 6]) bench(x, hd - 2, true);
  for (const x of [-hw + 1, hw - 1]) lamp(x, hd - 1, 6, 0xd8fff0);
  postSign("SKATEPARK", 0, hd - 0.4, 6, 1.1, 2.1);
}

/* ---------------- 10. Summit Observatory: a domed drum, an annex, a lookout terrace, a car park ---------------- */
function observatory(lw, ld) {
  const hw = lw / 2 - 0.5, hd = ld / 2 - 0.5;
  flat("dground", -hw, -hd, hw, hd, 0.035, 0xb7b2a8);
  // the drum and its dome (stacked rings narrowing to the top), a dark slit and the telescope's end
  const cx = -6, cz = -3, Rr = 7;
  cyl("trim", cx, 0, cz, Rr, 7, 0xe8e6e0, 20);
  col(cx - Rr * 0.85, cz - Rr * 0.85, cx + Rr * 0.85, cz + Rr * 0.85, 0, 7);
  for (let k = 0; k < 6; k++) { const a0 = (k / 6) * (Math.PI / 2), a1 = ((k + 1) / 6) * (Math.PI / 2); cyl("metal", cx, 7 + Math.sin(a0) * Rr, cz, Math.cos(a0) * Rr, (Math.sin(a1) - Math.sin(a0)) * Rr, 0xdfe4ea, 20, k === 5, Math.cos(a1) * Rr); }
  box("dtrim", cx - 0.8, 8.5, cz + Rr * 0.55, cx + 0.8, 13.6, cz + Rr * 0.75, 0x1a1d22);
  // the annex: visitors' hall with glass front, a flat roof with a rail you can stand on
  blk("trim", 2, 0, -hd + 2, hw - 2, 5, 4, 0xd8d4cc, { topCol: 0xb4b0a8 });
  box("glass", 2.6, 0.4, 4, hw - 2.6, 4.2, 4.05, 0x2a4058, { top: false });
  signBoard("SUMMIT OBSERVATORY", (2 + hw - 2) / 2, 5.1, 4.06, 10, 1.0, 1);
  rail(2.1, -hd + 2.1, hw - 2.1, -hd + 2.1, 5, 1.1); rail(hw - 2.1, -hd + 2.1, hw - 2.1, 3.9, 5, 1.1);
  // the lookout terrace at the back edge (the view down the ridge): a rail, coin telescopes, benches
  rail(-hw + 0.3, -hd + 0.4, 1.5, -hd + 0.4, 0, 1.1);
  for (const x of [-hw + 4, -hw + 10]) { cblk("dmetal", x, 0, -hd + 1.4, 0.2, 1.1, 0.2, 0x2b4f6e); cbox("dmetal", x, 1.1, -hd + 1.5, 0.3, 0.3, 0.6, 0x2b4f6e); }
  bench(-hw + 7, -hd + 2.2, true);
  // car park at the front
  for (let k = 0; k < 8; k++) { const x = -hw + 2 + k * 2.8; flat("paint", x - 0.06, hd - 6, x + 0.06, hd - 1, 0.045, 0xf2efe6); if (k < 7 && R() < 0.5) D.lotCar(x + 1.4, hd - 3.5, false, pick([0xe8e8e4, 0x2a2a2a, 0x2e86c1, 0x7a8a96]), "dtrim", Y); }
  for (const x of [-hw + 1, hw - 1]) lamp(x, hd - 1, 5.5);
  for (const [x, z] of [[hw - 1.5, -hd + 1.5], [-hw + 1.5, 6], [hw - 1.5, 8]]) tree(x, z, 0.9);
  onMap(cx - Rr, cz - Rr, cx + Rr, cz + Rr, 14); onMap(2, -hd + 2, hw - 2, 4, 5);
}

/* ---------------- 11. the old warehouse: a rundown shed, a fenced yard with gaps, rubble and a burnt-out car ---------------- */
function warehouse(lw, ld) {
  const hw = lw / 2 - 0.5, hd = ld / 2 - 0.5, H = 9.5, z1 = hd - 8;
  flat("dground", -hw, -hd, hw, hd, 0.035, 0x56544e);
  box("ind", -hw + 1, 0, -hd + 1, hw - 1, H, z1, 0x8a7e6e, { vo: H - 18 + 0.2, top: false });
  gable("metal", -hw + 1, -hd + 1, hw - 1, z1, H, 1.6, 0x6e6a64, true, 0.3, "ind", 0x8a7e6e);
  D.solid(-hw + 1, -hd + 1, hw - 1, z1, H);
  // rusted panels, boarded windows, a broken roll-up door, the faded name
  for (let k = 0; k < 7; k++) { const x = -hw + 3 + k * ((2 * hw - 6) / 7); if (x > -5.5 && x < 3.5) continue; box("dtrim", x, rr(1, 6), z1, x + rr(1.5, 3), rr(6.5, 8.5), z1 + 0.05, pick([0x7a4a2a, 0x5a4a3a, 0x6a5a48]), { top: false, faces: "n" }); }
  box("trim", -3, 0, z1, 3, 4.4, z1 + 0.06, 0x2a2a2a, { top: false, faces: "n" });
  box("trim", -3, 2.2, z1 + 0.06, 3, 4.4, z1 + 0.12, 0x6a6e74, { top: false, faces: "n" });
  signBoard("OLD WAREHOUSE", 0, 6.4, z1 + 0.07, 9, 1.1, 1);
  // the yard: a fence along the front with a gap for the gate, rubble, barrels, a burnt-out car
  fence(-hw, hd - 0.3, -3.5, hd - 0.3); fence(3.5, hd - 0.3, hw, hd - 0.3);
  fence(-hw + 0.3, z1 + 0.5, -hw + 0.3, hd - 0.3); fence(hw - 0.3, z1 + 0.5, hw - 0.3, hd - 0.3);
  for (const [x, z, s] of [[-hw + 4, z1 + 3.5, 1.4], [-hw + 6, z1 + 5, 0.9], [hw - 5, z1 + 2.5, 1.1]]) crate(x, z, s, 0, 0x6a5a48);
  for (const [x, z] of [[hw - 3, z1 + 5.5], [hw - 3.8, z1 + 6.2], [-hw + 2.4, z1 + 6.5]]) cblk("metal", x, 0, z, 0.6, 0.9, 0.6, 0x7a3a2a);
  { const x = 6, z = z1 + 4.5; blk("trim", x - 2.1, 0.25, z - 0.9, x + 2.1, 1.2, z + 0.9, 0x2a2622); box("trim", x - 1.2, 1.2, z - 0.8, x + 1.0, 1.75, z + 0.8, 0x1d1b19); }
}

/* ---------------- 12. container yard: stacks in rows, two gantry cranes, a straddle carrier, floodlights ---------------- */
function containers(lw, ld) {
  const hw = lw / 2 - 0.5, hd = ld / 2 - 0.5;
  flat("dground", -hw, -hd, hw, hd, 0.035, 0x4a4c50);
  const cols = [0xb5442f, 0x2f6fb5, 0xd18c2c, 0x3f8a5a, 0x8a8f96, 0x6a3a7a, 0x1f4e79];
  // rows along x, 6 m containers, an aisle down the middle and a drive lane at the front
  for (const zr of [-hd + 3, -hd + 8, -hd + 13]) for (let x = -hw + 4; x <= hw - 4; x += 6.6) {
    if (Math.abs(x) < 3) continue;
    if (R() < 0.12) continue;
    const h = 1 + Math.floor(R() * 3); let rect;
    for (let l = 0; l < h; l++) rect = D.container(x, l * 2.6, zr, true, pick(cols));
    col(rect[0], rect[1], rect[2], rect[3], 0, rect[4]);
  }
  // two gantry cranes over the rows
  for (const x of [-hw + 6, hw - 6]) {
    for (const z of [-hd + 0.6, -hd + 16]) { blk("metal", x - 2.6, 0, z - 0.4, x - 1.8, 13, z + 0.4, 0xd8641e); blk("metal", x + 1.8, 0, z - 0.4, x + 2.6, 13, z + 0.4, 0xd8641e); }
    box("metal", x - 2.8, 13, -hd + 0.2, x - 1.6, 14.4, -hd + 16.4, 0xd8641e); box("metal", x + 1.6, 13, -hd + 0.2, x + 2.8, 14.4, -hd + 16.4, 0xd8641e);
    box("trim", x - 2.8, 14.4, -hd + 6, x + 2.8, 15.8, -hd + 9, 0xe8e4dc);
    box("dmetal", x - 0.05, 9, -hd + 7.45, x + 0.05, 14.4, -hd + 7.55, 0x30333a, { top: false });
    box("dmetal", x - 1.3, 8.6, -hd + 6.4, x + 1.3, 9, -hd + 8.6, 0x30333a);
    cbox("glow", x, 15.8, -hd + 7.5, 0.4, 0.3, 0.4, 0xff3030);
  }
  // a straddle carrier parked in the drive lane, the yard office, floodlights
  { const x = 0, z = hd - 6; for (const sx of [-1.6, 1.6]) for (const sz of [-3, 3]) cblk("metal", x + sx, 0, z + sz, 0.5, 8, 0.5, 0xf2c23c); box("metal", x - 2, 8, z - 3.4, x + 2, 9, z + 3.4, 0xf2c23c); blk("trim", x - 1, 9, z + 1.5, x + 1, 10.6, z + 3.2, 0x2a2d33); }
  blk("trim", hw - 7, 0, hd - 5, hw - 1, 3, hd - 1, 0xe8e4dc, { topCol: 0x8a8f96 });
  onMap(-hw, -hd, hw, -hd + 16, 8);
  box("glass", hw - 6.6, 1.2, hd - 0.99, hw - 1.4, 2.3, hd - 0.975, 0x2a4058, { top: false });
  for (const [x, z] of [[-hw + 0.8, hd - 0.8], [hw - 0.8, -hd + 0.8], [-hw + 0.8, -hd + 0.8]]) { cyl("metal", x, 0, z, 0.2, 14, 0x8a8f96, 6); col(x - 0.25, z - 0.25, x + 0.25, z + 0.25, 0, 14); box("glow", x - 1, 14, z - 0.3, x + 1, 14.5, z + 0.3, 0xfff2d0); }
  postSign("CONTAINER YARD", -hw + 6, hd - 0.4, 7.5, 1.2, 2.2);
}

/* ---------------- 13. storage tanks: three tanks with ladders and pipes, inside a low bund wall ---------------- */
function tanks(lw, ld) {
  const hw = lw / 2 - 0.5, hd = ld / 2 - 0.5;
  flat("dground", -hw, -hd, hw, hd, 0.035, 0x6a6a66);
  const xs = [-hw + 4.5, 0, hw - 4.5], r = Math.min(3.8, hd - 1.2);
  xs.forEach((x, k) => {
    const h = [9, 11, 8][k];
    cyl("metal", x, 0, -0.4, r, h, k === 1 ? 0xe8e8e4 : 0xc8ccd0, 16, true);
    col(x - r * 0.85, -0.4 - r * 0.85, x + r * 0.85, -0.4 + r * 0.85, 0, h);
    cyl("metal", x, h, -0.4, r, 0.6, 0xb8bcc0, 16, true, r * 0.7);
    box("dmetal", x + r * 0.6, 0, -0.4 + r * 0.72, x + r * 0.6 + 0.5, h + 0.6, -0.4 + r * 0.72 + 0.06, 0x3a3e44, { top: false });   // ladder
    box("dtrim", x - r - 0.02, h * 0.55, -0.6, x - r + 0.02, h * 0.55 + 1.2, -0.2, 0xffd34d, { top: false });   // hazard band
  });
  box("metal", -hw + 4.5, 1.2, hd - 1.2, hw - 4.5, 1.6, hd - 0.8, 0x8a8f96);   // the pipe rack along the front
  for (const x of [-hw + 5, -3, 3, hw - 5]) cblk("metal", x, 0, hd - 1, 0.2, 1.2, 0.2, 0x5a5e64);
  for (const [x0, z0, x1, z1] of [[-hw, -hd, hw, -hd + 0.3], [-hw, -hd + 0.3, -hw + 0.3, hd], [hw - 0.3, -hd + 0.3, hw, hd]]) blk("trim", x0, 0, z0, x1, 0.8, z1, 0x9a968e);
}

/* ---------------- 14. freight terminal: a track along the site, a parked train, a platform with a canopy, the shed ---------------- */
function terminal(lw, ld) {
  const hw = lw / 2 - 0.5, hd = ld / 2 - 0.5, tz = -2;
  flat("dground", -hw, -hd, hw, hd, 0.035, 0x6e6a62);
  flat("dground", -hw, tz - 1.6, hw, tz + 1.6, 0.05, 0x8a8478);   // ballast
  for (let x = -hw + 0.4; x < hw; x += 0.9) box("dtrim", x - 0.12, 0.05, tz - 1.25, x + 0.12, 0.13, tz + 1.25, 0x4a3a2a, { top: true });
  for (const s of [-0.72, 0.72]) box("dmetal", -hw, 0.13, tz + s - 0.04, hw, 0.27, tz + s + 0.04, 0x8a8f96);
  // the train: a locomotive and wagons (container flats, tank wagons, a boxcar), a little off the middle
  let x = -hw + 6;
  const car = (len, f) => { f(x, len); x += len + 1.2; };
  car(17, (x0, L) => { blk("trim", x0, 0.9, tz - 1.45, x0 + L, 4.2, tz + 1.45, 0xd8641e); blk("trim", x0 + L - 4.5, 4.2, tz - 1.45, x0 + L, 4.9, tz + 1.45, 0x2a2d33); box("glass", x0 + L - 0.02, 3.0, tz - 1.1, x0 + L + 0.02, 4.0, tz + 1.1, 0x2a3a4a, { top: false }); box("dtrim", x0, 0.3, tz - 1.2, x0 + L, 0.9, tz + 1.2, 0x1a1a1a, { top: false }); cbox("glow", x0 + L + 0.03, 3.6, tz, 0.06, 0.4, 0.6, 0xfff4c0); });
  const cc = [0xb5442f, 0x2f6fb5, 0x3f8a5a, 0xd18c2c, 0x8a8f96];
  for (let k = 0; k < 6 && x < hw - 14; k++) {
    if (k % 3 === 1) car(13, (x0, L) => { box("dtrim", x0, 0.3, tz - 1.2, x0 + L, 0.9, tz + 1.2, 0x1a1a1a, { top: false }); blk("trim", x0, 0.9, tz - 1.45, x0 + L, 3.9, tz + 1.45, 0x9a8a6a); for (let i = 1; i < 6; i++) box("dtrim", x0 + i * (L / 6) - 0.08, 0.95, tz - 1.5, x0 + i * (L / 6) + 0.08, 3.85, tz + 1.5, 0x7a6a50, { top: false, faces: "ns" }); });
    else car(13, (x0, L) => { blk("trim", x0, 0.9, tz - 1.3, x0 + L, 1.3, tz + 1.3, 0x3a3e44); box("dtrim", x0, 0.3, tz - 1.2, x0 + L, 0.9, tz + 1.2, 0x1a1a1a, { top: false }); for (const o of [0, 6.3]) { const r = D.container(x0 + 3.2 + o, 1.3, tz, true, cc[(k + o) % cc.length]); col(r[0], r[1], r[2], r[3], 1.3, r[4]); } });
  }
  // the platform along the front with a canopy, the terminal shed at the east end
  blk("trim", -hw + 4, 0, tz + 3, hw - 14, 1.0, tz + 7, 0xb8b4ac);
  for (let px = -hw + 6; px < hw - 14; px += 12) cblk("metal", px, 1.0, tz + 6.4, 0.3, 4.2, 0.3, 0x8a9098);
  box("metal", -hw + 4, 5.2, tz + 2.8, hw - 14, 5.45, tz + 7.2, 0x6a7a8a, { bottom: true });
  for (const [x0, x1] of [[-hw + 4, -hw + 5.2]]) { rampZ(x0 + 0.01, x1 + 1.0, tz + 7 + 2.4, tz + 7, 0, 1.0, 0xb8b4ac); }
  blk("trim", hw - 12, 0, tz + 2.5, hw - 1, 6, hd - 0.5, 0xc8c0b0, { topCol: 0x8a8f96 });
  box("trim", hw - 10, 0, hd - 0.52, hw - 4, 4.6, hd - 0.48, 0x3a3e44, { top: false });
  signBoard("FREIGHT TERMINAL", hw - 6.5, 4.9, hd - 0.47, 9.5, 1.0, 1);
  onMap(hw - 12, tz + 2.5, hw - 1, hd - 0.5, 6);
  for (let px = -hw + 10; px < hw - 14; px += 20) lamp(px, hd - 1, 7);
}

/* ---------------- 15. dirt track: a loop round a raised infield, jumps on the straights, a start gate ---------------- */
function dirtbike(lw, ld) {
  const hw = lw / 2 - 0.5, hd = ld / 2 - 0.5, DIRT = 0x8a6a44, IN = 11;
  flat("dground", -hw, -hd, hw, hd, 0.04, DIRT);
  // the infield: a low earth island; tyre walls round it and round the outside
  blk("trim", -hw + IN, 0, -hd + IN, hw - IN, 0.7, hd - IN, 0x6e5a3a, { topCol: 0x7a8a44 });
  const tyres = (xa, za, xb, zb, k0 = 0) => { const L = Math.hypot(xb - xa, zb - za), n = Math.floor(L / 1.1); for (let k = k0; k <= n; k++) { const t = k / n; cyl("dtrim", xa + (xb - xa) * t, 0, za + (zb - za) * t, 0.42, 0.55, k % 4 ? 0x1d1d1d : 0xe8e4dc, 8); } };
  for (const [xa, za, xb, zb, k0] of [[-hw + 0.5, -hd + 0.5, hw - 0.5, -hd + 0.5, 0], [-hw + 0.5, -hd + 0.5, -hw + 0.5, hd - 0.5, 1], [hw - 0.5, -hd + 0.5, hw - 0.5, hd - 0.5, 1]]) tyres(xa, za, xb, zb, k0);
  col(-hw, -hd, hw, -hd + 0.9, 0, 0.55); col(-hw, -hd, -hw + 0.9, hd, 0, 0.55); col(hw - 0.9, -hd, hw, hd, 0, 0.55);
  // jumps on both long straights (along z): kicker up 1.6 m over 6 m, 3 m flat, landing down over 9 m
  for (const s of [-1, 1]) {
    const x0 = s > 0 ? hw - IN + 1 : -hw + 1, x1 = s > 0 ? hw - 1 : -hw + IN - 1;
    rampZ(x0, x1, -10, -4, 0, 1.6, 0x7a5a38); blk("trim", x0, 0, -4, x1, 1.6, -1, 0x7a5a38, { topCol: 0x8a6a44 }); rampZ(x0, x1, 8, -1, 0, 1.6, 0x7a5a38);
  }
  // a whoops section on the back straight (along x): low bumps
  for (let x = -hw + IN + 2; x < hw - IN - 2; x += 5) { rampX(-hd + 2, -hd + IN - 2, x, x + 1.6, 0, 0.5, 0x7a5a38); rampX(-hd + 2, -hd + IN - 2, x + 3.2, x + 1.6, 0, 0.5, 0x7a5a38); }
  // start gate at the front, hay bales on the corners, the name
  for (const sz of [hd - IN + 1, hd - 1]) cblk("metal", -5, 0, sz, 0.3, 3.6, 0.3, 0x3a3e44);
  box("trim", -5.3, 3.6, hd - IN + 0.8, -4.7, 4.3, hd - 0.8, 0xffd34d, { bottom: true });
  for (let k = 0; k < 6; k++) flat("paint", -4.9, hd - IN + 1.5 + k * 1.6, -4.3, hd - IN + 2.3 + k * 1.6, 0.06, k % 2 ? 0x1a1a1a : 0xf2f2ee);
  for (const [x, z] of [[-hw + IN + 1, -hd + IN + 1], [hw - IN - 1, -hd + IN + 1], [hw - IN - 1, hd - IN - 1], [-hw + IN + 1, hd - IN - 1]]) cblk("trim", x, 0.7, z, 1.2, 0.8, 0.8, 0xd8b85a);
  postSign("DIRT TRACK", 0, hd - 0.4, 6.5, 1.2, 2.2);
}

/* ---------------- 16. the hidden stunt ramp: a long ramp up to a 6 m lip in the scrub, supports underneath ---------------- */
function ramp(lw, ld) {
  const hw = lw / 2 - 0.5, hd = ld / 2 - 0.5, top = 6;
  // from the front (road side, +z) up to the back (-z), the lip kicks up a little at the very end
  rampZ(-hw + 1, hw - 1, hd - 1, -hd + 4, 0, top, 0x8a6a4a);
  rampZ(-hw + 1, hw - 1, -hd + 4, -hd + 1.5, top, top + 0.9, 0x8a6a4a);
  for (let z = -hd + 3; z < hd - 6; z += 4) for (const s of [-1, 1]) {
    const h = top * (hd - 1 - z) / (2 * hd - 5);
    box("dtrim", s * (hw - 1) - 0.15, 0, z - 0.15, s * (hw - 1) + 0.15, h - 0.2, z + 0.15, 0x5b4a3a, { top: false });
  }
  for (let k = 0; k < 6; k++) { const z = hd - 2 - k * 1.2; box("dtrim", -hw + 1.05, 0.02 + (top * (hd - 1 - z)) / (2 * hd - 5), z, -hw + 1.6, 0.05 + (top * (hd - 1 - z)) / (2 * hd - 5), z + 0.5, 0xffd34d); }
}

/* ---------------- 17. Route 9 diner: a chrome-banded diner, a roof sign, two pumps under a canopy, parking ---------------- */
function diner(lw, ld) {
  const hw = lw / 2 - 0.5, hd = ld / 2 - 0.5, bz0 = -hd + 0.5, bz1 = bz0 + 8, bx0 = -hw + 5, bx1 = -1, bm = (bz0 + bz1) / 2;
  flat("dground", -hw, -hd, hw, hd, 0.035, 0x4a4c50);
  blk("trim", bx0, 0, bz0, bx1, 4, bz1, 0xe8eef0, { topCol: 0xb8bcc0 });
  for (const x of [bx0, bx1]) { cyl("trim", x, 0, bm, 3.98, x === bx0 ? 3.97 : 3.94, 0xe8eef0, 12, true); col(x - 2.8, bm - 2.8, x + 2.8, bm + 2.8, 0, 4); }
  box("metal", bx0 - 0.02, 1.0, bz1, bx1 + 0.02, 1.3, bz1 + 0.03, 0xc8ccd2, { top: false });
  box("dtrim", bx0 - 0.02, 3.4, bz1, bx1 + 0.02, 3.8, bz1 + 0.04, 0xb3261e, { top: false });
  box("glass", bx0 + 0.5, 1.35, bz1 + 0.01, bx1 - 0.5, 3.0, bz1 + 0.03, 0x3a4a5a, { top: false });
  const bc = (bx0 + bx1) / 2;
  for (const sx of [bc - 2.5, bc + 2.5]) cblk("metal", sx, 4, bm, 0.16, 1.4, 0.12, 0x3a3e44);
  twoSign("ROUTE 9 DINER", bc, 5.3, bm, 8, 1.4);
  box("glow", bx0, 3.95, bz1 - 0.02, bx1, 4.0, bz1 + 0.4, 0xff6a7a, { top: false, bottom: true, faces: "" });
  onMap(bx0 - 4, bz0, bx1 + 4, bz1, 4);
  // the pumps under a canopy at the east end
  const px = hw - 3.5, pz = (bz0 + bz1) / 2 + 1;
  for (const sz of [-2.2, 2.2]) cblk("trim", px, 0, pz + sz, 0.7, 1.7, 0.5, 0xb3261e);
  for (const [sx, sz] of [[-2, -3], [2, -3], [-2, 3], [2, 3]]) cblk("metal", px + sx, 0, pz + sz, 0.3, 4.6, 0.3, 0xe8e8e4);
  blk("trim", px - 2.8, 4.6, pz - 3.8, px + 2.8, 5.2, pz + 3.8, 0xf2f2ee);
  box("glow", px - 2.5, 4.55, pz - 3.5, px + 2.5, 4.6, pz + 3.5, 0xfff8e0, { top: false, bottom: true, faces: "" });
  // parking along the front
  for (let k = 0; k < 4; k++) { const x = -hw + 2 + k * 2.8; flat("paint", x - 0.06, bz1 + 1.5, x + 0.06, hd - 0.3, 0.045, 0xf2efe6); if (R() < 0.6) D.lotCar(x + 1.4, (bz1 + 1.5 + hd - 0.3) / 2, false, pick([0x2e86c1, 0xe8e8e4, 0x8a2a2a, 0x3a3a3a]), "dtrim", Y); }
  lamp(hw - 0.8, hd - 0.8, 6, 0xff8aa0);
}

/* ---------------- 18. Dry Creek lookout: a timber deck with a rail, coin telescopes, a picnic table ---------------- */
function lookout2(lw, ld) {
  const hw = lw / 2 - 0.5, hd = ld / 2 - 0.5, DY = 0.25;   // a low deck: the view spot in its middle stays open ground
  flat("dground", -hw, -hd, hw, hd, 0.03, 0x9a8a6a);
  blk("trim", -hw + 1, 0, -hd + 1, hw - 1, DY, hd - 4, 0x8a6a4a, { topCol: 0x9a7a54 });
  rail(-hw + 1.1, -hd + 1.1, hw - 1.1, -hd + 1.1, DY, 1.1, 0x6e523a);
  rail(-hw + 1.1, -hd + 1.1, -hw + 1.1, hd - 4.1, DY, 1.1, 0x6e523a);
  rail(hw - 1.1, -hd + 1.1, hw - 1.1, hd - 4.1, DY, 1.1, 0x6e523a);
  for (const x of [-2.5, 2.5]) { cblk("dmetal", x, DY, -hd + 2, 0.2, 1.1, 0.2, 0x2b4f6e); cbox("dmetal", x, DY + 1.1, -hd + 2.1, 0.3, 0.3, 0.6, 0x2b4f6e); }
  blk("trim", 1.8, DY, -0.5, 4.6, DY + 0.75, 0.5, 0x7a5a3a);   // the picnic table, off the middle (the view spot)
  for (const s of [-1, 1]) blk("trim", 1.8, DY, s * 1.1 - 0.2, 4.6, DY + 0.45, s * 1.1 + 0.2, 0x7a5a3a);
  postSign("DRY CREEK LOOKOUT", 0, hd - 0.5, 8, 1.1, 1.8);
}

/* ---------------- 19. Creek Farm: a red barn, the farmhouse, a silo, a fenced paddock, hay bales, a tractor ---------------- */
function farm(lw, ld) {
  const hw = lw / 2 - 0.5, hd = ld / 2 - 0.5;
  flat("dground", -hw, -hd, hw, hd, 0.03, 0x7a6a44);
  // the barn at the back left
  blk("trim", -hw + 1, 0, -hd + 1, -hw + 13, 6, -hd + 11, 0x9a2a22);
  gable("trim", -hw + 1, -hd + 1, -hw + 13, -hd + 11, 6, 3.2, 0x3a3e44, false, 0.5, "trim", 0x9a2a22);
  box("trim", -hw + 4.5, 0, -hd + 11, -hw + 9.5, 4.5, -hd + 11.06, 0xf2efe6, { top: false });
  box("dtrim", -hw + 4.6, 0.1, -hd + 11.07, -hw + 9.4, 4.4, -hd + 11.1, 0x7a1e18, { top: false });
  // the silo, the farmhouse at the front right
  cyl("metal", -hw + 16.5, 0, -hd + 3.5, 2.6, 11, 0xc8ccd0, 12); col(-hw + 14.3, -hd + 1.3, -hw + 18.7, -hd + 5.7, 0, 11);
  cyl("metal", -hw + 16.5, 11, -hd + 3.5, 2.6, 1.8, 0xb8bcc0, 12, true, 0.3);
  blk("house", hw - 10, 0, hd - 9, hw - 1, 3.2, hd - 3, 0xf0e6d0);
  gable("trim", hw - 10, hd - 9, hw - 1, hd - 3, 3.2, 1.8, 0x5a3a2a, true, 0.4);
  box("trim", hw - 6, 0, hd - 3, hw - 5, 2.1, hd - 2.95, 0x3a2a1e, { top: false });
  onMap(hw - 10, hd - 9, hw - 1, hd - 3, 3.2); onMap(-hw + 1, -hd + 1, -hw + 13, -hd + 11, 6);
  // the paddock: a timber fence round the front left, hay bales, a tractor by the barn
  const wood = 0x8a6a4a;
  rail(-hw + 0.5, -hd + 13, -hw + 0.5, hd - 0.5, 0, 1.2, wood, 2.5); rail(-hw + 0.5, hd - 0.5, 0, hd - 0.5, 0, 1.2, wood, 2.5); rail(0, -hd + 13, 0, hd - 4, 0, 1.2, wood, 2.5);
  for (const [x, z] of [[-hw + 3, -hd + 15], [-hw + 5.5, -hd + 16], [-5, hd - 4], [-hw + 4, hd - 3]]) { cyl("trim", x, 0, z, 0.8, 1.2, 0xd8b85a, 10); col(x - 0.6, z - 0.6, x + 0.6, z + 0.6, 0, 1.2); }
  { const x = -hw + 15, z = -hd + 9; blk("trim", x - 1.0, 0.6, z - 1.8, x + 1.0, 1.6, z + 1.2, 0x2e8a3a); blk("trim", x - 0.9, 1.6, z - 1.6, x + 0.9, 3.0, z - 0.2, 0x2a3a2a); for (const sx of [-1.1, 1.1]) { cyl("dtrim", x + sx, 0, z - 1.1, 0.75, 0.5, 0x1a1a1a, 10); cyl("dtrim", x + sx, 0, z + 0.8, 0.5, 0.4, 0x1a1a1a, 10); } }
  for (const [x, z] of [[hw - 2, -hd + 2], [hw - 6, -hd + 3], [hw - 2, 0]]) tree(x, z, 1.1);
  postSign("CREEK FARM", hw - 5, hd - 0.4, 5.5, 1.1, 2.0);
}

/* ---------------- stage 28.2: boats and ladders (boat-docks.js) ---------------- */
const BEAM = { motor: 2.3, speed: 2.4, cruiser: 3.3, patrol: 2.7 };
// a drivable boat waits at local x, z facing local heading hl (0: local +z)
function boatSpot(kind, x, z, hl) {
  const [ax, az] = toWorld(x, z), [bx, bz] = toWorld(x + Math.sin(hl), z + Math.cos(hl));
  BOAT_SPOTS.push({ kind, x: ax, z: az, h: Math.atan2(bx - ax, bz - az) });
}
// a ladder down a deck's edge into the water at local x, z; dir: the side of the edge the water is on (+1: local +z)
function ladder(x, z, dir, top, alongX = true) {
  const lo = SEA_Y - 1.4, o = dir * 0.12;
  for (const s of [-0.24, 0.24]) {
    const lx = alongX ? x + s : x + o, lz = alongX ? z + o : z + s;
    cyl("dmetal", lx, lo, lz, 0.035, top + 0.95 - lo, 0xc8ccd2, 5);
  }
  for (let y = lo + 0.25; y < top; y += 0.3) {
    if (alongX) box("dmetal", x - 0.24, y, z + o - 0.02, x + 0.24, y + 0.04, z + o + 0.02, 0xc8ccd2);
    else box("dmetal", x + o - 0.02, y, z - 0.24, x + o + 0.02, y + 0.04, z + 0.24, 0xc8ccd2);
  }
  const fx = alongX ? x : x + dir * 0.5, fz = alongX ? z + dir * 0.5 : z;
  const [wx, wz] = toWorld(fx, fz), [tx, tz] = toWorld(alongX ? x : x - dir, alongX ? z - dir : z);
  LADDERS.push({ x: wx, z: wz, h: Math.atan2(tx - wx, tz - wz), top: top + Y });
}
// a timber jetty: a walkway from the shore end (local +z) out to a head across the far end, piles, bollards, lamps,
// ladders down the head's far edge, and the boats moored along it (S.boats: [kind, local x, direction along x])
function jetty(lw, ld, S) {
  const DY = 0, wood = 0x8a6a4a, pile = 0x5b4a3a, hw = lw / 2, hd = ld / 2, ww = S.walk / 2, z1 = -hd + S.head;
  if (S.walk) {
    box("trim", -ww, DY - 0.3, z1, ww, DY, hd, wood, { bottom: true }); deck(-ww, z1, ww, hd, DY);
    for (let z = z1 + 1.2; z < hd; z += 1.2) box("dtrim", -ww + 0.05, DY, z, ww - 0.05, DY + 0.015, z + 0.06, 0x6e523a, { top: false });
    for (let z = z1 + 2; z < hd - 1; z += 4) for (const x of [-ww + 0.3, ww - 0.3]) cyl("trim", x, SEA_Y - 3, z, 0.18, DY - 0.3 - SEA_Y + 3, pile, 6, false);
  }
  box("trim", -hw, DY - 0.3, -hd, hw, DY, z1, wood, { bottom: true }); deck(-hw, -hd, hw, z1, DY);
  for (let x = -hw + 1.2; x < hw; x += 1.2) box("dtrim", x, DY, -hd + 0.05, x + 0.06, DY + 0.015, z1 - 0.05, 0x6e523a, { top: false });
  for (let x = -hw + 0.4; x <= hw - 0.4 + 1e-6; x += (2 * hw - 0.8) / Math.max(1, Math.round((2 * hw - 0.8) / 4)))
    for (const z of [-hd + 0.3, z1 - 0.3]) cyl("trim", x, SEA_Y - 3, z, 0.2, DY - 0.3 - SEA_Y + 3, pile, 6, false);
  // fenders down the far edge (where the boats lie), bollards on top, lamps at the corners
  for (let x = -hw + 1.5; x < hw - 1; x += 3) { cyl("dtrim", x, DY - 1.4, -hd - 0.12, 0.16, 1.1, 0x1a1a1a, 6); cyl("dmetal", x + 1.5, DY, -hd + 0.3, 0.13, 0.42, 0x2b2f33, 6); }
  for (const x of [-hw + 0.5, hw - 0.5]) lamp(x, z1 - 0.5, 4.5);
  const ladderAt = [];
  for (const [kind, x, side] of S.boats || []) {
    boatSpot(kind, x, -hd - 0.3 - BEAM[kind] / 2, side < 0 ? -Math.PI / 2 : Math.PI / 2);
    ladderAt.push(x);
  }
  // ladders: on the far edge between and beside the boats, and one on each end of the head
  const xs = ladderAt.length ? ladderAt : [0];
  const gaps = xs.length > 1 ? [(xs[0] + xs[1]) / 2] : [Math.min(hw - 1.5, xs[0] + 5.5)];
  for (const x of gaps) ladder(x, -hd, -1, DY);
  for (const s of [-1, 1]) ladder(s * hw, (-hd + z1) / 2, s, DY, false);
  if (S.walk && S.name) {   // the name over the walkway at the shore end, on two posts
    const w = Math.max(2.6, S.walk - 0.2);
    postSign(S.name, 0, hd - (S.id === "islandlanding" ? 6 : 0.6), w, 0.7, 2.4);
  }
  onMap(-hw, -hd, hw, z1, 0.5);
}
// the Coast Patrol station: a jetty platform, the station house on it with the name to the quay, a lookout and a mast
function coastpatrol(lw, ld, S) {
  jetty(lw, ld, S);
  const hw = lw / 2, hd = ld / 2;
  const x0 = -hw + 1.5, x1 = -hw + 12, z0 = -1.5, z1 = hd - 1.5;
  blk("trim", x0, 0, z0, x1, 3.8, z1, 0xeef0f2, { topCol: 0x9aa0a6 });
  box("trim", x0 - 0.02, 2.6, z0 - 0.02, x1 + 0.02, 3.0, z1 + 0.02, 0xe8641c, { top: false });   // the service's orange band
  box("glass", x0 + 0.6, 1.1, z0 - 0.03, x1 - 0.6, 2.3, z0 - 0.01, 0x2a4a6a, { top: false });     // windows to the water
  box("glass", x0 + 0.6, 1.1, z1 + 0.01, x1 - 4, 2.3, z1 + 0.03, 0x2a4a6a, { top: false });
  box("trim", x1 - 3.2, 0, z1 + 0.01, x1 - 1.4, 2.3, z1 + 0.05, 0x2a2d33, { top: false });         // door
  signBoard("COAST PATROL", (x0 + x1) / 2, 4.0, z1 + 0.02, 7, 1, 1);
  onMap(x0, z0, x1, z1, 3.8);
  // a lookout tower on the roof's water side, and a mast with a flag
  blk("trim", x0 + 1, 3.8, z0 + 0.5, x0 + 4, 6.2, z0 + 3.5, 0xeef0f2);
  box("glass", x0 + 0.98, 5.0, z0 + 0.48, x0 + 4.02, 5.9, z0 + 3.52, 0x2a4a6a, { top: false });
  box("trim", x0 + 0.8, 6.2, z0 + 0.3, x0 + 4.2, 6.4, z0 + 3.7, 0xe8641c, { bottom: true });
  cyl("dmetal", x1 + 2.5, 0, z1 - 1.5, 0.08, 9, 0xdedad2, 6); col(x1 + 2.38, z1 - 1.62, x1 + 2.62, z1 - 1.38, 0, 9);
  box("dtrim", x1 + 2.55, 7.6, z1 - 1.52, x1 + 4.2, 8.6, z1 - 1.48, 0xe8641c);
  for (const x of [x1 + 5, x1 + 9]) cblk("trim", x, 0, -hd + 2.2, 1.1, 0.9, 1.1, 0x5a6a7a);   // equipment lockers by the boats
  bench(x1 + 7, z1 - 2, true);
}
const DOCK_BUILD = { lakemarina: jetty, westdock: jetty, coastpatrol, islandlanding: jetty };
export function buildDocks(docks) {
  for (const S of docks) {
    const fn = DOCK_BUILD[S.id];
    if (!fn) continue;
    setChunkAt(S.x, S.z);
    frame(S.x, S.z, FACE_R[S.face || "s"]);
    Y = 0; kitLift(0);
    R = seeded(keySeed(S.id)); POSTS = new Set();
    fn(S.w, S.d, S);
  }
  noFrame();
}

const PLACES = { stadium, amphi, hotel2, pier, beachcourts, beachlot1: beachlot, beachlot2: beachlot, marina, lighthouse, skatepark, observatory, warehouse, containers, tanks, terminal, dirtbike, ramp, diner, lookout2, farm };
// sites built here (world-build.js leaves them out of the plain pads)
// helicopters parked on roofs (04-vehicles.js adds them to HELIPADS): world x, z, roof height, heading
export const ROOF_HELIS = [];
export const BUILT_PLACES = new Set(Object.keys(PLACES));

export function buildPlaces(sites) {
  ROOF_HELIS.length = 0;
  clearBoatSpots();
  for (const S of sites) {
    const fn = PLACES[S.id];
    if (!fn) continue;
    const r = FACE_R[S.face || "s"], odd = r % 2 === 1, lw = odd ? S.d : S.w, ld = odd ? S.w : S.d;
    setChunkAt(S.x, S.z);
    frame(S.x, S.z, r);
    Y = S.y || 0;
    kitLift(Y);
    R = seeded(keySeed(S.id)); POSTS = new Set();
    D.designCtx(seeded(keySeed(S.id + ":d")), "new", buildings);
    fn(lw, ld, S);
    kitLift(0);
  }
  noFrame();
}
