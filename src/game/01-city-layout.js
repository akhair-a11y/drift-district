// city grid constants (blocks, roads), districts/special blocks (zoneOf), colliders + spatial hash, ground, sidewalks, road paint, instanced pools
import * as THREE from "three";
import { rnd, rr, scene } from "./00-scene.js";
import { buildNet, gridOpen, inSection } from "./road-net.js";
import { NEWMAP } from "./map-mode.js";
import { BOUNDS, SEA_FAR, SEA_MARGIN } from "./world-plan.js";

// state owned by this file
// The style studio's display name (sign, door arch, map, GPS, zone banner, billboard, menu). Internal ids stay
// `style` / `blonde`, so saves and checks don't depend on it. Change the name here only.
export const STYLE_NAME = "SYDNEY SWEENEY JEANS";
export let BLOCK, ROAD, N, CELL, HALF, WALL, bx0, bcen;
// the box people and traffic are kept inside (stage 27): the old square (+-WALL), or the new map's whole island
// (its coast stops cars and people first: world-edge.js); kept as one object so its values change in place
export const PLAY = { x0: 0, x1: 0, z0: 0, z1: 0 };
export let roadPos, MID, special, ZONE_NAMES, blockIdx, zoneAt, colliders, GRID;
export let gridMap, gkey, lastCollider, _near, _stamp, _cnx, _cnz, ground;
export let asphalt, mountains, SLAB_COL, sideGeo, sideMat, sideMesh, nearCross, paintMat;
export let dashGeo, dashMesh, zebraGeo, zebraMesh, unitBox, bMat, MAXB, bMesh;
export let roofGeo, roofMesh, trunkGeo, trunkMesh, canopyGeo, canopyMesh, nB, nRoof;
export let nTree, buildings, _wm, _wc;
// setters for other files
export function set_nRoof(v) { return (nRoof = v); }

export function zoneOf(bi, bj) {
  if (NEWMAP) return "void";   // the new city has no grid blocks (world-build.js builds it)
  const sp = special[bi + "," + bj];
  if (sp) return sp;
  if (bi >= 11 && bj <= 2) return "industrial";
  const dc = Math.max(Math.abs(bi - MID), Math.abs(bj - MID));
  if (dc <= 2) return "downtown";
  if (dc <= 3.5) return "midtown";
  return "suburb";
}
// y0 > 0: the collider only spans y0..h (a rail on an upper garage level); 0 = from the ground up, as always
export function addCollider(x0, x1, z0, z1, h = 60, y0 = 0) {
  const c = { x0, x1, z0, z1, h, y0, _s: 0 };
  colliders.push(c);
  lastCollider = c;
  for (let gx = Math.floor(x0 / GRID); gx <= Math.floor(x1 / GRID); gx++)
    for (let gz = Math.floor(z0 / GRID); gz <= Math.floor(z1 / GRID); gz++) {
      const k = gkey(gx, gz);
      let arr = gridMap.get(k);
      if (!arr) gridMap.set(k, (arr = []));
      arr.push(c);
    }
}
// a roof over a hollow building (walls as colliders, open inside): a slab from the roof's underside (y0) to its top,
// made from the roof mesh as placed. Above it you land on it and can't drop through (helicopters, skydives, a
// jump); underneath it's out of reach, so people, cars and shots inside the building don't touch it (QA: a heli flew
// down through the roofs of Ayan Autos and Race HQ). Call it for any building built from walls plus a roof mesh.
const _rb = new THREE.Box3();
export function addRoofOf(mesh) {
  mesh.updateMatrixWorld(true);
  _rb.setFromObject(mesh);
  addCollider(_rb.min.x, _rb.max.x, _rb.min.z, _rb.max.z, _rb.max.y, Math.max(0.01, _rb.min.y));
}
export function nearColliders(x, z, r) {   // returns a shared array: don't nest calls
  _near.length = 0;
  _stamp++;
  for (let gx = Math.floor((x - r) / GRID); gx <= Math.floor((x + r) / GRID); gx++)
    for (let gz = Math.floor((z - r) / GRID); gz <= Math.floor((z + r) / GRID); gz++) {
      const arr = gridMap.get(gkey(gx, gz));
      if (!arr) continue;
      for (const c of arr) if (c._s !== _stamp && !c.off) { c._s = _stamp; _near.push(c); }
    }
  return _near;
}
   // last contact normal from circlePush
