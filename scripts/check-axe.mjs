// R22 battle axe (axe.js) in the real game code:
//  1. it's a weapon (last in WEAPONS, so online weapon numbers don't move), not owned at the start, free in the gun store,
//     and taking it puts it in your hands;
//  2. the model: the CC0 axe with vertex colours and a softly glowing edge in your hands, plain metal / wood in the store;
//     the edge glows brighter through a swing than when carried;
//  3. a swing is slow and heavy, lands on someone 2 m in front, floors them and shoves them a few metres (not across the map);
//  4. online: hitting a friend sends the shove flag (rg); being hit with it throws you into the bail-out tumble, which
//     carries you a few metres and you get back up; your guard doesn't stop it;
//  5. the bail-out tumble is toned down (Sir: "reduce the amount of ragdoll a bit");
//  6. a friend swinging it poses without errors; nothing turns into NaN.
// Exit code 1 on any failure.   npm run check:axe
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const THREE = await import("three");
const P = m["05"], S = m["35"], C = m["18"], K = m["06"].keys, W = m["11"], N = m["19"], PD = m["08"], SC = m["00"], ON = m["23"], O = m["31"];
const AX = await import("../src/game/axe.js");
const GS = await import("../src/game/gunshop.js");
const F = await import("../src/game/16-onfoot-falls.js");
const { ui } = await import("../src/game/ctx.js");
const pl = P.player, cp = C.pl, mouse = C.mouse;
m["07"].traffic.length = 0;
PD.peds.length = 1;
const foe = PD.peds[0];
let t = 0, bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const calm = () => { W.law.stars = 0; W.law.heat = 0; W.law.reports.length = 0; cp.hp = 100; };
const keysOff = () => { for (const k of ["f", "b", "l", "r", "hb", "nitro", "atk"]) K[k] = false; mouse.l = mouse.r = mouse.m = false; };
let nan = false;
const step = (n = 1) => {
  for (let i = 0; i < n; i++) {
    t += 1 / 60; S.step(1 / 60, t); calm();
    const r = pl.rig;
    if (!nan && [pl.pos.x, pl.pos.y, pl.pos.z, r.armL.rotation.x, r.armR.rotation.x, r.hips.rotation.y].some((x) => !Number.isFinite(x))) { nan = true; fail("NaN in the player"); }
  }
};
const run = (sec) => step(Math.round(sec * 60));
const SP = { x: 30, z: 0 };
const flat = () => { P.session.mode = "foot"; pl.air = null; pl.down = 0; pl.tumble = null; pl.tilt = 0; pl.climb = null; pl.pos.set(SP.x, 0, SP.z); pl.vel.set(0, 0, 0); pl.heading = 0; };
const axe = C.WI.axe;

