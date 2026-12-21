// Stage 22.2: MANHUNT (built on the activity manager, activity.js).
// With friends (2 to 4): one player is the fugitive, everyone else hunts. The fugitive gets a 20 s head start
// (hunters are held at the start), then the hunters get a rough location every 30 s: a circle on the minimap and
// the map around where the fugitive was, never the exact spot. The fugitive's dot and name tag are hidden from
// hunters. A hunter who gets within 4 m catches them. Survive 5 minutes to win. Roles rotate each round.
// Weapons and police are off, so it's a chase, not a shoot-out.
// Solo: you're the fugitive and the police hunt you: your wanted level climbs from 2 to 4 stars and never clears.
// Hold out for 3 minutes; busted or wasted is a loss.
import { ZONE_NAMES, zoneAt } from "./01-city-layout.js";
import { site } from "./world-sites.js";
import { net } from "./00-scene.js";
import { car } from "./04-vehicles.js";
import { player, session } from "./05-player.js";
import { addStars, law } from "./11-wanted.js";
import { simNow } from "./10-damage-explosions.js";
import { flash } from "./14-law-loop.js";
import { actFmt, registerActivity } from "./activity.js";
import { definePlace } from "./activity-places.js";
import { objRun } from "./obj-run.js";   // 40.6: the objective tracker's steps

export const MH = { head: 20, ping: 30, pingR: 70, pingOff: 45, catchR: 4, catchY: 3, mp: 300, solo: 180, stars: [[0, 2], [60, 3], [120, 4]] };

