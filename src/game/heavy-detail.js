// Detail kit for the big vehicles (truck, bus, ambulance, fire truck): bumpers, grilles, mirrors, window pillars,
// marker lamps, exhaust stack, cargo-box ribs, roof unit and so on, merged into at most four meshes per vehicle
// (dark trim, chrome, light panels, lit markers). Visual only: every mesh is userData.noFit, nothing is inside the cab.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { TRUCK_CAB, boxMat, chromeMat2, colorMerge, darkTrim, lampGlowMat, mergeGeos, shapeGlassMat } from "./04-vehicles.js";

const AMBER = [1, 0.55, 0.08], RED = [0.9, 0.05, 0.05], SIGN = [1, 0.62, 0.15], WHITE = [1, 0.97, 0.9], DASH = [0.25, 0.6, 0.85];
const GEO = {};   // per kind: { trim, chrome, light, glow } (shared by every vehicle of that kind)

const bx = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const rbx = (w, h, d, x, y, z, r = 0.05) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, Math.min(w, h, d) * 0.45)).translate(x, y, z);
const cyl = (r, len, x, y, z, axis = "y") => { const g = new THREE.CylinderGeometry(r, r, len, 12); if (axis === "z") g.rotateX(Math.PI / 2); if (axis === "x") g.rotateZ(Math.PI / 2); return g.translate(x, y, z); };

