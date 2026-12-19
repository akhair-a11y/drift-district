// Stage 28.1: the water's look (new map). One surface at the sea's level over the lake, the channel and the sea:
//  - near the city a grid (8 m) that knows the depth under each point: turquoise and see-through in the shallows,
//    deep blue out at sea, a band of foam where it meets the shore; a ring plane carries the deep colour to the horizon;
//  - Ultra graphics: the surface moves (small waves on the lake and the channel, bigger swell out at sea) and catches
//    the sky's reflection; Classic: animate the two wave bands already used for shoreline foam;
//  - from under the surface (the camera in the water) a blue-green tint over the screen.
// Data only from water.js / terrain.js; nothing here changes how anything moves.
import * as THREE from "three";
import { scene } from "./00-scene.js";
import { ui } from "./ctx.js";
import { terrainAt } from "./terrain.js";
import { waterAt } from "./water.js";

const CELL = 8;
const U = { uTime: { value: 0 }, uWave: { value: 1 } };
let tint = null;

export function buildWaterLook(plan, area) {
  const Y = plan.SEA_Y;
  const x0 = Math.floor(area.x0 / CELL) * CELL, x1 = Math.ceil(area.x1 / CELL) * CELL;
  const z0 = Math.floor(area.z0 / CELL) * CELL, z1 = Math.ceil(area.z1 / CELL) * CELL;
  const nx = (x1 - x0) / CELL + 1, nz = (z1 - z0) / CELL + 1;
  const P = new Float32Array(nx * nz * 3), Dp = new Float32Array(nx * nz), wet = new Uint8Array(nx * nz), idx = [];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + i * CELL, z = z0 + j * CELL, k = j * nx + i;
    P[k * 3] = x; P[k * 3 + 1] = Y; P[k * 3 + 2] = z;
    const d = Y - terrainAt(x, z);
    Dp[k] = d;
    wet[k] = d > -0.6 ? 1 : 0;   // (a point a little above the water still carries a cell that dips under it)
  }
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, e = c + 1;
    if (!(wet[a] || wet[b] || wet[c] || wet[e])) continue;   // dry land: no water drawn
    idx.push(a, c, b, b, c, e);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(P, 3));
  g.setAttribute("wDepth", new THREE.BufferAttribute(Dp, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mat = waterMat();
  const near = new THREE.Mesh(g, mat);
  near.userData.groundLayer = "sea";
  near.renderOrder = 2;
  near.onBeforeRender = (renderer, sc, cam) => frame(cam);
  scene.add(near);
  // the deep sea out to the horizon: a big plane with the grid's square cut out of it
  const sh = new THREE.Shape([new THREE.Vector2(-2500, -2500), new THREE.Vector2(2500, -2500), new THREE.Vector2(2500, 2500), new THREE.Vector2(-2500, 2500)]);
  sh.holes.push(new THREE.Path([new THREE.Vector2(x0, -z0), new THREE.Vector2(x0, -z1), new THREE.Vector2(x1, -z1), new THREE.Vector2(x1, -z0)]));
  const rg = new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2);
  rg.setAttribute("wDepth", new THREE.BufferAttribute(new Float32Array(rg.attributes.position.count).fill(9), 1));
  const ring = new THREE.Mesh(rg, mat);
  ring.position.y = Y;
  ring.userData.groundLayer = "sea";
  ring.renderOrder = 2;
  scene.add(ring);
  return { near, ring };
}