export let MANHUNT = null;
export function registerManhunt() {
// the start: Central Plaza, the middle of the city (stage 27 can move it here)
definePlace({ id: "manhunt", name: "CENTRAL PLAZA", at: () => [site("plaza").x, site("plaza").z + 9], h: 0, r: 7, col: "#ff6a4a" });

// the same pseudo-random offset on every hunter's screen (seeded by the round and the ping number)
function pingOffset(seed, k) {
  let x = (seed * 9301 + k * 49297 + 233280) % 233280;
  const a = (x / 233280) * Math.PI * 2;
  x = (x * 9301 + 49297) % 233280;
  const r = Math.sqrt(x / 233280) * MH.pingOff;
  return [Math.cos(a) * r, Math.sin(a) * r];
}
const peerPos = (p) => (p.st && p.st.m === "d" && p.veh ? p.veh.pos : { x: p.x, y: p.y, z: p.z });
const myPos = () => (session.mode === "drive" ? car.pos : player.pos);

// 40.6: the tracker's steps by role: solo (the stars climb), the fugitive (head start, then stay free), a hunter
// (held, then the last sighting's circle as the target)
function mhSteps(ctx) {
  const D = ctx && ctx.data;
  if (!D || ctx.solo) return [{ id: "run", text: "Get away: the police are coming", kind: "escape" }, { id: "s3", text: "Hold out at 3 stars", kind: "survive" }, { id: "s4", text: "Hold out at 4 stars", kind: "survive" }];
  if (D.role === "fugitive") return [{ id: "head", text: "Head start: get away", kind: "escape" }, { id: "free", text: "Stay free until time runs out", kind: "survive" }];
  return [{ id: "wait", text: "Wait while the fugitive runs" }, { id: "hunt", text: "Search where they were last seen", kind: "kill", at: () => (D.ping ? [D.ping.x, D.ping.z] : null) },
    { id: "catch", text: "Get within 4 m to catch them", kind: "kill" }];
}

MANHUNT = registerActivity({
  objectives: mhSteps,
  id: "manhunt", name: "MANHUNT", col: "#ff6a4a", min: 1, max: 4, solo: true, scoreLabel: "TIME",
  blurb: "One runs, everyone else hunts.",
  duration: (ctx) => (ctx.solo ? MH.solo : MH.mp),
  noPolice: (ctx) => !ctx.solo, noWeapons: (ctx) => !ctx.solo, noCheats: true, restore: true,
  rules(ctx) {
    if (ctx.solo) return ["You're the fugitive: the police hunt you.", "Your wanted level climbs to 4 stars and never clears.", "Hold out for 3:00. Busted or wasted loses."];
    const fugName = ctx.data.fug === ctx.me ? "YOU" : (ctx.peers().find((q) => q.id === ctx.data.fug) || {}).name || "?";
    return ctx.data.role === "fugitive"
      ? [`You're the FUGITIVE. ${MH.head} s head start: get away.`, `Hunters see a rough circle every ${MH.ping} s, never your exact spot.`, "Survive 5:00. Any hunter within 4 m catches you."]
      : [`${fugName} is the fugitive. You hunt.`, `You're held here for ${MH.head} s, then a rough circle every ${MH.ping} s.`, "Get within 4 m to catch them before 5:00."];
  },
  nextParams: (prm) => ({ round: ((prm && prm.round) || 0) + 1 }),
  setup(ctx) {
    const D = ctx.data;
    D.fug = ctx.solo ? ctx.me : ctx.members[((ctx.params && ctx.params.round) || 0) % ctx.members.length];
    D.role = D.fug === ctx.me ? "fugitive" : "hunter";
    D.ping = null; D.pingK = -1; D.pin = null;
    flash(ctx.solo ? "MANHUNT · THE POLICE ARE COMING" : D.role === "fugitive" ? "YOU'RE THE FUGITIVE" : "YOU'RE A HUNTER", "#ff6a4a", 2.4);
  },
  onGo(ctx) {
    const D = ctx.data;
    if (ctx.solo) { if (law.stars < 2) addStars(2 - law.stars); return; }
    if (D.role === "hunter") { const p = myPos(); D.pin = { x: p.x, z: p.z, car: session.mode === "drive" ? car : null }; }
  },
  step(dt, ctx) {
    const D = ctx.data, t = ctx.t;
    if (ctx.solo) {
      let want = 0; for (const [at, s] of MH.stars) if (t >= at) want = s;
      if (law.stars < want) addStars(want - law.stars);
      law.lastSeen = simNow; law.hideMsg = false;   // they always know roughly where you are: no evading in a manhunt
      objRun(ctx, "manhunt").step(t >= MH.stars[2][0] ? 2 : t >= MH.stars[1][0] ? 1 : 0);   // 40.6
      if (ctx.left <= 0) { ctx.finish(MH.solo); return; }
      ctx.hud(`${law.stars} stars · hold out`);
      return;
    }
    const fugP = D.role === "hunter" ? net.peers.get(D.fug) : null;
    objRun(ctx, "manhunt").step(t < MH.head ? 0 : 1);   // 40.6
    if (D.role === "fugitive") {
      if (ctx.left <= 0) { ctx.finish(MH.mp); return; }
      if (t < MH.head) { ctx.hud(`HEAD START · ${actFmt(MH.head - t)}`); return; }
      const me = myPos();
      for (const q of ctx.peers()) {
        if (!q.p || q.gone || q.done) continue;
        const h = peerPos(q.p);
        if (Math.hypot(h.x - me.x, h.z - me.z) < MH.catchR && Math.abs((h.y || 0) - me.y) < MH.catchY) { ctx.lose("CAUGHT"); flash(`CAUGHT BY ${q.name}`, "#ff6b5c", 2.4); return; }
      }
      const live = ctx.peers().filter((q) => !q.gone && !q.done);
      if (!live.length) { ctx.finish(ctx.t); return; }   // every hunter left: you got away
      const nextPing = MH.ping - ((t - MH.head) % MH.ping);
      ctx.hud(`hunters get your rough spot in ${Math.ceil(nextPing)}s`);
      return;
    }
    // hunter
    const fq = ctx.peers().find((q) => q.id === D.fug);
    if (!fq || fq.gone) { ctx.lose("FUGITIVE LEFT"); return; }
    if (fq.done === 2) { ctx.finish(t); flash(`${fq.name} WAS CAUGHT`, "#9fe870", 2.4); return; }
    if (fq.done === 1 || ctx.left <= 0) { ctx.lose("GOT AWAY"); return; }
    if (t < MH.head) {   // held at the start while the fugitive runs
      const pin = D.pin;
      if (pin) {
        if (session.mode === "drive") { car.pos.x = pin.x; car.pos.z = pin.z; car.vel.set(0, 0, 0); car.group.position.copy(car.pos); }
        else { player.pos.x = pin.x; player.pos.z = pin.z; player.vel.set(0, 0, 0); }
      }
      ctx.hud(`WAIT · the hunt starts in ${Math.ceil(MH.head - t)}s`);
      return;
    }
    const k = Math.floor((t - MH.head) / MH.ping);
    if (k !== D.pingK && fugP) {
      D.pingK = k;
      const f = peerPos(fugP), o = pingOffset(ctx.seed, k);
      D.ping = { x: f.x + o[0], z: f.z + o[1] };
      const zn = ZONE_NAMES[zoneAt(D.ping.x, D.ping.z)] || "THE CITY";
      flash(`FUGITIVE SPOTTED NEAR ${zn}`, "#ff6a4a", 2.6);
    }
    ctx.hud(`next sighting in ${Math.ceil(MH.ping - ((t - MH.head) % MH.ping))}s`);
  },
  hidePeer: (id, ctx) => ctx.data.role === "hunter" && id === ctx.data.fug,
  drawMini(g, fx, fz, MS, zoom, R, ctx) {
    const P = ctx.data.ping;
    if (!P || ctx.data.role !== "hunter") return;
    let dx = (fx - P.x) * MS, dy = (fz - P.z) * MS;
    const L = Math.hypot(dx, dy), rr = MH.pingR * MS;
    g.fillStyle = "rgba(255,106,74,0.22)"; g.strokeStyle = "#ff6a4a"; g.lineWidth = 2 / zoom;
    if (L - rr > R) {   // far away: an arrow-dot on the rim
      dx *= R / L; dy *= R / L;
      g.beginPath(); g.arc(dx, dy, 4.5 / zoom, 0, Math.PI * 2); g.fillStyle = "#ff6a4a"; g.fill(); return;
    }
    g.beginPath(); g.arc(dx, dy, rr, 0, Math.PI * 2); g.fill(); g.stroke();
  },
  drawBig(dot, label, ring, ctx) {
    const P = ctx.data.ping;
    if (!P || ctx.data.role !== "hunter") return;
    ring(P.x, P.z, MH.pingR, "#ff6a4a"); label("LAST SEEN", P.x, P.z, "#ff6a4a", 0);
  },
  result: (ctx) => ctx.done === 1,   // the fugitive who held out, or every hunter when they're caught
  winText: "YOU WIN",
});
}
