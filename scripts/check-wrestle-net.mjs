// Online wrestling between two real game clients (headless, real game code, real server code):
//  runs the game server's room (worker/index.js) on a local port, starts two separate game clients that join it over
//  real WebSockets with lag, jitter and the odd stall added, and lets them challenge each other in the ring and fight
//  with the real controls. Then compares what the two screens showed:
//  - each screen draws the other wrestler where the match really has them (small error, no far-away ghost)
//  - no popping (bodies jumping across the ring between frames)
//  - your own moves start quickly on your own screen (also on the friend's side)
//  - both screens agree on health, the result and the kick-outs
// Exit code 1 on any failure.   npm run check:wrnet   (LAT=ms JIT=ms SECS=s to change the conditions)
import http from "node:http";
import { spawn } from "node:child_process";
import { WebSocketServer } from "ws";

const LAT = +(process.env.LAT || 70), JIT = +(process.env.JIT || 50), SECS = +(process.env.SECS || 40);
const FPS = { host: +(process.env.FPS_HOST || 60), friend: +(process.env.FPS_FRIEND || 60) };   // a slow computer on either side
let bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);

// ---- the real room code, on a local WebSocket server ----
globalThis.Response = class { constructor(b, o) { Object.assign(this, o || {}); } };
let pending = null;
globalThis.WebSocketPair = class { constructor() { this[0] = {}; this[1] = pending; } };
const { Room } = await import("../worker/index.js");
const socks = new Set();
const kv = new Map();   // room storage (privacy for the open rooms list); no LOBBY binding, so nothing is listed here
const storage = { get: async (k) => (Array.isArray(k) ? new Map(k.filter((x) => kv.has(x)).map((x) => [x, kv.get(x)])) : kv.get(k)),
  put: async (k, v) => { if (typeof k === "object") for (const [a, b] of Object.entries(k)) kv.set(a, b); else kv.set(k, v); }, setAlarm: async () => {} };
const room = new Room({ getWebSockets: () => [...socks], acceptWebSocket: (w) => socks.add(w), storage, waitUntil: () => {} }, {});
const srv = http.createServer();
const wss = new WebSocketServer({ server: srv });
wss.on("connection", (raw, req) => {
  const w = { att: null, send: (s) => { if (raw.readyState === 1) raw.send(s); }, close: () => { try { raw.close(); } catch (e) { /* closed */ } },
    serializeAttachment(a) { this.att = a; }, deserializeAttachment() { return this.att; } };
  pending = w;
  room.fetch({ headers: { get: () => "websocket" }, url: "http://127.0.0.1" + req.url });
  raw.on("message", (d) => room.webSocketMessage(w, d.toString()));
  raw.on("close", (code) => { room.webSocketClose(w, code); socks.delete(w); });
});
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const port = srv.address().port;

function client(role) {
  return new Promise((resolve) => {
    const c = spawn(process.execPath, ["scripts/wrestle-net-client.mjs", role, String(port), "WRNET", String(LAT), String(JIT), String(SECS), String(FPS[role])], { stdio: ["ignore", "pipe", "inherit"] });
    let out = "";
    c.stdout.on("data", (d) => (out += d));
    c.on("exit", () => { const line = out.split("\n").find((l) => l.startsWith("RESULT ")); resolve(line ? JSON.parse(line.slice(7)) : { role, err: "no result" }); });
  });
}
const hostP = client("host");
await new Promise((r) => setTimeout(r, 400));
const [H, F] = await Promise.all([hostP, client("friend")]);
wss.close(); srv.close();
if (process.env.DUMP) (await import("node:fs")).writeFileSync(process.env.DUMP, JSON.stringify({ H, F }));

