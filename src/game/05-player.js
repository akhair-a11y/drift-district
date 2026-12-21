// character rig (faces, hair, hats), look editor apply, pushing/collisions, door enter/exit sequences, roofs you stand on
import * as THREE from "three";
import { doorSeat } from "./seat-fit.js";
import * as HM from "./human-model.js";
import { camera, gfxFlags, remoteVehs, scene } from "./00-scene.js";
import { PLAY, nearColliders, sweepPush, worldTick } from "./01-city-layout.js";
import { landHeightAt } from "./02-city-build.js";
import { attachHeadlights, car, darkTrim, set_car, vehicles } from "./04-vehicles.js";
import { traffic } from "./07-traffic.js";
import { crime } from "./11-wanted.js";
import { MOVING_TOPS } from "./moving-tops.js";
import { NEWMAP } from "./map-mode.js";
import { coastPush } from "./world-edge.js";
import { baseLook } from "./base-body.js";
import { boardArc, boatEnter, boatExitDone, boatExitLocal } from "./boat.js";

// state owned by this file
export let player, chars, appliedLook, session, cV, cV2, seatQ, _vb;
export let standOn, tTop, PCOUNT, pGeoP, pMatP, pAlpha, pAlphaAttr, P_ALPHA;
export let pMesh2, parts, pHead, _q, _m, _s, _c, zeroM;
export let GLOW_HEX;
// setters for other files
export function set_appliedLook(v) { return (appliedLook = v); }

