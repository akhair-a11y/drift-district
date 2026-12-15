// Bakes the CC0 battle axe (Quaternius "Double Axe", Weapon_DoubleAxe, from the npm package
// @netforge/asset-library-files 0.2.0, library/lowpoly/axe.glb; licence in assets/models/CREDITS-axe.md) into
// src/game/models/axe.js: indexed triangles with a colour per vertex (material colour times the palette texture at
// the vertex's UV), positions in metres from the model's own origin, and a per-vertex blade mask (the steel, which
// gets the faint glow). Same method as tools/dm-props/bake.mjs.
// Run (needs @gltf-transform/core, @gltf-transform/extensions, meshoptimizer, pngjs; not game dependencies):
//   NODE_PATH=<their node_modules> node tools/axe/bake.mjs <library/lowpoly dir> [out.js]
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
const require = createRequire(process.env.NODE_PATH.replace(/\/?$/, "/") + "x.js");
const { NodeIO } = require("@gltf-transform/core");
const { ALL_EXTENSIONS } = require("@gltf-transform/extensions");
const { MeshoptDecoder } = require("meshoptimizer");
const { PNG } = require("pngjs");
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
const DIR = process.argv[2];
const mul = (m, v) => [m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12], m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13], m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14]];
const doc = await io.read(`${DIR}/axe.glb`);
const pos = [], col = [], idx = [];
const pngs = new Map();
const tex = (t) => { if (!pngs.has(t)) pngs.set(t, PNG.sync.read(Buffer.from(t.getImage()))); return pngs.get(t); };
for (const scene of doc.getRoot().listScenes()) scene.traverse((node) => {
  const mesh = node.getMesh(); if (!mesh) return;
  const M = node.getWorldMatrix();
  for (const p of mesh.listPrimitives()) {
    const P = p.getAttribute("POSITION"), U = p.getAttribute("TEXCOORD_0"), I = p.getIndices(), mat = p.getMaterial();
    const f = mat ? mat.getBaseColorFactor() : [1, 1, 1, 1], T = mat && mat.getBaseColorTexture();
    const base = pos.length / 3;
    for (let i = 0; i < P.getCount(); i++) {
      pos.push(...mul(M, P.getElement(i, [])));
      let c = [f[0], f[1], f[2]];
      if (T && U) {
        const img = tex(T), uv = U.getElement(i, []);
        const x = Math.min(img.width - 1, Math.max(0, Math.floor((uv[0] - Math.floor(uv[0])) * img.width)));
        const y = Math.min(img.height - 1, Math.max(0, Math.floor((uv[1] - Math.floor(uv[1])) * img.height)));
        const o = (y * img.width + x) * 4;
        c = c.map((v, k) => v * Math.pow(img.data[o + k] / 255, 2.2));
      }
      col.push(...c.map((v) => Math.round(Math.pow(Math.min(1, v), 1 / 2.2) * 255)));
    }
    if (I) for (let i = 0; i < I.getCount(); i++) idx.push(base + I.getScalar(i));
    else for (let i = 0; i < P.getCount(); i++) idx.push(base + i);
  }
});
const n = pos.length / 3;
// The model lies tilted. Stand it up: the handle (wood) runs along -y from the grip at the origin to the head, the
// two blades stick out along +z and -z (the way it swings), the flats face x.
const isWood = (i) => col[i * 3] > col[i * 3 + 2] + 25;
const isSteel = (i) => { const r = col[i * 3], g = col[i * 3 + 1], b = col[i * 3 + 2]; return Math.max(r, g, b) - Math.min(r, g, b) < 20 && r > 100; };
const mean = (sel) => { const m = [0, 0, 0]; let k = 0; for (let i = 0; i < n; i++) if (sel(i)) { for (let j = 0; j < 3; j++) m[j] += pos[i * 3 + j]; k++; } return m.map((v) => v / k); };
function mainAxis(sel, c, not) {   // power iteration on the covariance (optionally with one direction removed)
  const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < n; i++) if (sel(i)) {
    let d = [0, 1, 2].map((j) => pos[i * 3 + j] - c[j]);
    if (not) { const t = d[0] * not[0] + d[1] * not[1] + d[2] * not[2]; d = d.map((v, j) => v - t * not[j]); }
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) C[a][b] += d[a] * d[b];
  }
  let v = [0.3, 0.8, 0.5];
  for (let k = 0; k < 60; k++) { v = [0, 1, 2].map((a) => C[a][0] * v[0] + C[a][1] * v[1] + C[a][2] * v[2]); const L = Math.hypot(...v); v = v.map((x) => x / L); }
  return v;
}
const cw = mean(isWood), cs = mean(isSteel);
let u = mainAxis(isWood, cw);                                   // handle axis
const towardHead = [0, 1, 2].map((j) => cs[j] - cw[j]);
if (u[0] * towardHead[0] + u[1] * towardHead[1] + u[2] * towardHead[2] < 0) u = u.map((x) => -x);
let z = mainAxis(isSteel, cs, u);                               // across the blades
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
z = z.map((x, j) => x - dot(z, u) * u[j]); { const L = Math.hypot(...z); z = z.map((x) => x / L); }
const yAx = u.map((x) => -x), xAx = cross(yAx, z);              // right-handed: x = y × z
let tMin = 1e9; for (let i = 0; i < n; i++) if (isWood(i)) tMin = Math.min(tMin, dot([pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], u));
const grip = cw.map((v, j) => v + (tMin + 0.05 - dot(cw, u)) * u[j]);   // 5 cm in from the butt of the handle
for (let i = 0; i < n; i++) {
  const d = [0, 1, 2].map((j) => pos[i * 3 + j] - grip[j]);
  pos[i * 3] = dot(d, xAx); pos[i * 3 + 1] = dot(d, yAx); pos[i * 3 + 2] = dot(d, z);
}
// steel: grey (low saturation) vertices; wood and leather are brown
const blade = new Uint8Array(n);
const tally = {};
for (let i = 0; i < n; i++) {
  const r = col[i * 3], g = col[i * 3 + 1], b = col[i * 3 + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  blade[i] = mx - mn < 28 && mx > 100 ? 1 : 0;   // the bright steel of the two blades
  const k = `${r >> 4},${g >> 4},${b >> 4}`; tally[k] = (tally[k] || 0) + 1;
}
const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
for (let i = 0; i < pos.length; i++) { lo[i % 3] = Math.min(lo[i % 3], pos[i]); hi[i % 3] = Math.max(hi[i % 3], pos[i]); }
const b64 = (a) => Buffer.from(a.buffer).toString("base64");
const out = { src: "Weapon_DoubleAxe", lo: lo.map((v) => +v.toFixed(4)), hi: hi.map((v) => +v.toFixed(4)), n,
  p: b64(new Float32Array(pos)), c: b64(new Uint8Array(col)), i: b64(new Uint16Array(idx)), m: b64(blade) };
console.log("verts", n, "tris", idx.length / 3, "blade verts", blade.reduce((a, b) => a + b, 0), "size", hi.map((v, k) => (v - lo[k]).toFixed(3)).join(" x "), "lo", out.lo.join(","), "hi", out.hi.join(","));
console.log("colours (sRGB/16):", Object.entries(tally).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${k}:${v}`).join("  "));
writeFileSync(process.argv[3] || "src/game/models/axe.js",
  `// GENERATED by tools/axe/bake.mjs: CC0 battle axe (Quaternius "Double Axe"), see assets/models/CREDITS-axe.md.\n` +
  `// p: Float32 xyz (m, model origin), c: Uint8 sRGB rgb, i: Uint16 indices, m: Uint8 blade mask (base64).\n` +
  `export const AXE_MODEL = ${JSON.stringify(out)};\n`);
