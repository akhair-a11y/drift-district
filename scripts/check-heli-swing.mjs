// Helicopter sharp turn (his ask, Dec 14): Shift + A / D swings the tail round (headless, real game code):
//  - A / D alone turn exactly as before (1.55 rad/s, straight away);
//  - Shift + A / D turns about twice as fast after a short spin-up, both ways, and runs on a little after letting go;
//  - in a swing: Shift doesn't descend (you keep your height), the heli banks into it, the tail kicks out and the tail
//    rotor spins harder; it keeps sliding the way it was going (the nose turns, the momentum doesn't); all settles after;
//  - Shift alone still descends; on the ground (rotor not lifting) no swing;
//  - online: the swing goes out in your state, and a friend's helicopter shows the bank and the tail kick;
//  - the controls help and the on-screen hints list it.
// Exit code 1 on any failure.   npm run check:heliswing
import { bootGame } from "./headless.mjs";

let wall = 0, fails = 0;
performance.now = () => 1e6 + wall * 1000;
const m = await bootGame();
const V = m["04"], P = m["05"], K = m["06"], S = m["35"];
const PH = await import("../src/game/34-vehicle-physics.js");
const ON = await import("../src/game/23-online.js");
const SC = await import("../src/game/00-scene.js");
const CFG = await import("../src/config.js");
const { ui } = await import("../src/game/ctx.js");
const fail = (msg) => { fails++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
const guard = (name, fn) => { try { fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

let t = 0;
const frame = () => { wall += 1 / 60; t += 1 / 60; S.step(1 / 60, t); };
const run = (sec, each) => { for (let i = 0; i < Math.round(sec * 60); i++) { frame(); if (each) each(i); } };
const keys = K.keys;
const keysOff = () => { for (const k of Object.keys(keys)) keys[k] = false; };

const heli = V.vehicles.find((v) => v.isHeli && !v.wreck && v.kind !== "police");
if (!heli) { console.log("FAIL no helicopter"); process.exit(1); }
const ALT = 60;
const fly = () => {
  keysOff(); V.set_car(heli); P.session.mode = "drive"; heli.health = 100; heli.wreck = false;
  heli.pos.set(0, ALT, 0); heli.vel.set(0, 0, 0); heli.vy = 0; heli.coll = 0; heli.spool = 1; heli.heading = 0; heli.yawV = 0;
  run(0.5);
};
// turn rate over a window, in rad/s
const rate = (sec) => { const h0 = heli.heading; let acc = 0, prev = h0; run(sec, () => { acc += wrap(heli.heading - prev); prev = heli.heading; }); return acc / sec; };

run(0.5);

guard("normal", () => {
  fly(); keys.l = true; run(0.1);
  const r = rate(1);
  if (Math.abs(r - 1.55) > 0.03) fail(`A alone turns at ${r.toFixed(2)} rad/s (was 1.55)`);
  keys.l = false; run(0.02);
  const after = Math.abs(heli.yawV);
  if (after > 1e-6) fail(`letting go of A leaves it turning at ${after.toFixed(2)} rad/s`);
  if (Math.abs(heli.swingK || 0) > 0) fail("a normal turn counts as a swing");
  if (!fails) ok(`A alone: ${r.toFixed(2)} rad/s, stops the moment you let go, no swing`);
});

const swingTest = (side) => {
  fly(); heli.vel.set(0, 0, 30);   // flying forward at 108 km/h, heading north
  const y0 = heli.pos.y, rot0 = heli.tailRotor.rotation.x;
  keys.nitro = true; keys[side > 0 ? "l" : "r"] = true;
  let peakRoll = 0, peakKick = 0, peakPitch = 0, rot = 0, prevRot = heli.tailRotor.rotation.x;
  const r1 = rate(0.25);
  const r = rate(1.25);
  prevRot = heli.tailRotor.rotation.x;
  run(0.2, () => { peakRoll = Math.max(peakRoll, Math.abs(heli.roll)); peakKick = Math.max(peakKick, Math.abs(heli.tailKick || 0)); peakPitch = Math.max(peakPitch, heli.pitch); rot += heli.tailRotor.rotation.x - prevRot; prevRot = heli.tailRotor.rotation.x; });
  const vdir = Math.atan2(heli.vel.x, heli.vel.z), speed = Math.hypot(heli.vel.x, heli.vel.z);
  const drop = y0 - heli.pos.y, rollSign = Math.sign(heli.roll), kickSign = Math.sign(heli.tailKick);
  keysOff();
  const h0 = heli.heading; run(0.6);
  const runOn = Math.abs(wrap(heli.heading - h0));
  run(2.5);
  const settled = Math.abs(heli.yawV) < 1e-6 && Math.abs(heli.tailKick || 0) < 0.003 && Math.abs(heli.swingK) < 1e-6;
  return { r1, r, drop, peakRoll, peakKick, peakPitch, rollSign, kickSign, rot: rot / 0.2, vdir, speed, runOn, settled };
};

// the same 1.7 s with no keys: how a helicopter coasts and how fast the tail rotor turns normally
const coast = () => {
  fly(); heli.vel.set(0, 0, 30);
  let rot = 0, prev; run(1.5); prev = heli.tailRotor.rotation.x;
  run(0.2, () => { rot += heli.tailRotor.rotation.x - prev; prev = heli.tailRotor.rotation.x; });
  return { speed: Math.hypot(heli.vel.x, heli.vel.z), rot: rot / 0.2 };
};
guard("swing", () => {
  const base = coast();
  console.log(`  no keys for 1.7 s: coasts down to ${(base.speed * 3.6).toFixed(0)} km/h, tail rotor ${base.rot.toFixed(0)} rad/s`);
  for (const side of [1, -1]) {
    const s = swingTest(side), nm = side > 0 ? "Shift + A" : "Shift + D";
    console.log(`  ${nm}: spin-up ${s.r1.toFixed(2)} rad/s in the first 0.25 s, then ${s.r.toFixed(2)} rad/s; height change ${(-s.drop).toFixed(2)} m; bank ${s.peakRoll.toFixed(2)} rad, tail kick ${s.peakKick.toFixed(2)} rad, nose ${s.peakPitch.toFixed(2)} rad; tail rotor ${s.rot.toFixed(0)} rad/s; still sliding ${(s.speed * 3.6).toFixed(0)} km/h toward ${(s.vdir * 180 / Math.PI).toFixed(0)}°; runs on ${(s.runOn * 180 / Math.PI).toFixed(0)}° after letting go; settled ${s.settled ? "yes" : "no"}`);
    if (Math.sign(s.r) !== side) fail(`${nm} turns the wrong way`);
    if (Math.abs(s.r) < 3.2) fail(`${nm} turns at only ${Math.abs(s.r).toFixed(2)} rad/s (want about twice 1.55)`);
    if (Math.abs(s.r1) >= Math.abs(s.r) * 0.95) fail(`${nm} has no spin-up (${s.r1.toFixed(2)} then ${s.r.toFixed(2)})`);
    if (Math.abs(s.drop) > 0.5) fail(`${nm} changed height by ${(-s.drop).toFixed(2)} m (Shift shouldn't descend in a swing)`);
    if (s.peakRoll < 0.1) fail(`${nm} doesn't bank (${s.peakRoll.toFixed(2)})`);
    if (s.peakKick < 0.08) fail(`${nm} has no tail kick (${s.peakKick.toFixed(2)})`);
    if (s.rot < base.rot * 1.5) fail(`${nm}: the tail rotor doesn't work harder (${s.rot.toFixed(0)} vs ${base.rot.toFixed(0)} rad/s)`);
    if (s.speed < base.speed * 0.6) fail(`${nm} killed the momentum (${s.speed.toFixed(1)} m/s vs ${base.speed.toFixed(1)} coasting)`);
    if (Math.abs(s.vdir) > 0.35) fail(`${nm}: the momentum turned with the nose (${(s.vdir * 180 / Math.PI).toFixed(0)}°)`);
    if (s.runOn < 0.15) fail(`${nm} stops dead when you let go (${s.runOn.toFixed(2)} rad of run-on)`);
    if (!s.settled) fail(`${nm}: the turn, tail kick or swing never settle`);
  }
  if (!fails) ok("Shift + A and Shift + D: fast tail swings both ways, keep height, bank, tail kick, sliding momentum, run-on, settle");
});

guard("descend", () => {
  fly(); const y0 = heli.pos.y; keys.nitro = true; run(1.5); keysOff();
  const d = y0 - heli.pos.y;
  if (d < 3) fail(`Shift alone descended only ${d.toFixed(2)} m in 1.5 s`);
  heli.pos.y = 0; heli.vy = 0; heli.spool = 1; run(0.1);
  const g = heli.pos.y; heli.heading = 0; keys.nitro = true; keys.l = true; run(1); keysOff();
  if (Math.abs(heli.heading) > 1e-6) fail(`on the ground Shift + A still spun it (${heli.heading.toFixed(2)} rad)`);
  if (!fails) ok(`Shift alone still descends (${d.toFixed(1)} m in 1.5 s); no swing on the ground (ground at ${g.toFixed(1)} m)`);
});

guard("online", () => {
  const net = SC.net, keep = { ws: net.ws, state: net.state, id: net.id, host: net.host };
  const sent = [];
  try {
    fly(); keys.nitro = true; keys.l = true; run(1);
    net.ws = { readyState: 1, send: (s) => sent.push(JSON.parse(s)) }; net.state = "on";
    ON.sendState();
    const mine = sent.find((x) => x.t === "s");
    const sw = mine && mine.v && mine.v.sw;
    keysOff(); run(3);
    sent.length = 0; ON.sendState();
    const calm = sent.find((x) => x.t === "s");
    if (!(sw > 0.8)) fail(`mid-swing your state sends sw ${sw}`);
    if (calm && calm.v && calm.v.sw) fail(`after the swing your state still sends sw ${calm.v.sw}`);
    // a friend's helicopter, drawn from the same kind of state
    ON.netMsg({ t: "hello", id: "me", host: "me", peers: [{ id: "F", name: "Friend" }] });
    const p = net.peers.get("F");
    if (!p) { fail("couldn't add a friend"); return; }
    const st = { ...mine, f: "F", v: { ...mine.v, x: 200, z: 200, y: 50, vx: 0, vz: 0, h: 0 } };
    let maxRoll = 0, maxKick = 0, fv = null;
    for (let i = 0; i < 90; i++) {
      if (i % 5 === 0) { p.rt = performance.now() / 1000; ON.netMsg({ ...st }); }
      frame();
      fv = p.veh;
      if (fv && fv.isHeli) { maxRoll = Math.max(maxRoll, Math.abs(fv.body.rotation.z)); maxKick = Math.max(maxKick, Math.abs(fv.body.rotation.y)); }
    }
    if (!fv || !fv.isHeli) fail("the friend's helicopter wasn't drawn");
    else {
      console.log(`  friend's helicopter mid-swing: bank ${maxRoll.toFixed(2)} rad, tail kick ${maxKick.toFixed(2)} rad`);
      if (maxRoll < 0.08 || maxKick < 0.06) fail("a friend's swing doesn't show (bank / tail kick)");
      const calmSt = { ...st, v: { ...st.v } }; delete calmSt.v.sw;
      for (let i = 0; i < 240; i++) { if (i % 5 === 0) ON.netMsg({ ...calmSt }); frame(); }
      if (Math.abs(fv.body.rotation.y) > 0.005 || Math.abs(fv.body.rotation.z) > 0.01) fail(`a friend's helicopter stays kicked after the swing (${fv.body.rotation.y.toFixed(3)}, ${fv.body.rotation.z.toFixed(3)})`);
      else ok("online: the swing goes out in your state and a friend's helicopter banks, kicks its tail and settles");
    }
  } finally {
    keysOff();
    if (net.peers.has("F")) ON.netMsg({ t: "leave", id: "F", host: "me" });
    net.ws = keep.ws; net.state = keep.state; net.id = keep.id; net.host = keep.host;
  }
});

guard("help", () => {
  const heliHelp = CFG.HELP ? CFG.HELP.find((s) => s[0] === "Helicopter") : null;
  const src = JSON.stringify(heliHelp || Object.values(CFG));
  if (!/Sharp turn/.test(src)) fail("the controls help doesn't list the sharp turn");
  fly(); run(0.2);
  const hint = ui.hintRef && ui.hintRef.current ? ui.hintRef.current.innerHTML || ui.hintRef.current.textContent : "";
  if (hint && !/sharp turn/.test(hint)) fail("the helicopter's on-screen hints don't list the sharp turn");
  if (!fails) ok(`the controls help lists it${hint ? " and so do the on-screen hints" : ""}`);
});

console.log(fails ? `heli swing: ${fails} problem(s)` : "heli swing: all good");
process.exit(fails ? 1 : 0);
