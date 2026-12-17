// Street users follow bridge decks even over deep water. Garage floors, roofs
// and tunnel covers must never pull traffic off the road below.
import { terrainAt } from "./terrain.js";
import { bridgeAt } from "./decks.js";
import { waterAt } from "./water.js";

export function roadY(x, z) {
  return Math.max(terrainAt(x, z), bridgeAt(x, z));
}
export function wetStep(x, z) {
  const w = waterAt(x, z);
  return !!w && bridgeAt(x, z) <= w.y;
}
