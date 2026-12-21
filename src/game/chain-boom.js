// Chain reactions (priority edit P3). Any explosion sets off the explodable things within CHAIN.r of it: cars
// (parked, police, any you're not in), traffic, police helicopters, explosive barrels and gas pumps. Each one goes off
// a short moment after the blast that reached it (CHAIN.gap), so a row of parked cars goes up one after another.
// Caps keep a big chain from tanking the frame rate: at most CHAIN.pending links wait at once (more in range just take
// the normal blast damage), and at most CHAIN.perWindow links go off per CHAIN.window seconds (the rest wait their turn).
// Barrels and pumps also go off under gunfire (CHAIN.barrelHits / pumpHits bullets). A blown barrel vanishes and comes
// back later when you're away; a blown pump burns for a while and can't blow again for CHAIN.pumpOff seconds.
// Online: every explosion in my game is sent with my state (netBooms, like gunfire); friends see and hear it, it knocks
// and hurts them if they're on foot next to it, and a barrel or pump it names is blown in their game too. A received
// boom never starts a chain there (the game it happened in runs the chain and sends every link).
import { camera, net, online } from "./00-scene.js";
import { car, vehicles } from "./04-vehicles.js";
import { player, session, spawnP } from "./05-player.js";
import { rr2, traffic } from "./07-traffic.js";
import { boomFx, camShake, damageTraffic, damageVehicle, explodeAt, explodeVehicle, set_camShake, simNow } from "./10-damage-explosions.js";
import { damagePoliceHeli, helis } from "./13-police-heli-hq.js";
import { knockPlayer } from "./16-onfoot-falls.js";
import { playerHurt } from "./18-combat-core.js";
import { HAZARDS, PROPS, setPropGone } from "./street-props.js";
import { sfxBoom } from "./37-audio.js";

export const CHAIN = { r: 7.5, gap: [0.18, 0.34], pending: 8, perWindow: 14, window: 2.5, barrelHits: 2, pumpHits: 4, pumpOff: 120, barrelBack: 90, burn: 25 };
export const chainStats = { links: 0, capped: 0, waited: 0, sent: 0, got: 0, maxPending: 0 };
export const netBooms = [];      // x, y, z, power, hazard id (-1 none) per explosion, sent with my state
const queue = [];                // { t, kind, o, by }
const recent = [];               // when the last links went off (for the per-window cap)
const mine = [];                 // [time, x, z] of my own explosions (a friend's copy of the same one is skipped)
let clock = 0, curHz = -1, barrels = [], barrelsN = -1;
const r1 = (v) => Math.round(v * 10) / 10;

function barrelList() {
  if (barrelsN !== PROPS.length) { barrels = PROPS.filter((p) => p.kind === "barrel"); barrelsN = PROPS.length; }
  return barrels;
}
// ids shared by every game (the city is built the same everywhere): barrel k → k, pump k → 1000 + k
const pumps = () => HAZARDS;
function hazardById(id) { return id >= 1000 ? pumps()[id - 1000] : id >= 0 ? barrelList()[id] : null; }

