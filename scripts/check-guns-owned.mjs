// check:gunsowned (online plan 36.1): guns are bought once and owned on the server.
//  server (worker/prices.js GUNS / armory through worker/world.js /api/buy, /api/guns, /api/load): buying a gun charges
//    its listed price once (reason "weapon") and records it in owned_weapons; a gun you own isn't sold again; not
//    enough money is refused and records nothing; melee and unknown guns aren't for sale; a browser amount is ignored;
//    the account's cheat flag doesn't make a gun free; a load gives back only owned guns (a faked save can't add one).
//  client (the real game booted headless): a new account carries no guns (the free starting kit is taken away) and
//    has no take-all; BUY charges once and hands the gun over; after sign-out and sign-in the owned guns come back and
//    the others (iamgod's, a pickup's, a faked save's) don't; a gun that's yours but not on you is handed back free;
//    the respawn kit is only your own guns; iamgod doesn't make guns free; a guest keeps the free shop with zero API
//    calls.
// Exit code 1 on any failure.   npm run check:gunsowned
import { makeWorld } from "./worker-harness.mjs";
import { bootGame } from "./headless.mjs";
import { GUNS, AMMO } from "../worker/prices.js";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);
const expect = (c, m, info) => (c ? ok(m) : fail(m + (info !== undefined ? ": " + JSON.stringify(info).slice(0, 400) : "")));
const guard = async (name, fn) => { try { await fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };

const W = await makeWorld();
const { call, db } = W;
const idOf = (n) => db.prepare("SELECT id FROM users WHERE name = ?").get(n).id;
const total = (n) => { const r = db.prepare("SELECT cash + bank AS t FROM wallets WHERE user_id = ?").get(idOf(n)); return r ? r.t : 0; };
const rows = (n) => db.prepare("SELECT COUNT(*) AS c FROM ledger WHERE user_id = ?").get(idOf(n)).c;
const owned = (n) => db.prepare("SELECT weapon FROM owned_weapons WHERE user_id = ? ORDER BY weapon").all(idOf(n)).map((r) => r.weapon);

/* ---------------- server ---------------- */
await guard("server", async () => {
  const A = await call("/api/signup", { name: "Gunner_A", password: "long enough 1" });
  W.world.wallet.change(idOf("Gunner_A"), 80000, "prize", "test:topup");
  let r = await call("/api/guns", { token: A.token });
  expect(r.ok && Array.isArray(r.guns) && !r.guns.length && r.prices && r.prices.smg === GUNS.smg, "a new account owns no guns (/api/guns), the price list comes with it", r);
  r = await call("/api/guns", {});
  expect(r && !r.ok, "/api/guns needs a sign-in", r);

  const t0 = total("Gunner_A"), n0 = rows("Gunner_A");
  r = await call("/api/buy", { token: A.token, kind: "weapon", item: "smg", id: "gun-smg-001", price: 1, amount: 1 });
  const row = db.prepare("SELECT reason, source, amount FROM ledger WHERE user_id = ? ORDER BY id DESC").get(idOf("Gunner_A"));
  expect(r.ok && r.price === GUNS.smg && t0 - total("Gunner_A") === GUNS.smg && rows("Gunner_A") === n0 + 1, `the SMG charges $${GUNS.smg.toLocaleString()} once (a browser amount is ignored)`, r);
  expect(row.reason === "weapon" && row.source === "weapon:smg:gun-smg-001" && row.amount === -GUNS.smg, "  ledger row: reason weapon, source weapon:smg:<id>", row);
  expect(owned("Gunner_A").join() === "smg" && r.guns && r.guns.join() === "smg", "  and records it as yours (owned_weapons; the answer lists your guns)", owned("Gunner_A"));
  const t1 = total("Gunner_A");
  r = await call("/api/buy", { token: A.token, kind: "weapon", item: "smg", id: "gun-smg-002" });
  expect(!r.ok && r.owned && /already own/i.test(r.error) && total("Gunner_A") === t1, "a gun you own isn't sold again (a new purchase id charges nothing)", r);
  r = await call("/api/buy", { token: A.token, kind: "weapon", item: "smg", id: "gun-smg-001" });
  expect(!r.ok && total("Gunner_A") === t1 && rows("Gunner_A") === n0 + 1, "the same purchase id again charges nothing", r);

  // melee, unknown guns and bad quantities are not for sale
  let paid = [];
  for (const [item, qty] of [["bat"], ["axe"], ["fists"], ["laser"], ["hminigun"], ["__proto__"], ["toString"], ["pistol", 2], ["pistol", 0]]) {
    const q = await call("/api/buy", { token: A.token, kind: "weapon", item, qty, id: "gunbad-" + String(item).replace(/\W/g, "") + (qty || "") });
    if (q.ok || !/for sale/i.test(q.error || "")) paid.push([item, qty, q]);
  }
  expect(!paid.length && total("Gunner_A") === t1, "melee, unknown guns and bad quantities aren't for sale (nothing charged)", paid);
  r = await call("/api/buy", { kind: "weapon", item: "pistol", id: "gunguest01" });
  expect(!r.ok, "no token, no gun", r);

  // cheats don't make guns free: the account's cheat flag is on and the pistol still costs its price
  await call("/api/cheats", { token: A.token, on: true });
  const c0 = total("Gunner_A");
  r = await call("/api/buy", { token: A.token, kind: "weapon", item: "pistol", id: "gun-pistol-cheat" });
  expect(r.ok && r.price === GUNS.pistol && c0 - total("Gunner_A") === GUNS.pistol, "with the cheat flag on a gun still costs its price", r);
  await call("/api/cheats", { token: A.token, on: false });

  // not enough money: refused, nothing taken, nothing recorded
  const P = await call("/api/signup", { name: "Gunner_Poor", password: "long enough 2" });
  W.world.wallet.balance(idOf("Gunner_Poor"));   // opens with $1,000
  r = await call("/api/buy", { token: P.token, kind: "weapon", item: "rifle", id: "gun-poor-001" });
  expect(r.status === undefined && !r.ok && /not enough money/i.test(r.error) && /\$12,000/.test(r.error) && total("Gunner_Poor") === 1000 && !owned("Gunner_Poor").length,
    "not enough money: refused with the price, nothing taken or recorded", r);

  // a load gives back only owned guns (and melee); a faked save can't add one
  await call("/api/save", { token: A.token, data: { hp: 90, weapons: { smg: [30, 120], pistol: [12, 48], rpg: [1, 8], sniper: [5, 30], bat: [0, 0] } }, final: true });
  r = await call("/api/load", { token: A.token });
  const w = (r.save && r.save.weapons) || {};
  expect(r.ok && w.smg && w.pistol && w.bat && !w.rpg && !w.sniper && r.guns.join() === "pistol,smg", "load: owned guns and melee come back, the rest of a faked save doesn't", r);
  const stored = JSON.parse(db.prepare("SELECT data FROM saves WHERE user_id = ?").get(idOf("Gunner_A")).data);
  expect(stored.weapons.rpg, "  (the stored save itself is untouched: the check is made on every load)");
  const neg = db.prepare("SELECT COUNT(*) AS n FROM wallets WHERE cash < 0 OR bank < 0").get().n;
  const sums = db.prepare("SELECT w.user_id, w.cash + w.bank AS t, (SELECT SUM(amount) FROM ledger l WHERE l.user_id = w.user_id) AS s FROM wallets w").all();
  expect(!neg && sums.every((x) => x.t === x.s), "no negative balance; every balance is the sum of its ledger rows", sums);
});

/* ---------------- client, in the real game ---------------- */
const m = await bootGame();
const store = {};
globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
const ACC = await import("../src/game/account.js");
const E = await import("../src/game/economy.js");
const SB = await import("../src/game/shop-buy.js");
const SV = await import("../src/game/save.js");
const GO = await import("../src/game/guns-owned.js");
const G = await import("../src/game/gunshop.js");
const { ui } = await import("../src/game/ctx.js");
const C = m["18"], LAW = m["14"];
const pl = C.pl;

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
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setTimeout(r, 0)); };
const step = () => G.stepGunShop(1 / 60, 0);
const carried = () => C.WEAPONS.filter((w) => !w.melee && pl.inv[w.id] && pl.inv[w.id].owned).map((w) => w.id).sort();
const buys = () => calls.filter((p) => p === "/api/buy").length;
const waitLoaded = async () => { for (let i = 0; i < 50 && !(SV.saveState.loaded && GO.ownedKnown()); i++) await new Promise((r) => setTimeout(r, 10)); await settle(); step(); };

