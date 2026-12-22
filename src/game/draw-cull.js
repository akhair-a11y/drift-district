// Screen-size culling: skip drawing a mesh whose whole bounding sphere covers less than a pixel or two on screen.
//
// three.js frustum-culls each object by its bounding sphere (Frustum.intersectsObject) and draws everything else, so a
// person 40 m away still costs a draw call for each eye, button and finger, a car 300 m away one for each mirror,
// badge and wiper, in the main view and again in the sun's shadow map. Those parts cover a fraction of a pixel there:
// nothing to see, but each draw call is CPU work (state, uniforms, the call itself). This adds one test to that same
// frustum test, only while the game draws the world (21-graphics.js drawWorld, between cullBegin and cullEnd):
//   main view   a mesh whose bounding sphere spans under MAIN_PX pixels on screen isn't drawn
//   sun shadow  a caster whose bounding sphere spans under SHADOW_PX pixels in the main view, or under SHADOW_TEXELS
//               texels of the shadow map, casts no shadow (its shadow would be about as small as the part itself,
//               and the shadow map's soft filter blurs it away)
// The sphere is the conservative size (a thin long pole is as big as its length), so what is skipped is smaller still.
// Never skipped by size: anything that can glow (a bright unlit or emissive colour, additive blending, shader
// materials: a far tail light or neon still blooms when sub-pixel; glows() below), lines, points and sprites, and
// anything with frustumCulled = false (instanced sets: see below).
//
// More draws are skipped in the same test, while the world is drawn:
//   empty meshes   no vertices (or a draw range / instance count of 0): three still sets up the shader and state for
//                  them, a zero-instance set even issues the draw
//   instanced sets three can't frustum-cull them (its sphere is one instance's at the origin), so the game turns
//                  culling off for them and every set is drawn every frame, the start area's 150-odd included, even
//                  with all its instances behind the camera. Here each set gets the sphere around all its instances
//                  (kept until its instance matrices change) and is tested with it; outside the world's draw (another
//                  render, the warm-up) they're drawn as before
//   shadows        a caster whose shadow can't land in the camera's view (shadowReaches below)
//   rooms          interiors (interior-kit.js) with one open side: a room you're outside of and behind or beside (not
//                  in front of its door wall) can't be seen through its closed walls, so it isn't drawn (ROOM_DOOR
//                  below; rooms not listed, or whose walls are part of the room itself, are always drawn)
// Anything with its own onBeforeRender (game work that runs when it's drawn: glass shards, the water) is left alone.
// Nothing here changes .visible or any game state: the checks and the game logic see the scene as before.
import * as THREE from "three";
import { INTERIORS } from "./interior-kit.js";
import { boot } from "./ctx.js";

export const CULL = {
  on: true,
  MAIN_PX: 2,        // projected bounding-sphere diameter, in pixels of a 1080-line view (or the real view if taller)
  SHADOW_PX: 4,
  SHADOW_TEXELS: 1,  // a caster under this many shadow-map texels across casts nothing (its shadow is a filtered speck)
  GLOW: 0.5,         // a colour this bright (of white) can bloom: such parts are always drawn
  REF_LINES: 1080,   // the smallest view height the test assumes: on a smaller window things are judged as on 1080p
  skipped: 0,        // main-view draws skipped since cullBegin (for the checks and the perf HUD)
  skippedShadow: 0,
  fog: true,         // judge the size by what the fog leaves of it (a part deep in the fog shows less)
  FOG_PAST: 20,      // ...and past fog.far + this nothing is drawn (city-kit's updateCity hides city chunks there too)
  shadowReach: true, // a caster whose shadow can't land in view (behind the camera) casts none
  FLOOR_Y: -12,      // ...the lowest ground a shadow can fall on (the sea is at -2.2)
  REACH_MAX: 400,    // ...and the longest shadow followed (a low sun)
  rooms: true,       // skip rooms that can't be seen (ROOM_DOOR)
  instanced: true,   // frustum-cull instanced sets by the sphere around all their instances
};

// which wall of a room is open (its doorway), from each builder: ayan, race (interiors.js), blonde (interiors.js),
// guns, guns2... (gunshop.js), bank (bank.js). The casino isn't listed: its outer walls are part of its room.
export const ROOM_DOOR = { ayan: "+x", race: "-x", blonde: "+z", bank: "+z", guns: "-z" };
const doorOf = (name) => ROOM_DOOR[name] || (/^guns\d+$/.test(name) ? ROOM_DOOR.guns : null);

let view = null, pxPerUnit = 0, fogNear = 1e9, fogFar = 2e9;
const hiddenRooms = new Set();   // room groups that can't be seen from this view
const _s = new THREE.Sphere();
const camPos = new THREE.Vector3();

