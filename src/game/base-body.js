// Base bodies (Settings > Graphics > Character model > BASE): the free MakeHuman body (CC0, see public/chars/CREDITS.md) fitted to
// our rig, with Sims-style sliders (muscle, fat, chest, hips, butt) and free fitted hair, outfits, shoes, hats,
// glasses and jewellery. tools/chars/ made the data: per gender a 3x3 muscle x fat grid of the body already posed on our
// rig (arms down, joints where makeHuman puts them), blended here per look; every piece of clothing or hair is fitted
// to the blended body the way MakeHuman fits it (three body points, weights and an offset), so it follows every slider
// and nothing floats or sinks. Pieces hide the body under them (each lists the body points it covers).
// The mesh is skinned to the rig's own joints (makeHuman in 05-player.js); this file adds hands, fingers, thumbs, feet
// and half-turn helpers at the neck, shoulders, elbows, hips and knees so joints bend without pinching.
// Data loads only when BASE is first picked (public/chars/), so the game loads as before.
import * as THREE from "three";
import { MH_BODY, MH_ITEMS, MH_TEX, MH_SKINS, MH_EYES } from "./models/mh-meta.js";

let ON = false, body = null, loading = null;
const RIGS = new Set();
export const BASE_BUILDS = ["skinny", "fat", "muscular", "fatmus"];
// the old build picks, as slider positions (looks saved before the sliders)
const BUILD_SLIDERS = { skinny: [0.35, 0.25], fat: [0.4, 0.9], muscular: [0.9, 0.35], fatmus: [0.9, 0.85] };
const SCALE = { m: 1.03, f: 1.12 };
export const MH_SLOTS = ["hair", "outfit", "shoes", "hat", "glasses", "ears", "neck", "wrist", "ankle", "bag", "brows"];
export const MH_OPTIONAL = new Set(["hat", "glasses", "ears", "neck", "wrist", "ankle", "bag"]);
export const MH_BY_SLOT = {};
for (const it of MH_ITEMS) (MH_BY_SLOT[it.slot] = MH_BY_SLOT[it.slot] || []).push(it);
const ITEM = {};
for (const it of MH_ITEMS) ITEM[it.slot + ":" + it.id] = it;
// old hair styles -> the free hairstyles
const OLD_HAIR = { short: "short02", buzz: "short04", sidepart: "short01", long: "long01", wavy: "culturalibre_hair_01", bob: "bob01",
  pony: "ponytail01", bun: "rehmanpolanski_hair_bun_brown", braids: "braid01", curly: "afro01", spiky: "short03", mohawk: "short04", afro: "afro01", bald: "none" };
const OLD_HAT = { cap: "mindfront_patrol_cap", beanie: "mindfront_knitted_hat_01", beret: "elvs_slouchy_beanie1", headband: "punkduck_sun_visor_sports_visor" };

// a look's body and outfit for the base bodies, filled in from the old fields where the look has no picks yet
const DEF = { m: { hair: "culturalibre_hair_02", outfit: "male_casualsuit01", shoes: "shoes05" },
  f: { hair: "toigo_curled_under_bob", outfit: "female_sportsuit01_racer", shoes: "punkduck_running_shoes_01" } };
export function mhLook(L = {}) {
  const g = L.gender === "f" ? "f" : "m", m = L.mh || {};
  const [mu, fa] = BUILD_SLIDERS[L.build] || BUILD_SLIDERS.skinny;
  const num = (v, d) => (typeof v === "number" && isFinite(v) ? Math.min(1, Math.max(0, v)) : d);
  const pick = (slot, v, d) => (v === "none" && (MH_OPTIONAL.has(slot) || slot === "hair") ? "none" : ITEM[slot + ":" + v] ? v : d);
  return {
    g, mus: num(m.mus, mu), fat: num(m.fat, fa),
    chest: num(m.chest, g === "f" ? 0.72 : 0.5), hips: num(m.hips, g === "f" ? 0.62 : 0.5), butt: num(m.butt, g === "f" ? 0.7 : 0.5),
    // the default look (owner, Dec 15: BASE is the default model, best hair and clothes by default): him in a
    // denim shirt, jeans and white sneakers with a short textured cut (the field jacket folds at the hem on the heaviest
    // seated build, so it waits for a fit fix); her in a black sport set, running shoes and a bob.
    // An old pick other than the default short hair still maps to the nearest free hairstyle.
    hair: pick("hair", m.hair, L.style && L.style !== "short" ? OLD_HAIR[L.style] || DEF[g].hair : DEF[g].hair),
    outfit: pick("outfit", m.outfit, DEF[g].outfit),
    shoes: pick("shoes", m.shoes, L.shoeType === "boots" ? (g === "f" ? "toigo_ankle_boots_female" : "toigo_ankle_boots_male") : DEF[g].shoes),
    hat: pick("hat", m.hat, OLD_HAT[L.hat] || "none"),
    glasses: pick("glasses", m.glasses, L.shades ? "punkduck_sport-sunglasses" : "none"),
    ears: pick("ears", m.ears, "none"), neck: pick("neck", m.neck, "none"), wrist: pick("wrist", m.wrist, "none"),
    ankle: pick("ankle", m.ankle, "none"), bag: pick("bag", m.bag, "none"),
    brows: pick("brows", m.brows, g === "f" ? "eyebrow010" : "eyebrow001"),
  };
}

