// City kit: builds the static city out of merged meshes, one mesh per material per chunk of the map.
//  - The map is cut into CHUNKS x CHUNKS square chunks. Everything drawn for a block goes into that block's chunk,
//    so a chunk outside the view (or past the fog) is skipped as a whole by the renderer (frustum culling).
//  - Each chunk has a "main" set (walls, roofs, big shapes: cast shadows) and a "detail" set (street furniture,
//    small trim, signs on low buildings: no shadows, hidden beyond DETAIL_DIST from the camera).
//  - Facades use a few shared procedural window textures (canvas, made once). Window UVs run in metres, so the
//    window grid is the same size on every building; lit windows at night come from the texture's emissive map.
//  - Nothing here runs per frame except updateCity (a distance test per chunk mesh) and cityLights.
// Shapes are added in world metres with an optional local frame (origin + quarter turn), so a design can be
// written facing one street and turned to face any other.
import * as THREE from "three";
import { groundBias } from "./ground-order.js";
import { STYLE_NAME } from "./01-city-layout.js";

export let cityMeshes = [];           // every merged mesh (for tests and stats)
export let cityStats = null;
export let FAC = {};                  // facade materials by pattern
export let MAT = {};                  // other shared materials
export let SIGNS = [];                // sign atlas labels (index = sign id)
export const DETAIL_DIST = 230;       // detail meshes beyond this (from the camera to the chunk) are hidden
export const CHUNKS = 3;

let HALF = 328, CH = 164;
let bins = new Map();
let cur = 0;                          // current chunk index
let F = { ox: 0, oz: 0, r: 0 };       // current local frame
let ROT = null;   // stage 27: a frame turned by any angle: shapes are built square in local space, then turned here
const _c = new THREE.Color();

