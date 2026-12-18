// R24 (Sir): "give npcs the playable character bodies. male and female randomised and randomised clothing but simple
// stuff dont deck them out, npcs with guns should carry visible holster".
//  - the street people near you are drawn on the very rig players use (makeHuman + applyLook, 05-player.js), so they
//    follow Settings > Graphics > Character model like everyone else: classic, new or BASE (the MakeHuman body with
//    its sliders and its free fitted clothes, base-body.js).
//  - each person gets a random gender, build (muscle and fat sliders), skin and hair colour and a plain everyday
//    outfit: a tee, polo, shirt or hoodie with jeans, joggers or shorts and trainers (BASE: the casual and sport suits,
//    plain shoes), at most one small extra (glasses, a cap or beanie, earrings or a shopping bag). Looks come from a
//    small pool of 24, so the base body's shape and clothing caches stay warm.
//  - an armed person wears a thigh holster with the gun in it (holsters.js, the same as players), draws it when they
//    fight (the hand goes to the thigh, the gun comes up to aim) and puts it back after.
//  - cheap at a distance: only the nearest CROWD.rigs people (within CROWD.near) get a full body; a fixed pool of rigs
//    is handed from person to person, and everyone else stays the light instanced box person (08-peds.js).
// Runs after updatePeds (updateCrowd) and renderPeds (renderCrowd) in 35c-step-world.js. Peds in states this file
// doesn't know (sitting, chatting, in a car, a minigame's enemies, workers) keep their box body; list new on-foot
// states in RIG_STATES.
import * as THREE from "three";
import { scene } from "./00-scene.js";
import { applyLook, bendKnees, makeHuman, zeroM } from "./05-player.js";
import { startedFlag } from "./06-skids-input.js";
import { focusPos } from "./07-traffic.js";
import { ATK, BLOCK_L, BLOCK_R, GUARD_L, GUARD_R, ease, lerp4, pdArm, pdFore, pdGun, pdHair, pdHead, pdLeg, pdPelvis, pdTorso, peds } from "./08-peds.js";
import { simNow } from "./10-damage-explosions.js";
import { law } from "./11-wanted.js";
import { COP_LOOK } from "./12-police.js";
import { WEAPONS, WI, buildWeapon, gunMat, woodMat } from "./18-combat-core.js";
import { gaitAdvance, poseGait } from "./gait.js";
import { updateCarry } from "./holsters.js";
import { rnd, updateFof } from "./npc-fof.js";

export const CROWD = {
  rigs: 10,        // full bodies at once (the nearest people)
  near: 40,        // a person gets a body inside this (metres from the camera's focus)
  far: 48,         // ... and keeps it until further than this
  guns: [["pistol", 0.65], ["revolver", 0.22], ["smg", 0.13]],
  draw: 0.32,      // seconds to draw (and to put it back)
  perFrame: 1,     // bodies handed out per frame
};
export const RIG_STATES = new Set(["walk", "wait", "cross", "flee", "fight", "cover", "cop", "down", "getup",
  "lgo", "lsit", "lstand", "lback", "xwait", "xcross", "spar"]);   // the last row: everyday life (ped-life.js, stage 20.1)
const CALM = new Set(["walk", "wait", "cross", "lgo", "lsit", "lstand", "lback", "xwait", "xcross"]);

