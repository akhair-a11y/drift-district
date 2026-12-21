// check:prices (online plan 33.4): prices on everything, charged by the server.
//  server (worker/prices.js through worker/world.js /api/buy): every kind (ammo, armour, clothes, repair, mod) charges
//    its listed price once per purchase id, with its ledger row (reason, source kind:item:id); a browser amount is
//    ignored; not enough money is refused with a clear message and takes nothing; unknown kinds and items, bad
//    quantities and bad ids are refused; guests can't buy; every buyable thing in the game has a price.
//  client (the real game booted headless, src/game/shop-buy.js): signed in, an ammo box, a grenade refill, body armour,
//    clothes (the SWEENEY JEANS cart), a repair, a respray and a mod are charged first and then given, and the money
//    HUD mirror shows the new Cash; a poor player is refused and keeps nothing; a guest gets everything free with no
//    API call at all; the menus show prices signed in and look as before for guests.
// Exit code 1 on any failure.   npm run check:prices
import { makeWorld } from "./worker-harness.mjs";
import { bootGame } from "./headless.mjs";
import { AMMO, ARMOUR, CLOTHES, MODS, REPAIR, GUNS, priceFor, MAX_QTY } from "../worker/prices.js";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);
const expect = (c, m, info) => (c ? ok(m) : fail(m + (info !== undefined ? ": " + JSON.stringify(info).slice(0, 400) : "")));
const guard = async (name, fn) => { try { await fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };

const W = await makeWorld();
const { call, db } = W;
const idOf = (n) => db.prepare("SELECT id FROM users WHERE name = ?").get(n).id;
const money = (n) => db.prepare("SELECT cash, bank FROM wallets WHERE user_id = ?").get(idOf(n));
const lastRow = (n) => db.prepare("SELECT reason, source, amount FROM ledger WHERE user_id = ? ORDER BY id DESC").get(idOf(n));
const rows = (n) => db.prepare("SELECT COUNT(*) AS c FROM ledger WHERE user_id = ?").get(idOf(n)).c;

/* ---------------- the price list ---------------- */
await guard("table", async () => {
  const all = [...Object.values(AMMO), ...Object.values(ARMOUR), ...Object.values(CLOTHES), ...Object.values(MODS)];
  expect(all.every((p) => Number.isSafeInteger(p) && p > 0), "every price is a whole positive dollar amount");
  expect(Object.values(AMMO).every((p) => p >= 50 && p <= 500), "ammo $50-$500 (PLAN.md)", AMMO);
  expect(ARMOUR.vest === 1000, "body armour $1,000 (PLAN.md)");
  // 36.1: gun prices by class (PLAN.md "Weapons and the locker")
  const band = { pistol: [800, 2500], revolver: [800, 2500], smg: [4000, 8000], shotgun: [3000, 6000], rifle: [9000, 15000], sniper: [20000, 20000], rpg: [40000, 60000] };
  expect(Object.keys(band).every((g) => Number.isSafeInteger(GUNS[g]) && GUNS[g] >= band[g][0] && GUNS[g] <= band[g][1]) && Object.keys(GUNS).length === Object.keys(band).length,
    "gun prices by class: pistols $800-2,500, SMG $4-8K, shotgun $3-6K, rifle $9-15K, sniper $20K, launcher $40-60K (PLAN.md)", GUNS);
  expect(Object.values(CLOTHES).every((p) => p >= 20 && p <= 5000), "clothes $20-$5,000 (PLAN.md)");
  expect(Object.values(MODS).every((p) => p >= 200 && p <= 30000) && REPAIR.base >= 200 && priceFor("repair", "car", 100) <= 30000,
    "respray, repairs and mods $200-$30,000 (PLAN.md)");
  // every buyable thing in the game has a price
  const { MH_ITEMS } = await import("../src/game/models/mh-meta.js");
  const SC = await import("../src/ui/style-cats.js");
  const { DEFAULT_LOOK } = await import("../src/config.js");
  const guns = ["pistol", "revolver", "smg", "rifle", "shotgun", "sniper", "rpg"];
  expect(guns.every((g) => AMMO[g] > 0) && AMMO.grenade > 0, "every gun's ammo box and grenades have a price", AMMO);
  const missing = [];
  const LS = await import("../src/game/look-studio.js");
  for (const base of [true, false]) for (const g of ["m", "f"]) {
    const L = { ...DEFAULT_LOOK, gender: g };
    for (const c of SC.buildCats(L, { charModel: base ? "base" : "new" })) for (const r of c.rows) {
      if (r.kind !== "choice") continue;
      const after = r.apply(L), cart = LS.clothesCart(L, after, base);
      const changed = JSON.stringify(after) !== JSON.stringify(L) && !(r.id === "none" || /^(NO |SHAVED|CLEAN)/.test(r.label));
      if (changed && !cart.length && !r.on(L)) missing.push(`${c.id}:${r.label}`);
    }
  }
  const wear = new Set(["hair", "brows", "outfit", "shoes", "hat", "glasses", "ears", "neck", "wrist", "ankle", "bag"]);
  for (const it of MH_ITEMS) if (wear.has(it.slot) && !CLOTHES[it.slot + ":" + it.id]) missing.push(it.slot + ":" + it.id);
  expect(!missing.length, `every item in SWEENEY JEANS has a price (${Object.keys(CLOTHES).length} priced)`, missing);
});

/* ---------------- server ---------------- */
await guard("server", async () => {
  const A = await call("/api/signup", { name: "Buyer_A", password: "long enough 1" });
  let r = await call("/api/buy", { kind: "ammo", item: "pistol", id: "guestbuy01" });
  expect(r && !r.ok, "a guest (no token) can't buy", r);

  const cases = [
    ["ammo", "pistol", 1, AMMO.pistol, "ammo"], ["ammo", "grenade", 3, AMMO.grenade * 3, "ammo"],
    ["armour", "vest", undefined, ARMOUR.vest, "armour"], ["clothes", "top:hoodie", undefined, CLOTHES["top:hoodie"], "clothes"],
    ["clothes", "outfit:male_casualsuit01", undefined, CLOTHES["outfit:male_casualsuit01"], "clothes"],
    ["repair", "car", 30, REPAIR.base + 30 * REPAIR.perPct, "repair"], ["mod", "paint", undefined, MODS.paint, "mod"],
    ["mod", "engine:1", undefined, MODS["engine:1"], "mod"],
  ];
  // enough money for all of them (an ATM can't make money: give it as a prize-free ledger entry through the wallet)
  W.world.wallet.change(idOf("Buyer_A"), 20000, "prize", "test:topup");
  for (const [kind, item, qty, price, reason] of cases) {
    const before = money("Buyer_A"), n0 = rows("Buyer_A"), id = `buy-${kind}-${String(item).replace(/[^a-z0-9]/gi, "")}`.slice(0, 40);
    r = await call("/api/buy", { token: A.token, kind, item, qty, id, price: 1, amount: 1, cash: 1e9 });
    const after = money("Buyer_A"), row = lastRow("Buyer_A");
    expect(r.ok && r.price === price && before.cash + before.bank - (after.cash + after.bank) === price && r.cash === after.cash,
      `${kind} ${item}${qty ? " x" + qty : ""} charges $${price} (a browser amount is ignored)`, { r, before, after });
    expect(row.reason === reason && row.source === `${kind}:${item}:${id}` && row.amount === -price && rows("Buyer_A") === n0 + 1,
      `  one ledger row: reason ${reason}, source ${kind}:${item}:<id>`, row);
    const again = await call("/api/buy", { token: A.token, kind, item, qty, id });
    expect(!again.ok && /already/i.test(again.error) && money("Buyer_A").cash === after.cash && rows("Buyer_A") === n0 + 1, "  the same purchase id again charges nothing", again);
  }
  // repairs are capped at 100 %
  r = await call("/api/buy", { token: A.token, kind: "repair", item: "car", qty: 5000, id: "repaircap01" });
  expect(r.ok && r.price === REPAIR.base + 100 * REPAIR.perPct, "a repair over 100 % damage is charged as 100 %", r);
  // small buys take Cash first
  const m0 = money("Buyer_A");
  await call("/api/bank", { token: A.token, type: "deposit", amount: m0.cash - 100 });
  r = await call("/api/buy", { token: A.token, kind: "ammo", item: "rifle", id: "cashfirst01" });
  const m1 = money("Buyer_A");
  expect(r.ok && m1.cash === 0 && m1.bank === m0.cash + m0.bank - 100 - (AMMO.rifle - 100), "Cash goes first, then Bank (smaller buys)", { m0, m1 });

  // unknown things and bad input
  const bad = [
    ["food", "burger"], ["weapon", "bat"], ["weapon", "fists"], ["weapon", "axe"], ["weapon", "laser"], ["weapon", "__proto__"], ["weapon", "pistol", 2], ["prize", "drag"], ["ammo", "laser"], ["ammo", "__proto__"], ["ammo", "constructor"],
    ["armour", "tank"], ["clothes", "outfit:golden_suit"], ["clothes", "toString"], ["mod", "turbo"], ["mod", "engine:4"], ["mod", "engine:0"],
    ["repair", "plane", 10], ["repair", "car", 0], ["repair", "car", -5], ["repair", "car", 2.5], ["ammo", "pistol", 0], ["ammo", "pistol", -1],
    ["ammo", "pistol", MAX_QTY + 1], ["ammo", "pistol", 1.5], ["ammo", "pistol", "3"], ["armour", "vest", 2], ["clothes", "top:tee", 3], ["", ""], [null, null], [5, 5],
  ];
  const c0 = money("Buyer_A"), n0 = rows("Buyer_A");
  let i = 0, paid = [];
  for (const [kind, item, qty] of bad) {
    const q = await call("/api/buy", { token: A.token, kind, item, qty, id: "badbuy" + String(i++).padStart(3, "0") });
    if (q.ok || !/for sale/i.test(q.error || "")) paid.push([kind, item, qty, q]);
  }
  expect(!paid.length && rows("Buyer_A") === n0, `unknown kinds, unknown items and bad quantities are refused ("That isn't for sale."), ${bad.length} tries`, paid);
  for (const id of ["", "abc", "x".repeat(41), "a b c d", "a:b:c:d", 12345, null, { a: 1 }]) {
    const q = await call("/api/buy", { token: A.token, kind: "ammo", item: "pistol", id });
    if (q.ok) fail("bad purchase id accepted: " + JSON.stringify(id));
  }
  expect(money("Buyer_A").cash === c0.cash && money("Buyer_A").bank === c0.bank && rows("Buyer_A") === n0, "bad purchase ids refused; nothing charged");

  // not enough money
  const P = await call("/api/signup", { name: "Poor_P", password: "long enough 2" });
  W.world.wallet.balance(idOf("Poor_P"));   // the wallet opens on first access ($1,000)
  const p0 = money("Poor_P");
  r = await call("/api/buy", { token: P.token, kind: "mod", item: "engine:3", id: "poorbuy001" });
  expect(!r.ok && /not enough money/i.test(r.error) && /\$15,000/.test(r.error) && /\$1,000/.test(r.error),
    "not enough money is refused with a clear message (the price and what you have)", r);
  const p1 = money("Poor_P");
  expect(p1.cash === p0.cash && p1.bank === p0.bank && rows("Poor_P") === 1, "  and takes nothing (only the opening row)", { p0, p1 });
  r = await call("/api/buy", { token: P.token, kind: "armour", item: "vest", id: "poorbuy002" });
  expect(r.ok && money("Poor_P").cash === 0, "exactly enough ($1,000 for armour with $1,000) goes through, down to $0", r);
  r = await call("/api/buy", { token: P.token, kind: "ammo", item: "pistol", id: "poorbuy003" });
  expect(!r.ok && /not enough/i.test(r.error) && money("Poor_P").cash === 0, "with $0 nothing more can be bought", r);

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
const G = await import("../src/game/gunshop.js");
const GR = await import("../src/game/grenades.js");
const GS = await import("../src/game/17-garage-style.js");
const LS = await import("../src/game/look-studio.js");
const { ui } = await import("../src/game/ctx.js");
const { DEFAULT_LOOK } = await import("../src/config.js");
const C = m["18"], V = m["04"], DMG = m["10"];
const cp = C.pl;

const calls = [];
const fetchFake = async (url, o) => {
  const path = String(url).replace(/^https?:\/\/[^/]+/, "");
  calls.push(path);
  const res = await W.raw(path, o && o.body ? JSON.parse(o.body) : undefined);
  return { status: res.status, text: async () => res.text, json: async () => res.json };
};
const mem = new Map();
const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
ACC.configure({ fetch: fetchFake, storage });
E.configureEconomy({ fetch: fetchFake });
SB.configureShop({ fetch: fetchFake });
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0)); };
let menu = null; ui.setGunUI = (s) => { menu = s; };
const buys = () => calls.filter((p) => p === "/api/buy").length;
const pistol = () => cp.inv.pistol;
const garage = () => GS.garageState();
const api = () => ui.garageApi.current;

