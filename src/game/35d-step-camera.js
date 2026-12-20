// per-frame cameras: chase, aim-down-sights, race, helicopter, free cam
import * as THREE from "three";
import { ui } from "./ctx.js";
import { camera, mount, net, skyDome } from "./00-scene.js";
import { mountains, nearColliders } from "./01-city-layout.js";
import { terrainAt } from "./terrain.js";
import { deckAt, ceilingAt } from "./decks.js";
import { updateNear } from "./cam-near.js";
import { car, set_car } from "./04-vehicles.js";
import { player, session, vehTop } from "./05-player.js";
import { blendStart, camState, keys, modeIdx, orbitAng, set_orbitAng } from "./06-skids-input.js";
import { camShake, placeSun, set_camShake, simNow } from "./10-damage-explosions.js";
import { overlayT } from "./14-law-loop.js";
import { _orb, adsSince, adsWas, camDist, camPitch, camYaw, carCamOff, combatCam, curW, freeCam, lastMouseLook, lookBack, lookBackWas, mouse, mouseLook, pl, scopeFov, scoped, set_adsSince, set_adsWas, set_camPitch, set_camYaw, set_carCamOff, set_combatCam, set_lookBackWas, updateFreeCam } from "./18-combat-core.js";
import { carSwap, rideSide, riding, set_carSwap } from "./25-passengers.js";
import { clampRideYaw } from "./ride-aim.js";
import { raceCam } from "./26-race-core.js";
import { _rbk, _rvd, raceWinnerPos } from "./28-race-flow.js";
import { wrestleCam } from "./38-wrestling.js";
import { fpInner, fpSetup } from "./interior.js";
import { fwd, tmpV, tmpV2 } from "./34-vehicle-physics.js";
import { STANCE, stanceDrop } from "./stance.js";
import { isOneHanded } from "./handed.js";
const _stP = new THREE.Vector3();

