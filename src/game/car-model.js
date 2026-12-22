// Blender-made car models: the Ayan GT (your own car), the sedan body (traffic sedans, taxis, police cruisers), and
// the SUV, supercar and van bodies.
//
// tools/blender/ (ayan_gt.py, car_kit.py + cars/*.py) builds each model in Blender; tools/blender/build.sh exports it as
// a .glb (assets/models/) and packs a compact copy of it into src/game/models/<name>.glb.js (base64), so every model
// is there the moment the game starts (read once, at start-up, before any car is built: nothing loads mid-play, and the
// headless checks see it too). This file reads those with small readers of its own (no GLTFLoader: only meshes and
// material names are needed) and dresses a car with one (dressCar), or gives instanced traffic its parts (trafficParts).
//
// The old code-built ("classic") parts stay on the car, hidden, so Settings > Graphics > Car model can switch back
// and forth. Physics, seats, doors, damage, paint, rims and online play are the same in both: the model only replaces
// what you see. Each mode has its own seat-fit key, so nobody pokes out of either body.
import * as THREE from "three";
import { creaseNormals } from "./car-detail.js";
import GT_GLB from "./models/ayan-gt.glb.js";
import SEDAN_GLB from "./models/sedan.glb.js";
import SUV_GLB from "./models/suv.glb.js";
import SUPER_GLB from "./models/super.glb.js";
import VAN_GLB from "./models/van.glb.js";
import TRUCK_GLB from "./models/truck.glb.js";
import BUS_GLB from "./models/bus.glb.js";
import EMS_GLB from "./models/ems.glb.js";
import FIRE_GLB from "./models/fire.glb.js";
import BIKE_GLB from "./models/bike.glb.js";
import MUSCLE_GLB from "./models/muscle.glb.js";
import LUXURY_GLB from "./models/luxury.glb.js";
import TRAIL_GLB from "./models/trail.glb.js";
import PICKUP_GLB from "./models/pickup.glb.js";
import SEDAN_LOD from "./models/sedan-lod.glb.js";
import SUV_LOD from "./models/suv-lod.glb.js";
import SUPER_LOD from "./models/super-lod.glb.js";
import VAN_LOD from "./models/van-lod.glb.js";

