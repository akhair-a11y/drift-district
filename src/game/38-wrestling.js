// DD Arena wrestling: the venue (arena-model.js), climbing in and out of the ring, the four NPC wrestlers at ringside
// and one-on-one matches (moves and poses live in wrestle-moves.js). Nothing here runs a frame of logic unless you're
// at the arena or in a match. During a match: wrestling controls, no guns or street fighting, no wanted level,
// ring attire; everything is put back afterwards.
import * as THREE from "three";
import { ui } from "./ctx.js";
import { net, online, scene } from "./00-scene.js";
import { site } from "./world-sites.js";
import { landHeightAt } from "./02-city-build.js";
import { applyLook, makeHuman, player, session } from "./05-player.js";
import { keys } from "./06-skids-input.js";
import { set_camShake, camShake } from "./10-damage-explosions.js";
import { law } from "./11-wanted.js";
import { flash } from "./14-law-loop.js";
import { god, gunGroup, mouse, pl } from "./18-combat-core.js";
import { makeNameTag, netDirect } from "./23-online.js";
import { sfxPunch as _sfxPunch, sfxRing as _sfxRing } from "./37-audio.js";
import { RING, buildArena } from "./arena-model.js";
import { configureEconomy, econ, onEcon, prizeId, requestPrize, serverMoney } from "./economy.js";   // 33.2
import { objActive, objBegin, objEnd, objPaid, objProgress, objStep } from "./objectives.js";   // 40.6: the objective tracker
import { FIN_MULT, MOVES, MOVE_NAMES, RISE_F, STYLES, STYLE_KEYS, grappleEnd, poseFighter } from "./wrestle-moves.js";

// state owned by this file
export let arena, hold, match, wrestlers, wallet;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const ease = (t) => t * t * (3 - 2 * t);
const rnd = (a, b) => a + Math.random() * (b - a);
const angW = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

export const ARENA_BLOCK = [4, 6];
export const PRIZE = { win: 500, lose: 50 };
const NPC_SPOTS = [[-5.4, 5.4], [5.4, 5.4], [-5.4, -5.4], [5.4, -5.4]];   // ringside, inside the barricades
const COUNT_GAP = 0.85;   // seconds between ONE, TWO, THREE

// ring-local position of a point (x, z)
export function ringLocal(x, z) { return { x: x - arena.cx, z: z - arena.cz }; }
export function inRing(x, z, y) {
  const l = ringLocal(x, z);
  return Math.abs(l.x) < RING.rope && Math.abs(l.z) < RING.rope && y > RING.floor - 0.3;
}
export function nearArena(x, z, r = 18) { return arena && Math.abs(x - arena.cx) < r && Math.abs(z - arena.cz) < r; }

/* =====================================================================================================
   climbing in and out of the ring (outside a match)
   ===================================================================================================== */
export function ringMove() {
  if (!arena || match || session.mode !== "foot" || player.air || player.down > 0 || player.tumble || hold) return null;
  const l = ringLocal(player.pos.x, player.pos.z), y = player.pos.y, F = RING.floor;
  const ax = Math.abs(l.x), az = Math.abs(l.z), m = Math.max(ax, az);
  const side = ax > az ? { x: Math.sign(l.x), z: 0 } : { x: 0, z: Math.sign(l.z) };
  const along = ax > az ? l.z : l.x;
  if (Math.abs(along) > RING.rope - 0.35) return null;               // corner posts in the way
  const at = (r) => ({ x: arena.cx + (side.x ? side.x * r : along), z: arena.cz + (side.z ? side.z * r : along) });
  if (y > F - 0.3 && m < RING.rope && m > RING.inner - 0.9)          // inside, by the ropes: out onto the apron
    return { kind: "out", label: "CLIMB OUT", to: at(RING.rope + 0.36), y: F, face: Math.atan2(side.x, side.z) };
  if (y > F - 0.3 && m >= RING.rope && m <= RING.apron + 0.1)        // on the apron: in through the ropes, or down
    return { kind: "in", label: "CLIMB IN", to: at(RING.inner - 0.3), y: F, face: Math.atan2(-side.x, -side.z),
      down: { to: at(RING.apron + 0.7), y: 0 } };
  if (y < 0.4 && m > RING.apron && m < RING.apron + 1.3)             // on the floor beside the ring: up onto the apron
    return { kind: "up", label: "CLIMB ONTO THE APRON", to: at(RING.rope + 0.36), y: F, face: Math.atan2(-side.x, -side.z) };
  return null;
}
export function startRingMove(back = false) {
  const mv = ringMove();
  if (!mv) return false;
  const tgt = back && mv.down ? mv.down : mv;
  hold = { kind: "climb", t: 0, T: tgt.y > player.pos.y + 0.3 ? 0.75 : 0.55,
    x0: player.pos.x, y0: player.pos.y, z0: player.pos.z, x1: tgt.to.x, y1: tgt.y, z1: tgt.to.z,
    h: back ? mv.face + Math.PI : mv.face };
  return true;
}
// per-frame, from the on-foot step: the scripted climb, or a match (your normal movement is off while either runs)
export function stepHold(dt) {
  if (match) { player.vel.set(0, 0, 0); player.animSpeed = 0; return true; }
  if (!hold) return false;
  if (session.mode !== "foot") { hold = null; return false; }
  const c = hold;
  c.t += dt;
  const k = clamp(c.t / c.T, 0, 1), e = ease(k);
  player.pos.x = c.x0 + (c.x1 - c.x0) * e;
  player.pos.z = c.z0 + (c.z1 - c.z0) * e;
  player.pos.y = c.y0 + (c.y1 - c.y0) * ease(clamp(k * 1.6, 0, 1)) + Math.sin(k * Math.PI) * 0.35;
  player.heading += angW(c.h - player.heading) * Math.min(1, 12 * dt);
  player.vel.set(0, 0, 0); player.animSpeed = 0;
  if (k >= 1) { player.pos.y = Math.max(c.y1, landHeightAt(player.pos.x, player.pos.z, c.y1 + 0.2)); hold = null; }
  return true;
}

/* =====================================================================================================
   the four wrestlers at ringside
   ===================================================================================================== */
// ring attire on any rig, keeping the person's own face, skin and hair (L = their look)
const _maskMats = {};
function dressRig(rig, styleKey, L) {
  const S = STYLES[styleKey], A = S.look;
  const look = { ...L, topType: "tank", top: A.top === "bare" ? L.skin : A.top, bot: A.bot, botType: A.botType, shoe: A.shoe, shoeType: A.shoeType,
    hat: "none", shades: false, back: "" };
  applyLook(rig, look);
  // knee pads, wrist tape, a mask
  for (const Lp of [rig.legPartsL, rig.legPartsR]) if (Lp && Lp.knee) {
    if (A.pads) { Lp.knee.userData.wrMat ??= Lp.knee.material; Lp.knee.material = padMat(A.pads); }
  }
  for (const Ap of [rig.partsL, rig.partsR]) if (Ap && Ap.cuff) {
    Ap.cuff.visible = !!A.tape; if (A.tape) Ap.cuff.material = padMat(A.tape);
  }
  if (A.mask && rig.P && rig.P.head) {
    let m = rig.wrMask;
    if (!m) { m = rig.wrMask = new THREE.Mesh(rig.P.head.geometry, maskMat(A.mask)); rig.P.head.parent.add(m); }
    m.geometry = rig.P.head.geometry; m.position.copy(rig.P.head.position); m.rotation.copy(rig.P.head.rotation);
    m.scale.copy(rig.P.head.scale).multiplyScalar(1.035); m.visible = true;
    for (const k of ["whites", "irises"]) if (rig.P[k]) { rig.P[k].userData.wrZ ??= rig.P[k].position.z; rig.P[k].position.z = rig.P[k].userData.wrZ + 0.012; }
    if (rig.P.hair) rig.P.hair.visible = false;
  } else if (rig.wrMask) rig.wrMask.visible = false;
}
function undressRig(rig, L) {
  for (const Lp of [rig.legPartsL, rig.legPartsR]) if (Lp && Lp.knee && Lp.knee.userData.wrMat) { Lp.knee.material = Lp.knee.userData.wrMat; delete Lp.knee.userData.wrMat; }
  if (rig.wrMask) rig.wrMask.visible = false;
  for (const k of ["whites", "irises"]) if (rig.P && rig.P[k] && rig.P[k].userData.wrZ != null) rig.P[k].position.z = rig.P[k].userData.wrZ;
  rig.g.scale.set(1, 1, 1);
  applyLook(rig, L);
}
const _pads = {};
function padMat(c) { return (_pads[c] ??= new THREE.MeshStandardMaterial({ color: c, roughness: 0.75 })); }
function maskMat([a, b]) {
  const k = a + "_" + b;
  if (_maskMats[k]) return _maskMats[k];
  const c = document.createElement("canvas"); c.width = 128; c.height = 64;
  const g = c.getContext("2d");
  g.fillStyle = "#" + a.toString(16).padStart(6, "0"); g.fillRect(0, 0, 128, 64);
  g.fillStyle = "#" + b.toString(16).padStart(6, "0");
  for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(i * 22, 0); g.lineTo(i * 22 + 11, 64); g.lineTo(i * 22 + 4, 64); g.lineTo(i * 22 - 7, 0); g.fill(); }
  const tex = new THREE.CanvasTexture(c); tex.encoding = THREE.sRGBEncoding;
  return (_maskMats[k] = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex, roughness: 0.5 }));
}
const NPC_LOOKS = {
  titan: { skin: 0x8d5a3b, hair: 0x0d0d0f, style: "buzz", facial: "full", gender: "m", eyes: 0x1a1410 },
  phantom: { skin: 0xe8bc96, hair: 0x20242c, style: "short", facial: "none", gender: "m", eyes: 0x3b2a1a },
  viper: { skin: 0xc68e62, hair: 0x0d0d0f, style: "sidepart", facial: "stubble", gender: "m", eyes: 0x3b2a1a },
  surgeon: { skin: 0xf3d2b3, hair: 0xb88a4a, style: "short", facial: "mustache", gender: "m", eyes: 0x2f6fd8 },
};
function npcLook(k) { return { ...ui.lookRef.current, ...NPC_LOOKS[k], jacket: 0x1d1d22, hatCol: 0x1d1d22 }; }

function makeWrestlers() {
  return STYLE_KEYS.map((k, i) => {
    const S = STYLES[k], rig = makeHuman({ skin: 0xd9a878, hair: 0x20242c, top: 0x222222, bottom: 0x222222, shoe: 0x111111 });
    dressRig(rig, k, npcLook(k));
    scene.add(rig.g);
    const [lx, lz] = NPC_SPOTS[i];
    const w = { key: k, S, rig, x: arena.cx + lx, z: arena.cz + lz, h: Math.atan2(-lx, -lz) + (lx > 0 ? -0.5 : 0.5), ph: i * 1.7,
      tag: makeNameTag(`${S.name} · ${S.kind}`), busy: false };
    w.tag.visible = false;
    return w;
  });
}
function nearWrestler() {
  if (!wrestlers || match || session.mode !== "foot" || player.air || player.down > 0 || hold) return null;
  let best = null, bd = 2.3;
  for (const w of wrestlers) {
    if (w.busy) continue;
    const d = Math.hypot(player.pos.x - w.x, player.pos.z - w.z);
    if (d < bd && Math.abs(player.pos.y - 0) < 0.6) { bd = d; best = w; }
  }
  return best;
}
// why you can't fight right now ("" = you can)
function cantFight() {
  if (law.stars > 0) return "LOSE THE COPS FIRST";
  if (match || ringBusy()) return "THE RING IS IN USE";
  return "";
}