// ---------------------------------------------------------------- looks
const pick = (a) => a[Math.floor(rnd() * a.length)];
const wpick = (a) => { let r = rnd() * a.reduce((s, x) => s + x[1], 0); for (const x of a) { r -= x[1]; if (r <= 0) return x[0]; } return a[0][0]; };
const SKIN = [0xf1c8a4, 0xe0ac7e, 0xc68642, 0x8d5524, 0x5c3a1e, 0xf6d5b8, 0xd7a17a, 0xb07a52];
const HAIR = [0x1a1a1f, 0x3b2416, 0x6b4a2b, 0xc9a35a, 0x8a8a8a, 0x2a1a12, 0x7a3a1d, 0x111111];
const TOPC = [0xc23b3b, 0x2f5fa8, 0xe8e2d6, 0x2e2f36, 0x3d7a4f, 0xd9a03a, 0x7a4fa8, 0x5fa8a0, 0xf2f2f2, 0x8a6a4a, 0x50555e, 0x1f3550];
const BOTC = [0x2b3a55, 0x1d1f26, 0x5a4a3a, 0x8a8f96, 0x3f3f46, 0x4a5a3a, 0x33415e];
const SHOEC = [0xe8e8ea, 0x1a1a1c, 0x6b4a2b, 0x2e2f36, 0xb8b2a8];
// plain everyday picks only (Sir: "simple stuff dont deck them out")
const SIMPLE = {
  m: { style: ["short", "buzz", "sidepart", "curly", "afro", "spiky"], top: [["tee", 4], ["polo", 2], ["long", 2], ["hoodie", 2], ["shirt", 1]],
    bot: [["pants", 5], ["joggers", 2], ["shorts", 2]], facial: [["none", 5], ["stubble", 2], ["beard", 1], ["mustache", 1]],
    hair: ["short01", "short02", "short03", "short04", "afro01"], outfit: ["male_casualsuit01", "male_casualsuit02", "male_casualsuit03", "male_casualsuit04", "male_casualsuit05", "male_casualsuit06", "male_worksuit01"],
    shoes: ["shoes01", "shoes02", "shoes03", "shoes04", "shoes05", "shoes06", "punkduck_running_shoes_01", "toigo_ankle_boots_male"],
    extra: [["glasses", "punkduck_glasses_modern_form"], ["hat", "mindfront_patrol_cap"], ["hat", "mindfront_knitted_hat_01"], ["ears", "punkduck_wireless_headset"]] },
  f: { style: ["long", "bob", "pony", "bun", "wavy", "braids", "curly"], top: [["tee", 4], ["long", 2], ["hoodie", 2], ["tank", 1], ["polo", 1]],
    bot: [["pants", 5], ["joggers", 2], ["shorts", 2]], facial: [["none", 1]],
    hair: ["long01", "ponytail01", "bob01", "bob02", "braid01", "rehmanpolanski_hair_bun_brown", "afro01", "toigo_inverted_bob"], outfit: ["female_casualsuit01", "female_casualsuit02", "female_sportsuit01"],
    shoes: ["shoes01", "shoes02", "shoes04", "punkduck_running_shoes_01", "toigo_ankle_boots_female"],
    extra: [["glasses", "punkduck_glasses_modern_form"], ["ears", "toigo_pearl_earrings"], ["bag", "punkduck_shopping_bag01"], ["hat", "mindfront_knitted_hat_01"]] },
};
const OLD_HAT = { mindfront_patrol_cap: "cap", mindfront_knitted_hat_01: "beanie" };
const q = (x) => Math.round(x * 4) / 4;   // sliders on a coarse grid: the base body caches each shape once
function makeLook(g) {
  const S = SIMPLE[g], mus = q(0.2 + rnd() * 0.55), fat = q(0.15 + rnd() * 0.55);
  const L = {
    gender: g, skin: pick(SKIN), hair: pick(HAIR), eyes: pick([0x3b2a1a, 0x2a4a6a, 0x3d5a32, 0x5a3a1a]),
    top: pick(TOPC), bot: pick(BOTC), shoe: pick(SHOEC), jacket: 0x1d1d22, style: pick(S.style),
    topType: wpick(S.top), botType: wpick(S.bot), shoeType: rnd() < 0.18 ? "boots" : "sneakers",
    build: fat > 0.55 ? (mus > 0.55 ? "fatmus" : "fat") : mus > 0.6 ? "muscular" : "skinny",
    facial: wpick(S.facial), hat: "none", hatCol: pick(BOTC), shades: false, back: "",
    mh: { mus, fat, chest: g === "f" ? pick([0.55, 0.7, 0.8]) : 0.5, hips: g === "f" ? pick([0.55, 0.65]) : 0.5, butt: g === "f" ? pick([0.6, 0.7]) : 0.5,
      hair: pick(S.hair), outfit: pick(S.outfit), shoes: pick(S.shoes), hat: "none", glasses: "none", ears: "none", neck: "none", wrist: "none", ankle: "none", bag: "none" },
  };
  if (rnd() < 0.28) {   // at most one small extra
    const [slot, id] = pick(S.extra);
    L.mh[slot] = id;
    if (slot === "hat") L.hat = OLD_HAT[id] || "none";
    if (slot === "glasses") L.shades = rnd() < 0.5;
  }
  return L;
}
let POOL = null;
function lookPool() {
  if (!POOL) { POOL = []; for (let i = 0; i < 24; i++) POOL.push(makeLook(i % 2 ? "f" : "m")); }
  return POOL;
}
// a person's look: one from the pool, in their own colours
export function npcLook() {
  const B = pick(lookPool());
  return { ...B, mh: { ...B.mh }, skin: pick(SKIN), hair: pick(HAIR), top: pick(TOPC), bot: pick(BOTC) };
}
function copLook(i) {
  return { gender: i % 5 === 3 ? "f" : "m", skin: SKIN[i % SKIN.length], hair: 0x111522, eyes: 0x3b2a1a, top: COP_LOOK.top, bot: COP_LOOK.bot, shoe: 0x111111,
    jacket: COP_LOOK.top, style: i % 5 === 3 ? "bun" : "buzz", topType: "shirt", botType: "pants", shoeType: "boots", build: "muscular", facial: "none",
    hat: "cap", hatCol: COP_LOOK.top, shades: false, back: "POLICE",
    mh: { mus: 0.6, fat: 0.3, chest: 0.6, hips: 0.55, butt: 0.6, hair: i % 5 === 3 ? "rehmanpolanski_hair_bun_brown" : "short04", outfit: i % 5 === 3 ? "female_casualsuit02" : "male_worksuit01",
      shoes: i % 5 === 3 ? "toigo_ankle_boots_female" : "toigo_ankle_boots_male", hat: "mindfront_patrol_cap", glasses: "none", ears: "none", neck: "none", wrist: "none", ankle: "none", bag: "none" } };
}

