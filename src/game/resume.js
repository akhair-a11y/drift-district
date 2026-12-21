/*
  Online plan 32.3: where a signed-in player appears when they come back (PLAN.md "Resuming when you join").
    1. Back within 30 minutes, outdoors, no wanted level, not mid-mission: exactly where you were, on foot.
    2. Otherwise: at home (the starter spawn until stage 34 adds homes and the motel room; `homeSpawn` is the hook).
    3. Logged out while wanted, outside a safe place (your home): it counts as an arrest. You're taken in as if busted
       (station respawn). Bail (stage 33) and confiscated guns (stage 36) hook into the busted flow.
    4. A mission running at disconnect is held 2 minutes, then fails with no payout (stage 37: `missionHold`).
    5. A registered car you were driving goes home; a stolen one is lost (stage 35: `carHome`).
  decideSpawn() is pure (the check drives it); applySpawn() moves the player. save.js calls applySpawn() after a load.
*/
import { SPAWN } from "./06-skids-input.js";
import { law } from "./11-wanted.js";
import { busted, flash } from "./14-law-loop.js";
import { dismountNow } from "./activity.js";

export const RESUME = { withinMs: 30 * 60 * 1000, missionHoldMs: 2 * 60 * 1000 };
// hooks later stages fill in (homes 34, cars 35, missions 37)
export const resumeHooks = { homeSpawn: null, inSafePlace: null, missionHold: null, carHome: null };

const finite = (p) => !!p && [p.x, p.z].every((v) => typeof v === "number" && Number.isFinite(v));
export function homePoint() {
  const h = resumeHooks.homeSpawn && resumeHooks.homeSpawn();
  return finite(h) ? h : { x: SPAWN.x - 3.2, z: SPAWN.z - 1, h: 0 };
}

// save: the loaded save (with `at`, the server's time of it); now: the clock in ms
export function decideSpawn(save, now = Date.now()) {
  if (!save || !finite(save.pos)) return { kind: "home", pos: homePoint(), why: "no saved place" };
  const age = now - (save.at || 0);
  const safe = save.home === true || !!(resumeHooks.inSafePlace && resumeHooks.inSafePlace(save));
  if ((save.stars | 0) > 0 && !safe) return { kind: "arrest", pos: null, stars: save.stars | 0, why: "logged out while wanted" };
  if (save.mission) return { kind: "home", pos: homePoint(), why: "mid-mission" };
  if (age >= 0 && age < RESUME.withinMs && save.out !== false) return { kind: "resume", pos: { x: save.pos.x, z: save.pos.z, h: save.pos.h || 0 }, why: "back within 30 minutes" };
  return { kind: "home", pos: homePoint(), why: save.out === false ? "indoors" : "away 30 minutes or more" };
}

export const resumeState = { last: null };
export function applySpawn(save, now = Date.now()) {
  const d = decideSpawn(save, now);
  resumeState.last = d;
  if (save && save.mode === "drive" && resumeHooks.carHome) resumeHooks.carHome(save);   // 35: a registered car goes home
  if (save && save.mission && resumeHooks.missionHold) resumeHooks.missionHold(save, now);   // 37: held 2 min, then fails
  if (d.kind === "arrest") {
    law.stars = d.stars;
    busted();   // the normal busted flow: overlay, station respawn, stars cleared
    flash("You logged out while wanted, so you were taken in", "#6aa8ff", 3);
  } else if (d.pos) dismountNow(d.pos.x, d.pos.z, d.pos.h);
  return d;
}