export function circlePush(pos, vel, c, R, rest) {
  const cx = THREE.MathUtils.clamp(pos.x, c.x0, c.x1);
  const cz = THREE.MathUtils.clamp(pos.z, c.z0, c.z1);
  const dx = pos.x - cx, dz = pos.z - cz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= R * R) return 0;
  let nx, nz;
  if (d2 > 1e-6) { const d = Math.sqrt(d2); nx = dx / d; nz = dz / d; }
  else {   // the centre is inside: out through the nearest face, all the way (it used to move only R, which left a
    // deep centre inside, so pushing into a wall every frame crept you through it)
    const pl = pos.x - c.x0, pr = c.x1 - pos.x, pt = pos.z - c.z0, pb = c.z1 - pos.z;
    const mn = Math.min(pl, pr, pt, pb);
    nx = mn === pl ? -1 : mn === pr ? 1 : 0;
    nz = nx ? 0 : mn === pt ? -1 : 1;
    const ex = nx < 0 ? c.x0 : nx > 0 ? c.x1 : cx, ez = nz < 0 ? c.z0 : nz > 0 ? c.z1 : cz;
    pos.x = ex + nx * R; pos.z = ez + nz * R;
    _cnx = nx; _cnz = nz;
    return pushVel(vel, nx, nz, rest);
  }
  pos.x = cx + nx * R;
  pos.z = cz + nz * R;
  _cnx = nx; _cnz = nz;
  return pushVel(vel, nx, nz, rest);
}
function pushVel(vel, nx, nz, rest) {   // bounce the velocity off the contact; returns the speed into the wall
  if (!vel) return 0;
  const vn = vel.x * nx + vel.z * nz;
  if (vn < 0) {
    vel.x -= (1 + rest) * vn * nx;
    vel.z -= (1 + rest) * vn * nz;
    return -vn;
  }
  return 0;
}
// circlePush along the path the circle moved this frame (from px, pz; leave them null after a teleport): a fast move
// or a slow frame can't skip past a thin wall, and a centre that ended up inside a wall goes back out the side it came
// in by, never out the far side (QA lane, Dec 14: "you go through a wall", on foot and in vehicles)
export function sweepPush(pos, vel, c, R, rest, px, pz) {
  if (px == null || !Number.isFinite(px) || !Number.isFinite(pz)) return circlePush(pos, vel, c, R, rest);
  const dx = pos.x - px, dz = pos.z - pz;
  let nx = 0, nz = 0;
  if (segEnter(px, pz, dx, dz, c, R * 0.75)) {
    // the centre's path went deep into (within a quarter radius) or right across the box: back out the face it went in
    // by, where it went in (a slide along a face or round a corner is left to circlePush, so you still glide past)
    nx = _sx; nz = _sz;
    const qx = px + dx * _st, qz = pz + dz * _st;
    if (nx) { pos.x = (nx < 0 ? c.x0 : c.x1) + nx * R; pos.z = qz; }
    else { pos.z = (nz < 0 ? c.z0 : c.z1) + nz * R; pos.x = qx; }
    _cnx = nx; _cnz = nz;
    return pushVel(vel, nx, nz, rest);
  }
  if (pos.x > c.x0 && pos.x < c.x1 && pos.z > c.z0 && pos.z < c.z1) {
    // already inside last step too: out the side the centre was nearest to coming in, the shallowest of those
    let best = Infinity;
    if (px <= c.x0 && pos.x - c.x0 < best) { best = pos.x - c.x0; nx = -1; nz = 0; }
    if (px >= c.x1 && c.x1 - pos.x < best) { best = c.x1 - pos.x; nx = 1; nz = 0; }
    if (pz <= c.z0 && pos.z - c.z0 < best) { best = pos.z - c.z0; nx = 0; nz = -1; }
    if (pz >= c.z1 && c.z1 - pos.z < best) { best = c.z1 - pos.z; nx = 0; nz = 1; }
    if (!nx && !nz) return circlePush(pos, vel, c, R, rest);
    if (nx) pos.x = (nx < 0 ? c.x0 : c.x1) + nx * R;
    else pos.z = (nz < 0 ? c.z0 : c.z1) + nz * R;
    _cnx = nx; _cnz = nz;
    return pushVel(vel, nx, nz, rest);
  }
  return circlePush(pos, vel, c, R, rest);
}
let _st = 0, _sx = 0, _sz = 0;
function segEnter(px, pz, dx, dz, c, e) {   // does the move from (px,pz) by (dx,dz) go into the box grown by e from outside it? sets _st, _sx, _sz
  const x0 = c.x0 - e, x1 = c.x1 + e, z0 = c.z0 - e, z1 = c.z1 + e;
  if (px > x0 && px < x1 && pz > z0 && pz < z1) return false;
  let tE = -Infinity, tL = Infinity, sx = 0, sz = 0;
  if (Math.abs(dx) < 1e-9) { if (px <= x0 || px >= x1) return false; }
  else { let t1 = (x0 - px) / dx, t2 = (x1 - px) / dx, n = -1; if (t1 > t2) { const q = t1; t1 = t2; t2 = q; n = 1; } if (t1 > tE) { tE = t1; sx = n; sz = 0; } tL = Math.min(tL, t2); }
  if (Math.abs(dz) < 1e-9) { if (pz <= z0 || pz >= z1) return false; }
  else { let t1 = (z0 - pz) / dz, t2 = (z1 - pz) / dz, n = -1; if (t1 > t2) { const q = t1; t1 = t2; t2 = q; n = 1; } if (t1 > tE) { tE = t1; sx = 0; sz = n; } tL = Math.min(tL, t2); }
  if (!(tE < tL) || tE > 1 || tE < 0 || (!sx && !sz)) return false;
  _st = tE; _sx = sx; _sz = sz;
  return true;
}
// counts game steps, so a character's last pushed position is only used as "where it came from" on the next step
export let worldTick = 0;
export function tickWorld() { worldTick++; }
export function addBox(x, y0, z, w, h, d, col, collide = true) {
  if (nB >= MAXB) return;
  _wm.makeScale(w, h, d);
  _wm.setPosition(x, y0 + h / 2, z);
  bMesh.setMatrixAt(nB, _wm);
  bMesh.setColorAt(nB, _wc.setHex(col).multiplyScalar(rr(0.82, 1.08)));
  nB++;
  bMesh.count = nB; bMesh.instanceMatrix.needsUpdate = true;   // (drawn even when added after the city build: see addTree)
  if (bMesh.instanceColor) bMesh.instanceColor.needsUpdate = true;
  if (collide) addCollider(x - w / 2, x + w / 2, z - d / 2, z + d / 2, y0 + h);
}
export function addBuilding(x, z, w, d, h, col, zone) {
  const i0 = nB;
  addBox(x, 0, z, w, h, d, col);
  const b = { x, z, w, d, h, zone, i0, col: lastCollider };
  buildings.push(b);
  // rooftop clutter on taller stuff
  if (h > 14 && rnd() < 0.7)
    addBox(x + rr(-w / 4, w / 4), h, z + rr(-d / 4, d / 4),
      rr(1.5, 3.5), rr(1, 2.6), rr(1.5, 3.5), 0x6c6f78, false);
  b.i1 = nB;
}
// clear a block that a landmark replaces (the arena): its generated buildings are hidden and lose their walls,
// but they were still generated, so the seeded random sequence (and every other block of the city) stays the same
export function ghostBlock(bi, bj) {
  const x0 = bx0(bi), z0 = bx0(bj);
  _wm.makeScale(0, 0, 0);
  for (const b of buildings) {
    if (b.ghost || b.x < x0 || b.x > x0 + BLOCK || b.z < z0 || b.z > z0 + BLOCK) continue;
    b.ghost = true;
    for (let i = b.i0; i < b.i1; i++) bMesh.setMatrixAt(i, _wm);
    if (b.col) b.col.off = true;
  }
  bMesh.instanceMatrix.needsUpdate = true;
}
export function addTree(x, z, s = 1, y = 0) {   // y: the ground under it (a stage 27.3 hill), 0 elsewhere
  if (nTree >= 1100) return;
  _wm.makeScale(s, s * rr(0.9, 1.25), s);
  _wm.setPosition(x, y - 0.15 * (y > 0), z);   // on a slope: sunk a little so the trunk never floats
  trunkMesh.setMatrixAt(nTree, _wm);
  _wm.makeScale(s * rr(0.9, 1.15), s * rr(0.85, 1.2), s * rr(0.9, 1.15));
  _wm.setPosition(x, y + 2.9 * s, z);
  canopyMesh.setMatrixAt(nTree, _wm);
  canopyMesh.setColorAt(nTree, _wc.setHSL(rr(0.22, 0.32), rr(0.35, 0.55), rr(0.22, 0.34)));
  nTree++;
  // drawn as soon as it's planted: a tree planted after the city build's final count (the four round the style
  // studio) was solid but never drawn, an invisible post a car stopped dead on (his report, Dec 14; check:solid)
  trunkMesh.count = canopyMesh.count = nTree;
  trunkMesh.instanceMatrix.needsUpdate = canopyMesh.instanceMatrix.needsUpdate = true;
  if (canopyMesh.instanceColor) canopyMesh.instanceColor.needsUpdate = true;
  addCollider(x - 0.3, x + 0.3, z - 0.3, z + 0.3, 3.5 + y);
}

