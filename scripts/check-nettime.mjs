// Online world time (fix Dec 14, 2026: "when someone joins my world, that player's time jumps back and forth"),
// headless, real game code, with a fake wall clock:
//  1. HOST: the time of day runs on real time, even through slow frames (12 fps), stutters and a hidden tab
//     (no frames for 20 s); a world snapshot carries the host's rate and a "set on purpose" counter.
//  2. LATE JOINER: a guest starting at another time of day, on its own frame rate (60 fps, 15 fps, hidden 10 s,
//     stutters) with network delay that jumps between 40 and 400 ms, replays the host's snapshots:
//     its time never goes backwards, follows the host's world clock closely, and only jumps forward when it
//     joins or comes back from a hidden tab; when the host sets the time on purpose it jumps to it once.
//     The shared sim clock (traffic lights, timers) never runs backwards and stays within half a second.
//  3. A guest changing the time itself isn't pulled back while the change travels to the host.
//  4. A new host taking over (old host left) carries on without a jump back.
// Exit code 1 on any failure.   npm run check:nettime
import { bootGame } from "./headless.mjs";

let T = 1000;                                       // fake wall clock, seconds
globalThis.performance.now = () => T * 1000;
const m = await bootGame();
try { m["36"].init(); } catch (e) { /* drawing needs a screen; the clock is what's wanted */ }
const CLK = m["36"].clock;
const S = await import("../src/game/00-scene.js");
const W = m["03"], SY = m["31"], ON = m["23"], D = m["10"], STEP = m["35"];
const { ui } = await import("../src/game/ctx.js");
const net = S.net;
let bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const flow = ui.cfgRef.current.timeFlow;
let rs = 7;
const rnd = () => ((rs = (rs * 16807) % 2147483647) / 2147483647);
const unwrap = (d) => (d > 12 ? d - 24 : d < -12 ? d + 24 : d);
// the ideal world clock: the time of day integrated over real time
const ideal = (h0, secs) => { let h = h0; for (let t = 0; t < secs; t += 0.02) h = (h + Math.min(0.02, secs - t) * W.todRateAt(h, flow) + 24) % 24; return h; };
function frame() { const dt = Math.min(CLK.getDelta(), 0.05); if (dt > 0) STEP.step(dt, CLK.elapsedTime); }
function runFor(secs, fps, onFrame, stutter = 0) {
  const end = T + secs;
  while (T < end - 1e-9) {
    T = Math.min(end, T + (stutter && rnd() < stutter ? 0.3 : 1 / fps));
    frame(); onFrame && onFrame();   // (the game sends from inside the frame, with that frame's clock)
  }
}

/* 1. host */
const sent = [];
net.state = "on"; net.id = net.host = "H"; net.room = "TEST";
net.ws = { readyState: 1, send: (s) => { const o = JSON.parse(s); if (o.t === "w") sent.push([T, o]); } };
ON.resetWorldFollow && ON.resetWorldFollow();
W.set_tod(9.0);
frame();
const T0 = T, H0 = W.tod;
let nextW = T;
const sendTick = () => { if (T >= nextW) { nextW = T + 1 / 8; SY.sendWorld(D.simNow); } };
runFor(30, 60, sendTick);
runFor(20, 12, sendTick);                     // slow frames: dt capped at 0.05 s in the main loop
const hideAt = T; T += 20;                    // hidden tab: no frames, nothing sent
runFor(30, 30, sendTick, 0.03);               // back, with stutters
const hostErr = Math.abs(unwrap(W.tod - ideal(H0, T - T0)));
if (hostErr > 0.02) fail(`host's time of day fell behind real time by ${(hostErr * 60).toFixed(1)} game minutes (slow frames / hidden tab)`);
else console.log(`host: time of day kept to real time through 12 fps and a 20 s hidden tab (off by ${(hostErr * 3600).toFixed(0)} game s)`);
const setAt = T;
ui.gameApi.current.setTod(6.0);               // the host sets the time on purpose
runFor(20, 60, sendTick);
const TEND = T;
const last = sent[sent.length - 1][1];
if (!(last.rt > 0) || last.te == null) fail("world snapshots don't carry the host's rate and set-time counter");
if ("f" in last) fail("world snapshots use the field f, which the game server overwrites with the sender's id (worker/index.js)");
if (!(sent.some(([, o]) => o.te !== sent[0][1].te))) fail("setting the time didn't change the set-time counter");
console.log(`host: ${sent.length} world snapshots sent over ${(TEND - T0).toFixed(0)} s (hidden at ${(hideAt - T0).toFixed(0)} s, set to 06:00 at ${(setAt - T0).toFixed(0)} s)`);

