// locating cars on the track, lobby, grid, countdown, laps/results, AI rivals
import { netSend } from "./23-online.js";
import { PERF } from "./perf-hud.js";
import { COURSES, courseById, GRID_VERSION, RIDES } from "./race-lobby.js";
import * as THREE from "three";
import { DEFAULT_BINDS, keyLabel } from "../config.js";
import { ui } from "./ctx.js";
import { net, online, scene } from "./00-scene.js";
import { buildFromTraffic, car, disposeVehicle, vehicles } from "./04-vehicles.js";
import { player, session, spawnP } from "./05-player.js";
import { camState, keys, set_blendStart } from "./06-skids-input.js";
import { TTYPES, rr2 } from "./07-traffic.js";
import { seatNow } from "./activity.js";
import { law } from "./11-wanted.js";
import { flash, overlayT } from "./14-law-loop.js";
import { WEAPONS, WI, curW, pl, set_camYaw, set_carCamOff } from "./18-combat-core.js";
import { selectWeapon } from "./20-weapons.js";
import { RACE, RHQ, fmtT, ordinal, race, raceBest, raceCam, raceClock, raceInviteSeen, raceReal, ringFloor, ringSign, ringTex, ringWall, rtNow, setFlats, setRaceSkin, set_race, set_raceBest, set_raceCam, set_raceClock, set_raceHint, set_raceInviteSeen, set_raceLock, set_raceReal, wrapA } from "./26-race-core.js";
import { layouts, previewPath } from "./race-courses.js";
import { KERB, TO, TRK, buildTrack, selectCourse, nearestOn, onTrackPos } from "./27-race-track.js";
import { buyIn, canStake, configureRacePot, leavePot, npcRacePrize, pot, potStatus, reportPot, startPot } from "./race-pot.js";
import { RACE_POT, potKey } from "./missions/data/jobs.js";
import { serverMoney } from "./economy.js";
import { objActive, objBegin, objEnd, objPaid, objProgress, objStep } from "./objectives.js";   // 40.6: the objective tracker

// state owned by this file
export let onTrack, archNext, archAfter, myRaceId, newRR, gridSpot, raceCtlMode, _seatW;
export let _rwp, _rvd, _rbk, _lkp;

