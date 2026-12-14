// The realistic people made in Blender (tools/blender/players.sh -> src/game/models/players.glb.js), in the real game code:
//  1. the model file loads: every body part the game asks for is in it, each has normals and colours, and it reads quickly;
//     the game's compact copy (src/game/models/players.glb.js) matches assets/models/players.glb exactly
//  2. a person stays light: triangles per person under budget, and no more draw calls than the classic look
//  3. Settings > Graphics > Character model swaps everyone on foot (NEW <-> CLASSIC) and back, with the head scaled to fit
//  4. the physics doesn't change: the joints the game moves (hips, legs, knees, head, sole height) sit in the same place
//     in both looks, so walking, climbing, seats, fights and the hitbox behave the same; only the arms sit narrower
//  5. the face targets (eyes, nose, mouth) from the model are inside the head, and no NaN anywhere
// Exit code 1 on any failure.   npm run check:players
import { readFileSync } from "node:fs";
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const THREE = await import("three");
const P = m["05"];
const HM = await import("../src/game/human-model.js");
const PM = await import("../src/game/player-model.js");
let bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };

// ---- 1. the file ----
const keys = PM.blenderKeys();
const WANT = ["torso", "jacket", "pelvis", "neck", "deltoid", "upperArm", "sleeveShort", "sleeveLong", "elbow", "elbowSleeve", "fore", "sleeveFore", "cuff", "hand",
  "legSkin", "legPants", "legJoggers", "legShorts", "sneaker", "boot", "sole", "head", "ears", "whites", "irises", "nose", "lips", "brows", "pocket", "hood"];
for (const w of WANT) if (!keys.some((k) => k === w || k.startsWith(w) || k.endsWith("." + w))) fail(`the model file has no "${w}" part`);
let nanV = 0;
for (const k of keys) {
  const g = PM.blenderPart(k);
  if (!g || !g.attributes.position || !g.attributes.position.count) { fail(`part ${k} is empty`); continue; }
  if (!g.attributes.normal) fail(`part ${k} has no normals (it would render flat black)`);
  if (!g.attributes.color) fail(`part ${k} has no colours (the shading baked in Blender)`);
  const a = g.attributes.position.array;
  for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) nanV++;
}
if (nanV) fail(`${nanV} NaN coordinates in the model file`);
// the compact copy matches the .glb: same parts, positions, triangles and shading; normals within 3 degrees
{
  const G = PM.readPlayersGLB(new Uint8Array(readFileSync(new URL("../assets/models/players.glb", import.meta.url))));
  if (G.size !== keys.length) fail(`the game's copy has ${keys.length} parts, assets/models/players.glb has ${G.size}: re-run tools/blender/players.sh`);
  let pos = 0, nor = 0, col = 0, idx = 0;
  for (const [k, g] of G) {
    const c = PM.blenderPart(k);
    if (!c || !c.isBufferGeometry) { fail(`part ${k} is missing from the game's copy`); continue; }
    const a = g.attributes, b = c.attributes;
    if (a.position.count !== b.position.count || g.index.count !== c.index.count) { fail(`part ${k}: the game's copy has a different mesh: re-run tools/blender/players.sh`); continue; }
    for (let i = 0; i < a.position.array.length; i++) if (Math.abs(a.position.array[i] - b.position.array[i]) > 1e-6) pos++;
    for (let i = 0; i < a.normal.count; i++) {
      const ax = a.normal.getX(i), ay = a.normal.getY(i), az = a.normal.getZ(i), L = Math.hypot(ax, ay, az) || 1;
      if ((ax * b.normal.getX(i) + ay * b.normal.getY(i) + az * b.normal.getZ(i)) / L < Math.cos((3 * Math.PI) / 180)) nor++;
    }
    if (!!a.color !== !!b.color) col++;
    else if (a.color) for (let i = 0; i < a.color.array.length; i++) if (Math.abs(a.color.array[i] - b.color.array[i]) > 1e-6) col++;
    for (let i = 0; i < g.index.count; i++) if (g.index.array[i] !== c.index.array[i]) idx++;
  }
  if (pos + nor + col + idx) fail(`the game's copy differs from assets/models/players.glb (${pos} positions, ${nor} normals, ${col} colours, ${idx} indices): re-run tools/blender/players.sh`);
}
const st = PM.playerModelStats;
if (st.bytes > 700000) fail(`the game's copy of the model grew to ${st.bytes} bytes (budget 700 KB)`);
if (st.readMs > 400) fail(`reading the model file took ${st.readMs.toFixed(0)} ms (budget 400)`);
const meta = PM.playerModelMeta();
if (!meta || !meta.face || !meta.headS) fail("the model file has no face targets or head scale");