// is this material able to glow (bloom) even when tiny on screen? The bloom picks out what's brighter than its
// threshold (0.82 of white without HDR, 2 with it): an unlit colour or an emissive one at half white or more counts
// (a margin under the threshold), anything blended additively counts, and so do shader materials (not knowable here)
const bright = (c, k = 1) => !!c && Math.max(c.r, c.g, c.b) * k >= CULL.GLOW;
function glowsOne(m) {
  if (!m) return true;
  if (m.isShaderMaterial || m.isRawShaderMaterial || m.isSpriteMaterial || m.isPointsMaterial || m.isLineBasicMaterial) return true;
  if (m.blending !== THREE.NormalBlending) return true;
  if (m.isMeshBasicMaterial) return bright(m.color, m.transparent ? m.opacity : 1);
  return bright(m.emissive, m.emissiveIntensity === undefined ? 1 : m.emissiveIntensity);
}
function glows(m) {
  if (Array.isArray(m)) { for (const x of m) if (glowsOne(x)) return true; return false; }
  return glowsOne(m);
}

const optedIn = new WeakSet();   // instanced sets this module culls (the game had culling off for them)
const setSphere = new WeakMap();   // instanced set -> { key, sphere (local) }
const _m4 = new THREE.Matrix4(), _box = new THREE.Box3(), _sp = new THREE.Sphere();
function instSphere(o) {
  const g = o.geometry;
  if (g.boundingSphere === null) g.computeBoundingSphere();
  const key = o.instanceMatrix.version * 1e6 + o.count;
  let c = setSphere.get(o);
  if (c && c.key === key && c.g === g.boundingSphere) return c.sphere;
  _box.makeEmpty();
  let rMax = 0;
  const a = o.instanceMatrix.array;
  for (let i = 0; i < o.count; i++) {
    _m4.fromArray(a, i * 16);
    _sp.copy(g.boundingSphere).applyMatrix4(_m4);
    _box.expandByPoint(_sp.center);
    if (_sp.radius > rMax) rMax = _sp.radius;
  }
  const sphere = new THREE.Sphere();
  _box.getBoundingSphere(sphere);
  sphere.radius += rMax;
  setSphere.set(o, c = { key, g: g.boundingSphere, sphere });
  return sphere;
}
const empty = (g, o) => {
  const pos = g.attributes.position;
  if (!pos || pos.count === 0 || g.drawRange.count === 0) return true;
  if (g.index && g.index.count === 0) return true;
  return o.isInstancedMesh && o.count === 0;
};

// can the shadow of sphere s reach the view? The shadow is the sphere swept along the light's direction down to the
// lowest ground anything stands on (FLOOR_Y, under the sea level); if that capsule lies wholly outside one plane of
// the camera's frustum, no shadow it casts lands in view (casters behind you, or far off to the side, are skipped)
const _dir = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _pm = new THREE.Matrix4();
const viewFrustum = new THREE.Frustum();
function shadowReaches(s) {
  if (!CULL.shadowReach || _dir.y > -0.05) return true;   // (the sun on the horizon: shadows run on for ever)
  const L = Math.min(CULL.REACH_MAX, Math.max(0, s.center.y - CULL.FLOOR_Y) / -_dir.y);
  _a.copy(s.center); _b.copy(_dir).multiplyScalar(L).add(s.center);
  const r = -s.radius;
  for (const p of viewFrustum.planes) if (p.distanceToPoint(_a) < r && p.distanceToPoint(_b) < r) return false;
  return true;
}

const base = THREE.Frustum.prototype.intersectsObject;
const OBR = THREE.Object3D.prototype.onBeforeRender;
// (three calls this for every object it considers, twice a frame with the shadow map: kept lean, the cheap tests first)
THREE.Frustum.prototype.intersectsObject = function (object) {
  if (view === null) {   // outside the world's draw: three's own test (the instanced sets taken here: drawn, as before)
    return object.isInstancedMesh && optedIn.has(object) ? true : base.call(this, object);
  }
  const shadow = this === sunFrustum;
  if (object.isInstancedMesh) {
    if (!optedIn.has(object)) return base.call(this, object);
    if (object.onBeforeRender !== OBR) return true;
    if (empty(object.geometry, object)) return false;
    if (!this.intersectsSphere(_s.copy(instSphere(object)).applyMatrix4(object.matrixWorld))) return false;
    return !shadow || shadowReaches(_s);
  }
  // (an object with its own onBeforeRender runs game work when drawn, e.g. glass shards stepping: never skipped here)
  if (!object.isMesh || object.onBeforeRender !== OBR) return base.call(this, object);
  const g = object.geometry;
  if (empty(g, object)) return false;
  if (hiddenRooms.size !== 0 && object.userData.room !== undefined && hiddenRooms.has(object.parent)) return false;
  if (g.boundingSphere === null) g.computeBoundingSphere();
  _s.copy(g.boundingSphere).applyMatrix4(object.matrixWorld);
  if (!this.intersectsSphere(_s)) return false;
  const r = _s.radius;
  if (shadow) {   // a shadow caster: under a texel or so of the shadow map, or casting out of view, it casts nothing
    if (2 * r < texelCut || !shadowReaches(_s)) { CULL.skippedShadow++; return false; }
  }
  const c = _s.center, dx = c.x - camPos.x, dy = c.y - camPos.y, dz = c.z - camPos.z;
  const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (d <= r) return true;
  // projected diameter (pixels) of a sphere of radius r at distance d: 2 r / d * pxPerUnit, times how much of it the
  // fog leaves (linear fog: all of it before fog.near, none past fog.far; past the fog it's the fog's colour)
  const near = d - r;
  const seen = near <= fogNear ? 1 : near >= fogFar ? 0 : 1 - (near - fogNear) / (fogFar - fogNear);
  if ((2 * r * pxPerUnit * seen) / d >= (shadow ? CULL.SHADOW_PX : CULL.MAIN_PX)) return true;
  // (a glowing part's shadow is as small as any other's: the glow only keeps it in the main view)
  if (!shadow && glows(object.material)) return true;
  if (shadow) CULL.skippedShadow++; else CULL.skipped++;
  return false;
};

