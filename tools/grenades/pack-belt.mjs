// Packs the Tactical Belt from a real model: Mindfront's "Tactical Vest (male)" for MakeHuman (CC BY 4.0,
// mindfront_tactical_vest_male, MakeHuman community assets, as collected in
// https://github.com/RavinMaddHatter/Madhatters-Table-Top-RPG-Mini-Maker src/assets/clothes/mindfront_tactical_vest_male).
// With its own UVs and texture (the belt itself is a strip of that texture's MOLLE webbing, grenade-belt.js):
//  - POUCH: one of its front magazine pouches (pouch, bungee strap and quick-release buckle). grenade-belt.js scales it
//    into the five grenade pouches and the knife sheath.
// The texture goes to public/gear/tac-vest.webp (downscaled, nothing else changed).
//   node tools/grenades/pack-belt.mjs <vest folder>
import fs from "fs";
import { execSync } from "child_process";
const dir = process.argv[2].replace(/\/?$/, "/");
const L = fs.readFileSync(dir + "tactical_vest_male.obj", "utf8").split("\n");
const V = [], T = [], F = [];
for (const l of L) { const a = l.trim().split(/\s+/); if (a[0] === "v") V.push(a.slice(1, 4).map((x) => +x * 0.1)); else if (a[0] === "vt") T.push(a.slice(1, 3).map(Number)); else if (a[0] === "f") F.push(a.slice(1).map((s) => s.split("/").map((q) => parseInt(q) - 1))); }
const par = V.map((_, i) => i), find = (i) => (par[i] === i ? i : (par[i] = find(par[i])));
for (const f of F) for (let k = 1; k < f.length; k++) { const a = find(f[0][0]), b = find(f[k][0]); if (a !== b) par[a] = b; }
const comps = new Map();
for (const f of F) { const r = find(f[0][0]); if (!comps.has(r)) comps.set(r, { n: 0, x0: 9, x1: -9, y0: 9, y1: -9 }); const c = comps.get(r); c.n++; for (const q of f) { const [x, y] = V[q[0]]; c.x0 = Math.min(c.x0, x); c.x1 = Math.max(c.x1, x); c.y0 = Math.min(c.y0, y); c.y1 = Math.max(c.y1, y); } }
const shell = [...comps.entries()].sort((a, b) => (b[1].y1 - b[1].y0) - (a[1].y1 - a[1].y0))[0][0];
// ---- BAND: the shell's bottom 5 cm
const BAND_H = 0.05, BINS = 72;
let cx = 0, cz = 0, n = 0;
for (let i = 0; i < V.length; i++) if (find(i) === shell) { cx += V[i][0]; cz += V[i][2]; n++; }
cx /= n; cz /= n;
const ang = (i) => Math.atan2(V[i][0] - cx, V[i][2] - cz);   // 0 = front (+z), + toward +x (the character's left)
const bin = (a) => ((Math.round(((a + Math.PI) / (2 * Math.PI)) * BINS) % BINS) + BINS) % BINS;
const yb = new Array(BINS).fill(9);
for (let i = 0; i < V.length; i++) if (find(i) === shell) { const b = bin(ang(i)); yb[b] = Math.min(yb[b], V[i][1]); }
for (let k = 0; k < BINS; k++) if (yb[k] > 8) yb[k] = yb[(k + BINS - 1) % BINS];
const hOf = (i) => (V[i][1] - yb[bin(ang(i))]) / BAND_H;
const bandMap = new Map(), bandV = [], bandI = [];
const bv = (q) => { const key = q[0] + "/" + q[1]; if (!bandMap.has(key)) { bandMap.set(key, bandV.length / 4); bandV.push(+ang(q[0]).toFixed(4), +Math.max(0, Math.min(1, hOf(q[0]))).toFixed(3), +T[q[1]][0].toFixed(4), +T[q[1]][1].toFixed(4)); } return bandMap.get(key); };
for (const f of F) {
  if (find(f[0][0]) !== shell || f.some((q) => hOf(q[0]) > 1.08)) continue;
  for (let k = 1; k + 1 < f.length; k++) bandI.push(bv(f[0]), bv(f[k]), bv(f[k + 1]));
}
// ---- POUCH: the front pouch left of the zip (component centres 3 to 11 cm along x)
const inPouch = (r) => { const c = comps.get(r), mx = (c.x0 + c.x1) / 2; return r !== shell && mx > 0.03 && mx < 0.11 && c.y1 < 0.42; };
let x0 = 9, x1 = -9, y1 = -9, z0 = 9;
for (const f of F) if (inPouch(find(f[0][0]))) for (const q of f) { const [x, y, z] = V[q[0]]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y1 = Math.max(y1, y); z0 = Math.min(z0, z); }
const pm = new Map(), pV = [], pI = [];
const pv = (q) => { const key = q[0] + "/" + q[1]; if (!pm.has(key)) { pm.set(key, pV.length / 5); const [x, y, z] = V[q[0]]; pV.push(+(x - (x0 + x1) / 2).toFixed(4), +(y - y1).toFixed(4), +(z - z0).toFixed(4), +T[q[1]][0].toFixed(4), +T[q[1]][1].toFixed(4)); } return pm.get(key); };
for (const f of F) if (inPouch(find(f[0][0]))) for (let k = 1; k + 1 < f.length; k++) pI.push(pv(f[0]), pv(f[k]), pv(f[k + 1]));
// a pouch is drawn six times per person: cut it to about 1,400 triangles (meshoptimizer's simplifier keeps the shape,
// the UV seams and the buckle's outline; it only drops triangles). meshoptimizer (MIT) is a tool-only dependency:
//   MESHOPT=/path/to/node_modules/meshoptimizer node tools/grenades/pack-belt.mjs <vest folder>
{
  const { MeshoptSimplifier: MS } = await import(process.env.MESHOPT + "/index.module.js");
  await MS.ready;
  const pos = new Float32Array(pV.length / 5 * 3);
  for (let i = 0, k = 0; i < pV.length; i += 5) { pos[k++] = pV[i]; pos[k++] = pV[i + 1]; pos[k++] = pV[i + 2]; }
  const [idx, err] = MS.simplify(new Uint32Array(pI), pos, 3, 4200, 0.02, ["LockBorder"]);
  const used = new Map(), nV = [];
  const nI = [...idx].map((i) => { if (!used.has(i)) { used.set(i, nV.length / 5); nV.push(...pV.slice(i * 5, i * 5 + 5)); } return used.get(i); });
  console.log("pouch simplified", pI.length / 3, "->", nI.length / 3, "tris, error", err.toFixed(4));
  pV.length = 0; pV.push(...nV); pI.length = 0; pI.push(...nI);
}
let pz1 = 0, py0 = 0; for (let i = 0; i < pV.length; i += 5) { py0 = Math.min(py0, pV[i + 1]); pz1 = Math.max(pz1, pV[i + 2]); }
const js = `// Generated by tools/grenades/pack-belt.mjs from Mindfront's Tactical Vest (male) for MakeHuman (CC BY 4.0, see
// assets/models/CREDITS-grenades.md). POUCH: [x, y, z (m; top at y 0, back against the belt at z 0), u, v]. Texture:
// public/gear/tac-vest.webp. Do not edit by hand.
export const POUCH = { w: ${(x1 - x0).toFixed(4)}, h: ${(-py0).toFixed(4)}, d: ${pz1.toFixed(4)}, v: ${JSON.stringify(pV)}, i: ${JSON.stringify(pI)} };
`;
fs.writeFileSync(new URL("../../src/game/models/tac-belt.js", import.meta.url), js);
fs.mkdirSync(new URL("../../public/gear/", import.meta.url), { recursive: true });
execSync(`convert "${dir}Tactical_Vest.png" -resize 1024x1024 -quality 86 "${new URL("../../public/gear/tac-vest.webp", import.meta.url).pathname}"`);
console.log("tac-belt.js", (js.length / 1024).toFixed(1), "KB; pouch", pV.length / 5, "verts", pI.length / 3, "tris,", ((x1 - x0) * 100).toFixed(1), "x", (-py0 * 100).toFixed(1), "x", (pz1 * 100).toFixed(1), "cm; webp", fs.statSync(new URL("../../public/gear/tac-vest.webp", import.meta.url)).size);
