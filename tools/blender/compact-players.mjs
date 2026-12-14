// The game's copy of the people model (src/game/models/players.glb.js) is not the .glb itself but this compact form of
// it, because base64 inside the JS bundle compresses badly: about 25% smaller over the wire than the base64 .glb.
// Same 0.05 mm positions, triangles and shading as assets/models/players.glb; normals are stored in 2 bytes
// (octahedral) instead of 4. Read by readPlayersCompact() in src/game/player-model.js; check:players proves the two match.
//
// Layout (little-endian): "DDP1", u32 header length, header JSON, pad to 2 bytes, then per part in header order:
//   positions: x of every vertex, then y, then z, each an int16 step from the one before (wrapping), in 1/Q m
//   normals:   octahedral u of every vertex, then v (int8)
//   shading:   one grey uint8 per vertex (if the part has it; the baked colours are grey)
//   indices:   (highest index used so far + 1) minus the index, as uint16 (wrapping), so a mesh that walks forward is mostly 0s
// header: { Q, meta, parts: [{ name, nv, ni, col }] }
const SIZE = { SCALAR: 1, VEC3: 3, VEC4: 4 };
export function compactPlayers(buf) {
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error("not a glb");
  const jl = buf.readUInt32LE(12), json = JSON.parse(buf.subarray(20, 20 + jl).toString("utf8"));
  const bin = buf.subarray(20 + jl + 8, 20 + jl + 8 + buf.readUInt32LE(20 + jl));
  const read = (ai) => {
    const a = json.accessors[ai], bv = json.bufferViews[a.bufferView], n = SIZE[a.type];
    const sz = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4 }[a.componentType];
    if (!sz) throw new Error("unexpected component type " + a.componentType + " (pack with pack-players.mjs first)");
    const off = (bv.byteOffset || 0) + (a.byteOffset || 0), stride = bv.byteStride || n * sz, out = new Int32Array(a.count * n);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) {
      const p = off + i * stride + k * sz;
      out[i * n + k] = { 5120: () => bin.readInt8(p), 5121: () => bin[p], 5122: () => bin.readInt16LE(p), 5123: () => bin.readUInt16LE(p), 5125: () => bin.readUInt32LE(p) }[a.componentType]();
    }
    return out;
  };
  const Q = Math.round(1 / json.nodes.find((n) => n.mesh != null).scale[0]);
  const head = { Q, meta: json.extras || {}, parts: [] }, body = [];
  for (const node of json.nodes) {
    if (node.mesh == null) continue;
    const pr = json.meshes[node.mesh].primitives[0];
    const P = read(pr.attributes.POSITION), N = read(pr.attributes.NORMAL), I = read(pr.indices);
    const C = pr.attributes.COLOR_0 != null ? read(pr.attributes.COLOR_0) : null;
    const nv = P.length / 3;
    if (nv > 65535) throw new Error(node.name + ": too many vertices for the compact form");
    const pos = Buffer.alloc(nv * 6);
    for (let k = 0; k < 3; k++) { let prev = 0; for (let i = 0; i < nv; i++) { const v = P[i * 3 + k]; pos.writeUInt16LE((v - prev) & 0xffff, (k * nv + i) * 2); prev = v; } }
    const nor = Buffer.alloc(nv * 2);
    for (let i = 0; i < nv; i++) {
      let x = N[i * 3] / 127, y = N[i * 3 + 1] / 127, z = N[i * 3 + 2] / 127;
      const L = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; x /= L; y /= L; z /= L;
      if (z < 0) { const ox = x; x = (1 - Math.abs(y)) * Math.sign(ox || 1); y = (1 - Math.abs(ox)) * Math.sign(y || 1); }
      nor.writeInt8(Math.round(x * 127), i); nor.writeInt8(Math.round(y * 127), nv + i);
    }
    const col = C ? Buffer.alloc(nv) : null;
    if (C) for (let i = 0; i < nv; i++) { if (C[i * 3] !== C[i * 3 + 1] || C[i * 3] !== C[i * 3 + 2]) throw new Error(node.name + ": shading isn't grey"); col[i] = C[i * 3]; }
    const idx = Buffer.alloc(I.length * 2);
    let hi = 0;
    for (let i = 0; i < I.length; i++) { idx.writeUInt16LE((hi - I[i]) & 0xffff, i * 2); hi = Math.max(hi, I[i] + 1); }
    head.parts.push({ name: node.name, nv, ni: I.length, col: !!C });
    body.push(pos, nor, ...(col ? [col] : []));
    if (col && col.length % 2) body.push(Buffer.alloc(1));   // keep the indices 2-byte aligned
    body.push(idx);
  }
  const hj = Buffer.from(JSON.stringify(head)), hl = Buffer.alloc(8);
  hl.write("DDP1", 0, "latin1"); hl.writeUInt32LE(hj.length, 4);
  return Buffer.concat([hl, hj, Buffer.alloc(hj.length % 2), ...body]);
}
