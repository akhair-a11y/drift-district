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
  return { M, geos, hair, eyeGeo: new THREE.SphereGeometry(1, 12, 8) };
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
  return { mesh, skel, B, mats, hair, hairMat, eyes, eyeMat, id: null, grip: { R: -1, L: -1 } };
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
    if (rig._armX0 != null) { rig.armL.position.x = -rig._armX0; rig.armR.position.x = rig._armX0; } rig.base.mesh.visible = rig.base.hair.visible = false; for (const e of rig.base.eyes) e.visible = false; }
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
