import { stepRescue, isDowned } from "./crew-rescue.js";
// per-frame start: pause, slow-mo, environment, your driving input, vehicle physics for every car
import * as THREE from "three";
import { ui } from "./ctx.js";
import { online, rr } from "./00-scene.js";
import { followFrameClock } from "./31-online-sync.js";
import { updateEnvironment } from "./03-time-weather.js";
import { car, set_car, vehicles } from "./04-vehicles.js";
import { session, spawnP, updateParts } from "./05-player.js";
import { keys } from "./06-skids-input.js";
import { pairHit, traffic } from "./07-traffic.js";
import { crashDmg, damageVehicle, massRatio, set_simNow, vehicleFx } from "./10-damage-explosions.js";
import { crime } from "./11-wanted.js";
import { BIKE_HIT_E, BIKE_HIT_MASS, KNOCK_OFF } from "./bike-fall.js";
import { guardShore, policeInput } from "./12-police.js";
import { overlayT, respawnPlayer, set_overlayT } from "./14-law-loop.js";
import { serviceInput } from "./15-services.js";
import { hitStop, mouse, mouseLocked, mousePitchIn, mouseSteer, set_hitStop, set_mousePitchIn, set_mouseSteer } from "./18-combat-core.js";
import { wheelOpen } from "./20-weapons.js";
import { carSwap, set_carSwap } from "./25-passengers.js";
import { race } from "./26-race-core.js";
import { aiRaceInput } from "./28-race-flow.js";
import { mapOpen } from "./32-maps.js";
import { playerInp, simHeli, simVehicle } from "./34-vehicle-physics.js";
import { stepWaterFx } from "./water-fx.js";
import { simBoat } from "./boat.js";