/* ---------------- procedural textures ---------------- */
// one 256 px tile = 4 bays x 4 floors. PAT gives the bay width and floor height in metres.
export const PAT = {
  office: { bay: 2.4, floor: 3.6 },
  apt: { bay: 3.0, floor: 3.0 },
  shop: { bay: 2.8, floor: 3.4 },
  house: { bay: 2.6, floor: 2.9 },
  ind: { bay: 3.0, floor: 4.5 },
};
function seeded(s) { return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646; }
function canvas(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return [c, c.getContext("2d")]; }
function tex(c, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.encoding = THREE.sRGBEncoding;
  t.anisotropy = 4;
  return t;
}
// draws one facade pattern into three canvases: colour (white walls, tinted later by vertex colour), surface
// (G = roughness, B = metalness) and lit windows (emissive)
function facadeTextures(kind, seed, g, s, e, ox, oy) {
  const S = 256, C = 64, R = seeded(seed);
  for (const c of [g, s, e]) { c.save(); c.translate(ox, oy); }
  g.fillStyle = "#f2f0ea"; g.fillRect(0, 0, S, S);
  s.fillStyle = "rgb(0,220,0)"; s.fillRect(0, 0, S, S);           // walls: rough, not metal
  e.fillStyle = "#000"; e.fillRect(0, 0, S, S);
  const glassCol = kind === "office" ? ["#24344a", "#2c405a", "#1f2d40"] : ["#2a3442", "#323c4a", "#262e3a"];
  const lit = (x, y, w, h, p, cool) => {
    if (R() > p) return;
    const warm = R() > cool;
    const k = 0.55 + R() * 0.45;
    e.fillStyle = warm ? `rgb(${255 * k | 0},${205 * k | 0},${140 * k | 0})` : `rgb(${175 * k | 0},${210 * k | 0},${255 * k | 0})`;
    const blind = R() < 0.35 ? h * (0.2 + R() * 0.4) : 0;          // some blinds half down
    e.fillRect(x, y + blind, w, h - blind);
  };
  const win = (x, y, w, h, p, cool, frame = 3) => {
    g.fillStyle = "#c9c6bf"; g.fillRect(x - frame, y - frame, w + frame * 2, h + frame * 2);   // frame / reveal
    g.fillStyle = glassCol[(R() * 3) | 0]; g.fillRect(x, y, w, h);
    g.fillStyle = "rgba(255,255,255,0.10)"; g.fillRect(x, y, w, h * 0.35);                       // sky reflection
    s.fillStyle = "rgb(0,30,150)"; s.fillRect(x, y, w, h);                                       // glass: smooth, a little metal
    lit(x, y, w, h, p, cool);
  };
  // v runs bottom-up in UV but top-down in the canvas: draw each floor with its floor line at the cell bottom
  for (let fy = 0; fy < 4; fy++)
    for (let bx = 0; bx < 4; bx++) {
      const x = bx * C, y = fy * C;
      if (kind === "office") {             // curtain wall: tall glass, spandrel band at each floor, thin mullions
        g.fillStyle = glassCol[(R() * 3) | 0]; g.fillRect(x, y, C, C - 14);
        g.fillStyle = "rgba(255,255,255,0.08)"; g.fillRect(x, y, C, 12);
        s.fillStyle = "rgb(0,25,170)"; s.fillRect(x, y, C, C - 14);
        lit(x + 2, y + 2, C - 4, C - 18, 0.42, 0.55);
        g.fillStyle = "#d8d6d0"; g.fillRect(x, y + C - 14, C, 14);    // spandrel
        g.fillStyle = "#9da3ab"; g.fillRect(x, y, 3, C); g.fillRect(x + C - 2, y, 2, C);   // mullions
      } else if (kind === "apt") {         // punched windows with sills, a little balcony-door rhythm
        const tall = bx % 2 === 0;
        win(x + 12, y + (tall ? 8 : 14), C - 24, tall ? 46 : 32, 0.32, 0.25);
        g.fillStyle = "#b9b5ad"; g.fillRect(x + 8, y + 56, C - 16, 4);  // sill
        g.fillStyle = "rgba(0,0,0,0.06)"; g.fillRect(x, y + C - 3, C, 3); // floor line
      } else if (kind === "shop") {        // brick-ish masonry with paired windows and lintels
        for (let k = 0; k < 8; k++) { g.fillStyle = k % 2 ? "#e6e1d7" : "#ece8df"; g.fillRect(x, y + k * 8, C, 8); }
        g.fillStyle = "rgba(0,0,0,0.05)";
        for (let k = 0; k < 8; k++) for (let j = 0; j < 4; j++) g.fillRect(x + j * 16 + (k % 2) * 8, y + k * 8, 1, 8);
        win(x + 14, y + 12, C - 28, 38, 0.3, 0.2);
        g.fillStyle = "#cfc8bb"; g.fillRect(x + 10, y + 6, C - 20, 5);  // lintel
      } else if (kind === "house") {       // siding with one framed window per bay on alternate bays
        for (let k = 0; k < 16; k++) { g.fillStyle = k % 2 ? "#ebe8e1" : "#f4f2ec"; g.fillRect(x, y + k * 4, C, 4); }
        if ((bx + fy) % 2 === 0) win(x + 18, y + 14, C - 36, 34, 0.28, 0.1, 4);
      } else {                             // ind: corrugated cladding, clerestory windows on the top row only
        for (let k = 0; k < 16; k++) { g.fillStyle = k % 2 ? "#dcdad4" : "#efede7"; g.fillRect(x + k * 4, y, 4, C); }
        if (fy === 0) win(x + 6, y + 8, C - 12, 14, 0.25, 0.4, 2);
      }
    }
  for (const c of [g, s, e]) c.restore();
}
// all facade patterns in one atlas (4 x 2 tiles of 256 px), sampled with fract() in the shader so every
// pattern repeats along the wall: one material and one draw call per chunk for every facade
const ATW = 1024, ATH = 512, TPAD = 3;
function facadeMaterial() {
  const [cc, g] = canvas(ATW, ATH), [sc, s] = canvas(ATW, ATH), [ec, e] = canvas(ATW, ATH);
  let sd = 11;
  Object.keys(PAT).forEach((k, i) => facadeTextures(k, (sd += 7919), g, s, e, (i % 4) * 256, (i >> 2) * 256));
  const map = tex(cc), surf = tex(sc, false), lit = tex(ec);
  for (const t of [map, surf, lit]) t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  const m = new THREE.MeshStandardMaterial({
    color: 0xffffff, vertexColors: true, map, roughnessMap: surf, metalnessMap: surf, roughness: 1, metalness: 1,
    emissive: 0xffffff, emissiveMap: lit, emissiveIntensity: 0, envMapIntensity: 0.6,
  });
  const fix = (chunk) => THREE.ShaderChunk[chunk].replace(/texture2D\(\s*(\w+)\s*,\s*vUv\s*\)/g, "atlasTex($1)");
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 surf;\nvarying float vTile;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvTile = surf.x;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
varying float vTile;
vec2 aUv; vec2 aDx; vec2 aDy;
vec4 atlasTex(sampler2D t) {
#if __VERSION__ >= 300
  return textureGrad(t, aUv, aDx, aDy);
#else
  return texture2D(t, aUv);
#endif
}`)
      .replace("#include <map_fragment>", `{
  float tl = floor(vTile + 0.5);
  vec2 org = vec2(mod(tl, 4.0) * 256.0, (1.0 - floor(tl / 4.0)) * 256.0);
  vec2 k = vec2(${256 - 2 * TPAD}.0 / ${ATW}.0, ${256 - 2 * TPAD}.0 / ${ATH}.0);
  aUv = (org + ${TPAD}.0) / vec2(${ATW}.0, ${ATH}.0) + fract(vUv) * k;
#if __VERSION__ >= 300
  aDx = dFdx(vUv) * k; aDy = dFdy(vUv) * k;
#endif
}
` + fix("map_fragment"))
      .replace("#include <roughnessmap_fragment>", fix("roughnessmap_fragment"))
      .replace("#include <metalnessmap_fragment>", fix("metalnessmap_fragment"))
      .replace("#include <emissivemap_fragment>", fix("emissivemap_fragment"));
  };
  m.customProgramCacheKey = () => "city-facade";
  return m;
}
// sign atlas: 2 columns x 10 rows of 512x64 signs, then 2 x 2 billboards of 512x192
export const SIGN_LIST = [
  ["HOTEL ALTAIR", "#1b2440", "#ffd98a"], ["DISTRICT TRUST", "#123326", "#e9f2e4"], ["SUNDOWN MALL", "#3a1640", "#ffb3e6"], ["AUTO MALL", "#0f2a3a", "#7df1ff"],
  ["FUEL  24H", "#b3261e", "#ffffff"], ["ARCADE", "#16062a", "#ff4fd8"], ["IRON GYM", "#141414", "#ffcc33"], ["NOODLE BAR", "#7a1414", "#ffe2a8"],
  ["CAFE NINE", "#2d1e14", "#f3d7b0"], ["24/7 MART", "#0e5a2c", "#ffffff"], ["STARLIGHT CINEMA", "#1a0f30", "#ffe066"], ["SLICE PIZZA", "#b84a12", "#fff4dc"],
  ["TACO STOP", "#d9a21b", "#2b1606"], ["DISTRICT ARENA", "#101820", "#ff7a3a"], ["PARKING", "#1d4fa8", "#ffffff"], ["MERIDIAN OFFICES", "#262a33", "#dfe6f0"],
  ["DINER", "#1a6a73", "#fff6d6"], ["LAUNDRY", "#e8eef4", "#2b5a8a"], ["PHARMACY", "#f2f6f2", "#1c8a4a"], ["PORT 7 CARGO", "#28323a", "#ffb02e"],
  // stage 27 R5: the new city's places (world-places.js); from 20 on they sit in the atlas's lower half
  ["STADIUM", "#0f2a4a", "#ffffff"], ["AMPHITHEATER", "#3a1a12", "#ffd9a0"], ["HOTEL CORALINE", "#123a3a", "#ffd0b8"], ["PALMERA PIER", "#0e4a6a", "#fff1c4"],
  ["SURF SHACK", "#f2c23c", "#123a5a"], ["BAIT & TACKLE", "#2a3a1a", "#e8f0c8"], ["BEACH COURTS", "#e8d6a8", "#1d4f7a"], ["MARINA", "#f4f6f8", "#16466e"],
  ["LANTERN POINT", "#1a2430", "#ffe08a"], ["SKATEPARK", "#1a1a1a", "#7dff6a"], ["SUMMIT OBSERVATORY", "#10182a", "#bfe0ff"], ["OLD WAREHOUSE", "#3a3632", "#c9b89a"],
  ["CONTAINER YARD", "#28323a", "#ffb02e"], ["FREIGHT TERMINAL", "#1d2a3a", "#f2f2ee"], ["DIRT TRACK", "#5a3a1e", "#ffd34d"], ["ROUTE 9 DINER", "#b3261e", "#fff6d6"],
  ["CREEK FARM", "#6a2a1e", "#f6ead0"], ["DRY CREEK LOOKOUT", "#2e3a24", "#f0e6c8"],
  // stage 28.2: the boat docks (world-places.js buildDocks)
  ["COAST PATROL", "#eef0f2", "#16314f"], ["MIRROR LAKE MARINA", "#16466e", "#f4f6f8"], ["WESTWATER LANDING", "#1a3a4a", "#ffe8b8"],
];
// The last 48 px above the lamp strip fit two short fascia signs. Preserve
// all 50 regular slots, including the ones registered by dense-kit.
const FASCIA = [["APEX COFFEE", "#482917", "#ffe6bc"], ["SPLIT TIME TIRES", "#162437", "#97efdb"]];
export const BILLBOARDS = 4;
export const SIGN_ID = Object.fromEntries(SIGN_LIST.map((s, i) => [s[0], i]));
// (stage 27 R5: 1024 x 2048: signs 20 on go under the billboards, from y 1024; the white strip is at the very bottom)
FASCIA.forEach(([name], i) => { SIGN_ID[name] = 50 + i; });
const sigY = (i) => (i < 20 ? ((i / 2) | 0) * 64 : 1024 + (((i - 20) / 2) | 0) * 64);
function signAtlas() {
  const [c, g] = canvas(1024, 2048);
  g.fillStyle = "#222"; g.fillRect(0, 0, 1024, 2048);
  const drawSign = ([txt, bg, fg], i) => {
    const h = i >= 50 ? 48 : 64;
    const x = (i % 2) * 512, y = sigY(i);
    g.fillStyle = bg; g.fillRect(x, y, 512, h);
    g.strokeStyle = fg; g.globalAlpha = 0.5; g.lineWidth = 3; g.strokeRect(x + 5, y + 5, 502, h - 10); g.globalAlpha = 1;
    g.fillStyle = fg; g.font = i >= 50 ? "bold 32px sans-serif" : "bold 40px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(txt, x + 256, y + h / 2 + 2, 480);
  };
  SIGN_LIST.forEach(drawSign);
  FASCIA.forEach((s, i) => drawSign(s, i + 50));
  // billboards: original ads for things in this city
  const ads = [
    ["RACE NIGHT", "every friday at race hq", "#1b1040", "#ffd34d", "#ff4fd8"],
    [STYLE_NAME, "new looks every season", "#2a0f2e", "#f6d2ff", "#ffe066"],
    ["AYAN AUTOS", "tune it. paint it. own it.", "#06262a", "#2ee6d0", "#ffffff"],
    ["DRIFT FM", "radio for the night shift", "#2b1206", "#ff9a3a", "#ffe2c0"],
  ];
  ads.forEach(([big, small, bg, c1, c2], i) => {
    const x = (i % 2) * 512, y = 640 + ((i / 2) | 0) * 184;
    const gr = g.createLinearGradient ? g.createLinearGradient(x, y, x + 512, y + 192) : bg;
    if (gr.addColorStop) { gr.addColorStop(0, bg); gr.addColorStop(1, "#000"); }
    g.fillStyle = gr; g.fillRect(x, y, 512, 184);
    g.fillStyle = c1; g.font = "bold 76px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(big, x + 256, y + 82, 480);
    g.fillStyle = c2; g.font = "28px sans-serif"; g.fillText(small, x + 256, y + 148, 470);
    g.fillStyle = c1; g.fillRect(x + 40, y + 120, 432, 4);
  });
  g.fillStyle = "#ffffff"; g.fillRect(0, 2032, 1024, 16);     // white strip: lamps and light bars use it (glow's fixed uv)
  const t = new THREE.CanvasTexture(c);
  t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
  return t;
}
function signUV(id) {           // [u0, v0, u1, v1] in the atlas (v up)
  if (id >= 100) { const i = id - 100, x = (i % 2) * 512, y = 640 + ((i / 2) | 0) * 184; return [(x + 2) / 1024, 1 - (y + 182) / 2048, (x + 510) / 1024, 1 - (y + 2) / 2048]; }
  const x = (id % 2) * 512, y = sigY(id);
  return [(x + 2) / 1024, 1 - (y + (id >= 50 ? 46 : 62)) / 2048, (x + 510) / 1024, 1 - (y + 2) / 2048];
}

/* ---------------- layers ---------------- */
function surfMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.8, metalness: 0.1, envMapIntensity: 0.55, emissive: 0xffc890, emissiveIntensity: 0 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 surf;\nvarying vec3 vSurf;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSurf = surf;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vSurf;")
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = vSurf.x;")
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor = vSurf.y;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vSurf.z;");
  };
  m.customProgramCacheKey = () => "city-surf";
  return m;
}
/* ---- house roofs: a real photo-scanned roof tile texture (R17, CC0 ambientCG RoofingTiles008, public/tex/roof) ----
   The roof keeps its own colour per house; the photo adds the tile rows (brightness) and their relief (normal map),
   laid along the slope (uv: u along the ridge, v up the slope, in metres / ROOF_TILE). */
export const ROOF_TILE = 2.2;
const ROOF_TEX = { tex: null };
function roofTexture() {
  if (ROOF_TEX.tex) return ROOF_TEX.tex;
  const d = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1, THREE.RGBAFormat);
  d.needsUpdate = true;
  ROOF_TEX.tex = d;
  if (typeof document === "undefined") return d;      // headless checks: no images, the plain colour stays
  let base = "/";
  try { base = import.meta.env.BASE_URL || "/"; } catch (e) { /* not under vite */ }
  new THREE.TextureLoader().load(base + "tex/roof/tiles.webp", (t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
    ROOF_TEX.uni.value = t; ROOF_TEX.tex = t;
  });
  return d;
}
function roofMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.82, metalness: 0, envMapIntensity: 0.45 });
  m.defines = { USE_UV: "" };
  m.extensions = { derivatives: true };
  ROOF_TEX.uni = ROOF_TEX.uni || { value: roofTexture() };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.roofT = ROOF_TEX.uni;
    sh.fragmentShader = "uniform sampler2D roofT;\nvec3 roofD = vec3(0.5); float roofF = 1.0;\n" + sh.fragmentShader
      .replace("#include <color_fragment>", `#include <color_fragment>
        roofD = texture2D(roofT, vUv).rgb;
        roofF = clamp(1.5 - length(vViewPosition) / 160.0, 0.35, 1.0);
        diffuseColor.rgb *= 1.0 + (roofD.r - 0.5) * 2.0 * 0.62 * roofF;`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        {
          vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition);
          vec2 s0 = dFdx(vUv), s1 = dFdy(vUv);
          vec3 q1p = cross(q1, normal), q0p = cross(normal, q0);
          vec3 T = q1p * s0.x + q0p * s1.x, B = q1p * s0.y + q0p * s1.y;
          float dt = max(dot(T, T), dot(B, B)), sc = dt == 0.0 ? 0.0 : inversesqrt(dt);
          vec2 d = (roofD.gb - 0.5) * 2.0 * 0.9 * roofF;
          normal = normalize(normal + (T * d.x + B * d.y) * sc);
        }`);
  };
  m.customProgramCacheKey = () => "city-roof";
  return m;
}
/* ---- ground flicker fix: layered ground draws in order of height, at any distance ----
   Lot floors, paths, yards, pools and markings are flats a few millimetres apart (0.035, 0.04, 0.045 ... m). Far away
   the depth buffer can't tell 5 mm apart, so from up high they flickered through each other. Here every ground-level
   flat (below GB_TOP) is drawn nearer the camera by a fixed number of depth steps per 5 mm of height, so the higher
   one always wins, the same at 5 m or 500 m (like polygonOffset, but per height). The shift is a few depth steps:
   well under a millimetre up close. check:flicker checks the order with groundBiasUnits. */