export function init() {
  /* ---------------- city layout constants ---------------- */
  BLOCK = 34, ROAD = 12, N = 14;
  CELL = BLOCK + ROAD;
             // 46 m block pitch
  HALF = (N * CELL + ROAD) / 2;
    // 328 -> ~656 m square city
  WALL = HALF - 3;
  if (NEWMAP) Object.assign(PLAY, { x0: BOUNDS.x0 - SEA_MARGIN, x1: BOUNDS.x1 + SEA_FAR.e, z0: BOUNDS.z0 - SEA_MARGIN, z1: BOUNDS.z1 + SEA_FAR.s });   // stage 28: the sea round the city is playable out to here (41.1: 700 m out south and east)
  else Object.assign(PLAY, { x0: -WALL, x1: WALL, z0: -WALL, z1: WALL });
  bx0 = (b) => -HALF + ROAD + b * CELL;
 // block min edge (x or z)
  bcen = (b) => bx0(b) + BLOCK / 2;
  roadPos = [];
  for (let j = 0; j <= N; j++) roadPos.push(-HALF + ROAD / 2 + j * CELL);
  buildNet();   // the road network (road-net.js): the grid plus the curved sections of stage 27
  MID = (N - 1) / 2;
  /* ---------------- districts ---------------- */
  special = {
    "4,9": "donut", "9,4": "slalom", "3,3": "stunt", "6,6": "spire", "9,7": "respray", "8,8": "police", "2,4": "precinct", "6,4": "garage", "6,3": "style", "7,4": "racehq", "1,2": "heli", "12,7": "heli", "8,12": "heli", "2,9": "heli", "5,1": "heli", "13,10": "heli", "10,13": "heli", "0,5": "heli",
    "6,9": "park", "7,9": "park", "6,10": "park", "7,10": "park",
    "11,11": "park", "2,11": "park", "10,7": "park", "1,6": "park",
    "4,6": "arena",
    "5,7": "bank",
    "11,1": "tankyard",   // stage 25.2: the TANK YARD (tank-yard.js), built muted like the bank   // stage 24.2: MERIDIAN TRUST (bank.js); the block's usual buildings are built muted
  };
  ZONE_NAMES = {
    downtown: "DOWNTOWN", spire: "DOWNTOWN", midtown: "MIDTOWN",
    suburb: "SUNSET HEIGHTS", industrial: "THE DOCKS", park: "PARKSIDE",
    donut: "DONUT PLAZA", slalom: "SLALOM YARD", stunt: "STUNT PARK", respray: "RESPRAY", police: "POLICE HQ", precinct: "SUNSET PRECINCT", garage: "AYAN AUTOS", style: STYLE_NAME, racehq: "RACE HQ", heli: "HELIPORT", arena: "DD ARENA", bank: "MERIDIAN TRUST", tankyard: "TANK YARD",
  };
  blockIdx = (v) =>
    THREE.MathUtils.clamp(Math.floor((v - roadPos[0]) / CELL), 0, N - 1);
  zoneAt = (x, z) => zoneOf(blockIdx(x), blockIdx(z));
  /* ---------------- colliders + spatial hash ---------------- */
  colliders = [];
  GRID = 12, gridMap = new Map();
  gkey = (gx, gz) => (gx + 300) * 1000 + (gz + 300);
  lastCollider = null;
  _near = [];
  _stamp = 0;
  // circle-vs-AABB pushout; returns closing speed into the wall (0 if none)
  _cnx = 0, _cnz = 0;
  /* ---------------- ground: dusty outskirts + asphalt city ---------------- */
  // the outskirts ground is a ring round the city: under the city it would lie 5 mm below the asphalt, and from up
  // high (helicopter, skydive, rooftops) the two flickered through each other. Ground layers inside the city draw
  // in a fixed order with polygonOffset (asphalt, then sidewalks, then the city's lot floors, then paint), so they
  // never tie in the depth buffer at any distance; check:flicker keeps it that way.
  {
    const sh = new THREE.Shape([new THREE.Vector2(-1300, -1300), new THREE.Vector2(1300, -1300), new THREE.Vector2(1300, 1300), new THREE.Vector2(-1300, 1300)]);
    sh.holes.push(new THREE.Path([new THREE.Vector2(-HALF, -HALF), new THREE.Vector2(-HALF, HALF), new THREE.Vector2(HALF, HALF), new THREE.Vector2(HALF, -HALF)]));
    ground = new THREE.Mesh(
      new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x6a5853, roughness: 1 })
    );
    ground.userData.groundLayer = "outskirts";
  }
  ground.receiveShadow = true;
  scene.add(ground);
  asphalt = new THREE.Mesh(
    new THREE.PlaneGeometry(HALF * 2, HALF * 2).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x3b3e50, roughness: 1 })
  );
  asphalt.position.y = 0.005;
  asphalt.userData.groundLayer = "asphalt";
  asphalt.receiveShadow = true;
  if (NEWMAP) scene.remove(ground);   // the new city draws its own ground and roads (world-build.js uses this material)
  else scene.add(asphalt);
  // distant mountain silhouettes (follow the camera so they read as horizon)
  mountains = new THREE.Group();
  {
    const mMat = new THREE.MeshBasicMaterial({ color: 0x3b2c48, fog: false });
    const mMat2 = new THREE.MeshBasicMaterial({ color: 0x4d3655, fog: false });
    for (let k = 0; k < 34; k++) {
      const a = (k / 34) * Math.PI * 2 + rr(-0.05, 0.05);
      const h = rr(50, 150), r = rr(70, 150);
      const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 5), k % 3 ? mMat : mMat2);
      const R = rr(580, 640);
      m.position.set(Math.cos(a) * R, h / 2 - 12, Math.sin(a) * R);
      m.rotation.y = rnd() * 3;
      m.userData.base = m.material.color.clone();
      mountains.add(m);
    }
  }
  scene.add(mountains);
  /* ---------------- sidewalk / block slabs (instanced, colored by zone) ---------------- */
  SLAB_COL = {
    park: 0x4a6b3c, donut: 0x77685c, slalom: 0x77685c, stunt: 0x7a6a5a,
    industrial: 0x55575c, tankyard: 0x55575c, suburb: 0x6a6d74, spire: 0x6d6f7c, respray: 0x5d5a66, garage: 0x55525e,
  };
  sideGeo = new THREE.PlaneGeometry(BLOCK, BLOCK).rotateX(-Math.PI / 2);
  sideMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  sideMesh = new THREE.InstancedMesh(sideGeo, sideMat, N * N);
  sideMesh.receiveShadow = true;
  sideMesh.frustumCulled = false;
  sideMesh.userData.groundLayer = "sidewalk";
  {
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    let i = 0;
    for (let bi = 0; bi < N; bi++)
      for (let bj = 0; bj < N; bj++) {
        if (NEWMAP) continue;
        m.makeTranslation(bcen(bi), 0.02, bcen(bj));
        sideMesh.setMatrixAt(i, m);
        sideMesh.setColorAt(i, c.setHex(SLAB_COL[zoneOf(bi, bj)] || 0x5c6072));
        i++;
      }
    sideMesh.count = i;
    sideMesh.instanceMatrix.needsUpdate = true;
    if (sideMesh.instanceColor) sideMesh.instanceColor.needsUpdate = true;
  }
  scene.add(sideMesh);
  /* ---------------- road paint: lane dashes + zebra crossings ---------------- */
  nearCross = (v, pad) => roadPos.some((r) => Math.abs(v - r) < ROAD / 2 + pad);
  paintMat = new THREE.MeshBasicMaterial({ color: 0xe9e2cf, transparent: true, opacity: 0.75, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
  dashGeo = new THREE.PlaneGeometry(0.35, 2.6).rotateX(-Math.PI / 2);
  dashMesh = new THREE.InstancedMesh(dashGeo, paintMat, 4800);
  dashMesh.frustumCulled = false;
  dashMesh.userData.groundLayer = "road paint";
  zebraGeo = new THREE.PlaneGeometry(0.55, 2.6).rotateX(-Math.PI / 2);
  zebraMesh = new THREE.InstancedMesh(zebraGeo, paintMat, 8400);
  zebraMesh.frustumCulled = false;
  zebraMesh.userData.groundLayer = "road paint";
  {
    const m = new THREE.Matrix4();
    const qz = new THREE.Quaternion();
    const qx = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0));
    const s = new THREE.Vector3(1, 1, 1);
    const p = new THREE.Vector3();
    let i = 0;
    for (const r of NEWMAP ? [] : roadPos)
      for (let t = -HALF + 4; t < HALF - 4; t += 6.5) {
        if (nearCross(t, 4)) continue;
        if (!inSection(r, t)) { p.set(r, 0.03, t); m.compose(p, qz, s); dashMesh.setMatrixAt(i++, m); }   // not on a grid road a section dropped
        if (!inSection(t, r)) { p.set(t, 0.03, r); m.compose(p, qx, s); dashMesh.setMatrixAt(i++, m); }
      }
    dashMesh.count = i;
    dashMesh.instanceMatrix.needsUpdate = true;
    // zebras on every approach of every intersection
    let k = 0;
    for (let ii = 0; ii <= (NEWMAP ? -1 : N); ii++)
      for (let jj = 0; jj <= N; jj++) {
        const cx = roadPos[ii], cz = roadPos[jj];
        for (const [dx, dz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
          const ni = ii + dx, nj = jj + dz;
          if (!gridOpen(ii, jj, ni, nj)) continue;   // off the map, or a grid road a section dropped
          for (let o = -4.8; o <= 4.81; o += 1.2) {
            if (dx === 0) { p.set(cx + o, 0.031, cz + dz * (ROAD / 2 + 1.7)); m.compose(p, qz, s); }
            else { p.set(cx + dx * (ROAD / 2 + 1.7), 0.031, cz + o); m.compose(p, qx, s); }
            zebraMesh.setMatrixAt(k++, m);
          }
        }
      }
    zebraMesh.count = k;
    zebraMesh.instanceMatrix.needsUpdate = true;
  }
  scene.add(dashMesh, zebraMesh);
  /* ---------------- shared instanced pools ---------------- */
  unitBox = new THREE.BoxGeometry(1, 1, 1);
  bMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.9, metalness: 0.05, envMapIntensity: 0.3,
  });
  MAXB = 1500;
  bMesh = new THREE.InstancedMesh(unitBox, bMat, MAXB);
  bMesh.castShadow = true;
  bMesh.receiveShadow = true;
  bMesh.frustumCulled = false;
  roofGeo = new THREE.ConeGeometry(0.76, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0);
  roofMesh = new THREE.InstancedMesh(roofGeo,
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }), 500);
  roofMesh.castShadow = true;
  roofMesh.frustumCulled = false;
  trunkGeo = new THREE.CylinderGeometry(0.16, 0.24, 2.2, 6).translate(0, 1.1, 0);
  trunkMesh = new THREE.InstancedMesh(trunkGeo,
    new THREE.MeshStandardMaterial({ color: 0x4a3426, roughness: 0.9 }), 1100);
  canopyGeo = new THREE.IcosahedronGeometry(1.7, 0);
  canopyMesh = new THREE.InstancedMesh(canopyGeo,
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, flatShading: true }), 1100);
  trunkMesh.castShadow = canopyMesh.castShadow = true;
  trunkMesh.frustumCulled = canopyMesh.frustumCulled = false;
  nB = 0, nRoof = 0, nTree = 0;
  buildings = [];
  _wm = new THREE.Matrix4();
  _wc = new THREE.Color();
}