/* 2. late joiner replays the host's snapshots */
const ck0 = sent[0][1].ck, sendT0 = sent[0][0];
// guest time tau (since joining) <-> host time: the snapshot sent at sendT0 arrives right after the join
const refAt = (tau) => { const h = tau + (sendT0 - T0); return h < setAt - T0 ? ideal(H0, h) : ideal(6.0, h - (setAt - T0)); };
const setTau = setAt - sendT0;
net.id = "G"; net.host = "H"; net.ws.send = () => {};
ON.resetWorldFollow(); ON.becomeGuest();
W.set_tod(2.0);                                // the joiner's own game was at 02:00
const G0 = T + 5;
let deliv = G0, qi = 0;
const queue = sent.map(([t, o]) => { deliv = Math.max(deliv, G0 + (t - sendT0) + 0.04 + rnd() * 0.36); return [deliv, o]; });
const deliver = () => { while (qi < queue.length && queue[qi][0] <= T) { ON.netMsg({ ...queue[qi][1], f: "H" }); qi++; } };
T = G0;
let prevTod = null, prevSim = null, joinedAt = null, back = 0, backMax = 0, jumps = 0, worst = 0, worstAt = 0, simBack = 0, simWorst = 0, simAt = 0;
let quietUntil = 0, epochSeen = null, epochJump = null;
const watch = deliver;
function check() {
  if (!net.tw) return;
  if (joinedAt == null) { joinedAt = T; quietUntil = T + 6; prevTod = W.tod; prevSim = D.simNow; return; }
  const tau = T - G0;
  const d = unwrap(W.tod - prevTod);
  const epochNow = net.tw.ep;
  const purposeful = epochSeen != null && epochNow !== epochSeen;
  if (purposeful) { epochJump = { tau, to: W.tod }; quietUntil = T + 3; }
  epochSeen = epochNow;
  if (d < -1e-9 && !purposeful) { back++; backMax = Math.min(backMax, d); }
  if (d > 0.05 && !purposeful && T > quietUntil) jumps++;
  if (D.simNow < prevSim - 1e-9) { simBack++; }
  if (T > quietUntil && !(tau > setTau - 0.1 && tau < setTau + 3)) {
    const err = Math.abs(unwrap(W.tod - refAt(tau)));
    if (err > worst) { worst = err; worstAt = tau; }
    const se = Math.abs(D.simNow - (ck0 + tau));
    if (se > simWorst && T > joinedAt + 10) simAt = tau;
    if (T > joinedAt + 10) simWorst = Math.max(simWorst, se);
  }
  prevTod = W.tod; prevSim = D.simNow;
}
// check after each frame
const runG = (secs, fps, stutter = 0) => { const end = T + secs; while (T < end - 1e-9) { T = Math.min(end, T + (stutter && rnd() < stutter ? 0.3 : 1 / fps)); watch(); frame(); check(); } };
runG(40, 60);
runG(20, 15);                                  // the joiner's slow frames
T += 10; deliver(); quietUntil = T + 1;        // the joiner's tab hidden 10 s (messages still arrive)
runG(TEND - T0 - 70 + 2, 45, 0.04);
if (joinedAt == null) fail("the guest never took the host's world snapshot");
if (back) fail(`the joiner's time of day went backwards ${back} times (worst ${(backMax * 60).toFixed(1)} game min)`);
if (jumps) fail(`the joiner's time of day jumped forward ${jumps} times while playing`);
if (worst > 0.04) fail(`the joiner's time of day was ${(worst * 60).toFixed(1)} game minutes off the host's at ${worstAt.toFixed(1)} s`);
if (!epochJump || Math.abs(unwrap(epochJump.to - refAt(epochJump.tau))) > 0.05) fail("the host setting the time didn't reach the joiner");
if (simBack) fail(`the shared sim clock ran backwards ${simBack} times`);
if (simWorst > 0.6) fail(`the shared sim clock was ${simWorst.toFixed(2)} s off the host's at ${simAt.toFixed(1)} s`);
if (!back && !jumps && worst <= 0.04 && !simBack && simWorst <= 0.6) console.log(`late joiner: never backwards, within ${(worst * 3600).toFixed(0)} game s of the host through 15 fps, a hidden tab and 40-400 ms delay; sim clock within ${simWorst.toFixed(2)} s`);

/* 3. a guest changes the time itself */
const tw0 = net.tw;
ui.gameApi.current.setTod(14.0);
runG(0.3, 60);
ON.netMsg({ ...tw0, t: "w", f: "H", tod: tw0.tod + 0.01, te: tw0.ep, rt: tw0.rate, ck: ck0 + (T - G0), tr: [] });
runG(0.3, 60);
if (Math.abs(unwrap(W.tod - 14)) > 0.05) fail(`a guest's own time change was pulled back to ${W.tod.toFixed(2)} before the host took it`);
ON.netMsg({ t: "w", f: "H", tod: 14.01, te: tw0.ep + 1, rt: tw0.rate, ck: ck0 + (T - G0), tr: [] });
runG(1, 60);
if (Math.abs(unwrap(W.tod - 14.03)) > 0.05) fail("after the host took a guest's time change, the guest didn't follow it");
else console.log("guest's own time change: kept until the host has it, then followed");

/* 4. the host leaves, another guest takes over */
const before = W.tod;
ON.netMsg({ t: "leave", id: "H", host: "H2" });
ON.netMsg({ t: "w", f: "H2", tod: (W.tod - 0.01 + 24) % 24, te: 0, rt: net.tw.rate, ck: ck0 + (T - G0) - 0.2, tr: [] });
let minD = 0, p = W.tod;
for (let i = 0; i < 60; i++) { T += 1 / 60; frame(); minD = Math.min(minD, unwrap(W.tod - p)); p = W.tod; }
if (minD < -1e-9 || unwrap(W.tod - before) < 0) fail("a new host taking over made the time jump back");
else console.log("new host takes over: no jump back");

if (bad) { console.log(`nettime: ${bad} failure(s)`); process.exit(1); }
console.log("nettime: all good");
process.exit(0);