// ---------------------------------------------------------------- a minimal .glb reader (meshes + material names)
const COMP = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
function b64bytes(s) {
  const bin = atob(s), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
// returns Map(node name -> [{ pos: Float32Array, nor: Float32Array, idx: Uint32Array | null, mat: material name }])
export function readGLB(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error("car model: not a glb");
  const jl = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jl)));
  const b0 = 20 + jl + 8, bin = bytes.subarray(b0, b0 + dv.getUint32(20 + jl, true));
  const bdv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  const get = {
    5120: (o) => bdv.getInt8(o), 5121: (o) => bdv.getUint8(o), 5122: (o) => bdv.getInt16(o, true),
    5123: (o) => bdv.getUint16(o, true), 5125: (o) => bdv.getUint32(o, true), 5126: (o) => bdv.getFloat32(o, true),
  };
  const read = (ai) => {
    const a = json.accessors[ai], bv = json.bufferViews[a.bufferView], n = SIZE[a.type], T = COMP[a.componentType];
    const off = (bv.byteOffset || 0) + (a.byteOffset || 0), stride = bv.byteStride || n * T.BYTES_PER_ELEMENT;
    const out = new Float32Array(a.count * n), g = get[a.componentType];
    const norm = a.normalized ? (T === Int8Array ? 127 : T === Uint8Array ? 255 : T === Int16Array ? 32767 : T === Uint16Array ? 65535 : 1) : 1;
    for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) {
      const x = g(off + i * stride + k * T.BYTES_PER_ELEMENT) / norm;
      out[i * n + k] = a.normalized && T !== Uint8Array && T !== Uint16Array ? Math.max(-1, x) : x;
    }
    return out;
  };
  const parts = new Map(), m4 = new THREE.Matrix4(), n3 = new THREE.Matrix3(), v = new THREE.Vector3();
  for (const node of json.nodes) {
    if (node.mesh == null) continue;
    m4.identity();
    if (node.matrix) m4.fromArray(node.matrix);
    else m4.compose(new THREE.Vector3().fromArray(node.translation || [0, 0, 0]), new THREE.Quaternion().fromArray(node.rotation || [0, 0, 0, 1]), new THREE.Vector3().fromArray(node.scale || [1, 1, 1]));
    n3.getNormalMatrix(m4);
    const list = [];
    for (const pr of json.meshes[node.mesh].primitives) {
      const pos = read(pr.attributes.POSITION), nor = read(pr.attributes.NORMAL);
      for (let i = 0; i < pos.length; i += 3) {
        v.fromArray(pos, i).applyMatrix4(m4).toArray(pos, i);
        v.fromArray(nor, i).applyMatrix3(n3).normalize().toArray(nor, i);
      }
      const idx = pr.indices != null ? Uint32Array.from(read(pr.indices)) : null;
      list.push({ pos, nor, idx, mat: pr.material != null ? json.materials[pr.material].name : "" });
    }
    parts.set(node.name, list);
  }
  return parts;
}
// the game's compact copy of a packed .glb (tools/blender/compact.mjs): same millimetre positions and triangles, normals
// worked out here (area-weighted per vertex; the exporter already split vertices at sharp edges). Same shape as readGLB.
export function readModel(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) !== "DDM1") throw new Error("car model: not a packed model");
  const hl = dv.getUint32(4, true), head = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + hl)));
  let o = 8 + hl;
  const i16 = () => { const x = dv.getInt16(o, true); o += 2; return x; };
  const parts = new Map();
  for (const node of head.nodes) {
    const list = [];
    for (const pr of node.prims) {
      const nv = pr.nv, pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3);
      for (let k = 0; k < 3; k++) { let q = 0; for (let i = 0; i < nv; i++) { q += i16(); pos[i * 3 + k] = q / 1000; } }
      let idx = null;
      if (pr.ni) { idx = new Uint32Array(pr.ni); let hi = 0; for (let i = 0; i < pr.ni; i++) { const x = hi - i16(); idx[i] = x; if (x >= hi) hi = x + 1; } }
      const nt = idx ? idx.length / 3 : nv / 3;
      for (let t = 0; t < nt; t++) {
        const a = (idx ? idx[t * 3] : t * 3) * 3, b = (idx ? idx[t * 3 + 1] : t * 3 + 1) * 3, c = (idx ? idx[t * 3 + 2] : t * 3 + 2) * 3;
        const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
        const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        for (const j of [a, b, c]) { nor[j] += nx; nor[j + 1] += ny; nor[j + 2] += nz; }
      }
      for (let i = 0; i < nor.length; i += 3) {
        const l = Math.hypot(nor[i], nor[i + 1], nor[i + 2]) || 1;
        nor[i] /= l; nor[i + 1] /= l; nor[i + 2] /= l;
      }
      list.push({ pos, nor, idx, mat: pr.mat >= 0 ? head.mats[pr.mat] : "" });
    }
    parts.set(node.name, list);
  }
  return parts;
}
// one part as one geometry: its primitives merged, a group per material (in the order given by mats())
function partGeo(list) {
  let nv = 0, ni = 0;
  for (const p of list) { nv += p.pos.length / 3; ni += p.idx ? p.idx.length : p.pos.length / 3; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), idx = new Uint32Array(ni), mats = [];
  const g = new THREE.BufferGeometry();
  let ov = 0, oi = 0;
  for (const p of list) {
    const n = p.pos.length / 3, start = oi;
    pos.set(p.pos, ov * 3); nor.set(p.nor, ov * 3);
    if (p.idx) for (let i = 0; i < p.idx.length; i++) idx[oi++] = p.idx[i] + ov;
    else for (let i = 0; i < n; i++) idx[oi++] = ov + i;
    let mi = mats.indexOf(p.mat); if (mi < 0) { mats.push(p.mat); mi = mats.length - 1; }
    g.addGroup(start, oi - start, mi);
    ov += n;
  }
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  g.setIndex(new THREE.BufferAttribute(nv > 65535 ? idx : Uint16Array.from(idx), 1));
  g.computeBoundingBox(); g.computeBoundingSphere();
  return { geo: g, mats };
}
// a single geometry's vertex colours from its material groups (for vertex-coloured materials like the rims)
function tint(geo, mats, cols) {
  const n = geo.attributes.position.count, c = new Float32Array(n * 3);
  for (const gr of geo.groups) {
    const col = cols[mats[gr.materialIndex]] || [1, 1, 1];
    for (let i = gr.start; i < gr.start + gr.count; i++) { const k = geo.index.getX(i); c[k * 3] = col[0]; c[k * 3 + 1] = col[1]; c[k * 3 + 2] = col[2]; }
  }
  geo.setAttribute("color", new THREE.BufferAttribute(c, 3));
}

