// Procedural gait for real players (local and online; pedestrians keep their simple swing).
// Each foot plants on the ground and stays put while the body passes over it: the stance foot moves back
// at exactly the body's speed, the swing foot lifts and travels forward, and a two-bone leg IK (thigh, shin)
// turns those foot targets into hip and knee angles. Stride length, cadence, how long a foot stays down
// (walk: most of the cycle, run/sprint: less, with a short flight) and hip height all follow the speed.
// Moving sideways or backwards (strafing while aiming) steps in that direction; the feet keep pointing ahead.
// walkT stays the phase in radians (one cycle = 2π, a footstep every π), so footstep sounds keep working.
const THIGH = 0.43, SHIN = 0.456, REACH = THIGH + SHIN;   // leg pivot -> knee, knee -> sole (human-model KNEE_Y, sole bottom)
const PIVOT = 0.05;                                          // leg pivot sits this far under the hips group
const TAU = Math.PI * 2;
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, k) => a + (b - a) * k;

// stride and timing for a speed (m/s): step length grows with speed, cadence = speed / (2 * step)
export function gaitParams(v) {
  const run = sstep(2.6, 6.2, v);
  const step = Math.min(1.72, 0.42 + 0.15 * v);              // one foot to the other
  const duty = mix(0.62, 0.34, run) - 0.05 * sstep(6.5, 9, v); // share of the cycle a foot is down
  return { run, step, duty, freq: v / (2 * step), chord: 2 * step * duty, lift: mix(0.07, 0.26, run) + 0.06 * sstep(6.5, 9, v) };
}
// advance the phase. turnRate (rad/s) lets a standing character shuffle its feet when it turns on the spot
export function gaitAdvance(st, v, dt, turnRate = 0) {
  const shuffle = v < 0.6 ? sstep(1.4, 3, Math.abs(turnRate)) * 1.1 : 0;
  const ve = Math.max(v, shuffle);
  st.ve = ve;
  const g = gaitParams(ve);
  st.p = (st.p + g.freq * dt) % 1;
  st.walkT = (st.walkT || 0) + g.freq * TAU * dt;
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
// where a foot is, relative to the hips, at cycle phase q: [along the motion, lift]
function footAt(q, g, k) {
  const c = g.chord * k, D = g.duty;
  if (q < D) return [c / 2 - c * (q / D), 0];
  const s = (q - D) / (1 - D), e = s * s * (3 - 2 * s);
  // the foot leaves the ground behind you (heel comes up at a run), swings through and reaches for the next step
  return [-c / 2 + c * e, g.lift * k * Math.sin(Math.PI * Math.pow(s, 0.8))];
}
// pose the legs, arms swing and hip height of a rig for its current gait state.
// lx/lz: the velocity in the body's own frame (x to the body's left, z forward); v: its length.
// Returns the hips height. hipDrop lowers the hips (landing dip), and the planted feet bend the knees to suit.
export function poseGait(r, st, g, lx, lz, v, hipDrop = 0) {
  const k = st.k || 0, run = g.run;
  const ux = v > 0.05 ? lx / v : 0, uz = v > 0.05 ? lz / v : 1;
  // hips: a little lower at a run; walking vaults over the planted leg (highest mid-stance), running sinks into it
  const ph2 = Math.cos(TAU * (2 * st.p - g.duty));
  const bob = mix(0.018, -0.032, run) * ph2 * k;
  const hipY = 0.94 - 0.012 - (0.035 * run + 0.02 * sstep(6.5, 9, st.ve || v)) * k + bob - hipDrop;
  const pivotH = hipY - PIVOT;
  for (const side of [0, 1]) {
    const q = (st.p + side * 0.5) % 1;
    const [along, lift] = footAt(q, g, k);
    const fx = along * ux, fz = along * uz, fy = -pivotH + lift;
    const rz = Math.atan2(fx, -fy);                          // step out sideways
    const [a, b] = legIK(fz, -Math.hypot(fx, fy));
    const leg = side ? r.legR : r.legL, shin = side ? r.shinR : r.shinL;
    leg.rotation.x = -a; leg.rotation.z = rz; leg.rotation.y = 0;
    if (shin) shin.rotation.x = b;
  }
  // arms swing against the legs (left arm back while the left foot is forward), bigger and higher when running;
  // the forward swing bends the elbow more, the backswing straightens it
  const A = mix(0.22, 0.78, run) * k * (0.4 + 0.6 * Math.abs(uz)) + 0.1 * sstep(6.5, 9, st.ve || v) * k;
  const cs = Math.cos(TAU * st.p) * Math.sign(uz || 1);
  const ebase = -0.2 - 1.05 * run * k - 0.35 * sstep(6.5, 9, st.ve || v) * k;
  r.armL.rotation.x = A * cs; r.armR.rotation.x = -A * cs;
  r.foreL.rotation.set(ebase - 0.4 * Math.max(0, -A * cs) * (0.5 + run), 0, 0);
  r.foreR.rotation.set(ebase - 0.4 * Math.max(0, A * cs) * (0.5 + run), 0, 0);
  return hipY;
}
