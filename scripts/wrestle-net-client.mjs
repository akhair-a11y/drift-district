// One real game client for scripts/check-wrestle-net.mjs (run by it, not by hand):
//   node scripts/wrestle-net-client.mjs <host|friend> <port> <room> <latencyMs> <jitterMs> <seconds>
// Boots the real game headless, joins the room over a real WebSocket (with lag + jitter + the odd stall added on
// both directions, in order, like TCP), walks into the ring, starts or accepts a match, then fights with the real
// controls (keys and mouse) and logs what this screen shows. Prints one JSON line with the results at the end.
const RealWS = globalThis.WebSocket;
const [role, port, room, LAT, JIT, SECS, FPS] = process.argv.slice(2);
const frameMs = 1000 / (+FPS || 60);
const lat = +LAT, jit = +JIT, secs = +SECS;
const { bootGame } = await import("./headless.mjs");
const m = await bootGame();
globalThis.location = { protocol: "http:", host: `127.0.0.1:${port}`, href: `http://127.0.0.1:${port}/` };
globalThis.history = { replaceState() {} };
let rnd = role === "host" ? 11 : 29;   // seeded, so a run can be repeated
const rand = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647);
const delay = () => lat + rand() * jit + (rand() < 0.02 ? 180 : 0);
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

const S = m["35"], P = m["05"], K = m["06"], W = m["11"], LL = m["14"], C = m["18"], ON = m["23"], WR = m["38"];
try { m["36"].init(); } catch (e) { /* drawing needs a screen; the clock is what's wanted */ }
const CLK = m["36"].clock;
const net = m["00"].net, keys = K.keys, { player } = P, A = WR.arena;
const { RING } = await import("../src/game/arena-model.js");
ON.netJoin(room, role === "host" ? "Hosty" : "Frendo");

