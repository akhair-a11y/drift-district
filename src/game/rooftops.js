// Accessible rooftops (stage 19.2): the pieces a roof you can walk on needs, drawn in the current lot frame
// (city-kit frame(): local +z is the lot's front). A roof gets a floor (a roof deck, decks.js), a rail round its
// edge that stops you walking off (but you can still hop over it to jump or parachute), a lift booth tied to a
// call point at street level (lifts.js), and details: a helipad, rooftop units, masts, dishes, benches, planters,
// tables and string lights. Everything solid gets a collider that only spans its own height (y0), so it never
// gets in the way in the street below. Nothing here draws random numbers: the rest of the city comes out the same.
import { box, cbox, cyl, disc, flat, toWorld, worldRect } from "./city-kit.js";
import { addCollider, lastCollider } from "./01-city-layout.js";
import { addDeck } from "./decks.js";
import { LEDGES, PADS, addLift } from "./lifts.js";

const METAL = 0x8a9098, STEEL = 0xb8bcc2, DARK = 0x2e3238, LIFT_GLOW = 0x9fe8ff;

// collider from y0 to y1 over a local rectangle
export function roofCol(x0, z0, x1, z1, y0, y1) {
  const [X0, Z0, X1, Z1] = worldRect(x0, z0, x1, z1);
  addCollider(X0, X1, Z0, Z1, y1, Math.max(0.001, y0));
  lastCollider.city = true;
}
// the walkable floor of a roof at y; under = how deep the solid under it goes (catches fast falls)
export function roofFloor(x0, z0, x1, z1, y, under = 3) {
  const [X0, Z0, X1, Z1] = worldRect(x0, z0, x1, z1);
  addDeck(X0, Z0, X1, Z1, y, y, false, undefined, under);
}
// world point and heading for a local point and local heading (fwd = sin h, cos h)
export function worldPoint(x, z, y, h) {
  const [ax, az] = toWorld(x, z), [bx, bz] = toWorld(x + Math.sin(h), z + Math.cos(h));
  return { x: ax, z: az, y, h: Math.atan2(bx - ax, bz - az) };
}

