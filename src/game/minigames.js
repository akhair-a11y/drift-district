// Stage 22+: every minigame registers itself with the activity manager (activity.js), once, the first time the
// manager runs (called from there, so there's no import-order trouble). Add new ones here (stage 21's sumo / drag /
// casino / range too).
import { registerManhunt } from "./mg-manhunt.js";

let done = false;
export function registerMinigames() {
  if (done) return;
  done = true;
  registerManhunt();
}
