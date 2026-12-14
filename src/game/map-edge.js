// The world past the map edge (owner's ask, Dec 14): the city no longer ends at a striped barrier in a dusty field.
// Past the playable square the world carries on, and you just can't get there (the WALL clamps in the movers, owned
// by the city lane, still stop you; this file adds no colliders and changes no movement):
//  - SOUTH: a promenade with palms and a railing on a sea wall, steps down to a sandy beach (umbrellas, lifeguard
//    towers, a volleyball net), the long amusement pier with a Ferris wheel and an arcade, a fishing pier, moored and
//    bobbing boats, a buoy line, and the ocean out to the horizon;
//  - EAST: a working harbour: a rock revetment, a container quay with two gantry cranes and a docked ship, a rock
//    breakwater out to a lighthouse whose beam sweeps at night, a freighter crossing far out;
//  - NORTH: rolling green hills and a pine forest, a power line on lattice pylons, a radio mast with a red light,
//    a water tower, a road running off into the hills that is closed at the edge;
//  - WEST: desert: dunes, red-banded mesas and buttes, cacti, scrub and boulders, wind turbines, a billboard, the
//    desert highway, closed at the edge;
//  - corners: rocky headlands where the coast meets the land.
// It all sits outside the playable square (|x| or |z| > HALF), except the low edge line itself (bollards on the
// coast sides, a steel guardrail on the land sides) with its inner face at HALF - 0.95 (where the vehicle code stops cars), which takes the old striped barrier's place.
// Cost: the outskirts ground mesh (L.ground) gets a shaped terrain in place of its flat ring (same object, same
// hole, heights kept under 4.5 m so check:flicker's rays still find it); the rest is a few merged meshes per side,
// some instanced meshes with their own culling spheres, one water plane with a small shader, and a per-frame step
// (boats, wheel, turbines, beam, lights, detail level) that runs from the water's onBeforeRender.
// Seeded with its own fixed seed, so every player online sees the same coast.  Gate: npm run check:edge.
import * as THREE from "three";
import { scene, sun, camera } from "./00-scene.js";
import { HALF, ground } from "./01-city-layout.js";
import { nightF, lightDir } from "./03-time-weather.js";
import { gfx } from "./21-graphics.js";

export const WL = -2.2;                 // sea level
export const EDGE = { built: false, meshes: [], far: [], props: {}, step: null, stepUs: 0 };

/* ---------------- seeded random (fixed: the same coast for everyone) ---------------- */
let _s = 0x5eed1e;
const rnd = () => { _s |= 0; _s = (_s + 0x6d2b79f5) | 0; let t = Math.imul(_s ^ (_s >>> 15), 1 | _s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const rr = (a, b) => a + (b - a) * rnd();
const pick = (a) => a[Math.floor(rnd() * a.length)];

/* ---------------- noise ---------------- */
function vn(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const h = (a, b) => { let n = (Math.imul(a, 374761393) + Math.imul(b, 668265263)) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };
  const u = xf * xf * (3 - 2 * xf), w = zf * zf * (3 - 2 * zf);
  const a = h(xi, zi) + (h(xi + 1, zi) - h(xi, zi)) * u, b = h(xi, zi + 1) + (h(xi + 1, zi + 1) - h(xi, zi + 1)) * u;
  return (a + (b - a) * w) * 2 - 1;
}
const fbm = (x, z) => { let a = 0, amp = 0.5, f = 1; for (let o = 0; o < 4; o++) { a += vn(x * f, z * f) * amp; amp *= 0.5; f *= 2.03; } return a; };
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

/* ---------------- where am I: distance past the edge and which kind of shore ---------------- */
// x grows east, z grows south. South and east are sea; north and west are land; the corners blend.
const P4 = Math.PI / 4;
export function edgeInfo(x, z) {
  const d = Math.max(Math.abs(x), Math.abs(z)) - HALF;
  const a = Math.atan2(z, x);
  const coast = sm(-P4 - 0.14, -P4 + 0.14, a) * (1 - sm(3 * P4 - 0.14, 3 * P4 + 0.14, a));
  const harbour = 1 - sm(P4 - 0.22, P4 + 0.22, a);            // east coast: rocks and quays instead of sand
  const north = a < 0 ? sm(-3 * P4 - 0.3, -3 * P4 + 0.3, a) : 0;   // land: north is green hills, west is desert
  return { d, coast, harbour, north };
}
// beach and harbour shore profiles: 0 at the edge, a sea wall drop, then sand / rocks down under the water
const beachH = (d) => (d < 2.5 ? 0 : d < 7 ? lerp(0, -1.7, sm(2.5, 7, d)) : d < 40 ? lerp(-1.7, -2.65, (d - 7) / 33) : d < 140 ? lerp(-2.65, -9, (d - 40) / 100) : -9 - Math.min(3, (d - 140) * 0.01));
const harbourH = (d) => (d < 2.5 ? 0 : d < 9 ? lerp(0, -1.0, sm(2.5, 9, d)) : d < 30 ? lerp(-1.0, -6, (d - 9) / 21) : -6 - Math.min(5, (d - 30) * 0.05));
export const SHORE = { beach: 7 + 33 * (0.5 / 0.95), harbour: 9 + 21 * (1.2 / 5) };   // where each profile meets sea level
// the closed roads: north road and west highway keep a flat bed out to the hills
const ROADS = { north: { x: -45, w: 9 }, west: { z: 60, w: 11 } };
export function edgeHeight(x, z) {
  const { d, coast, harbour, north } = edgeInfo(x, z);
  if (d <= 0) return 0;
  const sea = lerp(beachH(d) + 0.08 * vn(x * 0.3, z * 0.3) * sm(7, 12, d) * (1 - sm(30, 45, d)), harbourH(d), harbour);
  const r = sm(5, 45, d);
  const green = Math.min(4.2, Math.max(0.3, 1.6 + 2.2 * fbm(x * 0.011, z * 0.011)));
  const desert = Math.min(4.0, Math.max(0.2, 1.3 + 1.8 * fbm(x * 0.02 + 40, z * 0.006) + 0.4 * vn(x * 0.09, z * 0.09)));
  let land = r * lerp(desert, green, north);
  // road beds: flat and low where the closed roads run
  if (z < -HALF) land *= sm(ROADS.north.w * 0.5, ROADS.north.w * 0.5 + 10, Math.abs(x - ROADS.north.x));
  if (x < -HALF) land *= sm(ROADS.west.w * 0.5, ROADS.west.w * 0.5 + 10, Math.abs(z - ROADS.west.z));
  return lerp(land, sea, coast);
}

/* ---------------- geometry helpers ---------------- */
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _sc = new THREE.Vector3(), _c = new THREE.Color();
const T = (x = 0, y = 0, z = 0, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) => _m.compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, "YXZ")), _sc.set(sx, sy, sz)).clone();
// a bag of parts that merges into one vertex-coloured geometry
class Bag {
  constructor() { this.parts = []; this.n = 0; }
  add(geo, color, m) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (m) g.applyMatrix4(m);
    const p = g.attributes.position, n = p.count, c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const hex = typeof color === "function" ? color(p.getX(i), p.getY(i), p.getZ(i)) : color;
      if (typeof hex === "number") _c.setHex(hex); else _c.copy(hex);
      c[i * 3] = _c.r; c[i * 3 + 1] = _c.g; c[i * 3 + 2] = _c.b;
    }
    this.parts.push([g, c]); this.n += n;
    return this;
  }
  geometry() {
    const pos = new Float32Array(this.n * 3), nor = new Float32Array(this.n * 3), col = new Float32Array(this.n * 3);
    let o = 0;
    for (const [g, c] of this.parts) {
      pos.set(g.attributes.position.array, o); nor.set(g.attributes.normal.array, o); col.set(c, o); o += c.length; g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    out.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    out.setAttribute("color", new THREE.BufferAttribute(col, 3));
    out.computeBoundingSphere(); out.computeBoundingBox();
    this.parts = []; this.n = 0;
    return out;
  }
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt, rb, h, s = 8, hs = 1, open = false) => new THREE.CylinderGeometry(rt, rb, h, s, hs, open);
const cone = (r, h, s = 8) => new THREE.ConeGeometry(r, h, s);
// a lumpy rock: an icosahedron pushed about by noise (each rock geometry is shared by many instances)
function rockGeo(seed, detail = 1) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    _v.fromBufferAttribute(p, i);
    const k = 1 + 0.28 * vn(_v.x * 1.7 + seed, _v.z * 1.7 - seed) + 0.14 * vn(_v.y * 3.1 + seed * 2, _v.x * 3.1);
    p.setXYZ(i, _v.x * k, _v.y * k * 0.8, _v.z * k);
  }
  g.computeVertexNormals();
  return g;
}

