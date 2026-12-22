// One real game client for scripts/check-guardsnet.mjs (run by it, not by hand):
//   node scripts/guards-net-client.mjs <name> <port> <room> <latencyMs> <jitterMs>
// Boots the real game headless and joins the room over a real WebSocket (with lag and jitter added both ways, in order),
// then runs the game in real time and does what the check asks on stdin (one JSON line each: stand somewhere, shoot a
// guard, say whose home is near, report what this screen has). Answers on stdout as "R <json>" lines.
import { createInterface } from "node:readline";
const RealWS = globalThis.WebSocket;
const [name, port, room, LAT, JIT] = process.argv.slice(2);
const lat = +LAT || 0, jit = +JIT || 0;
const { bootGame } = await import("./headless.mjs");
const m = await bootGame();
await m["39"].warmupAll();
globalThis.location = { protocol: "http:", host: `127.0.0.1:${port}`, href: `http://127.0.0.1:${port}/` };
globalThis.history = { replaceState() {} };
let rnd = [...name].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 2147483647 || 11;
const rand = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647);
const delay = () => lat + rand() * jit;
const wire = { out: 0, outBytes: 0, gdBytes: 0, gdN: 0 };
class LagWS {
  constructor(url) {
    this.readyState = 0; this.tOut = 0; this.tIn = 0;
    const ws = (this.ws = new RealWS(url));
    ws.onopen = () => { this.readyState = 1; this.onopen && this.onopen(); };
    ws.onclose = () => setTimeout(() => { this.readyState = 3; this.onclose && this.onclose(); }, lat + jit);
    ws.onmessage = (ev) => {
      const at = (this.tIn = Math.max(this.tIn, performance.now() + delay()));
      setTimeout(() => { this.onmessage && this.onmessage({ data: ev.data }); }, at - performance.now());
    };
  }
  send(d) {
    wire.out++; wire.outBytes += d.length;
    if (d.includes('"gd":')) { const k = d.indexOf('"gd":'); const e = d.indexOf("]]", k); if (e > k) { wire.gdBytes += e + 2 - k; wire.gdN++; } }
    const at = (this.tOut = Math.max(this.tOut, performance.now() + delay()));
    setTimeout(() => { if (this.ws.readyState === 1) this.ws.send(d); }, at - performance.now());
  }
  close() { try { this.ws.close(); } catch { /* closed */ } }
}
globalThis.WebSocket = LagWS;

const S = m["35"], P = m["05"], C = m["18"], ON = m["23"], LW = m["11"], LL = m["14"], CB = m["02"], V = m["04"];
const net = m["00"].net, SC = m["00"];
const A = await import("../src/game/activity.js");
const GLm = await import("../src/game/isles/guard-live.js");
const HL = await import("../src/game/house-guards-live.js");
const GNm = await import("../src/game/guards-net.js");
const NPC = await import("../src/game/mg-npc.js");
const PD = await import("../src/game/property-data.js");
const { RES } = await import("../src/game/dense-residential.js");
const TW = await import("../src/game/03-time-weather.js");
const await_PS = await import("../src/game/property-signs.js");
PD.resolveDoors(PD.plotsFrom(RES));
TW.set_tod(13);
// no traffic or street crowd in the way, no police
const quiet = () => { for (const t of m["07"].traffic) if (t.mode !== "off") { t.mode = "off"; if (t.group) t.group.visible = false; } LW.law.stars = 0; LW.law.heat = 0; LW.law.reports.length = 0; LL.clearPolice(); };

let hold = null, t = 0, last = performance.now(), frames = 0;
const put = (h) => {
  const me = P.player;
  if (P.session.mode !== "foot") A.dismountNow(h.x, h.z, 0);
  me.air = null; me.down = 0; me.climb = null; me.tumble = null;
  me.pos.set(h.x, h.y ?? CB.landHeightAt(h.x, h.z, 40), h.z); me.vel.set(0, 0, 0);
  me.swim = h.swim ? me.swim || { vy: 0, t: 0 } : null;
};
function tick() {
  const nowMs = performance.now(), dt = Math.min(0.05, (nowMs - last) / 1000);
  last = nowMs; t += dt; frames++;
  if (hold) put(hold);
  quiet();
  C.pl.hp = 100;
  S.step(dt, t);
}
setInterval(tick, 16);