// where a racing car is: the path it's on (sticky), lateral offset, ground height, distance round the lap (main-loop metres)
export function raceLocate(v) {
  const R = v.rr, x = v.pos.x - TO.x, z = v.pos.z - TO.z;
  let best = null, bestEx = 1e9;
  for (let k = 0; k < TRK.paths.length; k++) {
    const P = TRK.paths[k];
    const q = nearestOn(P, x, z, R.pk === k ? R.ti : (k === 0 ? R.ti0 : -1));
    if (!P.closed && (q.i === 0 && q.along < -1 || q.i === P.N - 1 && q.along > 1)) continue;
    const ex = Math.abs(q.lat) - (P.bar - (v.halfW || 1) - 0.15);
    const score = ex + (R.pk === k ? -0.6 : 0) + (P.gap[q.i] ? 0 : 0);
    q.k = k; q.ex = ex;
    if (score < bestEx) { bestEx = score; best = q; }
    if (k === 0) R.ti0 = q.i;
  }
  R.pk = best.k; R.ti = best.i;
  // where two roads overlap (a shortcut splitting off) stand on the higher one, which is the one you see
  let over = -1e9;
  for (let k = 0; k < TRK.paths.length; k++) {
    if (k === best.k) continue;
    const P2 = TRK.paths[k], q2 = nearestOn(P2, x, z, -1);
    if (!P2.closed && (q2.i === 0 && q2.along < -1 || q2.i === P2.N - 1 && q2.along > 1)) continue;
    if (Math.abs(q2.lat) <= P2.half + KERB && !P2.gap[q2.i]) over = Math.max(over, P2.E[q2.i] + q2.lat * P2.B[q2.i]);
  }
  const P = best.P;
  // interpolate along the segment the car is actually on (never across into a jump gap)
  let i = best.i, j, f;
  const nxt = (k) => (P.closed ? (k + 1) % P.N : Math.min(P.N - 1, k + 1)), prv = (k) => (P.closed ? (k - 1 + P.N) % P.N : Math.max(0, k - 1));
  if (best.along < 0 && (P.closed || i > 0) && !P.gap[prv(i)]) { j = i; i = prv(i); }
  else j = nxt(i);
  if (P.gap[j] && !P.gap[i]) j = i;
  const ds = Math.max(0.5, Math.hypot(P.px[j] - P.px[i], P.pz[j] - P.pz[i]));
  f = THREE.MathUtils.clamp(((v.pos.x - TO.x - P.px[i]) * P.tx[i] + (v.pos.z - TO.z - P.pz[i]) * P.tz[i]) / ds, 0, 1);
  if (j === i) f = 0;
  const e = P.E[i] + (P.E[j] - P.E[i]) * f;
  best.ground = P.gap[best.i] ? Math.max(-4.2, TRK.hAt(x, z)) : e + best.lat * P.B[best.i];
  if (over > best.ground && over - best.ground < 2.5) best.ground = over;
  best.slope = j === i ? 0 : (P.E[j] - P.E[i]) / ds;
  const bi = best.i, bj = nxt(bi), bds = Math.max(0.5, Math.hypot(P.px[bj] - P.px[bi], P.pz[bj] - P.pz[bi]));
  best.sEq = P === TRK.main ? P.s[bi] + best.along : P.sMain[bi] + best.along * (P.sMain[bj] - P.sMain[bi]) / bds;
  return best;
}
// checkpoint arches: the next one bright, the one after faint
export function makeArch(col, op) {
  const g = new THREE.Group();
  const m = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, toneMapped: false, depthWrite: false, side: THREE.DoubleSide });
  const arc = new THREE.Mesh(new THREE.TorusGeometry(9 + KERB + 0.8, 0.42, 8, 56, Math.PI), m);
  const line = new THREE.Mesh(new THREE.PlaneGeometry(18, 1.2), m); line.rotation.x = -Math.PI / 2; line.position.y = 0.12;
  g.add(arc, line); g.visible = false;
  scene.add(g);
  return g;
}
export function placeArch(a, k) {
  const M = TRK.main, i = TRK.cpIdx[k % TRK.cpIdx.length];
  a.position.set(TO.x + M.px[i], M.E[i], TO.z + M.pz[i]);
  a.rotation.y = Math.atan2(M.tx[i], M.tz[i]);
  a.visible = true;
}
export function inRing() {
  return session.mode === "drive" && !car.isHeli && overlayT <= 0 &&
    Math.hypot(car.pos.x - RACE.ring.x, car.pos.z - RACE.ring.z) < RACE.ringR + 1.2;
}
export function openLobbyNearby() {
  if (!online()) return null;
  for (const p of net.peers.values()) { const ro = p.st && p.st.ro; if (ro && ro[2] === 0) return { p, ro }; }
  return null;
}
export function newRace(id, owner, laps) {
  return { id, owner, laps, phase: "lobby", members: [], lobbyEnd: 0, goAt: 0, prog: 0, dist: 0, sPrev: 0, startT: 0, finishT: 0, lapT: 0,
    firstFinT: 0, out: false, postT: 0, leftT: 0, rows: [], seen: {}, names: {}, wrongT: 0, resetT: 0, slot: 0, rivals: [], odT: 0 };
}
// bring my car back from the raceway to RACE HQ
export function raceReturn(slot = 0) {
  for (const r of race ? race.rivals : []) { const k = vehicles.indexOf(r.v); if (k >= 0) disposeVehicle(r.v); }
  if (race) race.rivals = [];
  if (race?.loaner) {
    const original = race.entry, borrowed = race.loaner;
    vehicles.splice(Math.min(race.entryIndex, vehicles.length), 0, original);
    scene.add(original.group);
    seatNow(original);
    original.racing = true; // use the same HQ return position as the other entrants
    disposeVehicle(borrowed);
    race.loaner = null;
  }
  if (session.mode === "drive" && car.racing) {
    const v = car;
    v.racing = false; v.rr = null;
    setRaceSkin(v, false); setFlats(v, 0);
    v.pos.set(RHQ.x0 + 7 + 6.5 * (slot % 3), 0, RHQ.z0 + 5 + (6 * Math.floor(slot / 3)) % 18);   // RHQ.z0 + 5 = -121 on the old map
    v.heading = -Math.PI / 2; v.vel.set(0, 0, 0); v.vy = 0; v.steer = 0; v.airborne = false; v.lastGH = 0;
    v.group.position.copy(v.pos); v.group.rotation.set(0, v.heading, 0);
    set_camYaw(v.heading); set_carCamOff(0); set_blendStart(performance.now() / 1000);
    camState.pos.set(v.pos.x + 7, 3, v.pos.z); camState.look.copy(v.pos);
  }
  if (TRK.group) TRK.group.visible = false;
  archNext.visible = archAfter.visible = false;
  set_raceLock(null);
}
export function raceLeave(msg) {
  if (!race || race.phase === "post" || race.phase === "left") return;
  leaveGrid();
  if (myPot()) leavePot();   // 38.5: before the start your buy-in comes back; after it you're out of the pot
  if (race.phase === "lobby") {
    set_race(null); raceHud(""); raceBig("");
    if (msg) flash(msg, "#ffd38a", 1.8);
    return;
  }
  race.out = true; race.phase = "left"; race.leftT = rtNow();
  raceReturn(race.slot);
  raceBig(""); raceHud("");
  if (msg) flash(msg, "#ffd38a", 1.8);
}
const bestTimes = new Map();
// 38.5: the pot this browser paid into is this race's (at its current buy-in)
const myPot = () => !!(race && race.id && pot.key && pot.me === "in" && pot.key === potKey(race.id, race.buyIn || 0));
const usd = (n) => "$" + Math.round(n).toLocaleString("en-US");
let racewayPreview;
function gridCommand(op, extra = {}) {
  netSend({ t: "grid", op, id: race?.id, ...extra });
}
function leaveGrid() {
  if (race?.shared && online() && race.grid) gridCommand("leave");
}
export function gridMessage({ grid, denied }) {
  const me = myRaceId();
  if (denied) {
    if (race?.pending) raceLeave("RACE ALREADY STARTED · WAIT FOR THE NEXT GRID");
    return;
  }
  if (!grid?.members.includes(me)) return;
  if (!race?.shared || race.phase === "left" || (!race.pending && race.id !== grid.id)) {
    gridCommand("leave", { id: grid.id });
    return;
  }
  if (race.phase !== "lobby") {
    if (grid.started) race.grid = grid;
    return;
  }
  if (!courseById(grid.course)) {
    gridCommand("leave", { id: grid.id });
    raceLeave("UPDATE REQUIRED FOR THIS CIRCUIT");
    return;
  }
  race.pending = false;
  race.grid = grid;
  race.id = grid.id;
  race.owner = grid.members[0];
  race.members = grid.slots || grid.members;
  race.laps = grid.laps;
  race.course = grid.course;
  race.ride = grid.rides[me] || 0;
  race.buyIn = grid.buyIn || 0;   // 38.5: the organizer's stake (a new one is a new pot: leave the old one)
  if (pot.key && pot.me === "in" && pot.key !== potKey(grid.id, race.buyIn)) leavePot();
  race.startRequest = rtNow() + 1.65;
  if (grid.started) {
    if (TRK.course !== grid.course || !TRK.built) { raceLeave("COURSE NOT READY"); return; }
    if (!staged()) { raceLeave("LEFT THE GRID"); return; }
    race.phase = "count";
    race.goAt = rtNow() + 6 - Math.min(.5, (PERF.ping || 0) / 2000);
    raceGrid();
    if (myPot()) startPot();   // 38.5: no more buy-ins; fewer than two paid racers and it's refunded
  }
}
export function gridArrow(code, repeat) {
  if (race?.phase !== "lobby") return false;
  if (repeat || race.pending) return true;
  if (code === "ArrowLeft" || code === "ArrowRight") {
    const ride = (race.ride + (code === "ArrowLeft" ? -1 : 1) + RIDES.length) % RIDES.length;
    if (race.shared) gridCommand("car", { ride });
    else race.ride = ride;
    return true;
  }
  if (race.owner !== myRaceId()) return true;
  const delta = code === "BracketLeft" || code === "ArrowUp" ? -1 : 1;
  const laps = [1, 2, 3, 5];
  const setup = { course: race.course, laps: race.laps, buyIn: race.buyIn || 0 };
  if (keys.nitro && (code === "ArrowUp" || code === "ArrowDown")) {   // 38.5: SHIFT + up/down: the buy-in (players only)
    if (!race.shared) return true;
    const B = RACE_POT.buyIns, k = B.indexOf(race.buyIn || 0);
    setup.buyIn = B[(k + (code === "ArrowUp" ? 1 : -1) + B.length) % B.length];
    gridCommand("setup", setup);
    return true;
  }
  if (code.startsWith("Bracket")) {
    const next = COURSES[(COURSES.findIndex(c => c.id === race.course) + delta + COURSES.length) % COURSES.length];
    setup.course = next.id;
    if (next.sprint) setup.laps = 1;
  } else {
    if (courseById(race.course).sprint) return true;
    setup.laps = laps[(laps.indexOf(race.laps) + delta + laps.length) % laps.length];
  }
  if (race.shared) gridCommand("setup", setup);
  else Object.assign(race, setup);
  return true;
}
export function raceKey(action) {
  if (action === "quit") { raceLeave("YOU LEFT THE RACE"); return; }
  if (race) {
    if (race.phase !== "lobby" || race.pending) return;
    // Course previews are cheap. Load geometry only when committing to the
    // selection, before notifying the room that this driver is ready.
    selectCourse(race.course);
    if (race.shared) {
      const on = !race.grid.ready.includes(myRaceId()), ready = () => gridCommand("ready", { ride: race.ride, course: race.course, laps: race.laps, buyIn: race.buyIn || 0, on });
      // 38.5: readying for a race with a buy-in pays it (signed in); if it can't, you race for fun
      if (on && race.buyIn > 0 && canStake() && !myPot()) {
        if (race.paying) return;
        race.paying = true;
        const r0 = race;
        buyIn(race.id, race.buyIn, race.laps).then((r) => {
          r0.paying = false;
          if (r && r.ok) flash(`BUY-IN PAID · ${usd(r0.buyIn)} · POT ${usd(pot.total)}`, "#ffd34d", 2);
          else flash(`${String((r && r.error) || "the buy-in didn't go through").toUpperCase()} · RACING FOR FUN`, "#ffd38a", 2.6);
          if (race === r0 && r0.phase === "lobby" && r0.grid && !r0.grid.ready.includes(myRaceId())) ready();
        });
        return;
      }
      ready();
    }
    else race.lobbyEnd = rtNow();
    return;
  }
  if (!inRing() || car.wreck || car.isBoat) return;
  buildTrack();
  if (TRK.course === COURSES[0].id) racewayPreview = TRK.main;
  const shared = online();
  set_race(newRace(shared ? "" : Math.random().toString(36).slice(2, 8), myRaceId(), RACE.laps));
  race.course = COURSES[0].id;
  race.entry = car;
  race.ride = 0;
  race.shared = race.pending = shared;
  race.members = [myRaceId()];
  race.lobbyEnd = rtNow() + (shared ? 12 : action === "start" ? .3 : Infinity);
  if (shared) gridCommand("join", { version: GRID_VERSION });
}
function staged() {
  // Leave space to pull off the pad so the rest of an eight-car room can join.
  return session.mode === "drive" && car === race.entry && !car.wreck && overlayT <= 0 &&
    Math.hypot(car.pos.x - RACE.ring.x, car.pos.z - RACE.ring.z) < 25;
}
// Generate the preview once from the same centerline the cars race on.
function coursePreview(path) {
  const x = Math.min(...path.px), z = Math.min(...path.pz);
  const w = Math.max(...path.px) - x, h = Math.max(...path.pz) - z;
  const points = [];
  for (let i = 0; i < path.N; i += 6) points.push(Math.round(path.px[i]) + "," + Math.round(path.pz[i]));
  const shape = path.sprint ? "polyline" : "polygon";
  return `<svg width="104" height="68" viewBox="${x-24} ${z-24} ${w+48} ${h+48}" style="flex-shrink:0">
    <${shape} points="${points.join(" ")}" fill="none" stroke="#bceaff" stroke-width="17" stroke-linejoin="round"/>
    <circle cx="${path.px[0]}" cy="${path.pz[0]}" r="23" fill="#ffd34d"/></svg>`;
}
// 38.5: the buy-in under the lobby card: the stake, the pot so far and whether you're in it (the organizer picks it)
function stakeLine(me) {
  if (!race.shared || !race.grid) return "";
  const b = race.buyIn || 0, org = race.owner === me ? ' · <span style="opacity:.7">SHIFT ↑ ↓ BUY-IN</span>' : "";
  if (!b) return '<div style="font-size:11px;opacity:.8;margin-top:2px">NO STAKES' + org + "</div>";
  let s = `<b style="color:#ffd34d">BUY-IN ${usd(b)}</b>`;
  if (!serverMoney()) s += " · guests race for fun";
  else if (myPot()) {
    if (Date.now() - pot.statusAt > 3000) potStatus();
    s += ` · POT ${usd(pot.total)} (${pot.racers.length} in) · <span style="color:#9fe870">YOU'RE IN</span>`;
  } else s += canStake() ? " · ready up to pay in" : " · no stakes with cheats on";
  return '<div style="font-size:11px;margin-top:2px">' + s + org + "</div>";
}
function lobbyTick(t, me, key) {
  if (!staged() || (race.shared && !online())) {
    raceLeave("LEFT THE RACE LOBBY");
    return;
  }
  if (race.pending) {
    if (t > race.lobbyEnd) raceLeave("ROOM NOT RESPONDING · TRY AGAIN");
    else raceHud("JOINING RACE HQ…");
    return;
  }
  const grid = race.grid, course = courseById(race.course);
  const all = grid && grid.ready.length === grid.members.length;
  if (all && race.owner === me && t >= race.startRequest) {
    gridCommand("start", { rev: grid.rev });
    race.startRequest = t + 1;
  }
  const prompt = grid ? (grid.ready.includes(me) ? "UNREADY" : "READY") : "START";
  set_raceHint(key + " — " + prompt + " · BACKSPACE — LEAVE");
  const rev = grid ? grid.rev : race.course + ":" + race.laps + ":" + race.ride;
  if (rev !== race.cardRev) {
    race.cardRev = rev;
    if (race.previewId !== race.course) {
      const path = layouts[race.course] ? previewPath(layouts[race.course]) : racewayPreview;
      race.preview = coursePreview(path);
      race.km = path.km || course.km;
      race.previewId = race.course;
    }
    const roster = grid ? grid.members.map(id => {
      const name = id === me ? "YOU" : (net.peers.get(id)?.name || "Racer").replace(/[<>&]/g, "");
      return '<div style="white-space:nowrap;color:' + (grid.ready.includes(id) ? "#9fe870" : "#ddd") + '">' +
        (grid.ready.includes(id) ? "✓ " : "") + name + " · " + RIDES[grid.rides[id] || 0].label + "</div>";
    }).join("") : "YOU + 3 RIVALS";
    race.card = '<div style="display:flex;align-items:center;gap:12px">' + race.preview +
      '<div style="text-align:left;line-height:1.65"><b style="color:#ffd34d;letter-spacing:1px">' + (race.owner === me ? '[ ' + course.name.toUpperCase() + ' ]' : course.name.toUpperCase()) +
      '</b> · ' + race.km + ' KM<br>' + course.detail + '<br>' +
      (course.sprint ? 'SPRINT' : (race.owner === me ? '↑ ↓ ' : '') + race.laps + (race.laps === 1 ? ' LAP' : ' LAPS')) +
      ' &nbsp; <b style="color:#bceaff">← ' + RIDES[race.ride].label.toUpperCase() + ' →</b> · ' +
      RIDES[race.ride].handling + '</div></div><div style="display:grid;grid-template-columns:repeat(' +
      (grid && grid.members.length > 3 ? 2 : 1) + ',1fr);gap:4px 14px;font-size:11px;border-top:1px solid #ffffff28;margin-top:5px;padding:7px 0">' +
      roster + '</div>' + (all ? 'STARTING…' : (race.owner === me ? '[ ] TRACK &nbsp; · &nbsp; ' : '') + key + ' · ' + prompt);
  }
  raceHud(race.card + stakeLine(me));
  if (!grid && t >= race.lobbyEnd) { race.phase = "count"; race.goAt = t + 6; raceGrid(); }
}
export function placeOnGrid(v, slot) {
  const g = gridSpot(slot, {});
  v.pos.set(g.x, 0, g.z); v.heading = g.h; v.vel.set(0, 0, 0); v.vy = 0; v.steer = 0; v.airborne = false; v.lastGH = 0;
  v.group.position.copy(v.pos); v.group.rotation.set(0, v.heading, 0);
  v.racing = true; v.rr = newRR(g.i);
  setRaceSkin(v, true);
  return g;
}
// off to the raceway: line up on the grid behind the start line
export function raceGrid() {
  const slot = race.members.indexOf(myRaceId());
  if (slot < 0 || session.mode !== "drive" || car.isHeli || car.wreck) {
    flash("YOU NEED A CAR TO RACE", "#ff6b5c", 2.2); race.out = true; race.phase = "left"; race.leftT = rtNow(); return;
  }
  buildTrack();
  race.slot = slot;
  race.recordKey = race.course + ":" + race.laps;
  set_raceBest(bestTimes.get(race.recordKey) || 0);
  // Store the actual vehicle off-scene, preserving dents, tires, paint and upgrades.
  // Build only the selected loaner and dispose it on every race exit.
  const ride = RIDES[race.ride || 0];
  if (ride.type) {
    race.entryIndex = vehicles.indexOf(car);
    if (race.entryIndex >= 0) vehicles.splice(race.entryIndex, 1);
    else race.entryIndex = vehicles.length;
    scene.remove(car.group);
    race.loaner = buildFromTraffic(TTYPES.find(t => t.name === ride.type), ride.color);
    seatNow(race.loaner);
  }
  const g = placeOnGrid(car, slot);
  race.sPrev = TRK.main.s[g.i]; race.dist = TRK.main.s[g.i] - TRK.main.L;
  TRK.group.visible = true;
  law.stars = 0; law.heat = 0; law.reports.length = 0;
  set_camYaw(car.heading); set_carCamOff(0); set_blendStart(-10);
  camState.pos.set(car.pos.x - Math.sin(car.heading) * 7, 2.6, car.pos.z - Math.cos(car.heading) * 7);
  camState.look.set(car.pos.x + Math.sin(car.heading) * 4, 1, car.pos.z + Math.cos(car.heading) * 4);
  for (const p of TRK.pickups) { p.t = 0; p.g.visible = true; }
  // a gun ready for drive-bys (best automatic you own)
  if (curW().melee) for (const id of ["smg", "rifle", "pistol", "revolver"]) if (pl.inv[id] && pl.inv[id].owned) { selectWeapon(WI[id]); break; }
  // solo: three AI rivals fill the grid
  if (race.members.length === 1) {
    const names = ["VIPER", "NOVA", "RAZOR"], cols = [0xc0262c, 0xf2c12e, 0x2f6fd8];
    const st = TTYPES.find((t) => t.name === "super") || TTYPES[0];
    for (let k = 0; k < RACE.rivals; k++) {
      const v = buildFromTraffic(st, cols[k]);
      v.kind = "rival"; v.name = names[k];
      placeOnGrid(v, k + 1);
      // VIPER is the ace (close to the grip limit, late braking, keen on nitro); the other two are a touch behind it
      const ace = k === 0;
      v.rival = { name: names[k], ace, skill: ace ? 0.985 + Math.random() * 0.01 : 0.925 + k * 0.012 + Math.random() * 0.015, lane: (k % 2 ? 2 : -2), laneT: 0, stuckT: 0, prog: 0, dist: TRK.main.s[v.rr.ti] - TRK.main.L, sPrev: TRK.main.s[v.rr.ti], fin: 0, inp: { f: false, b: false, hb: false, steer: 0, nitro: false } };
      race.rivals.push({ v, id: "ai" + k, name: names[k] });
    }
  }
}
export function raceRows() {
  const me = myRaceId(), rows = [];
  for (const id of race.members) {
    if (id === me) { rows.push({ id, name: (net.name || "YOU").toUpperCase(), me: true, prog: race.prog, dist: race.dist, fin: race.finishT, out: race.out }); continue; }
    const p = net.peers.get(id);
    if (p) race.names[id] = p.name.toUpperCase();
    let rc = p && p.st && p.st.rc;
    if (rc && rc[0] === race.id) race.seen[id] = rc; else rc = race.seen[id];
    const fin = rc && rc[2] ? rc[2] / 1000 : 0;
    rows.push({ id, name: race.names[id] || "PLAYER", prog: rc ? rc[1] : 0, dist: rc ? rc[4] || 0 : -1e9, fin, out: !fin && (!p || (race.grid?.started && !race.grid.members.includes(id)) || (rc && rc[3] === 1)) });
  }
  for (const r of race.rivals) rows.push({ id: r.id, name: r.name, ai: true, v: r.v, prog: r.v.rival.prog, dist: r.v.rival.dist, fin: r.v.rival.fin, out: false });
  rows.sort((a, b) => (a.out - b.out) || ((b.fin > 0) - (a.fin > 0)) || (a.fin && b.fin ? a.fin - b.fin : 0) || (b.dist - a.dist));
  return rows;
}
export function raceHud(html) {
  const el = ui.raceHudRef.current;
  if (!el) return;
  if (html) { if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; } el.style.display = "block"; }
  else el.style.display = "none";
}
export function raceBig(text, col, size) {
  const el = ui.raceBigRef.current;
  if (!el) return;
  if (!text) { el.style.opacity = "0"; return; }
  if (el.textContent !== text) { el.textContent = text; el.style.transform = "translate(-50%,-50%) scale(1.25)"; }
  else el.style.transform = "translate(-50%,-50%) scale(1)";
  el.style.color = col; el.style.fontSize = `min(${size || 120}px, ${Math.max(4, Math.floor(150 / Math.max(3, text.length)))}vw)`; el.style.opacity = "1";
}
export function confetti(x, y, z, n) {
  const C = [0xffd34d, 0xff4fd8, 0x7ad7ff, 0x9fe870, 0xffffff, 0xff6b5c];
  for (let i = 0; i < n; i++)
    spawnP(x + rr2(-2, 2), y + rr2(0, 1.5), z + rr2(-2, 2), rr2(-4, 4), rr2(6, 13), rr2(-4, 4), rr2(0.12, 0.22), rr2(1.8, 3), C[(Math.random() * C.length) | 0], 1);
}
// back onto the racing line (R, or after a swim)
export function raceResetVehicle(v) {
  const M = TRK.main, q = nearestOn(M, v.pos.x - TO.x, v.pos.z - TO.z, v.rr.ti0);
  const i = q.i;
  v.pos.set(TO.x + M.px[i], M.E[i], TO.z + M.pz[i]);
  v.heading = Math.atan2(M.tx[i], M.tz[i]); v.vel.set(0, 0, 0); v.vy = 0; v.airborne = false; v.lastGH = M.E[i];
  v.group.position.copy(v.pos); v.group.rotation.set(0, v.heading, 0);
  v.rr.pk = 0; v.rr.ti = i; v.rr.ti0 = i;
  if (v === car) set_carCamOff(0);
}
export function raceResetCar(force) {
  if (!car.racing || !race || (!force && rtNow() - race.resetT < 1.5)) return;
  race.resetT = rtNow();
  raceResetVehicle(car);
}
// the lap distance of a racer moves on from where it was (wraps at the line)
function nextCheckpoint(progress) {
  const count = TRK.cpDist.length;
  return Math.floor(progress / count) * TRK.distance + TRK.cpDist[progress % count];
}
export function advanceDist(o, sEq) {
  let ds = sEq - o.sPrev;
  const L = TRK.main.L;
  ds = ((ds % L) + L * 1.5) % L - L / 2;
  o.sPrev = sEq; o.dist += ds;
}
/* ---------- AI rivals: follow the racing line, brake for corners, use nitro on straights ---------- */
export function aiRaceInput(v, dt) {
  const A = v.rival, I = A.inp, R = v.rr, M = TRK.main;
  I.f = false; I.b = false; I.hb = false; I.nitro = false; I.steer = 0;
  if (!race || race.phase !== "run" || A.fin) { I.b = true; return I; }
  const sp = Math.max(0, v.vel.x * Math.sin(v.heading) + v.vel.z * Math.cos(v.heading));
  const i0 = R.ti0;
  A.laneT -= dt;
  if (A.laneT <= 0) { A.laneT = rr2(2.5, 5); A.laneTgt = rr2(-4, 4); }
  A.lane += ((A.laneTgt || 0) - A.lane) * Math.min(1, dt * 0.6);
  // dodge the player's car straight ahead
  if (car.racing) {
    const dx = car.pos.x - v.pos.x, dz = car.pos.z - v.pos.z, ahead = dx * Math.sin(v.heading) + dz * Math.cos(v.heading);
    const side = dx * Math.cos(v.heading) - dz * Math.sin(v.heading);
    if (ahead > 0 && ahead < 14 && Math.abs(side) < 2.4) A.lane += (side > 0 ? -1 : 1) * dt * 6;
  }
  A.lane = THREE.MathUtils.clamp(A.lane, -5.5, 5.5);
  const la = Math.round((7 + sp * 0.5) / 3), j = (i0 + la) % M.N;
  const tx = TO.x + M.px[j] + M.tz[j] * A.lane, tz = TO.z + M.pz[j] - M.tx[j] * A.lane;
  const want = Math.atan2(tx - v.pos.x, tz - v.pos.z);
  I.steer = THREE.MathUtils.clamp(wrapA(want - v.heading) * 2.6, -1, 1);
  // speed: the tightest corner coming up, with room to brake for it
  let vmax = 85;
  // keep it close: ease off when far ahead of you, push when far behind
  const gapM = car.racing ? A.dist - race.dist : 0;
  const band = gapM > 150 ? (A.ace ? 0.975 : 0.94) : gapM < -150 ? 1.05 : 1;
  const brake = A.ace ? 15 : 13.5;   // how hard it trusts itself to brake for the next corner
  const look = Math.min(80, Math.round((20 + sp * sp / 20) / 3));
  for (let k = 2; k < look; k += 2) {
    const c = (i0 + k) % M.N, r = M.rad[c];
    const vl = Math.sqrt((25 + 0.12 * 30) * r) * A.skill * band * (1 - 0.1 * R.flats);
    const vAllowed = Math.sqrt(vl * vl + 2 * brake * k * 3);
    if (vAllowed < vmax) vmax = vAllowed;
  }
  if (sp < vmax - 1) I.f = true; else if (sp > vmax + 2.5) I.b = true;
  if (I.f && vmax > sp + (A.ace ? 10 : 15) && R.nitro > (A.ace ? 0.1 : 0.2) && Math.abs(I.steer) < (A.ace ? 0.3 : 0.22)) I.nitro = true;
  // stuck against a wall: reset
  A.stuckT = sp < 2.5 ? A.stuckT + dt : 0;
  if (A.stuckT > 2.5) { raceResetVehicle(v); A.stuckT = 0; }
  return I;
}
// pickups: drive through to collect; back after a while
export function pickupTick(dt, t) {
  if (!car.racing) return;
  for (const p of TRK.pickups) {
    if (!p.g.visible) { if (t > p.t) p.g.visible = true; continue; }
    p.g.rotation.y += dt * 2.4; p.g.position.y = p.y + Math.sin(t * 3 + p.x) * 0.18;
    if (Math.hypot(car.pos.x - TO.x - p.x, car.pos.z - TO.z - p.z) < 3 && Math.abs(car.pos.y - p.y) < 3.5) {
      p.g.visible = false; p.t = t + 14;
      const R = car.rr;
      if (p.kind === "N") R.nitro = 1;
      else if (p.kind === "O") { R.od = 6; R.nitro = Math.max(R.nitro, 0.5); }
      else if (p.kind === "R") { R.flats = 0; setFlats(car, 0); }
      else if (p.kind === "A") { for (const w of WEAPONS) { const inv = pl.inv[w.id]; if (inv && inv.owned && !w.melee) inv.res += w.mag * 3; } }
      flash(p.label + (p.kind === "O" ? " · 6 s UNLIMITED NITRO" : p.kind === "R" ? " · TYRES FIXED" : p.kind === "A" ? " · +AMMO" : " · TANK FULL"), "#" + p.g.children[0].material.color.getHexString(), 1.6);
      confetti(car.pos.x, car.pos.y + 1, car.pos.z, 8);
    }
  }
}
// 40.6: the street race on the objective tracker: one step a lap ("Lap 2 of 3", the checkpoints as its progress) or,
// for a sprint, the checkpoints then the line; the next checkpoint is the target (the GPS and the light column); the
// finish shows the place and the time on the end card, leaving shows the fail card. Not an activity: begun here.
let raceObjN = 0;
function raceObjBegin() {
  const c = courseById(race.course), sprint = !!c?.sprint, nCp = TRK.cpIdx.length || 1;
  const steps = sprint ? [{ id: "cps", text: "Hit every checkpoint", kind: "drive", count: nCp }, { id: "line", text: "Cross the finish line", kind: "win" }]
    : Array.from({ length: race.laps }, (_, k) => ({ id: "lap" + (k + 1), text: k === race.laps - 1 && race.laps > 1 ? `Final lap: lap ${k + 1} of ${race.laps}` : `Lap ${k + 1} of ${race.laps}`, kind: "drive", count: nCp }));
  const at = () => {
    if (!race || !TRK.main || !TRK.cpIdx.length || race.prog >= race.laps * TRK.cpIdx.length) return null;
    const i = TRK.cpIdx[race.prog % TRK.cpIdx.length];
    return [TO.x + TRK.main.px[i], TO.z + TRK.main.pz[i]];
  };
  for (const s of steps) s.at = at;
  race.objId = "race:" + (race.id || "solo") + ":" + (++raceObjN);
  race.objSprint = sprint;
  try { objBegin({ id: race.objId, title: c?.name || "DISTRICT RACEWAY", subtitle: "STREET RACE", steps, timer: null }); } catch (e) { console.error(e); race.objId = ""; }
}
function raceObjTick() {
  if (!race.objId || !objActive(race.objId)) return;
  const nCp = TRK.cpIdx.length || 1, prog = Math.min(race.prog, race.laps * nCp);
  if (race.objSprint) {
    const i = prog >= race.laps * nCp - 1 ? 1 : 0;
    if (race.objI !== i) { race.objI = i; objStep(i); }
    if (!i) objProgress(null, prog % nCp, nCp);
  } else {
    const lap = Math.min(race.laps - 1, Math.floor(prog / nCp));
    if (race.objI !== lap) { race.objI = lap; objStep(lap); }
    objProgress(null, prog - lap * nCp, nCp);
  }
}
function raceObjEnd(pass, pos, n) {   // (40.6: once: ending it makes objActive false)
  if (!race || !race.objId || !objActive(race.objId)) return;
  if (pass) objEnd({ pass: true, headline: pos === 1 && n > 1 ? "YOU WIN" : "FINISHED", tone: pos === 1 ? "good" : "neutral", lines: [`${n > 1 ? ordinal(pos) + " of " + n + " · " : ""}${fmtT(race.finishT)}`] });
  else objEnd({ pass: false, reason: "You left the race" });
}
export function raceUpdate(dt) {
  const nowR = performance.now() / 1000, gapR = raceReal ? nowR - raceReal : dt;
  set_raceReal(nowR);
  set_raceClock(raceClock + (gapR > 1.5 ? dt : gapR));
  const t = rtNow(), me = myRaceId();
  const K = keyLabel((ui.cfgRef.current.binds || DEFAULT_BINDS).race);
  set_raceHint("");
  const racing = race && (race.phase === "count" || race.phase === "run" || race.phase === "done");
  ringWall.visible = ringFloor.visible = ringSign.visible = !racing && !raceCam;
  ringTex.offset.x = (t * 0.25) % 1;
  ringFloor.material.opacity = 0.6 + 0.3 * Math.sin(t * 4);
  archNext.visible = archAfter.visible = false;
  if (TRK.built) TRK.group.visible = onTrack();
  if (TRK.crowd && TRK.group.visible) TRK.crowd.position.y = racing && race.phase === "run" ? Math.abs(Math.sin(t * 7)) * 0.08 : 0;
  if (!TRK.built && session.mode === "drive" && Math.hypot(car.pos.x - RACE.ring.x, car.pos.z - RACE.ring.z) < 30) buildTrack();
  raceCtl(racing ? (race.phase === "count" || (race.phase === "run" && t - race.startT < 7) ? 2 : 1) : 0);
  if (!race || race.phase === "left") {
    if (race) raceObjEnd(false);   // 40.6: the fail card (once: it ends the tracker)
    if (race && t - race.leftT > 4) set_race(null);
    if (!race && session.mode === "drive" && car.racing) raceReturn(0);
    const lob = openLobbyNearby();
    if (lob && raceInviteSeen !== lob.ro[0]) {
      set_raceInviteSeen(lob.ro[0]);
      flash(`${lob.p.name.toUpperCase()} OPENED A STREET RACE · DRIVE INTO RACE HQ (WEST OF DOWNTOWN)`, "#ffd34d", 4);
    }
    if (inRing()) set_raceHint(lob ? `${K} — JOIN ${lob.p.name.toUpperCase()}'S RACE` : `${K} — START A STREET RACE (${RACE.laps} LAPS)`);
    else if (session.mode === "foot" && Math.hypot(player.pos.x - RACE.ring.x, player.pos.z - RACE.ring.z) < RACE.ringR + 1) set_raceHint("STREET RACE — DRIVE IN WITH A CAR");
    raceHud(lob ? `<b style="color:#ffd34d">STREET RACE OPEN</b> · ${lob.p.name} · ENTER TO JOIN · RACE HQ` : "");
    if (!race) raceBig("");
    return;
  }
  if (race.phase === "lobby") { lobbyTick(t, me, K); return; }
  if (race.phase === "count") {
    const n = Math.ceil(race.goAt - t);
    raceBig(n > 3 ? "READY" : String(Math.max(1, n)), n > 3 ? "#ffffff" : "#ffd34d", n > 3 ? 80 : 150);
    TRK.lights.forEach((m, k) => m.color.setHex(n <= 3 && k < (4 - n) * 2 - 1 ? 0xff2020 : 0x220606));
    raceHud(`<b style="color:#ffd34d">${courseById(race.course)?.name || "DISTRICT RACEWAY"}</b> · ${courseById(race.course)?.sprint ? "Sprint" : race.laps + (race.laps === 1 ? " lap" : " laps")} · ${(TRK.distance / 1000).toFixed(2)} km`);
    if (!race.objId) raceObjBegin();   // 40.6
    if (t >= race.goAt) {
      race.phase = "run"; race.startT = race.goAt; race.lapT = race.goAt; raceBig("GO!", "#9fe870", 160); race.goShown = t;
      TRK.lights.forEach((m) => m.color.setHex(0x20ff40));
    }
  }
  if (race.phase === "run" || race.phase === "done") {
    if (race.goShown && t - race.goShown > 0.9) { raceBig(""); race.goShown = 0; TRK.lights.forEach((m) => m.color.setHex(0x220606)); }
    pickupTick(dt, t);
    const L = TRK.distance, nCp = TRK.cpIdx.length;
    if (race.phase === "run" && t >= race.startT && session.mode === "drive" && car.racing) {
      const q = raceLocate(car);
      advanceDist(race, q.sEq);
      while (race.dist >= nextCheckpoint(race.prog) - 1) {
        race.prog++;
        const ci = TRK.cpIdx[(race.prog - 1) % nCp];
        confetti(TO.x + TRK.main.px[ci], TRK.main.E[ci] + 0.5, TO.z + TRK.main.pz[ci], 8);
        if (race.prog % nCp === 0) {
          const lt = t - race.lapT; race.lapT = t;
          if (race.prog >= race.laps * nCp) {
            race.finishT = t - race.startT; race.phase = "done"; race.finShown = t;
            if (!raceBest || race.finishT < raceBest) { set_raceBest(race.finishT); bestTimes.set(race.recordKey, race.finishT); }
            break;
          } else flash(`LAP ${Math.floor(race.prog / nCp)} · ${fmtT(lt)}${race.prog / nCp === race.laps - 1 ? " · FINAL LAP" : ""}`, "#ffd34d", 2);
        }
      }
      const P = q.P, fdot = car.vel.x * P.tx[q.i] + car.vel.z * P.tz[q.i];
      race.wrongT = fdot < -4 ? race.wrongT + dt : 0;
      if (car.pos.y < -2.6) { for (let k = 0; k < 30; k++) spawnP(car.pos.x + rr2(-2, 2), -4, car.pos.z + rr2(-2, 2), rr2(-3, 3), rr2(4, 9), rr2(-3, 3), rr2(0.3, 0.6), 1, 0xd8f0ff, 1); flash("SPLASH! TOO SLOW FOR THE JUMP", "#7ad7ff", 2); raceResetCar(true); }
    }
    for (const r of race.rivals) {   // AI progress
      const v = r.v, A = v.rival;
      if (A.fin) continue;
      const q = raceLocate(v);
      advanceDist(A, q.sEq);
      while (A.prog < race.laps * nCp && A.dist >= nextCheckpoint(A.prog) - 1) A.prog++;
      if (A.prog >= race.laps * nCp) A.fin = t - race.startT;
      if (v.pos.y < -2.6) raceResetVehicle(v);
    }
    const rows = raceRows();
    race.rows = rows;
    if (!race.firstFinT && rows.some((r) => r.fin > 0 && !r.ai)) race.firstFinT = t;
    const humans = rows.filter((r) => !r.ai);
    const allIn = humans.every((r) => r.fin > 0 || r.out);
    raceObjTick();   // 40.6
    if (race.phase === "done" && race.finishT) raceObjEnd(true, rows.findIndex((r) => r.me) + 1, rows.length);
    if (allIn || (race.firstFinT && t - race.firstFinT > 45)) { race.phase = "post"; race.postT = t; }
    else {
      if (race.phase === "run") { placeArch(archNext, race.prog); if (race.prog + 1 < race.laps * nCp) placeArch(archAfter, race.prog + 1); }
      const pos = rows.findIndex((r) => r.me) + 1;
      if (race.finShown) { if (t - race.finShown < 2.5) raceBig(`${ordinal(pos).toUpperCase()} · ${fmtT(race.finishT)}`, "#9fe870", 72); else { raceBig(""); race.finShown = 0; } }
      else if (race.wrongT > 1.2) raceBig("WRONG WAY", "#ff4f4f", 90);
      else if (!race.goShown) raceBig("");
      const lap = Math.min(race.laps, Math.floor(race.prog / nCp) + 1);
      const el = race.phase === "run" ? Math.max(0, t - race.startT) : race.finishT;
      raceHud(
        `<div style="display:flex;gap:18px;align-items:baseline;justify-content:center">` +
        (rows.length > 1 ? `<div><span style="font-size:30px;font-weight:800;color:#ffd34d">${pos}</span><span style="opacity:.7">/${rows.length}</span></div>` : "") +
        (courseById(race.course)?.sprint ? `<div>${Math.min(100, Math.max(0, Math.floor(race.dist / L * 100)))}%</div>` :
          `<div><span style="opacity:.6">LAP</span> <b>${lap}/${race.laps}</b></div>`) +
        `<div><span style="opacity:.6">CP</span> <b>${race.prog % nCp}/${nCp}</b></div>` +
        `<div style="font-family:ui-monospace,monospace;font-size:18px"><b>${fmtT(el)}</b></div></div>` +
        (race.phase === "done" ? `<div style="opacity:.75;margin-top:4px">Finished ${ordinal(pos)} · waiting for the others…</div>` : "") +
        (rows.length > 1 ? `<div style="margin-top:6px;font-size:11px;opacity:.8">` + rows.map((r, i) => `${i + 1}. ${r.me ? "<b>YOU</b>" : r.name}${r.fin ? " ✓" : r.out ? " ✕" : ""}`).join("&nbsp;&nbsp; ") + `</div>` : ""));
    }
  }
  if (race.phase === "post") {
    const rows = race.rows, win = rows.find((r) => !r.out && r.fin > 0) || rows[0];
    if (race.objId && objActive(race.objId)) objEnd({ pass: false, reason: "The race ended before you finished" });   // 40.6 (out of time)
    if (!raceCam) {
      // 38.5: a solo grid won against the AI rivals asks its set prize; a race with a pot reports who this game saw win
      // (40.6: what the server pays lands on the race's end card, also when it answers late)
      const oid = race.objId;
      if (race.rivals.length) Promise.resolve(npcRacePrize(race, rows)).then((r) => { if (oid && r && r.ok && r.amount > 0) objPaid(oid, r.amount); }).catch(() => {});
      if (myPot()) Promise.resolve(reportPot(rows, race.finishT)).then(() => { if (oid && pot.state === "paid" && pot.me === "won" && pot.total > 0) objPaid(oid, pot.total); }).catch(() => {});
      set_raceCam({ id: win.id, ai: win.ai ? win.v : null, ang: car.heading + Math.PI, t0: t });
      const solo = rows.length === 1;
      raceBig(win && win.fin ? (win.me ? (solo ? "FINISH!" : "YOU WIN!") : `${win.name} WINS`) : "RACE OVER", "#ffd34d", 96);
      const res = ui.raceResRef.current;
      if (res) {
        res.innerHTML = `<div style="font-size:12px;letter-spacing:3px;opacity:.6;margin-bottom:8px">STREET RACE · RESULTS</div>` +
          rows.map((r, i) => `<div style="display:flex;justify-content:space-between;gap:30px;padding:5px 0;${i === 0 ? "color:#ffd34d;font-weight:800" : ""}">` +
            `<span>${r.out ? "DNF" : ordinal(i + 1)} &nbsp;${r.me ? "YOU" : r.name}</span><span style="font-family:ui-monospace,monospace">${r.fin ? fmtT(r.fin) : "—"}</span></div>`).join("") +
          (raceBest ? `<div style="margin-top:8px;opacity:.7">Your best this session: ${fmtT(raceBest)}</div>` : "");
        res.style.display = "block";
      }
      raceHud("");
    }
    const wp = raceWinnerPos();
    if (wp && Math.random() < dt * 14) confetti(wp.x + rr2(-3, 3), wp.y + 1.5, wp.z + rr2(-3, 3), 14);
    if (t - race.postT > 8) {
      const slot = race.slot;
      leaveGrid();
      raceReturn(slot);
      set_race(null); set_raceCam(null); raceBig("");
      if (ui.raceResRef.current) ui.raceResRef.current.style.display = "none";
      flash("BACK AT RACE HQ", "#9fe8ff", 1.8);
    }
  }
}
export function raceCtl(mode) {
  const el = ui.raceCtlRef.current;
  if (!el) return;
  const B = ui.cfgRef.current.binds || DEFAULT_BINDS, k = (id) => keyLabel(B[id]);
  const key = mode + "|" + JSON.stringify(B);
  if (key === el.dataset.k) return;
  el.dataset.k = key; raceCtlMode = mode;
  if (!mode) { el.style.display = "none"; return; }
  const row = (a, b) => `<div style="display:flex;gap:10px;align-items:center;margin:${mode === 2 ? 4 : 2}px 0"><span class="ddk" style="min-width:${mode === 2 ? 74 : 58}px;text-align:center">${a}</span><span>${b}</span></div>`;
  el.innerHTML = `<div style="font-size:${mode === 2 ? 12 : 10}px;letter-spacing:3px;opacity:.65;margin-bottom:6px">RACE CONTROLS</div>` +
    row(k("fwd") + " / " + k("back"), "Throttle · brake") + row(k("left") + " / " + k("right"), "Steer") + row(k("jump"), "Handbrake drift") +
    row(k("shift"), "Nitro (drift to refill)") + row("RMB", "Aim at tyres (camera pans)") + row("RMB + LMB", "Shoot") + row(k("reset"), "Back on track") +
    row(k("camera"), "Camera") + row(k("quit"), "Leave race") +
    (mode === 2 ? `<div style="margin-top:8px;font-size:11px;opacity:.7;line-height:1.5">Pickups: <b style="color:#3aa0ff">NITRO</b> · <b style="color:#b04aff">OVERDRIVE</b> (6 s unlimited) · <b style="color:#4adf6a">REPAIR</b> tyres · <b style="color:#ffc23a">AMMO</b><br>Yellow signs = shortcuts: dirt jumps, or a jump over the river</div>` : "");
  el.style.display = "block";
  el.style.fontSize = mode === 2 ? "13px" : "11px";
  el.style.opacity = mode === 2 ? "1" : "0.82";
}
export function raceWinnerPos() {
  if (!raceCam) return null;
  if (raceCam.ai) return _rwp.copy(raceCam.ai.pos);
  if (raceCam.id === myRaceId()) return _rwp.copy(session.mode === "drive" ? car.pos : player.pos);
  const p = net.peers.get(raceCam.id);
  if (!p) return _rwp.copy(car.pos);
  const wp = p.st && p.st.m === "d" && p.veh ? _rwp.copy(p.veh.pos) : _rwp.set(p.x, p.y || 0, p.z);
  return onTrackPos(wp.x, wp.z) ? wp : _rwp.copy(car.pos);
}