// stage 13.2: what the chase camera follows (to carry it along), its wall pull-in and its reversing view
const follow = { key: null, x: 0, y: 0, z: 0, occ: 1, rev: 0, speed: 0 };
const _cam = new THREE.Vector3();
// your eyes in your head's own frame (the head mesh is hidden in first person, so this sits inside it)
export const EYE = new THREE.Vector3(0, 0.03, 0.1);
export const FP_NEAR = 0.05, FP_PITCH = 0.03;
const _up = new THREE.Vector3(), _inv = new THREE.Matrix4();
export function fpEye(out) {
  const h = player.rig.headG;
  h.updateWorldMatrix(true, false);
  out.copy(EYE).divideScalar(h.scale.x).applyMatrix4(h.matrixWorld);   // (the head is folded small in first person, below)
  if (car.cockpit && player.veh === car) {   // lifted clear of the belt line where the seat sits low (worked out once per car)
    let dy = car.cockpit.eyeDy;
    if (dy === null) { car.body.updateWorldMatrix(true, false); dy = fpSetup(car, _up.copy(out).applyMatrix4(_inv.copy(car.body.matrixWorld).invert()), player.rig.g); }
    if (dy) out.addScaledVector(_up.set(0, 1, 0).transformDirection(car.body.matrixWorld), dy);
  }
  return out;
}
// first person in the driver's seat: your head, neck and hood are hidden, and so are the dark backings behind
// a boxy cab's windows (they make the windows read as glass from outside, but would block your view from inside)
let fpHid = null, hoodWas = false;
function fpHide(on) {
  const P = player.rig.P;
  if (on && fpHid !== car) {
    if (fpHid) fpHide(false);
    fpHid = car; hoodWas = P.hood.visible;
    P.neck.visible = false; P.hood.visible = false;
    for (const b of car.winBacks || []) b.visible = false;
    fpInner(car, true);   // the roof, pillars and door tops seen from inside (dark trim)
  } else if (!on && fpHid) {
    P.neck.visible = true; P.hood.visible = hoodWas;
    for (const b of fpHid.winBacks || []) b.visible = true;
    fpInner(fpHid, false);
    fpHid = null;
  }
}
const RIDECAM = { t: 0 };
const DRIVECAM = { on: false, t: 0 };   // P4: the driver panned the camera to aim out of a side window   // P5: time since a passenger last turned the camera
const approach = (x, t, rate, dt) => (x < t ? Math.min(t, x + rate * dt) : Math.max(t, x - rate * dt));
export function stepCamera(dt, now) {
  /* --- key light follows you for tight shadows --- */
  const focusP = session.mode === "foot" ? player.pos : car.pos;
  placeSun(focusP);
  const carVF = car.vel.x * Math.sin(car.heading) + car.vel.z * Math.cos(car.heading);

  /* --- cameras (focus = player on foot, car otherwise; a passenger watches the car they're in) --- */
  if (riding && !riding.deck) { const rp = net.peers.get(riding.id); if (rp && rp.veh) { set_carSwap(car); set_car(rp.veh); } }
  const onFoot = session.mode === "foot" && !carSwap;
  // P2: crouched or prone, the camera follows your head down (a copy: player.pos itself is never moved)
  const fpos = onFoot ? (stanceDrop() > 0.001 ? _stP.copy(player.pos).setY(player.pos.y - stanceDrop()) : player.pos) : car.pos;
  const fvel = onFoot ? player.vel : car.vel;
  // on foot the camera keeps its own yaw while you aim (no feedback spin), panning at screen edges
  const ml = mouseLook();
  // P5: a passenger turns the camera all the way round (A / D, or the mouse at the screen's edge while aiming) to shoot
  // any way; let go for a moment and it drifts back behind the car
  if (carSwap && !ml) {
    const ex = mouse.in ? mouse.x / mount.clientWidth - 0.5 : 0, turn = (keys.l ? 1 : 0) - (keys.r ? 1 : 0);
    if (turn) { set_carCamOff(carCamOff + turn * 2.2 * dt); RIDECAM.t = 0; }
    else if ((pl.aimT > 0 || mouse.r) && Math.abs(ex) > 0.3) { set_carCamOff(carCamOff - Math.sign(ex) * (Math.abs(ex) - 0.3) * 6 * dt); RIDECAM.t = 0; }
    else if (pl.aimT > 0 || mouse.r) RIDECAM.t = 0;
    else if ((RIDECAM.t += dt) > 1.5) set_carCamOff(carCamOff * Math.exp(-1.6 * dt));
  }
  // aiming, a passenger's view stays in the arc they can shoot in: out of their own window (ride-aim.js); looking
  // round without aiming is still free
  if (carSwap && riding && (pl.aimT > 0 || mouse.r) && !curW().melee) {
    const want = clampRideYaw(carCamOff, rideSide(car, riding.seat));
    if (want !== carCamOff) { let d = want - carCamOff; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; set_carCamOff(carCamOff + d * Math.min(1, 10 * dt)); }
  }
  // P4: a driver aiming a one-handed gun pans the camera at the screen's edge too (to about 115° either way), to
  // shoot out of the side windows; stop aiming and it swings back behind the car
  const dbCam = !onFoot && !ml && !carSwap && session.mode === "drive" && !car.isHeli && !car.racing && isOneHanded(curW());
  if (dbCam) {
    const ex = mouse.in ? mouse.x / mount.clientWidth - 0.5 : 0, aiming = pl.aimT > 0 || mouse.r;
    if (aiming && Math.abs(ex) > 0.3) {
      set_carCamOff(Math.max(-2, Math.min(2, carCamOff - Math.sign(ex) * (Math.abs(ex) - 0.3) * 6 * dt)));
      DRIVECAM.on = true; DRIVECAM.t = 0;
    } else if (aiming) DRIVECAM.t = 0;
    else DRIVECAM.t += dt;
  }
  if (!onFoot && ml && performance.now() / 1000 - lastMouseLook > 1.3 && !(car.racing && mouse.r) && !carSwap) {   // let go of the mouse: ease back behind the car
    set_carCamOff(carCamOff * (Math.exp(-2.2 * dt)));
    set_camPitch(camPitch + ((0.05 - camPitch) * Math.min(1, 1.5 * dt)));
  }
  while (carCamOff > Math.PI) set_carCamOff(carCamOff - (Math.PI * 2));
  while (carCamOff < -Math.PI) set_carCamOff(carCamOff + (Math.PI * 2));
  if (!onFoot) {
    if (!ml && !carSwap) {
      if (DRIVECAM.on && dbCam && DRIVECAM.t < 0.6) { /* still aiming (or just stopped): hold the view */ }
      else if (DRIVECAM.on && Math.abs(carCamOff) > 0.01) set_carCamOff(carCamOff * Math.exp(-3 * dt));
      else { DRIVECAM.on = false; set_carCamOff(0); }
    }
    set_camYaw(car.heading + carCamOff);
  }
  if (onFoot && !ml) {
    if (pl.lock || pl.atk || pl.lockFace) {   // locked on: swing the camera round behind you, toward the target
      let dy = player.heading - camYaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      set_camYaw(camYaw + (dy * Math.min(1, 3.5 * dt)));
    } else if (pl.aimT > 0 || mouse.r) {
      const ex = mouse.in ? mouse.x / mount.clientWidth - 0.5 : 0;
      if (Math.abs(ex) > 0.3) set_camYaw(camYaw - (Math.sign(ex) * (Math.abs(ex) - 0.3) * 6 * dt));
    } else {
      let dy = player.heading - camYaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      set_camYaw(camYaw + (dy * Math.min(1, 6 * dt)));
    }
  }
  // first person in the driver's seat (not as a passenger in a friend's car, not on a bike or in a helicopter):
  // the view starts at your own eyes and your own head is hidden, so you never see the inside of it
  const fpSeat = modeIdx === 1 && !onFoot && !carSwap && !car.isBike && !car.isHeli && player.attached && player.veh === car && player.seat > 0.9;
  fpHide(fpSeat);
  // on your own bike or flying your helicopter, first person is from your own eyes too (your head hidden): from the
  // middle of the seat the bike's view was the inside of your own head, leaning forward, and the helicopter's was the
  // canopy's centre frame bar
  const fpRide = modeIdx === 1 && !onFoot && !carSwap && (car.isBike || car.isHeli) && player.attached && player.veh === car;
  // in the seat the roof, pillars and your own shoulders are close: a nearer near plane, so none of them is cut open
  // (applied below by updateNear: that's the near plane up close; up high it rises so the ground doesn't flicker)
  const nearT = fpSeat || fpRide ? FP_NEAR : 0.1;
  const fhead = (onFoot ? camYaw : car.heading + carCamOff) + (lookBack ? Math.PI : 0);
  fwd.set(Math.sin(fhead), 0, Math.cos(fhead));
  const speed01 = THREE.MathUtils.clamp(fvel.length() / 40, 0, 1);
  const fxK = ui.cfgRef.current.speedFx ? 1 : 0;
  // Compare forward speed to a short moving average. Limit the travel even
  // when a collision or a change of vehicle produces a large speed step.
  const roadMotion = fxK && modeIdx === 0 && !carSwap && session.mode === "drive" &&
    !car.racing && !car.isHeli && !car.isBoat && !lookBack && !mouse.r && !DRIVECAM.on && carVF > 0;
  if (!roadMotion || follow.key !== car) follow.speed = carVF;
  follow.speed += (carVF - follow.speed) * (1 - Math.exp(-5 * dt));
  const surge = roadMotion ? THREE.MathUtils.clamp((carVF - follow.speed) * .085, -.24, .24) : 0;
  let dPos = tmpV, dLook = tmpV2, fovT = 64, posK = 4.2, lookK = 9;
  if (modeIdx === 0) {
    // chase: swing slightly toward velocity direction so drifts read
    const back = fwd.clone();
    if (!onFoot && car.vel.length() > 5 && carVF > 2) {
      back.lerp(car.vel.clone().normalize(), 0.3).normalize();
    }
    // fighting / aiming on foot: pull in over the right shoulder so you can see who you're fighting
    const want = onFoot && (pl.lock || pl.atk || pl.block || pl.lockFace || pl.aimT > 0 || (pl.guardT > 0 && curW().melee)) ? 1 : 0;
    set_combatCam(combatCam + ((want - combatCam) * Math.min(1, 4 * dt)));
    const cc = onFoot ? combatCam : 0;
    const ft = !onFoot ? null : pl.lock ? pl.lock.pos : pl.atk && pl.atk.target ? pl.atk.target.pos : pl.faceTgt ? pl.faceTgt.pos : null;
    const near = ft ? THREE.MathUtils.clamp(1 - (Math.hypot(ft.x - fpos.x, ft.z - fpos.z) - 1.5) / 6, 0, 1) : 0;   // close fights get a wider angle
    const sh = (0.9 + 0.6 * near) * cc;
    const dk = [0.68, 1, 1.42][Math.min(2, camDist)];   // V: near / medium / far
    dPos.copy(fpos).addScaledVector(back, onFoot ? (-4.6 + (1.1 - 0.4 * near) * cc) * dk : -car.spec.camD * dk);
    if (!onFoot && !car.racing) {
      // a little farther back and higher at speed (the camera no longer trails by lag, so this keeps the sense of speed)
      const s = car.vel.length();
      dPos.addScaledVector(back, -Math.min(3.2, s * 0.075) - surge * .25);
    }
    dPos.x += -fwd.z * sh; dPos.z += fwd.x * sh;
    dPos.y = fpos.y + (onFoot ? (2.2 - 0.3 * cc) * (0.72 + 0.28 * dk) : car.spec.camH * (0.78 + 0.22 * dk));
    if (roadMotion) dPos.y += Math.min(.48, carVF * .012) - surge * .4;
    dLook.copy(fpos).addScaledVector(fwd, onFoot ? 1.6 + 2.4 * cc : 3.2);
    if (ft && near > 0) {   // frame both of you: aim between you and your opponent
      const k = near * cc * 0.8;
      dLook.x += ((fpos.x + ft.x) / 2 - dLook.x) * k; dLook.z += ((fpos.z + ft.z) / 2 - dLook.z) * k;
    }
    dLook.x += -fwd.z * 0.3 * cc; dLook.z += fwd.x * 0.3 * cc;
    dLook.y = fpos.y + (onFoot ? 1.35 - 0.1 * cc : 1.1);
    fovT = onFoot ? 55 + (pl.sprint ? 6 * fxK : 0) : 60 + fxK * (9 * speed01 + (car.boosting ? 11 : 0));
    posK = 4.2; lookK = 9;
    // reversing: the camera rises a little and looks back past the car, so you can see where you're going
    follow.rev = approach(follow.rev, !onFoot && !car.racing && carVF < -2.5 ? 1 : 0, carVF < -2.5 ? 1.6 : 2.5, dt);
    if (follow.rev > 0.001) {
      const r = follow.rev * follow.rev * (3 - 2 * follow.rev);
      dPos.y += 0.9 * r;
      dLook.lerp(_cam.copy(fpos).addScaledVector(fwd, -6), 0.75 * r); dLook.y = fpos.y + 1.1 - 0.4 * r;
    }
  } else if (modeIdx === 1) {   // first person: look where the mouse points (up / down too)
    if (fpSeat || fpRide) {   // stage 13.4: from your own eyes in the seat (so it follows the seat, the recline and the body's lean)
      fpEye(dPos);
    } else {
      dPos.copy(fpos).addScaledVector(_cam.set(Math.sin(car.heading), 0, Math.cos(car.heading)), onFoot ? 0 : car.doors[0].hingeZ - 0.4);
      if (onFoot) dPos.addScaledVector(fwd, 0.16 + 0.85 * STANCE.p);   // prone: the head is out ahead of you
      dPos.y = fpos.y + (onFoot ? 1.64 - 0.15 * STANCE.p : car.spec.seatY + 1.32);
    }
    // at the wheel you look along the road, almost level (Dec 14: it was 0.1 rad down, which put the dash and the
    // wheel's top in the middle of the view; level, they sit in the lower part as they do from a real driver's seat)
    const pc = ml ? camPitch : fpSeat || fpRide ? FP_PITCH : 0.05;
    dLook.copy(dPos).addScaledVector(fwd, 14 * Math.cos(pc));
    dLook.y = dPos.y - Math.sin(pc) * 14 - (onFoot || fpSeat || fpRide ? 0 : 0.3);
    fovT = onFoot ? 68 : 72 + fxK * 10 * speed01;
    posK = 17; lookK = 17;
  } else {
    set_orbitAng(orbitAng + (dt * 0.22));
    const rad = onFoot ? 6.5 : (11.5 * car.halfL) / 2.1;
    dPos.set(
      fpos.x + Math.cos(orbitAng) * rad,
      fpos.y + (onFoot ? 3.0 : 4.8) + Math.sin(now * 0.4) * 0.8,
      fpos.z + Math.sin(orbitAng) * rad
    );
    dLook.copy(fpos);
    dLook.y += onFoot ? 1.2 : 0.9;
    fovT = 50;
    posK = 2.4; lookK = 5;
  }
  if (onFoot && pl.recoilCam > 0.002) { dLook.y += pl.recoilCam; dLook.x += -fwd.z * pl.recoilSide; dLook.z += fwd.x * pl.recoilSide; }
  if (scoped) {   // sniper scope: eye to the glass, zoomed, a little natural sway
    const pc = ml ? camPitch : 0.02;
    dPos.copy(fpos).addScaledVector(fwd, 0.25); dPos.y = fpos.y + 1.6;
    dLook.copy(dPos).addScaledVector(fwd, 40 * Math.cos(pc)); dLook.y = dPos.y - Math.sin(pc) * 40;
    dLook.x += Math.sin(simNow * 0.9) * 0.05; dLook.y += Math.sin(simNow * 1.3) * 0.04;
    fovT = scopeFov; posK = 30; lookK = 30;
  } else if (onFoot && mouse.r && !curW().melee && overlayT <= 0 && modeIdx !== 1 && !player.air) {   // aim down the sights: over the gun shoulder, zoomed, free pitch
    const pc = ml ? camPitch : 0.04, cp = Math.cos(pc), spc = Math.sin(pc);
    const ax = Math.sin(fhead) * cp, ay = -spc, az = Math.cos(fhead) * cp;
    const sx = -Math.cos(fhead) * 0.62, sz = Math.sin(fhead) * 0.62;   // right shoulder
    const px = fpos.x + sx, py = fpos.y + 1.58, pz = fpos.z + sz;
    dPos.set(px - ax * 2.1, py - ay * 2.1 + 0.08, pz - az * 2.1);
    dLook.set(px + ax * 25, py + ay * 25, pz + az * 25);
    fovT = curW().long ? 38 : 44; posK = 22; lookK = 26;
  }
  if (onFoot && player.air && modeIdx === 0) {   // skydiving: pull back and up so the canopy doesn't fill the screen
    const a = player.air, ch = a.chute, dv = ch ? 0 : a.dive || 0;
    const spd = Math.hypot(a.vx, a.vy, a.vz);
    // diving head-down: the camera rides above you looking down at the ground rushing up
    dPos.copy(fpos).addScaledVector(fwd, ch ? -9 : -6.5 + dv * 2.5);
    dPos.y = fpos.y + (ch ? 5.2 : 3.2 + dv * 3.3);
    dLook.copy(fpos).addScaledVector(fwd, 3 + dv); dLook.y = fpos.y + (ch ? 1.6 : 0.4 - dv * 7);
    // the faster you fall the wider the view and the tighter the camera follows (no lagging far behind at 300 km/h)
    fovT = 62 + (ch ? 0 : Math.min(16, Math.max(0, spd - 35) * 0.3) * fxK); posK = 6 + Math.min(14, spd * 0.16); lookK = 10 + Math.min(10, spd * 0.1);
    if (!ch && spd > 55) set_camShake(Math.max(camShake, Math.min(0.07, (spd - 55) * 0.0025)));   // buffeting wind
  }
  const adsOn = onFoot && mouse.r && !curW().melee && overlayT <= 0 && modeIdx !== 1 && !player.air;
  if (adsOn && !adsWas) set_adsSince(performance.now() / 1000);
  set_adsWas(adsOn);
  if (ml && modeIdx === 0 && session.mode !== "garage" && !scoped && !adsOn) {   // mouse pitch: raise / lower the camera around you
    const dist = (onFoot ? 4.2 : car.spec.camD) * [0.68, 1, 1.42][Math.min(2, camDist)];
    const pc = camPitch, piv = fpos.y + (onFoot ? 1.5 : car.spec.camH * 0.55);
    _orb.set(dPos.x - fpos.x, 0, dPos.z - fpos.z);
    const hl = _orb.length() || dist; _orb.multiplyScalar(1 / hl);
    const base = Math.atan2(dPos.y - piv, hl), R = Math.hypot(hl, dPos.y - piv);
    const an = THREE.MathUtils.clamp(base + pc, -0.45, 1.4), D = Math.max(R, dist * 0.85);
    dPos.set(fpos.x + _orb.x * D * Math.cos(an), piv + D * Math.sin(an), fpos.z + _orb.z * D * Math.cos(an));
    if (dPos.y < fpos.y + 0.35) dPos.y = fpos.y + 0.35;   // looking up: the camera sits low, near the ground
    dLook.set(fpos.x - _orb.x * 3, piv - 0.1 + (pc < 0 ? -pc * 9 : -pc * 1.2), fpos.z - _orb.z * 3);
    posK = Math.max(posK, onFoot ? 11 : 6.5); lookK = Math.max(lookK, 16);
  }
  if (session.mode === "garage") {   // showroom turntable while you shop
    set_orbitAng(orbitAng + (dt * 0.3));
    dPos.set(fpos.x + Math.cos(orbitAng) * 7.2, fpos.y + 2.3, fpos.z + Math.sin(orbitAng) * 7.2);
    dLook.copy(fpos); dLook.y += 0.7;
    fovT = 46; posK = 3; lookK = 5;
  }
  if (!onFoot && car.racing && modeIdx === 0 && !raceCam) {   // racing cam
    const sp = Math.max(0, carVF), vd = car.vel.length() > 4 ? _rvd.copy(car.vel).setY(0).normalize() : _rvd.copy(fwd);
    const bk = _rbk.copy(fwd).lerp(vd, 0.35).normalize();
    const dk = [0.8, 1, 1.3][Math.min(2, camDist)];
    dPos.copy(fpos).addScaledVector(bk, -(6.2 + sp * 0.03) * dk);
    dPos.y = fpos.y + (1.75 + sp * 0.006) * (0.85 + 0.15 * dk) + (ml ? camPitch * 5 : 0);
    dLook.copy(fpos).addScaledVector(bk, 5 + sp * 0.09); dLook.y = fpos.y + 0.95;
    fovT = Math.min(96, 60 + sp * 0.3 + (car.boosting ? 9 : 0)) - (mouse.r ? 12 : 0);
    if (mouse.r) { dPos.y -= 0.35; dLook.copy(fpos).addScaledVector(fwd, 30); dLook.y = fpos.y + 0.8; }
    posK = 9; lookK = 12;
  }
  if (raceCam) {   // lap of honour: slow orbit around the winner
    const wp = raceWinnerPos();
    raceCam.ang += dt * 0.55;
    dPos.set(wp.x + Math.sin(raceCam.ang) * 8.5, wp.y + 3.2, wp.z + Math.cos(raceCam.ang) * 8.5);
    dLook.set(wp.x, wp.y + 1, wp.z);
    fovT = 52; posK = 3.5; lookK = 6;
  }
  const wc = wrestleCam();   // in a wrestling match: high up, both wrestlers in view
  if (wc) { dPos.copy(wc.pos); dLook.copy(wc.look); fovT = wc.fov; posK = 4.5; lookK = 6; }
  // Ease out slightly while the result is visible, without orbiting the player.
  if (overlayT > 0 && modeIdx === 0 && !raceCam && !wc && !adsOn && !scoped && session.mode !== "garage" && fxK) {
    const fade = Math.min(1, overlayT * 2, Math.max(0, 3.4 - overlayT));
    dPos.y += .65 * fade;
    fovT -= 3 * fade;
  }
  // smooth blend on mode switch: stiffness ramps up over ~0.9s
  const bs = THREE.MathUtils.clamp(
    (performance.now() / 1000 - blendStart) / 0.9, 0, 1
  );
  const ease = bs * bs * (3 - 2 * bs);
  const kP = THREE.MathUtils.lerp(2.2, posK, ease);
  const kL = THREE.MathUtils.lerp(3.0, lookK, ease);
  // chase cam: carry the camera along with what it follows, so the smoothing only eases turns and changes of view
  // (speed no longer drags it far behind, and there's no frame-to-frame jitter); not in races or cutscenes
  const fkey = onFoot ? player : car;
  if (modeIdx === 0 && fkey === follow.key && !car.racing && !raceCam && !wc && session.mode !== "garage") {
    const dx = fpos.x - follow.x, dy = fpos.y - follow.y, dz = fpos.z - follow.z;
    if (dx * dx + dy * dy + dz * dz < 36) { camState.pos.x += dx; camState.pos.y += dy; camState.pos.z += dz; camState.look.x += dx; camState.look.y += dy; camState.look.z += dz; }
    else { camState.pos.copy(dPos); camState.look.copy(dLook); }   // moved over 6 m in one frame (a lift, a respawn): cut straight to the new view
  }
  follow.key = fkey; follow.x = fpos.x; follow.y = fpos.y; follow.z = fpos.z;
  camState.pos.lerp(dPos, 1 - Math.exp(-kP * dt));
  camState.look.lerp(dLook, 1 - Math.exp(-kL * dt));
  if (session.mode !== "garage" && !raceCam && (lookBack !== lookBackWas || scoped || modeIdx === 1 || (adsOn && performance.now() / 1000 - adsSince > 0.18))) { camState.pos.copy(dPos); camState.look.copy(dLook); }   // look-back flips instantly
  set_lookBackWas(lookBack);
  if (camState.pos.y < 0.5) camState.pos.y = 0.5;
  const chase = session.mode !== "garage" && modeIdx !== 1 && !scoped && !raceCam && !wc;
  if (chase) constrainChase(fpos, camState.pos, onFoot ? player.pos.y : fpos.y);
  _cam.copy(camState.pos);
  if (chase) {
    // a wall between you and the camera: it moves in at once (never through the wall), then eases back out once
    // the view clears, instead of snapping back and forth
    const hx = fpos.x, hy = fpos.y + 1.5, hz = fpos.z;
    let hitK = 1;
    for (let t = 0.12; t <= 1.0001; t += 0.08) {
      const x = hx + (camState.pos.x - hx) * t, y = hy + (camState.pos.y - hy) * t, z = hz + (camState.pos.z - hz) * t;
      if (nearColliders(x, z, 0.4).some((c) => x > c.x0 - 0.25 && x < c.x1 + 0.25 && z > c.z0 - 0.25 && z < c.z1 + 0.25 && c.h > y && c.h > 2 && !(c.y0 > y))) { hitK = Math.max(0.08, t - 0.1); break; }
    }
    follow.occ = hitK < follow.occ ? hitK : approach(follow.occ, hitK, 1.4, dt);
    const k = follow.occ;
    _cam.set(hx + (camState.pos.x - hx) * k, hy + (camState.pos.y - hy) * k, hz + (camState.pos.z - hz) * k);
    if (k < 0.4) _cam.y += (0.4 - k) * 1.6;   // squeezed in tight: rise a little and look down, rather than sit in your back
    if (!onFoot && modeIdx === 0) {   // never inside the vehicle you're in: lift over its roof
      const lx = _cam.x - car.pos.x, lz = _cam.z - car.pos.z;
      const cx = lx * Math.cos(car.heading) - lz * Math.sin(car.heading), cz = lx * Math.sin(car.heading) + lz * Math.cos(car.heading);
      const top = car.pos.y + (car.isHeli ? 3.2 : vehTop(car)) + 0.4;
      if (Math.abs(cx) < car.halfW + 0.35 && Math.abs(cz) < car.halfL + 0.35 && _cam.y < top) _cam.y = top;
    }
  } else follow.occ = 1;
  camState.fov += (fovT - camState.fov) * (1 - Math.exp(-6 * dt));
  camera.position.copy(_cam);
  if (camShake > 0.002) {
    // Continuous oscillation keeps adjacent frames related even on fast displays.
    const sk = ui.cfgRef.current.shake && !scoped ? Math.min(camShake, .8) : 0;
    camera.position.x += Math.sin(simNow * 37) * sk * .09;
    camera.position.y += Math.sin(simNow * 57) * sk * .11;
    set_camShake(camShake * (Math.exp(-4 * dt)));
  }
  if (chase) constrainChase(fpos, camera.position, onFoot ? player.pos.y : fpos.y);
  camera.lookAt(camState.look);
  skyDome.position.copy(camera.position);
  mountains.position.set(camera.position.x, 0, camera.position.z);
  camera.fov = scoped ? camState.fov : camState.fov + ui.cfgRef.current.fov;
  // near plane rises with height (and stays short near anything close), so the ground doesn't flicker from up high (cam-near.js)
  updateNear(camera, camera.position, fpos, modeIdx === 1 || scoped || freeCam.on, dt, nearT);
  camera.updateProjectionMatrix();
  // first person / scope: hide your own head (and your whole body behind the scope)
  const noHead = fpSeat || fpRide || (onFoot && (modeIdx === 1 || scoped) && !raceCam);
  player.rig.headG.visible = !noHead;
  // the BASE bodies' head is part of one skinned mesh, so hiding the head's group leaves it drawn round your eyes
  // (Dec 15, "pov glitch"): in first person the head's joint is folded down to nothing instead, which takes it away
  const hs = noHead && player.rig.base && player.rig.base.mesh.visible ? 1e-4 : 1;
  if (player.rig.headG.scale.x !== hs) player.rig.headG.scale.setScalar(hs);
  player.rig.hips.visible = !(onFoot && scoped);
  if (ui.scopeRef.current) ui.scopeRef.current.style.display = scoped ? "block" : "none";
  if (freeCam.on) updateFreeCam(dt);
  return { onFoot, fpos, fvel, fhead, speed01 };
}