export { GB_BASE, GB_STEP, GB_UNITS, GB_TOP, groundBiasUnits } from "./ground-order.js";
// name -> { mat, shadow, detail, uv }
let LAYERS = {};
export function kitInit(half) {
  HALF = half; CH = (half * 2) / CHUNKS;
  bins = new Map(); cityMeshes = []; cur = 0; F = { ox: 0, oz: 0, r: 0 }; ROT = null;
  SIGNS = SIGN_LIST.map((s) => s[0]);
  FAC = { all: facadeMaterial() };
  MAT = {
    // one material for every untextured solid: trim, metal and glass differ per vertex (the "surf" attribute:
    // roughness, metalness, night glow), so they draw in one call per chunk
    solid: surfMaterial(),
    ground: groundBias(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.97, metalness: 0, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -4 })),
    paint: groundBias(new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 })),
    sign: new THREE.MeshBasicMaterial({ color: 0xffffff, map: signAtlas(), vertexColors: true }),   // signs + lamps
    roof: roofMaterial(),   // house roofs: photo roof tiles (R17)
  };
  LAYERS = {};
  LAYERS.facade = { mat: FAC.all, shadow: true, surf: true, uvRaw: true };
  Object.keys(PAT).forEach((k, i) => { LAYERS[k] = { alias: "facade", uv: PAT[k], surf: [i, 0, 0] }; });
  Object.assign(LAYERS, {
    solid: { mat: MAT.solid, shadow: true, surf: true },
    roof: { mat: MAT.roof, shadow: true, uvRaw: true },
    trim: { alias: "solid", surf: [0.82, 0.04, 0] }, metal: { alias: "solid", surf: [0.4, 0.65, 0] }, glass: { alias: "solid", surf: [0.08, 0.6, 1] },
    ground: { mat: MAT.ground, shadow: false, recvOnly: true }, paint: { mat: MAT.paint, shadow: false, detail: true, noRecv: true },
    sign: { mat: MAT.sign, shadow: false, uvRaw: true, noRecv: true }, glow: { alias: "sign", fixedUV: [0.5, 8 / 2048] },
    // small details share the main meshes (fewer draw calls beat skipping a few triangles far away)
    dtrim: { alias: "solid", surf: [0.82, 0.04, 0] }, dmetal: { alias: "solid", surf: [0.4, 0.65, 0] }, dglass: { alias: "solid", surf: [0.08, 0.6, 1] }, dsign: { alias: "sign" }, dground: { alias: "ground" },
    // street furniture: same material, its own mesh per chunk that casts no shadow and hides far away
    street: { mat: MAT.solid, shadow: false, surf: true, detail: true },
    strim: { alias: "street", surf: [0.82, 0.04, 0] }, smetal: { alias: "street", surf: [0.4, 0.65, 0] }, sglass: { alias: "street", surf: [0.08, 0.6, 1] },
  });
}

