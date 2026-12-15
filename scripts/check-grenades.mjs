// check:grenades — R20 grenades, the Tactical Belt and its knife (grenades.js, grenade-belt.js, knife.js), headless:
//  1. the belt on every body (classic, new, BASE him and her, skinny, fat, muscular): sits on the waist (hips height,
//     not sunk into the body: every pouch and the sheath sit outside the waist outline), 5 grenades in pouches
//     behind on the character's right, the knife's sheath behind on the left;
//  2. the weapons store: the belt row is there and free; taking it fills 5; TAKE EVERYTHING refills it; FULL when full;
//  3. a throw: hold Z (the arc preview shows), let go: one grenade leaves the hand, the belt shows 4, the fuse runs,
//     one blast; damage falls off with distance (lethal close, none past the radius); a person near it is hurt;
//     the gun comes back after;
//  4. cooking: holding Z past the cook point lets the spoon go and the fuse runs in the hand;
//  5. the knife (K): drawn from the sheath into the right hand (the sheath shows empty), 3 attacks each hit a person
//     in front, K again sheathes it (the knife back in the sheath), no NaN in the arms;
//  6. online: my state carries the belt (gb), the knife (kf), a grenade in the air (gq); a friend's state draws
//     their belt with the right count, their grenade in the air, and drops it when they stop sending.
// Exit code 1 on any failure.   npm run check:grenades
import { bootGame } from "./headless.mjs";

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const m = await bootGame();
const THREE = await import("three");
const P = m["05"], S = m["35"], C = m["18"], PD = m["08"], WP = m["20"];
const G = await import("../src/game/grenades.js");
const GB = await import("../src/game/grenade-belt.js");
const K = await import("../src/game/knife.js");
const GS = await import("../src/game/gunshop.js");
const BB = await import("../src/game/base-body.js");
const { ui } = await import("../src/game/ctx.js");
const { DEFAULT_LOOK } = await import("../src/config.js");
let failed = 0;
const fail = (msg) => { failed++; console.error("FAIL:", msg); };
const ok = (c, msg) => { if (!c) fail(msg); };
m["07"].traffic.length = 0;
const pl = P.player, cp = C.pl;
let t = 0;
const step = (n) => { for (let i = 0; i < n; i++) { t += 1 / 60; S.step(1 / 60, t); cp.hp = 100; m["11"].law.stars = 0; } };
const finite = (o) => o.toArray().every(Number.isFinite);
P.session.mode = "foot"; pl.pos.set(30, 0, 0); pl.heading = 0; step(5);

/* 2. the store */
let st = GS.gunShopState();
ok(st.belt && st.belt.id === "tacbelt" && st.belt.free && !st.belt.owned, "store: a free Tactical Belt row, not owned yet");
ok(G.takeBelt(true) && G.nadeState().n === 5, "store: taking the belt fills 5 grenades");
ok(GS.gunShopState().belt.full && G.takeBelt(true) === false, "store: a full belt is FULL (nothing to take)");
G.nadeState().n = 2; GS.takeAll(); ok(G.nadeState().n === 5, "store: TAKE EVERYTHING refills the belt");
step(60);