/* =====================================================================================================
   a match
   ===================================================================================================== */
function newFighter(id, name, styleKey, rig, isPlayer) {
  const S = STYLES[styleKey];
  return { id, name, S, rig, isPlayer, sc: S.scale, x: 0, z: 0, h: 0, hp: 100, stm: 100, mom: 0,
    st: "idle", t: 0, T: 0, mv: null, hit: false, combo: 0, comboT: 0, run: 0, walk: 0, wt: 0, ph: Math.random() * 6,
    ax: 0, az: 0, ah: 0, down: 0, revWin: 0, revCD: 0, revOk: false, fin: false, dd: 3, ai: isPlayer ? null : { think: 0, plan: null, want: 0 },
    hurt: false };
}

export function startMatch(w) {
  if (!w || match || cantFight()) return false;
  const L = ui.lookRef.current, styleKey = savedStyle();
  const a = newFighter("a", String((net && net.name) || "YOU").toUpperCase().slice(0, 16), styleKey, player.rig, true);
  const b = newFighter("b", w.S.name, w.key, w.rig, false);
  a.opp = b; b.opp = a;
  const F = RING.floor;
  a.x = arena.cx; a.z = arena.cz - 2.2; a.h = 0;
  b.x = arena.cx; b.z = arena.cz + 2.2; b.h = Math.PI;
  dressRig(player.rig, styleKey, L);
  w.busy = true; w.tag.visible = false;
  match = { phase: "pick", t: 0, pend: {}, in: { mx: 0, mz: 0 }, camYaw: 0, a, b, npc: w, winner: null, count: 0, pinT: 0, kick: null, F, prevL: false, prevR: false, styleKey,
    saved: { hp: pl.hp, gun: gunGroup ? gunGroup.visible : true }, msg: "", msgT: 0, shake: 0, pickT: 0 };
  hold = null;
  player.pos.set(a.x, F, a.z); player.heading = 0;
  if (gunGroup) gunGroup.visible = false;
  pl.atk = null; pl.block = false; keys.atk = false;
  hudShow(true);
  return true;
}
function savedStyle() { try { const k = localStorage.getItem("dd_wrstyle"); return STYLES[k] ? k : "viper"; } catch (e) { return "viper"; } }
// pick your wrestling style (you keep your own face and build; the style sets your moves and ring gear)
export function pickStyle(k) {
  const m = match;
  if (!m || m.phase !== "pick" || !STYLES[k]) return;
  m.styleKey = k;
  try { localStorage.setItem("dd_wrstyle", k); } catch (e) { /* private mode */ }
  const S = STYLES[k], a = m.a;
  a.S = S; a.sc = S.scale;
  dressRig(player.rig, k, ui.lookRef.current);
  m.phase = "intro"; m.t = 0;
  big("ONE FALL", 1.2);
  sfxRing("bell", a.x, m.F, a.z);
}

// end the match and put everything back (winner: "a", "b" or null = no contest)
export function endMatch() {
  if (!match) return;
  const m = match;
  if (m.objId && objActive(m.objId)) objEnd({ pass: m.winner === "a", headline: m.winner === "a" ? "YOU WIN" : undefined, reason: m.winner === "b" ? "Pinned" : "You left the ring" });   // 40.6
  const friend = m.mirror ? m.remote : m.b.peer;
  if (friend) {
    netDirect(friend, { k: "wr", a: "quit" });
    const p = net.peers.get(friend);
    if (p) { undressRig(p.rig, p.look || ui.lookRef.current); p.wrDress = null; p.wrF = null; }
  }
  undressRig(player.rig, ui.lookRef.current);
  const w = m.npc;
  if (w) { w.busy = false; dressRig(w.rig, w.key, npcLook(w.key)); }
  pl.hp = m.saved.hp;
  if (gunGroup) gunGroup.visible = m.saved.gun;
  // you climb out and stand at ringside, by the steps
  player.pos.set(arena.cx + (m.mirror ? -0.9 : 0.9), 0, arena.cz - RING.apron - 1.3); player.heading = Math.PI; player.vel.set(0, 0, 0);
  player.down = 0; player.tilt = 0;
  match = null;
  hudShow(false);
}

// ---------------- moves ----------------
function canAct(f) { return f.st === "idle" || f.st === "move" || f.st === "block"; }
function dist(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }
function facing(a, b) { return Math.abs(angW(Math.atan2(b.x - a.x, b.z - a.z) - a.h)); }
function setSt(f, st, T = 0, mv = null) { f.st = st; f.t = 0; f.T = T; f.mv = mv; f.hit = false; }
function startMove(f, id, fin = false) {
  const M = MOVES[id], o = f.opp;
  setSt(f, M.kind === "grapple" ? "grapple" : M.kind === "dive" ? "dive" : "strike", M.T, id);
  f.fin = fin;
  f.stm = Math.max(0, f.stm - M.st);
  if (M.kind === "dive") f.dd = clamp(dist(f, o), 1, M.reach);
  if (M.big || M.kind === "grapple" || fin) openReversal(o, f);
  if (fin) say(f, MOVE_NAMES[id] + "!");
  if (M.kind === "strike" && !M.ground && !M.run) f.h = Math.atan2(o.x - f.x, o.z - f.z);
}
function startGrapple(f, id, fin = false) {
  const o = f.opp, M = MOVES[id];
  // by the ropes: step both in so the one going down lands on the canvas, not across the ropes
  const e = grappleEnd(id), fx = Math.sin(f.h), fz = Math.cos(f.h), L = RING.inner - 0.35;
  for (const r of [e.f * f.sc[2], id === "suplex" || id === "ddt" ? -0.5 : 0, 0.8]) {
    const px = f.x - arena.cx + fx * r, pz = f.z - arena.cz + fz * r;
    f.x -= Math.max(0, Math.abs(px) - L) * Math.sign(px); f.z -= Math.max(0, Math.abs(pz) - L) * Math.sign(pz);
  }
  f.ax = f.x; f.az = f.z; f.ah = f.h;
  o.ax = f.x; o.az = f.z; o.ah = f.h;
  startMove(f, id, fin);
  setSt(o, "grappled", M.T, id);
}
function openReversal(def, att) {
  if (def.st === "down" || def.st === "pinned") return;
  // a friend across the connection sees the move late and their R arrives late: give them that time back
  def.revWin = 0.42 + (def.peer ? clamp(match.rtt ?? 0.15, 0.05, 0.35) : 0); def.revOk = def.revCD <= 0; def.revFrom = att;
}
// R pressed (or the AI decided): counter the move that's coming, or a short cooldown if there's nothing to counter
function tryReverse(f) {
  if (f.revWin > 0 && f.revOk) {
    const a = f.opp;
    f.revWin = 0; f.revCD = 0.8;
    // push them away and stagger them; reversals build momentum
    setSt(a, "stagger", 0.85); a.combo = 0;
    if (f.st === "grappled" || f.st === "locked") { setSt(f, "idle"); f.x = a.x + Math.sin(a.h) * 0.9; f.z = a.z + Math.cos(a.h) * 0.9; f.h = a.h + Math.PI; }
    const push = 0.55; a.x -= Math.sin(a.h) * push; a.z -= Math.cos(a.h) * push;
    f.mom = Math.min(100, f.mom + 18);
    sfxPunch(f.x, match.F + 1.2, f.z, true);
    say(f, "REVERSAL!");
    return true;
  }
  if (f.revCD <= 0) f.revCD = 1.4;   // pressed with nothing to counter: locked out for a moment
  return false;
}
function knockDown(o, extra = 0) {
  setSt(o, "down"); o.down = 1.5 + extra + (1 - o.hp / 100) * 1.6; o.hurt = o.hp < 45; o.combo = 0;
}
function damage(att, o, M, mult = 1) {
  const tired = att.stm < 20 ? 0.75 : 1;
  const dmg = M.dmg * att.S.pow * o.S.tough * tired * mult * (att.isPlayer ? 1 : 0.85);
  o.hp = Math.max(0, o.hp - dmg);
  att.mom = Math.min(100, att.mom + dmg * 1.4);
  o.mom = Math.min(100, o.mom + dmg * 0.35);
  return dmg;
}
// a strike lands (or not) at its hit time
function strikeHit(f) {
  const o = f.opp, M = MOVES[f.mv];
  const r = M.reach * f.sc[2] + 0.25;
  const d = dist(f, o);
  if (M.ground) { if (o.st !== "down" && o.st !== "getup") return; }
  else if (o.st === "down" || o.st === "pinned" || o.st === "getup" || o.st === "grapple" || o.st === "grappled" || o.st === "climb") return;
  if (d > r || facing(f, o) > 1.0) { if (!M.ground) sfxRing("whiff", f.x, match.F + 1.3, f.z); return; }
  if (!M.ground && o.st === "block" && facing(o, f) < 1.3) {   // blocked: a fraction of the damage, no stagger
    damage(f, o, M, 0.25); o.stm = Math.max(0, o.stm - M.dmg * 0.6);
    const push = 0.18; o.x += Math.sin(f.h) * push; o.z += Math.cos(f.h) * push;
    sfxPunch(o.x, match.F + 1.3, o.z, false, true);
    return;
  }
  const dmg = damage(f, o, M, f.fin ? FIN_MULT : 1);
  sfxPunch(o.x, match.F + 1.3, o.z, dmg > 8);
  if (M.kd || f.fin || (o.hp < 25 && dmg > 9)) {
    knockDown(o, f.fin ? 1.2 : 0);
    o.h = f.h + Math.PI;   // falls backwards, away from the hit
    const push = 0.55; o.x += Math.sin(f.h) * push; o.z += Math.cos(f.h) * push;
    if (!M.ground) shake(0.12);
  } else if (!M.ground) {
    setSt(o, "stagger", M.stun || 0.35); o.combo = 0;
    const push = 0.22; o.x += Math.sin(f.h) * push; o.z += Math.cos(f.h) * push;
  } else { o.down = Math.max(o.down, 0.9); o.hurt = true; }
}

// ---------------- the per-frame match ----------------
// read the keys and mouse once a frame (edges for presses)
function readInput() {
  const m = match, I = { mx: 0, mz: 0, run: !!keys.nitro, block: !!keys.atk || !!m.blockKey,
    light: mouse.l && !m.prevL, heavy: mouse.r && !m.prevR, grab: m.pend.grab, fin: m.pend.fin, pin: m.pend.pin, rev: m.pend.rev,
    lift: m.pend.lift, taunt: m.pend.taunt, kick: m.pend.fin, climb: m.pend.climb };
  m.prevL = mouse.l; m.prevR = mouse.r;
  m.pend = {};
  // camera-relative movement
  const ix = (keys.r ? 1 : 0) - (keys.l ? 1 : 0), iz = (keys.f ? 1 : 0) - (keys.b ? 1 : 0);
  if (ix || iz) {
    const cy = Math.cos(m.camYaw), sy = Math.sin(m.camYaw), n = Math.hypot(ix, iz);
    I.mx = (sy * iz - cy * ix) / n; I.mz = (cy * iz + sy * ix) / n;
  }
  m.in = I;
}
// keys pressed during a match (from the key handler)
const MATCH_KEYS = ["KeyE", "KeyR", "KeyX", "KeyG", "KeyC", "Space", "Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9", "KeyQ", "KeyV", "KeyF", "KeyT", "KeyY", "KeyN"];
export function matchKey(code, down, repeat = false) {
  if (!match) return false;
  const p = match.pend;
  if (code === "KeyF") { match.blockKey = down; return true; }
  if (!down || repeat) return MATCH_KEYS.includes(code);
  if (match.phase === "pick") {   // choosing your style: 1-4, or E / Space to keep the highlighted one
    const i = ["Digit1", "Digit2", "Digit3", "Digit4"].indexOf(code);
    if (i >= 0) { pickStyle(STYLE_KEYS[i]); return true; }
    if (code === "KeyE" || code === "Space") { pickStyle(match.styleKey); return true; }
    return MATCH_KEYS.includes(code);
  }
  switch (code) {
    case "KeyE": p.grab = true; return true;
    case "KeyR": p.rev = true; return true;
    case "Space": p.fin = true; return true;
    case "KeyX": p.pin = true; return true;
    case "KeyG": p.lift = true; return true;
    case "KeyC": p.climb = true; return true;
    case "Digit1": p.taunt = true; return true;
  }
  return MATCH_KEYS.includes(code);   // no weapon switching, camera change, time or radio keys in the ring
}

