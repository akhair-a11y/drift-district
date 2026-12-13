// Ram-air parachute: a nine-cell wing that arcs over the jumper. Every cell has an airfoil-shaped top and bottom skin
// that puff up between the ribs, open mouths at the front, rib walls inside, darker sewn seams along each rib, a ripstop
// weave, suspension lines in four rows down to the risers, brake lines to the toggles and a slider part-way down.
// A colour scheme is picked for each jump (paintChute), and friends see the same scheme.
import * as THREE from "three";
import { scene } from "./00-scene.js";

// [main, second, trim, pattern]: pattern 0 alternating cells, 1 centre band, 2 coloured tips, 3 fade, 4 chevron
export const CHUTE_SCHEMES = [
  [0xff4fd8, 0xffffff, 0x2a1640, 0],   // pink and white
  [0x1f7bff, 0xffd23d, 0x101a33, 1],   // blue with a yellow band
  [0xff6a1a, 0x1b1b22, 0xffffff, 2],   // orange with black tips
  [0x2ee6d0, 0x0f3a5a, 0xffffff, 3],   // teal fading to navy
  [0xd8262f, 0xf4f0e6, 0x1c1c22, 4],   // red and cream chevron
  [0x8a3cff, 0x18e0ff, 0x120a24, 0],   // violet and cyan
  [0x3fbf4a, 0xffe14d, 0x142414, 2],   // green with yellow tips
  [0x101218, 0xff3b6b, 0xffffff, 1],   // black with a hot pink band
  [0xffc21a, 0x2b2b33, 0xfff6d8, 4],   // gold and charcoal chevron
  [0xf2f4f8, 0x1f7bff, 0xd8262f, 3],   // white fading to blue
];

const CELLS = 9, R = 3.45, CY = 1.55, THETA = 0.8, CHORD = 2.75, ZLE = 1.15;
const SPAN_F = [0, 0.07, 0.28, 0.5, 0.72, 0.93];   // where the span is sampled across a cell (seams at 0)
const CH = [0, 0.012, 0.035, 0.075, 0.13, 0.21, 0.31, 0.43, 0.56, 0.7, 0.85, 1];
const MOUTH = 0.07;   // the bottom skin starts this far back, leaving the cell mouths open

const half = (c) => 5 * 0.16 * (0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1036 * c ** 4);
const camber = (c) => 0.05 * (1 - (2 * c - 1) ** 2);
// a point on the wing: s across the span (-1..1), c along the chord (0 front, 1 back), side +1 top / -1 bottom, f cell fraction
function wingPoint(s, c, side, f, out) {
  const th = s * THETA;
  let off = (camber(c) + side * half(c) * (side > 0 ? 1 : 0.55)) * CHORD - c * 0.32;   // a little nose-up, tail lower
  off += side * Math.sin(Math.PI * f) * (side > 0 ? 0.075 : 0.035) * (1 - 0.55 * c);   // cells puff out between ribs
  const r = R + off;
  out[0] = Math.sin(th) * r; out[1] = CY + Math.cos(th) * r; out[2] = ZLE - c * CHORD;
  return out;
}

let _weave = null;
function weave() {
  if (_weave) return _weave;
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext && c.getContext("2d");
  if (g) {
    g.fillStyle = "#f3f3f3"; g.fillRect(0, 0, 64, 64);
    for (let i = 0; i < 64; i += 2) { g.fillStyle = i % 4 ? "rgba(0,0,0,0.035)" : "rgba(255,255,255,0.05)"; g.fillRect(i, 0, 1, 64); g.fillRect(0, i, 64, 1); }
    g.fillStyle = "rgba(0,0,0,0.12)";
    for (let i = 0; i < 64; i += 16) { g.fillRect(i, 0, 1, 64); g.fillRect(0, i, 64, 1); }   // the ripstop grid
  }
  _weave = new THREE.CanvasTexture(c);
  _weave.wrapS = _weave.wrapT = THREE.RepeatWrapping; _weave.anisotropy = 4;
  return _weave;
}

// colour of a cell for a scheme: k = cell index, u = 0..1 along the chord
function cellCol(sc, k, u, out) {
  const [a, b, , pat] = sc, mid = (CELLS - 1) / 2, d = Math.abs(k - mid);
  let w = 0;   // 0 main, 1 second
  if (pat === 0) w = k % 2;
  else if (pat === 1) w = d < 1 ? 1 : 0;
  else if (pat === 2) w = d > mid - 1.5 ? 1 : 0;
  else if (pat === 3) w = d / mid;
  else if (pat === 4) w = (u * 2.2 + d * 0.36) % 1 < 0.5 ? 0 : 1;
  out.setHex(a).lerp(_cb.setHex(b), w);
  return out;
}
const _cb = new THREE.Color(), _cc = new THREE.Color();

