// Wrestling: the four styles, the move list and every pose, as plain functions of (state, move, time).
// The same pose code draws you, the NPC wrestlers and friends online, so the network only needs a move id,
// its clock and where it started, never the limbs. No physics, no ragdoll: every move is scripted.
import * as THREE from "three";

// ---------------- the four wrestlers ----------------
// spd: walk / attack speed, pow: damage, tough: damage taken, rev: how often the AI reverses, look: ring attire
export const STYLES = {
  titan: { key: "titan", name: "THE TITAN", kind: "POWERHOUSE", scale: [1.13, 1.1, 1.12], spd: 0.86, pow: 1.25, tough: 0.85, rev: 0.18,
    light: ["punch", "punch", "haymaker"], heavy: "bigboot", grap: ["bodyslam", "chokeslam"], fin: "powerbomb",
    look: { top: "bare", bot: 0x111114, botType: "shorts", shoe: 0x141416, shoeType: "boots", pads: 0x18181c, tape: null, mask: null } },
  phantom: { key: "phantom", name: "THE PHANTOM", kind: "HIGH-FLYER", scale: [0.95, 0.96, 0.95], spd: 1.16, pow: 0.9, tough: 1.1, rev: 0.22,
    light: ["kick", "kick", "spinkick"], heavy: "dropkick", grap: ["bodyslam", "ddt"], fin: "splash",
    look: { top: "bare", bot: 0x1fa6e8, botType: "pants", shoe: 0xf2c22e, shoeType: "boots", pads: null, tape: null, mask: [0xf2c22e, 0x1fa6e8] } },
  viper: { key: "viper", name: "THE VIPER", kind: "STRIKER", scale: [0.97, 1.02, 0.97], spd: 1.06, pow: 1.0, tough: 1.0, rev: 0.25,
    light: ["punch", "punch", "kick"], heavy: "bigkick", grap: ["bodyslam", "ddt"], fin: "superkick",
    look: { top: "bare", bot: 0x1a1d22, botType: "pants", shoe: 0x1a1d22, shoeType: "boots", pads: null, tape: 0xf1f1ee, mask: null } },
  surgeon: { key: "surgeon", name: "THE SURGEON", kind: "TECHNICIAN", scale: [1.02, 1.0, 1.02], spd: 0.98, pow: 1.0, tough: 1.0, rev: 0.4,
    light: ["chop", "punch", "chop"], heavy: "bigkick", grap: ["suplex", "ddt"], fin: "ddt",
    look: { top: 0x6a1b2a, bot: 0x6a1b2a, botType: "shorts", shoe: 0x101012, shoeType: "boots", pads: 0x101012, tape: null, mask: null } },
};
export const STYLE_KEYS = ["titan", "phantom", "viper", "surgeon"];

// ---------------- moves ----------------
// kind: strike (one hit at `hit` seconds, within `reach` metres, in front), grapple (both wrestlers scripted, damage at `hit`),
// dive (a jump that lands on a grounded opponent). T = length (s), dmg = base damage, st = stamina cost, kd = knocks down,
// stun = stagger time, ground = only hits someone on the canvas, big = can be reversed with R, fall = attacker ends on the canvas
export const MOVES = {
  punch:     { kind: "strike", T: 0.42, hit: 0.17, reach: 1.25, dmg: 4, st: 3, stun: 0.32 },
  chop:      { kind: "strike", T: 0.5, hit: 0.22, reach: 1.2, dmg: 5, st: 4, stun: 0.36 },
  kick:      { kind: "strike", T: 0.5, hit: 0.22, reach: 1.45, dmg: 5, st: 4, stun: 0.36 },
  spinkick:  { kind: "strike", T: 0.62, hit: 0.3, reach: 1.5, dmg: 7, st: 6, stun: 0.5 },
  haymaker:  { kind: "strike", T: 0.82, hit: 0.44, reach: 1.3, dmg: 11, st: 10, stun: 0.7, big: true },
  bigboot:   { kind: "strike", T: 0.8, hit: 0.4, reach: 1.55, dmg: 11, st: 10, stun: 0.6, kd: true, big: true },
  bigkick:   { kind: "strike", T: 0.75, hit: 0.38, reach: 1.55, dmg: 10, st: 9, stun: 0.7, big: true },
  dropkick:  { kind: "strike", T: 1.25, hit: 0.42, reach: 2.0, dmg: 12, st: 12, kd: true, big: true, fall: true },
  superkick: { kind: "strike", T: 0.85, hit: 0.42, reach: 1.6, dmg: 13, st: 10, kd: true, big: true },
  clothesline: { kind: "strike", T: 0.7, hit: 0.24, reach: 1.5, dmg: 10, st: 8, kd: true, run: true, big: true },
  spear:     { kind: "strike", T: 1.05, hit: 0.28, reach: 1.7, dmg: 13, st: 12, kd: true, run: true, big: true, fall: true },
  stomp:     { kind: "strike", T: 0.55, hit: 0.3, reach: 1.45, dmg: 5, st: 4, ground: true },
  elbowdrop: { kind: "strike", T: 1.25, hit: 0.6, reach: 1.7, dmg: 11, st: 10, ground: true, fall: true },
  bodyslam:  { kind: "grapple", T: 1.6, hit: 1.02, dmg: 12, st: 10, kd: true },
  suplex:    { kind: "grapple", T: 1.9, hit: 1.15, dmg: 14, st: 12, kd: true, fall: true },
  ddt:       { kind: "grapple", T: 1.55, hit: 0.95, dmg: 14, st: 11, kd: true, fall: true },
  chokeslam: { kind: "grapple", T: 1.8, hit: 1.2, dmg: 15, st: 13, kd: true },
  powerbomb: { kind: "grapple", T: 2.1, hit: 1.45, dmg: 17, st: 14, kd: true },
  splash:    { kind: "dive", T: 1.45, hit: 1.05, reach: 4.5, dmg: 18, st: 12, ground: true, fall: true },
};
// finisher versions hit much harder; the AI and the HUD read these names
export const FIN_MULT = 2.1;
export const MOVE_NAMES = { punch: "PUNCH", chop: "CHOP", kick: "KICK", spinkick: "SPIN KICK", haymaker: "HAYMAKER", bigboot: "BIG BOOT",
  bigkick: "HIGH KICK", dropkick: "DROPKICK", superkick: "SUPERKICK", clothesline: "CLOTHESLINE", spear: "SPEAR", stomp: "STOMP",
  elbowdrop: "ELBOW DROP", bodyslam: "BODY SLAM", suplex: "SUPLEX", ddt: "DDT", chokeslam: "CHOKESLAM", powerbomb: "POWERBOMB",
  splash: "DIVING BODY SPLASH" };
