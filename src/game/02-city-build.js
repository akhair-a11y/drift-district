// ramps, buildings per district, curbside parked props, lit windows, streetlights, traffic signals, boundary wall
import * as THREE from "three";
import { rnd, rr, scene } from "./00-scene.js";
import { kitInit, kitFinish, kitMute } from "./city-kit.js";
import { approachAt, inSection, sectionOfBlock } from "./road-net.js";
import { drawSections, SECTION_LAMPS } from "./road-draw.js";
import { DECKS, clearDecks, deckAt } from "./decks.js";
import { terrainAt } from "./terrain.js";
import { clearProps, buildProps, dropPropsFrom, PROPS, HAZARDS } from "./street-props.js";
import { PARK_SPOTS } from "./parking-spots.js";
import { clearLifts } from "./lifts.js";
import { fillBlock, parkBlock, resetCityRng, seedCityRng, stopLines } from "./city-districts.js";
import { NEWMAP } from "./map-mode.js";
import { buildWorld, worldCells, worldLamps } from "./world-build.js";
import { BLOCK, HALF, N, ROAD, _wc, _wm, addBox, addBuilding, addCollider, addTree, bMesh, bcen, colliders, ghostBlock, buildings, bx0, canopyMesh, lastCollider, nB, nRoof, nTree, nearColliders, nearCross, roadPos, roofMesh, set_nRoof, special, trunkMesh, unitBox, zoneOf } from "./01-city-layout.js";
import { groundDecal } from "./ground-order.js";
import { buildMapEdge } from "./map-edge.js";

// state owned by this file
export let ramps, rampMat, PAL, ROOFS, CONTAINERS, pick, props, beacon;
export let plazaRing, carCols, pMesh, pCab, wGeo, wMat, MAXWIN, wMesh;
export let lampPts, poleMesh, headMesh, CYCLE, signals, sigPole, sigHead, sigLamp;
export let LAMP_COL, LAMP_Y, _sp, _ss, _sq;

export function wedgeGeo(w, h, l) {
  const hw = w / 2;
  const A = [-hw, 0, 0], B = [hw, 0, 0], C = [-hw, 0, l], D = [hw, 0, l];
  const E = [-hw, h, l], F = [hw, h, l];
  const tris = [A, B, F, A, F, E, D, C, E, D, E, F, A, E, C, B, D, F];
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(tris.flat()), 3));
  g.computeVertexNormals();
  return g;
}
export function addRamp(x, z, yaw, w, h, l) {
  const mesh = new THREE.Mesh(wedgeGeo(w, h, l), rampMat);
  mesh.position.set(x, 0, z);
  mesh.rotation.y = yaw;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  ramps.push({ x, z, yaw, w, h, l, cos: Math.cos(yaw), sin: Math.sin(yaw) });
}
// y (optional): your height, so decks above the ground (garage levels and ramps, decks.js) count too
export function groundHeightAt(x, z, y) {
  const t = terrainAt(x, z);   // stage 27.3 hills (terrain.js): 0 everywhere else
  let g = y === undefined ? t : Math.max(t, deckAt(x, z, y));
  for (const r of ramps) {
    const dx = x - r.x, dz = z - r.z;
    if (dx * dx + dz * dz > 400) continue;
    const lx = dx * r.cos - dz * r.sin;
    const lz = dx * r.sin + dz * r.cos;
    if (Math.abs(lx) <= r.w / 2 && lz >= 0 && lz <= r.l) g = Math.max(g, (lz / r.l) * r.h);
  }
  return g;
}
// highest roof (or ramp) under a point that isn't above you: rooftops are walkable and landable
export function landHeightAt(x, z, y) {
  let g = groundHeightAt(x, z, y);
  for (const c of nearColliders(x, z, 0.4))
    if (x >= c.x0 && x <= c.x1 && z >= c.z0 && z <= c.z1 && c.h <= y + 0.6 && c.h > g) g = c.h;
  return g;
}
// 0 green, 1 yellow, 2 red. axis 0 = traffic moving along z, 1 = along x
export function lightState(i, j, axis, now) {
  const t = (((now + (i + j) * 1.7 + ((i * 3) % 5)) % CYCLE) + CYCLE) % CYCLE;
  if (axis === 0) return t < 9 ? 0 : t < 11 ? 1 : 2;
  return t < 11 ? 2 : t < 20 ? 0 : 1;
}
export function updateSignals(now) {
  signals.forEach((g, k) => {
    const st = lightState(g.i, g.j, g.axis, now);
    _sp.set(g.x + g.fx, LAMP_Y[st], g.z + g.fz);
    _wm.compose(_sp, _sq, _ss);
    sigLamp.setMatrixAt(k, _wm);
    sigLamp.setColorAt(k, LAMP_COL[st]);
  });
  sigLamp.instanceMatrix.needsUpdate = true;
  if (sigLamp.instanceColor) sigLamp.instanceColor.needsUpdate = true;
}

