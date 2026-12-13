// DD Arena wrestling: the venue (arena-model.js), climbing in and out of the ring, and (later parts) matches.
// The venue sits on city block 4,6 (zone "arena"); its generated buildings are hidden by 02-city-build.js.
import * as THREE from "three";
import { scene } from "./00-scene.js";
import { bcen } from "./01-city-layout.js";
import { landHeightAt } from "./02-city-build.js";
import { player, session } from "./05-player.js";
import { RING, buildArena } from "./arena-model.js";

// state owned by this file
export let arena, hold;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const ease = (t) => t * t * (3 - 2 * t);

export const ARENA_BLOCK = [4, 6];

// ring-local position of a point (x, z)
export function ringLocal(x, z) { return { x: x - arena.cx, z: z - arena.cz }; }
export function inRing(x, z, y) {
  const l = ringLocal(x, z);
  return Math.abs(l.x) < RING.rope && Math.abs(l.z) < RING.rope && y > RING.floor - 0.3;
}
export function nearArena(x, z, r = 18) { return arena && Math.abs(x - arena.cx) < r && Math.abs(z - arena.cz) < r; }

// Where C would take you from here: through the ropes, or between the floor and the apron. null = nothing in reach.
export function ringMove() {
  if (!arena || session.mode !== "foot" || player.air || player.down > 0 || player.tumble || hold) return null;
  const l = ringLocal(player.pos.x, player.pos.z), y = player.pos.y, F = RING.floor;
  const ax = Math.abs(l.x), az = Math.abs(l.z), m = Math.max(ax, az);
  const side = ax > az ? { x: Math.sign(l.x), z: 0 } : { x: 0, z: Math.sign(l.z) };
  const along = ax > az ? l.z : l.x;
  if (Math.abs(along) > RING.rope - 0.35) return null;               // corner posts in the way
  const at = (r) => ({ x: arena.cx + (side.x ? side.x * r : along), z: arena.cz + (side.z ? side.z * r : along) });
  if (y > F - 0.3 && m < RING.rope && m > RING.inner - 0.9)          // inside, by the ropes: out onto the apron
    return { kind: "out", label: "CLIMB OUT", to: at(RING.rope + 0.36), y: F, face: Math.atan2(side.x, side.z) };
  if (y > F - 0.3 && m >= RING.rope && m <= RING.apron + 0.1)        // on the apron: in through the ropes, or down
    return { kind: "in", label: "CLIMB IN", to: at(RING.inner - 0.3), y: F, face: Math.atan2(-side.x, -side.z),
      down: { to: at(RING.apron + 0.7), y: 0 } };
  if (y < 0.4 && m > RING.apron && m < RING.apron + 1.3)             // on the floor beside the ring: up onto the apron
    return { kind: "up", label: "CLIMB ONTO THE APRON", to: at(RING.rope + 0.36), y: F, face: Math.atan2(-side.x, -side.z) };
  return null;
}

// start a scripted climb (C key). Returns true if one started.
export function startRingMove(back = false) {
  const mv = ringMove();
  if (!mv) return false;
  const tgt = back && mv.down ? mv.down : mv;
  hold = { kind: "climb", t: 0, T: tgt.y > player.pos.y + 0.3 ? 0.75 : 0.55,
    x0: player.pos.x, y0: player.pos.y, z0: player.pos.z, x1: tgt.to.x, y1: tgt.y, z1: tgt.to.z,
    h: back ? mv.face + Math.PI : mv.face };
  return true;
}

// per-frame: the scripted climb (player input is ignored while it runs)
export function stepHold(dt) {
  if (!hold) return false;
  if (session.mode !== "foot") { hold = null; return false; }
  const c = hold;
  c.t += dt;
  const k = clamp(c.t / c.T, 0, 1), e = ease(k);
  player.pos.x = c.x0 + (c.x1 - c.x0) * e;
  player.pos.z = c.z0 + (c.z1 - c.z0) * e;
  player.pos.y = c.y0 + (c.y1 - c.y0) * ease(clamp(k * 1.6, 0, 1)) + Math.sin(k * Math.PI) * 0.35;   // up first, then across
  let dh = c.h - player.heading;
  while (dh > Math.PI) dh -= Math.PI * 2;
  while (dh < -Math.PI) dh += Math.PI * 2;
  player.heading += dh * Math.min(1, 12 * dt);
  player.vel.set(0, 0, 0); player.animSpeed = 0;
  if (k >= 1) {
    player.pos.y = Math.max(c.y1, landHeightAt(player.pos.x, player.pos.z, c.y1 + 0.2));
    hold = null;
  }
  return true;
}

// prompt text for the on-foot hint line ("" = nothing to say)
export function arenaPrompt(keyName) {
  const mv = ringMove();
  if (!mv) return "";
  return mv.down ? `${keyName} — ${mv.label}  ·  HOLD S + ${keyName} — CLIMB DOWN` : `${keyName} — ${mv.label}`;
}

// C pressed on foot (before it becomes look-back). Returns true if the arena used the key.
export function arenaKey(code, keys) {
  if (code !== "KeyC" || !ringMove()) return false;
  return startRingMove(!!keys.b);
}

// lights and crowd glow switch on when someone's near (cheap when you're elsewhere in the city)
let glow = 0;
export function stepArena(dt) {
  if (!arena) return;
  const near = Math.hypot(player.pos.x - arena.cx, player.pos.z - arena.cz) < 60;
  glow += ((near ? 1 : 0) - glow) * Math.min(1, 2 * dt);
  arena.light.intensity = glow * 2.4;
  arena.light.visible = glow > 0.02;
  arena.cones.visible = glow > 0.02;
}

export function init() {
  hold = null; glow = 0;
  arena = buildArena(scene, bcen(ARENA_BLOCK[0]), bcen(ARENA_BLOCK[1]));
  return undefined;
}