await guard("guest", async () => {
  ACC.playAsGuest();
  E.startEconomy();
  SV.startSaves();
  await settle(); step();
  const n0 = calls.length;
  pl.inv.revolver.owned = false; pl.inv.sniper.owned = false;
  expect(G.buyGun("revolver") === true && pl.inv.revolver.owned, "guest: TAKE a gun is free and given at once");
  const st = G.gunShopState();
  expect(!st.paid && st.items.every((it) => it.price === 0 && it.free), "guest: every gun shows free", st.items.map((it) => [it.id, it.price]));
  expect(G.takeAll() === true && carried().length === C.WEAPONS.filter((w) => !w.melee).length, "guest: TAKE EVERYTHING still gives every gun", carried());
  LAW.respawnPlayer(); step();
  expect(["pistol", "smg", "rifle", "shotgun", "rpg"].every((g) => pl.inv[g].owned), "guest: the respawn kit is the full starting kit");
  expect(calls.length === n0, "guest: zero API calls", calls.slice(n0));
});

let uid = 0;
await guard("signed in: a new account", async () => {
  const su = await ACC.signUp("Gun_Owner", "long enough 3");
  if (!su.ok) throw new Error("sign up failed: " + JSON.stringify(su));
  await waitLoaded();
  uid = idOf("Gun_Owner");
  expect(GO.ownedKnown() && !GO.ownedGuns.ids.size, "signed in: the server's (empty) list of guns has arrived");
  expect(!carried().length && C.curW().id === "fists", "a new account carries no guns (the free kit and the guest's guns are taken away), fists in hand", carried());
  const st = G.gunShopState();
  const smg = st.items.find((it) => it.id === "smg"), bat = st.items.find((it) => it.id === "bat");
  expect(st.paid && smg.price === GUNS.smg && !smg.free && bat.price === 0 && bat.free, "the shop shows each gun's price; melee stays free", { smg, bat });
  const n0 = buys();
  expect(G.takeAll() === false && !carried().length && buys() === n0, "no take-all when signed in (nothing given, nothing asked)");
  LAW.respawnPlayer(); step();
  expect(!carried().length && C.curW().id === "fists", "the respawn kit gives no guns you don't own", carried());
});