/* ---------------- people: player ---------------- */
export function makeBackLabel(lines, w, h, fontPx, color, bend) {   // bend(x, y): how far each point of the print sits back, so it lies on a curved shirt
  const cv = document.createElement("canvas");
  cv.width = Math.max(64, Math.round((128 * w) / h / 4) * 4); cv.height = 128;   // square pixels: letters keep their shape on any width
  const c2 = cv.getContext("2d");
  c2.textAlign = "center"; c2.textBaseline = "middle";
  c2.font = `900 ${fontPx}px Arial, sans-serif`;
  const widest = Math.max(...lines.map((ln) => c2.measureText(ln).width || 0));
  if (widest > cv.width * 0.94) { fontPx = Math.floor((fontPx * cv.width * 0.94) / widest); c2.font = `900 ${fontPx}px Arial, sans-serif`; }   // shrink to fit, never stretch
  c2.fillStyle = color;
  const lh = fontPx * 1.15;
  lines.forEach((ln, i) =>
    c2.fillText(ln, cv.width / 2, 64 + (i - (lines.length - 1) / 2) * lh));
  const tx = new THREE.CanvasTexture(cv);
  tx.encoding = THREE.sRGBEncoding;
  tx.anisotropy = 4;
  const geo = new THREE.PlaneGeometry(w, h, bend ? 16 : 1, bend ? 4 : 1);
  if (bend) { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, bend(p.getX(i), p.getY(i))); }
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tx, transparent: true }));
}
export function makeHuman(cfg) {
  // shapes come from human-model.js (shared by every character); materials are this character's own colours
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, ...o });
  const DS = THREE.DoubleSide;
  const mats = {
    // matte skin, fabric that doesn't shine, a little sheen on hair, leather-ish jacket and shoes, plastic buttons
    skin: M(cfg.skin, { roughness: 0.74 }), hair: M(cfg.hair, { roughness: 0.46, side: DS }), hairV: M(cfg.hair, { roughness: 0.4, side: DS, vertexColors: true }), top: M(cfg.top, { roughness: 0.93, side: DS }),
    jacket: M(cfg.jacket ?? 0x1d1d22, { roughness: 0.58, side: DS }), bot: M(cfg.bottom, { roughness: 0.95, side: DS }),
    shoe: M(cfg.shoe, { roughness: 0.55 }), sole: M(0xeeeeea, { roughness: 0.9 }), button: M(0xeceae4, { roughness: 0.35 }),
    eye: M(0x3b2a1a, { roughness: 0.25 }), white: M(0xf4f1ea, { roughness: 0.35 }), lip: M(0x9a5048, { roughness: 0.5 }), lash: M(0x121214, { roughness: 0.6 }),
    stub: M(cfg.hair, { roughness: 0.9, transparent: true, opacity: 0.35, depthWrite: false }), hat: M(0x1d1d22, { roughness: 0.88, side: DS }),
    lens: M(0x0b0c10, { roughness: 0.12, metalness: 0.6 }),
  };
  const g = new THREE.Group();
  g.userData.isRig = true;   // seat fitting ignores people
  const hips = new THREE.Group();
  hips.position.y = 0.94;
  g.add(hips);
  const mesh = (parent, geo, mat, y = 0, shadow = true) => { const o = new THREE.Mesh(geo || HM.EMPTY, mat); o.position.y = y; o.castShadow = shadow; parent.add(o); return o; };
  const P = {};   // every swappable part, by name
  P.torso = mesh(hips, HM.torsoGeo(false), mats.top, 0.3);
  P.jacket = mesh(hips, HM.jacketGeo(false), mats.jacket, 0.3);
  P.collar = mesh(hips, HM.collarGeo(false), mats.jacket, 0.3);
  P.teeCollar = mesh(hips, HM.teeCollarGeo(false), mats.top, 0.3, false);
  P.hood = mesh(hips, HM.hoodGeo(), mats.top, 0.3);
  P.pocket = mesh(hips, HM.pocketGeo(false), mats.top, 0.3, false);
  P.shirtCollar = mesh(hips, null, mats.top, 0.3, false);
  P.placket = mesh(hips, null, mats.top, 0.3, false);
  P.buttons = mesh(hips, null, mats.button, 0.3, false);
  P.pelvis = mesh(hips, HM.pelvisGeo(false), mats.bot, -0.05);
  P.backPockets = mesh(hips, HM.backPocketsGeo(false), mats.bot, -0.05, false);
  P.neck = mesh(hips, HM.neckGeo(), mats.skin, 0.51);
  const tw = HM.BUILD.m.tw;
  let label = null;
  const headG = new THREE.Group();
  headG.position.y = 0.7;
  hips.add(headG);
  // the head's meshes hang in headS, scaled to a real head's size in the NEW look (Blender's head is built for that
  // scale, so the code-built hair, hats and beards keep fitting it); headG itself, the joint, never scales
  const headS = new THREE.Group();
  headS.scale.fromArray(HM.HEAD_S[HM.humanMode()]);
  headG.add(headS);
  P.head = mesh(headS, HM.headGeo(false), mats.skin);
  P.ears = mesh(headS, HM.earGeo(false), mats.skin, 0, false);
  P.whites = mesh(headS, null, mats.white, 0, false);
  P.irises = mesh(headS, null, mats.eye, 0, false);
  P.brows = mesh(headS, null, mats.hair, 0, false);
  P.lashes = mesh(headS, null, mats.lash, 0, false);
  P.nose = mesh(headS, null, mats.skin, 0, false);
  P.lips = mesh(headS, null, mats.lip, 0, false);
  const face = {};
  for (const k of ["stubble", "beard", "goatee", "mustache"]) face[k] = mesh(headS, null, k === "stubble" ? mats.stub : mats.hair, 0, false);
  P.hair = mesh(headS, null, mats.hairV);   // the hair itself has painted shading (vertex colours); brows and beards don't
  P.hat = mesh(headS, null, mats.hat);
  P.shades = mesh(headS, HM.shadesGeo(false), mats.lens, 0, false);
  const rig = { g, hips, headG, headS, tw, label, P, face, shades: P.shades, mats, mode: HM.humanMode() };
  for (const s of [-1, 1]) {
    // two-segment arm: shoulder -> elbow -> hand, so guards and punches can bend and extend
    const arm = new THREE.Group();
    arm.position.set(s * HM.BUILD.m.armX, 0.5, 0);
    hips.add(arm);
    const fore = new THREE.Group();
    fore.position.y = -0.27;
    arm.add(fore);
    const A = {
      deltoid: mesh(arm, HM.ARM.deltoid(), mats.top), upper: mesh(arm, HM.ARM.upper(), mats.skin),
      sleeveShort: mesh(arm, HM.ARM.sleeveShort(), mats.top), sleeveLong: mesh(arm, HM.ARM.sleeveLong(), mats.top),
      elbow: mesh(fore, HM.ARM.elbow(), mats.skin), elbowSleeve: mesh(fore, HM.ARM.elbowSleeve(), mats.top),
      fore: mesh(fore, HM.ARM.fore(), mats.skin), sleeveFore: mesh(fore, HM.ARM.sleeveFore(), mats.top),
      cuff: mesh(fore, HM.ARM.cuff(), mats.top, 0, false), hand: mesh(fore, HM.ARM.hand(), mats.skin),
    };
    rig[s < 0 ? "armL" : "armR"] = arm;
    rig[s < 0 ? "foreL" : "foreR"] = fore;
    rig[s < 0 ? "partsL" : "partsR"] = A;
    const leg = new THREE.Group();
    leg.position.set(s * 0.13, -0.05, 0);
    hips.add(leg);
    const shin = new THREE.Group();   // the knee: the shin swings back from here when walking and running
    shin.position.y = HM.KNEE_Y;
    leg.add(shin);
    rig[s < 0 ? "legL" : "legR"] = leg;
    rig[s < 0 ? "shinL" : "shinR"] = shin;
    const sk = HM.splitLeg("skin"), pa = HM.splitLeg("pants"), jo = HM.splitLeg("joggers");
    rig[s < 0 ? "legPartsL" : "legPartsR"] = {
      skin: mesh(leg, sk.top, mats.skin), skinLow: mesh(shin, sk.low, mats.skin),
      pants: mesh(leg, pa.top, mats.bot), pantsLow: mesh(shin, pa.low, mats.bot),
      joggers: mesh(leg, jo.top, mats.bot), joggersLow: mesh(shin, jo.low, mats.bot),
      shorts: mesh(leg, HM.LEG.shorts(), mats.bot), knee: mesh(shin, HM.kneeGeo("pants"), mats.bot),
      shoe: mesh(shin, HM.shoeShin("sneaker"), mats.shoe), sole: mesh(shin, HM.shoeShin("sole"), mats.sole),
    };
  }
  RIGS.add(rig);
  dressMode(rig);
  scene.add(g);
  applyLook(rig, { skin: cfg.skin, hair: cfg.hair, top: cfg.top, bot: cfg.bottom, shoe: cfg.shoe, style: cfg.style || (cfg.hairLen ? "long" : "short"),
    gender: cfg.gender || "m", topType: cfg.topType || "tee", botType: cfg.botType || "pants", shoeType: cfg.shoeType || "sneakers", jacket: cfg.jacket,
    facial: "none", hat: "none", shades: !!cfg.shades, back: cfg.backLabel ? cfg.backLabel.join("\n") : "" });   // the print is built here, curved to the shirt
  return rig;
}
// Settings > Graphics > Character model: "new" (realistic parts made in Blender) or "classic" (the shapes built in code).
// The joints, poses, seats and hitboxes are the same in both: only the meshes on them change.
const RIGS = new Set();
const LIMB_PARTS = ["partsL", "legPartsL"];
function dressMode(rig) {
  const neu = rig.mode === "new";
  rig.headS.scale.fromArray(HM.HEAD_S[rig.mode]);
  // Blender built the limbs for the right side of the screen (the thigh leans in, the palm faces the body): mirrored on the left
  for (const k of LIMB_PARTS) for (const o of Object.values(rig[k])) o.scale.x = neu ? -1 : 1;
  // its parts carry baked shading in vertex colours (every part gets them in the new look)
  for (const m of Object.values(rig.mats)) if (m !== rig.mats.hairV && m.vertexColors !== neu) { m.vertexColors = neu; m.needsUpdate = true; }
  rig.mats.hairV.roughness = neu ? 0.6 : 0.4;   // the realistic hair bakes its own thin highlight: a softer sheen, not a plastic shine
}
export function setCharModel(mode) {
  mode = mode === "classic" ? "classic" : "new";
  HM.setHumanMode(mode);
  for (const rig of RIGS) {
    if (!rig.g.parent) { RIGS.delete(rig); continue; }   // gone from the world (a friend who left)
    if (rig.mode === mode) continue;
    rig.mode = mode;
    rig.g.traverse((o) => { const u = o.isMesh && o.geometry.userData; if (u && u.hmKey) o.geometry = HM.partByKey(u.hmKey, u.hmSub) || o.geometry; });
    dressMode(rig);
    if (rig.look) applyLook(rig, rig.look, true);
  }
}
export function charModelMode() { return HM.humanMode(); }
export function makeChar(cfg) {
  return {
    rig: makeHuman(cfg), pos: new THREE.Vector3(), heading: 0,
    vel: new THREE.Vector3(), walkT: Math.random() * 7,
    animSpeed: 0, seat: 0, lean: 0, reach: 0, attached: false,
    seq: { phase: "idle", t: 0 }, door: -1, path: null,
    down: 0, dvel: new THREE.Vector3(), tilt: 0,
  };
}
// character customisation (from the menu): build, clothes, colours, hair, face, hat, shades, the print on your back
// knees: a person's knees flex most while the leg swings forward, more at a run; a little give when standing
export function bendKnees(r, walkT, amp, still = false) {
  if (!r.shinL) return;
  if (still) { r.shinL.rotation.x = r.shinR.rotation.x = 0; return; }
  const c = Math.cos(walkT);
  r.shinL.rotation.x = 0.05 + amp * (0.3 + 1.35 * Math.max(0, -c));
  r.shinR.rotation.x = 0.05 + amp * (0.3 + 1.35 * Math.max(0, c));
}
export const TOP_TYPES = ["tee", "polo", "shirt", "long", "tank", "hoodie", "jacket"];
export const BOT_TYPES = ["pants", "joggers", "shorts"];   // "pants" are the jeans
const _lipC = new THREE.Color(), _lipT = new THREE.Color(0x8a3a34);
export function applyLook(rig, L, keepLabel = false) {
  if (!L) return;
  const m = rig.mats, P = rig.P;
  if (!P) return;
  rig.look = L;
  const f = L.gender === "f", B = HM.BUILD[f ? "f" : "m"];
  m.skin.color.setHex(L.skin); m.hair.color.setHex(L.hair); if (m.hairV) m.hairV.color.setHex(L.hair); m.top.color.setHex(L.top); m.bot.color.setHex(L.bot); m.shoe.color.setHex(L.shoe);
  m.jacket.color.setHex(L.jacket ?? 0x1d1d22);
  m.lip.color.copy(_lipC.setHex(L.skin)).lerp(_lipT, f ? 0.55 : 0.4);
  m.eye.color.setHex(L.eyes ?? 0x3b2a1a); m.stub.color.setHex(L.hair); m.hat.color.setHex(L.hatCol ?? 0x1d1d22);
  // the colours as chosen (the look studio lights you from these while you shop; see look-studio.js)
  for (const k of ["skin", "hair", "hairV", "top", "bot", "shoe", "jacket", "lip", "eye", "stub", "hat"]) if (m[k]) m[k].userData.base = m[k].color.clone();
  // body build
  P.torso.geometry = HM.torsoGeo(f); P.pelvis.geometry = HM.pelvisGeo(f); P.head.geometry = HM.headGeo(f); P.ears.geometry = HM.earGeo(f);
  const fg = HM.faceGeo(f);
  P.whites.geometry = fg.whites; P.irises.geometry = fg.irises; P.brows.geometry = fg.brows; P.nose.geometry = fg.nose; P.lips.geometry = fg.lips;
  P.lashes.visible = !!fg.lids; if (fg.lids) P.lashes.geometry = fg.lids;
  P.jacket.geometry = HM.jacketGeo(f); P.collar.geometry = HM.collarGeo(f); P.teeCollar.geometry = HM.teeCollarGeo(f); P.pocket.geometry = HM.pocketGeo(f);
  P.shades.geometry = HM.shadesGeo(f);
  rig.armL.position.x = -B.armX; rig.armR.position.x = B.armX;
  // top: tee and polo (short sleeves), button shirt and long sleeve, tank (bare arms), hoodie, open jacket over a tee
  const tt = HM_TOPS.includes(L.topType) ? L.topType : "tee";
  const longS = tt === "long" || tt === "shirt" || tt === "hoodie" || tt === "jacket", sleeveMat = tt === "jacket" ? m.jacket : m.top;
  P.jacket.visible = P.collar.visible = tt === "jacket";
  P.hood.visible = P.pocket.visible = tt === "hoodie";
  P.teeCollar.visible = tt === "tee" || tt === "tank" || tt === "jacket";
  const btn = tt === "polo" || tt === "shirt";
  P.shirtCollar.visible = P.placket.visible = P.buttons.visible = btn;
  if (btn) { const pk = HM.placketGeo(tt, f); P.shirtCollar.geometry = HM.shirtCollarGeo(tt, f); P.placket.geometry = pk.strip; P.buttons.geometry = pk.buttons; }
  for (const A of [rig.partsL, rig.partsR]) {
    A.deltoid.material = tt === "tank" ? m.skin : sleeveMat;
    A.sleeveShort.visible = tt === "tee" || tt === "polo";
    A.sleeveLong.visible = A.elbowSleeve.visible = A.sleeveFore.visible = longS;
    A.cuff.visible = longS && tt !== "hoodie";   // a hoodie's sleeve runs to the wrist with no band
    A.upper.visible = A.elbow.visible = A.fore.visible = !longS;
    A.sleeveLong.material = A.elbowSleeve.material = A.sleeveFore.material = A.cuff.material = sleeveMat;
  }
  // bottoms and shoes
  const bt = BOT_TYPES.includes(L.botType) ? L.botType : "pants", shorts = bt === "shorts", boots = L.shoeType === "boots";
  P.backPockets.visible = bt === "pants"; P.backPockets.geometry = HM.backPocketsGeo(f);
  for (const Lp of [rig.legPartsL, rig.legPartsR]) {
    Lp.shorts.visible = shorts; Lp.pants.visible = Lp.pantsLow.visible = bt === "pants"; Lp.joggers.visible = Lp.joggersLow.visible = bt === "joggers";
    Lp.skin.visible = shorts; Lp.skinLow.visible = bt !== "pants";   // joggers stop above the shoe: the ankle shows
    Lp.knee.geometry = HM.kneeGeo(shorts ? "skin" : bt); Lp.knee.material = shorts ? m.skin : m.bot;
    Lp.shoe.geometry = HM.shoeShin(boots ? "boot" : "sneaker");
  }
  m.sole.color.setHex(boots ? 0x26231f : 0xeeeeea); m.sole.userData.base = m.sole.color.clone();
  // hair: under a cap, beanie or beret, big styles give way to a cropped cut
  let st = HM.HAIR_STYLES.includes(L.style) ? L.style : "short";
  const hat = HM.HATS.includes(L.hat) ? L.hat : "none";
  if (hat !== "none" && HM.HIDES_UNDER_HAT[st] && (hat !== "headband" || st === "sidepart")) st = HM.HIDES_UNDER_HAT[st];   // a headband only flattens the swept top
  const hg = HM.hairGeo(st, f, hat !== "none");
  P.hair.visible = !!hg; if (hg) P.hair.geometry = hg;
  const big = hat === "headband" && (st === "afro" || st === "curly");
  const hgeo = hat === "none" ? null : HM.hatGeo(hat, f, big);
  P.hat.visible = !!hgeo; if (hgeo) P.hat.geometry = hgeo;
  // facial hair
  for (const k in rig.face) {
    const on = L.facial === k || (L.facial === "full" && (k === "beard" || k === "mustache"));
    rig.face[k].visible = on; if (on) rig.face[k].geometry = HM.facialGeo(k, f);
  }
  P.shades.visible = !!L.shades;
  // the print on the back follows the shirt's width
  const text = String(L.back || "").toUpperCase().slice(0, 30);
  const lkey = `${B.tw}${f}${tt === "jacket"}${HM.humanMode()}`;
  if (text !== rig.backText || rig.labelKey !== lkey) {
    rig.backText = text; rig.labelKey = lkey; rig.labelTw = B.tw; rig.tw = B.tw;
    if (rig.label) { rig.hips.remove(rig.label); rig.label.geometry.dispose(); if (rig.label.material.map) rig.label.material.map.dispose(); rig.label.material.dispose(); rig.label = null; }
    const lines = text.split("\n").map((t) => t.trim().slice(0, 14)).filter(Boolean).slice(0, 2);
    if (lines.length) {
      const jk = tt === "jacket", z0 = jk ? (f ? -0.118 : -0.124) : (f ? -0.108 : -0.112);
      // the print is turned to face back, so its own x and z are mirrored: lie it 4 mm off the curved back
      rig.label = makeBackLabel(lines, B.tw * (f ? 0.7 : 0.82), 0.24, lines.length > 1 ? 33 : 40, "#ffffff", (x, y) => z0 - (HM.torsoZ(f, -x, y, true, jk) - 0.004));
      rig.label.position.set(0, 0.3, z0);
      rig.label.rotation.y = Math.PI;
      rig.hips.add(rig.label);
    }
  }
  baseLook(rig);   // R6: the cartoon base bodies (Settings > Graphics > Character model > BASE), see base-body.js
}
const HM_TOPS = TOP_TYPES;
export function vLocalToWorld(v, lx, lz, out) {
  const c = Math.cos(v.heading), s = Math.sin(v.heading);
  return out.set(c * lx + s * lz + v.pos.x, v.pos.y, -s * lx + c * lz + v.pos.z);
}
// distance from a point to an oriented box (0 = touching / inside)
export function boxDist(px, pz, x, z, h, hw, hl) {
  const c = Math.cos(h), s = Math.sin(h);
  const dx = px - x, dz = pz - z;
  const lx = dx * c - dz * s, lz = dx * s + dz * c;
  return Math.hypot(Math.max(Math.abs(lx) - hw, 0), Math.max(Math.abs(lz) - hl, 0));
}
// QA walls: where you were when this step began; pushWorld sweeps from here (then from its own last push this step)
export function markStepStart() {
  player._wpx = player.pos.x; player._wpz = player.pos.z; player._wpy = player.pos.y; player._wpk = worldTick;
}
export function pushWorld(ch, r) {
  ch.pos.x = THREE.MathUtils.clamp(ch.pos.x, PLAY.x0, PLAY.x1);
  ch.pos.z = THREE.MathUtils.clamp(ch.pos.z, PLAY.z0, PLAY.z1);
  if (NEWMAP) { const h = coastPush(ch.pos.x, ch.pos.z, 0.4); if (h) { ch.pos.x += h.nx * h.pen; ch.pos.z += h.nz * h.pen; } }   // stage 27: the coast is the edge
  // QA walls (Dec 14): walls are met along the way you moved since the last step (a sprint on a slow frame, a
  // knockdown slide, a dive), not just where you ended up; twice over so a corner of two walls can't push you into one
  // (only for a character: a body-point probe such as a tumble's head or a prone body's feet is pushed where it is)
  const d = ch.rig && ch._wpk >= worldTick - 1 && Math.abs(ch.pos.y - ch._wpy) < 1.5 ? Math.hypot(ch.pos.x - ch._wpx, ch.pos.z - ch._wpz) : Infinity;
  const px = d < 4 ? ch._wpx : null, pz = d < 4 ? ch._wpz : null;
  for (let pass = 0; pass < 2; pass++)
    for (const c of nearColliders(ch.pos.x, ch.pos.z, 2 + (d < 4 ? d : 0)))
      if (c.h > ch.pos.y + 0.4 && !(c.y0 > ch.pos.y + 1.7)) sweepPush(ch.pos, null, c, r, 0, px, pz);   // skip what you're standing on
  if (ch.rig) { ch._wpx = ch.pos.x; ch._wpz = ch.pos.z; ch._wpy = ch.pos.y; ch._wpk = worldTick; }
}
export function vehTop(v) {   // roof height above the vehicle's base
  if (v.topH == null) {
    if (v.type && v.type.up) v.topH = Math.max(v.type.body[3] + v.type.body[1] / 2, v.type.up[3] + v.type.up[1] / 2) + (v.bodyY || 0) * 0;
    else { v.group.updateMatrixWorld(true); _vb.setFromObject(v.body || v.group); v.topH = THREE.MathUtils.clamp(_vb.max.y - v.group.position.y, 0.8, 3.5); }
  }
  return v.topH;
}
// every car you can bump into on foot: your own world's, plus online friends' cars (parked or driving), which the
// online sync keeps in remoteVehs and which aren't in vehicles (his report: walking straight through a friend's car)
const _allCars = [];
function carsAround() {
  if (!remoteVehs || !remoteVehs.length) return vehicles;
  _allCars.length = 0;
  for (const v of vehicles) _allCars.push(v);
  for (const v of remoteVehs) if (v.group && v.group.visible && v.group.parent && !_allCars.includes(v)) _allCars.push(v);
  return _allCars;
}
// the highest car roof / bonnet under (x, z) you could be standing on (traffic too); remembers which one
export function vehicleTopAt(x, z, y) {
  let g = -1e9; standOn = null;
  for (const v of carsAround()) {
    if (v.isHeli || v.isBike || !v.group.visible || (v === car && session.mode !== "foot")) continue;
    const dx = x - v.pos.x, dz = z - v.pos.z;
    if (Math.abs(dx) > 7 || Math.abs(dz) > 7) continue;
    const c = Math.cos(v.heading), s = Math.sin(v.heading), lx = dx * c - dz * s, lz = dx * s + dz * c;
    if (Math.abs(lx) > v.halfW || Math.abs(lz) > v.halfL) continue;
    let h = v.pos.y + vehTop(v);
    if (v.type && v.type.up) {   // bonnet and boot sit lower than the roof
      const b = v.type.body, u = v.type.up;
      h = v.pos.y + ((Math.abs(lz - u[4]) < u[2] / 2 && Math.abs(lx) < u[0] / 2) ? u[3] + u[1] / 2 : b[3] + b[1] / 2);
    }
    if (h <= y + 0.6 && h > g) { g = h; standOn = v; }
  }
  for (const t of traffic) {
    if (t.mode === "off" || t.type.bike) continue;
    const dx = x - t.pos.x, dz = z - t.pos.z;
    if (Math.abs(dx) > 7 || Math.abs(dz) > 7) continue;
    const c = Math.cos(t.heading), s = Math.sin(t.heading), lx = dx * c - dz * s, lz = dx * s + dz * c;
    const b = t.type.body, u = t.type.up;
    if (Math.abs(lx) > b[0] / 2 || Math.abs(lz) > b[2] / 2) continue;
    const h = (Math.abs(lz - u[4]) < u[2] / 2 && Math.abs(lx) < u[0] / 2) ? u[3] + u[1] / 2 : b[3] + b[1] / 2;
    if (h <= y + 0.6 && h > g) { g = h; standOn = t; }
  }
  for (const o of MOVING_TOPS) {   // stage 22.4: the obstacle course's moving platforms (moving-tops.js)
    if (!o.on) continue;
    const dx = x - o.pos.x, dz = z - o.pos.z, c = Math.cos(o.heading), s = Math.sin(o.heading);
    if (Math.abs(dx * c - dz * s) > o.halfW || Math.abs(dx * s + dz * c) > o.halfL) continue;
    if (o.pos.y <= y + 0.6 && o.pos.y > g) { g = o.pos.y; standOn = o; }
  }
  return g;
}
export function pushFromVehicles(ch) {
  for (const v of carsAround()) {
    const dx = ch.pos.x - v.pos.x, dz = ch.pos.z - v.pos.z;
    if (Math.abs(dx) > 7 || Math.abs(dz) > 7 || Math.abs(v.pos.y - ch.pos.y) > 1.6) continue;
    if (ch === player && !v.isHeli && !v.isBike && ch.pos.y > v.pos.y + vehTop(v) - 0.45) continue;   // up on top of it
    const c = Math.cos(v.heading), s = Math.sin(v.heading);
    let lx = dx * c - dz * s, lz = dx * s + dz * c;
    const HX = v.halfW + 0.37, HZ = v.halfL + 0.4;
    if (Math.abs(lx) < HX && Math.abs(lz) < HZ) {
      if (HX - Math.abs(lx) < HZ - Math.abs(lz)) lx = Math.sign(lx || 1) * HX;
      else lz = Math.sign(lz || 1) * HZ;
      ch.pos.x = v.pos.x + lx * c + lz * s;
      ch.pos.z = v.pos.z - lx * s + lz * c;
    }
  }
}
// waypoints in the car's local frame (so they follow a car that's still rolling)
export function buildDoorPath(ch, v, di) {
  const d = v.doors[di];
  const c = Math.cos(v.heading), s = Math.sin(v.heading);
  const dx = ch.pos.x - v.pos.x, dz = ch.pos.z - v.pos.z;
  const lx = dx * c - dz * s, lz = dx * s + dz * c;
  const ex = v.halfW + 1.05, ez = v.halfL + 1.0;
  const doorZ = d.hingeZ - 0.45;
  const pts = [];
  const mySide = lx >= 0 ? 1 : -1;
  if (mySide !== d.side) {
    // wrong side: walk around whichever bumper is the shorter trip
    const viaFront = Math.abs(ez - lz) + (ez - doorZ);
    const viaRear = Math.abs(-ez - lz) + (doorZ + ez);
    const endZ = viaFront <= viaRear ? ez : -ez;
    pts.push([mySide * ex, endZ], [d.side * ex, endZ]);
  }
  pts.push([d.side * (v.halfW + 1.0), doorZ]);
  return pts;
}
export function nearestVehicle(maxD) {
  let best = null, bd = maxD;
  for (const v of vehicles) {
    if (v.army || v.guard || v.noEnter || v.sharedBerth || v.wreck || (v.kind === "police" && v.ai && v.ai.active && !v.ai.deployed)) continue;
    if (Math.abs(v.pos.y - player.pos.y) > (v.isBoat && player.pos.y > v.pos.y ? 3.4 : 1.6)) continue;   // a helicopter hovering overhead isn't in reach (a boat down beside a dock is)
    if ((v.kind === "ems" || v.kind === "fire") && v.ai && v.ai.active && v.ai.phase !== "work") continue;
    const d = boxDist(player.pos.x, player.pos.z, v.pos.x, v.pos.z, v.heading, v.halfW, v.halfL);
    if (d < bd) { bd = d; best = v; }
  }
  return best;
}
export function startEnter(v) {
  session.mode = "enter";
  set_car(v);                       // camera + headlights follow the car you're getting into
  attachHeadlights(v);
  v.lastUsed = performance.now();
  if (v.kind === "police" && !v.playerCar) { if (v.ai) v.ai.active = false; crime("copcar"); }   // (stage 24: your own cruiser in Police vs Robbers is no crime)
  if ((v.kind === "ems" || v.kind === "fire") && v.ai && v.ai.active) { v.ai.active = false; crime("jack"); }
  v.fallen = false;   // pick the bike back up
  for (const ch of chars) {
    if (v.isBoat) { ch.veh = v; ch.lean = 0; ch.reach = 0; boatEnter(ch, v); continue; }   // stage 28.2: step or climb aboard (boat.js)
    ch.veh = v; ch.door = entryDoor(ch, v);   // the front door on your side; you slide across if it's the passenger's
    ch.path = buildDoorPath(ch, v, ch.door);
    ch.lean = 0; ch.reach = 0;
    ch.seq = { phase: "walk", t: 0 };
  }
}
// which door to get in by: the driver's, or the front passenger door when you're standing on that side
// (then you slide over behind the wheel). Someone still at the wheel has to be pulled out of the driver's door.
export function entryDoor(ch, v) {
  if (!v.doors || v.doors.length < 2 || v.isBike || (v.victim && v.victim.state === "seated")) return 0;
  const c = Math.cos(v.heading), s = Math.sin(v.heading);
  const lx = (ch.pos.x - v.pos.x) * c - (ch.pos.z - v.pos.z) * s;
  const drv = v.doors[0].side;
  if ((lx >= 0 ? 1 : -1) === drv) return 0;
  let best = 0;
  for (let k = 1; k < v.doors.length; k++)
    if (v.doors[k].side === -drv && (best === 0 || v.doors[k].hingeZ > v.doors[best].hingeZ)) best = k;
  return best;
}
export function startExit() {
  session.mode = "exit";
  for (const ch of chars) {
    ch.veh = car; ch.door = 0;
    ch.lean = 0; ch.reach = 0;
    ch.seq = { phase: "open2", t: 0 };
    car.doors[0].target = 1;
  }
}
export function beginSit(ch, v) {
  v.body.attach(ch.rig.g);        // keep world pose, join the car
  ch.attached = true;
  ch.seq.p0 = ch.rig.g.position.clone();
  ch.seq.q0 = ch.rig.g.quaternion.clone();
  ch.seq.phase = "sit"; ch.seq.t = 0;
}
export function updateSeq(ch, dt) {
  const sq = ch.seq, v = ch.veh;
  const d = v.doors[ch.door];
  if (sq.phase === "walk") {          // follow waypoints around the car
    sq.t += dt;
    const last = ch.path.length === 1;
    vLocalToWorld(v, ch.path[0][0], ch.path[0][1], cV);
    cV2.subVectors(cV, ch.pos); cV2.y = 0;
    const dist = cV2.length();
    if (dist < 0.3 || sq.t > 10) {
      if (!last && sq.t <= 10) ch.path.shift();
      else if (v.vel.length() > 1.0) {
        // car still braking to a stop: jog alongside the door
        ch.pos.x = cV.x; ch.pos.z = cV.z;
        ch.heading = v.heading; ch.animSpeed = Math.min(6, v.vel.length());
      } else {
        ch.pos.x = cV.x; ch.pos.z = cV.z;
        ch.animSpeed = 0;
        // square up to the door before reaching for the handle
        vLocalToWorld(v, d.side * v.halfW, d.hingeZ - 0.25, cV2);
        ch.heading = Math.atan2(cV2.x - ch.pos.x, cV2.z - ch.pos.z);
        d.target = 1;
        sq.phase = "open"; sq.t = 0;
      }
    } else {
      cV2.normalize();
      const sp = Math.min(6, 2 + dist * 2);
      ch.pos.addScaledVector(cV2, Math.min(sp * dt, dist));
      ch.heading = Math.atan2(cV2.x, cV2.z);
      ch.animSpeed = sp;
    }
    pushFromVehicles(ch);             // hard guarantee: no clipping
    ch.pos.y = landHeightAt(ch.pos.x, ch.pos.z, ch.pos.y);
  } else if (sq.phase === "open") {   // arm out, pull the handle
    ch.animSpeed = 0;
    ch.reach = Math.min(1, ch.reach + dt * 5);
    if (d.open > 0.82) {
      if (v.victim && v.victim.state === "seated") {
        v.victim.state = "pulled"; v.victim.timer = 0;
        sq.phase = "pull"; sq.t = 0;
      } else beginSit(ch, v);
    }
  } else if (sq.phase === "pull") {   // grab the driver and haul them out
    sq.t += dt;
    ch.reach = 1;
    ch.lean = -0.2 * Math.sin(Math.min(1, sq.t / 0.6) * Math.PI);
    if (!v.victim || v.victim.state !== "pulled" || sq.t > 2) {
      v.victim = null; ch.lean = 0;
      beginSit(ch, v);
    }
  } else if (sq.phase === "sit") {    // duck under the roof, fold in
    sq.t = Math.min(1, sq.t + dt / (v.isBoat ? 1.05 : 0.7));
    const e = sq.t * sq.t * (3 - 2 * sq.t);
    const arc = Math.sin(Math.PI * e);
    ch.reach = Math.max(0, ch.reach - dt * 4);
    ch.lean = arc * 0.55;              // bend forward through the frame
    const st = doorSeat(v, ch.door);     // fitted so nobody pokes out of the car
    cV.set(st.x, st.y, st.z);
    ch.seatRec = st.rec; ch.seatLeg = st.leg ?? 1.5;
    ch.rig.g.position.lerpVectors(sq.p0, cV, e);
    if (v.isBoat) {
      boardArc(ch.rig.g.position, sq.p0, cV, sq.t, v);
      ch.lean = arc * 0.24;
    } else ch.rig.g.position.y -= arc * 0.16; // crouch dip mid-entry
    ch.rig.g.quaternion.copy(sq.q0).slerp(seatQ, e);
    ch.seat = e;
    if (sq.t >= 1) {
      ch.lean = 0; d.target = 0;
      if (ch.door !== 0) { sq.phase = "shift"; sq.t = 0; sq.from = ch.door; }   // came in the passenger side
      else sq.phase = "seated";
    }
  } else if (sq.phase === "shift") {  // slide across the front seats to the wheel
    sq.t = Math.min(1, sq.t + dt / 0.75);
    const e = sq.t * sq.t * (3 - 2 * sq.t), arc = Math.sin(Math.PI * e);
    const a = doorSeat(v, sq.from), b = doorSeat(v, 0);
    ch.rig.g.position.set(a.x + (b.x - a.x) * e, a.y + (b.y - a.y) * e, a.z + (b.z - a.z) * e);
    ch.rig.g.quaternion.copy(seatQ);
    ch.seatRec = Math.max(a.rec + (b.rec - a.rec) * e, Math.max(a.rec, b.rec) * arc);
    ch.seatLeg = (a.leg ?? 1.5) + ((b.leg ?? 1.5) - (a.leg ?? 1.5)) * e;
    if (sq.t >= 1) {
      ch.door = 0; ch.reach = 0;
      ch.rig.g.position.set(b.x, b.y, b.z); ch.rig.g.quaternion.copy(seatQ);
      ch.seatRec = b.rec; ch.seatLeg = b.leg ?? 1.5;
      sq.phase = "seated";
    }
  } else if (sq.phase === "open2") {  // exiting: push the door open
    ch.reach = Math.min(1, ch.reach + dt * 5);
    if (d.open > 0.82) {
      sq.p0 = ch.rig.g.position.clone();
      sq.phase = "out"; sq.t = 0;
    }
  } else if (sq.phase === "out") {    // swing out, duck, stand up
    sq.t = Math.min(1, sq.t + dt / (v.isBoat ? 0.95 : 0.6));
    const e = sq.t * sq.t * (3 - 2 * sq.t);
    const arc = Math.sin(Math.PI * e);
    ch.reach = Math.max(0, 1 - e * 2);
    ch.lean = arc * 0.55;
    if (v.isBoat) { if (sq.t < 0.05 || !sq.bo) sq.bo = boatExitLocal(v, ch, new THREE.Vector3()); cV.copy(sq.bo); }   // onto a dock or into the water (boat.js)
    else cV.set(d.side * (v.halfW + 0.65), 0, d.hingeZ - 0.45);
    ch.rig.g.position.lerpVectors(sq.p0, cV, e);
    if (v.isBoat) {
      boardArc(ch.rig.g.position, cV, sq.p0, 1 - sq.t, v);
      ch.lean = arc * 0.24;
    } else ch.rig.g.position.y -= arc * 0.16;
    ch.seat = 1 - e;
    if (sq.t >= 1) {
      scene.attach(ch.rig.g);
      ch.attached = false;
      ch.lean = 0; ch.reach = 0;
      ch.pos.copy(ch.rig.g.position);
      pushFromVehicles(ch);
      ch.pos.y = landHeightAt(ch.pos.x, ch.pos.z, v.pos.y + 0.5);
      if (v.isBoat) boatExitDone(v, ch);
      ch.heading = v.heading;
      ch.vel.set(0, 0, 0);
      d.target = 0;
      sq.phase = "idle";
    }
  }
}
// Particle emitters share a palette. Small amber flecks are metal, larger ones are flames.
const particleUp = new THREE.Vector3(0, 1, 0), stretch = new THREE.Vector3();
const particleRotation = new THREE.Quaternion();
export function spawnP(x, y, z, vx, vy, vz, size, life, hex, alphaK = 1) {
  const i = pHead;
  pHead = (pHead + 1) % PCOUNT;
  const pt = parts[i];
  pt.p.set(x, y, z);
  pt.v.set(vx, vy, vz);
  pt.life = pt.max = life;
  pt.size = size;
  pt.alive = true;
  pt.alpha = (P_ALPHA[hex] !== undefined ? P_ALPHA[hex] : 0.62) * alphaK;
  pt.spark = hex === 0xffd07a || hex === 0xffc06a || (hex === 0xffc23a && size <= .1);
  pt.water = hex === 0xbceaff || hex === 0xe2f8ff;
  pt.dust = hex === 0xb9a184;
  pt.fire = !pt.spark && (hex === 0xff7a1a || hex === 0xffc23a || hex === 0xffd04a);
  pt.color.setHex(hex).multiplyScalar((0.85 + Math.random() * 0.3) * (gfxFlags.hdr ? GLOW_HEX[hex] || 1 : 1));
}
function uploadParticles(attr, count) {
  attr.updateRange.count = count * attr.itemSize;
  attr.needsUpdate = true;
}
export function updateParts(dt) {
  // Stable simulation slots for emitters, compact draw slots for the GPU.
  let count = 0;
  const range = gfxFlags.hdr ? 165 : 90;
  for (let i = 0; i < PCOUNT; i++) {
    const pt = parts[i];
    if (!pt.alive) continue;
    pt.life -= dt;
    if (pt.life <= 0) {
      pt.alive = false;
      continue;
    }
    const ballistic = pt.spark || pt.water;
    pt.v.y += (ballistic ? -9.81 : pt.dust ? -.65 : pt.fire ? 2.8 : 1.4) * dt;
    pt.v.multiplyScalar(Math.max(0, 1 - (ballistic ? .36 : 1.6) * dt));
    pt.p.addScaledVector(pt.v, dt);
    const d2 = pt.p.distanceToSquared(camera.position);
    if (d2 > range * range) continue;
    const t = 1 - pt.life / pt.max;
    let sc = pt.size * (ballistic ? 1 - .6 * t : .4 + 1.8 * t);
    if (!ballistic && t > .7) sc *= (1 - t) / .3;
    const d = Math.sqrt(d2);
    const alpha = pt.alpha * (pt.spark ? 1 : Math.min(1, t / .12)) * Math.min(1, (1 - t) / .55)
      * THREE.MathUtils.clamp((d - sc - .8) / 4, 0, 1) * Math.min(1, (range - d) / 15);
    if (alpha <= 0) continue;
    particleRotation.identity();
    if (ballistic) {
      const speed = pt.v.length();
      if (speed > .001) particleRotation.setFromUnitVectors(particleUp, stretch.copy(pt.v).multiplyScalar(1 / speed));
      const width = sc * (pt.spark ? .52 : .72);
      _s.set(width, sc + Math.min(sc * 3, speed * .018), width);
    } else {
      _s.set(sc, sc * (pt.dust ? .54 : pt.fire ? 1.35 : 1), sc);
    }
    _m.compose(pt.p, particleRotation, _s);
    pMesh2.setMatrixAt(count, _m);
    pMesh2.setColorAt(count, pt.color);
    pAlpha[count++] = alpha;
  }
  pMesh2.count = count;
  pMesh2.visible = count > 0;
  if (!count) return;
  uploadParticles(pMesh2.instanceMatrix, count);
  uploadParticles(pMesh2.instanceColor, count);
  uploadParticles(pAlphaAttr, count);
}