// muting a block's build (see the block loop): note where every pool stands, then drop what was added
function muteStart() {
  kitMute(true);
  return { c: colliders.length, s: PARK_SPOTS.length, b: buildings.length, p: PROPS.length, h: HAZARDS.length, d: DECKS.length, t: nTree, n: nB };
}
function muteEnd(m) {
  kitMute(false);
  for (let k = m.c; k < colliders.length; k++) colliders[k].off = true;   // (the spatial hash keeps them, switched off)
  colliders.splice(m.c);   // and out of the list, so nothing that walks every collider finds a wall that isn't there
  PARK_SPOTS.splice(m.s);   // lot and driveway cars (city-designs.js lotCar) of the muted block
  buildings.splice(m.b);
  dropPropsFrom(m.p);
  HAZARDS.splice(m.h);
  DECKS.splice(m.d);
  _wm.makeScale(0, 0, 0);
  for (let k = m.t; k < nTree; k++) { trunkMesh.setMatrixAt(k, _wm); canopyMesh.setMatrixAt(k, _wm); }
  for (let k = m.n; k < nB; k++) bMesh.setMatrixAt(k, _wm);
}
export function init() {
  /* ---------------- ramps (wedges + analytic ground height) ---------------- */
  // ramp: entry edge at (x,z), rises toward local +z (rotated by yaw)
  ramps = [];
  clearDecks(); clearLifts(); clearProps(scene);
  rampMat = new THREE.MeshStandardMaterial({
    color: 0x8d8274, roughness: 0.85, side: THREE.DoubleSide,
  });
  /* ---------------- populate every block by zone ---------------- */
  PAL = {
    downtown: [0x4f6a8a, 0x5d7e94, 0x3e5170, 0x7a8ea6, 0x56606f, 0x8aa2b8, 0x6a7380],
    midtown: [0x5e6a86, 0x8a5a52, 0xa68d6f, 0x4b6b6e, 0x6d5a74, 0x71624f],
    suburb: [0xc9a98a, 0xb88a6a, 0xd9c7a7, 0x9fb0a0, 0xc79b8e, 0xe0d2bc],
    industrial: [0x6b6560, 0x7a6352, 0x5b6268, 0x857a6a],
  };
  ROOFS = [0x7a3b2e, 0x4a4d55, 0x5e3a2a, 0x3b4048, 0x8a4a35];
  CONTAINERS = [0xb5442f, 0x2f6fb5, 0xd18c2c, 0x3f8a5a, 0x8a8f96, 0x6a3a7a];
  pick = (a) => a[Math.floor(rnd() * a.length)];
  props = [];
        // parked cars + barriers (two-tone instanced)
  beacon = null;
  plazaRing = (cx, cz) => {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(6.2, 6.8, 48).rotateX(-Math.PI / 2),
      groundDecal(new THREE.MeshBasicMaterial({ color: 0xe0b264, transparent: true, opacity: 0.5 }), 0.04)
    );
    ring.position.set(cx, 0.04, cz);
    scene.add(ring);
  };
  kitInit(NEWMAP ? 460 : HALF);   // chunk the whole island on the new map
  resetCityRng();
  // the blocks to fill: the 14 x 14 grid, or in the new city (world-build.js) Downtown's blocks and the sites that
  // reuse a block design (landmarks, the spire, donut plaza, slalom yard, stunt park), each with its own seed
  const cells = NEWMAP ? worldCells() : [];
  if (!NEWMAP) for (let bi = 0; bi < N; bi++) for (let bj = 0; bj < N; bj++) cells.push({ bi, bj, zone: zoneOf(bi, bj), x0: bx0(bi), z0: bx0(bj), cx: bcen(bi), cz: bcen(bj), key: bi + "," + bj });
  for (const C of cells) {
      const { bi, bj, zone, x0, z0, cx, cz } = C;   // the arena block ("arena", 38-wrestling.js) matches no branch below, so nothing is built there
      if (C.seed !== undefined) seedCityRng(C.seed);
      const quads = (fn) => {
        for (let qx = 0; qx < 2; qx++)
          for (let qz = 0; qz < 2; qz++)
            fn(x0 + qx * 17 + 8.5 + rr(-0.5, 0.5), z0 + qz * 17 + 8.5 + rr(-0.5, 0.5));
      };
      if (zone === "downtown" || zone === "midtown" || zone === "suburb" || zone === "industrial" || zone === "bank" || zone === "tankyard") {
        // a block a road section took over (road-net.js) is built muted and thrown away, so the city's random
        // numbers run as before and every other block stays the same; the section draws its own (road-draw.js)
        // (stage 24.2: the bank's block too, built as downtown and thrown away: bank.js stands there)
        const mute = sectionOfBlock(bi, bj) || zone === "bank" || zone === "tankyard" ? muteStart() : null;
        fillBlock(zone === "bank" ? "downtown" : zone === "tankyard" ? "industrial" : zone, cx, cz, buildings, C.key, C.opt);   // city-districts.js: lots, building designs, landmarks (opt: the new map turns and lifts a landmark)
        if (zone === "suburb") {   // street trees on the mid-edges
          addTree(x0 + 17, z0 + 0.8); addTree(x0 + 17, z0 + BLOCK - 0.8);
          addTree(x0 + 0.8, z0 + 17); addTree(x0 + BLOCK - 0.8, z0 + 17);
        }
        if (mute) muteEnd(mute);
      } else if (zone === "spire") {
        // landmark tower with antenna + blinking beacon
        addBuilding(cx, cz, 18, 18, 150, 0x3e5170, zone);
        addBox(cx, 150, cz, 11, 14, 11, 0x56606f, false);
        const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.5, 34, 6),
          new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.7, roughness: 0.4 }));
        ant.position.set(cx, 164 + 17, cz);
        scene.add(ant);
        beacon = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8),
          new THREE.MeshBasicMaterial({ color: 0xff2a2a, fog: false }));
        beacon.position.set(cx, 199, cz);
        scene.add(beacon);
      } else if (zone === "park") {
        const pond = new THREE.Mesh(
          new THREE.CircleGeometry(rr(4.5, 6.5), 28).rotateX(-Math.PI / 2),
          groundDecal(new THREE.MeshStandardMaterial({ color: 0x3d6f8f, roughness: 0.1, metalness: 0.4 }), 0.035));
        pond.position.set(cx + rr(-3, 3), 0.035, cz + rr(-3, 3));
        scene.add(pond);
        for (let t = 0; t < 16; t++) {
          const x = rr(x0 + 4.5, x0 + BLOCK - 4.5), z = rr(z0 + 4.5, z0 + BLOCK - 4.5);
          if (Math.hypot(x - pond.position.x, z - pond.position.z) < 8) continue;
          addTree(x, z, rr(0.9, 1.4));
        }
        parkBlock(cx, cz, buildings);   // loop path, benches, lamps (city-districts.js)
      } else if (zone === "donut") {
        plazaRing(cx, cz);
        addRamp(cx, cz - 16, 0, 7, 3, 11);
        addRamp(cx, cz + 16, Math.PI, 7, 3, 11);
      } else if (zone === "slalom") {
        plazaRing(cx, cz);
        for (let k = 0; k < 4; k++)
          props.push({ x: cx, z: cz - 12 + k * 8, sx: 0.8, sy: 1, sz: 2.6, col: 0x8f8b80, bar: true });
      } else if (zone === "stunt") {
        // gap jump + kickers
        addRamp(cx + 8, cz - 15, 0, 7, 3.4, 12);
        addRamp(cx + 8, cz + 15.5, Math.PI, 7, 3.4, 12);
        addRamp(cx - 8, cz - 13, 0, 6, 1.8, 8);
        addRamp(cx - 8, cz + 13, Math.PI, 6, 1.8, 8);
        addRamp(cx - 14, cz, Math.PI / 2, 5, 1.3, 6);
      }
    }
  for (const k in special) if (special[k] === "arena") { const [ai, aj] = k.split(",").map(Number); ghostBlock(ai, aj); }   // the arena (38-wrestling.js) stands here
  /* ---------------- parked cars along the curbs ---------------- */
  carCols = [0x7c8896, 0x54606e, 0x8c6a5a, 0x5a6e5f, 0x6e5a72, 0x9aa0a8, 0xd8d8d4, 0x1c1d22];
  if (NEWMAP) buildWorld();   // the new city: ground, sea, lake, roads, lots, trees (world-build.js)
  for (let k = 0; k < (NEWMAP ? 0 : 380); k++) {
    const vertical = rnd() < 0.5;
    const r = roadPos[1 + Math.floor(rnd() * (roadPos.length - 2))];
    const t = rr(-HALF + 16, HALF - 16);
    if (nearCross(t, 6)) continue;
    const side = rnd() < 0.5 ? 4.9 : -4.9;
    const x = vertical ? r + side : t;
    const z = vertical ? t : r + side;
    if (Math.abs(x) < 8 && z > -150 && z < -95) continue;   // keep the spawn curb free
    if (props.some((o) => Math.abs(o.x - x) < 5 && Math.abs(o.z - z) < 5)) continue;
    props.push({ x, z, sx: vertical ? 1.9 : 4.3, sy: 0.75, sz: vertical ? 4.3 : 1.9,
      col: pick(carCols), vertical });
  }
  for (const o of props) if (inSection(o.x, o.z, 1)) o.gone = true;   // on a grid road a section dropped
  pMesh = new THREE.InstancedMesh(unitBox, new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.45, metalness: 0.5, envMapIntensity: 0.6,
  }), props.length);
  pCab = new THREE.InstancedMesh(unitBox, new THREE.MeshStandardMaterial({
    color: 0x10151f, roughness: 0.15, metalness: 0.85,
  }), props.length);
  pMesh.castShadow = pCab.castShadow = true;
  pMesh.receiveShadow = true;
  pMesh.frustumCulled = pCab.frustumCulled = false;
  {
    let nc = 0;
    props.forEach((o, i) => {
      _wm.makeScale(o.gone ? 0 : o.sx, o.gone ? 0 : o.sy, o.gone ? 0 : o.sz);
      _wm.setPosition(o.x, o.bar ? o.sy / 2 : 0.2 + o.sy / 2, o.z);
      pMesh.setMatrixAt(i, _wm);
      pMesh.setColorAt(i, _wc.setHex(o.col));
      if (!o.bar) {
        _wm.makeScale(o.gone ? 0 : o.vertical ? 1.6 : 2.0, o.gone ? 0 : 0.55, o.gone ? 0 : o.vertical ? 2.0 : 1.6);
        _wm.setPosition(o.x, 1.2, o.z);
        o.ci = nc; o.i = i;
        pCab.setMatrixAt(nc++, _wm);
      }
      if (o.gone) return;
      addCollider(o.x - o.sx / 2, o.x + o.sx / 2, o.z - o.sz / 2, o.z + o.sz / 2, o.bar ? 1.1 : 1.5);
      o.c = lastCollider;
    });
    pCab.count = nc;
    pMesh.instanceMatrix.needsUpdate = pCab.instanceMatrix.needsUpdate = true;
    if (pMesh.instanceColor) pMesh.instanceColor.needsUpdate = true;
  }
  scene.add(pMesh, pCab);
  drawSections(scene);   // stage 27 road sections: curved roads, ground, houses, trees (road-draw.js)
  // finalize building/tree/roof pools
  bMesh.count = nB;
 roofMesh.count = nRoof;
  trunkMesh.count = canopyMesh.count = nTree;
  for (const im of [bMesh, roofMesh, trunkMesh, canopyMesh]) {
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
  }
  scene.add(bMesh, roofMesh, trunkMesh, canopyMesh);
  if (!NEWMAP) stopLines(roadPos, N, ROAD);   // stop lines before every crossing (city-districts.js)
  kitFinish(scene);   // merged city meshes, one per material per chunk
  buildProps(scene);  // street objects that react when hit (street-props.js)
  /* ---------------- lit windows (downtown gets priority) ---------------- */
  wGeo = new THREE.PlaneGeometry(0.95, 1.15);
  wMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  MAXWIN = 12000;
  wMesh = new THREE.InstancedMesh(wGeo, wMat, MAXWIN);
  wMesh.frustumCulled = false;
  {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const s = new THREE.Vector3(1, 1, 1);
    const p = new THREE.Vector3();
    const c = new THREE.Color();
    let i = 0;
    buildings.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
    outer: for (const b of buildings) {
      if (b.zone === "industrial" || b.kit) continue;   // kit buildings light their own windows
      const prob = b.zone === "suburb" ? 0.3 : b.zone === "midtown" ? 0.13 : 0.15;
      const faces = [
        { rot: 0, nx: 0, nz: 1, span: b.w, off: b.d / 2 },
        { rot: Math.PI, nx: 0, nz: -1, span: b.w, off: b.d / 2 },
        { rot: Math.PI / 2, nx: 1, nz: 0, span: b.d, off: b.w / 2 },
        { rot: -Math.PI / 2, nx: -1, nz: 0, span: b.d, off: b.w / 2 },
      ];
      for (const f of faces) {
        const cols = Math.floor(f.span / 1.8);
        for (let row = 2.1; row < b.h - 1.4; row += 2.6) {
          for (let col = 0; col < cols; col++) {
            if (rnd() > prob) continue;
            if (b.ghost) { rnd(); rr(0.7, 1.15); continue; }   // a cleared building: same random draws, no window
            const along = -f.span / 2 + 1.2 + col * 1.8;
            p.set(b.x + f.nx * (f.off + 0.06) + (f.nz !== 0 ? along : 0), row,
              b.z + f.nz * (f.off + 0.06) + (f.nx !== 0 ? along : 0));
            q.setFromEuler(e.set(0, f.rot, 0));
            m.compose(p, q, s);
            wMesh.setMatrixAt(i, m);
            const cool = b.zone === "downtown" ? 0.45 : 0.25;
            c.setHex(rnd() < cool ? 0xbcd8ff : 0xffd9a0).multiplyScalar(rr(0.7, 1.15));
            wMesh.setColorAt(i, c);
            if (++i >= MAXWIN) break outer;
          }
        }
      }
    }
    wMesh.count = i;
    wMesh.instanceMatrix.needsUpdate = true;
    if (wMesh.instanceColor) wMesh.instanceColor.needsUpdate = true;
  }
  scene.add(wMesh);
  /* ---------------- streetlights ---------------- */
  lampPts = NEWMAP ? worldLamps() : [];
  for (const rx of NEWMAP ? [] : roadPos)
    for (const rz of roadPos)
      for (const [ox, oz] of [[6.6, 6.6], [-6.6, -6.6]]) {
        const x = rx + ox, z = rz + oz;
        if (Math.abs(x) < HALF - 4 && Math.abs(z) < HALF - 4 && !inSection(x, z, 0.5)) lampPts.push([x, z]);
      }
  for (const p of SECTION_LAMPS) lampPts.push(p);
  poleMesh = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.09, 0.13, 5.4, 6),
    new THREE.MeshStandardMaterial({ color: 0x2c2f3a, roughness: 0.7 }), lampPts.length);
  headMesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.3, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0xffcf8a }), lampPts.length);
  poleMesh.castShadow = true;
  poleMesh.frustumCulled = headMesh.frustumCulled = false;
  lampPts.forEach(([x, z], i) => {
    const y = lampPts[i][2] || 0;   // the new city's lamps stand on the road's height
    _wm.makeTranslation(x, y + 2.7, z); poleMesh.setMatrixAt(i, _wm);
    _wm.makeTranslation(x, y + 5.45, z); headMesh.setMatrixAt(i, _wm);
  });
  poleMesh.instanceMatrix.needsUpdate = headMesh.instanceMatrix.needsUpdate = true;
  scene.add(poleMesh, headMesh);
  /* ---------------- traffic signals (one head per approach) ---------------- */
  CYCLE = 22;
  signals = [];
  for (let ii = 0; ii <= (NEWMAP ? -1 : N); ii++)   // the new city has no traffic lights yet
    for (let jj = 0; jj <= N; jj++)
      for (let d = 0; d < 4; d++) {
        const dx = [0, 1, 0, -1][d], dz = [1, 0, -1, 0][d];
        const fi = ii - dx, fj = jj - dz;               // approach comes from here
        if (fi < 0 || fi > N || fj < 0 || fj > N) continue;
        if (!approachAt(ii, jj, -dx, -dz)) continue;   // no road comes in from that side (stage 27 sections)
        const h = [0, Math.PI / 2, Math.PI, -Math.PI / 2][d];
        const rvx = -Math.cos(h), rvz = Math.sin(h);   // driver's right
        signals.push({
          i: ii, j: jj, axis: d % 2, h,
          x: roadPos[ii] - dx * 6.8 + rvx * 6.6,
          z: roadPos[jj] - dz * 6.8 + rvz * 6.6,
        });
      }
  sigPole = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.07, 0.09, 3.3, 6).translate(0, 1.65, 0),
    new THREE.MeshStandardMaterial({ color: 0x24262e, roughness: 0.6 }), signals.length);
  sigHead = new THREE.InstancedMesh(unitBox,
    new THREE.MeshStandardMaterial({ color: 0x15161b, roughness: 0.5 }), signals.length);
  sigLamp = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xffffff }), signals.length);
  sigPole.frustumCulled = sigHead.frustumCulled = sigLamp.frustumCulled = false;
  sigPole.castShadow = true;
  {
    const q = new THREE.Quaternion(), e = new THREE.Euler();
    const p = new THREE.Vector3(), s = new THREE.Vector3();
    signals.forEach((g, k) => {
      q.setFromEuler(e.set(0, g.h, 0));
      p.set(g.x, 0, g.z); s.set(1, 1, 1);
      _wm.compose(p, q, s); sigPole.setMatrixAt(k, _wm);
      p.set(g.x, 3.55, g.z); s.set(0.36, 0.95, 0.3);
      _wm.compose(p, q, s); sigHead.setMatrixAt(k, _wm);
      g.q = q.clone();
      // lamp faces back toward the approaching car (local -z)
      g.fx = -Math.sin(g.h) * 0.17; g.fz = -Math.cos(g.h) * 0.17;
      sigLamp.setColorAt(k, _wc.setHex(0x222222));
    });
    sigPole.instanceMatrix.needsUpdate = sigHead.instanceMatrix.needsUpdate = true;
  }
  scene.add(sigPole, sigHead, sigLamp);
  LAMP_COL = [new THREE.Color(0.4, 3.0, 1.0), new THREE.Color(3.0, 2.0, 0.3), new THREE.Color(3.2, 0.3, 0.25)];
  LAMP_Y = [3.25, 3.55, 3.85];
  _sp = new THREE.Vector3(), _ss = new THREE.Vector3(1, 1, 1), _sq = new THREE.Quaternion();
  /* ---------------- the world past the edge (map-edge.js) ---------------- */
  // the coast, piers, harbour, hills and desert past the playable square, and the low edge line (bollards on the
  // coast, a guardrail on the land) that took the old striped barrier's place. Visual only: no colliders.
  if (!NEWMAP) buildMapEdge();   // the new city has its own coast and sea (world-build.js)
}
