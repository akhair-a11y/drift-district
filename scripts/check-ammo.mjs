// Priority edit P7 (ammo economy) in the real game code:
//  1. more ammo to start with, and a respawn still tops you up to half of it;
//  2. some downed cops (not all) drop an ammo box; walking or driving over it gives two magazines for the gun in
//     your hands (pistol rounds for a melee weapon or the rocket launcher); a box goes after its time; a friend's
//     officers don't drop in your game;
//  3. the "3INCH PUNISHER" gun shop stands on its own empty lot (no other building or collider in it), its door
//     faces the street, the walk from the pavement to the counter ring is open and nothing is drawn across the doorway;
//  4. on the ring, E opens the menu (the prompt says so); not while wanted; ESC / E / walking off closes it;
//  5. everything is free (R14, 2026-12-15): with $0 you can take any gun, it comes loaded with a box of rounds,
//     costs nothing and stays yours after a reload (saved); ammo boxes add rounds up to a cap for free; ammo for a
//     gun you don't have is refused; TAKE EVERYTHING gives every gun, loaded, ammo filled to the cap, and leaves the
//     cash untouched; every item in the menu shows price 0; one-handed / two-handed is shown from the stage 14 split;
//  6. the shop is on the GPS list and the cost per frame is tiny;
//  7. new players start with $5,000 and older saves below it are topped up to it once.
// Exit code 1 on any failure.   npm run check:ammo
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const store = {};
globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
const G = await import("../src/game/gunshop.js");
const WR = await import("../src/game/38-wrestling.js");
const H = await import("../src/game/handed.js");
const GPS = await import("../src/game/gps.js");
const { ui } = await import("../src/game/ctx.js");
const P = m["05"], C = m["18"], L = m["01"], LW = m["14"], W = m["11"], S = m["35"], K = m["06"].keys;
const pl = P.player, cp = C.pl;
let bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
m["07"].traffic.length = 0;
const calm = () => { W.law.stars = 0; W.law.heat = 0; W.law.reports.length = 0; cp.hp = 100; };
let menu = null; ui.setGunUI = (s) => { menu = s; };

/* ---- 1. starting ammo ---- */
const want = { pistol: 180, smg: 300, rifle: 270, shotgun: 54, rpg: 30 }, was = { pistol: 120, smg: 210, rifle: 180, shotgun: 36, rpg: 24 };
for (const id in want) {
  if (C.START_AMMO[id] < want[id]) fail(`${id}: starts with ${C.START_AMMO[id]} spare rounds (want ${want[id]})`);
  if (C.START_AMMO[id] <= was[id]) fail(`${id}: no more ammo than before`);
}
if (cp.inv.pistol.res !== C.START_AMMO.pistol) fail(`pistol spare rounds ${cp.inv.pistol.res} on a fresh start`);
cp.inv.smg.mag = 0; cp.inv.smg.res = 10;
LW.respawnPlayer();
if (cp.inv.smg.res !== Math.round(C.START_AMMO.smg / 2)) fail(`respawn tops the SMG up to ${cp.inv.smg.res} (want half the start)`); else ok(`more ammo to start (pistol ${C.START_AMMO.pistol}, SMG ${C.START_AMMO.smg}, rifle ${C.START_AMMO.rifle}); a respawn tops up to half`);