import { detail } from "./perf-hud.js";
export function stepDrive(dt, now) {
  if (carSwap) { set_car(carSwap); set_carSwap(null); }
  if ((ui.menuOpenRef.current || mapOpen) && !online()) return null;   // paused in the settings menu / map (online the city keeps going)
  const realDt = dt;                                 // the shared clock never slows for local effects
  if (wheelOpen && !online()) dt *= 0.25;          // weapon wheel: slow motion while you pick (solo only)
  now += followFrameClock(realDt);                  // online guests share the host's clock (traffic lights match), eased, never backwards
  if (hitStop > 0) { set_hitStop(hitStop - (dt)); dt *= 0.2; }   // a beat of impact on a clean hit
  set_simNow(now);
  stepRescue(realDt);
  if (overlayT > 0 && !isDowned()) {                      // WASTED / BUSTED: slow-mo, then respawn
    set_overlayT(overlayT - (dt));
    if (overlayT <= 0) respawnPlayer();
    dt *= 0.35;
  }
  updateEnvironment(online() ? realDt : dt);
  const driving = session.mode === "drive" && overlayT <= 0;
  playerInp.f = keys.f; playerInp.b = keys.b; playerInp.hb = keys.hb;
  if (session.mode !== "drive") { set_mouseSteer(0); set_mousePitchIn(0); }
  else if (!(mouseLocked && !mouse.r && (ui.cfgRef.current.driveMouse === "vehicle") !== !!mouse.l)) { set_mouseSteer(mouseSteer * (Math.exp(-5 * dt))); set_mousePitchIn(mousePitchIn * (Math.exp(-4 * dt))); }   // let go: wheel recentres
  playerInp.steer = THREE.MathUtils.clamp((keys.l ? 1 : 0) - (keys.r ? 1 : 0) - mouseSteer, -1, 1);
  playerInp.mthr = -mousePitchIn;
  playerInp.nitro = keys.nitro;
  playerInp.swing = keys.nitro && keys.l !== keys.r ? (keys.l ? 1 : -1) : 0;   // helicopter: Shift + A / D swings the tail round
  if (race && race.phase === "count" && session.mode === "drive") {   // on the grid: brakes on till GO
    playerInp.f = false; playerInp.b = false; playerInp.steer = 0; playerInp.nitro = false; playerInp.swing = 0;
    car.vel.set(0, 0, 0);
  }
  const driveStart = detail && performance.now();
  let drifting = false;
  for (const v of vehicles) {
    let inp = null;
    if (!v.wreck) {
      if (v.motorHold) continue;  // grid or finish line
      if (v.motorInput) inp = v.motorInput;
      else if (v === car && driving) inp = playerInp;
      else if (v.guard) inp = v.guard.input;
      else if (v.rival && v.racing) inp = aiRaceInput(v, dt);
      else if (v.kind === "police" && v.ai && v.ai.active && v !== car) inp = policeInput(v, dt);
      else if (v.tankAI && v !== car) inp = v.tankAI(v, dt);   // stage 25.3: the practice tank (mg-tank.js)
      else if ((v.kind === "ems" || v.kind === "fire") && v.ai && v.ai.active && v !== car) inp = serviceInput(v, dt);
    }
    const dr = v.isHeli ? simHeli(v, dt, inp) : v.isBoat ? simBoat(v, dt, inp) : simVehicle(v, dt, inp);   // (stage 28.2: boats, boat.js)
    if (v === car) drifting = dr;
    vehicleFx(v, dt);
  }
  if (detail) detail.drive += performance.now() - driveStart;
  // drivable vehicles (yours, stolen, police) bump each other
  for (let a = 0; a < vehicles.length; a++)
    for (let b = a + 1; b < vehicles.length; b++) {
      const A = vehicles[a], B = vehicles[b];
      if (A.sharedBerth || B.sharedBerth) continue;
      if (Math.abs(A.pos.x - B.pos.x) > 8 || Math.abs(A.pos.z - B.pos.z) > 8 || Math.abs(A.pos.y - B.pos.y) > 2) continue;
      const h = pairHit(A.pos.x, A.pos.z, A.heading, A.half, B.pos.x, B.pos.z, B.heading, B.half, A.rad, B.rad);
      if (!h) continue;
      // car vs bike: the bike (and rider) count as a seventh of a car, so the car ploughs on and the bike is shoved away
      const plough = A.isBike !== !!B.isBike && !A.isHeli && !B.isHeli;
      const ma = plough && A.isBike ? BIKE_HIT_MASS : A.spec.mass, mb = plough && B.isBike ? BIKE_HIT_MASS : B.spec.mass;
      A.pos.x += (h.nx * h.pen * mb) / (ma + mb); A.pos.z += (h.nz * h.pen * mb) / (ma + mb);
      B.pos.x -= (h.nx * h.pen * ma) / (ma + mb); B.pos.z -= (h.nz * h.pen * ma) / (ma + mb);
      const vn = (A.vel.x - B.vel.x) * h.nx + (A.vel.z - B.vel.z) * h.nz;
      if (vn < 0) {
        const J = (-(plough ? 1 + BIKE_HIT_E : 1.3) * vn) / (1 / ma + 1 / mb);
        A.vel.x += (J / ma) * h.nx; A.vel.z += (J / ma) * h.nz;
        B.vel.x -= (J / mb) * h.nx; B.vel.z -= (J / mb) * h.nz;
        // cops are trained drivers: their own bumps cost them far less
        const copPile = A.kind === "police" && B.kind === "police" ? 0.25 : 1;
        const youHit = driving && (A === car || B === car);
        damageVehicle(A, crashDmg(-vn, massRatio(mb, ma)) * copPile * (A.kind === "police" ? 0.7 : 1), h.cx, h.cz, youHit);
        damageVehicle(B, crashDmg(-vn, massRatio(ma, mb)) * copPile * (B.kind === "police" ? 0.7 : 1), h.cx, h.cz, youHit);
        if (A.isBike && -vn > (plough ? KNOCK_OFF : 6)) A.bail = true;
        if (B.isBike && -vn > (plough ? KNOCK_OFF : 6)) B.bail = true;
        if (-vn > 3 && driving && (A === car || B === car) && (A.kind === "police" || B.kind === "police"))
          crime("ramcop");
        if (-vn > 5)
          for (let i = 0; i < 8; i++)
            spawnP(h.cx, 0.7, h.cz, rr(-4, 4), rr(1.5, 4), rr(-4, 4), rr(0.15, 0.4), 0.45, i % 3 ? 0x9aa0aa : 0xffb347);
      }
    }
  for (const v of vehicles) if (v.kind === "police" || v.army) guardShore(v);
  updateParts(dt);
  stepWaterFx(dt);
  return { dt, now, drifting };
}