// ---------------------------------------------------------------- data
const IS_NODE = typeof process !== "undefined" && !!(process.versions && process.versions.node);
let FS = null;   // node only: kept after the first read, so later pieces load in the same frame (headless checks)
const readSync = (path) => { const b = FS.readFileSync(new URL("../../public/chars/" + path, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
async function bin(path) {
  if (IS_NODE) {
    FS = FS || await import(/* @vite-ignore */ "node:fs");
    return readSync(path);
  }
  const base = (import.meta.env && import.meta.env.BASE_URL) || "/";
  const r = await fetch(base + "chars/" + path);
  if (!r.ok) throw new Error("chars/" + path + " " + r.status);
  return r.arrayBuffer();
}
const TYPED = { int16: Int16Array, uint16: Uint16Array, uint8: Uint8Array, float32: Float32Array, uint32: Uint32Array };
const arr = (buf, e) => new TYPED[e[2]](buf, e[0], e[1]);

function loadBody() {
  if (!loading) loading = Promise.all([bin("body_m.bin"), bin("body_f.bin")]).then(([bm, bf]) => {
    const S = MH_BODY.shared, nv = MH_BODY.nv;
    const rmap = arr(bm, S.rmap), uv = arr(bm, S.uv), tri = arr(bm, S.tri);
    const [si, sw] = smoothWeights(arr(bm, S.si), arr(bm, S.sw), rmap, tri, nv, 3);
    const nr = rmap.length;
    const skinIndex = new Uint16Array(nr * 4), skinWeight = new Float32Array(nr * 4);
    for (let i = 0; i < nr; i++) {
      const v = rmap[i] * 4;
      for (let k = 0; k < 4; k++) { skinIndex[i * 4 + k] = si[v + k]; skinWeight[i * 4 + k] = sw[v + k]; }
    }
    const G = {};
    for (const [g, buf] of [["m", bm], ["f", bf]]) {
      const M = MH_BODY.genders[g];
      G[g] = { nodes: M.nodes, pos: M.nodes.map((_, i) => arr(buf, M.offsets["pos" + i])), mats: arr(buf, M.offsets.mats), sparse: {} };
      for (const k of M.sparse) G[g].sparse[k] = [arr(buf, M.offsets["di_" + k]), arr(buf, M.offsets["dv_" + k])];
    }
    body = { nv, rmap, tri, si, sw, G, attr: { uv: new THREE.BufferAttribute(new Float32Array(uv), 2), si: new THREE.Uint16BufferAttribute(skinIndex, 4), sw: new THREE.BufferAttribute(skinWeight, 4) },
      shapes: new Map(), geos: new Map(), items: new Map(), fits: new Map() };
    for (const rig of RIGS) refresh(rig);
  });
  return loading;
}
// a piece's data: null while it loads (refresh runs again when it lands)
function loadItem(it) {
  const have = body.items.get(it.file);
  if (have) return have.ready ? have : null;
  const parse = (buf) => {
    const o = it.off, d = { it, refs: arr(buf, o.refs), w: arr(buf, o.w), off: arr(buf, o.off), rmap: arr(buf, o.rmap), tri: arr(buf, o.tri), del: o.del ? arr(buf, o.del) : null };
    const uv = arr(buf, o.uv), nr = d.rmap.length;
    const uvf = uv instanceof Uint16Array ? Float32Array.from(uv, (x) => x / 65535) : new Float32Array(uv);
    const [si, sw] = smoothWeights(arr(buf, o.si), arr(buf, o.sw), d.rmap, d.tri, it.n);
    const sI = new Uint16Array(nr * 4), sW = new Float32Array(nr * 4);
    for (let i = 0; i < nr; i++) {
      const v = d.rmap[i] * 4;
      for (let k = 0; k < 4; k++) { sI[i * 4 + k] = si[v + k]; sW[i * 4 + k] = sw[v + k]; }
    }
    d.attr = { uv: new THREE.BufferAttribute(uvf, 2), si: new THREE.Uint16BufferAttribute(sI, 4), sw: new THREE.BufferAttribute(sW, 4), index: new THREE.BufferAttribute(d.tri, 1) };
    d.ready = true;
    body.items.set(it.file, d);
    return d;
  };
  if (FS) return parse(readSync("p/" + it.file));   // node: ready now, the caller uses it straight away
  const p = bin("p/" + it.file).then((buf) => {
    const d = parse(buf);
    for (const rig of RIGS) if (rig.base || ON) refresh(rig);
    return d;
  });
  p.catch(() => {});
  body.items.set(it.file, p);
  return null;
}

// a piece's skin weights come from the three body points it hangs on; cloth triangles are bigger than the body's, so
// next to a joint two neighbours can follow different bones and the cloth stretches when the joint bends (the back of
// the armpit in a gun hold). A few rounds of averaging with the neighbours on the piece's own mesh smooth that out.
function smoothWeights(si, sw, rmap, tri, n, rounds = 6) {
  const nb = MH_BODY.bones.length;
  let W = new Float32Array(n * nb);
  for (let v = 0; v < n; v++) {
    const t = sw[v * 4] + sw[v * 4 + 1] + sw[v * 4 + 2] + sw[v * 4 + 3] || 1;
    for (let k = 0; k < 4; k++) W[v * nb + si[v * 4 + k]] += sw[v * 4 + k] / t;
  }
  const deg = new Uint16Array(n), edges = [];
  for (let t = 0; t < tri.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = rmap[tri[t + e]], b = rmap[tri[t + (e + 1) % 3]];
    if (a !== b) { edges.push(a, b); deg[a]++; deg[b]++; }
  }
  for (let r = 0; r < rounds; r++) {
    const S = new Float32Array(n * nb);
    for (let e = 0; e < edges.length; e += 2) {
      const a = edges[e] * nb, b = edges[e + 1] * nb;
      for (let k = 0; k < nb; k++) { S[a + k] += W[b + k]; S[b + k] += W[a + k]; }
    }
    for (let v = 0; v < n; v++) if (deg[v]) for (let k = 0; k < nb; k++) W[v * nb + k] = 0.5 * W[v * nb + k] + 0.5 * S[v * nb + k] / deg[v];
  }
  const oi = new Uint8Array(n * 4), ow = new Float32Array(n * 4);
  for (let v = 0; v < n; v++) {
    const row = W.subarray(v * nb, v * nb + nb), top = [];
    for (let k = 0; k < nb; k++) if (row[k] > 0.001) top.push(k);
    top.sort((x, y) => row[y] - row[x]);
    let t = 0;
    for (let k = 0; k < 4 && k < top.length; k++) t += row[top[k]];
    for (let k = 0; k < 4; k++) { oi[v * 4 + k] = top[k] || 0; ow[v * 4 + k] = k < top.length ? row[top[k]] / (t || 1) : 0; }
  }
  return halfTurns(oi, ow, n);
}
// where a point is shared between two bones either side of a joint (upper arm and forearm), the shared part goes to
// the joint's half-turn helper instead: a straight blend of the two folds the crease flat (a bent elbow pinches thin,
// a raised arm creases the armpit), the helper keeps it round
const HALF = [];
{
  const ix = (n) => MH_BODY.bones.indexOf(n);
  HALF.push([ix("hips"), ix("head"), ix("neckH")]);
  for (const s of ["R", "L"]) {
    HALF.push([ix("hips"), ix("arm" + s), ix("sh" + s)], [ix("arm" + s), ix("fore" + s), ix("el" + s)],
      [ix("hips"), ix("leg" + s), ix("hip" + s)], [ix("leg" + s), ix("shin" + s), ix("kn" + s)]);
  }
}
function halfTurns(si, sw, n) {
  const oi = new Uint8Array(n * 4), ow = new Float32Array(n * 4), w = new Map();
  for (let v = 0; v < n; v++) {
    w.clear();
    let t = 0;
    for (let k = 0; k < 4; k++) { const x = sw[v * 4 + k]; if (x > 0) { w.set(si[v * 4 + k], (w.get(si[v * 4 + k]) || 0) + x); t += x; } }
    if (!t) { ow[v * 4] = 1; continue; }
    for (const [p, c, h] of HALF) {
      const m = Math.min(w.get(p) || 0, w.get(c) || 0);
      if (m <= 0) continue;
      w.set(p, w.get(p) - m); w.set(c, w.get(c) - m); w.set(h, (w.get(h) || 0) + 2 * m);
    }
    const top = [...w].filter((e) => e[1] > 1e-4).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const s = top.reduce((a, e) => a + e[1], 0) || 1;
    top.forEach(([b, x], k) => { oi[v * 4 + k] = b; ow[v * 4 + k] = x / s; });
  }
  return [oi, ow];
}

// ---------------------------------------------------------------- shapes
const clamp01 = (x) => Math.min(1, Math.max(0, x));
function nodeWeights(m, f) {
  const seg = (x) => { x = clamp01(x); const i = x < 0.5 ? 0 : 1; return [i, Math.min(1, (x - i * 0.5) * 2)]; };
  const [mi, mt] = seg(m), [fi, ft] = seg(f);
  return [[fi * 3 + mi, (1 - ft) * (1 - mt)], [fi * 3 + mi + 1, (1 - ft) * mt], [(fi + 1) * 3 + mi, ft * (1 - mt)], [(fi + 1) * 3 + mi + 1, ft * mt]].filter((w) => w[1] > 1e-5);
}
const r2 = (x) => Math.round(x * 50) / 50;
function shapeKey(o) { return [o.g, r2(o.mus), r2(o.fat), r2(o.chest), r2(o.hips), r2(o.butt)].join(","); }
// the body's positions (all MakeHuman points, rig space, metres), its joints and the bones' turn for this look
function shape(o) {
  const key = shapeKey(o);
  let s = body.shapes.get(key);
  if (s) return s;
  const G = body.G[o.g], nv = body.nv, q = MH_BODY.q, nb = MH_BODY.bones.length;
  const W = nodeWeights(r2(o.mus), r2(o.fat));
  const P = new Float32Array(nv * 3), A = new Float32Array(nb * 9);
  const J = { armX: 0, fing: [0, 0, 0], tip: [0, 0, 0], thumb: [0, 0, 0], ankleY: 0 };
  for (const [n, w] of W) {
    const src = G.pos[n];
    for (let i = 0; i < nv * 3; i++) P[i] += src[i] * q * w;
    for (let i = 0; i < nb * 9; i++) A[i] += G.mats[n * nb * 9 + i] * w;
    const N = G.nodes[n];
    J.armX += N.armX * w; J.ankleY += N.ankleY * w;
    for (const k of ["fing", "tip", "thumb"]) for (let a = 0; a < 3; a++) J[k][a] += N[k][a] * w;
  }
  const addSparse = (name, amt) => {
    if (!amt || !G.sparse[name]) return;
    const [I, D] = G.sparse[name];
    for (let i = 0; i < I.length; i++) for (let a = 0; a < 3; a++) P[I[i] * 3 + a] += D[i * 3 + a] * q * amt;
  };
  const bi = (x) => [Math.max(0, 2 * x - 1), Math.max(0, 1 - 2 * x)];
  if (o.g === "f") {
    const [up, dn] = bi(r2(o.chest));
    for (const [n, w] of W) { addSparse("maxcup" + n, up * w); addSparse("mincup" + n, dn * w); }
  }
  let [up, dn] = bi(r2(o.butt));
  addSparse("buttocks-volume-incr", up); addSparse("buttocks-volume-decr", dn);
  [up, dn] = bi(r2(o.hips));
  addSparse("hip-scale-horiz-incr", up); addSparse("hip-scale-horiz-decr", dn);
  s = { key, g: o.g, P, A, J };
  if (body.shapes.size > 48) body.shapes.delete(body.shapes.keys().next().value);
  body.shapes.set(key, s);
  return s;
}
function hiddenMask(worn) {
  const hide = new Uint8Array(body.nv);
  for (const d of worn) if (d && d.del) for (const v of d.del) hide[v] = 1;
  return hide;
}
function bodyGeo(s, worn, wornKey) {
  const key = s.key + "|" + wornKey;
  let g = body.geos.get(key);
  if (g) return g;
  const { rmap, tri } = body, nr = rmap.length, P = s.P;
  const pos = new Float32Array(nr * 3);
  for (let i = 0; i < nr; i++) { const v = rmap[i] * 3; pos[i * 3] = P[v]; pos[i * 3 + 1] = P[v + 1]; pos[i * 3 + 2] = P[v + 2]; }
  const hide = hiddenMask(worn), idx = [];
  for (let t = 0; t < tri.length; t += 3) {
    if (hide[rmap[tri[t]]] || hide[rmap[tri[t + 1]]] || hide[rmap[tri[t + 2]]]) continue;
    idx.push(tri[t], tri[t + 1], tri[t + 2]);
  }
  g = new THREE.BufferGeometry();
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(idx), 1));
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("uv", body.attr.uv); g.setAttribute("skinIndex", body.attr.si); g.setAttribute("skinWeight", body.attr.sw);
  g.computeVertexNormals();
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.35);
  if (body.geos.size > 48) body.geos.delete(body.geos.keys().next().value);
  body.geos.set(key, g);
  return g;
}
// MakeHuman's fitting: three body points blended by weight, plus an offset scaled by the head's size and turned the
// way the body turned there (arms down from MakeHuman's A pose)
function fitPoints(s, d) {
  const it = d.it, P = s.P, A = s.A, n = it.n, { refs, w, off } = d, bsi = body.si, bsw = body.sw;
  const sc = [0, 1, 2].map((a) => {
    if (it.noScale || !it.scale || !(it.scale[a][2] > 0)) return 0.1 * SCALE[s.g];
    const [v1, v2, den] = it.scale[a];
    return Math.abs(P[v1 * 3 + a] - P[v2 * 3 + a]) / den;
  });
  const out = new Float32Array(n * 3);
  for (let v = 0; v < n; v++) {
    let x = 0, y = 0, z = 0;
    for (let k = 0; k < 3; k++) { const r = refs[v * 3 + k] * 3, wk = w[v * 3 + k]; x += P[r] * wk; y += P[r + 1] * wk; z += P[r + 2] * wk; }
    const ox = (off[v * 3] / 4096) * sc[0], oy = (off[v * 3 + 1] / 4096) * sc[1], oz = (off[v * 3 + 2] / 4096) * sc[2];
    if (ox || oy || oz) {
      const r0 = refs[v * 3];
      for (let k = 0; k < 4; k++) {
        const bw = bsw[r0 * 4 + k];
        if (!bw) continue;
        const m = bsi[r0 * 4 + k] * 9;
        x += bw * (A[m] * ox + A[m + 1] * oy + A[m + 2] * oz);
        y += bw * (A[m + 3] * ox + A[m + 4] * oy + A[m + 5] * oz);
        z += bw * (A[m + 6] * ox + A[m + 7] * oy + A[m + 8] * oz);
      }
    }
    out[v * 3] = x; out[v * 3 + 1] = y; out[v * 3 + 2] = z;
  }
  return out;
}
function fitGeo(s, d) {
  const key = s.key + "|" + d.it.file;
  let g = body.fits.get(key);
  if (g) return g;
  const out = fitPoints(s, d);
  const nr = d.rmap.length, pos = new Float32Array(nr * 3);
  for (let i = 0; i < nr; i++) { const v = d.rmap[i] * 3; pos[i * 3] = out[v]; pos[i * 3 + 1] = out[v + 1]; pos[i * 3 + 2] = out[v + 2]; }
  g = new THREE.BufferGeometry();
  g.setIndex(d.attr.index);
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("uv", d.attr.uv); g.setAttribute("skinIndex", d.attr.si); g.setAttribute("skinWeight", d.attr.sw);
  g.computeVertexNormals();
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.4);
  if (body.fits.size > 160) body.fits.delete(body.fits.keys().next().value);
  body.fits.set(key, g);
  return g;
}

