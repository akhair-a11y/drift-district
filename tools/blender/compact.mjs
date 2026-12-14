// The game's copy of a packed model (src/game/models/<name>.glb.js) is not the .glb itself but this compact form of
// it, because base64 inside the JS bundle compresses badly: about 37% smaller over the wire than the base64 .glb.
// Same millimetre positions and the same triangles; normals are left out and worked out again at start-up
// (readModel() in src/game/car-model.js). Used by pack-glb.mjs, and by check:model to prove the two match.
//
// Layout (little-endian): "DDM1", u32 header length, header JSON, pad to 2 bytes, then per primitive in order:
//   positions: x of every vertex, then y, then z, each as an int16 step from the one before (millimetres)
//   indices:   int16 (highest index used so far + 1) minus the index, so a mesh that walks forward is mostly 0s
// header: { mats: [names], nodes: [{ name, prims: [{ mat, nv, ni }] }] }  (ni 0: no index, triangles in order)
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
export function compactFromGLB(buf) {
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error("not a glb");
  const jl = buf.readUInt32LE(12), json = JSON.parse(buf.subarray(20, 20 + jl).toString("utf8"));
  const bin = buf.subarray(20 + jl + 8, 20 + jl + 8 + buf.readUInt32LE(20 + jl));
  const read = (ai) => {
    const a = json.accessors[ai], bv = json.bufferViews[a.bufferView], n = SIZE[a.type];
    const off = (bv.byteOffset || 0) + (a.byteOffset || 0);
    const sz = { 5122: 2, 5123: 2, 5125: 4 }[a.componentType];
    if (!sz) throw new Error("unexpected component type " + a.componentType + " (pack the .glb with pack-glb.mjs first)");
    const stride = bv.byteStride || n * sz, out = new Int32Array(a.count * n);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) {
      const p = off + i * stride + k * sz;
      out[i * n + k] = a.componentType === 5122 ? bin.readInt16LE(p) : a.componentType === 5123 ? bin.readUInt16LE(p) : bin.readUInt32LE(p);
    }
    return out;
  };
  const head = { mats: (json.materials || []).map((m) => m.name), nodes: [] }, body = [];
  for (const node of json.nodes) {
    if (node.mesh == null) continue;
    const s = node.scale || [1, 1, 1];
    if (node.translation || node.rotation || node.matrix || s.some((x) => Math.abs(x - 0.001) > 1e-12)) throw new Error(`node ${node.name}: expected the packer's millimetre scale and nothing else`);
    const prims = [];
    for (const pr of json.meshes[node.mesh].primitives) {
      const P = read(pr.attributes.POSITION), nv = P.length / 3;
      const I = pr.indices != null ? read(pr.indices) : null;
      const out = new Int16Array(nv * 3 + (I ? I.length : 0));
      for (let k = 0; k < 3; k++) { let prev = 0; for (let i = 0; i < nv; i++) { out[k * nv + i] = P[i * 3 + k] - prev; prev = P[i * 3 + k]; } }
      if (I) {
        let hi = 0;
        for (let i = 0; i < I.length; i++) {
          const d = hi - I[i];
          if (d < -32768 || d > 32767) throw new Error(`node ${node.name}: an index jumps too far to pack`);
          out[nv * 3 + i] = d;
          if (I[i] >= hi) hi = I[i] + 1;
        }
      }
      body.push(Buffer.from(out.buffer));
      prims.push({ mat: pr.material ?? -1, nv, ni: I ? I.length : 0 });
    }
    head.nodes.push({ name: node.name, prims });
  }
  let hj = Buffer.from(JSON.stringify(head));
  if (hj.length % 2) hj = Buffer.concat([hj, Buffer.from(" ")]);
  const h = Buffer.alloc(8); h.write("DDM1", 0, "latin1"); h.writeUInt32LE(hj.length, 4);
  return Buffer.concat([h, hj, ...body]);
}