export const MOVE_IDS = Object.keys(MOVES);

// ---------------- poses ----------------
// a pose: hips height y, lean (forward +), twist, roll, head pitch, arms [x, y, z, elbow] and legs [x, z, knee]
const P = (y, lean, twist, aL, aR, gL, gR, head = 0, roll = 0) => ({ y, lean, twist, roll, head, aL, aR, gL, gR });
const lerp = (a, b, k) => a + (b - a) * k;
const ease = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
const cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
function mix(a, b, k) {
  const L4 = (p, q) => [lerp(p[0], q[0], k), lerp(p[1], q[1], k), lerp(p[2], q[2], k), lerp(p[3] ?? 0, q[3] ?? 0, k)];
  const L3 = (p, q) => [lerp(p[0], q[0], k), lerp(p[1], q[1], k), lerp(p[2], q[2], k)];
  return { y: lerp(a.y, b.y, k), lean: lerp(a.lean, b.lean, k), twist: lerp(a.twist, b.twist, k), roll: lerp(a.roll, b.roll, k),
    head: lerp(a.head, b.head, k), aL: L4(a.aL, b.aL), aR: L4(a.aR, b.aR), gL: L3(a.gL, b.gL), gR: L3(a.gR, b.gR) };
}
// play a list of [time, pose] keys at time t (eased between keys)
function keys(list, t) {
  if (t <= list[0][0]) return list[0][1];
  for (let i = 1; i < list.length; i++)
    if (t <= list[i][0]) return mix(list[i - 1][1], list[i][1], ease((t - list[i - 1][0]) / (list[i][0] - list[i - 1][0])));
  return list[list.length - 1][1];
}

