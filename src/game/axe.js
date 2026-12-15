// R22 (Sir): a big two-handed battle axe. Slow, heavy horizontal swings; a hit hurts and shoves people a few metres,
// and throws them into the same tumble as bailing out of a moving car (16-onfoot-falls.js startTumble); online too.
// Everything here is built from free downloaded assets (assets/models/CREDITS-axe.md):
//  - the model: Quaternius "Double Axe" (CC0), baked by tools/axe/bake.mjs into models/axe.js
//  - the swing: Quaternius "Adventurer" Sword_Slash clip (CC0), retargeted by tools/axe/anim.mjs into models/axe-anim.js
//  - the sounds: Kenney CC0 impact + whoosh, packed by tools/axe/sfx.mjs into models/axe-sfx.js
// The steel edges glow a little (a soft pale-blue pulse), brighter through a swing.
import * as THREE from "three";
import { AXE_MODEL } from "./models/axe.js";
import { AXE_ANIM } from "./models/axe-anim.js";
import { AXE_SFX } from "./models/axe-sfx.js";
import { reachArm } from "./gun-hold.js";
import { A } from "./37-audio.js";

export const AXE = {
  scale: 1.2,           // the CC0 model is ~1 m; the game's axe is a big one (~1.2 m)
  headTop: -0.37, slim: 0.62,   // model y above the head: the handle and pommel, slimmed by this much
  grip2: 0.36,          // the support hand, this far up the handle from the gun hand (model metres, before scale)
  glow: 0x6fd3ff, glowBase: 0.32, glowPulse: 0.12, glowSwing: 0.9,
  // the shove a hit gives (m/s): ~4-5 m of tumbling along the road on flat ground, not across the map
  shove: 7.2, lift: 2.6,
  coil: 0.7, thru: 0.35,   // the head drawn further back than the hands in the wind-up, and carried on after the hit (rad)
  carryRoll: -0.8,      // carried: how far the head is rolled back over the shoulder
};
// the attack row (08-peds ATK.axe): wind / hit / tw are only for older clients' fallback pose; axe.js poses it from the clip
export const AXE_ATK = {
  side: 0, wind: [-1.5, -0.9, -0.4, -1.4], hit: [-0.47, -0.33, 0.7, -0.86], tw: [-0.75, 0.2],
  dur: 1.12, at: 0.5, dmg: 48, reach: 2.5, kb: 9, knock: 1, react: "hook", heavy: true, wide: true, breaks: true, axe: true, pw: 1.7, kind: "axe",
};
export const AXE_COOL = 0.35;   // a moment to get the weight back round after a swing

// ------------------------------------------------------------------------------------------------ model
function b64(s) {
  if (typeof atob === "function") { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  return new Uint8Array(Buffer.from(s, "base64"));
}
let _dec = null;
function decoded() {
  if (_dec) return _dec;
  const M = AXE_MODEL, pb = b64(M.p), cb = b64(M.c), ib = b64(M.i), mb = b64(M.m);
  const pos = new Float32Array(pb.buffer.slice(pb.byteOffset, pb.byteOffset + pb.byteLength));
  // the CC0 model's handle is chunky (stylised): slim it (not the head) to a hand-sized pole
  for (let v = 0; v < M.n; v++) if (pos[v * 3 + 1] > AXE.headTop) { pos[v * 3] *= AXE.slim; pos[v * 3 + 2] *= AXE.slim; }
  const idx = new Uint16Array(ib.buffer.slice(ib.byteOffset, ib.byteOffset + ib.byteLength));
  const lin = (v) => Math.pow(v / 255, 2.2);
  const col = new Float32Array(M.n * 3);
  for (let i = 0; i < M.n * 3; i++) col[i] = lin(cb[i]);
  // triangles: edge (all three corners on the bright steel), wood/leather, the rest metal
  const edge = [], wood = [], metal = [];
  const warm = (v) => cb[v * 3] > cb[v * 3 + 2] + 25;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    if (mb[a] && mb[b] && mb[c]) edge.push(a, b, c);
    else if (warm(a) + warm(b) + warm(c) >= 2) wood.push(a, b, c);
    else metal.push(a, b, c);
  }
  _dec = { pos, col, edge, wood, metal };
  return _dec;
}
function geo(tris, withCol) {
  const D = decoded(), g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(D.pos, 3));
  if (withCol) g.setAttribute("color", new THREE.BufferAttribute(D.col, 3));
  g.setIndex(tris);
  g.computeVertexNormals();
  return g;
}
let _bodyMat = null;
/** The axe for a hand (own = the game's own gun material: vertex colours + the glowing edge) or for the store's
 *  display (its metal / wood materials). Built like every weapon: handle toward local -y from the grip, edges along ±z. */