/* ---------------- placement state ---------------- */
export function setChunkAt(x, z) {
  const i = Math.min(CHUNKS - 1, Math.max(0, Math.floor((x + HALF) / CH)));
  const j = Math.min(CHUNKS - 1, Math.max(0, Math.floor((z + HALF) / CH)));
  cur = i * CHUNKS + j;
}
// local frame: origin (ox, oz), r quarter turns (local +z turns to: 0 +z, 1 +x, 2 -z, 3 -x)
export function frame(ox, oz, r = 0) { F = { ox, oz, r: ((r % 4) + 4) % 4 }; ROT = null; }
// stage 27 redevelopment: a frame turned by any angle (radians; local +x goes along (cos, sin)), for the new city's
// lots that face curved roads. Shapes are made in the lot's own square space and turned as they are stored (quadW/triW);
// colliders in such a frame are cut into thin slices (city-designs.js solid/col)
export function frameAt(ox, oz, ang) { F = { ox: 0, oz: 0, r: 0 }; ROT = { ox, oz, ang, c: Math.cos(ang), s: Math.sin(ang) }; }
export const frameAngled = () => !!ROT && Math.abs(Math.sin(2 * ROT.ang)) > 0.01;
export function noFrame() { F = { ox: 0, oz: 0, r: 0 }; ROT = null; OY = 0; }
const rot = (x, z) => (ROT ? [ROT.ox + x * ROT.c - z * ROT.s, ROT.oz + x * ROT.s + z * ROT.c] : [x, z]);
// stage 27.3: lift what follows by y metres (a lot on a hill's flat top); noFrame() puts it back to 0
let OY = 0;
export function kitLift(y) { OY = y || 0; }
export const kitY = () => OY;
function tx(x, z) {
  switch (F.r) {
    case 1: return [F.ox + z, F.oz - x];
    case 2: return [F.ox - x, F.oz - z];
    case 3: return [F.ox - z, F.oz + x];
    default: return [F.ox + x, F.oz + z];
  }
}
export function toWorld(x, z) { const [a, b] = tx(x, z); return rot(a, b); }
function tn(nx, nz) { const [a, b] = tx(nx, nz); return [a - F.ox, b - F.oz]; }
// a local rectangle in the (quarter-turned) frame, before any free turn: what the shapes are built from
function lRect(x0, z0, x1, z1) {
  const [ax, az] = tx(x0, z0), [bx, bz] = tx(x1, z1);
  return [Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz)];
}
// world-space AABB of a local rectangle (in a freely turned frame, the box round all four corners)
export function worldRect(x0, z0, x1, z1) {
  const R = lRect(x0, z0, x1, z1);
  if (!ROT) return R;
  const P = [rot(R[0], R[1]), rot(R[2], R[1]), rot(R[2], R[3]), rot(R[0], R[3])];
  return [Math.min(...P.map((p) => p[0])), Math.min(...P.map((p) => p[1])), Math.max(...P.map((p) => p[0])), Math.max(...P.map((p) => p[1]))];
}
// a local rectangle as world boxes for colliders: one box, or in a turned frame a grid of small boxes (each one's
// world box pokes out past the wall by at most a third of its side, so no wall stands far out in the street)
export function worldSlices(x0, z0, x1, z1, step = 2.2) {
  if (!frameAngled()) return [worldRect(x0, z0, x1, z1)];
  const out = [], nx = Math.max(1, Math.ceil((x1 - x0) / step)), nz = Math.max(1, Math.ceil((z1 - z0) / step));
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++)
    out.push(worldRect(x0 + ((x1 - x0) * i) / nx, z0 + ((z1 - z0) * j) / nz, x0 + ((x1 - x0) * (i + 1)) / nx, z0 + ((z1 - z0) * (j + 1)) / nz));
  return out;
}

