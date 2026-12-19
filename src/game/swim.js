// Stage 28.1: swimming, diving and oxygen, in every water body of water.js (the sea, Mirror Lake, the channel, pools).
//  - Walking into the water you wade; deeper than SWIM_DEPTH you swim. Jumping or falling in (docks, bridges, cliffs, a
//    parachute, a car) ends the fall at the surface with a splash: water never hurts you like the ground.
//  - On the surface: the movement keys swim camera-relative (as walking does), SHIFT swims faster (uses stamina),
//    standing still you tread water. C dives / goes deeper, SPACE swims up; with neither you drift back up.
//    (C, the crouch key, rather than CTRL: CTRL+W would close the browser tab while you dive forward.)
//  - SPACE at the surface facing a low wall, quay or deck edge climbs out (climb.js); a shallow beach you walk out of;
//    SPACE by a ladder (a dock's or the pier's, stage 28.2) climbs it.
//  - Under water an oxygen bar shows; it runs out in OXY_TIME s, then you lose health until you come up (or die and
//    respawn as usual). It fills again at the surface.
//  - No guns or punches while swimming; the gun is put away and comes back when you're out.
// 35b-step-people.js calls swimStep(dt) before the jump/fall step (true: this frame was a swimming frame) and
// poseSwim(ch, dt) when it poses you; poseSwimRemote() poses a friend who is in the water (31-online-sync.js).
import * as THREE from "three";
import { impactFoam } from "./water-fx.js";
import { NEWMAP } from "./map-mode.js";
import { landHeightAt } from "./02-city-build.js";
import { player, pushFromVehicles, pushWorld, session } from "./05-player.js";
import { keys } from "./06-skids-input.js";
import { gunGroup, mouse, pl, playerHurt } from "./18-combat-core.js";
import { STANCE } from "./stance.js";
import { findLedge, startClimb } from "./climb.js";
import { moveYaw } from "./move-yaw.js";
import { SWIM_DEPTH, bubbles, splash, waterAt } from "./water.js";
import { LADDERS } from "./boat-docks.js";

export const OXY_TIME = 30;                 // seconds of breath
const SURF = SWIM_DEPTH;                    // at the surface your feet are this far under it (head and shoulders out)
const HIPS = 0.94;                          // the rig's hips over its feet
const SPEED = 2.0, FAST = 3.6;              // m/s swimming, and with SHIFT
export const SWIM = { o2: 1, under: false, hurtT: 0, ph: 0, tilt: 0.2, gunWas: null, bar: null };

// is the player swimming right now?
export const swimming = () => !!player.swim;

