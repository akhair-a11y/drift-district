// Reflections keep their colour (owner's report Dec 14: "live reflection bug where suddenly turns black and white").
// The live reflection cube is a small half-float picture of the world round you. One razor-sharp highlight brighter
// than a half float holds (a light glancing off glossy paint or glass edge-on) is stored as infinity; building the
// cube's blurred mips spreads it, the 0/0 maths after it makes NaN, and every reflective surface goes black with white
// bloom round it. It stays that way, because the next cube is drawn from surfaces that reflect the poisoned one.
// safe-shade.js guards three's shared shader chunks against it. This checks:
//  1. the guards are in three's chunks: every material's output and every reflection sample (cube and baked sky);
//  2. every fragment program the game actually compiles carries them: the whole scene drawn, plus each built-in
//     material type reading a live cube (the "Ultra" reflections path, which this GPU-less run can't switch on);
//  3. every material that shows live reflections (glass, chrome, paint, traffic, road) is a built-in one, so it
//     carries the guards (a custom shader there would have to include the chunk itself);
//  4. the maths: a cube face with one over-bright texel, mipped the way the GPU does it, turns NaN / grey without the
//     guard and keeps its colour with it;
//  5. nothing in the scene feeds the shaders NaN after driving, crashes, explosions and nightfall: positions, normals
//     of real (non-zero-area) triangles, instance matrices and colours, material colours and numbers, lights.
// No GPU here. Exit code 1 on any failure.   npm run check:reflect
import { bootGame } from "./headless.mjs";
const m = await bootGame();
const THREE = await import("three");
const SS = await import("../src/game/safe-shade.js");
const Z = m["00"], S = m["35"], V = m["04"], D = m["10"], TW = m["03"], K = m["06"].keys;

let fails = 0;
const fail = (msg) => { fails++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);

// ---- 1. chunks
const n = SS.safeShadeCounts();
if (n.out === 1 && n.physical === 4 && n.basic === 1) ok(`guards in three's chunks (output 1, standard/physical reflections ${n.physical}, basic/lambert/phong reflections ${n.basic})`);
else fail(`guards missing from three's chunks: ${JSON.stringify(n)} (want output 1, physical 4, basic 1; did three's chunk text change?)`);
if (SS.SAFE_MAX * 4 * Math.PI < 65504 && SS.SAFE_MAX >= 64) ok(`the cap (${SS.SAFE_MAX}) leaves bloom its headroom and stays far under the half-float limit`);
else fail(`the cap ${SS.SAFE_MAX} is outside 64..${Math.floor(65504 / 4 / Math.PI)}`);