await guard("signed in: buying", async () => {
  W.world.wallet.change(uid, 60000, "prize", "test:gunowner");
  await E.refreshEcon(); await settle();
  const t0 = total("Gun_Owner"), n0 = buys();
  const okBuy = await G.buyGun("smg");
  expect(okBuy === true && pl.inv.smg.owned && pl.inv.smg.mag === C.WEAPONS[C.WI.smg].mag && pl.inv.smg.res >= 120, "BUY the SMG: handed over loaded with a box", pl.inv.smg);
  expect(t0 - total("Gun_Owner") === GUNS.smg && buys() === n0 + 1 && owned("Gun_Owner").join() === "smg" && GO.ownsGun("smg"), `  charged $${GUNS.smg.toLocaleString()} once and recorded as yours`);
  expect(E.econ.cash + E.econ.bank === total("Gun_Owner"), "  the money HUD shows the new balance", E.econ);
  const again = G.buyGun("smg");
  expect(again === false && buys() === n0 + 1, "the SMG again: you already have it (no call)");
  // a gun that's yours but not on you is handed back free
  pl.inv.smg.owned = false; pl.inv.smg.mag = 0; pl.inv.smg.res = 0;
  const yours = G.gunShopState().items.find((it) => it.id === "smg");
  const back = G.buyGun("smg");
  expect(yours.yours && back === true && pl.inv.smg.owned && buys() === n0 + 1 && total("Gun_Owner") === t0 - GUNS.smg, "a gun that's yours but not on you: TAKE · YOURS hands it back free (no purchase)", yours);
  // iamgod doesn't make guns free; its guns are for the session only
  C.set_god(true);
  expect(pl.inv.rpg.owned && pl.inv.sniper.owned, "iamgod: every gun in hand for the session");
  const t1 = total("Gun_Owner");
  const r = await SB.buy("weapon", "rifle");
  expect(r.ok && r.price === GUNS.rifle && t1 - total("Gun_Owner") === GUNS.rifle, "iamgod on: buying the rifle still costs its price", r);
  C.set_god(false);
  // a street pickup (a police drop, a dead cop's gun) is usable for the session
  pl.inv.shotgun.owned = true; pl.inv.shotgun.mag = 6; pl.inv.shotgun.res = 12;
  await G.buyAmmo("smg"); step();
  expect(pl.inv.shotgun.owned && pl.inv.rpg.owned, "a picked-up gun (and iamgod's) stays usable in this session after another purchase");
  // not enough money: nothing given
  W.world.wallet.change(uid, total("Gun_Owner"), "ammo", "test:spendall");
  await E.refreshEcon(); await settle();
  pl.inv.revolver.owned = false;
  const poor = await G.buyGun("revolver");
  expect(poor === false && !pl.inv.revolver.owned && !GO.ownsGun("revolver") && total("Gun_Owner") === 0, "not enough money: refused, nothing given or recorded");
});