export function swimStep(dt) {
  if (!NEWMAP || session.mode !== "foot") return false;
  const P = player;
  if (P.swim && P.air) stopSwim();   // thrown up out of the water (a blast): the fall takes over, the water catches you again
  const w = waterAt(P.pos.x, P.pos.z);
  if (!P.swim) {
    if (!w) return false;
    const floor = landHeightAt(P.pos.x, P.pos.z, P.pos.y);
    if (floor > w.y - SWIM_DEPTH) return false;   // wading (or on a deck over the water): walk
    if (P.air) {
      if (P.pos.y > w.y - 0.05 || P.air.vy > 0) return false;     // still above the surface (or on the way up): keep falling
      const vy = P.air.vy;
      splash(P.pos.x, w.y, P.pos.z, Math.round(10 + Math.min(30, -vy * 1.2)), 0.6 + Math.min(1.4, -vy / 12), P.air.vx, P.air.vz);
      P.swim = { vy: Math.max(-7, vy * 0.35), t: 0 };
      P.vel.set(P.air.vx * 0.35, 0, P.air.vz * 0.35);
      const hs = Math.hypot(P.vel.x, P.vel.z);
      if (hs > 3.5) P.vel.multiplyScalar(3.5 / hs);   // water stops you fast (and a fast swimmer would slip through a pier's wall)
      P.air = null; P.tilt = 0;
    } else if (P.pos.y > w.y - SWIM_DEPTH + 0.15) return false;   // stood on something higher than the bed
    else {
      P.swim = { vy: 0, t: 0 };
      splash(P.pos.x, w.y, P.pos.z, 6, 0.4);
    }
    STANCE.want = "stand"; STANCE.c = 0; STANCE.p = 0;
    SWIM.gunWas = gunGroup ? gunGroup.visible : null;
    pl.aimT = 0; pl.block = false; pl.atk = null; pl.sprint = false;
  }
  const S = P.swim;
  S.t += dt;
  if (P.air) P.air = null;   // a jump pressed in the water: no jump
  STANCE.want = "stand"; STANCE.c = 0; STANCE.p = 0;
  if (gunGroup) gunGroup.visible = false;
  pl.aimT = 0;
  // no jump, climb, shot or punch from the water (updateCombat runs after this, in the same frame): SPACE counts as
  // already held there, and a held fire button is let go (press it again once you're out)
  pl.hbPrev = true; if (mouse) mouse.l = false; keys.atk = false;
  // where the water and the floor are here
  // your feet's height when you float at the surface: head and shoulders out treading water, the back just under the
  // surface swimming flat
  const surf = (w ? w.y : P.pos.y + SURF) - SURF + 0.16 * Math.sin(SWIM.tilt);
  const floor = landHeightAt(P.pos.x, P.pos.z, P.pos.y + 1);
  // out of the water: a shallow floor (a beach, a step, a ramp) you walk out on; no water at all (swam under a dock
  // onto land? a pool's edge): stand up where you are
  if (!w || floor > (w ? w.y : -1e9) - SWIM_DEPTH + 0.1) { endSwim(Math.max(floor, P.pos.y)); return false; }
  // swimming: camera-relative, like walking
  const cyaw = moveYaw(P.pos);
  const ix = (keys.r ? 1 : 0) - (keys.l ? 1 : 0), iz = (keys.f ? 1 : 0) - (keys.b ? 1 : 0);
  const fast = keys.nitro && pl.stam > 0.02 && !(pl.stamOut > 0);
  const want = new THREE.Vector3();
  if (ix || iz) {
    const cy = Math.cos(cyaw), sy = Math.sin(cyaw);
    want.set(sy * iz - cy * ix, 0, cy * iz + sy * ix).normalize().multiplyScalar(fast ? FAST : SPEED);
  }
  pl.sprint = fast && want.lengthSq() > 0;
  P.vel.lerp(want, 1 - Math.exp(-(want.lengthSq() ? 2.6 : 1.8) * dt));   // water: slow to start and slow to stop
  const sp = Math.hypot(P.vel.x, P.vel.z);
  if (sp > 0.2) {   // turn to where you swim, at a swimmer's pace
    let dh = Math.atan2(P.vel.x, P.vel.z) - P.heading;
    while (dh > Math.PI) dh -= Math.PI * 2;
    while (dh < -Math.PI) dh += Math.PI * 2;
    P.heading += THREE.MathUtils.clamp(dh * Math.min(1, 6 * dt), -5 * dt, 5 * dt);
  }
  // up and down: C dives, SPACE swims up, neither: you float back up
  const atTop = P.pos.y >= surf - 0.05;
  const vyT = keys.dive ? -2.4 : keys.hb ? 2.8 : atTop ? 0 : 0.7;
  S.vy += (vyT - S.vy) * Math.min(1, 3 * dt);
  // SPACE at the surface, facing a quay, a low wall or a deck edge: climb out
  if (atTop && keys.hb && !S.hbPrev && S.t > 0.3) {
    const lad = nearLadder(P.pos);
    if (lad) {   // stage 28.2: up a dock's or the pier's ladder (boat-docks.js LADDERS)
      P.pos.x = lad.x; P.pos.z = lad.z; P.pos.y += 0.7; P.heading = lad.h;
      const L = { kind: "grab", c: null, H: lad.top - P.pos.y, D: 0.45, dx: Math.sin(lad.h), dz: Math.cos(lad.h), depth: 1, heading: lad.h, far: 0 };
      P.swim = null; restoreGun(); startClimb(P, L, 0); S.hbPrev = true; return true;
    }
    const probe = { x: P.pos.x, y: P.pos.y + 0.7, z: P.pos.z };
    const L = findLedge(probe, P.heading, 0, true);
    if (L) { P.pos.y += 0.7; P.swim = null; restoreGun(); startClimb(P, L, 0); S.hbPrev = true; return true; }
  }
  S.hbPrev = keys.hb;
  const px = P.pos.x, pz = P.pos.z;
  const hs = Math.hypot(P.vel.x, P.vel.z);
  if (hs > 4) { P.vel.x *= 4 / hs; P.vel.z *= 4 / hs; }   // nobody swims faster (moves stay short, so walls hold)
  P.pos.x += P.vel.x * dt; P.pos.z += P.vel.z * dt; P.pos.y += S.vy * dt;
  if (P.pos.y > surf) { P.pos.y = surf; if (S.vy > 0) S.vy = 0; }
  // the bed and anything under the water: the body lies along the floor rather than going into it
  const lying = Math.sin(SWIM.tilt);
  const fl = landHeightAt(P.pos.x, P.pos.z, P.pos.y + 1);
  const low = fl - (HIPS - 0.35) * lying;   // the lowest your feet's point may be (hips 0.35 m over the floor)
  if (P.pos.y < low) {
    if (low - P.pos.y > 0.9 && fl > P.pos.y + 0.5) { P.pos.x = px; P.pos.z = pz; P.vel.x *= 0.3; P.vel.z *= 0.3; }   // a wall of rock: stop
    else { P.pos.y = Math.min(surf, low); if (S.vy < 0) S.vy = 0; }
  }
  pushWorld(P, 0.35);
  pushFromVehicles(P);
  // breath: at the surface you breathe (swimming flat you turn your head to breathe); dived down, you don't
  const head = P.pos.y + HIPS + 0.55 * Math.cos(SWIM.tilt) + 0.12;
  SWIM.under = !!w && P.pos.y < surf - 0.3;
  if (SWIM.under) {
    SWIM.o2 = Math.max(0, SWIM.o2 - dt / OXY_TIME);
    if (Math.random() < dt * 2.5) bubbles(P.pos.x + Math.sin(P.heading) * 0.8 * lying, head, P.pos.z + Math.cos(P.heading) * 0.8 * lying, 2);
    if (SWIM.o2 <= 0 && (SWIM.hurtT -= dt) <= 0) { SWIM.hurtT = 1; playerHurt(9, P.pos.x, P.pos.z); }
  } else { SWIM.o2 = Math.min(1, SWIM.o2 + dt / 3); SWIM.hurtT = 0; }
  // Short, spreading stroke rings at the surface, never at diving depth.
  if (!SWIM.under && sp > .8 && (S.foamT = (S.foamT || 0) - dt) <= 0) {
    impactFoam(P.pos.x, w.y, P.pos.z, .19);
    S.foamT = .38;
  }
  // a little white water round you as you swim on the surface
  if (!SWIM.under && sp > 0.8 && Math.random() < dt * (pl.sprint ? 14 : 7)) splash(P.pos.x + Math.sin(P.heading) * 0.9, w.y, P.pos.z + Math.cos(P.heading) * 0.9, 1, 0.25);
  P.animSpeed = sp * 1.25;   // (stamina is spent by the sprint rule in 20-weapons.js: fast swimming counts as a sprint)
  P.lean = 0;
  oxygenBar();
  return true;
}

