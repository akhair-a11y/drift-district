import { useSign } from "./property-signs.js";
import { homeKey, raidKey } from "./raid-live.js";
import { safeHomeKey } from "./safe-homes.js";   // 34.x the motel room and the apartments (A-mountaudit)
import { atmKey } from "./atm-live.js";   // 33.3 the ATMs
import { inviteKey } from "./mission-invites.js";   // 37.7 a crew job invite
import { laneKey } from "../ui/notify-lane-core.js";   // the card lane: which pop-up card has ENTER / BACKSPACE
import { swapKey } from "./driver-swap.js";
import { navigatorKey } from "./getaway.js";
import { isDowned } from "./crew-rescue.js";
// keyboard + mouse handlers (keys, mouse look, sensitivity)
import * as THREE from "three";
import { menuCode } from "./free-roam-cheats.js";
import { boot, ui } from "./ctx.js";
import { isGuest, mount } from "./00-scene.js";
import { landHeightAt } from "./02-city-build.js";
import { rainOn, set_rainOn, set_timeFast } from "./03-time-weather.js";
import { car } from "./04-vehicles.js";
import { nearestVehicle, player, session, startEnter, startExit } from "./05-player.js";
import { arenaKey, arenaKeyUp } from "./38-wrestling.js";
import { camState, keys, set_blendStart, set_modeIdx, set_startedFlag, startedFlag } from "./06-skids-input.js";
import { nearestTraffic, startJack } from "./09-carjack.js";
import { flash, overlayT, reloadGun } from "./14-law-loop.js";
import { heliBail, jumpOut } from "./16-onfoot-falls.js";
import { closeStyle, nearStyleRing, openStyle, styleOpen } from "./17-garage-style.js";
import { closeGunShop, gunOpen, nearGunRing, openGunShop } from "./gunshop.js";
import { regKey } from "./car-register.js";
import { HELI_W, WEAPONS, buzzer, camDist, camPitch, camYaw, carCamOff, cheatBuf, curW, freeCam, god, mouse, mouseLocked, mousePitchIn, mouseSteer, pl, scopeFov, scoped, set_camDist, set_camPitch, set_camYaw, set_carCamOff, set_cheatBuf, set_god, set_lastMouseLook, set_lastSteerT, set_lookBack, set_mouseLocked, set_mousePitchIn, set_mouseSteer, set_scopeFov, set_unlockQuiet, toggleFreeCam, unlockQuiet, wheelHeli, wheelVec } from "./18-combat-core.js";
import { closeWheel, cycleWeapon, heliGun, openWheel, selectKey, selectWeapon, wheelOpen } from "./20-weapons.js";
import { tankGun } from "./tank.js";
import { toggleGraphics } from "./21-graphics.js";
import { netEvent } from "./23-online.js";
import { toggleDeck } from "./boat-deck.js";
import { eRelease, endRide, ePress, friendRideNear, riding } from "./25-passengers.js";
import { raceKey, raceResetCar, gridArrow } from "./28-race-flow.js";
import { actBlocks, actKey } from "./activity.js";
import { nearLift, useLift } from "./lifts.js";
import { lastShiftT, mapOpen, remapEv, set_lastShiftT, toggleMap } from "./32-maps.js";
import { dropHeld, pickupKey } from "./weapon-drop.js";
import { carryKey, carryOpen, openCarry } from "./carry-panel.js";
import { toggleStance } from "./stance.js";
import { nadeKey } from "./grenades.js";
import { knifeKey } from "./knife.js";

// state owned by this file
import { toggleDetail } from "./perf-hud.js";
// Track physical keys so releasing one binding leaves the other held.
// Store the action at press time, even if bindings change before keyup.
const held = new Map();
function hold(ev, action) {
  if (ev.repeat && !held.has(ev.code)) return;
  held.set(ev.code, action);
  keys[action] = true;
}
export function clearHeldInputs() {
  held.clear();
  for (const code in freeCam.keys) freeCam.keys[code] = false;
  mouse.m = false;
  set_mouseSteer(0);
  set_mousePitchIn(0);
  set_lookBack(false);
}
export function onWindowBlur() {
  ui.gameApi.current?.releaseInputs();
}
export let onKeyDown, onKeyUp, onMouseMove, wheelClick, onLockChange, onMouseDown, onMouseUp, onMouseLeave;
export let onCtx, onWheel;

