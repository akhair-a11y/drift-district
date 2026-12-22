// per-frame people: on-foot movement, jumps/falls, riding roofs, doors, poses
import * as THREE from "three";
import { DEFAULT_BINDS, keyLabel } from "../config.js";
import { ui } from "./ctx.js";
import { camera } from "./00-scene.js";
import { landHeightAt } from "./02-city-build.js";
import { terrainAt } from "./terrain.js";
import { car, vehicles } from "./04-vehicles.js";
import { bendKnees, cV, chars, nearestVehicle, player, pushFromVehicles, pushWorld, session, standOn, updateSeq, vehicleTopAt } from "./05-player.js";
import { keys, modeIdx } from "./06-skids-input.js";
import { ATK, BLOCK_L, BLOCK_R, GUARD_L, GUARD_R, _aL, _aR, attackPose, attackTwist, easeIO, lerp4 } from "./08-peds.js";
import { nearestTraffic } from "./09-carjack.js";
import { simNow } from "./10-damage-explosions.js";
import { overlayT } from "./14-law-loop.js";
import { poseAir, poseTumble, updateAir, updateTumble } from "./16-onfoot-falls.js";
import { nearStyleRing } from "./17-garage-style.js";
import { gunOpen, nearGunRing } from "./gunshop.js";
import { regHint } from "./car-register.js";
import { ownedHint } from "./owned-cars.js";   // 35.3
import { lockerHint } from "./locker.js";   // 36.3
import { safeHomeHint } from "./safe-homes.js";   // 34.x the motel room and the apartments
import { atmHint } from "./atm-live.js";   // 33.3 the ATMs
import { arenaPrompt, hold as wrHold, match as wrMatch, stepHold } from "./38-wrestling.js";
import { WI, _aimPt, aimPoint, curW, findAuto, godOn, gunGroup, gunModels, isThreat, pl } from "./18-combat-core.js";
import { friendRideNear, rideVehicle, riding, seatLocal, updateRide } from "./25-passengers.js";
import { DB, clampDriver, driverTwist, latAccel, leanOut, leanStep, leanTarget, yawIn } from "./driveby.js";
import { RA, twistSeated } from "./ride-aim.js";
import { raceCam, raceHint } from "./26-race-core.js";
import { actHint } from "./activity.js";
import { liftPrompt, nearLift } from "./lifts.js";
import { TO } from "./27-race-track.js";
import { gaitAdvance, poseGait } from "./gait.js";
import { STANCE, posePlayerStance, sprintStand, stanceDrop, stanceLow, stanceSpeed, stepLean, stepStance } from "./stance.js";
import { selectWeapon, swapArms } from "./20-weapons.js";
import { GRIP, aimGunHand, gripPoint, protract, supportHand, oneHandAim } from "./gun-hold.js";
import { FRONT_SHIFT, GETUP, poseFlail, poseGetup } from "./falls.js";
import { applyAttackBody, applySway, attackBody, newSway, stepSway } from "./melee-feel.js";
const _ab = { lean: 0, drop: 0, lunge: 0, roll: 0 };
import { findLedge, poseClimb, startClimb, updateClimb } from "./climb.js";
import { camShake, set_camShake } from "./10-damage-explosions.js";
import { moveYaw } from "./move-yaw.js";
import { dropPrompt, pickingUp } from "./weapon-drop.js";
import { batArms } from "./bat-hold.js";
import { swapping } from "./holsters.js";
import { poseSwim, swimStep } from "./swim.js";
import { airHop, aimYaw, canopyTurn, carry, clampArc, handling, isOneHanded, skyGun } from "./handed.js";
import { poseAxe } from "./axe.js";