// the ladder within reach of a swimmer at p (null if none): its foot within 1.3 m, its top over your head
export function nearLadder(p) {
  let best = null, bd = 1.3;
  for (const l of LADDERS) { const d = Math.hypot(p.x - l.x, p.z - l.z); if (d < bd && l.top > p.y) { bd = d; best = l; } }
  return best;
}
function restoreGun() { if (gunGroup && SWIM.gunWas != null) gunGroup.visible = SWIM.gunWas; SWIM.gunWas = null; }
function endSwim(y) {
  const P = player;
  P.swim = null; P.pos.y = y; P.tilt = 0;
  SWIM.under = false; SWIM.tilt = 0; SWIM.o2 = 1;
  restoreGun();
  oxygenBar();
}
// out of the game's own reasons (getting into a car, a respawn, a teleport): no longer swimming
export function stopSwim() { if (player.swim) { player.swim = null; SWIM.under = false; SWIM.tilt = 0; restoreGun(); } SWIM.o2 = 1; oxygenBar(); }

// ---- the pose: crawl on the move, tread water standing still; the body turns about the hips ----
const _p = new THREE.Vector3(), _Y = new THREE.Vector3(0, 1, 0);
export function poseSwim(ch, dt) {
  const P = player, r = ch.rig;
  if (!P.swim) { SWIM.tilt = 0; return; }
  const sp = Math.hypot(P.vel.x, P.vel.z);
  const m = THREE.MathUtils.clamp((sp - 0.3) / 1.4, 0, 1);   // 0 treading .. 1 swimming
  const dive = THREE.MathUtils.clamp(-P.swim.vy / 2.4, -1, 1);
  const tiltT = 0.18 + 1.2 * m + 0.35 * Math.max(0, dive) * (1 - m) + 0.25 * dive * m;
  SWIM.tilt += (tiltT - SWIM.tilt) * Math.min(1, 4 * dt);
  SWIM.ph += dt * (1.6 + sp * (pl.sprint ? 1.25 : 1.05));
  poseSwimmer(r, SWIM.tilt, m, SWIM.ph, simTime += dt);
  placeBody(r, P.pos, P.heading, SWIM.tilt);
}
let simTime = 0;
// the rig's group turned about the hips (feet position pos, facing h, tipped forward by tilt)
function placeBody(r, pos, h, tilt) {
  r.g.rotation.set(tilt, h, 0, "YXZ");
  _p.set(0, HIPS * Math.cos(tilt), HIPS * Math.sin(tilt)).applyAxisAngle(_Y, h);
  r.g.position.set(pos.x, pos.y + HIPS, pos.z).sub(_p);
}
// limbs: m = 0 treading water (sculling hands, slow eggbeater legs), 1 front crawl (arms over, flutter kick)
function poseSwimmer(r, tilt, m, ph, t) {
  const tr = 1 - m;
  // crawl
  const aL = -(1.55 + 1.5 * Math.sin(ph)), aR = -(1.55 + 1.5 * Math.sin(ph + Math.PI));
  // tread
  const sc = Math.sin(t * 3.2);
  r.armL.rotation.set(aL * m + (-0.35) * tr, 0, 0.12 * m + (0.95 + 0.25 * sc) * tr);
  r.armR.rotation.set(aR * m + (-0.35) * tr, 0, -0.12 * m - (0.95 + 0.25 * sc) * tr);
  r.foreL.rotation.set((-0.25 - 0.55 * Math.max(0, Math.cos(ph))) * m + (-0.9 - 0.2 * sc) * tr, 0, 0);
  r.foreR.rotation.set((-0.25 - 0.55 * Math.max(0, Math.cos(ph + Math.PI))) * m + (-0.9 + 0.2 * sc) * tr, 0, 0);
  const k = Math.sin(ph * 3), eg = Math.sin(t * 2.4);
  r.legL.rotation.set(0.28 * k * m + (0.45 + 0.3 * eg) * tr, 0, 0.05);
  r.legR.rotation.set(-0.28 * k * m + (0.45 - 0.3 * eg) * tr, 0, -0.05);
  if (r.shinL) { r.shinL.rotation.set((0.15 + 0.12 * Math.max(0, k)) * m + (0.9 + 0.35 * eg) * tr, 0, 0); r.shinR.rotation.set((0.15 + 0.12 * Math.max(0, -k)) * m + (0.9 - 0.35 * eg) * tr, 0, 0); }
  r.hips.rotation.set(0, 0, 0.12 * Math.sin(ph) * m);   // the body rolls with each stroke
  r.hips.position.set(0, HIPS, 0);
  // the head looks forward (not at the bed), turning to the side to breathe every other stroke
  r.headG.rotation.set(-Math.min(1.1, tilt * 0.85), 0.55 * Math.max(0, Math.sin(ph * 0.5)) ** 4 * m, 0);
}