await guard("sign-out and back in", async () => {
  pl.inv.smg.mag = 17; pl.inv.smg.res = 77;
  await ACC.signOut(); await settle();
  expect(!GO.ownedKnown(), "signed out: the owned list is forgotten");
  ACC.playAsGuest(); await settle(); step();
  LAW.respawnPlayer(); step();
  expect(pl.inv.pistol.owned && pl.inv.rpg.owned, "as a guest again: the full respawn kit is back");
  // a faked save: rpg and sniper written straight to the server
  const tok = (await call("/api/signin", { name: "Gun_Owner", password: "long enough 3" })).token;
  W.clock.t += 10000;
  const saved = (await call("/api/load", { token: tok })).save;
  expect(saved && saved.weapons && saved.weapons.smg && saved.weapons.smg[1] === 77 && !saved.weapons.rpg && !saved.weapons.shotgun, "the sign-out save kept the SMG's rounds; the load leaves iamgod's and the pickup's guns out", saved && saved.weapons);
  await call("/api/save", { token: tok, data: { ...saved, weapons: { ...saved.weapons, rpg: [1, 8], sniper: [5, 30], revolver: [6, 24] } }, final: true });
  const n0 = calls.length;
  const si = await ACC.signIn("Gun_Owner", "long enough 3");
  if (!si.ok) throw new Error("sign in failed");
  await waitLoaded();
  expect(carried().join() === "rifle,smg", "signed in again: exactly the owned guns (SMG, rifle) are carried", carried());
  expect(pl.inv.smg.mag === 17 && pl.inv.smg.res === 77, "  the SMG with the rounds it was saved with", pl.inv.smg);
  expect(!pl.inv.rpg.owned && !pl.inv.sniper.owned && !pl.inv.revolver.owned && !pl.inv.shotgun.owned, "  a faked save, iamgod and a pickup don't give guns back");
  expect(calls.slice(n0).filter((p) => p === "/api/buy").length === 0, "  nothing was bought to get them back");
  LAW.respawnPlayer(); step();
  expect(carried().join() === "rifle,smg" && pl.inv[C.curW().id].owned, "the respawn kit is only your own guns; the gun in hand is one you have", [carried(), C.curW().id]);
});

await guard("guest after sign-out", async () => {
  await ACC.signOut(); await settle();
  ACC.playAsGuest(); await settle(); step();
  const n0 = calls.length;
  pl.inv.sniper.owned = false;
  expect(G.buyGun("sniper") === true && pl.inv.sniper.owned && calls.length === n0, "a guest takes the sniper rifle free again, with no API call");
  expect(G.gunShopState().items.every((it) => it.price === 0), "guest prices are all free again");
});

/* ---------------- price table vs the game's guns ---------------- */
await guard("table", async () => {
  const guns = C.WEAPONS.filter((w) => !w.melee).map((w) => w.id);
  expect(guns.every((g) => GUNS[g] > 0 && AMMO[g] > 0), "every gun in the game has a price and an ammo price", guns);
  expect(C.WEAPONS.filter((w) => w.melee).every((w) => !(w.id in GUNS)), "melee (fists, bat, axe) has no price: free for everyone");
});

console.log(fails ? `\n${fails} check(s) FAILED` : "\nall owned-gun checks passed");
process.exit(fails ? 1 : 0);
