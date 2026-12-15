// Cartoon base bodies (R6): Settings > Graphics > Character model > BASE. One skinned mesh shared by 8 bodies (him and
// her; skinny, fat, muscular, fat and muscular), made by tools/blender/base_bodies.py, with hair from base_hair.py.
// The mesh is skinned to the rig's own joints (makeHuman in 05-player.js: hips, head, arms, forearms, legs, shins),
// so every pose, seat, punch and gun hold bends it the same way; this file adds the joints the rig lacks (hands,
// fingers, finger tips, thumbs, feet) and half-turn helpers at the neck, shoulders, elbows, hips and knees so joints
// bend without pinching. The old meshes stay on the rig, hidden through their materials, so switching back is instant.
// The models load only when BASE is first picked (their own chunk), so the game loads as before.
import * as THREE from "three";

let ON = false, models = null, loading = null;
const RIGS = new Set();
const BUILD_IDS = ["skinny", "fat", "muscular", "fatmus"];
export const BASE_BUILDS = BUILD_IDS;

function loadModels() {
  if (!loading) loading = Promise.all([import("./models/base-bodies.js"), import("./models/base-hair.js")]).then(([b, h]) => {
    models = decode(b.BASE_BODY_META, b.BASE_BODY_DATA, h.BASE_HAIR, h.BASE_HAIR_DATA);
    for (const rig of RIGS) refresh(rig);
  });
  return loading;
}
function bytes(b64) {
  const s = typeof atob === "function" ? atob(b64) : Buffer.from(b64, "base64").toString("binary");
  const u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u.buffer;
}

