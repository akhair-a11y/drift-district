// Packs the CC0 gun models (assets/models/guns/*.glb: Quaternius "50 Low Poly Guns", Kenney "Weapon Pack", both CC0,
// see assets/models/CREDITS-weapons.md) into src/game/models/guns.js, in the game's gun space:
//   barrel toward local -y, top of the gun toward +z, origin where the gun hand holds the grip (as 18-combat-core
//   buildWeapon always had it), sized to a real length.
// Each gun keeps its parts per material (colour, metal, roughness), positions as int16 at 0.1 mm, normals as int8,
// indices as uint16, base64. Anchors: muzzle tip, where the support hand goes, the warhead part of the launcher.
//   node tools/guns/pack-guns.mjs
import { readFileSync, writeFileSync } from "node:fs";

// per gun: source file, which source axis points out of the barrel (fwd) and up, the length it should be (m), and in
// source units the hand (grip), the support hand, the muzzle tip. Picked from side renders (tools/guns/side.py).
const GUNS = {
  pistol:   { src: "q-guns50-pistol-1.glb",       fwd: "x", up: "y", len: 0.22, hand: [0.05, 0.15, 0], sup: [-0.05, -0.05, 0], tip: [1.48, 0.6, 0] },
  revolver: { src: "q-guns50-revolver-5.glb",     fwd: "x", up: "y", len: 0.32, hand: [-0.05, 0.15, 0], sup: [-0.12, -0.05, 0], tip: [1.72, 0.55, 0] },
  // R15.7 (Sir: "looks like an uzi"): Kenney's compact machine pistol, boxy body, magazine up the grip, short barrel
  smg:      { src: "k-weapon-uzi.glb",            fwd: "z", up: "y", len: 0.3, hand: [0, 0.225, -0.005], sup: [0, 0.205, 0.07], tip: [0, 0.27, 0.136], blued: true },
  rifle:    { src: "q-guns50-assaultrifle-2.glb",  fwd: "x", up: "y", len: 0.9, hand: [0.08, -0.02, 0], sup: [2.1, 0.5, 0], tip: [3.82, 0.65, 0] },
  shotgun:  { src: "q-guns50-shotgun-2.glb",       fwd: "x", up: "y", len: 1.0, hand: [0.15, 0.05, 0], sup: [1.75, 0.15, 0], tip: [4.35, 0.3, 0] },
  sniper:   { src: "q-guns50-sniperrifle-1.glb",   fwd: "x", up: "y", len: 1.15, hand: [-0.05, -0.1, 0], sup: [1.8, 0.0, 0], tip: [5.25, 0.3, 0] },
  rpg:      { src: "k-weapon-rocketlauncher.glb",  fwd: "z", up: "y", len: 1.2, hand: [0, 0.14, -0.2], sup: [0, 0.14, 0.16], tip: [0, 0.27, 0.515], warheadMesh: 0, olive: true },
};
const DIR = new URL("../../assets/models/guns/", import.meta.url);

