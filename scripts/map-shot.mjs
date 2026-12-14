// Top-down map picture of the real game world (diagnostic, not a game check): boots the game headless and draws
// every visible mesh straight down with a small software rasteriser (highest surface wins, lit by a fixed sun), so
// the whole city can be compared before and after a map change at the same zoom.
//   node scripts/map-shot.mjs [--out file.png] [--px 1600] [--half 480]
//   --half: half the width of the square shown, in metres (same value for before and after shots = same zoom)
import { bootGame } from "./headless.mjs";
import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const OUT = opt("--out", "map.png"), PX = +opt("--px", 1600), HALFV = +opt("--half", 480);

const m = await bootGame();
const THREE = await import("three");
const { scene } = await import("../src/game/00-scene.js");
for (let i = 0; i < 5; i++) m["35"].step(1 / 60, i / 60);

function crc32(buf) { let c, t = crc32.t; if (!t) { t = crc32.t = new Int32Array(256); for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } } c = -1; for (let i = 0; i < buf.length; i++) c = t[(c ^ buf[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; }
function png(w, h, rgb) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3); }
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

const W = PX, H = PX, S = PX / (2 * HALFV);
const depth = new Float32Array(W * H).fill(-1e9), rgb = Buffer.alloc(W * H * 3);
// sea-blue background (outside every mesh)
for (let i = 0; i < W * H; i++) { rgb[i * 3] = 40; rgb[i * 3 + 1] = 78; rgb[i * 3 + 2] = 110; }
const sun = new THREE.Vector3(-0.4, 1, -0.3).normalize();
const _m = new THREE.Matrix4(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), col = new THREE.Color();
let tris = 0;
function tri(A, B, C, cr, cg, cb, op) {
  e1.subVectors(B, A); e2.subVectors(C, A); n.crossVectors(e1, e2).normalize();
  if (Math.abs(n.y) < 0.05) return;   // walls seen edge-on
  const lit = 0.55 + 0.45 * Math.max(0, n.dot(sun) * Math.sign(n.y));
  const px = (v) => (v.x + HALFV) * S, py = (v) => (v.z + HALFV) * S;
  const x0 = px(A), y0 = py(A), x1 = px(B), y1 = py(B), x2 = px(C), y2 = py(C);
  const minx = Math.max(0, Math.floor(Math.min(x0, x1, x2))), maxx = Math.min(W - 1, Math.ceil(Math.max(x0, x1, x2)));
  const miny = Math.max(0, Math.floor(Math.min(y0, y1, y2))), maxy = Math.min(H - 1, Math.ceil(Math.max(y0, y1, y2)));
  if (minx > maxx || miny > maxy) return;
  const den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
  if (Math.abs(den) < 1e-9) return;
  tris++;
  for (let y = miny; y <= maxy; y++) for (let x = minx; x <= maxx; x++) {
    const qx = x + 0.5, qy = y + 0.5;
    const w0 = ((y1 - y2) * (qx - x2) + (x2 - x1) * (qy - y2)) / den, w1 = ((y2 - y0) * (qx - x2) + (x0 - x2) * (qy - y2)) / den, w2 = 1 - w0 - w1;
    if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue;
    const z = w0 * A.y + w1 * B.y + w2 * C.y, k = y * W + x;
    if (z < depth[k]) continue;
    depth[k] = z;
    const o = op, ko = 1 - o;
    rgb[k * 3] = Math.min(255, cr * lit * 255) * o + rgb[k * 3] * ko;
    rgb[k * 3 + 1] = Math.min(255, cg * lit * 255) * o + rgb[k * 3 + 1] * ko;
    rgb[k * 3 + 2] = Math.min(255, cb * lit * 255) * o + rgb[k * 3 + 2] * ko;
  }
}
scene.updateMatrixWorld(true);
scene.traverse((o) => {
  if (!o.isMesh || !o.visible) return;
  for (let p = o; p; p = p.parent) if (!p.visible) return;
  const g = o.geometry; if (!g || !g.attributes.position) return;
  const mat = Array.isArray(o.material) ? o.material[0] : o.material;
  if (!mat || mat.visible === false || mat.blending === THREE.AdditiveBlending || o.frustumCulled === false && o.renderOrder < -50) return;
  if (mat.transparent && (mat.opacity ?? 1) < 0.15) return;
  if (mat.side === THREE.BackSide || mat.depthTest === false) return;   // sky dome, overlays
  const pos = g.attributes.position, idx = g.index, cAttr = g.attributes.color;
  const count = o.isInstancedMesh ? o.count : 1;
  const ic = new THREE.Color();
  for (let k = 0; k < count; k++) {
    _m.copy(o.matrixWorld);
    let tint = null;
    if (o.isInstancedMesh) { const im = new THREE.Matrix4(); o.getMatrixAt(k, im); _m.multiply(im); if (o.instanceColor) { o.getColorAt(k, ic); tint = ic; } }
    // quick reject: bounding sphere outside the view
    if (!g.boundingSphere) g.computeBoundingSphere();
    const bs = g.boundingSphere.clone().applyMatrix4(_m);
    if (Math.abs(bs.center.x) - bs.radius > HALFV || Math.abs(bs.center.z) - bs.radius > HALFV) continue;
    if (bs.center.y - bs.radius > 400 || bs.radius > 1500 || bs.center.y > 150) continue;   // sky, clouds, birds
    const nt = idx ? idx.count / 3 : pos.count / 3;
    for (let t = 0; t < nt; t++) {
      const i0 = idx ? idx.getX(t * 3) : t * 3, i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
      a.fromBufferAttribute(pos, i0).applyMatrix4(_m); b.fromBufferAttribute(pos, i1).applyMatrix4(_m); c.fromBufferAttribute(pos, i2).applyMatrix4(_m);
      col.copy(mat.color || col.setRGB(1, 1, 1));
      if (mat.vertexColors && cAttr) col.setRGB(cAttr.getX(i0), cAttr.getY(i0), cAttr.getZ(i0)).multiply(mat.color || new THREE.Color(1, 1, 1));
      if (tint) col.multiply(tint);
      if (mat.emissive && (mat.emissiveIntensity ?? 1) > 0.5 && !mat.map) col.lerp(mat.emissive, 0.3);
      tri(a, b, c, col.r, col.g, col.b, mat.transparent ? Math.max(0.4, mat.opacity ?? 1) : 1);
    }
  }
});
writeFileSync(OUT, png(W, H, rgb));
console.log(`${OUT}: ${W}x${H}, ${(2 * HALFV)} m across, ${tris} triangles drawn`);
process.exit(0);