// a fresh state for one run: pistol owned, a little armour, a damaged car, the default look
function reset() {
  for (const k of Object.keys(store)) delete store[k];
  cp.inv.pistol.owned = true; cp.inv.pistol.res = 48; cp.armor = 20;
  const T = GR.nadeState(); T.belt = true; T.n = 1;
  const car = V.car; car.health = 60; car.wreck = false; car.mods.engine = 0; car.mods.nitro = false; car.col = 0x111111;
}
// one round of shopping: returns what changed and what was asked
async function shop(lookIn) {
  const n0 = buys(), res0 = pistol().res, arm0 = cp.armor, n0g = GR.nadeState().n, h0 = V.car.health, e0 = V.car.mods.engine, col0 = V.car.col;
  await G.buyAmmo("pistol");
  await G.buyArmour();
  await ui.gunApi.current.takeBelt();
  await SB.garagePress(garage(), "repair", undefined, () => api().repair());
  await SB.garagePress(garage(), "paint", 0xff2a2a, () => api().paint(0xff2a2a));
  await SB.garagePress(garage(), "engine", 2, () => api().engine(2));
  const after = { ...lookIn, topType: "hoodie", top: 0x1d1d22 };
  const cart = await SB.payCart(lookIn, after, false);
  await settle();
  return {
    asked: buys() - n0, ammo: pistol().res - res0, armour: cp.armor - arm0, nades: GR.nadeState().n - n0g,
    repaired: V.car.health > h0, painted: V.car.col !== col0 && V.car.col === 0xff2a2a, engine: V.car.mods.engine - e0, cart,
  };
}

