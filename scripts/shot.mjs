// Software renderer for vehicle look checks: draws real game meshes (headless, no GPU) to PNG files.
// Not a game check and not part of the deploy. It's for eyeballing models from the front, rear and sides,
// by day or by night, when no browser can draw the game.
//   node scripts/shot.mjs [names...] [--night] [--out dir]
//   names: gt sedan taxi suv super van truck bus bike police ems fire heli muscle pickup traffic   (default: all)
import { bootGame } from "./headless.mjs";
import { deflateSync } from "node:zlib";
import { writeFileSync, mkdirSync } from "node:fs";

const args = process.argv.slice(2);
const night = args.includes("--night");
const oi = args.indexOf("--out");
const OUT = oi >= 0 ? args[oi + 1] : "shots";
const want = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--out");
mkdirSync(OUT, { recursive: true });

const m = await bootGame();
const THREE = await import("three");
const V = m["04"], T = m["07"];
const { setGTMode } = await import("../src/game/car-model.js");

// ---------- PNG ----------
function crc32(buf) { let c, t = crc32.t; if (!t) { t = crc32.t = new Int32Array(256); for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } } c = -1; for (let i = 0; i < buf.length; i++) c = t[(c ^ buf[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; }
function png(w, h, rgb) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3); }
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

// ---------- collect triangles ----------
const _m = new THREE.Matrix4(), _n = new THREE.Matrix3(), _c = new THREE.Color();
function matInfo(mat, inst) {
  const col = (mat.color ? mat.color.clone() : new THREE.Color(1, 1, 1));
  if (mat.map && mat.transparent && mat.depthWrite === false && mat.type === "MeshBasicMaterial" && mat.blending !== THREE.AdditiveBlending && mat.polygonOffset) col.setRGB(0, 0, 0);   // contact shadow blob
  if (inst) col.multiply(inst);
  const basic = mat.type === "MeshBasicMaterial";
  const em = mat.emissive ? mat.emissive.clone().multiplyScalar(mat.emissiveIntensity ?? 1) : new THREE.Color(0, 0, 0);
  return {
    col, em, basic, metal: mat.metalness ?? 0, rough: mat.roughness ?? 1, coat: mat.clearcoat ?? 0,
    opacity: mat.transparent ? mat.opacity ?? 1 : 1, add: mat.blending === THREE.AdditiveBlending,
    double: mat.side === THREE.DoubleSide, env: mat.envMapIntensity ?? 1,
  };
}
function collect(root, tris) {
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    let vis = true; for (let p = o; p; p = p.parent) if (!p.visible) vis = false;
    if (!vis) return;
    const g = o.geometry; if (!g || !g.attributes.position) return;
    if (!Array.isArray(o.material) && o.material.colorWrite === false) return;   // drawn by nobody (a seat-fit hull)
    if (process.env.NOPAINT && !Array.isArray(o.material) && o.material.clearcoat > 0) return;   // cutaway: no painted panels
    if (process.env.NOGLASS && (Array.isArray(o.material) || (o.material.transparent && o.material.opacity > 0.4 && o.material.opacity < 0.95))) return;   // cutaway: no glasshouse
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const count = o.isInstancedMesh ? o.count : 1;
    for (let k = 0; k < count; k++) {
      _m.copy(o.matrixWorld);
      let ic = null;
      if (o.isInstancedMesh) { const im = new THREE.Matrix4(); o.getMatrixAt(k, im); _m.multiply(im); if (o.instanceColor) { ic = new THREE.Color(); o.getColorAt(k, ic); } }
      if (Math.abs(_m.determinant()) < 1e-9) continue;
      _n.getNormalMatrix(_m);
      const pos = g.attributes.position, nor = g.attributes.normal, idx = g.index;
      const nTri = (idx ? idx.count : pos.count) / 3;
      const groups = Array.isArray(o.material) && g.groups && g.groups.length ? g.groups : [{ start: 0, count: nTri * 3, materialIndex: 0 }];
      for (const gr of groups) {
        const mat = mats[gr.materialIndex || 0]; if (!mat || mat.visible === false) continue;
        if (mat.opacity === 0 && mat.transparent) continue;
        if (mat.map && mat.transparent && !mat.polygonOffset) continue;   // text decals: the canvas is a stub here
        const info = matInfo(mat, ic);
        for (let i = gr.start; i < gr.start + gr.count; i += 3) {
          const t = { p: [], n: [], m: info };
          for (let j = 0; j < 3; j++) {
            const vi = idx ? idx.getX(i + j) : i + j;
            const v = new THREE.Vector3().fromBufferAttribute(pos, vi).applyMatrix4(_m);
            const n = nor ? new THREE.Vector3().fromBufferAttribute(nor, vi).applyMatrix3(_n).normalize() : null;
            t.p.push(v); t.n.push(n);
          }
          if (mat.vertexColors && g.attributes.color) { const vi = idx ? idx.getX(i) : i; t.m = { ...info, col: info.col.clone().multiply(new THREE.Color().fromBufferAttribute(g.attributes.color, vi)) }; }
          if (!t.n[0]) { const fn = t.p[2].clone().sub(t.p[1]).cross(t.p[0].clone().sub(t.p[1])).normalize(); t.n = [fn, fn, fn]; }
          tris.push(t);
        }
      }
    }
  });
}