// who a ped is: a new person each time it respawns (it jumps far in one step) or becomes an officer
function identity(p) {
  // a respawn puts the ped somewhere else, walking (a check or a script that moves someone mid-fight isn't a new person)
  const calmNow = CALM.has(p.state);
  const jumped = p._cx != null && calmNow && Math.hypot(p.pos.x - p._cx, p.pos.z - p._cz) > 12;
  p._cx = p.pos.x; p._cz = p.pos.z;
  const id = p.npc;
  if (id && !jumped && id.cop === !!p.cop) return id;
  if (p.cop) { p.npc = { cop: true, look: copLook(p.idx), gun: "pistol", key: "cop" + p.idx }; return p.npc; }
  // a new person on the street
  // armed or not is the game's own roll when the ped is born (08-peds.js respawnPed, about 1 in 11); fight or flight is
  // decided when trouble comes (npc-fof.js), not at birth
  const armed = !!p.armed;
  if (calmNow) { p.fof = null; p.fofDec = null; p.fofCrouch = 0; }
  p.npc = { cop: false, look: npcLook(), gun: armed ? wpick(CROWD.guns) : null, key: "n" + rnd() };
  return p.npc;
}

// ---------------------------------------------------------------- the rig pool
const RIGS = [];
function newEntry() {
  const rig = makeHuman({ skin: 0xd9a878, hair: 0x20242c, top: 0x777777, bottom: 0x333333, shoe: 0x111111 });
  rig.g.visible = false;
  scene.add(rig.g);
  return { rig, ped: null, key: "", gait: { p: rnd(), walkT: 0, k: 0 }, draw: 0, gun: null, gunId: null, carry: { holR: null, holL: null, sling: null, back: null } };
}
function handGun(e, id) {
  if (e.gunId === id) return;
  if (e.gun) { e.rig.foreL.remove(e.gun); e.gun.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); e.gun = null; }
  e.gunId = id;
  if (!id) return;
  e.gun = buildWeapon(WEAPONS[WI[id]], gunMat, woodMat);
  e.gun.position.y = -0.25;
  e.gun.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  e.gun.visible = false;
  e.rig.foreL.add(e.gun);
}
function give(e, p) {
  e.ped = p; p.rigE = e;
  const id = p.npc;
  if (e.key !== id.key) { e.key = id.key; applyLook(e.rig, id.look); e.draw = 0; }
  handGun(e, id.gun);
  e.carry.holR = id.gun;
  e.fresh = true;   // the holster is fitted to the new body on its first frame (one body a frame: see renderCrowd)
  e.rig.g.visible = true;
}
function take(e) { if (e.ped) e.ped.rigE = null; e.ped = null; e.rig.g.visible = false; }
const eligible = (p) => p.seat === 0 && !p.mg && !p.worker && !p.emsBy && RIG_STATES.has(p.state);

