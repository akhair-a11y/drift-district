// Stage 27 redevelopment: builds the new city (behind the map switch, map-mode.js) from the master layout that
// world-net.js laid out (WORLD): the ground (one height grid, coloured by district), the sea and Mirror Lake, every
// road (asphalt, sidewalks, centre lines, junction patches, roundabout islands), the lots along the roads (the old
// building designs, turned to face their road and lifted onto the slope) and the trees. Downtown's blocks and the
// sites that reuse an old block design go through 02-city-build.js's block loop (worldCells). Everything is fixed
// data and per-lot seeds, so every player gets the same city.
import * as THREE from "three";
import { scene } from "./00-scene.js";
import { addCollider, addTree, asphalt as oldAsphalt, buildings, colliders, lastCollider } from "./01-city-layout.js";
import * as D from "./city-designs.js";
import { LANDMARKS, seedCityRng } from "./city-districts.js";
import { box, frameAt, kitLift, noFrame, setChunkAt } from "./city-kit.js";
import { groundDecal } from "./ground-order.js";
import { NET, lanePoint, nearestRoad, pointAt } from "./road-net.js";
import { addShapedDeck } from "./decks.js";
import { terrainAt } from "./terrain.js";
import { hash2, inPoly } from "./world-layout.js";
import { WORLD } from "./world-net.js";
import { placeSite } from "./world-sites.js";
import { BUILT_PLACES, buildDocks, buildPlaces } from "./world-places.js";
import { DOCKS } from "./boat-docks.js";
import { roadY } from "./road-surface.js";
import { buildBridges } from "./world-bridges.js";
import { buildSeaLook } from "./sea-far.js";
import { finishStreets } from "./dense-street.js";
import { buildDistricts293 } from "./dense-districts.js";
import { buildDowntown291 } from "./dense-downtown.js";
import { buildFrontage } from "./race-frontage.js";
import { buildWaterfront } from "./waterfront.js";
import { buildResidential292, sunsetRow } from "./dense-residential.js";

// sites that host a place another file builds (police, respray, shops, arena ...): moved there through world-sites.js
const OWN = ["respray", "pd", "precinct", "style", "garage", "racehq", "arena", "gunshop", "gunshop2", "bank", "tankyard"];
// sites that reuse an old whole-block design: [old block key, zone]
const BLOCKS = {
  plaza: ["7,6", "downtown"], hotel: ["6,7", "downtown"], parking: ["5,8", "downtown"], construction: ["8,6", "downtown"],
  mall: ["4,7", "midtown"], automall: ["5,4", "midtown"], gas: ["9,5", "midtown"], courts: ["8,9", "suburb"], mansion: ["1,12", "suburb"],
  freight: ["12,1", "industrial"], mechtower: ["7,5", "downtown"], helitower1: ["7,7", "downtown"], helitower2: ["7,8", "downtown"],
  spire: ["6,6", "spire"], donut: ["4,9", "donut"], slalom: ["9,4", "slalom"], stunt: ["3,3", "stunt"],
};
const keySeed = (k) => [...String(k)].reduce((a, c) => (a * 131 + c.charCodeAt(0)) % 2147483647, 7);

// the block loop's cells for the new city (02-city-build.js)
export function worldCells() {
  for (const S of WORLD.sites) if (OWN.includes(S.id)) placeSite(S.id, S.x, S.z, 0);
  const cells = [];
  const cell = (zone, cx, cz, key, opt) => cells.push({ bi: -1, bj: -1, zone, x0: cx - 17, z0: cz - 17, cx, cz, key, seed: keySeed(key), opt });
  const FACE_R = { s: 0, e: 1, n: 2, w: 3 };
  for (const S of WORLD.sites) {
    const b = BLOCKS[S.id];
    if (!b) continue;
    const r = S.face ? FACE_R[S.face] : undefined, lm = LANDMARKS[b[0]];
    cell(b[1], S.x, S.z, b[0], { r, y: S.y || 0 });
    // map labels, the GPS and the minigames find the landmark at its new place; rot = the quarter turns it was turned
    // by from the old map (city-districts.js fillBlock), so points measured on the old block turn with it
    placeSite("lm:" + b[0], S.x, S.z, lm && r !== undefined ? (((r - (lm.r || 0)) % 4) + 4) % 4 : 0);
  }
  for (const B of WORLD.blocks) if (B.kind === "tower") {
    const cx = (B.poly[0][0] + B.poly[2][0]) / 2, cz = (B.poly[0][1] + B.poly[2][1]) / 2;
    cell("downtown", cx, cz, "w" + B.i + "," + B.j);
  }
  return cells;
}

const KIND_COL = {
  downtown: [0.42, 0.42, 0.44], midtown: [0.44, 0.43, 0.42], apartments: [0.43, 0.45, 0.38], entertainment: [0.44, 0.42, 0.4],
  waterfront: [0.46, 0.45, 0.38], beach: [0.78, 0.7, 0.5], industrial: [0.4, 0.4, 0.4], luxury: [0.33, 0.45, 0.24], park: [0.3, 0.46, 0.22],
  suburb: [0.36, 0.47, 0.26], countryside: [0.6, 0.52, 0.33], coast: [0.42, 0.46, 0.28],
};
const SAND = [0.82, 0.74, 0.54];