export function init() {
  onKeyDown = (ev) => {
    if (mapOpen && ev.target?.closest?.("[data-gps-panel]")) {
      if (ev.code === "Escape") { ev.preventDefault(); toggleMap(false); }
      if (ev.target.tagName !== "BUTTON" || ev.code === "Escape") return;
    }
    if (ui.menuCtl.current.isOpen && ev.key && ev.key.length === 1 && !(ev.target && (ev.target.tagName === "INPUT" || ev.target.tagName === "TEXTAREA"))) {
      set_cheatBuf((cheatBuf + ev.key.toLowerCase()).slice(-12));
      if (menuCode(cheatBuf)) set_cheatBuf("");
      if (cheatBuf.endsWith("iamgod")) { set_cheatBuf(""); if (!actBlocks("Cheats")) set_god(!god); }
      if (cheatBuf.endsWith("buzzer")) { set_cheatBuf(""); buzzer(); }
    }
    const e = remapEv(ev);
    if (!e) return;
    if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) return;   // typing a name / code
    if (e.code === "F3" && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      if (!e.repeat) toggleDetail();
      return;
    }
    if (!startedFlag) { if (!boot.ready) return; set_startedFlag(true); ui.setStarted(true); }   // still loading: nothing starts yet
    if (styleOpen) { if (e.code === "Escape" || e.code === "KeyE") { e.preventDefault(); closeStyle(); } return; }
    if (gunOpen) { if (e.code === "Escape" || e.code === "KeyE") { e.preventDefault(); if (!e.repeat) closeGunShop(); } return; }   // P7 gun shop menu
    if (carryOpen) { e.preventDefault(); if (!e.repeat) carryKey(e.code); return; }   // R15.7 what you carry (carry-panel.js)
    if (e.code === "F2" && !ui.menuCtl.current.isOpen) { e.preventDefault(); if (!e.repeat) toggleFreeCam(); return; }
    if (freeCam.on && e.code !== "Escape" && e.code !== "KeyP") { freeCam.keys[e.code] = true; e.preventDefault(); return; }
    if (mapOpen && (e.code === "Escape" || e.code === "KeyM")) { if (!e.repeat) toggleMap(false); e.preventDefault(); return; }
    if (mapOpen) return;
    if (e.code === "Escape" || e.code === "KeyP") {
      if (e.repeat) return;
      if (ui.menuCtl.current.isOpen) ui.menuCtl.current.close();
      else if (ui.garageApi.current && session.mode === "garage") ui.garageApi.current.close();
      else ui.menuCtl.current.open();
      e.preventDefault();
      return;
    }
    if (ui.menuCtl.current.isOpen) return;
    if (isDowned() && e.code !== "KeyJ") return;
    if (session.mode === "foot" && arenaKey(e.code, keys, e.repeat)) { e.preventDefault(); return; }   // the arena: C by the ring, E by a wrestler, every key in a match
    if (actBlocks("Equipment") && ["KeyZ","KeyK","KeyB","KeyL","KeyE","KeyF","KeyQ","Tab"].includes(e.code)) {
      e.preventDefault();
      return;
    }
    if ((e.code.startsWith("Arrow") || e.code.startsWith("Bracket")) && gridArrow(e.code, e.repeat)) { e.preventDefault(); return; }
    if (e.code.startsWith("Arrow") && actKey(e.code)) { e.preventDefault(); return; }
    // the pop-up cards' keys go to the top card in the card lane that takes keys (notify-lane.jsx: a raid alert's Defend, a
    // crew job invite's accept / decline); with none there, the old order: 37.7 inviteKey (mission-invites.js), then
    // stage 39 raidKey (Defend, call off your raid: raid-live.js)
    if ((e.code === "Enter" || e.code === "Backspace") && !e.repeat && (laneKey(e.code) ?? (inviteKey(e.code) || raidKey(e.code)))) { e.preventDefault(); return; }
    switch (e.code) {
      case "KeyI": if (!e.repeat) swapKey(); break;
      case "KeyU": if (!e.repeat) navigatorKey(); break;
      case "KeyJ": hold(ev, "rescue"); break;
      case "KeyW": case "ArrowUp": hold(ev, "f"); break;
      case "KeyS": case "ArrowDown": hold(ev, "b"); break;
      case "KeyA": case "ArrowLeft": hold(ev, "l"); break;
      case "KeyD": case "ArrowRight": hold(ev, "r"); break;
      case "Space": if (riding?.veh?.isBoat) { if (!e.repeat) toggleDeck(riding); break; } keys.hb = true; break;
      // on foot: C crouches, SHIFT + C lies prone (again: stand up); in a vehicle: hold to look behind
      case "KeyC": keys.dive = true; if (session.mode === "foot") { if (!e.repeat && !player.swim) toggleStance(keys.nitro); } else set_lookBack(true); break;   // (stage 28: in the water C dives, swim.js)
      case "KeyV":
        if (!e.repeat) {
          set_camDist((camDist + 1) % 4);
          set_modeIdx(camDist === 3 ? 1 : 0);
          set_blendStart(performance.now() / 1000);
          ui.setMode(camDist);
        }
        break;
      case "BracketLeft": if (scoped) set_scopeFov(Math.max(5, scopeFov / 1.2)); break;
      case "BracketRight": if (scoped) set_scopeFov(Math.min(35, scopeFov * 1.2)); break;
      case "KeyE":   // use: the look shop, the gun shop, rooftop lifts (wrestlers are handled by arenaKey above)
        if (!e.repeat && actKey("use")) break;   // stage 24: a role pick in a lobby, or the running activity's use key
        if (!e.repeat && pickupKey()) break;     // R15.7 something dropped at your feet (weapon-drop.js)
        if (!e.repeat && session.mode === "foot" && !riding && player.down <= 0 && (safeHomeKey() || atmKey())) break;   // 34.x motel room / apartments (safe-homes.js), 33.3 ATMs (atm-live.js)
        if (!e.repeat && regKey()) break;        // 35.2 Clean Plates shops and the chop shop, in a car (car-register.js)
        if (!e.repeat && nearStyleRing()) { openStyle(); break; }
        if (!e.repeat && nearGunRing()) { openGunShop(); break; }
        if (!e.repeat) { const lf = nearLift(player, session); if (lf) { useLift(lf, player, camState); break; } }
        if (!e.repeat && session.mode === "foot" && !riding && player.down <= 0 && homeKey()) break;   // stage 39: a guarded home's door and the things inside (raid-live.js)
        if (!e.repeat && session.mode === "foot" && !riding && player.down <= 0) useSign(text => flash(text, "#84edb3", 4));
        break;
      case "KeyF":   // vehicles: get in / out, steal, jump out; next to a friend tap takes their car, hold rides along
        if (!e.repeat && riding) { endRide(false); break; }
        // P5: next to a friend at the wheel, a tap takes their car and holding F rides along (decided on key-up / in the step)
        if (!e.repeat && session.mode === "foot") { const fr = friendRideNear(); if (fr) { ePress(fr); break; } }
        if (!e.repeat) {
          if (session.mode === "foot" && player.down > 0) { /* still on the ground: get up first */ }
          else if (session.mode === "foot") {
            const v = nearestVehicle(2.8);
            const t = v ? null : nearestTraffic(2.6);
            if (v) startEnter(v);
            else if (t) startJack(t);
          } else if (session.mode === "drive" && (car.racing || car.motorFloor)) flash("BACKSPACE (OR THE MENU) LEAVES THE RACE", "#ffd38a", 1.6);
          else if (session.mode === "drive" && overlayT <= 0 && car.isHeli && car.pos.y - landHeightAt(car.pos.x, car.pos.z, car.pos.y) > 2.5) heliBail();
          else if (session.mode === "drive" && overlayT <= 0 && car.vel.length() < (car.health <= 0 ? 14 : 3.5)) startExit();
          else if (session.mode === "drive" && overlayT <= 0 && !car.isHeli) jumpOut();
        }
        break;
      case "KeyT": if (!e.repeat) { set_timeFast(true); netEvent("fast", { v: true }); } break;
      case "KeyX": keys.atk = true; break;
      case "KeyQ": if (!e.repeat) cycleWeapon(); break;
      case "KeyB": if (!e.repeat && session.mode === "foot") dropHeld(); break;   // R15.7 drop what is in your hand
      case "KeyL": if (!e.repeat) openCarry(); break;   // R15.7 choose which guns stay on your body
      case "Tab": if (!e.repeat) openWheel(); e.preventDefault(); break;
      case "Digit1": case "Digit2": case "Digit3": case "Digit4": case "Digit5": case "Digit6": case "Digit7": case "Digit8": case "Digit9":
        if (wheelOpen) closeWheel(+e.code.slice(5) - 1); else selectKey(+e.code.slice(5) - 1);   // R15: 1 fists, 2-5 where you carry guns, 6 bat
        break;
      case "ShiftLeft": case "ShiftRight":
        if (!e.repeat) { const tn = performance.now() / 1000; if (tn - lastShiftT < 0.3 && session.mode === "foot") pl.dashReq = true; set_lastShiftT(tn); }
        hold(ev, "nitro"); break;
      case "KeyY": if (!e.repeat) { if (isGuest()) netEvent("rain", { v: !rainOn }); else set_rainOn(!rainOn); } break;
      case "KeyG": if (!e.repeat) toggleGraphics(); break;
      case "KeyZ": if (!e.repeat) nadeKey(true); break;   // R20: hold Z, a grenade from the belt; let go to throw (grenades.js)
      case "KeyK": if (!e.repeat) knifeKey(true); break;   // R20: the knife from the Tactical Belt (knife.js)
      case "KeyR": if (!e.repeat) { if (session.mode === "drive" && car.racing) raceResetCar(); else reloadGun(); } break;
      case "Enter": if (!e.repeat && !actKey("race")) raceKey("race"); break;
      case "Backspace": if (!e.repeat && !actKey("quit")) raceKey("quit"); e.preventDefault(); break;
      case "KeyM": if (!e.repeat) toggleMap(); break;
      default: return;
    }
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code))
      e.preventDefault();
  };
  onKeyUp = (ev) => {
    const action = held.get(ev.code);
    if (action) {
      held.delete(ev.code);
      keys[action] = false;
      for (const other of held.values()) if (other === action) { keys[action] = true; break; }
    }
    const e = remapEv(ev);
    if (!e) return;
    if (freeCam.on) freeCam.keys[e.code] = false;
    arenaKeyUp(e.code);   // let go of block in the ring
    switch (e.code) {
      case "KeyC": keys.dive = false; set_lookBack(false); break;
      case "KeyF": eRelease(); break;
      case "Space": keys.hb = false; break;
      case "KeyT": set_timeFast(false); netEvent("fast", { v: false }); break;
      case "Tab": closeWheel(); break;
      case "KeyX": keys.atk = false; break;
      case "KeyZ": nadeKey(false); break;
      default: break;
    }
  };
  window.addEventListener("blur", onWindowBlur);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  // mouse: aim with the cursor, LMB fire / punch, RMB lock-on + over-the-shoulder
  onMouseMove = (e) => {
    if (mouseLocked) {   // captured mouse: movement turns the camera, the crosshair stays centred
      mouse.x = mount.clientWidth / 2; mouse.y = mount.clientHeight * 0.44; mouse.in = true;
      if (wheelOpen) {   // steering the weapon wheel without a cursor
        wheelVec.x = wheelVec.x * 0.8 + e.movementX; wheelVec.y = wheelVec.y * 0.8 + e.movementY;   // follows where you're pushing now
        const L = Math.hypot(wheelVec.x, wheelVec.y);
        if (L > 90) { wheelVec.x *= 90 / L; wheelVec.y *= 90 / L; }
        if (L > 14) {
          let a = Math.atan2(wheelVec.x, -wheelVec.y); if (a < 0) a += Math.PI * 2;
          const n = wheelHeli ? HELI_W.length : WEAPONS.length;
          const i = Math.round(a / ((Math.PI * 2) / n)) % n;
          if ((wheelHeli || pl.inv[WEAPONS[i].id].owned) && ui.wheelSel.current !== i) { ui.wheelSel.current = i; ui.setWheel((w) => (w ? { ...w, hi: i } : w)); }
        }
        return;
      }
      if (!ui.cfgRef.current.mouseCam || ui.menuOpenRef.current) return;
      const C = ui.cfgRef.current, inv = C.invertY ? -1 : 1;
      const aiming = session.mode === "foot" && mouse.r && !curW().melee;
      const k = 0.0023 * C.sens * (scoped ? (scopeFov / 55) * (C.aimSens ?? 0.72) / 0.72 : aiming ? (C.aimSens ?? 0.72) : session.mode === "drive" ? (C.carSens ?? 1) : 1);
      if (freeCam.on) {
        freeCam.yaw -= e.movementX * k; freeCam.pitch = THREE.MathUtils.clamp(freeCam.pitch + e.movementY * k * inv, -1.5, 1.5);
        return;
      }
      if (session.mode === "drive" && !mouse.r && ((C.driveMouse === "vehicle") !== (!!mouse.l && !heliGun() && !tankGun()))) {   // mouse steering
        set_mouseSteer(THREE.MathUtils.clamp(mouseSteer + e.movementX * k * 1.6 * (C.steerSens ?? 1), -1, 1));
        if (car.isHeli) set_mousePitchIn(THREE.MathUtils.clamp(mousePitchIn + e.movementY * k * 1.4 * inv, -1, 1));
        set_lastSteerT(performance.now() / 1000);
        return;
      }
      if (session.mode === "foot") set_camYaw(camYaw - (e.movementX * k));
      else set_carCamOff(carCamOff - (e.movementX * k));
      const fp = camDist === 3 || scoped || aiming;
      set_camPitch(THREE.MathUtils.clamp(camPitch + e.movementY * k * 0.8 * inv, fp ? -1.35 : -1.0, fp ? 1.35 : 1.3));
      set_lastMouseLook(performance.now() / 1000);
      return;
    }
    if (freeCam.on && (e.buttons & 1)) {   // no captured mouse: drag with the left button to look around
      const k = 0.003 * ui.cfgRef.current.sens;
      freeCam.yaw -= e.movementX * k; freeCam.pitch = THREE.MathUtils.clamp(freeCam.pitch + e.movementY * k, -1.5, 1.5);
      return;
    }
    const r = mount.getBoundingClientRect();
    mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; mouse.in = true;
  };
  wheelClick = () => { if (wheelOpen) { closeWheel(ui.wheelSel.current); return true; } return false; };
  onLockChange = () => {
    const was = mouseLocked;
    set_mouseLocked(document.pointerLockElement === mount);
    if (was && !mouseLocked) {
      mouse.l = false; mouse.r = false;
      if (!unlockQuiet && !ui.menuOpenRef.current && !wheelOpen && !mapOpen) ui.menuCtl.current.open();   // Esc while playing = pause menu
    }
    set_unlockQuiet(false);
  };
  document.addEventListener("pointerlockchange", onLockChange);
  onMouseDown = (e) => {
    if (!startedFlag) { if (!boot.ready) return; set_startedFlag(true); ui.setStarted(true); }
    if (ui.menuOpenRef.current) return;
    if (wheelClick()) return;   // weapon wheel open: a click picks the highlighted weapon
    if (ui.cfgRef.current.mouseCam && !mouseLocked && mount.requestPointerLock) { try { mount.requestPointerLock(); } catch (er) { /* not allowed here */ } }
    if (freeCam.on) return;   // free camera: the mouse only looks
    if (e.button === 0) mouse.l = true;
    if (e.button === 2) mouse.r = true;
    if (e.button === 1) { mouse.m = true; e.preventDefault(); }   // middle button: kick (fists)
  };
  onMouseUp = (e) => { if (e.button === 0) mouse.l = false; if (e.button === 2) mouse.r = false; if (e.button === 1) mouse.m = false; };
  onMouseLeave = () => { if (mouseLocked) return; mouse.in = false; mouse.l = false; mouse.r = false; mouse.m = false; };
  onCtx = (e) => e.preventDefault();
  onWheel = (e) => {   // scroll: weapon / scope zoom / free-cam height
    if (ui.menuOpenRef.current || wheelOpen) return;
    e.preventDefault();
    if (freeCam.on) { freeCam.pos.y = Math.max(0.3, freeCam.pos.y - e.deltaY * 0.01); return; }
    if (scoped) { set_scopeFov(THREE.MathUtils.clamp(scopeFov * (e.deltaY > 0 ? 1.15 : 1 / 1.15), 5, 35)); return; }
    cycleWeapon(e.deltaY > 0 ? 1 : -1);
  };
  mount.addEventListener("wheel", onWheel, { passive: false });
  mount.addEventListener("mousemove", onMouseMove);
  mount.addEventListener("mousedown", onMouseDown);
  window.addEventListener("mouseup", onMouseUp);
  mount.addEventListener("mouseleave", onMouseLeave);
  mount.addEventListener("contextmenu", onCtx);
}