// ---------------------------------------------------------------- decoding (once): 8 geometries sharing their index and skin
function decode(M, data, HM, hdata) {
  const buf = bytes(data), nc = M.nCenter, ns = M.nSide, nh = nc + ns, n = nc + 2 * ns;
  const mirror = (i) => (i < nc ? i : i + ns);
  const T = new Uint16Array(buf, M.offsets.tri, M.nTri * 3);
  const index = new Uint32Array(M.nTri * 6);
  // the stored triangles wind inwards, so this half takes them reversed (faces point out of the body, which the
  // skin's front-side material and the clothes, pushed out along the normals, need); the mirror half keeps the order
  for (let t = 0; t < M.nTri; t++) {
    const o = t * 3, m = M.nTri * 3 + t * 3;
    index[o] = T[o]; index[o + 1] = T[o + 2]; index[o + 2] = T[o + 1];
    index[m] = mirror(T[o]); index[m + 1] = mirror(T[o + 1]); index[m + 2] = mirror(T[o + 2]);
  }
  // groups: each half's skin, briefs and band top
  const groups = [];
  for (const h of [0, 1]) {
    let s = h * M.nTri * 3;
    groups.push([s, M.skin * 3, 0]); s += M.skin * 3;
    groups.push([s, M.brief * 3, 1]); s += M.brief * 3;
    groups.push([s, M.top * 3, 2]);
  }
  const bi = new Uint8Array(buf, M.offsets.bone, nh * 4), bw = new Uint8Array(buf, M.offsets.weight, nh * 4);
  const ao = new Uint8Array(buf, M.offsets.ao, nh);
  const skinIndex = new Uint16Array(n * 4), skinWeight = new Float32Array(n * 4), col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const h = i < nh ? i : i - ns, m = i >= nh;
    for (let k = 0; k < 4; k++) {
      skinIndex[i * 4 + k] = m ? M.mirrorBone[bi[h * 4 + k]] : bi[h * 4 + k];
      skinWeight[i * 4 + k] = bw[h * 4 + k] / 255;
    }
    const a = ao[h] / 255;
    col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = a;
  }
  const attrIndex = new THREE.BufferAttribute(index, 1);
  const attrSI = new THREE.Uint16BufferAttribute(skinIndex, 4), attrSW = new THREE.BufferAttribute(skinWeight, 4), attrC = new THREE.BufferAttribute(col, 3);
  const geos = {};
  M.builds.forEach((id, b) => {
    const P = new Int16Array(buf, M.offsets["pos" + b], nh * 3), pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const h = i < nh ? i : i - ns, sx = i >= nh ? -1 : 1;
      pos[i * 3] = sx * P[h * 3] * M.q; pos[i * 3 + 1] = P[h * 3 + 1] * M.q; pos[i * 3 + 2] = P[h * 3 + 2] * M.q;
    }
    const g = new THREE.BufferGeometry();
    g.setIndex(attrIndex);
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("skinIndex", attrSI); g.setAttribute("skinWeight", attrSW); g.setAttribute("color", attrC);
    for (const [s, c, m] of groups) g.addGroup(s, c, m);
    g.computeVertexNormals();
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.35);
    geos[id] = g;
  });
  // clothes: each garment is a set of the body's triangles pushed out along the normal (thickness per vertex)
  const gbits = new Uint32Array(buf, M.offsets.garment, M.nTri);
  const garments = {};
  (M.garments || []).forEach((name, gi) => {
    if (name === "sole") return;
    const th = new Uint8Array(buf, M.offsets["th_" + name], nh), t = new Float32Array(n);
    for (let i = 0; i < n; i++) t[i] = th[i < nh ? i : i - ns] * M.thQ;
    garments[name] = { bit: 1 << gi, t };
  });
  const soleBit = 1 << (M.garments || []).indexOf("sole");
  // per full triangle (half, then mirrored) the garment bits
  const fullBits = new Uint32Array(M.nTri * 2);
  fullBits.set(gbits); fullBits.set(gbits, M.nTri);
  // hair: rigid on the head, positions relative to its pivot
  const hbuf = bytes(hdata), hair = {};
  for (const [st, e] of Object.entries(HM.styles)) {
    if (!e.t) { hair[st] = null; continue; }
    let o = e.off;
    const p = new Int16Array(hbuf, o, e.n * 3); o += e.n * 6;
    const nr = new Int8Array(hbuf, o, e.n * 3); o += e.n * 3;
    const sh = new Uint8Array(hbuf, o, e.n); o += e.n; o += (4 - (o % 4)) % 4;
    const ix = new Uint16Array(hbuf, o, e.t * 3);
    const pos = new Float32Array(e.n * 3), nor = new Float32Array(e.n * 3), c = new Float32Array(e.n * 3);
    for (let i = 0; i < e.n * 3; i++) { pos[i] = p[i] * HM.q; nor[i] = nr[i] / 127; }
    for (let i = 0; i < e.n; i++) c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = 0.35 + 0.65 * (sh[i] / 255);
    const g = new THREE.BufferGeometry();
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(ix), 1));
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    g.setAttribute("color", new THREE.BufferAttribute(c, 3));
    g.computeBoundingSphere();
    hair[st] = g;
  }
  return { M, geos, hair, eyeGeo: new THREE.SphereGeometry(1, 12, 8), index, groups, fullBits, garments, soleBit, n, cloth: {}, bodyIdx: {}, skinIndex, skinWeight };
}

