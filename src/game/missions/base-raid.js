// Online plan 38.4 (co-op R67): the MILITARY BASE RAID (data/rescues.js BASE). One real job from the gang boss (Rep 4, a
// crew of 2-4), run as an activity of the same id at the meeting spot by the docks, so the 37.5 minigame bridge reserves
// it, invites the crew by account name and pays once through the server when the run is won. Guests (and a signed-in
// player alone) play it for fun: no pay.
//
// The base is the Guard's TANK YARD at the docks (tank-yard.js: the fenced pad, the three bays, tank.js tanks).
//  1. Soldiers hold the yard (3, +1 per extra crew member, at most 6), at the gates and by the bays. They see you within
//     22 m (or one of them gets hurt): the alarm, 3 stars for whoever is near, and they open fire.
//  2. Take a tank (any of the yard's: get in like any vehicle; if the bays are empty one is brought up). Whoever drives it
//     gets 5 stars: the army comes after it (army-response.js sends its own tank at five stars).
//  3. The drop-off on your GPS: the tank there and the whole crew with it (everyone still in the job within 40 m). Won:
//     the buyer's people take it, the stars go. Pay: the fee + the tank's condition (data/rescues.js tankLoot, every 20%
//     of its health one $5,000 step), server-capped.
//  Lost: nobody in a working tank for 45 s after it was taken, time up, the leader down. Leaving fails it.
//
// Online: the leader's game owns the job (hostNet: the alarm, who has the tank, the soldiers); each player reports
// [inside (0), stars, in a tank, the tank's health] as their extra, which is how the host knows who drives it and in
// what shape. Every game has its own yard: any crew member in any tank counts.
import { car } from "../04-vehicles.js";
import { session } from "../05-player.js";
import { pedGround } from "../08-peds.js";
import { law } from "../11-wanted.js";
import { flash } from "../14-law-loop.js";
import { actCur, actFmt, onActivityTick, registerActivity } from "../activity.js";
import { definePlace, place } from "../activity-places.js";
import { NEWMAP } from "../map-mode.js";
import { openDry } from "../mg-bounty.js";
import { tickSquad } from "../mg-npc.js";
import { YARD, fillBay } from "../tank-yard.js";
import { BASE, RESCUE, tankLoot } from "./data/rescues.js";
import {
  LOOKS, adoptPosts, bar, beacon, clearStars, crewOf, endGuards, enemyNet, friendEnemies, guardsLeft, mgHurt, myPos, openNear, paidRun, postSquad,
  report, sharedOf, siteXZ, stamp, usd,
} from "./rescue.js";
import { jobMarks, jobStep, xz } from "./job-steps.js";
import { crewDown, hostCopy } from "./crew-run.js";   // crew-mg: a crew job fails only when the whole crew is down; the hand-over

export const BR = {
  col: "#8fb35a", startR: 2.6, zoneR: 40, range: 34, acc: 0.34, shot: [0.8, 1.3], lostTank: 45,
  posts: [[-6.5, 17], [6.5, 17], [17, -6.5], [17, 6.5], [-9, -13], [9, -13]],
};

// ---------------------------------------------------------------- the places
let spots = null;
export function baseSpots() {
  if (spots) return spots;
  if (!NEWMAP) return null;
  const y = siteXZ(BASE.site);
  if (!y) return null;
  const meet = openNear(BASE.meet, 2.2, 6, 30), drop = openNear(BASE.drop, 4, 3, 16);
  if (!meet || !drop) return null;
  const posts = BR.posts.map(([dx, dz]) => {
    for (let r = 0; r < 6; r += 0.5) for (let a = 0; a < 6.28; a += 0.8) { const x = y[0] + dx + Math.cos(a) * r, z = y[1] + dz + Math.sin(a) * r; if (openDry(x, z, 0.5)) return { x, z, h: Math.atan2(dx, dz) }; }
    return { x: y[0] + dx, z: y[1] + dz, h: Math.atan2(dx, dz) };
  });
  spots = { yard: { x: y[0], z: y[1] }, meet, drop, posts };
  return spots;
}

