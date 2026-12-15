// Gait for real players (local and online; pedestrians keep their simple swing), driven by real motion capture.
// R23 (Sir: "copy postures from elsewhere", "humans arent built with pistons and hydraulics"): the idle stance and the
// walk, jog and sprint cycles come from Quaternius' Universal Animation Library (CC0), baked by tools/mocap/bake.mjs
// into models/mocap-cycles.js for this rig (hips = the whole torso, head, upper arms, forearms, thighs, shins). Each frame:
//   - the cycles are blended by speed, in step (each starts when the left foot touches down);
//   - the chest leans, twists against the legs and rolls over each step as captured, the head keeps the eyes on the
//     road, the arms swing from the shoulder with the captured elbow bend, the hips rise and fall with the stride;
//   - each foot follows the captured swing (peels off behind, tucks up, reaches for the next step) and while it is down
//     it stays exactly put while the body passes over it (planted feet, two-bone leg IK, as before);
//   - the shoes roll heel to toe (r.footRoll, used by stance.js);
//   - standing still plays the captured idle (breathing, weight on one leg, a relaxed stagger);
//   - body weight (the build or the BASE fat / muscle sliders): heavier builds stand and step wider, hold the arms out,
//     sway more and lift the feet less; muscular builds carry the chest up with the arms flared; lean ones step narrow.
// The legs are solved under the hips' whole lean (r.gaitPitch) and the thighs are handed back with that lean added, so
// callers take the hips' final lean off the thighs afterwards (35b does that; posePeer takes r.gaitPitch off): exact
// for the lean there was, and the old approximation for whatever lean is added later (aiming, a punch).
// walkT stays the phase in radians (one cycle = 2π, a footstep every π), so footstep sounds keep working.
import { MOCAP } from "./models/mocap-cycles.js";

const THIGH = 0.43, SHIN = 0.456, REACH = THIGH + SHIN;   // leg pivot -> knee, knee -> sole (human-model KNEE_Y, sole bottom)
const EXT = 0.45, PIVOT = 0.05;                                          // leg pivot sits this far under the hips group
const HIP_X = 0.13;                                          // the leg pivots, either side of the middle
const STAND_Y = 0.928;                                       // hips height standing (knees all but straight)
const TAU = Math.PI * 2;
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, k) => a + (b - a) * k;
const wrap = (x) => ((x % 1) + 1) % 1;

// speeds (m/s) at which each clip plays as captured: an easy walk, the game's run (5.3) and its sprint (8.7)
const CLIPS = [MOCAP.walk, MOCAP.jog, MOCAP.sprint];
const V_AT = [1.3, 5.3, 8.7];
// people stop walking and break into a jog at about 2 m/s: the walk hands over to the jog between these speeds
const TROT = [1.6, 3];
// cycles per second at those speeds, from human cadence (about 1.7, 2.9 and 4.3 steps a second): the game's run is a
// fast one, so the clips play a little quicker than captured and the strides stay a person's length, not a deer's
const F_AT = [0.93, 1.45, 2.15];
// the cadence (cycles a second) through the walk-to-jog change: about 2 steps a second at a brisk walk, 2.6 at a jog
const F_V = [1.3, 1.6, 3, 5.3, 8.7], F_F = [0.93, 1, 1.32, 1.45, 2.15];
const LIFT = [0.72, 0.9, 1];   // the walk's captured knee lift reads a little like marching on a short-legged rig
// share of the cycle each foot is down: as captured for the run and sprint, a touch longer for the walk; the captured
// stance and swing are stretched to fit (a planted foot can only travel as far as the leg reaches)
const DUTY = [0.6, 0.21, 0.18];
const avg = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const H0 = avg(MOCAP.idle.tab.map((t) => t.hipH));   // the captured standing hips height, in leg lengths
// arms: the capture's shoulders sit narrower than this rig's, so its arms hang further out; take the idle's spread off
// everything (the swing and the run's flare stay), leaving a slight, natural gap from the body
const ARM_IN = [avg(MOCAP.idle.tab.map((t) => t.armL[2])) + 0.07, avg(MOCAP.idle.tab.map((t) => t.armR[2])) - 0.07];
// each clip's average arm swing and chest twist, so walking backwards can swing them the other way round
for (const c of CLIPS) for (const f of [c.feet.L, c.feet.R]) f.side0 = avg(f.side);   // where each foot tracks across
for (const c of CLIPS) c.mean = { armL: avg(c.tab.map((t) => t.armL[0])), armR: avg(c.tab.map((t) => t.armR[0])), yaw: avg(c.tab.map((t) => t.torso[1])) };

