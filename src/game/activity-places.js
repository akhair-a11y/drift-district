// Stage 22: every minigame location in one list (start zones, markers, routes, rings, course pieces).
// Each place has a stable id. The map makeover (stage 27) relocates an activity by changing its anchor here
// (or calling movePlace at runtime): pieces are stored relative to the anchor and its heading, so the start
// zone, the map marker, the route and the course all follow. Nothing else in the game hardcodes these spots.
//
// A place:
//   id       stable id (also used by GPS: "act:<id>")
//   name     shown on the map, the GPS list and the start prompt
//   at()     the anchor [x, z] in world metres, read lazily (the city layout is ready by then)
//   h        heading of the anchor in radians (local +z points along it); h and y can be functions, read lazily like at()
//   r        radius of the start zone in metres (walk or drive in to start or join)
//   col      marker colour
//   exit     [lx, lz] local spot where you're put back after an activity that moves you (default: the anchor)
//   pieces   named lists of local points [lx, lz, y?, ...extra] (routes, rings, platforms): see piece(); or a
//            function (anchor) -> those lists, worked out when the place is first used
import { bcen } from "./01-city-layout.js";

const DEFS = [];      // as written (lazy anchors)
const CACHE = new Map();   // id -> resolved place { id, name, x, z, h, r, col, exit, pieces }

export function definePlace(def) {
  const k = DEFS.findIndex((d) => d.id === def.id);
  if (k >= 0) DEFS[k] = def; else DEFS.push(def);
  CACHE.delete(def.id);
  return def;
}

// the resolved place (null if unknown)
export function place(id) {
  if (CACHE.has(id)) return CACHE.get(id);
  const d = DEFS.find((q) => q.id === id);
  if (!d) return null;
  const [x, z] = d.at();
  // pieces can be a function of the resolved anchor (read lazily, like at()): routes built from the street grid
  const p = { id: d.id, name: d.name, x, z, h: (typeof d.h === "function" ? d.h() : d.h) || 0, r: d.r || 6, col: d.col || "#ffd34d", exit: d.exit || [0, 0], pieces: {}, y: (typeof d.y === "function" ? d.y() : d.y) || 0 };
  p.pieces = (typeof d.pieces === "function" ? d.pieces(p) : d.pieces) || {};
  CACHE.set(id, p);
  return p;
}
export const hasPlace = (id) => DEFS.some((d) => d.id === id);   // without resolving it (safe before the city is laid out)
export function allPlaces() { return DEFS.map((d) => place(d.id)); }

// move an activity (anchor and heading); everything built from local pieces follows
export function movePlace(id, x, z, h) {
  const p = place(id);
  if (!p) return false;
  p.x = x; p.z = z;
  if (h != null) p.h = h;
  return true;
}

// local [lx, lz] around a place -> world [x, z]
export function toWorld(p, lx, lz) {
  const c = Math.cos(p.h), s = Math.sin(p.h);
  return [p.x + lx * c + lz * s, p.z - lx * s + lz * c];
}
// a named list of pieces in world space: each entry { x, z, y, k, a } (k = index, a = the raw local entry)
export function piece(id, name) {
  const p = place(id);
  if (!p || !p.pieces[name]) return [];
  return p.pieces[name].map((a, k) => { const [x, z] = toWorld(p, a[0], a[1]); return { x, z, y: a[2] || 0, k, a }; });
}
export function inZone(p, x, z, pad = 0) { return Math.hypot(x - p.x, z - p.z) < p.r + pad; }
export function exitSpot(p) { return toWorld(p, p.exit[0], p.exit[1]); }

// --- the activities' places (stage 22 parts add theirs here) ---
// eslint-disable-next-line no-unused-vars
const B = (i, j) => () => [bcen(i), bcen(j)];