function bin(layer) {
  if (!LAYERS[layer]) throw new Error("unknown city layer " + layer);
  const sf = LAYERS[layer].surf;
  if (LAYERS[layer].alias) layer = LAYERS[layer].alias;
  const key = cur + "|" + layer;
  let b = bins.get(key);
  if (!b) bins.set(key, (b = { layer, chunk: cur, P: [], N: [], C: [], U: [], S: [], I: [], localY: LAYERS[layer].mat.userData.groundBias ? [] : null }));
  b.sf = Array.isArray(sf) ? sf : null;
  return b;
}
const LD = (l) => (LAYERS[l] && LAYERS[l].alias ? LAYERS[LAYERS[l].alias] : LAYERS[l]);
const needUV = (l) => !!(LAYERS[l].uv || LD(l).uv || LD(l).uvRaw);
const hexRGB = (hex) => { _c.setHex(hex); return [_c.r, _c.g, _c.b]; };
// while drawing street furniture, solid layers go to the street mesh instead (streetMode(true) ... streetMode(false))
const STREET = { trim: "strim", dtrim: "strim", metal: "smetal", dmetal: "smetal", glass: "sglass", dglass: "sglass", solid: "strim" };
let RED = null;
export function streetMode(on) { RED = on ? STREET : null; }
// muted: shapes are worked out but not kept (stage 27: a block a road section took over is still "built", so the
// city's random numbers run exactly as before and every other block stays the same, then thrown away)
let MUTE = false;
export function kitMute(on) { MUTE = !!on; }
// a quad from 4 world points (counter-clockwise seen from the front) with a world normal
// true when p0,p1,p2 wind counter-clockwise seen from the side the normal n points to
function facesN(p, n) {
  const ux = p[1][0] - p[0][0], uy = p[1][1] - p[0][1], uz = p[1][2] - p[0][2];
  const vx = p[2][0] - p[0][0], vy = p[2][1] - p[0][1], vz = p[2][2] - p[0][2];
  return (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] >= 0;
}
const turnP = (q) => { const [a, b] = rot(q[0], q[2]); return [a, q[1], b]; };
const turnN = (n) => [n[0] * ROT.c - n[2] * ROT.s, n[1], n[0] * ROT.s + n[2] * ROT.c];
function quadW(layer, p, n, rgb, uv) {
  if (RED && RED[layer]) layer = RED[layer];
  if (!facesN(p, n) || !facesN([p[0], p[2], p[3]], n)) {   // wound the wrong way for its normal: flip it (keeps the uv on its corner)
    p = [p[0], p[3], p[2], p[1]];
    if (uv) uv = [uv[0], uv[1], uv[6], uv[7], uv[4], uv[5], uv[2], uv[3]];
  }
  if (LAYERS[layer].fixedUV) { const [a, b] = LAYERS[layer].fixedUV; uv = [a, b, a, b, a, b, a, b]; }
  if (!uv && needUV(layer)) uv = [0, 0, 0, 0, 0, 0, 0, 0];
  if (MUTE) return;
  if (ROT) { p = p.map(turnP); n = turnN(n); }
  const b = bin(layer), base = b.P.length / 3;
  for (let k = 0; k < 4; k++) {
    if (b.localY) b.localY.push(p[k][1]);
    b.P.push(p[k][0], p[k][1] + OY, p[k][2]); b.N.push(n[0], n[1], n[2]); b.C.push(rgb[0], rgb[1], rgb[2]);
    if (uv) b.U.push(uv[k * 2], uv[k * 2 + 1]);
    if (b.sf) b.S.push(b.sf[0], b.sf[1], b.sf[2]);
  }
  b.I.push(base, base + 1, base + 2, base, base + 2, base + 3);
}
function triW(layer, p, n, rgb, uv) {
  if (RED && RED[layer]) layer = RED[layer];
  if (!facesN(p, n)) { p = [p[0], p[2], p[1]]; if (uv) uv = [uv[0], uv[1], uv[4], uv[5], uv[2], uv[3]]; }
  if (LAYERS[layer].fixedUV) { const [a, b] = LAYERS[layer].fixedUV; uv = [a, b, a, b, a, b]; }
  if (!uv && needUV(layer)) uv = [0, 0, 0, 0, 0, 0];
  if (MUTE) return;
  if (ROT) { p = p.map(turnP); n = turnN(n); }
  const b = bin(layer), base = b.P.length / 3;
  for (let k = 0; k < 3; k++) {
    if (b.localY) b.localY.push(p[k][1]);
    b.P.push(p[k][0], p[k][1] + OY, p[k][2]); b.N.push(n[0], n[1], n[2]); b.C.push(rgb[0], rgb[1], rgb[2]);
    if (uv) b.U.push(uv[k * 2], uv[k * 2 + 1]);
    if (b.sf) b.S.push(b.sf[0], b.sf[1], b.sf[2]);
  }
  b.I.push(base, base + 1, base + 2);
}
// facade UVs: u along the wall in metres (from uo), v up from the ground floor line (vo)
function facUV(layer, along0, along1, y0, y1, uo, vo) {
  const Ld = LD(layer);
  const P = LAYERS[layer].uv || Ld.uv;
  if (!P) return Ld.uvRaw ? [0, 0, 1, 0, 1, 1, 0, 1] : null;
  const tw = P.bay * 4, th = P.floor * 4;
  const u0 = (along0 + uo) / tw, u1 = (along1 + uo) / tw, v0 = (y0 - vo) / th, v1 = (y1 - vo) / th;
  return [u0, v0, u1, v0, u1, v1, u0, v1];
}

