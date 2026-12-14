// Stage 27 (new map): places the checks can use, found on the road network instead of the old 14 x 14 grid.
// straightLane(len): a lane with len metres of straight, level, clear road ahead -> { x, y, z, h } (h: heading),
// or null. Call after bootGame().
import { NET, lanePoint, nearestRoad } from "../src/game/road-net.js";
import { landHeightAt } from "../src/game/02-city-build.js";
import { nearColliders } from "../src/game/01-city-layout.js";

const blocked = (x, z, y) => nearColliders(x, z, 3).some((c) => (c.y0 || 0) < y + 2 && (c.h ?? 60) > y + 0.3 &&
  Math.hypot(Math.max(c.x0 - x, 0, x - c.x1), Math.max(c.z0 - z, 0, z - c.z1)) < 1.1);

export function straightLane(len = 250, classes = ["av", "hw", "st"]) {
  const o = { x: 0, z: 0, h: 0 };
  for (const cls of classes) for (const e of NET.edges) {
    if (e.cls !== cls || e.tunnel || e.len < 30) continue;
    for (const dir of [1, -1]) {
      lanePoint(e, dir, 8, 2.6, o);
      const sx = Math.sin(o.h), sz = Math.cos(o.h), y0 = landHeightAt(o.x, o.z, 50);
      let ok = true;
      for (let d = 0; d <= len && ok; d += 5) {   // straight on through the crossings: still on road, level, clear
        const x = o.x + sx * d, z = o.z + sz * d, r = nearestRoad(x, z), E = r && NET.edges[r.e], y = landHeightAt(x, z, 50);
        ok = !!E && !E.tunnel && r.d < E.w / 2 - 1 && Math.abs(y - y0) < 0.6 && !blocked(x, z, y);
      }
      if (ok) return { x: o.x, y: y0, z: o.z, h: o.h };
    }
  }
  return null;
}
