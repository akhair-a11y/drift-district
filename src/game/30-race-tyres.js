// shooting tyres in races
import * as THREE from "three";
import { camera, mount, remoteVehs } from "./00-scene.js";
import { car, vehicles } from "./04-vehicles.js";
import { spawnP, vLocalToWorld } from "./05-player.js";
import { rr2 } from "./07-traffic.js";
import { flash } from "./14-law-loop.js";
import { mouse, pl } from "./18-combat-core.js";
import { netDirect } from "./23-online.js";
import { setFlats } from "./26-race-core.js";

// state owned by this file
export let _tw, _tys;

export function tyreWorld(v, k, out) {
  const w = v.raceSkin.userData.wheels[k];
  vLocalToWorld(v, w.sx, w.sz, out);
  out.y = v.pos.y + (v.wr || 0.36) * 0.9;
  return out;
}
export function raceOpponents() {
  const out = [];
  for (const v of vehicles) if (v.rival && v.raceSkinOn) out.push(v);
  for (const v of remoteVehs) if (v.raceSkinOn) out.push(v);
  return out;
}
// lock onto the tyre nearest the crosshair (screen centre while the mouse is captured)
export function bestTyre() {
  const W = mount.clientWidth, H = mount.clientHeight, cx = mouse.in ? mouse.x : W / 2, cy = mouse.in ? mouse.y : H / 2;
  let best = null, bs = Math.min(W, H) * 0.32;
  for (const v of raceOpponents()) {
    const d = v.pos.distanceTo(car.pos);
    if (d > 75 || d < 2) continue;
    for (let k = 0; k < v.raceSkin.userData.wheels.length; k++) {
      if (v.raceSkin.userData.wheels[k].flat) continue;
      tyreWorld(v, k, _tw);
      _tys.copy(_tw).project(camera);
      if (_tys.z > 1) continue;
      const sx = (_tys.x * 0.5 + 0.5) * W, sy = (-_tys.y * 0.5 + 0.5) * H, score = Math.hypot(sx - cx, sy - cy) + d * 0.6;
      if (score < bs) { bs = score; best = { v, k }; }
    }
  }
  return best;
}
export function punctureLocal(v, k) {
  const w = v.raceSkin.userData.wheels[k];
  if (w.flat) return;
  v.rr.flats++;
  let mask = 0; v.raceSkin.userData.wheels.forEach((x, j) => { if (x.flat || j === k) mask |= 1 << j; });
  setFlats(v, mask);
  tyreWorld(v, k, _tw);
  for (let i = 0; i < 16; i++) spawnP(_tw.x, _tw.y, _tw.z, rr2(-3, 3), rr2(1, 4), rr2(-3, 3), rr2(0.25, 0.5), 0.9, i % 3 ? 0x2a2a2e : 0xd8d9de, 1);
}
// a shot landed on a race car: tyre (if it's near one) or bodywork
export function raceShot(v, point) {
  if (!v.raceSkin) return false;
  let bk = -1, bd = 0.85;
  for (let k = 0; k < v.raceSkin.userData.wheels.length; k++) { tyreWorld(v, k, _tw); const d = Math.hypot(point.x - _tw.x, point.z - _tw.z); if (d < bd && point.y < v.pos.y + (v.wr || 0.36) * 2 + 0.25) { bd = d; bk = k; } }
  if (bk >= 0) {
    if (v.rival) punctureLocal(v, bk);
    else if (v.peerCar && !v.raceSkin.userData.wheels[bk].flat) { netDirect(v.peerId, { k: "tyre", w: bk }); tyreWorld(v, bk, _tw); for (let i = 0; i < 12; i++) spawnP(_tw.x, _tw.y, _tw.z, rr2(-3, 3), rr2(1, 4), rr2(-3, 3), rr2(0.25, 0.5), 0.9, i % 3 ? 0x2a2a2e : 0xd8d9de, 1); }
    pl.hitMark = 0.2;
    flash("TYRE HIT!", "#ffc23a", 0.8);
  } else {
    for (let i = 0; i < 5; i++) spawnP(point.x, point.y, point.z, rr2(-3, 3), rr2(1, 3), rr2(-3, 3), 0.08, 0.25, 0xffd07a, 1);
    if (v.rival) v.vel.multiplyScalar(0.985);
  }
  return true;
}

export function init() {
  /* ---------- drive-by on the raceway: aim at tyres, puncture them ---------- */
  _tw = new THREE.Vector3(), _tys = new THREE.Vector3();
}
