// Parked cars: every spot in parking-spots.js (curbs, car parks, garages, decks, the dealership) is a real car.
//   near you   a full vehicle (buildFromTraffic): get in with F and drive, push it, dent it, blow it up
//   further    drawn as instanced cars: the Blender model's far-away version (tools/blender/lod.py) in NEW, the
//              code-built shape in CLASSIC, standing on a static collider so you still can't drive through them
// Cheap by design: at most LIVE.max full cars (plus every one within LIVE.always metres), LIVE.perTick built per half
// second, the far ones as a few instanced meshes. An explosion nearby wakes the cars around it first, so they take
// the blast (and chain) like any other car. Online: a spot someone drives off from stays empty in every game (the
// host keeps the list and sends it with the world, 31-online-sync.js).
import * as THREE from "three";
import { carCols, pCab, pMesh, props } from "./02-city-build.js";
import { buildFromTraffic, car, carModelMode, disposeVehicle, lampGlowMat, vehicles } from "./04-vehicles.js";
import { session } from "./05-player.js";
import { TTYPES, focusPos, tGlassMatV, tPaintMat, tTrimMat, tWheel } from "./07-traffic.js";
import { isGuest, scene } from "./00-scene.js";
import { netEvent } from "./23-online.js";
import { onTrackPos } from "./27-race-track.js";
import { MODEL_OF, MODELS, lodParts } from "./car-model.js";
import { PARK_SPOTS, addParkSpot, parkHooks } from "./parking-spots.js";
import { NEWMAP } from "./map-mode.js";
import { worldCurbSpots } from "./world-build.js";
import { addCollider, lastCollider, nearColliders } from "./01-city-layout.js";
import { SPAWN } from "./06-skids-input.js";

export const LIVE = { max: 8, always: 30, radius: 80, dropAt: 130, perTick: 2, wakeMax: 16, far: 360, farMax: 120, classicNear: 16 };   // (CLASSIC: the nearest 16 far ones in the old shape, the rest light)
export const parkStats = { live: 0, far: 0, built: 0, woke: 0 };
export const parkTaken = new Set();   // host: spots taken in any game
// state owned by this file
export let PARKED, PARK_TYPES, _zeroM, _pm, parkT;
const FAR = {};   // per model key: { meshes: {paint, ...} (swaps NEW/CLASSIC), lod: {paint, ...} (always the light model, CLASSIC's further ones), neu, classic, n, nl }
let farTyre, farMode = null, farT = 0;
const EMPTY = new THREE.BufferGeometry();
const _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _o = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _m = new THREE.Matrix4(), _c = new THREE.Color(), _up = new THREE.Vector3(0, 1, 0);

const typeOf = (o) => o.ty || (o.ty = TTYPES.find((t) => t.name === o.type) || PARK_TYPES[(o.id * 7) % PARK_TYPES.length]);
const keyOf = (ty) => MODEL_OF[ty.taxi ? "taxi" : ty.name] || "sedan";
const colOf = (o) => (typeOf(o).taxi ? 0xf2c12e : o.col ?? 0x7c8896);

