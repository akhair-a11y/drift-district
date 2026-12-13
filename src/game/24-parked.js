// real parked cars near you
import * as THREE from "three";
import { pCab, pMesh, props } from "./02-city-build.js";
import { buildFromTraffic, car, disposeVehicle, vehicles } from "./04-vehicles.js";
import { session } from "./05-player.js";
import { TTYPES, focusPos } from "./07-traffic.js";
import { onTrackPos } from "./27-race-track.js";

// state owned by this file
export let PARKED, PARK_TYPES, _zeroM, _pm, parkT;

export function parkedShow(o, on) {
  if (on) {
    _pm.makeScale(o.sx, o.sy, o.sz); _pm.setPosition(o.x, 0.2 + o.sy / 2, o.z); pMesh.setMatrixAt(o.i, _pm);
    _pm.makeScale(o.vertical ? 1.6 : 2.0, 0.55, o.vertical ? 2.0 : 1.6); _pm.setPosition(o.x, 1.2, o.z); pCab.setMatrixAt(o.ci, _pm);
  } else { pMesh.setMatrixAt(o.i, _zeroM); pCab.setMatrixAt(o.ci, _zeroM); }
  if (o.c) o.c.off = !on;
  pMesh.instanceMatrix.needsUpdate = pCab.instanceMatrix.needsUpdate = true;
}
export function updateParked(dt) {
  parkT -= dt;
  if (parkT > 0) return;
  parkT = 0.5;
  const fx = focusPos.x, fz = focusPos.z;
  let live = 0;
  for (const o of PARKED) {
    if (!o.v) continue;
    const v = o.v;
    if (vehicles.indexOf(v) < 0) { o.v = null; o.taken = true; continue; }   // gone (wrecked / cleaned up)
    if (Math.hypot(v.pos.x - o.x, v.pos.z - o.z) > 3 || (v === car && session.mode !== "foot")) {   // someone drove it off: the spot stays empty
      if (Math.hypot(v.pos.x - o.x, v.pos.z - o.z) > 3) { o.v = null; o.taken = true; v.parkSpot = null; continue; }
    }
    if (Math.hypot(o.x - fx, o.z - fz) > 130 && v !== car) { disposeVehicle(v); o.v = null; parkedShow(o, true); continue; }
    live++;
  }
  if (onTrackPos(car.pos.x, car.pos.z)) return;
  const near = PARKED.filter((o) => !o.v && !o.taken && Math.abs(o.x - fx) < 95 && Math.abs(o.z - fz) < 95)
    .sort((a, b) => Math.hypot(a.x - fx, a.z - fz) - Math.hypot(b.x - fx, b.z - fz));
  for (const o of near) {
    if (live >= 10) break;
    if (Math.hypot(o.x - fx, o.z - fz) > 92) break;
    const ty = PARK_TYPES[(o.i * 7) % PARK_TYPES.length];
    const v = buildFromTraffic(ty, ty.taxi ? 0xf2c12e : o.col);
    v.parkSpot = o;
    v.heading = o.vertical ? ((o.i % 2) ? 0 : Math.PI) : ((o.i % 2) ? Math.PI / 2 : -Math.PI / 2);
    v.pos.set(o.x, 0, o.z); v.vel.set(0, 0, 0);
    v.group.position.copy(v.pos); v.group.rotation.y = v.heading;
    o.v = v; parkedShow(o, false); live++;
  }
}

export function init() {
  /* =====================================================================
     PARKED CARS — the cars along the curbs near you are real: get in and go.
     ===================================================================== */
  PARKED = props.filter((o) => !o.bar && o.ci != null);
  PARK_TYPES = ["sedan", "sedan", "suv", "taxi", "super", "van", "sedan", "suv"].map((n) => TTYPES.find((t) => t.name === n));
  _zeroM = new THREE.Matrix4().makeScale(0, 0, 0), _pm = new THREE.Matrix4();
  parkT = 0;
}
