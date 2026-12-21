// The new map's edge (stage 27, stage 28). Stage 27 stopped cars, bikes and people at the coast (the LAND outline of
// world-plan.js). Stage 28 opened the water: you can wade, swim and drive (or sink) into the sea, the lake and the
// channel, so the coast no longer stops anything. What's left is the outer ocean boundary: the PLAY box
// (01-city-layout.js: the city's BOUNDS plus SEA_MARGIN of open sea on the west and north, and since online plan 41.1
// SEA_FAR, about 700 m, on the south and east where the sea is: sea-far.js).
// coastPush(x, z, r) says how to move a body of radius r at (x, z) back so it stays r inside that boundary, or null.
// (People are also clamped to PLAY directly; cars and bikes use this for a soft barrier, 34-vehicle-physics.js.)
import { PLAY } from "./01-city-layout.js";

const OUT = { nx: 0, nz: 0, pen: 0 };
export function coastPush(x, z, r) {
  const dx0 = x - (PLAY.x0 + r), dx1 = PLAY.x1 - r - x, dz0 = z - (PLAY.z0 + r), dz1 = PLAY.z1 - r - z;
  const m = Math.min(dx0, dx1, dz0, dz1);
  if (m >= 0) return null;
  OUT.nx = 0; OUT.nz = 0;
  if (m === dx0) OUT.nx = 1; else if (m === dx1) OUT.nx = -1; else if (m === dz0) OUT.nz = 1; else OUT.nz = -1;
  OUT.pen = -m;
  return OUT;
}