export function init() {
  player = makeChar({
    skin: 0xd9a878, hair: 0x20242c, top: 0x002a5c, bottom: 0x2b3a55, shoe: 0xe8e8ea,
    backLabel: ["UNIVERSITY", "OF TORONTO"], backFont: 33,   // varsity merch
  });
  chars = [player];
  player.rig.backText = "UNIVERSITY\nOF TORONTO";
  appliedLook = null;
  session = { mode: "foot" };
 // foot | enter | drive | exit

  cV = new THREE.Vector3(), cV2 = new THREE.Vector3();
  seatQ = new THREE.Quaternion();
  _vb = new THREE.Box3();
  standOn = null;
  tTop = (t) => Math.max(t.type.body[3] + t.type.body[1] / 2, t.type.up[3] + t.type.up[1] / 2);
  PCOUNT = 320;
  pGeoP = new THREE.SphereGeometry(1, 6, 5);
  pMatP = new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 1, depthWrite: false,
  });
  pAlpha = new Float32Array(PCOUNT);
  pAlphaAttr = new THREE.InstancedBufferAttribute(pAlpha, 1).setUsage(THREE.DynamicDrawUsage);
  pGeoP.setAttribute("aAlpha", pAlphaAttr);
  pMatP.onBeforeCompile = (sh) => {   // per-particle opacity
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float aAlpha;\nvarying float vAlpha;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvAlpha = aAlpha;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vAlpha;")
      .replace("vec4 diffuseColor = vec4( diffuse, opacity );", "vec4 diffuseColor = vec4( diffuse, opacity * vAlpha );");
  };
  // how opaque each kind of particle starts (smoke is thin, sparks / blood / fire are solid)
  P_ALPHA = { 0x9a9ca4: 0.26, 0x2a2a2e: 0.34, 0xd8d9de: 0.22, 0x777c88: 0.2, 0x9aa0aa: 0.3, 0xb9a184: 0.35, 0xb8b2a8: 0.45 };
  pMesh2 = new THREE.InstancedMesh(pGeoP, pMatP, PCOUNT);
  pMesh2.frustumCulled = false;
  pMesh2.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(pMesh2);
  parts = [];
  for (let i = 0; i < PCOUNT; i++)
    parts.push({ color: new THREE.Color(), p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0, max: 1, size: 1, alive: false, alpha: 0.6 });
  pHead = 0;
  _q = new THREE.Quaternion();
  _m = new THREE.Matrix4();
  _s = new THREE.Vector3();
  _c = new THREE.Color();
  zeroM = new THREE.Matrix4().makeScale(0, 0, 0);
  // Three r128 sizes the color buffer from count on the first setColorAt.
  pMesh2.setColorAt(0, _c);
  pMesh2.instanceColor.setUsage(THREE.DynamicDrawUsage);
  pMesh2.count = 0;
  pMesh2.visible = false;
  // fire, sparks and nitro are emitters: in HDR they get pushed past white so they bloom
  GLOW_HEX = { 0xff7a1a: 2.6, 0xffc23a: 3.2, 0xffd04a: 3.6, 0xffb347: 2.8, 0xffc06a: 3, 0xffd07a: 3.4, 0x4aa8ff: 3.2, 0xc8ecff: 3.6 };
}