// ---- 2. light, 3. switch, 4. physics, 5. face ----
const rig = P.makeHuman({ skin: 0xd9a878, hair: 0x20242c, top: 0x002a5c, bottom: 0x2b3a55, shoe: 0xe8e8ea });
const LOOKS = [["m", "tee", "pants", "sneakers"], ["f", "jacket", "pants", "boots"], ["m", "hoodie", "joggers", "sneakers"], ["f", "polo", "shorts", "sneakers"], ["m", "shirt", "jeans", "boots"], ["f", "tee", "joggers", "boots"]];
const look = (g, t, b, s) => ({ skin: 0xd9a878, hair: 0x20242c, top: 0x002a5c, bot: 0x2b3a55, shoe: 0xe8e8ea, eyes: 0x3b2a1a, hatCol: 0x1d1d22, gender: g, style: "short", hat: "cap", facial: "beard", topType: t, botType: b, shoeType: s });
const vis = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
const count = () => { let tri = 0, draws = 0; rig.g.traverse((o) => { if (!o.isMesh || !vis(o)) return; const g = o.geometry, n = g.index ? g.index.count : g.attributes.position ? g.attributes.position.count : 0; if (n) { tri += n / 3; draws++; } }); return { tri, draws }; };
const JOINTS = ["hips", "legL", "legR", "shinL", "shinR", "headG"];
const at = (o) => o.getWorldPosition(new THREE.Vector3());
const lowest = () => { let y = Infinity; const v = new THREE.Vector3(); rig.g.updateMatrixWorld(true); rig.g.traverse((o) => { if (!o.isMesh || !vis(o)) return; const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); if (v.y < y) y = v.y; } }); return y; };
const seen = {};
const TRI_BUDGET = 34000;
for (const mode of ["new", "classic", "new"]) {
  P.setCharModel(mode);
  if (P.charModelMode() !== mode) fail(`switching the character model to ${mode} didn't take`);
  if (rig.mode !== mode) fail(`a person on foot kept the ${rig.mode} look after switching to ${mode}`);
  const hs = rig.headS.scale, want = HM.HEAD_S[mode];
  if (Math.abs(hs.x - want[0]) + Math.abs(hs.y - want[1]) + Math.abs(hs.z - want[2]) > 1e-6) fail(`${mode}: the head isn't scaled to the model's head size`);
  for (const L of LOOKS) {
    P.applyLook(rig, look(...L));
    rig.g.updateMatrixWorld(true);
    const tag = `${mode} ${L.join(" + ")}`;
    const c = count();
    const prev = seen[L.join()];
    if (mode === "new" && c.tri > TRI_BUDGET) fail(`${tag}: ${Math.round(c.tri)} triangles (budget ${TRI_BUDGET})`);
    const j = Object.fromEntries(JOINTS.map((k) => [k, at(rig[k])]));
    const sole = lowest();
    if (!Number.isFinite(sole) || JOINTS.some((k) => !Number.isFinite(j[k].x + j[k].y + j[k].z))) fail(`${tag}: NaN in the rig`);
    if (prev && prev.mode !== mode) {
      if (c.draws > prev.draws + (mode === "new" ? 0 : 99)) fail(`${tag}: ${c.draws} draw calls, more than the classic look's ${prev.draws}`);
      for (const k of JOINTS) if (j[k].distanceTo(prev.j[k]) > 1e-6) fail(`${tag}: the ${k} joint moved between looks (${j[k].distanceTo(prev.j[k]).toFixed(4)} m), so the physics would change`);
      if (Math.abs(sole - prev.sole) > 0.012) fail(`${tag}: the soles sit ${((sole - prev.sole) * 100).toFixed(1)} cm off the classic look's, so feet would float or sink`);
    }
    seen[L.join()] = { mode, draws: c.draws, j, sole };
    if (mode === "new" && L === LOOKS[0] && !prev) console.log(`new look: ${Math.round(c.tri)} triangles, ${c.draws} draw calls for a person in ${L.join(" + ")}`);
  }
  // face targets sit on the head (check:look tests that they are the first thing seen)
  for (const f of [false, true]) {
    P.applyLook(rig, { ...look(f ? "f" : "m", "tee", "pants", "sneakers"), hat: "none", facial: "none" });
    rig.g.updateMatrixWorld(true);
    const FT = HM.faceTargets(f);
    for (const [x, y, z] of [FT.eye(-1), FT.eye(1), FT.nose, FT.lip]) {
      if (![x, y, z].every(Number.isFinite)) { fail(`${mode} ${f ? "female" : "male"}: a face target is NaN`); continue; }
      const w = new THREE.Vector3(x, y, z).applyMatrix4(rig.headG.matrixWorld);
      if (w.distanceTo(at(rig.headG)) > 0.25) fail(`${mode} ${f ? "female" : "male"}: a face target sits ${w.distanceTo(at(rig.headG)).toFixed(2)} m from the head`);
    }
  }
}
P.setCharModel("new");

