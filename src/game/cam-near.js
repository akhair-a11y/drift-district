// The camera's near plane, raised with height (ground-flicker fix). Depth precision far away is set by the near
// plane: the depth step at distance d is about d^2 / (near * 2^24). At 0.1 m that's 1.3 cm at 150 m and 5 cm at
// 300 m, coarser than the 0.5 to 2 cm between the city's ground layers, so from a helicopter, a skydive or a tall
// roof the ground flickered. Up in open air nothing is close to the camera but what it follows, so the near plane
// can be metres instead of 10 cm (30x the precision). It never goes past a fraction of the distance to the thing
// followed, to any building, roof or rail near the camera, or to any vehicle near it, so nothing close is cut off.
// First person and the scope keep 0.1 m. Online it's the same: remote players and their vehicles use the same
// scene and materials, and they count as things near the camera too.
import { nearColliders } from "./01-city-layout.js";
import { landHeightAt } from "./02-city-build.js";
import { vehicles } from "./04-vehicles.js";
import { remoteVehs, remoteTargets } from "./00-scene.js";

export const NEAR_MIN = 0.1, NEAR_MAX = 4;
const PER_M = 0.05;        // 5 cm of near plane per metre of height above 4 m
const SUBJ = 0.3, SOLID = 0.45;
function boxDist(x, y, z, c) {
  const dx = Math.max(c.x0 - x, 0, x - c.x1), dz = Math.max(c.z0 - z, 0, z - c.z1);
  const dy = Math.max((c.y0 || 0) - y, 0, y - c.h);
  return Math.hypot(dx, dy, dz);
}
// the near plane the camera at p wants, following subject s (null: nothing in particular)
export function nearTarget(p, s, close = false) {
  if (close) return NEAR_MIN;
  // height above the street (or above the ground under it, if that's lower): on a tall roof the far streets are
  // what flickers, so the roof under you doesn't count; the roof itself is a collider and keeps the plane short
  const air = p.y - Math.min(0, landHeightAt(p.x, p.z, p.y));
  let n = Math.min(NEAR_MAX, (air - 4) * PER_M);   // street level and a car's or a walker's camera: exactly NEAR_MIN
  if (n <= NEAR_MIN) return NEAR_MIN;
  if (s) n = Math.min(n, SUBJ * Math.hypot(p.x - s.x, p.y - s.y, p.z - s.z));
  const R = n / SOLID + 1;
  for (const c of nearColliders(p.x, p.z, R)) n = Math.min(n, SOLID * boxDist(p.x, p.y, p.z, c));
  // vehicles, and online: friends' vehicles and friends themselves (a friend's helicopter or skydive alongside)
  const near = (q, size) => { const d = Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) - size; if (d < R) n = Math.min(n, SOLID * Math.max(0, d)); };
  for (const v of vehicles) near(v.pos, (v.halfL || 2.5) + 1);
  if (remoteVehs) for (const v of remoteVehs) near(v.pos, (v.halfL || 2.5) + 1);
  if (remoteTargets) for (const t of remoteTargets) if (t.pos) near(t.pos, 1.5);
  return Math.max(NEAR_MIN, n);
}
// per frame: snap down at once (so nothing close is ever cut), ease up. `base` is the near plane up close (0.1 m,
// or less in the driver's seat in first person, from 35d-step-camera.js); the near plane never goes below it
// except that, and first person, the scope and the free camera keep exactly `base`.
export function updateNear(camera, p, s, close, dt, base = NEAR_MIN) {
  const t = close ? base : Math.max(base, nearTarget(p, s, false));
  let n = t < camera.near ? t : camera.near + (t - camera.near) * Math.min(1, 3 * dt);   // down at once, up eased
  if (camera.near < base || t - n < 0.01) n = t;   // leaving the seat's close near plane, or nearly there: exact
  camera.near = n;
  return camera.near;
}
