// Look studio: while you change your look (SWEENEY JEANS, or the menu's character tab), you are lit like in a fitting
// room so every colour reads as its swatch. The world's light at that moment (a blue night sky, the moon, a dim shop)
// would otherwise make a light skin tone look grey or blonde hair look dark. Only your own character changes, and only
// while the preview is open: each of its materials gets a soft fill (emissive) plus its colour rescaled so that, under
// the scene's own lights, its average comes out as the swatch after tone mapping; the sky's reflection is switched off
// on it. When the preview closes, everything goes back. check:swatch measures the result.
import * as THREE from "three";

// ---- the game's tone curve (three's ACESFilmicToneMapping, the same curve as the ultra composite) and its inverse ----
const IN = [[0.59719, 0.35458, 0.04823], [0.076, 0.90834, 0.01566], [0.0284, 0.13383, 0.83777]];
const OUT = [[1.60475, -0.53108, -0.07367], [-0.10208, 1.10813, -0.00605], [-0.00327, -0.07276, 1.07602]];
const mul = (M, v) => [0, 1, 2].map((r) => M[r][0] * v[0] + M[r][1] * v[1] + M[r][2] * v[2]);
function inv3(M) {
  const [[a, b, c], [d, e, f], [g, h, i]] = M, A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
  return [[A / det, -(b * i - c * h) / det, (b * f - c * e) / det], [B / det, (a * i - c * g) / det, -(a * f - c * d) / det], [C / det, -(a * h - b * g) / det, (a * e - b * d) / det]];
}
const IN_I = inv3(IN), OUT_I = inv3(OUT);
const fit = (x) => (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.432951) + 0.238081);
function fitInv(y) {   // solve fit(x) = y for x >= 0
  y = Math.min(0.975, Math.max(0, y));
  const A = 1 - 0.983729 * y, B = 0.0245786 - 0.432951 * y, C = -(0.000090537 + 0.238081 * y);
  return Math.max(0, (-B + Math.sqrt(B * B - 4 * A * C)) / (2 * A));
}
export const toSRGB = (x) => (x < 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055);
export const fromSRGB = (x) => (x < 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4));
// scene light (linear, before exposure) -> the colour on screen (sRGB 0..1)
export function toneMap(c, exposure) {
  const o = mul(OUT, mul(IN, c.map((x) => (x * exposure) / 0.6)).map(fit));
  return o.map((x) => toSRGB(Math.min(1, Math.max(0, x))));
}
// the scene light that shows as this sRGB colour on screen
export function untoneMap(s, exposure) {
  const x = mul(IN_I, mul(OUT_I, s.map(fromSRGB)).map(fitInv));
  return x.map((v) => (Math.max(0, v) * 0.6) / exposure);
}

// ---- the light a vertical surface on you gets from the scene, on average as the camera goes round ----
const FORM = 0.25;   // this share of the brightness comes from the scene's lights (so you keep your shape); the rest is fill
const _h = new THREE.Color(), _g = new THREE.Color();
export function studioLightLevel(hemi, sun) {
  _h.copy(hemi.color).multiplyScalar(hemi.intensity); _g.copy(hemi.groundColor).multiplyScalar(hemi.intensity);
  // the key light (sun or moon), averaged over you all the way round (sides, tops of the head and shoulders, a cap)
  const s = sun.intensity * 0.24;
  return [0.5 * (_h.r + _g.r) + sun.color.r * s, 0.5 * (_h.g + _g.g) + sun.color.g * s, 0.5 * (_h.b + _g.b) + sun.color.b * s];
}
// mean vertex shading of a geometry (the realistic hair is painted darker in its grooves)
function meanShade(g) {
  if (!g || !g.attributes.color) return 1;
  if (g.userData.meanShade) return g.userData.meanShade;
  const c = g.attributes.color; let s = 0;
  for (let i = 0; i < c.count; i++) s += c.getX(i);
  return (g.userData.meanShade = c.count ? s / c.count : 1);
}
// put one character into the studio (on = true, every frame while the preview is open) or take it out
const _t = [0, 0, 0];
export function lookStudio(rig, on, { hemi, sun, exposure }) {
  if (!rig || !rig.mats) return;
  if (!on) {
    if (!rig.studio) return;
    rig.studio = false;
    for (const m of Object.values(rig.mats)) { if (m.userData.base) m.color.copy(m.userData.base); m.emissive.setRGB(0, 0, 0); m.envMapIntensity = 1; }
    return;
  }
  rig.studio = true;
  const L = studioLightLevel(hemi, sun);
  for (const [k, m] of Object.entries(rig.mats)) {
    const base = m.userData.base || (m.userData.base = m.color.clone());
    const shade = k === "hairV" ? meanShade(rig.P.hair.geometry) : 1;
    const X = untoneMap([base.r, base.g, base.b], exposure);   // the swatch, as scene light
    for (let i = 0; i < 3; i++) _t[i] = X[i];
    m.color.setRGB((FORM * _t[0]) / Math.max(0.02, L[0]) / shade, (FORM * _t[1]) / Math.max(0.02, L[1]) / shade, (FORM * _t[2]) / Math.max(0.02, L[2]) / shade);
    m.emissive.setRGB((1 - FORM) * _t[0], (1 - FORM) * _t[1], (1 - FORM) * _t[2]);
    m.envMapIntensity = 0;
  }
}
