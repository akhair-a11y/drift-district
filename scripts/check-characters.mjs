// Character look checks (Style Studio): every option on the panel is built and tested.
//  1. the face stays visible: for every build x hair style x hat x facial hair x sunglasses, both eyes (or the
//     sunglasses over them) and the nose are the first thing seen from the front and from either side; the mouth
//     too where the facial hair leaves it open
//  2. nothing pokes through: head and ears stay under the hair, hair stays under the hat, the body stays under
//     the clothes (torso and belt under an open jacket, arms under sleeves, legs under shorts and joggers, shoes
//     under pant legs), for every build x top x bottoms x shoes and every build x hair style x hat
//  3. the panel offers exactly the options the model knows, and an old saved look (from before builds and
//     clothes existed) still loads
// Exit code 1 on any failure.   npm run check:look
import { readFileSync } from "node:fs";
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const THREE = await import("three");
const HM = await import("../src/game/human-model.js");
const P = m["05"];
let bad = 0;
const fails = new Map();
let LOOK = "";   // "" for the new (Blender) look, "classic look: " for the code-built one
const fail = (key, msg) => { bad++; if (!fails.has(LOOK + key)) fails.set(LOOK + key, LOOK + msg); };
const rig = P.makeHuman({ skin: 0xd9a878, hair: 0x20242c, top: 0x002a5c, bottom: 0x2b3a55, shoe: 0xe8e8ea });
const base = { skin: 0xd9a878, hair: 0x20242c, top: 0x002a5c, bot: 0x2b3a55, shoe: 0xe8e8ea, eyes: 0x3b2a1a, hatCol: 0x1d1d22, back: "UNIVERSITY\nOF TORONTO" };
const ray = new THREE.Raycaster();
const vis = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
const meshes = (root) => { const out = []; root.traverse((o) => { if (o.isMesh && o.geometry && o.geometry.attributes.position && o.geometry.attributes.position.count && vis(o)) out.push(o); }); return out; };
const DS = THREE.DoubleSide;
for (const k in rig.mats) rig.mats[k].side = DS;   // rays must see the inside faces of open shells too
rig.g.position.set(0, 0, 0); rig.g.rotation.set(0, 0, 0);

