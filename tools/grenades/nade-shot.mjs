// Grenade and tactical belt look (diagnostic, not a game check): the player taking a grenade off the belt, arming
// and throwing it, from the side, front and back, with the software renderer from shot.mjs.
//   node tools/grenades/nade-shot.mjs [--out dir]
import { bootGame } from "../../scripts/headless.mjs";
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
const { setGTMode } = await import("../../src/game/car-model.js");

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
    double: mat.side === THREE.DoubleSide, back: mat.side === THREE.BackSide, env: mat.envMapIntensity ?? 1,
  };
}
function collect(root, tris) {
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    let vis = true; for (let p = o; p; p = p.parent) if (!p.visible) vis = false;
    if (!vis) return;
    const g = o.geometry; if (!g || !g.attributes.position) return;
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
    if (t.m.back) { if (area < 0) return; flip = true; } else if (area > 0) { if (!t.m.double && !blend && !process.env.DBL) return; flip = true; }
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

// ---------- the player with the belt ----------
const P = m["05"], Z = m["00"], C = m["18"];
const S = await import("../../src/game/35-step.js");
const IN = await import("../../src/game/06-skids-input.js");
const G = await import("../../src/game/grenades.js");
const KN = await import("../../src/game/knife.js");
const { ui } = await import("../../src/game/ctx.js");
const BB = await import("../../src/game/base-body.js");
let t = 0;
const calm = () => { const L = m["11"].law; L.stars = 0; L.heat = 0; L.reports.length = 0; C.pl.hp = 100; };
const run = (sec) => { for (let i = 0; i < Math.round(sec * 60); i++) { t += 1 / 60; S.step(1 / 60, t); calm(); } };
m["07"].traffic.length = 0; m["08"].peds.length = 0;
const body = process.env.BODY || "new";
ui.cfgRef.current = { ...(ui.cfgRef.current || {}), charModel: body === "classic" ? "classic" : body.startsWith("base") ? "base" : "new" };
if (body.startsWith("base")) await BB.baseReady();
P.session.mode = "foot"; P.player.pos.set(30, 0, 0); P.player.heading = 0;
run(0.3);
if (body.startsWith("base")) { const [, g, b] = body.split(":"); P.applyLook(P.player.rig, { ...((await import("../../src/config.js")).DEFAULT_LOOK), gender: g || "m", build: b || "skinny" }); run(0.2); }
G.takeBelt(true); run(1.2);
const pos = P.player.pos;
const imgs = [];
const views = { side: [-2.2, 1.2, 0.2], back: [0.3, 1.25, -2.2], front: [0.4, 1.3, 2.2], backr: [-1.4, 1.1, -1.6], back3: [1.3, 1.2, -1.7], cb: [0.15, 1.05, -0.95], cr: [-0.95, 1.0, -0.35], cl: [0.95, 1.0, -0.4], cf: [-0.2, 1.05, 0.95] };
function shoot(label, which) {
  const tris = []; collect(P.player.rig.g, tris);
  if (G.act.hand && G.act.hand.visible) collect(G.act.hand, tris);
  for (const g of G.grenades) collect(g.m, tris);
  if (KN.kact.mesh && KN.kact.mesh.visible) collect(KN.kact.mesh, tris);
  for (const v of which) {
    const e = views[v], eye = new THREE.Vector3(pos.x + e[0], e[1], pos.z + e[2]), at = new THREE.Vector3(pos.x, v.startsWith("c") ? 0.92 : 1.0, pos.z);
    imgs.push(render(tris, eye, at, null, { W: 300, H: 360, fov: 40, ss: 1 }));
  }
  console.log(label, G.act.ph, G.act.t.toFixed(2), "n", G.nadeState().n);
}
const which = (process.env.VIEWS || "side,back,front").split(",");
shoot("belt on", which);
if (process.env.KNIFE) {
  KN.knifeKey(true); run(0.6);   // the gun goes away first
  let kt = 0;
  for (const mk of [0.12, 0.3, 0.42, 0.56, 0.7]) { run(mk - kt); kt = mk; shoot("knife draw " + mk, which); }
  for (let a = 0; a < 3; a++) { C.mouse.l = true; run(0.03); C.mouse.l = false; let at = 0.03; for (const mk of [0.15, 0.22, 0.3]) { run(mk - at); at = mk; shoot("atk " + a + " " + mk, which); } run(0.6 - at); }
  KN.knifeKey(true); run(0.3); shoot("sheathe", which);
  sheet(imgs, which.length * 4, `${OUT}/knife-${body.replace(/:/g, "-")}.png`); process.exit(0);
}
if (process.env.ONLY_BELT) { sheet(imgs, which.length, `${OUT}/belt-${body.replace(/:/g, "-")}.png`); process.exit(0); }
G.nadeKey(true);
const marks = [0.66, 0.95, 1.12, 1.3, 1.5];
let tt = 0;
for (const mk of marks) { run(mk - tt); tt = mk; shoot("at " + mk, which); }
G.nadeKey(false); run(0.13); shoot("throw a", which); run(0.08); shoot("release", which); run(0.1); shoot("through", which); run(0.2); shoot("follow", which);
sheet(imgs, which.length * 2, `${OUT}/nade-sheet-${body.replace(/:/g, "-")}.png`);
process.exit(0);
