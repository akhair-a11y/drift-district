// stealing traffic cars, returning them to traffic
import { isGuest, net } from "./00-scene.js";
import { _wc } from "./01-city-layout.js";
import { attachHeadlights, buildFromTraffic, car, disposeVehicle, ownCar, set_car, set_trafficReady, vehicles } from "./04-vehicles.js";
import { boxDist, player, session, startEnter } from "./05-player.js";
import { SHAPE_COL, TTYPES, focusPos, inView, tBody, tCab, tDHd, tDrv, tHelm, tRoof, tUp, traffic } from "./07-traffic.js";
import { peds, setPedLook } from "./08-peds.js";
import { damageTraffic, dumpBody, tintTraffic } from "./10-damage-explosions.js";
import { crime } from "./11-wanted.js";
import { netEvent } from "./23-online.js";
import { glassFromVehicle, glassToVehicle } from "./traffic-glass.js";

/* =====================================================================
   CARJACKING — the traffic car is swapped for an identical drivable
   twin, its driver (a real pedestrian from the crowd) is seated
   inside, brakes, and gets hauled out when you open the door.
   ===================================================================== */
export function shapeColor(t, c) {   // renderTraffic copies it onto the packed shaped-body instance each frame
  (SHAPE_COL[t.idx] ||= c.clone()).copy(c);
}
export function paintTraffic(t) {
  tBody.setColorAt(t.idx, _wc.setHex(t.col));
  tCab.setColorAt(t.idx, _wc.setHex(t.col));
  tUp.setColorAt(t.idx, _wc.setHex(t.type.upPaint ? t.col : t.type.bike ? (t.col2 || 0x1a1a1f) : t.type.box ? 0xe8e6e0 : 0x121722));
  tHelm.setColorAt(t.idx, _wc.setHex(t.col3 || 0xe8e8e8));
  tRoof.setColorAt(t.idx, _wc.setHex(t.col));
  shapeColor(t, _wc.setHex(t.col));
  tDrv.setColorAt(t.idx, _wc.setHex([0xc23b3b, 0x2f5fa8, 0xe8e2d6, 0x2e2f36, 0x3d7a4f, 0xd9a03a, 0x7a4fa8][t.idx % 7]));
  tDHd.setColorAt(t.idx, _wc.setHex([0xf1c8a4, 0xe0ac7e, 0xc68642, 0x8d5524, 0x5c3a1e][t.idx % 5]));
  for (const m of [tBody, tCab, tUp, tHelm, tRoof, tDrv, tDHd]) if (m.instanceColor) m.instanceColor.needsUpdate = true;
}
export function nearestTraffic(maxD) {
  let best = null, bd = maxD;
  for (const t of traffic) {
    if (t.mode === "off" || t.speed > 10) continue;   // can't catch a car doing 36+ km/h
    const d = boxDist(player.pos.x, player.pos.z, t.pos.x, t.pos.z, t.heading,
      t.type.body[0] / 2, t.type.body[2] / 2);
    if (d < bd) { bd = d; best = t; }
  }
  return best;
}
export function grabVictimPed() {
  let best = null, bd = -1;
  for (const p of peds) {
    if (p.mg || p.state === "down" || p.state === "getup" || p.state === "seated" || p.state === "pulled") continue;
    const d = p.pos.distanceToSquared(focusPos);
    if (d > bd) { bd = d; best = p; }
  }
  if (best) {
    setPedLook(best);
    best.vel.set(0, 0, 0);
    best.tilt = 0; best.lift = 0; best.lean = 0;
  }
  return best;
}
export function returnToTraffic(v) {
  if (v === ownCar || v.kind !== "jacked") return;
  if (v === car) {
    if (session.mode !== "foot") return;   // never yank the car you're in
    set_car(ownCar); attachHeadlights(ownCar);
  }
  if (v.victim) { v.victim.state = "init"; v.victim = null; }
  if (!v.type) { disposeVehicle(v); return; }   // P5: a friend's own car you took isn't a traffic model
  if (isGuest()) {   // the host puts it back into the shared traffic as a parked car
    netEvent("park", { ty: TTYPES.indexOf(v.type), c: v.col, x: Math.round(v.pos.x * 10) / 10, z: Math.round(v.pos.z * 10) / 10, h: Math.round(v.heading * 100) / 100 });
    disposeVehicle(v);
    return;
  }
  let slot = traffic.find((t) => t.mode === "off");
  if (!slot) {
    let bd = -1;
    for (const t of traffic) {
      const d = t.pos.distanceToSquared(focusPos);
      if (d > bd && !inView(t.pos.x, t.pos.z, 250)) { bd = d; slot = t; }
    }
  }
  if (slot) {   // hand the car back to the traffic pool as a parked wreck — no pop
    slot.type = v.type; slot.col = v.col; slot.col2 = v.col2 || 0x1a1a1f; slot.col3 = v.col3 || 0xe8e8e8;
    slot.pos.set(v.pos.x, 0, v.pos.z); slot.heading = v.heading;
    slot.vel.copy(v.vel); slot.speed = v.vel.length();
    slot.mode = "free"; slot.freeT = 0; slot.ang = 0; slot.tilt = 0; slot.brake = true;
    slot.dmg = 0; slot.wreck = false; slot.burnT = 0;
    paintTraffic(slot);
    if (v.wreck) {
      slot.wreck = true; slot.dmg = 100; slot.burnT = 30;
      tintTraffic(slot);
    } else damageTraffic(slot, 100 - v.health);
    glassFromVehicle(v, slot);   // stage 15.5b: its broken windows stay broken
  }
  disposeVehicle(v);
}
export function startJack(t) {
  const v = buildFromTraffic(t.type, t.col);
  v.origin = "street";   // 35.2: a street car, registrable at a Clean Plates shop (car-register.js)
  v.col2 = t.col2; v.col3 = t.col3;
  v.pos.set(t.pos.x, 0, t.pos.z);
  v.heading = t.heading;
  v.vel.copy(t.vel);
  v.group.position.copy(v.pos);
  v.group.rotation.y = v.heading;
  glassToVehicle(t, v);            // stage 15.5b: windows shot out in traffic stay out
  t.mode = "off";                  // the instanced twin disappears the same frame
  if (isGuest()) { netEvent("tj", { i: t.idx }); net.ignore.set(t.idx, performance.now() / 1000 + 3); }
  if (t.riderGone || t.driverDead) {   // nobody at the wheel any more: just get on / in
    if (t.driverDead && !t.type.bike) dumpBody(t);
  } else {
    const p = grabVictimPed();
    if (p) { p.state = "seated"; p.veh = v; p.seat = 1; p.timer = 0; v.victim = p; }
  }
  // keep at most a few stolen cars lying around
  const stolen = vehicles.filter((o) => o.kind === "jacked" && o !== v && !o.stored)
    .sort((a, b) => a.lastUsed - b.lastUsed);
  while (stolen.length > 3) returnToTraffic(stolen.shift());
  startEnter(v);
  crime("jack");
}

export function init() {
  set_trafficReady(true);
}