// [walk, jog, sprint] weights for a speed
function weights(v, out) {
  out[0] = out[1] = out[2] = 0;
  if (v <= TROT[0]) out[0] = 1;
  else if (v <= V_AT[1]) { const k = sstep(TROT[0], TROT[1], v); out[0] = 1 - k; out[1] = k; }
  else if (v <= V_AT[2]) { const k = sstep(V_AT[1], V_AT[2], v); out[1] = 1 - k; out[2] = k; }
  else out[2] = 1;
  return out;
}
// stride and timing for a speed (m/s): the cadence as captured at each clip's speed, eased in between; slower than an
// easy walk the steps get shorter and slower; past the sprint (god mode) the cadence tops out and the strides grow
export function gaitParams(v) {
  const w = weights(v, [0, 0, 0]);
  let freq;
  if (v <= V_AT[0]) freq = F_AT[0] * (0.62 + 0.38 * Math.max(0, v) / V_AT[0]);
  else if (v <= V_AT[2]) { let i = 1; while (v > F_V[i]) i++; freq = mix(F_F[i - 1], F_F[i], (v - F_V[i - 1]) / (F_V[i] - F_V[i - 1])); }
  else freq = F_AT[2] * (1 + 0.22 * sstep(V_AT[2], 13, v));
  let duty = 0;
  for (let c = 0; c < 3; c++) duty += w[c] * DUTY[c];
  const step = v / (2 * freq);
  return { run: 1 - w[0], w, step, duty, freq, chord: 2 * step * duty };
}
// advance the phase. turnRate (rad/s) lets a standing character shuffle its feet when it turns on the spot
let IT_SEED = 7;
export function gaitAdvance(st, v, dt, turnRate = 0) {
  const shuffle = v < 0.6 ? sstep(1.4, 3, Math.abs(turnRate)) * 1.1 : 0;
  const ve = Math.max(v, shuffle);
  st.ve = ve;
  const g = gaitParams(ve);
  st.p = ((st.p || 0) + g.freq * dt) % 1;
  st.walkT = (st.walkT || 0) + g.freq * TAU * dt;
  // the idle's own clock: no two people breathe in step (its own little sequence: the game's random numbers stay
  // untouched, so anything seeded, like the zombie waves, plays out the same)
  if (st.it == null) { IT_SEED = (IT_SEED * 9301 + 49297) % 233280; st.it = (IT_SEED / 233280) * 50; }
  st.it += dt * (0.93 + 0.07 * Math.sin(st.it * 0.21));
  // smoothed "how much stepping" so starting and stopping blend instead of popping
  st.k = (st.k || 0) + (sstep(0.08, 0.9, ve) - (st.k || 0)) * Math.min(1, 10 * dt);
  return g;
}
// two-bone IK in the leg's plane: foot target (z forward, y down negative) from the leg pivot -> [thigh fwd angle, knee bend]
const _ik = [0, 0];
export function legIK(z, y) {
  let d = Math.hypot(z, y);
  d = Math.min(Math.max(d, 0.28), REACH * 0.9995);
  const g = Math.atan2(z, -y);
  const ph = Math.acos(Math.min(1, Math.max(-1, (THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d))));
  const ps = Math.acos(Math.min(1, Math.max(-1, (THIGH * THIGH + SHIN * SHIN - d * d) / (2 * THIGH * SHIN))));
  _ik[0] = g + ph; _ik[1] = Math.PI - ps;
  return _ik;
}