const rnd1 = (v) => Math.round(v * 10) / 10;
function info() {
  const FR = GLm.freeRoamWatch(), R = GLm.isleResponse(), W = FR.W;
  const peds = W ? [...W.peds.entries()].map(([id, p]) => ({ id, idx: p.idx, x: rnd1(p.pos.x), z: rnd1(p.pos.z), dead: !!p.mgDead || p.mg !== W.sq, hostile: !!p.isleHostile, hp: Math.round(p.hp) })) : [];
  const G = GNm.gnGroup("kf"), HG = HL.LV.gid ? GNm.gnGroup(HL.LV.gid) : null;
  const rigs = (g) => (g && g.view ? [...g.view.rigs.entries()].map(([idx, e]) => ({ idx, x: rnd1(e.x), z: rnd1(e.z), y: rnd1(e.rig.g.position.y), down: e.proxy.state === "down" })) : []);
  const hs = HL.houseGuardState();
  const hpeds = [];
  for (const Gp of [HL.LV.out, HL.LV.ins]) if (Gp) for (const p of Gp.peds.values()) if (p.mg === Gp.sq) hpeds.push({ id: p.hgId, idx: p.idx, x: rnd1(p.pos.x), z: rnd1(p.pos.z), dead: !!p.mgDead, hostile: !!p.hgHostile });
  return {
    id: net.id, state: net.state, peers: net.peers.size, frames,
    kf: { role: FR.role, own: !!W, peds, living: W ? W.living() : 0, alarmed: W ? W.alarmed : false, alarmState: W ? W.sys.alarmState : null, mast: W ? W.mastCut : false,
      warned: FR.warned, view: FR.view ? { ...FR.view } : null, rigs: rigs(G), vehs: GNm.gnViewVehicles("kf").map((v) => ({ id: v.netId, heli: !!v.isHeli, x: rnd1(v.pos.x), z: rnd1(v.pos.z) })),
      resp: { on: R.on, boats: R.boats.length, heli: !!R.heli, leaving: R.leaving, pos: R.boats.map((v) => [rnd1(v.pos.x), rnd1(v.pos.z)]).concat(R.heli ? [[rnd1(R.heli.pos.x), rnd1(R.heli.pos.z)]] : []) } },
    house: { cur: hs.cur, role: hs.role, total: hs.total, alive: hs.alive, hostile: hs.hostile, warned: hs.warned, view: hs.view, peds: hpeds, rigs: rigs(HG), shots: hs.shots },
    squads: NPC.activeSquads(), isleResp: V.vehicles.filter((v) => v.isleResp).length,
    stats: { ...GNm.gnStats, now: performance.now() / 1000 }, wire: { ...wire },
    cost: (() => { const c = FR.cost || {}; return { own: c.ownN ? (c.own / c.ownN) * 1000 : 0, view: c.viewN ? (c.view / c.viewN) * 1000 : 0, draw: GNm.gnStats.viewN ? (GNm.gnStats.viewMs / GNm.gnStats.viewN) * 1000 : 0 }; })(),
    me: { x: rnd1(P.player.pos.x), z: rnd1(P.player.pos.z), hp: Math.round(C.pl.hp) },
    remoteTargets: SC.remoteTargets.filter((p) => p.guardNet).length, remoteVehs: SC.remoteVehs.filter((v) => v.guardNet).length,
  };
}
// a shot at a guard: mine (my game runs them) or the stand-in of another player's (the hit goes to them)
function shoot(idx, dmg) {
  let p = null;
  for (const q of SC.remoteTargets) if (q.guardNet && q.idx === idx) p = q;
  if (!p) p = m["08"].peds[idx];
  if (!p || !(p.mg || p.guardNet)) return false;
  const dx = p.pos.x - P.player.pos.x, dz = p.pos.z - P.player.pos.z, d = Math.hypot(dx, dz) || 1;
  C.hitPed(p, dmg, dx / d, dz / d, true, true);
  return true;
}
const rl = createInterface({ input: process.stdin });
rl.on("line", (line) => {
  let q;
  try { q = JSON.parse(line); } catch { return; }
  let out = { ok: true };
  try {
    if (q.cmd === "join") ON.netJoin(room, name);
    else if (q.cmd === "put") { hold = q.at ? { ...q.at } : null; if (hold) put(hold); }
    else if (q.cmd === "shoot") out.ok = shoot(q.idx, q.dmg);
    else if (q.cmd === "home") {   // whose guarded home this is (the server's directory, as this player's game would have it)
      const row = { id: q.house, owner: q.owner, mine: !!q.mine, friend: !!q.friend, name: q.house };
      HL.LV.rowsOf = () => [row];
    }
    else if (q.cmd === "nohome") HL.LV.rowsOf = () => [];
    else if (q.cmd === "spots") {   // where to stand by a guarded home: out front on the road, on the lawn, far away
      const PS = await_PS, door = PD.doorOf(q.house), line = PS.guardedLine(q.house), area = PS.guardArea(q.house);
      out.spots = {
        lawn: { x: line.x + line.fx * (line.d / 2 - 1.2) + line.fz * (line.w / 2 - 1.6), z: line.z + line.fz * (line.d / 2 - 1.2) - line.fx * (line.w / 2 - 1.6) },
        road: { x: door.x + Math.sin(door.h) * 14, z: door.z + Math.cos(door.h) * 14 },
        far: { x: area.center.x + 400, z: area.center.z + 400 }, center: area.center,
      };
    }
    else if (q.cmd === "reset") { GNm.resetGnStats(); wire.out = wire.outBytes = wire.gdBytes = wire.gdN = 0; GLm.freeRoamWatch().cost = null; }
    else if (q.cmd === "leave") ON.netLeave(true);
    else if (q.cmd === "quit") { process.stdout.write("R " + JSON.stringify({ id: q.id, ok: true }) + "\n"); process.exit(0); }
    out.info = info();
  } catch (e) { out = { ok: false, err: String(e && e.stack || e) }; }
  process.stdout.write("R " + JSON.stringify({ id: q.id, ...out }) + "\n");
});
process.stdout.write("R " + JSON.stringify({ id: "ready" }) + "\n");