/* ---- 2. cop drops ---- */
let seed = 7; const rnd = Math.random; Math.random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const peds = m["08"].peds, cop = peds[0];
P.session.mode = "foot"; pl.pos.set(500, 0, 500);
let dropsN = 0;
const live = () => G.drops.filter((d) => d.on).length;
for (let k = 0; k < 200; k++) {
  G.clearDrops();
  cop.cop = true; cop.remote = false; cop.ko = false; cop.state = "cop"; cop.pos.set(40, 0, 40);
  G.stepAmmoDrops(0.016, 0);
  cop.ko = true; cop.state = "down";
  G.stepAmmoDrops(0.016, 0); G.stepAmmoDrops(0.016, 0);    // one roll per takedown, not one per frame
  dropsN += live();
}
const rate = dropsN / 200;
if (rate < 0.25 || rate > 0.55) fail(`downed cops drop ammo ${Math.round(rate * 100)}% of the time (want some, not all: 25..55%)`); else ok(`${Math.round(rate * 100)}% of downed cops drop an ammo box`);
// a friend's officer never drops in your game; an ordinary pedestrian never drops
G.clearDrops();
cop.remote = true; cop.ko = false; G.stepAmmoDrops(0.016, 0); cop.ko = true; for (let k = 0; k < 30; k++) { cop._ammoRoll = false; G.stepAmmoDrops(0.016, 0); }
cop.remote = false; cop.cop = false; cop.ko = false; G.stepAmmoDrops(0.016, 0); cop.ko = true; for (let k = 0; k < 30; k++) { cop._ammoRoll = false; G.stepAmmoDrops(0.016, 0); }
if (live()) fail("a friend's officer or a pedestrian dropped an ammo box"); else ok("only your own downed officers drop boxes");
Math.random = () => 0;    // force a drop
cop.cop = true; cop.ko = false; G.stepAmmoDrops(0.016, 0); cop.ko = true; cop.state = "down"; G.stepAmmoDrops(0.016, 0);
const d = G.drops.find((q) => q.on);
if (!d) fail("no drop with a sure roll");
else {
  // pick it up on foot with the rifle in hand
  cp.wi = C.WI.rifle; const r0 = cp.inv.rifle.res;
  pl.pos.set(d.x + 3, 0, d.z); G.stepAmmoDrops(0.016, 1);
  if (!d.on) fail("the box was picked up from 3 m away");
  pl.pos.set(d.x + 0.8, 0, d.z); G.stepAmmoDrops(0.016, 1);
  if (d.on) fail("walking onto the box didn't pick it up");
  else if (cp.inv.rifle.res !== r0 + C.WEAPONS[C.WI.rifle].mag * 2) fail(`the box gave ${cp.inv.rifle.res - r0} rifle rounds (want two magazines)`);
  else ok(`walking over a box: +${cp.inv.rifle.res - r0} rifle rounds (two magazines)`);
  // melee in hand: pistol rounds; in a car: drive over it
  pl.pos.set(500, 0, 500);
  cop.ko = false; G.stepAmmoDrops(0.016, 0); cop.ko = true; G.stepAmmoDrops(0.016, 0);
  const d2 = G.drops.find((q) => q.on);
  cp.wi = C.WI.bat; const p0 = cp.inv.pistol.res;
  P.session.mode = "drive"; m["04"].car.pos.set(d2.x + 2, 0, d2.z); G.stepAmmoDrops(0.016, 1);
  if (d2.on) fail("driving over the box didn't pick it up");
  else if (cp.inv.pistol.res !== p0 + 24) fail(`with a bat in hand the box gave ${cp.inv.pistol.res - p0} pistol rounds (want 24)`);
  else ok("driving over a box with a bat in hand: +24 pistol rounds");
  P.session.mode = "foot";
  // a box goes after its time
  cop.ko = false; G.stepAmmoDrops(0.016, 0); cop.ko = true; G.stepAmmoDrops(0.016, 0);
  pl.pos.set(500, 0, 500);
  for (let t = 0; t < G.AMMO_DROP.life + 1; t += 0.5) G.stepAmmoDrops(0.5, t);
  if (live()) fail("an ammo box outlived its time"); else ok(`a box goes after ${G.AMMO_DROP.life} s`);
}
Math.random = rnd; cop.cop = false; cop.ko = false;

/* ---- 3. the building ---- */
const GS = G.GUNSHOP;
if (!GS) { fail("the gun shop wasn't built"); process.exit(1); }
const zone = L.zoneAt(GS.x, GS.z), bi = L.blockIdx(GS.x), bj = L.blockIdx(GS.z);
const NEWM = (await import("../src/game/map-mode.js")).NEWMAP;   // the redeveloped map (stage 27): its own site, no grid blocks
const RN = await import("../src/game/road-net.js");
if (NEWM) { const sp = G.shopSpot(); if (Math.hypot(GS.x - sp.x, GS.z - sp.z) > 0.01) fail("the shop is not on its site"); }
else if (bi !== GS.block[0] || bj !== GS.block[1]) fail(`the shop is not on block ${GS.block}`);
// nothing else stands on the lot: every collider in or near it is the shop's own (walls, counter, shelves, bench)
const mine = (c) => c.x0 >= GS.x0 - 0.01 && c.x1 <= GS.x1 + 0.01 && c.z0 >= GS.z0 - 0.01 && c.z1 <= GS.z1 + 0.01
  || ((c.y0 || 0) > 2 && c.x0 >= GS.x0 - 1 && c.x1 <= GS.x1 + 1 && c.z0 >= GS.z0 - 1.5 && c.z1 <= GS.z1 + 1);   // or the shop's own roof slab (it overhangs the walls a little)
