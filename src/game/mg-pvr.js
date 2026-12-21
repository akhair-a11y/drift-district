// Stage 24.1: POLICE VS ROBBERS (built on the activity manager, activity.js).
// With friends: 1 cop vs 1 robber, 1 cop vs 2 or 3 robbers, or 2 cops vs 2 robbers. In the lobby everyone presses E to
// pick COP or ROBBER (or leaves it to the game); the host turns the picks into a fair split when it starts.
//  - Cops: the police uniform, a player police cruiser (lights and siren while it runs, no wanted level for taking
//    it), a pistol and a shotgun. Held at the start for the robbers' head start.
//  - Robbers: an ordinary getaway car, a pistol. A seeded objective: pick up a marked package, grab the loot at a
//    store, or take a marked car; then reach the escape point. Both spots show on everyone's map.
//  - A cop who stays within 3.5 m of a slow or stopped robber for 2 s makes the arrest; a robber can also press E to
//    surrender when a cop is close. Wasted counts as out. Any robber reaching the escape point wins it for the
//    robbers; arresting every robber, or holding out until time runs out, wins it for the cops.
//  - NPC police stay off with friends. Solo: you're the robber and the regular police come once you have the goods.
// Every client checks its own state (a robber its own arrest and escape); nothing extra goes over the network.
import * as THREE from "three";
import { net, scene } from "./00-scene.js";
import { BLOCK, N, ROAD, bcen, bx0 } from "./01-city-layout.js";
import { landHeightAt } from "./02-city-build.js";
import { attachHeadlights, buildFromTraffic, car, disposeVehicle, ownCar, set_car, vehicles } from "./04-vehicles.js";
import { player, session } from "./05-player.js";
import { TTYPES } from "./07-traffic.js";
import { simNow } from "./10-damage-explosions.js";
import { addStars, law } from "./11-wanted.js";
import { COP_LOOK, buildPolice } from "./12-police.js";
import { flash } from "./14-law-loop.js";
import { WEAPONS, pl } from "./18-combat-core.js";
import { actFmt, dismountNow, registerActivity, seatNow } from "./activity.js";
import { definePlace, toWorld } from "./activity-places.js";
import { seeded } from "./interior-kit.js";
import { setLookOverride } from "./look-override.js";
import { plainBlock, roadSpot } from "./mg-npc.js";
import { NEWMAP } from "./map-mode.js";
import { nearestRoad } from "./road-net.js";
import { site } from "./world-sites.js";
import { objRun } from "./obj-run.js";   // 40.6: the objective tracker's steps

export const PVR = { head: 10, mp: 360, solo: 300, catchR: 3.5, catchY: 3, catchT: 2, slow: 2.5, surrenderR: 8, grabR: 4.5, escR: 9,
  objD: [170, 330], escD: [220, 420], soloStars: 2,
  copGuns: { pistol: [12, 60], shotgun: [6, 24] }, robGuns: { pistol: [12, 48] } };
const OBJ = [
  { k: "package", name: "THE MARKED PACKAGE", verb: "Pick up the marked package" },
  { k: "loot", name: "THE LOOT AT QUIK-STOP MART", verb: "Grab the loot at Quik-Stop Mart" },
  { k: "car", name: "THE MARKED CAR", verb: "Take the marked car" },
];
export const ROLE = { c: "COP", r: "ROBBER" };

// the split: 1v1, 1v2, 1v3 or 2v2 from the picks (cop picks first, then anyone who didn't pick), rotated by round
export function assignRoles(picks, members, params) {
  const n = members.length;
  if (n < 2) return { cops: [] };
  const want = Object.values(picks).filter((p) => p === "c").length, wantR = Object.values(picks).filter((p) => p === "r").length;
  const nc = n === 4 ? (want >= 2 ? 2 : wantR >= 3 ? 1 : 2) : 1;
  const rot = ((params && params.round) || 0) % n, order = members.slice(rot).concat(members.slice(0, rot));
  const rank = (id) => (picks[id] === "c" ? 0 : picks[id] === "r" ? 2 : 1);
  const cops = order.slice().sort((a, b) => rank(a) - rank(b)).slice(0, nc);
  return { cops };
}

