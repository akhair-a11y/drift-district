// Ayan Autos spotlight (R18): while the garage menu is open, a white showroom spotlight shines down on your car from
// just under the ceiling, a little toward the turntable camera, so the side you see catches it and the paint's sheen
// and finish read clearly. It follows the camera round the car and fades in and out. No shadows and no distance
// falloff. Same approach as the SWEENEY JEANS spot (look-studio.js); hooked from renderFrame (21-graphics.js).
import * as THREE from "three";

// up: height over the car (the garage ceiling is 4.8 m); toward: metres toward the camera; aim: height of the aim point
export const CAR_SPOT = { intensity: 2.2, color: 0xf2f5ff, angle: 0.78, penumbra: 0.4, up: 4.4, toward: 1.6, aim: 0.55, fade: 5 };
let spot = null;
export function garageSpot() { return spot; }
export function makeGarageSpot(scene) {
  if (spot) return spot;
  spot = new THREE.SpotLight(CAR_SPOT.color, 0, 0, CAR_SPOT.angle, CAR_SPOT.penumbra, 1);
  spot.name = "garage-spot"; spot.castShadow = false; spot.target.name = "garage-spot-target";
  scene.add(spot); scene.add(spot.target);
  return spot;
}
// every frame: on while the garage menu is open; pos is the car, cam the camera position
export function updateGarageSpot(scene, on, pos, cam, dt) {
  const s = spot || makeGarageSpot(scene);
  s.intensity += ((on ? CAR_SPOT.intensity : 0) - s.intensity) * Math.min(1, dt * CAR_SPOT.fade);
  if (!on && s.intensity < 0.01) s.intensity = 0;
  if (!on && s.intensity === 0) return s;   // nothing to light: leave it where it was
  let dx = cam.x - pos.x, dz = cam.z - pos.z; const d = Math.hypot(dx, dz);
  if (d > 1e-4) { dx /= d; dz /= d; } else { dx = 0; dz = 1; }
  s.position.set(pos.x + dx * CAR_SPOT.toward, pos.y + CAR_SPOT.up, pos.z + dz * CAR_SPOT.toward);
  s.target.position.set(pos.x, pos.y + CAR_SPOT.aim, pos.z);
  s.updateMatrixWorld(); s.target.updateMatrixWorld();
  return s;
}
