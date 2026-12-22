/*
  Online plan 33.4: paying in the shops (gun shop ammo and armour, SWEENEY JEANS clothes, Ayan Autos repairs,
  respray and mods).

  Signed-in players pay before they get anything: buy(kind, item, qty) names what is bought; the server looks the price
  up (worker/prices.js) and takes it from Cash first, then Bank. Refused (not enough money, offline) = the shop changes
  nothing and shows the message. After every purchase the money HUD is refreshed (economy.js refreshEcon).
  Guests: buy() answers { ok: true, free: true } at once, with no request; the shops look and work exactly as before.
  The price tables are imported only to show prices; the browser never sends an amount.
  36.1: guns too (kind "weapon"): bought once, then the server records them as yours (guns-owned.js keeps its list;
  buy() passes on the list each answer carries). fetchOwnedGuns() asks for the list on its own (/api/guns).
*/
import { sessionToken } from "./account.js";
import { serverMoney, refreshEcon } from "./economy.js";
import { priceFor } from "../../worker/prices.js";
import { clothesCart, revertCart } from "./look-studio.js";
import { setOwnedGuns } from "./guns-owned.js";

export { AMMO, ARMOUR, CLOTHES, MODS, REPAIR, GUNS, FREE_MELEE, priceFor } from "../../worker/prices.js";

const env = { fetch: (...a) => globalThis.fetch(...a), timeoutMs: 8000, now: () => Date.now() };
// swap the network for the headless check (scripts/check-prices.mjs)
export function configureShop(o = {}) { for (const k of Object.keys(o)) if (o[k] !== undefined) env[k] = o[k]; }

// true when shops charge (signed in); guests keep everything free
export const paying = () => serverMoney();
// "$1,250", or "$2.5K" short
export const usd = (n) => "$" + Math.round(n).toLocaleString("en-US");
export const usdShort = (n) => (n >= 1000 ? "$" + (Math.round(n / 100) / 10).toString().replace(/\.0$/, "") + "K" : "$" + n);

async function post(path, body) {
  let timer;
  try {
    const res = await Promise.race([
      env.fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
      new Promise((_, rej) => { timer = setTimeout(() => rej(new Error("timeout")), env.timeoutMs); }),
    ]);
    const j = typeof res.json === "function" ? await res.json() : JSON.parse(await res.text());
    return j && typeof j === "object" ? j : { ok: false, offline: true };
  } catch (e) { return { ok: false, offline: true }; } finally { clearTimeout(timer); }
}

let seq = 0;
const buyId = () => (env.now().toString(36) + "." + (++seq).toString(36) + Math.random().toString(36).slice(2, 6)).slice(0, 40);

// resolves { ok: true, free: true } (guest) | { ok: true, price, cash, bank } | { ok: false, error }
// 35.5: car = { id, trip, val } names your registered car out for Ayan Autos work: the server writes the mod to that
// car's row in the same step as the charge (answer: saved, look). Refused when it isn't your car out (code, home).
export async function buy(kind, item, qty = 1, car = null) {
  if (!serverMoney()) return { ok: true, free: true, price: 0 };
  const price = priceFor(kind, item, qty);
  if (price === null) return { ok: false, error: "That isn't for sale." };
  const token = sessionToken();
  if (!token) return { ok: false, error: "Sign in again to buy." };
  const r = await post("/api/buy", car ? { token, kind, item, qty, id: buyId(), car } : { token, kind, item, qty, id: buyId() });
  if (r && Array.isArray(r.guns)) setOwnedGuns(r.guns);   // 36.1: a gun bought (or already yours): the server's list
  try { await refreshEcon(); } catch (e) { /* the HUD catches up on its next read */ }   // the HUD shows what the server holds now
  if (r && r.ok) return r;
  return { ok: false, error: r && r.error ? String(r.error) : "The shop is offline. Try again.", owned: !!(r && r.owned), code: r && r.code, home: !!(r && r.home) };
}
// 36.1: the guns the server says you own (signed in); resolves the list or null (guest, offline)
export async function fetchOwnedGuns() {
  if (!serverMoney()) return null;
  const token = sessionToken();
  if (!token) return null;
  const r = await post("/api/guns", { token });
  if (!r || !r.ok || !Array.isArray(r.guns)) return null;
  setOwnedGuns(r.guns);
  return r.guns;
}