// a road spot on an ordinary block, seeded, between lo and hi metres from (x, z) (and away from avoid)
export function pickSpot(rnd, x, z, lo, hi, avoid) {
  let best = null, bs = -1e9;
  for (let k = 0; k < 60; k++) {
    const bi = (rnd() * N) | 0, bj = (rnd() * N) | 0;
    if (!plainBlock(bi, bj)) continue;
    const [sx, sz] = roadSpot(bcen(bi) + (rnd() - 0.5) * BLOCK * 0.6, bcen(bj) + (rnd() - 0.5) * BLOCK * 0.6);
    const d = Math.hypot(sx - x, sz - z), da = avoid ? Math.hypot(sx - avoid[0], sz - avoid[1]) : 1e9;
    const sc = (d >= lo && d <= hi ? 100 : -Math.min(Math.abs(d - lo), Math.abs(d - hi))) + Math.min(da, 200) * 0.1;
    if (sc > bs) { bs = sc; best = [sx, sz]; }
    if (bs >= 100 + 20) break;
  }
  return best || roadSpot(x + lo, z);
}

// a tall see-through beacon over a spot (one each, reused)
const beacons = {};
function beacon(id, col) {
  if (!beacons[id]) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 60, 18, 1, true),
      new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }));
    m.visible = false; m.renderOrder = 2; scene.add(m); beacons[id] = m;
  }
  return beacons[id];
}
const showBeacon = (id, col, P) => { const b = beacon(id, col); if (!P) { b.visible = false; return; } b.position.set(P.x, landHeightAt(P.x, P.z, 0) + 30, P.z); b.visible = true; };

const peerPos = (p) => (p.st && p.st.m === "d" && p.veh ? p.veh.pos : { x: p.x, y: p.y, z: p.z });
const peerVel = (p) => (p.st && p.st.m === "d" && p.veh ? Math.hypot(p.veh.vel.x, p.veh.vel.z) : 0);
const myPos = () => (session.mode === "drive" ? car.pos : player.pos);
const mySpeed = () => (session.mode === "drive" ? Math.hypot(car.vel.x, car.vel.z) : Math.hypot(player.vel.x, player.vel.z));
function giveGuns(L) {
  for (const w of WEAPONS) { const iv = pl.inv[w.id]; if (!iv || w.id === "fists") continue; const g = L[w.id]; iv.owned = !!g; if (g) { iv.mag = g[0]; iv.res = g[1]; } }
}
function spawnCar(v, x, z, h) {
  v.pos.set(x, landHeightAt(x, z, 0.5), z); v.heading = h; v.vel.set(0, 0, 0); v.vy = 0; v.airborne = false; v.lastGH = v.pos.y;
  v.group.position.copy(v.pos); v.group.rotation.set(0, h, 0);
  if (!vehicles.includes(v)) vehicles.push(v);
  return v;
}
function lights(v, on) {
  if (!v || !v.lbR) return;
  const ph = Math.sin(simNow * 13 + (v.ai ? v.ai.phase : 0)) > 0;
  v.lbR.color.setHex(0xff2030).multiplyScalar(on && ph ? 3.2 : 0.35);
  v.lbB.color.setHex(0x2060ff).multiplyScalar(on && !ph ? 3.2 : 0.35);
}

// 40.6: the tracker's steps by role. Robbers: the seeded goods (the marked car where it is), then the escape point.
// Cops: held for the head start, then the arrests (how many are down); the goods and the escape point as markers.
function pvrSteps(ctx) {
  const D = ctx && ctx.data;
  if (!D || !D.role) return [{ text: "Grab the goods, then escape" }];
  const xz = (P) => () => (P ? [P.x, P.z] : null);
  if (D.role === "cop") return [{ id: "wait", text: "Wait: the robbers get a head start" }, { id: "arrest", text: "Arrest every robber", kind: "kill", count: D.robbers.length }];
  const o = OBJ[D.obj];
  return [{ id: "goods", text: o.verb, kind: o.k === "car" ? "steal" : "collect", at: o.k === "car" ? () => (D.marked ? [D.marked.pos.x, D.marked.pos.z] : null) : xz(D.objP) },
    { id: "escape", text: o.k === "car" ? "Drive it to the escape point" : "Reach the escape point", kind: "escape", at: xz(D.escP) }];
}
function pvrObj(ctx, left) {
  const T = objRun(ctx, "pvr"), D = ctx.data;
  if (!T.on) return;
  if (D.role === "cop") { T.step(ctx.t < PVR.head ? 0 : 1); T.progress(D.robbers.length - left, D.robbers.length); }
  else T.step(D.got ? 1 : 0);
  const showObj = D.role === "cop" || !D.got;
  T.marks(showObj ? "oe" : "e", () => [...(showObj ? [{ at: [D.objP.x, D.objP.z], kind: "pickup", label: OBJ[D.obj].k === "car" ? "CAR" : "GOODS" }] : []),
    { at: [D.escP.x, D.escP.z], kind: "escape", label: "ESCAPE" }]);
}