const strangers = L.colliders.filter((c) => !mine(c) && c.x1 > GS.x0 - 0.3 && c.x0 < GS.x1 + 0.3 && c.z1 > GS.z0 - 1.5 && c.z0 < GS.z1 + 0.3);
if (strangers.length) fail(`${strangers.length} other collider(s) overlap the shop's lot`); else ok(`the shop stands on its own lot (block ${bi},${bj}, ${zone})`);
// where the pavement ends in front of the door (the old map: the block's edge; the new map: the street's sidewalk)
let blockZ0 = L.bx0(bj);
if (NEWM) for (let z = GS.z0 - 0.5; z > GS.z0 - 40; z -= 0.25) { const q = RN.nearestRoad(GS.x, z, 30); if (q && q.d < RN.NET.edges[q.e].w / 2 + RN.NET.edges[q.e].walk) { blockZ0 = z - 1.5; break; } }
if (GS.z0 - blockZ0 < 2.9) fail("the shop front reaches into the pavement");
// walk in from the pavement to the ring: no collider on the way
const path = [];
for (let z = blockZ0 + 1.5; z <= GS.rz; z += 0.25) path.push(z);
const blocked = path.filter((z) => L.colliders.some((c) => GS.x + 0.35 > c.x0 && GS.x - 0.35 < c.x1 && z > c.z0 - 0.35 && z < c.z1 + 0.35 && (c.y0 || 0) < 1.5));
if (blocked.length) fail(`the walk from the pavement to the counter is blocked at z ${blocked[0].toFixed(2)}`); else ok("open walk from the pavement through the door to the counter ring");
// really walk it with the game's own movement
calm(); P.session.mode = "foot"; pl.air = null; pl.down = 0; pl.vel.set(0, 0, 0);
pl.pos.set(GS.x, 0, blockZ0 + 1.5); pl.heading = 0; C.mouse.r = false;
for (const k of ["f", "b", "l", "r", "hb", "nitro", "atk"]) K[k] = false;
let t = 0;
const face = () => { pl.heading = Math.atan2(GS.rx - pl.pos.x, GS.rz - pl.pos.z); };
K.f = true;
for (let i = 0; i < 600 && Math.hypot(pl.pos.x - GS.rx, pl.pos.z - GS.rz) > 0.6; i++) { face(); S.step(1 / 60, (t += 1 / 60)); }
K.f = false;
for (let i = 0; i < 30; i++) S.step(1 / 60, (t += 1 / 60));
if (!G.nearGunRing()) fail(`walking in stops short of the ring (${Math.hypot(pl.pos.x - GS.rx, pl.pos.z - GS.rz).toFixed(2)} m away)`); else ok("walked from the street onto the counter ring");

// what you see matches where you walk: from the counter, nothing drawn closes the doorway (a wall face drawn
// across the open door once looked like a wall that you could walk through)
{
  const THREE = await import("three");
  const { scene } = await import("../src/game/00-scene.js");
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3(), lot = new THREE.Box3(new THREE.Vector3(GS.x0 - 1, -0.5, GS.z0 - 2), new THREE.Vector3(GS.x1 + 1, GS.H + 3, GS.z1 + 1));
  const near = [];
  scene.traverse((o) => { if (o.isMesh && o.visible && !o.isSkinnedMesh && (box.setFromObject(o), lot.intersectsBox(box)) && lot.containsBox(box.expandByScalar(-0.001))) near.push(o); });
  const ray = new THREE.Raycaster();
  // R52. Probe the letters, roof lip and post lines from the street. A tie
  // can flicker even if the raycaster happens to sort the sign first.
  for (const shop of G.GUNSHOPS) {
    const front = [];
    scene.traverse(o => {
      if (!o.isMesh || !o.visible || o.isSkinnedMesh) return;
      box.setFromObject(o);
      if (box.min.z > shop.z0 - 2 && box.min.z < shop.z0 + 1.5 &&
          box.min.x >= shop.x0 - 1 && box.max.x <= shop.x1 + 1 && box.max.y > 3.15) front.push(o);
    });
    let blocked = 0, samples = 0;
    for (const y of [3.45, 4.12, 4.7, shop.H + .65, shop.H + 1.4]) {
      for (const x of [-3.2, -.8, 0, .8, 3.2]) for (const dist of [5, 35, 80]) for (const slope of [-.6, 0, .6]) {
        const dir = new THREE.Vector3(slope, 0, 1).normalize();
        const point = new THREE.Vector3(shop.x + x, y, shop.z0 + (y > 5 ? 1.1 : -.33));
        ray.set(point.addScaledVector(dir, -dist), dir);
        ray.far = dist + .025;
        const hits = ray.intersectObjects(front, false);
        samples++;
        if (!hits.length || Math.abs(hits[0].distance - dist) > .001 ||
            !hits[0].object.material?.map || hits.some(h => h.object !== hits[0].object)) blocked++;
      }
    }
    if (blocked) fail(shop.id + " sign hidden or overlapping on " + blocked + "/" + samples + " rays");
    else ok(shop.id + " both sign faces clear on " + samples + " street views");
  }
  let shut = null;
  for (const dx of [-0.8, 0, 0.8]) for (const y of [0.4, 1.2, 2.0]) {
    ray.set(new THREE.Vector3(GS.x + dx, y, GS.rz), new THREE.Vector3(0, 0, -1)); ray.far = GS.rz - GS.z0 + 1.5;
    const hit = ray.intersectObjects(near, false).find((h) => h.point.z < GS.rz - 0.8);
    if (hit && !shut) shut = { dx, y, z: hit.point.z, name: hit.object.name || hit.object.material?.name || "mesh" };
  }
  if (shut) fail(`something is drawn across the doorway (${shut.name} at z ${shut.z.toFixed(2)}, height ${shut.y} m)`);
  else ok(`the doorway is drawn open: ${near.length} shop meshes, nothing between the counter and the street`);
}