// a rail round the rectangle at y: posts, top and middle rails (or glass panels), colliders just inside the line.
// gap { side: "n" | "s" | "e" | "w", c, w }: an opening in that edge (centre c along it, width w) for a jump ledge
export function roofRail(x0, z0, x1, z1, y, glass = false, gap = null) {
  const H = 1.1, t = 0.03, W = 0.25;
  const spans = (a, b, side) => (gap && gap.side === side ? [[a, gap.c - gap.w / 2], [gap.c + gap.w / 2, b]] : [[a, b]]);
  const posts = (a, b) => { const n = Math.max(1, Math.ceil((b - a) / 2.2)); return Array.from({ length: n + 1 }, (_, k) => a + ((b - a) * k) / n); };
  for (const [side, z] of [["s", z0], ["n", z1]]) for (const [a, b] of spans(x0, x1, side)) {   // along x (full length, corners)
    const A = a === x0 ? a - t : a, B = b === x1 ? b + t : b;
    box("dmetal", A, y + H - 0.06, z - t, B, y + H, z + t, METAL);
    if (glass) box("glass", a + 0.05, y + 0.08, z - 0.01, b - 0.05, y + 1.0, z + 0.01, 0x9ec4d8, { top: false });
    else box("dmetal", A, y + 0.5, z - t, B, y + 0.55, z + t, METAL, { top: false });
    for (const x of posts(a, b)) cbox("dmetal", x, y, z, 0.07, H - 0.07, 0.07, METAL, { top: false });
    roofCol(a, side === "s" ? z0 : z1 - W, b, side === "s" ? z0 + W : z1, y, y + H);
  }
  for (const [side, x] of [["w", x0], ["e", x1]]) for (const [a, b] of spans(z0, z1, side)) {   // along z (between the corners)
    const A = a === z0 ? a + t : a, B = b === z1 ? b - t : b;
    box("dmetal", x - t, y + H - 0.06, A, x + t, y + H, B, METAL);
    if (glass) box("glass", x - 0.01, y + 0.08, a + 0.05, x + 0.01, y + 1.0, b - 0.05, 0x9ec4d8, { top: false });
    else box("dmetal", x - t, y + 0.5, A, x + t, y + 0.55, B, METAL, { top: false });
    const ps = posts(a, b);
    for (const z of ps.slice(a === z0 ? 1 : 0, b === z1 ? -1 : undefined)) cbox("dmetal", x, y, z, 0.07, H - 0.07, 0.07, METAL, { top: false });
    roofCol(side === "w" ? x0 : x1 - W, a === z0 ? z0 + W : a, side === "w" ? x0 + W : x1, b === z1 ? z1 - W : b, y, y + H);
  }
}
// a jump ledge through a gap in the rail: a short platform past the roof's edge on that side, hazard stripes on
// top, a lit end. Walk off its end to fall (and open your parachute). side as in roofRail; edge = the roof edge.
export function jumpLedge(side, c, edge, y, len = 1.5, w = 1.6) {
  const along = side === "n" || side === "s", out = side === "n" || side === "e" ? 1 : -1;
  const e0 = out > 0 ? edge : edge - len, e1 = out > 0 ? edge + len : edge;
  const [x0, z0, x1, z1] = along ? [c - w / 2, e0, c + w / 2, e1] : [e0, c - w / 2, e1, c + w / 2];
  const back = { n: "s", s: "n", e: "w", w: "e" }[side];
  box("trim", x0, y - 0.25, z0, x1, y, z1, 0x50545c, { faces: "nsew".replace(back, ""), bottom: true });
  const n = 6;
  for (let k = 0; k < n; k++) {   // stripes across the ledge
    const p0 = e0 + ((e1 - e0) * k) / n, p1 = e0 + ((e1 - e0) * (k + 1)) / n, col = k % 2 ? 0x1e1e22 : 0xf2c12e;
    if (along) flat("dtrim", x0, p0, x1, p1, y + 0.03, col); else flat("dtrim", p0, z0, p1, z1, y + 0.03, col);
  }
  const tip = out > 0 ? e1 : e0;
  if (along) box("glow", x0, y - 0.2, tip - (out > 0 ? 0 : 0.03), x1, y - 0.12, tip + (out > 0 ? 0.03 : 0), 0xffb020, { top: false });
  else box("glow", tip - (out > 0 ? 0 : 0.03), y - 0.2, z0, tip + (out > 0 ? 0.03 : 0), y - 0.12, z1, 0xffb020, { top: false });
  roofFloor(x0, z0, x1, z1, y, 0.3);
  const [X0, Z0, X1, Z1] = worldRect(x0, z0, x1, z1), [ax, az] = toWorld(0, 0), [bx, bz] = toWorld(along ? 0 : out, along ? out : 0);
  LEDGES.push({ x0: X0, z0: Z0, x1: X1, z1: Z1, y, ox: bx - ax, oz: bz - az });
}

