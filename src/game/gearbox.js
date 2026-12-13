// A simple automatic gearbox for the car you drive (stage 18.3).
// The HUD shows its gear and revs, and the engine sound (37-audio.js) follows the same revs,
// so what you see and what you hear always agree. Race cars keep their own gearbox (29-race-physics.js).
import { car } from "./04-vehicles.js";
import { session } from "./05-player.js";
import { playerInp } from "./34-vehicle-physics.js";

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const TOPS = [0, 0.2, 0.36, 0.54, 0.74, 1.0, 1.4];   // share of top speed where each gear runs out
export const GEARS = 5;
// gear 1..5, rpm 0..1, shiftT counts down during a shift, cut is how far the throttle is lifted for it,
// thr is the throttle (0/1), rev is true when rolling backwards, on is true while you drive a car or bike
export const gb = { gear: 1, rpm: 0.1, shiftT: 0, cut: 0, thr: 0, rev: false, on: false, veh: null };

export function resetGearbox(rpm = 0.3) { gb.gear = 1; gb.rpm = rpm; gb.shiftT = 0; gb.cut = 0; }

export function stepGearbox(dt) {
  const v = car, on = session.mode === "drive" && !!v && !v.isHeli && !v.wreck;
  if (on && (!gb.on || gb.veh !== v)) resetGearbox();
  gb.on = on; gb.veh = on ? v : null;
  if (!on) { gb.thr = 0; gb.rev = false; gb.rpm += (0.1 - gb.rpm) * Math.min(1, dt * 3); return; }
  const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
  const vF = v.vel.x * fx + v.vel.z * fz, frac = Math.abs(vF) / Math.max(1, v.spec.maxSpd);
  const thr = playerInp.f || (playerInp.b && vF < 0.5) || (playerInp.mthr || 0) > 0.2 ? 1 : 0;
  gb.thr = thr; gb.rev = vF < -0.8;
  let g = gb.gear;
  const lo = g > 1 ? TOPS[g - 1] * 0.62 : 0;
  let target = clamp((frac - lo) / (TOPS[g] - lo));
  if (target > 0.96 && g < GEARS && thr) { g++; gb.shiftT = 0.14; }
  else if (g > 1 && frac < TOPS[g - 1] * 0.7) g--;
  gb.gear = g;
  if (thr && frac < 0.05) target = Math.max(target, 0.32);              // revving from a stop
  if (v.airborne && thr) target = 0.92;                                    // wheels in the air
  if (Math.abs(v.vel.x * Math.cos(v.heading) - v.vel.z * fx) > 4 && thr) target = Math.min(0.97, target + 0.12);   // wheelspin in a slide
  // revs rise a little slower than they fall, and drop quickly to the new gear on a shift
  const shifting = gb.shiftT > 0;
  if (shifting) gb.shiftT -= dt;
  const k = shifting ? 14 : target > gb.rpm ? (thr ? 4.5 : 2.5) : 3;
  gb.rpm += (target - gb.rpm) * Math.min(1, dt * k);
  // during a shift the throttle is lifted for a moment, then it comes back in
  gb.cut += ((shifting ? 1 : 0) - gb.cut) * Math.min(1, dt * (shifting ? 30 : 9));
}
