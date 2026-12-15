// The colours you pick for your character show as their swatches while you change your look (owner's report Dec 14:
// "skin tone actual doesn't match settings"; then "i think it matches but the shadow makes it look different").
// Plays the look preview (SWEENEY JEANS and the menu's character tab) at night, at dusk and by day, and:
//  1. every swatch in every colour row (skin, hair, eyes, shirt, jacket, bottoms, shoes, hat) reaches its part on the
//     new character model;
//  2. the colour that part shows on screen, averaged over its side facing the camera, matches the swatch: the scene's
//     lights, fill and the game's tone curve (ACES with the time of day's exposure, then sRGB) computed per vertex the
//     way three's standard material lights it (hemisphere sky + ground, the sun or moon, the fill), within a tolerance;
//  3. closing the preview puts every material back as it was (the colours, no fill, the sky's reflection);
//  4. you can turn the preview by hand: a drag turns the camera round you, and the camera never turns by itself
//     (owner, Dec 15: no spin), right after a drag or long after it.
// It computes the light (no GPU here); the tone curve is the game's own. Exit code 1 on any failure.   npm run check:swatch
import { bootGame } from "./headless.mjs";
const m = await bootGame();
const THREE = await import("three");
const G = m["21"], P = m["05"], TW = m["03"], Z = m["00"];
const C = await import("../src/game/ctx.js");
const ST = await import("../src/game/look-studio.js");
const { DEFAULT_LOOK, LOOK_SWATCH } = await import("../src/config.js");
const HM = await import("../src/game/human-model.js");

let fails = 0;
const fail = (msg) => { fails++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
P.setCharModel("new");
const rig = P.player.rig;
C.ui.menuTabRef.current = "character";   // the preview, as in the menu's character tab (the shop runs the same preview)
const look = { ...DEFAULT_LOOK, gender: "m", style: "short", hat: "none", topType: "tee", botType: "pants", shoeType: "sneakers", facial: "none", shades: false };
const frame = () => { G.renderFrame(1 / 60); rig.g.updateMatrixWorld(true); };
const hx = (h) => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255];
const css = (c) => "#" + c.map((x) => Math.round(Math.min(1, Math.max(0, x)) * 255).toString(16).padStart(2, "0")).join("");

// what a part shows on screen, averaged over the side facing the camera
const _n = new THREE.Vector3(), _p = new THREE.Vector3(), _l = new THREE.Vector3(), _v = new THREE.Vector3(), _nm = new THREE.Matrix3();
function shown(mesh) {
  const g = mesh.geometry, mat = mesh.material, pos = g.attributes.position, nor = g.attributes.normal, col = mat.vertexColors && g.attributes.color;
  const hemi = Z.hemi, sun = Z.sun;
  _l.copy(sun.position).sub(sun.target.position).normalize();
  _nm.getNormalMatrix(mesh.matrixWorld);
  const sum = [0, 0, 0]; let n = 0;
  for (let i = 0; i < pos.count; i++) {
    _p.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    _n.fromBufferAttribute(nor, i).applyMatrix3(_nm).normalize();
    _v.copy(Z.camera.position).sub(_p).normalize();
    if (_n.dot(_v) < 0.3) continue;
    const k = 0.5 + 0.5 * _n.y, nl = Math.max(0, _n.dot(_l)), vc = col ? col.getX(i) : 1;
    for (const [c, ch] of [["r", 0], ["g", 1], ["b", 2]]) {
      const irr = (hemi.groundColor[c] * (1 - k) + hemi.color[c] * k) * hemi.intensity + sun.color[c] * sun.intensity * nl;
      sum[ch] += mat.color[c] * vc * irr + mat.emissive[c];
    }
    n++;
  }
  if (!n) return null;
  if (mat.envMapIntensity > 0 && Z.scene.environment) return "sky";   // can't be computed here: the studio must switch it off
  return ST.toneMap(sum.map((s) => s / n), Z.renderer.toneMappingExposure);
}