// every regular vehicle: parked cars and bikes, your own car, police cars, and friends' parked cars and police online
// (theirs blow in their game). Left out: a car someone is sitting in (yours or a friend's: it takes the normal blast
// damage instead, so nobody is killed outright by a chain), race cars mid-race and cars stored in a garage.
function canBlowCar(o) {
  if (o.wreck || o.racing || o.stored || o.chain) return false;
  if (o === car && session.mode !== "foot") return false;
  if (o.peerCar) { const p = net.peers.get(o.peerId); if (p && p.st && p.st.m === "d") return false; }
  return true;
}
function link(kind, o, by, k) {
  if (o.chain) return;
  if (queue.length >= CHAIN.pending) { chainStats.capped++; return; }
  o.chain = true;
  queue.push({ t: clock + rr2(CHAIN.gap[0], CHAIN.gap[1]) + k * 0.07, kind, o, by });
  chainStats.maxPending = Math.max(chainStats.maxPending, queue.length);
}
// called by explodeAt for every explosion in my game
export function afterBoom(x, y, z, power, src, by) {
  mine.push([clock, x, z]); if (mine.length > 24) mine.shift();
  if (online() && netBooms.length < 50) { netBooms.push(r1(x), r1(y), r1(z), r1(power), curHz); chainStats.sent++; }
  curHz = -1;
  const R2 = CHAIN.r * CHAIN.r, near = (px, pz) => (px - x) * (px - x) + (pz - z) * (pz - z) < R2;
  let k = 0;
  for (const o of vehicles) if (o !== src && canBlowCar(o) && near(o.pos.x, o.pos.z) && Math.abs(o.pos.y - y) < CHAIN.r) link("car", o, by, k++);
  for (const t of traffic) if (t.mode !== "off" && !t.wreck && !t.chain && near(t.pos.x, t.pos.z)) link("traffic", t, by, k++);
  for (const h of helis) if (h.on && !h.dead && !h.chain && Math.hypot(h.pos.x - x, h.pos.y - y, h.pos.z - z) < CHAIN.r) link("heli", h, by, k++);
  for (const p of barrelList()) if (!p.gone && !p.chain && near(p.x, p.z) && Math.abs(p.y - y) < 4) link("barrel", p, by, k++);
  for (const h of pumps()) if (h.off <= clock && !h.chain && near(h.x, h.z) && Math.abs(h.y - y) < 4) link("pump", h, by, k++);
}
function fire(q) {
  const o = q.o;
  o.chain = false;
  recent.push(clock); chainStats.links++;
  if (q.kind === "car") {
    if (o.wreck || o.racing || o.stored) return;
    if (o.remote) { damageVehicle(o, 400, o.pos.x, o.pos.z, q.by); return; }   // a friend's car or a friend's police car: it blows in their game
    if (q.by) o.blameT = simNow;   // the next blast counts as yours (explodeAt reads blameT)
    explodeVehicle(o);
  } else if (q.kind === "traffic") {
    if (o.wreck || o.mode === "off") return;
    damageTraffic(o, 400);
    explodeAt(o.pos.x, o.pos.z, 1, null, q.by);
  } else if (q.kind === "heli") {
    if (o.on && !o.dead) damagePoliceHeli(o, 9999, q.by);
  } else if (q.kind === "barrel") blowBarrel(o, q.by);
  else if (q.kind === "pump") blowPump(o, q.by);
}
function blowBarrel(p, by) {
  if (p.gone) return;
  setPropGone(p, true); p.backT = clock + CHAIN.barrelBack; p.hits = 0;
  curHz = barrelList().indexOf(p);
  explodeAt(p.x, p.z, 1, null, by, p.y + 0.6);
}
function blowPump(h, by) {
  if (h.off > clock) return;
  h.off = clock + CHAIN.pumpOff; h.burn = CHAIN.burn; h.hits = 0;
  curHz = 1000 + pumps().indexOf(h);
  explodeAt(h.x, h.z, 1.4, null, by, h.y + 1.2);
}
// a bullet from a to b (stops where it hit): barrels and pumps on the way take a hit
export function shotHazards(a, b) {
  // yours if it came from right where you are (cops shoot too)
  const me = session.mode === "foot" ? player.pos : car.pos, by = Math.hypot(a.x - me.x, a.z - me.z) < 5;
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L2 = dx * dx + dy * dy + dz * dz;
  if (L2 < 0.01) return;
  const hit = (x, y, z, r) => {
    let u = ((x - a.x) * dx + (y - a.y) * dy + (z - a.z) * dz) / L2; u = Math.max(0, Math.min(1, u));
    const px = a.x + dx * u - x, py = a.y + dy * u - y, pz = a.z + dz * u - z;
    return px * px + py * py + pz * pz < r * r;
  };
  for (const p of barrelList()) if (!p.gone && !p.chain && hit(p.x, p.y + 0.46, p.z, 0.5) && ++p.hits >= CHAIN.barrelHits) link("barrel", p, by, 0);
  for (const h of pumps()) if (h.off <= clock && !h.chain && hit(h.x, h.y + 1, h.z, 0.75) && ++h.hits >= CHAIN.pumpHits) link("pump", h, by, 0);
}
// every frame (from updateRockets)
export function updateChain(dt) {
  clock += dt;
  while (recent.length && recent[0] < clock - CHAIN.window) recent.shift();
  for (let i = 0; i < queue.length; i++) {
    const q = queue[i];
    if (q.t > clock) continue;
    if (recent.length >= CHAIN.perWindow) { q.t = recent[0] + CHAIN.window + 0.05; chainStats.waited++; continue; }   // too many lately: wait
    queue.splice(i--, 1);
    fire(q);
  }
  // barrels come back once you're away; pumps burn a while after they blow
  const cx = camera.position.x, cz = camera.position.z;
  for (const p of barrelList())
    if (p.gone && clock > p.backT && Math.hypot(p.bx - cx, p.bz - cz) > 40) setPropGone(p, false);
  for (const h of pumps()) {
    if (h.burn <= 0) continue;
    h.burn -= dt; h.fxT = (h.fxT || 0) - dt;
    if (h.fxT > 0 || Math.hypot(h.x - cx, h.z - cz) > 150) continue;
    h.fxT = 0.06;
    spawnP(h.x + rr2(-0.4, 0.4), h.y + 1.2, h.z + rr2(-0.4, 0.4), rr2(-0.4, 0.4), rr2(2, 3.5), rr2(-0.4, 0.4), rr2(0.3, 0.6), 0.5, Math.random() < 0.5 ? 0xff7a1a : 0xffc23a);
    if (Math.random() < 0.4) spawnP(h.x, h.y + 2.2, h.z, rr2(-0.3, 0.3), rr2(1.5, 2.5), rr2(-0.3, 0.3), rr2(0.35, 0.6), rr2(1, 1.6), 0x2a2a2e);
  }
}
// a friend's explosions (their state message's bm): show and play them, blow the barrel or pump they name, and knock
// and hurt me if I'm on foot right there. Nothing chains from them here.
export function peerBooms(bm, safe = false) {   // safe (40.2): a passive player in it: the blast shows, nobody is hurt
  for (let i = 0; i + 4 < bm.length; i += 5) {
    const x = bm[i], y = bm[i + 1], z = bm[i + 2], power = bm[i + 3] || 1, id = bm[i + 4];
    chainStats.got++;
    const h = hazardById(id);
    if (h && id >= 1000) { h.off = clock + CHAIN.pumpOff; h.burn = CHAIN.burn; h.hits = 0; h.chain = false; }
    else if (h) { if (!h.gone) setPropGone(h, true); h.backT = clock + CHAIN.barrelBack; h.chain = false; }
    // the same blast already went off here (a wrecked traffic car both games saw): no second one
    if (mine.some(([t, mx, mz]) => clock - t < 1.5 && Math.hypot(mx - x, mz - z) < 4)) continue;
    sfxBoom(x, y, z, power);
    boomFx(x, Math.max(0.3, y), z, power);
    const cd = Math.hypot(camera.position.x - x, camera.position.z - z);
    set_camShake(Math.max(camShake, 1.2 * (1 - Math.min(1, cd / 60))));
    if (session.mode === "foot" && !safe) {
      const dx = player.pos.x - x, dz = player.pos.z - z, d = Math.hypot(dx, dz);
      if (d < 10 && Math.abs(player.pos.y - y) < 6) { playerHurt(130 * (1 - d / 10), x, z); knockPlayer((dx / (d || 1)) * 12, (dz / (d || 1)) * 12, 12); }
    }
  }
}
export function takeBooms() { if (!netBooms.length) return null; const a = netBooms.slice(); netBooms.length = 0; return a; }
// tests
export function chainPending() { return queue.length; }
export function resetChain() {
  for (const q of queue) q.o.chain = false;
  queue.length = 0; recent.length = 0; mine.length = 0; netBooms.length = 0; curHz = -1;
  for (const k in chainStats) chainStats[k] = 0;
  for (const p of barrelList()) { p.hits = 0; p.chain = false; if (p.gone) setPropGone(p, false); }
  for (const h of pumps()) { h.off = 0; h.burn = 0; h.hits = 0; h.chain = false; }
}