// behind the loading screen: dress a spare body in every look of the pool once (one a frame), so the first time a
// look shows up in play its pieces are already built (a first-time dressing can take 30-50 ms: a hitch)
let warmRig = null, warmI = 0;
function warmLooks() {
  const P = lookPool(), n = P.length + 2;
  if (warmI >= n) { if (warmRig) { scene.remove(warmRig.g); warmRig = null; } return; }
  if (!warmRig) { warmRig = makeHuman({ skin: 0xd9a878, hair: 0x20242c, top: 0x777777, bottom: 0x333333, shoe: 0x111111 }); warmRig.g.visible = false; scene.add(warmRig.g); }
  applyLook(warmRig, warmI < P.length ? P[warmI] : copLook(warmI === P.length ? 0 : 3));
  if (warmI < CROWD.guns.length) updateCarry(warmRig, { holR: CROWD.guns[warmI][0], holL: null, sling: null, back: null }, null, false, 1);
  if (warmI < CROWD.rigs && RIGS.length < CROWD.rigs) RIGS.push(newEntry());   // the pool's bodies too
  warmI++;
}
// dressing and posing bodies (makeHuman, applyLook, holsters, gait) draws random numbers: give that work its own stream,
// so the game's shared Math.random (seeded in checks) runs the same with or without the crowd
let _cs = 0x0c40d5 >>> 0;
function crowdRand() { _cs = (_cs + 0x6d2b79f5) >>> 0; let t = _cs; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
function ownDice(fn, dt) { const R = Math.random; Math.random = crowdRand; try { fn(dt); } finally { Math.random = R; } }
export function updateCrowd(dt) { ownDice(stepCrowd, dt); }
export function renderCrowd(dt) { ownDice(drawCrowd, dt); }
let crowdFrames = 0;
function stepCrowd(dt) {
  updateFof(peds, dt);
  // warm a few frames in, after the player's own body and holsters are built: shared caches (gun models) are then
  // filled by the player first, as without the crowd, and the shared random stream runs the same
  if (++crowdFrames > 3 && (!startedFlag || warmI < lookPool().length + 2)) warmLooks();
  for (const p of peds) if (!p.worker && !p.mg && !p.emsBy) identity(p);
  // who keeps a body, who gets one: the nearest first
  for (const e of RIGS) {
    const p = e.ped;
    if (p && (!eligible(p) || Math.hypot(p.pos.x - focusPos.x, p.pos.z - focusPos.z) > CROWD.far || !p.npc || p.npc.key !== e.key)) take(e);
  }
  const want = [];
  for (const p of peds) {
    if (p.rigE || !eligible(p) || !p.npc) continue;
    const d = Math.hypot(p.pos.x - focusPos.x, p.pos.z - focusPos.z);
    if (d < CROWD.near) want.push([d, p]);
  }
  if (!want.length) return;
  want.sort((a, b) => a[0] - b[0]);
  // one new body a frame (dressing a body is the costly part: a crowd fills in over a few frames, no hitch)
  for (const [d, p] of want.slice(0, CROWD.perFrame)) {
    let e = RIGS.find((r) => !r.ped);
    if (!e && RIGS.length < CROWD.rigs) { e = newEntry(); RIGS.push(e); }
    if (!e) {   // all in use: take the furthest one if this person is clearly nearer
      let far = null, fd = d + 6;
      for (const r of RIGS) { const rd = Math.hypot(r.ped.pos.x - focusPos.x, r.ped.pos.z - focusPos.z); if (rd > fd) { fd = rd; far = r; } }
      if (!far) break;
      take(far); e = far;
    }
    give(e, p);
  }
}

// ---------------------------------------------------------------- posing (the same poses the box people use)
const aL = [0, 0, 0, 0], aR = [0, 0, 0, 0];
const AIM_L = [-1.52, 0, 0.25, 0], AIM_R = [-1.15, 0, -0.55, -0.7];
const REACH_L = [0.32, 0, 0.32, -0.55];   // the gun hand at the right thigh (drawing / holstering)
function setArm(arm, fore, a) { arm.rotation.set(a[0], a[1], a[2]); fore.rotation.set(a[3], 0, 0); }
function poseRig(e, dt) {
  const p = e.ped, r = e.rig, id = p.npc;
  const down = p.state === "down" || p.state === "getup";
  const sprawl = down ? -p.tilt / (Math.PI / 2) : 0;
  const brawl = ((p.state === "fight" && !p.armed) || p.state === "spar") && !down;
  const wantsGun = !!id.gun && !down && (p.shootT > 0 || (p.armed && p.state === "fight") || (p.cop && p.state === "cop" && law.stars >= 2) || p.fofAim > 0);
  e.draw = THREE.MathUtils.clamp(e.draw + (wantsGun ? 1 : -1) * dt / CROWD.draw, 0, 1);
  // the body: where the ped is, tipped over when it's down
  const sc = p.scale || 1;
  r.g.scale.setScalar(sc);
  r.g.position.set(p.pos.x, p.pos.y + (p.lift || 0), p.pos.z);
  r.g.rotation.set(p.tilt || 0, p.heading, 0, "YXZ");
  r.hips.rotation.set(0, 0, 0); r.headG.rotation.set(0, 0, 0);
  r.legL.rotation.set(0, 0, 0); r.legR.rotation.set(0, 0, 0);
  r.armL.rotation.set(0, 0, 0.05); r.armR.rotation.set(0, 0, -0.05);
  r.foreL.rotation.set(0, 0, 0); r.foreR.rotation.set(0, 0, 0);
  // legs: the players' planted-feet gait at the ped's speed, crouched in cover
  const v = down ? 0 : (p.animSpeed || 0) / sc;
  if (!down) {
    const c = Math.cos(p.heading), s = Math.sin(p.heading);
    const vx = (p.strideX ?? s * v * sc) / sc, vz = (p.strideZ ?? c * v * sc) / sc;
    const g = gaitAdvance(e.gait, v, dt);
    r.hips.position.y = poseGait(r, e.gait, g, vx * c - vz * s, vx * s + vz * c, v, 0.36 * (p.fofCrouch || 0) + (brawl ? 0.07 : 0), e.draw);
  } else {
    r.hips.position.y = 0.94;
    r.legL.rotation.x = -sprawl * 0.15; r.legR.rotation.x = -sprawl * 0.1 - 0.12;
    bendKnees(r, 0, 0, true);
    setArm(r.armL, r.foreL, [-sprawl * 2.6, 0, 0.06 + sprawl * 0.4, -0.22]);
    setArm(r.armR, r.foreR, [-sprawl * 2.6, 0, -0.06 - sprawl * 0.4, -0.22]);
    if (p.pos.y - (p._gy ?? p.pos.y) > 0.04) {   // flailing mid-fall
      const f = Math.sin(simNow * 17 + p.idx) * 0.5;
      setArm(r.armL, r.foreL, [-2.5 + f, 0, -0.5, -0.5]); setArm(r.armR, r.foreR, [-2.5 - f, 0, 0.5, -0.5]);
    }
  }
  let lean = (p.lean || 0) + 0.25 * (p.fofCrouch || 0) * (1 - e.draw), twist = 0, headX = 0, headY = 0;
  // on a bench (ped-life.js eases p.sitB in and out): hips down, thighs forward, shins hanging, hands in the lap
  const sit = down ? 0 : p.sitB || 0;
  if (sit > 0) {
    r.hips.position.y = THREE.MathUtils.lerp(r.hips.position.y, 0.42, sit);
    for (const L of [r.legL, r.legR]) L.rotation.x = THREE.MathUtils.lerp(L.rotation.x, -1.5, sit);
    if (r.shinL) for (const S of [r.shinL, r.shinR]) S.rotation.x = THREE.MathUtils.lerp(S.rotation.x, 1.45, sit);
    for (const [A, F] of [[r.armL, r.foreL], [r.armR, r.foreR]]) { A.rotation.x = THREE.MathUtils.lerp(A.rotation.x, -0.7, sit); F.rotation.x = THREE.MathUtils.lerp(F.rotation.x, -0.72, sit); }
  }
  // standing about (ped-life.js): on the phone, looking in a window, chatting, staring at a crash, taking in the view
  if (p.state === "lstand" && p.lpose && !down && e.draw === 0) {
    const t = simNow + p.idx * 1.37;
    aL[0] = r.armL.rotation.x; aL[1] = 0; aL[2] = r.armL.rotation.z; aL[3] = r.foreL.rotation.x;
    aR[0] = r.armR.rotation.x; aR[1] = 0; aR[2] = r.armR.rotation.z; aR[3] = r.foreR.rotation.x;
    if (p.lpose === "phone") { aR[0] = -1.25; aR[2] = -0.45; aR[3] = -2.0; headX = 0.12; headY = -0.12 + Math.sin(t * 0.7) * 0.08; }
    else if (p.lpose === "browse") { headX = 0.1; headY = Math.sin(t * 0.55) * 0.4; aL[0] = 0.25; aR[0] = 0.25; aL[3] = aR[3] = -0.35; }
    else if (p.lpose === "chat") {
      if ((p.ltalk || 0) > 0) { aR[0] = -0.55 + Math.sin(t * 3.1) * 0.25; aR[2] = -0.2; aR[3] = -1.25 + Math.sin(t * 2.2) * 0.2; aL[0] = -0.3 + Math.sin(t * 2.4) * 0.18; aL[3] = -0.9; headX = Math.sin(t * 4.2) * 0.07; }
      else { aL[2] = 0.5; aL[3] = -1.55; aR[2] = -0.5; aR[3] = -1.55; headX = 0.05 + Math.max(0, Math.sin(t * 1.9)) * 0.1; }
    } else if (p.lpose === "gawk") { aR[0] = -1.05; aR[2] = -0.12; aR[3] = -1.95; headX = -0.06; lean -= 0.05; }
    else headY = Math.sin(t * 0.45) * 0.5;
    setArm(r.armL, r.foreL, aL); setArm(r.armR, r.foreR, aR);
  }
  // arms: a fighter's guard and punches (as 08-peds.js draws them)
  if (brawl && GUARD_L) {
    const blocking = p.fs === "block";
    lerp4(aL, aL, blocking ? BLOCK_L : GUARD_L, 1); lerp4(aR, aR, blocking ? BLOCK_R : GUARD_R, 1);
    const a = ATK[p.atkKind || "jab"];
    if (a && p.fs === "windup") {
      const k = ease(Math.min(1, 1 - p.fsT / p.fsDur));
      lerp4(a.side ? aR : aL, a.side ? GUARD_R : GUARD_L, a.wind, k);
      twist = a.tw[0] * k; lean -= 0.12 * k * (a.pw || 1);
    } else if (a && p.fs === "strike") {
      const k = 1 - p.fsT / p.fsDur, s = k < 0.35 ? ease(k / 0.35) : 1 - ease((k - 0.35) / 0.65);
      lerp4(a.side ? aR : aL, a.side ? GUARD_R : GUARD_L, a.hit, s);
      twist = a.tw[1] * s; lean += 0.24 * s * (a.pw || 1);
    } else if (p.fs === "stagger") {
      const k = p.fsT / (p.fsDur || 0.4);
      aL[0] += 0.4 * k; aR[0] += 0.4 * k; aL[3] += 0.8 * k; aR[3] += 0.8 * k;
    }
    lean += 0.1;
    setArm(r.armL, r.foreL, aL); setArm(r.armR, r.foreR, aR);
  } else if (!down && e.draw > 0) {
    // drawing: the gun hand goes down to the thigh, takes the gun and brings it up to aim; the other hand joins
    const k = e.draw;
    if (k < 0.5) { lerp4(aL, [r.armL.rotation.x, 0, r.armL.rotation.z, r.foreL.rotation.x], REACH_L, ease(k * 2)); setArm(r.armL, r.foreL, aL); }
    else {
      lerp4(aL, REACH_L, AIM_L, ease((k - 0.5) * 2)); setArm(r.armL, r.foreL, aL);
      lerp4(aR, [r.armR.rotation.x, 0, r.armR.rotation.z, r.foreR.rotation.x], AIM_R, ease((k - 0.5) * 2)); setArm(r.armR, r.foreR, aR);
    }
  }
  // hit reactions: the head snaps, the body rocks
  if (p.react > 0 && !down) {
    const k = Math.min(1, p.react / 0.42), rs = Math.sin(k * Math.PI * 0.5) * (p.reactAmp || 1);
    if (p.reactKind === "hook") { headY = p.reactSide * 0.75 * rs; twist += p.reactSide * 0.35 * rs; lean -= 0.12 * rs; }
    else if (p.reactKind === "upper") { headX = -0.9 * rs; lean -= 0.45 * rs; }
    else if (p.reactKind === "body") { lean += 0.5 * rs; headX = 0.25 * rs; }
    else { headX = -0.55 * rs; lean -= 0.28 * rs; }
  }
  if (p.sw && p.sw.on && !down) { lean += p.sw.l; twist += p.sw.t; headX += p.sw.hx; headY += p.sw.hy; }
  // Layer reactions over the same torso rotation that planted the feet.
  r.hips.rotation.x += lean;
  r.hips.rotation.y += twist;
  if (!down) { r.legL.rotation.x -= lean; r.legR.rotation.x -= lean; }   // the feet stay planted when the body leans
  r.headG.rotation.x += headX - lean * 0.5; r.headG.rotation.y += headY;
  // the gun: in the hand once it's out of the holster, otherwise in the holster on the right thigh
  const out = e.draw >= 0.5;
  if (e.gun) e.gun.visible = out;
  if ((id.gun || e.carry.shown) && (!e.fresh || carryBudget > 0)) {
    if (e.fresh) carryBudget--;
    e.fresh = false;
    updateCarry(r, e.carry, out ? id.gun : null, false, dt);
    e.carry.shown = !!id.gun;
  }
}
let carryBudget = 1;
function drawCrowd(dt) {
  carryBudget = 1;
  for (const e of RIGS) {
    const p = e.ped;
    if (!p) continue;
    poseRig(e, dt);
    p._gy = p.pos.y;
    // the box person under the body goes away
    const i = p.idx;
    for (const m of [pdTorso, pdPelvis, pdHead, pdHair, pdGun]) m.setMatrixAt(i, zeroM);
    for (const m of [pdArm, pdFore, pdLeg]) { m.setMatrixAt(i * 2, zeroM); m.setMatrixAt(i * 2 + 1, zeroM); }
  }
}
// for checks and the perf HUD
export const crowdRigs = () => RIGS;
export const _test = { identity, makeLook, eligible, poseRig };
