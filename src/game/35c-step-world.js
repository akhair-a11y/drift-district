import { updateSigns } from "./property-signs.js";
import { stepHouseGuardsLive } from "./house-guards-live.js";
import { mountRaidHud, stepRaidLive } from "./raid-live.js";
import { stepSafeHomes } from "./safe-homes.js";
import { stepAtms } from "./atm-live.js";
import { stepMissionInvites } from "./mission-invites.js";
import { RES } from "./dense-residential.js";
// per-frame world: traffic, pedestrians, police, services, combat, races, online
import { isGuest, scene } from "./00-scene.js";
import { beacon, updateSignals, groundHeightAt } from "./02-city-build.js";
import { car, vehicles } from "./04-vehicles.js";
import { boxDist, player, session, tTop, vehTop } from "./05-player.js";
import { focusPos, renderTraffic, traffic, updateTraffic } from "./07-traffic.js";
import { renderPeds, updatePeds } from "./08-peds.js";
import { renderCrowd, updateCrowd } from "./npc-crowd.js";
import { returnToTraffic } from "./09-carjack.js";
import { updateRockets } from "./10-damage-explosions.js";
import { updateLaw } from "./14-law-loop.js";
import { updateServices } from "./15-services.js";
import { bailOff, hitByVehicle, staggerPlayer, updateChute, updateHelipads } from "./16-onfoot-falls.js";
import { updateGarage } from "./17-garage-style.js";
import { hw } from "./18-combat-core.js";
import { updateCombat } from "./20-weapons.js";
import { netEvent } from "./23-online.js";
import { updateParked } from "./24-parked.js";
import { updateTanks } from "./tank.js";
import { riding, updateRide } from "./25-passengers.js";
import { raceUpdate } from "./28-race-flow.js";
import { netTick } from "./31-online-sync.js";

import { inMatch } from "./38-wrestling.js";
import { actCur, stepActivity } from "./activity.js";
import { stepCarRegister } from "./car-register.js";

import { detail } from "./perf-hud.js";
export function stepWorld(dt, now) {
  /* --- world simulation: traffic, pedestrians, police, signals --- */
  stepActivity(dt, now);               // minigames (stage 22): before the law and combat so it can switch them off
  updateSigns(scene, RES, session.mode === "foot" ? player.pos : car.pos, session.mode === "foot" && !riding && player.down <= 0 && !actCur(), groundHeightAt);
  stepHouseGuardsLive(dt);             // stage 39: an owned guarded home's guards near it, its inside (house-guards-live.js)
  stepRaidLive(dt);                    // stage 39: raids, the owner's alert and Defend, security, the vault (raid-live.js)
  mountRaidHud();                      // (its HUD, once, in the browser only)
  stepSafeHomes(dt);                   // 34.x the motel room and the apartments: doors, insides, laptop, vault (safe-homes.js)
  stepAtms();                          // 33.3 the ATMs (atm-live.js)
  stepMissionInvites(dt);              // 37.7 crew job invites (mission-invites.js)
  const aiStart = detail && performance.now();
  updateTraffic(dt, now);
  updatePeds(dt, now);
  updateCrowd(dt);   // R24: street people on player bodies, fight or flight (npc-crowd.js, npc-fof.js)
  updateLaw(dt);
  updateServices(dt);
  if (detail) detail.ai += performance.now() - aiStart;
  updateGarage(dt);
  if (!inMatch()) updateCombat(dt);   // no guns or street fighting in the ring
  updateRockets(dt);
  updateChute(dt);
  updateHelipads(dt);
  updateParked(dt);
  updateTanks(dt);   // stage 25: turrets, cannon, treads, the tank yard (tank.js, tank-yard.js)
  stepCarRegister(dt);   // 35.2: Clean Plates shops, the chop shop, trackers (car-register.js)
  const netStart = detail && performance.now();
  netTick(dt, now);
  if (detail) detail.network += performance.now() - netStart;
  if (riding && session.mode === "foot") {   // re-seat after their car moved this frame (no lag behind it)
    updateRide(0);
    if (riding) { player.rig.g.position.copy(player.pos); player.rig.g.rotation.set(0, player.heading, 0, "YXZ"); }
  }
  raceUpdate(dt);
  // a hard knock throws you off your bike
  for (const v of vehicles) {
    if (!v.bail) continue;
    v.bail = false;
    if (v === car && session.mode === "drive") bailOff(v);
    else if (v.isBike && !(v === car && session.mode !== "foot")) v.fallen = true;
  }
  // get hit by anything moving fast while on foot and you go down
  if (session.mode === "foot" && player.down <= 0 && !riding)
    for (const v of vehicles) {
      if (v.vel.length() < 1.5 || Math.abs(v.pos.y - player.pos.y) > 1.5 || player.pos.y > v.pos.y + (v.isHeli || v.isBike ? 9 : vehTop(v)) - 0.45) continue;
      if (boxDist(player.pos.x, player.pos.z, v.pos.x, v.pos.z, v.heading, v.halfW, v.halfL) < 0.35)
        hitByVehicle(v.vel.x, v.vel.z, v.vel.length());
    }
  if (session.mode === "foot" && !riding)      // traffic shoves the player out of its way
    for (const t of traffic) {
      if (t.mode === "off") continue;
      const dx = player.pos.x - t.pos.x, dz = player.pos.z - t.pos.z;
      if (Math.abs(dx) > 7 || Math.abs(dz) > 7) continue;
      if (player.pos.y > tTop(t) - 0.45 && !t.type.bike) continue;   // on the roof (or clearing it)
      if (t.type.bike && player.pos.y > (t.pos.y || 0) + 2) continue;   // a bike only hits you near the ground (not under a parachute)
      const c = Math.cos(t.heading), s = Math.sin(t.heading);
      let lx = dx * c - dz * s, lz = dx * s + dz * c;
      const hw = t.type.body[0] / 2 + 0.35, hl = t.type.body[2] / 2 + 0.35;
      if (Math.abs(lx) < hw && Math.abs(lz) < hl) {
        if (t.speed > 1.5 && t.speed <= 5) staggerPlayer(t.vel.x, t.vel.z, t.speed);
        if (t.speed > 5) { hitByVehicle(t.vel.x, t.vel.z, t.speed); if (isGuest()) netEvent("stun", { i: t.idx }); else t.stunT = 3.5; }
        if (hw - Math.abs(lx) < hl - Math.abs(lz)) lx = Math.sign(lx || 1) * hw;
        else lz = Math.sign(lz || 1) * hl;
        player.pos.x = t.pos.x + lx * c + lz * s;
        player.pos.z = t.pos.z - lx * s + lz * c;
      }
    }
  // stolen cars you've left far behind go back into the traffic pool
  for (const v of vehicles.slice())
    if (v.kind === "jacked" && !v.stored && (v !== car || session.mode === "foot") &&
      Math.hypot(v.pos.x - focusPos.x, v.pos.z - focusPos.z) > 230) returnToTraffic(v);
  renderTraffic(dt);
  renderPeds(dt);
  renderCrowd(dt);
  updateSignals(now);
  if (beacon) beacon.visible = Math.sin(now * 3.2) > 0.2;

}
