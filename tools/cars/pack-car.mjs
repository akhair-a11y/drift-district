// Turns one car from the CC0 "Rally Cars Low Poly 3D Models" pack (Kayque Rotondo, see assets/models/CREDITS-cars.md)
// into the parts the game's car system wants (src/game/car-model.js): Body (paint, dents), Cabin (the glass), Trim, Chrome, Tail, LampL,
// LampR, Dash and the doors (DoorFL/DoorFR on their own, so they swing, hang loose and keep their windows), then hands
// the result to tools/blender/pack-glb.mjs. No dependencies: it reads the pack's .glb itself.
//   node tools/cars/pack-car.mjs SRC.glb NAME --scale 1.12 [--eye Y,Z]
// --eye: where the driver's eye ends up in the game (car space, after the seat fit); the cabin lining and dash in front
// of it are flattened under a line 11 degrees below level (check:cockpit wants the dash 10 degrees down), so a low
// rally cabin's gauge hood doesn't fill the first-person view.
// Door windows and their frames (everything of the door above its window's bottom edge) go on their own part
// (DoorFLWin, DoorFRWin) on the same hinge, and the body's inner panels (a pickup
// bed's walls, wheel tubs: faces turned in towards the car's centre line) on Inner, painted but not dented.
// The pack is in metres with +y up, the front at +z and the left side at +x, the same as the game. Its wheels, flat
// shadow and seats are left out (the game puts its own wheels and seats in), and the body's printed livery is dropped
// so the paint is one colour you can change (traffic colours, the garage).
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import * as THREE from "three";
import { ConvexHull } from "three/examples/jsm/math/ConvexHull.js";

const args = process.argv.slice(2);
const [src, name] = args;
const opt = (k, d) => { const i = args.indexOf(k); return i > 0 ? Number(args[i + 1]) : d; };
const S = opt("--scale", 1);
const eyeArg = args.indexOf("--eye") > 0 ? args[args.indexOf("--eye") + 1].split(",").map(Number) : null;
if (!src || !name) { console.error("usage: node tools/cars/pack-car.mjs SRC.glb NAME [--scale S]"); process.exit(2); }

