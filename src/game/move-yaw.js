// Which way "forward" is for the movement keys on foot (stage 14 P1).
// Normally it's from the camera to you. When the camera sits at your eye or in front of you (sniper scope,
// first person, look-back, free camera) that line points backwards, which flipped W/S and A/D while scoped,
// so there it's the camera's own heading instead.
import { camState } from "./06-skids-input.js";
import { camDist, camYaw, freeCam, lookBack, scoped } from "./18-combat-core.js";

export function moveYaw(pos) {
  if (scoped || lookBack || camDist === 3 || freeCam.on) return camYaw;
  return Math.atan2(pos.x - camState.pos.x, pos.z - camState.pos.z);
}