// the same choices the player makes, decided by the AI from its style
function aiIntent(f) {
  const o = f.opp, A = f.ai, S = f.S, I = { mx: 0, mz: 0, run: false, block: false };
  const d = dist(f, o);
  // reversals: a chance to counter big moves, better for technicians
  if (f.revWin > 0 && f.revOk && !A.revRolled && !A.noRev) { A.revRolled = true; if (Math.random() < S.rev * (0.6 + 0.4 * (1 - f.hp / 100) + 0.3)) A.revAt = rnd(0.08, 0.3); else A.revAt = -1; }
  if (f.revWin <= 0) A.revRolled = false;
  if (A.revAt > 0 && f.revWin > 0 && 0.42 - f.revWin >= A.revAt) { I.rev = true; A.revAt = -1; }
  if (f.st === "pinned" || f.st === "grappled" || f.st === "locked") return I;
  if (f.st === "lock") { A.pick = (A.pick ?? 0) + 1 / 60; if (A.pick > rnd(0.25, 0.6)) { A.pick = 0; if (Math.random() < 0.5) I.light = true; else I.heavy = true; } return I; }
  A.think -= 1 / 60;
  if (A.think <= 0) {
    A.think = rnd(0.18, 0.42);
    const tired = f.stm < 22, oDown = o.st === "down", hurt = o.hp < 55;
    let plan = "approach";
    if (oDown) plan = d < 1.6 && hurt && Math.random() < 0.7 ? "pin" : f.mom >= 100 && S.fin === "splash" ? "finish" : Math.random() < 0.5 ? "ground" : Math.random() < 0.3 ? "taunt" : "wait";
    else if (tired && Math.random() < 0.5) plan = "retreat";
    // (a diving finisher needs them down first, so with a full meter a high-flyer keeps fighting until they are;
    //  planning "finish" here stood both phantoms still forever)
    else if (f.mom >= 100 && MOVES[S.fin].kind !== "dive") plan = "finish";
    else if (d > 3.4 && Math.random() < (S.key === "phantom" || S.key === "titan" ? 0.45 : 0.25)) plan = "run";
    else if (d < 1.5) {
      const r = Math.random();
      const g = S.key === "surgeon" ? 0.45 : S.key === "titan" ? 0.38 : 0.2, h = S.key === "titan" ? 0.25 : 0.2;
      if (o.st === "strike" && Math.random() < 0.35) plan = "block";
      else plan = r < g ? "grab" : r < g + h ? "heavy" : "light";
    }
    A.plan = plan; A.planT = 0;
  }
  const toX = o.x - f.x, toZ = o.z - f.z, n = Math.hypot(toX, toZ) || 1;
  switch (A.plan) {
    case "approach": if (d > 1.15) { I.mx = toX / n; I.mz = toZ / n; } break;
    case "run": I.mx = toX / n; I.mz = toZ / n; I.run = true; if (d < 1.7) { I.light = Math.random() < 0.5; I.heavy = !I.light; A.plan = "approach"; } break;
    case "retreat": I.mx = -toX / n; I.mz = -toZ / n; if (f.stm > 55) A.plan = "approach"; break;
    case "block": I.block = true; A.planT += 1 / 60; if (A.planT > 0.6) A.plan = "approach"; break;
    case "light": I.light = true; A.plan = "approach"; break;
    case "heavy": I.heavy = true; A.plan = "approach"; break;
    case "grab": if (d > 1.1) { I.mx = toX / n; I.mz = toZ / n; } else { I.grab = true; A.plan = "approach"; } break;
    case "ground": if (d > 1.2) { I.mx = toX / n; I.mz = toZ / n; } else { if (Math.random() < 0.6) I.light = true; else I.heavy = true; A.plan = "wait"; } break;
    case "pin": if (d > 1.2) { I.mx = toX / n; I.mz = toZ / n; } else { I.pin = true; A.plan = "wait"; } break;
    case "finish": {
      const M = MOVES[S.fin];
      const need = M.kind === "dive" ? (o.st === "down" && d < M.reach && d > 1.2) : M.kind === "grapple" ? d < 1.25 && o.st !== "down" : d < 1.4 && o.st !== "down";
      if (need) { I.fin = true; A.plan = "approach"; }
      else if (M.kind === "dive" && o.st === "down" && d <= 1.2) { I.mx = -toX / n; I.mz = -toZ / n; }
      else if (o.st !== "down" || M.kind === "dive") { if (d > 1.1) { I.mx = toX / n; I.mz = toZ / n; } }
      break;
    }
    case "taunt": I.taunt = true; A.plan = "wait"; break;
  }
  return I;
}

// move a wrestler along its heading (by the rig's scale), where a get-up or a landing left its hips
function shove(f, d) { const k = d * (f.sc ? f.sc[2] : 1); f.x += Math.sin(f.h) * k; f.z += Math.cos(f.h) * k; }
function ropeBounce(f, I) {
  const L = RING.inner - 0.08, lx = f.x - arena.cx, lz = f.z - arena.cz;
  let mx = I.mx, mz = I.mz, hit = false;
  if (Math.abs(lx) > L && lx * mx > 0) { mx = -mx; hit = true; }
  if (Math.abs(lz) > L && lz * mz > 0) { mz = -mz; hit = true; }
  if (!hit) return;
  const n = Math.hypot(mx, mz) || 1;
  f.reb = 0.45; f.rbx = mx / n; f.rbz = mz / n; f.h = Math.atan2(f.rbx, f.rbz);
  sfxRing("rope", f.x, match.F + 1, f.z);
}
// up a corner turnbuckle (C by a corner); an attack from the top dives onto a downed opponent
function corner(f) {
  const L = RING.inner, lx = f.x - arena.cx, lz = f.z - arena.cz;
  if (Math.abs(Math.abs(lx) - L) > 1.1 || Math.abs(Math.abs(lz) - L) > 1.1) return null;
  const sx = Math.sign(lx) || 1, sz = Math.sign(lz) || 1;
  return { x: arena.cx + sx * (L - 0.2), z: arena.cz + sz * (L - 0.2), h: Math.atan2(-sx, -sz) };
}
function stepFighter(f, I, dt) {
  const o = f.opp, M = MOVES[f.mv], spd = f.S.spd * (f.stm < 20 ? 0.82 : 1);
  f.revCD = Math.max(0, f.revCD - dt); f.revWin = Math.max(0, f.revWin - dt);
  f.comboT -= dt; if (f.comboT <= 0) f.combo = 0;
  if (I.rev && f.revWin > 0) { if (tryReverse(f)) return; }
  else if (I.rev && f.isPlayer) tryReverse(f);
  f.t += dt * (f.st === "strike" || f.st === "grapple" || f.st === "grappled" ? spd * (f.st === "grappled" ? o.S.spd / f.S.spd : 1) : 1);
  f.walk = 0; f.run = 0;
  switch (f.st) {
    case "idle": case "move": case "block": {
      // stamina: recovers when you're not running or blocking
      // off the ropes: run into them and they throw you back across the ring for a moment
      if (f.reb > 0) { f.reb -= dt; I = { ...I, mx: f.rbx, mz: f.rbz, run: true, block: false }; }
      const moving = Math.hypot(I.mx, I.mz) > 0.1, running = moving && I.run && f.stm > 5;
      if (I.block && !moving) { f.st = "block"; f.stm = Math.max(0, f.stm - 4 * dt); }
      else f.st = moving ? "move" : "idle";
      if (f.st !== "block") f.stm = Math.min(100, f.stm + (running ? -14 : moving ? 6 : 13) * dt);
      if (moving && f.st !== "block") {
        const v = (running ? 4.6 : 2.5) * spd;
        f.x += I.mx * v * dt; f.z += I.mz * v * dt;
        f.walk = 1; f.run = running ? 1 : 0; f.wt += dt * (running ? 13 : 9);
        f.lastRun = running ? 0.25 : Math.max(0, (f.lastRun || 0) - dt);
        if (running && !f.ai && !f.peer && !(f.reb > 0.3)) ropeBounce(f, I);   // (people only: the AI plans its own runs; a friend's game bounces them itself)
      } else f.lastRun = Math.max(0, (f.lastRun || 0) - dt);
      // face the opponent (or where you're running)
      const want = running ? Math.atan2(I.mx, I.mz) : Math.atan2(o.x - f.x, o.z - f.z);
      f.h += angW(want - f.h) * Math.min(1, 10 * dt);
      const d = dist(f, o), oDown = o.st === "down" || o.st === "getup";
      const runningAtk = f.lastRun > 0;
      if (I.fin && f.mom >= 100) {
        const id = f.S.fin, FM = MOVES[id];
        if (FM.kind === "dive" ? (oDown && d < FM.reach) : FM.kind === "grapple" ? (!oDown && d < 1.35 && canBeGrabbed(o)) : !oDown) {
          f.mom = 0;
          if (FM.kind === "grapple") startGrapple(f, id, true); else { if (FM.kind === "dive") f.h = Math.atan2(o.x - f.x, o.z - f.z); startMove(f, id, true); }
          return;
        }
      }
      if (I.pin && o.st === "down" && d < 1.7) { startPin(f); return; }
      if (I.lift && o.st === "down" && d < 1.5) { setSt(o, "lifted", 1.3); o.h = o.h + Math.PI; f.h = Math.atan2(o.x - f.x, o.z - f.z); f.stm = Math.max(0, f.stm - 6); return; }
      if (I.grab && !oDown && d < 1.3 && canBeGrabbed(o) && f.stm > 6) {
        setSt(f, "lock", 1.0); setSt(o, "locked", 1.0);
        f.h = Math.atan2(o.x - f.x, o.z - f.z); f.ax = f.x; f.az = f.z; f.ah = f.h; o.ax = f.x; o.az = f.z; o.ah = f.h;
        f.stm -= 4; openReversal(o, f);
        return;
      }
      if (I.light || I.heavy) {
        let id;
        if (oDown && d < 1.9) id = I.light ? "stomp" : "elbowdrop";
        else if (runningAtk) id = I.light ? "clothesline" : "spear";
        else if (I.heavy) id = f.S.heavy;
        else { id = f.S.light[f.combo % 3]; f.combo = (f.combo + 1) % 3; f.comboT = 0.75; }
        if (MOVES[id].ground) f.h = Math.atan2(o.x - f.x, o.z - f.z);
        startMove(f, id);
        return;
      }
      if (I.taunt) { setSt(f, "taunt", 1.4); return; }
      if (I.climb) { const c = corner(f); if (c) { setSt(f, "climb", 4); f.x = c.x; f.z = c.z; f.h = c.h; f.stm = Math.max(0, f.stm - 5); return; } }
      break;
    }
    case "strike": {
      if (M.run && f.t < M.hit) { const v = 4.2 * spd; f.x += Math.sin(f.h) * v * dt; f.z += Math.cos(f.h) * v * dt; }
      if (!f.hit && f.t >= M.hit) { f.hit = true; strikeHit(f); }
      if (f.t >= f.T) {   // moves that leave you on the canvas end where you landed
        const off = f.mv === "dropkick" ? 0.6 + RISE_F : f.mv === "spear" ? 0.9 : f.mv === "elbowdrop" ? 0.75 + RISE_F : 0;
        if (off) shove(f, off);
        f.fin = false; setSt(f, "idle");
      }
      break;
    }
    case "dive": {
      if (!f.hit && f.t >= M.hit) {
        f.hit = true;
        const tx = f.x + Math.sin(f.h) * f.dd, tz = f.z + Math.cos(f.h) * f.dd;
        if ((o.st === "down" || o.st === "getup") && Math.hypot(o.x - tx, o.z - tz) < 1.2) {
          const dmg = damage(f, o, M, (f.fin ? FIN_MULT / 1.4 : 1) * (f.top ? 1.25 : 1)); knockDown(o, 1.0); sfxRing("slam", o.x, match.F, o.z); shake(0.22); void dmg;
        } else { f.hp = Math.max(0, f.hp - 6); sfxRing("slam", tx, match.F, tz); shake(0.12); say(f, "MISSED!"); }
      }
      if (f.t >= f.T) { shove(f, f.dd - 0.3); f.fin = false; f.top = 0; setSt(f, "idle"); }
      break;
    }
    case "lock": {   // tied up: pick the move (light / heavy), or the first one comes by itself
      if (o.st !== "locked") { setSt(f, "idle"); break; }
      f.x = f.ax; f.z = f.az; f.h = f.ah;
      if (f.t > 0.15 && (I.light || I.heavy || f.t > 0.95)) {
        const id = I.heavy ? f.S.grap[1] : f.S.grap[0];
        startGrapple(f, id);
      }
      break;
    }
    case "grapple": {
      f.x = f.ax; f.z = f.az; f.h = f.ah;
      if (!f.hit && f.t >= M.hit) {
        f.hit = true;
        if (o.st === "grappled") { damage(f, o, M, f.fin ? FIN_MULT : 1); sfxRing("slam", o.x, match.F, o.z); shake(f.fin ? 0.3 : 0.2); }
      }
      if (f.t >= f.T) {
        if (o.st === "grappled") {   // put them down where the move left them
          const e = grappleEnd(f.mv);
          o.x = f.ax + Math.sin(f.ah) * e.f * f.sc[2]; o.z = f.az + Math.cos(f.ah) * e.f * f.sc[2]; o.h = f.ah + e.yaw;
          knockDown(o, f.fin ? 1.2 : 0.3);
        }
        if (f.mv === "suplex" || f.mv === "ddt") shove(f, (f.mv === "suplex" ? -0.35 : -0.25) + RISE_F);
        f.fin = false; setSt(f, "idle");
      }
      break;
    }
    case "locked": case "grappled": break;   // the attacker drives these
    case "stagger": if (f.t >= f.T) setSt(f, "idle"); break;
    case "taunt": if (!f.hit && f.t > 0.6) { f.hit = true; f.mom = Math.min(100, f.mom + 14); sfxRing("cheer", f.x, match.F + 2, f.z); } if (f.t >= f.T) setSt(f, "idle"); break;
    case "lifted": if (f.t >= f.T) setSt(f, "idle"); break;
    case "climb": {   // perched on the turnbuckle: attack to dive (onto a downed opponent), C or time to climb down
      const d = dist(f, o), oDown = o.st === "down" || o.st === "getup";
      f.h += angW(Math.atan2(o.x - f.x, o.z - f.z) - f.h) * Math.min(1, 6 * dt);
      if (f.t > 0.8 && (I.light || I.heavy || I.fin) && oDown && d < 5.2) {
        const fin = I.fin && f.mom >= 100 && f.S.fin === "splash";
        if (fin) f.mom = 0;
        f.h = Math.atan2(o.x - f.x, o.z - f.z); startMove(f, "splash", fin);
        f.dd = clamp(d, 1, 5.2); f.top = 1; f.t = 0.25;   // straight off the top: no crouch first
        say(f, "FROM THE TOP!");
        return;
      }
      if (f.t > 0.8 && (I.climb || f.t >= f.T || I.light || I.heavy)) { setSt(f, "idle"); shove(f, -0.3); }
      break;
    }
    case "down": {
      f.down -= dt;
      if (f.down <= 0 && f.hp > 0) { setSt(f, "getup", 1.1); }
      break;
    }
    case "getup": if (f.t >= f.T) { shove(f, RISE_F); setSt(f, "idle"); } break;
    case "pin": case "pinned": break;   // the referee's count drives these
    case "celebrate": break;
  }
}
function canBeGrabbed(o) { return o.st === "idle" || o.st === "move" || o.st === "block" || o.st === "stagger" || o.st === "lifted" || o.st === "taunt"; }