// ---------------------------------------------------------------- the run (the host's game owns it)
function alarm(S, why) {
  if (S.al) return;
  S.al = 1;
  flash(why === "hurt" ? "A SOLDIER IS DOWN · THE YARD IS ON ALERT" : "SPOTTED · THE YARD IS ON ALERT", "#ff6b5c", 2.2);
}
function hostTick(ctx, dt) {
  const D = ctx.data, S = D.S, B = D.B;
  if (!S || S.won || S.lost) return;
  D.t += dt;
  if (D.sq) tickSquad(D.sq, dt);
  if (crewDown(ctx)) { S.lost = 1; S.why = "down"; return; }
  S.gl = guardsLeft(D.sq);
  // no tank left in the bays (taken earlier, still refilling): one is brought up
  if (!S.took && !D.brought && D.t > 2 && YARD && YARD.bays && !YARD.bays.some((b) => b.v && !b.v.wreck)) {
    D.brought = true;
    try { fillBay(YARD.bays[0], 0); } catch { /* the yard isn't built here */ }
  }
  const crew = crewOf(ctx), driver = crew.find((c) => c.alive && c.tank);
  if (driver && !S.took) { S.took = 1; alarm(S, "tank"); flash(`${driver.me ? "YOU HAVE" : driver.name + " HAS"} A TANK · THE ARMY IS COMING`, "#ffb347", 2.4); }
  S.drv = driver ? driver.id : "";
  if (S.took) {
    D.noTank = driver ? 0 : (D.noTank || 0) + dt;
    if (D.noTank > BR.lostTank) { S.lost = 1; S.why = "tank"; flash("YOU LOST THE TANK", "#ff6b5c", 2.4); return; }
  }
  if (!S.took) S.st = S.al ? "alarm" : "in";
  else S.st = "drop";
  if (driver && Math.hypot(driver.x - B.drop.x, driver.z - B.drop.z) < BASE.dropR) {
    const out = crew.filter((c) => c.alive && !(Number.isFinite(c.x) && Math.hypot(c.x - B.drop.x, c.z - B.drop.z) < BASE.crewR));
    S.wait = out.length;
    if (!out.length) {
      S.won = 1; S.st = "won"; S.loot = tankLoot(driver.thp); S.hp = Math.round(driver.thp);
      flash(`TANK DELIVERED · ${usd(S.loot)} FOR ITS CONDITION`, "#9fe870", 2.6);
    }
  } else S.wait = 0;
}

