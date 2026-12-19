// Coordinates in the rotating hull frame. Keep crew behind the console and inside the rails.
import * as THREE from "three";
import { boardArc } from "./boat.js";
import { keys } from "./06-skids-input.js";
import { moveYaw } from "./move-yaw.js";
import { player } from "./05-player.js";
import { net } from "./00-scene.js";
import { aimPoint, pl } from "./18-combat-core.js";
import { stopSwim } from "./swim.js";

export const crewCapacity = v => v.boatKind === "speed" ? 1 : v.boatKind === "cruiser" ? 3 : 2;
export function crewSeat(v, k, out) {
  if (v.helm.x && !k) return out.set(-v.helm.x, v.helm.y, v.helm.z);
  const cabin = v.boatKind === "cruiser";
  return out.set((k === +cabin ? -1 : 1) * v.bt.B * 0.2, v.floorY - 0.02,
    -v.bt.L / 2 + (cabin ? 1.05 : v.boatKind === "motor" ? 0.6 : 0.65));
}
const point = new THREE.Vector3(), other = new THREE.Vector3(), aim = new THREE.Vector3();
export function hullWorld(v, local, out) {
  out.copy(local).applyQuaternion(v.body.quaternion);
  const c = Math.cos(v.heading), s = Math.sin(v.heading), { x, z } = out;
  return out.set(v.pos.x + c*x + s*z, v.pos.y + out.y, v.pos.z - s*x + c*z);
}
function constrain(v, q) {
  const speed = v.boatKind === "speed", cabin = v.boatKind === "cruiser";
  const side = v.bt.B / 2 - 0.4, stern = -v.bt.L / 2;
  q.x = THREE.MathUtils.clamp(q.x, -side, side);
  q.z = THREE.MathUtils.clamp(q.z, stern + (speed ? 0.65 : cabin ? 1.52 : 1.1),
    speed ? stern + 2.05 : !cabin && Math.abs(q.x) > 0.58 ? v.helm.z + 0.35 : v.helm.z - 0.58);
  q.y = v.floorY + (speed ? 0.33 : 0);
  return q;
}
export function boardCrew(r, v) {
  stopSwim();
  const offset = player.pos.clone().sub(v.pos);
  offset.applyAxisAngle(new THREE.Vector3(0,1,0), -v.heading).applyQuaternion(v.body.quaternion.clone().invert());
  r.board = { offset, t: 0 };
}
function clear(r, q) {
  for (const p of net.peers.values()) {
    const rd = p.st?.rd;
    if (rd?.[0] !== r.id || rd[2] !== r.key) continue;
    if (Number.isFinite(rd[3]) && Number.isFinite(rd[4])) other.set(rd[3], 0, rd[4]);
    else crewSeat(r.veh, rd[1], other);
    if (Math.hypot(other.x-q.x, other.z-q.z) < 0.58) return false;
  }
  return true;
}
export function toggleDeck(r) {
  if (!r?.veh.isBoat || r.board) return;
  const seat = crewSeat(r.veh, r.seat, point);
  if (r.deck) { if (clear(r, seat)) r.deck = null; return; }
  constrain(r.veh, seat);
  if (clear(r, seat)) r.deck = seat.clone();
}
export function stepCrew(r, dt) {
  const v = r.veh;
  if (r.board) {
    r.board.t = Math.min(1, r.board.t + dt / 0.86);
    boardArc(point, r.board.offset, crewSeat(v, r.seat, other), r.board.t, v);
    hullWorld(v, point, player.pos);
    player.seat = THREE.MathUtils.smoothstep(r.board.t, 0.63, 1);
    player.heading = v.heading;
    if (r.board.t === 1) r.board = null;
    return true;
  }
  if (!r.deck) return false;
  const q = r.deck;
  if (dt > 0) {
    const ix = +!!keys.r - +!!keys.l, iz = +!!keys.f - +!!keys.b;
    const yaw = moveYaw(player.pos) - v.heading, c = Math.cos(yaw), s = Math.sin(yaw);
    const dist = dt * 2 / Math.max(1, Math.hypot(ix, iz));
    point.copy(q); point.x += (s*iz - c*ix)*dist; point.z += (c*iz + s*ix)*dist;
    constrain(v, point);
    player.animSpeed = clear(r, point) ? q.distanceTo(point)/dt : 0;
    if (player.animSpeed > 0.01) {
      player.heading = v.heading + Math.atan2(point.x-q.x, point.z-q.z);
      q.copy(point);
    } else player.heading += v.heading - (r.lastHeading ?? v.heading);
  }
  r.lastHeading = v.heading;
  hullWorld(v, q, player.pos);
  player.vel.copy(v.vel); player.seat = 0;
  if (pl.aimT > 0) {
    aimPoint(aim);
    (pl.aimAt ||= new THREE.Vector3()).copy(aim);
    player.heading = Math.atan2(aim.x-player.pos.x, aim.z-player.pos.z);
    pl.aimYaw = 0;
    pl.aimPitch = Math.atan2(aim.y-player.pos.y-1.42, Math.hypot(aim.x-player.pos.x, aim.z-player.pos.z));
  }
  return true;
}
// Older clients send only the seat. A deck position is always bounded by the receiver's hull.
export function peerDeck(p, v, rd, k) {
  if (!v.isBoat || !Number.isFinite(rd[3]) || !Number.isFinite(rd[4])) { p.deck = null; return false; }
  constrain(v, point.set(rd[3], 0, rd[4]));
  if (p.deck) p.deck.lerp(point, k); else p.deck = point.clone();
  hullWorld(v, p.deck, point);
  p.x = point.x; p.y = point.y; p.z = point.z;
  return true;
}