// fighting stance: knees bent, lead foot forward, hands up
const STANCE = P(0.86, 0.12, 0.15, [-0.85, 0, 0.32, -1.9], [-0.95, 0, -0.28, -2.05], [-0.62, 0.06, 0.78], [-0.02, -0.06, 0.62], -0.08);
const STANCE2 = P(0.85, 0.14, 0.1, [-0.8, 0, 0.36, -1.85], [-1.0, 0, -0.25, -2.1], [-0.58, 0.06, 0.82], [0.0, -0.06, 0.66], -0.1);
const BLOCK = P(0.83, 0.2, 0, [-1.45, 0.35, 0.12, -2.3], [-1.45, -0.35, -0.12, -2.3], [-0.6, 0.08, 0.9], [-0.08, -0.08, 0.78], 0.25);
const STAND = P(0.94, 0, 0, [0.02, 0, 0.12, -0.15], [0.02, 0, -0.12, -0.15], [0, 0.03, 0.04], [0, -0.03, 0.04]);
const CROUCH = P(0.62, 0.45, 0, [-0.9, 0, 0.25, -1.4], [-0.9, 0, -0.25, -1.4], [-1.25, 0.12, 1.9], [-1.05, -0.12, 2.0], 0.1);
// strikes
const PUNCH_WIND = P(0.85, 0.08, 0.45, [-0.85, 0, 0.3, -1.9], [-0.75, 0.1, -0.35, -2.3], [-0.6, 0.06, 0.8], [0.02, -0.06, 0.6], -0.08);
const PUNCH_OUT = P(0.84, 0.28, -0.42, [-0.9, 0, 0.3, -2.0], [-1.55, -0.05, -0.05, -0.12], [-0.68, 0.06, 0.72], [0.12, -0.06, 0.45], 0);
const CHOP_UP = P(0.86, 0.02, 0.6, [-0.8, 0, 0.3, -1.9], [-2.4, 0.2, -0.55, -1.2], [-0.6, 0.06, 0.8], [0.0, -0.06, 0.6], -0.12);
const CHOP_OUT = P(0.83, 0.3, -0.55, [-0.8, 0, 0.3, -1.9], [-1.1, -0.6, -0.4, -0.25], [-0.66, 0.06, 0.75], [0.1, -0.06, 0.5], 0.05);
const KICK_CH = P(0.88, -0.05, 0.1, [-0.7, 0, 0.5, -1.7], [-0.6, 0, -0.5, -1.7], [-0.2, 0.08, 0.3], [-1.3, -0.04, 1.8], -0.05);
const KICK_OUT = P(0.9, -0.2, 0.1, [-0.5, 0, 0.6, -1.5], [-0.4, 0, -0.6, -1.5], [-0.15, 0.08, 0.2], [-1.6, -0.04, 0.1], 0);
const HIGHKICK = P(0.9, -0.38, 0.25, [-0.4, 0, 0.8, -1.3], [-0.3, 0, -0.8, -1.3], [-0.05, 0.1, 0.15], [-2.15, -0.1, 0.05], 0.1);
const HAY_WIND = P(0.83, -0.1, 0.9, [-0.9, 0, 0.3, -1.8], [-0.4, 0.6, -1.2, -1.2], [-0.55, 0.06, 0.8], [0.15, -0.06, 0.55], -0.1);
const HAY_OUT = P(0.82, 0.35, -0.75, [-0.7, 0, 0.4, -1.6], [-1.4, -0.9, -0.6, -0.3], [-0.75, 0.06, 0.7], [0.2, -0.06, 0.4], 0.05);
const CLOTHES = P(0.86, 0.15, -0.3, [-0.6, 0, 0.3, -0.6], [-1.55, 0.15, -1.25, -0.08], [-0.7, 0.08, 0.6], [0.4, -0.08, 0.5], 0);
const RUNPOSE = P(0.84, 0.32, 0, [-1.1, 0, 0.25, -1.6], [0.5, 0, -0.25, -1.5], [-0.95, 0.04, 1.0], [0.55, -0.04, 1.2], -0.1);
const SPEAR = P(0.66, 1.0, 0, [-1.5, 0, 0.45, -0.6], [-1.5, 0, -0.45, -0.6], [-0.9, 0.06, 1.5], [0.55, -0.06, 0.6], -0.5);
const TACKLE = P(0.94, 0, 0, [-2.4, 0, 0.5, -0.9], [-2.4, 0, -0.5, -0.9], [0.1, 0.08, 0.3], [0.2, -0.08, 0.5], -0.6);
const STOMP_UP = P(0.92, -0.05, 0.1, [-0.5, 0, 0.5, -1.6], [-0.5, 0, -0.5, -1.6], [-0.05, 0.06, 0.1], [-1.25, -0.04, 1.7], 0.25);
const STOMP_DN = P(0.86, 0.12, 0.1, [-0.6, 0, 0.45, -1.7], [-0.6, 0, -0.45, -1.7], [-0.4, 0.06, 0.6], [-0.75, -0.04, 0.55], 0.45);
const ARMS_UP = P(0.94, -0.1, 0, [-2.9, 0, 0.35, -0.2], [-2.9, 0, -0.35, -0.2], [0, 0.06, 0.05], [0, -0.06, 0.05], -0.3);
const FLEX = P(0.9, 0.05, 0, [-0.3, 0, 1.45, -2.2], [-0.3, 0, -1.45, -2.2], [-0.15, 0.12, 0.2], [0.05, -0.12, 0.2], -0.15);
const TAUNT = P(0.94, -0.12, 0.2, [-2.6, 0, 0.5, -0.4], [-0.3, 0, -0.9, -1.2], [0, 0.08, 0.04], [0, -0.08, 0.04], -0.35);
const STAGGER = P(0.88, -0.35, -0.2, [-0.4, 0, 0.75, -0.8], [-0.2, 0, -0.85, -0.6], [0.2, 0.1, 0.35], [-0.45, -0.1, 0.4], 0.35);
// on the canvas: lying on the back (body rotated by the caller), arms out, knees a little bent
const LIE = P(0.94, 0, 0, [-0.15, 0, 0.75, -0.2], [-0.1, 0, -0.7, -0.25], [-0.15, 0.1, 0.35], [-0.05, -0.08, 0.15], 0.1);
const LIE_HURT = P(0.94, 0, 0, [-0.6, 0, 0.35, -1.5], [-0.3, 0, -0.5, -0.4], [-0.75, 0.1, 1.3], [-0.1, -0.05, 0.2], 0.25);
const KNEEL = P(0.5, 0.3, 0, [-0.4, 0, 0.3, -0.5], [-0.6, 0, -0.3, -0.5], [-1.45, 0.08, 1.95], [0.05, -0.08, 1.6], 0.2);
// lying across the opponent for a pin (the body is tipped face down by the caller): arms hooking, knees on the canvas
const PIN = P(0.94, 0, 0, [-1.25, 0, 0.55, -0.8], [-1.0, 0, -0.65, -0.6], [-0.95, 0.2, 1.55], [-0.6, -0.2, 1.35], 0.35);
const PIN_HIP = { f: 0, u: 0.5, pitch: Math.PI / 2 - 0.22, roll: 0, yaw: 0 };
// grapples (attacker)
const LOCKUP = P(0.84, 0.28, 0, [-1.45, -0.25, 0.25, -0.9], [-1.5, 0.25, -0.2, -1.0], [-0.55, 0.08, 0.7], [0.15, -0.08, 0.55], 0.1);
const LIFTCHEST = P(0.82, -0.08, 0, [-1.5, 0, 0.35, -1.7], [-1.5, 0, -0.35, -1.6], [-0.4, 0.12, 0.6], [-0.2, -0.12, 0.5], -0.1);
const SLAMDN = P(0.8, 0.35, 0, [-1.15, 0, 0.35, -0.5], [-1.15, 0, -0.35, -0.5], [-0.55, 0.12, 0.8], [0.0, -0.12, 0.6], 0.2);
const OVERHEAD = P(0.9, -0.15, 0, [-2.9, 0, 0.3, -0.3], [-2.9, 0, -0.3, -0.3], [-0.2, 0.14, 0.3], [0.1, -0.14, 0.25], -0.4);
const CHOKE_UP = P(0.9, -0.1, 0, [-0.5, 0, 0.5, -1.3], [-2.6, 0, -0.2, -0.15], [-0.2, 0.1, 0.3], [0.15, -0.1, 0.2], -0.35);
const SHOULDERS = P(0.88, 0.05, 0, [-2.4, 0, 0.6, -1.9], [-2.4, 0, -0.6, -1.9], [-0.3, 0.14, 0.4], [0.05, -0.14, 0.3], -0.1);
const SIT_SLAM = P(0.45, 0.6, 0, [-1.1, 0, 0.5, -0.5], [-1.1, 0, -0.5, -0.5], [-1.5, 0.3, 2.3], [-1.5, -0.3, 2.3], 0.3);
const HEADLOCK = P(0.84, 0.32, 0.1, [-1.25, 0.6, 0.15, -1.9], [-1.1, -0.2, -0.3, -1.6], [-0.55, 0.08, 0.7], [0.1, -0.08, 0.55], 0.15);
// grapples (defender): bent over in a hold, held flat, upside down
const BENT = P(0.86, 1.05, 0, [-1.3, 0, 0.35, -0.9], [-1.3, 0, -0.35, -0.9], [-0.25, 0.08, 0.35], [0.05, -0.08, 0.3], -0.6);
const HELD = P(0.94, 0, 0, [-0.6, 0, 0.9, -0.4], [-0.6, 0, -0.9, -0.4], [-0.3, 0.12, 0.5], [-0.1, -0.12, 0.4], 0.1);
const DANGLE = P(0.94, 0, 0, [-0.5, 0, 0.5, -1.1], [-0.5, 0, -0.5, -1.1], [-0.2, 0.08, 0.6], [-0.4, -0.08, 0.7], 0.3);