export function buildWorld() {
  const W = WORLD, plan = W.plan;
  groundMesh(W, plan);
  waterMeshes(plan);
  buildBridges(NET.edges, W.edges.filter((e) => e.noCars && e.bridge));   // stage 28: over the channel and the lake
  roadMeshes();   // bridge decks are registered before sampling the ribbon
  for (const e of NET.edges) if (e.tunnel) tunnelShell(e, plan);
  triangles(W);
  lots(W);
  sitePads(W);
  buildPlaces(W.sites);   // R5: the new places themselves (world-places.js)
  if (W.plan.CHANNELS) buildDocks(DOCKS);   // stage 28.2: the boat docks (boat-docks.js)
  buildDowntown291(W);   // stage 29.1: Downtown's frontage and the commercial streets (dense-downtown.js)
  buildResidential292(W);   // stage 29.2: the residential districts and the luxury hills (dense-residential.js)
  buildFrontage(W.sites);
  buildDistricts293(W);
  buildWaterfront();
  for (const t of W.trees) addTree(t.x, t.z, t.s * (t.kind === "scrub" ? 0.7 : 1), capAt(t.x, t.z) ?? Math.max(0, W.groundGrid ? groundAt(t.x, t.z) : 0));   // (on the hill over a tunnel, not down in its cut)
  noFrame();
}

function groundAt(x, z) {
  const T = WORLD.groundGrid, fx = (x - T.x0) / 2, fz = (z - T.z0) / 2, ix = Math.max(0, Math.min(T.nx - 2, Math.floor(fx))), iz = Math.max(0, Math.min(T.nz - 2, Math.floor(fz)));
  const u = fx - ix, v = fz - iz, g = T.g, i = iz * T.nx + ix;
  return (g[i] * (1 - u) + g[i + 1] * u) * (1 - v) + (g[i + T.nx] * (1 - u) + g[i + T.nx + 1] * u) * v;
}

// ---- the ground: shared height grid (every other point, 4 m), coloured by district, sand by the sea ----
function groundMesh(W, plan) {
  const T = W.groundGrid, step = 2, nx = Math.floor((T.nx - 1) / step) + 1, nz = Math.floor((T.nz - 1) / step) + 1;
  const P = new Float32Array(nx * nz * 3), C = new Float32Array(nx * nz * 3), idx = [];
  const distr = (x, z) => { for (const Dd of plan.DISTRICTS) if (inPoly(x, z, Dd.poly)) return Dd.kind; return "countryside"; };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const gi = Math.min(T.nx - 1, i * step), gj = Math.min(T.nz - 1, j * step), x = T.x0 + gi * 2, z = T.z0 + gj * 2;
    // the drawn ground is every other point (4 m); next to a road it takes the lowest of the points it stands for,
    // so a slope never rises over the road's edge between two drawn points
    let y = T.g[gj * T.nx + gi], near = false;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const q = Math.min(T.nz - 1, Math.max(0, gj + b)) * T.nx + Math.min(T.nx - 1, Math.max(0, gi + a)); if (T.road[q]) near = true; }
    if (near) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) y = Math.min(y, T.g[Math.min(T.nz - 1, Math.max(0, gj + b)) * T.nx + Math.min(T.nx - 1, Math.max(0, gi + a))]);
    const k = (j * nx + i) * 3;
    P[k] = x; P[k + 1] = y; P[k + 2] = z;
    let c = KIND_COL[distr(x, z)] || KIND_COL.countryside;
    if (y < 1.4 && !inPoly(x, z, plan.LAND)) c = [0.5, 0.48, 0.4];   // under the sea: wet sand
    else if (y < 1.4 && ["beach", "waterfront", "coast"].includes(distr(x, z))) c = SAND;
    const n = 0.92 + 0.16 * hash2(x, z, 21);
    C[k] = c[0] * n; C[k + 1] = c[1] * n; C[k + 2] = c[2] * n;
    if (i < nx - 1 && j < nz - 1) { const a = j * nx + i; idx.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(P, 3));
  g.setAttribute("color", new THREE.BufferAttribute(C, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // Compute normals once across the whole map. Each tile shares the same
  // vertex buffers, including the border vertices, but draws only its cells.
  // Three can then reject tiles outside the main or reflection camera.
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  const cols = nx - 1, rows = nz - 1;
  const width = Math.ceil(cols / 5), height = Math.ceil(rows / 5);
  const point = new THREE.Vector3();
  for (let z = 0; z < rows; z += height) for (let x = 0; x < cols; x += width) {
    const endX = Math.min(cols, x + width), endZ = Math.min(rows, z + height);
    const tile = new THREE.BufferGeometry();
    for (const key of ["position", "normal", "color"]) tile.setAttribute(key, g.attributes[key]);
    const indices = new g.index.array.constructor((endX - x) * (endZ - z) * 6);
    let offset = 0;
    for (let j = z; j < endZ; j++) {
      const start = (j * cols + x) * 6;
      indices.set(g.index.array.subarray(start, start + (endX - x) * 6), offset);
      offset += (endX - x) * 6;
    }
    tile.setIndex(new THREE.BufferAttribute(indices, 1));
    // Automatic bounds would include the entire shared position buffer.
    tile.boundingBox = new THREE.Box3();
    for (let j = z; j <= endZ; j++) for (let i = x; i <= endX; i++)
      tile.boundingBox.expandByPoint(point.fromBufferAttribute(g.attributes.position, j * nx + i));
    tile.boundingSphere = tile.boundingBox.getBoundingSphere(new THREE.Sphere());
    const m = new THREE.Mesh(tile, material);
    m.receiveShadow = true;
    m.userData.groundLayer = "terrain";
    m.userData.terrainTile = true;
    scene.add(m);
  }
}

function waterMeshes(plan) {
  if (plan.CHANNELS) { buildSeaLook(plan); return; }   // stage 28: one water surface with depth, waves and foam (water-look.js); 41.1: sized to the near sea, the far floor round it (sea-far.js)
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(5000, 5000).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x2a6f9a, roughness: 0.15, metalness: 0.2 }));
  sea.position.y = plan.SEA_Y;
  sea.userData.groundLayer = "sea";
  scene.add(sea);
  for (const L of plan.CHANNELS ? [] : plan.LAKES) {   // stage 28: the lake is at the sea's level, the sea plane is its water
    const sh = new THREE.Shape(L.poly.map(([x, z]) => new THREE.Vector2(x, -z)));
    if (L.island) sh.holes.push(new THREE.Path(L.island.map(([x, z]) => new THREE.Vector2(x, -z))));
    const lake = new THREE.Mesh(new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3d7f9f, roughness: 0.1, metalness: 0.3 }));
    lake.position.y = -0.28;   // a hand's depth over the bed (world-layout.js)
    lake.userData.groundLayer = "lake";
    scene.add(lake);
  }
}