/* ---------------- Ayan Autos (src/ui/GarageMenu.jsx) ---------------- */
// what a garage press costs: [kind, item, qty] or null (free). ui = garageState() (17-garage-style.js).
// Picking what's fitted, STOCK, neon OFF, no nitro or a lower engine / brakes / handling level is free.
export function garageCost(ui, fn, arg) {
  switch (fn) {
    case "paint": case "rim": return arg !== ui[fn] ? ["mod", fn, 1] : null;
    case "neon": return arg != null && arg !== ui.neon ? ["mod", "neon", 1] : null;
    case "finish": case "tint": case "spoiler": return arg > 0 && arg !== (ui[fn] | 0) ? ["mod", fn + ":" + arg, 1] : null;
    case "engine": case "brakes": case "handling": return arg > (ui[fn] | 0) ? ["mod", fn + ":" + arg, 1] : null;
    case "nitro": return arg && !ui.nitro ? ["mod", "nitro", 1] : null;
    case "repair": return ui.health < 100 ? ["repair", "car", Math.max(1, Math.min(100, Math.ceil(100 - ui.health)))] : null;
    default: return null;
  }
}
export const garagePrice = (ui, fn, arg) => { const c = garageCost(ui, fn, arg); return c ? priceFor(c[0], c[1], c[2]) : 0; };
// 35.5 (car-mods-save.js sets these): tag(fn, arg) -> { id, trip, val } when the car being worked on is your registered
// car out (else null); free(fn, arg) after a change that cost nothing; refused(r) when a tagged purchase was refused;
// idle() -> a promise for the free saves still on their way (a paid press waits for it, so it lands after them)
const hooks = { tag: null, free: null, refused: null, idle: null };
export function setGarageHooks(h = {}) { for (const k of Object.keys(hooks)) if (k in h) hooks[k] = h[k]; }
// a press: signed in and it costs money, pay first and run(): only when paid; otherwise run() at once (guests: always)
export async function garagePress(ui, fn, arg, run) {
  const c = paying() ? garageCost(ui, fn, arg) : null;
  if (!c) { run(); if (paying() && hooks.free) hooks.free(fn, arg); return { ok: true, free: true, price: 0 }; }
  // a free save still on its way goes first: landing after this purchase, its older look would undo it (a level, nitro)
  if (c[0] === "mod" && hooks.idle) await hooks.idle();
  const tag = c[0] === "mod" && hooks.tag ? hooks.tag(fn, arg) : null;
  const r = await buy(c[0], c[1], c[2], tag);
  if (r.ok) run();
  else if (tag && hooks.refused) hooks.refused(r);
  return r;
}

/* ---------------- SWEENEY JEANS (src/ui/StyleMenu.jsx) ---------------- */
// pay for everything changed since `own` (look-studio.js clothesCart), one piece at a time. The first refused piece
// and the ones after it are not bought: they go back to what you had (revertCart). Resolves
// { ok, look, own, paid: [...], failed: [...], error }: look = what you now wear, own = the new paid-for look.
export async function payCart(own, look, base) {
  if (!serverMoney()) return { ok: true, look, own: look, paid: [], failed: [], error: "" };   // guests: free
  const items = clothesCart(own, look, base), paid = [];
  let failed = [], error = "";
  for (let i = 0; i < items.length; i++) {
    const r = await buy("clothes", items[i].item);
    if (!r.ok) { failed = items.slice(i); error = r.error || "That didn't go through."; break; }
    paid.push(items[i]);
  }
  const now = failed.length ? revertCart(look, own, failed) : look;
  return { ok: !failed.length, look: now, own: now, paid, failed, error };
}