/* ---------------- materials ---------------- */
let mProps, mGlow, mInst, mGround, mSail;
function materials() {
  mProps = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.04 }); mProps.name = "edge-props";
  mInst = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 }); mInst.name = "edge-plants";
  mSail = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }); mSail.name = "edge-boats";
  mGlow = new THREE.MeshBasicMaterial({ vertexColors: true }); mGlow.name = "edge-lights";
  mGround = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 }); mGround.name = "edge-ground";
}
function addMesh(geo, mat, name, opts = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.name = name; m.receiveShadow = opts.receive !== false; m.castShadow = !!opts.cast; m.matrixAutoUpdate = !!opts.moving;
  m.updateMatrix(); scene.add(m); EDGE.meshes.push(m); return m;
}
// an instanced mesh with a culling sphere round all its instances (InstancedMesh culls by its geometry's sphere)
function instanced(geo, mat, name, list, colorFn) {
  const im = new THREE.InstancedMesh(geo, mat, list.length);
  im.name = name; im.receiveShadow = true;
  const lo = new THREE.Vector3(Infinity, Infinity, Infinity), hi = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  if (!geo.boundingSphere) geo.computeBoundingSphere();
  let rmax = 0;
  list.forEach((it, i) => {
    im.setMatrixAt(i, it.m);
    _v.setFromMatrixPosition(it.m); lo.min(_v); hi.max(_v);
    _sc.setFromMatrixScale(it.m); rmax = Math.max(rmax, geo.boundingSphere.radius * Math.max(_sc.x, _sc.y, _sc.z));
    if (colorFn) im.setColorAt(i, _c.setHex(colorFn(it, i)));
  });
  im.instanceMatrix.needsUpdate = true;
  if (im.instanceColor) im.instanceColor.needsUpdate = true;
  geo.boundingSphere = new THREE.Sphere(lo.clone().add(hi).multiplyScalar(0.5), lo.distanceTo(hi) / 2 + rmax);
  im.userData.full = list.length;
  scene.add(im); EDGE.meshes.push(im);
  return im;
}
// static plants and rocks are split into ~330 m patches: each patch is culled on its own (off-screen, or past the fog)
const CHUNK = 330;
function chunked(geo, mat, name, list, colorFn) {
  const cells = new Map();
  list.forEach((it, i) => { _v.setFromMatrixPosition(it.m); const k = Math.floor(_v.x / CHUNK) + "," + Math.floor(_v.z / CHUNK); if (!cells.has(k)) cells.set(k, []); cells.get(k).push({ ...it, i }); });
  const out = [];
  for (const part of cells.values()) {
    const g = new THREE.BufferGeometry();   // shares the vertex buffers; only the culling sphere is its own
    g.setIndex(geo.index); for (const [a, v] of Object.entries(geo.attributes)) g.setAttribute(a, v);
    g.boundingSphere = geo.boundingSphere || (geo.computeBoundingSphere(), geo.boundingSphere);
    const im = instanced(g, mat, name, part, colorFn && ((it) => colorFn(it, it.i)));
    EDGE.far.push(im); out.push(im);
  }
  return out;
}

/* ---------------- 1. terrain: reshape the outskirts ground ---------------- */
function axis() {
  const a = [], B = 1300, seg = (x0, x1, step) => { const n = Math.max(1, Math.round((x1 - x0) / step)); for (let i = 0; i < n; i++) a.push(x0 + ((x1 - x0) * i) / n); };
  seg(-B, -HALF - 240, 40); seg(-HALF - 240, -HALF - 72, 12); seg(-HALF - 72, -HALF, 6); seg(-HALF, HALF, 8); seg(HALF, HALF + 72, 6); seg(HALF + 72, HALF + 240, 12); seg(HALF + 240, B, 40); a.push(B);
  return a;
}
const groundColor = (x, z, h) => {
  const { d, coast, harbour, north } = edgeInfo(x, z);
  const n = vn(x * 0.07, z * 0.07), n2 = vn(x * 0.31 + 7, z * 0.31);
  // land
  const verge = new THREE.Color(0x78716a);
  const green = new THREE.Color(0x56743a).lerp(new THREE.Color(0x7d8048), 0.5 + 0.5 * n).lerp(new THREE.Color(0x6e5d44), Math.max(0, n2 - 0.35));
  const desert = new THREE.Color(0xb88f5f).lerp(new THREE.Color(0xa86a48), 0.5 + 0.5 * vn(x * 0.02, z * 0.05)).lerp(new THREE.Color(0xcda774), Math.max(0, n2) * 0.6);
  const land = desert.clone().lerp(green, north).lerp(verge, 1 - sm(3, 7, d));
  // shore
  let sea;
  if (d < 2.8) sea = new THREE.Color(0x8e8a84).lerp(new THREE.Color(0x9b968e), 0.5 + 0.5 * n2);        // promenade paving
  else if (h > WL + 0.15) sea = new THREE.Color(0xd8c294).lerp(new THREE.Color(0xc9b082), 0.5 + 0.5 * n);   // dry sand
  else if (h > WL - 0.35) sea = new THREE.Color(0xa38d68);                                                    // wet sand
  else sea = new THREE.Color(0x7d806a).lerp(new THREE.Color(0x2d4a4c), sm(WL - 0.3, -9, h));               // under water
  const rock = d < 2.8 ? sea.clone() : new THREE.Color(0x6d6760).lerp(new THREE.Color(0x585a55), 0.5 + 0.5 * n2);
  if (h < WL - 0.35 && d >= 2.8) rock.lerp(new THREE.Color(0x2d4a4c), sm(WL - 0.3, -9, h));
  sea.lerp(rock, harbour);
  return land.lerp(sea, coast);
};
function terrain() {
  const ax = axis(), n = ax.length;
  const pos = new Float32Array(n * n * 3), col = new Float32Array(n * n * 3);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = ax[i], z = ax[j], h = edgeHeight(x, z), k = (j * n + i) * 3;
    pos[k] = x; pos[k + 1] = h; pos[k + 2] = z;
    const c = groundColor(x, z, h); col[k] = c.r; col[k + 1] = c.g; col[k + 2] = c.b;
  }
  const idx = [];
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    if (ax[i] >= -HALF && ax[i + 1] <= HALF && ax[j] >= -HALF && ax[j + 1] <= HALF) continue;   // the city's hole
    const a = j * n + i, b = a + 1, c = a + n, e = c + 1;
    idx.push(a, c, b, b, c, e);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere(); g.computeBoundingBox();
  if (ground) {
    ground.geometry.dispose(); ground.geometry = g;
    ground.material.dispose && ground.material.dispose(); ground.material = mGround;
    ground.position.set(0, 0, 0); ground.rotation.set(0, 0, 0); ground.updateMatrix();
  }
  EDGE.tris = (EDGE.tris || 0) + idx.length / 3;
}

