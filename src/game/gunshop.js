// P7 ammo economy: the "3INCH PUNISHER" gun shop (a walk-in store in Downtown, on the empty north-west lot of
// block 8,5, across the street from Race HQ) and the ammo boxes some downed cops drop.
//  - The shop: a dark brick front with a lit sign, barred windows and a red-trimmed doorway; inside, a slate
//    floor, a slat wall of long guns behind a glass counter of handguns, ammo shelving down both sides, a range
//    window and red light lines. Built with interior-kit.js (merged meshes, nothing runs per frame but the ring).
//  - Stand on the red ring at the counter and press E: a menu hands out every gun and ammo box FOR FREE (R14,
//    2026-12-15: "everything should be free"): take one gun, top up one gun's ammo, or TAKE EVERYTHING (every gun,
//    ammo filled to the cap). Your cash is never touched. Guns you take are kept between visits (localStorage).
//    33.4 (online): signed-in players pay for ammo boxes, grenade refills and body armour (worker/prices.js, charged
//    by the server before they get it). Guests: all free, as above. Not while you're wanted.
//    36.1 (online): signed-in players buy each gun once (worker/prices.js GUNS, reason "weapon"); the server records
//    it (owned_weapons) and gives back only owned guns on sign-in (guns-owned.js; the save's list is checked by the
//    server). A gun you own but don't carry is handed back free. No TAKE ALL GUNS when signed in; melee stays free.
//    Signed in, the respawn kit is only the guns you own (applyKit). Street pickups, police drops, minigame loadouts
//    and iamgod still work for the session but aren't recorded as yours.
//    36.2 (online): signed in, one weapon per slot (carry-limit.js). Taking a gun whose slot is taken puts the old one
//    away if it's yours (TAKE · YOURS hands it back with its rounds) or leaves it on the floor; the row says SWAPS (slotRoom).
//  - R14 fit-out: handgun pegboards on the front wall, long guns over the ammo shelves, two lit glass display
//    islands with a featured gun on a riser, free ammo crates at the counter ends, track lights, "EVERYTHING FREE"
//    neon inside and in the windows, FREE tags on every gun. The guns are drawn with buildWeapon (18-combat-core.js),
//    so new gun models show up here on their own.
//  - Cop drops: about 4 in 10 officers who go down drop an ammo box (not all of them). Walk or drive over it for
//    two magazines for the gun in your hands (pistol rounds if that's a melee weapon or the rocket launcher).
//    A box lasts 40 s (it blinks for the last 5).
// The lot was empty already (the city's random fill leaves it bare), so the rest of the city is unchanged.
// check:ammo covers all of it; check:interiors covers the room.
import * as THREE from "three";
import { ui } from "./ctx.js";
import { scene } from "./00-scene.js";
import { addCollider, addRoofOf, bcen } from "./01-city-layout.js";
import { site } from "./world-sites.js";
import { car } from "./04-vehicles.js";
import { player, session } from "./05-player.js";
import { keys } from "./06-skids-input.js";
import { peds } from "./08-peds.js";
import { law } from "./11-wanted.js";
import { flash } from "./14-law-loop.js";
import { account, onAccount } from "./account.js";
import { START_AMMO, WEAPONS, WI, buildWeapon, curW, mouse, pl, set_unlockQuiet } from "./18-combat-core.js";
import { wallet } from "./38-wrestling.js";
import { isOneHanded } from "./handed.js";
import { GUNSHOP_PROPS } from "./models/gunshop-props.js";
import { cnv, toTex, grain, rrect, pool, std, glow, M, makeRoom, palette, palUV, seeded } from "./interior-kit.js";
import { aoBox, aoEdge, paintedFloor } from "./interiors.js";
import { groundDecal } from "./ground-order.js";
import { beltShopItem, takeBelt } from "./grenades.js";   // R20: the Tactical Belt row (B-nades)
import { paying, buy, AMMO, ARMOUR, GUNS, usd } from "./shop-buy.js";   // 33.4: signed-in players pay for ammo and armour
import { inLocker, onOwnedGuns, ownedFree, ownsGun, ownedKnown } from "./guns-owned.js";   // 36.1: the guns the server says you own (36.3: lockers)
import { carryBlocker, stowGun, takeStash } from "./carry-limit.js";   // 36.2: one weapon per slot (signed in)
import { dropToGround } from "./weapon-drop.js";
import { SimplifyModifier } from "three/examples/jsm/modifiers/SimplifyModifier.js";
import { BufferGeometryUtils } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/* ---------------- everything is free for guests (R14) ---------------- */
// ammo boxes [rounds, price]: for a guest the price is 0 for every box and every gun, a gun added later included.
// 36.1: signed in, a gun costs its GUNS price (worker/prices.js, charged by the server); melee stays free.
export const FREE = true;
export const AMMO_BOX = { pistol: [48, 0], revolver: [24, 0], smg: [120, 0], rifle: [90, 0], shotgun: [24, 0], sniper: [15, 0], rpg: [4, 0] };
export const gunPrice = (w) => (w && !w.melee && GUNS[w.id] > 0 ? GUNS[w.id] : 0);   // the signed-in price (0 = free)
export const priceOf = (w) => (paying() ? gunPrice(w) : 0);
export const boxOf = (w) => [AMMO_BOX[w.id] ? AMMO_BOX[w.id][0] : Math.max(1, w.mag * 4), 0];
export const ammoCap = (w) => Math.max(boxOf(w)[0] * 8, (kitAmmo(w.id) || 0) * 2);   // the most spare rounds you can buy up to
export const forSale = () => WEAPONS.filter((w) => w.id !== "fists");

/* ---------------- cop ammo drops ---------------- */
export const AMMO_DROP = { chance: 0.4, life: 40, max: 8, mags: 2, reach: 1.3, reachCar: 2.4 };
export const drops = [];
let dropKit = null;
function dropMesh() {
  if (!dropKit) {
    const olive = new THREE.MeshStandardMaterial({ color: 0x4e5a32, roughness: 0.6, metalness: 0.2 });
    const band = new THREE.MeshStandardMaterial({ color: 0xffc83a, emissive: 0x8a5a00, roughness: 0.4 });
    const brass = new THREE.MeshStandardMaterial({ color: 0xd8a64a, emissive: 0x3a2600, metalness: 0.9, roughness: 0.3 });
    const ring = groundDecal(new THREE.MeshBasicMaterial({ color: 0xffc83a, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }), 0.1);
    dropKit = { olive, band, brass, ring, box: new THREE.BoxGeometry(0.44, 0.22, 0.26), strip: new THREE.BoxGeometry(0.45, 0.05, 0.27),
      round: new THREE.CylinderGeometry(0.022, 0.022, 0.11, 8), ringG: new THREE.RingGeometry(0.36, 0.5, 24).rotateX(-Math.PI / 2) };
  }
  const K = dropKit, g = new THREE.Group();
  g.add(new THREE.Mesh(K.box, K.olive));
  const s = new THREE.Mesh(K.strip, K.band); s.position.y = 0.04; g.add(s);
  for (let k = 0; k < 3; k++) { const r = new THREE.Mesh(K.round, K.brass); r.position.set(-0.08 + k * 0.08, 0.16, 0); g.add(r); }
  const ring = new THREE.Mesh(K.ringG, K.ring); ring.position.y = -0.48; ring.name = "ring"; g.add(ring);
  return g;
}
function spawnDrop(x, z) {
  let d = drops.find((q) => !q.on);
  if (!d) {
    if (drops.length >= AMMO_DROP.max) d = drops.reduce((a, b) => (a.t < b.t ? a : b));   // the oldest goes
    else { d = { g: dropMesh(), on: false, t: 0, x: 0, z: 0 }; scene.add(d.g); drops.push(d); }
  }
  d.on = true; d.t = AMMO_DROP.life; d.x = x; d.z = z; d.g.visible = true;
  d.g.position.set(x, 0.5, z);
}
// which gun the box feeds: the one in your hands, or the pistol
export function dropGun() {
  const w = curW();
  return !w || w.melee || w.rocket ? WEAPONS[WI.pistol] : w;
}
export function stepAmmoDrops(dt, now) {
  // an officer who goes down rolls once for a drop (friends' officers drop in their own game)
  for (const p of peds) {
    if (p.cop && p.ko && p.state === "down" && !p.remote) {
      if (!p._ammoRoll) { p._ammoRoll = true; if (Math.random() < AMMO_DROP.chance) spawnDrop(p.pos.x + (Math.random() - 0.5) * 0.6, p.pos.z + (Math.random() - 0.5) * 0.6); }
    } else if (!p.ko) p._ammoRoll = false;
  }
  for (const d of drops) {
    if (!d.on) continue;
    d.t -= dt;
    if (d.t <= 0) { d.on = false; d.g.visible = false; continue; }
    d.g.rotation.y += dt * 1.8;
    d.g.position.y = 0.5 + Math.sin(now * 3 + d.x) * 0.06;
    d.g.visible = d.t > 5 || Math.sin(d.t * 18) > -0.2;                                  // blinks before it goes
    const foot = session.mode === "foot", from = foot ? player.pos : session.mode === "drive" ? car.pos : null;
    if (!from || Math.hypot(from.x - d.x, from.z - d.z) > (foot ? AMMO_DROP.reach : AMMO_DROP.reachCar)) continue;
    const w = dropGun(), inv = pl.inv[w.id], n = w.mag * AMMO_DROP.mags;
    inv.res += n;
    d.on = false; d.g.visible = false;
    flash(`+ AMMO: ${w.name} +${n}`, "#ffc83a", 1.2);
  }
}
export function clearDrops() { for (const d of drops) { d.on = false; d.g.visible = false; } }

