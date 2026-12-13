// Melee feel (P1 overhaul): exaggerated, weighty, GTA-style fist fights on top of stage 14.2's moves.
//  - swings: wind-ups pulled further back, the body coils, lunges through the hit and follows through past it;
//  - reactions: a spring per body (lean, twist, roll, head) kicked by every hit, so bodies rock and wobble back;
//  - shared by the player rig (35b), pedestrians (08-peds), and friends (31-online-sync) so everyone sees the same.
// Pure functions and small state objects only: no meshes, no per-frame allocation.

export const WIND_EX = 1.3;     // how much further than the old pose the arm draws back
export const TWIST_EX = 1.35;   // how much more the hips coil and unwind
export const KB_EX = 1.5;       // knockback multiplier
// slower, heavier wind-ups for the big shots: [at, dur] (jab and cross stay snappy)
const TIMING = { hook: [0.22, 0.5], upper: [0.28, 0.62], heavy: [0.36, 0.76], round: [0.36, 0.8], bat: [0.32, 0.72] };
const KNOCK = { hook: 0.22, upper: 0.75, heavy: 0.6, round: 0.5, bat: 0.55 };

// how hard a move is, 0.6 (jab) .. 1.7 (bat)
export function power(a) { return Math.min(1.7, Math.max(0.6, a.dmg / 20)); }

/** Push every attack in the ATK table further (call once, after all moves are defined). */
export function exaggerate(ATK, GUARD_L, GUARD_R) {
  if (ATK.__ex) return;
  for (const [k, a] of Object.entries(ATK)) {
    if (!a || !a.wind) continue;
    a.kind = k;
    const g = a.side ? GUARD_R : GUARD_L;
    a.wind = a.wind.map((v, i) => g[i] + (v - g[i]) * WIND_EX);
    a.tw = [a.tw[0] * TWIST_EX, a.tw[1] * TWIST_EX];
    a.kb *= KB_EX;
    if (TIMING[k]) { a.at = TIMING[k][0]; a.dur = TIMING[k][1]; }
    if (KNOCK[k] != null) a.knock = KNOCK[k];
    a.pw = power(a);
  }
  Object.defineProperty(ATK, "__ex", { value: true });
}

const ease = (t) => t * t * (3 - 2 * t);
/** Body motion through an attack: coil back and dip in the wind-up, lunge and lean through the hit, settle.
 *  Returns out = { lean (rad, + forward), drop (m), lunge (m forward), roll (rad) }. */
export function attackBody(a, t, out) {
  const pw = a.pw || power(a), at = a.at, dur = a.dur;
  const coil = t < at ? ease(t / at) : 1 - ease(Math.min(1, (t - at) / ((dur - at) * 0.3)));
  const s0 = at * 0.7, s = Math.max(0, (t - s0) / (dur - s0));
  const thru = t < s0 ? 0 : s < 0.35 ? ease(s / 0.35) : 1 - ease(Math.min(1, (s - 0.35) / 0.65));
  out.lean = (-0.13 * coil + 0.24 * thru) * pw;
  out.drop = (0.035 * coil + 0.05 * thru) * pw;
  out.lunge = (-0.05 * coil + 0.15 * thru) * pw;
  out.roll = (a.react === "hook" || a.wide ? (a.side ? -1 : 1) * 0.12 : 0) * thru * pw;
  return out;
}

/* ---- springy hit reactions ---- */
export function newSway() { return { l: 0, vl: 0, t: 0, vt: 0, r: 0, vr: 0, hx: 0, vhx: 0, hy: 0, vhy: 0, on: false }; }
const K = 150, C = 11, KH = 230, CH = 14, LIM = 0.95;
/** Kick a body's spring: lean (+ forward), twist, roll, head pitch (+ down), head yaw (rad/s). */
export function swayKick(s, l, t, r, hx, hy) { s.vl += l; s.vt += t; s.vr += r; s.vhx += hx; s.vhy += hy; s.on = true; }
/** Kick for a hit of kind ("head", "hook", "upper", "body"), side ±1, strength amp (~0.4 .. 1.6). */
export function swayHit(s, kind, side, amp) {
  side = side || 1; amp = amp ?? 1;
  if (kind === "hook") swayKick(s, -0.6 * amp, side * 3.4 * amp, side * 1.6 * amp, -0.8 * amp, side * 6.5 * amp);
  else if (kind === "upper") swayKick(s, -3.6 * amp, 0, side * 0.6 * amp, -7 * amp, 0);
  else if (kind === "body") swayKick(s, 3.4 * amp, side * 0.8 * amp, 0, 2.2 * amp, 0);
  else swayKick(s, -2.4 * amp, side * 0.6 * amp, 0, -5 * amp, side * 1.2 * amp);
}
function spring(s, x, v, k, c, h) {
  s[v] += (-k * s[x] - c * s[v]) * h; s[x] += s[v] * h;
  if (s[x] > LIM) { s[x] = LIM; if (s[v] > 0) s[v] = 0; } else if (s[x] < -LIM) { s[x] = -LIM; if (s[v] < 0) s[v] = 0; }
}
export function stepSway(s, dt) {
  if (!s || !s.on) return;
  dt = Math.min(dt, 0.1);
  const n = Math.max(1, Math.ceil(dt * 120)), h = dt / n;
  for (let i = 0; i < n; i++) {
    spring(s, "l", "vl", K, C, h); spring(s, "t", "vt", K, C, h); spring(s, "r", "vr", K, C, h);
    spring(s, "hx", "vhx", KH, CH, h); spring(s, "hy", "vhy", KH, CH, h);
  }
  const e = Math.abs(s.l) + Math.abs(s.t) + Math.abs(s.r) + Math.abs(s.hx) + Math.abs(s.hy)
    + (Math.abs(s.vl) + Math.abs(s.vt) + Math.abs(s.vr) + Math.abs(s.vhx) + Math.abs(s.vhy)) * 0.05;
  if (e < 0.002) { s.l = s.vl = s.t = s.vt = s.r = s.vr = s.hx = s.vhx = s.hy = s.vhy = 0; s.on = false; }
}
/** A hit on the player (or anything with a sway and a hit counter friends watch). */
export function hitFeel(o, kind, side, amp) { swayHit(o.sw ||= newSway(), kind, side, amp); o.hitN = ((o.hitN | 0) + 1) % 1000; }
/** Apply a sway to a full rig (player or friend). */
export function applySway(r, s) {
  if (!s || !s.on) return;
  r.hips.rotation.x += s.l; r.hips.rotation.y += s.t; r.hips.rotation.z += s.r;
  r.headG.rotation.x += s.hx; r.headG.rotation.y += s.hy;
}
/** Apply attackBody to a full rig. The lunge isn't applied to rigs (their legs hang off the hips; moving the hips would slide the feet): the lean carries it. */
const _b = { lean: 0, drop: 0, lunge: 0, roll: 0 };
export function applyAttackBody(r, a, t) {
  attackBody(a, t, _b);
  r.hips.rotation.x += _b.lean; r.hips.position.y -= _b.drop; r.hips.rotation.z += _b.roll;
  return _b;
}