// ---- 6. realistic hair (the new look without a hat; under a hat and in the classic look it's the plain or cartoon cut) ----
const HAIR_TRI = 7500;
let hairMs = 0, heaviest = 0;
for (const f of [false, true]) for (const style of HM.HAIR_STYLES) {
  if (style === "bald") continue;
  const t0 = performance.now(), g = HM.hairGeo(style, f, false); hairMs += performance.now() - t0;
  const tag = `realistic ${style} hair (${f ? "female" : "male"})`;
  if (!g) { fail(`${tag} is missing`); continue; }
  const tri = g.attributes.position.count / 3;
  if (tri > HAIR_TRI) fail(`${tag}: ${tri} triangles (budget ${HAIR_TRI})`);
  if (!g.attributes.color || !g.attributes.normal) fail(`${tag} has no shading colours or normals`);
  else if ([...g.attributes.position.array, ...g.attributes.color.array].some((v) => !Number.isFinite(v))) fail(`${tag} has NaN in it`);
  HM.setHumanMode("classic"); const toon = HM.hairGeo(style, f, false); HM.setHumanMode("new");
  if (toon === g) fail(`${tag} is the classic cartoon cut`);
  // a whole person wearing it, no hat
  P.applyLook(rig, { ...look(f ? "f" : "m", "tee", "pants", "sneakers"), style, hat: "none" });
  rig.g.updateMatrixWorld(true);
  const c = count(); heaviest = Math.max(heaviest, c.tri);
  if (c.tri > TRI_BUDGET + 4000) fail(`a person with ${tag} and no hat: ${Math.round(c.tri)} triangles (budget ${TRI_BUDGET + 4000})`);
}
if (hairMs > 600) fail(`building every realistic hair style took ${hairMs.toFixed(0)} ms (budget 600)`);
console.log(`realistic hair: every style under ${HAIR_TRI} triangles, heaviest person with no hat ${Math.round(heaviest)} triangles, all styles built in ${hairMs.toFixed(0)} ms`);
console.log(`model file: ${keys.length} parts, ${(st.bytes / 1024).toFixed(0)} KB, read in ${st.readMs.toFixed(0)} ms`);
if (bad) { console.log(`${bad} problem(s)`); process.exit(1); }
console.log("player model checks passed");
process.exit(0);
