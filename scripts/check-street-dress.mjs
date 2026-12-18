// Street dressing and ground texture on the new map (R17, B-map: src/game/street-dress.js, src/game/ground-tex.js):
//  1. the sidewalks were rebuilt: no sidewalk lies on another road's asphalt (Harbor Boulevard, cul-de-sac stems)
//     and junction corners are filled (the sidewalk reaches the crossing road's edge);
//  2. every sidewalk has its kerb (top stone and face), and the old sidewalk mesh now holds the new geometry;
//  3. bollards: some at town corners, none on a road (half a metre to spare), none inside a building, each solid;
//  4. ground texture: the shader lines hook into three.js lines that exist (so they can't silently do nothing),
//     and the headless game is left untouched by them;
//  5. it costs little: the dressing builds in under 1.5 s.
// Exit code 1 on any failure.   npm run check:dressing
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const D = await import("../src/game/street-dress.js");
const { NET } = await import("../src/game/road-net.js");
const { scene } = await import("../src/game/00-scene.js");
const { nearColliders } = await import("../src/game/01-city-layout.js");
const { NEWMAP } = await import("../src/game/map-mode.js");
const { DRESS, onOtherRoad } = D;
D.finishStreetDress();   // the bollards go in on the first frame
let bad = 0;
const fail = (msg) => { bad++; if (bad < 30) console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
if (!NEWMAP) { console.log("old map: street dressing is new-map only, nothing to check"); process.exit(0); }
if (!DRESS.built) { console.log("FAIL street dressing never built"); process.exit(1); }

// 1 + 2: the sidewalk mesh
const walk = scene.children.find((o) => o.isMesh && o.userData.groundLayer === "sidewalk" && o.userData.streetDress);
const kerb = scene.children.find((o) => o.isMesh && o.userData.groundLayer === "kerb");
if (!walk) fail("the old sidewalk mesh wasn't found or wasn't replaced");
if (!kerb) fail("no kerb mesh");
if (walk) {
  const P = walk.geometry.attributes.position.array;
  let tris = 0, over = 0, worst = null;
  for (let i = 0; i < P.length; i += 9) {
    tris++;
    const x = (P[i] + P[i + 3] + P[i + 6]) / 3, y = (P[i + 1] + P[i + 4] + P[i + 7]) / 3 - 0.07, z = (P[i + 2] + P[i + 5] + P[i + 8]) / 3;
    // the centre of a sidewalk triangle may sit on its own road's edge only; test against every road with a small inset
    if (onOtherRoad(x, z, y, -1, -0.4)) { over++; worst ||= [x, z]; }
  }
  if (over > tris * 0.002) fail(`${over} of ${tris} sidewalk triangles lie on a road's asphalt, first near (${worst[0].toFixed(0)}, ${worst[1].toFixed(0)})`);
  else ok(`sidewalks: ${tris} triangles, ${over} touching a road (allowed up to 0.2%); ${DRESS.cut} pieces trimmed at crossings`);
  // corners: at most junctions where two town roads with sidewalks meet square, some sidewalk comes close to the corner
  let corners = 0, filled = 0;
  const pts = [];
  for (let i = 0; i < P.length; i += 9) pts.push([(P[i] + P[i + 3] + P[i + 6]) / 3, (P[i + 2] + P[i + 5] + P[i + 8]) / 3]);
  const near = new Map();
  for (const [x, z] of pts) { const k = Math.floor(x / 8) * 1000 + Math.floor(z / 8); (near.get(k) || near.set(k, []).get(k)).push([x, z]); }
  for (const n of NET.nodes) {
    if (n.arms.length !== 4 || n.ring) continue;
    const es = n.arms.map((a) => NET.edges[a.e]);
    if (!es.every((e) => e.walk > 0 && (e.cls === "st" || e.cls === "av"))) continue;
    const h = Math.max(...es.map((e) => e.w / 2)), w = Math.min(...es.map((e) => e.walk));
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      corners++;
      const cx = n.x + sx * (h + w / 2), cz = n.z + sz * (h + w / 2);
      let hit = false;
      for (let gx = -1; gx <= 1 && !hit; gx++) for (let gz = -1; gz <= 1 && !hit; gz++)
        for (const [x, z] of near.get((Math.floor(cx / 8) + gx) * 1000 + Math.floor(cz / 8) + gz) || []) if (Math.hypot(x - cx, z - cz) < w * 0.9 + 0.6) { hit = true; break; }
      if (hit) filled++;
    }
  }
  if (corners && filled < corners * 0.8) fail(`only ${filled} of ${corners} square town corners have sidewalk at the corner`);
  else ok(`corners: ${filled} of ${corners} square town corners have sidewalk at the corner`);
}
if (kerb && DRESS.kerbLen < 1000) fail(`kerb only ${DRESS.kerbLen.toFixed(0)} m long`);
else if (kerb) ok(`kerbs: ${(DRESS.kerbLen / 1000).toFixed(1)} km`);

