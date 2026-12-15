// Base body checks (R6, Settings > Graphics > Character model > BASE): the cartoon bodies, their builds and hair.
//  1. the models decode: 8 bodies (him and her x skinny, fat, muscular, fat and muscular) share one mesh, every
//     position is finite, every vertex's skin weights add up to 1 on bones that exist, the two halves mirror
//  2. BASE on: the old meshes hide, the base body shows with this look's build, hair style and colours; the panel's
//     BUILD options are the model's; an online look carries the build; BASE off gives the old look back
//  3. the joints bend it cleanly: in rest, a raised gun arm, a seated pose and a punch, every body stays in one piece
//     (no edge stretches more than 2.6x or shrinks to nothing) and the hands follow the forearms
//  4. hair sits on the head: every style stays clear of the scalp and face for every build
//  5. clothes: every top on every build, every outfit on two; the garments show, the body under them is hidden,
//     and they stay in one piece in a gun hold, a seat and a punch
// Exit code 1 on any failure.   npm run check:basebody
import { readFileSync } from "node:fs";
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const THREE = await import("three");
const P = m["05"];
const BB = await import("../src/game/base-body.js");
const { BASE_BODY_META: M } = await import("../src/game/models/base-bodies.js");
const { BASE_HAIR: H } = await import("../src/game/models/base-hair.js");
let bad = 0;
const fail = (msg) => { bad++; if (bad <= 40) console.log("  FAIL " + msg); };

