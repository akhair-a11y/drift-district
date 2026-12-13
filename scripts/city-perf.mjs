// city performance snapshot: draw calls + triangles seen from a few spots, colliders, init and step time
import * as THREE from "three";
const t0 = performance.now();
const { bootGame } = await import("./headless.mjs");
const m = await bootGame();
const initMs = performance.now() - t0;
const S = m["35"], L = m["01"], Z = m["00"], C = m["18"], W = m["11"], LL = m["14"];
const scene = Z.scene, cam = Z.camera;
let K = null; try { K = await import("../src/game/city-kit.js"); } catch (e) { K = null; }
const tris = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
function stats(px, py, pz, lx, ly, lz, far = 540) {
  cam.position.set(px, py, pz); cam.lookAt(lx, ly, lz); cam.aspect = 16 / 9; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  scene.updateMatrixWorld(true);
  if (K) K.updateCity(cam, 540);
  const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  let calls = 0, tri = 0, shCalls = 0, shTri = 0;
  const sph = new THREE.Sphere();
  scene.traverseVisible((o) => {
    if (!o.isMesh && !o.isPoints && !o.isLine) return;
    const g = o.geometry; if (!g || !g.attributes.position) return;
    if (o.frustumCulled) { if (!g.boundingSphere) g.computeBoundingSphere(); sph.copy(g.boundingSphere).applyMatrix4(o.matrixWorld);
      if (!fr.intersectsSphere(sph)) return; if (sph.center.distanceTo(cam.position) - sph.radius > far) return; }
    const n = o.isInstancedMesh ? o.count : 1; if (!n) return;
    const mats = Array.isArray(o.material) ? o.material.length : 1;
    calls += mats; tri += tris(g) * n;
    if (o.castShadow) { shCalls += mats; shTri += tris(g) * n; }
  });
  return { calls, tri: Math.round(tri / 1000) + "k", shadowCalls: shCalls, shadowTri: Math.round(shTri / 1000) + "k" };
}
const r = L.roadPos;
const views = {
  downtownStreet: [r[7], 1.7, r[5] + 10, r[7], 6, r[9]],
  midtownStreet: [r[4], 1.7, r[10], r[9], 4, r[10]],
  sunsetStreet: [r[1], 1.7, r[12], r[1], 2, r[6]],
  docksStreet: [r[12], 1.7, r[1], r[12] + 1, 2, r[3]],
  parkside: [r[6], 1.7, r[11], r[8], 2, r[9]],
  heliOverCity: [0, 120, 260, 0, 0, 0],
};
const out = { initMs: Math.round(initMs), colliders: L.colliders.length, buildingBoxes: L.nB };
for (const [k, v] of Object.entries(views)) out[k] = stats(...v);
let t = 0; const step = () => { t += 1 / 60; S.step(1 / 60, t); C.pl.hp = 100; W.law.stars = 0; W.law.heat = 0; LL.clearPolice(); };
for (let i = 0; i < 60; i++) step();
const s0 = performance.now(); for (let i = 0; i < 600; i++) step(); out.stepMs = +((performance.now() - s0) / 600).toFixed(3);
// whole scene totals
let all = 0, allTri = 0; scene.traverse((o) => { if ((o.isMesh) && o.geometry?.attributes?.position) { all++; allTri += tris(o.geometry) * (o.isInstancedMesh ? o.count : 1); } });
out.sceneMeshes = all; out.sceneTri = Math.round(allTri / 1000) + "k";
if (K && K.cityStats) { out.city = K.cityStats; const by = {}; for (const m of K.cityMeshes) by[m.userData.layer] = (by[m.userData.layer] || 0) + 1; out.cityLayers = by; }
console.log(JSON.stringify(out));
process.exit(0);
