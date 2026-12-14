// Interior kit: shared pieces for the walk-in / drive-in interiors (Ayan Autos, Race HQ, SYDNEY SWEENEY JEANS).
//  - Every room is built once from boxes, cylinders and planes, then merged into one mesh per material,
//    so a whole room costs about a dozen draw calls and nothing runs per frame.
//  - "Lighting" is mostly baked: the floor texture carries light pools under the lamps and soft dark edges
//    along the walls (an emissive map keeps the pools lit at night), glowing parts are HDR colours that bloom
//    on ULTRA, and no real lights are added (extra lights would slow every material in the city).
//  - Every piece records its box (`room.pieces`) so check:interiors can prove the drive-in paths, the
//    camera orbits and the gameplay rings stay clear.
import * as THREE from "three";

export const INTERIORS = [];          // every built room (for tests and stats)
const ENV = 0.35;                     // interiors reflect the sky env map only faintly
const INDOOR = 0.14;                  // indoor lighting: every interior surface glows this much of its own colour, so
                                      // rooms under a roof (in the sun's shadow) and at night still read as lit

/* ---------------- canvas helpers ---------------- */
export function cnv(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return [c, c.getContext("2d")]; }
export function toTex(c, { repeat = false, srgb = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.encoding = THREE.sRGBEncoding;
  t.anisotropy = 8;
  return t;
}
export function seeded(s) { return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646; }
// fine grain over the whole canvas (epoxy, concrete, fabric); amp in 0..255
export function grain(g, w, h, amp, seed = 7) {
  if (!g.getImageData) return;
  const R = seeded(seed), img = g.getImageData(0, 0, w, h), d = img.data;
  if (!d || !d.length) return;
  for (let i = 0; i < d.length; i += 4) { const k = (R() - 0.5) * amp; d[i] += k; d[i + 1] += k; d[i + 2] += k; }
  g.putImageData(img, 0, 0);
}
export function rrect(g, x, y, w, h, r) {
  g.beginPath();
  if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h);
}
// a soft round pool of light (or shadow, with a dark colour)
export function pool(g, x, y, r, col, a) {
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, col.replace("A", a)); gr.addColorStop(1, col.replace("A", 0));
  g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
}
export function hexPath(g, cx, cy, r) {
  g.beginPath();
  for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + k * Math.PI / 3; const x = cx + r * Math.cos(a), y = cy + r * Math.sin(a); k ? g.lineTo(x, y) : g.moveTo(x, y); }
  g.closePath();
}

/* ---------------- shared materials ---------------- */
const MAT = new Map();
export function indoor(m, k = INDOOR) { if (m.map) { m.emissiveMap = m.map; m.emissive.setScalar(k); } else m.emissive.copy(m.color).multiplyScalar(k); return m; }
export function std(key, o) {
  if (!MAT.has(key)) {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0, envMapIntensity: ENV, ...o });
    if (!o.emissive) m.emissive.copy(m.color).multiplyScalar(INDOOR);
    m.name = "int-" + key; MAT.set(key, m);
  }
  return MAT.get(key);
}
// a glowing colour (HDR above 1 so it blooms on ULTRA; plain bright on CLASSIC)
export function glow(hex, k = 2.2) {
  const key = "glow-" + hex + "-" + k;
  if (!MAT.has(key)) { const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k) }); m.name = "int-" + key; MAT.set(key, m); }
  return MAT.get(key);
}
export const M = {
  chrome: () => std("chrome", { color: 0xd6dae2, metalness: 1, roughness: 0.12, envMapIntensity: 0.9 }),
  brushed: () => std("brushed", { color: 0xa7adb6, metalness: 0.85, roughness: 0.34, envMapIntensity: 0.7 }),
  gunmetal: () => std("gunmetal", { color: 0x2c2f36, metalness: 0.7, roughness: 0.38 }),
  matteBlack: () => std("matteBlack", { color: 0x121317, roughness: 0.72 }),
  satinBlack: () => std("satinBlack", { color: 0x16171c, metalness: 0.3, roughness: 0.3, envMapIntensity: 0.6 }),
  rubber: () => std("rubber", { color: 0x111113, roughness: 0.93 }),
  glass: () => std("glass", { color: 0x1a2430, metalness: 0.2, roughness: 0.05, transparent: true, opacity: 0.35, envMapIntensity: 1 }),
  white: () => std("white", { color: 0xeceef2, roughness: 0.35, envMapIntensity: 0.5 }),
  leatherBlack: () => std("leatherBlack", { color: 0x1b1a1e, roughness: 0.55 }),
};