export function init() {
  configureRacePot({ note: (text, col) => flash(text, col || "#ffd34d", 2.6) });   // 38.5
  onTrack = () => TRK.built && (session.mode === "drive" ? onTrackPos(car.pos.x, car.pos.z) : onTrackPos(player.pos.x, player.pos.z));
  archNext = makeArch(0xffd34d, 0.85), archAfter = makeArch(0x7ad7ff, 0.3);
  myRaceId = () => net.id || "me";
  newRR = (ti) => ({ gear: 1, shiftT: 0, nitro: 0.4, rpm: 0, driftK: 0, ti, ti0: ti, pk: 0, wallT: 0, flats: 0, pitch: 0, roll: 0, od: 0 });
  gridSpot = (slot, out) => {
    const M = TRK.main, i = (M.N - 3 - 3 * Math.floor(slot / 2)) % M.N, lat = slot % 2 ? 3.4 : -3.4;
    out.i = i; out.x = TO.x + M.px[i] + M.tz[i] * lat; out.z = TO.z + M.pz[i] - M.tx[i] * lat; out.h = Math.atan2(M.tx[i], M.tz[i]);
    return out;
  };
  // the on-screen race controls card: big before the start, small while racing
  raceCtlMode = -1;
  _seatW = new THREE.Vector3();
  _rwp = new THREE.Vector3(), _rvd = new THREE.Vector3(), _rbk = new THREE.Vector3(), _lkp = new THREE.Vector3();
}