/* ---- 4. the menu opens and closes ---- */
const prompt = ui.promptRef.current && ui.promptRef.current.textContent;
if (!/TAKE FREE GUNS AND AMMO/.test(prompt || "")) fail(`the prompt on the ring says "${prompt}"`); else ok(`prompt on the ring: "${prompt}"`);
W.law.stars = 2;
if (G.openGunShop() || G.gunOpen) fail("the shop opened while wanted");
calm();
if (!G.openGunShop() || !G.gunOpen || !menu || !menu.open) fail("E on the ring didn't open the shop menu"); else ok("E on the ring opens the shop menu");
S.step(1 / 60, (t += 1 / 60));
if (!G.gunOpen) fail("the menu closed by itself while you stood on the ring");
G.closeGunShop();
if (G.gunOpen || menu) fail("closing the menu didn't close it");
G.openGunShop(); pl.pos.x += 4; S.step(1 / 60, (t += 1 / 60));
if (G.gunOpen) fail("walking off the ring left the menu open"); else ok("ESC closes the menu, and so does leaving the ring");
pl.pos.set(GS.rx, 0, GS.rz);

/* ---- 5. everything is free (R14) ---- */
WR.addMoney(-(WR.wallet || 0));
G.openGunShop();
const sniper = () => cp.inv.sniper;
sniper().owned = false; sniper().mag = 0; sniper().res = 0;
if (!G.buyGun("sniper") || !sniper().owned) fail("taking the sniper rifle with $0 failed");
else {
  const w = C.WEAPONS[C.WI.sniper];
  if (WR.wallet !== 0) fail(`taking the sniper changed the cash to $${WR.wallet}`);
  if (sniper().mag !== w.mag || sniper().res !== G.AMMO_BOX.sniper[0]) fail(`the sniper came with ${sniper().mag} / ${sniper().res}`);
  else ok(`took the sniper rifle with $0: free, comes loaded with ${sniper().res} spare rounds`);
}
if (G.buyGun("sniper")) fail("took a gun you already own");
const r1 = sniper().res;
if (!G.buyAmmo("sniper") || sniper().res !== r1 + G.AMMO_BOX.sniper[0] || WR.wallet !== 0) fail("a free ammo box didn't add its rounds, or it cost cash");
else ok(`ammo box with $0: +${G.AMMO_BOX.sniper[0]} sniper rounds, free`);
let n = 0; while (G.buyAmmo("sniper") && n < 50) n++;
const cap = G.ammoCap(C.WEAPONS[C.WI.sniper]);
if (sniper().res > cap) fail(`took ammo past the cap (${sniper().res} > ${cap})`); else ok(`ammo stops at ${cap} spare rounds`);
cp.inv.revolver.owned = false;
if (G.buyAmmo("revolver")) fail("took ammo for a gun you don't own");
// TAKE EVERYTHING: every gun, loaded, spare ammo at the cap, cash untouched
WR.addMoney(1234);
for (const w of C.WEAPONS) if (w.id !== "fists") { cp.inv[w.id].owned = false; if (!w.melee) { cp.inv[w.id].mag = 0; cp.inv[w.id].res = 0; } }
if (!G.takeAll()) fail("TAKE EVERYTHING did nothing");
for (const w of C.WEAPONS) {
  if (w.id === "fists") continue;
  const inv = cp.inv[w.id];
  if (!inv.owned) fail(`TAKE EVERYTHING left out the ${w.id}`);
  else if (!w.melee && (inv.mag !== w.mag || inv.res !== G.ammoCap(w))) fail(`TAKE EVERYTHING: ${w.id} at ${inv.mag} / ${inv.res} (want ${w.mag} / ${G.ammoCap(w)})`);
}
if (WR.wallet !== 1234) fail(`TAKE EVERYTHING changed the cash to $${WR.wallet}`);
if (G.takeAll()) fail("TAKE EVERYTHING a second time still gave something");
ok("TAKE EVERYTHING: every gun, loaded, ammo at the cap, cash untouched");
WR.addMoney(-(WR.wallet || 0));
// the menu shows every gun, all free, with its hands from the stage 14 split, and the cash
const st = G.gunShopState();
const every = C.WEAPONS.filter((w) => w.id !== "fists");
if (st.items.length !== every.length) fail(`the menu lists ${st.items.length} guns (want ${every.length})`);
for (const it of st.items) {
  const w = C.WEAPONS[C.WI[it.id]];
  if (!w.melee && it.hands !== (H.isOneHanded(w) ? 1 : 2)) fail(`${it.id}: shown as ${it.hands}-handed`);
  if (it.price !== 0 || it.boxPrice !== 0 || !it.free) fail(`${it.id}: not free (gun $${it.price}, ammo $${it.boxPrice})`);
}
if (st.cash !== (WR.wallet || 0)) fail("the menu shows the wrong cash");
ok(`the menu lists ${st.items.length} guns, every one free, with one/two-handed tags`);
// bought guns are kept: lose them, then restore from the save
const saved = JSON.parse(store.dd_guns || "[]");
if (!saved.includes("sniper")) fail("the taken sniper wasn't saved");
sniper().owned = false; sniper().res = 0;
G.restoreGuns();
if (!sniper().owned || sniper().res <= 0) fail("a bought gun didn't come back after a reload"); else ok("bought guns come back after a reload");
G.closeGunShop();