// ---------------- pins ----------------
function startPin(f) {
  const o = f.opp;
  setSt(f, "pin"); setSt(o, "pinned");
  f.x = o.x; f.z = o.z; f.h = o.h + Math.PI / 2;
  match.phase = "pin"; match.pinT = 0; match.count = 0;
  // you on your back: a timing bar to kick out; the green zone shrinks as you get hurt
  // (a friend on the other end of the connection gets a slightly wider zone for the delay)
  if (o.isPlayer) match.kick = { pos: 0, dir: 1, speed: 1.6 + (1 - o.hp / 100) * 0.9, zone: 0.08 + 0.3 * (o.hp / 100) + (o.peer ? 0.06 : 0), done: false, ok: false };
  else match.kick = null;
  f.stm = Math.max(0, f.stm - 6);
}
function stepPin(dt) {
  const m = match, f = m.a.st === "pin" ? m.a : m.b, o = f.opp;
  m.pinT += dt;
  const n = Math.floor(m.pinT / COUNT_GAP + 0.6);
  if (m.kick && !m.kick.done) {
    const k = m.kick, kin = o === m.a ? m.in : (m.bin || {});
    k.pos += k.dir * k.speed * dt; if (k.pos > 1) { k.pos = 1; k.dir = -1; } if (k.pos < 0) { k.pos = 0; k.dir = 1; }
    if (kin.kick) {
      // a friend's game times the bar on their own screen and sends where it was when they pressed
      const at = o.peer && kin.kp != null ? kin.kp : k.pos;
      k.done = true; k.ok = Math.abs(at - 0.5) < k.zone / 2; if (k.ok) return kickOut(f, o); say(o, "TOO LATE...");
    }
  }
  // a friend on their back: THREE waits until their kick-out could have made it here (their screen runs behind by the
  // connection), so it's never "THREE!" and then "KICK OUT!"
  const waitFriend = o.peer && m.kick && !m.kick.done;
  const three = n >= 3 && (!waitFriend || m.pinT > (3 - 0.6) * COUNT_GAP + clamp(m.rtt ?? 0.15, 0.05, 0.5) + 0.12);
  if (n > m.count && (n < 3 || three)) {
    m.count = Math.min(n, 3);
    big(["", "ONE!", "TWO!", "THREE!"][m.count], 0.7); sfxRing("count", o.x, m.F, o.z);
    // NPCs on their back: a chance to kick out before three, better the healthier they are
    if (!o.isPlayer && m.count === 2 && !m.npcRoll) {
      m.npcRoll = true;
      const p = clamp(o.hp / 100 * 1.15 - 0.05, 0.03, 0.95);
      if (Math.random() < p) { m.npcKickAt = m.pinT + rnd(0.3, 0.75); }
    }
    if (m.count >= 3) { if (m.kick) m.kick.done = true; return win(f); }
  }
  if (m.npcKickAt && m.pinT >= m.npcKickAt) { m.npcKickAt = 0; return kickOut(f, o); }
}
function kickOut(f, o) {
  const m = match;
  m.phase = "fight"; m.kick = null; m.npcRoll = false; m.npcKickAt = 0;
  setSt(f, "getup", 0.8); f.x -= Math.sin(f.h) * 0.6; f.z -= Math.cos(f.h) * 0.6;
  setSt(o, "down"); o.down = 0.5;
  big("KICK OUT!", 0.9);
  sfxRing("cheer", o.x, m.F + 2, o.z);
}
function win(f) {
  const m = match, o = f.opp;
  m.phase = "end"; m.t = 0; m.winner = f.id;
  setSt(f, "celebrate"); setSt(o, "down"); o.down = 99; o.hurt = true;
  f.x = clamp(f.x, arena.cx - RING.inner + 0.6, arena.cx + RING.inner - 0.6); f.z = clamp(f.z, arena.cz - RING.inner + 0.6, arena.cz + RING.inner - 0.6);
  const youWon = f === m.a;
  big(`${f.name} WINS!`, 4);
  m.result = payMatch(m, youWon);
  sfxRing("bell3", f.x, m.F, f.z);
  sfxRing("cheer", f.x, m.F + 2, f.z);
}

// ---------------- keeping it inside the ropes and apart ----------------
function confine(f) {
  const L = RING.inner;
  if (f.st === "grappled" || f.st === "locked") return;
  f.x = clamp(f.x, arena.cx - L, arena.cx + L);
  f.z = clamp(f.z, arena.cz - L, arena.cz + L);
}
function separate(a, b) {
  const solid = (f) => f.st !== "down" && f.st !== "pinned" && f.st !== "pin" && f.st !== "grapple" && f.st !== "grappled" && f.st !== "lock" && f.st !== "locked" && f.st !== "dive" && f.st !== "getup";
  if (!solid(a) || !solid(b)) return;
  const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), min = 0.72 * (a.sc[0] + b.sc[0]) / 2;
  if (d < min && d > 1e-4) { const k = (min - d) / 2 / d; a.x -= dx * k; a.z -= dz * k; b.x += dx * k; b.z += dz * k; }
  else if (d <= 1e-4) { a.x -= 0.2; }
}