// a lift booth on a roof: door on side ("n" +z, "s" -z, "e" +x, "w" -x); returns the local point outside the door
export function liftBooth(x0, z0, x1, z1, y, door) {
  const H = 2.8;
  box("trim", x0, y, z0, x1, y + H, z1, STEEL, { top: false });
  box("trim", x0 - 0.12, y + H, z0 - 0.12, x1 + 0.12, y + H + 0.22, z1 + 0.12, DARK, { bottom: true });   // cap
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const n = { n: [0, 1], s: [0, -1], e: [1, 0], w: [-1, 0] }[door];
  const fx = n[0] ? (n[0] > 0 ? x1 : x0) : cx, fz = n[1] ? (n[1] > 0 ? z1 : z0) : cz;
  liftDoor(fx, fz, y, n);
  roofCol(x0, z0, x1, z1, y, y + H + 0.22);
  return { x: fx + n[0] * 0.95, z: fz + n[1] * 0.95, h: Math.atan2(n[0], n[1]) };
}
// lift doors on a wall face at (fx, fz) facing n: two steel leaves, a dark frame, a lit call panel beside them
export function liftDoor(fx, fz, y, n, w = 1.3) {
  const along = n[0] ? [0, 1] : [1, 0], o = 0.03;
  const r = (a0, a1, b0, b1, y0, y1, layer, col) => {   // a: along the wall, b: out from it
    const X0 = fx + along[0] * a0 + n[0] * b0, X1 = fx + along[0] * a1 + n[0] * b1;
    const Z0 = fz + along[1] * a0 + n[1] * b0, Z1 = fz + along[1] * a1 + n[1] * b1;
    box(layer, Math.min(X0, X1), y + y0, Math.min(Z0, Z1), Math.max(X0, X1), y + y1, Math.max(Z0, Z1), col, { top: false });
  };
  const s = n[0] + n[1];   // which way "out" goes along its axis
  const b0 = s > 0 ? o : -o - 0.04, b1 = s > 0 ? o + 0.04 : -o;
  r(-w / 2 - 0.12, w / 2 + 0.12, b0, b1, 0, 2.35, "dtrim", DARK);                                  // frame
  const c0 = s > 0 ? b1 + 0.02 : b0 - 0.05, c1 = s > 0 ? b1 + 0.05 : b0 - 0.02;
  r(-w / 2, -0.015, c0, c1, 0, 2.2, "dmetal", 0xc8ccd2);                                          // left leaf
  r(0.015, w / 2, c0, c1, 0, 2.2, "dmetal", 0xc8ccd2);                                            // right leaf
  r(w / 2 + 0.25, w / 2 + 0.45, c0, c1, 1.05, 1.4, "glow", LIFT_GLOW);                            // call panel
  r(-0.3, 0.3, c0, c1, 2.24, 2.32, "glow", LIFT_GLOW);                                            // lit strip over the doors
}
// a call point at street level: a slim steel post with a lit panel on its front (+z or the face given)
export function liftPost(x, z, n = [0, 1]) {
  cbox("dtrim", x, 0, z, 0.32, 1.5, 0.32, STEEL, { top: true });
  const fx = x + n[0] * 0.16, fz = z + n[1] * 0.16;
  const X0 = n[0] ? fx + (n[0] > 0 ? 0.02 : -0.04) : x - 0.1, X1 = n[0] ? fx + (n[0] > 0 ? 0.04 : -0.02) : x + 0.1;
  const Z0 = n[1] ? fz + (n[1] > 0 ? 0.02 : -0.04) : z - 0.1, Z1 = n[1] ? fz + (n[1] > 0 ? 0.04 : -0.02) : z + 0.1;
  box("glow", X0, 1.0, Z0, X1, 1.35, Z1, LIFT_GLOW, { top: false });
}
// tie a street point to a roof point (both local, with local headings)
export function linkLift(street, roof, y, name) {
  addLift(worldPoint(street.x, street.z, 0, street.h), worldPoint(roof.x, roof.z, y, roof.h), name);
}

