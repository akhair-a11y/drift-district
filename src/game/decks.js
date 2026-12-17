// Decks: drivable and walkable floors above the ground, such as the parking garage's levels and ramps.
// A deck is an axis-aligned world rectangle whose surface is flat (ya === yb) or a ramp that climbs from ya at
// one end to yb at the other along x or z. Ramps ease in and out (smoothstep), so a car rolls on and off them
// without being thrown into the air at the top.
// deckAt(x, z, y) is the highest surface you can stand on from height y (at most STEP above you): it feeds
// groundHeightAt / landHeightAt in 02-city-build.js, so cars, people and helicopters all use it.
// ceilingAt(x, z, y) is the underside of the lowest deck above you (the camera stays under it).
// under: how deep the solid under a deck goes (a garage slab is SLAB thick; a roof deck sits on a whole building).
// Anything inside that solid is put back on the surface, so a fast fall onto a roof can't pass through it.
export const DECKS = [];
const GRID = 12, grid = new Map(), key = (gx, gz) => gx * 10007 + gz;
export const STEP = 0.6;     // you step up at most this much onto a deck (ramps rise less than that per frame)
export const SLAB = 0.3;     // deck thickness: the ceiling is this far under the surface of the deck above

export function clearDecks() { DECKS.length = 0; grid.clear(); }

// x0 < x1, z0 < z1 (world). Ramp: alongX says which axis it climbs along; from = the coordinate where the
// surface is ya (it reaches yb at the other end).
export function addDeck(x0, z0, x1, z1, ya, yb = ya, alongX = false, from = alongX ? x0 : z0, under = SLAB) {
  const to = alongX ? (from === x0 ? x1 : x0) : (from === z0 ? z1 : z0);
  const d = { x0, z0, x1, z1, ya, yb, alongX, from, to, top: Math.max(ya, yb), low: Math.min(ya, yb), reach: Math.max(STEP, under), under };
  DECKS.push(d);
  for (let gx = Math.floor(x0 / GRID); gx <= Math.floor(x1 / GRID); gx++)
    for (let gz = Math.floor(z0 / GRID); gz <= Math.floor(z1 / GRID); gz++) {
      const k = key(gx, gz);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(d);
    }
  return d;
}
export function surfaceY(d, x, z) {
  if (d.fn) return d.fn(x, z);   // a shaped deck (addShapedDeck): -Infinity where it isn't
  if (d.ya === d.yb) return d.ya;
  let t = ((d.alongX ? x : z) - d.from) / (d.to - d.from);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  if (d.bridge) return d.ya + (d.yb - d.ya) * t;   // continuous grade across the short sections
  return d.ya + (d.yb - d.ya) * t * t * (3 - 2 * t);
}
const near = (x, z) => grid.get(key(Math.floor(x / GRID), Math.floor(z / GRID)));
const inside = (d, x, z) => x >= d.x0 && x <= d.x1 && z >= d.z0 && z <= d.z1;

// A shaped deck: a surface that isn't flat or a straight ramp, such as the hill over a tunnel. fn(x, z) is its height
// (-Infinity where it isn't there) and base(x, z) the bottom of the solid under it there; box is its bounding
// rectangle [x0, z0, x1, z1] and top/low the highest and lowest the surface gets.
export function addShapedDeck(box, low, top, fn, base) {
  const d = addDeck(box[0], box[1], box[2], box[3], top, top, false, undefined, Math.max(STEP, top - low));
  d.low = low; d.fn = fn; d.base = base;
  return d;
}
// highest deck surface at (x, z) that is no more than STEP above y (or y is inside the solid under it); -Infinity if none
export function deckAt(x, z, y) {
  const list = near(x, z);
  if (!list) return -Infinity;
  let g = -Infinity;
  for (const d of list) {
    if (d.low > y + d.reach || !inside(d, x, z)) continue;
    const s = surfaceY(d, x, z);
    if (s <= y + (d.base ? Math.max(STEP, s - d.base(x, z)) : d.reach) && s > g) g = s;
  }
  return g;
}
// underside of the lowest deck that is above y + STEP at (x, z); Infinity if open sky
export function ceilingAt(x, z, y) {
  const list = near(x, z);
  if (!list) return Infinity;
  let c = Infinity;
  for (const d of list) {
    if (d.top < y + d.reach || !inside(d, x, z)) continue;
    const s = surfaceY(d, x, z);
    if (s === -Infinity) continue;
    const r = d.base ? Math.max(STEP, s - d.base(x, z)) : d.reach, u = d.base ? s - d.base(x, z) : d.under;
    if (s > y + r && s - u < c) c = s - u;
  }
  return c;
}

export function bridgeAt(x, z) {
  const list = near(x, z);
  let y = -Infinity;
  if (list) for (const d of list) if (d.bridge && inside(d, x, z)) y = Math.max(y, surfaceY(d, x, z));
  return y;
}