for (const R of [H, F]) if (R.err) fail(`${R.role}: ${R.err}`);
if (!H.startedMatch || !F.startedMatch) { fail("the match didn't start on both screens"); }
else {
  console.log(`frame rates: host ${FPS.host}, friend ${FPS.friend} (asked for)`);
  console.log(`conditions: ${LAT} ms one way + up to ${JIT} ms jitter, 2% stalls of 180 ms; ${H.frames} / ${F.frames} frames`);
  // each screen's drawing of the OTHER wrestler, against where the other's own game had them at that moment
  // (H: a = host, b = friend. F: a = friend, b = host.)
  const near = (L, T) => { let lo = 0, hi = L.length - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (L[mid][0] < T) lo = mid; else hi = mid; } return Math.abs(L[lo][0] - T) < Math.abs(L[hi][0] - T) ? L[lo] : L[hi]; };
  const errs = (mine, theirs, myOther, theirSelf) => {
    const e = [];
    for (const r of mine) { if (r[9] !== "fight") continue; const q = near(theirs, r[0]); if (Math.abs(q[0] - r[0]) > 40) continue; e.push(Math.hypot(r[myOther] - q[theirSelf], r[myOther + 1] - q[theirSelf + 1])); }
    e.sort((x, y) => x - y);
    return { mean: e.reduce((p, q) => p + q, 0) / Math.max(1, e.length), p95: e[Math.floor(e.length * 0.95)] || 0, max: e[e.length - 1] || 0, n: e.length };
  };
  const eF = errs(F.log, H.log, 12, 10);   // friend's screen: host's body (drawn) vs host's own game
  const eH = errs(H.log, F.log, 12, 10);   // host's screen: friend's body (drawn) vs friend's own screen of themself
  const fmt = (e) => `mean ${e.mean.toFixed(2)} m, 95% ${e.p95.toFixed(2)} m, worst ${e.max.toFixed(2)} m`;
  const line = (who, e) => `${who}: ${fmt(e)}`;
  // a knock-back can't be predicted, so the allowed error grows with the delay (0.9 m at a normal 70+50 ms line;
  // the old bug drew the other wrestler 2.5 m off for the rest of the match, which fails at any delay)
  // (and with the frame time of the slower computer, whose news comes in bigger steps)
  const slow = Math.max(0, 1000 / Math.min(FPS.host, FPS.friend) - 17);
  const P95 = 0.9 + Math.max(0, LAT + JIT - 120) * 0.006 + slow * 0.004, MAX = 2.2 + Math.max(0, LAT + JIT - 120) * 0.003 + slow * 0.004;
  if (eF.p95 > P95 || eF.max > MAX) fail(line("friend's screen draws the host away from where the host really is", eF)); else ok(line("friend's screen draws the host where they are", eF));
  if (eH.p95 > P95 || eH.max > MAX) fail(line("host's screen draws the friend away from where the friend sees themself", eH)); else ok(line("host's screen draws the friend where they see themself", eH));
  const popsPerMin = (R) => R.pops / Math.max(1, R.frames / FPS[R.role]) * 60;
  // (the match itself has a few instant moves, like the pin starting: the host's screen shows those too, so the friend's
  // screen is held to the host's count, not to zero)
  if (F.pops > H.pops + 3 || popsPerMin(F) > popsPerMin(H) * 1.5 + 4) fail(`friend's screen pops more than the host's: ${F.pops} vs ${H.pops}`);
  else ok(`pops: friend's screen ${F.pops}, host's ${H.pops} (the same moves on both)`);
  for (const R of [H, F]) {
    if (R.ownDelayAvg > 160) fail(`${R.role}: own punches and kicks start ${R.ownDelayAvg} ms after the button on average (${R.presses} presses)`);
    else ok(`${R.role}: own punches and kicks start ${R.ownDelayAvg} ms after the button (${R.presses} presses)`);
    if (R.noMove > Math.max(2, R.presses * 0.25)) fail(`${R.role}: ${R.noMove} of ${R.presses} punches and kicks never started`);
    if (R.maxGap > 7.5) fail(`${R.role}'s screen showed the two wrestlers ${R.maxGap.toFixed(1)} m apart`);
  }
  // health and result agree at the end
  // (compared at the same moment: the friend's screen at its last fight frame against what the host's screen showed
  //  in the network delay before it, since the run can stop between a hit and its news reaching the other game)
  const fightish = (r) => r[9] === "fight" || r[9] === "end";
  const lf = F.log.filter((r) => r[9] === "fight").pop() || F.log.filter(fightish).pop();
  if (lf) {
    const win = (LAT + JIT + 200 + 400);
    const near = H.log.filter((r) => fightish(r) && r[0] <= lf[0] + 50 && r[0] >= lf[0] - win);
    const lastH = H.log.filter(fightish).pop(), lastF = F.log.filter(fightish).pop();
    if (lastH && lastF) near.push(...(lastH[7] === lastF[8] && lastH[8] === lastF[7] ? [lastH] : []));
    const hpF = [lf[8], lf[7]];
    const match = near.find((r) => Math.abs(r[7] - hpF[0]) <= 3 && Math.abs(r[8] - hpF[1]) <= 3);
    const lh = near.length ? near[near.length - 1] : H.log.filter(fightish).pop();
    const hpH = [lh[7], lh[8]];
    if (!match) fail(`health disagrees: host's screen ${hpH}, friend's screen ${hpF}`);
    else ok(`health agrees (host ${match[7]}, friend ${match[8]})`);
    if (hpH[0] > 99 && hpH[1] > 99) fail("nobody took any damage: actions didn't land");
  }
  for (const R of [H, F]) if (R.kickTries) console.log(`     ${R.role}: kicked out ${R.kickOk} of ${R.kickTries} well-timed tries`);
  if (F.kickTries >= 2 && F.kickOk < F.kickTries / 2) fail(`the friend's well-timed kick-outs failed (${F.kickOk} of ${F.kickTries})`);
}
console.log(bad ? `${bad} problem(s)` : "online wrestling checks passed");
process.exit(bad ? 1 : 0);
