// On foot you can't walk through a friend's car online (his report, Dec 14: standing inside PLAYER42's parked car with
// the "ride along" prompt showing). Friends' cars are drawn from the network and live in remoteVehs, not in vehicles,
// so the on-foot push and the "standing on a roof" test never saw them. Headless, real game code: a friend's car
// (built the way the online code builds one) stands in an open spot, and you walk and sprint into it from 8 sides at
// 60, 30 and 20 frames a second; then the friend's car drives slowly through where you stand, and last you drop onto
// its roof. Fails if your centre ends up inside the car's body in any frame, or you can't stand on the roof.
// A car of your own world gets the same walk-in test, so the shared push still works for both.
// Exit code 1 on any failure.   npm run check:peercar
import { bootGame } from "./headless.mjs";
const m = await bootGame();
await m["39"].warmupAll();
const { ui } = await import("../src/game/ctx.js");
ui.menuCtl.current = { isOpen: false, open: () => {}, close: () => {} };
const Sc = await import("../src/game/00-scene.js");
const L = m["01"], CB = m["02"], V = m["04"], P = m["05"], K = m["06"].keys, S = m["35"], W = m["11"], C = m["18"];
const OS = await import("../src/game/31-online-sync.js");
C.set_god(true);
const player = P.player;
// no traffic for this test: a passing car shoves you too, and could squeeze you back against the parked one
// (the traffic pool can bring cars back, so it's cleared every frame)
const noTraffic = () => { for (const t of m["07"].traffic) if (t.mode !== "off") { t.mode = "off"; if (t.group) t.group.visible = false; } };
noTraffic();
let bad = 0;
const fail = (s) => { bad++; console.log("FAIL " + s); };
const ok = (s) => console.log("ok   " + s);

// an open, flat spot: nothing within 14 m, ground level
function openSpot() {
  const B = L.PLAY, cx = (B.x0 + B.x1) / 2, cz = (B.z0 + B.z1) / 2;   // the play area of whichever map is built
  for (let r = 0; r < 900; r += 12) for (let a = 0; a < 6.28; a += 0.4) {
    const x = Math.cos(a) * r + cx + 40, z = Math.sin(a) * r + cz + 40;
    if (x < B.x0 + 30 || x > B.x1 - 30 || z < B.z0 + 30 || z > B.z1 - 30) continue;
    if (L.nearColliders(x, z, 15).some((c) => !c.off && c.x1 > x - 14 && c.x0 < x + 14 && c.z1 > z - 14 && c.z0 < z + 14)) continue;
    const g = CB.groundHeightAt(x, z);
    if ([[6, 0], [-6, 0], [0, 6], [0, -6]].some(([dx, dz]) => Math.abs(CB.groundHeightAt(x + dx, z + dz) - g) > 0.05)) continue;
    if (V.vehicles.some((v) => Math.hypot(v.pos.x - x, v.pos.z - z) < 16)) continue;
    return { x, z, g };
  }
  return null;
}
const sp = openSpot();
if (!sp) { console.log("FAIL no open spot found for the test"); process.exit(1); }

const friend = OS.buildRemoteVehicle({ k: "tr", ty: 0, c: 0x1f7a8a });
friend.peerId = "test"; friend.peerCar = true;
const inside = (v, x, z, m = 0.05) => {
  const dx = x - v.pos.x, dz = z - v.pos.z, c = Math.cos(v.heading), s = Math.sin(v.heading);
  return Math.abs(dx * c - dz * s) < v.halfW - m && Math.abs(dx * s + dz * c) < v.halfL - m;
};
function place(v, x, z, h) { v.pos.set(x, CB.groundHeightAt(x, z), z); v.heading = h; v.vel.set(0, 0, 0); v.group.position.copy(v.pos); v.group.rotation.set(0, h, 0); v.group.visible = true; }
// the online sync fills remoteVehs every frame (after people move), so the friend's car is in it when you walk
const frame = (dt, t, remote) => { noTraffic(); Sc.remoteVehs.length = 0; if (remote) Sc.remoteVehs.push(remote); C.pl.hp = 100; W.law.stars = 0; W.law.heat = 0; S.step(dt, t); };
P.session.mode = "foot"; V.set_car(V.ownCar);
// park your own car well away so it's not in the test
place(V.ownCar, sp.x + 300 * (sp.x > (L.PLAY.x0 + L.PLAY.x1) / 2 ? -1 : 1), sp.z, 0);
let simT = 0;
function walkIn(v, remote, label) {
  let worst = 0, n = 0;
  for (const fps of [60, 30, 20]) for (let side = 0; side < 8; side++) for (const sprint of [false, true]) {
    const a = side * Math.PI / 4 + 0.2, d = 6;
    for (const k in K) K[k] = false;
    player.down = 0; player.air = null; player.getup = null; player.tumble = null; player.climb = null; player.vel.set(0, 0, 0); player.seat = 0;
    const px = v.pos.x + Math.sin(a) * d, pz = v.pos.z + Math.cos(a) * d;
    player.pos.set(px, CB.groundHeightAt(px, pz), pz);
    const h = Math.atan2(v.pos.x - px, v.pos.z - pz);
    player.heading = h; if (C.set_camYaw) { C.set_camDist(3); C.set_camYaw(h); }
    K.f = true; K.nitro = sprint;
    for (let f = 0; f < 3 * fps; f++) {
      simT += 1 / fps; frame(1 / fps, simT, remote);
      if (P.session.mode !== "foot") break;
      if (player.pos.y > v.pos.y + 0.9) continue;   // (climbed up onto it: that's fine)
      if (inside(v, player.pos.x, player.pos.z)) {
        n++;
        const dx = player.pos.x - v.pos.x, dz = player.pos.z - v.pos.z, c = Math.cos(v.heading), s = Math.sin(v.heading);
        worst = Math.max(worst, Math.min(v.halfW - Math.abs(dx * c - dz * s), v.halfL - Math.abs(dx * s + dz * c)));
      }
    }
  }
  if (n) fail(`${label}: you walked into it (${n} frames, up to ${worst.toFixed(2)} m inside)`);
  else ok(`${label}: walking and sprinting into it from 8 sides at 60/30/20 fps, you stop at its side`);
}