// the exact leg for a foot target (from the leg pivot, in the hips' frame) with this rig's Euler order (thigh: X then Z,
// so the knee is bent first, the leg splayed out, then swung forward): [thigh x, thigh z, knee]
const _sol = [0, 0, 0];
function solveLeg(x, y, z) {
  let d = Math.hypot(x, y, z);
  const dc = Math.min(Math.max(d, 0.28), REACH * 0.9995);
  const ps = Math.acos(Math.min(1, Math.max(-1, (THIGH * THIGH + SHIN * SHIN - dc * dc) / (2 * THIGH * SHIN))));
  const b = Math.PI - ps, cy = -(THIGH + SHIN * Math.cos(b)), cz = -SHIN * Math.sin(b);
  if (d > 1e-6 && dc !== d) { const k = dc / d; x *= k; y *= k; z *= k; }
  const rz = Math.asin(Math.min(1, Math.max(-1, x / -cy)));
  const uy = cy * Math.cos(rz);
  _sol[0] = Math.atan2(z, y) - Math.atan2(cz, uy);
  // keep the swing angle in the range a leg uses (atan2 wraps at straight up)
  while (_sol[0] > Math.PI) _sol[0] -= TAU; while (_sol[0] < -Math.PI) _sol[0] += TAU;
  _sol[1] = rz; _sol[2] = b;
  return _sol;
}

// ---- body weight: fat and muscle (0..1) from the look (BASE sliders, else the build picker)
const BUILD = { skinny: [0.35, 0.25], fat: [0.4, 0.9], muscular: [0.9, 0.35], fatmus: [0.9, 0.85] };   // [muscle, fat], as base-body.js
export function bodyWeight(r, out = {}) {
  const L = r && r.look, m = L && L.mh, b = BUILD[L && L.build] || BUILD.skinny;
  const num = (v, d) => (typeof v === "number" && isFinite(v) ? Math.min(1, Math.max(0, v)) : d);
  out.mus = num(m && m.mus, b[0]); out.fat = num(m && m.fat, b[1]);
  return out;
}

// ---- sampling the baked tables
const KEYS = ["torso", "head", "armL", "armR"];
const newAcc = () => ({ torso: [0, 0, 0], head: [0, 0, 0], armL: [0, 0, 0], armR: [0, 0, 0], elbL: 0, elbR: 0, hipH: 0, fp: [0, 0] });
function clearAcc(a) { for (const k of KEYS) a[k][0] = a[k][1] = a[k][2] = 0; a.elbL = a.elbR = a.hipH = a.fp[0] = a.fp[1] = 0; return a; }
const ROW = newAcc();
// the table row at phase q (0..1), between samples, added into acc with weight w (ROW keeps the row itself)
function addRow(acc, tab, q, w) {
  const n = tab.length, x = wrap(q) * n, i = Math.floor(x) % n, j = (i + 1) % n, f = x - Math.floor(x), a = tab[i], b = tab[j];
  for (const k of KEYS) for (let c = 0; c < 3; c++) { ROW[k][c] = mix(a[k][c], b[k][c], f); acc[k][c] += ROW[k][c] * w; }
  acc.elbL += mix(a.elbL, b.elbL, f) * w; acc.elbR += mix(a.elbR, b.elbR, f) * w; acc.hipH += mix(a.hipH, b.hipH, f) * w;
  if (a.fp) { acc.fp[0] += mix(a.fp[0], b.fp[0], f) * w; acc.fp[1] += mix(a.fp[1], b.fp[1], f) * w; }
  if (a.feet) for (let s = 0; s < 2; s++) for (let c = 0; c < 3; c++) IFEET[s][c] = mix(a.feet[s][c], b.feet[s][c], f);
}
const at = (arr, u) => { const n = arr.length, x = wrap(u) * n, i = Math.floor(x) % n, f = x - Math.floor(x); return mix(arr[i], arr[(i + 1) % n], f); };
const LOCO = newAcc(), IDLE = newAcc(), IFEET = [[0, 0, 0], [0, 0, 0]];

