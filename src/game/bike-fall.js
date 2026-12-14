// Bike crashes (Abdallah, Dec 14: "dont make the bike fly away on shooting, give it real physics for crash or
// shooting someone driving it"). A traffic bike that loses its rider keeps its momentum, tips over onto its side
// (07-traffic.js eases the lean), and then scrapes along the road: plastic and metal on asphalt is Coulomb friction
// (mu about 0.55, so it stops in v^2 / (2 mu g): about 20 m from 54 km/h), not the slow exponential roll of a free car.
// While it's still upright it rolls on its wheels. The spin it picks up dies away with the scrape too.
export const MU_SLIDE = 0.55, G = 9.81, ROLL_DEC = 0.6;
export const BIKE_PUSH_MASS = 1.2;   // explosions push a bike as if it weighed this much (it slides, it isn't launched)

export function bikeSlide(t, dt) {
  const down = Math.min(1, Math.abs(t.tilt || 0) / 1.3);   // 0 upright, 1 on its side
  const sp = Math.hypot(t.vel.x, t.vel.z);
  const dec = (ROLL_DEC + (MU_SLIDE * G - ROLL_DEC) * down) * dt;
  if (sp <= dec) t.vel.set(0, 0, 0);
  else t.vel.multiplyScalar((sp - dec) / sp);
  t.ang *= Math.exp(-(1.2 + 3.5 * down) * dt);
  t.heading += t.ang * dt;
  t.pos.addScaledVector(t.vel, dt);
}
// the rider comes off: they carry on at about the bike's speed, low over the road (not thrown up into the air)
export function riderThrow(heading, speed, dir) {
  const sp = Math.max(2, speed);
  return { vx: Math.sin(heading) * sp * 1.2 + dir.x * 1.5, vz: Math.cos(heading) * sp * 1.2 + dir.z * 1.5, spd: 3 };
}

// Car vs bike (Abdallah, Dec 14: "you bounce off when you hit a biker with ur car"). A bike and its rider weigh about a
// seventh of a car, and the rider comes off, so a car ploughs through: it loses only a little speed (about an eighth of
// the closing speed), the bike takes nearly all the push and is shoved away tumbling, the rider is knocked off.
// n points from the bike to the car; vn = (car vel - bike vel) . n is negative while they close.
export const BIKE_HIT_MASS = 0.14, BIKE_HIT_E = 0.1, KNOCK_OFF = 3.5, KNOCK_KILL = 14;
export function ploughShares(mCar, mBike = BIKE_HIT_MASS) {
  const s = mCar + mBike;
  return {
    pos: mBike / s,                          // the car's share of pushing them apart (the bike takes the rest)
    car: ((1 + BIKE_HIT_E) * mBike) / s,     // car dv = -vn * car  along n
    bike: ((1 + BIKE_HIT_E) * mCar) / s,     // bike dv = vn * bike along n (away from the car)
  };
}