// stage 14.1: the player's gait (planted feet, leg IK), turn rate for on-the-spot shuffles, the landing dip
const GAIT = { p: 0, k: 0, walkT: 0, ve: 0, prevH: 0, turn: 0 };
const LAND = { t: 9, amt: 0, heavy: 0 };
// stage 14.4 landing tiers: a hop barely bends the knees; a drop of a few metres (5.5+ m/s) is a heavy landing:
// a deeper crouch, arms out for balance, a short shake and half a second of slower feet. Harder ones knock you down (16).
export function landDip(impact) {
  LAND.heavy = Math.min(1, Math.max(0, (impact - 5.5) / 5.5));
  LAND.amt = Math.min(0.17 + 0.09 * LAND.heavy, Math.max(0.025, impact * 0.012 + 0.06 * LAND.heavy)); LAND.t = 0;
  if (LAND.heavy > 0) set_camShake(Math.max(camShake, 0.04 + 0.08 * LAND.heavy));
}
export const landState = LAND;
const landLag = () => (LAND.heavy > 0 && LAND.t < 0.55 ? 1 - 0.6 * LAND.heavy * (1 - LAND.t / 0.55) : 1);
export const gaitState = GAIT;
const _ca = new THREE.Vector3();
const HOLD = { aim: 0, carry: 0, rel: 0, low: 0 }, _lr = new THREE.Vector3(), _rp = new THREE.Vector3(), _ra = new THREE.Vector3(), _rb = new THREE.Vector3(), _gp = new THREE.Vector3(), _qId = new THREE.Quaternion();
export const holdState = HOLD;
const BLEND = { rig: null, joints: null, mode: "", t: 1, from: [], last: [], fromY: 0.94, lastY: 0.94 };
// stage 13.3: a door swings on a damped spring: it opens with a little swing past and shuts with a small bounce
export function stepDoor(d, dt) {
  const hdt = Math.min(dt, 1 / 30);
  d.vel = (d.vel || 0) + ((d.target - d.open) * 95 - (d.vel || 0) * 12.5) * hdt;
  d.open += d.vel * hdt;
  if (d.open < 0) { d.open = 0; d.vel = d.vel < -0.6 ? -d.vel * 0.25 : 0; }   // shut: bounce off the frame, once
  if (d.open > 1.08) { d.open = 1.08; d.vel = 0; }
  d.pivot.rotation.y = -d.side * d.open * 1.15;
}
// P4: drive-bys. Behind the wheel (one-handed guns only) the aim comes from the car; riding with a friend it comes
// from the passenger turn (ride-aim.js). Either way the lean spring (driveby.js) takes you out of your window.
const _dbV = new THREE.Vector3();
function stepDriveAim(dt) {
  const w = curW();
  if (session.mode === "drive" && player.attached && car && !car.isHeli) {
    const aiming = !w.melee && isOneHanded(w) && pl.aimT > 0 && overlayT <= 0;
    DB.on = true; DB.bike = !!car.isBike;
    DB.seat = car.isBike ? 0 : car.doors && car.doors[0] ? car.doors[0].side : 1;
    if (aiming) {
      aimPoint(_aimPt);
      const raw = yawIn(car.pos, car.heading, _aimPt), y = DB.bike ? raw : clampDriver(raw, DB.seat);
      DB.at.copy(_aimPt);
      if (y !== raw) {   // past the arc (straight back): point at its edge instead
        const h = car.heading + y, d = Math.max(4, Math.hypot(_aimPt.x - car.pos.x, _aimPt.z - car.pos.z));
        DB.at.set(car.pos.x + Math.sin(h) * d, _aimPt.y, car.pos.z + Math.cos(h) * d);
      }
      DB.yaw = y;
      (pl.aimAt ||= new THREE.Vector3()).copy(DB.at);
      pl.aimYaw = y;
      pl.aimPitch = Math.atan2(DB.at.y - (car.pos.y + (car.bodyY || 0) + 1.0), Math.max(1, Math.hypot(DB.at.x - car.pos.x, DB.at.z - car.pos.z)));
    }
    DB.w += ((aiming ? 1 : 0) - DB.w) * Math.min(1, dt * handling(w).aimIn);
    leanStep(DB, leanTarget(aiming, DB.yaw, DB.seat, DB.bike), latAccel(DB, car.vel, car.heading, dt), dt);
  } else if (riding && !riding.deck && !riding.board && rideVehicle()) {
    const v = rideVehicle(), aiming = !w.melee && pl.aimT > 0 && RA.w > 0.3;
    seatLocal(v, riding.seat, _dbV);
    DB.on = true; DB.bike = false; DB.seat = v.isBike ? 0 : Math.sign(_dbV.x) || 1;
    DB.yaw = RA.yaw; DB.w = RA.w;
    leanStep(DB, leanTarget(aiming, RA.yaw, DB.seat, false), latAccel(DB, v.vel, v.heading, dt), dt);
  } else {
    DB.on = false; DB.w = 0; DB.l = 0; DB.v = 0; DB.vx = DB.vz = null;
  }
}
export function stepPeople(dt, now) {
  /* --- people + doors --- */
  if (session.mode !== "foot" || player.air || player.down > 0 || riding) pl.onObj = null;
  if (session.mode === "enter") {
    chars.forEach((ch) => updateSeq(ch, dt));
    if (chars.every((ch) => ch.seq.phase === "seated")) session.mode = "drive";
  } else if (session.mode === "exit") {
    chars.forEach((ch) => updateSeq(ch, dt));
    if (chars.every((ch) => ch.seq.phase === "idle")) session.mode = "foot";
  } else if (session.mode === "foot" && player.climb) {
    // stage 14.5: climbing (climb.js moves the body along the path); no aiming with your hands on a wall
    if (updateClimb(player, dt)) { pushWorld(player, 0.35); landDip(player.vel.lengthSq() > 0 ? 3 : 1.5); }
    player.animSpeed = 0; pl.aimT = 0; pl.onObj = null;
  } else if (session.mode === "foot" && player.tumble) {
    updateTumble(dt);                   // bailed out of something fast: rolling along the road
    player.animSpeed = 0; player.vel.set(0, 0, 0);
  } else if (session.mode === "foot" && player.down > 0) {
    // knocked flat: slide, lie there, then get back up
    player.down -= dt;
    player.dvel.y -= 22 * dt;
    player.pos.addScaledVector(player.dvel, dt);
    const gD = Math.max(0, landHeightAt(player.pos.x, player.pos.z, player.pos.y), player.dvel.y <= 0 ? vehicleTopAt(player.pos.x, player.pos.z, player.pos.y) : 0);
    if (player.pos.y <= gD) {
      player.pos.y = gD; player.dvel.y = 0;
      const fr = Math.hypot(player.dvel.x, player.dvel.z) > 6 ? 2.2 : 6;   // fast: you roll and slide a long way
      player.dvel.x *= Math.exp(-fr * dt); player.dvel.z *= Math.exp(-fr * dt);
    }
    if (player.down >= GETUP) {
      // falling and lying there (the rig tilts flat; poseFlail throws the arms about on the way down)
      player.getup = null;
      const lying = player.down < 2.6;
      player.tilt += ((lying ? -(player.lieSign || 1) * Math.PI / 2 : 0) - player.tilt) * Math.min(1, 10 * dt);
    } else {
      // stage 14.4: getting up for real (falls.js): sit up / push up, tuck the feet in, stand. The rig stands upright
      // from here and the body is laid out over the feet, starting from exactly where lying left it.
      if (player.getup == null) player.getupBack = (player.lieSign || 1) === 1;
      player.getup = 1 - player.down / GETUP;
      player.tilt = 0;
      player.dvel.x *= Math.exp(-14 * dt); player.dvel.z *= Math.exp(-14 * dt);
    }
    player.animSpeed = 0; player.vel.set(0, 0, 0);
    const kx = player.pos.x, kz = player.pos.z;
    pushWorld(player, 0.35);
    const ox = player.pos.x - kx, oz = player.pos.z - kz, on = Math.hypot(ox, oz);
    if (on > 1e-4) {
      // a wall stopped the slide: the speed into it is gone (it used to keep pushing in every frame), and the ground is
      // looked up again where the wall left you, so you don't sink into a low box the wall pushed you back over (QA round 3)
      const vn = (player.dvel.x * ox + player.dvel.z * oz) / on;
      if (vn < 0) { player.dvel.x -= (vn * ox) / on; player.dvel.z -= (vn * oz) / on; }
      const gW = landHeightAt(player.pos.x, player.pos.z, player.pos.y);
      if (player.pos.y < gW) { player.pos.y = gW; if (player.dvel.y < 0) player.dvel.y = 0; }
    }
    if (player.down <= 0) {
      // a front get-up ends with the feet where the knees were
      if (player.getup != null && !player.getupBack) { player.pos.x += Math.sin(player.heading) * FRONT_SHIFT; player.pos.z += Math.cos(player.heading) * FRONT_SHIFT; pushWorld(player, 0.35); }
      player.down = 0; player.tilt = 0; player.lieSign = 1; player.getup = null;
    }
  } else if (session.mode === "foot" && stepHold(dt)) {
    // scripted ring move (climbing through the ropes)
  } else if (session.mode === "foot" && riding) {
    updateRide(dt);
  } else if (session.mode === "foot" && overlayT <= 0 && swimStep(dt)) {
    // stage 28: in deep water you swim, dive and come up (swim.js)
  } else if (session.mode === "foot" && player.air && overlayT <= 0) {
    const vy0 = player.air.vy;
    // stage 14.5: a jump that meets a ledge within reach catches it and climbs on
    const A = player.air;
    if (A.jump && A.t > 0.08 && overlayT <= 0) {
      const hs = Math.hypot(A.vx, A.vz), into = keys.f || hs > 1;
      const L = into ? findLedge(player.pos, player.heading, hs, true) : null;
      if (L && L.D < 0.5 && L.H > 0.3 && L.H < 2.05) { player.air = null; startClimb(player, L, hs); }
    }
    // stage 14.6: aiming a one-handed gun skydiving (14.8: freefall too): the aim point is where the arm goes; you fly on
    // stage 14.8: aiming in a jump or a drop: you stay upright and turn to the aim, as on the ground
    const hopAim = !!player.air && airHop(player.air) && pl.aimT > 0 && !curW().melee;
    if (player.air) player.air.aim = hopAim;
    if (player.air && (hopAim || (skyGun(player.air) && pl.aimT > 0 && isOneHanded(curW())))) {
      aimPoint(_aimPt);
      (pl.aimAt ||= new THREE.Vector3()).copy(_aimPt);
      pl.aimPitch = Math.atan2(_aimPt.y - (player.pos.y + 1.42), Math.max(1, Math.hypot(_aimPt.x - player.pos.x, _aimPt.z - player.pos.z)));
      pl.aimYaw = hopAim ? 0 : aimYaw(player.pos, player.heading, _aimPt);
      if (hopAim) {
        let dh = Math.atan2(_aimPt.x - player.pos.x, _aimPt.z - player.pos.z) - player.heading;
        while (dh > Math.PI) dh -= Math.PI * 2;
        while (dh < -Math.PI) dh += Math.PI * 2;
        player.heading += dh * Math.min(1, 16 * dt);
      }
    } else pl.aimYaw = 0;
    if (player.air) updateAir(dt);
    if (!player.air && !player.tumble && player.down <= 0) landDip(-vy0);   // a plain landing: knees take it
  } else if (session.mode === "foot" && overlayT <= 0) {
    // riding on a car roof: move (and turn) with it
    if (pl.onObj) {
      const o = pl.onObj;
      let dh = o.heading - pl.onH;
      while (dh > Math.PI) dh -= Math.PI * 2;
      while (dh < -Math.PI) dh += Math.PI * 2;
      const rx = player.pos.x - pl.onX, rz = player.pos.z - pl.onZ, cc = Math.cos(dh), ss = Math.sin(dh);
      player.pos.x = o.pos.x + rx * cc + rz * ss; player.pos.z = o.pos.z - rx * ss + rz * cc;
      player.heading += dh;
    }
    // player: camera-relative movement (GTA style)
    const cyaw = moveYaw(player.pos);
    const ix = (keys.r ? 1 : 0) - (keys.l ? 1 : 0);
    const iz = (keys.f ? 1 : 0) - (keys.b ? 1 : 0);
    cV.set(0, 0, 0);
    if (ix || iz) {
      const cy = Math.cos(cyaw), sy = Math.sin(cyaw);
      // SHIFT sprints (stamina permitting); not while aiming, blocking or mid-punch
      sprintStand(dt, true, keys.nitro);   // P2: holding SHIFT from a crouch gets you up and running
      pl.sprint = keys.nitro && pl.stam > 0.02 && !pl.block && !pl.atk && pl.aimT <= 0 && !(pl.stamOut > 0) && !stanceLow();
      // stage 14.6: two-handed guns are heavier to run with and slower to walk with while aiming
      // stage 14.8: and heavier weapons slow you a tiny bit, walking or running
      const hd = handling(curW()), base = (pl.sprint ? (godOn() ? 13.05 : 8.7) * hd.sprint : 5.3 * (pl.aimT > 0 ? hd.aimWalk : 1)) * carry(curW()) * landLag() * stanceSpeed();
      cV.set(sy * iz - cy * ix, 0, cy * iz + sy * ix).normalize().multiplyScalar(base * (pl.block ? 0.35 : pl.atk ? 0.3 : pl.guardT > 0 && curW().melee && !pl.sprint ? 0.75 : 1));
    } else { pl.sprint = false; sprintStand(dt, false, false); }
    // quick to start, quicker to stop, a hard brake when you turn back, a softer build into a sprint
    {
      const vl = player.vel.length(), tl = cV.length();
      const rate = tl < 0.01 ? 13 : player.vel.dot(cV) < 0 ? 15 : tl > 6 && vl > 4 ? 5.5 : 10;
      player.vel.lerp(cV, 1 - Math.exp(-rate * dt));
    }
    const psp = player.vel.length();
    if (psp > 0.15) {
      const pX = player.pos.x, pZ = player.pos.z;
      player.pos.addScaledVector(player.vel, dt);
      if (pl.aimT <= 0 && !pl.atk && !pl.block && !(pl.guardT > 0 && curW().melee && pl.lockFace)) {   // face where you're going (while aiming you strafe instead)
        const tgtH = Math.atan2(player.vel.x, player.vel.z);
        let dh = tgtH - player.heading;
        while (dh > Math.PI) dh -= Math.PI * 2;
        while (dh < -Math.PI) dh += Math.PI * 2;
        // turn toward where you're going, but at a body's pace: quick when slow, wider at a sprint
        const maxR = THREE.MathUtils.lerp(16, 7.5, Math.min(1, psp / 8.7)) * dt;
        player.heading += THREE.MathUtils.clamp(dh * Math.min(1, 14 * dt), -maxR, maxR);
      }
      const gP = Math.max(landHeightAt(player.pos.x, player.pos.z, player.pos.y), vehicleTopAt(player.pos.x, player.pos.z, player.pos.y));
      if (gP - player.pos.y > 0.9) { player.pos.x = pX; player.pos.z = pZ; }
      else if (player.pos.y - gP > 1.0)   // walked off a roof
        player.air = { vx: player.vel.x, vz: player.vel.z, vy: 0, chute: false, t: 0.4, hbPrev: true, openT: 0, noChute: player.pos.y - gP < 25, walkOff: true };
      else player.pos.y = gP;
    }
    player.animSpeed = psp;
    // dodge burst + knockback from a punch
    if (pl.dodgeT > 0 || pl.kbx || pl.kbz) {
      const k = pl.dodgeT > 0 ? Math.sin((pl.dodgeT / 0.38) * Math.PI * 0.5) : 0;
      player.pos.x += (pl.dvx * k + pl.kbx) * dt; player.pos.z += (pl.dvz * k + pl.kbz) * dt;
      const kd = Math.exp(-8 * dt); pl.kbx *= kd; pl.kbz *= kd;
      if (Math.abs(pl.kbx) + Math.abs(pl.kbz) < 0.05) pl.kbx = pl.kbz = 0;
    }
    // squared up with fists: keep facing the nearest brawler while blocking or between swings
    pl.lockFace = false; pl.faceTgt = null;
    if (curW().melee && ui.cfgRef.current.autoAim && (pl.block || pl.guardT > 0) && !pl.atk) {
      const t = findAuto(4, true);
      if (t && isThreat(t.ped)) {
        pl.lockFace = true; pl.faceTgt = t;
        let dh = Math.atan2(t.pos.x - player.pos.x, t.pos.z - player.pos.z) - player.heading;
        while (dh > Math.PI) dh -= Math.PI * 2;
        while (dh < -Math.PI) dh += Math.PI * 2;
        player.heading += dh * Math.min(1, 8 * dt);
      }
    }
    if (pl.aimT > 0) {   // turn to the aim point
      aimPoint(_aimPt);
      (pl.aimAt ||= new THREE.Vector3()).copy(_aimPt);
      pl.aimPitch = Math.atan2(_aimPt.y - (player.pos.y + 1.42 - stanceDrop()), Math.max(1, Math.hypot(_aimPt.x - player.pos.x, _aimPt.z - player.pos.z)));
      let dh = Math.atan2(_aimPt.x - player.pos.x, _aimPt.z - player.pos.z) - player.heading;
      while (dh > Math.PI) dh -= Math.PI * 2;
      while (dh < -Math.PI) dh += Math.PI * 2;
      player.heading += dh * Math.min(1, 16 * dt);
    }
    pushWorld(player, 0.35);
    pushFromVehicles(player);
    { const tH = terrainAt(player.pos.x, player.pos.z); if (player.pos.y < tH - 0.25) player.pos.y = tH; }   // under a hill (27.3): up onto it
    // still on something? a car that drives out from under you drops you off
    {
      const gL = landHeightAt(player.pos.x, player.pos.z, player.pos.y), gV = vehicleTopAt(player.pos.x, player.pos.z, player.pos.y);
      if (gV > gL && gV > player.pos.y - 0.5) {
        player.pos.y = gV;
        const o = standOn; pl.onObj = o; pl.onX = o.pos.x; pl.onZ = o.pos.z; pl.onH = o.heading;
      } else {
        const was = pl.onObj;
        pl.onObj = null;
        if (player.pos.y - gL > 0.45 && !player.air) {
          const cv = was && was.vel ? was.vel : null;
          player.air = { vx: player.vel.x + (cv ? cv.x * 0.6 : 0), vz: player.vel.z + (cv ? cv.z * 0.6 : 0), vy: 0, chute: false, t: 0.4, hbPrev: true, openT: 0, noChute: true, jump: true };
        }
      }
    }
  } else if (session.mode === "foot") player.animSpeed = 0;
  // P2 stance (crouch / prone) and the body's lean from speeding up, stopping and turning (stance.js)
  stepDriveAim(dt);
  stepStance(dt, !!riding || overlayT > 0 || !!player.attached || !!wrHold || !!wrMatch, !!pl.atk);   // wrestling, shops, riding: stand
  if (session.mode === "foot") stepLean(dt, player.vel, player.heading, pl.aimT > 0);
  // door hinges ease toward their targets; a battered door hangs loose and flaps
  for (const v of vehicles)
    for (let k = 0; k < v.doors.length; k++) {
      const d = v.doors[k];
      if (d.loose && k > 0) d.target = 0.22 + 0.12 * Math.sin(now * 5 + k) * Math.min(1, v.vel.length() / 8);
      stepDoor(d, dt);
    }
  // pose every character: world sync + walk cycle / seated blend
  for (const ch of chars) {
    if (ch === player) ch.rig.hips.position.z = 0;   // only the get-up moves the hips off the feet line
    if (!ch.attached) {
      ch.rig.g.position.copy(ch.pos);
      if (ch.tilt) ch.rig.g.position.y += 0.13 * Math.min(1, Math.abs(ch.tilt) / 1.5);
      ch.rig.g.rotation.set(ch.tilt || 0, ch.heading, 0, "YXZ");
    }
    ch.walkT += ch.animSpeed * (ch.animSpeed > 6.5 ? 2.25 : 3.1) * dt;   // sprint: longer strides, not just faster
    const amp = Math.min(ch.animSpeed / 4.6, 1) * 0.62 * (1 - ch.seat) * (ch.animSpeed > 6.5 ? 1.4 : 1);
    const sw = Math.sin(ch.walkT);
    // seated pose depends on the vehicle (astride a bike: knees bent, hands on the bars)
    const pose = ch.attached && ch.veh && ch.veh.pose;
    // in a car the seat may be reclined (seat-fit.js) so the head stays under the roof; legs, arms and head keep their angle
    const rec = pose ? 0 : ch.seatRec || 0;
    const pLeg = (pose ? pose.leg : ch.seatLeg ?? 1.5) - rec, pa = (pose ? pose.arm : 0.7) - rec, ph = pose ? pose.hipY : 0.42, pn = pose ? pose.lean : -rec;
    const sprawl = ch.tilt ? Math.abs(ch.tilt) / 1.57 : 0;
    const prone = ch === player && session.mode === "foot" && player.down > 0 && ch.tilt > 0;   // face down: arms flat past the head, not into the road
    const sprArm = prone ? 3.05 : 2.4, sprEl = prone ? 0.1 : 0.52;
    ch.rig.legL.rotation.x = sw * amp - pLeg * ch.seat;
    ch.rig.legR.rotation.x = -sw * amp - pLeg * ch.seat;
    ch.rig.armL.rotation.x = -sw * amp * 0.75 - pa * ch.seat - sprawl * sprArm;
    ch.rig.armR.rotation.x =
      sw * amp * 0.75 - pa * ch.seat - 1.15 * ch.reach - sprawl * sprArm; // reaching for the handle
    bendKnees(ch.rig, ch.walkT, amp, ch.attached || ch.seat > 0.01 || !!ch.tilt || (ch === player && !!(player.air || player.tumble)));
    ch.rig.hips.rotation.x = ch.lean + pn * ch.seat;      // bend through the frame
    ch.rig.headG.rotation.x = ch.lean * 0.7 + rec * 0.7 * ch.seat;   // duck the head; eyes forward when reclined
    ch.rig.hips.position.y =
      THREE.MathUtils.lerp(0.94, ph, ch.seat) +
      Math.abs(Math.cos(ch.walkT)) * 0.05 * amp;
    // elbows: a natural bend while walking, more when running, hands on the wheel when seated
    const ebase = -0.22 - (ch.animSpeed > 4.5 ? 0.75 : 0) - 0.5 * ch.seat - sprawl * (sprEl - 0.22);
    ch.rig.foreL.rotation.set(ebase, 0, 0); ch.rig.foreR.rotation.set(ebase, 0, 0);
    ch.rig.armL.rotation.y = 0; ch.rig.armR.rotation.y = 0;
    ch.rig.armL.rotation.z = 0.05; ch.rig.armR.rotation.z = -0.05;
    ch.rig.hips.rotation.y = 0; ch.rig.hips.rotation.z = 0; ch.rig.headG.rotation.y = 0; ch.rig.headG.rotation.z = 0;
    if (ch.attached && ch.veh && ch.veh.isBike && ch.seat > 0.5) {   // stage 13.3: a rider hangs off into the turn, head kept level
      ch.rig.hips.rotation.z = (ch.veh.roll || 0) * 0.3;
      ch.rig.headG.rotation.z = -(ch.veh.roll || 0) * 0.55;
    }
    let gaitOn = false;
    ch.rig.legL.rotation.z = 0; ch.rig.legR.rotation.z = 0; ch.rig.legL.rotation.y = 0; ch.rig.legR.rotation.y = 0;
    if (ch === player && session.mode === "foot" && !ch.attached && !ch.tilt && !player.air && !player.tumble && !player.climb && player.down <= 0 && ch.seat < 0.01) {
      // planted feet: the stance foot stays put while the body passes over it (gait.js)
      let dh = player.heading - GAIT.prevH;
      while (dh > Math.PI) dh -= Math.PI * 2;
      while (dh < -Math.PI) dh += Math.PI * 2;
      GAIT.prevH = player.heading;
      GAIT.turn += ((dt > 0 ? dh / dt : 0) - GAIT.turn) * Math.min(1, 12 * dt);
      const hh = player.heading, vx = player.vel.x, vz = player.vel.z;
      const lx = vx * Math.cos(hh) - vz * Math.sin(hh), lz = vx * Math.sin(hh) + vz * Math.cos(hh);
      const v = Math.hypot(lx, lz);
      const g = gaitAdvance(GAIT, ch.animSpeed, dt, GAIT.turn);
      ch.walkT = GAIT.walkT;
      LAND.t += dt;
      const dip = (LAND.t < 0.07 ? LAND.amt * (LAND.t / 0.07) : LAND.amt * Math.exp(-(LAND.t - 0.07) * 8.5)) + 0.34 * STANCE.c * (1 - STANCE.p);   // + crouch
      ch.rig.hips.position.y = poseGait(ch.rig, GAIT, g, v > 0.05 ? lx : 0, v > 0.05 ? lz : 1, v, dip, pl.aimT > 0 ? 1 : 0);   // aiming: chest and head steady
      gaitOn = true;
    } else GAIT.prevH = player.heading;
    const getting = ch === player && session.mode === "foot" && player.down > 0 && player.getup != null;
    const climbing = ch === player && session.mode === "foot" && !!player.climb;
    if (ch === player && !ch.attached && !ch.tilt && !player.air && !getting && !climbing) { posePlayer(ch); idleLife(ch); landBrace(ch); }
    if (gaitOn) {   // leaning the upper body (sprint, guard, aiming) mustn't drag the planted feet with it
      ch.rig.legL.rotation.x -= ch.rig.hips.rotation.x; ch.rig.legR.rotation.x -= ch.rig.hips.rotation.x;
    }
    if (ch === player) posePlayerStance(ch, dt, gaitOn, pl.aimT > 0, session.mode === "foot" && !ch.attached && !ch.tilt && !player.air && !player.tumble && player.down <= 0);
    if (ch === player && player.air) poseAir(ch);
    if (ch === player && player.tumble) poseTumble(ch);
    if (getting) poseGetup(ch.rig, player.getup, player.getupBack);
    if (climbing) poseClimb(ch.rig, player.climb.L.kind, player.climb.u || 0, player.climb.zW ?? player.climb.L.D, player.climb.yT ?? player.climb.L.H, dt, player.climb.L.depth);
    else if (ch === player && session.mode === "foot" && player.down > GETUP && !player.tumble && player.downDur) {
      const k = (player.downDur - player.down) / 0.55;   // knocked off your feet: arms fly, knees give, then sprawl
      if (k < 1) poseFlail(ch.rig, k, simNow, 1 - Math.min(1, Math.abs(ch.tilt) / 1.5));   // gone once you hit the ground
    }
    if (ch === player && riding && !riding.deck && !riding.board) twistSeated(ch.rig, RA.twist, RA.yaw, RA.w);   // P5: a passenger turns in the seat to aim
    if (ch === player && DB.on && ch.attached && !DB.bike) driverTwist(ch.rig, DB.yaw, DB.w);   // P4: the driver's shoulders turn a little
    if (ch === player) leanOut(ch.rig, DB.on ? DB.l : 0, DB.bike);   // P4: leaning out of the window (else: back in the seat)
    if (ch === player) blendPose(ch, dt);
    if (ch === player && player.swim) poseSwim(ch, dt);   // stage 28: swimming or treading water (swim.js)
  }
  // a heavy landing: arms out for balance, chest over the knees, then back up (legs are kept planted by the gait fix)
  function landBrace(ch) {
    if (!(LAND.heavy > 0) || LAND.t > 0.5 || pl.aimT > 0) return;
    const r = ch.rig, e = LAND.heavy * Math.sin(Math.PI * Math.min(1, LAND.t / 0.5));
    r.hips.rotation.x += 0.32 * e; r.headG.rotation.x -= 0.2 * e;
    if (!curW().melee || !(pl.atk || pl.block)) { r.armL.rotation.x -= 0.5 * e; r.armR.rotation.x -= 0.5 * e; r.armL.rotation.z -= 0.55 * e; r.armR.rotation.z += 0.55 * e; }
  }
  // standing still: the captured idle (gait.js) breathes and shifts the weight; this adds a glance around now and then
  function idleLife(ch) {
    const w = curW(), busy = pl.aimT > 0 || pl.reloadT > 0 || pl.atk || pl.block || pl.guardT > 0 || pl.dodgeT > 0;
    const still = 1 - Math.min(1, ch.animSpeed / 0.8);
    if (still <= 0 || busy) return;
    const r = ch.rig, br = Math.sin(simNow * 1.65);
    r.headG.rotation.y += Math.sin(simNow * 0.29) * Math.sin(simNow * 0.11) * 0.22 * still;
    if (w.melee) { r.armL.rotation.z += (0.03 + br * 0.012) * still; r.armR.rotation.z -= (0.03 + br * 0.012) * still; }
  }
  // smooth changes between poses (raising a gun, a guard, reloading, a jump, a landing): for 0.2 s the limbs blend
  // from where they were to the new pose instead of snapping. Walk cycles, recoil and punches inside a pose stay crisp.
  function blendPose(ch, dt) {
    const r = ch.rig;
    if (!r.shinL) return;
    const mode = ch.attached ? "seat" : player.climb ? "climb" : player.tumble ? "tumble" : player.air ? (player.air.chute ? "chute" : player.air.jump ? "jump" : "fall") :
      pl.dodgeT > 0 ? "dodge" : pl.reloadT > 0 ? "reload" : pl.aimT > 0 ? "aim" : pl.block ? "block" : pl.atk || pl.guardT > 0 ? "guard" : "free" + curW().id;
    if (BLEND.rig !== r) { BLEND.rig = r; BLEND.joints = [r.armL, r.armR, r.foreL, r.foreR, r.legL, r.legR, r.shinL, r.shinR, r.hips, r.headG]; BLEND.mode = mode; BLEND.t = 1; BLEND.last.length = 0; }
    const J = BLEND.joints;
    if (mode !== BLEND.mode) {
      if (BLEND.mode !== "seat" && mode !== "seat" && BLEND.last.length) { BLEND.from = BLEND.last.slice(); BLEND.fromY = BLEND.lastY; BLEND.t = 0; }
      BLEND.keepY = BLEND.mode === "jump" || BLEND.mode === "fall";   // landing: the knees' dip shows at once
      BLEND.mode = mode;
    }
    if (BLEND.t < 1 && mode !== "seat") {
      BLEND.t = Math.min(1, BLEND.t + dt / (mode === "climb" && /^(vault|hop|stride)$/.test(player.climb.L.kind) ? 0.1 : 0.2));   // a vault is quick: the hands get to the top in time
      const k = easeIO(BLEND.t), F = BLEND.from;
      for (let i = 0; i < J.length; i++) {
        const o = J[i].rotation;
        o.x = F[i * 3] + (o.x - F[i * 3]) * k; o.y = F[i * 3 + 1] + (o.y - F[i * 3 + 1]) * k; o.z = F[i * 3 + 2] + (o.z - F[i * 3 + 2]) * k;
      }
      if (!BLEND.keepY) r.hips.position.y = BLEND.fromY + (r.hips.position.y - BLEND.fromY) * k;
    }
    holdGun(ch, dt, mode);
    swapArms(ch.rig, dt);   // R15: putting a gun away and taking one out (holsters.js)
    const L = BLEND.last; L.length = 0;
    for (const j of J) L.push(j.rotation.x, j.rotation.y, j.rotation.z);
    BLEND.lastY = r.hips.position.y;
  }
  // stage 14.6: one-handed under the canopy: the shoulders turn toward the aim (handed.js canopyTurn), the gun arm reaches
  // the rest of the way; the arm only swings round so far (aim behind you and it stops at the edge)
  function canopyAim(r, w, at, yaw, kick, wt) {
    const lim = clampArc(yaw), turn = player.air && player.air.chute ? canopyTurn(lim) * wt : 0;   // lying on the air in freefall the shoulders don't twist
    r.hips.rotation.y += turn; r.headG.rotation.y += Math.max(-0.6, Math.min(0.6, (lim - turn) * 0.5)) * wt;
    if (lim !== yaw) {   // past the edge: point at the edge instead
      const h = player.heading + lim, d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
      _ca.set(player.pos.x + Math.sin(h) * d, at.y, player.pos.z + Math.cos(h) * d); at = _ca;
    }
    oneHandAim(r, gunGroup, w, at, kick, wt);
  }
  // stage 14.3: the wrist puts the barrel on the aim point and the other hand goes onto the grip / foregrip (gun-hold.js)
  function holdGun(ch, dt, mode) {
    const r = ch.rig, w = curW(), model = gunModels[pl.wi];
    // P4: behind the wheel: the gun hand goes out of the window (or across the car), the other stays on the wheel
    if (DB.on && ch.attached && session.mode === "drive") {
      HOLD.aim = 0; HOLD.carry = 0; HOLD.rel = 0; HOLD.low = 0; protract(r, 0);
      if (DB.w > 0.01 && model && model.visible && gunGroup.visible) oneHandAim(r, gunGroup, w, DB.at, pl.recoil, DB.w);
      else gunGroup.quaternion.slerp(_qId, Math.min(1, dt * 12));
      return;
    }
    // R15.7 the bat in both hands: carried on the shoulder, up in the guard, the swing round level (bat-hold.js).
    // Over whatever the body pose did to the arms; picking up and stowing keep their own arms.
    if (w.id === "bat") {
      HOLD.aim = 0; HOLD.carry = 0; HOLD.rel = 0; HOLD.low = 0; protract(r, 0);
      if (ch.attached || player.down || player.tumble || player.climb || pickingUp() || swapping()) return;
      const gw = pl.block || pl.guardT > 0 || pl.atk ? 1 : 0;
      pl.batG = (pl.batG || 0) + (gw - (pl.batG || 0)) * Math.min(1, dt * 9);
      const sw = pl.atk && pl.atk.kind === "bat";
      // a level two-handed swing turns the body round, it doesn't pitch it forward: take most of the lean back out
      if (sw && session.mode === "foot" && !player.air) r.hips.rotation.x -= attackBody(ATK.bat, pl.atk.t, _ab).lean * 0.65;
      batArms(r, gunGroup, sw ? pl.atk.t : null, pl.batG, 1, ATK.bat.at, ATK.bat.dur, modeIdx === 1);
      return;
    }
    // stage 14.8: a jump or a drop holds the gun as on the ground (both hands)
    const ok = session.mode === "foot" && !w.melee && model && model.visible && gunGroup.visible && !player.down && !player.tumble && (!player.air || airHop(player.air)) && !player.climb && !ch.attached && (!ch.tilt || !!player.air);
    // P2: crouched or prone, a gun is held at the low ready (barrel forward and down) instead of hanging or carried across
    const lowOn = ok && !player.air && mode === "free" + w.id && STANCE.c > 0.3;
    // stage 14.6: under the canopy (14.8: and in freefall) the gun hand aims on its own; the other hand flies
    const canopy = session.mode === "foot" && !!model && model.visible && gunGroup.visible && skyGun(player.air) && isOneHanded(w) && !ch.attached;
    const aimOn = (ok && (mode === "aim" || (!!player.air && pl.aimT > 0 && !!pl.aimAt))) || (canopy && pl.aimT > 0 && !!pl.aimAt), carryOn = ok && w.long && (mode === "free" + w.id) && ch.animSpeed < 6.5 && !lowOn;
    HOLD.aim += ((aimOn ? 1 : 0) - HOLD.aim) * Math.min(1, dt * handling(w).aimIn);   // one-handed guns come up quicker
    if (canopy) {
      if (HOLD.aim > 0.01 && pl.aimAt) canopyAim(r, w, pl.aimAt, pl.aimYaw || 0, pl.recoil, HOLD.aim);
      else gunGroup.quaternion.slerp(_qId, Math.min(1, dt * 12));
      protract(r, 0); HOLD.carry = 0; HOLD.rel = 0; HOLD.low = 0;
      return;
    }
    HOLD.carry += ((carryOn ? 1 : 0) - HOLD.carry) * Math.min(1, dt * 10);
    HOLD.low = (HOLD.low || 0) + ((lowOn ? 1 : 0) - (HOLD.low || 0)) * Math.min(1, dt * 10);
    if (HOLD.aim > 0.01 && ok && pl.aimAt) aimGunHand(r, gunGroup, w, pl.aimAt, pl.recoil, HOLD.aim);
    else if (HOLD.low > 0.01 && ok) {
      const hh = player.heading, py = player.pos.y + (STANCE.p > 0.5 ? 0.1 : 0.35);
      _lr.set(player.pos.x + Math.sin(hh) * 10, py, player.pos.z + Math.cos(hh) * 10);
      aimGunHand(r, gunGroup, w, _lr, 0, HOLD.low);
    } else gunGroup.quaternion.slerp(_qId, Math.min(1, dt * 12));
    protract(r, w.long && ok ? HOLD.aim : 0);
    const relOn = ok && mode === "reload";
    HOLD.rel += ((relOn ? 1 : 0) - HOLD.rel) * Math.min(1, dt * 12);
    const sw = Math.max(HOLD.aim, HOLD.carry, HOLD.low), rw = HOLD.rel;
    if ((sw > 0.01 || rw > 0.01) && ok) {
      gripPoint(model, w.id, _gp);
      // pump / bolt after a shot: the hand racks the action back and forward
      if (w.pump && pl.ejectT > 0 && HOLD.aim > 0.5) {
        const u = Math.sin((1 - pl.ejectT / 0.32) * Math.PI);
        if (w.id === "shotgun") { const g = GRIP.shotgun; model.localToWorld(_rp.set(g[0], g[1] + 0.09, g[2])); _gp.lerp(_rp, u); }
        else { model.localToWorld(_rp.set(0.03, 0.12, 0.05)); _gp.lerp(_rp, u); }
      }
      if (rw > 0.01) { reloadTarget(r, model, w, _rp); _gp.lerp(_rp, rw); }
      supportHand(r, _gp, Math.max(sw, rw));
    }
  }
  // stage 14.3 reloads: the free hand works the gun (a point along a short path in gun / hip space)
  //  mag guns: pull the empty out, to the belt, the new one in, slap it home, rack the slide / bolt
  //  shotgun: belt to loading port, a shell at a time, then a pump; revolver: knock the cylinder, speed-loader in, close
  function reloadTarget(r, model, w, out) {
    const k = Math.min(1, Math.max(0, 1 - pl.reloadT / (pl.reloadLen || w.reload)));
    const belt = (v) => r.hips.localToWorld(v.set(0.17, 0.02, 0.13));
    const gun = (v, x, y, z) => model.localToWorld(v.set(x, y, z));
    const seg = (pts, k) => {   // pts: [[t, fn], ...]
      for (let i = 1; i < pts.length; i++) if (k <= pts[i][0]) {
        const u = easeIO((k - pts[i - 1][0]) / Math.max(1e-4, pts[i][0] - pts[i - 1][0]));
        pts[i - 1][1](_ra); pts[i][1](_rb); return out.copy(_ra).lerp(_rb, u);
      }
      pts[pts.length - 1][1](out); return out;
    };
    model.updateWorldMatrix(true, false); r.hips.updateWorldMatrix(true, false);
    const G = (v) => gripPoint(model, w.id, v);
    if (w.id === "shotgun") {
      const port = (v) => gun(v, 0, -0.02, -0.06), fg = (v) => gun(v, 0, -0.08, -0.02);
      const P = [[0, G]];
      for (let i = 0; i < 4; i++) P.push([0.04 + i * 0.2, belt], [0.14 + i * 0.2, port]);
      P.push([0.88, fg], [0.94, (v) => gun(v, 0, 0.01, -0.02)], [1, G]);
      return seg(P, k);
    }
    if (w.id === "revolver") return seg([[0, G], [0.12, (v) => gun(v, -0.03, -0.04, 0.03)], [0.22, (v) => gun(v, -0.03, -0.05, 0.03)], [0.45, belt],
      [0.72, (v) => gun(v, -0.05, -0.04, 0.03)], [0.85, (v) => gun(v, -0.02, -0.04, 0.03)], [1, G]], k);
    if (w.id === "rpg") return seg([[0, G], [0.3, belt], [0.55, (v) => gun(v, 0, 0.27, 0.12)], [0.7, (v) => gun(v, 0, 0.2, 0.12)], [1, G]], k);
    const well = w.id === "pistol" ? [0, 0.02, -0.13] : [0, -0.06, -0.12];
    const W = (v) => gun(v, well[0], well[1], well[2]), W2 = (v) => gun(v, well[0], well[1], well[2] - 0.06);
    const rack = w.id === "pistol" ? [0, -0.02, 0.07] : [0.04, 0.06, 0.06], R0 = (v) => gun(v, rack[0], rack[1], rack[2]), R1 = (v) => gun(v, rack[0], rack[1] + 0.08, rack[2]);
    return seg([[0, G], [0.1, W], [0.18, W2], [0.38, belt], [0.6, W2], [0.66, W], [0.7, W2], [0.78, R0], [0.86, R1], [0.9, R0], [1, G]], k);
  }
  // stage 14.2 kicks: the kicking leg chambers (knee up), snaps out at impact and comes back down; the standing knee gives a little
  function kickPose(r, a, t) {
    const up = Math.min(1, t / (a.at * 0.55)), back = Math.min(1, Math.max(0, (t - a.at - (a.dur - a.at) * 0.3) / ((a.dur - a.at) * 0.7)));
    const w = easeIO(up) * (1 - easeIO(back));
    const e = easeIO(Math.min(1, Math.max(0, (t - a.at * 0.45) / (a.at * 0.55))));
    const L = a.leg, lx = L.wind[0] + (L.hit[0] - L.wind[0]) * e, lz = L.wind[1] + (L.hit[1] - L.wind[1]) * e, ks = L.wind[2] + (L.hit[2] - L.wind[2]) * e;
    r.legR.rotation.x += (lx - r.legR.rotation.x) * w; r.legR.rotation.z += (lz - r.legR.rotation.z) * w;
    r.shinR.rotation.x += (ks - r.shinR.rotation.x) * w;
    r.shinL.rotation.x = Math.max(r.shinL.rotation.x, 0.28 * w); r.legL.rotation.x += 0.12 * w;
    r.hips.rotation.x -= (L.hit[1] ? 0.08 : 0.16) * w;          // lean back to balance
    if (L.hit[1]) r.hips.rotation.z -= 0.28 * w;                // a roundhouse tips the body away from the kick
    r.hips.position.y -= 0.03 * w;
  }
  function posePlayer(ch) {
    const r = ch.rig, w = curW();
    const setA = (arm, fore, a) => { arm.rotation.set(a[0], a[1], a[2]); fore.rotation.x = a[3]; };
    if (pl.dodgeT > 0) {   // duck and slip
      const k = Math.sin((1 - pl.dodgeT / 0.38) * Math.PI);
      r.hips.position.y -= 0.22 * k; r.hips.rotation.x += 0.3 * k;
      setA(r.armL, r.foreL, GUARD_L); setA(r.armR, r.foreR, GUARD_R);
    } else if (!w.melee && pl.reloadT > 0) {   // reload: gun tipped across the chest, other hand fetches a mag and slaps it home
      const k = 1 - pl.reloadT / w.reload;
      setA(r.armL, r.foreL, [-0.85, 0, 0.55, -1.05]);
      let a;
      if (k < 0.3) a = lerp4(_aR, [-0.75, 0, -0.35, -1.3], [-0.15, 0, -0.15, -0.5], easeIO(k / 0.3));          // to the belt
      else if (k < 0.65) a = lerp4(_aR, [-0.15, 0, -0.15, -0.5], [-0.95, 0, -0.55, -1.25], easeIO((k - 0.3) / 0.35)); // up to the gun
      else { const b = Math.sin(((k - 0.65) / 0.35) * Math.PI); a = lerp4(_aR, [-0.95, 0, -0.55, -1.25], [-1.05, 0, -0.5, -1.7], b); } // slap / rack
      setA(r.armR, r.foreR, a);
      r.headG.rotation.x += 0.35;   // eyes on the gun
    } else if (!w.melee && pl.aimT <= 0) {   // carrying: long guns across the chest, pistols at low ready
      const bob = Math.sin(ch.walkT) * Math.min(ch.animSpeed / 5, 1) * 0.06;
      if (w.long) { setA(r.armL, r.foreL, [-0.6 + bob, 0, 0.55, -1.2]); setA(r.armR, r.foreR, [-0.85 - bob, 0, -0.25, -1.35]); }
      else if (ch.animSpeed < 6.5) setA(r.armL, r.foreL, [-0.4 + bob, 0, 0.14, -0.3]);
    } else if (!w.melee && pl.aimT > 0) {
      // two-handed: gun hand out, support hand on the grip (pistols) or the foregrip (long guns)
      const kick = pl.recoil, sway = (Math.sin(ch.walkT) * Math.min(ch.animSpeed / 5, 1) * 0.035 + Math.sin(simNow * 1.3) * 0.008) * handling(w).sway;   // long guns sit steadier
      const ap = THREE.MathUtils.clamp(pl.aimPitch || 0, -1.1, 1.1);   // arms follow the aim up / down
      setA(r.armL, r.foreL, [-1.52 - kick * 0.45 + sway - ap, 0, 0.25, -kick * 0.25]);
      if (w.long) setA(r.armR, r.foreR, [-1.15 - kick * 0.3 - ap, 0, -0.55, -0.7]);
      else setA(r.armR, r.foreR, [-1.4 - kick * 0.4 - ap, 0, -0.42, -0.12]);
      r.headG.rotation.x -= ap * 0.5;
      r.hips.rotation.x -= kick * 0.1;
      r.headG.rotation.x += w.id === "sniper" ? 0.15 : 0.05;   // cheek to the stock
    } else if (w.melee && (pl.atk || pl.block || pl.guardT > 0)) {
      r.hips.position.y -= 0.06 - Math.abs(Math.sin(simNow * 6.5)) * 0.02 * (pl.atk ? 0 : 1);
      r.hips.rotation.x += 0.1;
      const GL = pl.block ? BLOCK_L : GUARD_L, GR = pl.block ? BLOCK_R : GUARD_R;
      setA(r.armL, r.foreL, GL); setA(r.armR, r.foreR, GR);
      if (!pl.atk && !pl.block) {   // breathing guard: hands work, head moves off the centre line
        r.armL.rotation.x += Math.sin(simNow * 3.1) * 0.06; r.armR.rotation.x += Math.sin(simNow * 3.1 + 1.7) * 0.06;
        r.hips.rotation.y += Math.sin(simNow * 1.7) * 0.08; r.headG.rotation.z = Math.sin(simNow * 1.7 + 0.6) * 0.06;
      }
      if (pl.atk) {
        const a = ATK[pl.atk.kind];
        const o = attackPose(_aL, a, pl.atk.t, a.side ? GR : GL);
        if (a.side) setA(r.armR, r.foreR, o); else setA(r.armL, r.foreL, o);
        r.hips.rotation.y = attackTwist(a, pl.atk.t);
        if (pl.atk.kind === "upper") { const u = Math.sin(Math.min(1, pl.atk.t / a.dur) * Math.PI); r.hips.position.y += 0.08 * u - 0.05; r.hips.rotation.x -= 0.15 * u; }
        if (a.heavy) { const u = Math.sin(Math.min(1, pl.atk.t / a.dur) * Math.PI); r.hips.rotation.x += 0.16 * u; r.hips.position.y -= 0.04 * u; }   // put the body into it
        if (a.leg) kickPose(r, a, pl.atk.t);
        applyAttackBody(r, a, pl.atk.t);   // P1 melee: coil back, lean through the hit, follow through
      }
      r.legL.rotation.x += 0.25; r.legR.rotation.x -= 0.2;   // staggered stance
    }
    // R22: taking the axe (free, in the gun store) puts it straight in your hands (it has no holster or number key)
    const axeInv = pl.inv.axe;
    if (axeInv) { if (axeInv.owned && pl.axeHad === false && (gunOpen || nearGunRing()) && w.id !== "axe") selectWeapon(WI.axe); pl.axeHad = !!axeInv.owned; }
    if (w.id === "axe") poseAxe(r, gunModels[pl.wi], pl.atk && pl.atk.kind === "axe" ? pl.atk.t : -1, simNow);   // R22: both hands on the battle axe, or on the shoulder (axe.js)
    if (pl.react > 0) {   // got hit: head snaps, body rocks (a jab less, a big shot more)
      const k = Math.sin((Math.min(pl.react, 0.42) / 0.42) * Math.PI * 0.5) * (pl.reactAmp || 1);
      if (pl.reactKind === "hook") { r.headG.rotation.y = pl.reactSide * 0.7 * k; r.hips.rotation.y += pl.reactSide * 0.3 * k; }
      else if (pl.reactKind === "upper") { r.headG.rotation.x -= 0.85 * k; r.hips.rotation.x -= 0.4 * k; }
      else if (pl.reactKind === "body") { r.hips.rotation.x += 0.45 * k; }
      else { r.headG.rotation.x -= 0.5 * k; r.hips.rotation.x -= 0.25 * k; }
    }
    stepSway(pl.sw ||= newSway(), dt); applySway(r, pl.sw);   // P1 melee: the body rocks with each hit and wobbles back
  }
  if (ui.promptRef.current) {
    const B = ui.cfgRef.current.binds || DEFAULT_BINDS, kE = keyLabel(B.enter), kU = keyLabel(B.use || "KeyE");
    let txt = "";
    if (overlayT > 0 || raceCam) txt = "";
    else if (session.mode === "foot" && player.air && !player.air.chute && !player.air.noChute) txt = keyLabel(B.jump) + " — OPEN PARACHUTE";
    else if (session.mode === "foot" && player.air && player.air.chute && player.air.openT > 0.4) txt = keyLabel(B.jump) + " — CUT PARACHUTE";
    else if (actHint()) txt = actHint();   // minigames (stage 22)
    else if (raceHint) txt = raceHint;
    else if (riding) txt = riding.veh?.isBoat && !riding.board ? `${keyLabel(B.jump)} — ${riding.deck ? "SIT" : "STAND"} · ${kE} — LEAVE BOAT` : "";
    else if (session.mode === "foot" && friendRideNear()) { const fr = friendRideNear(); txt = fr.veh.isBoat ? `${kE} — BOARD ${fr.name.toUpperCase()}'S BOAT` : `${kE} — TAKE ${fr.name.toUpperCase()}'S ${fr.veh && fr.veh.isHeli ? "HELICOPTER" : "CAR"} · HOLD ${kE} — RIDE ALONG`; }
    else if (nearStyleRing()) txt = kU + " — CHANGE YOUR LOOK";
    else if (nearGunRing()) txt = gunOpen ? "" : kU + " — TAKE FREE GUNS AND AMMO";
    else if (nearLift(player, session)) txt = liftPrompt(nearLift(player, session), kU);
    else if (dropPrompt(kU)) txt = dropPrompt(kU);   // R15.7 something dropped at your feet
    else if (session.mode === "foot" && arenaPrompt("C")) txt = arenaPrompt("C");
    else if (safeHomeHint(kU)) txt = safeHomeHint(kU);   // 34.x your motel room / apartment door and the things inside (safe-homes.js)
    else if (atmHint(kU)) txt = atmHint(kU);   // 33.3 an ATM (atm-live.js)
    else if (ownedHint(kU)) txt = ownedHint(kU);   // 35.3 your garage door, your impounded car (owned-cars.js)
    else if (lockerHint(kU)) txt = lockerHint(kU);   // 36.3 the weapon locker beside your home's door (locker.js)
    else if (session.mode === "foot") {
      if (nearestVehicle(2.8)) txt = kE + " — GET IN";
      else if (nearestTraffic(2.6)) txt = kE + " — STEAL CAR";
    } else if (session.mode === "drive" && regHint(kU)) txt = regHint(kU);   // 35.2 Clean Plates / chop shop (car-register.js)
    else if (session.mode === "drive" && car.isHeli && car.airborne) txt = car.health <= 0 ? `ON FIRE — ${kE} TO JUMP!` : kE + " — JUMP OUT (PARACHUTE)";
    else if (session.mode === "drive") {
      if (!car.wreck && car.health <= 0) txt = `ENGINE ON FIRE — ${kE} TO BAIL OUT!`;
      else if (car.vel.length() < 3.5 && !car.racing) txt = kE + " — GET OUT";
    }
    ui.promptRef.current.style.opacity = txt ? "1" : "0";
    if (txt) ui.promptRef.current.textContent = txt;
    ui.promptRef.current.style.color = txt.startsWith("ENGINE") ? "#ffb08a" : "#c9f6ff";
  }

}