// ---------------------------------------------------------------- textures (browser only; checks run without them)
const TEX = new Map();
function tex(file, srgb = true) {
  if (IS_NODE || !file) return null;
  let t = TEX.get(file);
  if (!t) {
    const base = (import.meta.env && import.meta.env.BASE_URL) || "/";
    t = new THREE.TextureLoader().load(base + "chars/tex/" + file);
    if (srgb) t.encoding = THREE.sRGBEncoding;
    t.anisotropy = 4;
    TEX.set(file, t);
  }
  return t;
}
function itemMaterial(it) {
  const T = it.tex && MH_TEX[it.tex];
  const mask = T && T.a !== "opaque", blend = T && T.a === "blend";
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: T && T.r != null ? T.r : 0.8, skinning: true,
    side: (T && T.ds) || it.slot === "hair" || it.slot === "brows" || it.slot === "lashes" ? THREE.DoubleSide : THREE.FrontSide,
    alphaTest: mask ? 0.5 : 0, transparent: !!blend, depthWrite: !blend });
  if (T) {
    m.map = tex(T.d);
    if (T.n) m.normalMap = tex(T.n, false);
  }
  // outer layers win where two pieces lie close (MakeHuman's z-depth: clothes 30..70, hair above)
  m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -Math.min(8, Math.max(1, (it.z || 50) / 12));
  return m;
}
const nearest = (keys, rgb) => {
  let best = keys[0], bd = 1e9;
  for (const k of keys) { const a = MH_TEX[k].avg; const d = (a[0] - rgb[0]) ** 2 + (a[1] - rgb[1]) ** 2 + (a[2] - rgb[2]) ** 2; if (d < bd) { bd = d; best = k; } }
  return best;
};
const rgbOf = (hex) => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];