// one material for many colours: a strip texture of swatches; pieces pick a swatch through their UVs (palUV)
export function palette(key, cols, o = {}) {
  const k = "pal-" + key;
  if (!MAT.has(k)) {
    const [c, g] = cnv(cols.length * 4, 4);
    cols.forEach((h, i) => { g.fillStyle = "#" + h.toString(16).padStart(6, "0"); g.fillRect(i * 4, 0, 4, 4); });
    const t = toTex(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
    const m = indoor(new THREE.MeshStandardMaterial({ map: t, roughness: 0.85, envMapIntensity: ENV, ...o }), o.indoor ?? INDOOR);
    m.name = "int-" + k; m.userData.n = cols.length; MAT.set(k, m);
  }
  return MAT.get(k);
}
export function palUV(g, mat, i) {
  const n = mat.userData.n, u = (i % n + 0.5) / n;
  let ng = g.index ? g.toNonIndexed() : g;
  const uv = new Float32Array(ng.attributes.position.count * 2);
  for (let k = 0; k < uv.length; k += 2) { uv[k] = u; uv[k + 1] = 0.5; }
  ng.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return ng;
}

/* ---------------- room builder ---------------- */
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(1, 1, 1), _p = new THREE.Vector3();
// shift (stage 27): a room laid out where it stood on the old map, moved by { dx, dz } to where it stands now
export function makeRoom(name, bounds, shift = null) {
  const bins = new Map();   // material -> geometries (world space, non-indexed, with uv)
  const SX = shift ? shift.dx : 0, SZ = shift ? shift.dz : 0;
  if (shift) bounds = { ...bounds, x0: bounds.x0 + SX, x1: bounds.x1 + SX, z0: bounds.z0 + SZ, z1: bounds.z1 + SZ };
  const room = { name, bounds, pieces: [], meshes: [], group: null, tris: 0 };
  const put = (mat, geo, x, y, z, rx = 0, ry = 0, rz = 0, tag = "") => {
    if (shift) { x += SX; z += SZ; }
    let g = geo.index ? geo.toNonIndexed() : geo;
    if (!g.attributes.uv) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, "YXZ")), _s);
    g.applyMatrix4(_m);
    g.computeBoundingBox();
    const b = g.boundingBox;
    room.pieces.push({ tag, mat: mat.name, x0: b.min.x, x1: b.max.x, y0: b.min.y, y1: b.max.y, z0: b.min.z, z1: b.max.z });
    if (!bins.has(mat)) bins.set(mat, []);
    bins.get(mat).push(g);
    return g;
  };
  // uv scaled so one texture tile covers `uvm` metres (0 = stretch 0..1 over the face)
  const scaleUV = (g, su, sv) => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv); return g; };
  Object.assign(room, {
    put,
    box(mat, w, h, d, x, y, z, ry = 0, tag = "") { return put(mat, new THREE.BoxGeometry(w, h, d), x, y, z, 0, ry, 0, tag); },
    // a box standing on the floor (y = bottom)
    block(mat, w, h, d, x, y0, z, ry = 0, tag = "") { return put(mat, new THREE.BoxGeometry(w, h, d), x, y0 + h / 2, z, 0, ry, 0, tag); },
    cyl(mat, r0, r1, h, x, y, z, seg = 16, tag = "", rx = 0, rz = 0) { return put(mat, new THREE.CylinderGeometry(r0, r1, h, seg), x, y, z, rx, 0, rz, tag); },
    torus(mat, r, t, x, y, z, rx = Math.PI / 2, seg = 48, tag = "") { return put(mat, new THREE.TorusGeometry(r, t, 8, seg), x, y, z, rx, 0, 0, tag); },
    // a flat panel; ry turns it (0 faces +z). uvm: metres per texture tile
    panel(mat, w, h, x, y, z, ry = 0, uvm = 0, tag = "") { const g = new THREE.PlaneGeometry(w, h); if (uvm) scaleUV(g, w / uvm, h / uvm); return put(mat, g, x, y, z, 0, ry, 0, tag); },
    // a floor/ceiling plane (faces up, or down with down = true)
    flat(mat, w, d, x, y, z, down = false, uvm = 0, tag = "") { const g = new THREE.PlaneGeometry(w, d); if (uvm) scaleUV(g, w / uvm, d / uvm); return put(mat, g, x, y, z, down ? Math.PI / 2 : -Math.PI / 2, 0, 0, tag); },
    geo(mat, g, x, y, z, ry = 0, tag = "") { return put(mat, g, x, y, z, 0, ry, 0, tag); },
    finish(scene) {
      const group = new THREE.Group(); group.name = "interior-" + name;
      for (const [mat, list] of bins) {
        let n = 0; for (const g of list) n += g.attributes.position.count;
        const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
        let o = 0;
        for (const g of list) {
          pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); uv.set(g.attributes.uv.array, o * 2);
          o += g.attributes.position.count; g.dispose();
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
        geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
        geo.computeBoundingSphere();
        const mesh = new THREE.Mesh(geo, mat);
        mesh.matrixAutoUpdate = false; mesh.updateMatrix();
        mesh.userData.room = name;
        group.add(mesh); room.meshes.push(mesh); room.tris += n / 3;
      }
      group.matrixAutoUpdate = false; group.updateMatrix();
      scene.add(group);
      room.group = group;
      INTERIORS.push(room);
      return room;
    },
  });
  return room;
}