// a friend in the water (their feet's height says so): posed swimming where they are. e: the friend (x, y, z, h; the
// pose keeps a little state on it), spd: the speed they move at; returns true when it posed them (the caller then skips its own standing pose).
export function poseSwimRemote(e, r, dt, spd) {
  if (!NEWMAP) return false;
  const w = waterAt(e.x, e.z);
  if (!w || e.y > w.y - SWIM_DEPTH + 0.2 || landHeightAt(e.x, e.z, e.y + 1) > w.y - SWIM_DEPTH) {
    if (!w || e.y > w.y - .4) e._aboveWater = true;
    e._swimT = 0;
    return false;
  }
  if (!e._swimT && e._aboveWater) impactFoam(e.x, w.y, e.z, 1.05);
  e._aboveWater = false;
  if (spd > .8 && e.y > w.y - 1.9 && (e.foamT = (e.foamT || 0) - dt) <= 0) {
    impactFoam(e.x, w.y, e.z, .19);
    e.foamT = .38;
  }
  const sp = spd || 0, m = THREE.MathUtils.clamp((sp - 0.3) / 1.4, 0, 1);
  e._swimT = (e._swimT || 0) + dt;
  e._swimPh = (e._swimPh || 0) + dt * (1.6 + sp * 1.05);
  const tilt = 0.18 + 1.2 * m;
  e._swimTilt = (e._swimTilt ?? tilt) + (tilt - (e._swimTilt ?? tilt)) * Math.min(1, 4 * dt);
  poseSwimmer(r, e._swimTilt, m, e._swimPh, e._swimT);
  _rp.set(e.x, e.y, e.z);
  placeBody(r, _rp, e.h, e._swimTilt);
  return true;
}
const _rp = new THREE.Vector3();

