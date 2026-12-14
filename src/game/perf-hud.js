// FPS and ping counter (his ask, Dec 14): a small pill at the top of the top-right HUD stack.
// FPS comes from real frame times (wall clock, not the game's capped / slowed dt), smoothed over about half a second
// and written 4 times a second so it doesn't flicker. Ping is the round trip to the game server, measured with the
// server's own ping / pong (worker/index.js answers {t:"ping", c} with {t:"pong", c}) every 2 s, only while online.
// Colours: green good, amber so-so, red bad. Settings > Camera & HUD > FPS & ping turns it off (on by default).
import { net } from "./00-scene.js";
import { ui } from "./ctx.js";
import { HC } from "./hud-dom.js";

export const PERF = { fps: 0, ping: null, sent: new Map(), seq: 0, pingT: 0, lastWall: 0, showT: 0, txt: "" };
const PING_EVERY = 2, PING_LOST = 6;   // seconds

export const fpsCol = (f) => (f >= 50 ? HC.good : f >= 30 ? HC.warn : HC.bad);
export const pingCol = (p) => (p <= 80 ? HC.good : p <= 160 ? HC.warn : HC.bad);

// the server's answer: c is the counter we sent
export function onPong(m) {
  const t0 = PERF.sent.get(m.c);
  if (t0 == null) return;
  PERF.sent.delete(m.c);
  const rtt = Math.max(0, performance.now() - t0);
  // smooth, but let a big change through quickly so a lag spike shows
  PERF.ping = PERF.ping == null ? rtt : PERF.ping + (rtt - PERF.ping) * (Math.abs(rtt - PERF.ping) > 80 ? 0.6 : 0.3);
}

export function resetPerf() { PERF.fps = 0; PERF.ping = null; PERF.sent.clear(); PERF.pingT = 0; PERF.lastWall = 0; PERF.showT = 0; PERF.txt = ""; }

export function stepPerfHud() {
  const now = performance.now();
  const wall = PERF.lastWall ? Math.min(1, (now - PERF.lastWall) / 1000) : 0;
  PERF.lastWall = now;
  if (wall > 0) {
    const f = 1 / wall;
    PERF.fps = PERF.fps ? PERF.fps + (f - PERF.fps) * Math.min(1, wall / 0.5) : f;   // ~0.5 s average
  }
  // ping: only while online
  const online = !!(net && net.state === "on" && net.ws && net.ws.readyState === 1);
  if (online) {
    PERF.pingT -= wall;
    if (PERF.pingT <= 0) {
      PERF.pingT = PING_EVERY;
      const c = (PERF.seq = (PERF.seq + 1) % 1e6);
      PERF.sent.set(c, now);
      try { net.ws.send(JSON.stringify({ t: "ping", c })); } catch (e) { /* closing */ }
    }
    for (const [c, t0] of PERF.sent) if (now - t0 > PING_LOST * 1000) { PERF.sent.delete(c); PERF.ping = null; }   // no answer: show "—"
  } else if (PERF.ping != null || PERF.sent.size) { PERF.ping = null; PERF.sent.clear(); PERF.pingT = 0; }

  const el = ui.perfRef && ui.perfRef.current;
  if (!el) return;
  const on = !ui.cfgRef || !ui.cfgRef.current || ui.cfgRef.current.perfHud !== false;
  const disp = on ? "block" : "none";
  if (el.style.display !== disp) el.style.display = disp;
  if (!on) return;
  PERF.showT -= wall;
  if (PERF.showT > 0) return;
  PERF.showT = 0.25;
  const f = Math.round(PERF.fps);
  let h = `<span style="color:${fpsCol(f)}">${f}</span> <span style="color:${HC.dim};font-size:9.5px;letter-spacing:1.4px">FPS</span>`;
  if (online) {
    const p = PERF.ping == null ? null : Math.round(PERF.ping);
    h += `<span style="opacity:.35;margin:0 7px">·</span><span style="color:${p == null ? HC.dim : pingCol(p)}">${p == null ? "—" : p}</span>` +
      ` <span style="color:${HC.dim};font-size:9.5px;letter-spacing:1.4px">MS</span>`;
  }
  if (h !== PERF.txt) { PERF.txt = h; el.innerHTML = h; }
}