/* ---------------- the shop ---------------- */
// block 8,5's north-west lot (13.5 m square, 3 m in from the kerbs); the door faces the street to the north (-z)
export let GUNSHOP, gunOpen = false;
const BLOCK = [8, 5];
// R19: the store can stand at more than one place. Every place id passed to buildGunShop gets the same store
// (shell, interior, buying ring); GUNSHOP stays the first one (map label, GPS, checks), GUNSHOPS lists them all.
// The door faces north (-z), so give a second place rot 0 in world-sites.
export const GUNSHOPS = [];
export function shopSpot(id = "gunshop") { const s = site(id); return { x: s.x - 7.25, z: s.z - 7.25 }; }
const ringOf = () => GUNSHOPS.find((g) => Math.hypot(player.pos.x - g.rx, player.pos.z - g.rz) < 1.5);

export function nearGunRing() {
  return GUNSHOPS.length > 0 && session.mode === "foot" && !player.air && !!ringOf();
}
export const inGunShop = (x, z) => GUNSHOPS.some((g) => x > g.x0 && x < g.x1 && z > g.z0 && z < g.z1);

export function gunShopState() {
  const cash = wallet || 0;
  const paid = paying();   // 33.4: signed in, ammo, grenade refills and armour cost money (guns stay free until 36.1)
  const st = {
    open: gunOpen, cash, free: !paid,
    belt: beltShopItem(),   // R20: the Tactical Belt (grenades.js): 5 grenades and the knife, free; refills the grenades
    items: forSale().map((w) => {
      const inv = pl.inv[w.id], [bn, bp] = boxOf(w);
      const price = priceOf(w);
      return { id: w.id, name: w.name, melee: !!w.melee, hands: w.melee ? 0 : isOneHanded(w) ? 1 : 2, owned: !!inv.owned, price, free: !price,
        yours: paid && !w.melee && ownedFree(w.id),   // 36.1: the server has it as yours (handed back free if not carried)
        locker: paid && !w.melee && inLocker(w.id),   // 36.3: yours, kept in one of your home lockers (taken out there)
        swaps: !inv.owned && carryBlocker(w.id) ? WEAPONS[WI[carryBlocker(w.id)]].name : null,   // 36.2: its slot is taken by this
        mag: inv.mag, res: inv.res, box: w.melee ? 0 : bn, boxPrice: w.melee ? 0 : paid ? AMMO[w.id] || 0 : bp, full: !w.melee && inv.res + bn > ammoCap(w) };
    }),
  };
  if (paid) {
    st.paid = true; st.busy = shopBusy; st.listed = ownedKnown();
    if (st.belt) st.belt = { ...st.belt, free: false, refill: st.belt.owned ? (st.belt.cap - st.belt.n) * AMMO.grenade : 0 };
    st.armour = { name: "BODY ARMOUR", price: ARMOUR.vest, level: Math.round(pl.armor || 0), full: (pl.armor || 0) >= 100 };
  }
  return st;
}
const refresh = () => { if (ui.setGunUI) ui.setGunUI(gunOpen ? gunShopState() : null); };

export function openGunShop() {
  if (!nearGunRing()) return false;
  if (law.stars > 0) { flash("LOSE THE COPS FIRST", "#ff6b5c", 1.4); return false; }
  if (typeof document !== "undefined" && document.pointerLockElement && document.exitPointerLock) { set_unlockQuiet(true); document.exitPointerLock(); }
  gunOpen = true; player.vel.set(0, 0, 0);
  for (const k in keys) keys[k] = false;
  mouse.l = mouse.r = false;
  refresh();
  return true;
}
export function closeGunShop() { if (!gunOpen) return; gunOpen = false; refresh(); }