await guard("guest", async () => {
  ACC.playAsGuest();
  E.startEconomy();
  await settle();
  reset();
  const n0 = calls.length;
  const st = G.gunShopState();
  expect(!st.paid && st.free && !st.armour && st.items.every((it) => it.boxPrice === 0), "guest: the gun shop is the free shop (no prices, no armour row)", { paid: st.paid, free: st.free });
  const r = await shop({ ...DEFAULT_LOOK });
  expect(r.ammo === 48 && r.nades === GR.beltShopItem().cap - 1 && r.repaired && r.painted && r.engine === 2 && r.cart.ok && !r.cart.paid.length,
    "guest: ammo, grenades, repair, respray and engine are free and given", r);
  expect(r.armour === 0, "guest: no armour for sale (guests find it on the street, as before)", r);
  expect(calls.length === n0 && SB.paying() === false, "guest: no API call at all", calls.slice(n0));
  const tagless = SB.garagePrice(garage(), "engine", 3);
  expect(tagless > 0 && !SB.paying(), "(the garage knows prices, but a guest's menu shows none: paying() is false)");
});

await guard("signed in", async () => {
  const su = await ACC.signUp("Shop_Player", "long enough 3");
  if (!su.ok) throw new Error("sign up failed: " + JSON.stringify(su));
  await settle();
  W.world.wallet.change(idOf("Shop_Player"), 30000, "prize", "test:shopper");
  await E.refreshEcon(); await settle();
  reset();
  const st = G.gunShopState();
  const noPrice = G.forSale().filter((w) => !w.melee && !(AMMO[w.id] > 0)).map((w) => w.id);
  expect(!noPrice.length, "every gun the shop sells has an ammo price", noPrice);
  expect(st.paid && !st.free && st.armour && st.armour.price === ARMOUR.vest && st.items.find((it) => it.id === "pistol").boxPrice === AMMO.pistol
    && st.belt.refill === AMMO.grenade * (st.belt.cap - 1), "signed in: the gun shop shows ammo, grenade and armour prices", { armour: st.armour, belt: st.belt });
  const c0 = money("Shop_Player"), total0 = c0.cash + c0.bank;
  const r = await shop({ ...DEFAULT_LOOK });
  const want = AMMO.pistol + ARMOUR.vest + AMMO.grenade * (GR.beltShopItem().cap - 1) + REPAIR.base + 40 * REPAIR.perPct + MODS.paint + MODS["engine:2"]
    + CLOTHES["top:hoodie"] + CLOTHES["dye:top"];
  const c1 = money("Shop_Player");
  expect(r.ammo === 48 && r.armour === 80 && r.nades === GR.beltShopItem().cap - 1 && r.repaired && r.painted && r.engine === 2 && r.cart.ok && r.cart.paid.length === 2,
    "signed in: ammo, armour, grenades, repair, respray, engine and clothes are all given once paid", r);
  expect(total0 - (c1.cash + c1.bank) === want && r.asked === 8, `the server took exactly the listed prices ($${want.toLocaleString()}) in 8 purchases`, { took: total0 - (c1.cash + c1.bank), want, asked: r.asked });
  expect(E.econ.cash === c1.cash && E.econ.bank === c1.bank, "the money HUD mirror shows the new balances", { econ: E.econ, c1 });
  const reasons = db.prepare("SELECT reason, COUNT(*) AS n FROM ledger WHERE user_id = ? GROUP BY reason").all(idOf("Shop_Player"));
  const by = Object.fromEntries(reasons.map((x) => [x.reason, x.n]));
  expect(by.ammo === 2 && by.armour === 1 && by.repair === 1 && by.mod === 2 && by.clothes === 2, "ledger rows by reason: ammo 2, armour 1, repair 1, mod 2, clothes 2", by);
  // free in the garage: what's fitted, STOCK, a lower level
  const n0 = buys();
  await SB.garagePress(garage(), "paint", V.car.col, () => api().paint(V.car.col));
  await SB.garagePress(garage(), "engine", 1, () => api().engine(1));
  await SB.garagePress(garage(), "finish", 0, () => api().finish(0));
  await SB.garagePress(garage(), "neon", null, () => api().neon(null));
  expect(buys() === n0 && V.car.mods.engine === 1, "free in the garage: the fitted paint, a lower engine level, STOCK finish, neon OFF", { asked: buys() - n0 });
  // the cart: taking a piece off and the body's default pieces are free
  const cart = LS.clothesCart({ ...DEFAULT_LOOK, gender: "m", mh: { hat: "fedora01" } }, { ...DEFAULT_LOOK, gender: "f", mh: { hat: "none" } }, true);
  expect(!cart.length, "the cart: taking a hat off and changing the body (its default pieces) cost nothing", cart);
  // iamgod doesn't make the shops free
  C.set_god(true);
  const g0 = money("Shop_Player"), res0 = pistol().res;
  await G.buyAmmo("pistol");
  C.set_god(false);
  expect(pistol().res === res0 + 48 && (g0.cash + g0.bank) - (money("Shop_Player").cash + money("Shop_Player").bank) === AMMO.pistol, "iamgod on: ammo still costs the listed price", { res: pistol().res });
});

