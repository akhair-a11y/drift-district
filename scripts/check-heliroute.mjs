// Stage 22.3: HELICOPTER RACING, headless.
//  - every route: the start is open apron, each ring and each straight line between rings (from the start slot)
//    keeps at least 4 m clear of buildings and the ground, and no ring hangs inside a building;
//  - an autopilot flies every route in the real helicopter (flight physics untouched, inputs only: W, A / D,
//    Space, Shift) from the countdown to the last ring: it finishes inside the time limit, with no crash;
//  - the countdown holds the heli at its start slot; rings count only in order; weapons, heli guns, police and
//    the cheat are off; the race heli is gone afterwards and you're back where you started, the cheat back on;
//  - solo best time is kept; with a friend: your place updates from their progress, and the first through the
//    last ring wins; a crash (wrecked heli) is a loss; moving the place moves the rings (stage 27); map drawing.
// Exit code 1 on any failure.   npm run check:heliroute
import { bootGame } from "./headless.mjs";

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const m = await bootGame();
const { ui } = await import("../src/game/ctx.js");
const A = await import("../src/game/activity.js");
const AP = await import("../src/game/activity-places.js");
const HRm = await import("../src/game/mg-heli-race.js");
const SC = await import("../src/game/00-scene.js");
const ON = await import("../src/game/23-online.js");
const IN = await import("../src/game/06-skids-input.js");
const W = await import("../src/game/20-weapons.js");
const C = m["01"], CB2 = m["02"], V = m["04"], P = m["05"], LW = m["11"], CB = m["18"];
const S = m["35"];
const keys = IN.keys;
let fails = 0;
const fail = (msg) => { fails++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
const guard = (name, fn) => { try { fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };
const el = () => ({ style: {}, dataset: {}, innerHTML: "", textContent: "" });
ui.actHudRef = { current: el() }; ui.actBigRef = { current: el() }; ui.actResRef = { current: el() };
const card = () => (ui.actHudRef.current.style.display === "block" ? ui.actHudRef.current.innerHTML.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ") : "");
let t = 0;
const run = (sec) => { for (let i = 0; i < Math.round(sec * 60); i++) { t += 1 / 60; S.step(1 / 60, t); } };
const phase = () => (A.actCur() ? A.actCur().phase : "none");
const D = () => A.actCur().ctx.data;
const keysOff = () => { keys.f = keys.b = keys.l = keys.r = keys.hb = keys.nitro = false; };
const putAt = (x, z) => { A.dismountNow(x, z, 0); run(0.1); };

run(1);
A.registerActivity; // (the manager registers the minigames on its first frame)
const ROUTES = HRm.HELI_RACES.map((d) => d.id);
if (ROUTES.length < 2) fail(`only ${ROUTES.length} heli routes`);

// ---------------------------------------------------------------- the routes clear the city
const top = (x, z, rad) => { let h = 0; for (const c of C.nearColliders(x, z, rad + 2)) if (x + rad >= c.x0 && x - rad <= c.x1 && z + rad >= c.z0 && z - rad <= c.z1) h = Math.max(h, c.h); return h; };
for (const id of ROUTES) guard("clearance " + id, () => {
  const rings = HRm.heliRings(id), slots = HRm.heliSlots(id), p = AP.place(id);
  if (rings.length < 6) fail(`${id}: only ${rings.length} rings`);
  let worst = 99, where = "", len = 0, minOpen = 99;
  for (const s of slots) if (top(s.x, s.z, 4) > s.y - 6) fail(`${id}: start slot (${s.x | 0}, ${s.z | 0}) too close to a roof`);
  const pts = [slots[0], ...rings];
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1], b = pts[k], L = Math.hypot(b.x - a.x, b.z - a.z, b.y - a.y);
    len += L;
    for (let s = 0; s <= L; s += 1.5) {
      const u = s / L, x = a.x + (b.x - a.x) * u, z = a.z + (b.z - a.z) * u, y = a.y + (b.y - a.y) * u;
      const c = y - Math.max(top(x, z, 4), CB2.landHeightAt(x, z, y));
      if (c < worst) { worst = c; where = `ring ${k}`; }
    }
    if (top(b.x, b.z, 2) > b.y - 3) fail(`${id}: ring ${k} sits in a building`);
    // room to turn: the nearest building that reaches the ring's height, sideways
    let open = 30;
    for (const c of C.nearColliders(b.x, b.z, 32)) if (c.h > b.y - 3) open = Math.min(open, Math.hypot(Math.max(c.x0 - b.x, 0, b.x - c.x1), Math.max(c.z0 - b.z, 0, b.z - c.z1)));
    if (open < 9) fail(`${id}: ring ${k} has only ${open.toFixed(1)} m to the nearest wall at its height`);
    minOpen = Math.min(minOpen, open);
  }
  if (worst < 4) fail(`${id}: the line to ${where} passes ${worst.toFixed(1)} m from a building`);
  else ok(`${p.name}: ${rings.length} rings, ${Math.round(len)} m, every line keeps ${worst.toFixed(1)} m+ clear, ${minOpen.toFixed(0)} m+ room round each ring, heights ${Math.min(...rings.map((r) => r.y))} to ${Math.max(...rings.map((r) => r.y))} m`);
  // the start is open apron you can stand in
  putAt(p.x, p.z); run(0.6);
  if (Math.hypot(P.player.pos.x - p.x, P.player.pos.z - p.z) > 0.6) fail(`${id}: the start isn't open ground`);
  if (!new RegExp("START " + p.name).test(A.actHint())) fail(`${id}: no prompt at the start: "${A.actHint()}"`);
});

// ---------------------------------------------------------------- an autopilot flies each route
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
function autopilot(R, v, N) {
  keysOff();
  const dx = R.x - v.pos.x, dz = R.z - v.pos.z, dy = R.y - v.pos.y, d = Math.hypot(dx, dz);
  const err = wrap(Math.atan2(dx, dz) - v.heading);
  if (err > 0.06) keys.l = true; else if (err < -0.06) keys.r = true;
  // forward only when roughly facing it; ease off when close so the slide doesn't carry it past
  const sp = Math.hypot(v.vel.x, v.vel.z);
  // the turn at this ring: slow down for a sharp one, like a pilot would
  let turn = 0;
  if (N) turn = Math.abs(wrap(Math.atan2(N.x - R.x, N.z - R.z) - Math.atan2(dx, dz)));
  const vMax = d > 70 ? 99 : turn > 1.2 ? 9 : turn > 0.6 ? 15 : 99;
  if (sp > vMax + 2) keys.b = true;
  else if (Math.abs(err) < 0.45 && (d > 30 || sp < Math.min(14, vMax))) keys.f = true;
  else if (sp > 8 && Math.abs(err) > 0.9) keys.b = true;
  if (keys.b && keys.f) keys.b = false;
  // climb or descend toward the ring's height, without letting the vertical speed run away (no hard landings)
  const vyT = Math.max(-12, Math.min(12, dy * 0.8));
  if (v.vy < vyT - 1) keys.hb = true; else if (v.vy > vyT + 1 && !keys.l && !keys.r) keys.nitro = true;
  if (Math.abs(dy) > 25 && d < 40) keys.f = false;   // a big climb or dive next to the ring: do it on the spot first
}
const flown = {};
for (const id of ROUTES) guard("fly " + id, () => {
  const p = AP.place(id), d = HRm.HELI_RACES.find((q) => q.id === id);
  LW.law.stars = 0;
  putAt(p.x + 2, p.z + 2); run(0.3);
  const startPos = P.player.pos.clone();
  CB.set_god(true); run(0.1);
  A.actKey("race"); run(0.6);
  if (phase() !== "count") { fail(`${id}: didn't open (${phase()}) ${card()}`); return; }
  const v = D().heli, s = D().slot;
  if (!v || V.car !== v || P.session.mode !== "drive") { fail(`${id}: not seated in a race heli`); return; }
  if (CB.god) fail(`${id}: the cheat stayed on`);
  // held through the countdown even with W and Space down
  keys.f = true; keys.hb = true;
  for (let i = 0; i < 400 && phase() === "count"; i++) run(1 / 60);
  keysOff();
  const drift = Math.hypot(v.pos.x - s.x, v.pos.z - s.z, v.pos.y - s.y);
  if (drift > 1) fail(`${id}: moved ${drift.toFixed(1)} m during the countdown`);
  if (phase() !== "run") { fail(`${id}: no GO (${phase()})`); return; }
  // weapons and heli guns off
  CB.mouse.l = true; run(0.1);
  if (W.heliGun()) fail(`${id}: heli guns usable in the race`);
  if (CB.mouse.l) fail(`${id}: fire button not released`);
  // rings out of order don't count: jump the heli through ring 2 first
  const R = D().rings;
  v.pos.set(R[1].x, R[1].y + 30, R[1].z); v.vel.set(0, 0, 0); v.vy = 0; run(0.05);
  v.pos.set(R[1].x, R[1].y - 0.5, R[1].z); run(0.05);
  if (D().k !== 0) fail(`${id}: ring 2 counted before ring 1`);
  v.pos.set(s.x, s.y, s.z); v.vel.set(0, 0, 0); v.vy = 0; D().last.copy(v.pos); run(0.05);
  // fly it
  const hp0 = v.health;
  const dmgLog = [];
  let tt = 0, lastK = 0, stuck = 0;
  while (phase() === "run" && !A.actCur().done && tt < d.duration({ solo: true })) {
    autopilot(D().rings[D().k], v, D().rings[D().k + 1]);
    const h0 = v.health;
    run(1 / 30); tt += 1 / 30;
    if (v.health < h0 - 0.5 && dmgLog.length < 4) dmgLog.push(`${Math.round(h0 - v.health)} at (${v.pos.x | 0}, ${v.pos.y | 0}, ${v.pos.z | 0}) ring ${D().k + 1}`);
    if (D().k !== lastK) { lastK = D().k; stuck = 0; } else if ((stuck += 1 / 30) > 40) { fail(`${id}: autopilot stuck at ring ${D().k + 1} (${v.pos.x | 0}, ${v.pos.y | 0}, ${v.pos.z | 0})`); break; }
  }
  keysOff();
  const c = A.actCur();
  if (!c || c.done !== 1) { fail(`${id}: didn't finish (done ${c && c.done} ${c && c.msg}, ring ${c && D().k}/${R.length}) ${dmgLog.join("; ")}`); A.actKey("quit"); run(0.3); return; }
  flown[id] = c.score;
  if (v.health < hp0 - 1) fail(`${id}: the heli took ${Math.round(hp0 - v.health)} damage on the route: ${dmgLog.join("; ")}`);
  if (LW.law.stars) fail(`${id}: wanted level during the race`);
  ok(`${p.name}: flown ring by ring by an autopilot in ${A.actFmt(c.score)} (limit ${A.actFmt(d.duration({ solo: true }))}), no damage`);
  run(0.4);
  if (phase() !== "results" || !c.res.won) fail(`${id}: solo finish not a win (${phase()})`);
  const pb = parseFloat(store.get("dd-heli-pb-" + id));
  if (!(Math.abs(pb - c.score) < 0.01)) fail(`${id}: best time not kept (${pb} vs ${c.score})`);
  // back to normal
  A.actKey("quit"); run(0.3);
  if (V.vehicles.includes(v)) fail(`${id}: race heli left in the world`);
  if (V.car !== V.ownCar) fail(`${id}: car not back to your own`);
  if (P.session.mode !== "foot" || P.player.pos.distanceTo(startPos) > 1.5) fail(`${id}: not put back where you started (${P.session.mode}, ${P.player.pos.distanceTo(startPos).toFixed(1)} m)`);
  if (!CB.god) fail(`${id}: cheat not back on`);
  CB.set_god(false);
});
guard("best", () => {
  const id = ROUTES[0];
  if (!/your best/.test(HRm.HELI_RACES[0].rules({ solo: true }).join(" "))) fail("rules don't show the best time");
  else ok(`best time shown on the next try (${A.actFmt(flown[id] || 0)})`);
});

// ---------------------------------------------------------------- arriving by car: put back in it
guard("car", () => {
  const id = ROUTES[1], p = AP.place(id);
  const own = V.ownCar;
  own.pos.set(p.x + 4, 0, p.z + 4); own.vel.set(0, 0, 0); own.heading = 0.5; own.group.position.copy(own.pos);
  A.seatNow(own); run(0.3);
  A.actKey("race"); run(0.6);
  for (let i = 0; i < 400 && phase() === "count"; i++) run(1 / 60);
  const v = D().heli;
  v.pos.y += 20; run(0.5);
  A.actKey("quit"); run(0.3);
  if (V.vehicles.includes(v)) fail("race heli left after quitting");
  if (P.session.mode !== "drive" || V.car !== own || own.pos.distanceTo({ x: p.x + 4, y: own.pos.y, z: p.z + 4 }) > 0.5) fail(`not put back in your car (${P.session.mode})`);
  else ok("came by car: quitting mid-race puts you back in it where you left it");
  A.dismountNow(p.x + 8, p.z + 8, 0); run(0.2);
});

// ---------------------------------------------------------------- crash = out
guard("crash", () => {
  const id = ROUTES[2] || ROUTES[0], p = AP.place(id);
  putAt(p.x + 2, p.z + 2);
  A.actKey("race"); run(0.6);
  for (let i = 0; i < 400 && phase() === "count"; i++) run(1 / 60);
  const v = D().heli;
  v.health = 0; v.wreck = true; run(HRm.HR.crashT + 0.5);
  const c = A.actCur();
  if (!c || c.done !== 2) fail(`a wrecked heli isn't out (${c && c.done} ${c && c.msg})`);
  else ok(`wrecking the race heli is out (${c.msg || "WASTED"})`);
  A.actKey("quit"); run(4);
  if (V.vehicles.includes(v)) fail("wrecked race heli left in the world");
});

// ---------------------------------------------------------------- with a friend
const net = SC.net;
net.state = "on"; net.id = "me1"; net.host = "me1"; net.name = "Abby"; net.ws = { readyState: 1, send() {} };
ON.addPeer("p2", "Sam");
const fr = net.peers.get("p2");
guard("friend", () => {
  const id = ROUTES[0], p = AP.place(id);
  LW.law.stars = 0;
  putAt(p.x + 2, p.z + 2);
  fr.st = { m: "f", p: [p.x + 3, 0, p.z], h: 0 }; fr.x = p.x + 3; fr.z = p.z; fr.y = 0;
  A.actKey("race"); run(0.3);
  fr.st.ac = [A.actCur().sid, 0, 0, 0, 0]; run(0.2);
  if (A.actCur().members.length !== 2) fail(`friend didn't join (${A.actCur().members})`);
  A.actKey("race"); run(0.2);
  fr.st.ac = [A.actCur().sid, 1, 0, 0, 0];
  for (let i = 0; i < 400 && phase() === "count"; i++) run(1 / 60);
  const slotMe = D().slot;
  const sl = HRm.heliSlots(id);
  if (Math.hypot(slotMe.x - sl[0].x, slotMe.z - sl[0].z) > 0.1) fail("host not on slot 1");
  fr.st.ac = [A.actCur().sid, 2, 0, 0, 3]; run(0.2);
  if (!/2nd of 2/.test(card())) fail(`place doesn't follow the friend's rings: ${card()}`);
  fr.st.ac = [A.actCur().sid, 2, 0, 0, 0]; run(0.2);
  if (!/1st of 2/.test(card())) fail(`place with the friend behind: ${card()}`);
  else ok("with a friend: your place follows their ring count (2nd of 2, then 1st of 2)");
  // the friend finishes first, then me
  fr.st.ac = [A.actCur().sid, 2, 41.5, 1, D().rings.length]; run(0.2);
  const c = A.actCur();
  c.ctx.finish(55); run(0.4);
  if (phase() !== "results" || c.res.won || c.res.place !== 2) fail(`friend first: ${phase()} won=${c.res && c.res.won} place=${c.res && c.res.place}`);
  else ok("the first through the last ring wins (friend 0:41.5 beats you 0:55.0)");
  A.actKey("quit"); run(0.3);
  fr.st.ac = null;
});

// ---------------------------------------------------------------- the place moves the whole route (stage 27)
guard("move", () => {
  const id = ROUTES[0], p = AP.place(id), r0 = HRm.heliRings(id)[3];
  const x0 = p.x, z0 = p.z;
  AP.movePlace(id, x0 + 10, z0 - 5);
  const r1 = HRm.heliRings(id)[3];
  if (Math.abs(r1.x - r0.x - 10) > 0.01 || Math.abs(r1.z - r0.z + 5) > 0.01) fail("rings didn't follow movePlace");
  else ok("movePlace moves the start, slots and every ring together");
  AP.movePlace(id, x0, z0);
});

// ---------------------------------------------------------------- map drawing
guard("map", () => {
  const id = ROUTES[0], p = AP.place(id);
  putAt(p.x + 2, p.z + 2); A.actKey("race"); run(0.3); A.actKey("race"); run(0.3);   // (friend online: ENTER again starts now)
  for (let i = 0; i < 400 && phase() === "count"; i++) run(1 / 60);
  const calls = [];
  const g = new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => calls.push(k)), set: (o, k, v) => { o[k] = v; return true; } });
  A.drawActMini(g, P.player.pos.x, P.player.pos.z, 0.5, 1, 60);
  let rings = 0;
  A.drawActBig(() => {}, () => {}, () => rings++);
  if (!calls.includes("arc") || rings < 5) fail(`map drawing: mini ${calls.length} calls, big ${rings} rings`);
  else ok(`minimap draws the way to the next ring, the map shows ${rings} rings ahead`);
  A.actKey("quit"); run(0.3);
});

console.log(fails ? `\n${fails} FAILED` : "\nall heli race checks passed");
process.exit(fails ? 1 : 0);