// guns taken here stay yours between visits (guests: this browser's localStorage; signed in: the server, 36.1)
const SAVE = "dd_guns";
function savedGuns() { try { const a = JSON.parse(localStorage.getItem(SAVE) || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
function saveGun(id) { if (paying()) return; const a = savedGuns(); if (!a.includes(id)) a.push(id); try { localStorage.setItem(SAVE, JSON.stringify(a)); } catch (e) { /* private mode */ } }
export function restoreGuns() {
  if (paying()) return;   // 36.1: signed in, only the server's list gives guns back (syncOwnedGuns)
  for (const id of savedGuns()) {
    const w = WEAPONS[WI[id]];
    if (!w || pl.inv[id].owned) continue;
    pl.inv[id].owned = true;
    if (!w.melee) { pl.inv[id].mag = w.mag; pl.inv[id].res = Math.max(pl.inv[id].res, boxOf(w)[0]); }
  }
}

// "buy" = take it: free, no cash check, the wallet is never touched (guests; melee for everyone).
// 36.1, signed in: a gun is paid once (the server charges and records it), then handed over; a gun the server
// already has as yours is handed back free. Resolves true when it was handed over.
export function buyGun(id, quiet = false) {
  const w = WEAPONS[WI[id]];
  if (!w || w.id === "fists") return false;
  const inv = pl.inv[id];
  if (inv.owned) { if (!quiet) flash("YOU ALREADY HAVE THE " + w.name, "#ffd27a", 1.2); return false; }
  if (paying() && gunPrice(w) > 0) {
    if (inLocker(id)) { if (!quiet) flash(`YOUR ${w.name} IS IN YOUR LOCKER AT HOME`, "#ffd27a", 1.8); return false; }   // 36.3
    if (ownsGun(id)) { handOver(w); if (!quiet) { flash(`TAKEN: ${w.name} · YOURS`, "#ff5a3a", 1.4); refresh(); } return true; }
    return paidBuy("weapon", id, 1, (r) => {
      if (r && r.owned) { if (!inv.owned) handOver(w); return `${w.name} · ALREADY YOURS`; }   // bought before (another tab)
      if (!inv.owned) handOver(w);
      return `BOUGHT: ${w.name}`;
    }, true);
  }
  const made = slotRoom(w);                                                   // 36.2 (signed in): melee swaps too
  inv.owned = true;
  if (!w.melee) { inv.mag = w.mag; inv.res += boxOf(w)[0]; }                 // comes loaded, with one box of rounds
  saveGun(id);
  if (made && !quiet) { flash(`TAKEN: ${w.name} · ${made}`, "#ff5a3a", 1.6); refresh(); return true; }
  if (!quiet) { flash(`TAKEN: ${w.name} · FREE`, "#ff5a3a", 1.4); refresh(); }
  return true;
}
export function buyAmmo(id, quiet = false) {
  const w = WEAPONS[WI[id]];
  if (!w || w.melee) return false;
  const inv = pl.inv[id], [n] = boxOf(w);
  if (!inv.owned) { if (!quiet) flash("TAKE THE " + w.name + " FIRST", "#ffd27a", 1.2); return false; }
  if (inv.res + n > ammoCap(w)) { if (!quiet) flash("YOU CAN'T CARRY MORE " + w.name + " AMMO", "#ffd27a", 1.2); return false; }
  if (paying()) return paidBuy("ammo", w.id, 1, () => { inv.res += n; return `+${n} ${w.name} ROUNDS`; });   // 33.4
  inv.res += n;
  if (!quiet) { flash(`+${n} ${w.name} ROUNDS · FREE`, "#ffc83a", 1.2); refresh(); }
  return true;
}

/* ---------------- 33.4: signed-in players pay (guests never get here) ---------------- */
// One purchase at a time: the server charges first (worker/prices.js), then the item is given. Refused = nothing
// changes and the message shows. Resolves true when paid and given.
let shopBusy = false;
export const gunShopBusy = () => shopBusy;
// orAlready: a gun the server says you already own counts as done (given, no charge)
async function paidBuy(kind, item, qty, give, orAlready = false) {
  if (shopBusy) return false;
  shopBusy = true; refresh();
  let r;
  try { r = await buy(kind, item, qty); } finally { shopBusy = false; }
  if (r && r.ok) {
    const what = give(r);
    flash(`${what} · ${usd(r.price || 0)}`, "#ffc83a", 1.3);
  } else if (orAlready && r && r.owned) {
    flash(give(r), "#ffc83a", 1.3);
    refresh();
    return true;
  } else flash(String((r && r.error) || "THAT DIDN'T GO THROUGH").toUpperCase(), "#ff6b5c", 1.8);
  refresh();
  return !!(r && r.ok);
}
// a gun into your hands' reach: loaded, with one box of rounds (what the free shop always gave). 36.2: a gun of yours
// that was put away comes back with the rounds it had; its slot taken, the one there makes room (slotRoom).
function handOver(w) {
  const inv = pl.inv[w.id];
  const made = slotRoom(w);
  inv.owned = true;
  const st = takeStash(w.id);
  if (st && !w.melee) { inv.mag = st[0]; inv.res = st[1]; }
  else if (!w.melee) { inv.mag = w.mag; inv.res += boxOf(w)[0]; }
  if (made) flash(`${w.name} IN · ${made}`, "#ffc83a", 1.8);
}
// 36.2 (signed in, carry-limit.js): one weapon per slot. Taking a gun here whose slot is taken: the one you carry there
// is put away if it is yours on the server (owned, not carried: TAKE · YOURS hands it back here, 36.3 lockers will keep
// it), else (a pickup, a minigame's) it is left on the shop floor. Returns what happened to it, for the message.
function slotRoom(w) {
  const old = carryBlocker(w.id);
  if (!old) return "";
  const name = WEAPONS[WI[old]].name;
  if (ownedFree(old)) { stowGun(old); return `${name} PUT AWAY (TAKE IT BACK HERE)`; }   // 36.3: not a copy of a gun in your locker
  dropToGround(old);
  return `${name} LEFT ON THE FLOOR`;
}

/* ---------------- 36.1: owned guns, from the server (signed in) ---------------- */
// The server's list (guns-owned.js) puts the inventory right once it arrives (sign-in / load, a purchase):
//  - a gun you don't own on the server is taken away (the free starting kit, a guest's free guns, a faked save);
//  - a gun you own but don't carry is given back loaded with a box (a save written before you bought it). The save,
//    already checked by the server, then sets the exact rounds (save.js applySave).
// Only on sign-in and load: guns picked up later in the session (street pickups, police drops, minigame loadouts,
// iamgod) stay usable until you sign in again, but they are never recorded as yours.
let syncWanted = false, syncedFor = null;
export function syncOwnedGuns() {
  if (!pl || !pl.inv) { syncWanted = true; return false; }
  syncWanted = false;
  applyKit();
  if (!ownedKnown()) return false;
  const who = account.name;
  const first = syncedFor !== who;   // the first list since this sign-in: strip what isn't yours
  syncedFor = who;
  // strip first, then hand back (36.2: one per slot, so a guest's gun leaving frees the slot for one you own; 36.3: a
  // carried copy of a gun that sits in your locker is a leftover too); an
  // owned gun whose slot is already filled stays owned, not carried (the save may then pick which one, enforceCarry)
  const guns = WEAPONS.filter((w) => !w.melee && w.id in GUNS && pl.inv[w.id]);
  if (first) for (const w of guns) if (!ownedFree(w.id) && pl.inv[w.id].owned) { const inv = pl.inv[w.id]; inv.owned = false; inv.mag = 0; inv.res = 0; }
  if (first) for (const w of guns) if (ownedFree(w.id) && !pl.inv[w.id].owned && !carryBlocker(w.id)) handOver(w);   // 36.3: not the ones in a locker
  if (!pl.inv[curW().id] || !pl.inv[curW().id].owned) { pl.wi = WI.fists; pl.reloadT = 0; pl.atk = null; }
  refresh();
  return true;
}
// The respawn kit (14-law-loop.js respawnPlayer gives every gun in START_AMMO): signed in with the list known, it is
// only the guns you own; a guest (or signed out) gets the full kit back. The kit's numbers are kept in KIT.
let KIT = null;
export function applyKit() {
  if (!START_AMMO) return;
  if (!KIT) KIT = { ...START_AMMO };
  const own = paying() && ownedKnown();
  for (const id of Object.keys(KIT)) {
    if (!own || ownedFree(id)) START_AMMO[id] = KIT[id];   // 36.3: a gun in your locker stays there
    else delete START_AMMO[id];
  }
}
export const kitAmmo = (id) => (KIT ? KIT[id] : START_AMMO && START_AMMO[id]);
onOwnedGuns(() => { if (!ownedKnown()) { syncedFor = null; applyKit(); } else syncOwnedGuns(); });
onAccount(() => { if (!paying()) { syncedFor = null; applyKit(); } });
// body armour, filled to 100 (signed in only; guests find it on the street as before)
export function buyArmour() {
  if (!paying()) return false;
  if ((pl.armor || 0) >= 100) { flash("YOUR ARMOUR IS FULL", "#ffd27a", 1.2); return false; }
  return paidBuy("armour", "vest", 1, () => { pl.armor = 100; return "BODY ARMOUR 100"; });
}
// the Tactical Belt: the belt itself is free like the guns (36.1 prices weapons); signed in, a refill pays per grenade
export function buyBelt() {
  const b = beltShopItem();
  if (!paying() || !b.owned) { const r = takeBelt(); refresh(); return r; }
  if (b.full) return false;
  return paidBuy("ammo", "grenade", b.cap - b.n, () => { takeBelt(true); return `+${b.cap - b.n} GRENADES`; });
}
// TAKE EVERYTHING: every gun, each loaded, spare ammo filled to the cap (guests). Signed in (36.1) there is no take-all:
// guns are bought one at a time.
export function takeAll() {
  if (paying()) { flash("GUNS ARE BOUGHT ONE AT A TIME", "#ffd27a", 1.4); return false; }
  let guns = 0, rounds = 0;
  const belt = takeBelt(true);   // R20: the Tactical Belt, grenades filled
  for (const w of forSale()) {
    if (buyGun(w.id, true)) guns++;
    if (w.melee) continue;
    const inv = pl.inv[w.id], cap = ammoCap(w);
    inv.mag = Math.max(inv.mag, w.mag);
    if (inv.res < cap) { rounds += cap - inv.res; inv.res = cap; }
  }
  flash(guns || rounds || belt ? `TOOK EVERYTHING · ${guns} GUN${guns === 1 ? "" : "S"}, +${rounds} ROUNDS${belt ? " · GRENADES" : ""} · FREE` : "YOU'RE ALREADY FULLY LOADED", "#ff5a3a", 1.6);
  refresh();
  return guns + rounds + (belt ? 1 : 0) > 0;
}

let restored = false;
export function stepGunShop(dt, now) {
  if (!restored && pl) { restored = true; restoreGuns(); applyKit(); }
  if (syncWanted && pl) syncOwnedGuns();
  // 36.1: signed in, never left holding a gun you don't have (the respawn picks the pistol, which may not be yours)
  if (pl && paying() && ownedKnown() && pl.inv[curW().id] && !pl.inv[curW().id].owned) { pl.wi = WI.fists; pl.reloadT = 0; }
  for (const g of GUNSHOPS) if (g.ring) g.ring.material.opacity = 0.55 + 0.3 * Math.sin(now * 3);
  if (gunOpen && (session.mode !== "foot" || pl.hp <= 0 || law.stars > 0 || !nearGunRing())) closeGunShop();
  stepAmmoDrops(dt, now);
}

/* ---------------- building ---------------- */
const RED = 0xc8b48a, AMBER = 0xffb43a;   // R19b: the entry ring is coyote tan (tactical family)
// R19b (docs/design-language.md, tactical family with the deathmatch): signs are bone on olive with a coyote-tan rule,
// upright stencil-like caps, no neon glow.
const TAC = { olive: "#3b4030", oliveDark: "#2c3024", bone: "#ece8dc", tan: "#c8b48a", ink: "#1d2017" };
const STENCIL = (px) => `700 ${px}px Inter, 'Segoe UI', Arial, sans-serif`;
function signCanvas() {
  const [c, g] = cnv(1024, 224);
  g.fillStyle = TAC.olive; g.fillRect(0, 0, 1024, 224);
  g.strokeStyle = TAC.oliveDark; g.lineWidth = 10; g.strokeRect(5, 5, 1014, 214);
  // crosshair logo, tan line work
  const cx = 120, cy = 112;
  g.strokeStyle = TAC.tan; g.lineWidth = 8;
  g.beginPath(); g.arc(cx, cy, 60, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 6; g.beginPath(); g.arc(cx, cy, 28, 0, Math.PI * 2); g.stroke();
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.beginPath(); g.moveTo(cx + dx * 38, cy + dy * 38); g.lineTo(cx + dx * 82, cy + dy * 82); g.stroke(); }
  g.textBaseline = "middle"; g.textAlign = "left";
  if ("letterSpacing" in g) g.letterSpacing = "5px";
  let px = 84; g.font = STENCIL(px);
  while (px > 50 && g.measureText && g.measureText("3INCH PUNISHER").width > 770) g.font = STENCIL(px -= 4);   // fit the board
  g.fillStyle = TAC.bone; g.fillText("3INCH PUNISHER", 222, 82);
  g.fillStyle = TAC.tan; g.fillRect(226, 132, 760, 4);                                     // the tan rule
  if ("letterSpacing" in g) g.letterSpacing = "5px";
  g.font = STENCIL(34); g.fillStyle = TAC.tan;
  g.fillText("FREE GUNS  ·  FREE AMMO  ·  RANGE", 226, 176);
  return toTex(c);
}
// R14: the "EVERYTHING FREE" board (inside and in the windows) and the FREE price tag; R19b: tactical light box
let freeNeonT = null, freeTagT = null;
function freeNeonTex() {
  if (freeNeonT) return freeNeonT;
  const [c, g] = cnv(1024, 200);
  g.fillStyle = TAC.olive; g.fillRect(0, 0, 1024, 200);
  g.strokeStyle = TAC.tan; g.lineWidth = 6; g.strokeRect(16, 16, 992, 168);
  g.textBaseline = "middle"; g.textAlign = "left";
  if ("letterSpacing" in g) g.letterSpacing = "6px";
  let px = 92; g.font = STENCIL(px);
  const w = (t) => (g.measureText ? g.measureText(t).width : t.length * px * 0.62);
  while (px > 50 && w("EVERYTHING FREE") > 900) g.font = STENCIL(px -= 4);                // fit inside the tan frame
  const wa = w("EVERYTHING "), x = (1024 - w("EVERYTHING FREE")) / 2;
  g.fillStyle = TAC.bone; g.fillText("EVERYTHING", x, 102);
  g.fillStyle = TAC.tan; g.fillText("FREE", x + wa, 102);
  freeNeonT = toTex(c);
  return freeNeonT;
}
function freeTagTex() {
  if (freeTagT) return freeTagT;
  const [c, g] = cnv(256, 96);
  g.fillStyle = TAC.bone; g.fillRect(0, 0, 256, 96);
  g.strokeStyle = TAC.olive; g.lineWidth = 6; g.strokeRect(5, 5, 246, 86);
  g.textBaseline = "middle"; g.textAlign = "center"; g.fillStyle = TAC.ink;
  if ("letterSpacing" in g) g.letterSpacing = "4px";
  g.font = STENCIL(58); g.fillText("FREE", 130, 52);
  freeTagT = toTex(c);
  return freeTagT;
}
function brickTex() {
  const [c, g] = cnv(512, 512);
  g.fillStyle = "#2a2524"; g.fillRect(0, 0, 512, 512);
  const R = (k) => Math.sin(k * 91.7) * 0.5 + 0.5;
  for (let row = 0; row < 16; row++) for (let k = 0; k < 9; k++) {
    const x = k * 64 - (row % 2) * 32, y = row * 32, v = 46 + R(row * 17 + k) * 22;
    g.fillStyle = `rgb(${v + 10},${v - 4},${v - 8})`; g.fillRect(x + 2, y + 2, 60, 28);
  }
  grain(g, 512, 512, 10, 77);
  return toTex(c, { repeat: true });
}

/* R19 army look: textures drawn here (own art), so nothing to credit */
// woodland camo that tiles: olive ground, khaki, brown and black blobs (each blob drawn 9 times so the edges wrap)
let camoT = null;
function camoTex() {
  if (camoT) return camoT;
  const N = 512, [c, g] = cnv(N, N), R = seeded(1919);
  g.fillStyle = "#5c6636"; g.fillRect(0, 0, N, N);
  const blob = (col, n, r0, r1) => {
    g.fillStyle = col;
    for (let i = 0; i < n; i++) {
      const cx = R() * N, cy = R() * N, parts = 3 + Math.floor(R() * 4), rr = r0 + R() * (r1 - r0);
      const pts = []; for (let k = 0; k < parts; k++) pts.push([cx + (R() - 0.5) * rr * 1.6, cy + (R() - 0.5) * rr, rr * (0.45 + R() * 0.5), rr * (0.3 + R() * 0.35), R() * Math.PI]);
      for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) for (const [x, y, a, b, t] of pts) { g.beginPath(); g.ellipse(x + ox, y + oy, a, b, t, 0, Math.PI * 2); g.fill(); }
    }
  };
  blob("#8c8159", 16, 40, 80); blob("#4c3a24", 18, 34, 70); blob("#3e4a26", 14, 40, 76); blob("#1d1d17", 16, 16, 36);
  grain(g, N, N, 12, 1920);
  return (camoT = toTex(c, { repeat: true }));
}
// painted block wall, olive drab, a lighter band low down and stencil numbers
function armyWallTex() {
  const [c, g] = cnv(512, 512);
  g.fillStyle = "#4b5433"; g.fillRect(0, 0, 512, 512);
  const R = (k) => Math.sin(k * 57.3) * 0.5 + 0.5;
  for (let row = 0; row < 8; row++) for (let k = 0; k < 5; k++) {
    const x = k * 128 - (row % 2) * 64, y = row * 64, v = R(row * 13 + k) * 10;
    g.fillStyle = `rgb(${110 + v},${122 + v},${80 + v})`; g.fillRect(x + 3, y + 3, 122, 58);
  }
  grain(g, 512, 512, 9, 81);
  return toTex(c, { repeat: true });
}
// camo netting: a diamond net of cord with leaf scrim tied on, transparent between (alpha-tested)
let netT = null;
function netTex() {
  if (netT) return netT;
  const N = 512, [c, g] = cnv(N, N), R = seeded(2020);
  g.clearRect(0, 0, N, N);
  g.strokeStyle = "rgba(46,48,30,1)"; g.lineWidth = 3;
  for (let k = -N; k < 2 * N; k += 32) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + N, N); g.stroke(); g.beginPath(); g.moveTo(k, 0); g.lineTo(k - N, N); g.stroke(); }
  const cols = ["#5c6636", "#6e6a44", "#4c3a24", "#3e4a26", "#8c8159", "#2a3018"];
  for (let i = 0; i < 520; i++) {
    const x = R() * N, y = R() * N, a = 7 + R() * 9, b = 3 + R() * 4, t = R() * Math.PI;
    g.fillStyle = cols[Math.floor(R() * cols.length)];
    for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) { g.beginPath(); g.ellipse(x + ox, y + oy, a, b, t, 0, Math.PI * 2); g.fill(); }
  }
  return (netT = toTex(c, { repeat: true }));
}

