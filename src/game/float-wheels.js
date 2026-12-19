// R57. Only the current driver's four-wheel car can skim the surface.
import { camera } from "./00-scene.js";
import { car } from "./04-vehicles.js";
import { session, spawnP } from "./05-player.js";
import { actBusy } from "./activity.js";
import { race } from "./26-race-core.js";
import { NEWMAP } from "./map-mode.js";
import { waterAt } from "./water.js";

let enabled = false;
export function toggleFloat() { return enabled = !enabled; }
export function floats(v) {
  return enabled && NEWMAP && v === car && session.mode === "drive" && !v.wreck && !v.racing &&
    !v.isHeli && !v.isBoat && !v.isTank && !v.isBike && v.wheels.length === 4 &&
    !actBusy() && (!race || race.phase === "left");
}

// Rotate the steering groups, keeping the tyre and hub spinning around their own axle.
// Store the last offset so a garage model swap can replace a wheel's base position.
export function foldWheels(v, dt, active) {
  v.floatOn = active;
  if (!active && !v.fold) return;
  const t = v.fold = Math.max(0, Math.min(1, (v.fold || 0) + dt * (active ? 2.5 : -2.5)));
  const u = t * t * (3 - 2 * t);
  for (const w of v.wheels) {
    const p = w.g.position;
    if (p.x !== w.foldX) w.restX = p.x;
    const side = Math.sign(w.restX);
    w.g.rotation.z = side * u * Math.PI / 2;
    w.foldX = p.x = w.restX + side * u * .32;
    p.y = v.wr + u * (.17 - v.wr);
  }
}

// Two outward foam trails with a short jet off each leading tyre.
// Shared particles and a time budget bound the cost even at high frame rates.
export function wheelWake(v, dt) {
  if (!v.floatOn || Math.hypot(camera.position.x - v.pos.x, camera.position.z - v.pos.z) > 80) return;
  const w = waterAt(v.pos.x, v.pos.z);
  if (!w || Math.abs(v.pos.y - w.y) > .25) return;
  const speed = Math.hypot(v.vel.x, v.vel.z);
  if (speed < 1) return;
  const k = Math.min(1, speed / 28);
  v.foam = (v.foam || 0) + Math.min(.08, dt) * (6 + 18 * k);
  const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
  const d = Math.sign(fx * v.vel.x + fz * v.vel.z) * (v.halfL - .55);
  while (v.foam >= 1) {
    v.foam--;
    for (const side of [-1, 1]) {
      const x = v.pos.x + fz * side * v.halfW, z = v.pos.z - fx * side * v.halfW;
      const out = side * (1 + 3 * k);
      spawnP(x - fx * d, w.y + .04, z - fz * d, fz * out, .15, -fx * out, .5 + k, .8, 0xd1f4ff, .78);
      spawnP(x + fx * d, w.y + .05, z + fz * d, fz * out * 1.4, k * (1 + Math.random() * 3), -fx * out * 1.4, .3, .48, 0xeafaff);
    }
  }
}