export function makeChute(scheme = 0) {
  const g = new THREE.Group();
  // ---- skins: top then bottom, one strip of quads per cell ----
  const pos = [], uv = [], idx = [], info = [];   // info: [cell, chord u, seam darkening, bottom?]
  const p = [0, 0, 0];
  const cols = CELLS * SPAN_F.length + 1;
  for (const side of [1, -1]) {
    const ch = side > 0 ? CH : CH.map((c) => MOUTH + c * (1 - MOUTH));
    const base = pos.length / 3;
    for (let ci = 0; ci < ch.length; ci++) {
      for (let j = 0; j < cols; j++) {
        const k = Math.min(CELLS - 1, Math.floor(j / SPAN_F.length)), f = j === cols - 1 ? 1 : SPAN_F[j % SPAN_F.length];
        const s = ((k + (j === cols - 1 ? 1 : f)) / CELLS) * 2 - 1;
        wingPoint(s, ch[ci], side, j === cols - 1 ? 0 : f, p);
        pos.push(p[0], p[1], p[2]);
        uv.push((s + 1) * 7, ch[ci] * 5.5);
        const seam = f === 0 || j === cols - 1 ? 0.7 : f < 0.1 || f > 0.9 ? 0.95 : 1;
        info.push(k, ch[ci], seam * (side > 0 ? 1 : 0.8) * (side > 0 ? 1 - 0.1 * ch[ci] : 1), side < 0 ? 1 : 0);
      }
    }
    for (let ci = 0; ci < ch.length - 1; ci++) for (let j = 0; j < cols - 1; j++) {
      const a = base + ci * cols + j, b = a + 1, c = a + cols, d = c + 1;
      if (side > 0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
    }
  }
  // ---- ribs: a closed airfoil wall at every seam (only seen through the mouths and at the tips) ----
  for (let r = 0; r <= CELLS; r++) {
    const s = (r / CELLS) * 2 - 1, base = pos.length / 3, k = Math.min(CELLS - 1, r);
    for (const c of CH) { wingPoint(s, c, 1, 0, p); pos.push(...p); uv.push(c * 5, 0); info.push(k, c, 0.55, 2); }
    for (const c of CH) { wingPoint(s, MOUTH + c * (1 - MOUTH), -1, 0, p); pos.push(...p); uv.push(c * 5, 1); info.push(k, c, 0.5, 2); }
    const n = CH.length;
    for (let i = 0; i < n - 1; i++) idx.push(base + i, base + n + i, base + i + 1, base + i + 1, base + n + i, base + n + i + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: weave(), roughness: 0.78, metalness: 0, side: THREE.DoubleSide });
  const wing = new THREE.Mesh(geo, mat);
  wing.castShadow = true; wing.userData.info = info;
  g.add(wing);

  // ---- lines: four rows (A to D) from every rib down to the front and back risers; brake lines from the tail ----
  const lp = [], q = [0, 0, 0];
  const riser = (sd, back) => [sd * 0.24, 2.0, back ? -0.08 : 0.08];
  const slider = [];
  for (let r = 0; r <= CELLS; r++) {
    const s = (r / CELLS) * 2 - 1, sd = s < 0 ? -1 : s > 0 ? 1 : (r % 2 ? 1 : -1);
    for (const [c, back] of [[0.1, 0], [0.3, 0], [0.55, 1], [0.8, 1]]) {
      wingPoint(s, MOUTH + c * (1 - MOUTH), -1, 0, q);
      const e = riser(sd, back);
      // a cascade: the line splits a third of the way up
      const m = [q[0] + (e[0] - q[0]) * 0.3, q[1] + (e[1] - q[1]) * 0.3, q[2] + (e[2] - q[2]) * 0.3];
      lp.push(...q, ...m, ...m, ...e);
    }
    if (Math.abs(s) > 0.3) { wingPoint(s, 1, -1, 0, q); lp.push(...q, sd * 0.3, 2.05, -0.12); }   // brake lines to the toggles
  }
  for (const sd of [-1, 1]) for (const back of [0, 1]) { const e = riser(sd, back); lp.push(sd * 0.2, 1.45, 0, ...e); slider.push(e); }
  const lgeo = new THREE.BufferGeometry();
  lgeo.setAttribute("position", new THREE.Float32BufferAttribute(lp, 3));
  const lines = new THREE.LineSegments(lgeo, new THREE.LineBasicMaterial({ color: 0x4a4a52, transparent: true, opacity: 0.85 }));
  g.add(lines);
  // the slider: a small square of fabric with a grommet at each corner, sitting a little way up the lines
  const sg = new THREE.PlaneGeometry(0.62, 0.5);
  const sl = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, side: THREE.DoubleSide }));
  sl.rotation.x = -Math.PI / 2; sl.position.set(0, 2.45, 0);
  g.add(sl);
  g.userData = { wing, slider: sl, scheme: -1 };
  paintChute(g, scheme);
  g.visible = false;
  scene.add(g);
  return g;
}

// colour the canopy with one of the schemes (trim runs along the nose and tail, seams a little darker)
export function paintChute(g, scheme) {
  const i = ((scheme | 0) % CHUTE_SCHEMES.length + CHUTE_SCHEMES.length) % CHUTE_SCHEMES.length;
  if (g.userData.scheme === i) return;
  g.userData.scheme = i;
  const sc = CHUTE_SCHEMES[i], wing = g.userData.wing, info = wing.userData.info, col = wing.geometry.attributes.color;
  for (let v = 0; v < info.length / 4; v++) {
    const k = info[v * 4], u = info[v * 4 + 1], shade = info[v * 4 + 2], kind = info[v * 4 + 3];
    if (kind === 2) _cc.setHex(sc[2]).lerp(_cb.setHex(0x202024), 0.35);   // ribs
    else if (kind === 0 && (u < 0.04 || u > 0.94)) _cc.setHex(sc[2]);   // trim along the nose and the tail
    else cellCol(sc, k, u, _cc);
    _cc.multiplyScalar(shade);
    col.setXYZ(v, _cc.r, _cc.g, _cc.b);
  }
  col.needsUpdate = true;
  g.userData.slider.material.color.setHex(sc[1]);
}

// a different scheme from last time
let lastScheme = 0;
export function pickScheme(rand = Math.random) {
  let s = Math.floor(rand() * CHUTE_SCHEMES.length);
  if (s === lastScheme) s = (s + 1 + Math.floor(rand() * (CHUTE_SCHEMES.length - 1))) % CHUTE_SCHEMES.length;
  lastScheme = s;
  return s;
}