// ---------------------------------------------------------------- per rig
const _q = new THREE.Quaternion(), _q0 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _one = new THREE.Vector3(1, 1, 1);
function joints(s) {
  // rest positions (rig space) of every bone for this shape, +x side; the rig's own joints sit where makeHuman puts them
  const J = s.J, ax = J.armX, h = [ax, 1.44 - 0.27 - 0.22, 0.002];
  const at = (r) => [h[0] + r[0], h[1] + r[1], h[2] + r[2]];
  return {
    hips: [0, 0.94, 0], head: [0, 1.64, 0], neckH: [0, 1.64, 0],
    armR: [ax, 1.44, 0], shR: [ax, 1.44, 0], foreR: [ax, 1.17, 0], elR: [ax, 1.17, 0], handR: h,
    fingR: at(J.fing), tipR: at(J.tip), thumbR: at(J.thumb),
    legR: [0.13, 0.89, 0], hipR: [0.13, 0.89, 0], shinR: [0.13, 0.46, 0], knR: [0.13, 0.46, 0], footR: [0.13, J.ankleY, -0.012],
  };
}
function restOf(J, name) {
  if (J[name]) return J[name];
  const r = J[name.slice(0, -1) + "R"];
  return [-r[0], r[1], r[2]];
}
const PIECES = [...MH_SLOTS, "lashes", "eyes"];
function build(rig) {
  const B = {};
  const add = (name, parent, local) => { const o = new THREE.Group(); o.name = "base-" + name; o.position.fromArray(local); parent.add(o); return o; };
  for (const s of ["R", "L"]) {
    const fore = rig["fore" + s], shin = rig["shin" + s];
    B["hand" + s] = add("hand" + s, fore, [0, -0.22, 0.002]);
    B["fing" + s] = add("fing" + s, B["hand" + s], [0, 0, 0]);
    B["tip" + s] = add("tip" + s, B["fing" + s], [0, 0, 0]);
    B["thumb" + s] = add("thumb" + s, B["hand" + s], [0, 0, 0]);
    B["foot" + s] = add("foot" + s, shin, [0, 0.074 - 0.46, -0.012]);
  }
  // half-turn helpers: not in the scene; their world matrices are worked out before each skinning update
  const helpers = [];
  const helper = (name, parent, child) => { const o = new THREE.Object3D(); o.name = "base-" + name; o.matrixAutoUpdate = false; helpers.push([o, parent, child]); return o; };
  B.neckH = helper("neckH", rig.hips, rig.headG);
  for (const s of ["R", "L"]) {
    B["sh" + s] = helper("sh" + s, rig.hips, rig["arm" + s]);
    B["el" + s] = helper("el" + s, rig["arm" + s], rig["fore" + s]);
    B["hip" + s] = helper("hip" + s, rig.hips, rig["leg" + s]);
    B["kn" + s] = helper("kn" + s, rig["leg" + s], rig["shin" + s]);
  }
  const named = { hips: rig.hips, head: rig.headG, armR: rig.armR, armL: rig.armL, foreR: rig.foreR, foreL: rig.foreL, legR: rig.legR, legL: rig.legL, shinR: rig.shinR, shinL: rig.shinL };
  const bones = MH_BODY.bones.map((n) => named[n] || B[n]);
  const skel = new THREE.Skeleton(bones, MH_BODY.bones.map(() => new THREE.Matrix4()));
  const update = skel.update.bind(skel);
  skel.update = () => {
    for (const [o, p, c] of helpers) {
      _q.copy(_q0).slerp(c.quaternion, 0.5);
      o.matrixWorld.multiplyMatrices(p.matrixWorld, _m.compose(c.position, _q, _one));
    }
    grip(rig, B);
    for (const s of ["R", "L"]) B["hand" + s].updateMatrixWorld(true);   // the grip changed the fingers this frame
    update();
  };
  // skinning: true is what makes three r128 bend a SkinnedMesh on the GPU; without it the body stays rigid
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, skinning: true });
  const mesh = new THREE.SkinnedMesh(new THREE.BufferGeometry(), skinMat);
  mesh.name = "base-body"; mesh.castShadow = true; mesh.userData.baseBody = true; mesh.visible = false;
  mesh.bind(skel, new THREE.Matrix4());
  rig.g.add(mesh);
  const pieces = {};
  for (const slot of PIECES) {
    const m = new THREE.SkinnedMesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ skinning: true }));
    m.name = "base-" + slot; m.castShadow = !["eyes", "lashes", "brows"].includes(slot); m.visible = false;
    m.bind(skel, new THREE.Matrix4());
    rig.g.add(m);
    pieces[slot] = { mesh: m, file: null };
  }
  return { mesh, skel, B, skinMat, pieces, shapeKey: null, grip: { R: -1, L: -1 }, mats: new Map(), shown: false };
}

