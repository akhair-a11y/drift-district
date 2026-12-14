// Packs the .glb that Blender wrote into the two files the repo keeps:
//   assets/models/<name>.glb        the model, quantized (KHR_mesh_quantization: millimetre positions as int16,
//                                   normals as int8), so it is about half the size. Any glTF viewer opens it.
//   src/game/models/<name>.glb.js   a compact copy of it (compact.mjs) as base64, so the game has the model the
//                                   moment it starts (it builds your car synchronously at start-up; see
//                                   src/game/car-model.js)
//   node tools/blender/pack-glb.mjs IN.glb NAME
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { compactFromGLB } from "./compact.mjs";

const [inPath, name] = process.argv.slice(2);
if (!inPath || !name) { console.error("usage: node tools/blender/pack-glb.mjs IN.glb NAME"); process.exit(2); }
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
  const out = new T(a.count * n);
  for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) {
    const p = off + i * stride + k * T.BYTES_PER_ELEMENT;
    out[i * n + k] = T === Float32Array ? bin.readFloatLE(p) : T === Uint32Array ? bin.readUInt32LE(p) : T === Uint16Array ? bin.readUInt16LE(p) : bin[p];
  }
  return out;
}

// new buffer: per primitive, positions (int16 mm, stride 8), normals (int8, stride 4), indices (uint16 or uint32)
const chunks = [];
let len = 0;
const views = [], accs = [];
function push(bytes, target, stride) {
  while (len % 4) { chunks.push(Buffer.alloc(1)); len++; }
  views.push({ buffer: 0, byteOffset: len, byteLength: bytes.length, ...(stride ? { byteStride: stride } : {}), ...(target ? { target } : {}) });
  chunks.push(bytes); len += bytes.length;
  return views.length - 1;
}
const MM = 1000;
const meshes = json.meshes.map((m) => ({
  name: m.name,
  primitives: m.primitives.map((pr) => {
    const P = read(pr.attributes.POSITION), N = read(pr.attributes.NORMAL), I = pr.indices != null ? read(pr.indices) : null;
    const nv = P.length / 3;
    const pb = Buffer.alloc(nv * 8), nb = Buffer.alloc(nv * 4);
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < nv; i++) for (let k = 0; k < 3; k++) {
      const q = Math.round(P[i * 3 + k] * MM);
      if (Math.abs(q) > 32767) throw new Error("model larger than 32 m");
      pb.writeInt16LE(q, i * 8 + k * 2);
      mn[k] = Math.min(mn[k], q); mx[k] = Math.max(mx[k], q);
      nb.writeInt8(Math.max(-127, Math.min(127, Math.round(N[i * 3 + k] * 127))), i * 4 + k);
    }
    accs.push({ bufferView: push(pb, 34962, 8), componentType: 5122, count: nv, type: "VEC3", min: mn, max: mx });
    const pa = accs.length - 1;
    accs.push({ bufferView: push(nb, 34962, 4), componentType: 5120, normalized: true, count: nv, type: "VEC3" });
    const na = accs.length - 1;
    const out = { attributes: { POSITION: pa, NORMAL: na }, ...(pr.material != null ? { material: pr.material } : {}) };
    if (I) {
      const big = nv > 65535, ib = Buffer.alloc(I.length * (big ? 4 : 2));
      for (let i = 0; i < I.length; i++) big ? ib.writeUInt32LE(I[i], i * 4) : ib.writeUInt16LE(I[i], i * 2);
      accs.push({ bufferView: push(ib, 34963), componentType: big ? 5125 : 5123, count: I.length, type: "SCALAR" });
      out.indices = accs.length - 1;
    }
    return out;
  }),
}));
// every mesh node gets the millimetre scale (the exporter wrote no transforms: the script builds in place)
const nodes = json.nodes.map((n) => {
  if (n.translation || n.rotation || n.scale || n.matrix) throw new Error(`node ${n.name} has a transform; build it in place`);
  return n.mesh != null ? { name: n.name, mesh: n.mesh, scale: [1 / MM, 1 / MM, 1 / MM] } : { ...n };
});
const out = {
  asset: { version: "2.0", generator: "Drift District tools/blender/pack-glb.mjs" },
  extensionsUsed: ["KHR_mesh_quantization"], extensionsRequired: ["KHR_mesh_quantization"],
  scene: 0, scenes: json.scenes, nodes,
  materials: json.materials.map((m) => ({ name: m.name, pbrMetallicRoughness: m.pbrMetallicRoughness || {} , ...(m.emissiveFactor ? { emissiveFactor: m.emissiveFactor } : {}), ...(m.alphaMode ? { alphaMode: m.alphaMode } : {}) })),
  meshes, accessors: accs, bufferViews: views, buffers: [{ byteLength: len }],
};
while (len % 4) { chunks.push(Buffer.alloc(1)); len++; }
out.buffers[0].byteLength = len;
let js = Buffer.from(JSON.stringify(out));
const pad = (4 - (js.length % 4)) % 4;
js = Buffer.concat([js, Buffer.alloc(pad, 0x20)]);
const binBuf = Buffer.concat(chunks);
const head = Buffer.alloc(12);
head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + binBuf.length, 8);
const ch = (type, data) => { const h = Buffer.alloc(8); h.writeUInt32LE(data.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, data]); };
const glb = Buffer.concat([head, ch(0x4e4f534a, js), ch(0x004e4942, binBuf)]);

const root = new URL("../../", import.meta.url);
mkdirSync(new URL("assets/models/", root), { recursive: true });
mkdirSync(new URL("src/game/models/", root), { recursive: true });
writeFileSync(new URL(`assets/models/${name}.glb`, root), glb);
writeFileSync(new URL(`src/game/models/${name}.glb.js`, root),
  `// GENERATED by tools/blender/pack-glb.mjs from assets/models/${name}.glb (built by tools/blender/), in the compact\n` +
  `// form of tools/blender/compact.mjs. Don't edit by hand.\n` +
  `export default "${compactFromGLB(glb).toString("base64")}";\n`);
console.log(`packed ${name}: ${buf.length} -> ${glb.length} bytes (${meshes.length} meshes)`);
