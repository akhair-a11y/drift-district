// check:carry (online plan 36.2): the carry limit, in the real game booted headless with a real sign-in (the worker
// runs in Node through worker-harness.mjs).
//  - six slots (melee, pistol, SMG, shotgun, rifle, heavy); every weapon in the game maps to one (fists to none);
//    throwables (the Tactical Belt's grenades and knife) are not weapons here and never count.
//  - a guest plays like today (PLAN.md): several guns per slot, nothing trimmed.
//  - signed in, one weapon per slot: with all six filled a 7th street pickup is refused until E swaps it (walking away
//    keeps yours); the swap leaves the old gun on the ground with its rounds; picking a gun up off the ground whose
//    slot is taken swaps the same way; the gun shop puts your old gun away (owned, not carried: TAKE · YOURS hands it
//    back with its rounds) or leaves a pickup on the floor; the shop row says SWAPS YOUR ...
//  - the respawn kit, iamgod (bypasses while on, trims when off) and a minigame's loadout (bounty: bypasses while it
//    runs, your guns come back after) all end with one weapon per slot.
//  - the weapon wheel's state lists the six slots, and WeaponWheel.jsx draws them.
// Exit code 1 on any failure.   npm run check:carry
import { makeWorld } from "./worker-harness.mjs";
import { bootGame } from "./headless.mjs";
import { readFileSync } from "node:fs";

let fails = 0, n = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const expect = (c, m, info) => { n++; if (c) console.log("ok   " + m); else fail(m + (info !== undefined ? ": " + JSON.stringify(info).slice(0, 400) : "")); };
const guard = async (name, fn) => { try { await fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };

const W = await makeWorld();
const store = {};
globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
const m = await bootGame();
const THREE = await import("three");
const { ui } = await import("../src/game/ctx.js");
const ACC = await import("../src/game/account.js");
const E = await import("../src/game/economy.js");
const SB = await import("../src/game/shop-buy.js");
const SV = await import("../src/game/save.js");
const GO = await import("../src/game/guns-owned.js");
const G = await import("../src/game/gunshop.js");
const CL = await import("../src/game/carry-limit.js");
const D = await import("../src/game/weapon-drop.js");
const NB = await import("../src/game/grenades.js");
const A = await import("../src/game/activity.js");
const AP = await import("../src/game/activity-places.js");
const P = m["05"], C = m["18"], WP = m["20"], LAW = m["14"], LW = m["11"], S = m["35"], MN = m["19"];
const pl = C.pl, me = P.player;
m["07"].traffic.length = 0;
m["08"].peds.length = 0;

const calls = [];
const fetchFake = async (url, o) => {
  const path = String(url).replace(/^https?:\/\/[^/]+/, "");
  calls.push(path);
  const res = await W.raw(path, o && o.body ? JSON.parse(o.body) : undefined);
  return { status: res.status, text: async () => res.text, json: async () => res.json };
};
const mem = new Map();
ACC.configure({ fetch: fetchFake, storage: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) } });
E.configureEconomy({ fetch: fetchFake });
SB.configureShop({ fetch: fetchFake });
SV.configureSaves({ fetch: fetchFake, beacon: () => false });
ui.setGunUI = () => {};
const el = () => ({ style: {}, dataset: {}, innerHTML: "", textContent: "" });
ui.actHudRef = { current: el() }; ui.actBigRef = { current: el() }; ui.actResRef = { current: el() };
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setTimeout(r, 0)); };
let t = 0;
const step = (k = 1) => { for (let i = 0; i < k; i++) { t += 1 / 60; LW.law.stars = 0; LW.law.heat = 0; pl.hp = Math.max(pl.hp, 50); S.step(1 / 60, t); } };
const run = (sec) => step(Math.round(sec * 60));
const waitLoaded = async () => { for (let i = 0; i < 80 && !(SV.saveState.loaded && GO.ownedKnown()); i++) await new Promise((r) => setTimeout(r, 10)); await settle(); step(2); };
const ids = () => C.WEAPONS.filter((w) => w.id !== "fists" && pl.inv[w.id].owned).map((w) => w.id);
const onePerSlot = () => CL.CARRY_SLOTS.every((s) => CL.inSlot(s).length <= 1);
const W_ = (id) => C.WEAPONS[C.WI[id]];
const give = (id, mag, res) => { const w = W_(id), iv = pl.inv[id]; iv.owned = true; iv.mag = mag ?? (w.mag || 0); iv.res = res ?? (w.mag || 0) * 2; };
const idOf = (nm) => W.db.prepare("SELECT id FROM users WHERE name = ?").get(nm).id;
const total = (nm) => { const r = W.db.prepare("SELECT cash + bank AS t FROM wallets WHERE user_id = ?").get(idOf(nm)); return r ? r.t : 0; };