/* R19 props from free CC0 models (Kenney and Quaternius, baked by tools/gunshop-props/bake.mjs; credits in
   assets/models/CREDITS-gunshop.md), repainted army: olive drab by brightness for the crate (a long gun case), the
   drums and the generator; the range target goes tan with its red rings kept. One palette material for all of them. */
const b64 = (str, T) => { const bin = atob(str), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new T(u.buffer); };
const RAMP = { od: [78, 86, 40], tan: [184, 168, 126] };
function repaint(hex, ramp) {
  const r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255;
  if (r > 150 && r > g * 1.6 && r > b * 1.6) return hex;                          // a red (target rings) stays
  const L = (0.3 * r + 0.59 * g + 0.11 * b) / 255, base = RAMP[ramp];
  if (ramp === "od" && L > 0.88) return 0xc4b88c;                                // white stencil bits go pale khaki
  const k = 0.5 + 0.85 * L, c = base.map((v) => Math.min(255, Math.round(v * k)));
  return (c[0] << 16) | (c[1] << 8) | c[2];
}
const PROP_RAMP = { crate: "od", drums: "od", drum: "od", generator: "od", target: "tan" };
let propPalM = null; const propOff = {};
function propPal() {
  if (propPalM) return propPalM;
  const cols = [];
  for (const k of Object.keys(GUNSHOP_PROPS)) { propOff[k] = cols.length; for (const h of GUNSHOP_PROPS[k].pal) cols.push(repaint(h, PROP_RAMP[k] || "od")); }
  propPalM = palette("gunprops", cols);
  propPalM.userData.n = cols.length;
  return propPalM;
}
// a prop's geometry: scaled by s, centred on x/z, standing on y = 0, each vertex's uv on its palette colour
function propGeo(key) {
  const P = GUNSHOP_PROPS[key], pm = propPal(), N = pm.userData.n;
  const pos = b64(P.p, Float32Array), ci = b64(P.c, Uint8Array), idx = b64(P.i, Uint16Array);
  const cx = (P.lo[0] + P.hi[0]) / 2, cz = (P.lo[2] + P.hi[2]) / 2;
  // sliver triangles from the bake would get zero normals (check:reflect), so they are dropped
  const p = [], uv = [], at = (v, k) => pos[v * 3 + k];
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    const ux = at(b, 0) - at(a, 0), uy = at(b, 1) - at(a, 1), uz = at(b, 2) - at(a, 2);
    const vx = at(c, 0) - at(a, 0), vy = at(c, 1) - at(a, 1), vz = at(c, 2) - at(a, 2);
    if (Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) < 1e-6) continue;
    for (const v of [a, b, c]) {
      p.push(at(v, 0) - cx, at(v, 1) - P.lo[1], at(v, 2) - cz);
      uv.push(((propOff[key] + ci[v]) * 4 + 2) / (N * 4), 0.5);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}
