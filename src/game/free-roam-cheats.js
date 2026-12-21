// Menu codes for free roam. Keep activity loadouts and race rules intact.
import { toggleFloat } from "./float-wheels.js";
import { net } from "./00-scene.js";
import { nearColliders } from "./01-city-layout.js";
import { applyMods, buildFromTraffic, car, disposeVehicle, vehicles } from "./04-vehicles.js";
import { player, session } from "./05-player.js";
import { TTYPES, traffic } from "./07-traffic.js";
import { peds } from "./08-peds.js";
import { law } from "./11-wanted.js";
import { clearPolice, flash, overlayT, wasted } from "./14-law-loop.js";
import { pl } from "./18-combat-core.js";
import { race } from "./26-race-core.js";
import { onTrackPos, TO } from "./27-race-track.js";
import { actBusy } from "./activity.js";
import { NEWMAP } from "./map-mode.js";
import { NET, nearestRoad, lanePoint } from "./road-net.js";
import { wetStep, roadY } from "./road-surface.js";
import { cheatUsed } from "./economy.js";   // online 33.5: a menu code means no earnings for a while (signed in)

let reflect = false;
const free = () => !actBusy() && (!race || race.phase === "left") && !(session.mode === "drive" && car.racing) && overlayT <= 0;

function clearSpot(x, y, z) {
  const close = (p, r) => p && Math.abs(y - p.y) < 3 && (x - p.x) ** 2 + (z - p.z) ** 2 < r * r;
  if (nearColliders(x, z, 3).some(c => c.h > y + .15 && c.y0 < y + 2 &&
      x > c.x0 - 2.6 && x < c.x1 + 2.6 && z > c.z0 - 2.6 && z < c.z1 + 2.6)) return false;
  if (vehicles.some(v => close(v.pos, 3 + v.halfL)) || traffic.some(t => t.mode !== "off" && close(t.pos, 6)) ||
      peds.some(p => close(p.pos, 3))) return false;
  for (const p of net.peers.values()) if (close(p.veh?.pos, 7) || p.st && close(p, 3)) return false;
  return true;
}

function spawnRacer() {
  const origin = session.mode === "drive" ? car : player;
  const { x, y, z } = origin.pos;
  if (onTrackPos(x - TO.x, z - TO.z)) return false;
  // Snap to a clear lane, keeping both axles on dry ground.
  for (const dist of [7, 11, 16, 22, 30]) for (const offset of [0, .8, -.8, 1.57, -1.57, Math.PI]) {
    const a = origin.heading + offset;
    const q = nearestRoad(x + Math.sin(a) * dist, z + Math.cos(a) * dist, 14);
    if (!q) continue;
    const edge = NET.edges[q.e], forward = lanePoint(edge, 1, q.s, 0);
    const dir = edge.oneway || (Math.cos(forward.h - origin.heading) >= 0 ? 1 : -1);
    const p = lanePoint(edge, dir, dir > 0 ? q.s : edge.len - q.s, Math.min(2, edge.w / 4));
    if (Math.hypot(p.x - x, p.z - z) < 5) continue;
    const ground = NEWMAP ? roadY(p.x, p.z) : 0;
    if (Math.abs(ground - y) > 3 || !clearSpot(p.x, ground, p.z)) continue;
    if (NEWMAP && [-2, 0, 2].some(d => wetStep(p.x + d * Math.sin(p.h), p.z + d * Math.cos(p.h)))) continue;
    const old = vehicles.find(v => v.cheatRacer && !v.stored && v !== car && !v.racing);
    if (old) disposeVehicle(old);
    const v = buildFromTraffic(TTYPES.find(t => t.name === "super"), 0xff451c);
    v.name = "Apex R"; v.cheatRacer = true;
    v.baseSpec = { ...v.baseSpec, maxSpd: 125, engine: 24, brake: 21, grip: 13, mass: 1.45 };
    v.mods.nitro = true; v.armor = .25; applyMods(v);
    v.pos.set(p.x, ground, p.z); v.lastGH = ground; v.heading = p.h;
    v.group.position.copy(v.pos); v.group.rotation.y = p.h;
    return true;
  }
  return false;
}

export function menuCode(buf) {
  const code = ["floatywheels", "leavemealone", "myballs", "racer"].find(s => buf.endsWith(s));
  if (!code) return false;
  if (!free()) { flash("FREE ROAM ONLY", "#ffd38a", 2); return true; }
  cheatUsed();   // 33.5: signed in, the server pays no earnings for the next 10 minutes (guests: nothing asked)
  if (code === "floatywheels") {
    flash(toggleFloat() ? "FLOATYWHEELS ON" : "FLOATYWHEELS OFF", "#9fe8ff", 2);
  } else if (code === "racer") {
    const ok = spawnRacer();
    flash(ok ? "APEX R · NEARBY" : "MOVE NEAR AN OPEN ROAD", "#ffcb77", 2);
  } else if (code === "leavemealone") {
    law.stars = law.heat = law.spawnT = 0;
    law.contact = law.seen = law.hideMsg = false;
    law.lastSeen = law.wantedT = law.contactT = -99;
    law.reports.length = 0;
    clearPolice();
    flash("WANTED LEVEL CLEARED", "#9fe870", 2);
  } else {
    reflect = !reflect;
    flash(reflect ? "MYBALLS ON" : "MYBALLS OFF", "#ffcb77", 2);
  }
  return true;
}

// A return hit must match a recent gunshot this client actually landed on that peer.
// Keep a short bounded list for pellets and bursts. Never reflect a reflection.
let serial = 0;
const shots = new WeakMap();
export function markShot(peer) {
  if (!peer || !free()) return;
  const list = shots.get(peer) || [];
  if (list.length >= 48) list.shift();
  list.push({ id: ++serial, at: performance.now() });
  shots.set(peer, list);
  return serial;
}
export function reflectsShot(id) {
  return reflect && free() && pl.hp > 0 && Number.isSafeInteger(id) && id > 0;
}
export function returnShot(peer, id) {
  const hit = shots.get(peer)?.find(s => s.id === id);
  if (!hit || performance.now() - hit.at > 2000 || !free() || pl.hp <= 0) return;
  shots.delete(peer);
  pl.hp = 0;
  wasted();
  flash("Your balls been tickled", "#ffcb77", 3.4);
}