// ---------------------------------------------------------------- clothes
// A garment's triangles (from the body's index), the rim where it ends (a band from the cloth back to the skin, or a
// standing collar at the neck), and its skin weights; positions per build: the body's, pushed out along its normals.
const COLLARS = new Set(["polo", "shirt", "jacket"]);
function garmentMesh(name) {
  const C = models.cloth;
  if (C[name]) return C[name];
  const { index, fullBits, garments, soleBit, n, skinIndex, skinWeight, geos } = models;
  const G = garments[name], tris = [], sole = [];
  for (let t = 0; t < fullBits.length; t++) if (fullBits[t] & G.bit) (fullBits[t] & soleBit ? sole : tris).push(t);
  const all = tris.concat(sole);
  // boundary edges: used by one triangle of the garment
  const cnt = new Map(), key = (a, b) => (a < b ? a * 1e6 + b : b * 1e6 + a);
  for (const t of all) for (let e = 0; e < 3; e++) { const k = key(index[t * 3 + e], index[t * 3 + (e + 1) % 3]); cnt.set(k, (cnt.get(k) || 0) + 1); }
  const rim = [];   // [a, b] in winding order
  for (const t of all) for (let e = 0; e < 3; e++) { const a = index[t * 3 + e], b = index[t * 3 + (e + 1) % 3]; if (cnt.get(key(a, b)) === 1) rim.push([a, b]); }
  const rest = geos.m_skinny.attributes.position.array;
  const extra = new Map(), src = [], kind = [];   // rim vertex -> its body vertex and kind (0 skin band, 1 collar)
  const rimV = (v, k) => { const kk = v * 2 + k; if (!extra.has(kk)) { extra.set(kk, n + src.length); src.push(v); kind.push(k); } return extra.get(kk); };
  const idx = [];
  for (const t of tris) idx.push(index[t * 3], index[t * 3 + 1], index[t * 3 + 2]);
  const nMain = idx.length;
  for (const t of sole) idx.push(index[t * 3], index[t * 3 + 1], index[t * 3 + 2]);
  const nSole = idx.length - nMain;
  for (const [a, b] of rim) {
    const neck = COLLARS.has(name) && rest[a * 3 + 1] > 1.44 && rest[b * 3 + 1] > 1.44 && Math.abs(rest[a * 3]) < 0.15;
    const k = neck ? 1 : 0, a2 = rimV(a, k), b2 = rimV(b, k);
    idx.push(b, a, a2, b, a2, b2);
  }
  const N = n + src.length;
  const si = new Uint16Array(N * 4), sw = new Float32Array(N * 4);
  si.set(skinIndex.subarray(0, n * 4)); sw.set(skinWeight.subarray(0, n * 4));
  src.forEach((v, i) => { si.set(skinIndex.subarray(v * 4, v * 4 + 4), (n + i) * 4); sw.set(skinWeight.subarray(v * 4, v * 4 + 4), (n + i) * 4); });
  const g = {
    idx: new THREE.BufferAttribute(N > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), 1),
    si: new THREE.Uint16BufferAttribute(si, 4), sw: new THREE.BufferAttribute(sw, 4),
    src, kind, N, nMain, nSole, t: G.t, byBuild: {},
  };
  return (C[name] = g);
}
function garmentGeo(name, id) {
  const g = garmentMesh(name);
  if (g.byBuild[id]) return g.byBuild[id];
  const body = models.geos[id], P = body.attributes.position.array, Nn = body.attributes.normal.array, n = models.n, t = g.t;
  const pos = new Float32Array(g.N * 3);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) pos[i * 3 + c] = P[i * 3 + c] + Nn[i * 3 + c] * t[i];
  g.src.forEach((v, i) => {
    const o = (n + i) * 3, up = g.kind[i] ? 0.024 : 0, out = g.kind[i] ? t[v] + 0.007 : 0.0008;
    for (let c = 0; c < 3; c++) pos[o + c] = P[v * 3 + c] + Nn[v * 3 + c] * out + (c === 1 ? up : 0);
  });
  const geo = new THREE.BufferGeometry();
  geo.setIndex(g.idx);
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("skinIndex", g.si); geo.setAttribute("skinWeight", g.sw);
  geo.addGroup(0, g.nMain, 0); geo.addGroup(g.nMain, g.nSole, 1); geo.addGroup(g.nMain + g.nSole, g.idx.count - g.nMain - g.nSole, 0);
  geo.computeVertexNormals();
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.35);
  return (g.byBuild[id] = geo);
}
// the body's triangles that no worn garment covers (cached per outfit), in the body's own groups
function bodyIndex(worn) {
  const key = worn.join("|");
  if (models.bodyIdx[key]) return models.bodyIdx[key];
  const { index, groups, fullBits, garments } = models;
  let mask = 0;
  for (const w of worn) mask |= garments[w].bit;
  const out = [], gr = [];
  for (const [s, c, m] of groups) {
    const start = out.length;
    for (let i = s; i < s + c; i += 3) if (!(fullBits[i / 3] & mask)) out.push(index[i], index[i + 1], index[i + 2]);
    gr.push([start, out.length - start, m]);
  }
  return (models.bodyIdx[key] = { idx: new THREE.BufferAttribute(new Uint32Array(out), 1), groups: gr });
}
// the body for this build and outfit: the build's vertices, the outfit's triangles (shared by everyone wearing it)
function bodyGeo(id, worn) {
  const key = id + "|" + worn.join("|"), C = models.bodyGeos || (models.bodyGeos = {});
  if (C[key]) return C[key];
  const src = models.geos[id], B = bodyIndex(worn), g = new THREE.BufferGeometry();
  for (const k of Object.keys(src.attributes)) g.setAttribute(k, src.attributes[k]);
  g.setIndex(B.idx);
  for (const [s0, c, m] of B.groups) g.addGroup(s0, c, m);
  g.boundingSphere = src.boundingSphere;
  return (C[key] = g);
}
export const BASE_TOPS = ["tee", "polo", "shirt", "long", "tank", "hoodie", "jacket"];
export const BASE_BOTTOMS = ["pants", "joggers", "shorts"];
export const BASE_SHOES = ["sneakers", "boots"];
function outfit(L) {
  const top = BASE_TOPS.includes(L.topType) ? L.topType : "tee";
  const bot = BASE_BOTTOMS.includes(L.botType) ? L.botType : "pants";
  const shoe = BASE_SHOES.includes(L.shoeType) ? L.shoeType : "sneakers";
  return top === "jacket" ? { top: "tee", jacket: "jacket", bot, shoe } : { top, jacket: null, bot, shoe };
}

