// Base body checks (Settings > Graphics > Character model > BASE): the free MakeHuman body with Sims-style sliders,
// and the free fitted hair, outfits, shoes and accessories on it.
//  1. the body decodes: every point is a number, every skin weight set adds up to 1 on bones that exist, the body
//     stands on the ground about 1.8 m tall, and a dressed person stays inside the triangle budget
//  2. the sliders shape it: muscle and fat widen the body, chest (her), hips and butt push out where they should, and
//     the old builds still map onto the sliders
//  3. BASE on: the old meshes hide, the base body and every worn piece show; the panel lists every slot the model
//     has; an online look carries the picks; BASE off gives the old look back
//  4. the joints bend it cleanly: rest, a gun hold, a seat, a punch and arms out, at the slider corners, the body and
//     its outfit stay in one piece and the hand follows the forearm
//  5. every piece fits: on the thinnest and heaviest bodies of both genders, every piece is all numbers and sits on
//     the body (hats and hair on the head, shoes at the feet), outfits and shoes hide the body under them
//  6. the skin faces out
// Exit code 1 on any failure.   npm run check:basebody
import { readFileSync } from "node:fs";
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const THREE = await import("three");
const P = m["05"];
const BB = await import("../src/game/base-body.js");
const { MH_BODY: M, MH_ITEMS } = await import("../src/game/models/mh-meta.js");
let bad = 0;
const fail = (msg) => { bad++; if (bad <= 40) console.log("  FAIL " + msg); };
const T = BB._test;

// ---- 3a. the panel, the look and online ----
const panel = readFileSync(new URL("../src/ui/CharacterPanel.jsx", import.meta.url), "utf8");
for (const slot of BB.MH_SLOTS) if (!panel.includes(`["${slot}", "`)) fail(`the panel has no list for ${slot}`);
for (const k of ["mus", "fat", "chest", "hips", "butt"]) if (!panel.includes(`["${k}", "`)) fail(`the panel has no ${k} slider`);
const net = readFileSync(new URL("../src/game/23-online.js", import.meta.url), "utf8");
if (!/L\.mh \|\| 0\]/.test(net) || !/mh: m\.lk\[18\]/.test(net)) fail("an online look does not carry the base model picks");
if (!/JSON\.stringify\(m\.lk\)/.test(net)) fail("an online change in the picks would go unseen (the key must cover them)");
const settings = readFileSync(new URL("../src/ui/SettingsMenu.jsx", import.meta.url), "utf8");
if (!/\["base", "BASE"\]/.test(settings)) fail("Settings > Character model has no BASE");
// the old builds map onto the sliders, in order of muscle and fat
const ob = Object.fromEntries(BB.BASE_BUILDS.map((b) => [b, T.mhLook({ build: b })]));
if (!(ob.muscular.mus > ob.skinny.mus && ob.fat.fat > ob.skinny.fat && ob.fatmus.mus > 0.7 && ob.fatmus.fat > 0.7)) fail("the old builds don't map onto the sliders");
const fDef = T.mhLook({ gender: "f" });
if (!(fDef.chest > 0.6 && fDef.butt > 0.6)) fail("her default chest and butt are not raised");

// ---- 1. the body ----
await BB.baseReady();
const body = T.body();
if (body.nv !== M.nv) fail(`the body has ${body.nv} points, the data says ${M.nv}`);
const nb = M.bones.length;
{
  const si = body.attr.si.array, sw = body.attr.sw.array;
  for (let i = 0; i < sw.length / 4; i++) {
    let s = 0;
    for (let k = 0; k < 4; k++) { s += sw[i * 4 + k]; if (sw[i * 4 + k] > 0 && si[i * 4 + k] >= nb) { fail(`body point ${i} is skinned to a bone that doesn't exist`); break; } }
    if (Math.abs(s - 1) > 0.02) { fail(`body point ${i}'s skin weights add up to ${s.toFixed(3)}`); break; }
  }
}
const CORNERS = [];
for (const g of ["m", "f"]) for (const mus of [0, 1]) for (const fat of [0, 1]) CORNERS.push({ g, mus, fat, chest: g === "f" ? 1 : 0.5, hips: 1, butt: 1 });
CORNERS.push({ g: "f", mus: 0, fat: 0, chest: 0, hips: 0, butt: 0 }, { g: "m", mus: 0.5, fat: 0.5, chest: 0.5, hips: 0.5, butt: 0.5 });
const rmap = body.rmap;
for (const o of CORNERS) {
  const s = T.shape(o), id = `${o.g} mus ${o.mus} fat ${o.fat}`;
  let lo = Infinity, hi = -Infinity, nan = 0;
  for (const v of rmap) {
    for (let a = 0; a < 3; a++) if (!Number.isFinite(s.P[v * 3 + a])) nan++;
    lo = Math.min(lo, s.P[v * 3 + 1]); hi = Math.max(hi, s.P[v * 3 + 1]);
  }
  if (nan) fail(`${id}: ${nan} body points aren't numbers`);
  if (lo < -0.02 || lo > 0.03 || hi < 1.7 || hi > 1.92) fail(`${id} stands from ${lo.toFixed(3)} to ${hi.toFixed(3)} m (feet on the ground, head about 1.8 m)`);
}