// a gun model from the game (18-combat-core buildWeapon), merged into the room: long axis along x,
// thinnest axis facing the viewer (wall) or up (lying in the counter).
// Display LOD (R14): the shop shows ~40 guns, so each gun id is built once, merged per material and, if it is heavier
// than LOD_TRIS, simplified to about that many triangles (flat shaded). The guns in your hands are untouched.
export const LOD_TRIS = 200;
const _b = new THREE.Box3();
const olive = () => std("gunolive", { color: 0x4a5634, roughness: 0.6, metalness: 0.3 });
const gunCache = new Map();
function gunDisplay(id, metal, wood) {
  if (gunCache.has(id)) return gunCache.get(id);
  const grp = buildWeapon({ id }, metal, wood);
  grp.updateMatrixWorld(true);
  _b.setFromObject(grp);
  const size = _b.getSize(new THREE.Vector3()), mid = _b.getCenter(new THREE.Vector3());
  const raw = [];
  let tris = 0;
  grp.traverse((o) => {
    if (!o.isMesh) return;
    const kind = o.material === metal ? "metal" : o.material === wood ? "wood" : "other";
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    for (const a of Object.keys(g.attributes)) if (a !== "position") g.deleteAttribute(a);
    g.morphAttributes = {};
    raw.push({ kind, g }); tris += g.attributes.position.count / 3;
    o.geometry.dispose(); if (kind === "other") o.material.dispose();
  });
  // each part on its own (a part the simplifier can't take keeps its full shape; a failed try retries gentler)
  const bins = { metal: [], wood: [], other: [] };
  for (const { kind, g } of raw) {
    const n = g.attributes.position.count / 3;
    let out = g;
    if (tris > LOD_TRIS && n > 16) {
      const want = Math.max(8, Math.round(LOD_TRIS * n / tris));
      const welded = BufferGeometryUtils.mergeVertices(g, 1e-4), V = welded.attributes.position.count;
      for (const f of [1, 0.8, 0.6, 0.4]) {
        const drop = Math.min(V - 6, Math.floor(f * (n - want) / 2));
        if (drop <= 0) break;
        try {
          const lo = new SimplifyModifier().modify(welded, drop), lt = lo.index ? lo.index.count / 3 : lo.attributes.position.count / 3;
          if (lt >= 4 && lt < n) { out = lo.index ? lo.toNonIndexed() : lo; break; }
        } catch (e) { /* this part trips the simplifier: try a gentler cut */ }
      }
    }
    bins[kind].push(out);
  }
  const parts = [];
  for (const kind in bins) {
    if (!bins[kind].length) continue;
    const g = bins[kind].length > 1 ? BufferGeometryUtils.mergeBufferGeometries(bins[kind]) : bins[kind][0];
    parts.push({ kind, g });
  }
  const d = { size, mid, parts };
  gunCache.set(id, d);
  return d;
}
function placeGun(room, id, x, y, z, s, flat, ry, metal, wood) {
  const { size, mid, parts } = gunDisplay(id, metal, wood);
  const ax = [0, 1, 2].sort((a, b) => size.getComponent(b) - size.getComponent(a));   // long, middle, thin
  const img = [null, null, null];
  img[ax[0]] = new THREE.Vector3(1, 0, 0);
  img[ax[1]] = flat ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
  img[ax[2]] = flat ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1);
  const R = new THREE.Matrix4().makeBasis(img[0], img[1], img[2]);
  if (R.determinant() < 0) { img[ax[2]].negate(); R.makeBasis(img[0], img[1], img[2]); }   // keep it a turn, not a mirror
  const T = new THREE.Matrix4().makeRotationY(ry).multiply(new THREE.Matrix4().makeScale(s, s, s)).multiply(R).multiply(new THREE.Matrix4().makeTranslation(-mid.x, -mid.y, -mid.z));
  for (const { kind, g } of parts) {
    const gg = g.clone().applyMatrix4(T);
    gg.computeVertexNormals();
    room.geo(kind === "metal" ? metal : kind === "wood" ? wood : olive(), gg, x, y, z, 0, "gun");
  }
}

export function buildGunShop(id = "gunshop") {
  const S = shopSpot(id), X = S.x, Z = S.z, W = 12.4, D = 11.6, H = 4.6, door = 2.6, t = 0.25;
  const x0 = X - W / 2, x1 = X + W / 2, z0 = Z - D / 2, z1 = Z + D / 2;      // z0 = street front (door)
  const shop = { id, x: X, z: Z, x0, x1, z0, z1, W, D, H, door, rx: X, rz: z1 - 5.4, block: BLOCK };
  const n = GUNSHOPS.push(shop);
  if (n === 1) GUNSHOP = shop;
  /* ---- shell: brick walls, red trim, roof, sign ---- */
  const brick = new THREE.MeshStandardMaterial({ map: brickTex(), roughness: 0.85 });
  brick.map.repeat.set(3, 1.2);
  // R19: camo trim (awning, lintel) in place of the red
  const camoOut = camoTex().clone(); camoOut.needsUpdate = true; camoOut.repeat.set(6, 0.8);
  const trim = new THREE.MeshStandardMaterial({ map: camoOut, roughness: 0.8 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x1c1d22, roughness: 0.4, metalness: 0.8 });
  const wall = (x, z, w, d, mat = brick) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, H, d), mat); m.position.set(x, H / 2, z); m.castShadow = true; m.receiveShadow = true; scene.add(m); addCollider(x - w / 2, x + w / 2, z - d / 2, z + d / 2, H); };
  wall(X, z1 - t / 2, W, t);                                     // back
  wall(x0 + t / 2, Z, t, D); wall(x1 - t / 2, Z, t, D);          // sides
  const seg = (W - door) / 2;
  wall(x0 + seg / 2, z0 + t / 2, seg, t); wall(x1 - seg / 2, z0 + t / 2, seg, t);   // front, either side of the door
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(door + 0.3, H - 2.7, t + 0.06), trim); lintel.position.set(X, 2.7 + (H - 2.7) / 2, z0 + t / 2); scene.add(lintel);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(W + 0.5, 0.3, D + 0.5), steel); roof.position.set(X, H + 0.15, Z); roof.castShadow = true; scene.add(roof); addRoofOf(roof);
  const awning = new THREE.Mesh(new THREE.BoxGeometry(W + 0.5, 0.12, 1.3), trim); awning.position.set(X, 3.1, z0 - 0.62); awning.castShadow = true; scene.add(awning);
  // barred shop windows either side of the door (glass, a lit back, bars)
  const winLit = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb47a).multiplyScalar(0.85) });
  for (const sx of [-1, 1]) {
    const wx = X + sx * (door / 2 + seg / 2);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(seg - 1.4, 1.4), winLit); back.position.set(wx, 1.75, z0 - 0.01); back.rotation.y = Math.PI; scene.add(back);
    const bars = new THREE.Group();
    for (let k = 0; k < 9; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.5, 0.04), steel); b.position.set(wx - (seg - 1.4) / 2 + 0.1 + k * ((seg - 1.6) / 8), 1.75, z0 - 0.06); bars.add(b); }
    const frameT = new THREE.Mesh(new THREE.BoxGeometry(seg - 1.2, 0.08, 0.1), steel); frameT.position.set(wx, 2.5, z0 - 0.06); bars.add(frameT);
    const frameB = frameT.clone(); frameB.position.y = 1.0; bars.add(frameB);
    scene.add(bars);
  }
  // R14: "EVERYTHING FREE" neon in both windows (behind the bars) and a FREE A-frame by the door (on the lot)
  const neonOut = new THREE.MeshBasicMaterial({ map: freeNeonTex() });
  for (const sx of [-1, 1]) {
    const wx = X + sx * (door / 2 + seg / 2);
    const n = new THREE.Mesh(new THREE.PlaneGeometry(seg - 1.8, (seg - 1.8) / 5.12), neonOut); n.position.set(wx, 1.8, z0 - 0.03); n.rotation.y = Math.PI; scene.add(n);
  }
  {
    const tagOut = new THREE.MeshBasicMaterial({ map: freeTagTex(), side: THREE.DoubleSide });
    const af = new THREE.Group();
    for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.9), tagOut); p.position.set(0, 0.45, s * 0.14); p.rotation.x = s * 0.3; af.add(p); }
    af.position.set(X + door / 2 + 0.9, 0, z0 - 0.75); af.rotation.y = 0.35; scene.add(af);
  }
  // Stand the lower sign on the awning, in front of the roof lip (25 cm)
  // and the lintel (3 cm). Keep the upper sign just ahead of its supports.
  const signT = signCanvas();
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 1.58), new THREE.MeshBasicMaterial({ map: signT }));
  sign.position.set(X, 3.95, z0 - 0.33); sign.rotation.y = Math.PI; scene.add(sign);
  const roofSign = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 1.58), new THREE.MeshBasicMaterial({ map: signT, side: THREE.DoubleSide }));
  roofSign.position.set(X, H + 1.25, z0 + 1.1); roofSign.rotation.y = Math.PI; scene.add(roofSign);
  for (const sx of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.9, 0.1), steel); p.position.set(X + sx * 3.2, H + 0.45, z0 + 1.2); scene.add(p); }
  buildGunInterior({ shop, name: n === 1 ? "guns" : "guns" + n, x0: x0 + t, x1: x1 - t, z0: z0 + t, z1: z1 - t, H, door, rx: shop.rx, rz: shop.rz, xc: X });
  // the buying spot at the counter
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.0, 1.25, 40).rotateX(-Math.PI / 2), groundDecal(new THREE.MeshBasicMaterial({ color: RED, transparent: true, opacity: 0.8 }), 0.06));
  ring.position.set(shop.rx, 0.06, shop.rz); scene.add(ring); shop.ring = ring;
  if (!ui.gunApi) ui.gunApi = { current: null };
  ui.gunApi.current = { buyGun: (id) => buyGun(id), buyAmmo: (id) => buyAmmo(id), takeAll, close: closeGunShop, takeBelt: () => buyBelt(), buyArmour: () => buyArmour() };
  gunOpen = false;
  return shop;
}