// on: the spot's collider stands in for the car (the far, instanced one); off while the real car is out
export function parkedShow(o, on) {
  if (o.c) o.c.off = !on;
}
function spawn(o) {
  const v = buildFromTraffic(typeOf(o), colOf(o));
  v.parkSpot = o;
  v.heading = o.heading;
  v.pos.set(o.x, o.y || 0, o.z); v.vel.set(0, 0, 0);
  v.group.position.copy(v.pos); v.group.rotation.y = v.heading;
  o.v = v; parkedShow(o, false);
  parkStats.built++;
  return v;
}
// someone drove off in it, or it was wrecked: the spot stays empty, in every game online
function take(o, tell = true) {
  if (o.taken) return;
  o.taken = true;
  if (o.c) o.c.off = true;
  if (tell) { if (isGuest()) netEvent("pk", { s: o.id }); else parkTaken.add(o.id); }
}
export function parkTakenList() { return parkTaken.size ? [...parkTaken] : null; }
// host: a guest took one; guest: the host's list. A parked car I'm driving stays mine.
export function markParkTaken(ids) {
  if (!PARKED) return;
  for (const id of [].concat(ids || [])) {
    const o = PARK_SPOTS[id];
    if (!o) continue;
    if (!isGuest()) parkTaken.add(id);
    if (o.taken) continue;
    if (o.v && !(o.v === car && session.mode !== "foot") && vehicles.indexOf(o.v) >= 0) disposeVehicle(o.v);
    if (o.v) o.v.parkSpot = null;
    o.v = null;
    take(o, false);
  }
  farT = 0;
}
// the parked cars within r of a point become real ones now (an explosion is about to reach them)
export function wakeParkedNear(x, z, y, r) {
  if (!PARKED) return;
  let n = 0;
  for (const o of PARKED) {
    if (n >= LIVE.wakeMax) break;
    if (o.v || o.taken || Math.abs((o.y || 0) - (y || 0)) > 5 || Math.hypot(o.x - x, o.z - z) > r) continue;
    spawn(o); parkStats.woke++; n++;
  }
  if (n) farT = 0;
}
export function updateParked(dt) {
  const mode = carModelMode();
  if (mode !== farMode) syncFar(mode);
  parkT -= dt; farT -= dt;
  if (parkT <= 0) {
    parkT = 0.5;
    const fx = focusPos.x, fz = focusPos.z;
    let live = 0;
    for (const o of PARKED) {
      if (!o.v) continue;
      const v = o.v;
      if (vehicles.indexOf(v) < 0) { o.v = null; take(o); farT = 0; continue; }   // gone (cleaned up)
      if (Math.hypot(v.pos.x - o.x, v.pos.z - o.z) > 3) { o.v = null; v.parkSpot = null; take(o); farT = 0; continue; }   // driven (or pushed) off
      if (Math.hypot(o.x - fx, o.z - fz) > LIVE.dropAt && v !== car) {
        disposeVehicle(v); o.v = null; farT = 0;
        if (v.wreck || v.health < 60) take(o); else parkedShow(o, true);   // a wreck doesn't come back as new
        continue;
      }
      live++;
    }
    if (!onTrackPos(car.pos.x, car.pos.z)) {
      const near = [];
      for (const o of PARKED) {
        if (o.v || o.taken || Math.abs(o.x - fx) > LIVE.radius || Math.abs(o.z - fz) > LIVE.radius) continue;
        const d = Math.hypot(o.x - fx, o.z - fz);
        if (d <= LIVE.radius) near.push([d, o]);
      }
      near.sort((a, b) => a[0] - b[0]);
      let built = 0;
      for (const [d, o] of near) {
        if (built >= LIVE.perTick) break;
        if (live >= LIVE.max && d > LIVE.always) break;
        spawn(o); live++; built++; farT = 0;
      }
    }
    parkStats.live = live;
  }
  if (farT <= 0) { farT = 0.5; drawFar(); }
}