// ---------------------------------------------------------------- the models
// name: seat-fit key; wheels: "own", or another model whose rim and tyre this one shares (scaled from its wr to this
// wr, tyreW narrows it); wheelX: wheel centre x under this body; plates: heights of the front and rear number plates
export const MODELS = {
  gt: { glb: GT_GLB, name: "Ayan GT", wheels: "own", wr: 0.38, wheelX: 0.8, plates: [0.43, 0.5] },
  sedan: { glb: SEDAN_GLB, name: "Sedan", wheels: "gt", wr: 0.36, tyreW: 0.85, wheelX: 0.8, plates: [0.47, 0.6] },
  suv: { glb: SUV_GLB, name: "SUV", wheels: "gt", wr: 0.42, tyreW: 0.9, wheelX: 0.84, plates: [0.67, 0.75] },
  super: { glb: SUPER_GLB, name: "Supercar", wheels: "gt", wr: 0.36, tyreW: 1, wheelX: 0.84, plates: [0.43, 0.52] },
  van: { glb: VAN_GLB, name: "Van", wheels: "gt", wr: 0.4, tyreW: 0.9, wheelX: 0.84, plates: [0.7, 0.65] },
  // the big ones (tools/blender/heavy_kit.py): wheels stay where the classic ones are
  truck: { glb: TRUCK_GLB, name: "Box Truck", wheels: "gt", wr: 0.44, tyreW: 1, wheelX: 0.99, plates: [0.62, 0.75] },
  bus: { glb: BUS_GLB, name: "City Bus", wheels: "gt", wr: 0.5, tyreW: 1, wheelX: 1.19, plates: [0.62, 0.8] },
  ems: { glb: EMS_GLB, name: "Ambulance", wheels: "gt", wr: 0.42, tyreW: 1, wheelX: 0.94, plates: [0.6, 0.7] },
  fire: { glb: FIRE_GLB, name: "Fire Truck", wheels: "gt", wr: 0.52, tyreW: 1, wheelX: 1.165, plates: [0.62, 0.8] },
  // the motorcycle (tools/blender/bike.py): one wheel each end on the centre line, a small plate under the tail only
  bike: { glb: BIKE_GLB, name: "Motorcycle", wheels: "gt", wr: 0.34, tyreW: 0.45, wheelX: 0, plateAt: [[0.6, -1.136, 1]], plateW: 0.2 },
  // stage 15.4: two cars from the CC0 "Rally Cars Low Poly 3D Models" pack (Kayque Rotondo; assets/models/CREDITS-cars.md), split into
  // the parts above by tools/cars/pack-car.mjs: a rear-drive coupe as the muscle car and a sports pickup
  muscle: { glb: MUSCLE_GLB, name: "Muscle Car", wheels: "gt", wr: 0.336, tyreW: 0.95, wheelX: 0.795, plates: [0.5, 0.6] },
  luxury: { glb: LUXURY_GLB, name: "Luxury Sedan", wheels: "gt", wr: .357, tyreW: .98, wheelX: .851, plates: [.55,.63] },
  trail: { glb: TRAIL_GLB, name: "Off-road SUV", wheels: "gt", wr: .375, tyreW: 1.06, wheelX: .902, plates: [.62,.73] },
  pickup: { glb: PICKUP_GLB, name: "Pickup", wheels: "gt", wr: 0.334, tyreW: 0.95, wheelX: 0.753, plates: [0.52, 0.62] },
};
// which traffic types wear which model (per car: buildFromTraffic; instanced: 07-traffic.js)
export const MODEL_OF = { sedan: "sedan", taxi: "sedan", suv: "suv", super: "super", van: "van", truck: "truck", bus: "bus", bike: "bike", muscle: "muscle", pickup: "pickup", luxury: "luxury", trail: "trail" };
export const GT_WHEEL_X = MODELS.gt.wheelX;   // the GT's new body is the same width but its wheels tuck in under it (classic: 0.88)
const CACHE = {};
const _rc = new THREE.Raycaster(), _o = new THREE.Vector3(), _d = new THREE.Vector3(0, -1, 0);
// highest point of some meshes (or geometries) straight above (x, z), in the car's own space
export function topAt(list, x, z) {
  _rc.set(_o.set(x, 9, z), _d);
  let best = -Infinity;
  for (const m of list) {
    const t = m.isMesh ? new THREE.Mesh(m.geometry) : new THREE.Mesh(m);
    if (m.isMesh) { t.position.copy(m.position); t.quaternion.copy(m.quaternion); t.scale.copy(m.scale); }
    t.updateMatrixWorld();
    const h = _rc.intersectObject(t)[0];
    if (h) best = Math.max(best, h.point.y);
  }
  return best;
}
export function carModel(key) {
  if (CACHE[key]) return CACHE[key];
  const D = MODELS[key];
  const raw = readModel(b64bytes(D.glb));
  const P = {};
  for (const [name, list] of raw) P[name] = partGeo(list);
  // the painted body is dented per car, so it's kept non-indexed with crease normals like the classic body (car-detail.js)
  const body = P.Body.geo.toNonIndexed();
  body.computeBoundingBox();
  creaseNormals(body, 40);
  P.Body = { geo: body, mats: P.Body.mats };
  // rims use the game's rim material (vertex coloured, multiplied by the rim colour you pick in the garage)
  if (P.Rim) tint(P.Rim.geo, P.Rim.mats, { rim_face: [1, 1, 1], rim_lip: [1.15, 1.15, 1.15], rim_dark: [0.22, 0.22, 0.24], disc: [0.42, 0.42, 0.44] });
  // the tail light bar uses the lamp glow material (vertex coloured red); the lenses use the car's own tail material
  tint(P.Tail.geo, P.Tail.mats, { lamp_glow: [0.85, 0.05, 0.06], lamp_tail: [1, 1, 1] });
  // the big ones' marker lamps (amber on the sides and cab, red at the back), on the same glow material
  if (P.Glow) tint(P.Glow.geo, P.Glow.mats, { lamp_amber: [1, 0.55, 0.08], lamp_glow: [0.85, 0.05, 0.06] });
  // headlamps: positioned at their own centre (a crash breaks the one on the side that was hit)
  for (const k of ["LampL", "LampR"]) {
    const c = P[k].geo.boundingBox.getCenter(new THREE.Vector3());
    P[k].geo.translate(-c.x, -c.y, -c.z); P[k].at = c;
  }
  // number plates on the new nose and tail: found by casting onto the body, 15 mm proud of it
  const bm = new THREE.Mesh(body, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })), rc = new THREE.Raycaster();
  const plate = [], far = Math.max(-body.boundingBox.min.z, body.boundingBox.max.z) + 1;
  const spots = D.plateAt || [[D.plates[0], null, -1], [D.plates[1], null, 1]];   // [y, z (null: on the body), which end]
  for (const [y, z0, dir] of spots) {
    let z = z0;
    if (z == null) {
      rc.set(new THREE.Vector3(0, y, -dir * far), new THREE.Vector3(0, 0, dir));
      const h = rc.intersectObject(bm)[0];
      z = h ? h.point.z - dir * 0.015 : -dir * 2.12;
    }
    const g = new THREE.PlaneGeometry(D.plateW || 0.52, 0.12);
    if (dir > 0) g.rotateY(Math.PI);
    plate.push(g.translate(0, y, z));
  }
  const pg = new THREE.BufferGeometry();
  {
    const ps = plate.map((g) => g.toNonIndexed()), cat = (k) => new Float32Array(ps.flatMap((g) => [...g.attributes[k].array]));
    const pos = cat("position"), nor = cat("normal"), uv = cat("uv");
    pg.setAttribute("position", new THREE.BufferAttribute(pos, 3)); pg.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); pg.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  }
  P.Plates = { geo: pg, mats: ["plate"] };
  for (const k in P) P[k].geo.userData.shared = true;
  P.Body.geo.userData.shared = false;   // only cloned
  P.bodyMesh = bm;
  P.def = D;
  if (D.wheels !== "own") { const Wm = carModel(D.wheels); P.Rim = Wm.Rim; P.Tyre = Wm.Tyre; P.wheelScale = D.wr / Wm.def.wr; }
  else P.wheelScale = 1;
  P.lift = {};
  return (CACHE[key] = P);
}
export function gtModel() { return carModel("gt"); }

