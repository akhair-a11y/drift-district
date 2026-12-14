// Realistic player parts made in Blender (Settings > Graphics > Character model: NEW).
//
// tools/blender/players.py builds every body part, garment, shoe and face part in Blender (on the same joints as the
// code-built "classic" shapes in human-model.js) and bakes soft shading into vertex colours; tools/blender/players.sh
// packs the export into src/game/models/players.glb.js (base64 of a compact form, tools/blender/compact-players.mjs), so the parts are there the moment the game starts
// (no loading step, and the headless checks see them too). This file reads it once, the first time a part is asked
// for. Each part is a node named by the human-model.js cache key it replaces ("headtrue", "hand", "legPants" ...);
// a key with several parts (the face) has nodes "key.sub".
import * as THREE from "three";
import PLAYERS_GLB from "./models/players.glb.js";

const COMP = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
function b64bytes(s) {
  const bin = atob(s), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
// Map(node name -> BufferGeometry): indexed, with position, normal and (if baked) colour
export function readPlayersGLB(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error("player model: not a glb");
  const jl = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jl)));
  const b0 = 20 + jl + 8, bin = bytes.subarray(b0, b0 + dv.getUint32(20 + jl, true));
  const read = (ai) => {
    const a = json.accessors[ai], bv = json.bufferViews[a.bufferView], n = SIZE[a.type], T = COMP[a.componentType];
    const off = bin.byteOffset + (bv.byteOffset || 0) + (a.byteOffset || 0), stride = bv.byteStride || n * T.BYTES_PER_ELEMENT;
    const out = new Float32Array(a.count * n);
    const norm = !a.normalized ? 1 : T === Int8Array ? 127 : T === Uint8Array ? 255 : T === Int16Array ? 32767 : T === Uint16Array ? 65535 : 1;
    if (stride === n * T.BYTES_PER_ELEMENT && off % T.BYTES_PER_ELEMENT === 0) {
      const src = new T(bin.buffer, off, a.count * n);
      for (let i = 0; i < src.length; i++) out[i] = src[i] / norm;
    } else {
      const v = new DataView(bin.buffer);
      const get = { 5120: (o) => v.getInt8(o), 5121: (o) => v.getUint8(o), 5122: (o) => v.getInt16(o, true), 5123: (o) => v.getUint16(o, true), 5125: (o) => v.getUint32(o, true), 5126: (o) => v.getFloat32(o, true) }[a.componentType];
      for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) out[i * n + k] = get(off + i * stride + k * T.BYTES_PER_ELEMENT) / norm;
    }
    if (a.normalized && (T === Int8Array || T === Int16Array)) for (let i = 0; i < out.length; i++) out[i] = Math.max(-1, out[i]);
    return out;
  };
  const parts = new Map();
  parts.meta = json.extras || {};   // where the eyes, nose and lips are, per build (the checks aim at them)
  for (const node of json.nodes) {
    if (node.mesh == null) continue;
    const s = node.scale || [1, 1, 1];
    for (const pr of json.meshes[node.mesh].primitives) {
      const pos = read(pr.attributes.POSITION), nor = read(pr.attributes.NORMAL);
      for (let i = 0; i < pos.length; i += 3) { pos[i] *= s[0]; pos[i + 1] *= s[1]; pos[i + 2] *= s[2]; }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
      if (pr.attributes.COLOR_0 != null) g.setAttribute("color", new THREE.BufferAttribute(read(pr.attributes.COLOR_0), 3));
      if (pr.indices != null) {
        const I = read(pr.indices), n = pos.length / 3;
        g.setIndex(new THREE.BufferAttribute(n > 65535 ? Uint32Array.from(I) : Uint16Array.from(I), 1));
      }
      g.computeBoundingBox(); g.computeBoundingSphere();
      parts.set(node.name, g);   // one primitive per part
    }
  }
  return parts;
}

// the compact copy the game ships (tools/blender/compact-players.mjs has the layout)
export function readPlayersCompact(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) !== "DDP1") throw new Error("player model: not the compact form");
  const hl = dv.getUint32(4, true), head = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + hl)));
  let o = 8 + hl + (hl % 2);
  const parts = new Map();
  parts.meta = head.meta || {};
  for (const p of head.parts) {
    const nv = p.nv, pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3);
    for (let k = 0; k < 3; k++) { let v = 0; for (let i = 0; i < nv; i++, o += 2) { v = ((v + dv.getUint16(o, true)) << 16) >> 16; pos[i * 3 + k] = v / head.Q; } }
    for (let i = 0; i < nv; i++) {
      let x = dv.getInt8(o + i) / 127, y = dv.getInt8(o + nv + i) / 127, z = 1 - Math.abs(x) - Math.abs(y);
      if (z < 0) { const ox = x; x = (1 - Math.abs(y)) * Math.sign(ox || 1); y = (1 - Math.abs(ox)) * Math.sign(y || 1); }
      const L = Math.hypot(x, y, z) || 1;
      nor[i * 3] = x / L; nor[i * 3 + 1] = y / L; nor[i * 3 + 2] = z / L;
    }
    o += nv * 2;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    if (p.col) {
      const c = new Float32Array(nv * 3);
      for (let i = 0; i < nv; i++) c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = bytes[o + i] / 255;
      o += nv + (nv % 2);
      g.setAttribute("color", new THREE.BufferAttribute(c, 3));
    }
    const I = nv > 65535 ? new Uint32Array(p.ni) : new Uint16Array(p.ni);
    let hi = 0;
    for (let i = 0; i < p.ni; i++, o += 2) { const x = (hi - dv.getUint16(o, true)) & 0xffff; I[i] = x; if (x + 1 > hi) hi = x + 1; }
    g.setIndex(new THREE.BufferAttribute(I, 1));
    g.computeBoundingBox(); g.computeBoundingSphere();
    parts.set(p.name, g);
  }
  return parts;
}

let PARTS = null;
export const playerModelStats = { readMs: 0, parts: 0, bytes: 0 };
function parts() {
  if (PARTS) return PARTS;
  const t = typeof performance !== "undefined" ? performance.now() : 0;
  const bytes = b64bytes(PLAYERS_GLB);
  PARTS = bytes[0] === 0x44 ? readPlayersCompact(bytes) : readPlayersGLB(bytes);   // "D": the compact form
  playerModelStats.readMs = (typeof performance !== "undefined" ? performance.now() : 0) - t;
  playerModelStats.parts = PARTS.size; playerModelStats.bytes = bytes.length;
  return PARTS;
}
// the Blender part for a human-model.js cache key: a geometry, an object of geometries ("key.sub" nodes), or null
export function blenderPart(key) {
  const P = parts();
  if (P.has(key)) return P.get(key);
  let out = null;
  for (const [name, g] of P) if (name.startsWith(key + ".")) (out ||= {})[name.slice(key.length + 1)] = g;
  return out;
}
export function blenderKeys() { return [...parts().keys()]; }
export function playerModelMeta() { return parts().meta; }