// a square bar from a to b (thickness t), for frame tubes, swingarms and pipes
const _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _z = new THREE.Vector3(0, 0, 1);
function bar(a, b, t) {
  _a.set(...a); _b.set(...b);
  const len = _a.distanceTo(_b), g = new THREE.BoxGeometry(t, t, len);
  _q.setFromUnitVectors(_z, _b.clone().sub(_a).normalize());
  g.applyMatrix4(_m.makeRotationFromQuaternion(_q));
  return g.translate((_a.x + _b.x) / 2, (_a.y + _b.y) / 2, (_a.z + _b.z) / 2);
}
// stretch a geometry's vertices with f(x, y, z) -> [x, y, z] (local, before it is moved into place)
function warp(g, f) {
  const p = g.attributes.position.array;
  for (let i = 0; i < p.length; i += 3) { const r = f(p[i], p[i + 1], p[i + 2]); p[i] = r[0]; p[i + 1] = r[1]; p[i + 2] = r[2]; }
  if (g.index) g.computeVertexNormals();   // (an unindexed rounded box keeps its own smooth normals: close enough for a taper)
  return g;
}
// motorbike painted panels (wheels at z +-0.68, radius 0.34, ground y 0): a round tank, a tail that narrows and
// rises to the back, and a nose fairing that narrows to the front. New geometry each call (the tank and tail dent).
export function bikePanels() {
  const tank = warp(new THREE.SphereGeometry(1, 18, 12), (x, y, z) => [x * 0.2, Math.max(y, -0.35) * 0.15, z * 0.33]).translate(0, 0.9, 0.24);
  const tail = warp(new RoundedBoxGeometry(0.3, 0.16, 0.62, 2, 0.05), (x, y, z) => { const t = (0.31 - z) / 0.62; return [x * (1 - 0.45 * t), y * (1 - 0.3 * t) + 0.09 * t, z]; }).translate(0, 0.86, -0.78);
  const fairing = warp(new RoundedBoxGeometry(0.44, 0.34, 0.4, 2, 0.08), (x, y, z) => { const t = (z + 0.2) / 0.4; return [x * (1 - 0.35 * t), y * (1 - 0.22 * t) - 0.03 * t, z]; }).translate(0, 0.96, 0.78);
  const screen = new THREE.BoxGeometry(0.32, 0.2, 0.015).rotateX(-0.9).translate(0, 1.17, 0.86);
  return { tank, tail, fairing, screen };
}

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
  if (kind === "bike") {          // engine, frame, seat, exhaust, bars, lamps (panels come from bikePanels)
    T.push(rbx(0.3, 0.24, 0.46, 0, 0.4, 0.02, 0.06));                              // crankcase
    T.push(rbx(0.34, 0.26, 0.2, 0, 0, 0, 0.04).rotateX(0.35).translate(0, 0.62, 0.2));   // cylinder block, leaning forward
    for (const y of [-0.06, 0, 0.06]) C.push(bx(0.37, 0.012, 0.21, 0, y, 0).rotateX(0.35).translate(0, 0.62, 0.2));   // cooling fins
    T.push(bx(0.34, 0.3, 0.04, 0, 0, 0).rotateX(0.25).translate(0, 0.68, 0.46));   // radiator
    T.push(rbx(0.3, 0.09, 0.42, 0, 0.86, -0.24, 0.04), rbx(0.24, 0.08, 0.28, 0, 0.95, -0.62, 0.035));   // rider and pillion seats
    T.push(rbx(0.14, 0.035, 0.44, 0, 0.73, 0.7, 0.015));                           // front fender
    T.push(bar([0, 0.82, -1.05], [0, 0.6, -1.17], 0.04));                          // plate bracket
    L.push(bx(0.2, 0.12, 0.015, 0, 0.58, -1.18));                                  // number plate
    T.push(bx(0.03, 0.06, 0.66, 0.13, 0.38, -0.34));                               // chain guard
    T.push(rbx(0.18, 0.1, 0.06, 0, 1.1, 0.66, 0.02));                              // dash
    for (const s of [-1, 1]) {
      C.push(bar([s * 0.12, 0.92, 0.6], [s * 0.14, 0.52, -0.25], 0.05));          // frame spars
      C.push(bar([s * 0.11, 0.5, -0.22], [s * 0.11, 0.34, -0.68], 0.05));         // swingarm
      T.push(bx(0.2, 0.035, 0.035, s * 0.19, 1.07, 0.6));                          // clip-on bars
      T.push(cyl(0.022, 0.1, s * 0.31, 1.07, 0.6, "x"));                           // grips
      T.push(bx(0.02, 0.13, 0.02, s * 0.2, 1.17, 0.72), rbx(0.11, 0.06, 0.03, s * 0.23, 1.25, 0.72, 0.012));   // mirrors
      C.push(cyl(0.018, 0.1, s * 0.19, 0.44, -0.2, "x"), cyl(0.016, 0.08, s * 0.17, 0.56, -0.5, "x"));   // footpegs
      C.push(bar([s * 0.08, 0.55, 0.32], [s * 0.08, 0.27, 0.14], 0.045));          // exhaust headers
      C.push(bar([s * 0.08, 0.27, 0.14], [0.06, 0.26, -0.2], 0.045));
      G.push([bx(0.05, 0.03, 0.04, s * 0.17, 0.92, 0.9), AMBER], [bx(0.04, 0.03, 0.03, s * 0.1, 0.9, -1.1), AMBER]);   // indicators
      G.push([bx(0.12, 0.03, 0.02, 0, 0, 0).rotateZ(s * 0.3).translate(s * 0.08, 0.99, 0.985), WHITE]);   // running-light strips
    }
    C.push(bar([0.06, 0.26, -0.2], [0.17, 0.46, -0.5], 0.05));                     // link pipe
    C.push(new THREE.CylinderGeometry(0.075, 0.065, 0.5, 14).rotateX(Math.PI / 2 - 0.3).translate(0.17, 0.55, -0.72));   // silencer
    C.push(bar([0, 0.52, -0.3], [0, 0.85, -0.55], 0.05));                          // rear shock
    G.push([bx(0.16, 0.04, 0.02, 0, 0.97, -1.095), RED]);                          // tail light bar
    G.push([bx(0.13, 0.06, 0.01, 0, 1.11, 0.628), DASH]);                          // dash screen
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
  const mats = { trim: darkTrim, chrome: chromeMat2, light: boxMat, glow: lampGlowMat, cargo: boxMat, glass: shapeGlassMat };
  if (kind === "bike") { const P = bikePanels(); return { paint: mergeGeos([P.tank, P.tail, P.fairing]), glass: P.screen, ...set, mats }; }
  const paint = [RB(b[0], b[1], b[2], 0, b[3], 0)];
  let cargo = null;
  if (ty.box) { paint.push(RB(TRUCK_CAB[0], TRUCK_CAB[1], TRUCK_CAB[2], 0, TRUCK_CAB[3], TRUCK_CAB[4])); cargo = RB(u[0], u[1], u[2], 0, u[3], u[4]); }
  else if (ty.upPaint) paint.push(RB(u[0], u[1], u[2], 0, u[3], u[4]));
  return { paint: mergeGeos(paint), cargo, ...set, mats };
}