await guard("poor player", async () => {
  await ACC.signOut(); await settle();
  const su = await ACC.signUp("Poor_Shopper", "long enough 4");
  if (!su.ok) throw new Error("sign up failed: " + JSON.stringify(su));
  await settle();
  const uid = idOf("Poor_Shopper");
  W.world.wallet.change(uid, 1000, "ammo", "test:spendall");   // spend the starting $1,000
  await E.refreshEcon(); await settle();
  reset();
  const flashes = [];
  const before = money("Poor_Shopper"), nrows = rows("Poor_Shopper");
  const look0 = { ...DEFAULT_LOOK };
  const r = await shop(look0);
  expect(before.cash === 0 && before.bank === 0, "the poor player has $0");
  expect(!r.ammo && !r.armour && !r.nades && !r.repaired && !r.painted && !r.engine, "refused: no ammo, armour, grenades, repair, respray or mod is given", r);
  expect(!r.cart.ok && r.cart.failed.length === 2 && /not enough money/i.test(r.cart.error) && r.cart.look.topType === look0.topType && r.cart.look.top === look0.top,
    "refused clothes go back to what you had, with the message", r.cart);
  expect(money("Poor_Shopper").cash === 0 && rows("Poor_Shopper") === nrows, "nothing was charged and no ledger row written", money("Poor_Shopper"));
  const once = await SB.buy("mod", "nitro");
  expect(!once.ok && /not enough money/i.test(once.error) && /\$10,000/.test(once.error), "the message names the price", once);
  void flashes;
});