// ---------------------------------------------------------------- the far ones
function buildFar() {
  const tyreGeo = new THREE.CylinderGeometry(1, 1, 1, 10, 1).rotateZ(Math.PI / 2);
  farTyre = new THREE.InstancedMesh(tyreGeo, tWheel.material, LIVE.farMax * 4);   // (materials the traffic already uses: no new shaders to build mid-game)
  farTyre.frustumCulled = false; farTyre.count = 0; farTyre.visible = false;
  scene.add(farTyre);
  const mats = { paint: tPaintMat, paint2: tPaintMat, glass: tGlassMatV, trim: tTrimMat, lamps: lampGlowMat };
  for (const key of new Set(PARK_TYPES.map(keyOf))) {
    const ty = TTYPES.find((t) => t.name === key) || PARK_TYPES[0], shp = ty.shape || PARK_TYPES[0].shape, L = lodParts(key);
    const F = (FAR[key] = { meshes: {}, lod: {}, n: 0, nl: 0 });
    F.classic = { paint: shp.body, paint2: shp.roof || null, glass: shp.glass, trim: shp.trim, lamps: shp.glow || null, wheelX: ty.wx ?? ty.body[0] / 2 - 0.06 };
    F.neu = L ? { paint: L.paint, paint2: null, glass: L.glass, trim: L.trim, lamps: L.lamps, wheelX: MODELS[key].wheelX } : F.classic;
    for (const set of ["meshes", "lod"]) for (const part in mats) {
      if (set === "lod" && (!L || part === "paint2")) continue;
      const m = new THREE.InstancedMesh(set === "lod" ? F.neu[part] : EMPTY, mats[part], LIVE.farMax);
      if (part === "paint" || part === "paint2") m.setColorAt(0, _c.setHex(0xffffff));   // (before count = 0)
      m.castShadow = false; m.receiveShadow = part === "paint";   // (no shadows cast this far out: they cost more than they show)
      if (part === "glass") m.renderOrder = 2;
      m.frustumCulled = false; m.count = 0; m.visible = false;
      scene.add(m); F[set][part] = m;
    }
  }
}
function syncFar(mode) {
  farMode = mode;
  for (const key in FAR) {
    const F = FAR[key], set = mode === "classic" ? F.classic : F.neu;
    for (const part in F.meshes) F.meshes[part].geometry = set[part] || EMPTY;
  }
  farT = 0;
}
function drawFar() {
  if (!farTyre) return;
  const fx = focusPos.x, fz = focusPos.z, cap = LIVE.farMax, classic = farMode === "classic";
  const list = [];
  for (const o of PARKED) {
    if (o.v || o.taken) continue;
    const d = Math.hypot(o.x - fx, o.z - fz);
    if (d < LIVE.far) list.push([d, o]);
  }
  list.sort((a, b) => a[0] - b[0]);
  for (const key in FAR) FAR[key].n = FAR[key].nl = 0;
  let w = 0, n = 0;
  for (let i = 0; i < list.length && n < cap; i++) {
    const o = list[i][1], ty = typeOf(o), F = FAR[keyOf(ty)];
    if (!F) continue;
    const light = classic && n >= LIVE.classicNear && F.lod.paint, M = light ? F.lod : F.meshes;
    const j = light ? F.nl++ : F.n++, set = classic && !light ? F.classic : F.neu;
    n++;
    _q.setFromAxisAngle(_up, o.heading);
    _o.set(o.x, o.y || 0, o.z);
    _m.compose(_o, _q, _s.set(1, 1, 1));
    for (const part in M) M[part].setMatrixAt(j, _m);
    _c.setHex(colOf(o));
    M.paint.setColorAt(j, _c); if (M.paint2) M.paint2.setColorAt(j, _c);
    const wr = ty.wr, wx = set.wheelX, wz = ty.wz ?? ty.body[2] / 2 - 0.85;
    _s.set(0.24, wr, wr);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      _p.set(sx * wx, wr, sz * wz).applyQuaternion(_q).add(_o);
      _m.compose(_p, _q, _s);
      farTyre.setMatrixAt(w++, _m);
    }
  }
  for (const key in FAR) {
    const F = FAR[key];
    for (const [M, cnt] of [[F.meshes, F.n], [F.lod, F.nl]]) for (const part in M) {
      const m = M[part];
      m.count = cnt; m.visible = cnt > 0 && m.geometry !== EMPTY; m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
  farTyre.count = w; farTyre.visible = w > 0; farTyre.instanceMatrix.needsUpdate = true;
  parkStats.far = n;
}

export function init() {
  /* =====================================================================
     PARKED CARS — every parked car is real: near you a full car, further off an instanced one.
     ===================================================================== */
  PARK_TYPES = ["sedan", "sedan", "suv", "taxi", "super", "van", "sedan", "suv"].map((n) => TTYPES.find((t) => t.name === n));
  _zeroM = new THREE.Matrix4().makeScale(0, 0, 0), _pm = new THREE.Matrix4();
  // the curbside cars of 02-city-build.js join the lot cars (city-designs.js lotCar) in the one list; their boxes go
  if (NEWMAP && !PARK_SPOTS.some((o) => o.kind === "curb")) {
    // stage 27 new map: curb spots along the streets and avenues of the road network (world-build.js)
    const hit = (x0, x1, z0, z1) => nearColliders((x0 + x1) / 2, (z0 + z1) / 2, 6).some((c) => c.x0 < x1 && c.x1 > x0 && c.z0 < z1 && c.z1 > z0 && (c.y0 || 0) < 3);
    worldCurbSpots(hit, SPAWN ? SPAWN.x : 1e9, SPAWN ? SPAWN.z : 1e9).forEach((s, i) => {
      addCollider(s.x - s.hx, s.x + s.hx, s.z - s.hz, s.z + s.hz, s.y + 1.5, s.y);
      addParkSpot({ x: s.x, z: s.z, y: s.y, heading: s.heading, col: carCols[(i * 5) % carCols.length], kind: "curb", c: lastCollider,
        ty: PARK_TYPES[(i * 7) % PARK_TYPES.length] });
    });
  }
  if (!PARK_SPOTS.some((o) => o.kind === "curb")) {
    for (const o of props) {
      if (o.bar || o.gone || o.ci == null) continue;   // gone: on a road a stage 27 section dropped
      pMesh.setMatrixAt(o.i, _zeroM); pCab.setMatrixAt(o.ci, _zeroM);
      addParkSpot({ x: o.x, z: o.z, y: 0, heading: o.vertical ? ((o.i % 2) ? 0 : Math.PI) : ((o.i % 2) ? Math.PI / 2 : -Math.PI / 2),
        col: o.col, kind: "curb", c: o.c, ty: PARK_TYPES[(o.i * 7) % PARK_TYPES.length] });
    }
    pMesh.instanceMatrix.needsUpdate = pCab.instanceMatrix.needsUpdate = true;
  }
  PARKED = PARK_SPOTS;
  for (const o of PARKED) { o.v = null; o.taken = false; if (o.c) o.c.off = false; }
  parkTaken.clear();
  parkT = 0; farT = 0; farMode = null;
  buildFar();
  parkHooks.wake = wakeParkedNear;
}
// (scripts/check-parked.mjs)
export function farMeshes() { return farTyre ? [farTyre, ...Object.values(FAR).flatMap((F) => [...Object.values(F.meshes), ...Object.values(F.lod)])] : []; }
