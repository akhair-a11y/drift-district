// Stage 28: one shared water system. Every water body is a surface height and a bed under it:
//  - the sea round the city, Mirror Lake and the Westwater Cut channel all share the sea's level (world-plan.js SEA_Y),
//    with the bed taken from the ground grid (world-layout.js makeGround deepens the lake, the channel and the sea);
//  - pools (and any later pond or river at another level) are boxes added with addPool().
// Swimming (swim.js), cars that drive in (vehicleWater below) and the water's look (water-look.js) all ask waterAt().
// Old map (?map=old): no water anywhere, as before.
import { NEWMAP } from "./map-mode.js";
import { SEA_Y } from "./world-plan.js";
import { terrainAt } from "./terrain.js";
import { impactFoam } from "./water-fx.js";
import { spawnP } from "./05-player.js";

export const WATER_Y = SEA_Y;
export const WATER_HIT = { water: true };   // the hit object of a shot that stops at the water's surface (18-combat-core)
export const SWIM_DEPTH = 1.35;   // deeper than this (feet to surface) you swim; shallower you wade
const POOLS = [];                 // { x0, z0, x1, z1, y (surface), floor }
export function addPool(p) { POOLS.push(p); return p; }
export function pools() { return POOLS; }

const W = { y: 0, bed: 0, depth: 0, kind: "" };
// the water at x, z: { y: surface, bed, depth, kind: "sea" | "pool" } or null where it's dry land.
// The object is reused: copy what you need before the next call.
export function waterAt(x, z) {
  if (!NEWMAP) return null;
  for (const p of POOLS) if (x > p.x0 && x < p.x1 && z > p.z0 && z < p.z1) { W.y = p.y; W.bed = p.floor; W.depth = p.y - p.floor; W.kind = "pool"; return W; }
  const bed = terrainAt(x, z);
  if (bed >= SEA_Y - 0.02) return null;
  W.y = SEA_Y; W.bed = bed; W.depth = SEA_Y - bed; W.kind = "sea";
  return W;
}
// the surface over x, z (the sea's level where there's no water: handy for the camera and effects)
export function surfaceAt(x, z) { const w = waterAt(x, z); return w ? w.y : SEA_Y; }
// is the point x, y, z under water?
export function underwater(x, y, z) { const w = waterAt(x, z); return !!w && y < w.y && y > w.bed - 0.5; }

// a ring of white water and spray where something meets the surface (n drops, speed s)
export function splash(x, y, z, n = 14, s = 1, vx = 0, vz = 0) {
  if (n >= 4) impactFoam(x, y, z, s, vx, vz);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, r = 0.3 + Math.random() * 0.8, up = (2 + Math.random() * 4) * s;
    spawnP(x + Math.cos(a) * r, y + 0.05, z + Math.sin(a) * r, Math.cos(a) * 1.6 * s, up, Math.sin(a) * 1.6 * s, 0.35 + Math.random() * 0.45, 0.6 + Math.random() * 0.5, 0xeaf6ff, 0.85);
  }
}
// a few bubbles rising from a point under water
export function bubbles(x, y, z, n = 1) {
  for (let i = 0; i < n; i++) spawnP(x + (Math.random() - 0.5) * 0.3, y, z + (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.2, 0.8 + Math.random() * 0.6, (Math.random() - 0.5) * 0.2, 0.06 + Math.random() * 0.06, 1.2, 0xd8f4ff, 0.7);
}

// a car, bike or truck in the water (called each step from 34-vehicle-physics.js): water slows it with its depth, a fall
// into deep water is braked by the water (no hard landing on the bed), and once the water is over the sills the engine
// drowns: it gives no more power until the car has been out of the water for a few seconds. Helicopters and boats
// (stage 28.2) are left alone.
export function vehicleWater(v, dt) {
  if (!NEWMAP || v.isHeli || v.isBoat) return;
  const w = waterAt(v.pos.x, v.pos.z);
  const sub = w ? w.y - v.pos.y : 0;   // how deep the wheels are
  if (sub <= 0.12) {
    if (v.flooded && (v._dryT = (v._dryT || 0) + dt) > 4) { v.flooded = false; v._dryT = 0; }
    v._wet = false;
    return;
  }
  v._dryT = 0;
  if (!v._wet && (v.vy < -2 || Math.hypot(v.vel.x, v.vel.z) > 4)) splash(v.pos.x, w.y, v.pos.z, 26, 1.4, v.vel.x, v.vel.z);   // going in
  v._wet = true;
  if (v.vy < -2.5) v.vy = -2.5;   // the water brakes a fall: it sinks to the bed instead of landing hard on it
  const k = Math.min(1, sub / 1.1);
  const drag = Math.exp(-(0.5 + 3.2 * k + (v.flooded ? 2 : 0)) * dt);
  v.vel.x *= drag; v.vel.z *= drag;
  if (sub > 0.85) v.flooded = true;
  if (Math.random() < dt * 6 * k) bubbles(v.pos.x + (Math.random() - 0.5) * 2, Math.min(w.y - 0.1, v.pos.y + 1), v.pos.z + (Math.random() - 0.5) * 2, 1);
}