// ---------------- 40.6: the match on the objective tracker (not an activity: begun here) ----------------
// your style, wear them down, the pin and its count; the end card: you win, or pinned / no contest. A friend's
// mirrored match (m.mirror: they challenged you, their game runs it) shows the same from your side: "a" is you there
// too (the snapshots swap the sides), your style was picked before you accepted (ticked), the phase, the pin and the
// count come with their snapshots.
let wrObjN = 0;
function wrObj(m) {
  if (!m.objId) {
    m.objId = "wr:" + (++wrObjN);
    try {
      objBegin({ id: m.objId, title: "DD ARENA", subtitle: m.mirror ? ("WRESTLING · VS " + String(m.b.name || "A FRIEND")).slice(0, 40) : "WRESTLING · ONE FALL", steps: [{ id: "style", text: "Pick your style (1-4)" },
        { id: "wear", text: "Wear your opponent down", kind: "kill" }, { id: "pin", text: "Pin them (X) for the 3-count", kind: "win", count: 3 }] });
    } catch (e) { console.error(e); return; }
  }
  if (!objActive(m.objId)) return;
  if (m.phase === "end") {
    if (m.winner === "a") objEnd({ pass: true, headline: "YOU WIN", payout: m.objPay || null });   // (a guest's prize; signed in: objPaid when the server pays)
    else objEnd({ pass: false, reason: m.winner === "b" ? "Pinned" : "No contest" });
    return;
  }
  const mine = m.phase === "pin" && m.a.st === "pin", i = m.phase === "pick" ? 0 : mine || m.b.st === "down" ? 2 : 1;
  if (m.objI !== i) { m.objI = i; objStep(i); }
  if (i === 2) objProgress(null, mine ? m.count : 0, 3);
}
export function stepMatch(dt, now) {
  const m = match;
  if (!m) return;
  if (session.mode !== "foot") { endMatch(); return; }
  wrObj(m);
  m.t += dt; m.wall = performance.now();
  readInput();
  if (m.mirror) return stepMirror(dt, now);
  const a = m.a, b = m.b;
  if (b.peer) {   // a friend: their buttons come over the network; they leaving or going quiet ends it
    m.bin = takeRemoteIn();
    if (m.phase !== "end" && (!net.peers.has(b.peer) || m.t - (m.rinT ?? m.t) > 6)) noContest(`${b.name} LEFT THE MATCH`);
  }
  if (m.phase === "pick") {
    if (m.t > 8) pickStyle(m.styleKey);   // nobody chose: keep the last style
  } else if (m.phase === "intro") {
    if (m.t > 1.3) { m.phase = "fight"; big("FIGHT!", 0.8); }
  } else if (m.phase === "fight") {
    const Ia = a.ai ? aiIntent(a) : m.in, Ib = b.peer ? m.bin : aiIntent(b);   // (checks can hand your side to the AI)
    stepFighter(a, Ia, dt); stepFighter(b, Ib, dt);
    if (b.peer) followFriend(b, dt);
    confine(a); confine(b); separate(a, b);
  } else if (m.phase === "pin") {
    stepPin(dt);
  } else if (m.phase === "end") {
    const w = m.winner === "a" ? a : m.winner === "b" ? b : null;
    if (w) w.t += dt;
    if (m.t > 5) { endMatch(); return; }
  }
  if (b.peer) sendSnapshot(dt);
  // pose both and keep the game's own player record in step (camera, minimap, online position)
  poseFighter(a.rig, a, m.F, now); glide(a, dt);
  poseFighter(b.rig, b, m.F, now); glide(b, dt);
  player.pos.set(a.x, m.F, a.z); player.heading = a.h;
  if (m.msgT > 0) m.msgT -= dt;
  hudUpdate(dt);
}

// a knock-back, a lock-up or a landing can move the hips a step in one frame: show it as a quick slide instead of a jump
// (only the drawn body moves; the match itself keeps the real position)
function glide(f, dt) {
  // a jump is the hips moving more than a normal step since last frame; the drawn body keeps where it was and slides over.
  // (Measured against last frame's hips, not the drawn spot: comparing to the drawn spot counted the offset's own decay
  // as a fresh jump once it passed ~0.9 m, so the body stayed stuck in an old place for the rest of the match.)
  if (f.lhx != null) {
    const jx = f.hx - f.lhx, jz = f.hz - f.lhz, d = Math.hypot(jx, jz);
    if (d > Math.max(0.15, dt * 9) && d < 1.6) { f.ox = (f.ox || 0) - jx; f.oz = (f.oz || 0) - jz; }
  }
  f.lhx = f.hx; f.lhz = f.hz;
  const k = Math.exp(-dt * 11);
  f.ox = (f.ox || 0) * k; f.oz = (f.oz || 0) * k;
  const o = Math.hypot(f.ox, f.oz);
  if (o > 1.6) { f.ox *= 1.6 / o; f.oz *= 1.6 / o; }
  f.rig.g.position.x += f.ox; f.rig.g.position.z += f.oz;
}

// elevated camera that keeps both wrestlers in view, pulling back as they separate
const _cp = new THREE.Vector3(), _cl = new THREE.Vector3();
export function wrestleCam() {
  if (!match) return null;
  const m = match, a = m.a, b = m.b;
  const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, d = Math.hypot(a.x - b.x, a.z - b.z);
  const back = 6.2 + d * 0.75, up = 3.6 + d * 0.45;
  const yaw = 0.35;   // a little off the side for depth
  _cp.set(mx - Math.sin(yaw) * back, m.F + up, mz - Math.cos(yaw) * back);
  _cl.set(mx, m.F + 0.95, mz);
  m.camYaw = Math.atan2(_cl.x - _cp.x, _cl.z - _cp.z);
  return { pos: _cp, look: _cl, fov: 56 };
}
function shakeLocal(s) { set_camShake(Math.max(camShake || 0, s)); }
function shake(s) { shakeLocal(s); fxOut(["s", s]); }
// sounds, shakes and big captions in a match against a friend also go to the friend's game
const r1 = (v) => Math.round(v * 10) / 10;
function sfxRing(kind, x, y, z) { _sfxRing(kind, x, y, z); fxOut(["r", kind, r1(x), r1(y), r1(z)]); }
function sfxPunch(x, y, z, hard, blk) { _sfxPunch(x, y, z, hard, blk); fxOut(["p", r1(x), r1(y), r1(z), hard ? 1 : 0, blk ? 1 : 0]); }
function fxOut(e) { if (match && match.b && match.b.peer) (match.fxQ ||= []).push(e); }
function fxIn(list) {
  for (const e of list || []) {
    if (e[0] === "r") _sfxRing(e[1], e[2], e[3], e[4]);
    else if (e[0] === "p") _sfxPunch(e[1], e[2], e[3], !!e[4], !!e[5]);
    else if (e[0] === "s") shakeLocal(e[1]);
    else if (e[0] === "b") bigShow(e[1], e[2]);
  }
}

/* =====================================================================================================
   online: matches against a friend, and everyone in the room seeing every match
   - Two friends in the ring: one presses E by the other, the other accepts with E (1-4 picks your style first).
     The challenger's game runs the match; the friend's game sends its buttons ("wi", 20 a second) and draws the
     snapshots it gets back ("ws", 15 a second).
   - Everyone sends a short "wr" record of their match with their usual state, so the others draw it too.
   - One match in the ring at a time. A friend leaving the room, or going quiet for 6 s, ends it as no contest.
   ===================================================================================================== */
