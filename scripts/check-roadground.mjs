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
const { NET } = await import("../src/game/road-net.js");
const { NEWMAP } = await import("../src/game/map-mode.js");
let fails = 0;
const fail = (s) => { fails++; if (fails <= 25) console.log("FAIL " + s); };
if (!NEWMAP) { console.log("roadground: old map, nothing to check"); process.exit(0); }
SC.scene.updateMatrixWorld(true);
const ground = [];
SC.scene.traverse((o) => { if (o.isMesh && o.userData && o.userData.groundLayer && o.visible) ground.push(o); });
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
console.log(`roadground: ${n} points over ${NET.edges.length} roads and their junctions; highest drawn surface above the ground ${worst.toFixed(2)} m (${wAt})`);
if (fails) { console.log(`roadground: ${fails} failure(s)`); process.exit(1); }
console.log("roadground: all good");
process.exit(0);