// one foot this frame, in the body's ground frame (x across, z forward, y up), for side s (0 = L, 1 = R)
const _foot = [0, 0, 0];
function footPath(s, p, g, k, ux, uz, half, liftMul, dutyAdd) {
  const key = s ? "R" : "L", w = g.w;
  let D = 0, td = 0;
  for (let c = 0; c < 3; c++) if (w[c]) { D += w[c] * DUTY[c]; td += w[c] * CLIPS[c].feet[key].td; }
  D = Math.min(0.85, D + dutyAdd);
  const u = wrap(p - td);
  let along = 0, lift = 0, side = 0;
  if (u < D) {   // down: slides back at exactly the body's speed (lands in front, leaves behind)
    along = 1 - (2 * u) / D;
    for (let c = 0; c < 3; c++) if (w[c]) { const F = CLIPS[c].feet[key], uc = (u / D) * F.duty; lift += w[c] * at(F.lift, uc); side += w[c] * F.side0; }
    lift *= sstep(0.4, 1, u / D);   // only the heel comes up, as the foot rolls off its toes
  } else {       // in the air: the captured swing
    const sw = (u - D) / (1 - D);
    for (let c = 0; c < 3; c++) if (w[c]) {
      const F = CLIPS[c].feet[key], uc = F.duty + sw * (1 - F.duty);
      along += w[c] * at(F.along, uc); lift += w[c] * LIFT[c] * at(F.lift, uc); side += w[c] * F.side0;
    }
    // the foot peels off the ground where it stood, and comes down already moving back with the ground (no skids)
    // (only just before and after: further out the ground's path runs beyond what a leg reaches, and the knee would snap)
    const e0 = 1 - sstep(0, 0.15, sw), e1 = sstep(0.8, 1, sw);
    along = mix(along, -1 - Math.min(0.15, (2 * sw * (1 - D)) / D), e0 * e0);
    along = mix(along, 1 + Math.min(0.3, (2 * (1 - sw) * (1 - D)) / D), e1);
  }
  // half this foot's planted chord: it slides back at exactly the body's speed. A runner lands close under the body and
  // pushes off well behind it (no reaching heel strike out in front), so the run's chord sits a little back
  const a = (along - 0.3 * g.run) * g.step * D * k;
  _foot[0] = (s ? 1 : -1) * half + side * REACH * 0.6 * k + a * ux;
  _foot[1] = lift * REACH * liftMul * k;
  _foot[2] = a * uz;
  return _foot;
}