const r2 = (v) => Math.round(v * 100) / 100;
const WR_NET = 2;   // match protocol version: both games must match (an old open tab can't join a new match)
let invite = null, asked = null;   // a friend's challenge to me / mine to a friend: { id, name, t }
const nowS = () => performance.now() / 1000;
// someone else in the room is wrestling (the ring is theirs)
function ringBusy() {
  if (!online() || !net.peers) return false;
  for (const p of net.peers.values()) if (p.st && p.st.wr && !(match && (match.remote === p.id || match.b.peer === p.id))) return true;
  return false;
}
// a friend on foot in the ring next to you (you in the ring too)
function nearFriend() {
  if (!online() || !arena || match || session.mode !== "foot" || hold || !inRing(player.pos.x, player.pos.z, player.pos.y)) return null;
  let best = null, bd = 2.4;
  for (const p of net.peers.values()) {
    const st = p.st;
    if (!st || st.m !== "f" || st.wr || !inRing(p.x, p.z, p.y)) continue;
    const d = Math.hypot(player.pos.x - p.x, player.pos.z - p.z);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}
function friendPrompt() {
  const p = nearFriend();
  if (!p) return "";
  const st = STYLES[savedStyle()].name, no = cantFight();
  if (no) return `${p.name.toUpperCase()} · ${no}`;
  if (invite && invite.id === p.id && nowS() - invite.t < 15) return `E — ACCEPT ${p.name.toUpperCase()}'S CHALLENGE AS ${st}  ·  1-4 STYLE`;
  if (asked && asked.id === p.id && nowS() - asked.t < 15) return `WAITING FOR ${p.name.toUpperCase()} TO ACCEPT…`;
  return `E — CHALLENGE ${p.name.toUpperCase()} AS ${st}  ·  1-4 STYLE`;
}
function friendKey(code) {
  const p = nearFriend();
  if (!p) return false;
  const i = ["Digit1", "Digit2", "Digit3", "Digit4"].indexOf(code);
  if (i >= 0) { try { localStorage.setItem("dd_wrstyle", STYLE_KEYS[i]); } catch (e) { /* private mode */ } return true; }
  if (code !== "KeyE" || cantFight()) return false;
  if (invite && invite.id === p.id && nowS() - invite.t < 15) { netDirect(p.id, { k: "wr", a: "go", s: savedStyle(), v: WR_NET }); invite = null; return true; }
  asked = { id: p.id, name: p.name, t: nowS() };
  netDirect(p.id, { k: "wr", a: "ask", v: WR_NET });
  flash(`CHALLENGE SENT TO ${p.name.toUpperCase()}`, "#ffd84a", 1.6);
  return true;
}
// the challenger starts the match once the friend accepts
export function startFriendMatch(p, theirStyle) {
  if (!p || match || cantFight() || !STYLES[theirStyle]) return false;
  const L = ui.lookRef.current, mine = savedStyle();
  const a = newFighter("a", String((net && net.name) || "YOU").toUpperCase().slice(0, 16), mine, player.rig, true);
  const b = newFighter("b", p.name.toUpperCase().slice(0, 16), theirStyle, p.rig, true);
  b.peer = p.id;
  a.opp = b; b.opp = a;
  const F = RING.floor;
  a.x = arena.cx; a.z = arena.cz - 2.2; a.h = 0;
  b.x = arena.cx; b.z = arena.cz + 2.2; b.h = Math.PI;
  dressRig(player.rig, mine, L); dressRig(p.rig, theirStyle, p.look || L); p.wrDress = theirStyle;
  match = { phase: "intro", t: 0, pend: {}, in: { mx: 0, mz: 0 }, camYaw: 0, a, b, npc: null, winner: null, count: 0, pinT: 0, kick: null, F, prevL: false, prevR: false, styleKey: mine,
    saved: { hp: pl.hp, gun: gunGroup ? gunGroup.visible : true }, msg: "", msgT: 0, shake: 0, pickT: 0, rin: { mx: 0, mz: 0 }, redge: {}, rinT: 0, snapT: 0, fxQ: [],
    rtt: 0.15, bpos: null, wall: performance.now() };
  hold = null; asked = null; invite = null;
  player.pos.set(a.x, F, a.z); player.heading = 0;
  if (gunGroup) gunGroup.visible = false;
  pl.atk = null; pl.block = false; keys.atk = false;
  hudShow(true);
  netDirect(p.id, { k: "wr", a: "start", s: mine, v: WR_NET });
  big("ONE FALL", 1.2); sfxRing("bell", a.x, F, a.z);
  return true;
}
const EDGES = ["light", "heavy", "grab", "fin", "pin", "rev", "lift", "taunt", "kick", "climb"];
const QUICK = ["rev", "kick"];   // these act at once, whatever you're doing; the rest wait a moment for you to be free
// the friend's buttons this frame. Presses that land while they're still busy are kept for 0.25 s (like your own
// buttons feel), so a press made a moment early over a slow connection isn't lost.
function takeRemoteIn() {
  const m = match, b = m.b, I = { mx: m.rin.mx || 0, mz: m.rin.mz || 0, run: !!m.rin.run, block: !!m.rin.block, kp: m.rkp };
  if (m.redge.kick != null) m.rkp = null;
  for (const k of EDGES) if (m.redge[k] != null) I[k] = true;
  const free = canAct(b);
  for (const k of EDGES) if (m.redge[k] != null && (free || QUICK.includes(k) || m.t - m.redge[k] > 0.25)) delete m.redge[k];
  return I;
}
// the friend owns their own footwork: while they're free to move, their body goes where their own screen has it
// (the match still decides every hit, grab, pin and throw)
function followFriend(b, dt) {
  const m = match, q = m.bpos;
  if (!q || !canAct(b) || m.t - q.t > 0.6) return;
  const age = clamp(m.t - q.t, 0, 0.2), tx = q.x + q.vx * age, tz = q.z + q.vz * age, d = Math.hypot(tx - b.x, tz - b.z);
  const k = d > 2.5 ? 1 : Math.min(1, 18 * dt);
  b.x += (tx - b.x) * k; b.z += (tz - b.z) * k;
}
// fighter <-> short array for the network
function packF(f) {
  return [r2(f.x), r2(f.z), r2(f.h), f.st, f.mv || 0, r2(f.t), r2(f.T), Math.round(f.hp), Math.round(f.stm), Math.round(f.mom), f.S.key, f.fin ? 1 : 0,
    r2(f.dd), r2(f.ax), r2(f.az), r2(f.ah), f.hurt ? 1 : 0, f.run ? 1 : 0, f.walk ? 1 : 0, r2(f.wt), f.revWin > 0 && f.revOk ? 1 : 0, r2(f.top || 0), f.combo || 0];
}
const FREE = { idle: 1, move: 1, block: 1 };
// own = my own wrestler on the friend's side: my footwork and the first frames of my own moves come from my screen
function unpackF(f, q, own = false) {
  if (!q) return;
  if (f.S.key !== q[10] && STYLES[q[10]]) { f.S = STYLES[q[10]]; f.sc = f.S.scale; }
  const st = q[3], mv = q[4] || null;
  f.hp = q[7]; f.stm = q[8]; f.mom = q[9]; f.revWin = q[20] ? 0.2 : 0; f.revOk = !!q[20]; f.combo = q[22] || 0;
  if (own) {
    const p = f.pred;
    if (p) {
      if (st === "strike" && mv === p.mv) { p.seen = true; return; }        // the match is playing my move: my screen already is
      if (FREE[st] && !p.seen && match.t < p.until) return;              // it hasn't got there yet: keep showing it
      f.pred = null;                                                     // done, refused, or something hit me first
    }
    if (FREE[st] && FREE[f.st]) { f.hurt = !!q[16]; if (Math.hypot(f.x - q[0], f.z - q[1]) > 2.5) { f.x = q[0]; f.z = q[1]; } return; }   // I'm walking: my screen leads
  }
  if (st !== f.st || mv !== f.mv || Math.abs(f.t - q[5]) > 0.25) f.t = q[5];
  f.st = st; f.mv = mv; f.T = q[6];
  // where they're heading: the snapshot plus how they were moving (so a runner isn't drawn a step behind)
  const now = nowS();
  if (f.lastQ && FREE[st] && now - f.lastQ.t > 0.02) { f.vx = (q[0] - f.lastQ.x) / (now - f.lastQ.t); f.vz = (q[1] - f.lastQ.z) / (now - f.lastQ.t); }
  else { f.vx = 0; f.vz = 0; }
  if (Math.hypot(f.vx, f.vz) > 7) { f.vx = 0; f.vz = 0; }
  f.lastQ = { x: q[0], z: q[1], t: now };
  f.tx = q[0]; f.tz = q[1]; f.tT = now;
  if (f.x == null || Math.hypot(f.x - q[0], f.z - q[1]) > 1.5) { f.x = q[0]; f.z = q[1]; }
  f.h = q[2]; f.fin = !!q[11]; f.dd = q[12]; f.ax = q[13]; f.az = q[14]; f.ah = q[15];
  f.hurt = !!q[16]; f.run = q[17]; f.walk = q[18]; f.wt = q[19]; f.top = q[21] || 0;
}
// between snapshots: carry on the move's clock and ease towards where they are now
function coast(f, dt) {
  f.t += dt; if (f.walk) f.wt += dt * (f.run ? 13 : 9);
  if (f.tx != null) {
    const lead = FREE[f.st] ? clamp(nowS() - f.tT + ((match && match.rtt) || 0.15) / 2, 0, 0.25) : 0;
    const tx = f.tx + (f.vx || 0) * lead, tz = f.tz + (f.vz || 0) * lead, k = Math.min(1, 14 * dt);
    f.x += (tx - f.x) * k; f.z += (tz - f.z) * k;
  }
}
// my own wrestler on the friend's side, between snapshots: walk, run, block and turn right away on my own screen
function ownStep(f, I, dt) {
  const o = f.opp;
  if (f.pred && f.st === "strike") {   // my own punch or kick, started on my screen
    const M = MOVES[f.mv];
    f.t += dt * f.S.spd;
    if (M.run && f.t < M.hit) { const v = 4.2 * f.S.spd; f.x += Math.sin(f.h) * v * dt; f.z += Math.cos(f.h) * v * dt; confine(f); }
    if (f.t < f.T) return;
    f.st = "idle"; f.t = 0; f.mv = null;
  }
  if (!FREE[f.st]) { coast(f, dt); return; }
  f.t += dt;
  if (f.reb > 0) { f.reb -= dt; I = { ...I, mx: f.rbx, mz: f.rbz, run: true, block: false }; }
  const spd = f.S.spd * (f.stm < 20 ? 0.82 : 1), moving = Math.hypot(I.mx, I.mz) > 0.1, running = moving && I.run && f.stm > 5;
  f.walk = 0; f.run = 0;
  if (I.block && !moving) f.st = "block"; else f.st = moving ? "move" : "idle";
  if (moving && f.st !== "block") {
    const v = (running ? 4.6 : 2.5) * spd;
    f.x += I.mx * v * dt; f.z += I.mz * v * dt;
    f.walk = 1; f.run = running ? 1 : 0; f.wt += dt * (running ? 13 : 9);
    f.lastRun = running ? 0.25 : Math.max(0, (f.lastRun || 0) - dt);
    if (running && !(f.reb > 0.3)) ropeBounce(f, I);
  } else f.lastRun = Math.max(0, (f.lastRun || 0) - dt);
  const want = running ? Math.atan2(I.mx, I.mz) : Math.atan2(o.x - f.x, o.z - f.z);
  f.h += angW(want - f.h) * Math.min(1, 10 * dt);
  confine(f);
  // don't walk through them
  const dx = f.x - o.x, dz = f.z - o.z, d = Math.hypot(dx, dz), min = 0.72 * (f.sc[0] + o.sc[0]) / 2;
  if (d < min && d > 1e-4 && FREE[o.st]) { f.x = o.x + dx / d * min; f.z = o.z + dz / d * min; }
  // a punch or kick starts on my screen straight away; the match confirms it (or not) a moment later
  if (I.light || I.heavy) {
    const oDown = o.st === "down" || o.st === "getup", dd = Math.hypot(o.x - f.x, o.z - f.z);
    let id;
    if (oDown && dd < 1.9) id = I.light ? "stomp" : "elbowdrop";
    else if (f.lastRun > 0) id = I.light ? "clothesline" : "spear";
    else if (I.heavy) id = f.S.heavy;
    else id = f.S.light[(f.combo || 0) % 3];
    const M = MOVES[id];
    if (M && M.kind === "strike") {
      f.st = "strike"; f.mv = id; f.t = 0; f.T = M.T; f.hit = false;
      if (!M.ground && !M.run) f.h = Math.atan2(o.x - f.x, o.z - f.z);
      f.pred = { mv: id, until: match.t + clamp(match.rtt || 0.15, 0.05, 0.6) + 0.25 };
    }
  }
}
function sendSnapshot(dt) {
  const m = match;
  m.snapT = (m.snapT || 0) - dt;
  if (m.snapT > 0) return;
  m.snapT = Math.max(0, m.snapT + 1 / 15);
  const k = m.kick && m.b.st === "pinned" ? [r2(m.kick.pos), r2(m.kick.zone), m.kick.done ? 1 : 0, m.kick.dir, r2(m.kick.speed)] : 0;
  // te: the friend's last clock stamp plus how long I held it, so their game can time the connection
  const te = m.tsIn != null ? Math.round(m.tsIn + (performance.now() - m.tsAt)) : 0;
  netDirect(m.b.peer, { k: "ws", a: packF(m.a), b: packF(m.b), ph: m.phase, c: m.count, kk: k, ms: m.msgT > 0 ? m.msg : "", w: m.winner || 0, fx: m.fxQ.length ? m.fxQ : 0, te });
  m.fxQ = [];
}
// the friend's side: a copy of the challenger's match, drawn from snapshots (you are "a" here, they are "b")
function startMirror(p, theirStyle) {
  if (!p || match || !STYLES[theirStyle]) return false;
  const L = ui.lookRef.current, mine = savedStyle();
  const a = newFighter("a", String((net && net.name) || "YOU").toUpperCase().slice(0, 16), mine, player.rig, true);
  const b = newFighter("b", p.name.toUpperCase().slice(0, 16), theirStyle, p.rig, true);
  a.opp = b; b.opp = a;
  const F = RING.floor;
  a.x = arena.cx; a.z = arena.cz + 2.2; a.h = Math.PI;
  b.x = arena.cx; b.z = arena.cz - 2.2; b.h = 0;
  dressRig(player.rig, mine, L); dressRig(p.rig, theirStyle, p.look || L); p.wrDress = theirStyle;
  match = { mirror: true, remote: p.id, phase: "intro", t: 0, pend: {}, in: { mx: 0, mz: 0 }, camYaw: Math.PI, a, b, npc: null, winner: null, count: 0, pinT: 0, kick: null, F,
    prevL: false, prevR: false, styleKey: mine, saved: { hp: pl.hp, gun: gunGroup ? gunGroup.visible : true }, msg: "", msgT: 0, shake: 0, pickT: 0,
    out: {}, outT: 0, snapAt: 0, endT: 0, rtt: 0.15, kp: null, wall: performance.now() };
  hold = null; asked = null; invite = null;
  player.pos.set(a.x, F, a.z); player.heading = Math.PI;
  if (gunGroup) gunGroup.visible = false;
  pl.atk = null; pl.block = false; keys.atk = false;
  hudShow(true);
  return true;
}
function stepMirror(dt, now) {
  const m = match, a = m.a, b = m.b, I = m.in;
  // my own wrestler moves on my screen at once; theirs follows the snapshots
  if (m.phase === "fight") ownStep(a, I, dt); else coast(a, dt);
  coast(b, dt);
  // the kick-out bar runs on my own screen, so my timing is judged by what I see
  const k = m.kick;
  if (k && !k.done && m.phase === "pin") {
    k.pos += k.dir * k.speed * dt; if (k.pos > 1) { k.pos = 1; k.dir = -1; } if (k.pos < 0) { k.pos = 0; k.dir = 1; }
    if (I.kick) { k.done = true; m.kp = r2(k.pos); }
  }
  // my buttons (and my footwork) to the challenger's game
  for (const e of EDGES) if (I[e]) m.out[e] = true;
  m.outT -= dt;
  if (m.outT <= 0) {
    m.outT = Math.max(0, m.outT + 1 / 20);
    const o = { k: "wi", mx: r2(I.mx), mz: r2(I.mz), run: I.run ? 1 : 0, block: I.block ? 1 : 0, e: Object.keys(m.out),
      ts: Math.round(performance.now()), rt: Math.round(m.rtt * 1000) };
    if (FREE[a.st] && !a.pred) { o.p = [r2(a.x), r2(a.z), r2(a.h)]; }
    if (m.kp != null) { o.kp = m.kp; if (!o.e.includes("kick")) o.e.push("kick"); m.kp = null; }
    netDirect(m.remote, o); m.out = {};
  }
  if (m.phase === "end") { m.endT += dt; if (m.endT > 5) { endMatch(); return; } }
  else if (!net.peers.has(m.remote) || m.t - m.snapAt > 6) { noContest(`${b.name} LEFT THE MATCH`); }
  poseFighter(a.rig, a, m.F, now); glide(a, dt);
  poseFighter(b.rig, b, m.F, now); glide(b, dt);
  player.pos.set(a.x, m.F, a.z); player.heading = a.h;
  if (m.msgT > 0) m.msgT -= dt;
  hudUpdate(dt);
}
function applySnapshot(q) {
  const m = match;
  m.snapAt = m.t;
  if (q.te) { const s = (performance.now() - q.te) / 1000; if (s > 0 && s < 2) m.rtt += (s - m.rtt) * 0.2; }
  unpackF(m.a, q.b, true); unpackF(m.b, q.a);   // their "b" is me
  if (q.c > m.count) m.count = q.c;
  // the kick-out bar: start it where theirs is now (half the connection later), then it runs on my screen
  if (q.kk && q.ph === "pin") {
    if (!m.kick) {
      const kk = { pos: q.kk[0], zone: q.kk[1], done: !!q.kk[2], dir: q.kk[3] || 1, speed: q.kk[4] || 1.6 };
      let ahead = kk.speed * m.rtt / 2;
      while (ahead > 0) { const step = Math.min(ahead, kk.dir > 0 ? 1 - kk.pos : kk.pos) || ahead; kk.pos += kk.dir * step; ahead -= step; if (kk.pos >= 1) { kk.pos = 1; kk.dir = -1; } else if (kk.pos <= 0) { kk.pos = 0; kk.dir = 1; } }
      m.kick = kk;
    } else m.kick.zone = q.kk[1];
  } else if (q.ph !== "pin") m.kick = null;
  if (q.ms) { m.msg = q.ms; m.msgT = 0.3; }
  fxIn(q.fx || []);
  if (q.ph !== m.phase && m.phase !== "end") {   // (a result stands)
    m.phase = q.ph;
    if (q.ph === "end") endFor(q.w === "a" ? "b" : q.w === "b" ? "a" : null);
  }
}
// the result on the friend's side: their own prize
function endFor(winner) {
  const m = match;
  m.winner = winner; m.endT = 0;
  if (!winner) { m.result = "NO CONTEST"; return; }
  m.result = payMatch(m, winner === "a");
}
// someone left or the connection dropped: nobody wins, nobody pays
function noContest(why) {
  const m = match;
  if (!m || m.phase === "end") return;
  m.phase = "end"; m.t = m.mirror ? m.t : 0; m.endT = 3; m.winner = null; m.kick = null;
  m.result = "NO CONTEST";
  for (const f of [m.a, m.b]) if (f.st === "grappled" || f.st === "locked" || f.st === "pinned" || f.st === "pin") { setSt(f, "idle"); }
  bigShow(why, 2.5);
  if (!m.mirror) m.t = 3;   // ends 2 s from now
}
// a game in a hidden browser tab gets no frames, which would freeze the match for both of you: while it's hidden, the
// friend's messages step the match instead
function catchUp() {
  const m = match;
  if (!m || typeof document === "undefined" || !document.hidden) return;
  const w = performance.now(), dt = (w - (m.wall || w)) / 1000;
  if (dt > 0.03) stepMatch(Math.min(dt, 0.1), w / 1000);
}
// network messages for wrestling (from directMsg in 23-online)
export function wrestleNet(msg, from) {
  if (!from) return;
  const m = match;
  if (msg.k === "wr") {
    if ((msg.a === "ask" || msg.a === "go" || msg.a === "start") && msg.v !== WR_NET) {   // their game is a different version
      if (msg.a === "start") netDirect(from.id, { k: "wr", a: "quit" });
      netDirect(from.id, { k: "wr", a: "old", v: WR_NET });
      asked = null; invite = null;
      flash(`${from.name.toUpperCase()} HAS A DIFFERENT GAME VERSION · BOTH RELOAD THE PAGE`, "#ff6b5c", 4);
      return;
    }
    if (msg.a === "old") { asked = null; invite = null; flash(`${from.name.toUpperCase()} HAS A DIFFERENT GAME VERSION · BOTH RELOAD THE PAGE`, "#ff6b5c", 4); return; }
    if (msg.a === "ask") {
      if (match) { netDirect(from.id, { k: "wr", a: "busy" }); return; }
      invite = { id: from.id, name: from.name, t: nowS() };
      flash(`${from.name.toUpperCase()} CHALLENGES YOU · E TO ACCEPT`, "#ffd84a", 3);
    } else if (msg.a === "go") {
      if (asked && asked.id === from.id && nowS() - asked.t < 20) { asked = null; startFriendMatch(from, msg.s); }
    } else if (msg.a === "start") {
      if (!match) startMirror(from, msg.s);
    } else if (msg.a === "busy") {
      asked = null; flash(`${from.name.toUpperCase()} IS BUSY`, "#ffd38a", 1.6);
    } else if (msg.a === "quit") {
      if (m && (m.remote === from.id || m.b.peer === from.id)) noContest(`${from.name.toUpperCase()} LEFT THE MATCH`);
    }
  } else if (msg.k === "wi") {
    if (!m || m.mirror || m.b.peer !== from.id) return;
    m.rin = { mx: msg.mx || 0, mz: msg.mz || 0, run: !!msg.run, block: !!msg.block };
    if (msg.kp != null) m.rkp = msg.kp;   // (kept apart: a second message in the same frame mustn't wipe it)
    for (const k of msg.e || []) if (EDGES.includes(k) && m.redge[k] == null) m.redge[k] = m.t;
    m.rinT = m.t;
    if (msg.ts) { m.tsIn = msg.ts; m.tsAt = performance.now(); }
    if (msg.rt > 0) m.rtt = clamp(msg.rt / 1000, 0.02, 1);
    if (msg.p) {   // where they are on their own screen (they own their footwork)
      const q = m.bpos, x = msg.p[0], z = msg.p[1], dtq = q ? m.t - q.t : 0;
      const vx = q && dtq > 0.02 ? (x - q.x) / dtq : 0, vz = q && dtq > 0.02 ? (z - q.z) / dtq : 0;
      m.bpos = { x, z, h: msg.p[2], t: m.t, vx: Math.hypot(vx, vz) < 7 ? vx : 0, vz: Math.hypot(vx, vz) < 7 ? vz : 0 };
    } else m.bpos = null;
    catchUp();
  } else if (msg.k === "ws") {
    if (m && m.mirror && m.remote === from.id) { applySnapshot(msg); catchUp(); }
  }
}
// my match, for my usual network state (the others draw it): my side, and an NPC opponent's
export function wrState() {
  const m = match;
  if (!m || (m.phase === "pick")) return null;
  return { a: packF(m.a), b: m.npc ? packF(m.b) : 0, n: m.npc ? m.npc.key : 0, ph: m.phase };
}
// a friend's match, from their state: pose their body (and the NPC they fight). Returns true if it drew them.
export function wrestlePeer(p, s, dt, now = 0) {
  if (match && (match.remote === p.id || match.b.peer === p.id)) return true;   // my own match draws them
  const w = s && s.wr;
  if (!w || !w.a) {
    if (p.wrDress) { undressRig(p.rig, p.look || ui.lookRef.current); p.wrDress = null; p.wrF = null; }
    return false;
  }
  const f = p.wrF || (p.wrF = newFighter("p", p.name, w.a[10], p.rig, true));
  if (p.wrDress !== w.a[10]) { dressRig(p.rig, w.a[10], p.look || ui.lookRef.current); p.wrDress = w.a[10]; }
  if (p.wrSeen !== s) { p.wrSeen = s; unpackF(f, w.a); } else coast(f, dt);
  poseFighter(p.rig, f, RING.floor, now);
  if (w.n && w.b && wrestlers && !match) {   // their NPC opponent: the same wrestler from ringside, posed from their game
    const nw = wrestlers.find((x) => x.key === w.n);
    if (nw) {
      const nf = nw.remoteF || (nw.remoteF = newFighter("n", nw.S.name, nw.key, nw.rig, false));
      if (nw.remoteSeen !== s) { nw.remoteSeen = s; unpackF(nf, w.b); } else coast(nf, dt);
      nw.remoteT = now; nw.rig.g.visible = true; nw.tag.visible = false;
      poseFighter(nw.rig, nf, RING.floor, now);
    }
  }
  return true;
}

/* =====================================================================================================
   money (there's no shop yet: the prize money is kept and shown on the HUD)
   ===================================================================================================== */
// starting cash (Dec 14): new players start with START_CASH; a save from before this change is topped up to it once
// (the dd_cash_start flag stops a player who later spends below it from getting topped up again)
export const START_CASH = 5000;
export function loadMoney() {
  try {
    let m = Math.max(0, parseInt(localStorage.getItem("dd_money") || "0", 10) || 0);
    if (!localStorage.getItem("dd_cash_start")) {
      m = Math.max(m, START_CASH);
      localStorage.setItem("dd_money", String(m)); localStorage.setItem("dd_cash_start", "1");
    }
    return m;
  } catch (e) { return START_CASH; }
}
// 33.2: one wallet for the whole game. Guests: the local wallet above, exactly as before. Signed in: the money is the
// server's (src/game/economy.js), so a local amount means nothing: a prize goes to the server by kind and run id
// (worker/prizes.js decides the amount), and a call with no kind (an old caller) changes nothing. `wallet` mirrors
// the server's Cash while signed in (the gun shop shows it).
export function addMoney(n, kind, id) {
  if (serverMoney()) { if (kind) requestPrize(kind, id); return; }
  wallet = (wallet || 0) + n; try { localStorage.setItem("dd_money", String(wallet)); } catch (e) { /* private mode */ }
}
// a match's prize (win, or a small fee for showing up): the result line under the ring
function payMatch(m, youWon) {
  const prize = youWon ? PRIZE.win : PRIZE.lose;
  if (!serverMoney()) { addMoney(prize); m.objPay = youWon ? prize : 0; return youWon ? `YOU WIN  +$${prize}` : `YOU LOSE  +$${prize} FOR SHOWING UP`; }
  if (god) return youWon ? "YOU WIN  · CHEATS ON, NO PRIZE" : "YOU LOSE";
  m.prizeId = m.prizeId || prizeId("m");
  // 40.6: the server's prize on the match's end card when it answers (late too)
  const p = youWon ? requestPrize("arena-win", m.prizeId) : (addMoney(0, "arena-lose", m.prizeId), null), oid = m.objId;
  if (p && p.then) p.then((r) => { if (oid && r && r.ok && r.amount > 0) objPaid(oid, r.amount); }).catch(() => {});
  return youWon ? "YOU WIN" : "YOU LOSE  · PAID FOR SHOWING UP";
}
let econOff = null;

/* =====================================================================================================
   HUD: names, health, stamina, finisher meters, reversal prompt, count, kick-out bar, result, controls
   ===================================================================================================== */
let hud = null;
function el(tag, css, parent, text) { const e = document.createElement(tag); Object.assign(e.style, css); if (text != null) e.textContent = text; if (parent) parent.appendChild(e); return e; }
function makeHud() {
  const root = el("div", { position: "absolute", inset: "0", pointerEvents: "none", display: "none", fontFamily: "ui-sans-serif, system-ui, sans-serif", color: "#fff", zIndex: 6 });
  const side = (left) => {
    const p = el("div", { position: "absolute", top: "14px", [left ? "left" : "right"]: "16px", width: "300px", textAlign: left ? "left" : "right" }, root);
    const name = el("div", { fontWeight: 900, fontSize: "18px", letterSpacing: "1px", textShadow: "0 2px 4px #000" }, p);
    const bar = (h, bg) => { const w = el("div", { height: h + "px", background: "rgba(0,0,0,0.55)", marginTop: "4px", borderRadius: "3px", overflow: "hidden" }, p); const f = el("div", { height: "100%", width: "100%", background: bg, float: left ? "left" : "right", transition: "width 0.15s" }, w); return f; };
    return { name, hp: bar(12, "linear-gradient(90deg,#d23a3a,#ff6b5a)"), st: bar(6, "#f0c040"), mo: bar(6, "#3a8bff"), tag: el("div", { fontSize: "11px", fontWeight: 800, marginTop: "3px", color: "#ffd84a", textShadow: "0 1px 3px #000" }, p) };
  };
  const L = side(true), R = side(false);
  const bigT = el("div", { position: "absolute", top: "30%", width: "100%", textAlign: "center", fontSize: "64px", fontWeight: 900, letterSpacing: "3px", textShadow: "0 4px 12px #000", opacity: 0, transition: "opacity 0.15s" }, root);
  const msg = el("div", { position: "absolute", top: "42%", width: "100%", textAlign: "center", fontSize: "24px", fontWeight: 900, color: "#ffd84a", textShadow: "0 3px 8px #000", opacity: 0 }, root);
  const rev = el("div", { position: "absolute", top: "55%", left: "50%", transform: "translateX(-50%)", padding: "6px 14px", borderRadius: "8px", background: "rgba(220,40,60,0.85)", fontSize: "26px", fontWeight: 900, display: "none" }, root, "R — REVERSE!");
  const kick = el("div", { position: "absolute", top: "60%", left: "50%", width: "320px", height: "22px", transform: "translateX(-50%)", background: "rgba(0,0,0,0.6)", borderRadius: "11px", display: "none", overflow: "hidden" }, root);
  const zone = el("div", { position: "absolute", top: 0, bottom: 0, background: "#33d17a" }, kick);
  const dot = el("div", { position: "absolute", top: "-3px", width: "6px", height: "28px", background: "#fff", borderRadius: "3px" }, kick);
  const kickT = el("div", { position: "absolute", top: "calc(60% + 26px)", width: "100%", textAlign: "center", fontSize: "14px", fontWeight: 800, display: "none", textShadow: "0 1px 4px #000" }, root, "SPACE IN THE GREEN TO KICK OUT");
  const pick = el("div", { position: "absolute", top: "26%", left: "50%", transform: "translateX(-50%)", background: "rgba(12,10,26,0.82)", padding: "14px 20px", borderRadius: "12px", textAlign: "center", display: "none" }, root);
  el("div", { fontSize: "20px", fontWeight: 900, letterSpacing: "1px", marginBottom: "8px" }, pick, "PICK YOUR STYLE");
  const picks = STYLE_KEYS.map((k, i) => el("div", { fontSize: "15px", fontWeight: 800, padding: "4px 8px", borderRadius: "6px", textAlign: "left" }, pick, `${i + 1}  ${STYLES[k].name} · ${STYLES[k].kind} · ${MOVE_NAMES[STYLES[k].fin]}`));
  el("div", { fontSize: "12px", marginTop: "8px", opacity: 0.8 }, pick, "1-4 to pick · E or SPACE keeps the highlighted one");
  const res = el("div", { position: "absolute", top: "52%", width: "100%", textAlign: "center", fontSize: "26px", fontWeight: 900, color: "#ffd84a", textShadow: "0 3px 8px #000", display: "none" }, root);
  const guide = el("div", { position: "absolute", bottom: "14px", left: "50%", transform: "translateX(-50%)", fontSize: "12px", fontWeight: 700, background: "rgba(10,10,20,0.55)", padding: "6px 12px", borderRadius: "8px", whiteSpace: "nowrap", opacity: 0.9 }, root,
    "WASD move · SHIFT run · L-CLICK light · R-CLICK heavy · E grapple · R reverse · hold F block · SPACE finisher · X pin · G lift · 1 taunt");
  if (ui.mountRef.current) ui.mountRef.current.appendChild(root);
  return { root, L, R, bigT, msg, rev, kick, zone, dot, kickT, res, guide, pick, picks, bigUntil: 0 };
}
function hudShow(on) { if (!hud) hud = makeHud(); hud.root.style.display = on ? "block" : "none"; hudUpdate(); if (!on) { hud.res.style.display = "none"; hud.bigT.style.opacity = 0; } }
function bigShow(text, secs) { if (!hud) hud = makeHud(); hud.bigT.textContent = text; hud.bigT.style.opacity = 1; hud.bigUntil = (match ? match.t : 0) + secs; }
function big(text, secs) { bigShow(text, secs); fxOut(["b", text, secs]); }
function say(f, text) { if (!match) return; match.msg = text; match.msgT = 1.1; }
function hudUpdate() {
  const m = match, h = hud;
  if (!m || !h) return;
  const fill = (s, f) => {
    s.name.textContent = f.name + "  ·  " + f.S.kind;
    s.hp.style.width = f.hp.toFixed(0) + "%"; s.st.style.width = f.stm.toFixed(0) + "%"; s.mo.style.width = f.mom.toFixed(0) + "%";
    s.mo.style.background = f.mom >= 100 ? "#ffd84a" : "#3a8bff";
    s.tag.textContent = f.mom >= 100 ? (f === m.a ? "FINISHER READY — SPACE" : "FINISHER READY") : "";
  };
  fill(h.L, m.a); fill(h.R, m.b);
  h.pick.style.display = m.phase === "pick" ? "block" : "none";
  STYLE_KEYS.forEach((k, i) => { h.picks[i].style.background = k === m.styleKey ? "rgba(255,216,74,0.25)" : "transparent"; });
  if (m.t > h.bigUntil) h.bigT.style.opacity = 0;
  h.msg.style.opacity = m.msgT > 0 ? 1 : 0; h.msg.textContent = m.msg;
  h.rev.style.display = m.a.revWin > 0 && m.a.revOk ? "block" : "none";
  const k = m.kick;
  h.kick.style.display = h.kickT.style.display = k && !k.done && m.phase === "pin" ? "block" : "none";
  if (k) { h.zone.style.left = ((0.5 - k.zone / 2) * 100) + "%"; h.zone.style.width = (k.zone * 100) + "%"; h.dot.style.left = (k.pos * 100) + "%"; }
  h.res.style.display = m.phase === "end" ? "block" : "none"; if (m.result) h.res.textContent = m.result;
}

/* =====================================================================================================
   hooks used by the rest of the game
   ===================================================================================================== */
// prompt text for the on-foot hint line ("" = nothing to say)
export function arenaPrompt(keyName) {
  if (match) return "";
  const fp = friendPrompt();
  if (fp) return fp;
  const w = nearWrestler();
  if (w) { const no = cantFight(); return no ? `${w.S.name} · ${no}` : `E — CHALLENGE ${w.S.name} (${w.S.kind})`; }
  const mv = ringMove();
  if (!mv) return "";
  return mv.down ? `${keyName} — ${mv.label}  ·  HOLD S + ${keyName} — CLIMB DOWN` : `${keyName} — ${mv.label}`;
}
// a key pressed on foot (before its normal job). Returns true if the arena used the key.
export function arenaKey(code, keysNow, repeat = false) {
  if (match) return matchKey(code, true, repeat);
  if (repeat) return false;
  if (friendKey(code)) return true;
  if (code === "KeyE") { const w = nearWrestler(); if (w && !cantFight()) return startMatch(w); return false; }
  if (code !== "KeyC" || !ringMove()) return false;
  return startRingMove(!!keysNow.b);
}
export function arenaKeyUp(code) { return match ? matchKey(code, false) : false; }
export function inMatch() { return !!match; }
export function debugMatch() { return match; }   // (the network check reads the live match)

// lights, the wrestlers at ringside and the match (cheap when you're elsewhere in the city)
let glow = 0;
export function stepArena(dt, now = 0) {
  if (!arena) return;
  const dx = player.pos.x - arena.cx, dz = player.pos.z - arena.cz, near = Math.hypot(dx, dz) < 60;
  glow += ((near || match ? 1 : 0) - glow) * Math.min(1, 2 * dt);
  arena.light.intensity = glow * 2.4;
  // the light stays in the scene at zero brightness when off: switching it on and off changed the number of lights,
  // which makes every material on screen compile a new shader (a stutter near the arena and on first car entry)
  arena.light.visible = true;
  arena.cones.visible = glow > 0.02;
  if (wrestlers) {
    const show = near && !match, close = Math.hypot(dx, dz) < 22;
    for (const w of wrestlers) {
      const remote = w.remoteT != null && now - w.remoteT < 1;   // fighting in a friend's match right now
      w.rig.g.visible = near || w.busy || remote;
      if (w.busy || remote) continue;
      if (show) {   // warming up at ringside: stance, a flex now and then
        const f = { st: "idle", x: w.x, z: w.z, h: w.h, sc: w.S.scale, ph: w.ph, t: 0 };
        if (Math.sin(now * 0.35 + w.ph) > 0.82) { f.st = "celebrate"; f.t = now; }
        poseFighter(w.rig, f, 0, now);
      }
      w.tag.visible = show && close;
      if (show && session.mode === "foot" && player.pos.y < 0.6) {   // you can't walk through them
        const px = player.pos.x - w.x, pz = player.pos.z - w.z, d = Math.hypot(px, pz), r = 0.55 * w.S.scale[0];
        if (d < r && d > 1e-4) { player.pos.x = w.x + px / d * r; player.pos.z = w.z + pz / d * r; }
      }
      if (w.tag.visible) w.tag.position.set(w.x, 2.55 * w.S.scale[1], w.z);
    }
  }
  if (!match) return;
  if (match.mirror || match.b.peer) {
    // a match with a friend runs on real time on both games, whatever each one's frame rate (the game's own clock
    // slows down when a computer can't keep up, which would put the two screens out of step)
    // (never less than the frame's own step, so a test that runs faster than real time still moves on)
    let rd = clamp(Math.max(dt, (performance.now() - (match.wall || performance.now())) / 1000), 0, 0.25);
    while (rd > 1e-4 && match) { const d = Math.min(rd, 1 / 30); stepMatch(d, now); rd -= d; }
  } else stepMatch(dt, now);
}

export function init() {
  hold = null; glow = 0; match = null; hud = null; wallet = loadMoney();
  // 33.2: no prize asked for while iamgod is on; a paid prize shows as a note; signed in, `wallet` is the server's Cash
  configureEconomy({ cheats: () => god, notify: (t, c) => flash(t, c || "#9fe870", 2.2) });
  if (econOff) econOff();
  econOff = onEcon((e) => { wallet = e.on ? (e.loaded ? e.cash : 0) : loadMoney(); });
  arena = buildArena(scene, site("arena").x, site("arena").z);
  wrestlers = makeWrestlers();
}