// 3: bollards
const B = DRESS.bollards;
if (B.length < 30) fail(`only ${B.length} bollards`);
let onRoad = 0, inside = 0, notSolid = 0;
for (const b of B) {
  if (onOtherRoad(b.x, b.z, b.y - 0.07, -1, 0.2)) onRoad++;
  const cs = nearColliders(b.x, b.z, 1);
  if (cs.some((c) => c.h > b.y + 2 && !(c.y0 > b.y + 0.5) && b.x > c.x0 && b.x < c.x1 && b.z > c.z0 && b.z < c.z1)) inside++;
  if (!cs.some((c) => c.h <= b.y + 1.01 && b.x > c.x0 - 0.01 && b.x < c.x1 + 0.01 && b.z > c.z0 - 0.01 && b.z < c.z1 + 0.01)) notSolid++;
}
if (onRoad) fail(`${onRoad} bollards on a road`);
if (inside) fail(`${inside} bollards inside a building`);
if (notSolid) fail(`${notSolid} bollards have no collider`);
if (!onRoad && !inside && !notSolid && B.length >= 30) ok(`corner hydrants: ${B.length}, all off the roads, out of buildings, solid`);
// the hydrant is the real CC0 model, baked in two levels of detail, and the per-frame pick fills them
{
  const { HYDRANT } = await import("../src/game/models/hydrant.js");
  const bad = ["near", "far"].filter((k) => !HYDRANT[k] || Buffer.from(HYDRANT[k].idx, "base64").length !== HYDRANT[k].tris * 6 || HYDRANT[k].tris < 300);
  if (bad.length || HYDRANT.near.tris > 8000 || HYDRANT.far.tris > 2000 || HYDRANT.height < 0.6 || HYDRANT.height > 1.1) fail(`hydrant model: bad levels ${bad.join(",")} or size`);
  else ok(`hydrant model: ${HYDRANT.near.tris} / ${HYDRANT.far.tris} triangles, ${HYDRANT.height.toFixed(2)} m tall`);
  const sc = await import("../src/game/00-scene.js");
  const B0 = DRESS.bollards[0];
  if (sc.camera && B0) {
    sc.camera.position.set(B0.x + 3, B0.y + 2, B0.z);
    D.finishStreetDress();
    if (!DRESS.drawn || DRESS.drawn.near < 1) fail(`no detailed hydrant drawn next to the camera (${JSON.stringify(DRESS.drawn)})`);
    else ok(`hydrants drawn from a corner: ${DRESS.drawn.near} near, ${DRESS.drawn.far} far`);
  }
}