// 1 + 2: every swatch, at night (the owner's screenshot was 05:20), at dusk and by day
const PARTS = {
  skin: () => [rig.P.head], hair: () => [rig.P.hair], eyes: () => [rig.P.irises], top: () => [rig.P.torso], jacket: () => [rig.P.jacket],
  bot: () => [rig.legPartsL.pants, rig.legPartsR.pants], shoe: () => [rig.legPartsL.shoe, rig.legPartsR.shoe], hatCol: () => [rig.P.hat],
};
const MAT = { skin: "skin", hair: "hairV", eyes: "eye", top: "top", jacket: "jacket", bot: "bot", shoe: "shoe", hatCol: "hat" };
const TOL = 0.07;
let n = 0, worst = 0, worstAt = "";
for (const tod of [5.33, 19.2, 13]) {
  TW.set_tod(tod); TW.updateEnvironment(0);
  for (const key of Object.keys(PARTS)) for (const h of LOOK_SWATCH[key]) {
    const L = { ...look, [key]: h, ...(key === "jacket" ? { topType: "jacket" } : {}), ...(key === "hatCol" ? { hat: "cap" } : {}) };
    C.ui.lookRef.current = L;
    frame(); frame();
    const mat = rig.mats[MAT[key]];
    if (!mat.userData.base || mat.userData.base.getHex() !== h) { fail(`${key} ${css(hx(h))}: the colour didn't reach the character (${mat.userData.base ? mat.userData.base.getHexString() : "none"})`); continue; }
    for (const mesh of PARTS[key]()) {
      if (!mesh.visible || mesh.material !== mat) { fail(`${key}: the part isn't showing or isn't wearing the chosen colour`); continue; }
      const got = shown(mesh);
      if (got === "sky") { fail(`${key}: the sky's reflection still tints the preview`); continue; }
      if (!got) continue;
      const want = hx(h), d = Math.max(...got.map((x, i) => Math.abs(x - want[i])));
      n++;
      if (d > worst) { worst = d; worstAt = `${key} ${css(want)} at ${tod}h shows ${css(got)}`; }
      if (d > TOL) fail(`${key} ${css(want)} at ${tod} h shows as ${css(got)} in the preview (off by ${d.toFixed(2)})`);
    }
  }
}
ok(`${n} swatch views match within ${TOL} (worst ${worst.toFixed(3)}: ${worstAt})`);

// 3: closing the preview puts everything back
C.ui.menuTabRef.current = null; C.ui.lookRef.current = { ...look }; frame();
let left = 0;
for (const [k, mat] of Object.entries(rig.mats)) {
  if (mat.emissive.getHex() !== 0 || mat.envMapIntensity !== 1 || (mat.userData.base && !mat.color.equals(mat.userData.base))) { left++; fail(`after the preview, the ${k} material is still lit like the studio`); }
}
if (!left) ok("closing the preview puts every material back");
if (rig.mats.skin.color.getHex() !== look.skin) fail("after the preview, the skin isn't the chosen colour");

// 4: turning by hand
C.ui.menuTabRef.current = "character"; frame();
const ang = () => Math.atan2(Z.camera.position.x - P.player.pos.x, Z.camera.position.z - P.player.pos.z);
for (let i = 0; i < 60; i++) frame();
const q0 = ang(); for (let i = 0; i < 120; i++) frame();
const dS = Math.abs(Math.atan2(Math.sin(ang() - q0), Math.cos(ang() - q0)));
if (dS > 0.01) fail(`the preview camera turns by itself (${dS.toFixed(3)} rad in 2 s)`); else ok("the preview camera stays still until you drag");
const a0 = ang(); G.previewTurn(-120); frame();
const a1 = ang();
let dA = Math.abs(Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0)));
if (dA < 0.5) fail(`dragging didn't turn the preview (${dA.toFixed(2)} rad)`); else ok(`a drag turns the preview (${dA.toFixed(2)} rad for 120 px)`);
for (let i = 0; i < 30; i++) frame();
dA = Math.abs(Math.atan2(Math.sin(ang() - a1), Math.cos(ang() - a1)));
if (dA > 0.02) fail(`the preview kept turning right after a drag (${dA.toFixed(3)} rad)`); else ok("the preview stays where the drag left it");
G.previewState.lastT = performance.now() - 5000;
const a2 = ang(); for (let i = 0; i < 120; i++) frame();
dA = Math.abs(Math.atan2(Math.sin(ang() - a2), Math.cos(ang() - a2)));
if (dA > 0.01) fail(`the preview started turning by itself after a drag (${dA.toFixed(3)} rad)`); else ok("the preview stays still long after a drag too");
C.ui.menuTabRef.current = null; frame();