// ---------------------------------------------------------------- dressing a car
// draws nothing (no colour, no depth); "transparent" so bullets go through it (glass-break.js), opacity 1 so the seat fit counts it
const HULL_MAT = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, transparent: true, opacity: 1 });
// M: the game's materials by name (paint, glass, trim, chrome, cabin, housing, lamp_head, lamp_tail, lamp_glow, rim, tyre, plate)
// Body children marked userData.keep (a taxi sign, a light bar) stay in both modes; liftWithRoof() keeps them on the roof.
export function dressCar(v, key, M) {
  const P = carModel(key);
  const mk = (part, parent = v.body, shadow = true) => {
    const mats = part.mats.map((n) => M[n] || M.trim);
    const m = new THREE.Mesh(part.geo, mats.length === 1 ? mats[0] : mats);
    m.castShadow = shadow;
    parent.add(m);
    return m;
  };
  const classic = { meshes: [], lamps: v.lamps.slice(), wheel: v.wheels.map((w) => ({ x: w.g.position.x, h: w.h.geometry, hs: w.h.scale.clone(), t: w.t.geometry, ts: w.t.scale.clone() })) };
  const neu = { meshes: [], lamps: [] };
  // (a bike's wheels hang off its body, not the car group: they stay, only their geometry swaps below)
  for (const c of v.body.children) if (!v.doors.some((d) => d.pivot === c) && !v.wheels.some((w) => w.g === c) && !c.userData.keep) classic.meshes.push(c);
  // body: its own copy (it dents), plus the glasshouse, trim, brightwork, lamps, plates and the dashboard
  const geo = P.Body.geo.clone();
  v.geoms.push(geo);
  const body = mk({ geo, mats: P.Body.mats });
  body.receiveShadow = true;
  v.dents.push({ mesh: body, geo, orig: geo.attributes.position.array.slice() });
  const cab = mk(P.Cabin); cab.renderOrder = 2;
  const parts = [body, cab, mk(P.Trim), mk(P.Chrome, v.body, false), mk(P.Tail, v.body, false), mk(P.Plates, v.body, false)];
  const dash = mk(P.Dash, v.body, false); dash.userData.noFit = true; parts.push(dash);
  if (P.Glow) parts.push(mk(P.Glow, v.body, false));
  if (P.Liner) parts.push(mk(P.Liner, v.body, false));   // stage 15.4 models: the cabin lining
  if (P.Inner) parts.push(mk(P.Inner, v.body, false));   // ...and the body's inner panels (bed walls, wheel tubs: painted, not dented)
  if (P.Hull) {   // ...and the cabin's closed hull, never drawn: it's what the seat fit (seat-fit.js) keeps people inside
    const h = new THREE.Mesh(P.Hull.geo, HULL_MAT);
    h.userData.fitHull = true; h.castShadow = false; h.renderOrder = -1;
    v.body.add(h); parts.push(h);
  }
  for (const k of ["LampL", "LampR"]) {
    const l = mk(P[k], v.body, false); l.position.copy(P[k].at);
    neu.lamps.push(l); parts.push(l);
  }
  neu.meshes.push(...parts);
  // doors: the new skin goes on the same hinge; the classic panel, door card and handle are swapped out
  for (const d of v.doors) {
    const side = d.side > 0 ? "L" : "R", dk = (d.hingeZ > 0 || !P["DoorR" + side] ? "DoorF" : "DoorR") + side;
    if (!P[dk]) continue;   // (a bike's door is a stand-in with nothing on it)
    const kids = d.pivot.children.slice();
    const skin = mk(P[dk], d.pivot);
    skin.position.copy(d.pivot.position).multiplyScalar(-1);
    skin.userData.doorSkin = true;
    d.skin = skin;
    neu.meshes.push(skin);
    if (P[dk + "Win"]) {   // stage 15.4 models: the door's window and its frame as their own mesh on the same hinge
      const gl = mk(P[dk + "Win"], d.pivot, false);
      gl.position.copy(skin.position); gl.renderOrder = 2;
      neu.meshes.push(gl);
    }
    const decal = kids.slice(1).find((c) => c.isMesh && c.material && c.material.map);
    for (const c of kids) if (c !== decal) classic.meshes.push(c);   // the old inner door card pokes through the slimmer new doors; the new skin has its own inner face
    if (decal) {   // the "Ayan" door decal: moved onto the new door's surface
      const rc = new THREE.Raycaster(), wp = new THREE.Vector3(d.pivot.position.x + d.side * 1, d.pivot.position.y, d.pivot.position.z + decal.position.z);
      rc.set(wp, new THREE.Vector3(-d.side, 0, 0));
      const h = rc.intersectObject(new THREE.Mesh(P[dk].geo, P.bodyMesh.material))[0];
      d.decalX = { classic: decal.position.x, neu: h ? h.point.x - d.pivot.position.x + d.side * 0.006 : decal.position.x };
      d.decal = decal;
    }
  }
  v.cm = { key, classic, neu, lift: [], mode: null };
  setCarMode(v, M.mode || "new");
}
export function dressGT(v, M) { dressCar(v, "gt", M); }
// things on the roof (a police light bar, a taxi sign) ride on whichever roof is showing; z: where they sit
export function liftWithRoof(v, meshes, z) {
  const C = v.cm;
  if (!C) return;
  const P = carModel(C.key);
  if (P.lift[z] == null) {
    const dy = topAt([P.Body.geo, P.Cabin.geo], 0, z) - topAt(C.classic.meshes, 0, z);
    P.lift[z] = Number.isFinite(dy) ? dy : 0;
  }
  for (const m of meshes) {
    const L = { m, y0: m.position.y, dy: P.lift[z] };
    C.lift.push(L);
    m.position.y = L.y0 + (C.mode === "classic" ? 0 : L.dy);
  }
}
// switch one car between its Blender model ("new") and the code-built one ("classic")
export function setCarMode(v, mode) {
  const C = v.cm;
  if (!C || C.mode === mode) return;
  const on = mode !== "classic";
  C.mode = mode;
  for (const m of C.classic.meshes) m.visible = !on;
  for (const m of C.neu.meshes) m.visible = on;
  for (const m of (on ? C.classic.lamps : C.neu.lamps)) m.visible = false;
  const lamps = on ? C.neu.lamps : C.classic.lamps;
  for (const m of lamps) m.visible = !v.wreck;
  v.lamps = lamps;
  const P = carModel(C.key), D = P.def, k = P.wheelScale, tw = D.tyreW || 1;
  v.wheels.forEach((w, i) => {
    const c = C.classic.wheel[i], s = Math.sign(c.x) || 1;
    if (on) {
      w.h.geometry = P.Rim.geo; w.h.scale.set(s * k * tw, k, k);
      w.t.geometry = P.Tyre.geo; w.t.scale.set(k * tw, k, k);
      w.g.position.x = s * D.wheelX;
    } else {
      w.h.geometry = c.h; w.h.scale.copy(c.hs);
      w.t.geometry = c.t; w.t.scale.copy(c.ts);
      w.g.position.x = c.x;
    }
  });
  for (const d of v.doors) if (d.decal) d.decal.position.x = on ? d.decalX.neu : d.decalX.classic;
  for (const L of C.lift) L.m.position.y = L.y0 + (on ? L.dy : 0);
  v.fitKey = on ? D.name + "|blender" : undefined;   // seats are fitted (and furnished) per body
  v.interiorKey = null;
}
export const setGTMode = setCarMode;