// ---------- shading ----------
const SUN = new THREE.Vector3(0.45, 0.75, 0.5).normalize();
function sky(dir) {   // environment colour along a direction
  if (night) return dir.y > 0 ? new THREE.Color(0.03, 0.04, 0.08) : new THREE.Color(0.05, 0.05, 0.06);
  if (dir.y < 0) return new THREE.Color(0.22, 0.21, 0.2).lerp(new THREE.Color(0.5, 0.5, 0.5), Math.max(0, 1 + dir.y * 4));
  const s = Math.max(0, dir.dot(SUN)) ** 60 * 6;
  return new THREE.Color(0.95, 0.96, 0.97).lerp(new THREE.Color(0.35, 0.55, 0.85), Math.min(1, dir.y * 1.6)).addScalar(s);
}
function shade(m, n, view) {
  if (m.basic) return m.col.clone().multiplyScalar(night ? 1.4 : 1);
  const amb = night ? 0.08 : 0.38, sun = night ? 0.12 : 0.85;
  const ndl = Math.max(0, n.dot(SUN));
  const r = view.clone().reflect(n);
  const fres = 0.04 + 0.96 * (1 - Math.max(0, -view.dot(n))) ** 5;
  const diffK = 1 - m.metal;
  const out = m.col.clone().multiplyScalar(diffK * (amb + sun * ndl));
  const env = sky(r).multiplyScalar(m.env);
  const gloss = Math.max(0, 1 - m.rough * 1.4);
  out.add(env.clone().multiply(m.col.clone().lerp(new THREE.Color(1, 1, 1), 1 - m.metal)).multiplyScalar(m.metal * (0.35 + 0.65 * gloss) + diffK * fres * gloss));
  if (m.coat) out.add(env.clone().multiplyScalar(m.coat * (0.04 + 0.96 * (1 - Math.max(0, -view.dot(n))) ** 5)));
  // a little highlight from the sun
  const h = view.clone().negate().add(SUN).normalize();
  out.addScalar(sun * Math.max(0, n.dot(h)) ** (2 + 200 * gloss * gloss) * gloss * 0.8);
  out.add(m.em);
  return out;
}