export const BASE = { STANCE, STAND, LIE };

// getting up off the back: sit up drawing the knees in (feet planted by the hips), rise into a crouch over the feet,
// stand. Hips start at `f` forward and end RISE_F further on (the caller moves the wrestler there when it's done).
export const RISE_F = 0.34;
function riseBack(k, f = 0) {
  if (k < 0.42) {
    const kk = ease(k / 0.42), pitch = lerp(-Math.PI / 2, -0.3, kk);
    const thL = lerp(-Math.PI / 2, -2.3, kk), thR = lerp(-Math.PI / 2, -2.15, ease(Math.min(1, kk * 1.3)));   // thighs, world angle
    const p = P(0.94, 0, 0, [lerp(-0.15, 0.7, kk), 0, lerp(0.75, 0.3, kk), lerp(-0.2, -0.25, kk)], [lerp(-0.1, 0.7, kk), 0, lerp(-0.7, -0.3, kk), lerp(-0.25, -0.25, kk)],
      [thL - pitch, 0.1, 1.9 * kk], [thR - pitch, -0.1, 1.75 * kk], lerp(0.1, 0.2, kk));
    return { p, hip: { f, u: lerp(0.17, 0.16, kk), pitch, roll: 0, yaw: 0 } };
  }
  if (k < 0.74) {   // weight forward over the feet, up into a crouch
    const kk = ease((k - 0.42) / 0.32), pitch = lerp(-0.3, 0, kk);
    const s = riseBack(0.4199, f).p;
    const p = mix(s, CROUCH, kk);
    p.gL = [lerp(-2.3 + 0.3, -1.25, kk) + 0 * pitch, 0.12, lerp(1.9, 1.9, kk)]; p.gR = [lerp(-2.15 + 0.3, -1.05, kk), -0.12, lerp(1.75, 2.0, kk)];
    // legs are given in the body's frame here: undo the body pitch so the feet stay planted
    p.gL[0] = lerp(-2.3, -1.25, kk) - pitch + p.lean; p.gR[0] = lerp(-2.15, -1.05, kk) - pitch + p.lean;
    return { p, hip: { f: f + RISE_F * kk, u: lerp(0.16, CROUCH.y, kk), pitch, roll: 0, yaw: 0 } };
  }
  const p = mix(CROUCH, STANCE, ease((k - 0.74) / 0.26));
  return { p, hip: { f: f + RISE_F, u: p.y, pitch: 0, roll: 0, yaw: 0 } };
}
// getting up from face down: push up onto the knees, then stand
const PRONE = P(0.94, 0, 0, [-1.45, 0, 0.5, -0.7], [-1.45, 0, -0.5, -0.7], [0.05, 0.1, 0.1], [0.05, -0.1, 0.1], -0.4);
function riseFront(k, f = 0, u0 = 0.17, pitch0 = Math.PI / 2) {
  if (k < 0.55) {
    const kk = ease(k / 0.55), pitch = lerp(pitch0, 0.15, kk);
    const p = mix(PRONE, KNEEL, kk);
    p.gL = [lerp(0.05, -1.45, kk) - pitch * kk + p.lean, 0.08, lerp(0.1, 1.95, kk)];
    p.gR = [lerp(0.05, 0.05, kk) - pitch * kk + p.lean, -0.08, lerp(0.1, 1.6, kk)];
    return { p, hip: { f, u: lerp(u0, 0.5, kk), pitch, roll: 0, yaw: 0 } };
  }
  const p = mix(KNEEL, STANCE, ease((k - 0.55) / 0.45));
  return { p, hip: { f, u: p.y, pitch: 0, roll: 0, yaw: 0 } };
}