/* ---------------- 2. water ---------------- */
let water, wU;
const WATER_V = `
#include <fog_pars_vertex>
varying vec3 vW;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xyz;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const WATER_F = `
uniform float uT, uHalf, uNight, uShoreB, uShoreH, uDetail;
uniform vec3 uSunDir, uSunCol, uDeep, uShallow, uSky;
#include <common>
#include <fog_pars_fragment>
varying vec3 vW;
float hsh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float nz(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hsh(i), hsh(i + vec2(1, 0)), u.x), mix(hsh(i + vec2(0, 1)), hsh(i + vec2(1, 1)), u.x), u.y) * 2.0 - 1.0; }
float wv(vec2 p) {
  float w = 0.35 * sin(dot(p, vec2(0.08, 0.05)) + uT * 0.9);
  w += 0.25 * sin(dot(p, vec2(-0.05, 0.11)) + uT * 1.15);
  w += 0.15 * sin(dot(p, vec2(0.21, -0.13)) + uT * 1.7);
  w += 0.30 * nz(p * 0.35 + vec2(uT * 0.25, uT * 0.15));
  w += uDetail * 0.16 * nz(p * 1.15 - vec2(uT * 0.4, -uT * 0.22));
  return w;
}
void main() {
  vec2 p = vW.xz;
  float dist = length(cameraPosition - vW);
  float k = 0.42 / (1.0 + dist * 0.012);
  float e = 0.35;
  vec3 N = normalize(vec3(-(wv(p + vec2(e, 0.0)) - wv(p - vec2(e, 0.0))) / (2.0 * e) * k, 1.0, -(wv(p + vec2(0.0, e)) - wv(p - vec2(0.0, e))) / (2.0 * e) * k));
  vec3 V = normalize(cameraPosition - vW);
  float fr = 0.02 + 0.6 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  float d = max(abs(vW.x), abs(vW.z)) - uHalf;
  float a = atan(vW.z, vW.x);
  float harb = 1.0 - smoothstep(0.785 - 0.22, 0.785 + 0.22, a);
  float shore = mix(uShoreB, uShoreH, harb);
  float day = mix(1.0, 0.16, uNight);
  vec3 base = mix(uDeep, uShallow, (1.0 - smoothstep(shore + 2.0, shore + 60.0, d)) * 0.85) * day;
  vec3 refl = uSky * mix(0.62, 0.9, fr);
  vec3 col = mix(base, refl, clamp(fr * 1.1, 0.0, 1.0));
  vec3 H = normalize(uSunDir + V);
  col += uSunCol * pow(max(dot(N, H), 0.0), 160.0) * 2.2 * step(0.0, uSunDir.y);
  // foam: a line where the water meets the shore and waves rolling in toward it
  float n1 = nz(p * 0.6 + uT * 0.1);
  float band = 1.0 - smoothstep(0.0, 7.0, d - shore);
  float roll = smoothstep(0.55, 0.95, sin(d * 0.85 - uT * 1.6 + n1 * 2.5)) * band;
  float line = 1.0 - smoothstep(0.0, 1.4 + 0.6 * n1, d - shore);
  float foam = clamp(max(line, roll * 0.8), 0.0, 1.0) * (0.75 + 0.25 * n1);
  col = mix(col, vec3(0.92, 0.95, 0.96) * mix(1.0, 0.25, uNight), foam * 0.85);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
  #include <fog_fragment>
}`;
function waterPlane() {
  const R = 1800;
  const sh = new THREE.Shape([new THREE.Vector2(-R, -R), new THREE.Vector2(R, -R), new THREE.Vector2(R, R), new THREE.Vector2(-R, R)]);
  sh.holes.push(new THREE.Path([new THREE.Vector2(-HALF, -HALF), new THREE.Vector2(-HALF, HALF), new THREE.Vector2(HALF, HALF), new THREE.Vector2(HALF, -HALF)]));
  const g = new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2);
  wU = {
    uT: { value: 0 }, uHalf: { value: HALF }, uNight: { value: 0 }, uShoreB: { value: SHORE.beach }, uShoreH: { value: SHORE.harbour }, uDetail: { value: 1 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.6, 0.3).normalize() }, uSunCol: { value: new THREE.Color(1, 0.9, 0.75) },
    uDeep: { value: new THREE.Color(0x0e3a4c) }, uShallow: { value: new THREE.Color(0x2b8a8c) }, uSky: { value: new THREE.Color(0x8a9fb5) },
  };
  const mat = new THREE.ShaderMaterial({ uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, wU]), vertexShader: WATER_V, fragmentShader: WATER_F, fog: true });
  mat.name = "edge-water";
  wU = mat.uniforms;
  water = new THREE.Mesh(g, mat);
  water.name = "edge-water"; water.position.y = WL; water.updateMatrix(); water.matrixAutoUpdate = false;
  water.frustumCulled = false;
  water.onBeforeRender = () => stepEdge();
  scene.add(water); EDGE.meshes.push(water);
  EDGE.water = water;
}

/* ---------------- 3. the edge line: bollards on the coast, guardrail on the land ---------------- */
// the edge line's inner face is where cars stop: HALF - 0.95 (EDGE_IN in 34-vehicle-physics.js, the city lane's
// barrier); check:edge keeps the two together. It is drawn only; the stop is the vehicle code's.
const LINE_IN = 0.95;
function edgeLine(bags) {
  const e = HALF - LINE_IN + 0.15;   // bollards: radius 0.15
  for (let t = -HALF + 2; t <= HALF - 2; t += 4) {
    // coast: south (z = +e) and east (x = +e): bollards with a reflective band
    for (const [x, z, bag] of [[t, e, bags.S], [e, t, bags.E]]) {
      bag.add(cyl(0.13, 0.15, 0.95, 8), 0x2f3236, T(x, 0.475, z));
      bag.add(cyl(0.155, 0.155, 0.12, 8), 0xd8d8d0, T(x, 0.72, z));
    }
  }
  const eL = HALF - LINE_IN + 0.04;  // W-beam: 0.08 thick
  for (let t = -HALF; t < HALF; t += 2) {
    // land: north (z = -e) and west (x = -e): galvanised posts and a W-beam
    for (const [x, z, bag, ry] of [[t, -eL, bags.N, 0], [-eL, t, bags.W, Math.PI / 2]]) {
      bag.add(box(0.12, 0.75, 0.15), 0x9aa0a3, T(x, 0.375, z, ry));
      bag.add(box(2.0, 0.32, 0.08), 0xb4b9bb, T(x + (ry ? 0 : 1), 0.58, z + (ry ? 1 : 0), ry));
    }
  }
}

/* ---------------- 4. south: promenade, beach, piers ---------------- */
const PIER = { x: 130, w: 8, len: 150, head: 34 }, FISH = { x: -205, w: 4, len: 92 };
function seaWall(bag, along, len, c0, axisX) {
  // along: fixed coordinate of the wall face (z for south, x for east); c0..c0+len along the other axis
  const P = (u, h, v) => (axisX ? [v, h, u] : [u, h, v]);   // u along the wall, v across
  const mid = c0 + len / 2, ry = axisX ? Math.PI / 2 : 0;
  const [wx, wy, wz] = P(mid, -1.05, along + 2.8);
  bag.add(box(len, 2.5, 0.7), 0x8f8a82, T(wx, wy, wz, ry));
  const [cx, cy, cz] = P(mid, 0.15, along + 2.6);
  bag.add(box(len, 0.22, 1.0), 0xa7a29a, T(cx, cy, cz, ry));
  for (let u = c0; u <= c0 + len; u += 2.5) {
    const [px, py, pz] = P(u, 0.75, along + 2.45);
    bag.add(box(0.07, 1.0, 0.07), 0x31363a, T(px, py, pz));
  }
  for (const h of [0.62, 1.2]) { const [rx, ry2, rz] = P(mid, h, along + 2.45); bag.add(box(len, 0.06, 0.06), 0x3c4246, T(rx, ry2, rz, ry)); }
}
function stairs(bag, x, zEdge) {
  for (let s = 0; s < 6; s++) bag.add(box(3.2, 0.3, 0.8), 0x9d988f, T(x, -0.12 - s * 0.29, zEdge + 3.4 + s * 0.75));
  for (const sx of [-1.7, 1.7]) bag.add(box(0.2, 1.2, 4.8), 0x8f8a82, T(x + sx, -1.0, zEdge + 5.2));
}
function pier(bag, glow, cfg, lamps) {
  const z0 = HALF + 2.5, z1 = HALF + cfg.len, w = cfg.w, deckY = 0.45;
  bag.add(box(w, 0.35, z1 - z0), 0x8a6a4a, T(cfg.x, deckY, (z0 + z1) / 2));
  for (let k = 0; k < Math.floor((z1 - z0) / 1.2); k++) bag.add(box(w - 0.1, 0.02, 0.06), 0x6e523a, T(cfg.x, deckY + 0.18, z0 + 0.6 + k * 1.2));   // plank seams
  for (let z = z0 + 4; z < z1; z += 6) for (const sx of [-1, 1]) {
    const x = cfg.x + sx * (w / 2 - 0.35), bot = edgeHeight(x, z) - 1;
    bag.add(cyl(0.22, 0.26, deckY - bot, 6), 0x5b4a3a, T(x, (deckY + bot) / 2, z));
    bag.add(box(0.08, 1.05, 0.08), 0xe8e4dc, T(cfg.x + sx * (w / 2 - 0.08), deckY + 0.7, z));
  }
  for (const sx of [-1, 1]) for (const h of [0.75, 1.18]) bag.add(box(0.06, 0.06, z1 - z0), 0xe8e4dc, T(cfg.x + sx * (w / 2 - 0.08), deckY + h, (z0 + z1) / 2));
  if (lamps) for (let z = z0 + 8; z < z1; z += 14) for (const sx of [-1, 1]) {
    const x = cfg.x + sx * (w / 2 - 0.4);
    bag.add(cyl(0.06, 0.09, 4.2, 6), 0x2b2f33, T(x, deckY + 2.1, z));
    glow.add(new THREE.SphereGeometry(0.28, 8, 6), 0xffe2a8, T(x, deckY + 4.35, z));
  }
  return { z0, z1, deckY };
}
function ferrisWheel(x, y, z) {
  const R = 13, bag = new Bag(), glow = new Bag();
  for (const sx of [-1.1, 1.1]) {
    bag.add(new THREE.TorusGeometry(R, 0.22, 6, 48), 0xf2f0ea, T(sx, 0, 0, Math.PI / 2));
    bag.add(new THREE.TorusGeometry(R * 0.45, 0.14, 6, 32), 0xf2f0ea, T(sx, 0, 0, Math.PI / 2));
    for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; bag.add(box(0.1, R, 0.1), 0xdedad2, T(sx, Math.sin(a) * R / 2, Math.cos(a) * R / 2, 0, 1, 1, 1, a)); }
  }
  bag.add(cyl(0.6, 0.6, 3.2, 10), 0x8e2a2a, T(0, 0, 0, 0, 1, 1, 1, 0, Math.PI / 2));
  for (let k = 0; k < 48; k++) { const a = (k / 48) * Math.PI * 2; for (const sx of [-1.1, 1.1]) glow.add(new THREE.SphereGeometry(0.16, 6, 4), k % 2 ? 0xff7ad0 : 0x7ad8ff, T(sx, Math.sin(a) * R, Math.cos(a) * R)); }
  const g = new THREE.Group(); g.position.set(x, y, z); g.name = "edge-wheel";
  const wheel = new THREE.Mesh(bag.geometry(), mProps), lights = new THREE.Mesh(glow.geometry(), mGlow); wheel.name = "edge-wheel"; lights.name = "edge-wheel-lights";
  g.add(wheel, lights); scene.add(g); EDGE.meshes.push(wheel, lights);
  // A-frame legs (static, merged into the pier bag by the caller)
  const gb = new Bag();
  const gondola = gb.add(box(1.6, 1.5, 1.9), 0xffffff, T(0, -0.95, 0)).add(box(1.8, 0.12, 2.1), 0x2a2a2a, T(0, -0.15, 0)).add(cyl(0.04, 0.04, 0.4, 4), 0x2a2a2a, T(0, 0, 0)).geometry();
  const list = []; for (let k = 0; k < 16; k++) list.push({ m: T(x, y, z), k });
  const gond = instanced(gondola, mProps, "edge-gondolas", list, (it) => [0xd84a4a, 0x3b8fd8, 0xf2c23c, 0x46b06a][it.k % 4]);
  gond.frustumCulled = false;
  EDGE.wheel = { g, R, x, y, z, gond, a: 0 };
  return R;
}
function buildSouth(bags, glow) {
  const S = bags.S;
  seaWall(S, HALF, 2 * HALF + 34, -HALF - 30, false);
  for (const x of [-260, -110, 40, 230]) stairs(S, x, HALF);
  // palms along the promenade and on the sand
  const palms = [];
  for (let x = -HALF + 6; x < HALF - 4; x += 15) if (Math.abs(x - PIER.x) > 9 && Math.abs(x - FISH.x) > 6) palms.push({ x: x + rr(-1, 1), z: HALF + 6.4 });   // at the foot of the sea wall, crowns over the promenade
  for (let k = 0; k < 24; k++) { const x = rr(-HALF, HALF); if (Math.abs(x - PIER.x) > 12) palms.push({ x, z: HALF + rr(8, 16) }); }
  EDGE.props.palms = palms;
  // umbrellas, loungers, towels in groups on the dry sand
  const umb = [];
  for (let k = 0; k < 90; k++) {
    const cx = rr(-HALF + 10, HALF - 10); if (Math.abs(cx - PIER.x) < 10 || Math.abs(cx - FISH.x) < 6) continue;
    const z = HALF + rr(9.5, 19), x = cx;
    umb.push({ x, z, y: edgeHeight(x, z) });
    if (rnd() < 0.6) S.add(box(0.7, 0.12, 1.9), pick([0xf4f1e8, 0x3c7fd0, 0xe25a4a, 0xf2c23c]), T(x + rr(0.6, 1.4), edgeHeight(x, z) + 0.25, z + rr(-0.5, 0.5), rr(-0.3, 0.3)));
    if (rnd() < 0.5) S.add(box(0.9, 0.02, 1.8), pick([0xff8a5a, 0x5ad1c2, 0xffffff, 0xb07ad8]), T(x - rr(0.8, 1.6), edgeHeight(x, z) + 0.03, z + rr(-0.6, 0.6), rr(-0.6, 0.6)));
  }
  EDGE.props.umbrellas = umb;
  // lifeguard towers
  for (const x of [-290, -60, 200, 290]) {
    const z = HALF + 15, y = edgeHeight(x, z);
    for (const sx of [-0.9, 0.9]) for (const sz of [-0.9, 0.9]) S.add(box(0.14, 2.6, 0.14), 0xe6e2da, T(x + sx, y + 1.3, z + sz));
    S.add(box(2.4, 0.15, 2.4), 0xd9d3c8, T(x, y + 2.6, z));
    S.add(box(2.0, 1.6, 1.8), 0xf2c23c, T(x, y + 3.45, z));
    S.add(box(2.3, 0.18, 2.3), 0xd84a3a, T(x, y + 4.35, z));
    S.add(box(1.5, 0.6, 0.05), 0x2b4f6e, T(x, y + 3.6, z + 0.92));
    S.add(box(0.9, 0.08, 3.4), 0xd9d3c8, T(x, y + 1.3, z - 2.2, 0, 1, 1, 1, -0.7));
  }
  // volleyball net
  { const x = -150, z = HALF + 14, y = edgeHeight(x, z); for (const sx of [-4.5, 4.5]) S.add(cyl(0.06, 0.06, 2.6, 6), 0xdddddd, T(x + sx, y + 1.3, z)); S.add(box(9, 0.9, 0.03), 0xf0f0f0, T(x, y + 2.05, z)); }
  // the amusement pier: deck, lamps, a wide head with the wheel, an arcade, a café
  const p = pier(S, glow, { x: PIER.x, w: PIER.w, len: PIER.len }, true);
  const hz0 = p.z1 - PIER.head, hx = PIER.x, hw = 26;
  S.add(box(hw, 0.35, PIER.head), 0x8a6a4a, T(hx, p.deckY, (hz0 + p.z1) / 2));
  for (let z = hz0 + 3; z < p.z1; z += 6) for (let x = hx - hw / 2 + 1; x <= hx + hw / 2 - 1; x += 6) { const bot = edgeHeight(x, z) - 1; S.add(cyl(0.25, 0.3, p.deckY - bot, 6), 0x5b4a3a, T(x, (p.deckY + bot) / 2, z)); }
  for (const sx of [-1, 1]) for (const h of [0.75, 1.18]) S.add(box(0.06, 0.06, PIER.head), 0xe8e4dc, T(hx + sx * (hw / 2 - 0.08), p.deckY + h, (hz0 + p.z1) / 2));
  for (const h of [0.75, 1.18]) S.add(box(hw, 0.06, 0.06), 0xe8e4dc, T(hx, p.deckY + h, p.z1 - 0.08));
  // arcade: a long hall with a striped awning and a lit sign band
  { const ax = hx - 7.5, az = hz0 + 8; S.add(box(9, 4.2, 12), 0xf0e6d6, T(ax, p.deckY + 2.2, az)); S.add(box(9.6, 0.5, 12.6), 0x2f7fb8, T(ax, p.deckY + 4.5, az));
    for (let k = 0; k < 6; k++) S.add(box(0.5, 0.06, 1.9), k % 2 ? 0xffffff : 0xd84a4a, T(ax + 4.85, p.deckY + 3.2, az - 5 + k * 2, 0, 1, 1, 1, 0, -0.5));
    glow.add(box(0.1, 0.7, 10), 0xff5ab4, T(ax + 4.56, p.deckY + 3.8, az)); }
  // café kiosk
  { const kx = hx + 8, kz = hz0 + 5; S.add(box(4.5, 2.8, 4), 0x3c6e5a, T(kx, p.deckY + 1.5, kz)); S.add(box(5.2, 0.2, 4.8), 0xe8dcc0, T(kx, p.deckY + 3.0, kz)); glow.add(box(3.6, 0.35, 0.08), 0xffe2a8, T(kx, p.deckY + 2.5, kz - 2.05)); }
  ferrisWheel(hx + 4, p.deckY + 15.4, p.z1 - 12);
  // A-frame legs for the wheel
  for (const sx of [-1.6, 1.6]) for (const dz of [-1, 1]) { const len = 16.5; S.add(box(0.35, len, 0.35), 0xd9d6cf, T(hx + 4 + sx, p.deckY + 7.6, p.z1 - 12 + dz * 3.6, 0, 1, 1, 1, dz * -0.24)); }
  // the fishing pier: plain boards, a T at the end, benches
  const f = pier(S, glow, { x: FISH.x, w: FISH.w, len: FISH.len }, false);
  S.add(box(18, 0.35, 4), 0x7d6248, T(FISH.x, f.deckY, f.z1 - 2));
  for (let x = FISH.x - 8; x <= FISH.x + 8; x += 4) { const bot = edgeHeight(x, f.z1 - 2) - 1; S.add(cyl(0.2, 0.24, f.deckY - bot, 6), 0x5b4a3a, T(x, (f.deckY + bot) / 2, f.z1 - 2)); }
  for (const z of [f.z0 + 30, f.z0 + 60]) S.add(box(0.6, 0.45, 1.8), 0x6e523a, T(FISH.x + 1.2, f.deckY + 0.4, z));
}

/* ---------------- 5. east: harbour, quay, cranes, breakwater, lighthouse ---------------- */
const QUAY = { z0: -230, z1: -70, d: 34 };
function buildEast(bags, glow) {
  const E = bags.E;
  seaWall(E, HALF, 2 * HALF + 6, -HALF - 3, true);
  // the quay: a concrete deck out over the water, edged with tyres and bollards
  const qx0 = HALF + 2.5, qx1 = HALF + QUAY.d;
  E.add(box(qx1 - qx0, 4.4, QUAY.z1 - QUAY.z0), 0x8d8880, T((qx0 + qx1) / 2, -2.0, (QUAY.z0 + QUAY.z1) / 2));
  E.add(box(qx1 - qx0, 0.06, QUAY.z1 - QUAY.z0), 0x6f6b66, T((qx0 + qx1) / 2, 0.23, (QUAY.z0 + QUAY.z1) / 2));
  for (let z = QUAY.z0 + 4; z < QUAY.z1; z += 10) { E.add(cyl(0.3, 0.35, 0.6, 8), 0x2b2f33, T(qx1 - 0.8, 0.5, z)); E.add(new THREE.TorusGeometry(0.5, 0.22, 6, 10), 0x1d1d1d, T(qx1 + 0.05, -0.6, z + 5, Math.PI / 2)); }
  // containers in stacks
  const cc = [0xc0392b, 0x2e86c1, 0x27ae60, 0xd68910, 0x7d3c98, 0x9a9a9a, 0x1f4e79, 0xb9770e];
  for (let row = 0; row < 3; row++) for (let k = 0; k < 9; k++) {
    const h = 1 + Math.floor(rnd() * 3), z = QUAY.z0 + 12 + k * 14.5, x = HALF + 10 + row * 3.2;
    for (let s = 0; s < h; s++) E.add(box(2.6, 2.6, 12.2), pick(cc), T(x, 0.2 + 1.3 + s * 2.62, z));
  }
  // two gantry cranes along the quay edge
  for (const z of [QUAY.z0 + 45, QUAY.z0 + 105]) {
    const x = qx1 - 6;
    for (const dz of [-6, 6]) for (const dx of [-5, 5]) E.add(box(0.9, 32, 0.9), 0xd0402c, T(x + dx, 16.2, z + dz));
    E.add(box(11, 1.6, 14), 0xd0402c, T(x, 31.5, z));
    E.add(box(70, 1.8, 2.2), 0xe8e4dc, T(x + 18, 34, z));
    E.add(box(4, 3, 4), 0xf2c23c, T(x + 26, 32, z));
    E.add(box(0.12, 14, 0.12), 0x222222, T(x + 34, 26, z));
    E.add(box(3, 0.4, 12), 0x333333, T(x + 34, 19, z));
    glow.add(new THREE.SphereGeometry(0.4, 6, 4), 0xff3030, T(x, 33, z));
  }
  // the docked ship alongside
  ship(E, glow, HALF + QUAY.d + 13, (QUAY.z0 + QUAY.z1) / 2, 0);
  // rock revetment along the shore (instanced rocks, see buildRocks) and the breakwater out to the lighthouse
  const bw = []; const ax = HALF + 6, az = HALF + 6, bx = HALF + 150, bz = HALF + 120;
  for (let k = 0; k <= 60; k++) { const t = k / 60; bw.push([lerp(ax, bx, t), lerp(az, bz, t)]); }
  EDGE.props.breakwater = bw;
  const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz), ry = Math.atan2(dx, dz);
  E.add(box(3.4, 0.5, L), 0x9a958c, T((ax + bx) / 2, 0.35, (az + bz) / 2, ry));
  // lighthouse on a round concrete base at the end
  const lx = bx + 6, lz = bz + 5, base = 0.6;
  E.add(cyl(6, 7, 3.4, 18), 0x8f8a82, T(lx, base - 1.2, lz));
  const H = 20;
  E.add(cyl(1.6, 2.3, H, 16, 10), (x, y) => (Math.floor((y + H / 2) / 3.4) % 2 ? 0xc8302a : 0xf2efe8), T(lx, base + 0.5 + H / 2, lz));
  E.add(cyl(2.6, 2.6, 0.3, 16), 0x2b2f33, T(lx, base + 0.6 + H, lz));
  for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; E.add(box(0.06, 0.9, 0.06), 0x2b2f33, T(lx + Math.cos(a) * 2.5, base + 1.2 + H, lz + Math.sin(a) * 2.5)); }
  E.add(cyl(1.2, 1.2, 2.2, 12), 0x3b4a52, T(lx, base + 1.9 + H, lz));
  E.add(cone(1.6, 1.6, 12), 0xc8302a, T(lx, base + 3.8 + H, lz));
  E.add(box(1.0, 2.0, 0.1), 0x3b2e26, T(lx, base + 1.5, lz - 2.2));
  glow.add(cyl(0.7, 0.7, 1.4, 10), 0xfff2c0, T(lx, base + 1.9 + H, lz));
  // the sweeping beam (night only)
  const bg = new THREE.ConeGeometry(5, 90, 16, 1, true); bg.translate(0, -45, 0); bg.rotateZ(Math.PI / 2);
  const bm = new THREE.MeshBasicMaterial({ color: 0xfff2c0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: true });
  bm.name = "edge-beam";
  const beam = new THREE.Mesh(bg, bm); beam.position.set(lx, base + 1.9 + H, lz); beam.name = "edge-beam"; beam.frustumCulled = false; beam.visible = false;
  scene.add(beam); EDGE.meshes.push(beam);
  EDGE.lighthouse = { x: lx, z: lz, top: base + 1.9 + H, beam };
}
// a container ship: hull, deck containers, bridge
function ship(bag, glow, x, z, ry, scale = 1) {
  const L = 110 * scale, W = 18 * scale;
  const hull = cyl(1, 1, 1, 24, 1); hull.scale(W / 2, 1, L / 2);
  const hp = hull.attributes.position;
  for (let i = 0; i < hp.count; i++) { const zz = hp.getZ(i), xx = hp.getX(i), y = hp.getY(i); const bow = zz > 0 ? 1 - 0.55 * Math.pow(zz / (L / 2), 4) : 1; hp.setX(i, xx * bow * (y < 0 ? 0.86 : 1)); }
  hull.computeVertexNormals();
  bag.add(hull, (xx, y) => (y < -0.2 ? 0x8e2a24 : 0x203a52), T(x, WL + 1.6, z, ry, 1, 9 * scale, 1));
  const c = Math.cos(ry), s = Math.sin(ry), at = (u, v) => [x + v * c + u * s, z - v * s + u * c];   // u along, v across
  const cc = [0xc0392b, 0x2e86c1, 0x27ae60, 0xd68910, 0x9a9a9a, 0x1f4e79];
  for (let u = -L / 2 + 14; u < L / 2 - 22; u += 12.6) for (let v = -W / 2 + 2.5; v <= W / 2 - 2.5; v += 2.8) {
    const h = 1 + Math.floor(rnd() * 3), [px, pz] = at(u, v);
    for (let k = 0; k < h; k++) bag.add(box(2.6, 2.5, 12.2), pick(cc), T(px, WL + 6.4 + 1.25 + k * 2.52, pz, ry));
  }
  const [bx2, bz2] = at(-L / 2 + 8, 0);
  bag.add(box(W * 0.85, 12 * scale, 8 * scale), 0xf0ece4, T(bx2, WL + 6.4 + 6 * scale, bz2, ry));
  bag.add(box(W * 1.05, 1.2 * scale, 4 * scale), 0xf0ece4, T(bx2, WL + 6.4 + 12 * scale, bz2, ry));
  const [fx, fz] = at(-L / 2 + 3, 0);
  bag.add(box(3 * scale, 6 * scale, 3 * scale), 0x2b2f33, T(fx, WL + 6.4 + 13 * scale, fz, ry));
  glow.add(box(W * 0.8, 0.6 * scale, 8.2 * scale), 0xfff0c8, T(bx2, WL + 6.4 + 10.2 * scale, bz2, ry));
}

/* ---------------- 6. north: hills, forest, pylons, mast, water tower, the closed road ---------------- */
function hill(bag, x, z, r, h, ry, kind) {
  const g = new THREE.SphereGeometry(1, 26, 11, 0, Math.PI * 2, 0, Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    _v.fromBufferAttribute(p, i);
    const k = 1 + 0.24 * vn(_v.x * 2.3 + x, _v.z * 2.3 + z) + 0.12 * vn(_v.x * 6 + z, _v.z * 6) + 0.05 * vn(_v.x * 13, _v.z * 13 + x);
    p.setXYZ(i, _v.x * k, _v.y * (0.85 + 0.3 * vn(_v.x * 3 + x, _v.z * 3)) * (1 + 0.08 * vn(_v.x * 9 + x, _v.z * 9)), _v.z * k);
  }
  g.computeVertexNormals();
  const col = kind === "mesa"
    ? (xx, y) => [0xa0563c, 0xb8724a, 0xc98d5a, 0x9a4e36, 0xd3a06c][Math.floor((y / h) * 7 + vn(xx * 0.05, y) * 0.6 + 7) % 5]
    : (xx, y, zz) => { const t = y / h; _c.setHex(0x3f5f2e).lerp(new THREE.Color(0x2f4a28), 0.5 + 0.5 * vn(xx * 0.03, zz * 0.03)); if (t > 0.72) _c.lerp(new THREE.Color(0x7a7266), sm(0.72, 0.95, t)); return _c.clone(); };
  const rz = r * rr(0.7, 1.1), M = T(x, -1.5, z, ry, r, h + 1.5, rz);
  if (kind === "hill") {
    // spots on the slopes for the forest: random points on the surface, not too steep, below the bare tops
    const w = g.toNonIndexed().applyMatrix4(M), wp = w.attributes.position, nt = wp.count / 3;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
    for (let k = 0; k < 140; k++) {
      const t = Math.floor(rnd() * nt) * 3;
      a.fromBufferAttribute(wp, t); b.fromBufferAttribute(wp, t + 1); c.fromBufferAttribute(wp, t + 2);
      e1.subVectors(b, a); e2.subVectors(c, a); n.crossVectors(e1, e2).normalize();
      let u = rnd(), v = rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
      const q = a.clone().addScaledVector(e1, u).addScaledVector(e2, v);
      if (Math.abs(n.y) < 0.55 || q.y < 2.5 || q.y > h * (0.6 + 0.15 * rnd())) continue;
      EDGE.hillPts.push([q.x, q.y, q.z]);
    }
    w.dispose();
  }
  bag.add(g, col, M);
}
function mesa(bag, x, z, r, h, ry) {
  const g = cyl(r * 0.82, r, h, 11, 5), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { _v.fromBufferAttribute(p, i); const a = Math.atan2(_v.z, _v.x), k = 1 + 0.18 * vn(a * 2.1 + x, _v.y * 0.05) ; if (Math.abs(_v.y) < h / 2 - 0.01 || Math.hypot(_v.x, _v.z) > 0.01) p.setXYZ(i, _v.x * k, _v.y, _v.z * k); }
  g.computeVertexNormals();
  bag.add(g, (xx, y) => [0xa0563c, 0xb8724a, 0xc98d5a, 0x9a4e36, 0xd3a06c][Math.floor(((y + 1) / h) * 6 + 0.4 * vn(xx * 0.08, y * 0.2) + 6) % 5], T(x, h / 2 - 1, z, ry));
  bag.add(cyl(r * 1.25, r * 1.5, h * 0.22, 11, 1), 0xb48a62, T(x, h * 0.11 - 0.8, z, ry));   // scree apron
}
function pylon(bag, x, z) {
  const H = 34;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) bag.add(box(0.35, H, 0.35), 0x8e9396, T(x + sx * 1.6, H / 2, z + sz * 1.6, 0, 1, 1, 1, sz * 0.05, -sx * 0.05));
  for (const y of [8, 16, 24]) { bag.add(box(3.4, 0.2, 0.2), 0x8e9396, T(x, y, z - 1.5)); bag.add(box(3.4, 0.2, 0.2), 0x8e9396, T(x, y, z + 1.5)); bag.add(box(0.2, 0.2, 3.4), 0x8e9396, T(x - 1.5, y, z)); bag.add(box(0.2, 0.2, 3.4), 0x8e9396, T(x + 1.5, y, z)); }
  for (const y of [26, 31]) bag.add(box(14, 0.4, 0.5), 0x8e9396, T(x, y, z));
  return H;
}
function buildNorth(bags, glow) {
  const N = bags.N;
  for (let k = 0; k < 24; k++) {
    const x = rr(-HALF - 200, HALF + 80), d = rr(110, 430), r = rr(70, 150);
    if (Math.abs(x - ROADS.north.x) < r * 1.05 + 8 && d < 300) continue;   // the road runs off between the hills
    hill(N, x, -HALF - d, r, rr(22, 70), rr(0, 6), "hill");
  }
  // power line on lattice pylons, wires sagging between them
  const pz = -HALF - 70, tops = [];
  for (let x = -HALF - 200; x <= HALF + 60; x += 92) { const y = edgeHeight(x, pz); pylon(N, x, pz); tops.push([x, y + 31]); }
  for (let k = 0; k < tops.length - 1; k++) for (const dx of [-6, 0, 6]) {
    const [x0] = tops[k], [x1] = tops[k + 1], y = tops[k][1];
    const segs = 6;
    for (let s = 0; s < segs; s++) {
      const t0 = s / segs, t1 = (s + 1) / segs, sag = (t) => -4.5 * 4 * t * (1 - t);
      const xa = lerp(x0, x1, t0), xb = lerp(x1, x0, 1 - t1), ya = y + sag(t0), yb = y + sag(t1), L = Math.hypot(xb - xa, yb - ya);
      N.add(box(L, 0.05, 0.05), 0x222426, T((xa + xb) / 2, (ya + yb) / 2, pz + dx * 0.15 + (dx ? 0 : 0), 0, 1, 1, 1, 0, Math.atan2(yb - ya, xb - xa)));
    }
  }
  // radio mast with a red light
  { const x = HALF - 120, z = -HALF - 210, H = 70; N.add(cyl(0.5, 1.4, H, 4, 6), (xx, y) => (Math.floor((y + H / 2) / 7) % 2 ? 0xd0402c : 0xf2efe8), T(x, H / 2, z)); glow.add(new THREE.SphereGeometry(0.8, 8, 6), 0xff2020, T(x, H + 0.6, z)); EDGE.mastLight = [x, H + 0.6, z]; }
  // water tower
  { const x = -HALF - 60, z = -HALF - 46, y = edgeHeight(x, z);
    for (const sx of [-3, 3]) for (const sz of [-3, 3]) N.add(box(0.4, 16, 0.4), 0x7d8286, T(x + sx, y + 8, z + sz));
    N.add(new THREE.SphereGeometry(5.5, 16, 10), 0xd8d4cc, T(x, y + 19, z, 0, 1, 0.75, 1));
    N.add(cone(2.5, 2, 12), 0x9aa0a3, T(x, y + 23.5, z)); }
  // the north road: asphalt running off into the hills, closed at the edge
  const rx = ROADS.north.x, rw = ROADS.north.w;
  N.add(box(rw, 0.1, 360), 0x3a3c46, T(rx, 0.06, -HALF - 180));
  for (let z = -HALF - 6; z > -HALF - 360; z -= 9) N.add(box(0.2, 0.02, 3.6), 0xe8d68a, T(rx, 0.12, z));
  closedSign(N, glow, rx, -HALF - 3, 0);
  // fence along the north field
  for (let x = -HALF + 4; x < HALF; x += 3.5) if (Math.abs(x - rx) > rw / 2 + 2) { const z = -HALF - 9, y = edgeHeight(x, z); N.add(box(0.1, 1.2, 0.1), 0x6e5a44, T(x, y + 0.6, z)); }
  for (const h of [0.5, 1.0]) for (const [a, b] of [[-HALF + 4, rx - rw / 2 - 2], [rx + rw / 2 + 2, HALF]]) N.add(box(b - a, 0.04, 0.04), 0x3a3a3a, T((a + b) / 2, edgeHeight((a + b) / 2, -HALF - 9) + h, -HALF - 9));
}
function closedSign(bag, glow, x, z, ry) {
  const c = Math.cos(ry), s = Math.sin(ry), at = (u) => [x + u * c, z - u * s];
  for (let k = -2; k <= 2; k++) { const [px, pz] = at(k * 2); bag.add(box(1.9, 0.4, 0.15), k % 2 ? 0xf4f1e8 : 0xd84a3a, T(px, 1.0, pz, ry)); for (const dx of [-0.75, 0.75]) { const [lx, lz] = at(k * 2 + dx); bag.add(box(0.1, 1.1, 0.5), 0x9a9a9a, T(lx, 0.55, lz, ry)); } }
  const [sx, sz] = at(0);
  bag.add(box(3.2, 1.1, 0.08), 0xd84a3a, T(sx, 2.0, sz, ry)); bag.add(box(2.6, 0.5, 0.09), 0xf4f1e8, T(sx, 2.0, sz, ry));
  for (const u of [-3.5, 3.5]) { const [gx, gz] = at(u); glow.add(new THREE.SphereGeometry(0.16, 6, 4), 0xffa020, T(gx, 1.35, gz)); }
}

/* ---------------- 7. west: desert, mesas, turbines, billboard, the closed highway ---------------- */
function buildWest(bags, glow) {
  const W = bags.W;
  for (let k = 0; k < 9; k++) { const z = rr(-HALF - 120, HALF + 40), d = rr(130, 440); if (Math.abs(z - ROADS.west.z) < 40) continue; mesa(W, -HALF - d, z, rr(25, 60), rr(18, 45), rr(0, 6)); }
  for (let k = 0; k < 7; k++) { const z = rr(-HALF, HALF), d = rr(90, 300); if (Math.abs(z - ROADS.west.z) < 30) continue; mesa(W, -HALF - d, z, rr(5, 11), rr(14, 30), rr(0, 6)); }   // buttes
  for (let k = 0; k < 6; k++) hill(W, -HALF - rr(200, 460), rr(-HALF - 200, HALF + 120), rr(80, 140), rr(15, 35), rr(0, 6), "mesa");
  // the desert highway: closed at the edge, a billboard beside it
  const hz = ROADS.west.z, hw = ROADS.west.w;
  W.add(box(400, 0.1, hw), 0x40404a, T(-HALF - 200, 0.06, hz));
  for (let x = -HALF - 6; x > -HALF - 400; x -= 10) W.add(box(4, 0.02, 0.2), 0xe8d68a, T(x, 0.12, hz));
  for (const s of [-1, 1]) W.add(box(400, 0.02, 0.15), 0xe8e4dc, T(-HALF - 200, 0.12, hz + s * (hw / 2 - 0.4)));
  closedSign(W, glow, -HALF - 3, hz, Math.PI / 2);
  { const bx = -HALF - 40, bz = hz + 16; for (const dz of [-4, 4]) W.add(box(0.5, 9, 0.5), 0x5a5a5a, T(bx, 4.5, bz + dz)); W.add(box(0.4, 5.2, 12.4), 0x2a2a2a, T(bx, 9.5, bz)); EDGE.billboard = { x: bx + 0.22, y: 9.5, z: bz }; }
  // wind turbines on the far ridge (towers here, blades animated in stepEdge)
  const turbines = [];
  for (let k = 0; k < 6; k++) { const x = -HALF - rr(220, 380), z = -HALF + 40 + k * 95 + rr(-15, 15); W.add(cyl(1.0, 1.9, 58, 10), 0xeceae6, T(x, 29, z)); W.add(box(3.6, 3, 7), 0xeceae6, T(x, 59, z)); turbines.push({ x: x + 0.1, y: 59, z: z + 3.8, a: rr(0, 6), w: rr(0.6, 0.9) }); }
  EDGE.turbines = turbines;
}
function billboard() {
  if (!EDGE.billboard || typeof document === "undefined") return;
  const c = document.createElement("canvas"); c.width = 1024; c.height = 420;
  const g = c.getContext && c.getContext("2d"); if (!g) return;
  const gr = g.createLinearGradient(0, 0, 1024, 420); gr.addColorStop(0, "#1b1036"); gr.addColorStop(1, "#d43a7a");
  g.fillStyle = gr; g.fillRect(0, 0, 1024, 420);
  g.fillStyle = "#ffd24a"; g.font = "bold 150px Arial"; g.textAlign = "center"; g.fillText("DRIFT FM", 512, 200);
  g.fillStyle = "#ffffff"; g.font = "bold 70px Arial"; g.fillText("99.1  ·  ALL NIGHT", 512, 320);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(12, 4.9), new THREE.MeshStandardMaterial({ map: t, roughness: 0.6, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.15 }));
  m.material.name = "edge-billboard"; m.name = "edge-billboard";
  m.position.set(EDGE.billboard.x, EDGE.billboard.y, EDGE.billboard.z); m.rotation.y = -Math.PI / 2; m.updateMatrix(); m.matrixAutoUpdate = false;
  scene.add(m); EDGE.meshes.push(m);
}

/* ---------------- 8. corners: rocky headlands where the coast meets the land ---------------- */
function headland(bag, sx, sz) {
  // sx, sz: which corner (+1 / -1). Layered cliff blocks stepping down to the water, all outside the city square
  for (let k = 0; k < 22; k++) {
    const s = rr(7, 22), d = s * 2.2 + rr(6, 60), u = rr(-0.9, 0.9);
    // spread along both shores of the corner: u < 0 along x, u > 0 along z
    const x = sx * (HALF + (u < 0 ? d : d * (1 - u) + 4)) + (u < 0 ? -sx * u * 90 : 0);
    const z = sz * (HALF + (u > 0 ? d : d * (1 + u) + 4)) + (u > 0 ? -sz * u * 90 : 0);
    const ex = rr(1.0, 1.8), ez = rr(0.8, 1.4);
    if (Math.max(Math.abs(x), Math.abs(z)) - HALF < s * 1.45 * Math.max(ex, ez) + 4) continue;   // the lumpy rock reaches ~1.4x its size
    const top = s * rr(0.55, 1.0), y0 = edgeHeight(x, z);
    bag.add(rockGeo(k * 3.1 + sx * 7 + sz * 3, 2), (xx, y) => (y > y0 + top * 0.82 ? 0x5a7040 : [0x7a7066, 0x6e675e, 0x857a6c][((Math.floor((y - y0) * 0.9) % 3) + 3) % 3]), T(x, y0 + top * 0.35 - 2, z, rr(0, 6), s * ex, top, s * ez));
  }
}

/* ---------------- 9. instanced plants, rocks, umbrellas, boats ---------------- */
function plantGeos() {
  const palm = new Bag();
  { const t = cyl(0.17, 0.28, 8, 6, 8), p = t.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) + 4; p.setX(i, p.getX(i) + 0.022 * y * y); p.setY(i, y); } t.computeVertexNormals(); palm.add(t, (x, y) => (Math.floor(y * 2.4) % 2 ? 0x8a6e4c : 0x75593c)); }
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; palm.add(box(3.6, 0.06, 0.75), k % 2 ? 0x4e7a32 : 0x3f6a2a, T(1.4 + Math.cos(a) * 1.6, 7.65, Math.sin(a) * 1.6, -a, 1, 1, 1, 0, -0.45)); }
  palm.add(new THREE.SphereGeometry(0.35, 6, 4), 0x6b4e2c, T(1.42, 7.85, 0));
  const pine = new Bag();
  pine.add(cyl(0.14, 0.24, 2.2, 5, 1, true), 0x5a4330, T(0, 1.1, 0));
  for (const [r, y] of [[2.0, 3.2], [1.55, 4.8], [1.05, 6.3]]) pine.add(cone(r, 2.8, 7), (x, yy, z) => _c.setHex(0x2f5a2c).lerp(new THREE.Color(0x24452a), sm(0, 6, yy)).clone(), T(0, y, 0));
  const cactus = new Bag();
  cactus.add(cyl(0.3, 0.34, 4.2, 7), 0x4f7a3a, T(0, 2.1, 0)); cactus.add(new THREE.SphereGeometry(0.3, 7, 2, 0, Math.PI * 2, 0, Math.PI / 2), 0x4f7a3a, T(0, 4.2, 0));
  for (const [sx, y, h] of [[1, 1.8, 1.6], [-1, 2.4, 1.2]]) { cactus.add(cyl(0.2, 0.2, 0.9, 5), 0x4b7336, T(sx * 0.6, y, 0, 0, 1, 1, 1, 0, Math.PI / 2)); cactus.add(cyl(0.2, 0.2, h, 5), 0x4b7336, T(sx * 1.05, y + h / 2, 0)); cactus.add(new THREE.SphereGeometry(0.2, 5, 2, 0, Math.PI * 2, 0, Math.PI / 2), 0x4b7336, T(sx * 1.05, y + h, 0)); }
  const scrub = new Bag(); scrub.add(new THREE.IcosahedronGeometry(0.8, 0), 0x7a7a4a, T(0, 0.35, 0, 0, 1.2, 0.6, 1)); scrub.add(new THREE.IcosahedronGeometry(0.55, 0), 0x6a6e40, T(0.6, 0.3, 0.3, 0, 1, 0.6, 1));
  const umb = new Bag(); umb.add(cyl(0.04, 0.04, 2.4, 5), 0xdddddd, T(0, 1.2, 0)); umb.add(cone(1.5, 0.55, 10), 0xffffff, T(0, 2.35, 0));
  const sail = new Bag();
  { const h = box(2.4, 1.0, 7.5), p = h.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i), y = p.getY(i); p.setX(i, p.getX(i) * (z > 0 ? 1 - 0.75 * (z / 3.75) : 1) * (y < 0 ? 0.6 : 1)); } h.computeVertexNormals(); sail.add(h, (x, y) => (y < -0.1 ? 0x1d3a5a : 0xf4f2ec)); }
  sail.add(cyl(0.06, 0.08, 9, 5), 0xdddddd, T(0, 5, 0.6));
  { const tri = new THREE.BufferGeometry(); tri.setAttribute("position", new THREE.Float32BufferAttribute([0, 1, 0.75, 0, 9.2, 0.75, 0, 1, -2.6], 3)); tri.computeVertexNormals(); sail.add(tri, 0xf8f6f0); }
  { const tri = new THREE.BufferGeometry(); tri.setAttribute("position", new THREE.Float32BufferAttribute([0, 1.2, 0.95, 0, 8.4, 0.85, 0, 1.2, 3.4], 3)); tri.computeVertexNormals(); sail.add(tri, 0xeef2f6); }
  const motor = new Bag();
  { const h = box(2.6, 1.1, 8), p = h.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i), y = p.getY(i); p.setX(i, p.getX(i) * (z > 0 ? 1 - 0.7 * (z / 4) : 1) * (y < 0 ? 0.65 : 1)); if (z > 0 && y > 0) p.setY(i, y + 0.3 * (z / 4)); } h.computeVertexNormals(); motor.add(h, (x, y) => (y < -0.1 ? 0xb83a30 : 0xf4f2ec)); }
  motor.add(box(1.8, 1.0, 2.6), 0xf4f2ec, T(0, 1.0, -0.6)); motor.add(box(1.82, 0.4, 1.0), 0x223344, T(0, 1.25, 0.6, 0, 1, 1, 1, -0.6));
  const buoy = new Bag(); buoy.add(cyl(0.35, 0.45, 1.2, 8), (x, y) => (y > 0 ? 0xd83a30 : 0xf4f2ec), T(0, 0.3, 0)); buoy.add(cone(0.2, 0.6, 6), 0xd83a30, T(0, 1.2, 0));
  return { palm: palm.geometry(), pine: pine.geometry(), cactus: cactus.geometry(), scrub: scrub.geometry(), umb: umb.geometry(), sail: sail.geometry(), motor: motor.geometry(), buoy: buoy.geometry() };
}
const inBox = (x, z, x0, x1, z0, z1) => x > x0 && x < x1 && z > z0 && z < z1;
function blockedNorth(x, z) { return Math.abs(x - ROADS.north.x) < ROADS.north.w / 2 + 3 || Math.abs(z - (-HALF - 70)) < 5 || inBox(x, z, -HALF - 70, -HALF - 50, -HALF - 56, -HALF - 36); }
function buildInstances(G) {
  const list = (n, f) => { const out = []; for (let k = 0; k < n * 4 && out.length < n; k++) { const it = f(); if (it) out.push(it); } return out; };
  // palms
  const palms = EDGE.props.palms.map((p) => ({ m: T(p.x, edgeHeight(p.x, p.z), p.z, rr(0, 6), 1, rr(0.85, 1.15), 1) }));
  EDGE.inst.palm = chunked(G.palm, mInst, "edge-palms", palms, () => pick([0xffffff, 0xf0f8e8, 0xe8f0d8]));
  // pines: north, thick near the hills, thin near the fence
  const pines = list(900, () => {
    const x = rr(-HALF - 260, HALF + 140), d = rr(14, 300) ** 1, z = -HALF - d;
    if (blockedNorth(x, z) || edgeInfo(x, z).north < 0.5 || edgeInfo(x, z).coast > 0.2) return null;
    if (rnd() > sm(10, 60, d) + 0.3) return null;
    const s = rr(0.8, 1.6); return { m: T(x, edgeHeight(x, z) - 0.1, z, rr(0, 6), s, s * rr(0.9, 1.3), s) };
  });
  // and forest up the hill slopes, thinning toward the bare tops
  for (const [x, y, z] of EDGE.hillPts) { const sc = rr(1.0, 1.9); pines.push({ m: T(x, y - 0.5, z, rr(0, 6), sc, sc * rr(0.9, 1.3), sc) }); }
  for (let i = pines.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pines[i], pines[j]] = [pines[j], pines[i]]; }   // a random subset when thinned
  EDGE.inst.pine = chunked(G.pine, mInst, "edge-pines", pines, () => pick([0xffffff, 0xe6f0e0, 0xdfe8d2, 0xf2f2e6]));
  // cacti and scrub: west desert
  const cacti = list(260, () => {
    const z = rr(-HALF - 100, HALF + 30), d = rr(10, 280), x = -HALF - d;
    if (Math.abs(z - ROADS.west.z) < ROADS.west.w / 2 + 3 || edgeInfo(x, z).north > 0.4 || edgeInfo(x, z).coast > 0.2) return null;
    const s = rr(0.7, 1.4); return { m: T(x, edgeHeight(x, z) - 0.1, z, rr(0, 6), s, s * rr(0.8, 1.5), s) };
  });
  EDGE.inst.cactus = chunked(G.cactus, mInst, "edge-cacti", cacti, () => pick([0xffffff, 0xe8f0d8, 0xf0e8d0]));
  const scrub = list(600, () => {
    const t = rnd(), x0 = rr(-HALF - 300, HALF), d = rr(6, 260);
    const [x, z] = t < 0.6 ? [-HALF - d, rr(-HALF - 150, HALF + 30)] : [x0, -HALF - d];
    if (Math.abs(z - ROADS.west.z) < ROADS.west.w / 2 + 1 || Math.abs(x - ROADS.north.x) < ROADS.north.w / 2 + 1 || edgeInfo(x, z).coast > 0.2) return null;
    const s = rr(0.6, 1.6); return { m: T(x, edgeHeight(x, z) - 0.05, z, rr(0, 6), s, s * rr(0.7, 1.2), s), n: edgeInfo(x, z).north };
  });
  EDGE.inst.scrub = chunked(G.scrub, mInst, "edge-scrub", scrub, (it) => (it.n > 0.5 ? pick([0x9ab070, 0x88a060]) : pick([0xffffff, 0xd8c8a0, 0xc0b080])));
  // umbrellas
  const umbs = EDGE.props.umbrellas.map((u) => ({ m: T(u.x, u.y - 0.25, u.z, rr(0, 6), 1, 1, 1, rr(-0.12, 0.12), rr(-0.12, 0.12)) }));
  EDGE.inst.umb = chunked(G.umb, mInst, "edge-umbrellas", umbs, () => pick([0xe8453a, 0x3c7fd0, 0xf2c23c, 0x46b06a, 0xff8ac0, 0xffffff, 0x5ad1c2]));
  // rocks: harbour revetment and breakwater (east), boulders in the desert (west) and the hills (north)
  const rg = [rockGeo(1, 0), rockGeo(2), rockGeo(3)];   // harbour rocks are many and small: the coarser shape
  const rocksE = [];
  for (let z = -HALF - 2; z < HALF + 2; z += 2.2) { if (z > QUAY.z0 - 2 && z < QUAY.z1 + 2) continue; for (const d of [5.5, 8.5, 11.5]) { const x = HALF + d + rr(-0.8, 0.8), s = rr(1.2, 2.2); rocksE.push({ m: T(x, edgeHeight(x, z) + s * 0.25, z + rr(-0.6, 0.6), rr(0, 6), s, s * rr(0.6, 0.9), s, rr(-0.4, 0.4)) }); } }
  for (const [x, z] of EDGE.props.breakwater) for (const v of [-3.2, -1.6, 1.6, 3.2]) { const s = rr(1.6, 2.8), c = Math.SQRT1_2; rocksE.push({ m: T(x + v * c, WL + rr(-0.5, 1.4), z - v * c, rr(0, 6), s, s * rr(0.6, 0.9), s, rr(-0.4, 0.4)) }); }
  EDGE.inst.rocksE = chunked(rg[0], mInst, "edge-rocks-harbour", rocksE, () => pick([0x8a847a, 0x7a746c, 0x9a9488, 0x6e6a64]));
  const rocksW = list(220, () => { const x = -HALF - rr(8, 300), z = rr(-HALF - 150, HALF + 40); if (Math.abs(z - ROADS.west.z) < 10 || edgeInfo(x, z).coast > 0.2) return null; const s = rr(0.6, 3.2); return { m: T(x, edgeHeight(x, z) + s * 0.1, z, rr(0, 6), s, s * rr(0.5, 0.9), s * rr(0.8, 1.3)) }; });
  EDGE.inst.rocksW = chunked(rg[1], mInst, "edge-rocks-desert", rocksW, () => pick([0xc08a62, 0xa8704e, 0xb89070]));
  const rocksN = list(120, () => { const x = rr(-HALF - 200, HALF + 100), z = -HALF - rr(12, 260); if (blockedNorth(x, z) || edgeInfo(x, z).coast > 0.2) return null; const s = rr(0.6, 2.4); return { m: T(x, edgeHeight(x, z) + s * 0.1, z, rr(0, 6), s, s * rr(0.5, 0.9), s) }; });
  EDGE.inst.rocksN = chunked(rg[2], mInst, "edge-rocks-hills", rocksN, () => pick([0x8a8680, 0x7a7872, 0x9a968c]));
  // boats: moored south of the beach and in the harbour, they bob in stepEdge
  const boats = [];
  for (let k = 0; k < 16; k++) {
    const south = k < 10, x = south ? rr(-HALF + 20, HALF - 30) : HALF + rr(45, 140), z = south ? HALF + rr(55, 170) : rr(-HALF + 40, HALF - 40);
    if (south && Math.abs(x - PIER.x) < 20) continue;
    if (!south && z > QUAY.z0 - 70 && z < QUAY.z1 + 20) continue;
    boats.push({ x, z, ry: rr(0, 6), ph: rr(0, 6), sail: rnd() < 0.55 });
  }
  const mk = (b) => ({ m: T(b.x, WL, b.z, b.ry), b });
  const sails = boats.filter((b) => b.sail), motors = boats.filter((b) => !b.sail);
  EDGE.inst.sail = instanced(G.sail, mSail, "edge-sailboats", sails.map(mk), () => pick([0xffffff, 0xf0f4ff]));
  EDGE.inst.motor = instanced(G.motor, mSail, "edge-motorboats", motors.map(mk), () => pick([0xffffff, 0xe8f0ff, 0xfff0e0]));
  const buoys = []; for (let x = -HALF + 10; x < HALF; x += 22) buoys.push({ x, z: HALF + 75 + rr(-3, 3), ry: 0, ph: rr(0, 6) });
  EDGE.inst.buoy = instanced(G.buoy, mInst, "edge-buoys", buoys.map(mk), () => 0xffffff);
  EDGE.boats = { sails, motors, buoys };
  // turbine blades: three per turbine, turned in stepEdge
  const blade = new Bag(); blade.add(box(0.5, 22, 0.15), 0xf4f2ee, T(0, 11, 0)); blade.add(new THREE.SphereGeometry(1.0, 8, 6), 0xeceae6, T(0, 0, 0));
  const bl = []; for (const t of EDGE.turbines) for (let k = 0; k < 3; k++) bl.push({ m: T(t.x, t.y, t.z), t, k });
  EDGE.inst.blade = instanced(blade.geometry(), mInst, "edge-turbine-blades", bl, () => 0xffffff);
  EDGE.blades = bl;
  // the far freighter crossing the bay (its own mesh, moved in stepEdge)
  const fb = new Bag(), fg = new Bag(); ship(fb, fg, 0, 0, Math.PI / 2, 1.4);
  const fr = new THREE.Group(); fr.name = "edge-freighter";
  const fm = new THREE.Mesh(fb.geometry(), mProps), fl = new THREE.Mesh(fg.geometry(), mGlow); fm.name = "edge-freighter"; fl.name = "edge-freighter-lights"; fr.add(fm, fl); scene.add(fr); EDGE.meshes.push(fm, fl);
  EDGE.freighter = fr;
}

/* ---------------- 10. per frame ---------------- */
const _bq = new THREE.Quaternion(), _be = new THREE.Euler(), _bm = new THREE.Matrix4(), _bp = new THREE.Vector3(), _bs = new THREE.Vector3(1, 1, 1);
let _last = -1, _ultra = null;
const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now()) / 1000;
// detail level: the plants and rocks thin out unless the graphics are on Ultra
function setDetail(ultra) {
  _ultra = ultra;
  for (const k of ["pine", "cactus", "scrub", "rocksW", "rocksN", "umb"]) for (const im of EDGE.inst[k] || []) im.count = ultra ? im.userData.full : Math.ceil(im.userData.full * (k === "pine" ? 0.45 : 0.55));
  wU.uDetail.value = ultra ? 1 : 0.45;
}
export function stepEdge(tNow) {
  const t0 = now(), t = tNow ?? t0;
  if (t === _last) return; _last = t;
  const ultra = !!(gfx && gfx.ultra);
  if (ultra !== _ultra) setDetail(ultra);
  const nf = Math.min(1, Math.max(0, nightF || 0));
  // water: time, sky (the fog colour, which follows the time of day and the rain), sun
  wU.uT.value = t % 10000;
  wU.uNight.value = nf;
  if (scene.fog) wU.uSky.value.copy(scene.fog.color);
  if (lightDir) wU.uSunDir.value.copy(lightDir);
  if (sun) wU.uSunCol.value.copy(sun.color).multiplyScalar(Math.min(1.4, sun.intensity) * (1 - nf));
  // lights: dim by day, bright at night; the mast light blinks
  mGlow.color.setScalar(0.45 + 1.6 * nf);
  // boats and buoys bob
  const bob = (im, arr, amp) => {
    arr.forEach((b, i) => {
      _bp.set(b.x, WL + 0.05 + amp * Math.sin(t * 0.9 + b.ph), b.z);
      _bq.setFromEuler(_be.set(0.05 * Math.sin(t * 0.7 + b.ph * 2), b.ry + 0.04 * Math.sin(t * 0.2 + b.ph), 0.07 * Math.sin(t * 1.1 + b.ph), "YXZ"));
      im.setMatrixAt(i, _bm.compose(_bp, _bq, _bs));
    });
    im.instanceMatrix.needsUpdate = true;
  };
  if (EDGE.boats) { bob(EDGE.inst.sail, EDGE.boats.sails, 0.22); bob(EDGE.inst.motor, EDGE.boats.motors, 0.2); bob(EDGE.inst.buoy, EDGE.boats.buoys, 0.15); }
  // Ferris wheel turns; its gondolas hang straight down
  const W = EDGE.wheel;
  if (W) {
    W.a = t * 0.06; W.g.rotation.x = W.a; W.g.updateMatrixWorld(true);
    for (let k = 0; k < 16; k++) { const a = W.a + (k / 16) * Math.PI * 2; _bp.set(W.x, W.y + Math.sin(a) * W.R, W.z + Math.cos(a) * W.R); W.gond.setMatrixAt(k, _bm.makeTranslation(_bp.x, _bp.y, _bp.z)); }
    W.gond.instanceMatrix.needsUpdate = true;
  }
  // turbines turn, facing the west wind
  if (EDGE.blades) {
    EDGE.blades.forEach((b, i) => { _bq.setFromEuler(_be.set(0, 0, t * b.t.w + b.t.a + (b.k * Math.PI * 2) / 3, "YXZ")); _bp.set(b.t.x, b.t.y, b.t.z); EDGE.inst.blade.setMatrixAt(i, _bm.compose(_bp, _bq, _bs)); });
    EDGE.inst.blade.instanceMatrix.needsUpdate = true;
  }
  // patches of plants and rocks past the fog are hidden (they would draw as fog anyway)
  if (camera && EDGE.far) {
    const lim = (scene.fog ? scene.fog.far : 540) + 40, cp = camera.position;
    for (const im of EDGE.far) { const b = im.geometry.boundingSphere, dx = b.center.x - cp.x, dz = b.center.z - cp.z; im.visible = Math.sqrt(dx * dx + dz * dz) - b.radius < lim; }
  }
  // lighthouse beam sweeps at night
  const L = EDGE.lighthouse;
  if (L) { L.beam.visible = nf > 0.05; L.beam.material.opacity = 0.16 * nf; L.beam.rotation.y = t * 0.9; }
  // far freighter crosses the bay, about 13 minutes a crossing
  if (EDGE.freighter) { const u = ((t / 780) % 1) * 2 - 1; EDGE.freighter.position.set(u * 900, 0, HALF + 430); }
  EDGE.stepUs = (now() - t0) * 1e6;
}

/* ---------------- build ---------------- */
export function buildMapEdge() {
  if (EDGE.built) return EDGE;
  _s = 0x5eed1e;
  EDGE.inst = {}; EDGE.hillPts = []; EDGE.props = {}; EDGE.far = [];
  materials();
  terrain();
  waterPlane();
  const bags = { S: new Bag(), E: new Bag(), N: new Bag(), W: new Bag(), C: new Bag() };
  const glow = new Bag();
  edgeLine(bags);
  buildSouth(bags, glow);
  buildEast(bags, glow);
  buildNorth(bags, glow);
  buildWest(bags, glow);
  headland(bags.C, -1, 1);
  headland(bags.C, 1, -1);
  for (const [k, b] of Object.entries(bags)) if (b.n) addMesh(b.geometry(), mProps, "edge-props-" + k);
  addMesh(glow.geometry(), mGlow, "edge-lights", { receive: false });
  buildInstances(plantGeos());
  billboard();
  setDetail(!!(gfx && gfx.ultra));
  stepEdge(0);
  EDGE.built = true;
  return EDGE;
}
