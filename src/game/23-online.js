import { confirmSwap, swapMessage } from "./driver-swap.js";
import { getawayMessage } from "./getaway.js";
import { rescueSignal } from "./crew-rescue.js";
import { createCrew } from "./crew.js";
// rooms, websocket, peers, name tags, host hand-over, direct messages (PvP, kills)
import { markShot, reflectsShot, returnShot } from "./free-roam-cheats.js";
import { dropPeerNades, nadesOut, peerNades } from "./grenades.js";
import { actCur, actDef, actDirect, actFriendly, actNet } from "./activity.js";
import * as THREE from "three";
import { hitFeel } from "./melee-feel.js";
import { breakHydrant } from "./street-dress.js";
import { onPong } from "./perf-hud.js";
import { ui } from "./ctx.js";
import { bumpTodEpoch, syncFromWallClock } from "./03-time-weather.js";   // 32.2: the world copy's sky from the wall clock
import { hostFastReq, isGuest, net, netCopId, netShots, online, scene, set_netCopId } from "./00-scene.js";
import { car, darkTrim, disposeVehicle, glassMat, headLampMat, lampGlowMat, ownCar, shapeGlassMat, vehicles } from "./04-vehicles.js";
import { applyLook, makeHuman, player, session } from "./05-player.js";
import { effLook } from "./look-override.js";
import { TTYPES, traffic } from "./07-traffic.js";
import { ATK, knockPed, peds } from "./08-peds.js";
import { fofNetShot } from "./npc-fof.js";
import { camShake, damageVehicle, explodeVehicle, set_camShake } from "./10-damage-explosions.js";
import { peerBooms, takeBooms } from "./chain-boom.js";
import { copNetMsg } from "./cop-targets.js";
import { peerRockets, rocketsOut } from "./net-rockets.js";
import { law } from "./11-wanted.js";
import { flash, overlayT } from "./14-law-loop.js";
import { knockPlayer, chutePackState, startTumble } from "./16-onfoot-falls.js";
import { airHop } from "./handed.js";
import { climbNet } from "./climb.js";
import { inStyle } from "./17-garage-style.js";
import { addTracer, curW, gunMat, hitPed, muzzleFlash, pl, playerHurt, woodMat } from "./18-combat-core.js";
import { carryNet } from "./holsters.js";
import { rideRequest, riding, startRide, yankDone, yankRequest } from "./25-passengers.js";
import { race, rtNow } from "./26-race-core.js";
import { myRaceId, gridMessage, raceLeave } from "./28-race-flow.js";
import { punctureLocal } from "./30-race-tyres.js";
import { _shA, _shB, applyWorld, buildRemoteVehicle, hostEvent } from "./31-online-sync.js";
import { applyLook as applyCarLook, packLook } from "./car-style.js";
import { wrState, wrestleNet } from "./38-wrestling.js";
import { clearPeerDrops, dropNet, pickupNet } from "./weapon-drop.js";
import { cashMsg } from "./give-cash.js";   // online 33.5: cash bags and gifts between signed-in players
import { STANCE } from "./stance.js";
import { axeShoveVel, axeSound } from "./axe.js";
import { passiveBlocks, passiveNet } from "./passive-pvp.js";   // 40.2: passive mode (no PvP either way)

// state owned by this file
export let PEER_LOOKS, r2;

/* =====================================================================
   ONLINE — rooms on the game server (/ws/<ROOM>). The first player in a
   room is the HOST: their game runs the shared world (clock, weather,
   traffic lights, traffic) and streams it ~8x a second. Everyone sends
   their own player + car ~12x a second. Guests send world-changing
   events (hit a traffic car, steal one, change the weather) to the host.
   If the host leaves, the longest-connected guest takes over.
   ===================================================================== */