// the sun's shadow frustum: casters are judged with the shadow tests (one directional light: the game has the sun)
let sunFrustum = null, sunLight = null, texelCut = 0;
export function cullShadowOf(light) { if (light && light.shadow && light.isDirectionalLight) { sunLight = light; sunFrustum = light.shadow.getFrustum(); } }

// heightPx: the view's height in pixels (the render target's); cam: the camera the frame is drawn from
export function cullBegin(cam, heightPx) {
  if (!CULL.on || !cam || !cam.isPerspectiveCamera) { view = null; return; }
  view = cam;
  cam.updateMatrixWorld();
  camPos.setFromMatrixPosition(cam.matrixWorld);
  const lines = Math.max(CULL.REF_LINES, heightPx || 0);
  // pixels per metre at 1 m: half the view's height over tan(fov / 2) (projectionMatrix[5] = 1 / tan(fov / 2))
  pxPerUnit = (lines / 2) * cam.projectionMatrix.elements[5];
  viewFrustum.setFromProjectionMatrix(_pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  if (sunLight) {   // the light's direction, and the smallest caster that shows in its shadow map
    _dir.setFromMatrixPosition(sunLight.target.matrixWorld).sub(_a.setFromMatrixPosition(sunLight.matrixWorld)).normalize();
    const sc = sunLight.shadow.camera;
    // (three shrinks mapSize to the device's largest texture; the game asks for 2048 or 4096: never judge by fewer
    // texels than 2048, so a smaller map only makes this skip less)
    texelCut = CULL.SHADOW_TEXELS * (sc.right - sc.left) / Math.max(sunLight.shadow.mapSize.x, 2048);
  }
  CULL.skipped = 0; CULL.skippedShadow = 0;
  const fog = scene && scene.fog;
  if (CULL.fog && fog && fog.isFog && fog.far > fog.near) { fogNear = fog.near; fogFar = fog.far + CULL.FOG_PAST; } else { fogNear = 1e9; fogFar = 2e9; }
  hiddenRooms.clear();
  if (CULL.rooms) for (const R of INTERIORS) if (R.group && !roomSeen(R, camPos)) hiddenRooms.add(R.group);
  // (not during the start-up warm-up: its full frame draws everything, culling off, to build every shader)
  frameN++;
  if (CULL.instanced && scene && boot.ready && frameN % 60 === 1) optIn(scene);
}
// can a camera at p see into room R? Inside it (a metre's margin) or in front of its open wall: yes; otherwise its
// closed walls hide it
export function roomSeen(R, p) {
  const door = doorOf(R.name);
  if (!door) return true;
  const b = R.bounds, M = 1;
  if (p.x > b.x0 - M && p.x < b.x1 + M && p.z > b.z0 - M && p.z < b.z1 + M) return true;
  switch (door) {
    case "+x": return p.x > b.x1 - M;
    case "-x": return p.x < b.x0 + M;
    case "+z": return p.z > b.z1 - M;
    case "-z": return p.z < b.z0 + M;
  }
  return true;
}
let scene = null, frameN = 0;
export function cullScene(s) { scene = s; }
// instanced sets with culling off get this module's whole-set sphere instead (checked every 60 frames for new sets)
function optIn(root) {
  root.traverse((o) => {
    if (o.isInstancedMesh && !o.frustumCulled && !optedIn.has(o) && o.onBeforeRender === OBR) { optedIn.add(o); o.frustumCulled = true; }
  });
}
export function cullEnd() { view = null; }