// ---- roads: a ribbon per road (asphalt), sidewalk ribbons (stopped short of junctions), paint, junction patches ----
function roadMeshes() {
  const asphalt = [], walk = [], paint = [], yellow = [];
  const node = (id) => NET.nodes[id];
  // how far a sidewalk stops short of a junction: past the widest road meeting it
  const clear = (n) => (n.arms.length > 2 || n.ring ? Math.max(...n.arms.map((m) => NET.edges[m.e].w / 2 + (NET.edges[m.e].walk || 0))) + 1 : 0);
  for (const e of NET.edges) {
    const P = e.pts, Y = e.ys || P.map(() => 0), n = P.length;
    if (n < 2) continue;
    const ca = clear(node(e.a)), cb = clear(node(e.b));
    const tang = (k) => { const a = P[Math.max(0, k - 1)], b = P[Math.min(n - 1, k + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
    for (let k = 1; k < n; k++) {
      const [tx0, tz0] = tang(k - 1), [tx1, tz1] = tang(k);
      const p0 = P[k - 1], p1 = P[k], y0 = Y[k - 1], y1 = Y[k], h = e.w / 2;
      // o metres to the side of travel (the sign only picks a side). On the ground (the road's height is the terrain's
      // at its centre) every point takes the terrain's own height there, the height cars and people stand at: a road
      // drawn level across its width floated over the next road where two meet on a slope (his report Dec 15, cars
      // sunk at Shoreline Drive and Eastridge Road). Bridges and decks keep the road's own height.
      const bridge = e.bridgeK && (e.bridgeK[k - 1] || e.bridgeK[k]);
      const onG0 = Math.abs(terrainAt(p0[0], p0[1]) - y0) < 0.35, onG1 = Math.abs(terrainAt(p1[0], p1[1]) - y1) < 0.35;
      const L = (p, t, o, y) => {   // the sidewalks and paint below: draped the same way
        const x = p[0] - t[1] * o, z = p[1] + t[0] * o, g = p === p0 ? onG0 : onG1;
        return [x, bridge ? roadY(x, z) + y - (p === p0 ? y0 : y1) : g ? terrainAt(x, z) + (y - (p === p0 ? y0 : y1)) : y, z];
      };
      const at = (u, o) => {
        const px = p0[0] + (p1[0] - p0[0]) * u, pz = p0[1] + (p1[1] - p0[1]) * u;
        let tx = tx0 + (tx1 - tx0) * u, tz = tz0 + (tz1 - tz0) * u; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
        const x = px - tz * o, z = pz + tx * o, yc = y0 + (y1 - y0) * u;
        if (bridge) return [x, roadY(x, z) + lift, z];
        const g = terrainAt(x, z), v0 = onG0 ? g : yc, v1 = onG1 ? g : yc;
        return [x, v0 + (v1 - v0) * u + lift, z];
      };
      let lift = 0.012;
      // the ground can bend under a wide road (a slope across it, a junction): there the ribbon is cut into strips of
      // at most 2 m (1 m where it bends hard) so it follows the ground;
      // where the ground is flat enough, one quad
      let NA = 1, NL = 1, st = 2;
      if (onG0 || onG1) {
        const H = h + (e.walk || 0), c00 = at(0, -H)[1], c01 = at(0, H)[1], c10 = at(1, -H)[1], c11 = at(1, H)[1];   // road and sidewalks
        let bend = 0;
        for (const u of [0, 0.5, 1]) for (const f of [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1]) {
          const flat = (c00 * (1 - f) + c01 * f) * (1 - u) + (c10 * (1 - f) + c11 * f) * u;
          bend = Math.max(bend, Math.abs(at(u, -H + 2 * H * f)[1] - flat));
        }
        st = bend > 0.3 ? 1 : 2;   // finer where the ground bends hard (a cut's side, a steep junction)
        if (bend > 0.1) {
          NA = Math.max(1, Math.ceil((2 * h) / st));
          NL = Math.max(1, Math.ceil(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / st));
        }
      }
      for (let a = 0; a < NL; a++) for (let q = 0; q < NA; q++) {
        const ua = a / NL, ub = (a + 1) / NL, oa = -h + (q * 2 * h) / NA, ob = -h + ((q + 1) * 2 * h) / NA;
        quad(asphalt, at(ua, oa), at(ua, ob), at(ub, ob), at(ub, oa));
      }
      const s0 = e.cum[k - 1], s1 = e.cum[k];
      if (e.walk > 0 && s0 > ca && s1 < e.len - cb) for (const sd of [-1, 1]) {
        const a = h, b = h + e.walk, NW = NA > 1 ? Math.max(1, Math.ceil(e.walk / st)) : 1;   // cut as finely as the road beside it
        lift = 0.07;
        for (let j = 0; j < NL; j++) for (let q = 0; q < NW; q++) {
          const ua = j / NL, ub = (j + 1) / NL, oa = sd * (a + ((b - a) * q) / NW), ob = sd * (a + ((b - a) * (q + 1)) / NW);
          const A = at(ua, oa), B = at(ua, ob), C = at(ub, ob), D = at(ub, oa);
          quad(walk, A, B, C, D);
          // Close the exposed curb at street level and the outer edge
          // on slopes where the coarser terrain mesh sits below the walk.
          if (q === 0) skirt(walk, A, D, 0.065);
          if (q === NW - 1 && (bridge || Math.abs(B[1] - C[1]) > 0.01 || NA > 1))
            skirt(walk, B, C, bridge ? 0.2 : 0.55);
        }
      }
      // centre line: dashes on streets, a solid yellow pair on avenues and the highway; none near junctions
      if (e.cls === "dirt" || e.cls === "ring" || e.cls === "ln" || s0 < ca + 4 || s1 > e.len - cb - 4) continue;
      if (e.cls === "av" || e.cls === "hw") for (const o of [-0.18, 0.18]) quad(yellow, L(p0, [tx0, tz0], o - 0.08, y0 + 0.06), L(p0, [tx0, tz0], o + 0.08, y0 + 0.06), L(p1, [tx1, tz1], o + 0.08, y1 + 0.06), L(p1, [tx1, tz1], o - 0.08, y1 + 0.06));
      else if (Math.floor(s0 / 3) % 2 === 0) quad(paint, L(p0, [tx0, tz0], -0.08, y0 + 0.06), L(p0, [tx0, tz0], 0.08, y0 + 0.06), L(p1, [tx1, tz1], 0.08, y1 + 0.06), L(p1, [tx1, tz1], -0.08, y1 + 0.06));
    }
  }
  // junction patches: an asphalt disc over each junction where three or more roads meet
  for (const n of NET.nodes) {
    if (n.arms.length < 3) continue;
    const r = Math.max(...n.arms.map((m) => NET.edges[m.e].w)) / 2 + 1.5;
    // the patch follows the ground the cars drive on (terrainAt): a flat disc at the junction's height floated over
    // the roads sloping away from it, and cars sank into it (his report Dec 15, Shoreline Drive at Eastridge Road)
    if (Math.abs(terrainAt(n.x, n.z) - (n.y || 0)) < 0.35) groundDisc(asphalt, n.x, n.z, r, 0.015);
    else disc(asphalt, n.x, (n.y || 0) + 0.015, n.z, r);
  }
  // draw order (ground-order.js): hills 0 < asphalt 2 < kit ground 4+bias < sidewalks and paint 6+bias;
  // the asphalt shares the old road material, so rain makes it wet the same way (03-time-weather.js)
  const am = oldAsphalt.material; am.polygonOffset = true; am.polygonOffsetFactor = -1; am.polygonOffsetUnits = -2;   // ahead of the hills (units 0)
  mesh(asphalt, am, "asphalt");
  mesh(walk, groundDecal(new THREE.MeshStandardMaterial({ color: 0x8e8c88, roughness: 0.95 }), 0.07), "sidewalk");
  finishStreets(paint, quad, WORLD.roundabouts);
  mesh(paint, groundDecal(new THREE.MeshBasicMaterial({ color: 0xe9e2cf, transparent: true, opacity: 0.8 }), 0.06), "road paint");
  mesh(yellow, groundDecal(new THREE.MeshBasicMaterial({ color: 0xe0b04a, transparent: true, opacity: 0.85 }), 0.06), "road paint");
}
function skirt(arr, a, b, drop) {
  quad(arr, a, b, [b[0], b[1] - drop, b[2]], [a[0], a[1] - drop, a[2]]);
}
function quad(arr, a, b, c, d) { arr.push(...a, ...b, ...c, ...a, ...c, ...d); }
// a disc draped over the ground (terrainAt): rings every 1.25 m, so it bends with a slope the way the road does
function groundDisc(arr, x, z, r, lift, seg = 28) {
  const nr = Math.max(2, Math.ceil(r / 1.25)), P = (k, j) => {
    const t = (k / seg) * Math.PI * 2, rr = (j / nr) * r, px = x + Math.cos(t) * rr, pz = z + Math.sin(t) * rr;
    return [px, terrainAt(px, pz) + lift, pz];
  };
  for (let j = 0; j < nr; j++) for (let k = 0; k < seg; k++) {
    const a = P(k, j), b = P(k + 1, j), c = P(k + 1, j + 1), d = P(k, j + 1);
    if (j === 0) arr.push(...a, ...c, ...d);
    else arr.push(...a, ...c, ...d, ...a, ...b, ...c);
  }
}
function disc(arr, x, y, z, r, seg = 20) {
  for (let k = 0; k < seg; k++) {
    const t0 = (k / seg) * Math.PI * 2, t1 = ((k + 1) / seg) * Math.PI * 2;
    arr.push(x, y, z, x + Math.cos(t1) * r, y, z + Math.sin(t1) * r, x + Math.cos(t0) * r, y, z + Math.sin(t0) * r);
  }
}
function mesh(arr, mat, layer) {
  if (!arr.length) return;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(arr, 3));
  g.computeVertexNormals();
  // ribbons are built with mixed winding: make every face point up
  const N = g.attributes.normal;
  for (let i = 0; i < N.count; i++) N.setXYZ(i, 0, 1, 0);
  mat.side = THREE.DoubleSide;
  const m = new THREE.Mesh(g, mat);
  m.receiveShadow = true;
  m.userData.groundLayer = layer;
  scene.add(m);
}

// ---- Downtown's triangle blocks (where Harbor Boulevard cuts across): a stepped "flatiron" of three boxes ----
function triangles(W) {
  for (const B of W.blocks) if (B.kind === "flatiron") {
    const [[ax0, az0], [bx, bz], [cx, cz]] = B.poly;   // a: the square corner
    // the whole flatiron stands 2.4 m in from all three sides (the sidewalk the people walk stays open): the
    // triangle shrunk about its incircle, then three boxes, each one's outer corner on the shrunk long side
    const ux = Math.sign(bx - ax0), uz = Math.sign(cz - az0), Lx = Math.abs(bx - ax0), Lz = Math.abs(cz - az0);
    const r = (Lx + Lz - Math.hypot(Lx, Lz)) / 2, IN = 2.4, sc = Math.max(0, (r - IN) / r);
    const ax = ax0 + ux * IN, az = az0 + uz * IN, ex = ux * Lx * sc, ez = uz * Lz * sc;
    for (let k = 0; k < 3; k++) {
      const w = 1 - (k + 1) / 4;   // boxes stepping toward the cut
      const x0 = Math.min(ax, ax + ex * w), x1 = Math.max(ax, ax + ex * w);
      const z0 = Math.min(az + ez * (k / 4), az + ez * ((k + 1) / 4)), z1 = Math.max(az + ez * (k / 4), az + ez * ((k + 1) / 4));
      if (x1 - x0 < 3 || z1 - z0 < 3) continue;
      setChunkAt((x0 + x1) / 2, (z0 + z1) / 2);
      seedCityRng(keySeed("tri" + B.i + B.j + k + bx));
      frameAt((x0 + x1) / 2, (z0 + z1) / 2, 0);
      D.designCtx(() => hash2(x0, z0, k), "downtown", buildings);
      D.officeTower({ w: x1 - x0 - 0.6, d: z1 - z0 - 0.6 }, { h: B.h * (1 - k * 0.2) });
    }
  }
}

// ---- lots: the old building designs, each turned to face its road, on a stone plinth where the ground slopes ----
const DESIGN = {
  block: (lot, r) => (r < 0.35 ? D.storefront(lot, { floors: 3 + Math.floor(r * 6) }) : r < 0.7 ? D.apartment(lot, {}) : D.officeTower(lot, { h: 18 + r * 20 })),
  apartment: (lot) => D.apartment(lot, {}),
  venue: (lot, r) => (r < 0.4 ? D.cafe(lot, {}) : r < 0.8 ? D.storefront(lot, { floors: 2 }) : D.convenience(lot, {})),
  shopfront: (lot, r) => (r < 0.5 ? D.cafe(lot, {}) : D.storefront(lot, { floors: 2 })),
  house: (lot, r) => (r < 0.75 ? D.house(lot, {}) : D.modernHouse(lot, {})),
  mansion: (lot) => D.modernHouse(lot, {}),
  warehouse: (lot) => D.warehouse(lot, {}),
  barn: (lot) => D.house(lot, {}),
  tower: (lot) => D.officeTower(lot, {}),
};
function lots(W) {
  for (const p of W.parcels) {
    if (sunsetRow(p)) continue;   // built with the full garden plot in buildResidential292
    const [fx, fz] = p.face || [Math.cos(p.ang), Math.sin(p.ang)];
    let ang = Math.atan2(-fx, fz);   // local +z (the front) toward the road
    const q4 = Math.round(ang / (Math.PI / 2)) * (Math.PI / 2);
    if (Math.abs(ang - q4) < 0.06) ang = q4;   // a lot within 3.4 degrees of square to the axes is built square (no near-flush faces)
    // on a slope the lot gets a stone plinth from its lowest corner to its highest, and the building stands on that
    const c = Math.cos(ang), s = Math.sin(ang), hw = p.w / 2, hd = p.d / 2;
    const ys = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([u, v]) => groundAt(p.x + u * c - v * s, p.z + u * s + v * c));
    const low = Math.min(...ys), y = Math.max(0, low), top = Math.max(...ys);
    const sink = low < y - 0.3 ? low - y - 0.3 : -0.2;   // stage 28: on the beach's slope (ground under 0) the plinth goes down to the sand
    setChunkAt(p.x, p.z);
    frameAt(p.x, p.z, ang);
    kitLift(y);
    const r = hash2(p.x, p.z, 31);
    seedCityRng(keySeed(p.x.toFixed(1) + "," + p.z.toFixed(1)));
    D.designCtx(seeded(keySeed(p.x + ":" + p.z)), p.district === "docks" ? "industrial" : p.kind === "house" || p.kind === "mansion" || p.kind === "barn" ? "suburb" : "midtown", buildings);
    if (top - y > 0.3) { box("trim", -p.w / 2, sink, -p.d / 2, p.w / 2, top - y, p.d / 2, 0x8a8478); kitLift(top); }   // a stone plinth up to the high side, the building on top
    else if (sink < -0.2) box("trim", -p.w / 2, sink, -p.d / 2, p.w / 2, 0, p.d / 2, 0x8a8478);
    const nc = colliders.length;
    (DESIGN[p.kind] || DESIGN.block)({ w: p.w, d: p.d }, r);
    if (sink < -0.2) for (let k = nc; k < colliders.length; k++) if (!colliders[k].y0) colliders[k].y0 = low - 0.3;   // solid down to the sand (y0 0 is a base at 0, not the ground)
    kitLift(0);
  }
  noFrame();
}
function seeded(s) { return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646; }

// ---- the new places (casino, stadium, pier ... built out in later parts): a paved pad so each reads on the map ----
function sitePads(W) {
  const pads = [];
  for (const S of W.sites) {
    if (!S.new || BUILT_PLACES.has(S.id)) continue;
    const y = Math.max(0, groundAt(S.x, S.z)) + 0.05;
    // in 2 m cells, leaving out any over a road or its sidewalk (a pad never paves over a street)
    const nx = Math.max(1, Math.round(S.w / 2)), nz = Math.max(1, Math.round(S.d / 2)), cw = S.w / nx, cd = S.d / nz;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x0 = S.x - S.w / 2 + i * cw, z0 = S.z - S.d / 2 + j * cd, q = nearestRoad(x0 + cw / 2, z0 + cd / 2, 30);
      if (q && q.d < NET.edges[q.e].w / 2 + NET.edges[q.e].walk + 1.5) continue;
      quad(pads, [x0, y, z0], [x0 + cw, y, z0], [x0 + cw, y, z0 + cd], [x0, y, z0 + cd]);
    }
  }
  mesh(pads, groundDecal(new THREE.MeshStandardMaterial({ color: 0x9a968c, roughness: 0.95 }), 0.05), "site pad");
}