// ---------------------------------------------------------------- per rig
const _q = new THREE.Quaternion(), _q0 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _one = new THREE.Vector3(1, 1, 1);
function joints(M, id) {
  // rest positions (rig space) of every bone for this build, +x side; the rig's own joints sit where makeHuman puts them
  const ax = M.armX[id], sc = M.handScale[id[0]];
  const W = 0.94 + 0.5 - 0.27 - 0.2;
  return {
    hips: [0, 0.94, 0], head: [0, 1.64, 0], neckH: [0, 1.64, 0],
    armR: [ax, 1.44, 0], shR: [ax, 1.44, 0], foreR: [ax, 1.17, 0], elR: [ax, 1.17, 0], handR: [ax, W, 0],
    fingR: [ax - 0.001 * sc, W - 0.083 * sc, 0], tipR: [ax - 0.01 * sc, W - 0.111 * sc, 0], thumbR: [ax - 0.008 * sc, W - 0.022 * sc, 0.024 * sc],
    legR: [0.13, 0.89, 0], hipR: [0.13, 0.89, 0], shinR: [0.13, 0.46, 0], knR: [0.13, 0.46, 0], footR: [0.13, 0.085, -0.012],
  };
}
function restOf(J, name) {
  if (J[name]) return J[name];
  const r = J[name.slice(0, -1) + "R"];
  return [-r[0], r[1], r[2]];
}
function build(rig) {
  const { M } = models;
  const B = {};
  const add = (name, parent, local) => { const o = new THREE.Group(); o.name = "base-" + name; o.position.fromArray(local); parent.add(o); return o; };
  for (const s of ["R", "L"]) {
    const fore = rig["fore" + s], shin = rig["shin" + s];
    B["hand" + s] = add("hand" + s, fore, [0, -0.2, 0]);
    B["fing" + s] = add("fing" + s, B["hand" + s], [0, 0, 0]);
    B["tip" + s] = add("tip" + s, B["fing" + s], [0, 0, 0]);
    B["thumb" + s] = add("thumb" + s, B["hand" + s], [0, 0, 0]);
    B["foot" + s] = add("foot" + s, shin, [0, 0.085 - 0.46, -0.012]);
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
  const bones = M.bones.map((n) => named[n] || B[n]);
  const inv = M.bones.map(() => new THREE.Matrix4());
  const skel = new THREE.Skeleton(bones, inv);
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
  const mats = [
    new THREE.MeshStandardMaterial({ color: 0xd9a878, roughness: 0.72, vertexColors: true, skinning: true }),
    new THREE.MeshStandardMaterial({ color: 0x1d2130, roughness: 0.9, vertexColors: true, skinning: true }),
  ];
  const mesh = new THREE.SkinnedMesh(models.geos.m_skinny, [mats[0], mats[1], mats[1]]);
  mesh.name = "base-body"; mesh.castShadow = true; mesh.userData.baseBody = true;
  mesh.bind(skel, new THREE.Matrix4());
  rig.g.add(mesh);
  // clothes: top, jacket, bottoms, shoes (sole is the shoes' second material); each on the body's skeleton
  const cm = (r) => new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: r, side: THREE.DoubleSide, skinning: true });
  const cloth = {};
  for (const [slot, r] of [["top", 0.85], ["jacket", 0.7], ["bot", 0.9], ["shoe", 0.6]]) {
    const mats = [cm(r), cm(0.8)];
    const m = new THREE.SkinnedMesh(new THREE.BufferGeometry(), mats);
    m.name = "base-" + slot; m.castShadow = true; m.visible = false;
    m.bind(skel, new THREE.Matrix4());
    rig.g.add(m);
    cloth[slot] = { mesh: m, mats, name: null };
  }
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x20242c, roughness: 0.55, vertexColors: true });
  const hair = new THREE.Mesh(models.hair.short || new THREE.BufferGeometry(), hairMat);
  hair.castShadow = true; hair.name = "base-hair";
  rig.headG.add(hair);
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1a1410, roughness: 0.3 });
  const eyes = [1, -1].map((s) => {
    const e = new THREE.Mesh(models.eyeGeo, eyeMat);
    e.scale.set(0.0105, 0.0135, 0.006);
    e.position.set(s * M.eyes.x, M.eyes.y - 1.64, M.eyes.z);
    rig.headG.add(e);
    return e;
  });
  return { mesh, skel, B, mats, hair, hairMat, eyes, eyeMat, cloth, id: null, worn: null, grip: { R: -1, L: -1 } };
}