// ---------------------------------------------------------------- per frame, everyone
function step(dt, ctx) {
  const D = ctx.data, B = D.B, sh = sharedOf(ctx);
  if (!sh) { if (!ctx.owner && ctx.t > 6) ctx.lose("HOST LEFT"); ctx.hud("waiting for the leader"); return; }
  if (sh.lost) { flash(sh.why === "tank" ? "YOU LOST THE TANK · THE JOB'S OFF" : "THE JOB'S OFF", "#ff6b5c", 2.2); ctx.lose(sh.why === "tank" ? "LOST THE TANK" : "JOB OFF"); return; }
  const mp = myPos();
  if (sh.won) {   // the buyer's people take it from here: the crew at the drop-off lose their stars
    if (!D.cleared && Math.hypot(mp.x - B.drop.x, mp.z - B.drop.z) < BASE.crewR) { D.cleared = 1; clearStars(); }
    ctx.setScore(sh.loot); ctx.finish(sh.loot); return;
  }
  const inTank = session.mode === "drive" && car && car.isTank && !car.wreck;
  if (sh.al) stamp(D, BASE.alarmStars, Math.hypot(mp.x - B.yard.x, mp.z - B.yard.z) < RESCUE.starR);
  if (sh.took && inTank) stamp(D, BASE.tankStars, true);
  brTrack(ctx, sh, mp);   // 40.6: the tracker (the yard, a tank, the drop-off: the yellow route)
  if (sh.took) beacon(B.drop, BR.col); else beacon(null);
  report(ctx);
  ctx.setScore(sh.took ? 1 : 0);
  ctx.hud(hudLine(ctx, sh, inTank));
}
// 40.6: the tracker: into the yard, take a tank (the yard's tanks marked), drive it to the drop-off, the crew with it
const yardTanks = () => (YARD && YARD.bays ? YARD.bays.filter((b) => b.v && !b.v.wreck).map((b) => b.v) : []);
function brSteps(ctx) {
  const B = (ctx && ctx.data.B) || baseSpots();
  if (!B) return [{ text: "Steal a tank from the yard" }];
  return [
    { id: "yard", text: "Get into the tank yard", at: xz(B.yard) },
    { id: "tank", text: "Take a tank", at: () => { const t = yardTanks(), mp = myPos(); let best = null, bd = Infinity; for (const v of t) { const d = Math.hypot(v.pos.x - mp.x, v.pos.z - mp.z); if (d < bd) { bd = d; best = [v.pos.x, v.pos.z]; } } return best || xz(B.yard); }, kind: "steal" },
    { id: "drop", text: "Drive the tank to the drop-off", at: xz(B.drop), kind: "deliver" },
    { id: "crew", text: `The whole crew to the drop-off`, at: xz(B.drop), kind: "go" },
  ];
}
function brTrack(ctx, sh, mp) {
  const B = ctx.data.B, inYard = Math.hypot(mp.x - B.yard.x, mp.z - B.yard.z) < BR.zoneR * 0.75;
  const k = !sh.took ? (inYard || sh.al ? 1 : 0) : sh.wait ? 3 : 2;
  jobStep(ctx, k);
  const tanks = k <= 1 ? yardTanks() : [];
  jobMarks(ctx, `${k}|${tanks.length}`, () => (k <= 1 ? tanks.map((v) => ({ at: () => [v.pos.x, v.pos.z], kind: "pickup", label: "Tank" })) : [{ at: xz(B.drop), kind: "dropoff", label: "Drop-off" }]));
}
function hudLine(ctx, sh, inTank) {
  const D = ctx.data, B = D.B, parts = [], mp = myPos();
  if (sh.st === "in") parts.push(`<b>GET INTO THE YARD AND TAKE A TANK</b> · ${Math.round(Math.hypot(mp.x - B.yard.x, mp.z - B.yard.z))} m · soldiers ${sh.gl ?? "?"} (they see you within ${BASE.spotR} m)`);
  else if (sh.st === "alarm") parts.push(`<b style="color:#ff6b5c">ALERT</b> · <b>TAKE A TANK</b> · soldiers ${sh.gl ?? "?"}`);
  else if (sh.st === "drop") {
    const d = Math.round(Math.hypot(mp.x - B.drop.x, mp.z - B.drop.z));
    parts.push(inTank ? `<b>THE TANK TO THE DROP-OFF</b> · ${d} m · condition ${Math.round(car.health)}% (pays ${usd(tankLoot(car.health))})` : `<b>TO THE DROP-OFF WITH THE TANK</b> · ${d} m`);
    if (sh.wait) parts.push(`waiting for ${sh.wait} of the crew (within ${BASE.crewR} m)`);
    if (!sh.drv) parts.push(`<b style="color:#ffb347">NOBODY'S IN THE TANK</b>`);
  }
  if ((law.stars | 0) >= 5) parts.push("<span style=\"color:#ff6b5c\">the army is on you</span>");
  if (!paidRun(ctx)) parts.push("<span style=\"color:#aaa\">pays with a crew of 2-4 signed in</span>");
  const tl = ctx.left;
  return `BASE RAID${Number.isFinite(tl) ? ` · ${actFmt(Math.max(0, tl))} left` : ""}<br>${parts.join(" · ")}${inTank ? ` ${bar(car.health / 100, "#8fb35a")}` : ""}`;
}