// ---- 1. face visible ----
const panel = readFileSync(new URL("../src/ui/CharacterPanel.jsx", import.meta.url), "utf8");
const opts = (key) => { const line = panel.split("\n").find((l) => l.includes(`mSeg((look.${key} ||`)); return line ? [...line.matchAll(/\["([a-z]+)", "/g)].map((x) => x[1]) : []; };
const STYLES = opts("style"), HATS = opts("hat"), FACIAL = opts("facial"), TOPS = opts("topType"), BOTS = opts("botType"), SHOES = opts("shoeType"), BUILDS = opts("gender");
const same = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
if (!same(STYLES, HM.HAIR_STYLES)) fail("panel-style", `the panel's hair styles (${STYLES}) don't match the model's (${HM.HAIR_STYLES})`);
if (!same(HATS, HM.HATS)) fail("panel-hat", `the panel's hats (${HATS}) don't match the model's (${HM.HATS})`);
if (!same(TOPS, P.TOP_TYPES)) fail("panel-top", `the panel's tops (${TOPS}) don't match the model's (${P.TOP_TYPES})`);
if (!same(BOTS, P.BOT_TYPES) || !same(SHOES, ["sneakers", "boots"]) || !same(BUILDS, ["m", "f"]) || FACIAL.length !== 6) fail("panel-other", `the panel's builds, bottoms, shoes or facial hair options changed (${BUILDS} / ${BOTS} / ${SHOES} / ${FACIAL}): update this check`);

// both character models (Settings > Graphics > Character model): every check runs on each
for (const mode of ["new", "classic"]) {
P.setCharModel(mode); LOOK = mode === "new" ? "" : "classic look: ";
const headG = rig.headG;
const firstHit = (from, dir) => {
  ray.set(from, dir); ray.far = 3;
  const hits = ray.intersectObjects(meshes(headG), false).filter((h) => !h.object.material.transparent);
  return hits.length ? hits[0].object : null;
};
const P_ = rig.P;
let faceN = 0;
const t0 = Date.now();
for (const gender of BUILDS) for (const style of STYLES) for (const hat of HATS) for (const facial of FACIAL) for (const shades of [false, true]) {
  P.applyLook(rig, { ...base, gender, style, hat, facial, shades, topType: "tee", botType: "pants", shoeType: "sneakers" });
  rig.g.updateMatrixWorld(true);
  const wq = headG.getWorldQuaternion(new THREE.Quaternion()), wp = headG.getWorldPosition(new THREE.Vector3());
  const look = (tx, ty, tz, yaw) => {   // a target on the face, seen from 1 m away at this yaw
    const tgt = new THREE.Vector3(tx, ty, tz).applyQuaternion(wq).add(wp);
    const dir = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)).applyQuaternion(wq);
    return firstHit(tgt.clone().addScaledVector(dir, -1), dir);
  };
  const FT = HM.faceTargets(gender === "f");   // where the eyes, nose and lips are in this look
  for (const yaw of [0, 0.4, -0.4]) {
    for (const s of [-1, 1]) {
      if (yaw * s > 0.01) continue;   // from the side, the far eye is behind the nose: only the near one counts
      const o = look(...FT.eye(s), yaw);
      const want = shades ? [P_.shades] : [P_.whites, P_.irises];
      faceN++;
      if (!want.includes(o)) fail(`eye ${gender} ${style} ${hat}`, `${gender === "f" ? "female" : "male"} ${style} hair + ${hat} hat${facial !== "none" ? " + " + facial : ""}${shades ? " + shades" : ""}: the ${s < 0 ? "right" : "left"} eye is covered by ${o === P_.hair ? "the hair" : o === P_.hat ? "the hat" : o ? "another part" : "nothing (it's missing)"} (seen ${yaw ? "from the side" : "from the front"})`);
    }
    const nose = look(...FT.nose, yaw);
    faceN++;
    if (nose !== P_.nose && !(shades && nose === P_.shades)) fail(`nose ${gender} ${style} ${hat} ${facial}`, `${gender} ${style}/${hat}/${facial}: the nose is covered by ${nose === P_.hair ? "the hair" : nose === P_.hat ? "the hat" : "another part"}`);
    if (facial === "none" || facial === "stubble" || facial === "goatee") {
      const lip = look(...FT.lip, yaw * 0.5);
      faceN++;
      if (lip !== P_.lips) fail(`mouth ${gender} ${style} ${hat} ${facial}`, `${gender} ${style}/${hat}/${facial}: the mouth is covered by ${lip === P_.hair ? "the hair" : lip === P_.hat ? "the hat" : lip ? "another part" : "nothing"}`);
    }
  }
}
console.log(`${mode} look: face: ${faceN} views of ${BUILDS.length * STYLES.length * HATS.length * FACIAL.length * 2} looks (${((Date.now() - t0) / 1000).toFixed(1)} s)`);

// ---- 2. nothing pokes through ----
// inner vertices, seen from a centre (or an axis) outward: where the ray meets the shell, the shell must be farther out
const _v = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _inv = new THREE.Matrix4();
function under(inner, shell, centre, axis, tol = 0.002) {   // returns how many of inner's vertices poke out of shell
  if (!vis(inner) || !vis(shell)) return 0;
  inner.updateMatrixWorld(true); shell.updateMatrixWorld(true);
  const pa = inner.geometry.attributes.position;
  let out = 0;
  for (let i = 0; i < pa.count; i += 2) {
    _v.fromBufferAttribute(pa, i).applyMatrix4(inner.matrixWorld);
    _c.copy(centre); if (axis) _c.y = _v.y; _c.x += 1.3e-4; _c.z += 0.7e-4;   // nudged off the exact centre so no ray runs through a mesh's pole vertex   // limbs and torso: straight out from the axis at the same height
    _d.subVectors(_v, _c); const L = _d.length(); if (L < 1e-4) continue; _d.divideScalar(L);
    ray.set(_c, _d); ray.far = 2;
    const h = ray.intersectObject(shell, false);
    if (h.length && h[h.length - 1].distance < L - tol) { out++; }   // every layer of the shell is inside this point: it pokes out
  }
  return out;
}
const W = (o) => o.getWorldPosition(new THREE.Vector3());
// trim and prints lie on the garment: every vertex sits between lo and hi outside the shell it's sewn on
function onSurface(part, shell, centre, lo, hi) {
  if (!vis(part) || !vis(shell)) return 0;
  part.updateMatrixWorld(true); shell.updateMatrixWorld(true);
  const pa = part.geometry.attributes.position;
  let off = 0;
  for (let i = 0; i < pa.count; i++) {
    _v.fromBufferAttribute(pa, i).applyMatrix4(part.matrixWorld);
    _c.copy(centre); _c.y = _v.y; _c.x += 1.3e-4;
    _d.subVectors(_v, _c); const L = _d.length(); _d.divideScalar(L);
    ray.set(_c, _d); ray.far = 2;
    const h = ray.intersectObject(shell, false);
    if (!h.length) { off++; continue; }
    const gap = L - h[h.length - 1].distance;
    if (gap < lo || gap > hi) off++;
  }
  return off;
}

const axisOf = (grp) => { const c = grp.getWorldPosition(new THREE.Vector3()); return c; };
let pairs = 0;
// clothes: every build x top x bottoms x shoes, standing straight (limbs hang along their axes)
for (const g of [rig.armL, rig.armR, rig.foreL, rig.foreR, rig.legL, rig.legR, rig.shinL, rig.shinR, rig.headG, rig.hips]) g.rotation.set(0, 0, 0);
for (const gender of BUILDS) for (const topType of TOPS) for (const botType of BOTS) for (const shoeType of SHOES) {
  P.applyLook(rig, { ...base, gender, style: "short", hat: "none", facial: "none", topType, botType, shoeType });
  rig.g.updateMatrixWorld(true);
  const tag = `${gender === "f" ? "female" : "male"} ${topType} + ${botType} + ${shoeType}`;
  const hipC = W(rig.hips);
  const chk = (inner, shell, c, axis, what) => { pairs++; const n = under(inner, shell, c, axis); if (n) fail(`${tag} ${what}`, `${tag}: ${what} pokes through (${n} points)`); };
  chk(P_.torso, P_.jacket, hipC, true, "the shirt through the jacket");
  chk(P_.pelvis, P_.jacket, hipC, true, "the belt line through the jacket");
  const sewn = (part, shell, lo, hi, what) => { pairs++; const n = onSurface(part, shell, hipC, lo, hi); if (n) fail(`${tag} ${what}`, `${tag}: ${what} (${n} points)`); };
  sewn(P_.placket, P_.torso, 0, 0.006, "the button strip floats off or sinks into the shirt");
  sewn(P_.buttons, P_.torso, 0, 0.009, "a button floats off or sinks into the shirt");
  if (rig.label) sewn(rig.label, topType === "jacket" ? P_.jacket : P_.torso, 0.0005, 0.009, "the back print floats off or sinks into the shirt");
  sewn(P_.backPockets, P_.pelvis, 0, 0.009, "a back pocket floats off or sinks into the jeans");
  for (const [A, arm, fore] of [[rig.partsL, rig.armL, rig.foreL], [rig.partsR, rig.armR, rig.foreR]]) {
    const ac = axisOf(arm), fc = axisOf(fore);
    for (const k of ["upper", "deltoid"]) for (const sl of ["sleeveShort", "sleeveLong"]) chk(A[k], A[sl], ac, true, `the arm through the ${sl === "sleeveShort" ? "short" : "long"} sleeve`);
    for (const k of ["fore", "elbow"]) for (const sl of ["sleeveFore", "elbowSleeve"]) chk(A[k], A[sl], fc, true, "the forearm through the sleeve");
  }
  for (const [Lp, leg] of [[rig.legPartsL, rig.legL], [rig.legPartsR, rig.legR]]) {
    const lc = axisOf(leg);
    chk(Lp.skin, Lp.shorts, lc, true, "the leg through the shorts");
    chk(Lp.skinLow, Lp.joggersLow, lc, true, "the shin through the joggers");
    chk(Lp.skinLow, Lp.knee, lc, true, "the knee through the joggers' knee");
    chk(Lp.shoe, Lp.pantsLow, lc, true, "the shoe through the pant leg");
  }
}
// hair and hats: every build x hair style x hat
for (const gender of BUILDS) for (const style of STYLES) for (const hat of HATS) {
  P.applyLook(rig, { ...base, gender, style, hat, facial: "none", topType: "tee" });
  rig.g.updateMatrixWorld(true);
  const hc = W(rig.headG), tag = `${gender === "f" ? "female" : "male"} ${style} hair + ${hat}`;
  const chk = (inner, shell, what) => { pairs++; const n = under(inner, shell, hc, false, 0.003); if (n) fail(`${tag} ${what}`, `${tag}: ${what} (${n} points)`); };
  chk(P_.head, P_.hair, "the head shows through the hair");
  chk(P_.hair, P_.hat, "the hair pokes through the hat");
  chk(P_.head, P_.hat, "the head pokes through the hat");
}
console.log(`${mode} look: fit: ${pairs} part pairs checked`);
// hair without a hat: the detailed cut with shading colours (classic look: the cartoon cut; new look: the realistic
// hair, which check:players also measures); under a hat the plain cut
for (const gender of BUILDS) for (const style of STYLES) {
  const f = gender === "f", toon = HM.hairGeo(style, f, false), plain = HM.hairGeo(style, f, true);
  if (!toon) continue;
  if (!toon.attributes.color) fail(`hair-col ${style}`, `${style} hair has no painted shading (it would draw black)`);
  if (plain && !plain.attributes.color) fail(`hair-col-h ${style}`, `${style} hair under a hat has no shading colours (it would draw black)`);
  if (plain && toon.attributes.position.count < plain.attributes.position.count * 1.5) fail(`hair-detail ${style}`, `${style} hair isn't more detailed than the plain cut`);
  const c = toon.attributes.color.array; let lo = 9, hi = 0;
  for (let i = 0; i < c.length; i += 3) { lo = Math.min(lo, c[i]); hi = Math.max(hi, c[i]); }
  if (!(hi - lo > 0.3) || lo < 0.3) fail(`hair-shine ${style}`, `${style} hair's shading is flat or too dark (${lo.toFixed(2)} to ${hi.toFixed(2)})`);
  if (toon.attributes.position.count > 40000) fail(`hair-heavy ${style}`, `${style} hair is too heavy (${toon.attributes.position.count} points)`);
}

}
LOOK = "";
P.setCharModel("new");

// ---- 3. old saved looks ----
try { P.applyLook(rig, { skin: 0xd9a878, hair: 0x20242c, top: 0x002a5c, bot: 0x2b3a55, shoe: 0xe8e8ea, style: "afro", shades: false, back: "OLD", facial: "beard", eyes: 0x3b2a1a, hat: "cap", hatCol: 0x1d1d22 }); }
catch (e) { fail("old", `an old saved look no longer loads: ${e.message}`); }

for (const msg of fails.values()) console.log("FAIL " + msg);
console.log(bad ? `${fails.size} problem(s)` : "character look checks passed");
process.exit(bad ? 1 : 0);