// fingers close round a grip when the arm is raised forward (a gun, a steering wheel), relaxed otherwise;
// setBaseGrip overrides it (-1 gives it back)
function grip(rig, B) {
  const st = rig.base;
  for (const s of ["R", "L"]) {
    const arm = rig["arm" + s];
    let a = st.grip[s] >= 0 ? st.grip[s] : THREE.MathUtils.clamp((-arm.rotation.x - 0.5) / 0.6, 0, 1);
    const sg = s === "R" ? -1 : 1;
    B["fing" + s].rotation.z = sg * 1.15 * a;   // the model's own soft curl is the rest
    B["tip" + s].rotation.z = sg * 1.2 * a;
    B["thumb" + s].rotation.set(0.1 * a, 0, sg * 0.2 * a);   // the thumb lies along the palm: it only closes a little
  }
}
export function setBaseGrip(rig, side, amt) { if (rig.base) rig.base.grip[side] = amt; }

function refresh(rig) {
  const L = rig.look || {};
  const on = ON && !!models;
  // the old meshes hide through their materials (every part of the old look uses the rig's own materials)
  for (const m of Object.values(rig.mats)) m.visible = !on;
  if (rig.label) rig.label.visible = !on;
  if (!on) { if (rig.base) {
    if (rig._armX0 != null) { rig.armL.position.x = -rig._armX0; rig.armR.position.x = rig._armX0; } rig.base.mesh.visible = rig.base.hair.visible = false; for (const e of rig.base.eyes) e.visible = false;
    for (const c of Object.values(rig.base.cloth)) c.mesh.visible = false; }
    return; }
  if (!rig.base) rig.base = build(rig);
  const st = rig.base, M = models.M;
  const g = L.gender === "f" ? "f" : "m", b = BUILD_IDS.includes(L.build) ? L.build : "skinny", id = g + "_" + b;
  if (st.id !== id) {
    st.id = id;
    st.mesh.geometry = models.geos[id];
    st.mesh.material[2] = g === "f" ? st.mats[1] : st.mats[0];   // her band top
    const J = joints(M, id);
    M.bones.forEach((n, i) => { const p = restOf(J, n); st.skel.boneInverses[i].makeTranslation(-p[0], -p[1], -p[2]); });
    const B = st.B;
    for (const s of ["R", "L"]) {   // the new joints' rest places for this build
      const sx = s === "R" ? 1 : -1, w = J.handR;
      const loc = (n) => { const p = J[n + "R"]; return [sx * (p[0] - w[0]), p[1] - w[1], p[2] - w[2]]; };
      B["fing" + s].position.fromArray(loc("fing"));
      const f = J.fingR, t = J.tipR;
      B["tip" + s].position.set(sx * (t[0] - f[0]), t[1] - f[1], t[2] - f[2]);
      B["thumb" + s].position.fromArray(loc("thumb"));
    }
  }
  // the shoulders sit where this build's mesh has them (gun-hold.js reads the arms' x live)
  rig.armL.position.x = -M.armX[id]; rig.armR.position.x = M.armX[id];
  // the outfit: the garments' meshes for this build, and the body without the triangles they cover
  const O = outfit(L), wornKey = id + "|" + O.top + "|" + O.jacket + "|" + O.bot + "|" + O.shoe;
  if (st.worn !== wornKey) {
    st.worn = wornKey;
    const worn = [O.top, O.jacket, O.bot, O.shoe].filter(Boolean);
    st.mesh.geometry = bodyGeo(id, worn);
    for (const [slot, name] of [["top", O.top], ["jacket", O.jacket], ["bot", O.bot], ["shoe", O.shoe]]) {
      const c = st.cloth[slot];
      c.name = name; c.mesh.visible = !!name;
      if (name) c.mesh.geometry = garmentGeo(name, id);
    }
  }
  for (const c of Object.values(st.cloth)) c.mesh.visible = !!c.name;
  st.cloth.top.mats[0].color.setHex(L.top ?? 0x002a5c);
  st.cloth.jacket.mats[0].color.setHex(L.jacket ?? 0x1d1d22);
  st.cloth.bot.mats[0].color.setHex(L.bot ?? 0x2b3a55);
  st.cloth.shoe.mats[0].color.setHex(L.shoe ?? 0xe8e8ea);
  st.cloth.shoe.mats[1].color.setHex(O.shoe === "boots" ? 0x2a2420 : 0xf4f4f2);
  st.mesh.visible = true; for (const e of st.eyes) e.visible = true;
  st.mats[0].color.setHex(L.skin ?? 0xd9a878);
  st.mats[1].color.setHex(L.bot ?? 0x1d2130);
  st.eyeMat.color.setHex(L.eyes ?? 0x1a1410);
  st.hairMat.color.setHex(L.hair ?? 0x20242c);
  const hg = models.hair[L.style] !== undefined ? models.hair[L.style] : models.hair.short;
  st.hair.visible = !!hg; if (hg) st.hair.geometry = hg;
}

// called by applyLook (05-player.js) for every person, after their own look is applied
export function baseLook(rig) {
  if (!RIGS.has(rig)) RIGS.add(rig);
  rig._armX0 = Math.abs(rig.armR.position.x);   // where applyLook put the shoulders (given back when BASE is off)
  if (ON || rig.base) refresh(rig);
}
// Settings > Graphics > Character model: BASE on or off for everyone on foot
export function setBaseBodies(on) {
  if (on === ON) return;
  ON = on;
  if (on && !models) loadModels();
  for (const rig of RIGS) {
    if (!rig.g.parent) { RIGS.delete(rig); continue; }
    refresh(rig);
  }
}
export function baseBodiesOn() { return ON; }
export function baseReady() { return loadModels(); }