// fingers close round a grip when the arm is raised forward (a gun, a steering wheel), relaxed otherwise;
// setBaseGrip overrides it (-1 gives it back)
function grip(rig, B) {
  const st = rig.base;
  for (const s of ["R", "L"]) {
    const arm = rig["arm" + s];
    let a = st.grip[s] >= 0 ? st.grip[s] : THREE.MathUtils.clamp((-arm.rotation.x - 0.5) / 0.6, 0, 1);
    const sg = s === "R" ? -1 : 1;
    B["fing" + s].rotation.z = sg * 1.15 * a;
    B["tip" + s].rotation.z = sg * 1.2 * a;
    B["thumb" + s].rotation.set(0.1 * a, 0, sg * 0.2 * a);
  }
}
export function setBaseGrip(rig, side, amt) { if (rig.base) rig.base.grip[side] = amt; }

// the old look back (BASE off, or the base body's pieces still loading)
function showOld(rig) {
  for (const m of Object.values(rig.mats)) m.visible = true;
  if (rig.label) rig.label.visible = true;
  if (!rig.base) return;
  if (rig._armX0 != null) { rig.armL.position.x = -rig._armX0; rig.armR.position.x = rig._armX0; }
  rig.base.mesh.visible = false; rig.base.shown = false;
  for (const p of Object.values(rig.base.pieces)) p.mesh.visible = false;
}
function wantOf(o) {
  return { hair: o.hair, outfit: o.outfit, shoes: o.shoes, hat: o.hat, glasses: o.glasses, ears: o.ears, neck: o.neck, wrist: o.wrist,
    ankle: o.ankle, bag: o.bag, brows: o.brows, lashes: "eyelashes01", eyes: "eyes" };
}
function refresh(rig) {
  if (!ON || !body) { showOld(rig); return; }
  const L = rig.look || {}, o = mhLook(L);
  // every worn piece first (until they land the old look stays, so nobody shows up half dressed)
  const worn = {};
  let pending = false;
  for (const [slot, id] of Object.entries(wantOf(o))) {
    const it = id && id !== "none" ? ITEM[slot + ":" + id] : null;
    if (!it) { worn[slot] = null; continue; }
    const d = loadItem(it);
    if (!d) pending = true; else worn[slot] = d;
  }
  if (pending) { if (!rig.base || !rig.base.shown) showOld(rig); return; }
  if (!rig.base) rig.base = build(rig);
  const st = rig.base, s = shape(o);
  for (const m of Object.values(rig.mats)) m.visible = false;
  if (rig.label) rig.label.visible = false;
  st.shown = true;
  if (st.shapeKey !== s.key) {
    st.shapeKey = s.key;
    const J = joints(s);
    MH_BODY.bones.forEach((n, i) => { const p = restOf(J, n); st.skel.boneInverses[i].makeTranslation(-p[0], -p[1], -p[2]); });
    for (const side of ["R", "L"]) {
      const sx = side === "R" ? 1 : -1;
      const rel = (a, b) => [sx * (a[0] - b[0]), a[1] - b[1], a[2] - b[2]];
      st.B["fing" + side].position.fromArray(rel(J.fingR, J.handR));
      st.B["tip" + side].position.fromArray(rel(J.tipR, J.fingR));
      st.B["thumb" + side].position.fromArray(rel(J.thumbR, J.handR));
      st.B["foot" + side].position.set(0, J.footR[1] - 0.46, -0.012);
    }
  }
  // the shoulders sit where this shape's mesh has them (gun-hold.js reads the arms' x live)
  rig.armL.position.x = -s.J.armX; rig.armR.position.x = s.J.armX;
  const wornList = Object.values(worn).filter(Boolean), wornKey = wornList.map((d) => d.it.file).sort().join("+");
  st.mesh.geometry = bodyGeo(s, wornList, wornKey);
  st.mesh.visible = true;
  for (const [slot, p] of Object.entries(st.pieces)) {
    const d = worn[slot];
    p.mesh.visible = !!d;
    if (!d) { p.file = null; continue; }
    p.mesh.geometry = fitGeo(s, d);
    if (slot !== "eyes" && p.file !== d.it.file) {
      p.file = d.it.file;
      let m = st.mats.get(d.it.file);
      if (!m) { m = itemMaterial(d.it); st.mats.set(d.it.file, m); }
      p.mesh.material = m;
    }
  }
  // colours: skin (the nearest free skin, tinted to the swatch), hair dye, eye colour
  const rgb = rgbOf(L.skin ?? 0xd9a878);
  const skins = MH_SKINS.filter((k) => k.endsWith(o.g === "f" ? "_female" : "_male") || k.endsWith(o.g === "f" ? "_female2" : "_male2"));
  const sk = nearest(skins.length ? skins : MH_SKINS, rgb), avg = MH_TEX[sk].avg;
  if (st.skinTex !== sk) { st.skinTex = sk; st.skinMat.map = tex(MH_TEX[sk].d); st.skinMat.needsUpdate = true; }
  st.skinMat.color.setRGB(...[0, 1, 2].map((a) => Math.min(2.2, rgb[a] / Math.max(0.05, avg[a]))));
  const hr = rgbOf(L.hair ?? 0x20242c);
  for (const slot of ["hair", "brows"]) {
    const d = worn[slot], mat = st.pieces[slot].mesh.material;
    if (!d || !mat.color) continue;
    const T = MH_TEX[d.it.tex] || {}, ha = T.avg || [0.45, 0.45, 0.45], lum = Math.max(0.08, (ha[0] + ha[1] + ha[2]) / 3);
    mat.color.setRGB(...[0, 1, 2].map((a) => Math.min(3, hr[a] / lum)));
  }
  if (worn.eyes) {
    const ek = nearest(MH_EYES, rgbOf(L.eyes ?? 0x3b2a1a));
    if (st.eyeTex !== ek) {
      st.eyeTex = ek;
      st.pieces.eyes.mesh.material = new THREE.MeshStandardMaterial({ map: tex(MH_TEX[ek].d), roughness: 0.08, skinning: true });
    }
  }
}

