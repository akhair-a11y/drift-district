// Road surfaces never float over the ground cars drive on (his report Dec 15: cars sank into a flat junction patch
// on Shoreline Drive at Eastridge Road, near the east coast, where the roads slope away from the junction).
// Casts straight down over every road's centre line and over every junction patch (a 1 m grid) and compares the
// highest drawn ground surface (terrain, asphalt, sidewalks, paint, islands, decks) with the height the game puts
// a car or a person at there (landHeightAt from just above that surface). A drawn surface more than 0.2 m above
// it means wheels and feet sink into it.
import { bootGame } from "./headless.mjs";
const m = await bootGame();
const THREE = await import("three");
const SC = await import("../src/game/00-scene.js");
const B = await import("../src/game/02-city-build.js");
const RN = await import("../src/game/road-net.js");
const { NET } = RN;
const { NEWMAP } = await import("../src/game/map-mode.js");
let fails = 0;
const fail = (s) => { fails++; if (fails <= 25) console.log("FAIL " + s); };
if (!NEWMAP) { console.log("roadground: old map, nothing to check"); process.exit(0); }
SC.scene.updateMatrixWorld(true);
// Verify exact cell coverage and winding across seams. The bounds must
// include every referenced point for both camera culling and raycasts.
{
  const { WORLD } = await import("../src/game/world-net.js");
  const grid = WORLD.groundGrid;
  const cols = Math.floor((grid.nx - 1) / 2), rows = Math.floor((grid.nz - 1) / 2);
  const stride = cols + 1, seen = new Uint8Array(cols * rows);
  const tiles = SC.scene.children.filter(o => o.userData.terrainTile);
  if (tiles.length < 2 || tiles.length > 25) fail("unexpected terrain tile count");
  const point = new THREE.Vector3();
  for (const tile of tiles) {
    const g = tile.geometry, first = tiles[0];
    if (tile.material !== first.material || !tile.receiveShadow) fail("terrain material or shadow mismatch");
    for (const key of ["position", "normal", "color"])
      if (g.attributes[key] !== first.geometry.attributes[key]) fail("duplicated terrain buffer " + key);
    const indices = g.index.array;
    for (let i = 0; i < indices.length; i += 6) {
      const a = indices[i], x = a % stride, z = Math.floor(a / stride);
      if (x >= cols || z >= rows || seen[z * cols + x]++) fail("duplicate or invalid terrain cell");
      const expected = [a, a + stride, a + 1, a + 1, a + stride, a + stride + 1];
      for (let j = 0; j < 6; j++) {
        if (indices[i+j] !== expected[j]) fail("terrain winding changed");
        point.fromBufferAttribute(g.attributes.position, indices[i+j]);
        if (!g.boundingBox.containsPoint(point) || g.boundingSphere.distanceToPoint(point) > 1e-5) fail("terrain clipped by bounds");
      }
    }
  }
  if (seen.includes(0)) fail("missing terrain cells");
  const cam = new THREE.PerspectiveCamera(65, 16 / 9, 0.1, 540);
  cam.position.set(0, 2, 0);
  cam.updateMatrixWorld();
  const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  const visible = tiles.filter(tile => frustum.intersectsObject(tile));
  const count = visible.reduce((n, tile) => n + tile.geometry.index.count / 3, 0);
  if (!count || count >= seen.length * 2) fail("terrain culling did not reduce work");
  console.log("terrain triangles in sample view", count, "of", seen.length * 2);
}
const ground = [];
// (stage 28: the sea's surface is water you swim in, not ground: under a bridge it is meant to be above the bed)
SC.scene.traverse((o) => { if (o.isMesh && o.userData && o.userData.groundLayer && o.userData.groundLayer !== "sea" && o.visible) ground.push(o); });
const rc = new THREE.Raycaster(), dn = new THREE.Vector3(0, -1, 0), from = new THREE.Vector3();
let n = 0, worst = 0, wAt = "";
function probe(x, z, what) {
  const g0 = B.groundHeightAt(x, z);
  from.set(x, g0 + 8, z); rc.set(from, dn); rc.far = 16;
  const h = rc.intersectObjects(ground, false).find((q) => !q.face || Math.abs(q.face.normal.y) > 0.3);
  if (!h) return;
  n++;
  const g = B.landHeightAt(x, z, h.point.y + 0.3), d = h.point.y - g;
  if (d > worst) { worst = d; wAt = `${what} at ${x.toFixed(1)},${z.toFixed(1)}`; }
  if (d > 0.2) fail(`${what} at ${x.toFixed(1)},${z.toFixed(1)}: the drawn ${h.object.userData.groundLayer} is ${d.toFixed(2)} m above where cars and people stand`);
}
for (const e of NET.edges) {
  if (e.tunnel) continue;
  for (const p of e.pts) probe(p[0], p[1], `${e.name || "road " + e.id}`);
}
for (const nd of NET.nodes) {
  if (!nd.arms || nd.arms.length < 3) continue;
  const r = Math.max(...nd.arms.map((a) => NET.edges[a.e].w)) / 2 + 1.5;
  for (let dx = -r; dx <= r; dx += 1) for (let dz = -r; dz <= r; dz += 1) if (dx * dx + dz * dz <= r * r) probe(nd.x + dx, nd.z + dz, `junction ${nd.id ?? ""}`);
}
// the hill over each tunnel and the ground round its portals (his report Dec 15: ledges on top of the "bridge" over
// Dry Creek Road, the hill drawn up to 9 m over where you stood beside the tube): what you see is where you stand,
// within 0.25 m either way; inside the tube you stand on the road with the roof over you
const DK = await import("../src/game/decks.js");
const all = [];
SC.scene.traverse((o) => { if (o.isMesh && o.visible && (o.userData?.groundLayer || /^tunnel/.test(o.name))) all.push(o); });
let nt = 0, tw = 0, twAt = "";
for (const e of NET.edges) if (e.tunnel) {
  const P = { x: 0, z: 0, tx: 0, tz: 1 }, a = e.tunnel.from, b = e.tunnel.to, HB = e.w / 2 + (e.walk || 0) + 10.3;
  for (let s = Math.max(0, a - 25); s <= Math.min(e.len, b + 25); s += 1) {
    if (Math.abs(s - a) < 0.8 || Math.abs(s - b) < 0.8) continue;   // the portal faces themselves
    for (let l = -HB - 3; l <= HB + 3; l += 1) {
      RN.pointAt(e, s, P); const x = P.x - P.tz * l, z = P.z + P.tx * l;
      from.set(x, 120, z); rc.set(from, dn); rc.far = 240;
      const h = rc.intersectObjects(all, false).find((q) => q.face && Math.abs(q.face.normal.y) > 0.3);
      if (!h) continue;
      nt++;
      const d = h.point.y - B.landHeightAt(x, z, h.point.y + 0.3);
      if (Math.abs(d) > Math.abs(tw)) { tw = d; twAt = `${e.name} tunnel at ${x.toFixed(1)},${z.toFixed(1)}`; }
      if (Math.abs(d) > 0.25) fail(`${e.name} tunnel at ${x.toFixed(1)},${z.toFixed(1)}: the drawn ${h.object.name || h.object.userData.groundLayer} is ${d.toFixed(2)} m ${d > 0 ? "above" : "below"} where cars and people stand`);
    }
    if (s > a + 2 && s < b - 2) {   // inside: on the road, under the roof
      RN.pointAt(e, s, P);
      const ry = B.groundHeightAt(P.x, P.z);
      const g = B.landHeightAt(P.x, P.z, ry + 1), c = DK.ceilingAt(P.x, P.z, ry + 1);
      if (Math.abs(g - ry) > 0.1) fail(`${e.name} tunnel at s ${s}: inside you'd stand at ${g.toFixed(2)}, the road is at ${ry.toFixed(2)}`);
      if (c < ry + 5.5) fail(`${e.name} tunnel at s ${s}: the roof over the road is only ${(c - ry).toFixed(2)} m up`);
    }
  }
}
if (nt) console.log(`roadground: ${nt} points over the tunnels' hills and approaches; the worst gap ${tw.toFixed(2)} m (${twAt})`);
console.log(`roadground: ${n} points over ${NET.edges.length} roads and their junctions; highest drawn surface above the ground ${worst.toFixed(2)} m (${wAt})`);
if (fails) { console.log(`roadground: ${fails} failure(s)`); process.exit(1); }
console.log("roadground: all good");
process.exit(0);