// 5: the SWEENEY JEANS spotlight (owner, Dec 15: "add a spotlight inside sweeny jeans")
{
  const S17 = m["17"] || (await import("../src/game/17-garage-style.js"));
  const spot = () => Z.scene.getObjectByName("studio-spot");
  C.ui.menuTabRef.current = "character"; for (let i = 0; i < 40; i++) frame();
  if (!spot()) fail("there is no spotlight in the scene");
  else if (spot().intensity > 0.01) fail(`the shop's spotlight is on in the menu's character tab (${spot().intensity.toFixed(2)})`);
  else ok("the menu's character tab doesn't turn the shop's spotlight on");
  C.ui.menuTabRef.current = null; frame();
  S17.openStyle(); for (let i = 0; i < 60; i++) frame();
  const s = spot(), pp = P.player.pos;
  if (s) {
    if (s.intensity < ST.SPOT.intensity * 0.95) fail(`in the shop the spotlight didn't come on (${s.intensity.toFixed(2)})`);
    else ok(`in the shop a spotlight shines on you (${s.intensity.toFixed(2)})`);
    const up = s.position.y - pp.y;
    if (up < 2.6) fail(`the spotlight isn't above you (${up.toFixed(2)} m)`);
    const tz = s.target.position;
    if (Math.hypot(tz.x - pp.x, tz.z - pp.z) > 0.05 || Math.abs(tz.y - pp.y - 1) > 0.2) fail("the spotlight isn't aimed at you");
    // your whole body (feet to the top of the head) sits inside the bright part of the cone
    const L = s.position, aim = new THREE.Vector3().subVectors(tz, L).normalize();
    let worst = 0;
    for (const y of [0.05, 0.6, 1.1, 1.75]) for (const [ox, oz] of [[0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]]) {
      const v = new THREE.Vector3(pp.x + ox, pp.y + y, pp.z + oz).sub(L).normalize();
      worst = Math.max(worst, Math.acos(Math.min(1, v.dot(aim))));
    }
    const inner = s.angle * (1 - s.penumbra);
    if (worst > s.angle) fail(`part of you is outside the spotlight (${worst.toFixed(2)} > ${s.angle.toFixed(2)} rad)`);
    else ok(`you're inside the spotlight from feet to head (${worst.toFixed(2)} of ${s.angle.toFixed(2)} rad, full beam to ${inner.toFixed(2)})`);
    // the side you see gets it: the light sits between you and the camera
    const cd = Math.atan2(Z.camera.position.x - pp.x, Z.camera.position.z - pp.z), sd = Math.atan2(L.x - pp.x, L.z - pp.z);
    if (Math.abs(Math.atan2(Math.sin(cd - sd), Math.cos(cd - sd))) > 0.2) fail("the spotlight isn't on the camera's side of you");
    else ok("the spotlight follows the camera round you");
    // the fitting-room colours count the spotlight, so a colour still shows as its swatch under it
    const Lw = ST.studioLightLevel(Z.hemi, Z.sun), Ls = ST.studioLightLevel(Z.hemi, Z.sun, s);
    if (!(Ls[0] > Lw[0] + 0.1)) fail("the fitting-room light level leaves the spotlight out"); else ok("the fitting-room colours allow for the spotlight");
    S17.closeStyle(); for (let i = 0; i < 90; i++) frame();
    if (s.intensity !== 0) fail(`the spotlight stays on after you leave the mirror (${s.intensity.toFixed(3)})`); else ok("the spotlight fades out when you're done");
  }
}

if (fails) { console.log(`\n${fails} problem(s)`); process.exit(1); }
console.log("all look colour checks passed");
process.exit(0);