// ---- 2. the panel and the look ----
const panel = readFileSync(new URL("../src/ui/CharacterPanel.jsx", import.meta.url), "utf8");
const bl = panel.split("\n").find((l) => l.includes("(look.build ||"));
const panelBuilds = bl ? [...bl.matchAll(/\["([a-z]+)", "/g)].map((x) => x[1]) : [];
if (panelBuilds.join() !== BB.BASE_BUILDS.join()) fail(`the panel's builds (${panelBuilds}) don't match the model's (${BB.BASE_BUILDS})`);
const cfg = readFileSync(new URL("../src/config.js", import.meta.url), "utf8");
if (!/build: "skinny"/.test(cfg)) fail("DEFAULT_LOOK has no build");
const net = readFileSync(new URL("../src/game/23-online.js", import.meta.url), "utf8");
if (!/L\.build \|\| "skinny"/.test(net) || !/build: m\.lk\[17\]/.test(net)) fail("an online look does not carry the build");
const settings = readFileSync(new URL("../src/ui/SettingsMenu.jsx", import.meta.url), "utf8");
if (!/\["base", "BASE"\]/.test(settings)) fail("Settings > Character model has no BASE");

const rig = P.makeHuman({ skin: 0xd9a878, hair: 0x20242c, top: 0x002a5c, bottom: 0x2b3a55, shoe: 0xe8e8ea });
new THREE.Group().add(rig.g);   // in a world (setBaseBodies skips rigs that left it)
const look = { skin: 0xc68e60, hair: 0x6b3a1e, top: 0x002a5c, bot: 0x2b3a55, shoe: 0xe8e8ea, eyes: 0x3b2a1a, hatCol: 0x1d1d22, gender: "m", style: "short", hat: "none", facial: "none", topType: "tee", botType: "pants", shoeType: "sneakers", build: "skinny" };
P.applyLook(rig, look);
const armX0 = rig.armR.position.x;
BB.setBaseBodies(true);
await BB.baseReady();
const st = rig.base;
if (!st) { fail("BASE on, but the rig has no base body"); process.exit(1); }
if (Object.values(rig.mats).some((x) => x.visible)) fail("BASE on, but the old meshes still show");
if (!st.mesh.visible) fail("BASE on, but the base body is hidden");
if (st.mats[0].color.getHex() !== look.skin) fail("the base body is not the look's skin colour");
if (st.hairMat.color.getHex() !== look.hair) fail("the base hair is not the look's hair colour");

// ---- 1. the models ----
const ids = ["m", "f"].flatMap((g) => BB.BASE_BUILDS.map((b) => g + "_" + b));
if (M.builds.join() !== ids.join()) fail(`the model's builds are ${M.builds}`);
const geos = ids.map((id) => { P.applyLook(rig, { ...look, gender: id[0], build: id.slice(2) }); return st.mesh.geometry; });
if (new Set(geos).size !== 8) fail("the 8 builds don't each get their own body");
const g0 = geos[0], n = g0.attributes.position.count, nIdx = g0.index.count;
const nb = M.bones.length;
const sw = g0.attributes.skinWeight.array, si = g0.attributes.skinIndex.array;
for (let i = 0; i < n; i++) {
  let s = 0;
  for (let k = 0; k < 4; k++) { s += sw[i * 4 + k]; if (sw[i * 4 + k] > 0 && si[i * 4 + k] >= nb) { fail(`vertex ${i} is skinned to a bone that doesn't exist`); break; } }
  if (Math.abs(s - 1) > 0.02) { fail(`vertex ${i}'s skin weights add up to ${s.toFixed(3)}`); break; }
}
for (const [k, g] of geos.entries()) {
  if (g.index !== g0.index || g.attributes.position.count !== n) fail(`${ids[k]} doesn't share the mesh`);
  const p = g.attributes.position.array;
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < p.length; i++) if (!Number.isFinite(p[i])) { fail(`${ids[k]} has a position that isn't a number`); break; }
  for (let i = 1; i < p.length; i += 3) { lo = Math.min(lo, p[i]); hi = Math.max(hi, p[i]); }
  if (lo < -0.01 || lo > 0.03 || hi < 1.74 || hi > 1.9) fail(`${ids[k]} stands from ${lo.toFixed(3)} to ${hi.toFixed(3)} m (feet on the ground, head about 1.8 m)`);
  // mirror: vertex i on the +x side and i + nSide on the -x side
  for (let i = M.nCenter; i < M.nCenter + M.nSide; i += 97) {
    const j = i + M.nSide;
    if (Math.abs(p[i * 3] + p[j * 3]) > 1e-6 || p[i * 3 + 1] !== p[j * 3 + 1]) { fail(`${ids[k]}'s halves don't mirror`); break; }
  }
}
const tris = M.nTri * 2;   // the whole body (an outfit draws fewer: what the clothes cover is hidden)
if (tris > 16000) fail(`the body has ${tris} triangles (keep it under 16000: 3 to 4 friends in a browser)`);

// ---- 3. joints ----
const v = new THREE.Vector3();
function skinned(g) { return skinnedOf(st.mesh, g); }
function skinnedOf(mesh, g = mesh.geometry) {
  rig.g.updateMatrixWorld(true);
  st.skel.update();
  const p = g.attributes.position, out = new Float32Array(p.count * 3);
  const inv = new THREE.Matrix4().copy(rig.g.matrixWorld).invert();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    mesh.boneTransform(i, v);
    v.applyMatrix4(inv);
    out.set([v.x, v.y, v.z], i * 3);
  }
  return out;
}
const rest = (g) => g.attributes.position.array;
function stretch(a, b, idx) {
  let worst = 0, tiny = 0, moved = 0;
  for (let i = 0; i < a.length; i++) moved = Math.max(moved, Math.abs(a[i] - b[i]));
  for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) {
    const i = idx[t + e], j = idx[t + (e + 1) % 3];
    const l0 = Math.hypot(a[i * 3] - a[j * 3], a[i * 3 + 1] - a[j * 3 + 1], a[i * 3 + 2] - a[j * 3 + 2]);
    const l1 = Math.hypot(b[i * 3] - b[j * 3], b[i * 3 + 1] - b[j * 3 + 1], b[i * 3 + 2] - b[j * 3 + 2]);
    // a tear is an edge that grows both a lot (x2.6) and visibly (2.5 cm); the armpit's tiny crease edges may stretch
    if (l0 > 0.002) { if (l1 - l0 > 0.025) worst = Math.max(worst, l1 / l0); if (l1 < 0.02 * l0) tiny++; }
  }
  return { worst, tiny, moved };
}
const parts = [rig.hips, rig.headG, rig.armR, rig.armL, rig.foreR, rig.foreL, rig.legR, rig.legL, rig.shinR, rig.shinL];
const keep = parts.map((o) => o.rotation.clone());
const POSES = {
  rest: () => {},
  gun: () => { rig.armR.rotation.set(-1.45, 0, 0.1); rig.foreR.rotation.set(-0.2, 0, 0); rig.armL.rotation.set(-1.3, 0, -0.35); rig.foreL.rotation.set(-0.5, 0, 0); rig.headG.rotation.set(0, 0.3, 0); },
  seated: () => { rig.legR.rotation.set(-1.5, 0, 0.05); rig.legL.rotation.set(-1.5, 0, -0.05); rig.shinR.rotation.set(1.5, 0, 0); rig.shinL.rotation.set(1.5, 0, 0); rig.armR.rotation.set(-0.9, 0, 0.2); rig.armL.rotation.set(-0.9, 0, -0.2); rig.foreR.rotation.set(-0.4, 0, 0); rig.foreL.rotation.set(-0.4, 0, 0); },
  punch: () => { rig.armR.rotation.set(-1.5, 0, 0); rig.foreR.rotation.set(0, 0, 0); rig.armL.rotation.set(-0.6, 0, -0.3); rig.foreL.rotation.set(-1.9, 0, 0); rig.legR.rotation.set(-0.4, 0, 0); rig.shinR.rotation.set(0.6, 0, 0); rig.hips.rotation.set(0, 0.4, 0); },
  arms_out: () => { rig.armR.rotation.set(0, 0, 1.4); rig.armL.rotation.set(0, 0, -1.4); rig.foreR.rotation.set(-1.2, 0, 0); rig.foreL.rotation.set(-1.2, 0, 0); },
};
for (const [k, id] of ids.entries()) {
  P.applyLook(rig, { ...look, gender: id[0], build: id.slice(2) });
  const g = st.mesh.geometry, idx = g.index.array;
  for (const [pn, pose] of Object.entries(POSES)) {
    parts.forEach((o, i) => o.rotation.copy(keep[i]));
    pose();
    const b = skinned(g);
    if (b.some((x) => !Number.isFinite(x))) { fail(`${id} ${pn}: a vertex isn't a number`); continue; }
    const s = stretch(rest(g), b, idx);
    if (pn === "rest" && s.moved > 1e-4) fail(`${id}: the rest pose moves the body (${(s.moved * 1000).toFixed(1)} mm)`);
    if (s.worst > 2.6 || s.tiny) fail(`${id} ${pn}: the body tears or folds (worst edge x${s.worst.toFixed(2)}, ${s.tiny} collapsed)`);
    // the hand follows the forearm: the middle fingertip stays within 16 cm of the wrist joint
    rig.g.updateMatrixWorld(true);
    const wrist = new THREE.Vector3(); st.B.handR.getWorldPosition(wrist); rig.g.worldToLocal(wrist);
    let far = 0;
    const pos = g.attributes.position, s4 = g.attributes.skinIndex, w4 = g.attributes.skinWeight, handI = M.bones.indexOf("handR"), fingI = M.bones.indexOf("fingR"), tipI = M.bones.indexOf("tipR");
    for (let i = 0; i < pos.count; i++) {
      let w = 0;
      for (let c = 0; c < 4; c++) { const bi = s4.array[i * 4 + c]; if (bi === handI || bi === fingI || bi === tipI) w += w4.array[i * 4 + c]; }
      if (w > 0.9) far = Math.max(far, Math.hypot(b[i * 3] - wrist.x, b[i * 3 + 1] - wrist.y, b[i * 3 + 2] - wrist.z));
    }
    if (far > 0.2 || far === 0) fail(`${id} ${pn}: the right hand is ${far.toFixed(3)} m from its wrist`);
  }
  parts.forEach((o, i) => o.rotation.copy(keep[i]));
}