/* ---------------- the menus (rendered) ---------------- */
await guard("menus", async () => {
  const { createServer } = await import("vite");
  const React = (await import("react")).default;
  const { renderToStaticMarkup } = await import("react-dom/server");
  const vite = await createServer({ configFile: false, logLevel: "silent", appType: "custom", server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, include: [] } });
  try {
    const { GunShopMenu } = await vite.ssrLoadModule("/src/ui/GunShopMenu.jsx");
    const { GarageMenu } = await vite.ssrLoadModule("/src/ui/GarageMenu.jsx");
    const ACCv = await vite.ssrLoadModule("/src/game/account.js");
    const items = [{ id: "pistol", name: "PISTOL", owned: true, hands: 1, mag: 12, res: 48, box: 48, boxPrice: 0, full: false },
      { id: "bat", name: "BAT", melee: true, owned: false, hands: 0, box: 0, boxPrice: 0 }];
    const belt = { id: "tacbelt", name: "TACTICAL BELT", owned: true, n: 2, cap: 5, full: false };
    const gunApi = { current: null };
    const guestGun = renderToStaticMarkup(React.createElement(GunShopMenu, { ui: { items, belt, cash: 0, free: true }, api: gunApi, glass: {}, kbd: {} }));
    expect(/ALL FREE/.test(guestGun) && /\+48 · FREE/.test(guestGun) && /REFILL · FREE/.test(guestGun) && !/\$/.test(guestGun) && !/ARMOUR/.test(guestGun),
      "guest gun shop: ALL FREE, free ammo and refills, no $ anywhere, no armour row");
    const paidGun = renderToStaticMarkup(React.createElement(GunShopMenu, { ui: { items: items.map((it) => ({ ...it, boxPrice: AMMO[it.id] || 0 })), belt: { ...belt, refill: 450 },
      cash: 1234, paid: true, armour: { name: "BODY ARMOUR", price: 1000, level: 20, full: false } }, api: gunApi, glass: {}, kbd: {} }));
    expect(/CASH \$1,234/.test(paidGun) && /\+48 · \$120/.test(paidGun) && /REFILL · \$450/.test(paidGun) && /BODY ARMOUR/.test(paidGun) && /BUY · \$1,000/.test(paidGun),
      "signed-in gun shop: Cash, ammo $120 a box, grenade refill, body armour $1,000");
    // 36.1: signed in, guns are priced, a gun that's yours is handed back free, melee stays free, no take-all
    const gunRows = [{ id: "smg", name: "SMG", owned: false, hands: 2, price: GUNS.smg, box: 120, boxPrice: AMMO.smg },
      { id: "sniper", name: "SNIPER RIFLE", owned: false, yours: true, hands: 2, price: GUNS.sniper, box: 15, boxPrice: AMMO.sniper },
      { id: "rifle", name: "ASSAULT RIFLE", owned: true, hands: 2, price: GUNS.rifle, mag: 30, res: 0, box: 90, boxPrice: AMMO.rifle },
      { id: "bat", name: "BAT", melee: true, owned: false, hands: 0, price: 0, box: 0, boxPrice: 0 }];
    const gunsPaid = renderToStaticMarkup(React.createElement(GunShopMenu, { ui: { items: gunRows, cash: 50, paid: true }, api: gunApi, glass: {}, kbd: {} }));
    expect(/BUY · \$5,500/.test(gunsPaid) && /TAKE · YOURS/.test(gunsPaid) && /ON YOU/.test(gunsPaid) && /TAKE · FREE/.test(gunsPaid) && !/TAKE ALL|TAKE EVERYTHING/.test(gunsPaid),
      "signed-in gun shop: BUY · $5,500 (SMG), TAKE · YOURS (owned, not carried), ON YOU (a pickup), the bat TAKE · FREE, no take-all",
      gunsPaid.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 500));
    expect(/TAKE EVERYTHING · FREE/.test(guestGun) && /TAKE · FREE/.test(guestGun), "guest gun shop: TAKE EVERYTHING · FREE and free guns, as before");
    const gui = { name: "Car", health: 70, paint: 0x111111, rim: 0xb9bdc6, neon: null, engine: 0, brakes: 0, nitro: false, finish: 0, tint: 0, spoiler: 0, handling: 0,
      canSpoiler: true, finishes: ["STOCK", "GLOSS", "METALLIC", "MATTE"], tints: ["STOCK", "LIGHT", "DARK", "LIMO"], spoilers: ["NONE", "LIP", "WING", "GT WING"], stored: 0, own: true };
    const guestGarage = renderToStaticMarkup(React.createElement(GarageMenu, { ui: gui, api: { current: null }, glass: {}, kbd: {} }));
    expect(!/\$/.test(guestGarage) && />REPAIR</.test(guestGarage), "guest garage: no prices (REPAIR, as before)");
    const vfetch = async (url, o) => { const res = await W.raw(String(url), o && o.body ? JSON.parse(o.body) : undefined); return { status: res.status, text: async () => res.text, json: async () => res.json }; };
    const vmem = new Map();
    ACCv.configure({ fetch: vfetch, storage: { getItem: (k) => vmem.get(k) ?? null, setItem: (k, v) => vmem.set(k, String(v)), removeItem: (k) => vmem.delete(k) } });
    const si = await ACCv.signIn("Shop_Player", "long enough 3");
    if (!si.ok) throw new Error("vite sign-in failed");
    const paidGarage = renderToStaticMarkup(React.createElement(GarageMenu, { ui: gui, api: { current: null }, glass: {}, kbd: {} }));
    expect(/PAINT · \$500/.test(paidGarage) && /REPAIR · \$800/.test(paidGarage) && /\$15K/.test(paidGarage) && /\$10K/.test(paidGarage) && /CASH \$/.test(paidGarage),
      "signed-in garage: respray $500, repair by damage ($800 at 30 %), engine L3 $15K, nitro $10K, Cash");
    const { StyleMenu } = await vite.ssrLoadModule("/src/ui/StyleMenu.jsx");
    const look = { ...DEFAULT_LOOK };
    const paidStyle = renderToStaticMarkup(React.createElement(StyleMenu, { look, setLook: () => {}, cfg: { charModel: "base" }, setCfg: () => {}, title: "SHOP", onDone: () => {} }));
    expect(/NOTHING TO PAY · CASH \$/.test(paidStyle) && /PAY|DONE/.test(paidStyle), "signed-in clothes shop: the cart line (nothing to pay, Cash) shows",
      paidStyle.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 600));
    await ACCv.signOut();
    ACCv.playAsGuest();
    const guestStyle = renderToStaticMarkup(React.createElement(StyleMenu, { look, setLook: () => {}, cfg: { charModel: "base" }, setCfg: () => {}, title: "SHOP", onDone: () => {} }));
    expect(!/\$/.test(guestStyle) && />DONE</.test(guestStyle), "guest clothes shop: no prices, DONE as before");
  } finally { await vite.close(); }
});

console.log(fails ? `\n${fails} check(s) FAILED` : "\nall price checks passed");
process.exit(fails ? 1 : 0);
