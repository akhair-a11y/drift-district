// R15.5 first person with a gun: the gun sits where you can see it, and the right mouse button brings its
// sights up to your eye.
//  - at the hip the gun is held out in the lower right of the view (long guns a little higher and closer),
//    level with where you look, and it moves with your walk and kicks with each shot;
//  - holding the right mouse button raises it until the line over its sights runs through the middle of the
//    screen (the crosshair, where the shots go), and the view zooms in a little: a smooth blend both ways;
//  - both hands go on the gun: the gun hand round the grip, the other hand under the foregrip (pistols: wrapped
//    under the gun hand), kept outside the gun so they don't sink into it.
// It runs after the camera each frame (35-step.js), so it works from the exact view you see: it moves your
// own arms (two-bone reach, gun-hold.js) and turns the gun in your hand, it doesn't draw a second gun. Reloads,
// pumps and bolts keep the other hand's motion from the reload (35b), carried along with the gun. While a
// gun comes out of or goes back to its holster (holsters.js), and for melee, the sniper scope, climbing,
// falling and vehicles, the normal body pose is left alone.
import * as THREE from "three";
import { camera } from "./00-scene.js";
import { player, session } from "./05-player.js";
import { modeIdx } from "./06-skids-input.js";
import { overlayT } from "./14-law-loop.js";
import { curW, gunGroup, gunModels, mouse, pl, scoped, WI } from "./18-combat-core.js";
import { reachArm } from "./gun-hold.js";
import { GUN_INFO } from "./gun-models.js";
import { swapping } from "./holsters.js";
import { airHop } from "./handed.js";
import { gunOffset, placeGun, stepGripHands } from "./grip-hands.js";
import { handShows } from "./holsters.js";

// per gun: hip spot (camera space: right, up, forward distance), how close the sights come to the eye,
// and how far the view zooms in while aiming (1 = not at all)
const LOOK = {
  pistol:   { hip: [0.13, -0.15, 0.36], eye: 0.34, zoom: 0.86 },
  revolver: { hip: [0.13, -0.15, 0.36], eye: 0.34, zoom: 0.86 },
  smg:      { hip: [0.1, -0.15, 0.27],  eye: 0.3, zoom: 0.8 },
  rifle:    { hip: [0.09, -0.16, 0.23], eye: 0.15, zoom: 0.76 },
  shotgun:  { hip: [0.09, -0.16, 0.23], eye: 0.15, zoom: 0.84 },
  sniper:   { hip: [0.09, -0.16, 0.23], eye: 0.15, zoom: 0.76 },
  rpg:      { hip: [0.25, -0.24, 0.2], eye: 0.08, zoom: 0.82 },
};
// the sight line of each model (gun space z, the height above the grip), found once from the model itself
const SIGHT = {};
const _b = new THREE.Box3(), _bv = new THREE.Vector3(), _mi = new THREE.Matrix4();
function sightOf(id, model) {
  if (SIGHT[id] != null) return SIGHT[id];
  // the highest point from the muzzle back to the grip: the sights (or the top of the slide / receiver)
  const info = GUN_INFO[id], tip = info ? info.tip[1] : -0.3;
  let top = -1;
  model.updateWorldMatrix(true, true);
  _mi.copy(model.matrixWorld).invert();
  model.traverse((o) => {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes.position || o.userData.warhead) return;
    const p = o.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      _bv.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).applyMatrix4(_mi);
      // front sight to just behind the grip: the line clears the receiver too (a tall SMG body)
      if (_bv.y < 0.06 && _bv.y > tip * 1.02 && Math.abs(_bv.x) < 0.03) top = Math.max(top, _bv.z);
    }
  });
  if (top < 0) { _b.setFromObject(model); top = 0.06; }
  return (SIGHT[id] = top + 0.006);
}