// hips (centre) offset of the defender in the attacker's frame for each grapple: f = forward, u = up from the canvas,
// pitch (+ = face down, - = on the back), roll, yaw (relative turn)
const DEF = {
  lock: (k) => ({ f: 0.78, u: 0.82, pitch: 0.95, roll: 0, yaw: Math.PI, pose: BENT }),
  bodyslam: (t) => {
    if (t < 0.35) return { ...DEF.lock(), pose: mix(BENT, HELD, t / 0.35) };
    if (t < 0.85) { const k = ease((t - 0.35) / 0.5); return { f: lerp(0.78, 0.25, k), u: lerp(0.82, 1.62, k), pitch: lerp(0.95, -Math.PI / 2, k), roll: lerp(0, -0.2, k), yaw: lerp(Math.PI, Math.PI / 2, k), pose: HELD }; }
    const k = ease((t - 0.85) / 0.17); if (t < 1.02) return { f: lerp(0.25, 1.05, k), u: lerp(1.62, 0.17, k), pitch: -Math.PI / 2, roll: 0, yaw: Math.PI / 2, pose: HELD };
    return { f: 1.05, u: 0.17, pitch: -Math.PI / 2, roll: 0, yaw: Math.PI / 2, pose: LIE_HURT };
  },
  suplex: (t) => {
    if (t < 0.4) return { ...DEF.lock(), pose: mix(BENT, HELD, t / 0.4) };
    if (t < 0.85) { const k = ease((t - 0.4) / 0.45); return { f: lerp(0.78, 0.2, k), u: lerp(0.82, 2.0, k), pitch: lerp(0.95, Math.PI, k), roll: 0, yaw: Math.PI, pose: HELD }; }
    if (t < 1.15) { const k = ease((t - 0.85) / 0.3); return { f: lerp(0.2, -1.0, k), u: lerp(2.0, 0.17, k), pitch: lerp(Math.PI, Math.PI * 1.5, k), roll: 0, yaw: Math.PI, pose: HELD }; }
    return { f: -1.0, u: 0.17, pitch: Math.PI * 1.5, roll: 0, yaw: Math.PI, pose: LIE_HURT };
  },
  ddt: (t) => {
    if (t < 0.55) return { f: 0.62, u: 0.8, pitch: 1.05, roll: 0, yaw: Math.PI, pose: BENT };
    if (t < 0.95) { const k = ease((t - 0.55) / 0.4); return { f: lerp(0.62, 0.55, k), u: lerp(0.8, 0.5, k), pitch: lerp(1.05, 2.3, k), roll: 0, yaw: Math.PI, pose: mix(BENT, DANGLE, k) }; }
    const k = ease((t - 0.95) / 0.35); if (t < 1.3) return { f: lerp(0.55, 0.9, k), u: lerp(0.5, 0.17, k), pitch: lerp(2.3, Math.PI * 1.5, k), roll: 0, yaw: Math.PI, pose: DANGLE };
    return { f: 0.9, u: 0.17, pitch: Math.PI * 1.5, roll: 0, yaw: Math.PI, pose: LIE_HURT };
  },
  chokeslam: (t) => {
    if (t < 0.35) return { f: 0.72, u: 0.94, pitch: 0, roll: 0, yaw: Math.PI, pose: mix(STANCE, DANGLE, t / 0.35) };
    if (t < 0.95) { const k = ease((t - 0.35) / 0.6); return { f: 0.72, u: lerp(0.94, 1.75, k), pitch: 0, roll: 0, yaw: Math.PI, pose: DANGLE }; }
    if (t < 1.2) { const k = ease((t - 0.95) / 0.25); return { f: lerp(0.72, 1.15, k), u: lerp(1.75, 0.17, k), pitch: lerp(0, -Math.PI / 2, k), roll: 0, yaw: Math.PI, pose: DANGLE }; }
    return { f: 1.15, u: 0.17, pitch: -Math.PI / 2, roll: 0, yaw: Math.PI, pose: LIE_HURT };
  },
  powerbomb: (t) => {
    if (t < 0.4) return { ...DEF.lock(), pose: BENT };
    if (t < 0.95) { const k = ease((t - 0.4) / 0.55); return { f: lerp(0.78, 0.15, k), u: lerp(0.82, 2.05, k), pitch: lerp(0.95, -0.35, k), roll: 0, yaw: Math.PI, pose: mix(BENT, DANGLE, k) }; }
    if (t < 1.2) return { f: 0.15, u: 2.05, pitch: -0.35, roll: 0, yaw: Math.PI, pose: DANGLE };
    if (t < 1.45) { const k = ease((t - 1.2) / 0.25); return { f: lerp(0.15, 1.0, k), u: lerp(2.05, 0.17, k), pitch: lerp(-0.35, -Math.PI / 2, k), roll: 0, yaw: Math.PI, pose: DANGLE }; }
    return { f: 1.0, u: 0.17, pitch: -Math.PI / 2, roll: 0, yaw: Math.PI, pose: LIE_HURT };
  },
};
// attacker poses through each grapple; `fall` = where the attacker's own hips go (null = standing)
const ATT = {
  bodyslam: (t) => (t < 0.35 ? LOCKUP : t < 0.85 ? mix(LOCKUP, LIFTCHEST, ease((t - 0.35) / 0.5)) : t < 1.02 ? mix(LIFTCHEST, SLAMDN, ease((t - 0.85) / 0.17)) : mix(SLAMDN, STANCE, ease((t - 1.15) / 0.4))),
  suplex: (t) => (t < 0.4 ? HEADLOCK : t < 0.85 ? mix(HEADLOCK, OVERHEAD, ease((t - 0.4) / 0.45)) : OVERHEAD),
  ddt: (t) => (t < 0.55 ? HEADLOCK : HEADLOCK),
  chokeslam: (t) => (t < 0.35 ? mix(STANCE, CHOKE_UP, ease(t / 0.35)) : t < 0.95 ? CHOKE_UP : t < 1.2 ? mix(CHOKE_UP, SLAMDN, ease((t - 0.95) / 0.25)) : mix(SLAMDN, STANCE, ease((t - 1.4) / 0.4))),
  powerbomb: (t) => (t < 0.4 ? LOCKUP : t < 0.95 ? mix(LOCKUP, SHOULDERS, ease((t - 0.4) / 0.55)) : t < 1.2 ? SHOULDERS : t < 1.45 ? mix(SHOULDERS, SIT_SLAM, ease((t - 1.2) / 0.25)) : t < 1.7 ? SIT_SLAM : mix(SIT_SLAM, STANCE, ease((t - 1.7) / 0.4))),
};
// attackers that end up on the canvas: hips path (forward, up, pitch) through the move
const ATT_FALL = {
  suplex: (t) => (t < 0.85 ? null : t < 1.15 ? (() => { const k = ease((t - 0.85) / 0.3); return { f: lerp(0, -0.35, k), u: lerp(0.9, 0.17, k), pitch: lerp(0, -Math.PI / 2, k) }; })() : { f: -0.35, u: 0.17, pitch: -Math.PI / 2 }),
  ddt: (t) => (t < 0.55 ? null : t < 0.95 ? (() => { const k = ease((t - 0.55) / 0.4); return { f: lerp(0, -0.25, k), u: lerp(0.84, 0.22, k), pitch: lerp(0, -Math.PI / 2, k) }; })() : { f: -0.25, u: 0.17, pitch: -Math.PI / 2 }),
};