/* ---------------- shapes ---------------- */
// axis-aligned box in local coords. o: { top: layer for the roof face, bottom: bool, uo, vo, faces: "nsew" subset
// (local: n = front), topCol, sides: per-side layer override { n, s, e, w } (local) }
// faces and sides are named in the local frame (n = local +z, the front; e = local +x) and turned to world here,
// so a design that leaves out its front wall leaves it out whichever way the lot faces
const LDIR = { n: [0, 1], s: [0, -1], e: [1, 0], w: [-1, 0] };
function worldSide(k) { const [a, b] = tn(LDIR[k][0], LDIR[k][1]); return a > 0.5 ? "e" : a < -0.5 ? "w" : b > 0.5 ? "n" : "s"; }
export function box(layer, x0, y0, z0, x1, y1, z1, col, o = {}) {
  const [X0, Z0, X1, Z1] = lRect(x0, z0, x1, z1);
  const rgb = hexRGB(col), uo = o.uo || 0, vo = o.vo || 0;
  const faces = [...(o.faces ?? "nsew")].map(worldSide).join("");
  const sides = o.sides ? Object.fromEntries(Object.entries(o.sides).map(([k, v]) => [worldSide(k), v])) : null;
  const L = (k) => (sides && sides[k]) || layer;
  // +x (east), -x (west), +z (north), -z (south) in world
  if (faces.includes("e")) quadW(L("e"), [[X1, y0, Z1], [X1, y0, Z0], [X1, y1, Z0], [X1, y1, Z1]], [1, 0, 0], rgb, facUV(L("e"), -Z1, -Z0, y0, y1, uo + X1, vo));
  if (faces.includes("w")) quadW(L("w"), [[X0, y0, Z0], [X0, y0, Z1], [X0, y1, Z1], [X0, y1, Z0]], [-1, 0, 0], rgb, facUV(L("w"), Z0, Z1, y0, y1, uo + X0, vo));
  if (faces.includes("n")) quadW(L("n"), [[X0, y0, Z1], [X1, y0, Z1], [X1, y1, Z1], [X0, y1, Z1]], [0, 0, 1], rgb, facUV(L("n"), X0, X1, y0, y1, uo + Z1, vo));
  if (faces.includes("s")) quadW(L("s"), [[X1, y0, Z0], [X0, y0, Z0], [X0, y1, Z0], [X1, y1, Z0]], [0, 0, -1], rgb, facUV(L("s"), -X1, -X0, y0, y1, uo + Z0, vo));
  if (o.top !== false) {
    const tl = (typeof o.top === "string" && o.top) || (LD(layer) === LAYERS.facade ? "trim" : layer);
    quadW(tl, [[X0, y1, Z1], [X1, y1, Z1], [X1, y1, Z0], [X0, y1, Z0]], [0, 1, 0], o.topCol != null ? hexRGB(o.topCol) : rgb, needUV(tl) ? [0, 0, 1, 0, 1, 1, 0, 1] : null);
  }
  if (o.bottom) quadW(LD(layer) === LAYERS.facade ? "trim" : layer, [[X0, y0, Z0], [X1, y0, Z0], [X1, y0, Z1], [X0, y0, Z1]], [0, -1, 0], rgb, null);
}
// box by centre + size (local)
export function cbox(layer, x, y0, z, w, h, d, col, o) { box(layer, x - w / 2, y0, z - d / 2, x + w / 2, y0 + h, z + d / 2, col, o); }
// flat horizontal rectangle (local) at height y, facing up
export function flat(layer, x0, z0, x1, z1, y, col) {
  const [X0, Z0, X1, Z1] = lRect(x0, z0, x1, z1);
  quadW(layer, [[X0, y, Z1], [X1, y, Z1], [X1, y, Z0], [X0, y, Z0]], [0, 1, 0], hexRGB(col), needUV(layer) ? [0, 0, 1, 0, 1, 1, 0, 1] : null);
}
// a sign or picture facing local +z at local z (dir 1) or -z (dir -1), centred on x, from y0 to y0 + h
export function sign(layer, id, x, y0, z, w, h, dir = 1) {
  const [a0, b0, a1, b1] = signUV(id);
  const xl = dir > 0 ? x - w / 2 : x + w / 2, xr = dir > 0 ? x + w / 2 : x - w / 2;
  const [p0x, p0z] = tx(xl, z), [p1x, p1z] = tx(xr, z);
  const [nx, nz] = tn(0, dir);
  quadW(layer, [[p0x, y0, p0z], [p1x, y0, p1z], [p1x, y0 + h, p1z], [p0x, y0 + h, p0z]], [nx, 0, nz], [1, 1, 1], [a0, b0, a1, b0, a1, b1, a0, b1]);
}
// R17 roof finish (B-map, Sir: "fine tuning some mini house roofs"): a roof had no thickness, so the eaves were
// see-through from below and the edges read as paper. Adds, for every gable: an underside a board's depth below each
// slope (dark, so the eaves have a shadowed soffit), a fascia board along both eaves, barge boards up both gable ends
// and a ridge cap. Houses (a wall layer given) get light painted trim, sheds and canopies trim in a darker roof tone.
// About 20 triangles a roof, all in the roof's own layer (same mesh, no extra draw calls).
const ROOF_T = 0.14, RIDGE_S = 0.24;
const shade = (rgb, k) => [rgb[0] * k, rgb[1] * k, rgb[2] * k];
function roofEdges(layer, xa, xb, zm, hw, y, h, ov, rgb, wallLayer, P) {
  const ye = y - (ov * h) / hw, t = ROOF_T, sl = Math.hypot(hw, h);
  const trim = wallLayer ? hexRGB(0xf1ede3) : shade(rgb, 0.72), under = shade(trim, 0.62);
  for (const s of [1, -1]) {
    // underside: the slope again, a board lower, facing down and out
    let [ux, uz] = tn(0, -s * h / sl);
    quadW(layer, [P(xa, ye - t, zm + s * hw), P(xb, ye - t, zm + s * hw), P(xb, y + h - t, zm), P(xa, y + h - t, zm)], [ux, -hw / sl, uz], under, null);
    // fascia along the eave
    const [fx, fz] = tn(0, s);
    quadW(layer, [P(xa, ye - t, zm + s * hw), P(xb, ye - t, zm + s * hw), P(xb, ye + 0.02, zm + s * hw), P(xa, ye + 0.02, zm + s * hw)], [fx, 0, fz], trim, null);
    // ridge cap: a shallow raised strip each side of the ridge
    const [rx, rz] = tn(0, (s * h) / sl);
    quadW(layer, [P(xa, y + h - (RIDGE_S * h) / hw + 0.04, zm + s * RIDGE_S), P(xb, y + h - (RIDGE_S * h) / hw + 0.04, zm + s * RIDGE_S), P(xb, y + h + 0.07, zm), P(xa, y + h + 0.07, zm)], [rx, hw / sl, rz], shade(rgb, 0.68), null);
    // barge boards up each gable end, on this side of the ridge
    for (const [xe, d] of [[xa, -1], [xb, 1]]) {
      const [bx, bz] = tn(d, 0);
      quadW(layer, [P(xe, ye - t, zm + s * hw), P(xe, y + h - t, zm), P(xe, y + h + 0.02, zm), P(xe, ye + 0.02, zm + s * hw)], [bx, 0, bz], trim, null);
    }
  }
}
// gable roof over a local rectangle, ridge along local x (alongX) or z, eaves at y, ridge at y + h, overhang ov
export function gable(layer, x0, z0, x1, z1, y, h, col, alongX, ov = 0.4, wallLayer = null, wallCol = 0xffffff) {
  const rgb = hexRGB(col);
  const P = (x, yy, z) => { const [a, b] = tx(x, z); return [a, yy, b]; };
  if (alongX) {
    const zm = (z0 + z1) / 2, hw = (z1 - z0) / 2 + ov, xa = x0 - ov, xb = x1 + ov, sl = Math.hypot(hw, h);
    const ny = hw / sl, nz = h / sl;
    // house roofs get the photo tile layer, laid eave to ridge (u along the ridge, v up the slope)
    const rl = wallLayer === "house" && layer === "trim" ? "roof" : layer, T = ROOF_TILE;
    const u0 = xa / T, u1 = xb / T, v1 = sl / T;
    let [nx1, nz1] = tn(0, nz); quadW(rl, [P(xa, y - ov * h / hw, zm + hw), P(xb, y - ov * h / hw, zm + hw), P(xb, y + h, zm), P(xa, y + h, zm)], [nx1, ny, nz1], rgb, rl === "roof" ? [u0, 0, u1, 0, u1, v1, u0, v1] : null);
    [nx1, nz1] = tn(0, -nz); quadW(rl, [P(xb, y - ov * h / hw, zm - hw), P(xa, y - ov * h / hw, zm - hw), P(xa, y + h, zm), P(xb, y + h, zm)], [nx1, ny, nz1], rgb, rl === "roof" ? [u1, 0, u0, 0, u0, v1, u1, v1] : null);
    roofEdges(layer, xa, xb, zm, hw, y, h, ov, rgb, wallLayer, P);
    if (wallLayer) {
      const wr = hexRGB(wallCol), hz = (z1 - z0) / 2;
      let [gx, gz] = tn(1, 0); triW(wallLayer, [P(x1, y, zm + hz), P(x1, y, zm - hz), P(x1, y + h, zm)], [gx, 0, gz], wr, needUV(wallLayer) ? [0, 0, 0.3, 0, 0.15, 0.2] : null);
      [gx, gz] = tn(-1, 0); triW(wallLayer, [P(x0, y, zm - hz), P(x0, y, zm + hz), P(x0, y + h, zm)], [gx, 0, gz], wr, needUV(wallLayer) ? [0, 0, 0.3, 0, 0.15, 0.2] : null);
    }
  } else {
    // ridge along z: same thing in a frame turned a quarter
    const save = F;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const [wx, wz] = tx(cx, cz);
    F = { ox: wx, oz: wz, r: (save.r + 1) % 4 };
    // in the turned frame local x runs along the old z
    gable(layer, -(z1 - z0) / 2, -(x1 - x0) / 2, (z1 - z0) / 2, (x1 - x0) / 2, y, h, col, true, ov, wallLayer, wallCol);
    F = save;
  }
}
// vertical cylinder (local centre), seg sides, optional cap
export function cyl(layer, x, y0, z, r, h, col, seg = 8, cap = true, r1 = r) {
  const rgb = hexRGB(col), [cx, cz] = tx(x, z);
  for (let k = 0; k < seg; k++) {
    const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2, am = (a0 + a1) / 2;
    const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
    quadW(layer, [[cx + c0 * r, y0, cz + s0 * r], [cx + c1 * r, y0, cz + s1 * r], [cx + c1 * r1, y0 + h, cz + s1 * r1], [cx + c0 * r1, y0 + h, cz + s0 * r1]],
      [Math.cos(am), 0, Math.sin(am)], rgb, null);
    if (cap) triW(layer, [[cx, y0 + h, cz], [cx + c1 * r1, y0 + h, cz + s1 * r1], [cx + c0 * r1, y0 + h, cz + s0 * r1]], [0, 1, 0], rgb, null);
  }
}
// flat disc on the ground (local centre)
export function disc(layer, x, y, z, r, col, seg = 16) {
  const rgb = hexRGB(col), [cx, cz] = tx(x, z);
  for (let k = 0; k < seg; k++) {
    const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2;
    triW(layer, [[cx, y, cz], [cx + Math.cos(a1) * r, y, cz + Math.sin(a1) * r], [cx + Math.cos(a0) * r, y, cz + Math.sin(a0) * r]], [0, 1, 0], rgb, null);
  }
}
// a sloped plank between two local points (ramps in a parking garage, conveyors): width w, thickness t
export function slab(layer, xa, ya, za, xb, yb, zb, w, t, col) {
  const [ax, az] = tx(xa, za), [bx, bz] = tx(xb, zb);
  const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 1, px = (-dz / L) * w / 2, pz = (dx / L) * w / 2;
  const rgb = hexRGB(col);
  const dy = yb - ya, len = Math.hypot(L, dy), ny = L / len, nh = -dy / len;
  quadW(layer, [[ax - px, ya, az - pz], [ax + px, ya, az + pz], [bx + px, yb, bz + pz], [bx - px, yb, bz - pz]].reverse(), [(dx / L) * nh, ny, (dz / L) * nh], rgb, null);
  quadW(layer, [[ax - px, ya - t, az - pz], [ax + px, ya - t, az + pz], [bx + px, yb - t, bz + pz], [bx - px, yb - t, bz - pz]], [0, -1, 0], rgb, null);
}