/* ---- 6. GPS + cost ---- */
const gp = GPS.gpsPlaces().find((p) => p.name === "3INCH PUNISHER");
if (!gp || !gp.at()) fail("the gun shop is not on the GPS list"); else ok("the gun shop is on the GPS list");
Math.random = () => 0;
for (let k = 0; k < 8; k++) { const q = peds[k + 1]; q.cop = true; q.remote = false; q.ko = true; q.state = "down"; q._ammoRoll = false; q.pos.set(k * 3, 0, 0); }
G.stepAmmoDrops(0.016, 0);
Math.random = rnd;
pl.pos.set(500, 0, 500);
const t0 = performance.now(); for (let k = 0; k < 2000; k++) G.stepGunShop(0.016, k * 0.016);
const us = ((performance.now() - t0) / 2000) * 1000;
if (us > 60) fail(`shop + ${live()} drops cost ${us.toFixed(1)} µs a frame`); else ok(`shop + ${live()} drops cost ${us.toFixed(1)} µs a frame`);

/* ---- 7. starting cash ---- */
{
  const keep = { ...store };
  const load = (saved) => { for (const k of Object.keys(store)) delete store[k]; Object.assign(store, saved); return WR.loadMoney(); };
  const fresh = load({});
  const topped = load({ dd_money: "300" });
  const rich = load({ dd_money: "9000" });
  const later = load({ dd_money: "300", dd_cash_start: "1" });
  const again = WR.loadMoney();
  if (WR.START_CASH !== 5000) fail(`starting cash is $${WR.START_CASH}, not $5,000`);
  if (fresh !== 5000) fail(`a new player starts with $${fresh}`);
  else if (topped !== 5000) fail(`an old save with $300 got $${topped}, not a one-time top-up to $5,000`);
  else if (rich !== 9000) fail(`an old save with $9,000 was changed to $${rich}`);
  else if (later !== 300 || again !== 300) fail("a player who spent below $5,000 got topped up again");
  else ok("new players start with $5,000; older saves below it are topped up once, and never again");
  for (const k of Object.keys(store)) delete store[k]; Object.assign(store, keep);
}

console.log(bad ? `\n${bad} problem(s)` : "\nall ammo and gun shop checks passed");
process.exit(bad ? 1 : 0);