// a quiet spot on foot, away from the city's own pickups
function reset(x = 30, z = 0) {
  P.session.mode = "foot"; me.air = null; me.down = 0; me.climb = null; me.tumble = null;
  me.pos.set(x, 0, z); me.vel.set(0, 0, 0); me.heading = 0;
  pl.reloadT = 0; pl.cool = 0; pl.atk = null; pl.lock = null;
  D.clearDrops();
}
// a street pickup of `kind` right here (the same shape 19-melee-npc.js builds)
function streetPickup(kind, x, z) {
  const g = new THREE.Group(); g.position.set(x, 0.95, z);
  const pk = { kind, g, pos: g.position, t: 0, col: 0xffffff, y0: 0 };
  MN.pickups.push(pk);
  return pk;
}
const dropOf = (id) => D.DROPS.find((it) => it.id === id);
// E on the nearest thing on the ground, until the pick-up is done
function pickUpHere() { if (!D.pickupKey()) return false; run(1.1); return true; }

/* ---------------- slots and the mapping ---------------- */
await guard("slots", async () => {
  expect(CL.CARRY_SLOTS.join() === "melee,pistol,smg,shotgun,rifle,heavy" && CL.CARRY_MAX === 6, "six slots: melee, pistol, SMG, shotgun, rifle, heavy");
  const map = Object.fromEntries(C.WEAPONS.map((w) => [w.id, CL.carrySlot(w.id)]));
  expect(C.WEAPONS.every((w) => (w.id === "fists") === !map[w.id]) && C.WEAPONS.every((w) => !map[w.id] || CL.CARRY_SLOTS.includes(map[w.id])), "every weapon in the game has a slot (fists none)", map);
  expect(map.revolver === "pistol" && map.sniper === "rifle" && map.rpg === "heavy" && map.bat === "melee" && map.axe === "melee", "revolver -> pistol, sniper rifle -> rifle, rocket launcher -> heavy, bat and axe -> melee", map);
  expect(!C.WEAPONS.some((w) => /grenade|knife|nade/i.test(w.id)), "throwables (grenades, the knife) are on the belt, not weapons with a slot");
});

/* ---------------- guests: today's game ---------------- */
await guard("guest", async () => {
  ACC.playAsGuest(); E.startEconomy(); SV.startSaves(); await settle();
  reset(); run(0.5);
  give("revolver"); give("sniper");
  run(0.5);
  expect(pl.inv.pistol.owned && pl.inv.revolver.owned && pl.inv.rifle.owned && pl.inv.sniper.owned && !CL.carryActive(), "a guest carries several guns a slot, nothing trimmed (guest play stays as today)", ids());
  const pk = streetPickup("bat", me.pos.x, me.pos.z); run(0.3);
  expect(pl.inv.bat.owned && !CL.carryOffer, "a guest takes a street pickup straight away, no swap asked");
  MN.pickups.splice(MN.pickups.indexOf(pk), 1);
  if (D.holdingHeldOnly()) D.dropHeld();
  pl.inv.revolver.owned = false; pl.inv.sniper.owned = false; pl.inv.bat.owned = false; D.clearDrops();
});

