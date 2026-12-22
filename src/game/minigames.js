// Stage 22+: every minigame registers itself with the activity manager (activity.js), once, the first time the
// manager runs (called from there, so there's no import-order trouble). Add new ones here (stage 21's sumo / drag /
// casino / range too).
import { registerHeliRaces } from "./mg-heli-race.js";
import { registerManhunt } from "./mg-manhunt.js";
import { registerHeist } from "./mg-heist.js";
import { registerObstacle } from "./mg-obstacle.js";
import { registerPvr } from "./mg-pvr.js";
import { registerRange } from "./mg-range.js";
import { registerCasino } from "./mg-casino.js";
import { registerMotorsport } from "./mg-motorsport.js";
import { registerTankBattle } from "./mg-tank.js";
import { registerRoyale } from "./mg-royale.js";
import { registerVip } from "./mg-vip.js";
import { registerDeathmatch } from "./mg-deathmatch.js";
import { registerZombies } from "./mg-zombies.js";
import { registerHoldout } from "./mg-holdout.js";
import { registerBounty } from "./mg-bounty.js";

let done = false;
export function registerMinigames() {
  if (done) return;
  done = true;
  registerManhunt();      // 22.2
  registerHeliRaces();    // 22.3
  registerObstacle();     // 22.4
  registerZombies();      // 23.1
  registerHoldout();      // R71 (Last Stand)
  registerVip();          // 23.2
  registerRoyale();       // 23.3
  registerBounty();       // R69 bounty hunting
  registerPvr();          // 24.1
  registerHeist();        // 24.3 (the bank itself, 24.2, is bank.js)
  registerTankBattle();   // 25.3 (the tank, 25.1, is tank.js; the yard, 25.2, is tank-yard.js)
  registerDeathmatch();   // R12 (the arena, Cinder Yard, is dm-arena.js)
  registerMotorsport();   // 21.1 and 21.2
  registerCasino();
  registerRange();
  // 37.3 house robberies (one activity per house) and the fence: loaded on its own, a moment later (a static import
  // here would load the houses' dependencies earlier at start-up, which reorders the seeded headless runs)
  import("./missions/robbery.js").then((m) => m.registerRobbery()).catch((e) => console.error(e))
    // 37.4 pack 1: store holdups, assassination contracts, car export orders (loaded the same way, after the houses)
    .then(() => Promise.all([import("./missions/holdup.js"), import("./missions/assassination.js"), import("./missions/export.js")]))
    .then(([h, a, x]) => { h.registerHoldups(); a.registerContracts(); x.registerExports(); }).catch((e) => console.error(e))
    // 38.1: armored trucks, the jewelry shop and the bank branch (the same way, after pack 1)
    .then(() => Promise.all([import("./missions/armored-truck.js"), import("./missions/jewelry-bank.js")])).then(([t, j]) => { t.registerTrucks(); j.registerShops(); }).catch((e) => console.error(e))
    .then(() => import("./missions/side-jobs.js")).then((j) => j.registerSideJobs()).catch((e) => console.error(e))   // 38.5 getaway + side jobs
    .then(() => Promise.all([import("./missions/courier.js"), import("./missions/smuggle.js"), import("./missions/cargo-drop.js")])).then(([c, s, d]) => { c.registerCouriers(); s.registerSmuggling(); d.registerCargoDrops(); }).catch((e) => console.error(e))   // 38.2 courier, smuggling, cargo drop
    .then(() => Promise.all([import("./missions/lab-raid.js"), import("./missions/turf.js")])).then(([l, t]) => { l.registerLabs(); t.registerTurf(); }).catch((e) => console.error(e))   // 38.3 lab raids + turf wars
    .then(() => Promise.all([import("./missions/rescue.js"), import("./missions/convoy.js"), import("./missions/hostage.js"), import("./missions/base-raid.js")])).then((ms) => ms.forEach((x) => x.register())).catch((e) => console.error(e))   // 38.4 rescues
    .then(() => import("./missions/heist-prep.js")).then((h) => h.registerHeists()).catch((e) => console.error(e))   // 38.7 heists: preps + finales
    .then(() => import("./missions/street-events.js")).then((s) => s.registerStreetEvents()).catch((e) => console.error(e))   // 38.6 street events
    .then(() => import("./missions/sea-jobs.js")).then((s) => s.registerSeaJobs()).catch((e) => console.error(e));   // 41.9-41.10 sea heists
}
