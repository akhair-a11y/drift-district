// tyre marks, keyboard state
import * as THREE from "three";
import { scene } from "./00-scene.js";
import { attachHeadlights, car, disposeVehicle, ownCar, set_car, trafficReady, vehicles } from "./04-vehicles.js";
import { _m, _q, _s, chars, session, zeroM } from "./05-player.js";
import { returnToTraffic } from "./09-carjack.js";
import { repairVehicle } from "./10-damage-explosions.js";
import { heliToPad } from "./16-onfoot-falls.js";
import { GARAGE } from "./17-garage-style.js";
import { groundDecal } from "./ground-order.js";
import { site } from "./world-sites.js";
import { boatHome } from "./boat.js";

// state owned by this file
export let SKID, skGeo, skMat, skMesh, skHead, _e, _skP, keys;
export let modeIdx, blendStart, startedFlag, camState, orbitAng, SPAWN;
// setters for other files
export function set_modeIdx(v) { return (modeIdx = v); }
export function set_blendStart(v) { return (blendStart = v); }
export function set_startedFlag(v) { return (startedFlag = v); }
export function set_orbitAng(v) { return (orbitAng = v); }

export function dropSkid(x, y, z, yaw) {
  _e.set(0, yaw, 0);
  _q.setFromEuler(_e);
  _skP.set(x, y + 0.03, z);
  _s.set(1, 1, 1);
  _m.compose(_skP, _q, _s);
  skMesh.setMatrixAt(skHead, _m);
  skHead = (skHead + 1) % SKID;
  skMesh.instanceMatrix.needsUpdate = true;
}
export function resetCar() {
  session.mode = "foot";
  if (car !== ownCar) { set_car(ownCar); attachHeadlights(car); }
  for (const v of vehicles.slice()) {
    if (v === ownCar || v.stored) continue;
    if (v.isHeli) { heliToPad(v); continue; }   // helicopters go home to their pads
    if (v.isBoat) { boatHome(v); continue; }   // boats to their docks (stage 28.2)
    if (v.victim) { v.victim.state = "init"; v.victim = null; }
    if (trafficReady && v.kind === "jacked" && !v.wreck) returnToTraffic(v); else disposeVehicle(v);
  }
  if (car !== ownCar) { set_car(ownCar); attachHeadlights(car); }
  for (const sv of vehicles) if (sv.stored && sv.slot != null) {   // stored cars back in their bays
    const [sx, sz] = GARAGE.slots[sv.slot];
    sv.pos.set(sx, 0, sz); sv.heading = 0; sv.vel.set(0, 0, 0);
  }
  const v = ownCar;
  if (trafficReady) repairVehicle(v);
  v.pos.set(SPAWN.x, 0, SPAWN.z);
  v.heading = SPAWN.h;
  v.vel.set(0, 0, 0);
  v.vy = 0; v.steer = 0; v.airborne = false;
  v.group.position.copy(v.pos);
  v.group.rotation.y = v.heading;
  session.mode = "foot";
  for (const d of v.doors) { d.target = 0; d.open = 0; }
  chars.forEach((ch) => {
    if (ch.attached) { scene.attach(ch.rig.g); ch.attached = false; }
    ch.seat = 0; ch.animSpeed = 0; ch.lean = 0; ch.reach = 0;
    ch.seq = { phase: "idle", t: 0 };
    ch.veh = ownCar;
    ch.vel.set(0, 0, 0);
    ch.heading = 0; ch.down = 0; ch.tilt = 0; ch.tumble = null; ch.lieSign = 1;
    ch.pos.set(SPAWN.x - 3.2, 0, SPAWN.z - 1);
  });
}

export function init() {
  /* ---------------- tire marks (instanced ring buffer) ---------------- */
  SKID = 800;
  skGeo = new THREE.PlaneGeometry(0.34, 1.05).rotateX(-Math.PI / 2);
  skMat = new THREE.MeshBasicMaterial({
    color: 0x101218, transparent: true, opacity: 0.5, depthWrite: false,
  });
  groundDecal(skMat, 0.03);   // marks lie 3 cm up: drawn above the road under them (no flicker)
  skMesh = new THREE.InstancedMesh(skGeo, skMat, SKID);
  skMesh.frustumCulled = false;
  skMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < SKID; i++) skMesh.setMatrixAt(i, zeroM);
  skMesh.instanceMatrix.needsUpdate = true;
  scene.add(skMesh);
  skHead = 0;
  _e = new THREE.Euler();
  _skP = new THREE.Vector3();
  /* ---------------- input ---------------- */
  keys = { f: false, b: false, l: false, r: false, hb: false, nitro: false, atk: false };
  modeIdx = 0;
  blendStart = -10;
  startedFlag = false;
  // stage 27: the start is outside the garage, wherever world-sites.js puts it (where it always was on the old map)
  const gc = site("garage"), ox = gc.x + 23, oz = gc.z + 115;
  camState = { pos: new THREE.Vector3(ox, 4, -132 + oz), look: new THREE.Vector3(ox, 1, -120 + oz), fov: 64 };
  orbitAng = 0;
  SPAWN = { x: -4.6 + ox, z: -120 + oz, h: 0 };
  resetCar();
}
