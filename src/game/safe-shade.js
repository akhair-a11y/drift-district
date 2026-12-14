// Keeps one bad pixel from turning every reflection black and white.
// The live reflection cube is a small half-float picture of the world around you. A razor-sharp highlight
// (a light glancing off glossy paint or glass edge-on) can come out bigger than a half float holds; it is
// stored as "infinity", and the 0/0 and inf-inf maths that follow turn it into NaN. Building the cube's
// blurred mips spreads that one texel over whole faces, so every reflective surface goes black (NaN) with
// white bloom round it (bloom clamps it) — and it stays that way, because next frame's cube is drawn from
// surfaces that reflect the poisoned one. Two guards stop it, both in three's shared shader chunks so every
// built-in material (and anything that includes the chunk) gets them:
//  1. every material's colour leaves the shader finite: NaN -> 0, clamped to 0..SAFE_MAX (far above anything
//     the screen or bloom can show, far below the half-float limit, even after mip averaging);
//  2. every reflection sample is cleaned the same way, so a cube that was already poisoned heals within a cycle.
// Must run before the first material is compiled (00-scene init calls it first thing).
import * as THREE from "three";

export const SAFE_MAX = 512;
export const SAFE_TAG = "/* dd-safe */";
const clean = (v) => `${SAFE_TAG} ${v}.r = ${v}.r == ${v}.r ? ${v}.r : 0.0; ${v}.g = ${v}.g == ${v}.g ? ${v}.g : 0.0; ${v}.b = ${v}.b == ${v}.b ? ${v}.b : 0.0; ${v}.rgb = clamp(${v}.rgb, 0.0, ${SAFE_MAX.toFixed(1)});`;

const PATCHES = [
  // (1) the first chunk after each material writes gl_FragColor
  ["tonemapping_fragment", (s) => `\n${clean("gl_FragColor")}\n${s}`],
  // (2) reflection samples: standard/physical (both functions) and basic/lambert/phong
  ["envmap_physical_pars_fragment", (s) => s.split("envMapColor.rgb = envMapTexelToLinear( envMapColor ).rgb;").join(`envMapColor.rgb = envMapTexelToLinear( envMapColor ).rgb; ${clean("envMapColor")}`)],
  ["envmap_physical_pars_fragment", (s) => s.split("vec4 envMapColor = textureCubeUV( envMap, worldNormal, 1.0 );").join(`vec4 envMapColor = textureCubeUV( envMap, worldNormal, 1.0 ); ${clean("envMapColor")}`)],
  ["envmap_physical_pars_fragment", (s) => s.split("vec4 envMapColor = textureCubeUV( envMap, reflectVec, roughness );").join(`vec4 envMapColor = textureCubeUV( envMap, reflectVec, roughness ); ${clean("envMapColor")}`)],
  ["envmap_fragment", (s) => s.split("#ifdef ENVMAP_BLENDING_MULTIPLY").join(`${clean("envColor")}\n\t#ifdef ENVMAP_BLENDING_MULTIPLY`)],
];

export function installSafeShade() {
  const C = THREE.ShaderChunk;
  if (C.tonemapping_fragment.includes(SAFE_TAG)) return;
  for (const [k, f] of PATCHES) C[k] = f(C[k]);
}
// how many guards each chunk carries (for the check)
export function safeShadeCounts() {
  const C = THREE.ShaderChunk, n = (k) => C[k].split(SAFE_TAG).length - 1;
  return { out: n("tonemapping_fragment"), physical: n("envmap_physical_pars_fragment"), basic: n("envmap_fragment") };
}