// first: your own world's car: same push as before
place(V.ownCar, sp.x, sp.z, -0.4);
walkIn(V.ownCar, null, "a car of your own world");
place(V.ownCar, sp.x + 300 * (sp.x > (L.PLAY.x0 + L.PLAY.x1) / 2 ? -1 : 1), sp.z, 0);
friend.group.visible = true;
place(friend, sp.x, sp.z, 0.6);
walkIn(friend, friend, "a friend's parked car");

// their car rolls slowly through where you stand: you get pushed aside, never left inside it
{
  for (const k in K) K[k] = false;
  let n = 0;
  for (const fps of [60, 20]) {
    place(friend, sp.x - 8, sp.z, Math.PI / 2);
    player.pos.set(sp.x, sp.g, sp.z + 0.3); player.vel.set(0, 0, 0); player.heading = 0;
    for (let f = 0; f < 4 * fps; f++) {
      friend.pos.x += 4 / fps; friend.vel.set(4, 0, 0); friend.group.position.copy(friend.pos);
      simT += 1 / fps; frame(1 / fps, simT, friend);
      if (player.pos.y < friend.pos.y + 0.9 && inside(friend, player.pos.x, player.pos.z)) n++;
    }
  }
  if (n) fail(`a friend's car rolling through where you stand left you inside it (${n} frames)`);
  else ok("a friend's car rolling through where you stand pushes you aside");
}

// standing on a friend's car roof works like on any car
{
  place(friend, sp.x, sp.z, 0);
  for (const k in K) K[k] = false;
  const top = friend.pos.y + P.vehTop(friend);
  player.pos.set(sp.x, top + 1.2, sp.z); player.vel.set(0, 0, 0);
  player.air = null;
  for (let f = 0; f < 90; f++) { simT += 1 / 60; frame(1 / 60, simT, friend); }
  if (player.pos.y < top - 0.5) fail(`dropping onto a friend's car you fell into it (y ${player.pos.y.toFixed(2)}, roof ${top.toFixed(2)})`);
  else ok("you can stand on a friend's car roof");
}

// once their car is gone from the network (not in remoteVehs) it stops blocking you
{
  place(friend, sp.x, sp.z, 0);
  for (const k in K) K[k] = false;
  player.pos.set(sp.x, sp.g, sp.z); player.vel.set(0, 0, 0); player.air = null;
  for (let f = 0; f < 10; f++) { simT += 1 / 60; frame(1 / 60, simT, null); }
  if (Math.hypot(player.pos.x - sp.x, player.pos.z - sp.z) > 0.2) fail("a friend's car that has left still pushes you");
  else ok("a friend's car that has left no longer blocks you");
  friend.group.visible = false;
}


