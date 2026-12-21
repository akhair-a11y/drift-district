// Look studio: while you change your look (SWEENEY JEANS, or the menu's character tab), you are lit like in a fitting
// room so every colour reads as its swatch. The world's light at that moment (a blue night sky, the moon, a dim shop)
// would otherwise make a light skin tone look grey or blonde hair look dark. Only your own character changes, and only
// while the preview is open: each of its materials gets a soft fill (emissive) plus its colour rescaled so that, under
// the scene's own lights, its average comes out as the swatch after tone mapping; the sky's reflection is switched off
// on it. When the preview closes, everything goes back. check:swatch measures the result.
import * as THREE from "three";
import { mhLook } from "./base-body.js";                 // 33.4 clothesCart (below)
import { CLOTHES } from "../../worker/prices.js";        // 33.4: the server's price list, shown only (the server charges)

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
export function studioLightLevel(hemi, sun, spot) {
  _h.copy(hemi.color).multiplyScalar(hemi.intensity); _g.copy(hemi.groundColor).multiplyScalar(hemi.intensity);
  // the key light (sun or moon), averaged over you all the way round (sides, tops of the head and shoulders, a cap)
  const s = sun.intensity * 0.24;
  const L = [0.5 * (_h.r + _g.r) + sun.color.r * s, 0.5 * (_h.g + _g.g) + sun.color.g * s, 0.5 * (_h.b + _g.b) + sun.color.b * s];
  // the shop's spotlight (in SWEENEY JEANS): above you and a little toward the camera, so the side you see gets it
  if (spot && spot.intensity > 0) { const k = spot.intensity * SPOT.share; L[0] += spot.color.r * k; L[1] += spot.color.g * k; L[2] += spot.color.b * k; }
  return L;
}

// ---- SWEENEY JEANS spotlight: while you change your look in the shop, a warm spotlight shines on you from above,
// a little toward the camera, so you are lit well (the BASE bodies and their clothes too, which use their own
// materials). It follows the camera round you and fades in and out. No shadows and no distance falloff. ----
export const SPOT = { intensity: 1.6, color: 0xfff1e4, angle: 0.6, penumbra: 0.5, up: 3.3, toward: 1.3, aim: 1.0, share: 0.3, fade: 6 };
export function makeStudioSpot(scene) {
  const s = new THREE.SpotLight(SPOT.color, 0, 0, SPOT.angle, SPOT.penumbra, 1);
  s.name = "studio-spot"; s.castShadow = false; s.target.name = "studio-spot-target";
  scene.add(s); scene.add(s.target);
  return s;
}
export function updateStudioSpot(s, on, pos, cam, dt) {
  if (!s) return;
  s.intensity += ((on ? SPOT.intensity : 0) - s.intensity) * Math.min(1, dt * SPOT.fade);
  if (!on && s.intensity < 0.01) s.intensity = 0;
  let dx = cam.x - pos.x, dz = cam.z - pos.z; const d = Math.hypot(dx, dz);
  if (d > 1e-4) { dx /= d; dz /= d; } else { dx = 0; dz = 1; }
  s.position.set(pos.x + dx * SPOT.toward, pos.y + SPOT.up, pos.z + dz * SPOT.toward);
  s.target.position.set(pos.x, pos.y + SPOT.aim, pos.z);
  s.updateMatrixWorld(); s.target.updateMatrixWorld();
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
export function lookStudio(rig, on, { hemi, sun, exposure, spot }) {
  if (!rig || !rig.mats) return;
  if (!on) {
    if (!rig.studio) return;
    rig.studio = false;
    for (const m of Object.values(rig.mats)) { if (m.userData.base) m.color.copy(m.userData.base); m.emissive.setRGB(0, 0, 0); m.envMapIntensity = 1; }
    return;
  }
  rig.studio = true;
  const L = studioLightLevel(hemi, sun, spot);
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

// ---- 33.4: what a change of look costs at SWEENEY JEANS (signed-in players; guests change everything for free) ----
// clothesCart(before, after, base) lists the priced changes from the look you walked in with (before) to the one you
// leave with (after): [{ key, item, price, label }], item as in worker/prices.js CLOTHES. base = the BASE bodies
// (their MakeHuman slots, from mhLook); otherwise the NEW / CLASSIC body's own fields. Taking a piece off, skin, eyes,
// body shape, the character model and a body's default pieces cost nothing. revertCart(look, before, items) puts the listed pieces back.
const BASE_SLOTS = ["outfit", "shoes", "hat", "glasses", "ears", "neck", "wrist", "ankle", "bag", "hair", "brows"];
const CLASSIC = [["topType", "top", "tee"], ["botType", "bottom", "pants"], ["shoeType", "shoe", "sneakers"], ["hat", "cap", "none"],
  ["style", "haircut", "short"], ["facial", "facial", "none"]];
const DYES = { base: ["hair"], classic: ["top", "bot", "shoe", "jacket", "hatCol", "hair"] };
const priced = (item) => (Object.prototype.hasOwnProperty.call(CLOTHES, item) ? CLOTHES[item] : 0);
export function clothesCart(before, after, base) {
  const out = [], add = (key, item, label) => { const price = priced(item); if (price > 0) out.push({ key, item, price, label }); };
  const a = before || {}, b = after || {};
  if (base) {
    const ma = mhLook(a), mb = mhLook(b);
    // only a piece you picked costs money: the body's own default pieces (after a reset or a change of body) are free
    const picked = (s) => !!(b.mh && b.mh[s] !== undefined);
    for (const s of BASE_SLOTS) if (ma[s] !== mb[s] && mb[s] !== "none" && picked(s)) add("mh." + s, s + ":" + mb[s], s.toUpperCase());
  } else {
    for (const [k, slot, d] of CLASSIC) { const va = a[k] ?? d, vb = b[k] ?? d; if (va !== vb && vb !== "none") add(k, slot + ":" + vb, slot.toUpperCase()); }
    if (!!a.shades !== !!b.shades && b.shades) add("shades", "shades:on", "SUNGLASSES");
    if ((a.back || "") !== (b.back || "")) add("back", "print:back", "BACK PRINT");
  }
  for (const k of DYES[base ? "base" : "classic"]) if (a[k] !== b[k] && b[k] !== undefined) add(k, "dye:" + k, k === "hair" ? "HAIR COLOUR" : "DYE");
  return out;
}
export const cartTotal = (cart) => cart.reduce((s, x) => s + x.price, 0);
// put the listed (unpaid) pieces back to what you walked in with
export function revertCart(look, before, items) {
  let l = { ...look };
  for (const it of items) {
    if (it.key.startsWith("mh.")) { const s = it.key.slice(3); l = { ...l, mh: { ...(l.mh || {}), [s]: mhLook(before)[s] } }; }
    else l[it.key] = before[it.key];
  }
  return l;
}