// ---------------------------------------------------------------- read the .glb (nodes, meshes, materials)
const buf = readFileSync(src);
if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error("not a glb");
const jl = buf.readUInt32LE(12), json = JSON.parse(buf.subarray(20, 20 + jl).toString("utf8"));
const bin = buf.subarray(20 + jl + 8, 20 + jl + 8 + buf.readUInt32LE(20 + jl));
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const GET = { 5120: [1, (o) => bin.readInt8(o), 127], 5121: [1, (o) => bin[o], 255], 5122: [2, (o) => bin.readInt16LE(o), 32767], 5123: [2, (o) => bin.readUInt16LE(o), 65535], 5125: [4, (o) => bin.readUInt32LE(o), 1], 5126: [4, (o) => bin.readFloatLE(o), 1] };
function read(ai) {
  const a = json.accessors[ai], bv = json.bufferViews[a.bufferView], n = SIZE[a.type], [sz, g, nm] = GET[a.componentType];
  const off = (bv.byteOffset || 0) + (a.byteOffset || 0), stride = bv.byteStride || n * sz, out = new Float64Array(a.count * n);
  for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) out[i * n + k] = g(off + i * stride + k * sz) / (a.normalized ? nm : 1);
  return out;
}
// 4x4 column-major matrices
const mul = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
function local(n) {
  if (n.matrix) return n.matrix.slice();
  const [x, y, z, w] = n.rotation || [0, 0, 0, 1], [sx, sy, sz] = n.scale || [1, 1, 1], t = n.translation || [0, 0, 0];
  return [(1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0, t[0], t[1], t[2], 1];
}
const world = new Map();
const walk = (i, parent) => { const m = mul(parent, local(json.nodes[i])); world.set(i, m); for (const c of json.nodes[i].children || []) walk(c, m); };
const I4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
for (const r of json.scenes[json.scene || 0].nodes) walk(r, I4);

// ---------------------------------------------------------------- where each triangle goes: [part, game material]
const matName = (pr) => (pr.material != null ? json.materials[pr.material].name : "");
const light = (pr) => { const c = (json.materials[pr.material].pbrMetallicRoughness || {}).baseColorFactor || [1, 1, 1]; return (c[0] + c[1] + c[2]) / 3 > 0.25; };
function route(node, pr, cz, cx) {
  const n = node.replace(/_mesh$/, ""), m = matName(pr);
  if (/^Wheel|^Shadow/.test(n)) return null;
  if (n === "Headlights") return [cx >= 0 ? "LampL" : "LampR", "lamp_head"];
  if (n === "Taillights") return ["Tail", "lamp_tail"];
  // the headliner is the cabin's closed inner shell (floor, sides, ceiling): a part of its own (Liner), so the seat
  // fit (seat-fit.js) sees a sealed cabin round the people; the dashboard and wheel go on Dash, the seats stay out
  if (n === "Interior") return m === "Seat" ? null : m === "Headliner" ? ["Liner", "cabin"] : ["Dash", m === "Chrome" ? "chrome" : "cabin"];
  const part = n === "Door_L" ? "DoorFL" : n === "Door_R" ? "DoorFR" : n === "Door_RL" ? "DoorRL" : n === "Door_RR" ? "DoorRR" : "Body";
  switch (m) {
    case "Body": case "Paint": return [part, "paint"];
    case "Glass": return [part === "Body" ? "Cabin" : part + "Win", "glass"];
    case "Housing": return [part, "trim"];   // (black plastic here: arch liners, panel gaps; the game's housing is lamp chrome)
    case "Black": return [part === "Body" ? "Trim" : part, "trim"];
    case "Secondary": return light(pr) ? [part === "Body" ? "Chrome" : part, "chrome"] : [part === "Body" ? "Trim" : part, "trim"];
    case "Chrome": return [part === "Body" ? "Chrome" : part, "chrome"];
    case "Lamp": return cz > 0 ? [cx >= 0 ? "LampL" : "LampR", "lamp_head"] : ["Tail", "lamp_tail"];
    default: return [part, "trim"];
  }
}

// ---------------------------------------------------------------- gather, transform, split
const MATS = ["paint", "trim", "cabin", "housing", "glass", "chrome", "lamp_head", "lamp_tail", "fit"];
const parts = new Map();   // part -> mat -> { pos: [], nor: [], idx: [], key: Map }
const box = (p) => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], p[i + k]); b[k + 3] = Math.max(b[k + 3], p[i + k]); } return b; };
for (const [ni, W] of world) {
  const node = json.nodes[ni];
  if (node.mesh == null) continue;
  for (const pr of json.meshes[node.mesh].primitives) {
    const P = read(pr.attributes.POSITION), N = read(pr.attributes.NORMAL), nv = P.length / 3;
    const idx = pr.indices != null ? read(pr.indices) : Float64Array.from({ length: nv }, (_, i) => i);
    const wp = new Float64Array(nv * 3), wn = new Float64Array(nv * 3);
    for (let i = 0; i < nv; i++) {
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
      for (let k = 0; k < 3; k++) wp[i * 3 + k] = (W[k] * x + W[4 + k] * y + W[8 + k] * z + W[12 + k]) * S;
      const a = N[i * 3], b = N[i * 3 + 1], c = N[i * 3 + 2];   // (no shear in the pack: the 3x3 part rotates)
      let nx = W[0] * a + W[4] * b + W[8] * c, ny = W[1] * a + W[5] * b + W[9] * c, nz = W[2] * a + W[6] * b + W[10] * c;
      const l = Math.hypot(nx, ny, nz) || 1; wn[i * 3] = nx / l; wn[i * 3 + 1] = ny / l; wn[i * 3 + 2] = nz / l;
    }
    const b = box(wp), cx0 = (b[0] + b[3]) / 2, cz0 = (b[2] + b[5]) / 2;
    for (let t = 0; t < idx.length; t += 3) {
      const tri = [idx[t], idx[t + 1], idx[t + 2]];
      {   // the pack's materials are two-sided and some triangles are wound backwards: wind each one the way its own
        // normals face (the game works normals out from the winding and draws one side only)
        const q = (v, k) => wp[v * 3 + k], e1 = [0, 1, 2].map((k) => q(tri[1], k) - q(tri[0], k)), e2 = [0, 1, 2].map((k) => q(tri[2], k) - q(tri[0], k));
        const fn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        let d = 0;
        for (const v of tri) for (let k = 0; k < 3; k++) d += fn[k] * wn[v * 3 + k];
        if (d < 0) tri.reverse();
      }
      const cx = (wp[tri[0] * 3] + wp[tri[1] * 3] + wp[tri[2] * 3]) / 3, cz = (wp[tri[0] * 3 + 2] + wp[tri[1] * 3 + 2] + wp[tri[2] * 3 + 2]) / 3;
      const r = route(node.name || "", pr, node.name === "Headlights" || node.name === "Taillights" ? cz : cz0 * 0 + cz, cx);
      if (!r) continue;
      const [part, mat] = r;
      if (!parts.has(part)) parts.set(part, new Map());
      const pm = parts.get(part);
      if (!pm.has(mat)) pm.set(mat, { pos: [], nor: [], idx: [], key: new Map() });
      const g = pm.get(mat);
      for (const v of tri) {   // one vertex per position + normal, so hard edges stay hard (the game works normals out again)
        const k = [0, 1, 2].map((j) => Math.round(wp[v * 3 + j] * 1000)).join(",") + "|" + [0, 1, 2].map((j) => Math.round(wn[v * 3 + j] * 50)).join(",");
        let o = g.key.get(k);
        if (o == null) { o = g.pos.length / 3; g.key.set(k, o); g.pos.push(wp[v * 3], wp[v * 3 + 1], wp[v * 3 + 2]); g.nor.push(wn[v * 3], wn[v * 3 + 1], wn[v * 3 + 2]); }
        g.idx.push(o);
      }
    }
  }
}
// a model with no dashboard of its own gets a plain one under the windscreen (the game hides the driver's view of it)
if (!parts.has("Dash")) {
  const c = box([...parts.get("Cabin").values()].flatMap((g) => g.pos).length ? [...parts.get("Cabin").get("glass").pos] : [0, 0, 0]);
  const x = c[3] - 0.12, y0 = c[1] - 0.24, y1 = c[1] - 0.02, z1 = c[5] - 0.12, z0 = z1 - 0.3;
  const g = { pos: [], nor: [], idx: [], key: new Map() }, F = [[0, 1, 0, y1], [0, -1, 0, y0], [1, 0, 0, x], [-1, 0, 0, -x], [0, 0, 1, z1], [0, 0, -1, z0]];
  const lo = [-x, y0, z0], hi = [x, y1, z1];
  for (const [nx, ny, nz] of F) {   // a box, one face at a time (4 corners, 2 triangles, the face's own normal)
    const n = [nx, ny, nz], a = n.findIndex((q) => q !== 0), u = (a + 1) % 3, w = (a + 2) % 3, s0 = g.pos.length / 3;
    for (const [i, j] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const p = [0, 0, 0]; p[a] = n[a] > 0 ? hi[a] : lo[a]; p[u] = i ? hi[u] : lo[u]; p[w] = j ? hi[w] : lo[w]; g.pos.push(...p); g.nor.push(...n); }
    g.idx.push(...(n[a] > 0 ? [s0, s0 + 1, s0 + 2, s0, s0 + 2, s0 + 3] : [s0, s0 + 2, s0 + 1, s0, s0 + 3, s0 + 2]));
  }
  parts.set("Dash", new Map([["cabin", g]]));
}
// a part's triangles one by one: keep(tri corners) -> true to keep; moved ones go to part `to` (same material)
const sift = (part, mat, move) => {
  const g = parts.get(part) && parts.get(part).get(mat);
  if (!g) return;
  const keep = { pos: [], nor: [], idx: [], key: new Map() }, moved = { pos: [], nor: [], idx: [], key: new Map() };
  const nrm = (vi) => [0, 1, 2].map((k) => vi.reduce((a, v) => a + g.nor[v * 3 + k], 0));
  for (let t = 0; t < g.idx.length; t += 3) {
    const vi = [g.idx[t], g.idx[t + 1], g.idx[t + 2]], c = vi.map((v) => [g.pos[v * 3], g.pos[v * 3 + 1], g.pos[v * 3 + 2]]);
    const o = move(c, nrm(vi)) ? moved : keep;
    for (const v of vi) {   // (shared corners stay shared, normals as they were, so smooth shading stays smooth)
      let n = o.key.get(v);
      if (n == null) { n = o.pos.length / 3; o.key.set(v, n); o.pos.push(g.pos[v * 3], g.pos[v * 3 + 1], g.pos[v * 3 + 2]); o.nor.push(g.nor[v * 3], g.nor[v * 3 + 1], g.nor[v * 3 + 2]); }
      o.idx.push(n);
    }
  }
  return moved.idx.length ? { keep, moved } : null;
};
// each door's window frame: the door's triangles above the bottom of its window move to the window's part
for (const d of ["DoorFL", "DoorFR", "DoorRL", "DoorRR"]) {
  const w = parts.get(d + "Win"), wg = w && w.get("glass");
  if (!wg) continue;
  const belt = box(wg.pos)[1] - 0.03;
  for (const mat of [...parts.get(d).keys()]) {
    const r = sift(d, mat, (c) => c.every((p) => p[1] >= belt));
    if (r) { parts.get(d).set(mat, r.keep); w.set(mat, r.moved); }
  }
}
// the body's inner panels: faces turned in towards the car's centre line (the measure check:cars uses), whatever
// their material (a bed's liner is the pack's black housing)
{
  const b = box([...parts.get("Body").values()].flatMap((g) => g.pos)), cy = (b[1] + b[4]) / 2, inner = new Map();
  for (const mat of [...parts.get("Body").keys()]) {
    const r = sift("Body", mat, (c, n) => {   // (n: the pack's own normals, summed over the corners)
      const l = Math.hypot(...n);
      if (l < 1e-9) return false;
      const m = [0, 1, 2].map((k) => (c[0][k] + c[1][k] + c[2][k]) / 3), zc = Math.max(b[2] + 0.9, Math.min(b[5] - 0.9, m[2]));
      return (m[0] * n[0] + (m[1] - cy) * n[1] + (m[2] - zc) * n[2]) / l < -0.02;
    });
    if (r) { parts.get("Body").set(mat, r.keep); inner.set(mat, r.moved); }
  }
  if (inner.size) parts.set("Inner", inner);
}
// the driver's view: lining and dash in front of the eye pressed down under an 11 degree line (roof left alone)
if (eyeArg) {
  const [ey, ez] = eyeArg, slope = Math.tan((11 * Math.PI) / 180);
  for (const p of ["Liner", "Dash"]) for (const g of parts.has(p) ? parts.get(p).values() : []) {
    for (let i = 0; i < g.pos.length; i += 3) {
      const y = g.pos[i + 1], z = g.pos[i + 2];
      if (z < ez + 0.2 || y > ey + 0.08) continue;
      g.pos[i + 1] = Math.min(y, ey - slope * (z - ez));
    }
  }
}
// the cabin as one closed shape for the seat fit (src/game/seat-fit.js keeps people inside closed parts): the convex
// hull of the lining and every window. The game never draws it (car-model.js gives it an invisible material).
{
  const pts = [];
  const grab = (p, m) => { const g = parts.get(p) && parts.get(p).get(m); if (g) for (let i = 0; i < g.pos.length; i += 3) pts.push(new THREE.Vector3(g.pos[i], g.pos[i + 1], g.pos[i + 2])); };
  grab("Liner", "cabin"); for (const p of ["Cabin", "DoorFLWin", "DoorFRWin", "DoorRLWin", "DoorRRWin"]) grab(p, "glass");
  {   // down to under the cabin floor: the seats' frames sit on the floor pan, not on top of the lining
    const y0 = Math.min(...pts.map((q) => q.y));
    for (const q of pts.slice()) if (q.y < y0 + 0.06) pts.push(new THREE.Vector3(q.x, y0 - 0.16, q.z));
  }
  const H = new ConvexHull().setFromPoints(pts), g = { pos: [], nor: [], idx: [], key: new Map() };
  for (const f of H.faces) {
    let e = f.edge;
    const ring = [];
    do { ring.push(e.head().point); e = e.next; } while (e !== f.edge);
    for (let k = 1; k + 1 < ring.length; k++) for (const q of [ring[0], ring[k], ring[k + 1]]) { g.idx.push(g.pos.length / 3); g.pos.push(q.x, q.y, q.z); g.nor.push(f.normal.x, f.normal.y, f.normal.z); }
  }
  parts.set("Hull", new Map([["fit", g]]));
}
const NEED = ["Body", "Cabin", "Trim", "Chrome", "Tail", "LampL", "LampR", "Dash", "DoorFL", "DoorFR"];
for (const p of NEED) if (!parts.has(p)) throw new Error(`${name}: no ${p} found in ${src}`);

