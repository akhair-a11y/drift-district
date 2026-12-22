// per-frame step: runs each part in order (start/driving, people, world, cameras, HUD)
import { stepDrive } from "./35a-step-drive.js";
import { stepPeople } from "./35b-step-people.js";
import { stepWorld } from "./35c-step-world.js";
import { stepCamera } from "./35d-step-camera.js";
import { stepFpGun } from "./fp-aim.js";
import { stepHud } from "./35e-step-hud.js";
import { stepArena } from "./38-wrestling.js";
import { stepEHold } from "./25-passengers.js";
import { stepInteriors } from "./interior.js";
import { carModelMode, syncCarModels } from "./04-vehicles.js";
import { syncTrafficModels } from "./07-traffic.js";
import { charModelMode, markStepStart, setCharModel } from "./05-player.js";
import { baseBodiesOn, setBaseBodies } from "./base-body.js";
import { ui } from "./ctx.js";
import { updateProps } from "./street-props.js";
import { tickWorld } from "./01-city-layout.js";
import { stepGrenades, stepPeerGrenades } from "./grenades.js";
import { stepIsles } from "./isles/isle-world.js";
import { stepIsleGuards } from "./isles/guard-live.js";

export function step(dt0, now0) {
  const s = stepDrive(dt0, now0);
  if (!s) return;                       // paused (solo, menu or map open)
  const { dt, now } = s;
  tickWorld();                          // QA walls: you're swept against walls from where this step starts (01 sweepPush)
  markStepStart();                      // (so a jump put in between steps, a respawn or a test's teleport, isn't a path)
  stepEHold(dt);                        // P5: tap E takes a friend's car, holding it rides along
  stepPeople(dt, now);
  stepWorld(dt, now);
  updateProps(dt);                      // street objects knocked about (stage 19.3)
  syncCarModels(); syncTrafficModels(carModelMode());   // Settings > Graphics > Car model
  syncCharModels();                     // Settings > Graphics > Character model
  stepInteriors(dt);
  stepArena(dt, now);
  const view = stepCamera(dt, now);
  stepIsles(dt);                        // online plan 41.2-41.5: the islands, built near, solid near (isles/isle-world.js)
  stepIsleGuards(dt);                   // online plan 41.6: Kingfisher's guards near it, the alarm's boats and helicopter (isles/guard-live.js)
  stepFpGun(dt);                        // R15.5 first person: the gun in view, right mouse to the sights (fp-aim.js)
  stepGrenades(dt);                     // R20 grenades and the tactical belt: after the body and camera, so the arms move on top
  stepPeerGrenades(dt);                 //   and friends' grenades in the air (grenades.js)
  stepHud(dt, now, s.drifting, view);
}


// Settings > Graphics > Character model: switch every person on foot when it changes
function syncCharModels() {
  const c = ui.cfgRef && ui.cfgRef.current, want = c && c.charModel === "classic" ? "classic" : "new";
  if (want !== charModelMode()) setCharModel(want);
  const base = !!c && c.charModel === "base";   // R6: the cartoon base bodies sit on the NEW rig (base-body.js)
  if (base !== baseBodiesOn()) setBaseBodies(base);
}

export function init() {
}
