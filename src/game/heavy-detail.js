// Detail kit for the big vehicles (truck, bus, ambulance, fire truck): bumpers, grilles, mirrors, window pillars,
// marker lamps, exhaust stack, cargo-box ribs, roof unit and so on, merged into at most four meshes per vehicle
// (dark trim, chrome, light panels, lit markers). Visual only: every mesh is userData.noFit, nothing is inside the cab.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { TRUCK_CAB, boxMat, chromeMat2, colorMerge, darkTrim, lampGlowMat, mergeGeos } from "./04-vehicles.js";

const AMBER = [1, 0.55, 0.08], RED = [0.9, 0.05, 0.05], SIGN = [1, 0.62, 0.15];
const GEO = {};   // per kind: { trim, chrome, light, glow } (shared by every vehicle of that kind)

const bx = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const rbx = (w, h, d, x, y, z, r = 0.05) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, Math.min(w, h, d) * 0.45)).translate(x, y, z);
const cyl = (r, len, x, y, z, axis = "y") => { const g = new THREE.CylinderGeometry(r, r, len, 12); if (axis === "z") g.rotateX(Math.PI / 2); if (axis === "x") g.rotateZ(Math.PI / 2); return g.translate(x, y, z); };

// a grille: dark panel with chrome slats, on a front face at z (facing +z when dir = 1)
function grille(T, C, w, h, y, z, slats, dir = 1) {
  T.push(bx(w, h, 0.03, 0, y, z));
  for (let k = 0; k < slats; k++) C.push(bx(w - 0.06, 0.022, 0.02, 0, y - h / 2 + (h * (k + 0.5)) / slats, z + dir * 0.02));
}
// a side mirror on an arm, both sides: arm from the body side (x0) out to the head
function mirrors(T, x0, y, z, reach = 0.22, hh = 0.3) {
  for (const s of [-1, 1]) {
    T.push(bx(reach, 0.03, 0.03, s * (x0 + reach / 2), y, z));
    T.push(rbx(0.06, hh, 0.16, s * (x0 + reach), y - hh / 2 + 0.05, z, 0.025));
  }
}
function build(kind) {
  const T = [], C = [], L = [], G = [];
  if (kind === "truck") {         // body [2.1, 0.72, 5.6, 0.62], cab 2.0 x 1.25 x 1.6 at y 1.605 z 1.75, cargo box to z 0.85
    T.push(rbx(2.16, 0.24, 0.2, 0, 0.42, 2.86, 0.06), rbx(2.12, 0.18, 0.14, 0, 0.4, -2.84, 0.05));   // bumpers
    grille(T, C, 0.92, 0.3, 0.78, 2.806, 5);
    mirrors(T, 1.0, 1.95, 2.42);
    C.push(cyl(0.065, 1.75, 0.93, 1.85, 0.9));                                     // exhaust stack behind the cab
    C.push(cyl(0.075, 0.12, 0.93, 2.75, 0.9));                                     // stack tip
    for (let z = -2.55; z <= 0.65; z += 0.535) for (const s of [-1, 1]) C.push(bx(0.025, 1.78, 0.05, s * 1.082, 1.95, z));   // cargo-box ribs
    C.push(bx(0.03, 1.78, 0.025, 0, 1.95, -2.762));                                // rear door seam
    for (const s of [-1, 1]) for (const y of [1.4, 2.5]) C.push(bx(0.5, 0.04, 0.03, s * 0.3, y, -2.766));   // door bars
    for (const x of [-0.3, 0, 0.3]) G.push([bx(0.1, 0.05, 0.06, x, 2.255, 2.4), AMBER]);   // cab roof marker lamps
    for (const s of [-1, 1]) for (const z of [-2.4, -0.8, 0.6]) G.push([bx(0.02, 0.05, 0.08, s * 1.056, 0.8, z), AMBER]);   // side markers
  } else if (kind === "bus") {    // body [2.5, 0.95, 11, 0.78], upper to y 3.0, glass band y 1.875..2.625 z -5.1..4.3
    T.push(rbx(2.54, 0.26, 0.16, 0, 0.45, 5.56, 0.06), rbx(2.54, 0.26, 0.16, 0, 0.45, -5.56, 0.06));   // bumpers
    T.push(bx(1.7, 0.26, 0.03, 0, 2.82, 5.515));                                   // destination sign housing
    G.push([bx(1.5, 0.13, 0.01, 0, 2.82, 5.535), SIGN]);                          // lit destination strip
    grille(T, C, 1.6, 0.42, 0.95, -5.51, 6, -1);                                   // rear engine grille
    for (let z = -4.7; z <= 4.0; z += 1.2) for (const s of [-1, 1]) T.push(bx(0.02, 0.76, 0.09, s * 1.268, 2.25, z));   // window pillars
    for (const s of [-1, 1]) {
      T.push(bx(0.03, 0.03, 0.3, s * 1.2, 2.95, 5.65), rbx(0.07, 0.34, 0.16, s * 1.2, 2.7, 5.82, 0.03));   // mirrors on forward arms
      T.push(new THREE.BoxGeometry(0.62, 0.02, 0.02).rotateZ(s * 0.35).translate(s * 0.45, 1.72, 5.53));   // wipers
    }
    L.push(rbx(1.4, 0.22, 2.3, 0, 3.11, -1.2, 0.08));                             // roof air-con unit
    for (const s of [-1, 1]) for (const z of [-4.8, -2.4, 0, 2.4, 4.8]) G.push([bx(0.02, 0.05, 0.1, s * 1.256, 0.62, z), AMBER]);   // side markers
    for (const x of [-0.8, 0.8]) G.push([bx(0.12, 0.05, 0.06, x, 3.03, 5.45), AMBER], [bx(0.12, 0.05, 0.06, x, 3.03, -5.45), RED]);
  } else if (kind === "ems") {    // body [2.0, 0.85, 5.3, 0.74], cab glass to z 1.9, patient box y 1.17..2.47 z -2.65..0.95
    T.push(rbx(2.06, 0.2, 0.16, 0, 0.4, 2.7, 0.06), rbx(2.04, 0.18, 0.14, 0, 0.4, -2.7, 0.05));   // bumpers
    grille(T, C, 0.9, 0.28, 0.82, 2.656, 4);
    mirrors(T, 0.93, 1.62, 1.84, 0.18, 0.26);
    C.push(bx(0.03, 1.12, 0.025, 0, 1.82, -2.662));                                // rear door seam
    for (const s of [-1, 1]) C.push(bx(0.025, 0.22, 0.04, s * 0.12, 1.75, -2.67));   // rear door handles
    for (const s of [-1, 1]) for (const z of [-2.55, 0.85]) G.push([bx(0.12, 0.08, 0.06, s * 0.86, 2.5, z), z < 0 ? RED : AMBER]);   // box corner lamps
    for (const s of [-1, 1]) G.push([bx(0.02, 0.05, 0.1, s * 1.006, 0.8, -1.5), AMBER]);
  } else if (kind === "fire") {   // body [2.45, 1.0, 8.2, 0.85], crew cab z 1.7..4.0 y 1.35..2.9, equipment body z -4..1.3
    T.push(rbx(2.52, 0.28, 0.22, 0, 0.45, 4.18, 0.07), rbx(2.5, 0.22, 0.16, 0, 0.42, -4.15, 0.05));   // bumpers
    grille(T, C, 1.1, 0.42, 1.02, 4.106, 6);
    mirrors(T, 1.225, 2.45, 3.86);
    for (let z = -3.6; z <= 1.0; z += 0.92) for (const s of [-1, 1]) T.push(bx(0.02, 1.0, 0.03, s * 1.232, 1.95, z));   // compartment seams
    for (const s of [-1, 1]) for (let z = -3.14; z <= 0.6; z += 0.92) C.push(bx(0.03, 0.03, 0.22, s * 1.24, 1.62, z));   // compartment handles
    for (const s of [-1, 1]) for (const z of [-3.9, 1.2]) G.push([bx(0.02, 0.06, 0.1, s * 1.231, 1.15, z), AMBER]);
    for (const x of [-0.9, 0.9]) G.push([bx(0.14, 0.06, 0.06, x, 2.53, -3.99), RED]);
  }
  return {
    trim: T.length ? mergeGeos(T) : null, chrome: C.length ? mergeGeos(C) : null,
    light: L.length ? mergeGeos(L) : null, glow: G.length ? colorMerge(G) : null,
  };
}
export function dressHeavy(v, kind) {
  const set = GEO[kind] || (GEO[kind] = build(kind));
  for (const [geo, mat, shadow] of [[set.trim, darkTrim, true], [set.chrome, chromeMat2, true], [set.light, boxMat, true], [set.glow, lampGlowMat, false]]) {
    if (!geo) continue;
    geo.userData.shared = true;
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = shadow;
    m.userData.noFit = true;
    v.body.add(m);
  }
}

// traffic (instanced, 07-traffic.js): the same rounded body as a stolen one, plus the same detail sets, at real size
const RB = (w, h, d, x, y, z) => new RoundedBoxGeometry(w, h, d, 3, Math.min(0.14, Math.min(w, h, d) * 0.22)).translate(x, y, z);
export function heavyTrafficGeos(kind, ty) {
  const b = ty.body, u = ty.up, set = GEO[kind] || (GEO[kind] = build(kind));
  const paint = [RB(b[0], b[1], b[2], 0, b[3], 0)];
  let cargo = null;
  if (ty.box) { paint.push(RB(TRUCK_CAB[0], TRUCK_CAB[1], TRUCK_CAB[2], 0, TRUCK_CAB[3], TRUCK_CAB[4])); cargo = RB(u[0], u[1], u[2], 0, u[3], u[4]); }
  else if (ty.upPaint) paint.push(RB(u[0], u[1], u[2], 0, u[3], u[4]));
  return { paint: mergeGeos(paint), cargo, ...set, mats: { trim: darkTrim, chrome: chromeMat2, light: boxMat, glow: lampGlowMat, cargo: boxMat } };
}