/* ---------------- build the meshes ---------------- */
export function kitFinish(scene) {
  let tris = 0, verts = 0;
  for (const b of bins.values()) {
    if (!b.I.length) continue;
    const L = LAYERS[b.layer];
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(b.P, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(b.N, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(b.C, 3));
    if (b.localY) g.setAttribute("lotHeight", new THREE.Float32BufferAttribute(b.localY, 1));
    if (b.U.length) g.setAttribute("uv", new THREE.Float32BufferAttribute(b.U, 2));
    if (b.S.length) g.setAttribute("surf", new THREE.Float32BufferAttribute(b.S, 3));
    g.setIndex(b.P.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(b.I, 1) : new THREE.Uint16BufferAttribute(b.I, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    const m = new THREE.Mesh(g, L.mat);
    m.castShadow = !!L.shadow;
    m.receiveShadow = !L.noRecv;
    m.matrixAutoUpdate = false;
    m.userData = { city: true, layer: b.layer, chunk: b.chunk, detail: !!L.detail };
    if (b.layer === "paint" || b.layer === "dground") m.renderOrder = 1;
    scene.add(m);
    cityMeshes.push(m);
    tris += b.I.length / 3; verts += b.P.length / 3;
  }
  bins = new Map();
  noFrame();
  cityStats = { meshes: cityMeshes.length, tris, verts };
  return cityStats;
}
// per frame: hide detail meshes far from the camera, and everything past the fog
const _v = new THREE.Vector3();
export function updateCity(cam, fogFar = 1e9) {
  for (const m of cityMeshes) {
    const s = m.geometry.boundingSphere;
    const d = _v.copy(s.center).distanceTo(cam.position) - s.radius;
    m.visible = d < (m.userData.detail ? DETAIL_DIST : fogFar + 20);
  }
}
// night: windows light up (k 0..1), signs and lamps glow brighter
export function cityLights(k, hdr) {
  const w = k * (hdr ? 1.5 : 1.15);
  for (const m of Object.values(FAC)) m.emissiveIntensity = w;
  if (MAT.solid) MAT.solid.emissiveIntensity = k * 0.35;   // only glass (surf z = 1) glows
  if (MAT.sign) MAT.sign.color.setScalar(THREE.MathUtils.lerp(0.8, hdr ? 2.4 : 1.7, k));
}