// ---------- raster ----------
function render(tris, eye, at, file, { W = 640, H = 420, fov = 32, ss = 2 } = {}) {
  const w = W * ss, h = H * ss;
  const cam = new THREE.PerspectiveCamera(fov, W / H, 0.05, 500);
  cam.position.copy(eye); cam.lookAt(at); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  const vp = cam.projectionMatrix.clone().multiply(cam.matrixWorldInverse);
  const zb = new Float32Array(w * h).fill(Infinity), col = new Float32Array(w * h * 3);
  const inv = new THREE.Matrix4().copy(vp).invert(), dv = new THREE.Vector4();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {   // sky above the horizon, a ground plane below
    dv.set((x + 0.5) / w * 2 - 1, 1 - (y + 0.5) / h * 2, 1, 1).applyMatrix4(inv);
    const d = new THREE.Vector3(dv.x / dv.w, dv.y / dv.w, dv.z / dv.w).sub(eye).normalize();
    let c;
    if (d.y < -1e-4) { const t = -eye.y / d.y, gx = eye.x + d.x * t, gz = eye.z + d.z * t; const chk = (Math.floor(gx) + Math.floor(gz)) & 1; c = night ? [0.05, 0.05, 0.055] : [0.4 + chk * 0.02, 0.4 + chk * 0.02, 0.41 + chk * 0.02]; const f = Math.min(1, t / 60); c = c.map((q, i) => q * (1 - f) + (night ? 0.03 : 0.7) * f); }
    else c = night ? [0.03, 0.035, 0.06] : [0.72 - d.y * 0.3, 0.8 - d.y * 0.2, 0.9 - d.y * 0.05];
    const k = (y * w + x) * 3; col[k] = c[0]; col[k + 1] = c[1]; col[k + 2] = c[2];
  }
  const opaque = [], trans = [];
  for (const t of tris) (t.m.opacity < 0.999 || t.m.add ? trans : opaque).push(t);
  const v4 = new THREE.Vector4();
  const draw = (t, blend) => {
    const P = t.p.map((p) => { v4.set(p.x, p.y, p.z, 1).applyMatrix4(vp); return v4.w > 0.05 ? [(v4.x / v4.w * 0.5 + 0.5) * w, (1 - (v4.y / v4.w * 0.5 + 0.5)) * h, v4.z / v4.w, 1 / v4.w] : null; });
    if (P.some((q) => !q)) return;
    const area = (P[1][0] - P[0][0]) * (P[2][1] - P[0][1]) - (P[2][0] - P[0][0]) * (P[1][1] - P[0][1]);
    if (Math.abs(area) < 1e-9) return;
    let flip = false;
    if (area > 0) { if (!t.m.double && !blend && !process.env.DBL) return; flip = true; }
    const x0 = Math.max(0, Math.floor(Math.min(P[0][0], P[1][0], P[2][0]))), x1 = Math.min(w - 1, Math.ceil(Math.max(P[0][0], P[1][0], P[2][0])));
    const y0 = Math.max(0, Math.floor(Math.min(P[0][1], P[1][1], P[2][1]))), y1 = Math.min(h - 1, Math.ceil(Math.max(P[0][1], P[1][1], P[2][1])));
    const cen = t.p[0].clone().add(t.p[1]).add(t.p[2]).divideScalar(3);
    const view = cen.clone().sub(eye).normalize();
    // shade at the 3 vertices (Gouraud) and interpolate (cheap and smooth enough for a look check)
    const C = t.n.map((n, j) => { const nn = flip ? n.clone().negate() : n; const vj = t.p[j].clone().sub(eye).normalize(); return shade(t.m, nn, vj); });
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5;
      let a = ((P[1][0] - px) * (P[2][1] - py) - (P[2][0] - px) * (P[1][1] - py)) / area;
      let b = ((P[2][0] - px) * (P[0][1] - py) - (P[0][0] - px) * (P[2][1] - py)) / area;
      const c = 1 - a - b;
      if (a < 0 || b < 0 || c < 0) continue;
      const z = a * P[0][2] + b * P[1][2] + c * P[2][2];
      const k = y * w + x;
      if (z >= zb[k]) continue;
      // perspective-correct colour
      const pa = a * P[0][3], pb = b * P[1][3], pc = c * P[2][3], s = pa + pb + pc;
      const r = (C[0].r * pa + C[1].r * pb + C[2].r * pc) / s, g = (C[0].g * pa + C[1].g * pb + C[2].g * pc) / s, bl = (C[0].b * pa + C[1].b * pb + C[2].b * pc) / s;
      if (!blend) { zb[k] = z; col[k * 3] = r; col[k * 3 + 1] = g; col[k * 3 + 2] = bl; }
      else if (t.m.add) { col[k * 3] += r * t.m.opacity; col[k * 3 + 1] += g * t.m.opacity; col[k * 3 + 2] += bl * t.m.opacity; }
      else { const o = t.m.opacity; col[k * 3] = col[k * 3] * (1 - o) + r * o; col[k * 3 + 1] = col[k * 3 + 1] * (1 - o) + g * o; col[k * 3 + 2] = col[k * 3 + 2] * (1 - o) + bl * o; }
    }
  };
  for (const t of opaque) draw(t, false);
  trans.sort((A, B) => B.p[0].distanceToSquared(eye) - A.p[0].distanceToSquared(eye));
  for (const t of trans) draw(t, true);
  // downsample + tone map
  const out = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0;
    for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) { const k = ((y * ss + j) * w + x * ss + i) * 3; r += col[k]; g += col[k + 1]; b += col[k + 2]; }
    const n = ss * ss, tm = (v) => Math.round(255 * Math.min(1, Math.pow((v / n) / (1 + (v / n) * 0.25), 1 / 2.2) * 1.08));
    out[(y * W + x) * 3] = tm(r); out[(y * W + x) * 3 + 1] = tm(g); out[(y * W + x) * 3 + 2] = tm(b);
  }
  if (file) writeFileSync(file, png(W, H, out));
  return { W, H, out };
}
function sheet(imgs, cols, file) {   // tile equal-size images into one PNG
  const { W, H } = imgs[0], rows = Math.ceil(imgs.length / cols), buf = Buffer.alloc(W * cols * H * rows * 3, 255);
  imgs.forEach((im, i) => { const ox = (i % cols) * W, oy = Math.floor(i / cols) * H; for (let y = 0; y < H; y++) im.out.copy(buf, ((oy + y) * W * cols + ox) * 3, y * W * 3, (y + 1) * W * 3); });
  writeFileSync(file, png(W * cols, H * rows, buf));
}

