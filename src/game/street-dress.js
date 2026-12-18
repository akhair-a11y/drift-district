// Street dressing for the new map (R17, B-map): tidy sidewalks, kerbs and a fire hydrant at town corners.
// Runs once from street-props.js buildProps(), after world-build.js has drawn the roads; then ground-tex.js.
//  1. sidewalks: world-build.js draws each road's sidewalk as one ribbon and stops it a fixed distance before
//     a junction. That left them crossing other roads where those meet without a junction (Harbor Boulevard's
//     diagonal through Downtown, cul-de-sac turning circles over their stem) and a bare gap at every corner.
//     Here the same ribbons are rebuilt piece by piece: a piece is kept only off every other road's asphalt,
//     so a sidewalk now runs right up to the crossing road's edge and fills the corner, and never across a road.
//     The new geometry replaces the old one inside the same mesh (same material, same draw order).
//  2. kerbs: a pale kerb stone along the road edge of every sidewalk piece, with a low face down to the asphalt.
//  3. corner posts (on the first frame, finishStreetDress): a fire hydrant (the CC0 Poly Haven model, baked by
//     tools/street-props/bake-hydrant.py into models/hydrant.js) at each town junction corner. Cars shear it off on impact,
//     people on foot walk around intact ones. Near ones draw the detailed copy, far
//     ones the light copy, none past FAR_D. (DRESS.bollards keeps its name: the checks and tools read it.)
import * as THREE from "three";
import { addCollider, lastCollider, nearColliders } from "./01-city-layout.js";
import { NEWMAP } from "./map-mode.js";
import { groundDecal } from "./ground-order.js";
import { NET, armDir } from "./road-net.js";
import { applyGroundTextures } from "./ground-tex.js";
import { terrainAt } from "./terrain.js";
import { HYDRANT } from "./models/hydrant.js";
import { spawnP } from "./05-player.js";
import { camera } from "./00-scene.js";

export const DRESS = { built: false, pieces: 0, kept: 0, cut: 0, bollards: [], kerbLen: 0 };
const CELL = 16, STEP = 1, FINE = 0.25;
const KERB_W = 0.3, BOLLARD_R = 0.15, BOLLARD_H = 0.8, NEAR_D = 45, FAR_D = 150;
let segBins = null;

// ---- a grid of every road's centre-line segments, to ask "is this point on some other road's asphalt?" ----
function indexRoads() {
  segBins = new Map();
  for (const e of NET.edges) {
    const P = e.pts, Y = e.ys || P.map(() => 0), h = e.w / 2;
    for (let k = 0; k < P.length - 1; k++) {
      const s = { e: e.id, ax: P[k][0], az: P[k][1], bx: P[k + 1][0], bz: P[k + 1][1], ay: Y[k], by: Y[k + 1], h };
      const x0 = Math.floor((Math.min(s.ax, s.bx) - h) / CELL), x1 = Math.floor((Math.max(s.ax, s.bx) + h) / CELL);
      const z0 = Math.floor((Math.min(s.az, s.bz) - h) / CELL), z1 = Math.floor((Math.max(s.az, s.bz) + h) / CELL);
      for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) {
        const key = gx * 100003 + gz;
        let arr = segBins.get(key);
        if (!arr) segBins.set(key, (arr = []));
        arr.push(s);
      }
    }
  }
}
// true when (x, z) at height y lies on the asphalt of a road other than `self` (pad metres wider), or on a roundabout island
// (own: test only road `self` instead, for tight bends where a road's own inner sidewalk would fold over it)
export function onOtherRoad(x, z, y, self = -1, pad = 0, own = false) {
  if (!segBins) indexRoads();
  const arr = segBins.get(Math.floor(x / CELL) * 100003 + Math.floor(z / CELL));
  if (arr) for (const s of arr) {
    if (own ? s.e !== self : s.e === self) continue;
    const dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz;
    const f = l2 > 0 ? Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / l2)) : 0;
    const d = Math.hypot(x - s.ax - dx * f, z - s.az - dz * f);
    if (d < s.h + pad && Math.abs(y - (s.ay + (s.by - s.ay) * f)) < 2.5) return true;
  }
  if (own) return false;
  for (const n of NET.nodes) if (n.island && Math.hypot(x - n.island.x, z - n.island.z) < n.island.r + pad) return true;
  return false;
}