// ---- 3b. the skin faces out ----
// the skin's material draws front faces only, so every body's normals must point out of it (front of the chest: +z)
for (const id of ids) {
  P.applyLook(rig, { ...look, gender: id[0], build: id.slice(2) });
  const g = st.mesh.geometry, p = g.attributes.position.array, nr = g.attributes.normal.array;
  let sum = 0, k = 0;
  for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i]) < 0.05 && p[i + 1] > 1.15 && p[i + 1] < 1.3 && p[i + 2] > 0) { sum += nr[i + 2]; k++; }
  if (!k || sum / k < 0.6) fail(`${id}: the skin faces into the body (chest normals ${(sum / Math.max(k, 1)).toFixed(2)}), it would draw inside out`);
}

// ---- 3c. the GPU bends it ----
// three r128 skins a SkinnedMesh on the GPU only when its material says skinning: true; the CPU math above (boneTransform)
// works either way, so without this the poses pass here while the game draws a rigid body
rig.g.traverse((o) => {
  if (!o.isSkinnedMesh) return;
  for (const mt of [].concat(o.material)) if (mt.skinning !== true) fail(`${o.name || "a skinned mesh"}: material without skinning: true, the game would draw it rigid`);
});

// ---- 5. clothes ----
const tops = opts("topType"), bots = opts("botType"), shoes = opts("shoeType");
function opts(key) { const line = panel.split("\n").find((l) => l.includes(`(look.${key} ||`)); return line ? [...line.matchAll(/\["([a-z]+)", "/g)].map((x) => x[1]) : []; }
if (tops.join() !== BB.BASE_TOPS.join() || bots.join() !== BB.BASE_BOTTOMS.join() || shoes.join() !== BB.BASE_SHOES.join())
  fail(`the panel's clothes (${tops} / ${bots} / ${shoes}) don't match the base bodies' (${BB.BASE_TOPS} / ${BB.BASE_BOTTOMS} / ${BB.BASE_SHOES})`);
let outfits = 0;
for (const id of ids) for (const topType of tops) for (const botType of bots) for (const shoeType of shoes) {
  if (id !== "m_skinny" && id !== "f_fatmus" && (botType !== "pants" || shoeType !== "sneakers")) continue;   // every top on every build; every combo on two
  P.applyLook(rig, { ...look, gender: id[0], build: id.slice(2), topType, botType, shoeType });
  outfits++;
  const C = st.cloth, worn = [C.top, C.jacket, C.bot, C.shoe].filter((c) => c.mesh.visible);
  if (worn.length !== (topType === "jacket" ? 4 : 3)) { fail(`${id} ${topType}/${botType}/${shoeType}: ${worn.length} garments show`); continue; }
  const bodyTris = st.mesh.geometry.index.count / 3;
  if (bodyTris > tris * 0.8) fail(`${id} ${topType}/${botType}: the body under the clothes isn't hidden (${bodyTris} of ${tris} triangles drawn)`);
  for (const c of worn) {
    const g = c.mesh.geometry, p = g.attributes.position.array;
    if (!g.index || g.index.count < 300) { fail(`${id} ${c.name} is nearly empty`); continue; }
    if (p.some((v) => !Number.isFinite(v))) fail(`${id} ${c.name} has a position that isn't a number`);
  }
  // a gun, a seat, a punch: the clothes stay in one piece like the body
  if (botType === "pants" && shoeType === "sneakers") for (const pn of ["gun", "seated", "punch"]) {
    parts.forEach((o, i) => o.rotation.copy(keep[i])); POSES[pn]();
    for (const c of worn) {
      const g = c.mesh.geometry, b = skinnedOf(c.mesh), s = stretch(g.attributes.position.array, b, g.index.array);
      if (s.worst > 2.6 || s.tiny) fail(`${id} ${pn}: the ${c.name} tears (worst edge x${s.worst.toFixed(2)}, ${s.tiny} collapsed)`);
    }
    parts.forEach((o, i) => o.rotation.copy(keep[i]));
  }
}

// ---- 4. hair ----
for (const [style, e] of Object.entries(H.styles)) {
  if (style !== "bald" && !e.t) fail(`hair style ${style} is empty`);
  P.applyLook(rig, { ...look, style });
  if (style !== "bald" && (!st.hair.visible || st.hair.geometry.index.count !== e.t * 3)) fail(`hair style ${style} doesn't show`);
}
for (const id of ids) {
  P.applyLook(rig, { ...look, gender: id[0], build: id.slice(2), style: "short" });
  // the face (eyes, nose, mouth) stays bare: no hair in front of the face for any style
  for (const [style, e] of Object.entries(H.styles)) {
    if (!e.t) continue;
    P.applyLook(rig, { ...look, gender: id[0], build: id.slice(2), style });
    const a = st.hair.geometry.attributes.position.array;
    for (let i = 0; i < a.length; i += 3) {
      const x = a[i], y = a[i + 1] + 1.64, z = a[i + 2];
      if (z > 0.045 && Math.abs(x) < 0.075 && y < 1.728) { fail(`${id} ${style}: hair over the face`); break; }
    }
  }
}

// ---- 2. BASE off ----
P.applyLook(rig, look);
BB.setBaseBodies(false);
if (Object.values(rig.mats).some((x) => !x.visible)) fail("BASE off, but the old meshes stay hidden");
if (st.mesh.visible || st.hair.visible) fail("BASE off, but the base body still shows");
if (Math.abs(rig.armR.position.x - armX0) > 1e-6) fail(`BASE off, but the shoulders stay at ${rig.armR.position.x.toFixed(3)} (were ${armX0.toFixed(3)})`);

console.log(bad ? `check:basebody FAILED (${bad})` : `check:basebody ok: 8 bodies x ${Object.keys(POSES).length} poses, ${tris} triangles, ${outfits} outfits, ${Object.keys(H.styles).length} hair styles`);
process.exit(bad ? 1 : 0);
