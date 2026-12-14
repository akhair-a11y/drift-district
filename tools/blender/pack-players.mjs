// Packs the .glb that tools/blender/players.py wrote into the two files the repo keeps:
//   assets/models/players.glb        quantized (KHR_mesh_quantization): positions as int16 in 0.05 mm steps (parts are
//                                    under 1.6 m from their joint), normals as int8, baked shading as uint8 colours
//   src/game/models/players.glb.js   a compact copy of it as base64 (compact-players.mjs; the game reads it at start-up:
//                                    src/game/player-model.js)
//   node tools/blender/pack-players.mjs IN.glb
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { compactPlayers } from "./compact-players.mjs";

const [inPath] = process.argv.slice(2);
if (!inPath) { console.error("usage: node tools/blender/pack-players.mjs IN.glb"); process.exit(2); }
const buf = readFileSync(inPath);
if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error("not a glb");
const jsonLen = buf.readUInt32LE(12);
const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
const binStart = 20 + jsonLen + 8;
const bin = buf.subarray(binStart, binStart + buf.readUInt32LE(20 + jsonLen));
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
function read(ai) {
  const a = json.accessors[ai], bv = json.bufferViews[a.bufferView], n = SIZE[a.type];
  const off = (bv.byteOffset || 0) + (a.byteOffset || 0);
  const T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array }[a.componentType];
  if (!T) throw new Error("unexpected component type " + a.componentType);
  const stride = bv.byteStride || n * T.BYTES_PER_ELEMENT;
  const norm = a.normalized ? (T === Uint16Array ? 65535 : T === Uint8Array ? 255 : 1) : 1;
  const out = new Float32Array(a.count * n);
  for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) {
    const p = off + i * stride + k * T.BYTES_PER_ELEMENT;
    out[i * n + k] = (T === Float32Array ? bin.readFloatLE(p) : T === Uint32Array ? bin.readUInt32LE(p) : T === Uint16Array ? bin.readUInt16LE(p) : bin[p]) / norm;
  }
  return out;
}
const chunks = [];
let len = 0;
const views = [], accs = [];
function push(bytes, target, stride) {
  while (len % 4) { chunks.push(Buffer.alloc(1)); len++; }
  views.push({ buffer: 0, byteOffset: len, byteLength: bytes.length, ...(stride ? { byteStride: stride } : {}), ...(target ? { target } : {}) });
  chunks.push(bytes); len += bytes.length;
  return views.length - 1;
}
const Q = 20000;   // 0.05 mm
let tris = 0;
const meshes = json.meshes.map((m) => ({
  name: m.name,
  primitives: m.primitives.map((pr) => {
    const P = read(pr.attributes.POSITION), N = read(pr.attributes.NORMAL), I = read(pr.indices);
    const C = pr.attributes.COLOR_0 != null ? read(pr.attributes.COLOR_0) : null, cn = C ? C.length / (P.length / 3) : 0;
    const nv = P.length / 3;
    const pb = Buffer.alloc(nv * 8), nb = Buffer.alloc(nv * 4), cb = C ? Buffer.alloc(nv * 4) : null;
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < nv; i++) {
      for (let k = 0; k < 3; k++) {
        const q = Math.round(P[i * 3 + k] * Q);
        if (Math.abs(q) > 32767) throw new Error(`${m.name}: a part reaches more than 1.6 m from its joint`);
        pb.writeInt16LE(q, i * 8 + k * 2);
        mn[k] = Math.min(mn[k], q); mx[k] = Math.max(mx[k], q);
        nb.writeInt8(Math.max(-127, Math.min(127, Math.round(N[i * 3 + k] * 127))), i * 4 + k);
        // colours: linear from Blender -> sRGB-ish storage isn't needed (three reads vertex colours as linear)
        if (cb) cb.writeUInt8(Math.max(0, Math.min(255, Math.round(C[i * cn + k] * 255))), i * 4 + k);
      }
      if (cb) cb.writeUInt8(255, i * 4 + 3);
    }
    accs.push({ bufferView: push(pb, 34962, 8), componentType: 5122, count: nv, type: "VEC3", min: mn, max: mx });
    const out = { attributes: { POSITION: accs.length - 1 } };
    accs.push({ bufferView: push(nb, 34962, 4), componentType: 5120, normalized: true, count: nv, type: "VEC3" });
    out.attributes.NORMAL = accs.length - 1;
    if (cb) { accs.push({ bufferView: push(cb, 34962, 4), componentType: 5121, normalized: true, count: nv, type: "VEC3" }); out.attributes.COLOR_0 = accs.length - 1; }
    const big = nv > 65535, ib = Buffer.alloc(I.length * (big ? 4 : 2));
    for (let i = 0; i < I.length; i++) big ? ib.writeUInt32LE(I[i], i * 4) : ib.writeUInt16LE(I[i], i * 2);
    accs.push({ bufferView: push(ib, 34963), componentType: big ? 5125 : 5123, count: I.length, type: "SCALAR" });
    out.indices = accs.length - 1;
    tris += I.length / 3;
    return out;
  }),
}));
const nodes = json.nodes.map((n) => {
  if (n.translation || n.rotation || n.scale || n.matrix) throw new Error(`node ${n.name} has a transform; build it in place`);
  return n.mesh != null ? { name: n.name, mesh: n.mesh, scale: [1 / Q, 1 / Q, 1 / Q] } : { ...n };
});
const out = {
  asset: { version: "2.0", generator: "Drift District tools/blender/pack-players.mjs" },
  extensionsUsed: ["KHR_mesh_quantization"], extensionsRequired: ["KHR_mesh_quantization"],
  scene: 0, scenes: json.scenes, nodes, meshes, accessors: accs, bufferViews: views, buffers: [{ byteLength: len }],
  ...(json.extras ? { extras: json.extras } : {}),   // where the eyes, nose and lips are (the checks aim at them)
};
while (len % 4) { chunks.push(Buffer.alloc(1)); len++; }
out.buffers[0].byteLength = len;
let js = Buffer.from(JSON.stringify(out));
js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
const binBuf = Buffer.concat(chunks);
const head = Buffer.alloc(12);
head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + binBuf.length, 8);
const ch = (type, data) => { const h = Buffer.alloc(8); h.writeUInt32LE(data.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, data]); };
const glb = Buffer.concat([head, ch(0x4e4f534a, js), ch(0x004e4942, binBuf)]);
const root = new URL("../../", import.meta.url);
mkdirSync(new URL("assets/models/", root), { recursive: true });
mkdirSync(new URL("src/game/models/", root), { recursive: true });
writeFileSync(new URL("assets/models/players.glb", root), glb);
writeFileSync(new URL("src/game/models/players.glb.js", root),
  "// GENERATED by tools/blender/pack-players.mjs: the compact form (tools/blender/compact-players.mjs) of assets/models/players.glb\n" +
  "// (built by tools/blender/players.py). Don't edit by hand.\n" +
  `export default "${compactPlayers(glb).toString("base64")}";\n`);
console.log(`packed players: ${buf.length} -> ${glb.length} bytes, ${meshes.length} parts, ${tris} triangles`);
