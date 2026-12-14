// Stage 27 redevelopment (R1): one list of where the game's places stand. Every file that builds or points to a
// place (police stations, respray, shops, arena, minigame spots, map labels, GPS) asks here instead of working it out
// from the old 14 x 14 grid, so moving a place means changing one line (the new map fills this from world-plan.js).
// Today every entry is still its old block centre, read when asked (the grid is set up at load), so nothing moves.
import { bcen } from "./01-city-layout.js";

const BLOCK_OF = {
  respray: [9, 7], pd: [8, 8], precinct: [2, 4], style: [6, 3], garage: [6, 4], racehq: [7, 4],
  arena: [4, 6], gunshop: [8, 5], plaza: [7, 6], stunt: [3, 3], donut: [4, 9], slalom: [9, 4], spire: [6, 6],
  bank: [5, 7],   // MERIDIAN TRUST (stage 24): on the new map its own Downtown lot, (63, -101), front to the south
  tankyard: [11, 1],   // TANK YARD (stage 25.2): on the new map its own ground at the docks
};
const placed = new Map();   // id -> { x, z, rot } set by the new map; empty means the old block centres

// where a place stands: { x, z, rot } (rot: quarter turns, 0 = as built on the old map)
export function site(id) {
  const p = placed.get(id);
  if (p) return p;
  const b = BLOCK_OF[id];
  if (!b) throw new Error("world-sites: no place called " + id);
  return { x: bcen(b[0]), z: bcen(b[1]), rot: 0 };
}
export const siteXZ = (id) => { const s = site(id); return [s.x, s.z]; };
// a landmark block of city-districts.js ("i,j" key) as a place
export function landmarkAt(key) {
  const p = placed.get("lm:" + key);
  if (p) return p;
  const [i, j] = key.split(",").map(Number);
  return { x: bcen(i), z: bcen(j), rot: 0 };
}
// a point measured from a landmark block's centre on the old map ([lx, lz]), where it is now (turned with the block),
// and the heading to give a place anchored there (activity-places.js toWorld turns the same way)
export function landmarkPoint(key, lx, lz) {
  const p = landmarkAt(key), r = p.rot || 0;
  const [x, z] = [[lx, lz], [lz, -lx], [-lx, -lz], [-lz, lx]][r];
  return [p.x + x, p.z + z, (r * Math.PI) / 2];
}
// the new map moves places here (before the world is built)
export function placeSite(id, x, z, rot = 0) { placed.set(id, { x, z, rot }); }
export function siteIds() { return Object.keys(BLOCK_OF); }