// ---- 2. the sliders ----
const span = (o, y0, y1, xMax = 0.2) => {
  const s = T.shape(o);
  let w = 0, front = -1, back = 1;
  for (const v of rmap) {
    const y = s.P[v * 3 + 1], x = Math.abs(s.P[v * 3]);
    if (y > y0 && y < y1 && x < xMax) { w = Math.max(w, x); front = Math.max(front, s.P[v * 3 + 2]); back = Math.min(back, s.P[v * 3 + 2]); }
  }
  return { w, front, back };
};
for (const g of ["m", "f"]) {
  const base = { g, mus: 0.5, fat: 0.5, chest: 0.5, hips: 0.5, butt: 0.5 };
  if (!(span({ ...base, fat: 1 }, 1.0, 1.1).front > span({ ...base, fat: 0 }, 1.0, 1.1).front + 0.01)) fail(`${g}: the fat slider doesn't grow the belly`);
  // muscle reshapes rather than only widens (MakeHuman's lean, defined body against a soft one): the body must move
  const a = T.shape({ ...base, mus: 0 }).P, b = T.shape({ ...base, mus: 1 }).P;
  let moved = 0;
  for (const v of rmap) moved += Math.hypot(a[v * 3] - b[v * 3], a[v * 3 + 1] - b[v * 3 + 1], a[v * 3 + 2] - b[v * 3 + 2]);
  if (!(moved / rmap.length > 0.002)) fail(`${g}: the muscle slider hardly changes the body (${(moved / rmap.length * 1000).toFixed(1)} mm on average)`);
  if (!(span({ ...base, hips: 1 }, 0.8, 1.0, 0.3).w > span({ ...base, hips: 0 }, 0.8, 1.0, 0.3).w + 0.008)) fail(`${g}: the hips slider doesn't widen the hips`);
  if (!(span({ ...base, butt: 1 }, 0.8, 0.95, 0.12).back < span({ ...base, butt: 0 }, 0.8, 0.95, 0.12).back - 0.008)) fail(`${g}: the butt slider doesn't push the butt out`);
}
{
  const f = { g: "f", mus: 0.5, fat: 0.5, hips: 0.5, butt: 0.5 };
  if (!(span({ ...f, chest: 1 }, 1.2, 1.35).front > span({ ...f, chest: 0 }, 1.2, 1.35).front + 0.02)) fail("her chest slider doesn't grow the chest");
}

// ---- 3b. BASE on and off ----
const rig = P.makeHuman({ skin: 0xd9a878, hair: 0x20242c, top: 0x002a5c, bottom: 0x2b3a55, shoe: 0xe8e8ea });
new THREE.Group().add(rig.g);   // in a world (setBaseBodies skips rigs that left it)
const look = { skin: 0xc68e60, hair: 0x6b3a1e, top: 0x002a5c, bot: 0x2b3a55, shoe: 0xe8e8ea, eyes: 0x3b2a1a, hatCol: 0x1d1d22, gender: "m", style: "short", hat: "none", facial: "none", topType: "tee", botType: "pants", shoeType: "sneakers", build: "skinny" };
P.applyLook(rig, look);
const armX0 = rig.armR.position.x;
BB.setBaseBodies(true);
await BB.baseReady(rig);
const st = rig.base;
if (!st) { fail("BASE on, but the rig has no base body"); process.exit(1); }
if (Object.values(rig.mats).some((x) => x.visible)) fail("BASE on, but the old meshes still show");
if (!st.mesh.visible) fail("BASE on, but the base body is hidden");
for (const slot of ["hair", "outfit", "shoes", "brows", "eyes", "lashes"]) if (!st.pieces[slot].mesh.visible) fail(`BASE on, but the default ${slot} doesn't show`);
async function wear(L) { P.applyLook(rig, L); await BB.baseReady(rig); }
await wear({ ...look, hair: 0xe3c27a });
const blond = st.pieces.hair.mesh.material.color.clone();
await wear({ ...look, hair: 0x0d0d0f });
if (blond.equals(st.pieces.hair.mesh.material.color)) fail("the hair colour doesn't follow the look");
await wear({ ...look, mh: { hat: "fedora01", glasses: "punkduck_sport-sunglasses" } });
if (!st.pieces.hat.mesh.visible || !st.pieces.glasses.mesh.visible) fail("a picked hat or glasses doesn't show");
await wear({ ...look, mh: { hat: "none", hair: "none" } });
if (st.pieces.hat.mesh.visible || st.pieces.hair.mesh.visible) fail("NONE still shows a hat or hair");