/* ---------------- signed in ---------------- */
await guard("signed in: six slots", async () => {
  const su = await ACC.signUp("Carry_One", "long enough 9");
  if (!su.ok) throw new Error("sign up failed: " + JSON.stringify(su));
  await waitLoaded();
  W.world.wallet.change(idOf("Carry_One"), 200000, "prize", "test:carry");
  await E.refreshEcon(); await settle();
  expect(CL.carryActive() && !ids().length, "signed in: the limit is on, a new account carries nothing", ids());
  reset(); run(0.2);
  for (const g of ["pistol", "smg", "shotgun", "rifle", "rpg"]) { const r = await G.buyGun(g); await settle(); if (!r) fail("couldn't buy the " + g); }
  expect(ids().sort().join() === "pistol,rifle,rpg,shotgun,smg", "bought one gun for each gun slot", ids());
  WP.selectWeapon(C.WI.pistol); run(0.8);
  const st = WP.carrySlots();
  expect(st.length === 6 && st.map((s) => s.label).join() === "MELEE,PISTOL,SMG,SHOTGUN,RIFLE,HEAVY", "the wheel's state lists the six slots", st.map((s) => s.label));
  expect(st[0].name === "FISTS" && st[1].name === "PISTOL" && st[1].wi === C.WI.pistol && st[5].name === "ROCKET LAUNCHER" && st.every((s) => !s.more), "  each with what it holds (fists in an empty melee slot)", st.map((s) => s.name));
  expect(WP.wheelState().slots.length === 6 && WP.wheelState().items.length === C.WEAPONS.length, "  wheelState(): slots for the wheel, items by weapon number for the menu");
});

await guard("signed in: a 7th from the street", async () => {
  reset(); WP.selectWeapon(C.WI.smg); run(0.8);
  pl.inv.pistol.mag = 9; pl.inv.pistol.res = 41;
  const n0 = CL.carryCount();
  const pk = streetPickup("revolver", me.pos.x + 0.4, me.pos.z);
  run(0.3);
  expect(!pl.inv.revolver.owned && pk.g.visible !== false && CL.carryOffer && CL.carryOffer.old === "pistol" && CL.carryOffer.id === "revolver", "standing on a revolver with the pistol slot taken: refused, a swap is offered", CL.carryOffer);
  const pr = D.dropPrompt("E");
  expect(/SWAP YOUR PISTOL FOR THE REVOLVER/.test(pr) && /WALK AWAY/.test(pr), "  the prompt asks: E swaps, walking away keeps yours", pr);
  me.pos.x += 4; run(0.3);
  expect(!CL.carryOffer && pl.inv.pistol.owned && !pl.inv.revolver.owned && CL.carryCount() === n0, "walking away keeps the pistol (no offer left, nothing taken)");
  me.pos.x -= 4; run(0.3);
  expect(D.pickupKey() === true, "E on the pickup takes the swap");
  run(0.2);
  const dp = dropOf("pistol");
  expect(pl.inv.revolver.owned && !pl.inv.pistol.owned && C.curW().id === "revolver", "  the revolver is in your hand, the pistol off you", ids());
  expect(dp && dp.mag === 9 && dp.res === 41, "  the pistol lies on the ground with its rounds", dp && [dp.mag, dp.res]);
  expect(CL.carryCount() === n0 && onePerSlot(), "  still one weapon a slot", ids());
  MN.pickups.splice(MN.pickups.indexOf(pk), 1);
  run(2);
  // and off the ground: the pistol back, the revolver down
  const pr2 = D.dropPrompt("E");
  expect(/SWAP YOUR REVOLVER FOR THE PISTOL \(PISTOL SLOT\)/.test(pr2), "next to the dropped pistol the prompt says it swaps", pr2);
  expect(pickUpHere() && pl.inv.pistol.owned && !pl.inv.revolver.owned && pl.inv.pistol.mag === 9 && pl.inv.pistol.res === 41, "picking the pistol up off the ground swaps it back (its rounds kept)", ids());
  expect(dropOf("revolver") && !dropOf("pistol") && onePerSlot() && CL.carryCount() === n0, "  the revolver now lies on the ground; still one a slot", D.DROPS.map((d) => d.id));
  D.clearDrops();
});

