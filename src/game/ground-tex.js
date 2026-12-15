// Ground texture for the new map (R17, B-map; Sir: "grounds need more texture", "take inspiration from online models").
// Real photo-scanned ground from ambientCG (CC0, public/tex/ground/CREDITS.md): Asphalt010 for the roads, Grass004
// for grass, Ground015 for dirt, PavingStones006 for sidewalks, kerbs and lot pads. tools/ground-tex/pack.py packs
// each into one 512 px image (R = the photo's light and dark around its average, G/B = its normal map), and this
// file lays them on the ground by world position: the ground keeps its own colours and gets the photo's grain,
// joints and blades on top, plus a matching bump for the light to catch. Each image is sampled at two sizes and
// angles with a slow large-scale shade, so no tile repeat shows. Draw order and rain wetness are unchanged.
// Browser only: headless checks (Node) skip all of it, and the game looks the same without it.
import * as THREE from "three";
import { NEWMAP } from "./map-mode.js";
import { renderer } from "./00-scene.js";

export const GROUND_TEX = { applied: [] };
// the packed images (public/tex/ground/) and the real-world size one image covers, in metres
export const GROUND_SET = {
  asphalt: { file: "asphalt.webp", source: "ambientCG Asphalt010", tile: 2.4 },
  grass: { file: "grass.webp", source: "ambientCG Grass004", tile: 2.0 },
  dirt: { file: "dirt.webp", source: "ambientCG Ground015", tile: 2.2 },
  pavement: { file: "pavement.webp", source: "ambientCG PavingStones006", tile: 2.6 },
};
const IS_NODE = typeof process !== "undefined" && !!(process.versions && process.versions.node);
function loadTex(kind) {
  const base = (import.meta.env && import.meta.env.BASE_URL) || "/";
  const t = new THREE.TextureLoader().load(base + "tex/ground/" + GROUND_SET[kind].file);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 4;
  return t;   // linear data, not colour: no sRGB decode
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
        float m = gtNoise(w * 0.06)${o.one ? " * 0.0" : ""};   // laid patterns (paving) keep one direction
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
  if (!NEWMAP || IS_NODE || GROUND_TEX.applied.length) return;
  const T = { asphalt: loadTex("asphalt"), grass: loadTex("grass"), dirt: loadTex("dirt"), pavement: loadTex("pavement") }, S = GROUND_SET;
  scene.traverse((m) => {
    if (!m.isMesh || !m.material || Array.isArray(m.material)) return;
    const L = m.userData.groundLayer, mat = m.material;
    if (L === "asphalt") addDetail(mat, "asphalt", { tex: T.asphalt, tile: S.asphalt.tile, amp: 0.55, bump: 1.0 });
    else if (L === "sidewalk" && mat.userData.groundDecalY === 0.07) addDetail(mat, "pavement", { tex: T.pavement, tile: S.pavement.tile, amp: 0.28, bump: 0.8, one: true });
    else if (L === "kerb") addDetail(mat, "kerb", { tex: T.asphalt, tile: 1.6, amp: 0.14, bump: 0.4 });
    else if (L === "site pad") addDetail(mat, "pad", { tex: T.asphalt, tile: 3.0, amp: 0.22, bump: 0.6 });
    else if (L === "terrain" && mat.vertexColors) addDetail(mat, "terrain", { tex: T.grass, tex2: T.dirt, tile: S.grass.tile, amp: 0.38, bump: 0.9 });
    else if (L === "terrain") addDetail(mat, "dirt", { tex: T.dirt, tile: S.dirt.tile, amp: 0.36, bump: 0.9 });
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
