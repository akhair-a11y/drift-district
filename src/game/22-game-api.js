import { WP, setWaypoint } from "./waypoint.js";
// gameApi (what menus call), test hooks
import { ui } from "./ctx.js";
import { isGuest, online, net, remoteTargets, remoteVehs } from "./00-scene.js";
import { bumpTodEpoch, rainOn, set_envBakeT, set_rainOn, set_timeFast, set_tod, set_wet, timeFast, tod, updateEnvironment } from "./03-time-weather.js";
import { car, vehicles } from "./04-vehicles.js";
import { player, session } from "./05-player.js";
import { keys, resetCar } from "./06-skids-input.js";
import { traffic } from "./07-traffic.js";
import { peds } from "./08-peds.js";
import { simNow } from "./10-damage-explosions.js";
import { STAR_HEAT, law } from "./11-wanted.js";
import { flash, respawnPlayer, set_overlayT } from "./14-law-loop.js";
import { myChute } from "./16-onfoot-falls.js";
import { hitPed, mouse, mouseLocked, pl, set_unlockQuiet } from "./18-combat-core.js";
import { closeWheel, selectWeapon, wheelOpen, wheelState } from "./20-weapons.js";
import { gfx, setUltra } from "./21-graphics.js";
import { crew, netDirect, netUI, netEvent, netJoin, netLeave, netSetPub } from "./23-online.js";
import { riding } from "./25-passengers.js";
import { RACE, race, set_race } from "./26-race-core.js";
import { TO, TRK } from "./27-race-track.js";
import { raceHud, raceLeave } from "./28-race-flow.js";
import { raceShot, tyreWorld } from "./30-race-tyres.js";
import { clearHeldInputs } from "./33-input-handlers.js";
import { toggleMap } from "./32-maps.js";

// Send a destination, never a path. Each teammate decides when to replace
// their GPS and plans from their own position, vehicle and heading.
export function crewRoute(op, id) {
  if (!online() || !crew.active()) return "Join a crew first.";
  if (op === "follow" || op === "dismiss") {
    const peer = net.peers.get(id);
    if (!crew.includes(id) || !peer?.pin) return "Destination unavailable.";
    if (op === "follow") {
      const { x, z, label } = peer.pin;
      setWaypoint(x, z);
      WP.name = label;
    }
    peer.pin = null;
    netUI();
    return op === "follow" ? "GPS updated." : "";
  }
  if (op !== "here" && op !== "share") return "";
  if (op === "share" && !WP.on) return "Pick a destination on the map first.";
  const pos = op === "share" ? WP : session.mode === "drive" ? car.pos : player.pos;
  const label = op === "share" ? WP.name || "Map pin" : "Meet here";
  for (const p of net.peers.values()) if (crew.includes(p.id)) {
    netDirect(p.id, { k: "crewPin", x: pos.x, z: pos.z, label });
  }
  return "Shared with your crew · " + label;
}

export function init() {
  setUltra(gfx.ultra);
  // what the pause menu can read and change
  ui.gameApi.current = {
    state: () => ({ tod, rain: rainOn, ultraOk: gfx.supported, guest: isGuest(), inRace: !!race && race.phase !== "left", ...wheelState() }),
    leaveRace: () => { if (race && race.phase === "lobby") { set_race(null); raceHud(""); flash("YOU LEFT THE RACE", "#ffd38a", 1.6); } else raceLeave("YOU LEFT THE RACE"); },
    setTod: (h) => { set_tod(h); bumpTodEpoch(); if (isGuest()) net.todHold = performance.now() / 1000 + 2.5; set_envBakeT(0); updateEnvironment(0); netEvent("tod", { v: h }); },
    setRain: (on) => { set_rainOn(on); set_wet(on ? 1 : 0); set_envBakeT(0); updateEnvironment(0); netEvent("rain", { v: on }); },
    netJoin: (room, name, pub) => netJoin(room, name, pub),
    crewAction: crew.action, crewRoute,
    netSetPub: (on) => netSetPub(on),
    closeMap: () => toggleMap(false),
    respawn: () => { if (race) raceLeave(); if (player.air) { player.air = null; myChute.visible = false; } set_overlayT(0); respawnPlayer(); flash("RESPAWNED · WANTED LEVEL CLEARED", "#9fe8ff", 2); },
    netLeave: () => netLeave(false),
    resetCar: () => resetCar(),
    releaseInputs: () => { clearHeldInputs(); for (const k in keys) keys[k] = false; mouse.l = mouse.r = false; if (timeFast) netEvent("fast", { v: false }); set_timeFast(false); if (wheelOpen) closeWheel(); },
    selectWeapon: (i) => selectWeapon(i),
    unlockMouse: () => { if (mouseLocked) { set_unlockQuiet(true); document.exitPointerLock(); } },
    closeWheel: (i) => closeWheel(i),
  };
  if (!gfx.supported) ui.setCfg((c) => ({ ...c, quality: "classic" }));
  // test builds only (TEST_HOOKS=1 npm run build): lets automated tests inspect the game
  if (typeof __TEST_HOOKS__ !== "undefined" && __TEST_HOOKS__) {
    window.__dd = { net, traffic, getTod: () => tod, getRain: () => rainOn, player, car: () => car, session, isGuest,
      law, peds, vehicles, remoteTargets, remoteVehs, hitPed, plHP: () => Math.round(pl.hp), plArmor: () => Math.round(pl.armor), setStars: (n) => { law.stars = n; law.heat = STAR_HEAT[n]; law.lastSeen = simNow; }, race: () => race, raceDef: () => RACE, trk: () => TRK, to: () => TO,
      raceShot: (v, pt) => raceShot(v, pt), tyreWorld: (v, k, o) => tyreWorld(v, k, o), riding: () => riding };
  }
}