/* 1. the belt on every body */
const wp = new THREE.Vector3(), lp = new THREE.Vector3();
const bodies = [["classic", null], ["new", null], ["base", { gender: "m", build: "skinny" }], ["base", { gender: "f", build: "fat" }], ["base", { gender: "m", build: "fatmus" }], ["base", { gender: "f", build: "skinny" }]];
for (const [mode, L] of bodies) {
  const name = mode + (L ? " " + L.gender + " " + L.build : "");
  ui.cfgRef.current = { ...(ui.cfgRef.current || {}), charModel: mode };
  if (mode === "base") await BB.baseReady();
  step(2); P.applyLook(pl.rig, { ...DEFAULT_LOOK, ...(L || {}), topType: "tee", botType: "pants" }); WP.selectKey(0); step(40);
  const r = pl.rig, V = r.tacBelt;
  if (!V || !V.g.visible) { fail(name + ": no belt on the body"); continue; }
  r.g.updateMatrixWorld(true);
  const inv = r.hips.matrixWorld.clone().invert();
  const W = V.W;
  ok(V.nades.length === 5 && V.nades.every((s) => s.holder.visible && s.gm.visible), name + ": 5 grenades showing");
  // the belt's height: the waist (hips' own height, give or take)
  const bb = new THREE.Box3();
  V.g.traverse((o) => { if (o.isMesh && o.name === "tac-belt") { o.geometry.computeBoundingBox(); bb.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld); } });
  if (bb.isEmpty()) fail(name + ": no belt strap");
  else { const hy = new THREE.Vector3().setFromMatrixPosition(r.hips.matrixWorld).y; ok(Math.abs((bb.min.y + bb.max.y) / 2 - hy) < 0.18, `${name}: belt at the waist (${((bb.min.y + bb.max.y) / 2).toFixed(2)} vs hips ${hy.toFixed(2)})`); }
  for (let k = 0; k < 5; k++) {
    GB.pouchWorld(r, k, wp); lp.copy(wp).applyMatrix4(inv);
    ok(finite(wp), name + ": pouch " + k + " is a number");
    // round the body from the spine (-180) to the right hip (-90) and a little past it: five pouches take about 120 degrees
    const deg = Math.atan2(lp.x, lp.z - W.cz) * 180 / Math.PI;
    ok(deg < -45, `${name}: pouch ${k} behind on the right (${deg.toFixed(0)} deg)`);
    ok(Math.hypot(lp.x, lp.z - W.cz) > GB.radiusAt(W.wide, deg) - 0.005, `${name}: pouch ${k} outside the body`);
  }
  GB.sheathWorld(r, wp); lp.copy(wp).applyMatrix4(inv);
  const sd = Math.atan2(lp.x, lp.z - W.cz) * 180 / Math.PI;
  ok(sd > 100 && sd < 180, `${name}: knife sheath behind on the left (${sd.toFixed(0)} deg)`);
  ok(Math.hypot(lp.x, lp.z - W.cz) > GB.radiusAt(W.wide, sd) - 0.005, name + ": sheath outside the body");
}
ui.cfgRef.current = { ...(ui.cfgRef.current || {}), charModel: "classic" }; step(2); P.applyLook(pl.rig, { ...DEFAULT_LOOK }); WP.selectKey(1); step(40);
const gun0 = C.WEAPONS[cp.wi].id;

/* 3. a throw */
ok(G.nadeDamage(0.2) > 80 && G.nadeDamage(G.NADE.R * 0.5) < G.nadeDamage(G.NADE.R * 0.2) && G.nadeDamage(G.NADE.R + 0.1) === 0, "falloff: strong close, less further, none past the radius");
PD.peds.splice(1); const foe = PD.peds[0];
Object.assign(foe, { state: "walk", hp: 5000, ko: false, seat: 0, cop: false, fighter: false });
const pinFoe = (x, z) => { foe.pos.set(x, 0, z); if (foe.vel) foe.vel.set(0, 0, 0); };
const booms0 = G.nadeStats.booms;
G.nadeKey(true); let arc = false;
for (let i = 0; i < 120; i++) { pinFoe(80, 80); step(1); if (G.arcInfo.on && G.arcInfo.n > 3) arc = true; }
ok(arc, "throw: the arc preview shows while Z is held");
G.nadeKey(false);
let land = null, minN = 9;
for (let i = 0; i < 360; i++) {
  if (G.grenades[0]) { land = G.grenades[0].pos.clone(); pinFoe(land.x + 1.5, land.z); }
  else pinFoe(land ? land.x + 1.5 : 80, land ? land.z : 80);
  const n = pl.rig.tacBelt.nades.filter((s) => s.holder.visible).length; minN = Math.min(minN, n);
  step(1);
}
ok(G.nadeState().n === 4 && minN === 4, "throw: the belt shows 4 after one throw");
ok(G.nadeStats.booms === booms0 + 1, "throw: one blast");
ok(land && land.distanceTo(pl.pos) > 4, "throw: it flew away from me");
ok(foe.hp < 5000, "throw: a person beside the blast was hurt");
ok(C.WEAPONS[cp.wi].id === gun0, "throw: the gun comes back after");