await guard("signed in: melee and throwables", async () => {
  reset(); WP.selectWeapon(C.WI.fists); run(0.6);
  const r = G.buyGun("bat");   // melee is free
  run(0.3);
  expect(r && pl.inv.bat.owned && CL.carryCount() === 6, "the bat fills the melee slot: six weapons on you", ids());
  const pk = streetPickup("axe", me.pos.x, me.pos.z); run(0.3);
  expect(!pl.inv.axe.owned && CL.carryOffer && CL.carryOffer.old === "bat", "a 7th (the battle axe) is refused, a swap offered", CL.carryOffer);
  NB.nadeState().belt = false; NB.nadeState().n = 0;
  G.buyBelt(); run(0.2);
  expect(NB.nadeState().belt && NB.nadeState().n > 0 && CL.carryCount() === 6 && onePerSlot(), "the Tactical Belt (grenades, knife) on top of six weapons: throwables don't count", NB.nadeState());
  me.pos.x += 4; run(0.3); MN.pickups.splice(MN.pickups.indexOf(pk), 1);
  WP.selectWeapon(C.WI.bat); run(0.6);
  if (D.holdingHeldOnly()) D.dropHeld();
  D.clearDrops(); run(0.2);
  expect(!pl.inv.bat.owned && CL.carryCount() === 5, "dropped the bat: five again");
});

await guard("signed in: the gun shop", async () => {
  reset(); WP.selectWeapon(C.WI.smg); run(0.6);
  pl.inv.pistol.mag = 5; pl.inv.pistol.res = 33;
  const row = G.gunShopState().items.find((it) => it.id === "revolver");
  expect(row.swaps === "PISTOL" && row.price > 0, "the shop's revolver row says it swaps your pistol", row);
  const t0 = total("Carry_One");
  const ok1 = await G.buyGun("revolver"); await settle(); run(0.1);
  expect(ok1 && pl.inv.revolver.owned && !pl.inv.pistol.owned && GO.ownsGun("pistol") && GO.ownsGun("revolver") && t0 - total("Carry_One") === SB.GUNS.revolver, "buying the revolver: charged once, the pistol put away (still yours: owned, not carried)", ids());
  const prow = G.gunShopState().items.find((it) => it.id === "pistol");
  expect(prow.yours && !prow.owned && prow.swaps === "REVOLVER", "  the pistol shows TAKE · YOURS (and swaps the revolver)", prow);
  const n0 = calls.filter((p) => p === "/api/buy").length;
  expect(G.buyGun("pistol") === true && pl.inv.pistol.owned && !pl.inv.revolver.owned && pl.inv.pistol.mag === 5 && pl.inv.pistol.res === 33, "TAKE · YOURS: the pistol back with the rounds it had, the revolver put away", [pl.inv.pistol, ids()]);
  expect(calls.filter((p) => p === "/api/buy").length === n0 && total("Carry_One") === t0 - SB.GUNS.revolver, "  nothing bought or charged for the swap back");
  // a pickup in the slot (not yours on the server) is left on the shop floor
  WP.selectWeapon(C.WI.rifle); run(0.8);
  D.dropHeld(); run(1);
  const pk = streetPickup("sniper", me.pos.x, me.pos.z); run(0.3);
  expect(pl.inv.sniper.owned && !CL.carryOffer, "an empty rifle slot takes the street sniper rifle with no question");
  MN.pickups.splice(MN.pickups.indexOf(pk), 1);
  D.clearDrops();
  expect(G.buyGun("rifle") === true && pl.inv.rifle.owned && !pl.inv.sniper.owned && dropOf("sniper"), "TAKE · YOURS on the rifle: the picked-up sniper rifle (not yours) is left on the floor", [ids(), D.DROPS.map((d) => d.id)]);
  expect(onePerSlot(), "  one a slot after every shop swap", ids());
  D.clearDrops();
});

