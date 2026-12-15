// Ground texture for the new map (R17, B-map; Sir: "grounds need more texture").
// The ground keeps its own colours; this adds surface detail on top: a fine detail map that darkens and lightens
// the colour a little, and a matching bump (normal) for the light to catch, for four surfaces: asphalt, grass,
// dirt and pavement. The textures are drawn by code at start-up (tileable noise, no image files to download), and
// each one is laid by world position at two sizes and angles plus a slow large-scale shade, so no tile repeat
// shows. The materials keep their colours, draw order and rain wetness; only their shader gets the extra lines.
// Browser only: headless checks (no document) skip all of it, and the game looks the same without it.
import * as THREE from "three";
import { NEWMAP } from "./map-mode.js";
import { renderer } from "./00-scene.js";

export const GROUND_TEX = { applied: [] };
const SIZE = 512;

// ---------------- tileable noise ----------------
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
// value noise with period p cells over the texture (wraps at the edges)
function valueNoise(p, seed) {
  const R = rng(seed), g = new Float32Array(p * p);
  for (let i = 0; i < g.length; i++) g[i] = R();
  return (u, v) => {   // u, v in 0..1
    const x = u * p, y = v * p, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = (i, j) => g[((j % p) + p) % p * p + (((i % p) + p) % p)];
    const top = a(x0, y0) + (a(x0 + 1, y0) - a(x0, y0)) * sx, bot = a(x0, y0 + 1) + (a(x0 + 1, y0 + 1) - a(x0, y0 + 1)) * sx;
    return top + (bot - top) * sy;
  };
}
function fbm(base, oct, seed) {
  const N = [];
  for (let o = 0; o < oct; o++) N.push(valueNoise(base << o, seed + o * 101));
  return (u, v) => { let s = 0, a = 0.5, t = 0; for (const n of N) { s += n(u, v) * a; t += a; a *= 0.5; } return s / t; };
}
// a height field for each surface, 0..1
const SURF = {
  asphalt(seed) {
    const fine = fbm(32, 4, seed), grit = valueNoise(256, seed + 7), patch = fbm(4, 3, seed + 13), R = rng(seed + 3);
    const stones = new Float32Array(SIZE * SIZE);
    for (let k = 0; k < 2600; k++) { const x = (R() * SIZE) | 0, y = (R() * SIZE) | 0, v = R() < 0.5 ? 0.9 : 0.15; stones[y * SIZE + x] = v; stones[y * SIZE + ((x + 1) % SIZE)] = v * 0.8 + 0.1; }
    return (u, v, i) => {
      let h = 0.5 + (fine(u, v) - 0.5) * 0.7 + (grit(u, v) - 0.5) * 0.45;
      if (stones[i]) h = h * 0.4 + stones[i] * 0.6;
      const p = patch(u, v); if (p > 0.66) h -= 0.12;   // an older, darker patch now and then
      return h;
    };
  },
  grass(seed) {
    const clump = fbm(8, 3, seed), blade = valueNoise(256, seed + 5), streak = fbm(64, 2, seed + 9);
    return (u, v) => 0.5 + (clump(u, v) - 0.5) * 0.9 + (blade(u, v) - 0.5) * 0.55 + (streak(u, v) - 0.5) * 0.35;
  },
  dirt(seed) {
    const clod = fbm(16, 4, seed), big = fbm(4, 2, seed + 3), grit = valueNoise(256, seed + 11), R = rng(seed + 1);
    const peb = new Float32Array(SIZE * SIZE);
    for (let k = 0; k < 700; k++) { const x = (R() * SIZE) | 0, y = (R() * SIZE) | 0, r = 1 + R() * 2.2; for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const d = Math.hypot(dx, dy); if (d < r) peb[((y + dy + SIZE) % SIZE) * SIZE + ((x + dx + SIZE) % SIZE)] = Math.max(peb[((y + dy + SIZE) % SIZE) * SIZE + ((x + dx + SIZE) % SIZE)], 1 - d / r); } }
    return (u, v, i) => 0.5 + (clod(u, v) - 0.5) * 0.9 + (big(u, v) - 0.5) * 0.5 + (grit(u, v) - 0.5) * 0.3 + peb[i] * 0.3;
  },
  pavement(seed) {
    const blot = fbm(8, 3, seed), grit = valueNoise(256, seed + 4), fine = fbm(64, 2, seed + 8);
    return (u, v) => 0.5 + (blot(u, v) - 0.5) * 0.45 + (grit(u, v) - 0.5) * 0.35 + (fine(u, v) - 0.5) * 0.3;
  },
};
// RGB texture: R = detail (0.5 means no change), G and B = the bump's x and z slope
export function makeTexture(kind, seed, bump) {
  const H = new Float32Array(SIZE * SIZE), f = SURF[kind](seed);
  let mean = 0;
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) { const i = y * SIZE + x, h = f(x / SIZE, y / SIZE, i); H[i] = h; mean += h; }
  mean /= H.length;
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const i = y * SIZE + x;
    const dx = H[y * SIZE + ((x + 1) % SIZE)] - H[y * SIZE + ((x - 1 + SIZE) % SIZE)];
    const dz = H[((y + 1) % SIZE) * SIZE + x] - H[((y - 1 + SIZE) % SIZE) * SIZE + x];
    data[i * 4] = Math.max(0, Math.min(255, (0.5 + (H[i] - mean)) * 255));
    data[i * 4 + 1] = Math.max(0, Math.min(255, (0.5 - dx * bump) * 255));
    data[i * 4 + 2] = Math.max(0, Math.min(255, (0.5 - dz * bump) * 255));
    data[i * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

// ---------------- the shader lines ----------------
const undo = [];
// o: { tex, tex2 (optional second surface, mixed in where the vertex colour is not green), tile (m), amp, bump }
export function addDetail(mat, key, o) {
  if (!mat || mat.userData.groundTex) return;
  mat.userData.groundTex = key;
  const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey;
  undo.push(() => { mat.onBeforeCompile = prev; mat.customProgramCacheKey = prevKey; delete mat.userData.groundTex; mat.needsUpdate = true; });
  const U = { gtA: { value: o.tex }, gtB: { value: o.tex2 || o.tex }, gtP: { value: new THREE.Vector4(1 / o.tile, 1 / (o.tile * 2.37), o.amp, o.bump) } };
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev.call(mat, sh, r);
    Object.assign(sh.uniforms, U);
    sh.vertexShader = "varying vec3 vGtW;\n" + sh.vertexShader.replace("#include <project_vertex>", `#include <project_vertex>
      { vec4 gw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          gw = instanceMatrix * gw;
        #endif
        vGtW = (modelMatrix * gw).xyz; }`);
    sh.fragmentShader = `varying vec3 vGtW;
      uniform sampler2D gtA; uniform sampler2D gtB; uniform vec4 gtP;
      float gtHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float gtNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(gtHash(i), gtHash(i + vec2(1.0, 0.0)), f.x), mix(gtHash(i + vec2(0.0, 1.0)), gtHash(i + vec2(1.0, 1.0)), f.x), f.y); }
      vec3 gtSample(sampler2D t, vec2 w) {
        vec3 a = texture2D(t, w * gtP.x).rgb;
        vec2 rw = mat2(0.8, -0.6, 0.6, 0.8) * w;
        vec3 b = texture2D(t, rw * gtP.y + 0.37).rgb;
        vec2 bs = (b.gb - 0.5) * mat2(0.8, -0.6, 0.6, 0.8);   // turn the second sample's slope back
        float m = gtNoise(w * 0.06);
        return vec3(mix(a.r, b.r, m), mix(a.gb - 0.5, bs, m));
      }
      vec3 gtD = vec3(0.5, 0.0, 0.0); float gtFade = 1.0;
      ` + sh.fragmentShader
      .replace("#include <color_fragment>", `#include <color_fragment>
        {
          gtFade = clamp(1.4 - length(vGtW - cameraPosition) / 220.0, 0.3, 1.0);
          vec3 a = gtSample(gtA, vGtW.xz);
          #if defined(USE_COLOR)
            float green = clamp((vColor.g - max(vColor.r, vColor.b)) * 8.0, 0.0, 1.0);
            gtD = mix(gtSample(gtB, vGtW.xz), a, green);
          #else
            gtD = a;
          #endif
          float macro = gtNoise(vGtW.xz * 0.021) * 0.6 + gtNoise(vGtW.xz * 0.083) * 0.4;
          diffuseColor.rgb *= (1.0 + (gtD.x - 0.5) * 2.0 * gtP.z * gtFade) * (0.93 + macro * 0.14);
        }`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        normal = normalize(normal + (viewMatrix * vec4(gtD.y, 0.0, gtD.z, 0.0)).xyz * gtP.w * gtFade);`);
  };
  mat.customProgramCacheKey = () => (prevKey ? prevKey.call(mat) : "") + "|gt:" + key;
  mat.needsUpdate = true;
  GROUND_TEX.applied.push(key);
}

// find the ground meshes the new map draws and give each surface its texture (once, after the city is built)
export function applyGroundTextures(scene) {
  // headless checks run in Node (no graphics): leave the materials alone there
  if (!NEWMAP || (typeof process !== "undefined" && process.versions && process.versions.node) || GROUND_TEX.applied.length) return;
  const T = { asphalt: makeTexture("asphalt", 11, 5), grass: makeTexture("grass", 23, 4), dirt: makeTexture("dirt", 37, 6), pavement: makeTexture("pavement", 41, 3) };
  scene.traverse((m) => {
    if (!m.isMesh || !m.material || Array.isArray(m.material)) return;
    const L = m.userData.groundLayer, mat = m.material;
    if (L === "asphalt") addDetail(mat, "asphalt", { tex: T.asphalt, tile: 3.2, amp: 0.22, bump: 0.35 });
    else if (L === "sidewalk" && mat.userData.groundDecalY === 0.07) addDetail(mat, "pavement", { tex: T.pavement, tile: 2.6, amp: 0.16, bump: 0.2 });
    else if (L === "kerb") addDetail(mat, "kerb", { tex: T.pavement, tile: 1.7, amp: 0.12, bump: 0.15 });
    else if (L === "site pad") addDetail(mat, "pad", { tex: T.pavement, tile: 3.5, amp: 0.18, bump: 0.2 });
    else if (L === "terrain" && mat.vertexColors) addDetail(mat, "terrain", { tex: T.grass, tex2: T.dirt, tile: 2.2, amp: 0.3, bump: 0.45 });
    else if (L === "terrain") addDetail(mat, "dirt", { tex: T.dirt, tile: 2.8, amp: 0.3, bump: 0.45 });
  });
  // safety net: if a graphics driver can't compile the new lines, put every material back the way it was
  let tries = 0;
  const guard = () => {
    const progs = (renderer && renderer.info && renderer.info.programs) || [];
    const broken = progs.some((p) => p.diagnostics && !p.diagnostics.runnable && String(p.cacheKey).includes("|gt:"));
    if (broken) { for (const u of undo) u(); GROUND_TEX.reverted = true; console.warn("ground-tex: shader failed, ground textures off"); return; }
    if (++tries < 15) setTimeout(guard, 2000);
  };
  setTimeout(guard, 2000);
}
