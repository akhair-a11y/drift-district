// Stage 27 (new map): the new city's named places for the GPS and the full map: every site with a name that the
// GPS doesn't list already (the pier, the stadium, the lookouts ...) and a spot on each lake's shore.
import { NEWMAP } from "./map-mode.js";
import { LAKES } from "./world-plan.js";
import { inPoly, polyEdgeDist } from "./world-layout.js";
import { WORLD } from "./world-net.js";

// a lake's shore spot: from the middle of the lake toward the walk on its north side, 5 m past the water's edge
export function lakeShore(L) {
  const P = L.poly, cx = P.reduce((a, p) => a + p[0], 0) / P.length, cz = P.reduce((a, p) => a + p[1], 0) / P.length;
  let z = cz;
  while (inPoly(cx, z, P) && z < cz + 400) z += 1;
  while (polyEdgeDist(cx, z, P) < 5 && z < cz + 400) z += 0.5;
  return [cx, z];
}

// have: the names already in the list (upper case)
export function worldGpsPlaces(have) {
  if (!NEWMAP || !WORLD) return [];
  const out = [], seen = new Set(have);
  for (const S of WORLD.sites) {
    if (!S.name || seen.has(S.name.toUpperCase())) continue;
    seen.add(S.name.toUpperCase());
    out.push({ id: "site:" + S.id, name: S.name.toUpperCase(), group: "City", at: () => [S.x, S.z] });
  }
  for (const L of LAKES) {
    const s = lakeShore(L);
    out.push({ id: "lake:" + L.id, name: (L.name || "LAKE").toUpperCase() + " SHORE", group: "City", at: () => s });
  }
  return out;
}