function loadGLB(path) {
  const b = readFileSync(path), jl = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + jl).toString());
  const bin = b.subarray(20 + jl + 8, 20 + jl + 8 + b.readUInt32LE(20 + jl));
  const N = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
  const acc = (i) => {
    const a = j.accessors[i], bv = j.bufferViews[a.bufferView], n = N[a.type];
    const T = { 5126: [4, "readFloatLE"], 5125: [4, "readUInt32LE"], 5123: [2, "readUInt16LE"], 5121: [1, "readUInt8"] }[a.componentType];
    const st = bv.byteStride || n * T[0], off = (bv.byteOffset || 0) + (a.byteOffset || 0), out = new Array(a.count * n);
    for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = bin[T[1]](off + k * st + c * T[0]);
    return out;
  };
  return { j, acc };
}
// 4x4 column-major helpers
const mul = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
function local(n) {
  if (n.matrix) return n.matrix.slice();
  const [x, y, z, w] = n.rotation || [0, 0, 0, 1], [sx, sy, sz] = n.scale || [1, 1, 1], t = n.translation || [0, 0, 0];
  return [(1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0, t[0], t[1], t[2], 1];
}
const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const AX = { x: 0, y: 1, z: 2 };
// linear 0..1 to an sRGB hex, lifted a little: the packs are authored very dark for their own lighting
const srgb = (c) => { const v = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055; return Math.max(0, Math.min(255, Math.round(v * 255))); };

const out = {};
for (const [id, G] of Object.entries(GUNS)) {
  const { j, acc } = loadGLB(new URL(G.src, DIR));
  const f = AX[G.fwd], u = AX[G.up], s3 = 3 - f - u;   // the side axis
  // source -> gun space: y = -(fwd), z = up, x = side (sign chosen to keep the handedness)
  const sideSign = ((f + 1) % 3 === u) ? -1 : 1;   // fwd x up = side; game x = -(fwd cross up)... keep right-handed
  const toGun = (p) => [sideSign * (p[s3] - G.hand[s3]), -(p[f] - G.hand[f]), p[u] - G.hand[u]];
  // length along fwd of the whole model, to scale it
  let lo = Infinity, hi = -Infinity;
  const parts = new Map();   // material index -> { pos:[], nrm:[], idx:[], warhead }
  const walk = (ni, P) => {
    const n = j.nodes[ni], W = mul(P, local(n));
    if (n.mesh != null) j.meshes[n.mesh].primitives.forEach((p) => {
      const pos = acc(p.attributes.POSITION), nrm = acc(p.attributes.NORMAL), idx = acc(p.indices);
      const key = (G.warheadMesh === n.mesh ? "w" : "") + (p.material ?? 0);
      if (!parts.has(key)) parts.set(key, { mat: p.material ?? 0, warhead: G.warheadMesh === n.mesh, pos: [], nrm: [], idx: [] });
      const q = parts.get(key), base = q.pos.length / 3;
      for (let k = 0; k < pos.length; k += 3) {
        const x = pos[k], y = pos[k + 1], z = pos[k + 2];
        const w = [W[0] * x + W[4] * y + W[8] * z + W[12], W[1] * x + W[5] * y + W[9] * z + W[13], W[2] * x + W[6] * y + W[10] * z + W[14]];
        lo = Math.min(lo, w[f]); hi = Math.max(hi, w[f]);
        q.pos.push(...toGun(w));
        const a = nrm[k], b = nrm[k + 1], c = nrm[k + 2];
        const m = [W[0] * a + W[4] * b + W[8] * c, W[1] * a + W[5] * b + W[9] * c, W[2] * a + W[6] * b + W[10] * c];
        const L = Math.hypot(...m) || 1;
        q.nrm.push(sideSign * m[s3] / L, -m[f] / L, m[u] / L);
      }
      for (const i of idx) q.idx.push(base + i);
    });
    (n.children || []).forEach((c) => walk(c, W));
  };
  for (const r of j.scenes[j.scene || 0].nodes) walk(r, I);
  const sc = G.len / (hi - lo);
  const S = (p) => toGun(p).map((v) => +(v * sc).toFixed(4));
  const pieces = [];
  for (const q of parts.values()) {
    const m = j.materials[q.mat] || {}, pb = m.pbrMetallicRoughness || {}, bc = pb.baseColorFactor || [0.5, 0.5, 0.5, 1];
    let col = bc.slice(0, 3);
    const name = (m.name || "").toLowerCase(), wood = /wood/.test(name) || (bc[0] > bc[2] * 1.4 && bc[0] > 0.05);
    if (G.blued) col = name === "dark" ? [0.022, 0.022, 0.025] : [0.04, 0.044, 0.05];   // black steel, not the pack's light grey
    if (G.olive && !q.warhead) col = name === "wood" ? [0.3, 0.17, 0.08] : name === "dark" ? [0.03, 0.03, 0.03] : [0.06, 0.08, 0.035];
    // lift the near-black packs so the guns read in the street light: metal greys, wood warm
    const lift = wood ? 2.2 : 1.9;
    const hex = (srgb(Math.min(1, col[0] * lift)) << 16) | (srgb(Math.min(1, col[1] * lift)) << 8) | srgb(Math.min(1, col[2] * lift));
    const n = q.pos.length / 3, buf = Buffer.alloc(n * 6 + n * 3 + q.idx.length * 2 + 8);
    let o = 0;
    for (let k = 0; k < q.pos.length; k++) { buf.writeInt16LE(Math.round(q.pos[k] * sc * 10000), o); o += 2; }
    for (let k = 0; k < q.nrm.length; k++) { buf.writeInt8(Math.round(q.nrm[k] * 127), o); o += 1; }
    while (o % 2) o++;
    for (const i of q.idx) { if (i > 65535) throw new Error(id + ": too many vertices"); buf.writeUInt16LE(i, o); o += 2; }
    pieces.push({ c: hex, metal: wood ? 0.05 : name.includes("metal") || name.includes("grey") ? 0.75 : 0.45, rough: wood ? 0.6 : 0.42,
      wood: wood || undefined, warhead: q.warhead || undefined, nv: n, ni: q.idx.length, b64: buf.subarray(0, o).toString("base64") });
  }
  out[id] = { len: G.len, hand: [0, 0, 0], sup: S(G.sup), tip: S(G.tip), parts: pieces };
  console.log(id, "parts", pieces.length, "tris", pieces.reduce((a, p) => a + p.ni / 3, 0), "tip", out[id].tip, "sup", out[id].sup);
}
writeFileSync(new URL("../../src/game/models/guns.js", import.meta.url),
  "// GENERATED by tools/guns/pack-guns.mjs from assets/models/guns/*.glb (CC0: Quaternius 50 Low Poly Guns, Kenney Weapon\n" +
  "// Pack; credits in assets/models/CREDITS-weapons.md). Gun space: barrel toward -y, top toward +z, origin at the grip.\n" +
  "// Don't edit by hand.\nexport default " + JSON.stringify(out) + ";\n");