// ---- 1 + 2: sidewalks and kerbs ----
function sidewalks(walk, kerbTop, kerbFace) {
  for (const e of NET.edges) {
    if (!(e.walk > 0)) continue;
    const P = e.pts, Y = e.ys || P.map(() => 0), n = P.length, h = e.w / 2;
    const tang = (k) => { const a = P[Math.max(0, k - 1)], b = P[Math.min(n - 1, k + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
    for (let k = 1; k < n; k++) {
      const p0 = P[k - 1], p1 = P[k], t0 = tang(k - 1), t1 = tang(k), y0 = Y[k - 1], y1 = Y[k];
      const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      if (len < 1e-3) continue;
      // a point at fraction f along this segment, o metres to one side, at height lift above the road. Draped the way
      // world-build.js drapes roads and sidewalks: where the road lies on the ground, every point takes the terrain's
      // own height there (where cars and people stand); bridges and decks keep the road's height (check:roadground)
      const onG0 = Math.abs(terrainAt(p0[0], p0[1]) - y0) < 0.35, onG1 = Math.abs(terrainAt(p1[0], p1[1]) - y1) < 0.35;
      const at = (f, o, lift) => {
        const tx = t0[0] + (t1[0] - t0[0]) * f, tz = t0[1] + (t1[1] - t0[1]) * f, tl = Math.hypot(tx, tz) || 1;
        const x = p0[0] + (p1[0] - p0[0]) * f - (tz / tl) * o, z = p0[1] + (p1[1] - p0[1]) * f + (tx / tl) * o, yc = y0 + (y1 - y0) * f;
        const g = onG0 || onG1 ? terrainAt(x, z) : 0, v0 = onG0 ? g : yc, v1 = onG1 ? g : yc;
        return [x, v0 + (v1 - v0) * f + lift, z];
      };
      const clearPiece = (fa, fb, sd) => {
        for (const f of [fa, fb]) for (const o of [h, h + e.walk]) { const q = at(f, sd * o, 0); if (onOtherRoad(q[0], q[2], q[1], e.id) || onOtherRoad(q[0], q[2], q[1], e.id, -0.25, true)) return false; }
        const q = at((fa + fb) / 2, sd * (h + e.walk / 2), 0);
        return !onOtherRoad(q[0], q[2], q[1], e.id) && !onOtherRoad(q[0], q[2], q[1], e.id, -0.25, true);
      };
      const emit = (fa, fb, sd) => {
        // across its width in strips of at most 1 m, so it bends with the ground like the road beside it
        const ns = onG0 || onG1 ? Math.max(1, Math.ceil(e.walk)) : 1;
        for (let i = 0; i < ns; i++) {
          const oa = sd * (h + (e.walk * i) / ns), ob = sd * (h + (e.walk * (i + 1)) / ns);
          quad(walk, at(fa, oa, 0.07), at(fa, ob, 0.07), at(fb, ob, 0.07), at(fb, oa, 0.07));
        }
        const kw = Math.min(KERB_W, e.walk * 0.25);
        quad(kerbTop, at(fa, sd * h, 0.0725), at(fa, sd * (h + kw), 0.0725), at(fb, sd * (h + kw), 0.0725), at(fb, sd * h, 0.0725));
        quad(kerbFace, at(fa, sd * h, 0.004), at(fa, sd * h, 0.0725), at(fb, sd * h, 0.0725), at(fb, sd * h, 0.004));
        DRESS.kerbLen += (fb - fa) * len;
      };
      // collect the clear stretches of this segment on each side, then draw each stretch as one piece
      const m = Math.max(1, Math.ceil(len / STEP));
      for (const sd of [-1, 1]) {
        const runs = [];
        const add = (a, b) => { const r = runs[runs.length - 1]; if (r && Math.abs(r[1] - a) < 1e-9) r[1] = b; else runs.push([a, b]); };
        for (let i = 0; i < m; i++) {
          const fa = i / m, fb = (i + 1) / m;
          DRESS.pieces++;
          if (clearPiece(fa, fb, sd)) { add(fa, fb); DRESS.kept++; continue; }
          // partly blocked: keep the clear quarter-metre bits, so the sidewalk ends right at the other road's edge
          const mm = Math.max(1, Math.ceil(((fb - fa) * len) / FINE));
          for (let j = 0; j < mm; j++) {
            const ga = fa + ((fb - fa) * j) / mm, gb = fa + ((fb - fa) * (j + 1)) / mm;
            if (clearPiece(ga, gb, sd)) add(ga, gb);
          }
          DRESS.cut++;
        }
        // on the ground, at most 2 m a piece along the road too (the ground bends under it)
        for (const [a, b] of runs) {
          const k = onG0 || onG1 ? Math.max(1, Math.ceil(((b - a) * len) / 2)) : 1;
          for (let i = 0; i < k; i++) emit(a + ((b - a) * i) / k, a + ((b - a) * (i + 1)) / k, sd);
        }
      }
    }
  }
}

// ---- 3: bollards round town junction corners ----
const TOWN = new Set(["st", "av"]);
function bollardSpots() {
  const spots = [];
  for (const n of NET.nodes) {
    if (n.arms.length < 3 || n.ring || n.island) continue;
    const arms = n.arms.map((m) => {
      const e = NET.edges[m.e], [ux, uz] = armDir(e, m.end);
      return { e, ux, uz, ang: Math.atan2(uz, ux) };
    }).filter((a) => a.e.walk > 0 && TOWN.has(a.e.cls)).sort((a, b) => a.ang - b.ang);
    if (arms.length < 2) continue;
    for (let i = 0; i < arms.length; i++) {
      const A = arms[i], B = arms[(i + 1) % arms.length];
      let gap = B.ang - A.ang; if (gap <= 0) gap += Math.PI * 2;
      if (gap < 0.7 || gap > 2.6) continue;   // only real corners (about 40 to 150 degrees)
      // Set back from the kerb so normal turns clear the hydrant.
      const s = Math.sin(gap), oa = A.e.w / 2 + Math.max(0.45, A.e.walk - 0.35), ob = B.e.w / 2 + Math.max(0.45, B.e.walk - 0.35);
      // the corner: oa off road A's line and ob off road B's line, on the side between them
      const cx = n.x + A.ux * (ob / s) + B.ux * (oa / s), cz = n.z + A.uz * (ob / s) + B.uz * (oa / s);
      const ny = n.y || 0, y = (Math.abs(terrainAt(n.x, n.z) - ny) < 0.35 ? terrainAt(cx, cz) : ny) + 0.07;   // on the draped sidewalk
      spots.push([cx, cz, y, Math.atan2(cx - n.x, cz - n.z)]);   // its nozzles turned to the junction   // one post at the corner itself: lot driveways and garage lanes start a couple of metres along
    }
  }
  // keep the ones clear of every road (with half a metre to spare), of buildings and of each other
  const out = [];
  for (const [x, z, y, ry] of spots) {
    if (onOtherRoad(x, z, y, -1, 0.3)) continue;
    let hit = false;
    for (const c of nearColliders(x, z, 1)) if (!c.y0 && x > c.x0 - 0.3 && x < c.x1 + 0.3 && z > c.z0 - 0.3 && z < c.z1 + 0.3) { hit = true; break; }
    if (hit || out.some((b) => Math.hypot(b.x - x, b.z - z) < 1.1)) continue;
    out.push({ x, z, y, ry });
  }
  return out;
}

function quad(arr, a, b, c, d) { arr.push(...a, ...b, ...c, ...a, ...c, ...d); }
function flatGeo(arr) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(arr, 3));
  const N = new Float32Array(arr.length);
  for (let i = 1; i < N.length; i += 3) N[i] = 1;
  g.setAttribute("normal", new THREE.BufferAttribute(N, 3));
  return g;
}

export function buildStreetDress(scene) {
  if (!NEWMAP || DRESS.built || !NET.edges.length) return;
  const t0 = performance.now();
  indexRoads();
  const walk = [], kerbTop = [], kerbFace = [];
  sidewalks(walk, kerbTop, kerbFace);
  // the old sidewalk mesh from world-build.js (its own material and draw order): swap in the new geometry
  const old = scene.children.find((m) => m.isMesh && m.userData.groundLayer === "sidewalk" && m.material && m.material.userData.groundDecalY === 0.07);
  if (old) { old.geometry.dispose(); old.geometry = flatGeo(walk); old.userData.streetDress = true; }
  if (kerbTop.length) {
    const top = new THREE.Mesh(flatGeo(kerbTop), groundDecal(new THREE.MeshStandardMaterial({ color: 0xb9b6ae, roughness: 0.9, side: THREE.DoubleSide }), 0.0725));   // kerb top 2.5 mm over the sidewalk (0.07), under the lamp light pools (0.075)
    top.receiveShadow = true; top.userData.groundLayer = "kerb"; top.userData.streetDress = true;
    const fg = new THREE.BufferGeometry();
    fg.setAttribute("position", new THREE.Float32BufferAttribute(kerbFace, 3));
    fg.computeVertexNormals();
    const face = new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ color: 0x9c998f, roughness: 0.95, side: THREE.DoubleSide }));
    face.receiveShadow = true; face.userData.streetDress = true; face.userData.noFit = true;
    scene.add(top, face);
  }
  DRESS.built = true;
  DRESS.ms = performance.now() - t0;
  _scene = scene;
  applyGroundTextures(scene);   // surface detail on the ground (ground-tex.js; browser only)
}
// the hydrant model: baked int16 positions (0.1 mm), linear vertex colours, uint16 triangles
const b64 = (t) => (typeof atob === "function" ? Uint8Array.from(atob(t), (c) => c.charCodeAt(0)) : new Uint8Array(Buffer.from(t, "base64")));
function hydrantGeo(L) {
  const P = new Int16Array(b64(L.pos).buffer), C = b64(L.col), I = new Uint16Array(b64(L.idx).buffer);
  const pos = new Float32Array(P.length), col = new Float32Array(C.length);
  for (let i = 0; i < P.length; i++) pos[i] = P[i] / 10000;
  for (let i = 0; i < C.length; i++) col[i] = C[i] / 255;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(I, 1));
  g.computeVertexNormals();
  return g;
}
// corner posts go in on the first frame, once every module has added its buildings and walls (so none ends up inside one)
let _scene = null, _lod = null;
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1), _up = new THREE.Vector3(0, 1, 0);
export function finishStreetDress(dt = 0) {
  if (!_scene) return;
  if (DRESS.bollardsDone) { spray(dt); stepHydrants(); return; }
  DRESS.bollardsDone = true;
  const scene = _scene, t0 = performance.now();
  const B = bollardSpots();
  DRESS.bollards = B;
  if (B.length) {
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.6, metalness: 0.15 });
    const near = new THREE.InstancedMesh(hydrantGeo(HYDRANT.near), mat, B.length), far = new THREE.InstancedMesh(hydrantGeo(HYDRANT.far), mat, B.length);
    B.forEach((b, i) => {
      addCollider(b.x - BOLLARD_R, b.x + BOLLARD_R, b.z - BOLLARD_R, b.z + BOLLARD_R, b.y + BOLLARD_H);
      lastCollider.hydrant = i;
      b.collider = lastCollider;
    });
    for (const im of [near, far]) { im.castShadow = true; im.receiveShadow = true; im.userData.streetDress = true; im.userData.noFit = true; im.frustumCulled = false; im.count = 0; }
    far.castShadow = false;
    scene.add(near, far);
    _lod = { near, far, B, last: -1e9, lx: 1e9, lz: 1e9 };
    stepHydrants(true);
  }
  DRESS.ms += performance.now() - t0;
}
// per frame: near hydrants get the detailed copy, far ones the light copy, beyond FAR_D none (re-sorted after the
// camera has moved a few metres)
function stepHydrants(force) {
  const L = _lod;
  if (!L || !camera) return;
  const cx = camera.position.x, cz = camera.position.z;
  if (!force && Math.hypot(cx - L.lx, cz - L.lz) < 4) return;
  L.lx = cx; L.lz = cz;
  let n = 0, f = 0;
  for (const b of L.B) {
    if (b.collider.off) continue;
    const d = Math.hypot(b.x - cx, b.z - cz);
    if (d > FAR_D) continue;
    _q.setFromAxisAngle(_up, b.ry || 0);
    _m4.compose(_v.set(b.x, b.y, b.z), _q, _one);
    if (d < NEAR_D) L.near.setMatrixAt(n++, _m4); else L.far.setMatrixAt(f++, _m4);
  }
  L.near.count = n; L.far.count = f;
  L.near.instanceMatrix.needsUpdate = true; L.far.instanceMatrix.needsUpdate = true;
  DRESS.drawn = { near: n, far: f };
}

