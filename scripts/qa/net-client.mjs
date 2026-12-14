// One random-play online client for scripts/qa/net-soak.mjs:
//   node scripts/qa/net-client.mjs <name> <port> <room> <latMs> <jitMs> <secs> <seed> <joinAt> <leaveAt> <stallPct>
// Boots the real game, joins over a real WebSocket with lag/jitter/stalls, plays randomly with the real controls,
// and logs its own position and what it draws for each friend 4x a second. One RESULT JSON line at the end.
const RealWS = globalThis.WebSocket;
const [name, port, room, LAT, JIT, SECS, SEED, JOIN, LEAVE, STALL] = process.argv.slice(2);
const lat = +LAT, jit = +JIT, secs = +SECS, joinAt = +JOIN, leaveAt = +LEAVE, stall = +STALL;
const { bootGame } = await import("../headless.mjs");
const m = await bootGame();
globalThis.location = { protocol: "http:", host: `127.0.0.1:${port}`, href: `http://127.0.0.1:${port}/` };
globalThis.history = { replaceState() {} };
let rs = +SEED * 7919 + 3;
const rnd = () => ((rs = (rs * 16807) % 2147483647) / 2147483647);
const pick = (a) => a[Math.floor(rnd() * a.length)];
let nrs = +SEED * 31 + 5;
const nrnd = () => ((nrs = (nrs * 16807) % 2147483647) / 2147483647);
const delay = () => lat + nrnd() * jit + (nrnd() < stall ? 300 + nrnd() * 1200 : 0);
const stats = { sent: 0, recv: 0 };
class LagWS {
  constructor(url) {
    this.readyState = 0; this.tOut = 0; this.tIn = 0;
    const ws = (this.ws = new RealWS(url));
    ws.onopen = () => { this.readyState = 1; this.onopen && this.onopen(); };
    ws.onclose = () => setTimeout(() => { this.readyState = 3; this.onclose && this.onclose(); }, lat + jit);
    ws.onmessage = (ev) => {
      const at = (this.tIn = Math.max(this.tIn, performance.now() + delay()));
      setTimeout(() => { stats.recv++; this.onmessage && this.onmessage({ data: ev.data }); }, at - performance.now());
    };
  }
  send(d) {
    const at = (this.tOut = Math.max(this.tOut, performance.now() + delay()));
    setTimeout(() => { if (this.ws.readyState === 1) { stats.sent++; this.ws.send(d); } }, at - performance.now());
  }
  close() { try { this.ws.close(); } catch (e) { /* closed */ } }
}
globalThis.WebSocket = LagWS;
const origErr = console.error;
const errs = new Map();
function rec(e, where) {
  const k = e && e.stack ? e.stack.split("\n").slice(0, 3).join(" | ") : String(e);
  const r = errs.get(k); if (r) r.n++; else errs.set(k, { n: 1, where, t: +t.toFixed(1) });
}
console.error = (...a) => { rec(a[1] instanceof Error ? a[1] : new Error(a.map(String).join(" ")), "console.error"); };
const { ui } = await import("../../src/game/ctx.js");
ui.menuCtl.current = { isOpen: false, open: () => {}, close: () => {} };
const S = m["35"], P = m["05"], V = m["04"], C = m["18"], ON = m["23"], H = m["33"], D = m["10"], W = m["11"], L = m["01"], CB = m["02"];
try { m["36"].init(); } catch (e) { /* drawing needs a screen */ }
const CLK = m["36"].clock;
const net = m["00"].net, { player, session } = P;
const wall = () => performance.timeOrigin + performance.now();
const ev = (code) => ({ code, key: code.replace(/^Key|^Digit/, "").toLowerCase(), repeat: false, target: null, preventDefault() {} });
const down = (c) => { try { H.onKeyDown(ev(c)); } catch (e) { rec(e, "keydown " + c); } };
const up = (c) => { try { H.onKeyUp(ev(c)); } catch (e) { rec(e, "keyup " + c); } };
const held = new Set();
const MOVE = ["KeyW", "KeyW", "KeyS", "KeyA", "KeyD", "Space", "ShiftLeft"];
function act() {
  for (const k of [...held]) if (rnd() < 0.5) { up(k); held.delete(k); }
  const r = rnd();
  if (r < 0.4) { const k = pick(MOVE); down(k); held.add(k); }
  else if (r < 0.55) { down("KeyF"); up("KeyF"); }
  else if (r < 0.63) { C.mouse.l = rnd() < 0.6; }
  else if (r < 0.66) { C.mouse.r = rnd() < 0.5; }
  else if (r < 0.71) { const d = "Digit" + (1 + Math.floor(rnd() * 9)); down(d); up(d); }
  else if (r < 0.74) { down("KeyC"); up("KeyC"); }
  else if (r < 0.76) { down("KeyX"); held.add("KeyX"); }
  else if (r < 0.79) { try { const p = session.mode === "drive" ? V.car.pos : player.pos; D.explodeAt(p.x + (rnd() - 0.5) * 20, p.z + (rnd() - 0.5) * 20, 1, null, true); } catch (e) { rec(e, "explodeAt"); } }
  else if (r < 0.81) { W.law.stars = Math.floor(rnd() * 6); W.law.heat = W.STAR_HEAT[W.law.stars]; W.law.lastSeen = D.simNow; }
  else if (r < 0.84) { H.onMouseMove({ movementX: (rnd() - 0.5) * 600, movementY: (rnd() - 0.5) * 200, clientX: 640, clientY: 300, buttons: 0 }); }
  else if (r < 0.85) { down("KeyY"); up("KeyY"); }
  else if (r < 0.86) { try { ui.gameApi.current.setTod(rnd() * 24); } catch (e) { rec(e, "setTod"); } }
  else if (r < 0.87) { down("KeyT"); setTimeout(() => up("KeyT"), 400); }
}
// stay near the others (everyone starts round the same spot) so they see each other
const countScene = () => { let n = 0; m["00"].scene.traverse(() => n++); return n; };
const res = { name, scene: [], frames: 0, nan: 0, log: [], hostT: 0, peersMax: 0, under: 0, ev: [] };
let t = 0, joined = false, left = false, actT = 0, logT = 0, lastStep = 0;
function tick() {
  const dt = Math.min(0.05, CLK.getDelta());
  t = CLK.elapsedTime;
  if (!joined && t >= joinAt) { joined = true; ON.netJoin(room, name); res.ev.push([Math.round(wall()), "join"]); }
  if (!left && leaveAt > 0 && t >= leaveAt) { left = true; ON.netLeave(false); res.ev.push([Math.round(wall()), "leave"]); }
  try { S.step(dt, t); } catch (e) { rec(e, "step"); }
  res.frames++;
  if (C.pl.hp < 30) C.pl.hp = 100;
  if (t > actT) { act(); actT = t + 0.3 + rnd() * 2; }
  // keep within ~120 m of the start, so friends are near each other
  const me = session.mode === "drive" && V.car ? V.car.pos : player.pos;
  if (!Number.isFinite(me.x + me.y + me.z)) { res.nan++; }
  if (session.mode === "foot" && !player.air && Math.hypot(me.x, me.z - 0) > 140) { player.pos.set((rnd() - 0.5) * 40, 0, (rnd() - 0.5) * 40); player.pos.y = CB.landHeightAt(player.pos.x, player.pos.z, 50); }
  if (session.mode === "foot" && !player.air && me.y < CB.landHeightAt(me.x, me.z, me.y + 0.5) - 1) res.under++;
  if (net.state === "on" && net.host === net.id) res.hostT += dt;
  res.peersMax = Math.max(res.peersMax, net.peers.size);
  if (res.frames % 600 === 0) res.scene.push([Math.round(t), countScene(), Math.round(process.memoryUsage().heapUsed / 1048576), m["04"].vehicles.length]);
  if (t > logT) {
    logT = t + 0.25;
    const peers = {};
    for (const p of net.peers.values()) {
      const drv = !!(p.st && p.st.m === "d" && p.veh);
      const g = drv ? p.veh.group.position : p.rig.g.position;
      peers[p.name] = [+g.x.toFixed(2), +g.z.toFixed(2), drv ? 1 : 0, p.rig.g.visible || drv ? 1 : 0, Number.isFinite(g.x + g.y + g.z) ? 1 : 0];
    }
    res.log.push([Math.round(wall()), +me.x.toFixed(2), +me.z.toFixed(2), session.mode, net.state, net.host === net.id ? 1 : 0, peers]);
  }
  if (t >= secs) return finish();
  setTimeout(tick, 16);
}
let done = false;
function finish(err) {
  if (done) return; done = true;
  res.err = err || ""; res.stats = stats;
  res.errs = [...errs].map(([k, v]) => ({ k, ...v }));
  process.stdout.write("RESULT " + JSON.stringify(res) + "\n");
  try { ON.netLeave(true); } catch (e) { /* closing */ }
  setTimeout(() => process.exit(0), 200);
}
process.on("uncaughtException", (e) => rec(e, "uncaught"));
setTimeout(tick, 16);
setTimeout(() => finish("timeout"), (secs + 60) * 1000);