// pose for a striking move at time t
function strikePose(id, t, M) {
  const h = M.hit;
  switch (id) {
    case "punch": return keys([[0, STANCE], [h * 0.55, PUNCH_WIND], [h, PUNCH_OUT], [h + 0.08, PUNCH_OUT], [M.T, STANCE]], t);
    case "chop": return keys([[0, STANCE], [h * 0.7, CHOP_UP], [h, CHOP_OUT], [h + 0.08, CHOP_OUT], [M.T, STANCE]], t);
    case "kick": return keys([[0, STANCE], [h * 0.6, KICK_CH], [h, KICK_OUT], [h + 0.08, KICK_OUT], [M.T, STANCE]], t);
    case "spinkick": { const p = keys([[0, STANCE], [h * 0.6, KICK_CH], [h, HIGHKICK], [h + 0.1, HIGHKICK], [M.T, STANCE]], t); return { ...p, twist: p.twist + ease(t / h) * Math.PI * 2 * (t < h ? 1 : 0) }; }
    case "haymaker": return keys([[0, STANCE], [h * 0.75, HAY_WIND], [h, HAY_OUT], [h + 0.12, HAY_OUT], [M.T, STANCE]], t);
    case "bigboot": case "bigkick": case "superkick": return keys([[0, STANCE], [h * 0.6, KICK_CH], [h, HIGHKICK], [h + 0.14, HIGHKICK], [M.T, STANCE]], t);
    case "clothesline": return keys([[0, RUNPOSE], [h, CLOTHES], [h + 0.15, CLOTHES], [M.T, STANCE]], t);
    case "stomp": return keys([[0, STANCE], [h * 0.65, STOMP_UP], [h, STOMP_DN], [h + 0.08, STOMP_DN], [M.T, STANCE]], t);
  }
  return STANCE;
}

// ---------------- applying a pose to a rig ----------------
const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _v = new THREE.Vector3();
export function applyPose(r, p) {
  r.hips.position.y = p.y;
  r.hips.rotation.set(p.lean, p.twist, p.roll);
  r.headG.rotation.set(p.head, -p.twist * 0.4, 0);
  r.armL.rotation.set(p.aL[0], p.aL[1], p.aL[2]); r.foreL.rotation.set(p.aL[3], 0, 0);
  r.armR.rotation.set(p.aR[0], p.aR[1], p.aR[2]); r.foreR.rotation.set(p.aR[3], 0, 0);
  // legs hang from the hips: undo the hip lean and twist so feet stay planted
  r.legL.rotation.set(p.gL[0] - p.lean, -p.twist, p.gL[1] - p.roll);
  r.legR.rotation.set(p.gR[0] - p.lean, -p.twist, p.gR[1] - p.roll);
  if (r.shinL) { r.shinL.rotation.set(p.gL[2], 0, 0); r.shinR.rotation.set(p.gR[2], 0, 0); }
}
// place a rig by where its hips should be (world), its heading, and how it's tipped (pitch + = face down)
export function placeBody(r, sc, hx, hy, hz, yaw, pitch = 0, roll = 0, hipsY = 0.94) {
  _e.set(pitch, yaw, roll, "YXZ");
  _q.setFromEuler(_e);
  _v.set(0, hipsY * sc[1], 0).applyQuaternion(_q);
  r.g.position.set(hx - _v.x, hy - _v.y, hz - _v.z);
  r.g.rotation.copy(_e);
  r.g.scale.set(sc[0], sc[1], sc[2]);
}