// ---- the oxygen bar (only under water, or while it fills back up) ----
function oxygenBar() {
  if (typeof document === "undefined") return;
  let b = SWIM.bar;
  const show = player.swim && (SWIM.under || SWIM.o2 < 0.999);
  if (!b) {
    if (!show) return;
    b = SWIM.bar = document.createElement("div");
    b.style.cssText = "position:fixed;left:50%;bottom:92px;transform:translateX(-50%);width:180px;height:7px;border-radius:4px;background:rgba(0,0,0,.45);box-shadow:0 0 0 1px rgba(255,255,255,.25);pointer-events:none;z-index:20;transition:opacity .3s";
    const f = document.createElement("div");
    f.style.cssText = "height:100%;border-radius:4px;background:linear-gradient(90deg,#3fb6ff,#aee9ff)";
    const l = document.createElement("div");
    l.textContent = "OXYGEN";
    l.style.cssText = "position:absolute;left:0;right:0;top:-15px;text-align:center;font:600 10px system-ui,sans-serif;letter-spacing:.12em;color:#cfefff;text-shadow:0 1px 2px #000";
    b.appendChild(f); b.appendChild(l); b.fill = f;
    document.body.appendChild(b);
  }
  b.style.opacity = show ? "1" : "0";
  b.fill.style.width = (SWIM.o2 * 100).toFixed(1) + "%";
  b.fill.style.background = SWIM.o2 < 0.25 ? "linear-gradient(90deg,#ff6b5c,#ffb0a0)" : "linear-gradient(90deg,#3fb6ff,#aee9ff)";
}