// ---------------------------------------------------------------- the activity
let registered = false;
export const BASE_DEFS = [];
export function register() {
  if (registered) return;
  registered = true;
  if (!NEWMAP) return;
  definePlace({ id: BASE.id, name: "BASE RAID (TANK YARD)", r: BR.startR, col: BR.col, at: () => { const s = baseSpots(); return s ? [s.meet.x, s.meet.z] : [BASE.meet[0], BASE.meet[1]]; } });
  BASE_DEFS.push(registerActivity({
    id: BASE.id, name: "BASE RAID", col: BR.col, min: 1, max: 4, solo: true,
    blurb: "Steal a tank from the Guard's yard and get it to Dez's buyer.",
    noPolice: false, noCheats: true, noWeapons: false, noPvp: true, restore: false,
    duration: BASE.maxTime - 60, scoreLabel: "TANK", lowWins: false, trackDepartures: true,
    rules: () => [
      `Soldiers hold the tank yard. They see you within ${BASE.spotR} m (or one gets hurt): the alarm, and they open fire.`,
      "Take a tank from the bays (get in like any vehicle). Whoever drives it gets the army after them (5 stars).",
      `The drop-off on your GPS: the tank there and the whole crew with it (within ${BASE.crewR} m).`,
      "The better shape the tank is in, the more it pays ($5,000 for every 20% of its health).",
      "Pays with a crew of 2-4 signed in.",
    ],
    canStart: () => (baseSpots() ? "" : "THE TANK YARD ISN'T ON THIS MAP"),
    objectives: (ctx) => brSteps(ctx),   // 40.6
    setup(ctx) {
      const D = ctx.data;
      D.B = baseSpots(); D.t = 0; D.stamped = 0; D.noTank = 0; D.brought = false; D.cleared = 0; D.in = 0;
      if (ctx.owner) D.S = { st: "in", al: 0, took: 0, drv: "", gl: null, wait: 0, won: 0, lost: 0, loot: 0, hp: 0, why: "" };
      flash("BASE RAID", BR.col, 2);
    },
    onGo(ctx) {
      const D = ctx.data;
      if (!ctx.owner || !D.S) return;
      const n = Math.min(BASE.soldiersMax, D.B.posts.length, BASE.soldiers + Math.max(0, ctx.members.length - 1));
      postSquad(ctx, { posts: D.B.posts.map((p) => ({ ...p, y: pedGround(p.x, p.z) })), n, ...soldiers(ctx) });
      D.S.gl = guardsLeft(D.sq);
    },
    // crew-mg2: the leader's game left the run: this game hosts the raid from the old host's last state (the alarm, the
    // tank taken, who drives it); the soldiers still standing stay where they stood. A tank that left with the leader
    // is gone: the crew has the usual time to take another from the yard.
    adoptHost(ctx, last) {
      const D = ctx.data, S = hostCopy(last);
      if (!S || !D.B) return;
      D.t = ctx.t; D.noTank = 0; D.brought = true; S.why = S.why || "";
      D.S = S;
      endGuards(D);
      S.gl = adoptPosts(ctx, last.e, 0, soldiers(ctx));
    },
    yieldHost(ctx) { endGuards(ctx.data); },
    step: (dt, ctx) => step(dt, ctx),
    hostNet(ctx) {
      const D = ctx.data, S = D.S;
      if (!S) return null;
      return { st: S.st, al: S.al, took: S.took, drv: S.drv, gl: S.gl, wait: S.wait, won: S.won, lost: S.lost, why: S.why, loot: S.loot, hp: S.hp, e: enemyNet(D) };
    },
    onDirect(m, ctx) { if (!m.rs && m.k === "mg") mgHurt(m); },
    result: (ctx) => ctx.done === 1 && !!(sharedOf(ctx) && sharedOf(ctx).won),
    missionLoot: (ctx) => { const S = ctx.data.S; return S && S.won ? S.loot : 0; },
    winText: "TANK DELIVERED",
    resultSummary: (ctx) => { const sh = sharedOf(ctx); return sh && sh.won ? `tank at ${sh.hp}% · ${usd(sh.loot)}` : ""; },
    onEnd(ctx) { tidy(ctx); },
    cleanup(ctx) { tidy(ctx); },
  }));
  onActivityTick((dt, now, myDef, myPhase) => {
    const c = actCur();
    if (!c || !BASE_DEFS.includes(myDef) || !c.ctx) return;
    if (c.ctx.owner && myPhase === "run") hostTick(c.ctx, dt);
  });
  friendEnemies(BASE_DEFS);
}
// the soldiers' squad options (postSquad)
function soldiers(ctx) {
  const D = ctx.data;
  return { name: "soldier", look: LOOKS.army, zone: (t) => Math.hypot(t.x - D.B.yard.x, t.z - D.B.yard.z) < BR.zoneR, armed: () => !!(D.S && D.S.al), spot: BASE.spotR,
    onAlarm: (why) => { if (D.S) alarm(D.S, why); }, range: BR.range, acc: BR.acc, shot: BR.shot };
}
function tidy(ctx) {
  const D = ctx.data;
  endGuards(D);
  beacon(null);
}
export const basePlace = (id) => place(id);
// for the checks
export const __test = { alarm, BR };