// The pose and placement of one wrestler. f: { x, z, h, st (state), mv, t, sc (scale), ax, az, ah (grapple anchor) },
// floor = canvas height. Returns nothing: writes the rig.
export function poseFighter(r, f, floor, now = 0) {
  const sc = f.sc || [1, 1, 1], st = f.st, M = MOVES[f.mv];
  let p = STANCE, hip = null;   // hip: { f, u, pitch, roll, yaw } in the anchor's frame, or null = standing at (x, z)
  switch (st) {
    case "idle": case "move": {
      const run = f.run || 0, w = f.walk || 0;
      p = mix(STANCE, STANCE2, 0.5 + 0.5 * Math.sin(now * 2.2 + (f.ph || 0)));
      if (w > 0.05) {   // shuffle: small steps in the stance, a jog when running
        const s = Math.sin(f.wt || 0), a = 0.32 * Math.min(1, w) + run * 0.4;
        p = mix(p, RUNPOSE, run * 0.8);
        p = { ...p, gL: [p.gL[0] + s * a, p.gL[1], p.gL[2] + Math.max(0, -s) * a * 1.4], gR: [p.gR[0] - s * a, p.gR[1], p.gR[2] + Math.max(0, s) * a * 1.4] };
        p.y -= Math.abs(Math.cos(f.wt || 0)) * 0.03 * a;
      }
      break;
    }
    case "block": p = BLOCK; break;
    case "taunt": p = keys([[0, STANCE], [0.35, TAUNT], [1.1, TAUNT], [1.4, STANCE]], f.t); break;
    case "celebrate": p = mix(ARMS_UP, FLEX, 0.5 + 0.5 * Math.sin(f.t * 2.4)); break;
    case "stagger": p = keys([[0, STAGGER], [0.18, STAGGER], [Math.max(0.3, f.T || 0.45), STANCE]], f.t); break;
    case "strike":
      if (f.mv === "dropkick") {
        const h = M.hit;
        if (f.t < h + 0.2) { const k = ease(f.t / h); p = mix(STANCE, KICK_OUT, k); p = { ...p, gL: [-1.5, 0.08, 0.1], gR: [-1.6, -0.08, 0.1] };
          hip = { f: 0.4 * k, u: 0.94 + Math.sin(Math.min(1, f.t / (h + 0.2)) * Math.PI) * 0.75, pitch: -1.3 * k, roll: 0, yaw: 0 }; }
        else if (f.t < M.T - 0.6) { const k = ease((f.t - h - 0.2) / 0.25); hip = { f: 0.6, u: lerp(0.9, 0.17, k), pitch: -Math.PI / 2, roll: 0, yaw: 0 }; p = LIE; }
        else { const r = riseBack((f.t - (M.T - 0.6)) / 0.6, 0.6); p = r.p; hip = r.hip; if (!hip) hip = { f: 0.6, u: p.y, pitch: 0, roll: 0, yaw: 0 }; }
      } else if (f.mv === "spear") {
        const h = M.hit;
        if (f.t < h) p = mix(RUNPOSE, SPEAR, ease(f.t / h));
        else if (f.t < h + 0.25) { const k = ease((f.t - h) / 0.25); p = mix(SPEAR, TACKLE, k); p.lean = lerp(SPEAR.lean, 0, k); hip = { f: lerp(0, 0.9, k), u: lerp(0.66, 0.32, k), pitch: lerp(0, 1.25, k), roll: 0, yaw: 0 }; }
        else { const r = riseFront((f.t - h - 0.25) / (M.T - h - 0.25), 0.9, 0.32, 1.25); p = r.p; hip = r.hip || { f: 0.9, u: p.y, pitch: 0, roll: 0, yaw: 0 }; }
      } else if (f.mv === "elbowdrop") {
        const h = M.hit;
        if (f.t < h * 0.6) p = mix(STANCE, ARMS_UP, ease(f.t / (h * 0.6)));
        else if (f.t < h) { const k = ease((f.t - h * 0.6) / (h * 0.4)); p = mix(ARMS_UP, LIE, k); p = { ...p, aR: [-0.1, 0, -1.6, -2.4] }; hip = { f: lerp(0, 0.75, k), u: lerp(0.94, 0.25, k) + Math.sin(k * Math.PI) * 0.4, pitch: lerp(0, -Math.PI / 2, k), roll: lerp(0, 0.5, k), yaw: Math.PI / 2 * k }; }
        else if (f.t < h + 0.15) { p = { ...LIE, aR: [-0.1, 0, -1.6, -2.4] }; hip = { f: 0.75, u: 0.25, pitch: -Math.PI / 2, roll: 0.5, yaw: Math.PI / 2 }; }
        else { const r = riseBack((f.t - h - 0.15) / (M.T - h - 0.15), 0.75); p = r.p; hip = r.hip ? { ...r.hip, yaw: Math.PI / 2 * (1 - ease((f.t - h - 0.15) / (M.T - h - 0.15))) } : { f: 0.75, u: p.y, pitch: 0, roll: 0, yaw: 0 }; }
      } else p = strikePose(f.mv, f.t, M);
      break;
    case "dive": {   // jump high and land across a grounded opponent (from the anchor towards the target)
      const h = M.hit, k = Math.min(1, f.t / h);
      if (f.t < 0.25) p = mix(STANCE, CROUCH, ease(f.t / 0.25));
      else if (f.t < h) { p = mix(ARMS_UP, LIE, ease((k - 0.3) / 0.7)); p = { ...p, aL: [-1.5, 0, 1.3, 0], aR: [-1.5, 0, -1.3, 0] };
        const kk = (f.t - 0.25) / (h - 0.25); hip = { f: lerp(0, f.dd || 3, kk), u: lerp(0.94 + (f.top || 0) * 1.2, 0.4, kk) + Math.sin(kk * Math.PI) * (f.top ? 1.2 : 2.1), pitch: lerp(0, Math.PI / 2, ease(kk)), roll: 0, yaw: 0 }; }
      else if (f.t < h + 0.45) { p = { ...LIE, aL: [-1.5, 0, 1.2, 0], aR: [-1.5, 0, -1.2, 0] }; hip = { f: f.dd || 3, u: 0.42, pitch: Math.PI / 2, roll: 0, yaw: 0 }; }
      else { const r = riseFront((f.t - h - 0.45) / (M.T - h - 0.45), (f.dd || 3) - 0.3, 0.42); p = r.p; hip = r.hip || { f: (f.dd || 3) - 0.3, u: p.y, pitch: 0, roll: 0, yaw: 0 }; }
      break;
    }
    case "grapple": {   // attacker
      p = ATT[f.mv] ? ATT[f.mv](f.t) : LOCKUP;
      const fl = ATT_FALL[f.mv] && ATT_FALL[f.mv](f.t);
      if (fl) {
        const rise = M.T - 0.45;
        if (f.t > rise) { const r = riseBack((f.t - rise) / 0.45, fl.f); p = r.p; hip = r.hip || { f: fl.f, u: p.y, pitch: 0, roll: 0, yaw: 0 }; }
        else { p = LIE; hip = { ...fl, roll: 0, yaw: 0 }; }
      }
      break;
    }
    case "lock": p = LOCKUP; break;          // tied up, waiting for the follow-up
    case "locked": p = BENT; hip = { ...DEF.lock(), yaw: Math.PI }; break;
    case "grappled": {                        // defender: follows the attacker's script
      const d = DEF[f.mv] ? DEF[f.mv](f.t) : DEF.lock();
      p = d.pose; hip = d;
      break;
    }
    case "down": p = f.hurt ? LIE_HURT : LIE; hip = { f: 0, u: 0.17, pitch: -Math.PI / 2, roll: 0, yaw: 0 }; break;
    case "getup": { const r = riseBack(f.t / (f.T || 1.1)); p = r.p; hip = r.hip; break; }
    case "lifted": p = mix(KNEEL, STAGGER, 0.6); break;   // just hauled up off the canvas, dazed
    case "pin": p = PIN; hip = PIN_HIP; break;   // lying across the opponent
    case "pinned": p = LIE; hip = { f: 0, u: 0.17, pitch: -Math.PI / 2, roll: 0, yaw: 0 }; break;
    case "climb": {   // up the turnbuckle (anchored at the corner)
      const k = ease(Math.min(1, f.t / 0.8));
      p = mix(STANCE, ARMS_UP, k * 0.6); hip = { f: 0, u: 0.94 + k * 1.2, pitch: 0, roll: 0, yaw: 0 };
      break;
    }
  }
  if (!hip || Math.abs(hip.roll || 0) < 0.3) p = plantFeet(p, hip ? hip.u : p.y, hip ? hip.pitch : 0);
  applyPose(r, p);
  floorGuard.on = !!hip || st === "strike" || st === "dive";
  const yaw0 = hip && f.ah != null && (st === "grappled" || st === "locked") ? f.ah : f.h;
  if (!hip) { placeBody(r, sc, f.x, floor + p.y * sc[1], f.z, f.h, 0, 0, p.y); f.lift = guard(r, floor); f.hx = f.x; f.hz = f.z; return; }
  // anchored poses: grappled moves use the attacker's position and heading; the rest start from where the wrestler stood
  const bx = (st === "grappled" || st === "locked") ? f.ax : f.x, bz = (st === "grappled" || st === "locked") ? f.az : f.z;
  const fx = Math.sin(yaw0), fz = Math.cos(yaw0);
  f.hx = bx + fx * hip.f * sc[2]; f.hz = bz + fz * hip.f * sc[2];   // where the hips went (the caller may smooth jumps)
  placeBody(r, sc, f.hx, floor + hip.u * sc[1], f.hz, yaw0 + (hip.yaw || 0), hip.pitch, hip.roll || 0, p.y);
  f.lift = guard(r, floor);
}
// any pose not lying flat or rolled: a foot that would sink into the canvas bends its knee instead, so it rests on the canvas
function plantFeet(p, u, pitch) {
  if (Math.abs(pitch) > 1.4) return p;
  const piv = u - 0.05 * Math.cos(pitch);
  for (const k of ["gL", "gR"]) {
    const g = p[k], a = pitch + g[0], knee = piv - 0.43 * Math.cos(a), foot = knee - 0.46 * Math.cos(a + g[2]);
    if (foot >= 0.02) continue;
    const c = (knee - 0.02) / 0.46;
    if (c <= -1 || c >= 1) continue;
    const b = Math.acos(c);   // shin angle that puts the foot on the canvas (pointing back from the knee)
    const nb = b - a, nb2 = -b - a;   // the bend closest to what the pose wanted
    p = { ...p, [k]: [g[0], g[1], Math.abs(nb - g[2]) < Math.abs(nb2 - g[2]) ? nb : nb2] };   // a copy: poses are shared
  }
  return p;
}
// nothing goes through the canvas: find the lowest of the head, hands, elbows, knees and feet and lift the body if needed
const floorGuard = { on: false };
export const GUARD_PTS = [["headG", 0, 0.2, 0], ["foreL", 0, -0.27, 0], ["foreR", 0, -0.27, 0], ["foreL", 0, 0, 0], ["foreR", 0, 0, 0],
  ["shinL", 0, 0, 0], ["shinR", 0, 0, 0], ["shinL", 0, -0.46, 0.06], ["shinR", 0, -0.46, 0.06], ["hips", 0, -0.1, 0]];
export function guard(r, floor) {
  r.g.updateMatrixWorld(true);
  let lo = Infinity;
  for (const [k, x, y, z] of GUARD_PTS) { if (!r[k]) continue; _v.set(x, y, z); r[k].localToWorld(_v); if (_v.y < lo) lo = _v.y; }
  const lift = floor + 0.02 - lo;
  if (lift > 0) { r.g.position.y += lift; r.g.updateMatrixWorld(true); return lift; }
  return 0;
}

// where a grappled defender's hips are at the end of a move (for putting them down in the right spot)
export function grappleEnd(mv) { const d = DEF[mv] ? DEF[mv](MOVES[mv].T) : DEF.lock(); return { f: d.f, yaw: d.yaw }; }
export function grappleAt(mv, t) { return DEF[mv] ? DEF[mv](t) : DEF.lock(); }
export function attFall(mv, t) { return ATT_FALL[mv] ? ATT_FALL[mv](t) : null; }