// ---------------------------------------------------------------- instanced traffic (07-traffic.js)
// one geometry per instanced part, split by material (r128 tints every material of an instanced mesh with the
// instance colour, so paint has to be its own mesh), plus where the lamps are
function pick(list, names) {
  let n = 0, coloured = false;
  const src = [];
  for (const { geo, mats, at } of list) {
    const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position.array, q = g.attributes.normal.array, cl = g.attributes.color ? g.attributes.color.array : null;
    for (const gr of (geo.groups.length ? geo.groups : [{ start: 0, count: p.length / 3, materialIndex: 0 }])) {
      if (!names.includes(mats[gr.materialIndex])) continue;
      src.push({ p, q, cl, s: gr.start, c: gr.count, at }); n += gr.count; if (cl) coloured = true;
    }
  }
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = coloured ? new Float32Array(n * 3).fill(1) : null;
  let o = 0;
  for (const { p, q, cl, s, c, at } of src) {
    pos.set(p.subarray(s * 3, (s + c) * 3), o * 3); nor.set(q.subarray(s * 3, (s + c) * 3), o * 3);
    if (cl && col) col.set(cl.subarray(s * 3, (s + c) * 3), o * 3);   // (vertex-coloured glow: the red tail bar, amber markers)
    if (at) for (let i = o; i < o + c; i++) { pos[i * 3] += at.x; pos[i * 3 + 1] += at.y; pos[i * 3 + 2] += at.z; }
    o += c;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  if (col) g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}
export function trafficParts(key) {
  const P = carModel(key);
  if (P.traffic) return P.traffic;
  const doors = Object.keys(P).filter((k) => k.startsWith("Door")).map((k) => P[k]);
  const all = [P.Body, P.Cabin, ...doors, ...(P.Inner ? [P.Inner] : [])];
  const lamps = ["LampL", "LampR"].map((k) => ({ ...P[k], at: P[k].at }));
  return (P.traffic = {
    body: pick(all, ["paint"]),
    glass: pick([P.Cabin, ...doors], ["glass"]),
    trim: pick([...all, P.Trim, P.Dash, ...(P.Liner ? [P.Liner] : [])], ["trim", "cabin", "housing"]),
    cargo: pick(all, ["cargo"]),
    chrome: pick([P.Chrome], ["chrome"]),
    plate: P.Plates.geo,
    glow: pick(P.Glow ? [P.Tail, P.Glow] : [P.Tail], ["lamp_glow", "lamp_amber"]),
    head: pick(lamps, ["lamp_head"]),
    tail: pick([P.Tail], ["lamp_tail"]),
    wheelX: P.def.wheelX, tyreW: P.def.tyreW || 1,
  });
}

// ---------------------------------------------------------------- far away (parked cars, 24-parked.js)
// tools/blender/lod.py: the whole car in about 900 triangles, as four instanceable parts: paint, glass, trim and
// the lamps (vertex coloured: white at the front, red at the back)
export const LODS = { sedan: SEDAN_LOD, suv: SUV_LOD, super: SUPER_LOD, van: VAN_LOD };
const LOD_CACHE = {};
export function lodParts(key) {
  if (LOD_CACHE[key]) return LOD_CACHE[key];
  if (!LODS[key]) return null;
  const raw = readModel(b64bytes(LODS[key]));
  const P = partGeo([...raw.values()].flat());
  P.mats = P.mats.map((n) => n.replace(/^lod_/, ""));   // (lod.py names its materials lod_*)
  const L = { mats: P.mats };
  const one = { geo: P.geo, mats: P.mats };
  L.paint = pick([one], ["paint"]); L.glass = pick([one], ["glass"]); L.trim = pick([one], ["trim"]);
  tint(P.geo, P.mats, { lamp_head: [1, 0.97, 0.88], lamp_tail: [0.85, 0.05, 0.06] });
  L.lamps = pick([one], ["lamp_head", "lamp_tail"]);
  for (const k of ["paint", "glass", "trim", "lamps"]) L[k].userData.shared = true;
  return (LOD_CACHE[key] = L);
}
