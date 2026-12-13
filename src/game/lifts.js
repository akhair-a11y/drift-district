// Rooftop lifts (stage 19.2): each lift is a pair of points, one at street level by a building's door and one by
// the lift booth on its roof. Standing at one on foot, E takes you to the other: a simple cut, no lift car.
// The points are added while the city is built (rooftops.js) and cleared with the city (02-city-build.js).
// No imports, so the city build and the input/prompt code can all use it without import loops.
export const LIFTS = [];
export const LEDGES = [];   // jump ledges: world rect, roof height, outward direction (for tests and AI)
export const PADS = [];     // rooftop helipads: world centre, height, radius
export function clearLifts() { LIFTS.length = 0; LEDGES.length = 0; PADS.length = 0; }
// a and b: { x, z, y, h } world point and the heading you face on arriving there; name: shown in the prompt
export function addLift(a, b, name) {
  const A = { ...a, name }, B = { ...b, name };
  A.to = B; B.to = A;
  LIFTS.push(A, B);
  return A;
}
// the lift you're standing at (on foot, on your feet), or null
export function nearLift(player, session) {
  if (session.mode !== "foot" || player.air || player.down > 0) return null;
  for (const l of LIFTS) if (Math.abs(player.pos.y - l.y) < 1.2 && Math.hypot(player.pos.x - l.x, player.pos.z - l.z) < 1.5) return l;
  return null;
}
export function liftPrompt(l, key) { return `${key} — ${l.to.y > l.y ? "LIFT TO THE ROOF" : "LIFT DOWN TO THE STREET"}`; }
// ride it: you arrive at the other end facing away from the doors; the camera keeps its place behind you
export function useLift(l, player, cam) {
  const t = l.to, dx = t.x - player.pos.x, dy = t.y - player.pos.y, dz = t.z - player.pos.z;
  player.pos.set(t.x, t.y, t.z); player.vel.set(0, 0, 0); player.heading = t.h;
  if (player.dvel) player.dvel.set(0, 0, 0);
  if (cam) { cam.pos.x += dx; cam.pos.y += dy; cam.pos.z += dz; if (cam.look) { cam.look.x += dx; cam.look.y += dy; cam.look.z += dz; } }
  return t;
}