// 4: ground texture hooks
const { readFileSync } = await import("node:fs");
const src = readFileSync(new URL("../src/game/ground-tex.js", import.meta.url), "utf8");
const lib = (f) => readFileSync(new URL("../node_modules/three/src/renderers/shaders/ShaderLib/" + f, import.meta.url), "utf8");
const hooks = [...src.matchAll(/replace\("(#include <[a-z_]+>)"/g)].map((x) => x[1]);
if (hooks.length < 3) fail(`ground-tex.js: expected 3 shader hooks, found ${hooks.length}`);
for (const h of hooks) {
  const file = h.includes("vertex") ? "meshphysical_vert.glsl.js" : "meshphysical_frag.glsl.js";
  if (!lib(file).includes(h)) fail(`ground-tex.js hooks "${h}", which three.js's ${file} doesn't have`);
}
const touched = [];
scene.traverse((o) => { if (o.isMesh && o.material && o.material.userData && o.material.userData.groundTex) touched.push(o.material.userData.groundTex); });
if (touched.length) fail(`headless game got ground texture on ${touched.length} materials (should be browser only)`);
// build one texture and patch a scratch material with a real three.js standard shader: every hook must land
{
  const THREE = await import("three");
  const G = await import("../src/game/ground-tex.js");
  // the packed photo maps exist, are WebP, and match the set ground-tex.js loads
  const { statSync } = await import("node:fs");
  for (const [k, g] of Object.entries(G.GROUND_SET)) {
    const f = new URL("../public/tex/ground/" + g.file, import.meta.url);
    let b = null; try { b = readFileSync(f); } catch (e) { fail(`ground texture ${k}: public/tex/ground/${g.file} missing`); continue; }
    if (b.toString("latin1", 0, 4) !== "RIFF" || b.toString("latin1", 8, 12) !== "WEBP") fail(`ground texture ${k}: ${g.file} is not a WebP image`);
    if (statSync(f).size < 20000 || statSync(f).size > 400000) fail(`ground texture ${k}: ${g.file} is ${statSync(f).size} bytes (expected a 512 px photo map)`);
  }
  if (!readFileSync(new URL("../public/tex/ground/CREDITS.md", import.meta.url), "utf8").includes("CC0")) fail("ground texture: CREDITS.md has no licence line");
  const t = new THREE.Texture(), lo = 0, hi = 0;
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true });
  G.addDetail(mat, "scratch", { tex: t, tile: 2, amp: 0.3, bump: 0.4 });
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  mat.onBeforeCompile(sh, null);
  if (!sh.vertexShader.includes("vGtW = (modelMatrix")) fail("ground texture: vertex hook didn't land");
  if (!sh.fragmentShader.includes("gtSample(gtA, vGtW.xz)")) fail("ground texture: colour hook didn't land");
  if (!sh.fragmentShader.includes("gtP.w * gtFade")) fail("ground texture: bump hook didn't land");
  if (!sh.uniforms.gtA || !sh.uniforms.gtP) fail("ground texture: uniforms missing");
  if (!String(mat.customProgramCacheKey()).includes("|gt:scratch")) fail("ground texture: program key missing");
  ok(`ground texture: ${hooks.length} shader hooks land in three.js's standard shader; ${Object.keys(G.GROUND_SET).length} photo maps (ambientCG, CC0) present; headless untouched`);
}

// 5: cost
if (!(DRESS.ms >= 0)) fail("no build time recorded");
else if (DRESS.ms > 1500) fail(`dressing took ${(DRESS.ms / 1000).toFixed(2)} s to build`);
else ok(`cost: ${DRESS.ms.toFixed(0)} ms at start-up (${DRESS.pieces} sidewalk pieces checked)`);
// 6: drive over a real corner at parking speed and at speed, including online.
{
  const { camera, net } = m["00"], V = m["04"], P = m["05"];
  V.set_car(V.ownCar);
  const v = V.car, messages = [];
  const friend = "other";
  for (const [i, speed] of [[0, 2], [1, 42]]) {
    if (i) {
      net.state = "on"; net.id = net.host = "me"; net.peers.set(friend, { id: friend });
      net.ws = { readyState: 1, send(s) { messages.push(JSON.parse(s)); } };
    }
    const b = B[i], dx = Math.sin(b.ry), dz = Math.cos(b.ry);
    camera.position.set(b.x, b.y + 3, b.z);
    D.finishStreetDress();
    const count = DRESS.drawn.near, hp = v.health;
    v.heading = b.ry; v.vel.set(dx * speed, 0, dz * speed);
    v.pos.set(b.x - dx * (v.halfL + .25), b.y - .07, b.z - dz * (v.halfL + .25));
    v.lastGH = v.pos.y;
    const dt = 1 / 30;
    for (let n = 0; n < 12 && !b.collider.off; n++) m["34"].simVehicle(v, dt, {f:true, steer:0});
    const after = v.vel.x * dx + v.vel.z * dz;
    if (!b.collider.off || nearColliders(b.x,b.z,1).includes(b.collider)) fail("collision still active");
    if (after < speed * .9 || v.health !== hp) fail("hydrant stopped or damaged car");
    const head = P.pHead;
    D.finishStreetDress(dt);
    if (DRESS.drawn.near !== count - 1 || !P.parts[head].alive || P.parts[head].v.y < 8 || head === P.pHead) fail("no water or model still visible");
    if (D.breakHydrant(i)) fail("duplicate jet");
    ok(`hydrant at ${speed} m/s, forward speed ${after.toFixed(1)} m/s`);
  }
  const hits = messages.filter(msg => msg.k === "hydrant" && msg.to === friend && msg.i === 1);
  if (hits.length !== 1) fail("expected one peer message");
  m["23"].directMsg({f:friend, k:"hydrant", i:2});
  if (!B[2].collider.off) fail("peer impact ignored");
  for (let n = 0; n < 330; n++) D.finishStreetDress(1 / 60);
  const head = P.pHead;
  D.finishStreetDress(1 / 30);
  if (head !== P.pHead) fail("water still spraying");
}

console.log(bad ? `\nstreet dressing: ${bad} failure(s)` : "\nstreet dressing: all good");
process.exit(bad ? 1 : 0);