// a helipad: dark pad, yellow ring, white H, green edge lights
export function helipad(x, z, y, r) {
  { const [X, Z] = toWorld(x, z); PADS.push({ x: X, z: Z, y, r }); }
  disc("trim", x, y + 0.03, z, r, 0x3b3f46, 28);
  disc("dtrim", x, y + 0.06, z, r * 0.9, 0xf2c12e, 28);
  disc("dtrim", x, y + 0.09, z, r * 0.82, 0x3b3f46, 28);
  const a = r * 0.3, b = r * 0.42, t = r * 0.09;
  flat("dtrim", x - a - t, z - b, x - a + t, z + b, y + 0.12, 0xf2f2ee);
  flat("dtrim", x + a - t, z - b, x + a + t, z + b, y + 0.12, 0xf2f2ee);
  flat("dtrim", x - a + t, z - t, x + a - t, z + t, y + 0.12, 0xf2f2ee);
  for (let k = 0; k < 8; k++) { const q = (k / 8) * Math.PI * 2; cbox("glow", x + Math.cos(q) * (r + 0.3), y, z + Math.sin(q) * (r + 0.3), 0.2, 0.12, 0.2, 0x7cff9a); }
}
// a rooftop unit: casing, fan on top, collider
export function roofUnit(x, z, y, w, d, h, col = 0xa8adb4) {
  cbox("trim", x, y, z, w, h, d, col);
  disc("dmetal", x, y + h + 0.03, z, Math.min(w, d) * 0.32, DARK, 12);
  box("dmetal", x - w / 2 - 0.04, y + 0.15, z - d / 2 + 0.15, x - w / 2 - 0.01, y + h - 0.15, z + d / 2 - 0.15, 0x6a7078, { top: false });   // side grille
  roofCol(x - w / 2, z - d / 2, x + w / 2, z + d / 2, y, y + h);
}
// a radio mast with cross arms and a red beacon on top
export function mast(x, z, y, h) {
  cyl("metal", x, y, z, 0.14, h, 0xc0c6cc, 6, true, 0.07);
  for (const f of [0.45, 0.7]) box("dmetal", x - 0.6, y + h * f, z - 0.03, x + 0.6, y + h * f + 0.06, z + 0.03, 0xc0c6cc);
  cbox("glow", x, y + h, z, 0.24, 0.24, 0.24, 0xff3a2a);
  roofCol(x - 0.25, z - 0.25, x + 0.25, z + 0.25, y, y + h);
}
// a satellite dish on a short stand, looking up
export function dish(x, z, y) {
  cyl("dmetal", x, y, z, 0.08, 0.8, 0x8a8f96, 5, false);
  cyl("dtrim", x, y + 0.8, z, 0.08, 0.45, 0xe8e8e4, 10, false, 0.75);
  roofCol(x - 0.3, z - 0.3, x + 0.3, z + 0.3, y, y + 1.2);
}
// a bench (alongX: the seat runs along x), facing +z or -z (back on the other side)
export function roofBench(x, z, y, face = 1) {
  const W = 0.9, wood = 0x9a6a42;
  box("dtrim", x - W, y + 0.42, z - 0.22, x + W, y + 0.48, z + 0.22, wood);
  const bz = z - face * 0.24;
  box("dtrim", x - W, y + 0.5, Math.min(bz, bz - face * 0.05), x + W, y + 0.9, Math.max(bz, bz - face * 0.05), wood);
  for (const sx of [-W + 0.1, W - 0.1]) box("dmetal", x + sx - 0.04, y, z - 0.2, x + sx + 0.04, y + 0.42, z + 0.2, DARK, { top: false });
  roofCol(x - W, z - 0.3, x + W, z + 0.3, y, y + 0.48);
}
// a planter box with a shrub
export function roofPlanter(x, z, y, w, d) {
  cbox("trim", x, y, z, w, 0.6, d, 0x6a6058);
  flat("dtrim", x - w / 2 + 0.08, z - d / 2 + 0.08, x + w / 2 - 0.08, z + d / 2 - 0.08, y + 0.63, 0x4a3a2a);
  cbox("dtrim", x, y + 0.63, z, w * 0.7, 0.7, d * 0.7, 0x46783a);
  roofCol(x - w / 2, z - d / 2, x + w / 2, z + d / 2, y, y + 0.6);
}
// a round table with an umbrella and two stools
export function umbrellaTable(x, z, y, col) {
  cyl("dtrim", x, y, z, 0.06, 0.72, DARK, 5, false);
  cyl("dtrim", x, y + 0.72, z, 0.5, 0.04, 0xf2efe6, 10);
  cyl("dmetal", x, y + 0.76, z, 0.03, 1.6, 0xd8d8d0, 4, false);
  cyl("dtrim", x, y + 2.0, z, 1.35, 0.4, col, 8, false, 0.06);
  for (const s of [-1, 1]) cyl("dtrim", x + s * 0.8, y, z, 0.2, 0.45, 0x9a6a42, 6);
  roofCol(x - 0.5, z - 0.5, x + 0.5, z + 0.5, y, y + 0.76);
}
// string lights between two poles (along x at z), lit at night
export function stringLights(x0, x1, z, y) {
  for (const x of [x0, x1]) { cyl("dmetal", x, y, z, 0.05, 2.7, DARK, 5); roofCol(x - 0.1, z - 0.1, x + 0.1, z + 0.1, y, y + 2.7); }
  box("dmetal", x0, y + 2.6, z - 0.01, x1, y + 2.62, z + 0.01, DARK, { top: false });
  const n = Math.max(2, Math.round((x1 - x0) / 0.8));
  for (let k = 1; k < n; k++) cbox("glow", x0 + ((x1 - x0) * k) / n, y + 2.48, z, 0.1, 0.1, 0.1, 0xffd89a);
}
// wooden decking (alternating planks along x) over a rectangle, just above the roof
export function decking(x0, z0, x1, z1, y) {
  const n = Math.max(1, Math.round((z1 - z0) / 0.45));
  for (let k = 0; k < n; k++) flat("dtrim", x0, z0 + ((z1 - z0) * k) / n, x1, z0 + ((z1 - z0) * (k + 1)) / n, y + 0.04, k % 2 ? 0x8a6040 : 0x94683f);
}
