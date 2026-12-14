// per-frame step: runs each part in order (start/driving, people, world, cameras, HUD)
import { stepDrive } from "./35a-step-drive.js";
import { stepPeople } from "./35b-step-people.js";
import { stepWorld } from "./35c-step-world.js";
import { stepCamera } from "./35d-step-camera.js";
import { stepHud } from "./35e-step-hud.js";
import { stepArena } from "./38-wrestling.js";
import { stepEHold } from "./25-passengers.js";
import { stepInteriors } from "./interior.js";
import { carModelMode, syncCarModels } from "./04-vehicles.js";
import { syncTrafficModels } from "./07-traffic.js";
import { updateProps } from "./street-props.js";

export function step(dt0, now0) {
  const s = stepDrive(dt0, now0);
  if (!s) return;                       // paused (solo, menu or map open)
  const { dt, now } = s;
  stepEHold(dt);                        // P5: tap E takes a friend's car, holding it rides along
  stepPeople(dt, now);
  stepWorld(dt, now);
  updateProps(dt);                      // street objects knocked about (stage 19.3)
  syncCarModels(); syncTrafficModels(carModelMode());   // Settings > Graphics > Car model
  stepInteriors(dt);
  stepArena(dt, now);
  const view = stepCamera(dt, now);
  stepHud(dt, now, s.drifting, view);
}


export function init() {
}