// pose a rig for its gait state: legs, arms, torso and head.
// lx/lz: the velocity in the body's own frame (x to the body's left, z forward); v: its length.
// hipDrop lowers the hips (a landing's dip, a crouch) and the planted feet bend the knees to suit.
// calm (0..1) steadies the chest and head (aiming down a gun). Returns the hips height.
const _w = [0, 0, 0], _wc = [0, 0, 0], _gc = {}, _bw = {}, _ft = [[0, 0, 0], [0, 0, 0]], _h2 = [0, 0], _rr = [0, 0];
export function poseGait(r, st, g, lx, lz, v, hipDrop = 0, calm = 0) {
  const k = st.k || 0, p = st.p || 0;
  let w = g.w || weights(v, _w);
  // crouched (a big hipDrop), people creep with a long, walking foot contact rather than breaking into a jog
  const crouch = sstep(0.12, 0.3, hipDrop);
  if (crouch > 0) { w = weights((st.ve == null ? v : st.ve) * (1 - 0.5 * crouch), _wc); _gc.w = w; _gc.run = 1 - w[0]; _gc.step = g.step; g = _gc; }
  const ux = v > 0.05 ? lx / v : 0, uz = v > 0.05 ? lz / v : 1;
  const { fat, mus } = bodyWeight(r, _bw);
  // the moving cycles, blended by speed
  clearAcc(LOCO);
  for (let c = 0; c < 3; c++) if (w[c]) {
    addRow(LOCO, CLIPS[c].tab, p, w[c]);
    if (uz < -0.2) {   // walking backwards: the arms and shoulders swing the other way round
      const m = CLIPS[c].mean;
      LOCO.armL[0] -= 2 * w[c] * (ROW.armL[0] - m.armL); LOCO.armR[0] -= 2 * w[c] * (ROW.armR[0] - m.armR); LOCO.torso[1] -= 2 * w[c] * (ROW.torso[1] - m.yaw);
    }
  }
  clearAcc(IDLE);
  addRow(IDLE, MOCAP.idle.tab, (st.it || 0) / MOCAP.idle.dur, 1);
  const K = k, still = 1 - calm * 0.85;
  // posture: the captured lean, twist and roll (a touch gentler: this torso is one piece, no spine to share them)
  const twist = Math.abs(uz) * (1 - 0.35 * fat) * still;
  const pitch = mix(IDLE.torso[0] * 0.6, LOCO.torso[0] * 0.45, K) - 0.05 * mus + 0.03 * fat * (1 - K);
  const yaw = mix(IDLE.torso[1] * 0.35 * still, LOCO.torso[1] * 0.3 * twist, K);
  const roll = mix(IDLE.torso[2] * (1 + 0.5 * fat), LOCO.torso[2] * (0.8 + 0.6 * fat), K) * still;
  r.hips.rotation.x += pitch; r.hips.rotation.y = yaw; r.hips.rotation.z = roll;
  const P0 = r.hips.rotation.x;   // the hips' whole lean as it stands (the caller's lean and the captured one)
  r.gaitPitch = P0;
  // hips height: the captured rise and fall, softened (a stiff torso shows every bump); heavy builds bounce less
  const hl = H0 + (LOCO.hipH - H0) * 0.55 * (1 - 0.4 * fat), hh = mix(IDLE.hipH, hl, K);
  let hipY = Math.min(REACH + PIVOT - 0.006, STAND_Y + (hh - H0) * REACH) - hipDrop;
  // head: as captured against the chest (it keeps the eyes on the road while the shoulders turn), and level
  r.headG.rotation.x += mix(IDLE.head[0] * 0.5, LOCO.head[0] * 0.5, K) * still - pitch * 0.6;
  r.headG.rotation.y += mix(IDLE.head[1] * 0.35, LOCO.head[1] * 0.5 * twist, K) * still;
  r.headG.rotation.z += mix(IDLE.head[2], LOCO.head[2], K) * still - roll * 0.6;
  // arms: from the shoulder, with the elbow's bend; heavy and muscular builds hold them further out
  const out = 0.12 * fat + 0.09 * mus;
  // (the capture hangs its arms a little behind a body this shape: bring the hands to the sides of the thighs)
  const back = mix(0.24, 0.08, K);
  r.armL.rotation.set(mix(IDLE.armL[0], LOCO.armL[0], K) - back, mix(IDLE.armL[1], LOCO.armL[1], K), mix(IDLE.armL[2], LOCO.armL[2], K) - ARM_IN[0] - out);
  r.armR.rotation.set(mix(IDLE.armR[0], LOCO.armR[0], K) - back, mix(IDLE.armR[1], LOCO.armR[1], K), mix(IDLE.armR[2], LOCO.armR[2], K) - ARM_IN[1] + out);
  r.foreL.rotation.set(mix(IDLE.elbL, LOCO.elbL, K) - 0.08 * mus, 0, 0);
  r.foreR.rotation.set(mix(IDLE.elbR, LOCO.elbR, K) - 0.08 * mus, 0, 0);
  // legs: feet from the capture, planted while down, solved by the two-bone IK in the hips' turned frame
  const half = mix(0.105, 0.085, g.run) + 0.05 * fat + 0.012 * mus;   // feet a little inside the hips; wider when heavy
  const liftMul = (1.06 - 0.28 * fat) * (0.45 + 0.55 * sstep(0, 1.3, st.ve || v));
  const iw = (0.55 + 0.3 * fat) * REACH;   // idle stance: the capture's stagger, narrowed to this rig's hips
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cr = Math.cos(roll), sr = Math.sin(roll), cp = Math.cos(P0), sp = Math.sin(P0);
  const roll_ = r.footRoll || (r.footRoll = [0, 0]);
  r.footK = K;   // how much the shoes follow the stride (stance.js); none standing still
  const FT = _ft;
  for (let s = 0; s < 2; s++) {
    const f = footPath(s, p, g, k, ux, uz, half, liftMul, 0.04 * fat), I = IFEET[s], sg = s ? 1 : -1;
    FT[s][0] = mix(sg * HIP_X + I[0] * iw, f[0], K); FT[s][1] = mix(Math.max(0, I[2]) * REACH, f[1], K); FT[s][2] = mix(I[1] * REACH * 0.7, f[2], K);
    // a planted foot far out in front or behind pulls the hips down a little (the leg is only so long) ...
    const dx = FT[s][0] - sg * HIP_X, h2 = (REACH * 0.995) ** 2 - dx * dx - FT[s][2] * FT[s][2], wc = 1 - sstep(0.02, 0.24, FT[s][1]);
    // (only the foot coming down in front: a foot leaving behind just peels up off its toes, the hips stay up)
    const ahead = sstep(-0.12, 0.06, (FT[s][0] * ux + FT[s][2] * uz) * K + (1 - K) * 0.06);
    // the foot behind keeps a little bend in the knee as the heel comes up, ready to swing through (no locked leg)
    const rr = _rr[s] = REACH * mix(0.965, 0.995, ahead);
    _h2[s] = rr * rr - dx * dx - FT[s][2] * FT[s][2];
    if (wc > 0 && h2 > 0) hipY = Math.min(hipY, mix(hipY, FT[s][1] + PIVOT + Math.sqrt(h2), 0.45 * wc * ahead));
  }
  // ... and the rest is the heel coming up behind and the toes leading in front, as a person's foot rolls over the
  // ground, instead of the hips dropping into a crouch at every step
  for (let s = 0; s < 2; s++) if (_h2[s] > 0) { const need = hipY - PIVOT - Math.sqrt(_h2[s]); if (need > FT[s][1]) FT[s][1] = Math.min(need, FT[s][1] + 0.12); }
  for (let s = 0; s < 2; s++) {
    const sg = s ? 1 : -1, fx = FT[s][0], fy = FT[s][1], fz = FT[s][2];
    // into the hips' frame (Euler XYZ: undo the lean, the twist, then the roll)
    let x = fx, y = fy - hipY, z = fz, t;
    t = cp * y + sp * z; z = -sp * y + cp * z; y = t;
    t = cy * x - sy * z; z = sy * x + cy * z; x = t;
    t = cr * x + sr * y; y = -sr * x + cr * y; x = t;
    x -= sg * HIP_X; y += PIVOT;
    // still past that reach in the hips' turned and leaning frame: lift the foot the last bit rather than lock the knee
    // (a few centimetres at most: a foot far out behind in the swing is left to the knee, below)
    const q = _rr[s] * _rr[s] - x * x - z * z, need = q > 0 ? -Math.sqrt(q) : 0;
    if (y < need) y = Math.min(need, y + 0.06);
    const leg = s ? r.legR : r.legL, shin = s ? r.shinR : r.shinL;
    solveLeg(x, y, z);
    // a hip only opens so far behind (about 25 degrees past the body): a foot still further back comes up off the ground
    // by bending the knee (the heel kick), not by swinging the thigh out behind like a lever
    if (_sol[0] > EXT && fy > 0.015) {
      const t = mix(_sol[0], EXT, sstep(0.015, 0.06, fy));
      const c = Math.min(1, Math.max(-1, (-y - THIGH * Math.cos(t)) / SHIN));
      _sol[2] = Math.max(_sol[2], Math.acos(c) - t); _sol[0] = t;
    }
    leg.rotation.x = _sol[0] + P0; leg.rotation.z = _sol[1]; leg.rotation.y = 0;   // + P0: the caller takes the lean back off
    if (shin) shin.rotation.x = _sol[2];
    roll_[s] = LOCO.fp[s] * K * 0.85;   // heel strike and toe off as captured; flat standing
  }
  return hipY;
}