// ---------------------------------------------------------------- write a plain float .glb, then pack it
const chunks = [], views = [], accs = [];
let len = 0;
const push = (b, target) => { while (len % 4) { chunks.push(Buffer.alloc(1)); len++; } views.push({ buffer: 0, byteOffset: len, byteLength: b.length, target }); chunks.push(b); len += b.length; return views.length - 1; };
const meshes = [], nodes = [], report = {};
let tris = 0;
const order = [...NEED, ...[...parts.keys()].filter((p) => !NEED.includes(p))];
for (const part of order) {
  const prims = [];
  report[part] = {};
  for (const mat of MATS) {
    const g = parts.get(part).get(mat);
    if (!g) continue;
    const pb = Buffer.from(Float32Array.from(g.pos).buffer), nb = Buffer.from(Float32Array.from(g.nor).buffer), ib = Buffer.from(Uint32Array.from(g.idx).buffer);
    const b = box(g.pos);
    accs.push({ bufferView: push(pb, 34962), componentType: 5126, count: g.pos.length / 3, type: "VEC3", min: b.slice(0, 3), max: b.slice(3) });
    accs.push({ bufferView: push(nb, 34962), componentType: 5126, count: g.nor.length / 3, type: "VEC3" });
    accs.push({ bufferView: push(ib, 34963), componentType: 5125, count: g.idx.length, type: "SCALAR" });
    prims.push({ attributes: { POSITION: accs.length - 3, NORMAL: accs.length - 2 }, indices: accs.length - 1, material: MATS.indexOf(mat) });
    report[part][mat] = g.idx.length / 3; tris += g.idx.length / 3;
  }
  meshes.push({ name: part, primitives: prims });
  nodes.push({ name: part, mesh: meshes.length - 1 });
}
while (len % 4) { chunks.push(Buffer.alloc(1)); len++; }
const out = { asset: { version: "2.0", generator: "Drift District tools/cars/pack-car.mjs" }, scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }], nodes, meshes,
  materials: MATS.map((n) => ({ name: n })), accessors: accs, bufferViews: views, buffers: [{ byteLength: len }] };
let js = Buffer.from(JSON.stringify(out));
js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
const binB = Buffer.concat(chunks), head = Buffer.alloc(12);
head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + binB.length, 8);
const ch = (type, d) => { const h = Buffer.alloc(8); h.writeUInt32LE(d.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, d]); };
const tmp = join(mkdtempSync(join(tmpdir(), "car-")), name + ".glb");
writeFileSync(tmp, Buffer.concat([head, ch(0x4e4f534a, js), ch(0x004e4942, binB)]));
execFileSync(process.execPath, [new URL("../blender/pack-glb.mjs", import.meta.url).pathname, tmp, name], { stdio: "inherit" });
const all = [...parts.values()].flatMap((m) => [...m.values()]).flatMap((g) => g.pos), B = box(all);
const bb = (p) => box([...parts.get(p).values()].flatMap((g) => g.pos)).map((x) => +x.toFixed(3));
console.log(JSON.stringify({ name, scale: S, tris, size: [B[3] - B[0], B[4] - B[1], B[5] - B[2]].map((x) => +x.toFixed(3)), box: B.map((x) => +x.toFixed(3)), parts: report, cabin: bb("Cabin"), lampL: bb("LampL"), tail: bb("Tail"), doorFL: bb("DoorFL") }, null, 1));