// called by applyLook (05-player.js) for every person, after their own look is applied
export function baseLook(rig) {
  if (!RIGS.has(rig)) RIGS.add(rig);
  if (!rig.base || !rig.base.shown) rig._armX0 = Math.abs(rig.armR.position.x);   // where applyLook put the shoulders (given back when BASE is off)
  if (ON || rig.base) refresh(rig);
}
// Settings > Graphics > Character model: BASE on or off for everyone on foot
export function setBaseBodies(on) {
  if (on === ON) return;
  ON = on;
  if (on && !body) loadBody();
  for (const rig of RIGS) {
    if (!rig.g.parent) { RIGS.delete(rig); continue; }
    refresh(rig);
  }
}
export function baseBodiesOn() { return ON; }
// the body data, and with a rig everything its look wears, loaded and shown (the checks wait on it)
export async function baseReady(rig) {
  await loadBody();
  if (!rig) return;
  const o = mhLook(rig.look || {}), ps = [];
  for (const [slot, id] of Object.entries(wantOf(o))) {
    const it = id && id !== "none" ? ITEM[slot + ":" + id] : null;
    if (!it) continue;
    loadItem(it);
    const p = body.items.get(it.file);
    if (p && p.then) ps.push(p);
  }
  await Promise.all(ps);
  refresh(rig);
}
export const _test = { mhLook, ITEM, shape: (o) => shape(o), body: () => body, fitPoints, wantOf, bodyGeo: (s) => bodyGeo(s, [], "") };
