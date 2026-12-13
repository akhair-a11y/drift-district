// Stage 14.9: big, heavy hand-to-hand fighting.
//  - Every swing winds up further (the arm drawn well back, the shoulders turned away), the body leans back into the
//    wind-up and then drives forward through the hit, and you lunge a step into it. The heavier moves take a little
//    longer to land, so you can see them coming.
//  - Hits shove people a lot further. A solid hit that doesn't floor someone sends them stumbling back, arms
//    windmilling. A knock-down is a limp fall: the body tips over faster and faster (like a toppling pole), hooks and
//    bat swings spin it round, it bounces once off the ground, and the arms and head flop as it lands.
// The move tables live in 08-peds.js (ATK); exaggerate() rewrites them once at start-up, so your moves, the brawlers'
// moves and what friends see online all change together.

// per move: windAdd is added to the wind-up arm pose [shoulder x, y, z, elbow]; twM scales the hip twist; lean is the
// body's forward lean at the wind-up and at the hit (- = leaning back); lunge is how far you step into it (m);
// at / dur are the new hit time and length (s); spin turns a floored body round (hooks, roundhouses, the bat)
export const FEEL = {
  jab: { windAdd: [0.12, 0, 0.08, 0], twM: 1.5, lean: [-0.06, 0.14], lunge: 0.18, at: 0.12, dur: 0.36 },
  cross: { windAdd: [0.3, 0, -0.18, 0], twM: 1.6, lean: [-0.14, 0.26], lunge: 0.32, at: 0.19, dur: 0.48 },
  hook: { windAdd: [0, 0.35, 0.25, 0], twM: 1.65, lean: [-0.06, 0.2], lunge: 0.26, at: 0.26, dur: 0.58, spin: 1 },
  upper: { windAdd: [0.4, 0, 0, 0.1], twM: 1.5, lean: [0.28, -0.24], lunge: 0.22, at: 0.3, dur: 0.68 },
  body: { windAdd: [0.25, 0, -0.12, 0], twM: 1.5, lean: [-0.08, 0.3], lunge: 0.24, at: 0.2, dur: 0.48 },
  heavy: { windAdd: [0.5, 0, -0.25, 0], twM: 1.5, lean: [-0.3, 0.28], lunge: 0.48, at: 0.38, dur: 0.82 },
  kick: { twM: 1.3, lean: [-0.1, 0.06], lunge: 0.28, at: 0.28, dur: 0.66 },
  round: { twM: 1.35, lean: [-0.06, 0.04], lunge: 0.16, at: 0.36, dur: 0.82, spin: 1 },
  bat: { windAdd: [-0.5, -0.35, -0.4, -0.25], twM: 1.45, lean: [-0.2, 0.32], lunge: 0.36, at: 0.36, dur: 0.84, spin: 1 },
};
export const KB = 1.7;        // knockback, for everyone's hits
export const STUMBLE = 3.6;   // a hit with at least this much (new) knockback that doesn't floor them: a stumble back

let done = false;
export function exaggerate(ATK) {
  if (done) return;
  done = true;
  for (const k in FEEL) {
    const a = ATK[k], f = FEEL[k];
    if (!a) continue;
    if (f.windAdd) a.wind = a.wind.map((v, i) => v + f.windAdd[i]);
    a.tw = [a.tw[0] * f.twM, a.tw[1] * f.twM];
    a.kb *= KB;
    a.at = f.at; a.dur = f.dur; a.lean = f.lean; a.lunge = f.lunge; a.spin = f.spin || 0;
  }
}

const ease = (t) => t * t * (3 - 2 * t);
// the body's lean through a move: back during the wind-up, forward through the hit, then back to the guard
export function attackLean(a, t) {
  if (!a.lean) return 0;
  const w1 = a.at * 0.55;
  if (t < w1) return a.lean[0] * ease(t / w1);
  if (t < a.at) return a.lean[0] + (a.lean[1] - a.lean[0]) * ease((t - w1) / (a.at - w1));
  return a.lean[1] * (1 - ease(Math.min(1, (t - a.at) / ((a.dur - a.at) * 0.8))));
}
// how much of the lunge happens between t0 and t1 (spread over the late wind-up and the strike)
export function lungeStep(a, t0, t1) {
  if (!a.lunge) return 0;
  const s = a.at * 0.35, e = a.at * 1.1;
  const f = (t) => ease(Math.min(1, Math.max(0, (t - s) / (e - s))));
  return a.lunge * (f(t1) - f(t0));
}

/* ---- the person on the other end ---- */
// a limp fall: knockPed() starts it, fallStep() runs it every frame while they're down
const GL = 11;   // gravity over the body's pivot length: how fast a toppling body speeds up
export function startFall(p, spd, side = 0) {
  p.fallA = Math.max(0.04, -(p.tilt || 0));
  p.fallW = 1.6 + Math.min(4, spd * 0.16);
  p.spinW = side * (1.5 + Math.min(4, spd * 0.25));
  p.landT = -1; p.bounced = false;
}
// returns the new tilt (0 upright, -π/2 flat on the back)
export function fallStep(p, dt, simNow) {
  if (p.fallA == null) return p.tilt + (-Math.PI / 2 - p.tilt) * Math.min(1, 9 * dt);   // (not started by a hit)
  const H = Math.PI / 2;
  if (p.landT < 0 || p.fallW !== 0) {
    p.fallW += GL * Math.sin(p.fallA) * dt;
    p.fallA += p.fallW * dt;
    if (p.fallA >= H) {
      p.fallA = H;
      if (!p.bounced && p.fallW > 2) { p.fallW = -p.fallW * 0.26; p.bounced = true; }   // the bounce off the ground
      else p.fallW = 0;
      if (p.landT < 0) p.landT = simNow;
    }
  }
  if (p.spinW) {   // spun round by a hook or a swing, slowing once they hit the ground
    p.heading += p.spinW * dt;
    p.spinW *= Math.exp(-(p.landT >= 0 ? 6 : 1.2) * dt);
    if (Math.abs(p.spinW) < 0.05) p.spinW = 0;
  }
  return -p.fallA;
}
export function endFall(p) { p.fallA = null; p.fallW = 0; p.spinW = 0; p.landT = -1; }
// the arms and head flopping as the body lands: a quick wobble that dies away
export function flop(p, simNow) {
  if (!(p.landT >= 0)) return 0;
  const k = simNow - p.landT;
  return k > 1.2 ? 0 : Math.sin(k * 21) * Math.exp(-k * 6.5);
}