/* ---------------- interior ---------------- */
function buildGunInterior(o) {
  const { x0, x1, z0, z1, H, door, rx, rz, xc } = o;
  const room = makeRoom(o.name || "guns", { x0, x1, z0, z1, H });
  // R19 army makeover: olive walls, camo on every counter, island and display panel, camo netting, military crates,
  // ammo cans and sandbags, and much brighter light (white light lines in place of the red, more strips, lit walls)
  const warm = glow(0xfff4e2, 2.6), red = warm, amber = glow(0xffd08a, 2.0), soft = glow(0xfff0dc, 1.7);
  const metal = M.gunmetal(), black = M.matteBlack(), chrome = M.chrome(), glass = M.glass();
  const wood = std("gunwood", { color: 0x6a3e22, roughness: 0.55 });
  const camo = std("guncamo", { map: camoTex(), roughness: 0.82 }); camo.emissiveMap = camo.map; camo.emissive.setScalar(0.42);
  const slat = camo;
  const brickIn = std("gunarmywall", { map: armyWallTex(), roughness: 0.88 });              // olive painted block inside
  brickIn.emissiveMap = brickIn.map; brickIn.emissive.setScalar(0.42);
  const concrete = std("guncrete", { color: 0x8a877c, roughness: 0.95 });
  const ceilM = std("gunceil", { color: 0xb4b2a6, roughness: 0.92 }); ceilM.emissive.setScalar(0.34);
  const netM = std("gunnet", { map: netTex(), roughness: 0.9, alphaTest: 0.5, side: THREE.DoubleSide }); netM.emissiveMap = netM.map; netM.emissive.setScalar(0.3);
  // a box with its camo scaled to metres (one tile per 1.6 m) so long counters don't stretch the pattern
  const camoBox = (w, h, d, x, y, z, tag) => {
    const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, T = 1.6;
    const fs = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * fs[f][0] / T, uv.getY(i) * fs[f][1] / T); }
    return room.put(camo, g, x, y, z, 0, 0, 0, tag);
  };
  // a CC0 model prop (see propGeo), scaled by sc, standing at y0, turned by ry
  const prop = (key, sc, x, y0, z, ry = 0, rx = 0) => room.put(propPal(), propGeo(key).scale(sc, sc, sc), x, y0, z, rx, ry, 0, "props");
  const freeTag = std("gunfreetag", { map: freeTagTex(), roughness: 0.5 }); freeTag.emissiveMap = freeTag.map; freeTag.emissive.setScalar(0.45);
  const neon = std("gunfreeneon", { map: freeNeonTex(), roughness: 0.4 }); neon.emissiveMap = neon.map; neon.emissive.setScalar(0.95);
  const cz = z1 - 3.6;                 // the counter line (customer side faces the door)
  const cw = 7.4, cd = 0.75, ch = 1.0;
  const shelfX = [x0 + 0.32, x1 - 0.32];
  const isl = { dx: 3.0, w: 1.2, d: 2.6, h: 0.75, z: z0 + 3.65 };     // R14: two glass display islands either side of the aisle

  /* floor: dark slate tiles, a red stripe from the door to the counter, light pools under the lamps */
  const lamps = [[xc - 3, z0 + 2.5], [xc + 3, z0 + 2.5], [xc - 3, cz - 1], [xc + 3, cz - 1], [xc, cz + 1.4], [xc - 3, isl.z + 1.0], [xc + 3, isl.z + 1.0]];
  paintedFloor(room, x0, x1, z0, z1, 1024, (g, Xp, Zp, p, Wp, Hp) => {
    g.fillStyle = "#3d3f34"; g.fillRect(0, 0, Wp, Hp);
    const R = (k) => Math.sin(k * 12.9898) * 0.5 + 0.5;
    for (let i = 0, x = x0; x < x1; x += 0.8, i++) for (let j = 0, z = z0; z < z1; z += 0.8, j++) {
      const v = 92 + R(i * 31 + j) * 16; g.fillStyle = `rgb(${v},${v + 2},${v - 10})`;
      g.fillRect(Xp(x) + 1.5, Zp(z) + 1.5, 0.8 * p - 3, 0.8 * p - 3);
    }
    grain(g, Wp, Hp, 7, 19);
    for (const [lx, lz] of lamps) pool(g, Xp(lx), Zp(lz), 2.6 * p, "rgba(255,240,220,A)", 0.2);
    // olive runner from the door to the ring, ring decal ground pad
    g.fillStyle = "rgba(62,74,38,0.85)"; g.fillRect(Xp(xc - 0.7), Zp(z0), 1.4 * p, Zp(rz - 1.3) - Zp(z0));
    g.strokeStyle = "rgba(214,178,58,0.8)"; g.lineWidth = 0.03 * p; g.strokeRect(Xp(xc - 0.7), Zp(z0), 1.4 * p, Zp(rz - 1.3) - Zp(z0));
    g.fillStyle = "rgba(34,38,24,0.75)"; g.beginPath(); g.arc(Xp(rx), Zp(rz), 1.55 * p, 0, Math.PI * 2); g.fill();
    // hazard stripes along the counter foot
    g.save(); rrect(g, Xp(xc - cw / 2), Zp(cz - cd / 2 - 0.35), cw * p, 0.25 * p, 2); g.clip();
    for (let k = -2; k < cw / 0.3 + 2; k++) { g.fillStyle = k % 2 ? "#d8a32a" : "#1b1a1c"; g.beginPath(); const sx = Xp(xc - cw / 2) + k * 0.3 * p; g.moveTo(sx, Zp(cz - cd / 2 - 0.1)); g.lineTo(sx + 0.15 * p, Zp(cz - cd / 2 - 0.35)); g.lineTo(sx + 0.45 * p, Zp(cz - cd / 2 - 0.35)); g.lineTo(sx + 0.3 * p, Zp(cz - cd / 2 - 0.1)); g.fill(); }
    g.restore();
    aoEdge(g, 0, 0, Wp, Hp, "x", 0.6 * p, 0.35); aoEdge(g, Wp, 0, Wp, Hp, "x", -0.6 * p, 0.35);
    aoEdge(g, 0, 0, Wp, Hp, "z", 0.6 * p, 0.3); aoEdge(g, 0, Hp, Wp, Hp, "z", -0.6 * p, 0.35);
    aoBox(g, Xp(xc - cw / 2), Zp(cz - cd / 2), Xp(xc + cw / 2), Zp(cz + cd / 2), 0.3 * p, 0.35);
    for (const sx of shelfX) aoBox(g, Xp(sx - 0.3), Zp(z0 + 1.4), Xp(sx + 0.3), Zp(cz - 1.2), 0.25 * p, 0.3);
    for (const s of [-1, 1]) aoBox(g, Xp(xc + s * isl.dx - isl.w / 2), Zp(isl.z - isl.d / 2), Xp(xc + s * isl.dx + isl.w / 2), Zp(isl.z + isl.d / 2), 0.3 * p, 0.35);
  }, (g, Xp, Zp, p) => {
    for (const [lx, lz] of lamps) pool(g, Xp(lx), Zp(lz), 2.6 * p, "rgba(255,244,226,A)", 0.45);
    pool(g, Xp(rx), Zp(rz), 1.8 * p, "rgba(255,80,50,A)", 0.3);
  }, { ei: 0.8, rough: 0.4, metal: 0.05, env: 0.35, base: "#55574a" });

  /* walls: olive painted block; a white light line at the ceiling */
  const fw = x1 - x0, fd = z1 - z0;
  room.panel(brickIn, fw, H, xc, H / 2, z1 - 0.01, Math.PI, 3.2, "clad");                       // back wall face
  room.panel(brickIn, fd, H, x0 + 0.01, H / 2, (z0 + z1) / 2, Math.PI / 2, 3.2, "clad");
  room.panel(brickIn, fd, H, x1 - 0.01, H / 2, (z0 + z1) / 2, -Math.PI / 2, 3.2, "clad");
  // front wall, inside face: two pieces either side of the doorway (one full-width face drew a wall across the open door)
  const fs = (fw - door) / 2;
  room.panel(brickIn, fs, H, x0 + fs / 2, H / 2, z0 + 0.01, 0, 3.2, "clad");
  room.panel(brickIn, fs, H, x1 - fs / 2, H / 2, z0 + 0.01, 0, 3.2, "clad");
  camoBox(door + 0.3, H - 2.7, 0.05, xc, 2.7 + (H - 2.7) / 2, z0 + 0.03, "clad");             // over the door
  room.box(concrete, fw, 0.1, 0.04, xc, 0.05, z1 - 0.03, 0, "clad");                            // skirting
  for (const sx of [x0 + 0.03, x1 - 0.03]) room.box(concrete, 0.04, 0.1, fd, sx, 0.05, (z0 + z1) / 2, 0, "clad");
  room.box(red, fw - 0.1, 0.04, 0.04, xc, H - 0.12, z1 - 0.04, 0, "clad");
  for (const sx of [x0 + 0.04, x1 - 0.04]) room.box(red, 0.04, 0.04, fd - 0.1, sx, H - 0.12, (z0 + z1) / 2, 0, "clad");
  // ceiling: dark, with two lines of strip lights and lamp heads over the pools
  room.flat(ceilM, fw, fd, xc, H - 0.02, (z0 + z1) / 2, true, 0, "ceiling");
  for (const sx of [-4.6, -1.5, 1.5, 4.6]) room.box(warm, 0.16, 0.04, fd - 1.0, xc + sx, H - 0.06, (z0 + z1) / 2, 0, "ceiling-light");
  for (const [lx, lz] of lamps) { room.cyl(black, 0.16, 0.22, 0.16, lx, H - 0.12, lz, 8, "ceiling-light"); room.cyl(soft, 0.17, 0.17, 0.01, lx, H - 0.205, lz, 8, "ceiling-light"); }

  /* back wall: a slat wall of long guns, lit from above, behind the counter */
  const bw = fw - 1.6, bz = z1 - 0.06;
  camoBox(bw, 2.5, 0.08, xc, 1.0 + 1.25, bz, "rack");
  for (let k = 0; k < 10; k++) room.box(black, bw, 0.02, 0.1, xc, 1.05 + k * 0.25, bz - 0.01, 0, "rack");          // slats
  room.box(red, bw, 0.03, 0.05, xc, 3.53, bz - 0.06, 0, "rack");                                                 // light bar over the rack
  const signM = std("gunsign", { map: signCanvas(), roughness: 0.5 }); signM.emissiveMap = signM.map; signM.emissive.setScalar(1.1);
  room.panel(signM, 3.6, 0.79, xc, 3.98, bz - 0.02, Math.PI, 0, "sign");                                         // the shop's name over the rack
  room.box(red, bw, 0.03, 0.05, xc, 0.98, bz - 0.06, 0, "rack");
  const rack = [["rifle", -2.9, 3.0], ["sniper", 1.9, 3.0], ["shotgun", -2.9, 2.35], ["rpg", 1.9, 2.3], ["smg", -2.9, 1.7], ["rifle", 1.9, 1.65], ["shotgun", -0.5, 1.55]];
  for (const [id, dx, y] of rack) {
    placeGun(room, id, xc + dx, y, bz - 0.12, id === "rpg" ? 1.3 : 1.8, false, 0, metal, wood);
    room.box(chrome, 0.04, 0.1, 0.1, xc + dx - 0.35, y - 0.1, bz - 0.06, 0, "rack");                               // hooks
    room.box(chrome, 0.04, 0.1, 0.1, xc + dx + 0.35, y - 0.1, bz - 0.06, 0, "rack");
    room.box(freeTag, 0.32, 0.12, 0.02, xc + dx, y - 0.32, bz - 0.06, 0, "rack");                                   // FREE tag
  }
  // a range window in the back wall, right of the rack (lit lane, targets)
  room.box(black, 0.9, 2.0, 0.06, x1 - 0.55, 1.0 + 1.0, bz - 0.01, 0, "range");
  room.box(soft, 0.7, 1.8, 0.02, x1 - 0.55, 2.0, bz - 0.04, 0, "range");
  prop("target", 1.6, x1 - 0.55, 1.75, bz - 0.12, Math.PI / 2);

  /* the counter: dark steel base, glass case with handguns inside, a till and a bell */
  camoBox(cw, ch - 0.25, cd, xc, (ch - 0.25) / 2, cz, "counter");
  room.box(red, cw, 0.03, 0.02, xc, 0.12, cz - cd / 2 - 0.01, 0, "counter");                     // kick light
  room.box(soft, cw - 0.2, 0.02, cd - 0.15, xc, ch - 0.24, cz, 0, "counter");                     // lit bed of the case
  room.box(glass, cw, 0.25, cd, xc, ch - 0.125, cz, 0, "counter");
  room.box(chrome, cw + 0.02, 0.025, cd + 0.02, xc, ch, cz, 0, "counter");
  const caseGuns = [["pistol", -2.7], ["revolver", -1.5], ["pistol", -0.3], ["revolver", 0.9], ["smg", 2.4]];
  for (const [id, dx] of caseGuns) {
    placeGun(room, id, xc + dx, ch - 0.19, cz, 1.6, true, 0.25, metal, wood);
    room.box(freeTag, 0.2, 0.008, 0.075, xc + dx + 0.3, ch - 0.225, cz + 0.2, 0, "counter");                        // FREE tag in the case
  }
  room.block(black, 0.42, 0.28, 0.34, xc + 3.1, ch + 0.012, cz + 0.08, 0, "counter");             // till
  room.box(amber, 0.3, 0.12, 0.01, xc + 3.1, ch + 0.2, cz - 0.1, 0, "counter");
  room.cyl(chrome, 0.06, 0.08, 0.06, xc - 3.3, ch + 0.04, cz - 0.15, 12, "counter");               // bell
  // behind the counter: a stool and a back bench of ammo crates
  room.cyl(chrome, 0.03, 0.03, 0.65, xc + 1.2, 0.33, cz + 1.1, 8, "behind");
  room.cyl(black, 0.2, 0.2, 0.06, xc + 1.2, 0.68, cz + 1.1, 14, "behind");

  /* ammo shelving down both side walls: steel uprights, four shelves of coloured boxes, a light line */
  const boxes = palette("armyammo", [0x55613a, 0x9a8d5e, 0x5a4026, 0xc8a02a, 0x2a2e22, 0xb09a6a, 0x3a4a2a]);
  const s0 = z0 + 1.4, s1 = cz - 1.2, sl = s1 - s0;
  for (const [i, sx] of shelfX.entries()) {
    const face = i === 0 ? 1 : -1;
    for (const z of [s0, s0 + sl / 2, s1]) room.block(metal, 0.5, 2.6, 0.05, sx, 0, z, 0, "shelf");
    for (let k = 0; k < 4; k++) {
      const y = 0.35 + k * 0.6;
      room.block(metal, 0.5, 0.03, sl, sx, y, (s0 + s1) / 2, 0, "shelf");
      room.box(amber, 0.02, 0.02, sl - 0.1, sx + face * 0.25, y + 0.5, (s0 + s1) / 2, 0, "shelf");
      let z = s0 + 0.12, n = 0;
      while (z < s1 - 0.2) {
        const bwid = 0.22 + ((k * 7 + n * 3) % 4) * 0.05, bh = 0.16 + ((k + n) % 3) * 0.06;
        room.put(boxes, palUV(new THREE.BoxGeometry(0.32, bh, bwid), boxes, (k * 3 + n) % 7), sx, y + 0.015 + bh / 2, z + bwid / 2, 0, 0, 0, "shelf");
        z += bwid + 0.04; n++;
      }
    }
  }
  /* front corners: an army generator and a cluster of olive drums (left), stacked long gun cases (right), a range
     target on the left wall (all CC0 models, repainted) */
  prop("generator", 1.5, x0 + 1.75, 0, z0 + 0.5, Math.PI);
  prop("drums", 2.0, x0 + 0.66, 0, z0 + 0.85);
  prop("crate", 1.1, x1 - 0.4, 0, z0 + 0.85);
  prop("crate", 1.0, x1 - 0.4, 0.41, z0 + 0.8, 0.12);
  prop("drum", 2.6, x1 - 0.45, 0.78, z0 + 0.6, 0.5);
  prop("target", 2.2, x0 + 0.16, 1.55, z0 + 0.75);

  /* ---- R14 fit-out ---- */
  // two glass display islands either side of the aisle: steel base, lit bed, handguns laid out under glass, FREE
  // tags, and a featured long gun on chrome posts over the glass; a track of spotlights over each
  const top = isl.h + 0.22;
  for (const [s, feat, laid] of [[-1, "sniper", ["pistol", "smg", "revolver", "pistol"]], [1, "rpg", ["revolver", "pistol", "smg", "revolver"]]]) {
    const ix = xc + s * isl.dx, iz = isl.z;
    camoBox(isl.w, isl.h, isl.d, ix, isl.h / 2, iz, "island");
    for (const e of [-1, 1]) room.box(red, 0.02, 0.03, isl.d, ix + e * (isl.w / 2 + 0.01), 0.1, iz, 0, "island");          // kick lights
    room.box(soft, isl.w - 0.2, 0.02, isl.d - 0.2, ix, isl.h + 0.01, iz, 0, "island");                                  // lit bed
    room.box(glass, isl.w, 0.22, isl.d, ix, isl.h + 0.11, iz, 0, "island");
    room.box(chrome, isl.w + 0.02, 0.025, isl.d + 0.02, ix, top, iz, 0, "island");
    laid.forEach((id, k) => {
      const gz = iz - 0.9 + k * 0.6;
      placeGun(room, id, ix - 0.12, isl.h + 0.06, gz, 1.5, true, Math.PI / 2, metal, wood);
      room.box(freeTag, 0.075, 0.008, 0.2, ix + 0.38, isl.h + 0.03, gz, 0, "island");
    });
    for (const e of [-0.45, 0.45]) room.cyl(chrome, 0.018, 0.018, 0.34, ix, top + 0.17, iz + e, 8, "island");                 // posts
    placeGun(room, feat, ix, top + 0.42, iz, feat === "rpg" ? 1.15 : 1.25, false, Math.PI / 2, metal, wood);
    room.box(freeTag, 0.04, 0.16, 0.42, ix, top + 0.1, iz - isl.d / 2 + 0.3, 0, "island");                                // tent tag at the door end
    room.box(black, 0.06, 0.04, isl.d + 0.4, ix, H - 0.05, iz, 0, "ceiling-light");                                       // track
    for (const e of [-0.9, 0, 0.9]) {
      room.cyl(black, 0.012, 0.012, 0.16, ix, H - 0.15, iz + e, 6, "ceiling-light");
      room.cyl(black, 0.07, 0.05, 0.16, ix, H - 0.3, iz + e, 12, "ceiling-light");
      room.cyl(soft, 0.05, 0.05, 0.01, ix, H - 0.385, iz + e, 12, "ceiling-light");
    }
  }
  // long guns over the ammo shelves on both side walls, on slat panels with a light bar and FREE tags
  const sm = (s0 + s1) / 2;
  for (const [i, wx] of [[0, x0], [1, x1]]) {
    const f = i === 0 ? 1 : -1, ry = f * Math.PI / 2;
    camoBox(0.06, 0.95, sl, wx + f * 0.04, 3.2, sm, "walldisplay");
    for (let k = 0; k < 4; k++) room.box(black, 0.1, 0.02, sl, wx + f * 0.06, 2.83 + k * 0.25, sm, 0, "walldisplay");
    room.box(red, 0.05, 0.03, sl, wx + f * 0.1, 3.72, sm, 0, "walldisplay");
    const set = i === 0 ? [["rifle", 1.15], ["sniper", 1.0], ["shotgun", 1.15]] : [["smg", 1.4], ["rpg", 0.95], ["rifle", 1.15]];
    set.forEach(([id, sc], k) => {
      const gz = s0 + sl * (k + 0.5) / 3;
      placeGun(room, id, wx + f * 0.16, 3.22, gz, sc, false, ry, metal, wood);
      room.box(freeTag, 0.02, 0.1, 0.27, wx + f * 0.1, 2.86, gz, 0, "walldisplay");
    });
    room.panel(neon, 3.2, 0.625, wx + f * 0.02, 4.12, sm, ry, 0, "neon");                                                // EVERYTHING FREE
  }
  // handgun pegboards on the front wall, either side of the door, lit from above
  for (const s of [-1, 1]) {
    const bx = xc + s * (door / 2 + 2.15), by = 1.9, pz = z0 + 0.04;
    camoBox(3.2, 1.5, 0.06, bx, by, pz, "pegboard");
    room.box(warm, 3.0, 0.03, 0.05, bx, by + 0.82, pz + 0.05, 0, "pegboard");
    const ids = s < 0 ? ["pistol", "revolver", "smg", "revolver", "pistol", "pistol"] : ["revolver", "smg", "pistol", "pistol", "revolver", "smg"];
    ids.forEach((id, k) => {
      const gx = bx + ((k % 3) - 1) * 1.0, gy = by + (k < 3 ? 0.36 : -0.34);
      placeGun(room, id, gx, gy, pz + 0.09, 1.45, false, 0, metal, wood);
      for (const e of [-0.12, 0.12]) room.box(chrome, 0.02, 0.02, 0.08, gx + e, gy - 0.1, pz + 0.06, 0, "pegboard");
      room.box(freeTag, 0.24, 0.09, 0.015, gx, gy - 0.24, pz + 0.04, 0, "pegboard");
    });
  }
  room.panel(neon, 2.3, 0.45, xc, 3.55, z0 + 0.07, 0, 0, "neon");                                                          // over the door, inside
  // free ammo crates at both ends of the counter: open olive crates heaped with boxes and loose rounds, a FREE sign
  const crate = { w: 1.1, d: 0.6, h: 0.78 }, crZ = cz - 0.05;
  for (const s of [-1, 1]) {
    const kx = xc + s * (cw / 2 + 0.85);
    room.block(metal, crate.w - 0.1, 0.38, crate.d - 0.1, kx, 0, crZ, 0, "crate");                               // steel stand
    prop("crate", 1.05, kx, 0.38, crZ, Math.PI / 2);                                                               // a long gun case
    room.put(boxes, palUV(new THREE.BoxGeometry(crate.w + 0.02, 0.06, crate.d + 0.02), boxes, 3), kx, crate.h - 0.12, crZ, 0, 0, 0, "crate");
    for (let k = 0; k < 4; k++) room.put(boxes, palUV(new THREE.BoxGeometry(0.3, 0.14, 0.22), boxes, (k * 2 + 1) % 7), kx - 0.2 + (k % 2) * 0.38, crate.h + 0.07 + Math.floor(k / 2) * 0.14, crZ - 0.12 + (k % 2) * 0.2, 0, 0.2 * k, 0, "crate");
    for (let r = 0; r < 3; r++) for (let q = 0; q < 6; q++) room.put(boxes, palUV(new THREE.CylinderGeometry(0.022, 0.022, 0.12, 6, 1, true), boxes, 3), kx - 0.3 + q * 0.11, crate.h + 0.06, crZ + 0.18 - r * 0.07, 0, 0, 0, "crate");
    room.cyl(chrome, 0.015, 0.015, 1.0, kx + s * 0.32, crate.h + 0.5, crZ + 0.22, 8, "crate");
    room.box(freeTag, 0.5, 0.19, 0.03, kx + s * 0.32, crate.h + 1.05, crZ + 0.22, 0, "crate");
  }
  // behind the counter, back-left corner: gun cases stacked, a drum
  prop("crate", 1.1, x0 + 0.45, 0, z1 - 0.8); prop("crate", 1.0, x0 + 0.45, 0.41, z1 - 0.8, -0.08);
  prop("drum", 2.6, x0 + 1.15, 0, z1 - 0.4);
  // camo netting: a swagged valance across the room between the islands and the counter, tied up every 2.4 m
  {
    const nw = fw - 0.1, nh = 0.95, zv = z0 + 5.6, g = new THREE.PlaneGeometry(nw, nh, 24, 4);
    const pos = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const u = (pos.getX(i) + nw / 2) / nw, v = (pos.getY(i) + nh / 2) / nh, sw = Math.abs(Math.sin(u * Math.PI * nw / 2.4));
      pos.setY(i, pos.getY(i) + (1 - v) * 0.55 * (1 - sw));
      pos.setZ(i, (1 - v) * 0.12 * Math.sin(u * 23));
      uv.setXY(i, uv.getX(i) * nw, uv.getY(i) * nh);
    }
    g.computeVertexNormals();
    room.put(netM, g, xc, H - 0.04 - nh / 2, zv, 0, 0, 0, "net");
  }
  room.finish(scene);
  /* colliders: counter, shelves, bench */
  addCollider(xc - cw / 2, xc + cw / 2, cz - cd / 2, cz + cd / 2, ch);
  for (const sx of shelfX) addCollider(sx - 0.25, sx + 0.25, s0 - 0.03, s1 + 0.03, 2.6);
  addCollider(x1 - 0.65, x1 - 0.15, z0 + 0.3, z0 + 1.4, 0.75);                                   // crate stack
  addCollider(x0 + 1.2, x0 + 2.3, z0 + 0.1, z0 + 0.9, 0.6); addCollider(x0 + 0.05, x0 + 1.2, z0 + 0.35, z0 + 1.35, 0.7);   // generator, drums
  addCollider(x0 + 0.1, x0 + 1.45, z1 - 1.45, z1 - 0.1, 1.1);                                    // cases and drum behind the counter
  for (const s of [-1, 1]) {
    addCollider(xc + s * isl.dx - isl.w / 2, xc + s * isl.dx + isl.w / 2, isl.z - isl.d / 2, isl.z + isl.d / 2, 1.0);          // display islands
    const kx = xc + s * (cw / 2 + 0.85);
    addCollider(kx - crate.w / 2, kx + crate.w / 2, crZ - crate.d / 2, crZ + crate.d / 2, crate.h + 0.2);                     // ammo crates
  }
  o.shop.room = room; o.shop.counter = { x0: xc - cw / 2, x1: xc + cw / 2, z0: cz - cd / 2, z1: cz + cd / 2 };
  return room;
}