const log = [], ev = [];
const wall = () => performance.timeOrigin + performance.now();
let t = 0, started = 0, phase = "join", nextAct = 0, pressT = 0, pressK = false, prevD = null, asked = 0;
const res = { role, pops: 0, frames: 0, maxGap: 0, presses: 0, noMove: 0, ownDelay: [], kickTries: 0, kickOk: 0, pinsOnMe: 0, startedMatch: false };
const put = (x, z, h) => { player.pos.set(x, RING.floor, z); player.vel.set(0, 0, 0); player.heading = h; player.air = null; player.down = 0; };
// press keys that move along a world direction (the match turns the keys by its camera)
function steer(mt, dx, dz) {
  keys.f = keys.b = keys.l = keys.r = false;
  const n = Math.hypot(dx, dz); if (n < 1e-3) return;
  dx /= n; dz /= n;
  const cy = Math.cos(mt.camYaw), sy = Math.sin(mt.camYaw);
  const fz = dx * sy + dz * cy, rx = -(dx * -cy + dz * sy);
  if (fz > 0.38) keys.f = true; else if (fz < -0.38) keys.b = true;
  if (rx < -0.38) keys.r = true; else if (rx > 0.38) keys.l = true;
}
function tick() {
  const dt = Math.min(0.05, CLK.getDelta());
  t = CLK.elapsedTime; S.step(dt, t);
  C.pl.hp = 100; W.law.stars = 0; W.law.heat = 0; LL.clearPolice();
  const mt = WR.debugMatch();
  if (!mt) {
    if (res.startedMatch && t - started > 3) return finish();
    // walk into the ring and stand by the friend
    if (role === "host") put(A.cx, A.cz - 0.9, 0); else put(A.cx, A.cz + 0.6, Math.PI);
    const pr = WR.arenaPrompt("C");
    if (role === "host" && /CHALLENGE FRENDO/.test(pr) && t - asked > 2) { asked = t; WR.arenaKey("KeyE", keys); ev.push([wall(), "ask"]); }
    if (role === "friend" && /ACCEPT HOSTY/.test(pr)) { WR.arenaKey("KeyE", keys); ev.push([wall(), "accept"]); }
    if (t > 40) return finish("never started");
  } else {
    if (!res.startedMatch) { res.startedMatch = true; started = t; res.side = mt.mirror ? "mirror" : "runs"; }
    const a = mt.a, b = mt.b;
    res.frames++;
    // what this screen draws: both bodies' hips; a jump of more than a running step (0.35 m at 60 fps, more on a slow
    // computer, whose frames are further apart) is a visible pop
    const ga = a.rig.g.position, gb = b.rig.g.position;
    if (prevD) {
      const ja = Math.hypot(ga.x - prevD[0], ga.z - prevD[1]), jb = Math.hypot(gb.x - prevD[2], gb.z - prevD[3]);
      const J = Math.max(0.35, frameMs / 1000 * 9 + 0.1); if (ja > J || jb > J) res.pops++;
    }
    prevD = [ga.x, ga.z, gb.x, gb.z];
    res.maxGap = Math.max(res.maxGap, Math.hypot(ga.x - gb.x, ga.z - gb.z));
    log.push([Math.round(wall()), +a.x.toFixed(2), +a.z.toFixed(2), +b.x.toFixed(2), +b.z.toFixed(2), a.st, b.st, Math.round(a.hp), Math.round(b.hp), mt.phase, +ga.x.toFixed(2), +ga.z.toFixed(2), +gb.x.toFixed(2), +gb.z.toFixed(2)]);
    C.mouse.l = false;
    if (mt.phase === "fight") {
      const d = Math.hypot(b.x - a.x, b.z - a.z);
      if (d > 1.15 && (a.st === "idle" || a.st === "move")) steer(mt, b.x - a.x, b.z - a.z); else steer(mt, 0, 0);
      // only punches and kicks are timed (a grab or pin can rightly do nothing); one that never starts is counted apart
      if (pressT && (a.st !== "idle" && a.st !== "move" && a.st !== "block")) { if (pressK) res.ownDelay.push(Math.round((t - pressT) * 1000)); pressT = 0; }
      if (pressT && t - pressT > 1.2) { if (pressK) res.noMove++; pressT = 0; }
      if (t > nextAct && d < 1.4 && (a.st === "idle" || a.st === "move")) {
        nextAct = t + 0.45 + rand() * 0.4;
        const r = rand();
        pressT = t; pressK = false;
        if (b.st === "down") WR.matchKey("KeyX", true);
        else if (r < 0.6) { C.mouse.l = true; pressK = true; }
        else if (r < 0.85) { C.mouse.r = true; pressK = true; }
        else WR.matchKey("KeyE", true);
        if (pressK) res.presses++;
      } else C.mouse.r = false;
    } else steer(mt, 0, 0);
    if (mt.phase === "pin" && a.st === "pinned" && mt.kick && !mt.kick.done) {
      if (!mt._seenPin) { mt._seenPin = true; res.pinsOnMe++; }
      if (Math.abs(mt.kick.pos - 0.5) < mt.kick.zone / 4 && !mt._tried) { mt._tried = true; res.kickTries++; WR.matchKey("Space", true); }
    }
    if (mt.phase === "fight" && mt._tried) { mt._tried = false; mt._seenPin = false; if (a.st !== "pinned") res.kickOk++; }
    if (t - started > secs && mt.phase !== "end") { WR.endMatch(); }
  }
  setTimeout(tick, frameMs);
}
let done = false;
function finish(err) {
  if (done) return; done = true;
  res.err = err || ""; res.stats = stats;
  res.ownDelayAvg = res.ownDelay.length ? Math.round(res.ownDelay.reduce((p, q) => p + q, 0) / res.ownDelay.length) : 0;
  res.log = log; res.ev = ev;
  process.stdout.write("RESULT " + JSON.stringify(res) + "\n");
  try { ON.netLeave(true); } catch (e) { /* closing */ }
  setTimeout(() => process.exit(0), 200);
}
setTimeout(tick, 16);
setTimeout(() => finish("timeout"), (secs + 60) * 1000);