export function buildAxeModel(mat, wood, own) {
  const D = decoded(), g = new THREE.Group(), pivot = new THREE.Group();
  pivot.scale.setScalar(AXE.scale);
  g.add(pivot);
  let glow = null;
  if (own) {
    _bodyMat ||= new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.35, roughness: 0.55 });
    pivot.add(new THREE.Mesh(geo([...D.wood, ...D.metal], true), _bodyMat));
    glow = new THREE.MeshStandardMaterial({ color: 0xb8bcc4, metalness: 0.75, roughness: 0.28, emissive: AXE.glow, emissiveIntensity: AXE.glowBase });
    pivot.add(new THREE.Mesh(geo(D.edge, false), glow));
  } else {
    pivot.add(new THREE.Mesh(geo(D.wood, false), wood));
    pivot.add(new THREE.Mesh(geo([...D.metal, ...D.edge], false), mat));
  }
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, AXE_MODEL.lo[1] * AXE.scale, 0);
  g.add(muzzle);
  g.userData.muzzle = muzzle;
  if (own) pivot.quaternion.copy(_qCarry);   // in hand: start on the shoulder, not hanging below the hand (hidden models still count in bounds)
  g.userData.axe = { pivot, glow, boost: 0 };
  return g;
}

// ------------------------------------------------------------------------------------------------ pose
// How the hand holds it: the handle comes out of the fist on the thumb side (hand +z), tipped a little toward the
// little finger (-y), the edges facing the knuckles (hand ±x) so a sideways sweep leads with an edge.
const GRIP_TILT = 0.35;
const _qGrip = new THREE.Quaternion(), _qCarry = new THREE.Quaternion(), _m4 = new THREE.Matrix4();
{
  const hd = new THREE.Vector3(0, -Math.sin(GRIP_TILT), Math.cos(GRIP_TILT));     // where model -y (toward the head) goes
  const ez = new THREE.Vector3(1, 0, 0);                                          // where model +z (an edge) goes
  const my = hd.clone().negate(), mx = new THREE.Vector3().crossVectors(my, ez);
  _m4.makeBasis(mx, my, ez); _qGrip.setFromRotationMatrix(_m4);
  // carried: the same grip, the head rolled back so it rests behind the shoulder
  _qCarry.setFromAxisAngle(new THREE.Vector3(1, 0, 0), AXE.carryRoll).multiply(_qGrip);
}
const easeIO = (t) => t * t * (3 - 2 * t);
// game time in the swing -> the clip's 0..1: the wind-up stretched to the impact time, the rest follows through
function clipU(t) {
  const S = AXE_ANIM.slash, at = AXE_ATK.at, dur = AXE_ATK.dur;
  if (t <= at) return S.impact * easeIO(Math.max(0, t / at) ** 0.85);
  return S.impact + (1 - S.impact) * Math.min(1, (t - at) / (dur - at));
}
function sample(clip, u, out) {
  const k = clip.k, f = Math.max(0, Math.min(1, u)) * (k.length - 1), i = Math.min(k.length - 2, Math.floor(f)), w = f - i;
  for (let j = 0; j < 6; j++) out[j] = k[i][j] + (k[i + 1][j] - k[i][j]) * w;
  return out;
}
const _s = [0, 0, 0, 0, 0, 0], _tgt = new THREE.Vector3(), _pole = new THREE.Vector3();
const _hand = new THREE.Vector3(), _chest = new THREE.Vector3(), _rad = new THREE.Vector3(), _dir = new THREE.Vector3(), _tan = new THREE.Vector3(), _bx = new THREE.Vector3(), _by = new THREE.Vector3();
const _qW = new THREE.Quaternion(), _qP = new THREE.Quaternion(), _UP = new THREE.Vector3(0, 1, 0);
// the in-hand rotation that points the axe out along chest -> hands (tilt: + up), head flat, an edge leading
function sweepQuat(r, axeG, tilt, yaw, out) {
  axeG.updateWorldMatrix(true, false);
  axeG.getWorldPosition(_hand);
  r.hips.getWorldPosition(_chest); _chest.y = _hand.y;
  _rad.subVectors(_hand, _chest);
  if (_rad.lengthSq() < 0.01) r.g.getWorldDirection(_rad);
  _rad.y = 0; _rad.normalize().applyAxisAngle(_UP, yaw);   // yaw: further back in the wind-up (-), on round after the hit (+)
  _dir.copy(_rad).multiplyScalar(Math.cos(tilt)).addScaledVector(_UP, Math.sin(tilt));
  _tan.crossVectors(_UP, _rad).normalize();
  _by.copy(_dir).negate();                        // model +y: back toward the butt
  _bx.crossVectors(_by, _tan);                    // model x = y × z (z: an edge, along the sweep)
  _m4.makeBasis(_bx, _by, _tan); out.setFromRotationMatrix(_m4);
  axeG.getWorldQuaternion(_qP);
  return out.premultiply(_qP.invert());
}
export const axeSwingU = (t) => clipU(t);
/** Pose a body holding the axe (you or a friend). t: time into a swing (<0: just carrying it), axeG: the built axe
 *  (buildAxeModel group), now: seconds (glow pulse). Call after the arms' ordinary pose; it overrides the arms. */
