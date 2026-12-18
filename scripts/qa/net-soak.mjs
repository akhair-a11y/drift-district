// QA online soak: the real room code on a local port + 3-4 real game clients playing randomly with lag, jitter and
// stalls; one leaves (host hand-over), one joins late. Compares what each screen draws for each friend against where
// that friend's own game had them (allowing for the delay), and collects exceptions and NaN.
// LAT=ms JIT=ms SECS=s STALL=0.02 SEED=n node scripts/qa/net-soak.mjs
import http from "node:http";
import { spawn } from "node:child_process";
import { WebSocketServer } from "ws";

const LAT = +(process.env.LAT || 80), JIT = +(process.env.JIT || 60), SECS = +(process.env.SECS || 90), STALL = +(process.env.STALL || 0.02), SEED = +(process.env.SEED || 1);
globalThis.Response = class { constructor(b, o) { Object.assign(this, o || {}); } };
let pending = null;
globalThis.WebSocketPair = class { constructor() { this[0] = {}; this[1] = pending; } };
const { Room } = await import("../../worker/index.js");
const socks = new Set();
// Private-room Durable Object storage for the local WebSocket server.
const values = new Map();
const storage = {
  async get(keys) { return new Map(keys.map(k => [k, values.get(k)])); },
  async put(key, value) {
    if (typeof key === "string") values.set(key, value);
    else for (const [k, v] of Object.entries(key)) values.set(k, v);
  },
  async setAlarm() {}, // No public room directory in this test.
};
const room = new Room({ storage, waitUntil() {}, getWebSockets: () => [...socks], acceptWebSocket: (w) => socks.add(w) }, {});
const srv = http.createServer();
const wss = new WebSocketServer({ server: srv });
let msgs = 0, bytes = 0;
wss.on("connection", (raw, req) => {
  const w = { att: null, send: (s) => { if (raw.readyState === 1) raw.send(s); }, close: () => { try { raw.close(); } catch (e) { /* closed */ } },
    serializeAttachment(a) { this.att = a; }, deserializeAttachment() { return this.att; } };
  pending = w;
  room.fetch({ headers: { get: () => "websocket" }, url: "http://127.0.0.1" + req.url });
  raw.on("message", (d) => { msgs++; bytes += d.length; room.webSocketMessage(w, d.toString()); });
  raw.on("close", (code) => { room.webSocketClose(w, code); socks.delete(w); });
});
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const port = srv.address().port;
const plan = [
  ["Alpha", 0, Math.round(SECS * 0.55)],      // the first host, leaves halfway: hand-over
  ["Bravo", 3, 0],
  ["Charlie", Math.round(SECS * 0.3), 0],      // late joiner
  ["Delta", Math.round(SECS * 0.15), 0],
];
function client([name, joinAt, leaveAt], i) {
  return new Promise((resolve) => {
    const c = spawn(process.execPath, ["scripts/qa/net-client.mjs", name, String(port), "QASOAK", String(LAT), String(JIT), String(SECS), String(SEED * 10 + i), String(joinAt), String(leaveAt), String(STALL)], { stdio: ["ignore", "pipe", "inherit"] });
    let out = "";
    c.stdout.on("data", (d) => (out += d));
    c.on("exit", () => { const line = out.split("\n").find((l) => l.startsWith("RESULT ")); resolve(line ? JSON.parse(line.slice(7)) : { name, err: "no result" }); });
  });
}
const R = await Promise.all(plan.map(client));
wss.close(); srv.close();
if (process.env.DUMP) (await import("node:fs")).writeFileSync(process.env.DUMP, JSON.stringify(R));
let bad = 0;
const fail = (msg) => { bad++; console.log("ISSUE " + msg); };
const by = Object.fromEntries(R.map((r) => [r.name, r]));
for (const r of R) {
  if (r.err) fail(`${r.name}: ${r.err}`);
  for (const e of r.errs || []) fail(`${r.name}: exception x${e.n} (${e.where}, first at ${e.t}s): ${e.k}`);
  if (r.nan) fail(`${r.name}: own position NaN ${r.nan} frames`);
  if (r.under > 30) fail(`${r.name}: under the ground on foot for ${r.under} frames`);
}
// hosts at any moment: never two hosts among connected players for long
{
  const times = R.flatMap((r) => r.log.map((l) => l[0])).sort((a, b) => a - b);
  let twoHost = 0, noHost = 0;
  for (let tt = times[0] + 5000; tt < times[times.length - 1]; tt += 500) {
    let hosts = 0, on = 0;
    for (const r of R) { const row = r.log.find((l) => l[0] >= tt); if (row && row[4] === "on") { on++; hosts += row[5]; } }
    if (on > 1 && hosts > 1) twoHost++; if (on > 0 && hosts === 0) noHost++;
  }
  if (twoHost > 6) fail(`two players both acting as host for ${(twoHost / 2).toFixed(1)} s`);
  if (noHost > 6) fail(`no host among connected players for ${(noHost / 2).toFixed(1)} s`);
  console.log(`host check: ${twoHost / 2} s with two hosts, ${noHost / 2} s with none`);
}
// each screen's drawing of each friend vs the friend's own position (best match within the last 2.5 s)
const ghost = {}, unseen = {};
let pairs = 0, errSum = 0, errN = 0, errMax = 0;
for (const A of R) for (const B of R) {
  if (A === B) continue;
  let run = 0, worst = 0, worstAt = null, unseenRun = 0, unseenMax = 0;
  for (const row of A.log) {
    if (row[4] !== "on") { run = 0; unseenRun = 0; continue; }
    const bRows = B.log.filter((l) => l[0] <= row[0] && l[0] >= row[0] - 2500 && l[4] === "on");
    const bNow = B.log.find((l) => Math.abs(l[0] - row[0]) < 300);
    const pv = row[6][B.name];
    if (!bNow || bNow[4] !== "on" || bRows.length < 8) { run = 0; unseenRun = 0; continue; }   // B not in the room (long enough)
    if (!pv) { unseenRun++; unseenMax = Math.max(unseenMax, unseenRun); continue; }
    unseenRun = 0;
    if (!pv[4]) { fail(`${A.name} draws ${B.name} at NaN`); continue; }
    let best = 1e9;
    for (const l of bRows) best = Math.min(best, Math.hypot(l[1] - pv[0], l[2] - pv[1]));
    if (best > 100 && best > errMax)
      console.log("large position gap", A.name, B.name, pv.slice(0, 3), bNow.slice(1, 4), "first sample", bRows[0].slice(1, 4));
    pairs++; errSum += best; errN++; errMax = Math.max(errMax, best);
    if (best > 8) { run++; if (best > worst) { worst = best; worstAt = [row[0], pv, bNow.slice(1, 4), row[3]]; } } else run = 0;
    if (run >= 8) ghost[`${A.name}->${B.name}`] = { worst: +worst.toFixed(1), at: worstAt };
  }
  if (unseenMax > 20) unseen[`${A.name}->${B.name}`] = unseenMax / 4;
}
for (const [k, v] of Object.entries(ghost)) fail(`${k}: friend drawn far from where they are for 2 s+ (worst ${v.worst} m; ${JSON.stringify(v.at)})`);
for (const [k, v] of Object.entries(unseen)) fail(`${k}: friend missing from the screen for ${v} s while both in the room`);
console.log(`conditions: ${LAT} ms + ${JIT} jitter, ${STALL * 100}% stalls 0.3-1.5 s; ${SECS} s; server msgs ${msgs} (${(bytes / 1024).toFixed(0)} KB)`);
console.log(`drawn-vs-real error: avg ${(errSum / Math.max(1, errN)).toFixed(2)} m, max ${errMax.toFixed(1)} m over ${pairs} samples`);
for (const r of R) console.log(`${r.name} scene/heapMB/vehicles over time: ${JSON.stringify(r.scene)}`);
for (const r of R) console.log(`${r.name}: frames ${r.frames}, host ${r.hostT.toFixed(0)} s, peers max ${r.peersMax}, sent ${r.stats?.sent} recv ${r.stats?.recv}, modes ${[...new Set(r.log.map((l) => l[3]))].join("/")}`);
console.log(bad ? `${bad} issue(s)` : "no issues");
process.exit(bad ? 1 : 0);