/* ---- 1. the weapon and the store ---- */
{
  if (axe == null) { fail("no axe in WEAPONS"); process.exit(1); }
  if (axe !== C.WEAPONS.length - 1) fail("the axe isn't last in WEAPONS (online weapon numbers would move)");
  if (!C.WEAPONS[axe].melee) fail("the axe isn't a melee weapon");
  if (C.WI.rpg !== 8) fail(`the rocket launcher moved (${C.WI.rpg})`);
  if (cp.inv.axe.owned) fail("you start with the axe");
  const row = GS.forSale().find((w) => w.id === "axe");
  if (!row) fail("the gun store doesn't list the axe");
  if (GS.priceOf(C.WEAPONS[axe]) !== 0) fail("the axe isn't free");
  cp.inv.axe.owned = true; flat(); keysOff(); calm(); run(0.3);
  if (C.curW().id === "axe") fail("owning the axe away from the store (cheat, deathmatch) puts it in your hands");
  cp.inv.axe.owned = false; run(0.1);
  pl.pos.set(GS.GUNSHOP.rx, 0, GS.GUNSHOP.rz); pl.vel.set(0, 0, 0); run(0.1);
  if (!GS.nearGunRing()) fail("couldn't stand on the store's ring");
  GS.buyGun("axe", true); run(0.4);
  if (!cp.inv.axe.owned) fail("taking it in the store didn't give it to you");
  if (C.curW().id !== "axe") fail(`taking the axe didn't put it in your hands (holding ${C.curW().id})`);
  console.log(`axe: weapon ${axe} of ${C.WEAPONS.length}, free in the store, taken -> in your hands: ${C.curW().id === "axe"}`);
}
/* ---- 2. the model and the glow ---- */
let glowCarry = 0, glowSwing = 0;
{
  const own = C.buildWeapon(C.WEAPONS[axe], C.gunMat, C.woodMat), shop = C.buildWeapon(C.WEAPONS[axe], new THREE.MeshStandardMaterial(), new THREE.MeshStandardMaterial());
  const U = own.userData.axe;
  if (!U || !U.glow) fail("the axe in your hands has no glowing edge");
  let tris = 0, colours = false; own.traverse((o) => { if (o.isMesh) { tris += o.geometry.index.count / 3; if (o.geometry.attributes.color) colours = true; } });
  if (tris < 1000) fail(`the axe has ${tris} triangles (not the CC0 model?)`);
  if (!colours) fail("the axe in your hands has no vertex colours");
  let shopCol = false; shop.traverse((o) => { if (o.isMesh && o.geometry.attributes.color) shopCol = true; });
  if (shopCol) fail("the store's axe has vertex colours (the store merges plain metal / wood)");
  const box = new THREE.Box3().setFromObject(shop), size = box.getSize(new THREE.Vector3());
  if (size.y < 1.0 || size.y > 1.5) fail(`the axe is ${size.y.toFixed(2)} m long`);
  // carried vs swinging
  const held = C.gunModels[axe];
  flat(); keysOff(); run(0.5);
  glowCarry = held.userData.axe.glow.emissiveIntensity;
  cp.atk = { kind: "axe", t: 0, done: true, whoosh: true, target: null, id: 9001 };
  let peak = 0; for (let i = 0; i < 45; i++) { step(); peak = Math.max(peak, held.userData.axe.glow.emissiveIntensity); }
  glowSwing = peak;
  console.log(`model: ${tris} tris, ${size.y.toFixed(2)} m, glow carried ${glowCarry.toFixed(2)}, in a swing ${glowSwing.toFixed(2)}`);
  if (glowCarry <= 0.05 || glowCarry > 0.6) fail(`the carried glow is ${glowCarry.toFixed(2)} (should be a little)`);
  if (glowSwing < glowCarry + 0.3) fail("the edge doesn't brighten through a swing");
  run(1);
}
/* ---- 3. swinging at someone ---- */
{
  flat(); keysOff(); calm(); run(0.2);
  cp.atk = null; cp.cool = 0;
  Object.assign(foe, { state: "fight", fighter: true, armed: false, mad: 12, hp: 5000, ko: false, seat: 0, fs: "circle", fsT: 99, fsDur: 99, react: 0, kbx: 0, kbz: 0, poiseT: 0, chainN: 0, cop: false, tilt: 0, lift: 0 });
  foe.pos.set(SP.x, 0, SP.z + 2); foe.heading = Math.PI;
  ui.cfgRef.current.autoAim = false;
  const h0 = foe.hp;
  mouse.l = true; step(); mouse.l = false;
  const kind = cp.atk && cp.atk.kind;
  let hitAt = -1; const hit0 = new THREE.Vector3();
  for (let i = 0; i < 90; i++) { step(); if (hitAt < 0 && foe.hp < h0) { hitAt = i + 1; hit0.copy(foe.pos); } }
  const dmg = h0 - foe.hp;
  run(2.5);
  const slid = Math.hypot(foe.pos.x - hit0.x, foe.pos.z - hit0.z);
  console.log(`swing: ${kind}, lands after ${(hitAt / 60).toFixed(2)} s for ${Math.round(dmg)}, floored: ${foe.state}, shoved ${slid.toFixed(1)} m`);
  if (kind !== "axe") fail(`LMB with the axe swings "${kind}"`);
  if (dmg < 35) fail(`the axe hit for ${Math.round(dmg)}`);
  if (hitAt < 0.35 * 60) fail("the swing lands too fast for a big heavy axe");
  if (foe.state !== "down" && foe.state !== "getup") fail(`they weren't floored (${foe.state})`);
  if (slid < 2 || slid > 8) fail(`they were shoved ${slid.toFixed(1)} m (want a few metres)`);
  if (!(foe.pos.z > SP.z + 2)) fail("they went toward you, not away");
  foe.state = "walk"; foe.pos.set(SP.x + 40, 0, SP.z + 40);
}
/* ---- 4. online ---- */
{
  const net = SC.net, sent = [];
  net.state = "on"; net.id = "me1"; net.host = "me1"; net.name = "A"; net.ws = { readyState: 1, send(s) { try { sent.push(JSON.parse(s)); } catch { sent.push(s); } } };
  ON.addPeer("p2", "B");
  const fr = net.peers.get("p2");
  // you hit them
  N.meleeHit({ remote: true, pvp: true, peer: fr, pos: new THREE.Vector3(SP.x, 0, SP.z + 2) }, { ...m["08"].ATK.axe }, 0, 1);
  const msg = sent.find((s) => s.k === "pvp");
  if (!msg) fail("hitting a friend sent nothing");
  else if (!msg.rg || !(msg.kb > 0)) fail(`the hit on a friend has no shove (${JSON.stringify(msg)})`);
  // they hit you: you're thrown into the tumble, guard up or not
  flat(); keysOff(); calm(); run(0.3);
  mouse.r = true; step();
  const p0 = pl.pos.clone();
  ON.directMsg({ k: "pvp", f: "p2", d: 48, dx: 0, dz: 1, kb: 9, kn: 1, r: "hook", rg: 1 });
  mouse.r = false;
  const tumbled = !!pl.tumble;
  let k = 0; while ((pl.tumble || pl.down > 0) && k++ < 60 * 12) step();
  const went = Math.hypot(pl.pos.x - p0.x, pl.pos.z - p0.z);
  console.log(`online: rg ${msg && msg.rg}, you tumble ${tumbled}, ${went.toFixed(1)} m, back up after ${(k / 60).toFixed(1)} s`);
  if (!tumbled) fail("an axe hit from a friend didn't throw you into the tumble (or your guard stopped it)");
  if (went < 2.5 || went > 8) fail(`an axe hit carried you ${went.toFixed(1)} m (want a few metres)`);
  if (pl.pos.z < p0.z) fail("an axe hit threw you toward them");
  if (pl.tumble || pl.down > 0) fail("still down 12 s after an axe hit");
  if (k / 60 > 6) fail(`${(k / 60).toFixed(1)} s on the ground after an axe hit (should be up quicker)`);
  // a friend swinging it: poses without errors and their axe moves
  try {
    const peer = net.peers.get("p2");
    const s0 = { sp: 0, h: 0, w: axe, p: [50, 0, 0], g: 1, ak: "axe", at: 0.1 };
    O.posePeer(peer, s0, 1 / 60, 0); O.posePeer(peer, s0, 1 / 60, 0);
    const q0 = peer.gun.children[0] && peer.gun.children[0].userData.axe ? peer.gun.children[0].userData.axe.pivot.quaternion.clone() : null;
    O.posePeer(peer, { ...s0, at: 0.6 }, 1 / 60, 0);
    const q1 = peer.gun.children[0] && peer.gun.children[0].userData.axe.pivot.quaternion;
    if (!q0 || !q1) fail("a friend holding the axe has no axe in their hands");
    else if (q0.angleTo(q1) < 0.2) fail("a friend's axe doesn't move through their swing");
  } catch (e) { fail("posing a friend's axe swing threw: " + e.message); }
  ON.removePeer("p2"); net.state = "off"; net.ws = null;
}
/* ---- 5. the toned-down tumble ---- */
{
  const T = F.TUMBLE;
  if (!(T && T.carry < 0.92 && T.rollFric > 5 && T.flail < 1)) fail("the bail-out tumble isn't toned down (16-onfoot-falls.js TUMBLE)");
  else console.log(`tumble: carries ${T.carry} of the car's speed (was 0.92), road friction ${T.rollFric} (was 5), flailing x${T.flail}, spin cap ${T.spinMax} (was 14)`);
}
if (nan) fail("NaN somewhere");
console.log(bad ? `\n${bad} FAILED` : "\nall axe checks passed");
process.exit(bad ? 1 : 0);
