// Packs the CC0 combat knife (assets/models/grenade/k-weapon-knife-sharp.glb: Kenney "Weapon Pack", CC0, see
// assets/models/CREDITS-grenades.md) into src/game/models/knife.js, in the game's knife space:
//   +y along the blade (tip up), origin where the grip meets the guard, sized to LEN overall (a KA-BAR is 30 cm).
//   Each part keeps its material colour; positions int16 at 0.01 mm, normals int8, indices uint16, base64.
//   node tools/grenades/pack-knife.mjs
import { readFileSync, writeFileSync } from "node:fs";

const SRC = new URL("../../assets/models/grenade/k-weapon-knife-sharp.glb", import.meta.url);
const OUT = new URL("../../src/game/models/knife.js", import.meta.url);
const LEN = 0.3;

const b = readFileSync(SRC), jl = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + jl).toString());
const bin = b.subarray(20 + jl + 8, 20 + jl + 8 + b.readUInt32LE(20 + jl));
const N = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const acc = (i) => {
  const a = j.accessors[i], bv = j.bufferViews[a.bufferView], n = N[a.type];
  const T = { 5126: [4, "readFloatLE"], 5125: [4, "readUInt32LE"], 5123: [2, "readUInt16LE"], 5121: [1, "readUInt8"] }[a.componentType];
  const st = bv.byteStride || n * T[0], off = (bv.byteOffset || 0) + (a.byteOffset || 0), out = new Array(a.count * n);
  for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = bin[T[1]](off + k * st + c * T[0]);
  return out;
};
const mul = (a, c) => { const o = new Array(16).fill(0); for (let x = 0; x < 4; x++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[x * 4 + r] += a[k * 4 + r] * c[x * 4 + k]; return o; };
function local(n) {
  const [x, y, z, w] = n.rotation || [0, 0, 0, 1], [sx, sy, sz] = n.scale || [1, 1, 1], t = n.translation || [0, 0, 0];
  return [(1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0, t[0], t[1], t[2], 1];
}
const srgb = (c) => { const v = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055; return Math.max(0, Math.min(255, Math.round(v * 255))); };
const parts = new Map();
const walk = (ni, P) => {
  const n = j.nodes[ni], M = mul(P, local(n));
  if (n.mesh != null) for (const pr of j.meshes[n.mesh].primitives) {
    const mat = j.materials[pr.material], key = mat.name;
    if (!parts.has(key)) parts.set(key, { mat, pos: [], nrm: [], idx: [] });
    const q = parts.get(key), base = q.pos.length / 3;
    const pos = acc(pr.attributes.POSITION), nrm = acc(pr.attributes.NORMAL), idx = acc(pr.indices);
    for (let k = 0; k < pos.length; k += 3) {
      const x = pos[k], y = pos[k + 1], z = pos[k + 2];
      q.pos.push(M[0] * x + M[4] * y + M[8] * z + M[12], M[1] * x + M[5] * y + M[9] * z + M[13], M[2] * x + M[6] * y + M[10] * z + M[14]);
      const a = nrm[k], bb = nrm[k + 1], c = nrm[k + 2];
      const nx = M[0] * a + M[4] * bb + M[8] * c, ny = M[1] * a + M[5] * bb + M[9] * c, nz = M[2] * a + M[6] * bb + M[10] * c, l = Math.hypot(nx, ny, nz) || 1;
      q.nrm.push(nx / l, ny / l, nz / l);
    }
    for (const i of idx) q.idx.push(base + i);
  }
  for (const c of n.children || []) walk(c, M);
};
for (const r of j.scenes[j.scene || 0].nodes) walk(r, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);


// the pack's three parts share one vertex list: keep only the vertices each part's triangles use
for (const [, q] of parts) {
  const map = new Map(), pos = [], nrm = [];
  q.idx = q.idx.map((i) => { if (!map.has(i)) { map.set(i, pos.length / 3); pos.push(q.pos[i * 3], q.pos[i * 3 + 1], q.pos[i * 3 + 2]); nrm.push(q.nrm[i * 3], q.nrm[i * 3 + 1], q.nrm[i * 3 + 2]); } return map.get(i); });
  q.pos = pos; q.nrm = nrm;
}
// blade steel, black grip, dark guard (the pack's flat greys read as plastic)
const LOOK = { greyLight: [0xb8, 0xbc, 0xc0, 0.85, 0.3], greyDark: [0x24, 0x26, 0x24, 0.0, 0.85], dark: [0x3c, 0x3a, 0x34, 0.1, 0.7] };
const B = parts.get("greyLight");
let lo = [9, 9, 9], hi = [-9, -9, -9], ylo = 9, yhi = -9;
for (const [, q] of parts) for (let k = 0; k < q.pos.length; k += 3) { ylo = Math.min(ylo, q.pos[k + 1]); yhi = Math.max(yhi, q.pos[k + 1]); }
for (let k = 0; k < B.pos.length; k += 3) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], B.pos[k + c]); hi[c] = Math.max(hi[c], B.pos[k + c]); }
const S = LEN / (yhi - ylo), o = [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2];
// the blade's flat goes to the x-y plane (thin in z) and its edge to +x
const flatX = hi[0] - lo[0] < hi[2] - lo[2];
const out = [];
let tip = 0, butt = 0;
for (const [name, q] of parts) {
  const p16 = new Int16Array(q.pos.length), n8 = new Int8Array(q.nrm.length);
  for (let k = 0; k < q.pos.length; k += 3) {
    let x = (q.pos[k] - o[0]) * S, y = (q.pos[k + 1] - o[1]) * S, z = (q.pos[k + 2] - o[2]) * S;
    let nx = q.nrm[k], ny = q.nrm[k + 1], nz = q.nrm[k + 2];
    if (flatX) { [x, z] = [z, -x]; [nx, nz] = [nz, -nx]; }
    tip = Math.max(tip, y); butt = Math.min(butt, y);
    p16[k] = Math.round(x * 1e5); p16[k + 1] = Math.round(y * 1e5); p16[k + 2] = Math.round(z * 1e5);
    n8[k] = Math.round(nx * 127); n8[k + 1] = Math.round(ny * 127); n8[k + 2] = Math.round(nz * 127);
  }
  const L = LOOK[name] || [0x80, 0x80, 0x80, 0, 0.8];
  out.push({ name, color: (L[0] << 16) | (L[1] << 8) | L[2], metal: L[3], rough: L[4],
    pos: Buffer.from(p16.buffer).toString("base64"), nrm: Buffer.from(n8.buffer).toString("base64"), idx: Buffer.from(new Uint16Array(q.idx).buffer).toString("base64") });
}
const src = `// generated by tools/grenades/pack-knife.mjs from assets/models/grenade/k-weapon-knife-sharp.glb (Kenney, CC0 1.0)
// knife space: +y along the blade (tip up), origin where the grip meets the guard, the blade flat in x-y
export const KNIFE_TIP = ${tip.toFixed(4)}, KNIFE_BUTT = ${butt.toFixed(4)};
export const KNIFE_PARTS = ${JSON.stringify(out, null, 0).replace(/},{/g, "},\n  {")};
`;
writeFileSync(OUT, src);
console.log(`knife.js: ${out.length} parts, ${(src.length / 1024).toFixed(1)} KB, tip ${tip.toFixed(3)} butt ${butt.toFixed(3)}, flatX ${flatX}`);