// Two players can join at the same spawn, including at low frame rates.
// Exercise the packet path as well as collision and the rendered transforms.
{
  const A = await import("../src/game/23-online.js"), n = Sc.net;
  let state, worlds = 0;
  Object.assign(n, { state: "on", id: "a", host: "a", ws: {
    readyState: 1, bufferedAmount: 65536,
    send(data) {
      const packet = JSON.parse(data);
      if (packet.t === "s") state = packet;
      if (packet.t === "w") worlds++;
    },
  } });
  A.addPeer("b", "Teammate");
  const peer = n.peers.get("b");
  const tick = () => OS.netTick(1/20, simT += .05);
  P.session.mode = "drive";
  for (const angle of [0, .4, Math.PI / 2, Math.PI]) {
    place(V.car, sp.x, sp.z, 0);
    A.sendState();
    state.f = "b"; state.v.h = angle;
    A.peerState(state);
    peer.vh = angle;
    tick();
    const dx = V.car.pos.x - peer.veh.pos.x, dz = V.car.pos.z - peer.veh.pos.z;
    if (Math.hypot(dx, dz) < V.car.halfW + peer.veh.halfW - .001 ||
        V.car.group.position.distanceTo(V.car.pos) > .01) fail("coincident cars at " + angle);
  }
  if (worlds) fail("queued stale traffic during congestion");
  n.ws.bufferedAmount = 0; n.worldT = 0; tick();
  if (worlds !== 1) fail("traffic did not recover");
  place(V.car, sp.x + 12, sp.z, 0);
  P.session.mode = "foot";
  player.down = 0; player.air = null; player.pos.set(sp.x, sp.g, sp.z);
  player.rig.g.position.copy(player.pos);
  player.heading = 0; player.animSpeed = 3; player.vel.set(3, 0, 0);
  A.sendState();
  if (state.mv?.[0] !== 3 || state.mv[1] !== 0) fail("strafe vector not sent");
  const foot = { ...state, f: "b", p: [sp.x, sp.g, sp.z], sp: 0, mv: [0, 0], tl: 0 };
  peer.x = sp.x; peer.y = sp.g; peer.z = sp.z;
  A.peerState(foot); tick();
  if (peer.veh.group.visible || Sc.remoteVehs.includes(peer.veh)) fail("phantom teammate car after exit");
  if (player.pos.x > sp.x - .73 || Math.abs(player.rig.g.position.x - player.pos.x) > .01)
    fail("coincident players or late pose");
  player.pos.set(sp.x, sp.g, sp.z);
  peer.y = sp.g + 4;
  A.peerState({ ...foot, p: [sp.x, peer.y, sp.z] }); tick();
  if (player.pos.x !== sp.x || player.pos.z !== sp.z) fail("pushed by player upstairs");
  if (!bad) ok("online car and foot spawn separation, floors, pose, strafe and queue recovery");
  // The rig label is a private canvas texture. Tank tread textures are
  // cloned for independent scrolling. Neither is freed by material.dispose().
  A.removePeer("b");
  const roots = Sc.scene.children.length;
  const disposed = new Map();
  function watch(texture) {
    if (!texture || disposed.has(texture)) throw Error("missing or reused private texture");
    disposed.set(texture, 0);
    texture.addEventListener("dispose", () => disposed.set(texture, disposed.get(texture) + 1));
  }
  for (let i = 0; i < 12; i++) {
    A.addPeer("b", "Teammate");
    const p = n.peers.get("b");
    watch(p.rig.label.material.map);
    const tank = { k: "tank", c: 0x556345, x: sp.x, y: sp.g, z: sp.z, h: 0 };
    A.peerState({ ...foot, lk: null, v: tank });
    const tracks = p.veh.treads.map(t => t.tex);
    tracks.forEach(watch);
    A.peerState({ ...foot, lk: null, v: tank });
    if (tracks.some(t => disposed.get(t))) fail("released an active tread");
    if (i % 2 === 0) {
      A.peerState({ ...foot, lk: null, v: { ...tank, k: "own" } });
      if (tracks.some(t => disposed.get(t) !== 1)) fail("tank swap leaked treads");
    }
    A.removePeer("b");
    A.removePeer("b");
  }
  if (disposed.size !== 36 || [...disposed.values()].some(count => count !== 1)) fail("peer texture disposal count");
  if (Sc.scene.children.length !== roots || n.peers.has("b")) fail("peer scene leak");
  if (!bad) ok("12 disconnects and 6 swaps released all 36 private textures once");

  // A second teammate on the other side can undo the first contact.
  // Exercise both insertion orders and stale packets for several frames.
  for (const ids of [["b","c"],["c","b"]]) {
    for (const drive of [true,false]) {
      P.session.mode = drive ? "drive" : "foot";
      place(V.car, sp.x + (drive ? 0 : 12), sp.z, 0);
      player.pos.set(sp.x,sp.g,sp.z);
      player.rig.g.position.copy(player.pos);
      player.vel.set(0,0,0);
      A.sendState();
      for (const id of ids) {
        const x = sp.x + (id === "b" ? -1 : 1) * (drive ? V.car.halfW * 1.95 : .5);
        A.addPeer(id, "Teammate");
        const v = drive ? { ...state.v, x, y: sp.g, z: sp.z, h: 0, vx: 0, vz: 0 } : null;
        A.peerState({ ...state, f: id, p: [x,sp.g,sp.z], v, sp: 0, mv: [0,0], tl: 0 });
        n.peers.get(id).rt -= .14;
      }
      for (let i = 0; i < 10; i++) {
        tick();
        for (const p of n.peers.values()) {
          if (drive) {
            if (Math.abs(V.car.pos.x-p.veh.pos.x) < V.car.halfW + p.veh.halfW - .001) fail("car squeeze");
            if (Math.abs(p.veh.pos.x-p.veh.group.position.x) > .001 || Math.abs(p.tag.position.x-p.veh.pos.x) > .001)
              fail("rendered teammate car or tag lagged correction");
            if (Math.abs(p.vx-p.st.v.x) > .001) fail("correction moved network anchor");
          } else {
            if (Math.hypot(player.pos.x-p.x,player.pos.z-p.z) < .739) fail("foot squeeze");
            if (Math.hypot(player.pos.x-sp.x,player.pos.z-sp.z) > .75) fail("large foot correction");
          }
        }
      }
      A.clearPeers();
    }
  }
  if (!bad) ok("three-player car and foot gaps in both join orders under 140 ms packet age");
  // A second position-only contact cannot shove the remote proxy through
  // a wall or add another impact impulse.
  const { constrainPeerPush } = await import("../src/game/peer-contact.js");
  place(friend, sp.x, sp.z, 0);
  const wallX = sp.x + friend.halfW + .5;
  L.addCollider(wallX, wallX + .15, sp.z - 6, sp.z + 6, sp.g + 8, sp.g - 1);
  friend.vel.set(4,0,0);
  friend.pos.x += 1;
  constrainPeerPush(friend, sp.x, sp.z, null);
  if (friend.pos.x + friend.halfW > wallX || friend.vel.x !== 4) fail("wall or impulse during proxy separation");
  L.lastCollider.off = true;

  // Reproduce uneven delivery of 12 Hz position snapshots at constant
  // speed. Measure displayed velocity after the initial second, then lose
  // the connection and check that extrapolation stops.
  const clock = performance.now;
  let now = 0;
  performance.now = () => now * 1000;
  try {
    P.session.mode = "foot";
    for (const kind of ["own", "heli", "foot"]) {
      const speed = kind === "foot" ? 5 : 25, climb = kind === "heli" ? 5 : 0;
      let seq = 0, prevX, prevY, err = 0, vert = 0, count = 0, last;
      A.addPeer("b", "Teammate");
      const p = n.peers.get("b");
      for (let i=0; i<240; i++) {
        now = i/60;
        if (now >= seq/12 + [0,.055,.015,.065,.02,.04][seq%6]) {
          const x = sp.x + 25 + seq/12 * speed, y = sp.g + (climb ? 30 : 0) + seq/12 * climb;
          const v = kind === "foot" ? null : { k:kind, x, y, z:sp.z, h:1.57, vx:speed, vy:climb, vz:0, steer:.35, hp:100, c:0x123456 };
          last = x;
          A.peerState({ ...foot, m:v ? "d" : "f", p:[x,y,sp.z], sp:speed, mv:[speed,0], v });
          seq++;
        }
        OS.netTick(1/60, now);
        const { x,y } = p.veh ? p.veh.pos : p;
        if (i>60) {
          err += ((x-prevX)*60-speed)**2;
          vert += ((y-prevY)*60-climb)**2;
          count++;
        }
        prevX = x; prevY = y;
      }
      const rms = Math.sqrt(err/count), vertical = Math.sqrt(vert/count);
      if (!(rms < speed * .14 && vertical < .75)) fail(kind + " jitter " + rms + " / " + vertical);
      else ok(kind + " speed RMS error " + rms.toFixed(2) + " m/s, vertical " + vertical.toFixed(2));
      if (kind === "own") {
        const wheel = p.veh.wheels.find(w => w.front);
        if (Math.abs(wheel.g.rotation.y-.35) > .01 || wheel.t.rotation.x !== wheel.h.rotation.x) fail("remote steering");
      }
      for (let i=0; i<90; i++) { now += 1/60; OS.netTick(1/60, now); }
      const end = p.veh ? p.veh.pos.x : p.x;
      if (Math.abs(end - last - .2*speed) > .02) fail(kind + " kept moving after packet loss");
      A.clearPeers();
    }
  } finally { performance.now = clock; }
}
console.log(bad ? `\n${bad} problem(s)` : "\nall friend-car checks passed");
process.exit(bad ? 1 : 0);