export function netSend(o) { if (net.ws && net.ws.readyState === 1) net.ws.send(JSON.stringify(o)); }
export function netEvent(k, o = {}) { if (isGuest()) netSend({ t: "e", k, ...o }); }
export function netDirect(to, o) {
  if (o.k === "pvp" && actFriendly(to)) return;
  if ((o.k === "pvp" || o.k === "carhit") && passiveBlocks(to)) return;   // 40.2: either of us passive
  if (online() && o.k === "pvp" && o.gunshot) o.shot = markShot(net.peers.get(to));
  if (online()) netSend({ t: "d", to, ...o });
}
export const crew = createCrew(() => net.id, id => net.peers.has(id), netDirect, netUI, (id, event) => {
  const name = net.peers.get(id).name.toUpperCase();
  flash(event === "invite" ? name + " INVITED YOU · MENU → ONLINE" :
    event === "joined" ? "JOINED " + name + "’S CREW" : name + " JOINED YOUR CREW", "#9fe870", 3);
});
export function netUI() {
  for (const peer of net.peers.values()) if (!crew.includes(peer.id)) {
    peer.crewHp = peer.sentHp = undefined;
    peer.canRescue = peer.sentRescue = false;
    peer.rescue = null;
    peer.pin = peer.crewGoal = peer.sentGoal = null;
  }
  ui.setNetInfo({
    state: net.state, room: net.room, world: net.world || "", copy: net.copy || 0,
    id: net.id, host: net.host, err: net.err, name: net.name, pub: !!net.pub,
    crew: crew.snapshot(),
    peers: [...net.peers.values()].map((p) => ({ id: p.id, name: p.name, hp: p.crewHp, pin: p.pin, goal: p.crewGoal })),
  });
}
export function hashId(s) { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; }
export function makeNameTag(name) {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 64;
  const g = c.getContext("2d");
  g.font = "700 30px ui-sans-serif, system-ui, sans-serif";
  const w = Math.min(244, g.measureText(name).width + 30);
  g.fillStyle = "rgba(18,16,38,0.72)";
  g.beginPath(); g.roundRect ? g.roundRect(128 - w / 2, 10, w, 44, 22) : g.rect(128 - w / 2, 10, w, 44); g.fill();
  g.fillStyle = "#ffffff"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(name, 128, 33);
  const tex = new THREE.CanvasTexture(c);
  tex.encoding = THREE.sRGBEncoding;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, transparent: true, toneMapped: false, fog: false }));
  s.scale.set(1.9, 0.48, 1);
  s.renderOrder = 10;
  scene.add(s);
  return s;
}
export function addPeer(id, name) {
  if (net.peers.has(id) || id === net.id) return;
  const L = PEER_LOOKS[hashId(id) % PEER_LOOKS.length];
  const rig = makeHuman({ skin: L[0], hair: L[1], top: L[2], bottom: L[3], shoe: 0xe8e8ea, backLabel: [name.toUpperCase().slice(0, 12)], backFont: 40 });
  rig.g.visible = false;
  const gun = new THREE.Group(); gun.position.y = -0.25; rig.foreL.add(gun);
  net.peers.set(id, {
    id, name, rig, gun, gunIdx: -1, tag: makeNameTag(name), st: null, rt: 0,
    x: 0, y: 0, z: 0, h: 0, walkT: 0, veh: null, vehKey: "", vx: 0, vz: 0, vh: 0, vy: 0, seen: false,
    copCars: new Map(), copPeds: new Map(), chute: null,
  });
}
export function disposeGroup(g) {
  scene.remove(g);
  const shared = new Set([headLampMat, glassMat, gunMat, woodMat, darkTrim, shapeGlassMat, lampGlowMat]);
  g.traverse((o) => {
    if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
    for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) if (!shared.has(m)) m.dispose();   // car glasshouse: [glass, paint]
  });
}
// Remote vehicles are outside the local simulation pool. Tank tracks
// have private scrolling textures that material disposal does not free.
function disposePeerVehicle(v) {
  disposeVehicle(v);
  for (const t of v.treads || []) t.tex.dispose();
}
export { disposePeerVehicle as clearTankPeer };
export function removePeer(id) {
  const p = net.peers.get(id);
  if (!p) return;
  // Only the personalized shirt print belongs to this rig.
  p.rig.label?.material.map?.dispose();
  disposeGroup(p.rig.g);
  peerNades(id, null); dropPeerNades(p);   // R20 (grenades.js)
  scene.remove(p.tag); p.tag.material.map.dispose(); p.tag.material.dispose();
  if (p.veh) disposePeerVehicle(p.veh);
  for (const c of p.copCars.values()) disposePeerVehicle(c.v);
  for (const c of p.copPeds.values()) disposeGroup(c.rig.g);
  if (p.chute) disposeGroup(p.chute);
  clearPeerDrops(p);
  net.peers.delete(id);
  crew.departed(id);
}
export function clearPeers() { if (race?.shared) raceLeave("RACE DISCONNECTED"); crew.reset(); for (const id of [...net.peers.keys()]) removePeer(id); }
// ---- connect / leave
function openNetSocket(path, name, { pub, world = "" } = {}) {
  net.name = (name || "Player").trim().slice(0, 16) || "Player";
  net.world = world; net.copy = 0;
  net.state = "connecting"; net.err = ""; net.pub = !!pub; netUI();
  const proto = location.protocol === "https:" ? "wss" : "ws";
  let ws;
  const pq = pub === undefined ? "" : `&pub=${pub ? 1 : 0}`;
  try { ws = new WebSocket(`${proto}://${location.host}/ws/${path}?name=${encodeURIComponent(net.name)}${pq}`); }
  catch (e) { net.state = "error"; net.err = "Can't reach the game server"; netUI(); return false; }
  net.ws = ws;
  ws.onmessage = (ev) => { if (net.ws === ws) { try { netMsg(JSON.parse(ev.data)); } catch (e) { console.error("net message failed", e); } } };
  ws.onclose = () => {
    if (net.ws !== ws) return;
    const wasOn = net.state === "on", wasGuest = isGuest(), wasWorld = !!net.world;
    net.ws = null; clearPeers();
    net.state = "error"; net.err = wasOn ? (wasWorld ? "Disconnected from the world" : "Disconnected from the room") : net.err || "Can't reach the game server";
    net.host = net.id; net.world = ""; net.copy = 0;
    if (wasGuest) becomeHost(true);
    netUI();
    if (wasOn) flash("DISCONNECTED", "#ff6b5c", 2);
  };
  return true;
}
// 32.2 (03-time-weather.js syncFromWallClock): set time of day and rain from real time; bumping the clock's epoch
// tells guests it was set on purpose (they jump to it rather than ease toward it)
export function worldSkyFromClock(ms = Date.now()) {
  const s = syncFromWallClock(ms);
  bumpTodEpoch();
  return s;
}
// join the shared persistent world (world:main) with no room code; the server routes to the first copy with room
export function netJoinWorld(name) {
  netLeave(true);
  net.room = "WORLD";
  openNetSocket("WORLD", name, { world: "world:main" });
}
// pub: only when creating a room: true lists it in the Online menu's open rooms, false keeps it code-only
export function netJoin(room, name, pub) {
  netLeave(true);
  room = String(room || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
  if (!room) return;
  net.room = room;
  if (!openNetSocket(room, name, { pub })) return;
  try { const u = new URL(location.href); u.searchParams.set("room", room); history.replaceState(null, "", u); } catch (e) { /* file:// */ }
}
// the host lists the room in the Online menu or makes it code-only (the server only takes it from the host)
export function netSetPub(on) { if (net.state === "on" && net.host === net.id && !net.world) netSend({ t: "pub", on: !!on }); }
export function netLeave(silent) {
  const wasGuest = isGuest();
  if (net.ws) { const ws = net.ws; net.ws = null; try { ws.close(1000, "leave"); } catch (e) { /* closed */ } }
  clearPeers();
  net.state = "off"; net.host = net.id; net.pub = false; net.world = ""; net.copy = 0; resetWorldFollow();
  if (wasGuest) becomeHost(true);
  if (!silent) { try { const u = new URL(location.href); u.searchParams.delete("room"); history.replaceState(null, "", u); } catch (e) { /* file:// */ } }
  netUI();
}
export function netMsg(m) {
  switch (m.t) {
    case "hello": {
      net.id = m.id; net.host = m.host; net.state = "on"; net.err = ""; net.pub = !!m.pub;
      net.world = m.world || ""; net.copy = m.copy || 0;
      if (m.room) net.room = m.room;
      resetWorldFollow();
      for (const p of m.peers) addPeer(p.id, p.name);
      if (isGuest()) becomeGuest();
      // 32.2: the first player into a world copy sets its sky from the wall clock (time of day and rain), so every copy and
      // every rejoin sees the same hour; guests then follow the host's clock as before (31-online-sync.js)
      if (net.world && !m.peers.length) worldSkyFromClock();
      if (net.world) flash(m.peers.length ? `JOINED WORLD · COPY ${net.copy}` : `WORLD · COPY ${net.copy} · WAITING FOR PLAYERS`, "#9fe8ff", 2.2);
      else flash(m.peers.length ? `JOINED ROOM ${net.room}` : `ROOM ${net.room} · SHARE THE LINK`, "#9fe8ff", 2.2);
      netUI();
      break;
    }
    case "join": addPeer(m.id, m.name); net.host = m.host; flash(`${m.name.toUpperCase()} JOINED`, "#9fe870", 1.8); netUI(); break;
    case "leave": {
      const p = net.peers.get(m.id), wasGuest = isGuest();
      if (p) flash(`${p.name.toUpperCase()} LEFT`, "#ffd38a", 1.6);
      hostFastReq.delete(m.id);
      removePeer(m.id);
      const hostWas = net.host;
      net.host = m.host;
      if (isGuest() && net.host !== hostWas && net.tw) net.tw.adopt = true;   // a new host: carry on from its clock without a jump
      if (wasGuest && !isGuest()) { net.worldT = 0; hostFastReq.clear(); becomeHost(false); }
      netUI();
      break;
    }
    case "full": net.err = "That room is full (8 players)"; netUI(); break;
    case "pub": net.pub = !!m.on; flash(m.on ? "ROOM IS PUBLIC · LISTED IN ONLINE" : "ROOM IS PRIVATE · CODE ONLY", "#9fe8ff", 1.8); netUI(); break;
    case "grid": gridMessage(m); break;
    case "s": peerState(m); break;
    case "w": if (isGuest() && m.f === net.host) applyWorld(m); break;
    case "e": if (!isGuest()) hostEvent(m); break;
    case "d": directMsg(m); break;
    case "pong": onPong(m); break;   // ping counter on the HUD (perf-hud.js)
    default: break;
  }
}
// a guest's own traffic is replaced by the host's
export function becomeGuest() {
  for (const t of traffic) t.mode = "off";
  net.ignore.clear();
}
// the host left (or we went offline): carry on running the world from where it was
// the world clock a guest follows (time of day + shared sim clock). The sim clock offset is kept, never zeroed,
// so leaving or taking over never makes the clock jump (fix Dec 14, 2026)
export function resetWorldFollow() { net.tw = null; net.clockTarget = null; net.todHold = 0; }
export function becomeHost(quiet) {
  resetWorldFollow();
  for (const t of traffic) {
    if (t.mode === "ai") { t.cruise = Math.max(9, t.speed || 12); t.waitT = 0; }
    t.sCorr = 0;
  }
  if (!quiet && online()) flash("YOU'RE NOW HOSTING THE CITY", "#9fe8ff", 2);
}
// ---- a friend hit one of MY officers / police cars
// direct messages other modules handle (guards-net.js: "gs" a guard group's state from the player running it, "gdh" one
// of their guards hitting me): k -> fn(m, from)
export const DIRECT_HANDLERS = new Map();
export function directMsg(m) {
  const from = net.peers.get(m.f);
  const own = DIRECT_HANDLERS.get(m.k);
  if (own) { own(m, from); return; }
  if (m.k === "crew") { crew.receive(m); return; }
  if (m.k === "crewPin") {
    if (!from || !crew.includes(m.f) || ![m.x, m.z].every(n => Number.isFinite(n) && Math.abs(n) <= 20000)) return;
    const now = performance.now();
    if (now - from.pinTime < 1000) return;
    from.pinTime = now;
    const label = typeof m.label === "string" ? m.label.slice(0, 36).replace(/[\x00-\x1f<>&"\x27]/g, "").trim() : "";
    from.pin = { x: m.x, z: m.z, label: label || "Map pin" };
    netUI();
    flash(from.name.toUpperCase() + " SHARED A PIN · MENU → ONLINE", "#b7edff", 3);
    return;
  }
  if (m.k === "crewHp") {
    if (from && crew.includes(m.f) && Number.isFinite(m.hp)) {
      // Only display locally registered objectives, never arbitrary peer text.
      const def = m.goal && actDef(m.goal);
      const goal = def && !def.privatePlay ? def.blurb || def.name : null;
      const hp = Math.max(0, Math.min(1000, Math.round(m.hp)));
      from.canRescue = m.rescueVersion === 1;
      from.rescueAt = performance.now();
      const r = m.rescue;
      from.rescue = !from.canRescue ? null :
        Number.isSafeInteger(r?.aid) && r.aid > 0 ? { aid: r.aid } :
        Number.isSafeInteger(r?.down) && r.down > 0 && Number.isInteger(r.left) && r.left >= 0 && r.left <= 60 &&   // (37.8: 30 s on a crew job)
        Number.isInteger(r.progress) && r.progress >= 0 && r.progress <= 100 ?
          { down: r.down, left: r.left, progress: r.progress } : null;
      if (from.crewHp === hp && from.crewGoal === goal) return;
      from.crewHp = hp;
      from.crewGoal = goal;
      netUI();
    }
    return;
  }
  if (m.k === "hydrant") { if (from) breakHydrant(m.i); return; }
  if (m.k === "cash") { cashMsg(m, from); return; }   // 33.5: a dropped cash bag, a bag picked up, a gift (give-cash.js)
  if (m.k === "returnShot") { if (from && !actFriendly(m.f)) returnShot(from, m.shot); return; }
  if (m.k === "pvp") {
    if (session.mode === "foot" && inStyle(player.pos.x, player.pos.z)) return;   // the studio is a safe zone
    if (actFriendly(m.f)) return;   // stage 23: a teammate in a co-op minigame
    if (passiveBlocks(m.f)) return;   // 40.2: either of us passive (and no kill credit)
    if (from) from.hitMeT = performance.now() / 1000;   // now they're fair game for your auto-aim
    if (overlayT > 0) return;
    if (from && m.gunshot && m.d > 0 && reflectsShot(m.shot)) {
      netDirect(from.id, { k: "returnShot", shot: m.shot });
      return;
    }
    const wasAlive = pl.hp > 0;
    if (session.mode === "foot") {
      const fx = Math.sin(player.heading), fz = Math.cos(player.heading);
      const blocked = m.kb && !m.rg && pl.block && -(m.dx * fx + m.dz * fz) > 0.35;   // R22: the axe goes through a guard
      playerHurt(m.d * (m.kb ? (blocked ? 0.15 : 0.75) : 1), player.pos.x - m.dx, player.pos.z - m.dz, false);
      if (m.kb && !blocked) {
        pl.react = 0.42; pl.reactKind = m.r || "head"; pl.reactSide = Math.random() < 0.5 ? 1 : -1;
        pl.reactAmp = m.kb > 6 ? 1.4 : 1; hitFeel(pl, pl.reactKind, pl.reactSide, pl.reactAmp);   // P1 melee: rock with the hit
        pl.kbx = m.dx * m.kb * 0.8; pl.kbz = m.dz * m.kb * 0.8;
        if (pl.atk && pl.atk.t < ATK[pl.atk.kind].at * 0.8) pl.atk = null;
        if (m.rg && pl.hp > 0 && !player.tumble && !player.air && !player.climb) { const S = axeShoveVel(m.dx, m.dz); pl.kbx = pl.kbz = 0; pl.atk = null; startTumble(S.vx, S.vy, S.vz, S.ox, S.oz, null, player.heading, true); axeSound("hit"); }   // R22: an axe hit throws you into the bail-out tumble
        else if (Math.random() < (m.kn || 0) * 0.6) knockPlayer(m.dx * 3, m.dz * 3, 4, 1.6);
      } else if (!m.kb) { pl.kbx += m.dx * 0.9; pl.kbz += m.dz * 0.9; }
      set_camShake(Math.max(camShake, 0.06));
    } else if (session.mode === "drive") {
      damageVehicle(car, m.d * 0.05, car.pos.x, car.pos.z);
      playerHurt(m.d * (car.isBike ? 0.8 : car.isHeli ? 0.15 : 0.12), car.pos.x - m.dx, car.pos.z - m.dz, false);
    }
    if (wasAlive && pl.hp <= 0 && from) { netDirect(from.id, { k: "kill" }); flash(`WASTED BY ${from.name.toUpperCase()}`, "#ff6b5c", 3); }
    return;
  }
  if (m.k === "mg") { actDirect(m, from); return; }   // stage 23: a minigame host's enemy hit me (activity.js)
  if (m.k === "wr" || m.k === "wi" || m.k === "ws") { wrestleNet(m, from); return; }   // wrestling (38-wrestling.js)
  if (m.k === "kill") { actDirect(m, from); if (from) flash(`YOU TOOK DOWN ${from.name.toUpperCase()}`, "#9fe870", 2.4); return; }
  if (m.k === "swap") { swapMessage(from, m); return; }
  if (m.k === "getaway") { getawayMessage(from, m); return; }
  if (m.k === "ride") { if (from) rideRequest(from); return; }
  if (m.k === "seat") { if (from) startRide(from, m.s, m.ticket); return; }
  if (m.k === "yank") { if (from) yankRequest(from); return; }   // P5: a friend tapped E at my door
  if (m.k === "yanked") { if (from) yankDone(from, m); return; }
  if (m.k === "tyre") {
    if (session.mode === "drive" && car.racing && car.raceSkin && m.w >= 0 && m.w < car.raceSkin.userData.wheels.length) {
      punctureLocal(car, m.w); set_camShake(Math.max(camShake, 0.2));
      flash(`${from ? from.name.toUpperCase() : "SOMEONE"} SHOT YOUR TYRE · GRAB A GREEN REPAIR`, "#ff6b5c", 2.2);
    }
    return;
  }
  if (m.k === "carhit") {
    if (passiveBlocks(m.f)) return;   // 40.2
    if (session.mode === "drive") {
      if (from) { car.hitBy = from.id; car.hitT = performance.now() / 1000; }   // stage 25.3: who knocked out my tank
      if (m.d >= 300 && !car.racing && !car.wreck && !car.armor) { car.health = 0; explodeVehicle(car); } else damageVehicle(car, Math.min(car.armor ? 120 : 60, m.d), car.pos.x, car.pos.z);
    }
    return;
  }
  if (m.k === "cophit") {
    const p = peds[m.i];
    if (!p || !(p.cop || p.mg) || p.seat > 0) return;   // (stage 23: or one of my minigame's enemies)
    if (p.mg?.canDamage && !p.mg.canDamage(p, m.f)) return;
    if (p.mg) p.mgBy = m.f;
    const wasAngry = p.angry;
    if (m.kb) {   // a punch / bat
      p.hp -= m.d; p.react = 0.42; p.reactKind = m.r || "head"; p.kbx = m.dx * m.kb; p.kbz = m.dz * m.kb;
      if (p.hp <= 0) { knockPed(p, m.dx * 6, m.dz * 6, 14); p.ko = true; p.koT = 0; }
      else if (Math.random() < (m.kn || 0)) knockPed(p, m.dx * m.kb * 1.5, m.dz * m.kb * 1.5, 7);
    } else hitPed(p, m.d, m.dx, m.dz, false);
    p.angry = wasAngry;   // they don't blame you for your friend
  } else if (m.k === "copcar") {
    const v = vehicles.find((o) => o.netId === m.n);
    if (v) damageVehicle(v, m.d, v.pos.x, v.pos.z);
  } else copNetMsg(m);   // P6: a friend's officer shot or cuffed me (cop-targets.js)
}
// gate (32.4 message diet, 31-online-sync.js dietGate): the 10 Hz send asks it whether this state needs to go out;
// called with no gate (tests, one-off sends) it always sends. Returns the state either way.
export function sendState(gate) {
  const drive = session.mode === "drive" || session.mode === "garage";
  const m = {
    t: "s", m: drive ? "d" : session.mode === "foot" ? "f" : "x",
    p: [r2(player.pos.x), r2(player.pos.y), r2(player.pos.z)], h: r2(player.heading), sp: r2(player.animSpeed),
    w: pl.wi, a: !curW().melee && pl.aimT > 0 ? 1 : 0, g: curW().melee && (pl.guardT > 0 || pl.block) ? 1 : 0,
    bl: pl.block ? 1 : 0, ak: pl.atk ? pl.atk.kind : 0, at: pl.atk ? r2(pl.atk.t) : 0, cl: player.climb && session.mode === "foot" ? climbNet(player.climb, r2) : 0, tl: r2(player.getup != null && player.down > 0 ? (player.getupBack ? -1 : 1) * (Math.PI / 2) * (1 - player.getup) * (1 - player.getup) : player.tilt || 0), tb: player.tumble ? [r2(player.tumble.phi), r2(player.tumble.w), r2(player.tumble.yaw), player.tumble.sgn] : 0,
    // stage 14.8: 3 = a hop (a jump or a short drop, upright): drawn standing, gun held as on the ground, and can be shot
    ai: player.air ? (player.air.chute ? 2 : airHop(player.air) && Math.abs(player.tilt || 0) < 0.3 ? 3 : 1) : 0,
    dv: player.air && !player.air.chute ? [r2(player.air.dive || 0), r2(player.air.track || 0), r2(player.air.flare || 0)] : 0,
    rk: pl.react > 0.05 ? pl.reactKind : 0, sp2: pl.sprint ? 1 : 0, rl: pl.reloadT > 0 ? 1 : 0,
    rn: pl.hitN | 0, ra: r2(pl.reactAmp || 1), rs: pl.reactSide || 1,   // P1 melee: a counter per hit so friends rock with every one
  };
  // Facing is independent of motion during strafing and backpedalling.
  if (m.m === "f" && !riding && !player.air && m.sp > 0) m.mv = [r2(player.vel.x), r2(player.vel.z)];
  if (player.air && player.air.chute) m.cs = player.air.cs | 0;   // the parachute's colours
  if (law.stars > 0) m.ws = law.stars;   // P6: my stars, so friends' police can come after me too (cop-targets.js)
  passiveNet(m);   // 40.2: ps: 1 while I'm passive (friends see a ghost name tag and can't hurt me)
  if (STANCE.c > 0.01 || STANCE.p > 0.01) m.stc = [r2(STANCE.c), r2(STANCE.p)];   // P2: crouched / prone (pose and hitbox)
  // stage 14.6: the pack on my back, and where my gun arm points while I shoot under the canopy
  const pk = chutePackState(); if (pk) m.pk = pk;
  const dr = dropNet(); if (dr) m.dr = dr;            // R15.7 what I dropped, lying where it fell (weapon-drop.js)
  const pu = pickupNet(); if (pu) m.pu = pu;         // and me reaching down for it
  if (pl.carry) m.cr = carryNet(pl.carry);   // R15: the guns on my body (holsters.js), so friends see them where I carry them
  if (m.a && (player.air || riding || session.mode === "drive")) { m.ay = r2(pl.aimYaw || 0); m.ap = r2(pl.aimPitch || 0); }   // 14.8: in freefall and hops too; P5: a passenger's aim, from the car's nose; P4: a driver's too
  // my look every couple of seconds (and whenever it changes)
  net.lookT = (net.lookT || 0) - 1 / 10;   // (one call per 10 Hz send, 32.4)
  const L = effLook(ui.lookRef.current);   // stage 24: friends see an activity's outfit (the police uniform) too
  if (net.lookT <= 0 || L !== net.lookSent) {
    net.lookT = 2; net.lookSent = L;
    m.lk = [L.skin, L.hair, L.top, L.bot, L.shoe, L.style, L.shades ? 1 : 0, L.back, L.facial || "none", L.eyes ?? 0x3b2a1a, L.hat || "none", L.hatCol ?? 0x1d1d22, L.gender || "m", L.topType || "tee", L.jacket ?? 0x1d1d22, L.botType || "pants", L.shoeType || "sneakers", L.build || "skinny", L.mh || 0];
  }
  // my police: friends see them and can fight them
  const cc = [], cp = [], cg = [];
  for (const v of vehicles) {
    if (v.army) {
      if (!v.netId) v.netId = set_netCopId(netCopId + 1);
      m.army = [v.netId,r2(v.pos.x),r2(v.pos.z),r2(v.heading),r2(v.vel.x),r2(v.vel.z),0,v.wreck ? 1 : 0,r2(v.pos.y),r2(v.turret.yaw),r2(v.turret.elev),v.turret.kick>0.8 ? 1 : 0];
      continue;
    }
    if (v.guard) {
      if (!v.netId) v.netId = set_netCopId(netCopId + 1);
      cg.push([v.netId,r2(v.pos.x),r2(v.pos.z),r2(v.heading),r2(v.vel.x),r2(v.vel.z),v.sirenOn ? 1 : 0,v.wreck ? 1 : 0,r2(v.pos.y),r2(v.body.rotation.x),r2(v.body.rotation.z)]);
      continue;
    }
    if (v.kind !== "police" || v.remote || v === car || !v.ai || v.playerCar) continue;   // (a player cop's cruiser isn't an NPC unit)
    if (!v.netId) v.netId = set_netCopId(netCopId + 1);
    cc.push([v.netId, r2(v.pos.x), r2(v.pos.z), r2(v.heading), r2(v.vel.x), r2(v.vel.z), law.stars > 0 && v.ai.active ? 1 : 0, v.wreck ? 1 : 0]);
  }
  for (const p of peds)
    if (p.cop && p.seat === 0 && cp.length < 14 && (p.state === "cop" || p.state === "down" || p.state === "getup"))
      cp.push([p.idx, r2(p.pos.x), r2(p.pos.z), r2(p.heading), r2(p.animSpeed), p.shootT > 0 || law.stars >= 3 || p.angry ? 1 : 0, p.state === "down" ? 1 : 0]);
  if (cc.length) m.cc = cc;
  if (cg.length) m.cg = cg;
  if (cp.length) m.cp = cp;
  if (netShots.length) { m.sh = netShots.slice(); netShots.length = 0; }
  const bm = takeBooms(); if (bm) m.bm = bm;   // my explosions (chain-boom.js)
  const rq = rocketsOut(); if (rq) m.rq = rq;   // my rockets in the air (net-rockets.js)
  nadesOut(m);   // R20: my grenades in the air, my throwing arm, my tactical belt (grenades.js)
  if (riding) {
    m.rd = [riding.id, riding.seat, riding.key];
    if (riding.board) m.rd.push(null, null, 1);
    if (riding.deck) m.rd.push(r2(riding.deck.x), r2(riding.deck.z));
  }   // (the key: which of their vehicles I'm in, Dec 15)
  const wr = wrState(); if (wr) m.wr = wr;
  // Share health and public activity with teammates on change. Periodic refresh covers
  // a teammate whose first health packet arrived before the roster did.
  if (crew.active()) {
    const hp = Math.max(0, Math.round(pl.hp)), now = performance.now();
    const active = actCur();
    const goal = active && !active.def.privatePlay && active.phase !== "results" ? active.def.id : null;
    for (const p of net.peers.values()) if (crew.includes(p.id)) {
      const rescue = rescueSignal(p.id);
      const interval = rescue ? 150 : hp === p.sentHp && goal === p.sentGoal ? 5000 : 250;
      if (p.sentHp !== undefined && !!rescue === p.sentRescue && now - p.sentAt < interval) continue;
      netDirect(p.id, { k: "crewHp", hp, goal, rescueVersion: 1, rescue });
      p.sentRescue = !!rescue;
      p.sentHp = hp; p.sentGoal = goal; p.sentAt = now;
    }
  }
  const an = actNet(); if (an) { m.ac = an.ac; if (an.ao) m.ao = an.ao; }   // my minigame (stage 22, activity.js)   // my wrestling match, for friends watching
  if (race && !race.pending) {
    m.rc = [race.id, race.prog, race.finishT ? Math.round(race.finishT * 1000) : 0, race.out ? 1 : 0, Math.round(race.dist * 10) / 10];
    if (race.owner === myRaceId() && race.phase !== "post" && race.phase !== "left") {
      const tt = rtNow();
      m.ro = [race.id, race.laps, race.phase === "lobby" ? 0 : race.phase === "count" ? 1 : 2,
        r2(race.phase === "lobby" ? race.lobbyEnd - tt : race.goAt - tt), race.members];
    }
  }
  if (session.mode !== "foot" || car !== ownCar || drive) {
    m.v = {
      k: car.kind, ty: car.type ? TTYPES.indexOf(car.type) : -1, c: car.col,
      x: r2(car.pos.x), y: r2(car.pos.y), z: r2(car.pos.z), h: r2(car.heading), vx: r2(car.vel.x), vz: r2(car.vel.z),
      b: car.tailMat.emissiveIntensity > 2 ? 1 : 0, hp: Math.round(car.health), wr: car.wreck ? 1 : 0,
      lk: packLook(car),   // stage 15.3: finish, rims, neon, tint, spoiler in one number
    };
    if (car.isBoat) { m.v.berth = car.berth; m.v.pt = r2(car.body.rotation.x); m.v.rl = r2(car.body.rotation.z); }
    if (car.airborne) m.v.inAir = 1;
    if (car.floatOn) m.v.fw = 1;
    // Optional pose hints on the existing 10 Hz packet. Older clients omit them.
    if (car.isHeli && car.airborne && car.vy) m.v.vy = r2(car.vy);
    if (!car.isHeli && !car.isBoat && !car.isTank && !car.floatOn) {
      const front = car.wheels.find(w => w.front);
      if (front && Math.abs(front.g.rotation.y) > .01) m.v.steer = r2(front.g.rotation.y);
    }
    if (car.isHeli && car.swingK) m.v.sw = r2(car.swingK);
    if (car.turret) { m.v.tu = r2(car.turret.yaw); m.v.ge = r2(car.turret.elev); if (car.turret.kick > 0.95) m.v.fk = 1; }   // stage 25: the turret, the gun and a shot   // tail swing (Shift + A / D): friends see the bank and the tail kick
    if (car.racing && car.rr) {
      let tp = 0; if (car.raceSkin) car.raceSkin.userData.wheels.forEach((w, k) => { if (w.flat) tp |= 1 << k; });
      Object.assign(m.v, { rs: 1, tp, pt: r2(car.rr.pitch), rl: r2(car.rr.roll), bo: car.boosting ? 1 : 0 });
    }
  }
  if (!gate || gate(m)) netSend(m);
  return m;
}
export function peerState(m) {
  const p = net.peers.get(m.f);
  if (!p) return;
  if (p.swapGrace) {
    if (m.m === "d" && performance.now() < p.swapGrace) return;
    p.swapGrace = 0;
  }
  const first = !p.st;
  p.st = m; p.rt = performance.now() / 1000;
  if (m.sh) for (let i = 0; i + 5 < m.sh.length; i += 6) {   // their gunfire
    _shA.set(m.sh[i], m.sh[i + 1], m.sh[i + 2]); _shB.set(m.sh[i + 3], m.sh[i + 4], m.sh[i + 5]);
    addTracer(_shA, _shB, true); muzzleFlash(_shA, false);
    fofNetShot(peds, _shA, _shB);   // R24: my street people react to a friend's gunfire too (npc-fof.js)
  }
  if (m.bm) { if (passiveBlocks(m.f)) peerBooms(m.bm, true); else peerBooms(m.bm); }   // their explosions (40.2: either of us passive: shown, no harm)
  peerRockets(m.f, m.rq || []);   // a friend's rockets in the air (net-rockets.js)
  peerNades(m.f, m);   // R20: a friend's grenades in the air (grenades.js)
  if (m.lk) {
    const key = JSON.stringify(m.lk);
    if (key !== p.lkKey) {
      p.lkKey = key;
      p.look = { skin: m.lk[0], hair: m.lk[1], top: m.lk[2], bot: m.lk[3], shoe: m.lk[4], style: m.lk[5], shades: !!m.lk[6], back: m.lk[7], facial: m.lk[8], eyes: m.lk[9], hat: m.lk[10], hatCol: m.lk[11],
        gender: m.lk[12] || "m", topType: m.lk[13] || "long", jacket: m.lk[14] ?? 0x1d1d22, botType: m.lk[15] || "pants", shoeType: m.lk[16] || "sneakers", build: m.lk[17] || "skinny", mh: m.lk[18] || null };
      if (!p.wrDress) applyLook(p.rig, p.look);   // (in ring gear, the gear stays on until the match ends)
    }
  }
  if (first) { p.x = m.p[0]; p.y = m.p[1]; p.z = m.p[2]; p.h = m.h; }
  if (p.veh) p.veh.group.visible = !!m.v;
  if (m.v) {
    const key = `${m.v.k}:${m.v.ty}:${m.v.c}`;
    if (key !== p.vehKey) {
      if (p.veh) disposePeerVehicle(p.veh);
      p.veh = buildRemoteVehicle(m.v); p.vehKey = key;
      p.veh.peerId = p.id; p.veh.peerCar = true;
      p.vx = m.v.x; p.vz = m.v.z; p.vh = m.v.h; p.vy = m.v.y;
    }
    if (p.veh && m.v.lk != null) applyCarLook(p.veh, m.v.lk);   // stage 15.3: only does work when their look changes
  }
  if (p.waitingSwap) confirmSwap(p);
}

export function init() {
  PEER_LOOKS = [
    [0xd9a878, 0x1c1c22, 0x8a1c2b, 0x2a2a30], [0x8d5a3b, 0x0f0f12, 0x1f6f4a, 0x3b3f4a], [0xf1c9a5, 0x6b4a2b, 0xe0a321, 0x22324f],
    [0x5c3a24, 0x0d0d0f, 0x6a3fb5, 0x1d1d22], [0xe8bc96, 0xb88a4a, 0xd94f2b, 0x3a3a3a], [0xc68e62, 0x2a1c12, 0x2f8fd8, 0x2b2b33],
  ];
  // ---- my state -> everyone
  r2 = (v) => Math.round(v * 100) / 100;
}