const EYE_BACK = 0.12;   // metres
const _gp = new THREE.Vector3(), _off = new THREE.Vector3(), _t0 = new THREE.Vector3(), _q0 = new THREE.Quaternion();
const st = { w: 0, aim: 0, zoom: 1, id: null, bob: 0, fovWas: null };
export const fpState = st;
const _q = new THREE.Quaternion(), _qHip = new THREE.Quaternion(), _qAim = new THREE.Quaternion(), _qk = new THREE.Quaternion();
const _qf = new THREE.Quaternion(), _qg = new THREE.Quaternion(), _qm = new THREE.Quaternion();
const _m = new THREE.Matrix4(), _basis = new THREE.Matrix4(), _p = new THREE.Vector3(), _hip = new THREE.Vector3(), _ads = new THREE.Vector3();
const _s = new THREE.Vector3(), _t = new THREE.Vector3(), _pole = new THREE.Vector3(), _loc = new THREE.Vector3(), _sc = new THREE.Vector3(1, 1, 1);
const _gm = new THREE.Matrix4(), _gw = new THREE.Matrix4(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
const ease = (k) => k * k * (3 - 2 * k), _eu = new THREE.Euler();

// gun space → camera space: barrel (-y) along the view, top (+z) up, so gun x = -camera x
_basis.makeBasis(_x.set(-1, 0, 0), _y.set(0, 0, 1), _z.set(0, 1, 0));
const GUN_IN_CAM = new THREE.Quaternion().setFromRotationMatrix(_basis);

// may the first-person gun pose run this frame?
function wanted() {
  if (modeIdx !== 1 || session.mode !== "foot" || scoped || overlayT > 0) return false;
  const w = curW();
  if (!w || w.melee || !LOOK[w.id]) return false;
  const model = gunModels[WI[w.id]];
  if (!model || !model.visible || !gunGroup.visible || swapping()) return false;
  const P = player;
  if (P.down || P.tumble || P.climb || P.attached || P.ragdoll || (P.air && !airHop(P.air))) return false;
  return true;
}

export function stepFpGun(dt) {
  stepFpPose(dt);
  // R15.6: the hands close round the gun (grip-hands.js), first and third person
  // mid-swap the hand holds the gun it is putting away or has just taken (holsters.js), not always the one picked
  const w = curW(), id = w && w.id === "bat" ? "bat" : w && !w.melee ? handShows(w.id) : null, model = id ? gunModels[WI[id]] : null;   // R15.7 the bat: both fists on it
  const busy = pl.reloadT > 0 || pl.ejectT > 0;
  stepGripHands(player.rig, gunGroup, model, id, !busy && id === w.id, (y) => underAt(id, y));
}
function stepFpPose(dt) {
  const on = wanted();
  st.w += ((on ? 1 : 0) - st.w) * Math.min(1, dt * (on ? 14 : 20));
  if (!on && st.w < 0.02) {
    // third person (and everything else): the gun bends at the wrist, the fist's wrist on the end of the forearm
    const cw = curW(), hid = cw && !cw.melee ? handShows(cw.id) : null;
    if (hid && gunModels[WI[hid]]) placeGun(gunGroup, hid);
    else if (cw && cw.melee && cw.id !== "fists" && cw.id !== "bat") gunGroup.position.set(0, -0.25, 0);   // an empty hand keeps the gun where it let go (the bat: bat-hold.js places it)
    st.w = 0; st.aim = 0; restoreFov(dt); return;
  }
  const w = curW();
  if (!LOOK[w.id] || !gunModels[WI[w.id]]) { restoreFov(dt); return; }
  const L = LOOK[w.id], model = gunModels[WI[w.id]], r = player.rig;
  if (st.id !== w.id) { st.id = w.id; st.aim = Math.min(st.aim, 0.3); }
  const aimOn = on && mouse.r && pl.reloadT <= 0 && !(pl.ejectT > 0 && w.id === "sniper");
  st.aim += ((aimOn ? 1 : 0) - st.aim) * Math.min(1, dt * 11);
  const a = ease(Math.min(1, Math.max(0, st.aim)));
  // the eye back over the shoulders (it sits 16 cm ahead of them for an open view): the arms can then reach
  _x.set(0, 0, -1).applyQuaternion(camera.quaternion); _x.y = 0;
  if (_x.lengthSq() > 1e-4) camera.position.addScaledVector(_x.normalize(), -EYE_BACK * st.w);
  camera.updateMatrixWorld();

  // ---- where the gun goes, in camera space
  const moving = Math.min(1, (player.animSpeed || 0) / 5);
  st.bob += dt * (6 + 3 * moving) * (moving > 0.05 ? 1 : 0.15);
  const bob = (1 - a * 0.85) * moving;
  const kick = pl.recoil || 0;
  const relK = pl.reloadT > 0 ? Math.sin(Math.min(1, 1 - pl.reloadT / (pl.reloadLen || w.reload || 1)) * Math.PI) : 0;
  // hip
  _hip.set(L.hip[0] + Math.cos(st.bob) * 0.012 * bob, L.hip[1] + Math.abs(Math.sin(st.bob)) * 0.016 * bob - relK * 0.06, -L.hip[2] + kick * 0.05);
  // sights: the sight point (0, ~grip, sightZ) on the view axis, L.eye ahead of the eye
  const sz = sightOf(w.id, model); st.sightZ = sz;
  _ads.set(0, -sz, -L.eye - 0.03 + kick * 0.035);   // gun origin so the sight line runs through the middle
  _p.lerpVectors(_hip, _ads, a);
  // orientation: level with the view; at the hip a slight cant inward, tilted for a reload; kick lifts the muzzle
  _qHip.setFromEuler(_eu.set(relK * 0.5, 0.05 + relK * 0.3, -0.06 - relK * 0.5)).multiply(GUN_IN_CAM);
  _qAim.copy(GUN_IN_CAM);
  _q.slerpQuaternions(_qHip, _qAim, a);
  _qk.setFromAxisAngle(_x.set(1, 0, 0), kick * (0.25 - a * 0.12));
  _q.premultiply(_qk);
  // to world: the model's wanted world matrix
  _gm.compose(_p, _q, _sc).premultiply(camera.matrixWorld);
  // gunGroup's world transform = model's world × inverse(model local)
  model.updateMatrix();
  _gw.copy(_gm).multiply(_m.copy(model.matrix).invert());
  _gw.decompose(_t, _qg, _s);   // _t: the gun group's origin, _qg: its world turn
  // the gun hand holds the grip lower down, so the hand sits under the sight line instead of up against it:
  // the gun's origin is that far from the palm point (the fist's wrist on the end of the forearm, grip-hands.js)
  gunOffset(w.id, _off).multiplyScalar(st.w);
  _t0.copy(_t);                                  // where the gun group's origin goes
  _gp.copy(_off).negate().applyQuaternion(_qg);
  _t.add(_gp);                                   // where the palm goes

  // ---- the other hand's spot on the gun, in gun space, taken before anything moves (reload, pump, bolt)
  r.foreR.updateWorldMatrix(true, false);
  const busy = pl.reloadT > 0 || pl.ejectT > 0;
  if (busy) { r.foreR.localToWorld(_loc.set(0, -0.25, 0)); model.updateWorldMatrix(true, false); model.worldToLocal(_loc); }
  else supportSpot(w.id, _loc);

  // ---- gun hand to the grip: elbow down and out to the gun side
  // the gun is built along the forearm (the fingers lie along the barrel), so the elbow goes where the forearm
  // points down the barrel as nearly as the arm allows: straight back from the grip, a little down
  r.armL.getWorldPosition(_sh);
  _q0.copy(gunGroup.quaternion);
  // the gun bends at the wrist, so the palm's place is found in a few rounds: reach, turn and place the gun,
  // then move the palm by however far the gun still is from where it should be
  for (let it = 0; it < 3; it++) {
    _pole.set(0, -0.35, 1).applyQuaternion(camera.quaternion).multiplyScalar(0.25).add(_t).sub(_sh).normalize();
    reachArm(r.armL, r.foreL, _t, _pole, st.w);
    // the gun turned in the hand to its wanted direction
    r.foreL.updateWorldMatrix(true, false);
    r.foreL.matrixWorld.decompose(_s, _qf, _x);
    _qm.copy(_qf).invert().multiply(_qg);
    gunGroup.quaternion.copy(_q0).slerp(_qm, st.w);
    // and the gun sits that far from the palm, in the forearm's frame, bent at the wrist (grip-hands.js)
    _gp.copy(_off).applyQuaternion(gunGroup.quaternion);
    gunGroup.position.set(0, -0.25, 0).add(_gp);
    if (st.w > 0) { _gp.copy(gunGroup.position); placeGun(gunGroup, w.id); gunGroup.position.lerp(_gp, 1 - st.w); }
    gunGroup.updateWorldMatrix(false, false);
    _gp.setFromMatrixPosition(gunGroup.matrixWorld);
    _t.add(_gp.sub(_t0).negate());
  }
  gunGroup.updateWorldMatrix(false, true);

  // ---- other hand on the gun
  // long guns: the support shoulder rolls forward and in (as protract() does in third person, further here; only the
  // arms show in first person), so the hand reaches the foregrip instead of stopping at the magazine
  if (w.long) { r.armR.position.z = Math.max(r.armR.position.z, FP_PROTRACT * st.w); r.armR.updateWorldMatrix(true, false); }
  model.updateWorldMatrix(true, false);
  model.localToWorld(_s.copy(_loc));
  if (!busy) reachable(r, model, w.id, _loc, _s, REACH - 0.06 * a);
  // elbow out to the side: the fingers go across under the gun
  _pole.set(-1, -0.45, 0).applyQuaternion(camera.quaternion).normalize();
  reachArm(r.armR, r.foreR, _s, _pole, st.w);
  // how far each hand ended from its spot (checks; an arm can only reach so far)
  r.foreL.updateWorldMatrix(true, false); r.foreR.updateWorldMatrix(true, false);
  st.gunErr = r.foreL.localToWorld(_x.set(0, -0.25, 0)).distanceTo(_t);
  st.supCam = camera.worldToLocal(_y.copy(_s)).toArray().map((v) => +v.toFixed(3)); st.gunCam = camera.worldToLocal(_y.copy(_t)).toArray().map((v) => +v.toFixed(3));
  st.supErr = r.foreR.localToWorld(_x.set(0, -0.25, 0)).distanceTo(_s);

  // ---- zoom
  const z = 1 + (L.zoom - 1) * a * st.w;
  st.zoom = z;
  if (z < 0.999) { camera.fov *= z; camera.updateProjectionMatrix(); }
}
function restoreFov() { st.zoom = 1; }

// the support hand can only reach so far: slide its spot back along the gun toward the gun hand until the arm
// reaches it, so the hand is always on the gun (it never hangs in the air short of it), and always a hand's
// thickness under the gun's underside where it ends up (under the handguard, or under a magazine)
const REACH = 0.5, FP_PROTRACT = 0.18, _sh = new THREE.Vector3(), _try = new THREE.Vector3();
function reachable(r, model, id, loc, out, reach = REACH) {
  r.armR.getWorldPosition(_sh);
  if (out.distanceTo(_sh) <= reach) return;
  const wrap = id === "pistol" || id === "revolver" || id === "smg";   // round the gun hand, not under the gun (or its magazine)
  const at = (k, v) => { const y = 0.02 + (loc.y - 0.02) * k; return model.localToWorld(v.set(loc.x, y, wrap ? loc.z : Math.min(loc.z, underAt(id, y) - HAND_T))); };
  let lo = 0, hi = 1;   // fraction of the way from the grip (y = 0.02) to the wanted spot
  for (let i = 0; i < 10; i++) {
    const k = (lo + hi) / 2;
    if (at(k, _try).distanceTo(_sh) <= reach) lo = k; else hi = k;
  }
  at(lo, out);
}
// the gun's underside along its length (gun space z by y), measured once per gun from the model
const HAND_T = 0.03, UNDER = {};
function underAt(id, y) {
  let U = UNDER[id];
  if (!U) {
    const model = gunModels[WI[id]], info = GUN_INFO[id], tip = info ? info.tip[1] : -0.4, N = 40;
    U = UNDER[id] = { y0: tip, y1: 0.08, lo: new Float32Array(N + 1).fill(Infinity) };
    model.updateWorldMatrix(true, true); _mi.copy(model.matrixWorld).invert();
    model.traverse((o) => {
      if (!o.isMesh || !o.geometry || !o.geometry.attributes.position || o.userData.warhead) return;
      const p = o.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        _bv.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).applyMatrix4(_mi);
        if (Math.abs(_bv.x) > 0.04) continue;
        const f = (_bv.y - U.y0) / (U.y1 - U.y0) * N;
        for (let j = Math.max(0, Math.floor(f - 0.8)); j <= Math.min(N, Math.ceil(f + 0.8)); j++) U.lo[j] = Math.min(U.lo[j], _bv.z);
      }
    });
    // spans with nothing under them (past the muzzle, gaps) take the nearest measured underside; none at all: 0
    for (let j = 0; j <= N; j++) if (!isFinite(U.lo[j])) {
      let k = 1; while (k <= N && !isFinite(U.lo[j - k] ?? Infinity) && !isFinite(U.lo[j + k] ?? Infinity)) k++;
      const a = U.lo[j - k], b = U.lo[j + k];
      U.lo[j] = Math.min(isFinite(a) ? a : Infinity, isFinite(b) ? b : Infinity);
      if (!isFinite(U.lo[j])) U.lo[j] = 0;
    }
  }
  const f = Math.min(1, Math.max(0, (y - U.y0) / (U.y1 - U.y0))) * (U.lo.length - 1);
  return U.lo[Math.round(f)];
}
// the support hand's spot (gun space): under the foregrip, a hand's thickness below the gun's underside so it
// grips the outside; pistols: wrapped under the gun hand
const SUP = {};
function supportSpot(id, out) {
  if (!SUP[id]) {
    const info = GUN_INFO[id];
    let y = info ? info.sup[1] : -0.15, under = -0.04;
    if (id === "pistol" || id === "revolver" || id === "smg") { y = 0.012; under = -0.075; }   // the compact SMG: two hands on the grip, like a pistol
    else under = underAt(id, y) - HAND_T;
    SUP[id] = [0, y, under];
  }
  return out.fromArray(SUP[id]);
}