// ---- street lamps along the roads, every 34 m, alternating sides (02-city-build.js draws them) ----
export function worldLamps() {
  const out = [];
  for (const e of NET.edges) {
    if (e.cls === "dirt" || e.cls === "ring" || !e.walk) continue;
    for (let s = 12, k = 0; s < e.len - 12; s += 34, k++) {
      const i = Math.min(e.pts.length - 2, e.cum.findIndex((c) => c >= s));
      const p = e.pts[Math.max(0, i)], q = e.pts[Math.max(1, i + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, tx = (q[0] - p[0]) / l, tz = (q[1] - p[1]) / l;
      const sd = k % 2 ? 1 : -1, o = e.w / 2 + Math.max(0.6, e.walk - 0.7), lx = p[0] - tz * o * sd, lz = p[1] + tx * o * sd;
      const nr = nearestRoad(lx, lz, 20);   // not on another road (near a junction met at an angle)
      if (nr && nr.d < NET.edges[nr.e].w / 2 + 0.6) continue;
      out.push([p[0] - tz * o * sd, p[1] + tx * o * sd, (e.ys ? e.ys[Math.max(0, i)] : 0)]);
    }
  }
  return out;
}

// ---- curbside parked cars (24-parked.js): parallel against the curb of streets and avenues, along the straight
// stretches that run with the map's axes (a spot's collider is a box), clear of junctions, the start and anything built ----
export function worldCurbSpots(nearCollider, SPAWN_X = 1e9, SPAWN_Z = 1e9) {
  const out = [], lp = { x: 0, z: 0, h: 0 };
  for (const e of NET.edges) {
    if (!(e.cls === "st" || e.cls === "av") || e.oneway || e.loop || e.tunnel || e.len < 40) continue;
    const lat = e.w / 2 - 1.1;
    for (const dir of [1, -1]) {
      for (let s = 14, k = 0; s < e.len - 14; s += 11, k++) {
        if (hash2(e.id * 7 + (dir > 0 ? 1 : 2), k, 5) > 0.42) continue;
        // Leave the bridge and its approaches clear even on straight segments.
        const alongRoad = dir > 0 ? s : e.len - s;
        if (e.bridgeK?.some((on, i) => on && Math.abs(e.cum[i] - alongRoad) < 15)) continue;
        lanePoint(e, dir, s, lat, lp);
        const h = lp.h, a = ((h % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2);
        if (a > 0.12 && a < Math.PI / 2 - 0.12) continue;   // not with the axes
        const along = Math.abs(Math.sin(h)) > 0.7;   // runs east-west
        const hx = along ? 2.15 : 0.95, hz = along ? 0.95 : 2.15;
        if (Math.hypot(lp.x - SPAWN_X, lp.z - SPAWN_Z) < 30) continue;   // keep the start's curb free
        // never where another road comes in (a lane's mouth beside the curb): no corner of the car on another road
        if ([[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]].some(([a, b]) => {
          const q = nearestRoad(lp.x + a * (hx + 0.5), lp.z + b * (hz + 0.5), 20);
          return q && NET.edges[q.e] !== e && q.d < NET.edges[q.e].w / 2 + NET.edges[q.e].walk;
        })) continue;
        if (nearCollider(lp.x - hx - 0.4, lp.x + hx + 0.4, lp.z - hz - 0.4, lp.z + hz + 0.4)) continue;
        if (out.some((o) => Math.abs(o.x - lp.x) < 5.5 && Math.abs(o.z - lp.z) < 5.5)) continue;
        const i = Math.min(e.pts.length - 1, Math.max(0, e.cum.findIndex((c) => c >= (dir > 0 ? s : e.len - s))));
        out.push({ x: lp.x, z: lp.z, y: e.ys ? e.ys[i] : 0, heading: h, hx, hz });
      }
    }
  }
  return out;
}

// ---- tunnels (Dry Creek Road under the hills): the ground grid is cut down to the road so cars drive through on
// it; over the cut a cap follows the hill as it was, with a tube inside (walls, ceiling, lights) and a portal face at
// each end that closes the cut from the tube's roof up to the cap. Decks on the cap let you walk, drive and land on
// the hill above, and keep the camera under the ceiling inside. ----
const TUN_H = 6.5;   // inside height
const CAPS = [];     // { e, a, b, B } for capAt
function edgeY(e, s) {
  const C = e.cum, Y = e.ys; if (!Y) return 0;
  let k = 1; while (k < C.length - 1 && C[k] < s) k++;
  const t = Math.max(0, Math.min(1, (s - C[k - 1]) / Math.max(1e-6, C[k] - C[k - 1])));
  return Y[k - 1] + (Y[k] - Y[k - 1]) * t;
}
// the cap's height at (x, z) if it is over a tunnel's cut, else null
function capAt(x, z) {
  const P = { x: 0, z: 0, tx: 0, tz: 1 };
  for (const c of CAPS) {
    for (let s = c.a; s <= c.b; s += 1) {
      pointAt(c.e, s, P);
      const dx = x - P.x, dz = z - P.z;
      if (Math.abs(dx * P.tx + dz * P.tz) < 0.6 && Math.abs(-dx * P.tz + dz * P.tx) < c.B) return Math.max(WORLD.ground(x, z), edgeY(c.e, s) + TUN_H + 0.6);
    }
  }
  return null;
}
function tunnelShell(e, plan) {
  const hw = e.w / 2 + (e.walk || 0) + 0.3;   // inner face of the walls
  const B = e.w / 2 + (e.walk || 0) + 0.8 + 10 - 0.5;   // the cut's half width (world-net.js: road half + BLEND), just inside it
  const a = Math.max(0, e.tunnel.from), b = Math.min(e.len, e.tunnel.to);
  CAPS.push({ e, a, b, B });
  const P = { x: 0, z: 0, tx: 0, tz: 1 };
  const at = (s, lat, y) => { pointAt(e, s, P); return [P.x - P.tz * lat, y, P.z + P.tx * lat]; };   // lat > 0: right of travel a -> b
  const hill = (s, lat) => { const q = at(s, lat, 0); return WORLD.ground(q[0], q[2]); };
  const cut = (s, lat) => { const q = at(s, lat, 0); return groundAt(q[0], q[2]); };
  const capY = (s, lat) => Math.max(hill(s, lat), edgeY(e, s) + TUN_H + 0.6, cut(s, lat) + 0.08);
  const walls = [], ceil = [], cap = [], portal = [], lights = [], side = [];
  const N = Math.max(2, Math.ceil((b - a) / 3));
  for (let i = 0; i < N; i++) {
    const s0 = a + ((b - a) * i) / N, s1 = a + ((b - a) * (i + 1)) / N, y0 = edgeY(e, s0), y1 = edgeY(e, s1);
    for (const sd of [-1, 1]) {
      quad(walls, at(s0, sd * hw, y0 - 0.2), at(s1, sd * hw, y1 - 0.2), at(s1, sd * hw, y1 + TUN_H), at(s0, sd * hw, y0 + TUN_H));
      // a wall collider every 3 m (thin boxes along the wall, the roof over them)
      const p0 = at(s0, sd * (hw + 0.35), 0), p1 = at(s1, sd * (hw + 0.35), 0);
      addCollider(Math.min(p0[0], p1[0]) - 0.35, Math.max(p0[0], p1[0]) + 0.35, Math.min(p0[2], p1[2]) - 0.35, Math.max(p0[2], p1[2]) + 0.35, Math.max(y0, y1) + TUN_H + 0.5, Math.min(y0, y1) - 1);
      lastCollider.city = true;
    }
    quad(ceil, at(s0, -hw, y0 + TUN_H), at(s1, -hw, y1 + TUN_H), at(s1, hw, y1 + TUN_H), at(s0, hw, y0 + TUN_H));
    if (i % 2 === 0) quad(lights, at(s0, -0.4, y0 + TUN_H - 0.05), at(s0 + 1.6, -0.4, edgeY(e, s0 + 1.6) + TUN_H - 0.05), at(s0 + 1.6, 0.4, edgeY(e, s0 + 1.6) + TUN_H - 0.05), at(s0, 0.4, y0 + TUN_H - 0.05));
    // the cap over the whole cut, 2 m across; its outer rim tucks into the hill
    const L = Math.ceil((2 * B) / 2);
    for (let k = 0; k < L; k++) {
      const l0 = -B + (2 * B * k) / L, l1 = -B + (2 * B * (k + 1)) / L;
      const v = (s, l) => { const q = at(s, l, capY(s, l)); if (Math.abs(l) >= B - 1e-6) q[1] -= 0.6; return q; };
      quad(cap, v(s0, l0), v(s1, l0), v(s1, l1), v(s0, l1));
    }
  }
  // the hill over the tube (his report Dec 15: bumps and ledges on top, a fall into the hill beside the road): one shaped
  // deck exactly the drawn cap's shape (the same corners, between them a straight line), solid down to the tube's
  // roof over the tube and down to the cut beside it, so nothing can stand inside the hill
  const NS = N, NL = Math.ceil((2 * B) / 2);
  const corner = (i, k) => { const s = a + ((b - a) * i) / NS, l = -B + (2 * B * k) / NL; return capY(s, l) - (k === 0 || k === NL ? 0.6 : 0); };
  const CY = []; for (let i = 0; i <= NS; i++) { CY.push([]); for (let k = 0; k <= NL; k++) CY[i].push(corner(i, k)); }
  const SMP = []; for (let s = a - 1; s <= b + 1; s += 0.5) { pointAt(e, s, P); SMP.push([s, P.x, P.z, P.tx, P.tz]); }
  const local = (x, z) => {   // (s, lat) of the point: the nearest centre sample, then along its tangent
    let bi = 0, bd = Infinity;
    for (let i = 0; i < SMP.length; i += 8) { const q = SMP[i], d = (x - q[1]) ** 2 + (z - q[2]) ** 2; if (d < bd) { bd = d; bi = i; } }
    for (let i = Math.max(0, bi - 8); i < Math.min(SMP.length, bi + 9); i++) { const q = SMP[i], d = (x - q[1]) ** 2 + (z - q[2]) ** 2; if (d < bd) { bd = d; bi = i; } }
    const q = SMP[bi], dx = x - q[1], dz = z - q[2];
    return [q[0] + dx * q[3] + dz * q[4], -dx * q[4] + dz * q[3]];
  };
  const top = (x, z) => {
    const [s, l] = local(x, z);
    if (s < a || s > b || l < -B || l > B) return -Infinity;
    const fi = ((s - a) / (b - a)) * NS, fk = ((l + B) / (2 * B)) * NL, i = Math.min(NS - 1, Math.floor(fi)), k = Math.min(NL - 1, Math.floor(fk)), u = fi - i, v = fk - k;
    return (CY[i][k] * (1 - v) + CY[i][k + 1] * v) * (1 - u) + (CY[i + 1][k] * (1 - v) + CY[i + 1][k + 1] * v) * u;
  };
  const base = (x, z) => { const [s, l] = local(x, z); return Math.abs(l) <= hw + 0.7 ? edgeY(e, s) + TUN_H + 0.1 : terrainAt(x, z); };
  {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, lo = Infinity, hi = -Infinity;
    for (let i = 0; i <= NS; i++) for (let k = 0; k <= NL; k++) {
      const q = at(a + ((b - a) * i) / NS, -B + (2 * B * k) / NL, 0);
      x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[2]); z1 = Math.max(z1, q[2]);
      lo = Math.min(lo, CY[i][k]); hi = Math.max(hi, CY[i][k]);
    }
    addShapedDeck([x0, z0, x1, z1], lo, hi, top, base);
  }
  // the ground beside the cut and round the portals, drawn at full detail (1 m) the way cars and people stand on it:
  // the main ground mesh is 4 m and stays low by the roads, so on the cut's steep sides it was up to 2.7 m under you
  const SIDE = e.w / 2 + (e.walk || 0) + 0.2, A0 = Math.max(0, a - 30), A1 = Math.min(e.len, b + 30);
  for (let s0 = A0; s0 < A1; s0 += 1) for (let l0 = -B - 4; l0 < B + 4; l0 += 1) {
    const s1 = s0 + 1, l1 = l0 + 1, lm = (l0 + l1) / 2, sm = (s0 + s1) / 2;
    if (Math.abs(lm) < SIDE) continue;   // the road and its sidewalks
    if (sm > a && sm < b && Math.abs(lm) < B - 0.6) continue;   // under the cap (its rim tucks under this)
    const v = (ss, ll) => { const q = at(ss, ll, 0); q[1] = terrainAt(q[0], q[2]) + 0.03; return q; };
    quad(side, v(s0, l0), v(s1, l0), v(s1, l1), v(s0, l1));
  }
  // portal faces: from the ground of the cut (or the tube's roof over the road) up to the cap, across the cut
  for (const [s, out] of [[a, -1], [b, 1]]) {
    const y = edgeY(e, s), M = Math.ceil(B);
    for (let k = 0; k < M; k++) {
      const l0 = -B + (2 * B * k) / M, l1 = -B + (2 * B * (k + 1)) / M;
      const bot = (l) => (Math.abs(l) <= hw ? y + TUN_H : Math.min(cut(s, l), y + TUN_H) - 0.3);
      const so = s + out * 0.05;
      quad(portal, at(so, l0, bot(l0)), at(so, l1, bot(l1)), at(so, l1, capY(s, l1) + 0.05), at(so, l0, capY(s, l0) + 0.05));
    }
    // a lintel band over the opening
    quad(portal, at(s + out * 0.3, -hw - 1, y + TUN_H - 0.2), at(s + out * 0.3, hw + 1, y + TUN_H - 0.2), at(s + out * 0.3, hw + 1, y + TUN_H + 1.4), at(s + out * 0.3, -hw - 1, y + TUN_H + 1.4));
  }
  const solid = (arr, mat, name) => {
    if (!arr.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(arr, 3));
    g.computeVertexNormals();
    mat.side = THREE.DoubleSide;
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true; m.castShadow = name === "tunnel portal";
    m.name = name;
    scene.add(m);
    return m;
  };
  solid(walls, new THREE.MeshStandardMaterial({ color: 0x8a8578, roughness: 0.9 }), "tunnel walls");
  solid(ceil, new THREE.MeshStandardMaterial({ color: 0x55524c, roughness: 1 }), "tunnel ceiling");
  solid(portal, new THREE.MeshStandardMaterial({ color: 0x9a9384, roughness: 0.85 }), "tunnel portal");
  solid(lights, new THREE.MeshBasicMaterial({ color: 0xffd9a0 }), "tunnel lights");
  const cm = solid(cap, new THREE.MeshStandardMaterial({ color: new THREE.Color(...(KIND_COL.countryside)), roughness: 1 }), "tunnel cap");
  if (cm) cm.userData.groundLayer = "terrain";
  const sm = solid(side, new THREE.MeshStandardMaterial({ color: new THREE.Color(...(KIND_COL.countryside)), roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), "tunnel approach ground");
  if (sm) { sm.userData.groundLayer = "terrain"; sm.castShadow = false; }
}