export function poseAxe(r, axeG, t, now = 0) {
  const U = axeG && axeG.userData.axe;
  if (!U) return;
  const dt = Math.min(0.1, Math.max(0, now - (U.now ?? now))); U.now = now;
  const setA = (arm, fore, a) => { arm.rotation.set(a[0], a[1], a[2]); fore.rotation.set(a[3], 0, 0); };
  const swinging = t >= 0 && t <= AXE_ATK.dur;
  if (swinging) {
    sample(AXE_ANIM.slash, clipU(t), _s);
    setA(r.armL, r.foreL, _s);
    r.hips.rotation.y = _s[4] * 1.35;          // the body coils and unwinds through it (more than the one-handed clip)
    r.hips.rotation.x += _s[5] * 0.5;
    // the axe sweeps out from the body like a long arm: along the line from your chest through your hands, the flat of
    // the head level and an edge leading; raised a little in the wind-up, dropping through the follow-through.
    // It eases out of the shoulder carry at the start and back onto the shoulder at the end.
    const inK = Math.min(1, t / 0.2), outK = Math.min(1, Math.max(0, (AXE_ATK.dur - t) / 0.3)), k = easeIO(Math.min(inK, outK));
    const u = clipU(t), imp = AXE_ANIM.slash.impact;
    const tilt = u < imp ? 0.3 - 0.42 * (u / imp) : -0.12 - 0.5 * Math.min(1, (u - imp) / (1 - imp));
    const yaw = u < imp ? -AXE.coil * Math.sin(Math.PI * Math.min(1, u / imp) ** 0.7) : AXE.thru * Math.sin(Math.PI * 0.5 * Math.min(1, (u - imp) / (0.6 - imp)));
    sweepQuat(r, axeG, tilt, yaw, _qW);
    U.pivot.quaternion.copy(_qCarry).slerp(_qW, k);
    U.boost = Math.max(U.boost, Math.sin(Math.min(1, t / AXE_ATK.dur) * Math.PI));
    // the other hand on the handle, further up
    axeG.updateWorldMatrix(true, true);
    U.pivot.localToWorld(_tgt.set(0, -AXE.grip2, 0));
    _pole.set(0, -1, 0);
    reachArm(r.armR, r.foreR, _tgt, _pole, 0.9 * easeIO(Math.min(inK, outK)));
  } else {
    // carried on the shoulder: gun hand up by the chest, head behind; the other arm swings free
    setA(r.armL, r.foreL, [-0.35, 0.15, 0.12, -1.75]);
    U.pivot.quaternion.copy(_qCarry);
  }
  // the glow: a slow soft pulse, brighter through a swing, fading after
  U.boost = Math.max(0, U.boost - dt * 1.6);
  if (U.glow) U.glow.emissiveIntensity = AXE.glowBase + AXE.glowPulse * Math.sin(now * 2.3) + AXE.glowSwing * U.boost;
}

// ------------------------------------------------------------------------------------------------ sounds
const _buf = {};
let _ctxFor = null;
function load(name) {
  if (!A || !A.ctx || A.ctx.state === "closed") return null;
  if (_ctxFor !== A.ctx) { _ctxFor = A.ctx; for (const k in _buf) delete _buf[k]; }
  if (_buf[name] !== undefined) return _buf[name];
  _buf[name] = null;
  try {
    const u = b64(AXE_SFX[name]);
    const p = A.ctx.decodeAudioData(u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength), (b) => { _buf[name] = b; }, () => {});
    if (p && p.catch) p.catch(() => {});
  } catch (e) { /* no sample: the synth sound still plays */ }
  return null;
}
/** play "hit" or "swing" at a point, d = distance from you (m) */
export function axeSound(name, d = 0, vol = 1) {
  const b = load(name);
  if (!b || !A.bus || !A.bus.sfx) return false;
  const g = A.ctx.createGain();
  g.gain.value = vol * Math.min(1, 6 / Math.max(6, d)) * (name === "hit" ? 0.9 : 0.55);
  if (g.gain.value < 0.02) return false;
  const s = A.ctx.createBufferSource();
  s.buffer = b; s.playbackRate.value = name === "hit" ? 0.82 + Math.random() * 0.08 : 0.78 + Math.random() * 0.1;   // lower: a big heavy axe
  s.connect(g); g.connect(A.bus.sfx);
  s.start();
  return true;
}
export function axeWarm() { load("hit"); load("swing"); }

// ------------------------------------------------------------------------------------------------ the shove
/** the tumble a hit starts: away from the swing (dx, dz: unit vector from the attacker), a few metres */
export function axeShoveVel(dx, dz, out = {}) {
  out.vx = dx * AXE.shove; out.vy = AXE.lift; out.vz = dz * AXE.shove;
  out.ox = -dz; out.oz = dx;       // thrown across the line of the swing: the body lies along it and log-rolls
  return out;
}