await guard("signed in: respawn kit", async () => {
  reset();
  await G.buyGun("revolver"); await settle();   // yours on the server already: the pistol goes away, the revolver comes
  WP.selectWeapon(C.WI.revolver); run(0.8);
  expect(pl.inv.revolver.owned && !pl.inv.pistol.owned, "carrying the revolver, the pistol put away");
  LAW.respawnPlayer(); run(0.5);
  expect(onePerSlot() && CL.inSlot("pistol").length === 1, "the respawn kit (which hands out the pistol) still leaves one gun in the pistol slot", ids());
  expect(pl.inv[C.curW().id].owned, "  the gun in your hand is one you carry", C.curW().id);
});

await guard("signed in: iamgod", async () => {
  reset();
  C.set_god(true); run(0.5);
  expect(C.WEAPONS.every((w) => pl.inv[w.id].owned) && CL.carryCount() === 9 && CL.carryBypass(), "iamgod on: every weapon, the limit stands aside (cheat bypass)", ids());
  WP.selectWeapon(C.WI.sniper); run(0.8);
  C.set_god(false); run(0.5);
  expect(onePerSlot() && CL.carryCount() <= 6 && pl.inv.sniper.owned && C.curW().id === "sniper", "iamgod off: back to one a slot, the gun in your hand kept", ids());
  expect(!pl.inv.axe.owned || !pl.inv.bat.owned, "  the melee slot holds one", ids());
  // the sniper rifle was iamgod's: get the rifle back for the next part
  if (!pl.inv.rifle.owned) { G.buyGun("rifle"); await settle(); }
  if (D.holdingHeldOnly()) D.dropHeld();
  D.clearDrops(); run(0.2);
});

await guard("signed in: a minigame's loadout", async () => {
  const B0 = AP.place("bounty");
  if (!B0) throw new Error("no bounty place");
  reset();
  if (!pl.inv.revolver.owned) { await G.buyGun("revolver"); await settle(); }
  WP.selectWeapon(C.WI.revolver); run(0.8);
  const mine = ids().sort().join();
  A.dismountNow(B0.x, B0.z, 0); run(0.1);
  A.actKey("race"); run(0.6);
  for (let i = 0; i < 600 && A.actCur() && A.actCur().phase === "count"; i++) run(1 / 60);
  const ph = A.actCur() && A.actCur().phase;
  run(0.5);
  expect(ph === "run" && pl.inv.pistol.owned && pl.inv.revolver.owned && pl.inv.smg.owned && CL.carryBypass(), "bounty hunt running: its loadout (pistol, SMG) on top of your revolver, the limit stands aside", [ph, ids()]);
  for (let i = 0; i < 3 && A.actCur(); i++) { A.actKey("quit"); run(0.4); }
  run(0.5);
  expect(!A.actCur() && ids().sort().join() === mine && onePerSlot(), "after the hunt: exactly your own guns again, one a slot", [mine, ids()]);
});

/* ---------------- the wheel draws slots ---------------- */
await guard("wheel", async () => {
  const src = readFileSync(new URL("../src/ui/WeaponWheel.jsx", import.meta.url), "utf8");
  expect(/data\.slots/.test(src) && /w\.label/.test(src) && /pickOf/.test(src), "WeaponWheel.jsx draws data.slots (slot name, what it holds) and picks by weapon number");
});

console.log(fails ? `\n${fails} of ${n} carry check(s) FAILED` : `\nall ${n} carry checks passed`);
process.exit(fails ? 1 : 0);