// A broken post stays down for this city session. No ticking intact posts,
// no extra draw calls. Allow at most three jets in the shared particle pool.
const jets = [];
export function breakHydrant(i) {
  const b = Number.isInteger(i) && DRESS.bollards[i];
  if (!b || b.collider.off) return false;
  b.collider.off = true;
  _lod.lx = Infinity; // refresh both instance lists even with a stationary camera
  if (jets.length === 3) jets.shift();
  jets.push({ b, life: 5, credit: 2 });
  return true;
}
function spray(dt) {
  if (!dt) return;
  for (let i = jets.length - 1; i >= 0; i--) {
    const jet = jets[i], { x, y, z } = jet.b;
    jet.life -= dt;
    if (jet.life <= 0) { jets.splice(i, 1); continue; }
    if (!camera || Math.hypot(camera.position.x - x, camera.position.z - z) > 65) continue;
    const pressure = Math.min(1, jet.life / 1.5);
    jet.credit += Math.min(dt, .1) * 36;
    while (jet.credit >= 1) {
      jet.credit--;
      const a = Math.random() * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a);
      spawnP(x, y + .06, z, dx * .7, (9 + Math.random() * 3) * pressure, dz * .7, .28, .55, 0xbceaff);
      // Falling droplets around the top of the plume.
      spawnP(x + dx * .2, y + 3.2 * pressure, z + dz * .2, dx * 2, -5 * pressure, dz * 2, .12, .66, 0xe2f8ff);
    }
  }
}