/* 4. cooking */
G.nadeKey(true); let cooked = false;
for (let i = 0; i < 160; i++) { step(1); if (G.act.cook >= 0 && G.act.cook < G.NADE.fuse) cooked = true; }
ok(cooked, "cook: holding Z lets the spoon go and the fuse runs");
G.nadeKey(false); step(400);
ok(G.nadeState().n === 3, "cook: that grenade came off the belt too");

/* 5. the knife */
pl.pos.set(30, 0, 0); pl.heading = 0; Object.assign(foe, { state: "walk", ko: false, hp: 5000 }); step(30);
K.knifeKey(true); let rightHand = false;
for (let i = 0; i < 90; i++) { step(1); if (K.kact.hand === "r") rightHand = true; }
ok(rightHand && K.kact.ph === "ready", "knife: drawn into the right hand (" + K.kact.ph + ")");
ok(pl.rig.tacBelt.knifeSlot.visible === false, "knife: the sheath shows empty while it's drawn");
const hits0 = K.knifeStats.hits;
for (let n = 0; n < 3; n++) {
  Object.assign(foe, { state: "walk", ko: false });
  const h0 = foe.hp; pinFoe(pl.pos.x, pl.pos.z + 1.0); C.mouse.l = true; step(2); C.mouse.l = false;
  for (let k = 0; k < 45; k++) { pinFoe(pl.pos.x, pl.pos.z + 1.0); step(1); }
  ok(foe.hp < h0, "knife: attack " + n + " hits the person in front");
}
ok(K.knifeStats.hits - hits0 === 3, "knife: 3 hits counted");
for (const b of ["armL", "foreL", "armR", "foreR"]) ok(finite(pl.rig[b].quaternion), "knife: " + b + " is a number");
let mm = G.nadesOut({});
ok(mm.gb === 4 && Array.isArray(mm.kf), "online: my state has the belt (gb " + mm.gb + ") and the knife (kf)");
K.knifeKey(true); step(80);
ok(K.kact.ph === "none" && pl.rig.tacBelt.knifeSlot.visible, "knife: K again puts it back in the sheath");

/* 6. online */
G.throwNow(new THREE.Vector3(pl.pos.x, 1.5, pl.pos.z), new THREE.Vector3(0, 4, 6)); step(3);
mm = G.nadesOut({});
ok(Array.isArray(mm.gq) && mm.gq.length === 1, "online: a grenade in the air is sent");
const friend = P.makeHuman({ skin: 0xd9a878, hair: 0x111522, top: 0x2f5d9c, bottom: 0x333333, shoe: 0xe8e8ea }), p = { h: 0 };   // as 23-online.js builds a friend
m["00"].scene.add(friend.g);
G.posePeerNades(p, friend, { gb: 1 + 2 }, 1 / 60);
ok(friend.tacBelt && friend.tacBelt.g.visible && friend.tacBelt.nades.filter((s) => s.holder.visible).length === 2, "online: a friend's belt shows their 2 grenades");
G.peerNades("f1", { gq: [[7, 40, 2, 40, 0, 1, 3]] }); G.stepPeerGrenades(1 / 60);
ok(G.nadesShown().length === 1, "online: a friend's grenade in the air is drawn");
G.peerNades("f1", {}); ok(G.nadesShown().length === 0, "online: dropped when they stop sending it");
G.posePeerNades(p, friend, {}, 1 / 60);
ok(!friend.tacBelt.g.visible, "online: no belt on a friend who has none");
step(300);

console.log(failed ? `check:grenades FAILED (${failed})` : "check:grenades OK: belt on 6 bodies, store row, throw, cook, knife, online");
process.exit(failed ? 1 : 0);