// ---- 2. compiled programs
const gl = Z.renderer.getContext();
const frags = [];
gl.shaderSource = (sh, src) => { if (/gl_FragColor/.test(src) && !/gl_Position\s*=/.test(src)) frags.push(src); };
const TAG = SS.SAFE_TAG;
// a program uses the output chunk if it carries the chunk's own line; built-in lit materials always do
const usesOut = (src) => src.includes("gl_FragColor.rgb = toneMapping( gl_FragColor.rgb );") || /gl_FragColor = vec4\( outgoingLight/.test(src);
const guardedOut = (src) => !usesOut(src) || src.includes(TAG + " gl_FragColor.r");
const guardedEnv = (src) => !/#define USE_ENVMAP/.test(src) || src.includes(TAG + " envMapColor.r") || src.includes(TAG + " envColor.r");
// the scene as drawn (classic path)
Z.renderer.render(Z.scene, Z.camera);
// the Ultra path: each built-in material type reading a live cube
const cube = new THREE.WebGLCubeRenderTarget(16, { type: THREE.HalfFloatType });
const tmp = new THREE.Scene(), box = new THREE.BoxGeometry(1, 1, 1);
for (const Mat of [THREE.MeshPhysicalMaterial, THREE.MeshStandardMaterial, THREE.MeshBasicMaterial, THREE.MeshLambertMaterial, THREE.MeshPhongMaterial]) {
  tmp.add(new THREE.Mesh(box, new Mat({ envMap: cube.texture })));
}
tmp.add(new THREE.Mesh(box, new THREE.MeshPhysicalMaterial({ envMap: cube.texture, clearcoat: 1, transparent: true, opacity: 0.4 })));
Z.renderer.compile(tmp, Z.camera);
Z.renderer.setRenderTarget(cube, 0); Z.renderer.render(tmp, Z.camera); Z.renderer.setRenderTarget(null);
const withMain = frags.filter(usesOut);
const cubeProgs = frags.filter((s) => /#define ENVMAP_TYPE_CUBE\b/.test(s));
const badOut = frags.filter((s) => !guardedOut(s)), badEnv = frags.filter((s) => !guardedEnv(s));
if (frags.length < 6) fail(`only ${frags.length} fragment programs seen (the check's hook on compiling isn't working)`);
else if (cubeProgs.length < 5) fail(`only ${cubeProgs.length} programs read a live cube (want one per material type)`);
else if (badOut.length || badEnv.length) fail(`${badOut.length} programs without the output guard, ${badEnv.length} reading reflections without the sample guard; first: ${(badOut[0] || badEnv[0]).split("\n").find((l) => /#define SHADER_NAME|ShaderMaterial/.test(l)) || "(unnamed)"}`);
else ok(`all ${frags.length} fragment programs compiled carry the guards (${withMain.length} lit materials, ${cubeProgs.length} reading a live cube)`);

// ---- 3. what shows live reflections is built in
const G = m["21"];
const refl = [...(G.sharedRefl || []), ...(V.reflectList || [])];
const custom = refl.filter((mt) => mt.isShaderMaterial || mt.isRawShaderMaterial);
if (!refl.length) fail("found no reflective materials to check");
else if (custom.length) fail(`${custom.length} reflective materials are custom shaders, which skip the guards`);
else ok(`${refl.length} reflective materials (glass, chrome, paint, traffic, road) are all built-in, so all guarded`);

// ---- 4. the maths
const toHalf = (x) => (Number.isNaN(x) ? NaN : x > 65504 ? Infinity : x);   // what a half-float target stores
const guard = (x) => (x === x ? Math.min(Math.max(x, 0), SS.SAFE_MAX) : 0);
function mipTop(face) {   // box-filter mips down to 1x1, the way generateMipmap averages 2x2 texels
  let w = 128, a = face;
  while (w > 1) {
    const h = w >> 1, b = new Array(h * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) b[y * h + x] = [0, 1, 2].map((c) => toHalf((a[2 * y * w + 2 * x][c] + a[2 * y * w + 2 * x + 1][c] + a[(2 * y + 1) * w + 2 * x][c] + a[(2 * y + 1) * w + 2 * x + 1][c]) / 4));
    a = b; w = h;
  }
  return a[0];
}
const sat = (c) => { const mx = Math.max(...c), mn = Math.min(...c); return mx > 0 ? (mx - mn) / mx : 0; };
const aces = (x) => (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
const face = Array.from({ length: 128 * 128 }, () => [0.25, 0.08, 0.04]);   // a red car's worth of warm colour
const hot = [8e5, 6e5, 4e5];   // the glancing highlight: GGX at three's minimum roughness can top 1e5
const raw = face.map((c, i) => (i === 4321 ? hot.map(toHalf) : c));
const safe = face.map((c, i) => (i === 4321 ? hot.map(guard) : c).map(guard));
const tr = mipTop(raw).map((c) => aces(c * Math.PI)), ts = mipTop(safe).map((c) => aces(c * Math.PI));
if (tr.every(Number.isFinite)) fail(`the unguarded cube stayed finite (${tr.map((x) => x.toFixed(3))}), so this check no longer shows the fault`);
else if (!ts.every(Number.isFinite)) fail(`the guarded cube still goes NaN: ${ts}`);
else if (sat(ts) < 0.5 * sat(face[0].map((c) => aces(c * Math.PI)))) fail(`the guarded cube lost its colour: saturation ${sat(ts).toFixed(2)}`);
else ok(`one over-bright texel turns the blurred reflection to ${tr.map((x) => (Number.isNaN(x) ? "NaN" : x)).join("/")} unguarded; guarded it stays red (saturation ${sat(ts).toFixed(2)})`);

// ---- 5. no NaN fed to the shaders
let t = 0; const step = (k, f) => { for (let i = 0; i < k; i++) { if (f) f(i); t += 1 / 60; S.step(1 / 60, t); } };
const bad = (x) => !Number.isFinite(x);
function scan() {
  const out = new Set(), seen = new Set();
  const nm = (o) => { const p = []; for (let x = o; x && p.length < 3; x = x.parent) p.push(x.name || x.type); return p.join("<"); };
  Z.scene.traverse((o) => {
    if (o.isLight && (bad(o.intensity) || [o.color.r, o.color.g, o.color.b].some(bad))) out.add(`light ${o.type} ${nm(o)}`);
    if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return;
    o.updateMatrixWorld();
    if (o.matrixWorld.elements.some(bad)) out.add(`placement ${nm(o)}`);
    const g = o.geometry;
    if (g && !seen.has(g.uuid)) {
      seen.add(g.uuid);
      const P = g.attributes.position, N = g.attributes.normal;
      if (P && P.array.some(bad)) out.add(`positions ${nm(o)}`);
      if (N && N.array.some(bad)) out.add(`normals ${nm(o)}`);
      if (P && N && o.isMesh) {   // a real triangle whose three normals are all zero shades as NaN
        const idx = g.index, nt = idx ? idx.count / 3 : P.count / 3, z = (i) => N.getX(i) ** 2 + N.getY(i) ** 2 + N.getZ(i) ** 2 < 1e-12;
        for (let f = 0; f < nt; f++) {
          const a = idx ? idx.getX(3 * f) : 3 * f, b = idx ? idx.getX(3 * f + 1) : 3 * f + 1, c = idx ? idx.getX(3 * f + 2) : 3 * f + 2;
          if (!(z(a) && z(b) && z(c))) continue;
          const u = [P.getX(b) - P.getX(a), P.getY(b) - P.getY(a), P.getZ(b) - P.getZ(a)], v = [P.getX(c) - P.getX(a), P.getY(c) - P.getY(a), P.getZ(c) - P.getZ(a)];
          if (Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) > 1e-8) { out.add(`zero normals on a real triangle ${nm(o)}`); break; }
        }
      }
    }
    if (o.isInstancedMesh) {
      if (o.instanceMatrix.array.subarray(0, o.count * 16).some(bad)) out.add(`instance placement ${nm(o)}`);
      if (o.instanceColor && o.instanceColor.array.subarray(0, o.count * 3).some((x) => bad(x) || x < 0)) out.add(`instance colour ${nm(o)}`);
    }
    for (const mt of [].concat(o.material || [])) {
      for (const k of ["color", "emissive", "specular", "sheen"]) { const c = mt[k]; if (c && c.isColor && [c.r, c.g, c.b].some((x) => bad(x) || x < 0)) out.add(`${k} of ${mt.type} on ${nm(o)}`); }
      for (const k of ["emissiveIntensity", "opacity", "roughness", "metalness", "envMapIntensity", "clearcoat", "clearcoatRoughness", "reflectivity", "transmission"]) if (k in mt && bad(mt[k])) out.add(`${k} of ${mt.type} on ${nm(o)}`);
      if (mt.uniforms) for (const [k, u] of Object.entries(mt.uniforms)) { const v = u.value; if ((typeof v === "number" && bad(v)) || (v && (v.isColor || v.isVector2 || v.isVector3 || v.isVector4) && v.toArray().some(bad))) out.add(`uniform ${k} on ${nm(o)}`); }
    }
  });
  return [...out];
}
const stages = [
  ["start", () => {}],
  ["driving", () => step(300, () => { K.f = true; })],
  ["hard turns at speed", () => { step(420, (i) => { K.f = true; K.l = i % 120 < 60; K.r = i % 120 >= 60; }); K.f = K.l = K.r = false; }],
  ["explosions round the car", () => { for (let i = 0; i < 6; i++) { const c = V.car.pos; D.explodeAt(c.x + 3 + i, c.z + 2, c.y, 1); step(30); } step(120); }],
  ["nightfall", () => { TW.set_tod(22.5); TW.set_lastBakeTod(-99); step(120); }],
];
for (const [name, run] of stages) {
  run();
  const r = scan();
  if (r.length) fail(`after ${name}: NaN or negative values reach the shaders: ${r.slice(0, 6).join(" | ")}${r.length > 6 ? ` (+${r.length - 6})` : ""}`);
  else ok(`after ${name}: nothing in the scene feeds the shaders NaN`);
}
console.log(fails ? `\n${fails} reflection check(s) failed` : "\nreflections keep their colour");
process.exit(fails ? 1 : 0);