export let PVR_DEF = null;
export function registerPvr() {
  // the start: the street on the east side of the precinct (stage 27 can move it here)
  // (new map, stage 28 fix: the old grid's spot lies in Mirror Lake there; take the street in front of the new precinct)
  definePlace({ id: "pvr", name: "PRECINCT STREET", at: () => {
    if (!NEWMAP) return [bx0(3) - ROAD / 2, bcen(4)];
    const S = site("precinct"), q = nearestRoad(S.x, S.z - 23, 40);
    return q ? [q.x, q.z] : [S.x, S.z - 23];
  }, h: 0, r: 7, col: "#4a8dff" });

  PVR_DEF = registerActivity({
    id: "pvr", name: "POLICE VS ROBBERS", col: "#4a8dff", min: 1, max: 4, solo: true, scoreLabel: "TIME", lowWins: true,
    blurb: "Cops chase, robbers grab the goods and run.",
    objectives: pvrSteps,
    roles: ["c", "r"], roleNames: ROLE, lobbyAssign: assignRoles,
    duration: (ctx) => (ctx.solo ? PVR.solo : PVR.mp),
    noPolice: (ctx) => !ctx.solo, noCheats: true, noWeapons: false, noPvp: false, restore: true,
    rules(ctx) {
      const D = ctx.data, o = OBJ[D.obj || 0];
      if (ctx.solo) return ["You're the robber: " + o.verb.toLowerCase() + ", then reach the escape point.", "The police come once you have it. Busted or wasted loses.", `${actFmt(PVR.solo)} on the clock.`];
      return D.role === "cop"
        ? [`You're a COP (${D.cops.length} vs ${D.robbers.length}). The robbers get a ${PVR.head} s head start.`, `Stay within ${PVR.catchR} m of a stopped robber for ${PVR.catchT} s to arrest them.`, `Arrest them all or hold out ${actFmt(PVR.mp)}. Both spots are on your map.`]
        : [`You're a ROBBER: ${o.verb.toLowerCase()}, then reach the escape point.`, `Any robber who escapes wins it. Press E near a cop to surrender.`, `Cops arrest you if they pin you for ${PVR.catchT} s. ${actFmt(PVR.mp)} on the clock.`];
    },
    nextParams: (prm) => ({ round: ((prm && prm.round) || 0) + 1 }),
    setup(ctx) {
      const D = ctx.data, P = ctx.place, rnd = seeded(((ctx.seed || 1) % 2147483646) + 1);
      D.cops = ctx.solo ? [] : (ctx.params && ctx.params.cops) || [ctx.members[0]];
      D.robbers = ctx.members.filter((id) => !D.cops.includes(id));
      D.role = D.cops.includes(ctx.me) ? "cop" : "robber";
      D.obj = (rnd() * OBJ.length) | 0;
      const [ox, oz] = pickSpot(rnd, P.x, P.z, PVR.objD[0], PVR.objD[1], null);
      const [ex, ez] = pickSpot(rnd, ox, oz, PVR.escD[0], PVR.escD[1], [P.x, P.z]);
      D.objP = { x: ox, z: oz }; D.escP = { x: ex, z: ez };
      D.got = false; D.pinT = 0; D.outSeen = {}; D.vehs = [];
      // my vehicle at my slot: cops behind the line, robbers ahead
      const ci = D.cops.indexOf(ctx.me), ri = D.robbers.indexOf(ctx.me);
      const [lx, lz] = D.role === "cop" ? [ci % 2 ? 2.6 : -2.6, -8 - ci * 7] : [ri % 2 ? 2.6 : -2.6, 10 + ri * 7];
      const [sx, sz] = toWorld(P, lx, lz);
      let v;
      if (D.role === "cop") {
        v = buildPolice(); v.playerCar = true; if (v.ai) v.ai.active = false;
        setLookOverride({ top: COP_LOOK.top, bot: COP_LOOK.bot, jacket: COP_LOOK.top, hat: "cap", hatCol: 0x1a2236, topType: "tee", botType: "pants" });
        giveGuns(PVR.copGuns);
      } else {
        const ty = TTYPES.find((t) => t.name === ["sedan", "suv", "super"][(rnd() * 3) | 0]) || TTYPES[0];
        v = buildFromTraffic(ty, [0x2b2f36, 0x6b1d1d, 0x1d3b6b, 0xc9c9c9][(ri + D.obj) % 4]);
        giveGuns(PVR.robGuns);
      }
      v.pvrCar = true;
      D.vehs.push(spawnCar(v, sx, sz, P.h)); D.myCar = v;
      seatNow(v);
      // the marked car (robbers take it to the escape point); each robber's own copy, next to the objective
      if (D.role === "robber" && D.obj === 2) {
        const ty = TTYPES.find((t) => t.name === "super") || TTYPES[0];
        const mc = buildFromTraffic(ty, 0xffc21a); mc.pvrCar = true; mc.pvrMarked = true;
        D.vehs.push(spawnCar(mc, ox + (ri % 2 ? 3 : -3), oz + ri * 6, 0)); D.marked = mc;
      }
      flash(ctx.solo ? "POLICE VS ROBBERS · SOLO HEIST" : D.role === "cop" ? "YOU'RE A COP" : "YOU'RE A ROBBER", "#4a8dff", 2.4);
    },
    stepCount(dt, ctx) { const D = ctx.data; if (D.myCar && car === D.myCar) { car.vel.set(0, 0, 0); } lights(D.role === "cop" ? D.myCar : null, true); },
    onGo(ctx) {
      const D = ctx.data;
      if (D.role === "cop") { const p = myPos(); D.pin = { x: p.x, z: p.z }; }
    },
    step(dt, ctx) {
      const D = ctx.data, t = ctx.t, me = myPos();
      showBeacon("obj", 0xffc21a, D.role === "cop" || !D.got ? D.objP : null);
      showBeacon("esc", 0x4cff7a, D.escP);
      if (D.role === "cop") lights(D.myCar, true);
      for (const q of ctx.peers()) if (q.p && q.p.veh && D.cops.includes(q.id)) lights(q.p.veh, true);   // a friend cop's cruiser flashes too
      const robbersLeft = () => D.robbers.filter((id) => {
        if (id === ctx.me) return ctx.done !== 2;
        const q = ctx.peers().find((r) => r.id === id);
        return q && !q.gone && q.done !== 2;
      }).length;
      // capture notices, for everyone
      for (const q of ctx.peers()) if (D.robbers.includes(q.id) && (q.done === 2 || q.gone) && !D.outSeen[q.id]) { D.outSeen[q.id] = 1; flash(`${q.name} ${q.gone ? "LEFT" : q.extra === "SURRENDERED" ? "SURRENDERED" : q.extra === "WASTED" ? "WAS WASTED" : "WAS ARRESTED"}`, "#4a8dff", 2.4); }
      const escaped = ctx.peers().find((q) => D.robbers.includes(q.id) && q.done === 1);
      pvrObj(ctx, robbersLeft());   // 40.6
      if (D.role === "cop") {
        if (escaped) { ctx.lose("GOT AWAY"); flash(`${escaped.name} GOT AWAY`, "#ff6b5c", 2.4); return; }
        if (!robbersLeft()) { ctx.finish(t); flash("EVERY ROBBER IS DOWN", "#9fe870", 2.4); return; }
        if (ctx.left <= 0) { ctx.finish(t); return; }
        if (t < PVR.head && D.pin) {   // held while the robbers get away
          if (session.mode === "drive") { car.pos.x = D.pin.x; car.pos.z = D.pin.z; car.vel.set(0, 0, 0); car.group.position.copy(car.pos); }
          else { player.pos.x = D.pin.x; player.pos.z = D.pin.z; player.vel.set(0, 0, 0); }
          ctx.hud(`COP · WAIT · the chase starts in ${Math.ceil(PVR.head - t)}s · ${robbersLeft()} robber${robbersLeft() === 1 ? "" : "s"} left`);
          return;
        }
        ctx.hud(`COP · ${robbersLeft()} robber${robbersLeft() === 1 ? "" : "s"} left · escape point ${Math.round(Math.hypot(D.escP.x - me.x, D.escP.z - me.z))} m`);
        return;
      }
      // robber
      if (escaped && !ctx.solo) { ctx.finish(t); flash(`${escaped.name} GOT AWAY · YOU WIN`, "#9fe870", 2.4); return; }
      if (ctx.left <= 0) { ctx.lose("TIME UP"); return; }
      if (!ctx.solo && !ctx.peers().some((q) => D.cops.includes(q.id) && !q.gone)) { ctx.finish(t); flash("THE COPS LEFT", "#9fe870", 2.4); return; }
      // arrest: a cop close to me while I'm slow
      let near = 1e9;
      for (const q of ctx.peers()) {
        if (!q.p || q.gone || !D.cops.includes(q.id)) continue;
        const h = peerPos(q.p);
        if (Math.abs((h.y || 0) - me.y) < PVR.catchY + 2) near = Math.min(near, Math.hypot(h.x - me.x, h.z - me.z));
      }
      D.nearCop = near;
      if (near < PVR.catchR && mySpeed() < PVR.slow) D.pinT += dt; else D.pinT = Math.max(0, D.pinT - dt * 2);
      if (D.pinT >= PVR.catchT) { ctx.lose("ARRESTED"); flash("ARRESTED", "#ff6b5c", 2.4); return; }
      const o = OBJ[D.obj];
      if (!D.got) {
        const dd = Math.hypot(D.objP.x - me.x, D.objP.z - me.z);
        const inMarked = D.marked && car === D.marked && session.mode === "drive";
        if (o.k === "car" ? inMarked : dd < PVR.grabR + (session.mode === "drive" ? 2 : 0)) {
          D.got = true; flash(o.k === "car" ? "GOT THE CAR · NOW ESCAPE" : "GOT IT · NOW ESCAPE", "#ffc21a", 2.4);
          if (ctx.solo && law.stars < PVR.soloStars) addStars(PVR.soloStars - law.stars);
        }
        ctx.hud(`ROBBER · ${o.verb} · ${Math.round(dd)} m${D.pinT > 0 ? ` · <b>COP ON YOU ${(PVR.catchT - D.pinT).toFixed(1)}s</b>` : ""}`);
        return;
      }
      if (ctx.solo && law.stars < PVR.soloStars) addStars(PVR.soloStars - law.stars);   // no shaking them off before the escape
      const de = Math.hypot(D.escP.x - me.x, D.escP.z - me.z);
      if (de < PVR.escR) {
        if (o.k === "car" && !(car === D.marked && session.mode === "drive")) ctx.hud("ROBBER · bring the marked car into the escape point");
        else { ctx.finish(t); if (ctx.solo) { law.stars = 0; law.heat = 0; } flash("ESCAPED", "#9fe870", 2.4); return; }
      }
      const rl = robbersLeft();
      ctx.hud(`ROBBER · escape point ${Math.round(de)} m${ctx.solo ? "" : ` · ${rl} robber${rl === 1 ? "" : "s"} left`}${D.pinT > 0 ? ` · <b>COP ON YOU ${(PVR.catchT - D.pinT).toFixed(1)}s</b>` : near < PVR.surrenderR ? " · E surrender" : ""}`);
    },
    onUse(ctx) {   // E: a robber gives up when a cop is close
      const D = ctx.data;
      if (D.role !== "robber" || ctx.solo || !(D.nearCop < PVR.surrenderR)) return false;
      ctx.lose("SURRENDERED"); flash("YOU SURRENDERED", "#ffd38a", 2.2);
      return true;
    },
    drawMini(g, fx, fz, MS, zoom, R, ctx) {
      const D = ctx.data;
      const pin = (P, col) => {
        if (!P) return;
        let dx = (fx - P.x) * MS, dy = (fz - P.z) * MS;
        const L = Math.hypot(dx, dy);
        if (L > R) { dx *= R / L; dy *= R / L; }
        g.fillStyle = col; g.strokeStyle = "#15151c"; g.lineWidth = 1.5 / zoom;
        g.beginPath(); g.arc(dx, dy, 5 / zoom, 0, Math.PI * 2); g.fill(); g.stroke();
      };
      if (!D.got || D.role === "cop") pin(D.objP, "#ffc21a");
      pin(D.escP, "#4cff7a");
    },
    drawBig(dot, label, ring, ctx) {
      const D = ctx.data;
      if (D.objP) { ring(D.objP.x, D.objP.z, 12, "#ffc21a"); label(OBJ[D.obj].name, D.objP.x, D.objP.z, "#ffc21a", -14); }
      if (D.escP) { ring(D.escP.x, D.escP.z, 14, "#4cff7a"); label("ESCAPE POINT", D.escP.x, D.escP.z, "#4cff7a", -14); }
    },
    // team result: the robbers win if any robber escaped; the cops win otherwise
    result(ctx, rows) {
      const D = ctx.data;
      if (ctx.solo) return ctx.done === 1;
      const robWon = rows.some((r) => D.robbers.includes(r.id) && r.done === 1);
      return D.role === "robber" ? robWon : !robWon;
    },
    winText: "YOUR TEAM WINS",
    cleanup(ctx) {
      const D = ctx.data;
      setLookOverride(null);
      showBeacon("obj", 0, null); showBeacon("esc", 0, null);
      for (const v of D.vehs || []) {
        if (car === v) {
          if (session.mode === "drive") dismountNow(v.pos.x, v.pos.z, v.heading);
          set_car(ownCar); attachHeadlights(ownCar);
        }
        disposeVehicle(v);
      }
      D.vehs = [];
    },
  });
}