// ---- 4. joints ----
const v = new THREE.Vector3();
function skinnedOf(mesh) {
  const g = mesh.geometry;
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
function stretch(a, b, idx, grow = 0.025) {
  let worst = 0, tiny = 0, moved = 0;
  for (let i = 0; i < a.length; i++) moved = Math.max(moved, Math.abs(a[i] - b[i]));
  for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) {
    const i = idx[t + e], j = idx[t + (e + 1) % 3];
    const l0 = Math.hypot(a[i * 3] - a[j * 3], a[i * 3 + 1] - a[j * 3 + 1], a[i * 3 + 2] - a[j * 3 + 2]);
    const l1 = Math.hypot(b[i * 3] - b[j * 3], b[i * 3 + 1] - b[j * 3 + 1], b[i * 3 + 2] - b[j * 3 + 2]);
    // a tear is an edge that grows both a lot (x2.6) and visibly (2.5 cm on skin, 8 cm on cloth, whose small edges at
    // the armpit and crotch stretch like the fabric does); the armpit's tiny crease edges may stretch
    if (l0 > 0.002) { if (l1 - l0 > grow) worst = Math.max(worst, l1 / l0); if (l1 < 0.02 * l0) tiny++; }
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
const handI = M.bones.indexOf("handR"), fingI = M.bones.indexOf("fingR"), tipI = M.bones.indexOf("tipR");
let maxTris = 0;
for (const o of CORNERS.slice(0, 8)) {
  const id = `${o.g} mus ${o.mus} fat ${o.fat}`;
  await wear({ ...look, gender: o.g, mh: o });
  const worn = [st.mesh, st.pieces.outfit.mesh, st.pieces.shoes.mesh].filter((x) => x.visible);
  let tris = st.mesh.geometry.index.count / 3;
  for (const x of Object.values(st.pieces)) if (x.mesh.visible) tris += x.mesh.geometry.index.count / 3;
  maxTris = Math.max(maxTris, tris);
  for (const [pn, pose] of Object.entries(POSES)) {
    parts.forEach((p, i) => p.rotation.copy(keep[i]));
    pose();
    for (const mesh of worn) {
      const g = mesh.geometry, b = skinnedOf(mesh);
      if (b.some((x) => !Number.isFinite(x))) { fail(`${id} ${pn}: a ${mesh.name} point isn't a number`); continue; }
      const s = stretch(g.attributes.position.array, b, g.index.array, mesh === st.mesh ? 0.025 : 0.08);
      if (pn === "rest" && s.moved > 1e-4) fail(`${id}: the rest pose moves the ${mesh.name} (${(s.moved * 1000).toFixed(1)} mm)`);
      if (s.worst > 2.6 || s.tiny) fail(`${id} ${pn}: the ${mesh.name} tears or folds (worst edge x${s.worst.toFixed(2)}, ${s.tiny} collapsed)`);
      if (mesh !== st.mesh) continue;
      // the hand follows the forearm: the hand's own points stay within 22 cm of the wrist joint
      rig.g.updateMatrixWorld(true);
      const wrist = new THREE.Vector3(); st.B.handR.getWorldPosition(wrist); rig.g.worldToLocal(wrist);
      const pos = g.attributes.position, s4 = g.attributes.skinIndex.array, w4 = g.attributes.skinWeight.array;
      let far = 0;
      for (let i = 0; i < pos.count; i++) {
        let w = 0;
        for (let c = 0; c < 4; c++) { const bi = s4[i * 4 + c]; if (bi === handI || bi === fingI || bi === tipI) w += w4[i * 4 + c]; }
        if (w > 0.9) far = Math.max(far, Math.hypot(b[i * 3] - wrist.x, b[i * 3 + 1] - wrist.y, b[i * 3 + 2] - wrist.z));
      }
      if (far > 0.22 || far === 0) fail(`${id} ${pn}: the right hand is ${far.toFixed(3)} m from its wrist`);
    }
  }
  parts.forEach((p, i) => p.rotation.copy(keep[i]));
}
if (maxTris > 70000) fail(`a dressed person draws ${maxTris} triangles (keep it under 70000: 3 to 4 friends in a browser)`);

// ---- 5. every piece fits ----
const TY = { int16: Int16Array, uint16: Uint16Array, uint8: Uint8Array, float32: Float32Array, uint32: Uint32Array };
const ZONE = { hat: [1.5, 2.1], hair: [0.8, 1.95], glasses: [1.55, 1.8], brows: [1.6, 1.8], lashes: [1.6, 1.75], eyes: [1.6, 1.75], ears: [1.4, 1.92], neck: [1.15, 1.68],
  shoes: [-0.03, 0.62], ankle: [0, 0.25], wrist: [0.6, 1.1], outfit: [-0.02, 1.7], bag: [0.2, 1.6] };
for (const it of MH_ITEMS) {
  const buf = readFileSync(new URL("../public/chars/p/" + it.file, import.meta.url));
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const A = (e) => new TY[e[2]](ab, e[0], e[1]);
  const d = { it, refs: A(it.off.refs), w: A(it.off.w), off: A(it.off.off) };
  if (["outfit", "shoes"].includes(it.slot) && !it.off.del) fail(`${it.slot} ${it.id} hides no body under it (the skin would show through)`);
  for (const r of d.refs) if (r >= M.nv) { fail(`${it.id} is fitted to a body point that doesn't exist`); break; }
  for (const o of [CORNERS[0], CORNERS[3], CORNERS[4], CORNERS[7]]) {
    const s = T.shape(o), p = T.fitPoints(s, d), [y0, y1] = ZONE[it.slot] || [-0.1, 2.1];
    let off = 0, gap = 0, nan = 0;
    for (let i = 0; i < it.n; i++) {
      const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2];
      if (!Number.isFinite(x + y + z)) { nan++; continue; }
      if (y < y0 || y > y1) off++;
      // distance from the spot on the body it hangs on (a piece floats if it sits far off it)
      let bx = 0, by = 0, bz = 0;
      for (let k = 0; k < 3; k++) { const r = d.refs[i * 3 + k] * 3, w = d.w[i * 3 + k]; bx += s.P[r] * w; by += s.P[r + 1] * w; bz += s.P[r + 2] * w; }
      gap = Math.max(gap, Math.hypot(x - bx, y - by, z - bz));
    }
    const id = `${it.slot} ${it.id} on ${o.g} mus ${o.mus} fat ${o.fat}`;
    if (nan) fail(`${id}: ${nan} points aren't numbers`);
    if (off > it.n * 0.02) fail(`${id}: ${off} of ${it.n} points sit outside its place on the body (${y0} to ${y1} m up)`);
    const lim = it.slot === "bag" || it.slot === "outfit" ? 0.75 : it.slot === "hair" || it.slot === "hat" ? 0.4 : 0.2;
    if (gap > lim) fail(`${id}: a point sits ${gap.toFixed(2)} m off the body`);
  }
}

// ---- 6. the skin faces out ----
for (const o of [CORNERS[0], CORNERS[7]]) {
  await wear({ ...look, gender: o.g, mh: { ...o } });
  const g = T.bodyGeo(T.shape(T.mhLook({ gender: o.g, mh: o })));
  const p = g.attributes.position.array, nr = g.attributes.normal.array;
  let sum = 0, k = 0;
  for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i]) < 0.05 && p[i + 1] > 1.15 && p[i + 1] < 1.3 && p[i + 2] > 0) { sum += nr[i + 2]; k++; }
  if (!k || sum / k < 0.6) fail(`${o.g}: the skin faces into the body (chest normals ${(sum / Math.max(k, 1)).toFixed(2)}), it would draw inside out`);
}

// ---- 3c. BASE off ----
BB.setBaseBodies(false);
if (st.mesh.visible || Object.values(st.pieces).some((x) => x.mesh.visible)) fail("BASE off, but the base body still shows");
if (!Object.values(rig.mats).some((x) => x.visible)) fail("BASE off, but the old look doesn't come back");
if (Math.abs(rig.armR.position.x - armX0) > 1e-6) fail("BASE off, but the shoulders stay where the base body had them");

console.log(bad ? `check:basebody FAILED (${bad})` : `check:basebody OK (${MH_ITEMS.length} pieces, ${CORNERS.length} body shapes, ${maxTris} triangles dressed at most)`);
process.exit(bad ? 1 : 0);