// ---------- the vehicles ----------
const ty = (n) => T.TTYPES.find((t) => t.name === n);
const makers = {
  gt: () => V.ownCar,   // CARMODEL=classic: the old code-built body
  sedan: () => V.buildFromTraffic(ty("sedan"), 0x2f5d9c),
  taxi: () => V.buildFromTraffic(ty("taxi"), 0xf2c12e),
  suv: () => V.buildFromTraffic(ty("suv"), 0xe8e8e6),
  super: () => V.buildFromTraffic(ty("super"), 0xd81b1b),
  van: () => V.buildFromTraffic(ty("van"), 0xdedcd6),
  truck: () => V.buildFromTraffic(ty("truck"), 0x2a7bd4),
  bus: () => V.buildFromTraffic(ty("bus"), 0xf2b531),
  bike: () => V.buildFromTraffic(ty("bike"), 0xd81b1b),
  police: () => m["12"].buildPolice(),
  ems: () => V.buildEmergency("ems"),
  fire: () => V.buildEmergency("fire"),
  heli: () => V.buildHeli(0x2a7bd4),
  muscle: () => V.buildFromTraffic(ty("muscle"), 0xd2461a),
  pickup: () => V.buildFromTraffic(ty("pickup"), 0x1c2a52),
};
// ---------- people (man, woman): the player's rig in a look, front / 3-4 / side / back and a face close-up ----------
const LOOKS = {
  man: { gender: "m", skin: 0xc68c62, hair: 0x2a1d14, top: 0xeeeeea, bot: 0x2e4a78, shoe: 0xf2f2f0, style: "short", topType: "tee", botType: "pants", shoeType: "sneakers", facial: "beard", hat: "none", shades: false, eyes: 0x3b2a1a, back: "" },
  woman: { gender: "f", skin: 0xe0b08c, hair: 0x5a3a22, top: 0x2b2b30, bot: 0x1e2a44, shoe: 0x202022, style: "long", topType: "jacket", jacket: 0x2f2f34, botType: "pants", shoeType: "boots", facial: "none", hat: "none", shades: false, eyes: 0x4a6a3a, back: "" },
  man2: { gender: "m", skin: 0x8d5a3b, hair: 0x111111, top: 0x7a1f1f, bot: 0x2a2a2a, shoe: 0x222222, style: "buzz", topType: "hoodie", botType: "joggers", shoeType: "sneakers", facial: "stubble", hat: "none", shades: false, eyes: 0x2a1a10, back: "" },
};
async function shootPerson(name) {
  const PM = m["05"];
  const rig = PM.makeHuman({ skin: 0xd9a878, hair: 0x20242c, top: 0x002a5c, bottom: 0x2b3a55, shoe: 0xe8e8ea });
  if (process.env.CHARMODEL && PM.setCharModel) PM.setCharModel(process.env.CHARMODEL);   // CHARMODEL=classic: the old code-built body
  const L0 = process.env.STYLE ? { ...LOOKS[name], style: process.env.STYLE } : LOOKS[name];   // STYLE=curly: another hair style
  PM.applyLook(rig, process.env.FACE ? { ...L0, facial: "none" } : L0);
  rig.g.position.set(0, 0, 0); rig.g.rotation.set(0, 0, 0);
  for (const g of [rig.armL, rig.armR, rig.foreL, rig.foreR, rig.legL, rig.legR, rig.shinL, rig.shinR, rig.headG, rig.hips]) g.rotation.set(0, 0, 0);
  rig.armL.rotation.z = -0.12; rig.armR.rotation.z = 0.12; rig.foreL.rotation.x = rig.foreR.rotation.x = -0.12;
  let tris = []; collect(rig.g, tris);
  const hy = rig.headG.getWorldPosition(new THREE.Vector3()).y;
  const imgs = [];
  if (process.env.FACE) {   // FACE=1: the face alone, big (front, three-quarter, side)
    for (const [ex, ez] of [[0, 1], [0.55, 0.83], [1, 0]]) imgs.push(render(tris, new THREE.Vector3(ex * 0.5, hy + 0.01, ez * 0.5), new THREE.Vector3(0, hy - 0.015, 0), null, { W: 480, H: 560, fov: 32 }));
    sheet(imgs, 3, `${OUT}/${name}-face.png`);
    return console.log(`${name}: face -> ${OUT}/${name}-face.png`);
  }
  const at = new THREE.Vector3(0, 0.9, 0), D = 3.4;
  for (const [ex, ez] of [[0, 1], [0.6, 0.8], [1, 0], [0, -1]]) imgs.push(render(tris, new THREE.Vector3(ex * D, 1.1, ez * D), at, null, { W: 320, H: 480, fov: 36 }));
  imgs.push(render(tris, new THREE.Vector3(0.18, hy + 0.04, 0.62), new THREE.Vector3(0, hy - 0.01, 0), null, { W: 320, H: 480, fov: 36 }));
  imgs.push(render(tris, new THREE.Vector3(0.62, hy + 0.02, 0.1), new THREE.Vector3(0, hy - 0.01, 0), null, { W: 320, H: 480, fov: 36 }));
  sheet(imgs, 6, `${OUT}/${name}.png`);
  console.log(`${name}: ${tris.length} triangles -> ${OUT}/${name}.png`);
}
const names = want.length ? want : Object.keys(makers);
for (const name of names) {
  if (name === "traffic") continue;
  if (LOOKS[name]) { await shootPerson(name); continue; }
  const v = makers[name]();
  if (process.env.CARMODEL && v.cm) setGTMode(v, process.env.CARMODEL);   // CARMODEL=classic: the old code-built body
  v.pos.set(0, 0, 0); v.heading = 0; v.group.position.set(0, 0, 0); v.group.rotation.set(0, 0, 0);
  if (v.lights) v.lights(night);
  if (!v.isBike && !v.isHeli && v.doors && v.doors.length && !process.env.NOSEATS) {   // fit the seats as the game would once people sit in them, then furnish
    const SF = await import("../src/game/seat-fit.js"), I = await import("../src/game/interior.js");
    SF.doorSeat(v, 0); m["25"].rideSeats(v); I.furnish(v);
  }
  let tris = []; collect(v.group, tris);
  if (!night) tris = tris.filter((t) => !t.m.add);
  const bb = new THREE.Box3();
  for (const t of tris) if (!t.m.add && t.m.opacity > 0.7 || t.m.metal > 0.5) for (const p of t.p) bb.expandByPoint(p);
  const size = bb.getSize(new THREE.Vector3()), cy = (bb.min.y + bb.max.y) * 0.45;
  const L = Math.max(size.z, size.x * 1.6, size.y * 1.5);
  const D = L * 1.75;
  const views = {
    front34: [new THREE.Vector3(D * 0.55, D * 0.28, D * 0.8), new THREE.Vector3(0, cy, 0)],
    rear34: [new THREE.Vector3(-D * 0.6, D * 0.3, -D * 0.78), new THREE.Vector3(0, cy, 0)],
    side: [new THREE.Vector3(D * 1.0, D * 0.12, 0), new THREE.Vector3(0, cy, 0)],
    wheel: [new THREE.Vector3(size.x * 0.5 + 1.2, (v.wr || 0.4) + 0.1, (v.wheels[0] ? v.wheels[0].g.position.z : 1.3) + 0.4), new THREE.Vector3(size.x * 0.45, (v.wr || 0.4), v.wheels[0] ? v.wheels[0].g.position.z : 1.3)],
    cabin: [new THREE.Vector3(size.x * 0.55 + 0.9, bb.max.y + 0.35, -0.6), new THREE.Vector3(0, bb.max.y - 0.45, 0.3)],
  };
  const imgs = [];
  if (process.env.VIEW) {   // VIEW=ex,ey,ez,ax,ay,az: one picture from that eye toward that point (car-local metres)
    const q = process.env.VIEW.split(",").map(Number);
    for (const k of Object.keys(views)) delete views[k];
    views.custom = [new THREE.Vector3(q[0], q[1], q[2]), new THREE.Vector3(q[3], q[4], q[5])];
  }
  for (const [vn, [eye, at]] of Object.entries(views)) imgs.push(render(tris, eye, at, null, { W: 480, H: 300, ...(vn === "wheel" ? { fov: 40 } : vn === "cabin" ? { fov: 60 } : {}) }));
  if (!process.env.VIEW) imgs.push(render(tris, new THREE.Vector3(0, cy + 0.2, D * 0.9), new THREE.Vector3(0, cy, 0), null, { W: 480, H: 300 }));
  sheet(imgs, 3, `${OUT}/${name}${night ? "-night" : ""}.png`);
  console.log(`${name}: ${tris.length} triangles -> ${OUT}/${name}${night ? "-night" : ""}.png`);
}
if (names.includes("traffic")) {
  // every traffic type at once, through the real instanced traffic renderer
  T.syncTrafficModels(process.env.CARMODEL || "new");
  T.traffic.forEach((t, i) => { t.mode = "off"; });
  const only = process.env.TONLY;   // TONLY=bike: one traffic type, close up
  let x = only ? 0 : -18;
  for (const tt of T.TTYPES.filter((t) => !only || t.name === only)) {
    const t = T.traffic[T.TTYPES.indexOf(tt)];
    t.mode = "ai"; t.type = tt; t.col = tt.taxi ? 0xf2c12e : 0x3366aa; t.pos.set(x, 0, 0); t.heading = 0.5; t.speed = 0; t.wheel = 0; t.tilt = 0; t.seg = 0; t.d = 0; t.nd = 0;
    m["09"].paintTraffic(t);
    x += tt.name === "bus" ? 8 : tt.bike ? 3 : 4.5;
  }
  T.renderTraffic(0.016);
  const tris = []; collect(m["00"].scene, tris);
  const keep = tris.filter((t) => Math.abs(t.p[0].y) < 12 && Math.abs(t.p[0].z) < 12 && Math.abs(t.p[0].x) < 30);
  if (only) render(keep, new THREE.Vector3(3.2, 2.2, 3.4), new THREE.Vector3(0, 0.7, 0), `${OUT}/traffic-${only}.png`, { W: 640, H: 420, fov: 45 });
  else render(keep, new THREE.Vector3(4, 10, 30), new THREE.Vector3(4, 1, 0), `${OUT}/traffic${night ? "-night" : ""}.png`, { W: 960, H: 420, fov: 50 });
  console.log(`traffic: ${keep.length} triangles`);
}
process.exit(0);