// Follow the grade along the sight line. A rising bridge under the car
// remains a floor even when the far end is above the car's step height.
export function constrainChase(focus, eye, feet = focus.y) {
  const dx = eye.x - focus.x, dz = eye.z - focus.z;
  const steps = Math.min(64, Math.max(1, Math.ceil(Math.hypot(dx, dz) * 2)));
  const pivot = focus.y + 1.5;
  let level = feet, low = -Infinity, high = Infinity, end = 1;
  // Bound the slope of the whole sight line. Follow the current ramp in
  // half-metre steps so the floor behind a descending car stays a floor.
  for (let i = 1; i <= steps; i++) {
    const t = i / steps, x = focus.x + dx * t, z = focus.z + dz * t;
    const deck = deckAt(x, z, level);
    const ground = Math.max(terrainAt(x, z), deck <= level + 0.6 ? deck : -Infinity);
    level = Math.max(ground, level - 0.55);
    const roof = ceilingAt(x, z, level);
    // A prone head is lower than the eye clearance. Taper the margin near the player.
    const min = Math.max(low, (ground + 0.2 - pivot) / t + 0.45);
    const max = Math.min(high, (roof - 0.38 - pivot) / t);
    if (min > max || max < -1) {
      end = (i - 1) / steps;
      eye.x = focus.x + dx * end;
      eye.z = focus.z + dz * end;
      break;
    }
    low = min; high = max;
  }
  eye.y = pivot + end * Math.min(high, Math.max(low, eye.y - pivot));
}