/* ---------------- shared props ---------------- */
// a road tyre lying on its side or standing (axis along x when standing)
export function tyreGeo(r = 0.34, w = 0.26, standing = true) {
  const t = new THREE.CylinderGeometry(r, r, w, 18, 1, false);
  if (standing) t.rotateZ(Math.PI / 2);
  return t;
}
// a modern tool cabinet: body, drawer fronts with light lines, chrome handles. x/z = centre of the front base,
// facing +z rotated by ry. Returns nothing; adds into room.
export function toolCabinet(room, x, z, ry, w, h, body, lineMat) {
  const d = 0.6, c = Math.cos(ry), s = Math.sin(ry);
  const at = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
  let [cx, cz] = at(0, -d / 2);
  room.block(body, w, h, d, cx, 0.08, cz, ry, "cabinet");
  room.block(M.matteBlack(), w - 0.04, 0.08, d - 0.08, cx, 0, cz, ry, "cabinet");          // plinth
  room.block(M.brushed(), w + 0.04, 0.04, d + 0.04, cx, 0.08 + h, cz, ry, "cabinet");      // steel worktop
  const rows = Math.max(3, Math.round(h / 0.17));
  for (let k = 0; k < rows; k++) {
    const y = 0.08 + (k + 0.5) * (h / rows);
    [cx, cz] = at(0, 0.006);
    room.box(lineMat, w - 0.06, 0.008, 0.01, cx, y - h / rows / 2 + 0.006, cz, ry, "cabinet");   // light seam
    [cx, cz] = at(0, 0.03);
    room.box(M.chrome(), w * 0.55, 0.018, 0.02, cx, y + 0.02, cz, ry, "cabinet");                // handle bar
  }
}