function waterMat() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.12, metalness: 0.15, transparent: true, side: THREE.DoubleSide, depthWrite: true });
  m.name = "water";
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime; sh.uniforms.uWave = U.uWave;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float wDepth;\nvarying float vDepth;\nvarying vec2 vWXZ;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvDepth = wDepth;\nvWXZ = (modelMatrix * vec4(position, 1.0)).xz;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>
uniform float uTime; uniform float uWave;
varying float vDepth; varying vec2 vWXZ;
// the surface's slope: a few travelling waves, bigger where the water is deep (the open sea) than on the lake
vec2 waveSlope(vec2 p, float t, float amp) {
  vec2 s = vec2(0.0);
  s += vec2(0.80, 0.60) * cos(dot(p, vec2(0.80, 0.60)) * 0.21 + t * 1.10) * 0.21;
  s += vec2(-0.45, 0.89) * cos(dot(p, vec2(-0.45, 0.89)) * 0.37 + t * 1.55) * 0.37 * 0.7;
  s += vec2(0.97, -0.24) * cos(dot(p, vec2(0.97, -0.24)) * 0.83 + t * 2.30) * 0.83 * 0.35;
  s += vec2(-0.70, -0.71) * cos(dot(p, vec2(-0.70, -0.71)) * 1.90 + t * 3.40) * 1.90 * 0.12;
  return s * amp;
}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
  float wDk = clamp(vDepth / 6.0, 0.0, 1.0);
  vec3 wShC = vec3(0.22, 0.62, 0.62), wMidC = vec3(0.10, 0.40, 0.52), wDeepC = vec3(0.04, 0.20, 0.36);
  vec3 wCol = mix(wShC, wMidC, smoothstep(0.0, 0.45, wDk));
  wCol = mix(wCol, wDeepC, smoothstep(0.35, 1.0, wDk));
  // foam where it meets the shore, broken up so it isn't a hard line
  // Offset the short ripples with a broader travelling swell to break up the grid.
  float swell = sin(dot(vWXZ, vec2(0.18, -0.12)) + uTime * 0.7);
  float ripple = sin(dot(vWXZ, vec2(0.82, 0.31)) + uTime * 1.15 + swell);
  float wN = ripple * sin(dot(vWXZ, vec2(-0.43, 1.07)) - uTime * 0.94 + ripple);
  float wFoam = (1.0 - smoothstep(0.05, 0.55 + 0.15 * wN, vDepth)) * step(-0.2, vDepth);
  wCol = mix(wCol, vec3(0.92, 0.96, 0.98), wFoam * 0.75);
  // Broad moving glints remain visible without environment reflections.
  float glint = max(0.0, wN);
  wCol *= 1.0 + 0.085 * wN;
  wCol += vec3(0.045, 0.075, 0.09) * glint * glint * glint * glint;
  diffuseColor.rgb = wCol;
  diffuseColor.a = mix(0.62, 0.93, smoothstep(0.2, 3.0, vDepth)) + wFoam * 0.2;`)
      .replace("#include <normal_fragment_begin>", `#include <normal_fragment_begin>
  if (uWave > 0.5) {
    float wAmp = mix(0.05, 0.16, clamp(vDepth / 8.0, 0.0, 1.0));
    vec2 wSl = waveSlope(vWXZ, uTime, wAmp);
    vec3 wNw = normalize(vec3(-wSl.x, 1.0, -wSl.y));
    vec3 wNv = normalize((viewMatrix * vec4(wNw, 0.0)).xyz);
    normal = gl_FrontFacing ? wNv : -wNv;
  } else {
    vec3 slope = vec3(0.075 * wN, 1.0, 0.05 * ripple);
    vec3 nView = normalize(mat3(viewMatrix) * slope);
    normal = gl_FrontFacing ? nView : -nView;
  }`);
  };
  return m;
}

// once a frame, from the water's own draw: the waves' clock, the quality setting, the tint under water
function frame(cam) {
  U.uTime.value = performance.now() / 1000;
  const cfg = ui.cfgRef && ui.cfgRef.current;
  U.uWave.value = !cfg || cfg.quality === "ultra" ? 1 : 0;
  const w = waterAt(cam.position.x, cam.position.z);
  const under = !!w && cam.position.y < w.y - 0.05 && cam.position.y > w.bed - 1;
  underTint(under, w ? Math.min(1, (w.y - cam.position.y) / 6) : 0);
}
function underTint(on, deep) {
  if (typeof document === "undefined") return;
  if (!tint) {
    if (!on) return;
    tint = document.createElement("div");
    tint.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:5;transition:opacity .15s;mix-blend-mode:multiply;";
    document.body.appendChild(tint);
  }
  tint.style.opacity = on ? "1" : "0";
  if (on) tint.style.background = `radial-gradient(ellipse at 50% 30%, rgba(120,210,215,${0.55 + 0.2 * deep}) 0%, rgba(30,110,140,${0.8 + 0.15 * deep}) 70%, rgba(10,50,80,0.95) 100%)`;
}
